// R-Music dashboard. All control goes through Home Assistant, never a browser token.
(() => {
  if (customElements.get("rmusic-card")) return;
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const icon = (name) => '<ha-icon icon="mdi:' + name + '"></ha-icon>';
  const label = (s) => {
    const value = s.attributes.friendly_name || s.entity_id;
    return value.replace(/^(.+?)\s+\1$/u, "$1");
  };
  const language = (hass) =>
    (hass?.language || navigator.language).startsWith("zh");
  const players = (hass) =>
    Object.values(hass.states).filter(
      (s) => s.attributes.rmusic && s.entity_id.startsWith("media_player."),
    );
  const time = (n) =>
    Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
  const btn = (action, image, title, disabled = false) =>
    '<button type="button" data-action="' +
    action +
    '" aria-label="' +
    esc(title) +
    '" title="' +
    esc(title) +
    '" ' +
    (disabled ? "disabled" : "") +
    ">" +
    icon(image) +
    "</button>";
  const style = `
:host{display:block;--ink:var(--primary-text-color,#142238);--sub:var(--secondary-text-color,#697b91);--accent:var(--primary-color,#2667ed);--wash:color-mix(in srgb,var(--accent) 10%,transparent);--rule:var(--divider-color,#dfe7f3);font:14px/1.45 var(--primary-font-family,system-ui);color:var(--ink);font-variant-numeric:tabular-nums}
*{box-sizing:border-box}ha-card{display:block;overflow:hidden;border-radius:var(--rmusic-radius,21px);background:var(--card-background-color,white);container-type:inline-size}
header{position:relative;isolation:isolate;overflow:hidden;padding:21px;color:#fff;background:linear-gradient(125deg,#112945,#347dbe);min-height:158px;display:flex;flex-direction:column;justify-content:space-between;gap:24px}
header>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;filter:blur(2.5px);transform:scale(1.06);z-index:-2}header:after{position:absolute;content:"";inset:0;background:linear-gradient(105deg,#08172eaa,transparent 85%),linear-gradient(#07172d82,transparent 43%,#051225cc);z-index:-1}
.flex,section,footer,.gain,.adjust{display:flex;align-items:center;gap:10px}.text{flex:1;min-width:0}b,small{display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-align:left}b{font-size:15px;font-weight:600}small{color:var(--sub);font-size:12px;margin-top:3px}header small{color:#e0ecff}header b{font-size:19px}header .flex:first-child b{font-size:13px;font-weight:530}
button{display:inline-grid;place-items:center;cursor:pointer;color:inherit;border:0;border-radius:12px;width:38px;height:38px;font:inherit;background:transparent;transition:background .2s,transform .16s;flex-shrink:0}
button:hover{background:var(--wash)}button:active{transform:scale(.94)}button:disabled,input:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid var(--accent)}ha-icon{--mdc-icon-size:20px}
header button{background:#ffffff22;border-radius:50%}header button:hover{background:#ffffff33}header .main button{background:white;color:#1c365b;width:46px;height:46px}header .main ha-icon{--mdc-icon-size:26px}
.cover{width:53px;height:53px;object-fit:cover;border-radius:10px;background:#ffffff18;box-shadow:0 3px 15px #06132536}
section{justify-content:center;padding:11px 16px 5px}section button{color:var(--sub)}section span{font-size:12px;color:var(--sub)}
input[type=range]{appearance:none;cursor:pointer;min-width:36px;width:100%;height:32px;flex:1;margin:0;background:transparent;accent-color:var(--accent)}
input[type=range]::-webkit-slider-runnable-track{border-radius:6px;background:linear-gradient(90deg,var(--accent) var(--p),var(--rule) var(--p));height:5px}input[type=range]::-webkit-slider-thumb{appearance:none;width:16px;height:16px;background:white;border-radius:50%;box-shadow:0 1px 5px #0a2d6d52,0 0 0 1px #436cbc26;margin-top:-5.5px}
article{padding:14px 0;margin:0 20px}article+article,footer{border-top:1px solid var(--rule)}article .gain{margin-top:7px;gap:6px}article .gain button:first-child,article .symbol{background:var(--wash);color:var(--accent)}.symbol{border-radius:12px;width:38px;height:38px;display:grid;place-items:center}.gain output{min-width:74px;text-align:left;font-weight:600;white-space:nowrap}.gain button:not(:first-child){width:29px;color:var(--sub)}.gain button:not(:first-child) ha-icon{--mdc-icon-size:16px}.silent .gain button:first-child{color:var(--warning-color,#bf710a);background:#f699221a}.silent input{opacity:.42}
footer{padding:9px 14px;justify-content:space-around;gap:4px}footer button,.adjust button{font-size:12px;width:auto;padding:0 10px;display:flex;gap:5px;color:var(--accent)}footer ha-icon{--mdc-icon-size:17px}.adjust{padding:10px 0 0;gap:7px;font-size:12px;flex-wrap:wrap}.adjust input{width:65px;padding:7px;border:1px solid var(--rule);background:transparent;color:inherit;border-radius:7px}.err{color:var(--error-color,#d83250);padding:0 18px 12px;font-size:13px}.empty{padding:20px}
@container(max-width:350px){header{padding:16px}article{margin:0 13px}.gain output{min-width:60px;font-size:12px}.cover{display:none}section{gap:4px;padding:8px 9px}footer{flex-wrap:wrap}.gain button:not(:first-child){width:22px}footer button{padding:0 5px}}
`;
  // v1.0.0 wrote "core" automatically, including on untouched cards.
  const backgroundMode = (value) =>
    value === "none" || value === "artwork" ? value : "cover";

  const surface = `
:host{--accent:var(--rmusic-accent,#2869ef);--ink:var(--rmusic-text,#172944);--sub:var(--rmusic-sub,#617897);--rule:var(--rmusic-rule,#dce6f6);--panel:var(--rmusic-surface,#fff);--radius:var(--rmusic-radius,21px)}
:host([dark]){--accent:var(--rmusic-accent,#8ac0ff);--ink:var(--rmusic-text,#edf4ff);--sub:var(--rmusic-sub,#a4b9d2);--rule:var(--rmusic-rule,#344961);--panel:var(--rmusic-surface,#17243a)}
ha-card{border:0;border-radius:var(--radius);background:var(--panel);color:var(--ink);isolation:isolate;overflow:hidden;box-shadow:0 8px 26px #142b5010}
header{height:158px;padding:21px;gap:12px;background:linear-gradient(120deg,#142846,#35679c);border-radius:var(--radius) var(--radius) 0 0;contain:paint}
header>img{filter:blur(2px);object-position:50% 45%;transform:scale(1.05)}
header:after{background:linear-gradient(100deg,#08172e8c,transparent 90%),linear-gradient(#07172d50,transparent 42%,#051225b0)}
header .flex b{line-height:1.35}
header .device b{font-size:17px;font-weight:600}
header .device>span{font-size:13px}
.art{display:grid;place-items:center;position:relative;flex:none;width:53px;height:53px;overflow:hidden;border-radius:11px;background:linear-gradient(125deg,#ffffff44,#ffffff18)}
.art img.cover{display:block;position:absolute;inset:0;width:100%;height:100%}
section span{width:34px;font-variant-numeric:tabular-nums;text-align:center}
article .gain output{min-width:64px;font-variant-numeric:tabular-nums}
footer{min-height:56px;flex-wrap:nowrap}
@container(max-width:350px){.art{width:46px;height:46px}header{padding:16px}header b{font-size:16px}footer button{padding:0 6px}}
@media(prefers-reduced-motion:reduce){button{transition:none}}
`;
  const setDark = (node, hass) =>
    node.toggleAttribute("dark", hass.themes?.darkMode ?? window.matchMedia("(prefers-color-scheme: dark)").matches);
  function picture(src, previous, thumbnail = false) {
    if (!src) return null;
    if (previous?.getAttribute("src") === src) return previous;
    const img = new Image();
    img.alt = "";
    img.decoding = "async";
    img.style.opacity = "0";
    if (thumbnail) img.className = "cover";
    let retries = 0;
    img.onerror = () => {
      if (retries++ < 2) setTimeout(() => {
        if (img.isConnected) img.src = src;
      }, retries * 1500);
    };
    img.onload = () => {
      img.style.opacity = "1";
      if (img.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: "ease-out" });
    };
    img.src = src;
    return img;
  }

  class RMusicCard extends HTMLElement {
    static getConfigElement() {
      return document.createElement("rmusic-editor");
    }
    static getStubConfig(hass) {
      const all = players(hass);
      return {
        entity:
          (
            all.find(
              (s) => s.state === "playing" && !s.attributes.group_member,
            ) ||
            all.find((s) => !s.attributes.group_member) ||
            all[0]
          )?.entity_id || "",
        background: "cover",
      };
    }
    constructor() {
      super();
      const root = this.attachShadow({ mode: "open" });
      root.addEventListener("click", (e) => {
        const b = e.composedPath().find((n) => n.dataset?.action);
        if (b && !b.disabled) this.act(b, b.dataset.action);
      });
      root.addEventListener("change", (e) => {
        if (e.target.dataset?.change)
          this.act(e.target, e.target.dataset.change);
      });
      root.addEventListener("input", (e) => {
        const x = e.target;
        if (x.type !== "range") return;
        this.drag = true;
        this.paint(x);
        if (x.dataset.change === "seek")
          x.previousElementSibling.textContent = time(+x.value);
        else
          x.parentElement.querySelector("output").textContent =
            x.value + (x.dataset.steps ? " / " + x.dataset.steps : "%");
      });
      root.addEventListener("pointercancel", () => {
        this.drag = false;
        this.draw(true);
      });
      root.addEventListener("pointerup", () => {
        this.drag = false;
      });
      root.addEventListener("focusout", () => {
        this.drag = false;
      });
    }
    getCardSize() {
      return 5;
    }
    connectedCallback() {
      this.draw(true);
      this.timer = setInterval(() => this.tick(), 1000);
    }
    disconnectedCallback() {
      clearInterval(this.timer);
    }
    setConfig(config) {
      this.cfg = config;
      this.draw(true);
    }
    set hass(value) {
      this.h = value;
      this.draw();
    }
    paint(x) {
      x.style.setProperty(
        "--p",
        (100 * Number(x.value)) / Number(x.max || 1) + "%",
      );
    }
    tick() {
      const s = this.h?.states[this.cfg?.entity],
        x = this.shadowRoot.querySelector("[data-change=seek]");
      if (!x || !s || this.drag) return;
      const a = s.attributes,
        dt =
          s.state === "playing" && a.media_position_updated_at
            ? Math.max(
                0,
                (Date.now() - Date.parse(a.media_position_updated_at)) / 1000,
              )
            : 0;
      x.value = Math.min(+x.max, (a.media_position || 0) + dt);
      this.paint(x);
      x.previousElementSibling.textContent = time(+x.value);
    }
    draw(force = false) {
      if (!this.h || !this.cfg || !this.isConnected) return;
      const t = (cn, en) => (language(this.h) ? cn : en);
      setDark(this, this.h);
      const s = this.h.states[this.cfg.entity];
      const wrap = (body) => {
        this.shadowRoot.innerHTML =
          "<style>" + style + surface + "</style><ha-card>" + body + "</ha-card>";
      };
      if (s?.state === "unavailable") {
        wrap(
          '<div class="empty">' +
            esc(this.cfg.name || label(s)) +
            " · " +
            t("离线", "Offline") +
            "</div>",
        );
        this.sig = null;
        return;
      }
      if (!s?.attributes.rmusic) {
        wrap(
          '<div class="empty">' +
            t("请选择 R-Music 播放器", "Select an R-Music player") +
            "</div>",
        );
        this.sig = null;
        return;
      }
      const a = s.attributes,
        off = s.state === "unavailable",
        playing = s.state === "playing";
      const members = a.group_output
        ? (a.group_members || [])
            .filter((id) => id !== s.entity_id)
            .map((id) => this.h.states[id])
            .filter(Boolean)
        : [s];
      const mode = backgroundMode(this.cfg.background);
      const bg =
        mode === "artwork"
          ? this.h.states[a.background_entity]?.attributes.entity_picture
          : mode === "cover"
            ? a.entity_picture
            : null;
      // Exclude progress, position timestamps, and unrelated telemetry from the layout.
      const sig = JSON.stringify([
        s.state, s.entity_id, label(s), this.cfg.name, a.media_title, a.media_artist,
        a.media_album_name, a.entity_picture, a.media_duration, a.group_member, a.group_output,
        members.map((m) => {
          const v = m.attributes;
          return [m.entity_id, label(m), m.state, v.is_volume_muted, v.volume_mode,
            v.step_count, v.step_index, v.volume_level, v.volume_max, v.display_unit,
            v.gain_db, v.display_value, v.supported_features, v.network_rtt_ms, v.delay_ms];
        }),
        bg, this.h.language,
      ]);
      if (
        !force &&
        (this.sig === sig ||
          this.drag ||
          this.shadowRoot.activeElement?.type === "number")
      )
        return;
      this.sig = sig;
      const meta =
        [a.media_artist, a.media_album_name].filter(Boolean).join(" · ") ||
        t("等待播放", "Ready");
      const transport = !a.group_member;
      let body =
        "<header>" +
        '<div class="flex device">' +
        icon(a.group_output ? "speaker-multiple" : "music-circle") +
        '<b class="text">' +
        esc(this.cfg.name || label(s)) +
        "</b><span>" +
        esc(
          off
            ? t("离线", "Offline")
            : playing
              ? t("播放中", "Playing")
              : s.state === "paused"
                ? t("已暂停", "Paused")
                : t("空闲", "Idle"),
        ) +
        '</span></div><div class="flex"><span class="art">' + icon("music-note") + '</span>' +
        '<div class="text"><b>' +
        esc(a.media_title || "R-Music") +
        "</b><small>" +
        esc(meta) +
        "</small></div>" +
        (transport
          ? '<span class="main">' +
            btn(
              playing ? "media_pause" : "media_play",
              playing ? "pause" : "play",
              playing ? t("暂停", "Pause") : t("播放", "Play"),
              off,
            ) +
            "</span>"
          : "") +
        "</div></header>";
      if (transport)
        body +=
          "<section>" +
          btn(
            "media_previous_track",
            "skip-previous",
            t("上一首", "Previous"),
            off,
          ) +
          '<span>0:00</span><input type="range" aria-label="' +
          t("进度", "Position") +
          '" data-change="seek" max="' +
          Number(a.media_duration || 1) +
          '" ' +
          (!a.media_duration || off ? "disabled" : "") +
          "><span>" +
          time(a.media_duration || 0) +
          "</span>" +
          btn("media_next_track", "skip-next", t("下一首", "Next"), off) +
          "</section>";
      for (const m of members) {
        const v = m.attributes,
          muted = v.is_volume_muted === true,
          hw = v.volume_mode === "device",
          down = m.state === "unavailable";
        const steps = hw && v.step_count > 1 ? v.step_count - 1 : 0,
          level = steps
            ? (v.step_index ?? Math.round((v.volume_level || 0) * steps))
            : Math.round((v.volume_level || 0) * 100);
        const display =
          hw && v.display_unit === "db" && v.gain_db != null
            ? v.gain_db + " dB"
            : steps
              ? level + " / " + steps
              : level + "%";
        const can = !down && v.supported_features & 4 && v.volume_level != null;
        const meta = [
          down
            ? t("离线", "Offline")
            : hw
              ? t("硬件音量", "Hardware")
              : v.volume_mode === "software"
                ? t("软件音量", "Software")
                : t("不可调", "Unavailable"),
          muted ? t("已静音", "Muted") : "",
          v.network_rtt_ms != null ? "RTT " + v.network_rtt_ms + " ms" : "",
          v.delay_ms != null
            ? (v.delay_ms > 0 ? "+" : "") + v.delay_ms + " ms"
            : "",
        ].filter(Boolean);
        body +=
          '<article data-id="' +
          esc(m.entity_id) +
          '" class="' +
          (muted ? "silent" : "") +
          '"><div class="flex"><span class="symbol">' +
          icon(hw ? "speaker" : "waveform") +
          '</span><div class="text"><b>' +
          esc(label(m)) +
          "</b><small>" +
          esc(meta.join(" · ")) +
          "</small></div>" +
          (v.delay_ms != null
            ? btn("adjust", "tune-variant", t("延迟校正", "Delay"), down)
            : "") +
          "</div>";
        body +=
          '<div class="gain">' +
          btn(
            "mute",
            muted ? "volume-off" : "volume-high",
            muted ? t("取消静音", "Unmute") : t("静音", "Mute"),
            down || !(v.supported_features & 8),
          ) +
          btn("volume_down", "minus", t("减小", "Lower"), !can || muted) +
          '<input aria-label="' +
          esc(label(m)) +
          '" type="range" data-change="level" data-steps="' +
          (steps || "") +
          '" max="' +
          (steps || Math.floor((v.volume_max ?? 1) * 100)) +
          '" value="' +
          level +
          '" ' +
          (!can || muted ? "disabled" : "") +
          ">" +
          btn("volume_up", "plus", t("增大", "Raise"), !can || muted) +
          "<output>" +
          esc(can ? display : "—") +
          "</output></div>";
        if (this.adjust === m.entity_id)
          body +=
            '<div class="adjust">' +
            t("下次起播生效", "Next start") +
            '<input aria-label="ms" type="number" min="-500" max="500" value="' +
            Number(v.delay_ms) +
            '"> ms<button data-action="delay">' +
            t("保存", "Save") +
            "</button></div>";
        body += "</article>";
      }
      if (transport)
        body +=
          "<footer>" +
          [
            ["daily", "calendar-today", t("每日推荐", "Daily")],
            ["explore", "compass-outline", t("探索", "Explore")],
            ["favorites", "heart-outline", t("我喜欢", "Favorites")],
          ]
            .map(
              ([k, i, l]) =>
                '<button data-action="' +
                k +
                '" ' +
                (off ? "disabled" : "") +
                ">" +
                icon(i) +
                l +
                "</button>",
            )
            .join("") +
          "</footer>";
      // Reuse decoded artwork on volume, progress and queue updates.
      const backdrop = picture(
        bg,
        this.shadowRoot.querySelector("header > img"),
      );
      const cover = picture(
        a.entity_picture,
        this.shadowRoot.querySelector(".cover"),
        true,
      );
      wrap(body + '<div role="status" class="err" hidden></div>');
      const header = this.shadowRoot.querySelector("header");
      if (backdrop) header.prepend(backdrop);
      if (cover) header.querySelector(".art").append(cover);
      this.shadowRoot
        .querySelectorAll("input[type=range]")
        .forEach((x) => this.paint(x));
      this.tick();
    }
    async act(el, action) {
      const article = el.closest("article"),
        entity_id = article?.dataset.id || this.cfg.entity;
      const state = this.h.states[entity_id];
      if (!state) return;
      this.drag = false;
      if (action === "adjust") {
        this.adjust = this.adjust === entity_id ? null : entity_id;
        this.draw(true);
        return;
      }
      let domain = "media_player",
        data = { entity_id };
      if (action === "mute") {
        action = "volume_mute";
        data.is_volume_muted = !state.attributes.is_volume_muted;
      }
      if (action === "level") {
        action = "volume_set";
        data.volume_level =
          Number(el.value) / (Number(el.dataset.steps) || 100);
      }
      if (action === "seek") {
        action = "media_seek";
        data.seek_position = Number(el.value);
      }
      if (action === "delay") {
        const x = article.querySelector("input[type=number]");
        if (!x.value || !x.reportValidity()) return;
        domain = "rmusic";
        action = "set_delay";
        data.milliseconds = Number(x.value);
        this.adjust = null;
      }
      if (["daily", "favorites", "explore"].includes(action)) {
        domain = "rmusic";
        data.collection = action;
        action = "play_collection";
      }
      try {
        el.disabled = true;
        await this.h.callService(domain, action, data);
        this.draw(true);
      } catch (e) {
        this.draw(true);
        const err = this.shadowRoot.querySelector(".err");
        if (err) {
          err.hidden = false;
          err.textContent = e.message || String(e);
        }
      }
    }
  }
  class Editor extends HTMLElement {
    setConfig(c) {
      this.c = c;
      this.show();
    }
    set hass(h) {
      this.h = h;
      this.show();
    }
    show() {
      if (!this.c || !this.h) return;
      const zh = language(this.h);
      if (!this.form) {
        this.form = document.createElement("ha-form");
        this.append(this.form);
        this.form.computeLabel = (f) =>
          ({
            entity: zh ? "播放器" : "Player",
            name: zh ? "显示名称" : "Name",
            background: zh ? "背景图片" : "Background",
          })[f.name];
        this.form.addEventListener("value-changed", (e) =>
          this.dispatchEvent(
            new CustomEvent("config-changed", {
              bubbles: true,
              composed: true,
              detail: { config: { ...this.c, ...e.detail.value } },
            }),
          ),
        );
        this.form.schema = [
          {
            name: "entity",
            required: true,
            selector: {
              entity: { domain: "media_player", integration: "rmusic" },
            },
          },
          { name: "name", selector: { text: {} } },
          {
            name: "background",
            selector: {
              select: {
                options: [
                  {
                    value: "cover",
                    label: zh ? "当前歌曲封面" : "Now playing artwork",
                  },
                  {
                    value: "artwork",
                    label: zh ? "Core 主图" : "Core artwork",
                  },
                  { value: "none", label: zh ? "纯色" : "Plain" },
                ],
              },
            },
          },
        ];
      }
      this.form.hass = this.h;
      this.form.data = {
        ...this.c,
        background: backgroundMode(this.c.background),
      };
    }
  }
  customElements.define("rmusic-editor", Editor);
  customElements.define("rmusic-card", RMusicCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "rmusic-card",
    name: "R-Music",
    preview: true,
    description: "Hi-Fi · Music zones & speakers / 音区与设备控制",
  });
  // Separate browser; the transport card remains independently configurable.
  const libraryStyle = `
  .library{display:grid;grid-template-columns:minmax(0,1fr);font-size:14px}
  .library header{height:128px;min-height:128px;gap:14px;padding:17px 19px}
  .library header .art{width:46px;height:46px}
  .library header b{font-size:16px}
  .library header .device b{font-size:14px}
  .library header .main button{width:40px;height:40px}
  .library .search{margin:15px 16px 9px;padding:0 10px;gap:7px;height:41px;color:var(--sub);background:var(--wash);border-radius:14px}
  .library .search:focus-within{outline:1px solid var(--accent)}
  .library .search input{background:none;border:none;flex:1;width:0;outline:none;font:inherit;color:var(--ink)}
  .library input::placeholder{color:var(--sub)}
  .library nav{padding:0 16px 9px;display:flex;gap:6px;overflow:auto;scrollbar-width:none;border-bottom:1px solid var(--rule)}
  .library nav button{height:33px;color:var(--sub);min-width:max-content;padding:0 11px;border-radius:11px;font-weight:550;font-size:13px}
  .library nav [aria-pressed=true]{background:var(--accent);color:var(--panel)}
  .library .place{min-width:0;margin:0 14px;gap:5px;height:43px}
  .library .place b{font-size:13px;flex:1}
  .library .place button{height:34px;width:34px}
  .library .rows{height:294px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:0 11px 12px}
  .library .entry{border-radius:13px;padding:4px 3px;gap:1px;min-height:56px}
  .library .entry:hover,.library .chosen{background:var(--wash)}
  .library .row{flex:1;height:auto;display:flex;align-items:center;text-align:left;min-width:0;gap:11px;justify-content:start;padding:4px 6px}
  .library .row:hover{background:transparent}
  .library .row b{font-size:14px;font-weight:560}
  .library .entry>button:not(.row){color:var(--sub)}
  .library .tile{display:grid;place-items:center;position:relative;overflow:hidden;flex:none;width:41px;height:41px;background:var(--wash);color:var(--accent);border-radius:10px}
  .library .tile img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .library .ops{display:flex;align-items:center;gap:4px;padding:4px 2px 9px;flex-wrap:wrap}
  .library .ops button{width:auto;flex:auto;display:flex;gap:4px;padding:0 8px;color:var(--accent);background:var(--wash);font-size:12px;white-space:nowrap}
  .library .ops ha-icon{--mdc-icon-size:17px}
  .library .status{margin:0 18px;color:var(--sub);font-size:12px;line-height:30px;min-height:30px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .library .empty{text-align:center;color:var(--sub);padding:48px 0}
  .library .empty button{width:auto;color:var(--accent);padding:0 12px}
  .library [hidden]{display:none!important}
  .library .busy{pointer-events:none;opacity:.65}
  @media(prefers-reduced-motion:no-preference){.library .ops{animation:open-row .14s ease-out}@keyframes open-row{from{opacity:0;transform:translateY(-3px)}}}
  `;
  class RMusicLibraryCard extends HTMLElement {
    static getConfigElement() { return document.createElement("rmusic-editor"); }
    static getStubConfig(hass) { return RMusicCard.getStubConfig(hass); }
    getCardSize() { return 10; }
    generation = 0;
    stack = [];
    rows = [];
    current = {ref:"daily",title:""};
    constructor() {
      super();
      this.attachShadow({mode:"open"});
      this.shadowRoot.addEventListener("click", e => {
        const el = e.target.closest("button");
        if (el && !el.disabled) this.clickAction(el);
      });
      this.shadowRoot.addEventListener("keydown", e => {
        if (e.key === "Escape") {
          if (this.get(".ops")) {this.get(".ops").remove();this.get(".chosen")?.classList.remove("chosen");}
          else this.back();
        }
      });
    }
    get(q) { return this.shadowRoot.querySelector(q); }
    setConfig(config) {
      if (config.entity !== this.cfg?.entity) {
        this.stack = [];
        this.current = {ref:"daily",title:""};
        this.shell = null;
      }
      this.cfg = config;
      this.sync();
    }
    set hass(value) { this.h = value; this.sync(); }
    connectedCallback() { this.sync(); }
    disconnectedCallback() {
      clearTimeout(this.timer);
      this.generation++;
      this.shell = null;
    }
    sync() {
      if (!this.isConnected || !this.h || !this.cfg) return;
      setDark(this,this.h);
      const zh = language(this.h), t = this.t = (cn,en) => zh ? cn : en;
      const s = this.h.states[this.cfg.entity], a = s?.attributes || {};
      const valid = s && a.rmusic && s.state !== "unavailable";
      const shell = [this.cfg.entity,zh,!!valid].join("|");
      if (shell !== this.shell) {
        this.shell = shell;
        this.generation++;
        this.hero = null;
        this.tabs = [["daily",t("每日推荐","Daily")],["library::0",t("曲库","Tracks")],
          ["albums::0",t("专辑","Albums")],["artists::0",t("歌手","Artists")],["genres",t("曲风","Genres")],
          ["lists",t("歌单","Playlists")],["favorites",t("我喜欢","Favorites")],["queue:0",t("队列","Queue")],
          ["explore",t("探索","Explore")],["root",t("更多","More")]];
        this.shadowRoot.innerHTML = `<style>${style}${surface}${libraryStyle}</style><ha-card class="library">` +
          (!valid ? `<div class="empty">${esc(s ? label(s) : "R-Music")} · ${t("播放器不可用","Player unavailable")}</div>` :
          `<header></header><form class="search flex">${icon("magnify")}
          <input type="search" maxlength="160" autocomplete="off" aria-label="${t("搜索曲库","Search music")}" placeholder="${t("搜索歌曲、专辑、歌手","Search music")}">
          ${btn("find","arrow-right",t("搜索","Search"))}</form>
          <nav aria-label="${t("浏览","Browse")}">${this.tabs.map(([ref,title])=>`<button data-tab="${ref}">${title}</button>`).join("")}</nav>
          <div class="place flex">${btn("back","chevron-left",t("返回","Back"))}<b></b>${btn("refresh","refresh",t("刷新","Refresh"))}</div>
          <div class="rows"></div><div role="status" class="status"></div>`) + "</ha-card>";
        if (!valid) return;
        this.get("form").onsubmit = e => { e.preventDefault(); this.search(); };
        this.get("input").oninput = e => {
          if (e.isComposing) return;
          clearTimeout(this.timer);
          this.timer = setTimeout(()=>this.search(),380);
        };
        this.load();
      }
      if (!valid) return;
      this.locked = !!a.group_member;
      const bg = backgroundMode(this.cfg.background);
      const src = bg === "artwork" ? this.h.states[a.background_entity]?.attributes.entity_picture :
        bg === "none" ? null : a.entity_picture;
      const hero = JSON.stringify([s.state,this.locked,a.media_title,a.media_artist,a.entity_picture,src,label(s),this.cfg.name]);
      if (hero === this.hero) return;
      this.hero = hero;
      const header = this.get("header"), playing = s.state === "playing";
      const background = picture(src,this.get("header>img"));
      const cover = picture(a.entity_picture,this.get(".cover"),true);
      header.innerHTML = `<div class="device flex">${icon(a.group_output?"speaker-multiple":"speaker")}<b class="text">${esc(this.cfg.name || label(s))}</b>
        <span>${this.locked?t("组合成员","Group member"):t("曲库点播","Library")}</span></div>
        <div class="flex"><span class="art">${icon("music-note")}</span><div class="text"><b>${esc(a.media_title || "R-Music")}</b>
        <small>${esc(a.media_artist || t("挑选音乐","Choose music"))}</small></div><span class="main">${btn("toggle",playing?"pause":"play",playing?t("暂停","Pause"):t("播放","Play"),this.locked)}</span></div>`;
      if (background) header.prepend(background);
      if (cover) header.querySelector(".art").append(cover);
    }
    search() {
      clearTimeout(this.timer);
      const query = this.get("input")?.value.trim();
      if (!query) { if(this.current.query) this.back(); return; }
      if (!this.current.query) this.stack.push({...this.current,scroll:this.get(".rows").scrollTop});
      this.current = {query,title:query};
      this.load();
    }
    back() {
      if (!this.stack.length) return;
      this.current = this.stack.pop();
      this.get("input").value = this.current.query || "";
      this.load();
    }
    async load() {
      clearTimeout(this.timer);
      const seq = ++this.generation, entity_id = this.cfg.entity, {query,ref,title,scroll} = this.current;
      const area = this.get(".rows"), t = this.t;
      const active = this.stack[0]?.ref || ref;
      this.shadowRoot.querySelectorAll("[data-tab]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.tab===active)));
      this.get(".place b").textContent = title || this.tabs.find(([key])=>key===ref)?.[1] || "R-Music";
      this.get("[data-action=back]").hidden = this.stack.length===0;
      this.get(".status").textContent = t("正在加载…","Loading…");
      area.classList.add("busy");
      area.inert = true;
      try {
        const data = await this.h.callWS(query ?
          {type:"media_player/search_media",entity_id,search_query:query} :
          {type:"media_player/browse_media",entity_id,media_content_type:"rmusic_folder",media_content_id:ref});
        if (seq!==this.generation) return;
        this.rows = (query ? data.result : data.children) || [];
        area.innerHTML = this.rows.map((row,i)=>{
          const [name,...artist] = row.title.split(" · ");
          const image = row.thumbnail?.startsWith("/api/media_player_proxy/") ?
            `<img loading="lazy" decoding="async" alt="" src="${esc(row.thumbnail)}">` : "";
          return `<div class="entry flex"><button class="row" data-row="${i}" ${row.can_play||row.can_expand?"":"disabled"}>
            <span class="tile">${icon(row.can_expand?"album":"music-note")}${image}</span>
            <span class="text"><b>${esc(name)}</b><small>${esc(artist.join(" · "))}</small></span>
            ${icon(row.can_expand?"chevron-right":"dots-horizontal")}</button></div>`;
        }).join("") || `<div class="empty">${t("没有找到曲目","Nothing here")}</div>`;
        area.querySelectorAll("img").forEach(img=>{img.onerror=()=>img.remove();});
        area.scrollTop = scroll || 0;
        this.get(".status").textContent = query && this.rows.length>=50 ? t("显示前 50 项，请细化搜索","Showing the first 50 matches") :
          t("选择曲目后再播放","Select a track for playback options");
      } catch (err) {
        if (seq!==this.generation) return;
        this.rows=[];
        area.innerHTML=`<div class="empty">${t("无法读取曲库","Unable to load music")} · <button data-action="refresh">${t("重试","Retry")}</button></div>`;
        this.get(".status").textContent=err.message || "";
      } finally {
        if(seq===this.generation){area.classList.remove("busy");area.inert=false;}
      }
    }
    async clickAction(el) {
      const d=el.dataset,t=this.t;
      if (d.tab) {
        this.get("input").value="";
        this.stack=[];this.current={ref:d.tab,title:""};
        const nav=el.parentElement, clip=nav.getBoundingClientRect(), tab=el.getBoundingClientRect();
        nav.scrollLeft+=Math.max(0,tab.right-clip.right)+Math.min(0,tab.left-clip.left);
        return this.load();
      }
      if (d.action==="find") return this.search();
      if (d.action==="back") return this.back();
      if (d.action==="refresh") return this.load();
      if (d.row!=null) {
        const row=this.rows[d.row];
        if(row.can_expand){
          this.stack.push({...this.current,scroll:this.get(".rows").scrollTop});
          this.current={ref:row.media_content_id,title:row.title};
          return this.load();
        }
        const active=this.get(".ops"), close=active?.dataset.rowId===d.row;
        active?.remove();
        this.get(".chosen")?.classList.remove("chosen");
        if(close)return;
        const actions=row.media_content_id.startsWith("queue:") ? ["play"] : ["play","next","add"];
        const bar=document.createElement("div");
        bar.className="ops";bar.dataset.rowId=d.row;
        bar.innerHTML=actions.map(k=>`<button data-mode="${k}" data-index="${d.row}">${icon({play:"play",next:"playlist-play",add:"playlist-plus"}[k])}${{play:t("立即播放","Play now"),next:t("下一首","Next"),add:t("加入队列","Queue")}[k]}</button>`).join("");
        el.parentElement.classList.add("chosen");el.parentElement.after(bar);
        const list=this.get(".rows"), spill=bar.getBoundingClientRect().bottom-list.getBoundingClientRect().bottom;
        if(spill>0)list.scrollTop+=spill+8;
        return;
      }
      if(this.sending)return;
      const status=this.get(".status");
      if(this.locked){status.textContent=t("请在组合音区上点播","Select the group player");return;}
      const data={entity_id:this.cfg.entity}, row=this.rows[d.index];
      if(d.mode && row)Object.assign(data,{media_content_type:"music",media_content_id:row.media_content_id,enqueue:d.mode});
      else if(d.action!=="toggle")return;
      this.sending=true;
      try {
        await this.h.callService("media_player",row?"play_media":"media_play_pause",data);
        if(row){status.textContent={play:t("已请求播放","Play requested"),next:t("已设为下一首","Playing next"),add:t("已加入队列","Queued")}[d.mode];
          el.closest(".ops")?.remove();this.get(".chosen")?.classList.remove("chosen");}
      } catch(err){status.textContent=err.message||t("操作失败","Request failed");}
      finally{this.sending=false;}
    }
  }
  customElements.define("rmusic-library-card", RMusicLibraryCard);
  window.customCards.push({
    type:"rmusic-library-card", name:"R-Music · 曲库点播",
    description:"选歌、浏览专辑与歌单 / Browse and queue music", preview:true
  });
  // Enhanced LRC can supply its own per-word clock, including a final end marker.
  function parseLines(text) {
    const rows = [], plain = [];
    const seconds = stamp => Number(stamp[1])*60 + Number(stamp[2].replace(":","."));
    let offset=0;
    for(const raw of String(text || "").split(/\r?\n/)){
      const shift = raw.match(/\[offset:([+-]?\d+)\]/i);
      if(shift){ offset=Number(shift[1])/1000;continue; }
      const stamps=[...raw.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)].map(seconds).filter(Number.isFinite);
      const body=raw.replace(/\[\d+:\d+(?:[.:]\d+)?\]/g,"").trim();
      const markers=[...body.matchAll(/<(\d+):(\d+(?:[.:]\d+)?)>/g)];
      const value=body.replace(/<\d+:\d+(?:[.:]\d+)?>/g,"").trim();
      if(!value || /^\[(ar|ti|al|by|length|re|ve|au):/i.test(value))continue;
      if(!stamps.length){plain.push({time:null,text:value});continue;}
      const ticks=markers.map((mark,i)=>({
        time:seconds(mark), text:body.slice(mark.index+mark[0].length,markers[i+1]?.index)
      }));
      const enhanced=ticks.length>0 && ticks.length<=501 &&
        ticks.every((w,i)=>Number.isFinite(w.time)&&(!i||w.time>=ticks[i-1].time)) &&
        ticks.map(w=>w.text).join("").trim()===value;
      for(const time of stamps){
        const row={time,text:value};
        if(enhanced){
          row.words=ticks.map((w,i)=>({
            text:w.text,time:w.time+time-stamps[0],duration:Math.max(0,(ticks[i+1]?.time??w.time)-w.time)
          })).filter(w=>w.text);
        }
        rows.push(row);
      }
    }
    if(!rows.length)return plain;
    const grouped=[];
    for(const row of rows.sort((a,b)=>a.time-b.time)){
      row.time+=offset;
      row.words?.forEach(word=>word.time+=offset);
      const prev=grouped.at(-1);
      if(prev && prev.time===row.time)prev.sub=row.text;
      else grouped.push(row);
    }
    return grouped;
  }

  function lyricRows(doc){
    const text=parseLines(doc.text), translations=parseLines(doc.translation);
    const timed=(doc.lines||[]).filter(r=>Number.isFinite(r?.time)&&typeof r.text==="string"&&r.text.trim())
      .sort((a,b)=>a.time-b.time);
    // Core can supply timing for only some verses. Keep the complete LRC as the base.
    const rows=text[0]?.time!=null || !timed.length ? text : timed;
    let ti=0,si=0;
    return rows.map((row,i)=>{
      const line={time:row.time,text:row.text.trim(),words:row.words,sub:row.sub};
      if(row.time==null){
        line.sub=translations[i]?.text;
        return line;
      }
      while(ti<timed.length && timed[ti].time<row.time-.08)ti++;
      for(let k=ti;k<timed.length && timed[k].time<=row.time+.08;k++){
        if(timed[k].text.trim()===line.text && timed[k].words?.length){
          line.words=timed[k].words;
          break;
        }
      }
      while(si+1<translations.length && translations[si+1].time<=row.time)si++;
      const match=translations.slice(si,si+2).filter(r=>r.time!=null)
        .sort((a,b)=>Math.abs(a.time-row.time)-Math.abs(b.time-row.time))[0];
      if(match && Math.abs(match.time-row.time)<=.08)line.sub=match.text;
      else if(translations.length===rows.length && translations[i]?.time==null)line.sub=translations[i]?.text;
      return line;
    });
  }

  const lyricsStyle = `
  .lyric{position:relative;isolation:isolate;height:408px;display:flex;flex-direction:column;background:linear-gradient(145deg,#27496d,#172642);color:#fff}
  .lyric>img,.lyric::after{position:absolute;z-index:-2;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(23px);transform:scale(1.25)}
  .lyric::after{content:"";z-index:-1;background:linear-gradient(135deg,#091223a6,#0c182ba3);filter:none;transform:none}
  .lyric .now{padding:20px 21px 6px;gap:13px;min-height:78px}
  .lyric .now .art{width:48px;height:48px}
  .lyric .now b{font-size:16px}
  .lyric small{color:#ffffffb8}
  .lyric .now button{background:#ffffff1a;border-radius:50%;width:36px;height:36px}
  .verses{flex:1;min-height:0;overflow:auto;scrollbar-width:none;overscroll-behavior:contain;overflow-anchor:none;position:relative;padding:0 22px;mask-image:linear-gradient(transparent,#000 13%,#000 84%,transparent);--sung:color-mix(in srgb,var(--accent) 62%,#fff);--ease:cubic-bezier(.22,1,.36,1)}
  .verses:not(.plain)::before,.verses:not(.plain)::after{content:"";display:block;height:40%}
  .verses:not(.plain)::after{height:60%}
  .verses p{color:#fff;font-weight:650;font-size:clamp(17px,5.2cqi,22px);line-height:1.5;margin:0;overflow-wrap:anywhere;transform-origin:left center;
    opacity:.30;transform:scale(.95);filter:blur(.65px);
    transition:opacity .48s var(--ease),transform .52s var(--ease),filter .46s var(--ease)}
  .verses p+p{margin-top:16px}
  .verses p.near{opacity:.52;transform:scale(.97);filter:blur(.2px)}
  .verses p.past{opacity:.25}
  .verses p.past.near{opacity:.44}
  .verses p.on{opacity:1;transform:scale(1.02);filter:none}
  .verses p small{display:block;font-size:.62em;line-height:1.6;margin-top:4px;color:#ffffffbd;white-space:normal;font-weight:450}
  .verses.plain{padding-block:24px}
  .verses.plain p{opacity:1;transform:none;filter:none}
  .verses .word{white-space:pre-wrap}
  .verses .past .word{color:var(--sung)}
  @supports ((background-clip:text) or (-webkit-background-clip:text)){
    .verses .on .word{
      --edge:calc(var(--word-progress,0%) * 1.16);
      background:linear-gradient(90deg,var(--sung) calc(var(--edge) - 16%),#fff var(--edge));
      background-clip:text;-webkit-background-clip:text;color:transparent;-webkit-text-fill-color:transparent
    }
  }
  @media(prefers-reduced-motion:reduce){.verses p[class],.verses p{transform:none;filter:none;transition:none}}
  @media(forced-colors:active){.verses .on .word,.verses .past .word{background:none;color:CanvasText;-webkit-text-fill-color:currentColor}}
  .lyric .bottom{padding:0 17px;min-height:49px;justify-content:space-between}
  .lyric .bottom button{display:flex;width:auto;gap:6px;font-size:12px;min-height:34px;padding:0 7px}
  .lyric button:hover{background:#ffffff18}
  .lyric [hidden]{display:none!important}
  .lyric .message{color:#ffffffc9;text-align:center;padding:0 6px}
  @media(prefers-reduced-motion:reduce){.verses p{transition:none;transform:none}}
  `;
  class RMusicLyricsCard extends HTMLElement {
    static getConfigElement(){return document.createElement("rmusic-editor");}
    static getStubConfig(hass){return RMusicCard.getStubConfig(hass);}
    getCardSize(){return 8;}
    generation=0;
    lines=[];
    constructor(){
      super();
      this.attachShadow({mode:"open"});
      this.shadowRoot.addEventListener("click",e=>{
        const action=e.target.closest("button")?.dataset.action;
        if(action==="refresh")this.load();
        if(action==="follow"){this.manual=false;this.follow(true);}
        if(action==="translate"){this.originalOnly=!this.originalOnly;this.renderLines();}
      });
      this.focusChanged=()=>this.follow(true);
      this.tick=()=>this.follow();
      this.reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
      this.observer=new IntersectionObserver(([entry])=>{
        this.offscreen=!entry.isIntersecting;
        this.follow(true);
      });
      this.resize=new ResizeObserver(()=>this.follow(true));
    }
    setConfig(config){this.cfg=config;this.hero=null;this.sync();}
    set hass(hass){this.h=hass;this.sync();}
    connectedCallback(){
      document.addEventListener("visibilitychange",this.focusChanged);
      this.reduced.addEventListener("change",this.focusChanged);
      this.observer.observe(this);
      this.resize.observe(this);
      this.sync();
    }
    disconnectedCallback(){
      document.removeEventListener("visibilitychange",this.focusChanged);
      this.reduced.removeEventListener("change",this.focusChanged);
      this.observer.disconnect();
      this.resize.disconnect();
      this.stopTick();clearTimeout(this.retry);
      this.generation++;this.key=null;
    }
    get(q){return this.shadowRoot.querySelector(q);}
    sync(){
      if(!this.h || !this.cfg || !this.isConnected)return;
      const entity=this.cfg.entity,s=this.h.states[entity],a=s?.attributes||{};
      const t=this.t=(cn,en)=>language(this.h)?cn:en;
      const ready=s && a.rmusic && s.state!=="unavailable";
      if(!this.get(".verses")){
        this.shadowRoot.innerHTML=`<style>${style}${surface}${lyricsStyle}</style><ha-card class="lyric">
          <div class="flex now"></div><div class="verses" tabindex="0"></div>
          <div class="flex bottom"><small></small><button data-action="follow" hidden>${icon("crosshairs-gps")}${t("回到当前","Follow")}</button>
          <button data-action="translate" hidden>${t("译文","Translation")}</button>${btn("refresh","refresh",t("重读歌词","Reload lyrics"))}</div></ha-card>`;
        const pause=event=>{
          if(event.type==="keydown"&&!["ArrowDown","ArrowUp","PageDown","PageUp","Home","End"].includes(event.key))return;
          if(this.timed){this.motion=null;this.manual=true;this.get("[data-action=follow]").hidden=false;}
        };
        for(const event of ["wheel","touchmove","keydown"])this.get(".verses").addEventListener(event,pause,{passive:true});
      }
      const mode=backgroundMode(this.cfg.background);
      const bg=mode==="cover"?a.entity_picture:mode==="artwork"?this.h.states[a.background_entity]?.attributes.entity_picture:null;
      const hero=JSON.stringify([bg,a.entity_picture,a.media_title,a.media_artist,this.cfg.name,ready&&label(s)]);
      if(this.hero!==hero){
        this.hero=hero;
        const art=picture(bg,this.get(".lyric>img")),thumb=picture(a.entity_picture,this.get(".cover"),true);
        this.get(".lyric>img")?.remove();
        if(art)this.get(".lyric").prepend(art);
        this.get(".now").innerHTML=`<span class="art">${icon("music-note")}</span><div class="text"><b>${esc(a.media_title||"R-Music")}</b><small>${esc(a.media_artist||t("歌词","Lyrics"))}</small></div>`;
        if(thumb)this.get(".art").append(thumb);
        this.get(".bottom small").textContent=this.cfg.name||(ready?label(s):t("播放器不可用","Player unavailable"));
      }
      const id=ready&&a.media_content_id;
      const key=JSON.stringify([entity,id,a.lyric_revision]);
      if(key!==this.key){
        const changed=this.track!==id || this.entity!==entity;
        this.key=key;this.track=id;this.entity=entity;
        this.attempt=0;
        if(changed){
          this.stopTick();
          this.clock=null;this.sample=null;this.motion=null;this.index=-1;
          this.lines=[];this.manual=false;this.timed=false;
          this.get("[data-action=follow]").hidden=true;
          this.get("[data-action=translate]").hidden=true;
        }
        this.load();
      }
      const clock=[a.media_position,a.media_position_updated_at,s?.state].join("|");
      if(this.clock!==clock){
        this.clock=clock;
        const now=performance.now(),stamp=Date.parse(a.media_position_updated_at);
        const playing=s?.state==="playing";
        const age=playing&&Number.isFinite(stamp)?Math.max(0,(Date.now()-stamp)/1000):0;
        const at=(Number(a.media_position)||0)+age,prev=this.sample;
        const predicted=prev?this.position(now):at;
        const jump=Math.abs(predicted-at)>.4;
        // Ignore small backward jitter from HA samples, but seek and pause immediately.
        const position=playing&&prev?.playing&&!jump?Math.max(at,predicted):at;
        this.sample={now,position,playing};
        this.follow(jump);
      }
    }
    async load(){
      const seq=++this.generation,t=this.t;
      clearTimeout(this.retry);
      const box=this.get(".verses");
      const message=text=>{box.classList.remove("plain");box.innerHTML='<div class="message">'+esc(text)+'</div>';box.scrollTop=0;};
      if(!this.track)return message(t("等待播放","Waiting for music"));
      if(!this.lines.length)message(t("读取歌词…","Loading lyrics…"));
      try{
        const data=await this.h.callWS({type:"call_service",domain:"rmusic",service:"lyrics",target:{entity_id:this.entity},service_data:{},return_response:true});
        if(seq!==this.generation)return;
        const doc=data.response?.[this.entity];
        if(!doc || doc.track_id!==this.track)throw Error("Track changed");
        const rows=lyricRows(doc);
        if(!rows.length){
          if(!this.lines.length)message(t("暂无歌词","No lyrics available"));
          return;
        }
        const offset=(Number(doc.offset_ms)||0)/1000;
        const shifted=this.offset!==offset;
        this.offset=offset;
        if(JSON.stringify(rows)!==JSON.stringify(this.lines)){
          this.lines=rows;this.timed=rows[0].time!=null;this.renderLines();
        }else this.follow(shifted);
      }catch{
        if(seq!==this.generation)return;
        if(!this.lines.length)message(t("暂时无法读取歌词","Unable to load lyrics"));
        if(this.attempt++<2)this.retry=setTimeout(()=>this.load(),3000*this.attempt);
      }
    }
    renderLines(){
      const box=this.get(".verses");
      this.get("[data-action=translate]").hidden=!this.lines.some(r=>r.sub);
      this.get("[data-action=translate]").setAttribute("aria-pressed",String(!this.originalOnly));
      box.classList.toggle("plain",!this.timed);
      box.innerHTML=this.lines.map(row=>{
        const main=row.words?.length
          ?row.words.map(word=>'<span class="word">'+esc(word.text)+'</span>').join("")
          :esc(row.text);
        return "<p>"+main+(!this.originalOnly&&row.sub?"<small>"+esc(row.sub)+"</small>":"")+"</p>";
      }).join("");
      this.index=-1;
      this.motion=null;
      this.follow(true);
    }
    position(now){
      const s=this.sample;
      return s.position+(s.playing?Math.max(0,now-s.now)/1000:0);
    }
    stopTick(){
      clearTimeout(this.next);
      cancelAnimationFrame(this.frame);
    }
    follow(force=false){
      this.stopTick();
      if(!this.sample||!this.timed||!this.lines.length||document.hidden||this.offscreen||!this.isConnected)return;
      const now=performance.now(),at=this.position(now)-this.offset;
      const animate=this.sample.playing&&!this.reduced.matches;
      let lo=0,hi=this.lines.length;
      while(lo<hi){const mid=(lo+hi)>>1;if(this.lines[mid].time<=at)lo=mid+1;else hi=mid;}
      const index=lo-1,box=this.get(".verses"),row=this.lines[index];
      if(index!==this.index||force){
        // Touch only rows whose state changes, including every crossed row on seek.
        const first=Math.max(0,Math.min(this.index,index)-1);
        const last=Math.min(this.lines.length-1,Math.max(this.index,index)+1);
        for(let i=first;i<=last;i++){
          const el=box.children[i];
          el.classList.toggle("on",i===index);
          el.classList.toggle("past",i<index);
          el.classList.toggle("near",index>=0&&Math.abs(i-index)===1);
          if(i===index)el.setAttribute("aria-current","true");
          else el.removeAttribute("aria-current");
        }
        const initial=this.index<0;
        this.index=index;
        this.get("[data-action=follow]").hidden=!this.manual;
        const line=box.children[index]||box.children[0];
        if(this.manual)this.motion=null;
        else if(line){
          const from=box.scrollTop;
          const target=Math.max(0,Math.min(box.scrollHeight-box.clientHeight,
            line.offsetTop-(box.clientHeight-line.offsetHeight)*.4));
          if(initial||!row||!animate||force){
            this.motion=null;
            box.scrollTop=target;
          }else if(this.motion)this.motion.target=target;
          else if(Math.abs(target-from)>=.5)this.motion={position:from,target,velocity:0,time:now};
        }
      }
      let next=this.lines[lo]?.time??Infinity;
      if(this.motion){
        // Same 6.4/s critically damped scroll as the Web record stage. Only
        // vertical motion is eased. The horizontal sweep follows cue time.
        const m=this.motion,dt=Math.max(0,Math.min(.05,(now-m.time)/1000));
        const distance=m.position-m.target,rate=6.4;
        const decay=Math.exp(-rate*dt),slope=m.velocity+rate*distance;
        m.time=now;
        m.position=m.target+(distance+slope*dt)*decay;
        m.velocity=(m.velocity-rate*slope*dt)*decay;
        const settled=!animate||Math.abs(m.position-m.target)<.35&&Math.abs(m.velocity)<4;
        box.scrollTop=settled?m.target:m.position;
        if(settled)this.motion=null;
      }
      let sweeping=false;
      if(row?.words?.length){
        const parts=box.children[index].children;
        for(let i=0;i<row.words.length;i++){
          const word=row.words[i];
          let progress=0;
          if(at<word.time)next=Math.min(next,word.time);
          else if(word.duration>0 && at<word.time+word.duration){
            if(this.reduced.matches)progress=1;
            else {progress=(at-word.time)/word.duration;sweeping=true;}
          }else progress=1;
          if(parts[i].progress!==progress){
            parts[i].progress=progress;
            parts[i].style.setProperty("--word-progress",progress*100+"%");
          }
        }
      }
      if(!this.sample.playing)return;
      // One local clock. No per-word service calls or frame work between words.
      if(this.motion||sweeping)this.frame=requestAnimationFrame(this.tick);
      else if(Number.isFinite(next))this.next=setTimeout(this.tick,Math.max(1,Math.ceil((next-at)*1000)));
    }
  }
  customElements.define("rmusic-lyrics-card",RMusicLyricsCard);
  window.customCards.push({type:"rmusic-lyrics-card",name:"R-Music · 同步歌词",preview:true,
    description:"唱片舞台逐字扫光、同步滚动与译文 / Word-synced lyrics and translations"});
})();
