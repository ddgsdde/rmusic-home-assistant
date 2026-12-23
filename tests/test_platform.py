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

    async def test_library_drill_down(self):
        self.p.read = AsyncMock(side_effect=[
            {"items": [{"name":"Artist", "id":"local:x"}], "total":101},
            {"items": [{"id":"a", "title":"Song", "artist":"Artist"}], "total":1},
            {"facets":{"genre":[{"value":"r&b", "count":1}]}},
            {"items":[], "total":0},
        ])
        browse = self.p.async_browse_media
        listing = (await browse("rmusic_folder", "artists:saved:0")).as_dict()
        self.p.read.assert_awaited_with("library/artists", view="saved", storage="owned", offset=0, limit=100)
        row, more = listing["children"]
        self.assertEqual(more["media_content_id"], "artists:saved:100")
        tracks = await browse("rmusic_folder", row["media_content_id"])
        self.p.read.assert_awaited_with("library/tracks", artist_id="local:x", storage="owned", offset=0, limit=100)
        self.assertEqual(tracks.children[0].media_content_id, "a")
        genres = await browse("rmusic_folder", "genres")
        await browse("rmusic_folder", genres.children[0].media_content_id)
        self.p.read.assert_awaited_with("library/tracks", focus='{"genre": "r&b"}', storage="owned", offset=0, limit=100)
        self.p.api.call.assert_not_called()

    async def test_browse_cover_proxy(self):
        self.p.entity_id = "media_player.qa"
        self.p.api.picture = AsyncMock(return_value=(b"cover", "image/jpeg"))
        self.p.get_browse_image_url = lambda kind, token: token
        token = self.p._thumbnail("/api/v1/covers/id")
        self.assertEqual((None,None),await self.p.async_get_browse_image("rmusic_cover", "/settings"))
        self.p.api.picture.assert_not_called()
        self.assertEqual((b"cover","image/jpeg"),await self.p.async_get_browse_image("rmusic_cover", token))
        self.p.api.picture.assert_awaited_once_with("/api/v1/covers/id")

    async def test_current_lyrics(self):
        self.assertEqual((await self.p.async_current_lyrics())["lines"], [])
        self.p.z["track"] = {"id":"test:1"}
        self.p.read = AsyncMock(return_value={
            "word_timing":[{"time":2.1,"text":"Demo","words":[{}]}],
            "offset_ms":230, "match":{"private":True}
        })
        doc = await self.p.async_current_lyrics()
        self.assertEqual(doc["track_id"], "test:1")
        self.assertEqual(doc["lines"], [{"time":2.1,"text":"Demo"}])
        self.assertEqual(doc["offset_ms"], 230)
        self.assertNotIn("match", doc)

    async def test_word_lyrics_keep_timing_and_only_public_fields(self):
        self.p.z["track"] = {"id": "test:1"}
        word = {"time": 2.1, "duration": 0.36, "text": "夜"}
        self.p.read = AsyncMock(return_value={
            "word_timing": [
                {"time": 2.1, "text": "夜", "words": [{**word, "internal": True}]},
                {"time": 3.0, "text": "风", "words": [{**word, "duration": -1}]},
                None,
            ],
            "text": "[00:02.10]夜\n[00:03.00]风\n[00:04.00]雨",
            "translations": [{"text": "[00:02.10]Night"}],
        })
        doc = await self.p.async_current_lyrics()
        self.assertEqual(doc["lines"][0]["words"], [word])
        self.assertEqual(doc["lines"][1], {"time": 3.0, "text": "风"})
        self.assertIn("雨", doc["text"])
        self.assertEqual(doc["translation"], "[00:02.10]Night")
        self.p.z.update(mode="fixed", limit=100, master=False, endpoint_id="e",
                        bridge=None, rtt=None, delay=0, detail={}, telemetry={})
        self.assertNotIn("words", self.p.extra_state_attributes)

    async def test_small_seek_is_published_without_sending_every_tick(self):
        from custom_components.rmusic.coordinator import progress_changed

        zone = {"position": 37.0, "updated_at": 1_800_000_000_000, "status": "playing"}
        tick = {"position": 38.02, "updated_at": zone["updated_at"] + 1000}
        self.assertFalse(progress_changed(zone, tick))
        self.assertTrue(progress_changed(zone, {**tick, "position": 36.0}))
        self.assertTrue(progress_changed(zone, {**tick, "status": "paused"}))
        self.assertTrue(progress_changed(zone, {"position": 45.0}))

    async def test_cdn_artwork_always_uses_core(self):
        self.p.z["track"] = {"id":"a","cover_url":"https://public.example/art/cover.jpg?n=1"}
        self.p.api.picture = AsyncMock(return_value=(b"cover","image/jpeg"))
        await self.p.async_get_media_image()
        self.p.api.picture.assert_awaited_once_with(
            "/api/v1/artwork/81ee3d22940aa12d86d232cb98b4c40c26bc7922bc321a726f91837be17b7d79"
        )
