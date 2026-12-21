"""Entity tests with actual Home Assistant types."""

from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase, skipUnless
from unittest.mock import AsyncMock
from importlib.util import find_spec
import sys
from pathlib import Path


@skipUnless(find_spec("homeassistant"), "Requires Home Assistant")
class PlaybackTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        self.addCleanup(sys.path.pop, 0)
        from custom_components.rmusic import media_player as mp

        self.mp = mp
        hub = SimpleNamespace(
            data={
                "z": {"parent": None, "queue_index": 5, "queue_length": 22, "queue": []}
            },
            api=SimpleNamespace(
                base="http://localhost", call=AsyncMock(return_value={})
            ),
            entry=SimpleNamespace(entry_id="id", title="R-Music"),
        )
        self.p = mp.Player(hub, "z")

        async def run(op):
            await op()

        self.p.run = run

    async def test_enqueue(self):
        await self.p.async_play_media(
            "music", "local:1", enqueue=self.mp.MediaPlayerEnqueue.NEXT
        )
        self.p.api.call.assert_awaited_once_with(
            "zones/z/queue",
            "POST",
            {"track_ids": ["local:1"], "play_next": True},
            view="state",
        )

    async def test_queue_guard(self):
        await self.p.async_play_media("music", "queue:4:token:8")
        self.assertEqual(
            self.p.api.call.await_args_list[0].kwargs,
            dict(offset=8, limit=1, revision="4", epoch="token"),
        )

    async def test_browse(self):
        self.p.api.call.return_value = {"items": []}
        root = await self.p.async_browse_media()
        self.assertGreaterEqual(len(root.children), 7)

    async def test_empty_favorites(self):
        self.p.api.call.return_value = {"track_ids": []}
        self.assertFalse(
            (await self.p.async_browse_media(media_content_id="favorites")).children
        )
