"""Configure one stable entry per Core."""

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.helpers import selector
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from .api import Core, CoreError, clean_url
from .const import DOMAIN


class Setup(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def form(self, step, submitted, current=None):
        data = current.data if current else {}
        errors = {}
        if submitted is not None:
            try:
                saved = {**data, **submitted}
                saved["url"] = clean_url(saved["url"])
                saved["token"] = (
                    submitted.get("token") or data.get("token", "")
                ).strip()
                api = Core(async_get_clientsession(self.hass), saved)
                info = await api.call("integrations/home-assistant")
                uid = info["core_id"]
                if not uid:
                    raise CoreError()
                if current and (
                    data.get("core_id", uid) != uid
                    or ("core_id" not in data and data["url"] != saved["url"])
                ):
                    return self.async_abort(reason="wrong_core")
                await api.snapshot()
                saved["core_id"] = uid
                await self.async_set_unique_id(uid)
                if current:
                    if any(
                        e.unique_id == uid and e.entry_id != current.entry_id
                        for e in self._async_current_entries()
                    ):
                        return self.async_abort(reason="already_configured")
                    return self.async_update_reload_and_abort(
                        current, unique_id=uid, data_updates=saved
                    )
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=info.get("name") or "R-Music", data=saved
                )
            except CoreError as exc:
                errors["base"] = (
                    "invalid_auth" if exc.status in (401, 403) else "cannot_connect"
                )
            except (KeyError, ValueError, TypeError):
                errors["base"] = "invalid_url"
        values = submitted or data
        password = selector.TextSelector(
            selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)
        )
        schema = {
            vol.Required("url", default=values.get("url", "")): str,
            vol.Required("token"): password,
            vol.Required("verify_ssl", default=values.get("verify_ssl", True)): bool,
        }
        return self.async_show_form(
            step_id=step, data_schema=vol.Schema(schema), errors=errors
        )

    async def async_step_user(self, user_input=None):
        return await self.form("user", user_input)

    async def async_step_reconfigure(self, user_input=None):
        return await self.form("reconfigure", user_input, self._get_reconfigure_entry())

    async def async_step_reauth(self, entry_data):
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input=None):
        return await self.form("reauth_confirm", user_input, self._get_reauth_entry())
