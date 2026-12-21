"""Expose only the public Core artwork through the authenticated HA image proxy."""

from datetime import timedelta
import hashlib
from homeassistant.components.image import ImageEntity
from homeassistant.util import dt
from .const import DOMAIN

SCAN_INTERVAL = timedelta(minutes=5)


async def async_setup_entry(hass, entry, async_add_entities):
    image = Background(hass, entry)
    entry.runtime_data.background = image
    async_add_entities([image], True)


class Background(ImageEntity):
    _attr_has_entity_name = True
    _attr_name = "Core artwork"
    _attr_should_poll = True

    def __init__(self, hass, entry):
        super().__init__(hass)
        self._attr_unique_id = entry.entry_id + "_art"
        self._attr_device_info = {
            "identifiers": {(DOMAIN, entry.entry_id)},
            "name": entry.title,
        }
        self.hub = entry.runtime_data
        self.cache = {}
        self.api = entry.runtime_data.api
        self.content = None
        self.digest = None

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self.hub.link_entities()

    async def async_update(self):
        data, mime = await self.api.picture("/api/v1/login-art", self.cache)
        if mime == "default":
            if self.cache.get("path") == "/coast/sea.jpg":
                return
            data, mime = await self.api.picture("/coast/sea.jpg", self.cache)
        if not data or data is self.content:
            return
        digest = hashlib.sha256(data).digest() if data else None
        if digest != self.digest:
            self.digest = digest
            self.content = data
            self._attr_content_type = mime or "image/jpeg"
            self._attr_image_last_updated = dt.utcnow()

    async def async_image(self):
        return self.content
