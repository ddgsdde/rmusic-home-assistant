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
  const label = (s) => s.attributes.friendly_name || s.entity_id;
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
*{box-sizing:border-box}ha-card{display:block;overflow:hidden;border-radius:var(--ha-card-border-radius,21px);background:var(--card-background-color,white);container-type:inline-size}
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

  function picture(src, previous, thumbnail = false) {
    if (!src) return null;
    if (previous?.getAttribute("src") === src) return previous;
    const img = new Image();
    img.alt = "";
    img.decoding = "async";
    img.style.opacity = "0";
    if (thumbnail) img.className = "cover";
    img.onerror = () => img.remove();
    img.onload = () => {
      img.style.opacity = "1";
      if (img.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        img.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 360,
          easing: "ease-out",
        });
      }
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
      const s = this.h.states[this.cfg.entity];
      const wrap = (body) => {
        this.shadowRoot.innerHTML =
          "<style>" + style + "</style><ha-card>" + body + "</ha-card>";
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
      const sig = JSON.stringify([
        s.state,
        s.entity_id,
        a,
        members.map((m) => [m.entity_id, m.attributes, m.state]),
        bg,
        this.h.language,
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
        '<div class="flex">' +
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
        '</span></div><div class="flex">' +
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
      if (cover) header.lastElementChild.prepend(cover);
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
})();
