/* Drop and Create: the Create page. */
(function (CS) {
  const { el, $, $$ } = CS;
  const C = CS.C = {
    menu: null, subject: null, opts: { output: "desc", length: "r", vis: false, named: false, view: null },
    filt: { fresh: false, scene: false, era: "", where: "" }, edited: null,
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
      if (!count) continue;
      const b = el("button", { class: "menu" + (m.adult ? " adult" : "") + (C.menu === m.id ? " active" : ""), title: m.blurb },
        el("span", { class: "mi" }, m.icon || "•"), el("span", { class: "ml" }, m.label), el("span", { class: "mc" }, count.toLocaleString()));
      if (m.new_count && (CS.adult || !m.adult)) b.querySelector(".ml").append(el("span", { class: "newtag", title: `${m.new_count.toLocaleString()} new since Wildcards ${CS.meta.new_since}` }, "new"));
      b.onclick = () => selectMenu(m.id);
      const li = el("li", {}, b);
      if (C.menu === m.id && C.subjectsCache[m.id]) li.append(subMenu(m.id));
      ul.append(li);
    }
    $("#favCount").textContent = (CS.store.get("favs", []).length || "") + "";
  }

  /* The folders of a menu under their plain names; folders with the same name are one entry. */
  function foldersOf(menu) {
    const out = new Map();
    for (const g of C.subjectsCache[menu] || []) {
      const n = g.items.filter(s => CS.adult || !s.a).length;
      if (n) { const name = CS.folderName(g.g); out.set(name, (out.get(name) || 0) + n); }
    }
    return [...out].sort((a, b) => a[0].localeCompare(b[0]));
  }
  function subMenu(menu) {
    const now = $("#groupSelect").value;
    const ul = el("ul", { class: "submenus" });
    for (const [name, n] of foldersOf(menu)) {
      const b = el("button", { class: "submenu" + (now === name ? " active" : ""), title: name }, el("span", { class: "ml" }, name), el("span", { class: "mc" }, n.toLocaleString()));
      b.onclick = () => { $("#groupSelect").value = now === name ? "" : name; renderMenus(); renderSubjects(); };
      ul.append(el("li", {}, b));
    }
    return ul;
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
    $("#subjectsPane").classList.remove("start"); $("#subjTitle").textContent = (m.icon || "") + " " + m.label;
    $("#subjBlurb").textContent = m.blurb || "";
    $("#subjFilter").value = "";
    $("#subjList").innerHTML = "<div class='special muted'>Loading…</div>";
    await loadSubjects(id);
    if (C.menu !== id) return;
    C.filt.era = C.filt.where = "";
    const gs = $("#groupSelect");
    gs.innerHTML = "";
    gs.classList.remove("hidden");
    gs.append(el("option", { value: "" }, "All folders"));
    for (const [name, n] of foldersOf(id)) gs.append(el("option", { value: name }, `${name} (${n})`));
    gs.onchange = () => { renderMenus(); renderSubjects(); };
    renderMenus();
    $("#subjFilter").oninput = CS.debounce(renderSubjects, 120);
    renderSubjects();
  }

  function subjRow(s, menu, g) {
    const b = el("button", { class: "subj" + (C.subject && C.subject.id === s.id ? " active" : "") });
    b.append(el("span", { class: "sl" }, s.l || CS.friendly(s.id)));
    if (s.t) b.append(el("span", { class: "st" }, s.t));
    if (s.len) b.append(el("span", { class: "badge", title: "Short / medium / long" }, s.len.toUpperCase().split("").join("·")));
    if (s.v) b.append(el("span", { class: "badge", title: "Show: " + s.v.map(v => CS.viewName(v[0], s.v.map(x => x[0]))).join(", ") }, s.v.length + " views"));
    else if (s.pr || s.k === "p") b.append(el("span", { class: "badge", title: "Has full-scene prompts" }, "scene"));
    if (s.w) b.append(el("span", { class: "badge" }, s.w));
    if (s.e) b.append(el("span", { class: "badge", title: "When it is set" }, s.e[1]));
    if (s.new) b.append(el("span", { class: "badge new", title: "New in Wildcards " + s.new }, "new"));
    if (s.a) b.append(el("span", { class: "badge a" }, "19+"));
    if (s.pv && /[a-z]{2}/i.test(s.pv)) b.append(el("span", { class: "sp" }, s.pv));
    b.onclick = () => selectSubject(Object.assign({}, s, { menu, g }));
    return b;
  }

  function renderSubjects() {
    const box = $("#subjList");
    box.innerHTML = "";
    const groups = C.subjectsCache[C.menu] || [];
    const gsel = $("#groupSelect").value;
    const q = $("#subjFilter").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    renderFilters(groups);
    const f = C.filt, filtering = f.fresh || f.scene || f.era || f.where;
    const row = (k, icon, title, blurb) => box.append(el("button", { class: "subj" + (C.subject && C.subject.k === k ? " active" : ""), onclick: () => openBuilder(k) },
      el("span", { class: "sl" }, icon + " " + title), el("span", { class: "sp" }, blurb)));
    const builders = () => { if (!q.length && !gsel && !filtering) for (const [k, b] of Object.entries(CS.builders))
      if (CS.canBuild(k) && (b.menu === C.menu || (k === "place" && ["history", "wrestling"].includes(C.menu)))) row(k, b.icon, b.title, b.blurb); };
    if (C.menu !== "person") builders();
    if (C.menu === "person" && !gsel && !filtering) {
      box.append(el("button", { class: "subj" + (C.subject && C.subject.k === "person" ? " active" : ""), onclick: () => selectSubject({ id: "__person__", k: "person", l: "Build a person", menu: "person" }) },
        el("span", { class: "sl" }, "🧑 Build a person"), el("span", { class: "sp" }, "Sex, age band, length, clothing; then every detail in Detailed mode.")));
      box.append(el("button", { class: "subj" + (C.subject && C.subject.k === "group" ? " active" : ""), onclick: () => selectSubject({ id: "__group__", k: "group", l: "Build a group", menu: "person" }) },
        el("span", { class: "sl" }, "👥 Build a group"), el("span", { class: "sp" }, "2 to 4 people, each named first, then described; then how they get on, place and camera.")));
      builders();
      for (const c of CS.characters.list()) if (q.every(w => (c.name + " " + c.text).toLowerCase().includes(w))) box.append(el("button", { class: "subj", onclick: () => CS.characters.open(c.name) },
        el("span", { class: "sl" }, "🎴 " + c.name), el("span", { class: "badge" }, "character"), el("span", { class: "sp" }, c.text)));
    }
    let shown = 0;
    for (const g of groups) {
      if (gsel && CS.folderName(g.g) !== gsel) continue;
      const items = g.items.filter(s => (CS.adult || !s.a) && filterOk(s) &&
        (!q.length || q.every(w => ((s.l || "") + " " + (s.t || "") + " " + s.id + " " + (s.pv || "")).toLowerCase().includes(w))));
      if (!items.length) continue;
      box.append(el("div", { class: "grouphead", title: g.g }, CS.folderName(g.g)));
      for (const s of items.slice(0, 800)) { box.append(subjRow(s, C.menu, g.g)); shown++; }
      if (items.length > 800) box.append(el("div", { class: "special muted small" }, `${items.length - 800} more: use the filter.`));
      if (shown > 2500) { box.append(el("div", { class: "special muted small" }, "Pick a folder or filter to see more.")); break; }
    }
    if (!shown && C.menu !== "person") box.append(el("div", { class: "special muted" }, "Nothing matches."));
  }

  /* The filters above the subject list: new, has a scene, era and place (shown when the menu has them). */
  const filterOk = s => { const f = C.filt; return (!f.fresh || s.new) && (!f.scene || s.pr || s.v || s.k === "p") && (!f.era || (s.e && s.e[1] === f.era)) && (!f.where || s.w === f.where); };
  function renderFilters(groups) {
    const box = $("#filterRow"), f = C.filt;
    const items = groups.flatMap(g => g.items).filter(s => CS.adult || !s.a);
    box.innerHTML = "";
    const chip = (key, text, tip) => { const b = el("button", { class: "chip" + (f[key] ? " on" : ""), title: tip }, text); b.onclick = () => { f[key] = !f[key]; renderSubjects(); }; box.append(b); };
    if (items.some(s => s.new)) chip("fresh", "New", `Only what came after Wildcards ${CS.meta.new_since}`); else f.fresh = false;
    if (items.some(s => s.pr || s.v || s.k === "p") && items.some(s => !(s.pr || s.v || s.k === "p"))) chip("scene", "Has a scene", "Only subjects with a full-scene prompt"); else f.scene = false;
    const eras = [...new Map(items.filter(s => s.e).map(s => [s.e[1], s.e[0]]))].sort((a, b) => a[1] - b[1]);
    const places = [...new Set(items.filter(s => s.w).map(s => s.w))].sort((a, b) => a.localeCompare(b));
    const drop = (key, first, values) => { if (values.length < 2) { f[key] = ""; return; }
      const s = el("select", { title: first }, el("option", { value: "" }, first), ...values.map(v => el("option", { value: v }, v))); s.value = f[key];
      s.onchange = () => { f[key] = s.value; renderSubjects(); }; box.append(s); };
    drop("era", "Any era", eras.map(e => e[0])); drop("where", "Any place", places);
    const c = el("button", { class: "chip" + (CS.settings.compact ? " on" : ""), title: "Compact: names only, without the preview line" }, "≡");
    c.onclick = () => { CS.settings.compact = !CS.settings.compact; CS.saveSettings(); CS.applyLook(); renderFilters(groups); };
    box.append(c);
    box.classList.remove("hidden");
  }

  const openBuilder = k => selectSubject({ id: `__${k}__`, k, l: CS.builders[k].title, menu: CS.builders[k].menu });

  /* Favourites, recent and browse */
  async function special(kind) {
    C.menu = null; renderMenus();
    $$(".sidebar .menu").forEach(b => b.classList.toggle("active", b.dataset.special === kind));
    const box = $("#subjList"); box.innerHTML = "";
    $("#groupSelect").classList.add("hidden");
    $("#filterRow").classList.add("hidden");
    $("#subjFilter").value = "";
    if (kind === "favs" || kind === "recent") {
      $("#subjectsPane").classList.remove("start"); $("#subjTitle").textContent = kind === "favs" ? "★ Favourites" : "🕘 Recent subjects";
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
    if (kind === "deep") { CS.deepSearch(box, C.deepQ || ""); C.deepQ = ""; return; }
    // browse every list
    $("#subjectsPane").classList.remove("start"); $("#subjTitle").textContent = "🗂️ Browse all lists";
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
    const rec = { id: s.id, k: s.k, len: s.len, vis: s.vis, nm: s.nm, pr: s.pr, v: s.v, w: s.w, e: s.e, new: s.new, l: s.l, t: s.t, pv: s.pv, a: s.a, menu: s.menu, g: s.g };
    const arr = CS.store.get(kind, []).filter(x => x.id !== s.id);
    arr.unshift(rec); CS.store.set(kind, arr.slice(0, max));
  }

  function rootList() {
    const s = C.subject, o = C.opts;
    if (!s) return null;
    if (s.k === "person") return CS.P.listName();
    if (s.k === "group") return CS.G.listName();
    if (CS.builders[s.k]) return CS.builders[s.k].listName();
    if (o.view && s.v) { const v = s.v.find(x => x[0] === o.view); if (v) return v[1]; }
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
      C.opts = { output: s.k === "f" && CS.settings.preferScene && s.pr ? "scene" : "desc", length: "r", vis: false, named: false, view: null };
      C.extras = C.extras.filter(x => x.keep);
    }
    const own = CS.builders[s.k];
    const built = s.k === "person" || s.k === "group" || !!own;
    if (!built) remember("recent", s, 30);
    $("#builderEmpty").classList.add("hidden");
    CS.showPage("create");
    $("#builderBody").classList.remove("hidden");
    $$(".subj").forEach(b => b.classList.remove("active"));
    $("#bTitle").textContent = s.l || CS.friendly(s.id);
    $("#bSub").innerHTML = "";
    $("#bSub").append(own ? own.crumb : s.k === "person" ? "People › makers" : s.k === "group" ? "People › group scenes" : CS.folderName(s.g || ""), s.w ? " · " + s.w : "", s.e ? " · " + s.e[1] : "", s.t ? " · " + s.t : "");
    $("#favBtn").textContent = CS.store.get("favs", []).some(x => x.id === s.id) ? "★" : "☆";
    $("#favBtn").classList.toggle("hidden", built);
    $("#personForm").classList.toggle("hidden", s.k !== "person");
    $("#groupForm").classList.toggle("hidden", s.k !== "group");
    $("#builderForm").classList.toggle("hidden", !own);
    $("#saveCharBtn").classList.toggle("hidden", s.k !== "person");
    const redo = () => { resetRoot(); roll(true); snapshot(); };
    if (s.k === "person") await CS.P.render($("#personForm"), redo);
    if (s.k === "group") await CS.G.render($("#groupForm"), groupChanged);
    if (own) await own.render($("#builderForm"), redo);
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
    if (!s || (s.k !== "f" && !s.v)) { row.classList.add("hidden"); return; }
    row.classList.remove("hidden");
    const change = fn => v => { fn(v); renderOpts(); resetRoot(); roll(true); snapshot(); };
    if (s.v) {
      const have = s.v.map(v => v[0]);
      const items = [...(s.k === "f" ? [["desc", "Description"]] : []), ...(s.k === "f" && s.pr && !have.includes("main") ? [["main", "Full scene"]] : []), ...have.map(v => [v, CS.viewName(v, have)])];
      const now = o.view || (s.k === "f" ? (o.output === "scene" ? "main" : "desc") : (s.v.find(v => v[1] === s.id) || s.v[0])[0]);
      row.append(segCtl("Show", now, items, change(v => { o.view = have.includes(v) ? v : null; o.output = v === "desc" ? "desc" : "scene"; }),
        "The same thing in different shots, from the release's own lists: a place empty or with people, one person or a crowd, and so on. As a photo adds the release's framing words."));
      if (s.k !== "f") return;
    } else if (s.pr) row.append(segCtl("Output", o.output, [["desc", "Description"], ["scene", "Full scene"]], change(v => o.output = v),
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
    if (s.k === "group" || s.k === "scene") return "n";
    if (s.k === "person" && CS.P.pron()) return CS.P.pron();
    return CS.R.pronOf(text);
  }
  const PRON_WHO = { f: "the subject is “she”", m: "the subject is “he”", n: "the lists use “they” for this person" };

  const ctxOpts = () => { const k = C.subject && C.subject.k; return k === "group" ? CS.G.ctxOpts() : CS.builders[k] ? CS.builders[k].ctxOpts() : {}; };
  const keepFn = () => { const k = C.subject && C.subject.k; return k === "group" ? CS.G.keep : CS.builders[k] ? narrowed(CS.builders[k].ctxOpts()) : null; };
  /* Wildcard form: does this slot, or one inside it, have fewer lines than its list because of the form's
     choices (or another list in its place)? Then its rolled line is written out, or the choices would be lost. */
  function narrowed(o) {
    const test = slot => {
      const d = CS.api.cached(slot.list);
      if (!d || slot.used == null || !d.lines[slot.used]) return false;
      if (o.filter && d.lines.some(l => !o.filter(slot.list, l, slot))) return true;
      const refs = CS.R.refsIn(d.lines[slot.used].p);
      return (slot.kids[slot.used] || []).some((k, i) => k.list !== refs[i] || test(k));
    };
    return test;
  }

  /* Clothes and injuries added to a person: "She wears …", "He has …", with the pronoun the release uses for them. */
  const LEAD = { clothes: { f: "She wears", m: "He wears", n: "They wear", "": "Wearing" }, injury: { f: "She has", m: "He has", n: "They have", "": "With" } };
  const leadOf = (x, want) => LEAD[x.addon] ? LEAD[x.addon][want || ""] : null;
  const dressed = (x, text, want) => leadOf(x, want) && text.trim() ? `${leadOf(x, want)} ${text.trim().replace(/[.\s]+$/, "")}.` : text;

  /* One roll: the subject, then each add-on. Add-on lines whose she/he doesn't fit are skipped. */
  async function build(seed) {
    const ctx = CS.R.ctx(seed, CS.adult, {}, ctxOpts());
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
      if (bad) warnings.push(`The ${CS.friendly(x.slot.list)} add-on says “${bad}”, but ${C.subject.k === "group" || C.subject.k === "scene" ? "there is more than one person" : PRON_WHO[want]}. ` +
        "Roll again, or pick another line for it in its tree.");
      xnodes.push(xn);
    }
    const parts = xnodes.map((x, i) => dressed(C.extras[i], x.text, want));
    const text = tidy([xnodes.some(x => x.wraps) ? "" : node.text, ...parts].filter(p => p && p.trim()).join(" "));
    return { node, xnodes, warnings, want, text };
  }

  /* Does anything in this roll need the 19+ switch? */
  function usesAdult() {
    let hit = !!(C.subject && C.subject.a);
    [C.root, ...C.extras.map(x => x.slot)].forEach(r => r && CS.R.walkSlots(r, s => { const d = CS.api.cached(s.list); if (d && (d.a || (s.used != null && d.lines[s.used] && d.lines[s.used].a))) hit = true; }));
    return hit;
  }
  /* Every part of the current roll that has something to choose from: [slot, name, depth]. */
  function partsNow() {
    const out = [];
    const walk = (slot, depth) => {
      const d = CS.api.cached(slot.list);
      if (d && !d.missing && d.lines.filter(l => CS.adult || !l.a).length > 1) out.push([slot, partName(slot), depth]);
      if (slot.used != null) (slot.kids[slot.used] || []).forEach(k => walk(k, depth + 1));
    };
    if (C.root) walk(C.root, 0);
    C.extras.forEach(x => walk(x.slot, 0));
    return out;
  }

  let rolling = 0;
  async function roll(newSeed) {
    if (!C.root) { renderPreview(); return; }
    if (newSeed) {
      C.seed = CS.newSeed();
      [C.root, ...C.extras.map(x => x.slot)].forEach(r => CS.R.walkSlots(r, s => { s.salt = null; }, false));
    }
    if (C.edited != null) {  // a new roll replaces what you typed; it is kept in Recent prompts
      if (C.edited.trim() !== C.text) { CS.history.add(C.edited); CS.toast("Your edited prompt is kept in Recent prompts"); }
      C.edited = null; showEdit(false);
    }
    $("#seedInput").value = C.seed;
    const my = ++rolling;
    try {
      const { node, xnodes, warnings, want, text } = await build(C.seed);
      if (my !== rolling) return;
      C.node = node; C.xnodes = xnodes; C.warnings = warnings; C.want = want; C.text = text;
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
    // wildcard form
    const wp = [];
    const mix = mixOpts();
    const mainWild = CS.R.wild(C.root, keepFn(), mix);
    if (!wraps) wp.push(mainWild);
    C.extras.forEach((x, i) => {
      if (C.xnodes[i] && C.xnodes[i].wraps) {
        const lines = x.slot.list + "_lines";
        const ticked = x.slot.pick == null && x.slot.only;
        wp.push("${content=" + mainWild + "}" + (CS.api.cached(lines) && !ticked ? `__${lines}__` : CS.R.wild(x.slot, null, mix)));
      } else wp.push(dressed(x, CS.R.wild(x.slot, null, mix), C.want));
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

  /* Each main part of the prompt gets its own colour, and everything inside it keeps that colour.
     The main parts are those of the first line with more than one list in it. */
  let key = [];
  const partName = slot => { const d = CS.api.cached(slot.list); return d && d.label ? d.label : CS.friendly(slot.list); };
  function mainNode(node) {
    let n = node;
    for (;;) {
      const kids = n.parts.filter(p => typeof p !== "string" && p.text.trim());
      if (kids.length !== 1 || n.parts.some(p => typeof p === "string" && /\w{3}/.test(p))) return n;
      n = kids[0];
    }
  }
  function nodeHTML(node, main, colour) {
    if (typeof node === "string") return CS.esc(node);
    const inner = node.parts.map(p => {
      if (node === main && typeof p !== "string" && p.text.trim()) { key.push([p, key.length % 8]); return nodeHTML(p, main, key.length - 1); }
      return nodeHTML(p, main, colour);
    }).join("");
    return `<span class="seg-s${colour == null ? "" : " c" + colour % 8}" data-sid="${node.sid}" title="${CS.esc(partName(node.slot))}">${inner}</span>`;
  }
  function renderKey() {
    const box = $("#colorKey");
    box.innerHTML = "";
    const on = C.node && C.edited == null && !$("#wildForm").checked && CS.settings.key !== false && key.length > 1;
    box.classList.toggle("hidden", !on);
    if (on) key.slice(0, 24).forEach(([n, c]) => box.append(el("button", { class: "keychip c" + c, title: "Go to this choice: " + n.slot.list, onclick: () => goToSlot(n.slot) }, partName(n.slot))));
  }
  function showEdit(on) {
    $("#editBox").classList.toggle("hidden", !on);
    $("#preview").classList.toggle("hidden", on);
    $("#editBtn").textContent = on ? "Back to the rolled one" : "✎ Edit";
    if (on) { $("#editBox").value = C.edited; $("#editBox").focus(); }
  }

  function renderPreview() {
    const pv = $("#preview");
    const wildOn = $("#wildForm").checked;
    const warn = $("#warnBox"), ws = C.node ? (C.warnings || []) : [];
    warn.innerHTML = ""; ws.forEach(t => warn.append(el("div", {}, "⚠ " + t))); warn.classList.toggle("hidden", !ws.length);
    key = [];
    if (!C.node) { pv.innerHTML = "<span class='muted'>Your prompt appears here.</span>"; $("#tokenMeter").textContent = ""; renderKey(); return; }
    if (wildOn) {
      pv.textContent = C.wildText;
      pv.classList.add("plain");
    } else {
      pv.classList.remove("plain");
      const wraps = C.xnodes.some(x => x.wraps);
      const html = [];
      if (!wraps) html.push(nodeHTML(C.node, mainNode(C.node)));
      C.xnodes.forEach((x, i) => {
        key.push([x, key.length % 8]);
        const own = nodeHTML(x, null, key.length - 1);
        const lead = leadOf(C.extras[i], C.want);
        html.push(lead && x.text.trim() ? lead + " " + own + (/[.]\s*$/.test(x.text) ? "" : ".") : own);
      });
      pv.innerHTML = html.join(" ");
    }
    renderKey();
    $("#tokenMeter").textContent = CS.meter(currentText());
  }
  const currentText = () => C.edited != null ? C.edited.trim() : $("#wildForm").checked ? C.wildText : C.text;
  CS.C.currentText = currentText;

  /* Clicking part of the preview opens that choice in the tree. */
  function onPreviewClick(e) {
    const span = e.target.closest(".seg-s");
    if (!span) return;
    const slot = CS.R.sidMap.get(+span.dataset.sid);
    if (slot) goToSlot(slot);
  }
  function goToSlot(slot) {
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
    const rr = el("button", { class: "lk", title: "Roll this part again; everything else stays" }, "↻");
    rr.onclick = async () => {
      slot.pick = null;
      const before = C.text;
      for (let i = 0; i < 6 && (i === 0 || C.text === before); i++) { slot.salt = CS.newSeed(); await roll(false); }
      snapshot();
    };
    const canBan = d && line && !d.virtual && d.lines.length > 1;
    const ban = canBan ? el("button", { class: "lk", title: "Never use this line again (you can bring it back in My library)" }, "🚫") : null;
    if (ban) ban.onclick = async () => { await CS.bans.add(slot.list, line); if (slot.pick === idx) slot.pick = null; await roll(false); snapshot(); CS.toast("That line won't be rolled again. My library › Banned lines brings it back.", 3500); };
    const sname = d && d.label ? d.label : CS.friendly(slot.list);
    wrap.append(el("div", { class: "slotrow" }, tw, el("span", { class: "sname", title: d && d.virtual ? sname : slot.list }, sname), choice, rr, lk, ban));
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
    if (addonId === "clothes") return addClothes();
    let name;
    if (addonId === "injury") name = await CS.builders.injury.anyList();
    else {
      const ad = CS.addons.find(a => a.id === addonId);
      name = await chooseFromGroups(ad.label, ad.groups.map(g => ({ g: CS.folderName(g.g), items: g.items })));
    }
    if (!name) return;
    const slot = CS.R.newSlot(name);
    C.extras.push({ addon: addonId, slot });
    await roll(false); snapshot();
  }

  /* Dress the person: fashion by decade, or any clothing subject, worn by the person you built. */
  async function addClothes() {
    const s = C.subject;
    if (!s) return;
    if (s.k === "group" || s.k === "scene") { CS.toast(s.k === "scene" ? "Each person's clothes are chosen in their own row above." : "Each person's clothes are chosen in Build a group above.", 3500); return; }
    const sex = pronWant(C.node ? C.node.text : "");
    const fashion = [];
    for (const [g, names] of Object.entries(await CS.api.browse("fashion"))) {
      const fit = names.filter(n => /^culture_gw_tr\d{4}_/.test(n) && (sex === "m" ? n.endsWith("_m") : sex === "f" ? n.endsWith("_f") : /_[fm]$/.test(n)));
      if (fit.length) fashion.push({ g: "Fashion by decade", sub: g, items: fit });
    }
    const other = (await loadSubjects("clothing")).map(g => ({ g: CS.folderName(g.g), items: g.items.filter(x => (CS.adult || !x.a) && !/_person_prompt$/.test(x.id)).map(x => x.id) })).filter(g => g.g !== "Fashion by decade" && g.items.length);
    const name = await chooseFromGroups("Dress the person", [{ g: "Fashion by decade", items: fashion.flatMap(f => f.items).sort() }, ...other]);
    if (!name) return;
    if (s.k === "person" && (CS.P.state().cloth === "w_clothes" || CS.P.state().era)) {
      CS.P.setState({ cloth: "body", era: "" });
      await CS.P.render($("#personForm"), () => { resetRoot(); roll(true); snapshot(); });
      resetRoot();
      CS.toast("Clothing is now “Body only”, so the outfit isn't described twice.", 3500);
    }
    C.extras = C.extras.filter(x => x.addon !== "clothes");
    C.extras.unshift({ addon: "clothes", slot: CS.R.newSlot(name) });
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
      row.append(el("div", { class: "xl" }, (ad ? ad.label : { clothes: "Clothes", injury: "Injury" }[x.addon] || x.addon) + " · " + partName(x.slot),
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
      built: C.subject && CS.builders[C.subject.k] ? CS.builders[C.subject.k].state() : undefined,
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
    if (CS.builders[r.subject.k]) CS.builders[r.subject.k].setState(r.built);
    if ((r.extras || []).some(x => x.addon === "injury")) await CS.builders.injury.anyList();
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

  /* ---------------- save ---------------- */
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

  /* ---------------- global search ---------------- */
  const doSearch = CS.debounce(async () => {
    const q = $("#globalSearch").value.trim();
    const box = $("#searchResults");
    if (q.length < 2) { box.classList.add("hidden"); return; }
    const hits = await CS.api.search(q, CS.adult);
    box.innerHTML = "";
    box.append(el("button", { class: "sres deep", onclick: () => { box.classList.add("hidden"); C.deepQ = q; special("deep"); } }, `🔎 Look for “${q}” inside the lists' own text`));
    if (!hits.length) box.append(el("div", { class: "special muted" }, "No subject has that name."));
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
    $("#copyBtn").onclick = () => { if (C.node) { CS.copy(currentText()); CS.history.add(currentText(), recipe(), true); } };
    $("#saveBtn").onclick = () => { if (C.node) CS.saveDialog([currentText()], [recipe()]); };
    $("#uberBtn").onclick = () => { if (C.node) { CS.U.add(currentText(), C.subject.l || C.subject.id); CS.toast("Added to UberPrompt"); } };
    $("#batchBtn").onclick = () => CS.variations();
    $("#compareBtn").onclick = () => CS.compareRolls();
    $("#editBtn").onclick = () => {
      if (!C.node) return;
      if (C.edited == null) { C.edited = currentText(); showEdit(true); } else { C.edited = null; showEdit(false); }
      renderPreview();
    };
    $("#editBox").oninput = () => { C.edited = $("#editBox").value; $("#tokenMeter").textContent = CS.meter(C.edited); };
    $("#saveCharBtn").onclick = () => { if (C.node) CS.characters.saveCurrent(); };
    $("#forgeBtn").onclick = () => { if (C.node) CS.forgeDialog(currentText()); };
    $("#queueBtn").onclick = () => { if (C.node) CS.queue.dialog([currentText()]); };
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
    renderMenus(); CS.renderStart();
    loadPresets();
    if (C.menu) { const m = CS.meta.menus.find(x => x.id === C.menu); if (m && m.adult && !CS.adult) { C.menu = null; $("#subjList").innerHTML = ""; } else if (C.menu) renderSubjects(); }
    if (C.subject && C.subject.a && !CS.adult) {
      C.subject = null; C.root = null; C.node = null;
      $("#builderBody").classList.add("hidden"); $("#builderEmpty").classList.remove("hidden"); C.edited = null; showEdit(false); renderPreview();
    } else if (C.subject) {
      if (C.subject.k === "person") await CS.P.render($("#personForm"), () => { resetRoot(); roll(true); snapshot(); });
      if (C.subject.k === "group") await CS.G.render($("#groupForm"), groupChanged);
      const own = CS.builders[C.subject.k];
      if (own) { await own.render($("#builderForm"), () => { resetRoot(); roll(true); snapshot(); }); if (C.root && C.root.list !== rootList()) resetRoot(); }
      await roll(false);
    }
  };
  Object.assign(CS.C, { loadPresets, usesAdult, partsNow, partName, build, roll, resetRoot, snapshot, tidy, special, openBuilder, loadSubjects, chooseFromGroups, slotView, refreshList: () => { if (C.menu) renderSubjects(); } });
  CS.C.selectMenu = selectMenu;
  CS.C.selectSubject = selectSubject;
})(window.CS);
