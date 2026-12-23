"""Player entities follow Core zone ownership; groups never publish master gain."""

from collections import OrderedDict
import json
from hashlib import sha256
from datetime import datetime, timezone
from uuid import uuid4
from homeassistant.components.media_player import (
    MediaPlayerEntity,
    MediaPlayerEntityFeature as F,
    MediaPlayerState,
    MediaType,
    MediaPlayerEnqueue,
    BrowseMedia,
    SearchMedia,
)
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from .api import key, CoreError
from .const import DOMAIN

TRANSPORT = (
    F.PLAY
    | F.STOP
    | F.PAUSE
    | F.NEXT_TRACK
    | F.PREVIOUS_TRACK
    | F.SEEK
    | F.SHUFFLE_SET
    | F.REPEAT_SET
    | F.PLAY_MEDIA
    | F.MEDIA_ENQUEUE
    | F.CLEAR_PLAYLIST
    | F.BROWSE_MEDIA
    | F.SEARCH_MEDIA
)


async def async_setup_entry(hass, entry, async_add_entities):
    hub = entry.runtime_data

    @callback
    def discover():
        players = []
        for zid in hub.data.keys() - hub.entities.keys():
            hub.entities[zid] = player = Player(hub, zid)
            players.append(player)
        if players:
            async_add_entities(players)

    discover()
    entry.async_on_unload(hub.async_add_listener(discover))


def folder(title, ref, children=None, thumbnail=None):
    return BrowseMedia(
        media_class="directory",
        thumbnail=thumbnail,
        media_content_id=ref,
        media_content_type="rmusic_folder",
        title=title,
        can_play=False,
        can_expand=True,
        can_search=True,
        children=children,
    )


def core_cover(path):
    # Match media_assets::register. Never pass credentials to an artwork CDN.
    if path and path.startswith("https://"):
        return "/api/v1/artwork/" + sha256(path.encode()).hexdigest()
    return path


def item(track, ref=None, thumbnail=None):
    return BrowseMedia(
        media_class="track",
        thumbnail=thumbnail,
        media_content_id=ref or track["id"],
        media_content_type=MediaType.MUSIC,
        title=" · ".join(
            filter(None, (track.get("title") or "—", track.get("artist")))
        ),
        can_play=track.get("available") is not False,
        can_expand=False,
    )


def lyric_lines(timing):
    """Pass only display fields. Bad word timing must not hide a readable line."""
    if not isinstance(timing, list):
        return []
    rows = []
    remaining = 12_000
    for line in timing[:3000]:
        if not isinstance(line, dict):
            continue
        at, text = line.get("time"), line.get("text")
        if (type(at) not in (int, float) or not 0 <= at <= 86400
                or not isinstance(text, str) or not text.strip()):
            continue
        row = {"time": at, "text": text}
        rows.append(row)
        words = line.get("words")
        if not isinstance(words, list) or not 0 < len(words) <= min(500, remaining):
            continue
        clean = []
        previous = at
        for word in words:
            if not isinstance(word, dict):
                break
            start, duration, part = word.get("time"), word.get("duration"), word.get("text")
            if (type(start) not in (int, float) or type(duration) not in (int, float)
                    or not previous <= start <= 86400 or not 0 <= duration <= 86400 - start
                    or not isinstance(part, str) or not part):
                break
            clean.append({"time": start, "duration": duration, "text": part})
            previous = start
        else:
            if "".join(w["text"] for w in clean).strip() == text.strip():
                row["words"] = clean
                remaining -= len(clean)
    return rows


class Player(CoordinatorEntity, MediaPlayerEntity):
    _attr_has_entity_name = False
    _attr_media_content_type = MediaType.MUSIC
    _attr_media_image_remotely_accessible = False

    def __init__(self, hub, zid):
        super().__init__(hub, context=zid)
        self._covers = OrderedDict()
        self.lyric_revision = 0
        self.zid = zid
        self.path = "zones/" + key(zid)
        self.api = hub.api
        self._attr_unique_id = hub.entry.entry_id + "_" + zid
        self._attr_device_info = {
            "identifiers": {(DOMAIN, hub.entry.entry_id)},
            "manufacturer": "R-Music",
            "model": "Core",
            "name": hub.entry.title,
            "configuration_url": hub.api.base,
        }

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        # Entity IDs become known one at a time during first setup.
        self.coordinator.link_entities()

    @property
    def z(self):
        return self.coordinator.data.get(self.zid, {})

    @property
    def song(self):
        return self.z.get("track") or {}

    @property
    def name(self):
        return self.z.get("name", self.zid)

    @property
    def available(self):
        return super().available and bool(self.z.get("online"))

    @property
    def state(self):
        return {
            "playing": MediaPlayerState.PLAYING,
            "paused": MediaPlayerState.PAUSED,
        }.get(self.z.get("status"), MediaPlayerState.IDLE)

    @property
    def supported_features(self):
        z = self.z
        if not z:
            return F(0)
        flags = F(0) if z["parent"] else TRANSPORT
        if z["eligible"] or z["group"] or z["parent"]:
            flags |= F.GROUPING
        if z["allow"]["volume"]:
            flags |= F.VOLUME_SET | F.VOLUME_STEP
        if z["allow"]["muted"]:
            flags |= F.VOLUME_MUTE
        return flags

    @property
    def volume_level(self):
        return self.z.get("level")

    @property
    def is_volume_muted(self):
        return self.z.get("mute")

    @property
    def shuffle(self):
        return self.z.get("shuffle")

    @property
    def repeat(self):
        return self.z.get("repeat")

    @property
    def media_title(self):
        return self.song.get("title")

    @property
    def media_artist(self):
        return self.song.get("artist")

    @property
    def media_album_name(self):
        return self.song.get("album")

    @property
    def media_album_artist(self):
        return self.song.get("album_artist")

    @property
    def media_track(self):
        return self.song.get("track_number")

    @property
    def media_content_id(self):
        return self.song.get("id")

    @property
    def media_image_url(self):
        return core_cover(self.song.get("cover_url"))

    async def async_get_media_image(self):
        path, track_id = self.media_image_url, self.media_content_id
        image = await self.api.picture(path)
        if image[0] or not track_id:
            return image
        try:
            row = await self.api.call("library/tracks/" + key(track_id))
        except CoreError:
            return image
        fallback = core_cover(row.get("cover_url"))
        if fallback and fallback != path:
            return await self.api.picture(fallback)
        return image

    @property
    def media_position(self):
        return self.z.get("position")

    @property
    def media_position_updated_at(self):
        stamp = self.z.get("updated_at")
        if isinstance(stamp, (float, int)):
            return datetime.fromtimestamp(
                stamp / (1000 if stamp > 1e11 else 1), timezone.utc
            )
        return None

    @property
    def media_duration(self):
        return int(self.song.get("duration") or 0) or None

    @property
    def group_members(self):
        z = self.z
        group = z.get("group")
        if z.get("parent"):
            group = next(
                (
                    t["group"]
                    for t in self.coordinator.data.values()
                    if (t["group"] or {}).get("id") == z["parent"]
                ),
                None,
            )
        if not group:
            return None
        order = [group["zone_id"], *group["zone_ids"]]
        return [
            p.entity_id
            for k in order
            if (p := self.coordinator.entities.get(k)) and p.entity_id
        ]

    @property
    def extra_state_attributes(self):
        z = self.z
        if not z:
            return {}
        attrs = {
            "rmusic": True,
            "lyric_revision": self.lyric_revision,
            "volume_mode": z["mode"],
            "volume_max": z["limit"],
            "group_output": z["master"],
            "group_member": bool(z["parent"]),
            "endpoint_id": z["endpoint_id"],
            "queue_index": z.get("queue_index"),
            "queue_length": z.get("queue_length"),
            "bridge_version": z["bridge"],
            "network_rtt_ms": z["rtt"],
            "delay_ms": z["delay"],
            "background_entity": getattr(
                getattr(self.coordinator, "background", None), "entity_id", None
            ),
        }
        attrs.update(
            {
                k: self.song.get(k)
                for k in ("format", "source", "sample_rate", "bit_depth")
            }
        )
        attrs.update(
            {
                k: z["detail"].get(k)
                for k in ("display_unit", "step_count", "step_index", "gain_db")
            }
        )
        attrs.update(
            {
                k: z["telemetry"].get(k)
                for k in ("firmware", "buffer_ms", "underruns", "wifi_rssi_dbm")
            }
        )
        return {k: v for k, v in attrs.items() if v is not None}

    async def run(self, operation):
        async with self.coordinator.commands:
            try:
                await operation()
            except CoreError as e:
                raise HomeAssistantError(str(e)) from e
            finally:
                await self.coordinator.async_refresh()

    async def send(self, action="", body=None, verb="POST"):
        if self.z.get("parent"):
            raise HomeAssistantError("Select the group for playback")
        await self.run(lambda: self.api.call(self.path + action, verb, body or {}))

    async def adjust(self, field, value):
        snapshot = self.z
        await self.run(lambda: self.api.adjust(snapshot, field, value))

    async def async_media_play(self):
        await self.send("/play")

    async def async_media_pause(self):
        await self.send("/pause")

    async def async_media_stop(self):
        await self.send("/stop")

    async def async_media_next_track(self):
        await self.send("/next")

    async def async_media_previous_track(self):
        await self.send("/previous")

    async def async_media_seek(self, position):
        await self.send("/seek", {"position": position})

    async def async_clear_playlist(self):
        await self.send("/queue", verb="DELETE")

    async def async_set_repeat(self, repeat):
        await self.send(body={"repeat": str(repeat)}, verb="PATCH")

    async def async_set_shuffle(self, shuffle):
        await self.send(body={"shuffle": shuffle}, verb="PATCH")

    async def async_mute_volume(self, mute):
        await self.adjust("muted", mute)

    async def async_set_volume_level(self, volume):
        await self.adjust("volume", volume)

    async def async_set_delay(self, milliseconds):
        await self.adjust("delay_ms", milliseconds)

    async def async_set_step(self, step):
        n = (self.z["detail"].get("step_count") or 0) - 1
        if not 0 <= step <= n or n <= 0:
            raise HomeAssistantError(
                "Hardware step unavailable or outside device range"
            )
        await self.async_set_volume_level(step / n)

    async def increment(self, sign):
        n = (self.z["detail"].get("step_count") or 0) - 1
        delta = 1 / n if n > 0 else 0.02
        await self.async_set_volume_level(
            max(0, min(self.z["limit"], self.volume_level + sign * delta))
        )

    async def async_volume_up(self):
        await self.increment(1)

    async def async_volume_down(self):
        await self.increment(-1)

    async def async_favorite(self, liked):
        if not self.media_content_id:
            raise HomeAssistantError("No current track")
        await self.run(
            lambda: self.api.call(
                "favorites/" + key(self.media_content_id), "PUT", {"liked": liked}
            )
        )

    async def async_join_players(self, group_members):
        ids = {
            p.entity_id: z for z, p in self.coordinator.entities.items() if p.entity_id
        }
        group = self.z.get("group")
        zones = list(group["zone_ids"] if group else [self.zid])
        for entity in group_members:
            other = ids.get(entity)
            if other in zones:
                continue
            if (
                not other
                or self.coordinator.data.get(other, {}).get("parent")
                or not self.coordinator.data.get(other, {}).get("eligible")
            ):
                raise HomeAssistantError("Select a compatible bridge on this Core")
            zones.append(other)
        if (
            not 2 <= len(zones) <= 4
            or self.z.get("parent")
            or (not group and not self.z["eligible"])
        ):
            raise HomeAssistantError("Select 2–4 independent outputs")
        if group:
            await self.run(
                lambda: self.api.call(
                    "device-groups/" + key(group["id"]),
                    "PUT",
                    {
                        "name": group["name"],
                        "zone_ids": zones,
                        "expected_revision": group["revision"],
                    },
                )
            )
        else:
            await self.run(
                lambda: self.api.call(
                    "device-groups",
                    "POST",
                    {
                        "request_id": str(uuid4()),
                        "name": (self.name + " + " + str(len(zones) - 1))[:80],
                        "zone_ids": zones,
                        "source_zone_id": self.zid,
                    },
                )
            )

    async def async_unjoin_player(self):
        g = self.z.get("group") or next(
            (
                d["group"]
                for d in self.coordinator.data.values()
                if (d["group"] or {}).get("id") == self.z.get("parent") and d["group"]
            ),
            None,
        )
        if not g:
            raise HomeAssistantError("No active group")
        path = "device-groups/" + key(g["id"])
        if self.zid == g["zone_id"] or len(g["zone_ids"]) == 2:
            await self.run(lambda: self.api.call(path, "DELETE"))
        else:
            await self.run(
                lambda: self.api.call(
                    path,
                    "PUT",
                    {
                        "name": g["name"],
                        "zone_ids": [z for z in g["zone_ids"] if z != self.zid],
                        "expected_revision": g["revision"],
                    },
                )
            )

    async def read(self, path, **params):
        try:
            return await self.api.call(path, **params)
        except CoreError as e:
            raise HomeAssistantError(str(e)) from e

    async def replace(self, ids):
        if not ids or self.z.get("parent"):
            raise HomeAssistantError("No playable tracks or group member selected")

        async def start():
            z = await self.api.call(
                self.path + "/queue",
                "PUT",
                {"track_ids": ids, "queue_index": 0},
                view="state",
            )
            if z.get("status") != "playing" and not z.get("preparing"):
                await self.api.call(self.path + "/play", "POST", {})

        await self.run(start)

    async def async_play_media(self, media_type, media_id, enqueue=None, **kw):
        if (
            kw.get("announce")
            or media_type not in ("music", "track", "rmusic")
            or "://" in media_id
        ):
            raise HomeAssistantError("Use a Core track ID")
        if media_id.startswith("queue:"):
            try:
                _, revision, epoch, index = media_id.split(":")
                index = int(index)
            except ValueError as err:
                raise HomeAssistantError("Refresh the queue") from err
            await self.read(
                self.path + "/queue",
                offset=index,
                limit=1,
                revision=revision,
                epoch=epoch,
            )
            return await self.send("/play", {"queue_index": index})
        if enqueue in (
            MediaPlayerEnqueue.NEXT,
            MediaPlayerEnqueue.PLAY,
            MediaPlayerEnqueue.ADD,
        ):
            data = {"track_ids": [media_id]}
            if enqueue != MediaPlayerEnqueue.ADD:
                data["play_next"] = True
            if self.z.get("parent"):
                raise HomeAssistantError("Select the group")

            async def insert():
                z = await self.api.call(
                    self.path + "/queue", "POST", data, view="state"
                )
                if enqueue == MediaPlayerEnqueue.PLAY:
                    await self.api.call(
                        self.path + "/play",
                        "POST",
                        {"queue_index": z["queue_index"] + 1 if z.get("track") else 0},
                    )

            return await self.run(insert)
        await self.replace([media_id])

    async def collection(self, name, pid=None):
        if name in ("daily", "explore"):
            return [
                t["id"]
                for t in (await self.read("recommendations/" + name))["items"]
                if t.get("available", True)
            ]
        if name == "playlist" and not pid:
            raise HomeAssistantError("playlist_id required")
        return (
            await self.read(
                "favorites" if name == "favorites" else "playlists/" + key(pid)
            )
        )["track_ids"]

    async def async_play_collection(self, collection, playlist_id=None):
        await self.replace(await self.collection(collection, playlist_id))

    async def find(self, text, provider=None):
        if not text.strip():
            return []
        if provider:
            return (await self.read("providers/" + key(provider) + "/search", q=text))[
                "items"
            ]
        return (await self.read("library/tracks", q=text, limit=50))["items"]

    async def async_search_and_play(self, query, provider=None):
        songs = await self.find(query, provider)
        await self.replace([x["id"] for x in songs if x.get("available", True)][:1])

    def _thumbnail(self, path):
        # Only proxy cover references returned by this Core, never URLs supplied by a card.
        if not path or not self.entity_id:
            return None
        path = core_cover(path)
        token = self._covers.get(path)
        if not token:
            token = uuid4().hex
            self._covers[path] = token
            if len(self._covers) > 512:
                self._covers.popitem(last=False)
        else:
            self._covers.move_to_end(path)
        return self.get_browse_image_url("rmusic_cover", token)

    async def async_get_browse_image(
        self, media_content_type, media_content_id, media_image_id=None
    ):
        if media_content_type == "rmusic_cover":
            path = next((p for p, k in self._covers.items() if k == media_content_id), None)
            if path:
                return await self.api.picture(path)
        return None, None

    def _track(self, track, ref=None):
        return item(track, ref, self._thumbnail(track.get("cover_url")))

    async def async_current_lyrics(self):
        # Read on demand. HA records a small revision number, never the lyrics.
        track_id = self.media_content_id
        if not track_id:
            return {"track_id": None, "lines": []}
        path = "library/tracks/" + key(track_id) + "/lyrics"
        doc = await self.read(path)
        translation = doc.get("translation") or next(
            (entry["text"] for entry in doc.get("translations") or []
             if isinstance(entry, dict) and entry.get("text")), ""
        )
        return {
            "track_id": track_id,
            "offset_ms": doc.get("offset_ms", 0),
            "lines": lyric_lines(doc.get("word_timing")),
            # Partially timed documents still need the other lines and inline LRC markers.
            "text": (doc.get("text") or "")[:200000],
            "translation": translation[:200000],
        }

    async def async_search_media(self, query):
        ref = query.media_content_id or ""
        provider = ref.split(":", 2)[1] if ref.startswith("source:") else None
        return SearchMedia(
            result=[self._track(t) for t in await self.find(query.search_query, provider)]
        )

    async def async_browse_media(self, media_content_type=None, media_content_id=None):
        ref = media_content_id or "root"
        children = []
        if ref == "root":
            dirs = [
                ("全部音乐", "library::0"),
                ("本地音乐", "library:local:0"),
                ("专辑", "albums::0"),
                ("歌手", "artists::0"),
                ("收藏歌手", "artists:saved:0"),
                ("曲风", "genres"),
                ("播放队列", "queue:0"),
                ("我的歌单", "lists"),
                ("我喜欢", "favorites"),
                ("每日推荐", "daily"),
                ("歌曲探索", "explore"),
            ]
            try:
                for p in (await self.read("plugins"))["items"]:
                    if (
                        p.get("enabled")
                        and p.get("kind", "source") == "source"
                        and "resolve" in p.get("capabilities", [])
                    ):
                        dirs.append(
                            (p.get("name") or p["id"], "source:" + p["id"] + ":0")
                        )
            except HomeAssistantError:
                pass
            children = [folder(*pair) for pair in dirs]
        elif ref == "genres":
            page = await self.read("library/facets", view="genres", storage="owned")
            children = [
                folder(f"{g['value']} · {g['count']} 首", f"genre:{g['value']}:0")
                for g in page["facets"]["genre"]
            ]
        elif ref == "lists":
            children = [
                folder(p["name"], "list:" + p["id"] + ":0")
                for p in (await self.read("playlists"))["items"]
            ]
        elif ref in ("daily", "explore"):
            children = [
                self._track(t) for t in (await self.read("recommendations/" + ref))["items"]
            ]
        else:
            if ref == "favorites":
                fav = await self.read("favorites")
                if not fav["track_ids"]:
                    return folder("R-Music", ref, [])
                ref = "list:" + fav["id"] + ":0"
            kind, value, offset = ref.partition(":")[0], "", 0
            try:
                stem, number = ref.rsplit(":", 1)
                value = stem.partition(":")[2]
                offset = max(0, int(number))
            except ValueError as e:
                raise HomeAssistantError("Invalid page") from e
            if kind == "queue":
                params = {}
                if value:
                    revision, epoch = value.split(":", 1)
                    params = dict(revision=revision, epoch=epoch)
                page = await self.read(
                    self.path + "/queue", offset=offset, limit=100, **params
                )
                stem = f"queue:{page['revision']}:{page['epoch']}"
            elif kind == "list":
                page = await self.read(
                    "playlists/" + key(value) + "/tracks", offset=offset, limit=100
                )
            elif kind in ("albums", "artists"):
                params = {"storage": "owned", "offset": offset, "limit": 100}
                if kind == "artists" and value == "saved":
                    params["view"] = "saved"
                page = await self.read("library/" + kind, **params)
                children = [
                    folder(
                        " · ".join(filter(None, [row.get("title") or row.get("name"), row.get("artist")])),
                        f"{kind[:-1]}:{row['id']}:0",
                        thumbnail=self._thumbnail(row.get("cover_url") or row.get("image_url")),
                    )
                    for row in page["items"]
                ]
                if offset + 100 < page["total"]:
                    children.append(folder("下一页", stem + ":" + str(offset + 100)))
                return folder("R-Music", ref, children)
            elif kind in ("album", "artist", "genre"):
                scope = (
                    {"focus": json.dumps({"genre": value}, ensure_ascii=False)}
                    if kind == "genre" else {kind + "_id": value}
                )
                page = await self.read(
                    "library/tracks", storage="owned", offset=offset, limit=100, **scope
                )
            elif kind in ("library", "source"):
                page = await self.read(
                    "library/tracks", source=value, offset=offset, limit=100
                )
            else:
                raise HomeAssistantError("Unknown directory")
            children = [
                self._track(t, stem + ":" + str(offset + i) if kind == "queue" else None)
                for i, t in enumerate(page["items"])
            ]
            if offset + 100 < page["total"]:
                children.append(folder("下一页", stem + ":" + str(offset + 100)))
        return folder("R-Music", ref, children)
