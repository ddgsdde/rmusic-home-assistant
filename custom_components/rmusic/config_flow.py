"""Configure one stable entry per Core."""

import asyncio
import hashlib
import voluptuous as vol
from homeassistant import config_entries
from homeassistant.helpers import selector, instance_id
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
                saved["token"] = submitted.get("token", "").strip()
                api = Core(async_get_clientsession(self.hass), saved)
                if not saved["token"]:
                    installation = await instance_id.async_get(self.hass)
                    identity = hashlib.sha256(
                        ("rmusic/" + installation).encode()
                    ).hexdigest()
                    name = (
                        self.hass.config.location_name.strip()[:48] or "Home Assistant"
                    )
                    try:
                        pending = await api.call(
                            "integrations/home-assistant/pair",
                            "POST",
                            {"name": name, "client": identity},
                        )
                    except CoreError as err:
                        if err.status == 404:
                            return self.async_abort(reason="old_core")
                        raise
                    if pending.get("state") != "pending":
                        return self.async_abort(
                            reason="blocked"
                            if pending.get("state") == "blocked"
                            else "busy"
                        )
                    self._pair_code = pending["code"]
                    self._pair_target = step, saved, current
                    self._task = self.hass.async_create_task(
                        self._wait(api, pending["secret"])
                    )
                    return await self.async_step_approval()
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
            vol.Optional("token"): password,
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

    async def _wait(self, api, secret):
        try:
            async with asyncio.timeout(180):
                while True:
                    await asyncio.sleep(3)
                    result = await api.call(
                        "integrations/home-assistant/claim", "POST", {"secret": secret}
                    )
                    if result.get("state") != "pending":
                        return result
        except (TimeoutError, CoreError):
            return {"state": "expired"}

    async def async_step_approval(self, user_input=None):
        if self._task.done():
            return self.async_show_progress_done(next_step_id="finish")
        return self.async_show_progress(
            step_id="approval",
            progress_action="waiting",
            description_placeholders={"code": self._pair_code},
            progress_task=self._task,
        )

    async def async_step_finish(self, user_input=None):
        result = self._task.result()
        state = result.get("state")
        if state != "active" or not result.get("token"):
            return self.async_abort(
                reason=state if state in ("denied", "blocked") else "expired"
            )
        step, saved, current = self._pair_target
        return await self.form(step, {**saved, "token": result["token"]}, current)
