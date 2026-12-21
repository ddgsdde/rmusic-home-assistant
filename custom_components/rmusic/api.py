"""API transport and exclusive gain routing, independent of HA's event loop."""

import asyncio
from urllib.parse import quote
import aiohttp
from yarl import URL


class CoreError(Exception):
    def __init__(self, status=0):
        self.status = status
        super().__init__(f"R-Music HTTP {status}" if status else "Cannot reach R-Music")


def clean_url(value):
    url = URL(value.strip())
    if (
        url.scheme not in {"https", "http"}
        or not url.host
        or url.user is not None
        or url.password is not None
        or url.query_string
        or url.fragment
    ):
        raise ValueError("Core URL")
    _ = url.port
    return str(url).rstrip("/").removesuffix("/api/v1")


def key(value):
    if not value or value in (".", ".."):
        raise CoreError(400)
    return quote(value, safe="")


class Core:
    def __init__(self, session, data):
        self.session = session
        self.base = clean_url(data["url"])
        self.ssl = data.get("verify_ssl", True)
        token = data.get("token", "").strip()
        self.headers = {"Authorization": "Bearer " + token} if token else {}

    async def call(self, path, verb="GET", body=None, **query):
        try:
            async with self.session.request(
                verb,
                self.base + "/api/v1/" + path,
                params=query,
                headers=self.headers,
                ssl=self.ssl,
                json=body,
                allow_redirects=False,
                timeout=aiohttp.ClientTimeout(total=25),
            ) as response:
                if not 200 <= response.status < 300:
                    raise CoreError(response.status)
                if response.status == 204 or response.content_length == 0:
                    return {}
                return await response.json()
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            raise CoreError() from err

    async def events(self):
        ticket = (await self.call("events/ticket"))["ticket"]
        url = URL(self.base + "/api/v1/events").with_scheme(
            "wss" if self.base.startswith("https:") else "ws"
        )
        async with self.session.ws_connect(
            url, params={"ticket": ticket}, ssl=self.ssl, heartbeat=30
        ) as ws:
            async for message in ws:
                if message.type == aiohttp.WSMsgType.TEXT:
                    yield message.json()

    async def picture(self, path, cache=None):
        if not path:
            return None, None
        try:
            url = URL(
                path
                if path.startswith(("http://", "https://"))
                else self.base + "/" + path.lstrip("/")
            )
            local = url.origin() == URL(self.base).origin() and url.path.startswith(
                URL(self.base).path.rstrip("/") + "/"
            )
            if not local:
                return None, None
            headers = self.headers.copy() if local else {}
            if cache and cache.get("path") == path and cache.get("etag"):
                headers["If-None-Match"] = cache["etag"]
            async with self.session.get(
                url,
                headers=headers,
                ssl=self.ssl if local else True,
                allow_redirects=False,
                timeout=aiohttp.ClientTimeout(total=12),
            ) as res:
                if res.status == 304 and cache and cache.get("path") == path:
                    return cache["image"]
                if res.status == 204 and cache is not None:
                    return None, "default"
                if res.status == 200 and res.content_type in (
                    "image/png",
                    "image/jpeg",
                    "image/webp",
                    "image/avif",
                ):
                    image = bytearray()
                    async for block in res.content.iter_chunked(65536):
                        image.extend(block)
                        if len(image) > 12 * 1024 * 1024:
                            return None, None
                    result = (bytes(image), res.content_type)
                    if cache is not None:
                        cache.update(
                            path=path, etag=res.headers.get("ETag"), image=result
                        )
                    return result
        except (aiohttp.ClientError, TimeoutError, ValueError):
            pass
        return None, None

    async def snapshot(self):
        async def groups():
            try:
                return (await self.call("device-groups"))["items"]
            except CoreError as err:
                if err.status not in (403, 404):
                    raise
                return []

        zones, devices, sets = await asyncio.gather(
            self.call("zones", view="state"), self.call("endpoints"), groups()
        )
        by_id = {d["id"]: d for d in devices["items"]}
        masters = {s["zone_id"]: s for s in sets}
        held = {m["zone_id"]: (s, m) for s in sets for m in s.get("members", [])}
        for device in by_id.values():
            if device.get("kind") == "group":
                for zid in (device.get("group") or {}).get("zone_ids", []):
                    if zid not in held:
                        held[zid] = ({"id": "unknown"}, {"online": False})
        return {
            z["id"]: describe(
                z,
                by_id.get(z["endpoint_id"], {}),
                masters.get(z["id"]),
                *held.get(z["id"], (None, None)),
            )
            for z in zones["items"]
        }

    async def adjust(self, old, field, value):
        # Re-resolve before writing. Never retry against another output or gain stage.
        row = (await self.snapshot()).get(old["id"])
        if not row or any(
            row.get(k) != old.get(k)
            for k in ("endpoint_id", "mode", "parent", "master")
        ):
            raise CoreError(409)
        if field not in ("muted", "volume", "delay_ms") or not row["allow"][field]:
            raise CoreError(409)
        if field == "volume" and row["detail"].get("step_count") != old["detail"].get(
            "step_count"
        ):
            raise CoreError(409)
        if field == "volume" and not 0 <= value <= row["limit"]:
            raise CoreError(400)
        zone = key(row["id"])
        if row["parent"]:
            path = f"device-groups/{key(row['parent'])}/members/{zone}/"
            return await self.call(
                path + ("delay" if field == "delay_ms" else "volume"),
                "PATCH",
                {field: value},
            )
        if row["mode"] == "device":
            return await self.call(
                "outputs/" + key(row["endpoint_id"]) + "/volume",
                "PUT",
                {"value" if field == "volume" else field: value},
            )
        if row["mode"] == "software":
            return await self.call("zones/" + zone, "PATCH", {field: value})
        raise CoreError(409)


def describe(zone, device, group=None, parent=None, member=None):
    member = member or {}
    cfg = device.get("output_config") or {}
    master = (
        group is not None
        or device.get("kind") == "group"
        or zone["endpoint_id"].startswith("group-")
    )
    mode = (
        "group" if master else member.get("volume_control") or cfg.get("volume_control")
    )
    if not mode:
        mode = "software" if device.get("kind") == "browser" else "unknown"
    online = bool(member.get("online", device.get("online", False)))
    hw = (member.get("device_volume") if parent else device.get("device_volume")) or {}
    source = hw if mode == "device" else (member or zone)
    level = source.get("value" if mode == "device" else "volume")
    mute = source.get("muted")
    writable = online and mode in ("device", "software")
    capability = (device.get("capabilities") or {}).get("device_mute_v1")
    allow = {
        "volume": writable
        and isinstance(level, (int, float))
        and 0 <= level <= 1
        and member.get("volume_supported", True)
        and (mode == "software" or hw.get("supported") is True),
        "muted": writable
        and isinstance(mute, bool)
        and (
            mode == "software"
            or (
                member.get("mute_supported", capability) is True
                and hw.get("mute_supported") is True
            )
        ),
        "delay_ms": online and "delay_ms" in member,
    }
    rbp = device.get("bridge_protocol") or {}
    limit = member.get("volume_max", cfg.get("volume_max"))
    # The playback zone can retain the factory name after Core renames an output.
    source = group if master else device
    label = ((source or {}).get("name") or "").strip()
    return dict(
        zone,
        name=label or zone.get("name") or zone["id"],
        mode=mode,
        online=online,
        master=master,
        group=group,
        parent=parent and parent["id"],
        level=level if allow["volume"] else None,
        mute=mute if allow["muted"] else None,
        allow=allow,
        limit=limit
        if mode == "software" and isinstance(limit, (float, int)) and 0 <= limit <= 1
        else 1,
        detail=hw if mode == "device" and online else {},
        delay=member.get("delay_ms"),
        rtt=member.get("network_rtt_ms"),
        bridge=device.get("bridge_version"),
        telemetry=device.get("device_telemetry") or {},
        eligible=online
        and rbp.get("major") == 1
        and rbp.get("transport") in ("media_pull", "pcm_pull")
        and rbp.get("negotiated")
        and rbp.get("group")
        and (device.get("capabilities") or {}).get("platform") not in ("android", "ios")
        and device.get("kind") not in ("android", "ios", "browser", "group"),
    )
