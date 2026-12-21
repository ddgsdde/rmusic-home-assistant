"""Load the player platform and bundled Lovelace card together."""

from pathlib import Path
import voluptuous as vol
from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform
from homeassistant.core import SupportsResponse
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.service import async_register_platform_entity_service
from homeassistant.helpers import config_validation as cv
from .api import Core
from .const import DOMAIN, VERSION
from .coordinator import Hub

PLATFORMS = [Platform.IMAGE, Platform.MEDIA_PLAYER]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass, config):
    url = "/rmusic/rmusic-card.js"
    await hass.http.async_register_static_paths(
        [StaticPathConfig(url, str(Path(__file__).with_name("rmusic-card.js")), False)]
    )
    frontend.add_extra_js_url(hass, url + "?v=" + VERSION)
    async_register_platform_entity_service(
        hass, DOMAIN, "lyrics",
        entity_domain="media_player",
        schema={},
        func="async_current_lyrics",
        supports_response=SupportsResponse.ONLY,
    )
    for name, schema in {
        "set_delay": {
            vol.Required("milliseconds"): vol.All(
                vol.Coerce(int), vol.Range(min=-500, max=500)
            )
        },
        "set_step": {vol.Required("step"): vol.All(vol.Coerce(int), vol.Range(min=0))},
        "play_collection": {
            vol.Required("collection"): vol.In(
                ["daily", "explore", "favorites", "playlist"]
            ),
            vol.Optional("playlist_id"): cv.string,
        },
        "search_and_play": {
            vol.Required("query"): cv.string,
            vol.Optional("provider"): cv.string,
        },
        "favorite": {vol.Required("liked"): cv.boolean},
    }.items():
        async_register_platform_entity_service(
            hass,
            DOMAIN,
            name,
            entity_domain="media_player",
            schema=schema,
            func="async_" + name,
        )
    return True


async def async_setup_entry(hass, entry):
    hub = Hub(hass, entry, Core(async_get_clientsession(hass), entry.data))
    await hub.async_config_entry_first_refresh()
    entry.runtime_data = hub
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_create_background_task(hass, hub.watch(), "R-Music events")
    return True


async def async_unload_entry(hass, entry):
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
