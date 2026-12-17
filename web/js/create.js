/* Drop and Create: the Create page. */
(function (CS) {
  const { el, $, $$ } = CS;
  const C = CS.C = {
    menu: null, subject: null, opts: { output: "desc", length: "r", vis: false, named: false },
    root: null, extras: [], seed: CS.newSeed(), mode: "quick", node: null, text: "", wildText: "",
    subjectsCache: {}, undo: [], redo: [],
  };

  /* ---------------- sidebar menus ---------------- */
  function renderMenus() {
    const ul = $("#menuList");
    ul.innerHTML = "";
    for (const m of CS.meta.menus) {
      if (m.adult && !CS.adult) continue;
      const count = CS.adult ? m.count : m.count - (m.adult_count || 0);
      const b = el("button", { class: "menu" + (m.adult ? " adult" : "") + (C.menu === m.id ? " active" : ""), title: m.blurb },
        el("span", { class: "mi" }, m.icon || "•"), el("span", { class: "ml" }, m.label), el("span", { class: "mc" }, count.toLocaleString()));
      b.onclick = () => selectMenu(m.id);
      ul.append(el("li", {}, b));
    }
    $("#favCount").textContent = (CS.store.get("favs", []).length || "") + "";
  }

  async function loadSubjects(menu) {
    if (!C.subjectsCache[menu]) C.subjectsCache[menu] = await CS.api.subjects(menu);
    return C.subjectsCache[menu];
  }

  async function selectMenu(id) {
    C.menu = id;
    $$(".sidebar .menu").forEach(b => b.classList.remove("active"));
    renderMenus();
    const m = CS.meta.menus.find(x => x.id === id);
    $("#subjTitle").textContent = (m.icon || "") + " " + m.label;
    $("#subjBlurb").textContent = m.blurb || "";
    $("#subjFilter").value = "";
    $("#subjList").innerHTML = "<div class='special muted'>Loading…</div>";
    const groups = await loadSubjects(id);
    const gs = $("#groupSelect");
    gs.innerHTML = "";
    gs.classList.remove("hidden");
    gs.append(el("option", { value: "" }, "All folders"));
    for (const g of groups) {
      const n = g.items.filter(s => CS.adult || !s.a).length;
      if (n) gs.append(el("option", { value: g.g }, `${g.g.split("/").slice(1).join(" › ") || g.g} (${n})`));
    }
    gs.onchange = renderSubjects;
    $("#subjFilter").oninput = CS.debounce(renderSubjects, 120);
    renderSubjects();
  }

  function subjRow(s, menu, g) {
    const b = el("button", { class: "subj" + (C.subject && C.subject.id === s.id ? " active" : "") });
    b.append(el("span", { class: "sl" }, s.l || CS.friendly(s.id)));
    if (s.t) b.append(el("span", { class: "st" }, s.t));
    if (s.len) b.append(el("span", { class: "badge", title: "Short / medium / long" }, s.len.toUpperCase().split("").join("·")));
    if (s.pr || s.k === "p") b.append(el("span", { class: "badge", title: "Has full-scene prompts" }, "scene"));
    if (s.a) b.append(el("span", { class: "badge a" }, "19+"));
    if (s.pv) b.append(el("span", { class: "sp" }, s.pv));
    b.onclick = () => selectSubject(Object.assign({}, s, { menu, g }));
    return b;
  }

  function renderSubjects() {
    const box = $("#subjList");
    box.innerHTML = "";
    const groups = C.subjectsCache[C.menu] || [];
    const gsel = $("#groupSelect").value;
    const q = $("#subjFilter").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (C.menu === "person") {
      box.append(el("button", { class: "subj" + (C.subject && C.subject.k === "person" ? " active" : ""), onclick: () => selectSubject({ id: "__person__", k: "person", l: "Build a person", menu: "person" }) },
        el("span", { class: "sl" }, "🧑 Build a person"), el("span", { class: "sp" }, "Sex, age band, length, clothing; then every detail in Detailed mode.")));
      box.append(el("button", { class: "subj" + (C.subject && C.subject.k === "group" ? " active" : ""), onclick: () => selectSubject({ id: "__group__", k: "group", l: "Build a group", menu: "person" }) },
        el("span", { class: "sl" }, "👥 Build a group"), el("span", { class: "sp" }, "2 or 3 people, each named first, then described; then mood, place and camera.")));
    }
    let shown = 0;
    for (const g of groups) {
      if (gsel && g.g !== gsel) continue;
      const items = g.items.filter(s => (CS.adult || !s.a) &&
        (!q.length || q.every(w => ((s.l || "") + " " + (s.t || "") + " " + s.id + " " + (s.pv || "")).toLowerCase().includes(w))));
      if (!items.length) continue;
      box.append(el("div", { class: "grouphead" }, g.g.split("/").slice(1).join(" › ") || g.g));
      for (const s of items.slice(0, 800)) { box.append(subjRow(s, C.menu, g.g)); shown++; }
      if (items.length > 800) box.append(el("div", { class: "special muted small" }, `${items.length - 800} more: use the filter.`));
      if (shown > 2500) { box.append(el("div", { class: "special muted small" }, "Pick a folder or filter to see more.")); break; }
    }
    if (!shown && C.menu !== "person") box.append(el("div", { class: "special muted" }, "Nothing matches."));
  }

  /* Favourites, recent and browse */
  async function special(kind) {
    C.menu = null; renderMenus();
    $$(".sidebar .menu").forEach(b => b.classList.toggle("active", b.dataset.special === kind));
    const box = $("#subjList"); box.innerHTML = "";
    $("#groupSelect").classList.add("hidden");
    $("#subjFilter").value = "";
    if (kind === "favs" || kind === "recent") {
      $("#subjTitle").textContent = kind === "favs" ? "★ Favourites" : "🕘 Recent subjects";
      $("#subjBlurb").textContent = kind === "favs" ? "Click ☆ beside a subject's name to add it here." : "The last subjects you opened.";
      const items = CS.store.get(kind, []).filter(s => CS.adult || !s.a);
      const draw = () => {
        box.innerHTML = "";
        const q = $("#subjFilter").value.toLowerCase();
        items.filter(s => !q || (s.l || s.id).toLowerCase().includes(q)).forEach(s => box.append(subjRow(s, s.menu, s.g)));
        if (!items.length) box.append(el("div", { class: "special muted" }, "Nothing yet."));
      };
      $("#subjFilter").oninput = draw; draw();
      return;
    }
    // browse every list
    $("#subjTitle").textContent = "🗂️ Browse all lists";
    $("#subjBlurb").textContent = "Every list in every module, by folder. For when you know what you want.";
    const mods = CS.meta.modules.filter(m => CS.adult || !m.adult);
    const msel = el("select", {}, el("option", { value: "" }, "Pick a module…"), ...mods.map(m => el("option", { value: m.id }, `${m.id} (${m.lists.toLocaleString()})`)));
    const fsel = el("select", {}, el("option", { value: "" }, "Pick a folder…"));
    const res = el("div", {});
    box.append(el("div", { class: "special" }, msel, el("div", { style: "height:6px" }), fsel), res);
    let tree = {};
    msel.onchange = async () => {
      tree = msel.value ? await CS.api.browse(msel.value) : {};
      fsel.innerHTML = ""; fsel.append(el("option", { value: "" }, "Pick a folder…"));
      Object.keys(tree).forEach(f => fsel.append(el("option", { value: f }, `${f} (${tree[f].length})`)));
      res.innerHTML = "";
    };
    const draw = () => {
      res.innerHTML = "";
      const q = $("#subjFilter").value.toLowerCase();
      (tree[fsel.value] || []).filter(n => !q || n.toLowerCase().includes(q)).slice(0, 1500).forEach(n => {
        res.append(el("button", { class: "subj", onclick: () => selectSubject({ id: n, k: "raw", l: CS.friendly(n), menu: null, g: fsel.value }) },
          el("span", { class: "sl" }, CS.friendly(n)), el("span", { class: "sp" }, n)));
      });
    };
    fsel.onchange = draw; $("#subjFilter").oninput = CS.debounce(draw, 120);
  }

  /* ---------------- choosing a subject ---------------- */
  function remember(kind, s, max) {
    const rec = { id: s.id, k: s.k, len: s.len, vis: s.vis, nm: s.nm, pr: s.pr, l: s.l, t: s.t, pv: s.pv, a: s.a, menu: s.menu, g: s.g };
    const arr = CS.store.get(kind, []).filter(x => x.id !== s.id);
    arr.unshift(rec); CS.store.set(kind, arr.slice(0, max));
  }

  function rootList() {
    const s = C.subject, o = C.opts;
    if (!s) return null;
    if (s.k === "person") return CS.P.listName();
    if (s.k === "group") return CS.G.listName();
    if (s.k !== "f") return s.id;
    if (o.output === "scene" && s.pr) return s.id + "_prompt";
    if (o.named && s.nm) return s.id + "_named";
    if (o.vis && s.vis) {
      const want = o.length === "l" ? "l" : o.length === "m" ? "m" : null;
      if (want && s.vis.includes(want)) return s.id + (want === "l" ? "_vis_long" : "_vis_medium");
      if (s.vis.includes("l")) return s.id + "_vis_long";
      return s.id + "_vis_medium";
    }
    if (o.length === "s" && s.len.includes("s")) return s.id + "_short";
    if (o.length === "m" && s.len.includes("m")) return s.id + "_medium";
    if (o.length === "l" && s.len.includes("l")) return s.id + "_long";
    return s.id;
  }

  async function selectSubject(s, keep) {
    if (s.a && !CS.adult) { CS.toast("Switch on “I'm 19+” to use this."); return; }
    C.subject = s;
    if (!keep) {
      C.opts = { output: s.k === "f" && CS.settings.preferScene && s.pr ? "scene" : "desc", length: "r", vis: false, named: false };
      C.extras = C.extras.filter(x => x.keep);
    }
    const built = s.k === "person" || s.k === "group";
    if (!built) remember("recent", s, 30);
    $("#builderEmpty").classList.add("hidden");
    $("#builderBody").classList.remove("hidden");
    $$(".subj").forEach(b => b.classList.remove("active"));
    $("#bTitle").textContent = s.l || CS.friendly(s.id);
    $("#bSub").innerHTML = "";
    $("#bSub").append(s.k === "person" ? "People › makers" : s.k === "group" ? "People › group scenes" : (s.g || ""), s.t ? " · " + s.t : "");
    $("#favBtn").textContent = CS.store.get("favs", []).some(x => x.id === s.id) ? "★" : "☆";
    $("#favBtn").classList.toggle("hidden", built);
    $("#personForm").classList.toggle("hidden", s.k !== "person");
    $("#groupForm").classList.toggle("hidden", s.k !== "group");
    if (s.k === "person") await CS.P.render($("#personForm"), () => { resetRoot(); roll(true); snapshot(); });
    if (s.k === "group") await CS.G.render($("#groupForm"), groupChanged);
    renderOpts();
    resetRoot();
    await roll(true);
    snapshot();
  }

  function resetRoot() {
    const name = rootList();
    C.root = name ? CS.R.newSlot(name) : null;
    if (C.root) C.root.open = true;
  }
  // Changing a person keeps any scene you locked; changing how many people starts the scene again.
  function groupChanged() {
    if (!C.root || C.root.list !== rootList()) resetRoot();
    roll(true); snapshot();
  }

  function segCtl(label, value, items, onPick, tip) {
    const seg = el("div", { class: "seg" });
    for (const [v, text, disabled, cls] of items) {
      const b = el("button", { class: (v === value ? "on " : "") + (cls || ""), disabled: !!disabled }, text);
      b.onclick = () => onPick(v);
      seg.append(b);
    }
    return el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), seg);
  }

  function renderOpts() {
    const row = $("#optsRow");
    row.innerHTML = "";
    const s = C.subject, o = C.opts;
    if (!s || s.k !== "f") { row.classList.add("hidden"); return; }
    row.classList.remove("hidden");
    const change = fn => v => { fn(v); renderOpts(); resetRoot(); roll(true); snapshot(); };
    if (s.pr) row.append(segCtl("Output", o.output, [["desc", "Description"], ["scene", "Full scene"]], change(v => o.output = v),
      "Description: just the subject. Full scene: a whole picture prompt built around it, from the subject's own _prompt list."));
    if (o.output === "desc") {
      row.append(segCtl("Length", o.length, [["r", "Random"], ["s", "Short", !s.len.includes("s")], ["m", "Medium", !s.len.includes("m")], ["l", "Long", !s.len.includes("l")]],
        change(v => o.length = v), "How long the description is. Only the lengths this subject has can be picked; Random picks among them the way the list does."));
      if (s.vis) row.append(segCtl("Look only", o.vis ? "y" : "n", [["n", "Off"], ["y", "On"]], change(v => { o.vis = v === "y"; if (o.vis) o.named = false; }),
        "Describe only how it looks, the fullest way (the list's _vis_ version)."));
      if (s.nm) row.append(segCtl("Named", o.named ? "y" : "n", [["n", "Off"], ["y", "On"]], change(v => { o.named = v === "y"; if (o.named) o.vis = false; }),
        "Uses the subject's _named list instead of the plain one."));
    }
  }

  /* ---------------- rolling ---------------- */

  /* Which pronouns the add-ons must fit: "f" (she/her), "m" (he/him), "n" (neither) or null (no check).
     A built person uses the pronouns the release uses for that kind; a group has more than one person,
     so a lone "she" or "he" would be unclear; any other subject is read from its finished text. */
  function pronWant(text) {
    const s = C.subject;
    if (!s) return null;
    if (s.k === "group") return "n";
    if (s.k === "person" && CS.P.pron()) return CS.P.pron();
    return CS.R.pronOf(text);
  }
  const PRON_WHO = { f: "the subject is “she”", m: "the subject is “he”", n: "the lists use “they” for this person" };

  /* One roll: the subject, then each add-on. Add-on lines whose she/he doesn't fit are skipped. */
  async function build(seed) {
    const ctx = CS.R.ctx(seed, CS.adult, {}, C.subject && C.subject.k === "group" ? CS.G.ctxOpts() : {});
    const node = await CS.R.resolve(C.root, ctx);
    const warnings = [...(ctx.warnings || [])];
    const want = pronWant(node.text);
    const filter = want ? (list, line) => !CS.R.pronClash(CS.R.literal(line.p), want) : null;
    const xnodes = [];
    for (const x of C.extras) {
      const xctx = CS.R.ctx(seed ^ 0x9e3779b9 ^ xnodes.length, CS.adult, { content: node.text.trim() }, filter ? { filter } : {});
      const xn = await CS.R.resolve(x.slot, xctx);
      xn.wraps = xctx.usedVars.has("content");
      const own = xn.wraps ? xn.text.split(node.text.trim()).join(" ") : xn.text;
      const bad = want && CS.R.pronClash(own, want);
      if (bad) warnings.push(`The ${CS.friendly(x.slot.list)} add-on says “${bad}”, but ${C.subject.k === "group" ? "there is more than one person" : PRON_WHO[want]}. ` +
        "Roll again, or pick another line for it in its tree.");
      xnodes.push(xn);
    }
    return { node, xnodes, warnings };
  }

  let rolling = 0;
  async function roll(newSeed) {
    if (!C.root) { renderPreview(); return; }
    if (newSeed) C.seed = CS.newSeed();
    $("#seedInput").value = C.seed;
    const my = ++rolling;
    try {
      const { node, xnodes, warnings } = await build(C.seed);
      if (my !== rolling) return;
      C.node = node; C.xnodes = xnodes; C.warnings = warnings;
      composeText();
      renderPreview();
      renderTree();
      writeMixFiles();
      CS.history.add(C.text, recipe());
    } catch (e) {
      CS.toast("Couldn't build it: " + e.message, 4000);
      console.error(e);
    }
  }

  function composeText() {
    const wraps = C.xnodes.some(x => x.wraps);
    const pieces = [];
    if (!wraps) pieces.push(C.node.text);
    C.xnodes.forEach(x => pieces.push(x.text));
    C.text = tidy(pieces.filter(p => p && p.trim()).join(" "));
    // wildcard form
    const wp = [];
    const mix = mixOpts();
    const mainWild = CS.R.wild(C.root, C.subject && C.subject.k === "group" ? CS.G.keep : null, mix);
    if (!wraps) wp.push(mainWild);
    C.extras.forEach((x, i) => {
      if (C.xnodes[i] && C.xnodes[i].wraps) {
        const lines = x.slot.list + "_lines";
        const ticked = x.slot.pick == null && x.slot.only;
        wp.push("${content=" + mainWild + "}" + (CS.api.cached(lines) && !ticked ? `__${lines}__` : CS.R.wild(x.slot, null, mix)));
      } else wp.push(CS.R.wild(x.slot, null, mix));
    });
    C.wildText = tidy(wp.join(" "));
  }
  const tidy = t => t.replace(/[ \t]+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();

  /* How ticked lines ("Pick several") are written in wildcard form (Settings): inline {a|b|c} for
     Dynamic Prompts, a wildcard file of their own (__dc_mixes/name__), or the line rolled here. */
  const MIX_SUB = "dc_mixes";
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "mix";
  function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  /* A wildcard file repeats a line to weight it, as the release does; the repeats are kept as small as they can be. */
  function fileLines(alts) {
    let g = 0; for (const a of alts) g = gcd(g, a.c);
    let cs = alts.map(a => a.c / (g || 1));
    const sum = cs.reduce((x, y) => x + y, 0);
    if (sum > 1000) cs = cs.map(c => Math.max(1, Math.round(c * 1000 / sum)));
    const out = [];
    alts.forEach((a, i) => { for (let k = 0; k < cs[i]; k++) out.push(a.t.replace(/\s+/g, " ")); });
    return out;
  }
  function mixOpts() {
    C.mixFiles = [];
    return {
      form: CS.settings.mixForm || "inline", adult: CS.adult,
      file: (slot, alts) => {
        const lines = fileLines(alts);
        const d = CS.api.cached(slot.list);
        const name = slot.mixName ? slug(slot.mixName) : slug(d && d.virtual ? "person_mix" : slot.list) + "_" + hash(lines.join("\n"));
        C.mixFiles.push({ name, lines });
        return MIX_SUB + "/" + name;
      },
    };
  }
  const written = new Map();
  async function writeMixFiles() {
    if (!$("#wildForm").checked || (CS.settings.mixForm || "inline") !== "file" || !C.mixFiles || !C.mixFiles.length) return;
    const files = C.mixFiles.filter(f => written.get(f.name) !== hash(f.lines.join("\n")));
    if (!files.length) return;
    try {
      await CS.api.mixFiles(CS.settings.mixDir || "", files);
      files.forEach(f => written.set(f.name, hash(f.lines.join("\n"))));
    } catch (e) { CS.toast("Couldn't write the mix file: " + e.message, 5000); }
  }

  function nodeHTML(node, top) {
    if (typeof node === "string") return CS.esc(node);
    const inner = node.parts.map(p => nodeHTML(p)).join("");
    if (top) return inner;
    return `<span class="seg-s d${node.depth % 6}" data-sid="${node.sid}" title="${CS.esc(CS.friendly(node.slot.list))}">${inner}</span>`;
  }

  function renderPreview() {
    const pv = $("#preview");
    const wildOn = $("#wildForm").checked;
    const warn = $("#warnBox"), ws = C.node ? (C.warnings || []) : [];
    warn.innerHTML = ""; ws.forEach(t => warn.append(el("div", {}, "⚠ " + t))); warn.classList.toggle("hidden", !ws.length);
    if (!C.node) { pv.innerHTML = "<span class='muted'>Your prompt appears here.</span>"; $("#tokenMeter").textContent = ""; return; }
    if (wildOn) {
      pv.textContent = C.wildText;
      pv.classList.add("plain");
    } else {
      pv.classList.remove("plain");
      const wraps = C.xnodes.some(x => x.wraps);
      const html = [];
      if (!wraps) html.push(nodeHTML(C.node, true));
      C.xnodes.forEach(x => html.push(`<span class="seg-s d5" data-sid="${x.sid}" title="${CS.esc(CS.friendly(x.slot.list))}">${nodeHTML(x, true)}</span>`));
      pv.innerHTML = html.join(" ");
    }
    $("#tokenMeter").textContent = CS.meter(currentText());
  }
  const currentText = () => $("#wildForm").checked ? C.wildText : C.text;
  CS.C.currentText = currentText;

  /* Clicking part of the preview opens that choice in the tree. */
  function onPreviewClick(e) {
    const span = e.target.closest(".seg-s");
    if (!span) return;
    const slot = CS.R.sidMap.get(+span.dataset.sid);
    if (!slot) return;
    setMode("detailed");
    let p = CS.R.parentOf.get(slot);
    while (p) { p.open = true; p = CS.R.parentOf.get(p); }
    renderTree();
    const row = document.querySelector(`[data-slotid="${slotId(slot)}"]`);
    if (row) {
      row.scrollIntoView({ block: "center", behavior: "smooth" });
      row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
      const btn = row.querySelector(".choice"); if (btn) setTimeout(() => btn.click(), 350);
    }
  }
  const ids = new WeakMap(); let idn = 0;
  const slotId = s => { if (!ids.has(s)) ids.set(s, ++idn); return ids.get(s); };

  /* ---------------- the choices tree ---------------- */
  function slotView(slot, isRoot, noKids) {
    const d = CS.api.cached(slot.list);
    const wrap = el("div", { class: "slot" + (isRoot ? " root" : ""), "data-slotid": slotId(slot) });
    const idx = slot.pick != null ? slot.pick : slot.used;
    const line = d && idx != null ? d.lines[idx] : null;
    const hasKids = !noKids && line && CS.R.refsIn(line.p).length > 0;
    const tw = el("button", { class: "tw", title: hasKids ? "Show the parts inside" : "" }, hasKids ? (slot.open ? "▾" : "▸") : "");
    tw.onclick = () => { if (hasKids) { slot.open = !slot.open; renderTree(); } };
    const label = line ? CS.lineText(line.p) : (d && d.missing ? "(missing list)" : "…");
    const ticks = slot.pick == null && slot.only && slot.only.length ? slot.only.length : 0;
    const tag = ticks ? el("span", { class: "mixtag", title: "Random picks only from the lines you ticked" }, slot.mixName ? `★ ${slot.mixName}` : `☑ ${ticks} of ${d ? d.u : "?"}`) : null;
    const choice = el("button", { class: "choice " + (slot.pick == null ? "random" : "set") + (ticks ? " ticks" : ""), title: label },
      el("span", { class: "ct" }, label || "(empty)"), tag || el("span", { class: "muted small" }, d ? `${d.u}` : ""));
    choice.onclick = () => CS.picker.open(choice, slot.list, {
      pick: slot.pick, only: slot.only, adult: CS.adult,
      onPick: async i => { slot.mixName = null; if (i == null) { slot.pick = null; slot.only = null; } else CS.R.setPick(slot, i); slot.open = i != null; await roll(false); snapshot(); },
      onOnly: async (idxs, mixName) => { CS.R.setOnly(slot, idxs); slot.mixName = mixName || null; await roll(false); snapshot(); },
    });
    // Locking keeps the rolled line; unlocking goes back to Random (from the ticked lines, if any).
    const lk = el("button", { class: "lk", title: slot.pick == null ? "Keep this (lock)" : (slot.only ? "Back to Random from the ticked lines" : "Back to Random") }, slot.pick == null ? "🔓" : "🔒");
    lk.onclick = async () => { if (slot.pick == null) { if (slot.used != null) CS.R.setPick(slot, slot.used); } else slot.pick = null; await roll(false); snapshot(); };
    const sname = d && d.label ? d.label : CS.friendly(slot.list);
    wrap.append(el("div", { class: "slotrow" }, tw, el("span", { class: "sname", title: d && d.virtual ? sname : slot.list }, sname), choice, lk));
    if (hasKids && slot.open) {
      const kids = CS.R.kidsFor(slot, idx);
      kids.forEach(k => wrap.append(slotView(k, false)));
    }
    return wrap;
  }

  function renderTree() {
    const t = $("#slotTree");
    // Quick mode shows only the subject's own top choice (so it can be ticked); Detailed shows the whole tree.
    t.classList.toggle("hidden", !C.root);
    t.classList.toggle("quick", C.mode !== "detailed");
    if (C.root) { t.innerHTML = ""; t.append(slotView(C.root, true, C.mode !== "detailed")); }
    renderExtras();
  }

  function setMode(m) {
    C.mode = m;
    $$("#modeSeg button").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    $("#modeHint").textContent = m === "quick" ? "Quick: everything inside is Random. Click the choice to pick one or tick several; Detailed shows every part." : "Detailed: click any choice to pick one or tick several; ▸ opens the parts inside; 🔓 keeps what the last roll picked.";
    renderTree();
  }

  /* ---------------- extras (style, camera, setting, action) ---------------- */
  async function addExtra(addonId) {
    if (!CS.addons) CS.addons = await CS.api.addons();
    const ad = CS.addons.find(a => a.id === addonId);
    const name = await chooseFromGroups(ad.label, ad.groups);
    if (!name) return;
    const slot = CS.R.newSlot(name);
    C.extras.push({ addon: addonId, slot });
    await roll(false); snapshot();
  }

  function chooseFromGroups(title, groups) {
    return CS.modal((box, close) => {
      const q = el("input", { type: "search", placeholder: "Search…" });
      const list = el("div", { class: "checklist" });
      const draw = () => {
        list.innerHTML = "";
        const w = q.value.toLowerCase().split(/\s+/).filter(Boolean);
        let n = 0;
        for (const g of groups) {
          const items = g.items.filter(x => w.every(t => (x + " " + CS.friendly(x)).toLowerCase().includes(t)));
          if (!items.length) continue;
          list.append(el("div", { class: "grouphead" }, g.g));
          for (const x of items.slice(0, 400)) {
            list.append(el("button", { class: "subj", onclick: () => close(x) }, el("span", { class: "sl" }, CS.friendly(x)), el("span", { class: "sp" }, x)));
            if (++n > 1200) break;
          }
        }
      };
      q.oninput = CS.debounce(draw, 100);
      box.append(el("h3", {}, title), q, el("div", { style: "height:8px" }), list,
        el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel")));
      draw();
    });
  }

  function renderExtras() {
    const box = $("#extraList");
    box.innerHTML = "";
    C.extras.forEach((x, i) => {
      const ad = (CS.addons || []).find(a => a.id === x.addon);
      const row = el("div", { class: "extra" });
      row.append(el("div", { class: "xl" }, (ad ? ad.label : x.addon) + " · " + CS.friendly(x.slot.list),
        x.addon === "style" ? el("span", { class: "muted" }, "  (wraps your subject when the style has a place for it)") : null));
      const t = el("div", { class: "xtree" }); t.append(slotView(x.slot, true));
      row.append(t,
        el("button", { class: "ghost small", title: "Keep this when changing subject", onclick: () => { x.keep = !x.keep; renderExtras(); } }, x.keep ? "📌 kept" : "📌"),
        el("button", { class: "ghost small", title: "Move up", onclick: async () => { if (i) { C.extras.splice(i - 1, 0, C.extras.splice(i, 1)[0]); await roll(false); snapshot(); } } }, "↑"),
        el("button", { class: "ghost small", title: "Remove", onclick: async () => { C.extras.splice(i, 1); await roll(false); snapshot(); } }, "✕"));
      box.append(row);
    });
  }

  /* ---------------- undo / redo / presets ---------------- */
  function recipe() {
    return {
      subject: C.subject, opts: C.opts, seed: C.seed,
      person: C.subject && C.subject.k === "person" ? CS.P.state() : undefined,
      group: C.subject && C.subject.k === "group" ? CS.G.state() : undefined,
      root: C.root ? CS.R.serialize(C.root) : null,
      extras: C.extras.map(x => ({ addon: x.addon, keep: !!x.keep, slot: CS.R.serialize(x.slot) })),
    };
  }
  CS.C.recipe = recipe;

  function snapshot() {
    const r = JSON.stringify(recipe());
    if (C.undo[C.undo.length - 1] === r) return;
    C.undo.push(r); if (C.undo.length > 100) C.undo.shift();
    C.redo = [];
  }
  async function restore(r) {
    if (!r || !r.subject) return;
    if (r.subject.a && !CS.adult) { CS.toast("That one needs “I'm 19+” switched on."); return; }
    C.subject = r.subject; C.opts = r.opts; C.seed = r.seed;
    if (r.subject.k === "person") { CS.P.setState(r.person); await CS.P.render($("#personForm"), () => { resetRoot(); roll(true); snapshot(); }); }
    if (r.subject.k === "group") CS.G.setState(r.group);
    await selectSubject(r.subject, true).catch(() => {});
    C.opts = r.opts; renderOpts();
    C.root = r.root ? CS.R.deserialize(r.root) : null;
    C.extras = (r.extras || []).map(x => ({ addon: x.addon, keep: x.keep, slot: CS.R.deserialize(x.slot) }));
    C.seed = r.seed;
    await roll(false);
  }
  CS.C.restore = restore;
  async function undo() { if (C.undo.length < 2) return; C.redo.push(C.undo.pop()); await restore(JSON.parse(C.undo[C.undo.length - 1])); }
  async function redo() { if (!C.redo.length) return; const r = C.redo.pop(); C.undo.push(r); await restore(JSON.parse(r)); }

  async function loadPresets() {
    try { CS.presets = await CS.api.storeGet("presets"); } catch { CS.presets = {}; }
    const sel = $("#presetSelect");
    sel.innerHTML = ""; sel.append(el("option", { value: "" }, "Presets…"));
    Object.keys(CS.presets).sort().forEach(k => {
      if (CS.presets[k].subject && CS.presets[k].subject.a && !CS.adult) return;
      sel.append(el("option", { value: k }, k));
    });
  }
  async function savePreset() {
    const name = await CS.modal((box, close) => {
      const inp = el("input", { type: "text", placeholder: "e.g. Elderly fisherman, wavy grey hair" });
      inp.onkeydown = e => { if (e.key === "Enter") close(inp.value.trim()); };
      box.append(el("h3", {}, "Save these choices as a preset"), el("div", { class: "field" }, el("label", {}, "Name"), inp),
        el("p", { class: "muted small" }, "Keeps the subject, options, every choice you've fixed and the add-ons. Random parts stay Random."),
        el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"), el("button", { class: "primary", onclick: () => close(inp.value.trim()) }, "Save")));
    });
    if (!name) return;
    CS.presets[name] = recipe();
    await CS.api.storePut("presets", CS.presets);
    await loadPresets(); CS.toast("Preset saved");
  }

  /* ---------------- save, batch ---------------- */
  CS.saveDialog = function (lines, recipes, title) {
    return CS.modal(async (box, close) => {
      let files = [];
      try { files = await CS.api.files(); } catch { }
      const mode = el("select", {}, el("option", { value: "append" }, "Add to a prompt list (one prompt per line)"), el("option", { value: "new" }, "Save as its own new file"));
      const pick = el("select", {}, el("option", { value: "" }, "New list…"), ...files.map(f => el("option", { value: f.file }, `${f.file} (${f.lines})`)));
      const name = el("input", { type: "text", placeholder: "File name" });
      const last = CS.store.get("lastFile", "");
      if (last && files.some(f => f.file === last)) pick.value = last;
      const rec = el("input", { type: "checkbox" }); rec.checked = !!CS.settings.recipes;
      const sync = () => { pick.parentElement.classList.toggle("hidden", mode.value === "new"); name.parentElement.classList.toggle("hidden", mode.value === "append" && pick.value !== ""); };
      mode.onchange = sync; pick.onchange = sync;
      const go = async () => {
        const file = mode.value === "append" && pick.value ? pick.value : name.value.trim();
        if (!file) { name.focus(); return; }
        try {
          const r = await CS.api.save({ file, lines, mode: mode.value, recipes: rec.checked ? recipes : null });
          CS.store.set("lastFile", r.file);
          CS.toast(`Saved ${r.added} line${r.added === 1 ? "" : "s"} to ${r.file}`);
          close(r);
        } catch (e) { CS.toast(e.message, 4000); }
      };
      name.onkeydown = e => { if (e.key === "Enter") go(); };
      box.append(el("h3", {}, title || (lines.length > 1 ? `Save ${lines.length} prompts` : "Save this prompt")),
        el("div", { class: "field" }, el("label", {}, "How"), mode),
        el("div", { class: "field" }, el("label", {}, "List file"), pick),
        el("div", { class: "field" }, el("label", {}, "File name (.txt is added)"), name),
        recipes ? el("label", { class: "small" }, rec, " Also save the choices (so it can be reopened and changed)") : null,
        el("p", { class: "muted small" }, "Files go in the saved prompts folder: " + (CS.metaInfo.saved_dir || "")),
        el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"), el("button", { class: "primary", onclick: go }, "Save")));
      sync();
    });
  };

  async function batch() {
    if (!C.root) return;
    const n = await CS.modal((box, close) => {
      const inp = el("input", { type: "number", min: 1, max: 500, value: CS.store.get("batchN", 10) });
      box.append(el("h3", {}, "Make variations"), el("p", { class: "muted small" }, "Keeps every choice you've fixed and re-rolls the Random parts with new seeds."),
        el("div", { class: "field" }, el("label", {}, "How many"), inp),
        el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"), el("button", { class: "primary", onclick: () => close(+inp.value) }, "Make them")));
    });
    if (!n) return;
    CS.store.set("batchN", n);
    CS.toast("Making " + n + "…");
    const out = [], recs = [];
    const keepSeed = C.seed;
    for (let i = 0; i < Math.min(n, 500); i++) {
      C.seed = CS.newSeed();
      const { node, xnodes: xn } = await build(C.seed);
      const wraps = xn.some(x => x.wraps);
      out.push(tidy([wraps ? "" : node.text, ...xn.map(x => x.text)].filter(Boolean).join(" ")));
      recs.push(recipe());
    }
    C.seed = keepSeed; await roll(false);
    await CS.modal((box, close) => {
      const ol = el("ol", { class: "lines" }, ...out.map(t => el("li", {}, el("div", { class: "lt" }, t))));
      box.append(el("h3", {}, `${out.length} variations`), ol,
        el("div", { class: "btns" },
          el("button", { onclick: () => { CS.copy(out.join("\n")); } }, "Copy all"),
          el("button", { onclick: async () => { await CS.saveDialog(out, recs, `Save ${out.length} prompts`); } }, "Save…"),
          el("button", { onclick: () => { out.forEach(t => CS.U.add(t, "Variation of " + (C.subject.l || C.subject.id))); CS.toast("Added to UberPrompt"); } }, "→ UberPrompt"),
          CS.inForge ? el("button", { class: "forge", onclick: () => CS.forgeDialog(out.join("\n"), out) }, "Send to Forge…") : null,
          el("button", { class: "primary", onclick: () => close() }, "Done")));
    });
  }

  /* ---------------- global search ---------------- */
  const doSearch = CS.debounce(async () => {
    const q = $("#globalSearch").value.trim();
    const box = $("#searchResults");
    if (q.length < 2) { box.classList.add("hidden"); return; }
    const hits = await CS.api.search(q, CS.adult);
    box.innerHTML = "";
    if (!hits.length) box.append(el("div", { class: "special muted" }, "Nothing found."));
    for (const h of hits) {
      const m = CS.meta.menus.find(x => x.id === h.menu) || {};
      const b = subjRow(h.s, h.menu, h.g); b.className = "sres";
      b.prepend(el("span", { class: "muted small" }, (m.icon || "") + " " + (m.label || "") + " · "));
      b.onclick = async () => { box.classList.add("hidden"); await selectMenu(h.menu); selectSubject(Object.assign({}, h.s, { menu: h.menu, g: h.g })); };
      box.append(b);
    }
    box.classList.remove("hidden");
  }, 200);

  /* ---------------- wiring ---------------- */
  CS.initCreate = function () {
    renderMenus();
    $("#globalSearch").addEventListener("input", doSearch);
    $("#globalSearch").addEventListener("keydown", e => { if (e.key === "Escape") $("#searchResults").classList.add("hidden"); });
    document.addEventListener("click", e => { if (!e.target.closest(".searchbox")) $("#searchResults").classList.add("hidden"); });
    $$(".sidebar [data-special]").forEach(b => b.onclick = () => special(b.dataset.special));
    $$("#modeSeg button").forEach(b => b.onclick = () => { setMode(b.dataset.mode); CS.settings.mode = b.dataset.mode; CS.saveSettings(); });
    $$("[data-addon]").forEach(b => b.onclick = () => addExtra(b.dataset.addon));
    $("#preview").addEventListener("click", onPreviewClick);
    $("#rollBtn").onclick = async () => { await roll(true); snapshot(); };
    $("#lockAllBtn").onclick = async () => {
      if (!C.root) return;
      [C.root, ...C.extras.map(x => x.slot)].forEach(r => CS.R.walkSlots(r, s => { if (s.used != null) s.pick = s.used; }));
      await roll(false); snapshot(); CS.toast("Everything is locked; unlock parts to vary them.");
    };
    $("#unlockAllBtn").onclick = async () => {
      if (!C.root) return;
      [C.root, ...C.extras.map(x => x.slot)].forEach(r => CS.R.walkSlots(r, s => { s.pick = null; }, false));
      await roll(false); snapshot();
    };
    $("#seedInput").onchange = async () => { C.seed = (+$("#seedInput").value) >>> 0; await roll(false); snapshot(); };
    $("#wildForm").onchange = () => { renderPreview(); writeMixFiles(); };
    CS.C.rewild = () => { if (C.node) { composeText(); renderPreview(); writeMixFiles(); } };
    CS.mixes.load();
    $("#copyBtn").onclick = () => { if (C.node) { CS.copy(currentText()); CS.history.add(currentText(), recipe(), true); } };
    $("#saveBtn").onclick = () => { if (C.node) CS.saveDialog([currentText()], [recipe()]); };
    $("#uberBtn").onclick = () => { if (C.node) { CS.U.add(currentText(), C.subject.l || C.subject.id); CS.toast("Added to UberPrompt"); } };
    $("#batchBtn").onclick = batch;
    $("#forgeBtn").onclick = () => { if (C.node) CS.forgeDialog(currentText()); };
    $("#undoBtn").onclick = undo; $("#redoBtn").onclick = redo;
    $("#favBtn").onclick = () => {
      const s = C.subject; if (!s) return;
      const favs = CS.store.get("favs", []);
      if (favs.some(x => x.id === s.id)) CS.store.set("favs", favs.filter(x => x.id !== s.id));
      else remember("favs", s, 300);
      $("#favBtn").textContent = CS.store.get("favs", []).some(x => x.id === s.id) ? "★" : "☆";
      renderMenus();
    };
    $("#savePresetBtn").onclick = savePreset;
    $("#presetSelect").onchange = async () => {
      const k = $("#presetSelect").value; $("#presetSelect").value = "";
      if (k && CS.presets[k]) { await restore(CS.presets[k]); snapshot(); CS.toast("Preset loaded: " + k); }
    };
    setMode(CS.settings.mode || "quick");
    loadPresets();
    document.addEventListener("keydown", e => {
      const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if (!$("#page-create").classList.contains("active")) return;
      if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); $("#rollBtn").click(); }
      else if (e.ctrlKey && e.shiftKey && (e.key === "C" || e.key === "c")) { e.preventDefault(); $("#copyBtn").click(); }
      else if (!inField && e.ctrlKey && (e.key === "z" || e.key === "Z")) { e.preventDefault(); undo(); }
      else if (!inField && e.ctrlKey && (e.key === "y" || e.key === "Y")) { e.preventDefault(); redo(); }
      else if (!inField && e.key === "/") { e.preventDefault(); $("#globalSearch").focus(); }
    });
  };

  CS.onAdultChange = async function () {
    renderMenus();
    loadPresets();
    if (C.menu) { const m = CS.meta.menus.find(x => x.id === C.menu); if (m && m.adult && !CS.adult) { C.menu = null; $("#subjList").innerHTML = ""; } else if (C.menu) renderSubjects(); }
    if (C.subject && C.subject.a && !CS.adult) {
      C.subject = null; C.root = null; C.node = null;
      $("#builderBody").classList.add("hidden"); $("#builderEmpty").classList.remove("hidden"); renderPreview();
    } else if (C.subject) {
      if (C.subject.k === "person") await CS.P.render($("#personForm"), () => { resetRoot(); roll(true); snapshot(); });
      if (C.subject.k === "group") await CS.G.render($("#groupForm"), groupChanged);
      await roll(false);
    }
  };
  CS.C.selectMenu = selectMenu;
  CS.C.selectSubject = selectSubject;
})(window.CS);
