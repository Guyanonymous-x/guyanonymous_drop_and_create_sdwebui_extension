/* Drop and Create: small helpers shared by every page. */
window.CS = window.CS || {};
(function (CS) {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  CS.$ = $; CS.$$ = $$;

  CS.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  CS.el = function (tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "html") e.innerHTML = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "dataset") Object.assign(e.dataset, v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
    return e;
  };

  let toastTimer;
  CS.toast = function (msg, ms = 2200) {
    const t = $("#toast");
    t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("hidden"), ms);
  };

  /* modal(build) — build(box, close) fills the box; returns a promise resolved by close(value) */
  CS.modal = function (build) {
    return new Promise(resolve => {
      const m = $("#modal"), box = $("#modalBox");
      box.innerHTML = "";
      const close = v => { m.classList.add("hidden"); document.removeEventListener("keydown", onKey); resolve(v); };
      const onKey = e => { if (e.key === "Escape") close(null); };
      document.addEventListener("keydown", onKey);
      m.onclick = e => { if (e.target === m) close(null); };
      build(box, close);
      m.classList.remove("hidden");
      const f = box.querySelector("input,select,textarea,button.primary"); if (f) f.focus();
    });
  };
  CS.confirm = (title, text, ok = "OK") => CS.modal((box, close) => {
    box.append(CS.el("h3", {}, title), CS.el("p", {}, text),
      CS.el("div", { class: "btns" }, CS.el("button", { onclick: () => close(false) }, "Cancel"),
        CS.el("button", { class: "primary", onclick: () => close(true) }, ok)));
  });

  CS.store = {
    get(k, d) { try { const v = localStorage.getItem("cs." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("cs." + k, JSON.stringify(v)); } catch { } },
  };

  CS.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* "?" tips: a small button beside a control. Clicking it shows what the control does; clicking
     elsewhere, Esc or scrolling hides it. CS.tip(text) makes one; elements in the page with
     data-tip="…" get one from CS.tips.scan() (after the element, or inside it with data-tip-at="in"). */
  let tipEl = null, tipFor = null;
  function hideTip() { if (tipEl) tipEl.classList.add("hidden"); tipFor = null; }
  function showTip(anchor, text) {
    if (!tipEl) {
      tipEl = CS.el("div", { class: "tippop hidden", role: "tooltip" });
      document.body.append(tipEl);
      document.addEventListener("click", e => { if (!e.target.closest(".tippop, .tipq")) hideTip(); });
      document.addEventListener("keydown", e => { if (e.key === "Escape") hideTip(); });
      window.addEventListener("resize", hideTip);
      document.addEventListener("scroll", hideTip, true);
    }
    if (tipFor === anchor) { hideTip(); return; }
    tipFor = anchor;
    tipEl.textContent = text;
    tipEl.classList.remove("hidden");
    const r = anchor.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
    let y = r.bottom + 6;
    if (y + h > innerHeight - 8) y = r.top - h - 6;
    tipEl.style.left = x + "px"; tipEl.style.top = Math.max(8, y) + "px";
  }
  CS.tip = function (text) {
    if (!text) return null;
    const b = CS.el("button", { type: "button", class: "tipq", "aria-label": "What is this?", title: "What is this?" }, "?");
    b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); showTip(b, text); });
    return b;
  };
  CS.tips = {
    hide: hideTip,
    scan(root = document) {
      for (const e of root.querySelectorAll("[data-tip]")) {
        if (e.dataset.tipDone) continue;
        e.dataset.tipDone = "1";
        const b = CS.tip(e.dataset.tip);
        if (e.dataset.tipAt === "in") e.append(b); else e.after(b);
      }
    },
  };

  /* Seeded random numbers (mulberry32) so a seed gives the same prompt again. */
  CS.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  CS.newSeed = () => Math.floor(Math.random() * 4294967295);

  /* Rough token count (CLIP-style): words and punctuation, long words count double. */
  CS.tokens = function (text) {
    const m = String(text).match(/[A-Za-z]+|\d+|[^\sA-Za-z\d]/g) || [];
    let n = 0; for (const w of m) n += w.length > 9 ? 2 : 1;
    return n;
  };
  CS.meter = function (text) {
    const n = CS.tokens(text);
    if (!n) return "";
    const chunks = Math.ceil(n / 75);
    return `≈ ${n} tokens · ${chunks} × 75` + (chunks > 3 ? " · long" : "");
  };

  /* Friendly names for list names in the dropdowns. */
  const WORDS = {
    athl: "athletic", avg: "average", musc: "muscular", vheavy: "very heavy", bt: "build", y: "", opt: "optional",
    desc: "description", vis: "look only", fspecies: "fantasy species", fveh: "", rveh: "", veh: "vehicle", loc: "",
    acc: "accessory", f: "", m: "", any: "", prompt: "", char: "", create: "", random: "", ctry: "country", w: "with",
    num: "number", bld: "building", reldesc: "", pdesc: "", lensf: "lens", rtb: "", masc: "mascot", trad: "tradition", fig: "figure",
    fund: "fundraiser", inj: "injury", hr: "", na: "", wrest: "wrestling", bantoy: "banned toy", fadtoy: "fad toy", fweap: "", gw: "", tr: "",
    grp: "group", preg: "pregnancy", bcf: "BC Ferries", subj: "", cam: "camera", lite: "light", photostyle: "photo style", cond: "condition", expr: "expression", culture: "",
  };
  const HAIR = { C: "curly hair", K: "coily hair", S: "straight hair", W: "wavy hair" };
  // Words given a plain name in v6.0; mixes saved before that spell them out (CS.friendly(name, true)).
  const SINCE_V6 = new Set(["rtb", "masc", "trad", "fig", "fund", "inj", "hr", "na", "wrest", "bantoy", "fadtoy", "fweap", "gw", "tr", "grp", "preg", "bcf", "subj", "cam", "lite", "photostyle", "cond", "expr", "culture"]);
  // Names that say where a scene is from before what it shows (cities_na_ny_e1_pl_harbor): only what it shows.
  const SCENE = /^(?:cities_na_[a-z]+|hr_[a-z0-9]+|ferries_[a-z]+)_(?:(?:e\d+|now)_)?(?:pl|s|h|f|look)_(.+)$/;
  CS.friendly = function (name, old) {
    if (!name) return "";
    if (!old) { const m = SCENE.exec(name); if (m) name = m[1]; }
    let n = name.replace(/__/g, "_").replace(/(^|_)age(\d+)_(\d+)(?=_|$)/g, "$1age $2–$3");
    const toks = n.split("_").filter(Boolean);
    const out = [];
    toks.forEach((t, i) => {
      if (i === toks.length - 1 && HAIR[t]) { out.push(HAIR[t]); return; }
      const w = Object.prototype.hasOwnProperty.call(WORDS, t) && !(old && SINCE_V6.has(t)) ? WORDS[t] : t;
      if (w) out.push(w);
    });
    const s = out.join(" ").replace(/\s+/g, " ").trim() || name;
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  /* A folder's plain name: the longest part of its path the menu map names, or its own words. */
  CS.folderName = function (path) {
    if (!path) return "";
    const named = (CS.meta && CS.meta.folders) || {};
    const parts = path.split("/");
    for (let n = parts.length; n > 0; n--) {
      const hit = named[parts.slice(0, n).join("/")];
      if (hit) return hit;
    }
    const s = parts.slice(1).join(" › ").replace(/_/g, " ") || path;
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  /* Asks for one line of text; returns it, or null. */
  CS.ask = (title, label, value, note, ok = "Save") => CS.modal((box, close) => {
    const inp = CS.el("input", { type: "text", maxlength: "80", value: value || "" });
    inp.onkeydown = e => { if (e.key === "Enter") close(inp.value.trim() || null); };
    box.append(CS.el("h3", {}, title), CS.el("div", { class: "field" }, CS.el("label", {}, label), inp),
      note ? CS.el("p", { class: "muted small" }, note) : "",
      CS.el("div", { class: "btns" }, CS.el("button", { onclick: () => close(null) }, "Cancel"),
        CS.el("button", { class: "primary", onclick: () => close(inp.value.trim() || null) }, ok)));
  });

  CS.copy = async function (text) {
    try { await navigator.clipboard.writeText(text); CS.toast("Copied"); }
    catch {
      const t = CS.el("textarea", {}, text); document.body.append(t); t.select();
      document.execCommand("copy"); t.remove(); CS.toast("Copied");
    }
  };

  CS.inForge = new URLSearchParams(location.search).get("host") === "forge" && window.parent !== window;

  /* CS.forgeSend is in forge.js. */
  CS.forgeDialog = function (text, lines) {
    return CS.modal((box, close) => {
      const tgt = CS.el("select", {},
        CS.el("option", { value: "txt2img" }, "txt2img prompt"),
        CS.el("option", { value: "img2img" }, "img2img prompt"),
        CS.el("option", { value: "txt2img_pff" }, "txt2img · Prompts from file or textbox"),
        CS.el("option", { value: "img2img_pff" }, "img2img · Prompts from file or textbox"));
      const where = CS.el("select", {},
        CS.el("option", { value: "replace" }, "Replace what is there"),
        CS.el("option", { value: "start" }, "Add at the beginning"),
        CS.el("option", { value: "end" }, "Add at the end"));
      const go = CS.el("input", { type: "checkbox" });
      const last = CS.store.get("forgeSend", {}); if (last.t) tgt.value = last.t; if (last.w) where.value = last.w; go.checked = !!last.g;
      const syncWhere = () => { where.options[0].disabled = tgt.value.endsWith("_pff"); if (where.options[0].disabled && where.value === "replace") where.value = "end"; };
      tgt.onchange = syncWhere; syncWhere();
      box.append(CS.el("h3", {}, "Send to Forge"),
        lines && lines.length > 1 ? CS.el("p", { class: "muted small" }, `${lines.length} prompts, one per line.`) : "",
        CS.el("div", { class: "field" }, CS.el("label", {}, "Where"), tgt),
        CS.el("div", { class: "field" }, CS.el("label", {}, "How"), where),
        CS.el("label", { class: "small" }, go, " Go to that tab after sending"),
        CS.el("p", { class: "muted small" }, "For Prompts from file or textbox, the extension picks that script for you if it isn't picked yet; lines already in its box are kept."),
        CS.el("div", { class: "btns" }, CS.el("button", { onclick: () => close() }, "Cancel"),
          CS.el("button", { class: "primary", onclick: () => {
            CS.store.set("forgeSend", { t: tgt.value, w: where.value, g: go.checked });
            CS.forgeSend(text, tgt.value, where.value, lines, go.checked); close();
          } }, "Send")));
    });
  };
})(window.CS);
