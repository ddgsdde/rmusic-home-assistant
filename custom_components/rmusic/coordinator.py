"""One event connection per Core, shared by every entity."""

import asyncio
from datetime import timedelta
import logging
import aiohttp
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from .api import CoreError
from .const import DOMAIN


def progress_changed(zone, delta):
    """Publish seeks promptly, retaining the normal eight-second progress cadence."""
    status = zone.get("status")
    if delta.get("status", status) != status:
        return True
    if "position" not in delta:
        return False
    distance = delta["position"] - zone.get("position", 0)
    if abs(distance) >= 8 or status != "playing":
        return distance != 0
    before, after = zone.get("updated_at"), delta.get("updated_at")
    if not before or not after or after < before:
        return False
    elapsed = (after - before) / (1000 if after > 1e11 else 1)
    return abs(distance - elapsed) >= 0.45


class Hub(DataUpdateCoordinator):
    def __init__(self, hass, entry, api):
        super().__init__(
            hass,
            logging.getLogger(__name__),
            name=DOMAIN,
            config_entry=entry,
            update_interval=timedelta(seconds=30),
            always_update=False,
        )
        self.api = api
        self.entry = entry
        self.commands = asyncio.Lock()
        self.entities = {}
        self.pending = None

    async def _async_update_data(self):
        try:
            return await self.api.snapshot()
        except CoreError as err:
            if err.status in (401, 403):
                raise ConfigEntryAuthFailed from err
            raise UpdateFailed(str(err)) from err
        except (KeyError, TypeError) as err:
            raise UpdateFailed("Unexpected R-Music response") from err

    def link_entities(self):
        if getattr(self, "link_pending", False):
            return
        self.link_pending = True

        def publish():
            self.link_pending = False
            self.async_update_listeners()

        self.hass.loop.call_soon(publish)

    def schedule(self):
        if self.pending and not self.pending.done():
            return

        async def flush():
            await asyncio.sleep(0.28)
            self.pending = None
            await self.async_refresh()

        self.pending = self.entry.async_create_background_task(
            self.hass, flush(), "R-Music event refresh"
        )

    async def watch(self):
        wait = 1
        while True:
            try:
                async for event in self.api.events():
                    wait = 1
                    kind = event.get("type")
                    payload = event.get("data") or {}
                    if kind == "zone_progress" and isinstance(payload, dict):
                        zid = payload.get("id")
                        z = self.data.get(zid)
                        if z and payload.get(
                            "playback_id", z.get("playback_id")
                        ) == z.get("playback_id"):
                            delta = {
                                k: payload[k]
                                for k in ("status", "position", "updated_at")
                                if k in payload
                            }
                            if progress_changed(z, delta):
                                self.async_set_updated_data(
                                    {**self.data, zid: {**z, **delta}}
                                )
                    elif kind in ("lyric_available", "lyric_selection", "lyric_settings"):
                        track = payload.get("track_id") if isinstance(payload, dict) else None
                        for player in tuple(self.entities.values()):
                            if player.entity_id and player.media_content_id and (
                                kind == "lyric_settings" or player.media_content_id == track
                            ):
                                player.lyric_revision += 1
                                player.async_write_ha_state()
                    elif (
                        kind == "login_art"
                        and getattr(self, "background", None)
                        and self.background.entity_id
                    ):
                        self.background.async_schedule_update_ha_state(True)
                    elif kind in (
                        "zones",
                        "zones_changed",
                        "resync",
                        "connection_ready",
                        "device_volume",
                        "device_groups",
                        "endpoints",
                        "devices",
                    ):
                        self.schedule()
            except CoreError as err:
                if err.status in (401, 403):
                    self.entry.async_start_reauth(self.hass)
                    return
            except (aiohttp.ClientError, TimeoutError, ValueError, KeyError):
                pass
            await asyncio.sleep(wait)
            self.schedule()
            wait = min(wait * 2, 60)
