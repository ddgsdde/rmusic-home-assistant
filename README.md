# R-Music for Home Assistant

![R-Music](custom_components/rmusic/brand/logo.png)

把 [R-Music](https://github.com/ddgsdde/Rmusic-Public) 的播放音区、家庭音箱和多房间组合接入 Home Assistant。集成与仪表盘卡片一次安装，播放与同步仍由 Core 负责。

[**用 HACS 一键添加**](https://my.home-assistant.io/redirect/hacs_repository/?owner=ddgsdde&repository=rmusic-home-assistant&category=integration) · [下载 ZIP](https://github.com/ddgsdde/rmusic-home-assistant/releases/latest/download/rmusic-home-assistant.zip) · [反馈问题](https://github.com/ddgsdde/rmusic-home-assistant/issues)

## 安装

1. 使用 Home Assistant 2025.12 或更高版本。在 HACS 中打开上方链接，确认添加自定义集成仓库，下载后重启 Home Assistant。也可将 ZIP 解压到 HA 配置目录，确认存在 `custom_components/rmusic/manifest.json`。两种方式任选一种。
2. 在 HA 的「设置 → 设备与服务 → 添加集成」选择 **R-Music**。填写 HA 能访问的 Core 地址，手动凭证留空。跨网络时启用 HTTPS 并验证证书。
3. 在 Mac、安卓或 Web 使用管理员账号打开「Core 设置 → 连接与访问 → 外部连接插件」，核对实例、来源和六位码，3 分钟内选择「允许」。集成会自动连接。旧 Core 仍可填写手动凭证。
4. 刷新浏览器，在仪表盘添加 **R-Music** 卡片，选择音区。卡片自动加载，无需另装前端插件。若一键链接无法打开，可在 HACS 自定义仓库中填写 `https://github.com/ddgsdde/rmusic-home-assistant`，类型选「集成」。

新授权仅允许读取与播放控制，有效期 365 天，可在同一页面撤销。「拒绝」结束本次请求，「拒绝并不再提醒」会屏蔽该实例，恢复后须重新发起。授权凭证保存在 HA 配置条目中，请妥善保管备份。

```yaml
type: custom:rmusic-card
entity: media_player.r_music_living_room
name: 客厅
background: cover
```

请替换成实际实体 ID。顶部默认显示当前歌曲封面（`cover`），切歌自动更新，缺图时显示渐变底色。也可在卡片编辑器中选择 Core 主图（`artwork`）或纯色（`none`）。Web 登录背景单独设置，浏览器不需要 Core 凭证。

从 1.0.0 升级时，旧配置 `background: core` 会自动改用歌曲封面。如需保留原图，请重新选择「Core 主图」。

## 点播和歌词

升级到 1.3.1 后，重启 Home Assistant 并刷新仪表盘。已有卡片无需重新配置。按需添加以下两张独立卡片，选择同一个播放实体即可联动。组合播放请选择组合实体。

```yaml
type: custom:rmusic-library-card
entity: media_player.living_room
```

点播卡支持搜索、浏览曲库、专辑、歌手、曲风、歌单和队列。点开歌曲后再选择立即播放、下一首或加入队列。封面由 Core 提供，通过 Home Assistant 代理读取。

```yaml
type: custom:rmusic-lyrics-card
entity: media_player.living_room
```

歌词卡按需读取当前歌曲。Core 提供逐字时间或增强 LRC 时，高亮按每个字词的实际时长匀速扫过，换行沿用 Web 唱片舞台的平滑跟随，已唱过的字保留高亮色并逐渐淡出。只有行时间的歌词逐行跟随，纯文本可自由滚动。支持切换译文，手动翻看后点「回到当前」恢复跟随。动画在浏览器内完成，卡片不可见时停止绘制，歌词正文不会写入实体历史。

## 播放与设备

- 每个音区对应一个 `media_player`。支持播放、暂停、停止、切歌、进度、随机、循环、队列和媒体浏览。可按歌曲 ID 播放、插队或追加，音源与账号权限由 Core 决定。
- 在支持同步的电脑和嵌入式网桥上使用 `media_player.join` 创建或扩展 2–4 个输出的组合。以发起音区为播放来源，组合为独立实体。用 `media_player.unjoin` 移出成员，选择组合或两成员中的任意一个会拆分组合。
- 组合实体控制播放，成员实体独立控制音量、静音及延迟。没有总音量。硬件模式仅控制设备，软件模式仅调整音区，固定或离线时禁用调节。设备重连后以实际回报为准。硬件档位从 0 开始，支持时显示 dB、网络往返时间和设备状态。
- 音频格式、采样率及位深取自曲目。设备未上报的遥测不会补造。集成不转发音频，不接管 DSP，不提供任意 URL 或 TTS 播放。

## 自动化

```yaml
action: rmusic.play_collection
target:
  entity_id: media_player.r_music_living_room
data:
  collection: daily
```

| 动作 | 参数 |
| --- | --- |
| `rmusic.play_collection` | `collection` 可选 daily、explore、favorites 或 playlist，最后一项需 `playlist_id`。播放会替换当前队列。 |
| `rmusic.search_and_play` | `query` 为关键词，可选 `provider` 音源 ID。播放首个可用结果。 |
| `rmusic.favorite` | `liked` 为 true 或 false，收藏或取消收藏当前曲目。 |
| `rmusic.set_step` | `step` 为硬件档位，最大值为设备报告的档位数减一。 |
| `rmusic.set_delay` | 目标为组合成员，`milliseconds` 范围为 −500 至 +500，下一次起播生效。 |

## English

Install the integration through the HACS custom repository link above, restart Home Assistant and add **R-Music** under Devices & Services. Enter the Core URL, leave the token blank and verify the six digits under Core settings → Connections → External plugins within three minutes. An administrator can allow read/control access for a year, decline, block, restore or revoke it there. Older servers accept a manual token. Refresh the dashboard and add the bundled R-Music card. Each zone is a media player. Group playback is separate from per-speaker volume, mute and delay. Music stays on your existing Core and outputs.

Use `custom:rmusic-library-card` for search, browsing and queue actions, and `custom:rmusic-lyrics-card` for synchronized lyrics and translations. Select the same player entity on each card. Restart Home Assistant and reload the dashboard after upgrading.

The lyrics card uses Core word timestamps or enhanced LRC for a linear highlight and follows the Web record stage’s smooth line motion. Completed words keep their highlight as the line fades. Line-only lyrics follow line timestamps. Animation runs in the browser and stops when the card is hidden.

[MIT License](LICENSE) · This repository contains the independent Home Assistant integration and card. R-Music Core and artwork are distributed separately.
