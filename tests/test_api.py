"""Transport, media proxy and exclusive volume routing."""

import importlib.util
from pathlib import Path
import unittest
from unittest.mock import AsyncMock
import aiohttp
from aiohttp import web

spec = importlib.util.spec_from_file_location(
    "api", Path(__file__).resolve().parents[1] / "custom_components/rmusic/api.py"
)
api = importlib.util.module_from_spec(spec)
spec.loader.exec_module(api)


class RouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.writes = []
        self.groups = []
        self.z = {"id": "z", "endpoint_id": "e", "volume": 0.25, "muted": False}
        self.dev = {
            "id": "e",
            "online": True,
            "device_volume": {
                "value": 0.8,
                "supported": True,
                "muted": False,
                "mute_supported": True,
                "step_count": 51,
            },
            "capabilities": {"device_mute_v1": True},
            "output_config": {"volume_control": "device"},
        }
        self.app = web.Application()
        self.app.router.add_route("*", "/prefix/api/v1/{path:.*}", self.handler)
        runner = web.AppRunner(self.app)
        await runner.setup()
        self.addAsyncCleanup(runner.cleanup)
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        session = aiohttp.ClientSession()
        self.addAsyncCleanup(session.close)
        self.api = api.Core(
            session,
            dict(
                url=f"http://127.0.0.1:{runner.addresses[0][1]}/prefix/api/v1/",
                token="fixture",
            ),
        )

    async def handler(self, req):
        path = req.match_info["path"]
        if path == "events":
            assert (
                req.query["ticket"] == "temporary"
                and "Authorization" not in req.headers
            )
            ws = web.WebSocketResponse()
            await ws.prepare(req)
            await ws.send_json({"type": "zones_changed"})
            await ws.close()
            return ws
        assert req.headers["Authorization"] == "Bearer fixture"
        if path == "events/ticket":
            return web.json_response({"ticket": "temporary"})
        if path == "art":
            if req.headers.get("If-None-Match"):
                return web.Response(status=304)
            return web.Response(
                body=b"png", content_type="image/png", headers={"ETag": '"version"'}
            )
        if req.method != "GET":
            self.writes.append((req.method, path, await req.json()))
            return web.Response(status=204)
        if path == "zones":
            assert req.query["view"] == "state"
        return web.json_response(
            {
                "items": {
                    "endpoints": [self.dev],
                    "zones": [self.z],
                    "device-groups": self.groups,
                }[path]
            }
        )

    async def current(self):
        return (await self.api.snapshot())["z"]

    def test_invalid_urls(self):
        for url in (
            "ftp://host",
            "http://a:b@host",
            "http://host?access=sample",
            "http://host:x",
        ):
            with self.assertRaises(ValueError):
                api.clean_url(url)

    async def test_endpoint_rename(self):
        self.z["name"] = "ESP32 AirPlay"
        self.dev["name"] = "次卧音响"
        self.assertEqual("次卧音响", (await self.current())["name"])
        self.dev["name"] = "客厅"
        self.assertEqual("客厅", (await self.current())["name"])
        self.dev["name"] = "  "
        self.assertEqual("ESP32 AirPlay", (await self.current())["name"])
        self.dev.update(kind="group", name="unrelated")
        self.groups = [{"id":"g", "name":"全屋", "zone_id":"z"}]
        self.assertEqual("全屋", (await self.current())["name"])

    async def test_hw(self):
        row = await self.current()
        self.assertEqual(0.8, row["level"])
        await self.api.adjust(row, "muted", True)
        await self.api.adjust(row, "volume", 0.5)
        self.assertEqual(
            self.writes,
            [
                ("PUT", "outputs/e/volume", {"muted": True}),
                ("PUT", "outputs/e/volume", {"value": 0.5}),
            ],
        )

    async def test_software_limit(self):
        self.dev["output_config"] = dict(volume_control="software", volume_max=0.5)
        row = await self.current()
        self.assertEqual(0.25, row["level"])
        await self.api.adjust(row, "muted", False)
        with self.assertRaises(api.CoreError):
            await self.api.adjust(row, "volume", 0.6)
        self.assertEqual(self.writes, [("PATCH", "zones/z", {"muted": False})])

    async def test_recheck(self):
        row = await self.current()
        self.dev["device_volume"]["step_count"] = 41
        with self.assertRaises(api.CoreError):
            await self.api.adjust(row, "volume", 0.1)
        self.dev["output_config"]["volume_control"] = "software"
        with self.assertRaises(api.CoreError):
            await self.api.adjust(row, "muted", True)
        self.assertFalse(self.writes)

    async def test_offline_and_fixed(self):
        self.dev["online"] = False
        self.assertIsNone((await self.current())["level"])
        self.dev.update(online=True, output_config=dict(volume_control="fixed"))
        self.assertFalse(any((await self.current())["allow"].values()))

    async def test_mute_capability(self):
        self.dev["capabilities"] = {}
        row = await self.current()
        self.assertIsNone(row["mute"])
        with self.assertRaises(api.CoreError):
            await self.api.adjust(row, "muted", True)
        self.assertFalse(self.writes)

    async def test_member(self):
        self.groups = [
            dict(
                id="g",
                zone_id="master",
                members=[
                    dict(
                        zone_id="z",
                        online=True,
                        volume_control="software",
                        volume=0.4,
                        muted=True,
                        delay_ms=5,
                    )
                ],
            )
        ]
        row = await self.current()
        await self.api.adjust(row, "muted", False)
        await self.api.adjust(row, "delay_ms", -12)
        self.assertEqual(
            self.writes,
            [
                ("PATCH", "device-groups/g/members/z/volume", {"muted": False}),
                ("PATCH", "device-groups/g/members/z/delay", {"delay_ms": -12}),
            ],
        )

    async def test_group_no_master_volume(self):
        self.dev.update(kind="group")
        self.assertFalse(any((await self.current())["allow"].values()))

    async def test_proxy(self):
        cache = {}
        first = await self.api.picture("/api/v1/art", cache)
        self.assertEqual(first, (b"png", "image/png"))
        self.assertIs(first, await self.api.picture("/api/v1/art", cache))
        self.assertEqual(
            (None, None), await self.api.picture("https://outside.invalid/cover")
        )

    async def test_socket(self):
        self.assertEqual(
            [x async for x in self.api.events()], [{"type": "zones_changed"}]
        )
