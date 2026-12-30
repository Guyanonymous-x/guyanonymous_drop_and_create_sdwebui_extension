/* Drop and Create: the start page, banned lines, characters, the My library page and search inside the lists. */
(function (CS) {
  const { el, $ } = CS;
  const today = () => new Date().toISOString().slice(0, 10);

  /* ---------------- how the app looks (Settings) ---------------- */
  CS.applyLook = function () {
    document.documentElement.style.setProperty("--fs", String(CS.settings.size || 1));
    document.body.classList.toggle("compact", !!CS.settings.compact);
  };

  /* ---------------- banned lines ---------------- */
  // { list: [lines as they are written in it] }, in the saved prompts folder (_bans.json).
  let bans = {}; const banCache = new Map();
  const putBans = () => { banCache.clear(); return CS.api.storePut("bans", bans).catch(e => CS.toast("Couldn't save: " + e.message, 4000)); };
  CS.bans = {
    async load() { try { bans = await CS.api.storeGet("bans"); } catch { bans = {}; } banCache.clear(); },
    all: () => bans,
    /* The numbers of the banned lines in this list as it is now (a Set, maybe empty). */
    idxs(list, d) {
      if (!bans[list]) return null;
      if (!banCache.has(list)) {
        const want = new Set(bans[list]);
        banCache.set(list, new Set(d.lines.map((l, i) => want.has(CS.lineKey(l.p)) ? i : -1).filter(i => i >= 0)));
      }
      return banCache.get(list);
    },
    async add(list, line) { const k = CS.lineKey(line.p); (bans[list] = bans[list] || []).includes(k) || bans[list].push(k); await putBans(); },
    async remove(list, text) { bans[list] = (bans[list] || []).filter(t => t !== text); if (!bans[list].length) delete bans[list]; await putBans(); },
  };

  /* ---------------- characters ---------------- */
  // { name: { text, want, recipe, a, saved } }, in the saved prompts folder (_characters.json).
  let chars = {};
  CS.characters = {
    async load() { try { chars = await CS.api.storeGet("characters"); } catch { chars = {}; } },
    get: name => chars[name],
    list: () => Object.keys(chars).filter(n => CS.adult || !chars[n].a).sort((a, b) => a.localeCompare(b)).map(name => Object.assign({ name }, chars[name])),
    async saveCurrent() {
      const name = await CS.ask("Save as a character", "Name", "", "Keeps this person exactly as rolled, with every choice locked, to open again from the People menu or to put in a scene (Build a scene).");
      if (!name) return;
      if (chars[name] && !(await CS.confirm("Replace the character", `There is already a character called “${name}”. Replace it with this one?`, "Replace"))) return;
      const recipe = JSON.parse(JSON.stringify(CS.C.recipe()));
      chars[name] = { text: CS.C.edited != null ? CS.C.edited.trim() : CS.C.text, want: CS.C.want || null, recipe, a: CS.C.usesAdult(), saved: today() };
      await CS.api.storePut("characters", chars);
      CS.toast(`${name} is saved: see People, or My library`); CS.C.refreshList();
    },
    async open(name) {
      const c = chars[name];
      if (!c) return;
      if (c.a && !CS.adult) { CS.toast("Switch on “I'm 19+” to use this character."); return; }
      CS.showPage("create"); await CS.C.restore(c.recipe); CS.C.snapshot();
    },
    async rename(from, to) { chars[to] = chars[from]; delete chars[from]; await CS.api.storePut("characters", chars); },
    async remove(name) { delete chars[name]; await CS.api.storePut("characters", chars); },
  };

  /* ---------------- start page ---------------- */
  CS.renderStart = function () {
    const box = $("#builderEmpty");
    if (!box || !CS.meta) return;
    const tile = (icon, title, text, on, cls) => el("button", { class: "tile " + (cls || ""), onclick: on }, el("span", { class: "ti" }, icon), el("b", {}, title), el("span", { class: "muted small" }, text));
    const go = async (menu, k) => { await CS.C.selectMenu(menu); if (k) CS.C.selectSubject({ id: `__${k}__`, k, l: k === "person" ? "Build a person" : "Build a group", menu }); };
    const builders = [
      tile("🧑", "A person", "Kind, age, clothes, then every detail", () => go("person", "person")),
      tile("👥", "A group", "2, 3 or 4 people, each designed on their own", () => go("person", "group")),
      ...["scene", "place", "mascot", "injury"].filter(CS.canBuild).map(k => { const b = CS.builders[k]; return tile(b.icon, b.title.replace(/^Build /, "").replace(/^a/, "A"), b.blurb, async () => { await CS.C.selectMenu(b.menu); CS.C.openBuilder(k); }); })];
    const menus = CS.meta.menus.filter(m => (CS.adult || !m.adult) && m.count > (CS.adult ? 0 : m.adult_count || 0)).map(m => {
      const n = CS.adult ? m.count : m.count - (m.adult_count || 0);
      const t = tile(m.icon || "•", m.label, `${n.toLocaleString()} subjects`, () => go(m.id), "mini" + (m.adult ? " adult" : ""));
      if (m.new_count) t.querySelector("b").append(el("span", { class: "newtag" }, "new"));
      return t;
    });
    const chips = (kind, title) => {
      const items = CS.store.get(kind, []).filter(s => CS.adult || !s.a).slice(0, 8);
      return items.length ? [el("h3", {}, title), el("div", { class: "chips" }, ...items.map(s => el("button", { class: "chip", onclick: () => CS.C.selectSubject(s) }, s.l || CS.friendly(s.id))))] : [];
    };
    box.className = "start" + (box.classList.contains("hidden") ? " hidden" : "");
    box.innerHTML = "";
    box.append(el("h2", {}, "What do you want to create?"), el("p", { class: "muted" }, "Everything starts as Random; change only what you care about. Press ", el("span", { class: "kbd" }, "/"), " to search everything."),
      el("h3", {}, "Build"), el("div", { class: "tiles" }, ...builders), ...chips("favs", "Favourites"), ...chips("recent", "Recent"), el("h3", {}, "Browse"), el("div", { class: "tiles mini" }, ...menus));
  };

  /* ---------------- search inside the lists ---------------- */
  CS.deepSearch = function (box, q) {
    $("#subjTitle").textContent = "🔎 Search inside lists";
    $("#subjBlurb").textContent = "Finds words in the lines themselves, in every list of the release. Click a line to use it.";
    const inp = el("input", { type: "search", placeholder: "Words the line must hold…", value: q });
    const mod = el("select", {}, el("option", { value: "" }, "Every module"), ...CS.meta.modules.filter(m => CS.adult || !m.adult).map(m => el("option", { value: m.id }, CS.friendly(m.id))));
    const go = el("button", { class: "primary" }, "Search");
    const res = el("div", {});
    box.innerHTML = "";
    box.append(el("div", { class: "special" }, el("div", { class: "row" }, inp, go), el("div", { style: "height:6px" }), mod), res);
    let turn = 0;
    const run = async () => {
      const text = inp.value.trim();
      if (text.length < 3) { res.innerHTML = ""; return; }
      const my = ++turn;
      res.innerHTML = "<div class='special muted'>Searching…</div>";
      let d;
      try { d = await CS.api.searchLines(text, CS.adult, mod.value ? [mod.value] : []); } catch (e) { res.innerHTML = ""; res.append(el("div", { class: "special" }, e.message)); return; }
      if (my !== turn) return;
      res.innerHTML = "";
      if (!d.hits.length) res.append(el("div", { class: "special muted" }, "No line has all of those words."));
      let last = "";
      const words = text.toLowerCase().split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      const rx = new RegExp("(" + words.join("|") + ")", "ig");
      for (const h of d.hits) {
        if (h.module !== last) { res.append(el("div", { class: "grouphead" }, CS.friendly(h.module))); last = h.module; }
        const plain = h.line.replace(/__(\S+?)__(?![a-z0-9_])/g, (m, n) => "[" + CS.friendly(n) + "]");
        const at = Math.max(0, plain.toLowerCase().search(new RegExp(words[0], "i")) - 60);
        res.append(el("button", { class: "subj hit", title: h.list, onclick: () => useLine(h) }, el("span", { class: "sl" }, CS.friendly(h.list)),
          el("span", { class: "sp", html: (at ? "…" : "") + CS.esc(plain.slice(at, at + 260)).replace(rx, "<mark>$1</mark>") })));
      }
      if (d.more) res.append(el("div", { class: "special muted small" }, "There are more. Add a word, or pick one module."));
    };
    go.onclick = run; mod.onchange = run;
    inp.onkeydown = e => { if (e.key === "Enter") run(); };
    $("#subjFilter").oninput = null;
    if (q) run(); else inp.focus();
  };
  async function useLine(h) {
    await CS.C.selectSubject({ id: h.list, k: "raw", l: CS.friendly(h.list), menu: null, g: h.module });
    const d = CS.api.cached(h.list);
    const i = d ? d.lines.findIndex(l => CS.lineKey(l.p) === h.line.trim()) : -1;
    if (i >= 0 && CS.C.root) { CS.R.setPick(CS.C.root, i); await CS.C.roll(false); CS.C.snapshot(); }
  }

  /* ---------------- the My library page ---------------- */
  CS.renderLibrary = async function () {
    const again = () => CS.renderLibrary();
    const btn = (text, on, cls) => el("button", { class: cls || "", onclick: on }, text);
    const fill = (id, items, none) => { const u = $(id); u.innerHTML = ""; if (!items.length) u.append(el("li", { class: "muted small" }, none)); u.append(...items); };
    const rename = async (title, all, from, fn) => {
      const to = await CS.ask(title, "New name", from);
      if (!to || to === from) return;
      if (all[to]) { CS.toast("That name is taken."); return; }
      await fn(from, to); again();
    };
    const drop = async (title, name, fn) => { if (await CS.confirm(title, `Delete “${name}”? This can't be undone.`, "Delete")) { await fn(name); again(); } };

    const mixes = CS.mixes.all();
    await CS.api.need(Object.values(mixes).map(m => m.list));
    fill("#libMixes", Object.keys(mixes).sort((a, b) => a.localeCompare(b)).filter(n => { const d = CS.api.cached(mixes[n].list); return CS.adult || !d || !d.a; }).map(n => {
      const m = mixes[n], d = CS.api.cached(m.list), left = d && !d.missing ? CS.mixes.idxs(m.lines, d).filter(i => CS.adult || !d.lines[i].a) : [];
      return el("li", {}, el("b", {}, "★ " + n), el("div", { class: "lm" }, `${CS.friendly(m.list)} · ${m.lines.length} lines` + (left.length < m.lines.length ? ` · ${left.length} usable now` : "")),
        el("div", { class: "lt", title: "Click to show it all", onclick: e => e.target.closest("li").classList.toggle("open") }, left.map(i => CS.lineText(d.lines[i].p)).join("\n")),
        el("div", { class: "la" }, btn("Use", async () => {
          if (!left.length) { CS.toast("None of its lines are in this release."); return; }
          CS.showPage("create");
          await CS.C.selectSubject({ id: m.list, k: "raw", l: n, menu: null, g: "" });
          CS.R.setOnly(CS.C.root, left); CS.C.root.mixName = n; await CS.C.roll(true); CS.C.snapshot();
        }), btn("Rename", () => rename("Rename the mix", mixes, n, CS.mixes.rename)), btn("Delete", () => drop("Delete the mix", n, CS.mixes.remove))));
    }), "Tick several lines in any list's menu (Pick several…) and save them as a mix; they appear here.");

    fill("#libChars", CS.characters.list().map(c => el("li", {}, el("b", {}, "🎴 " + c.name), c.a ? el("span", { class: "badge a" }, "19+") : null,
      el("div", { class: "lt", title: "Click to show it all", onclick: e => e.target.closest("li").classList.toggle("open") }, c.text),
      el("div", { class: "la" }, btn("Open", () => CS.characters.open(c.name)), btn("Copy", () => CS.copy(c.text)), btn("→ UberPrompt", () => { CS.U.add(c.text, c.name); CS.toast("Added to UberPrompt"); }),
        btn("Rename", () => rename("Rename the character", Object.fromEntries(CS.characters.list().map(x => [x.name, 1])), c.name, CS.characters.rename)), btn("Delete", () => drop("Delete the character", c.name, CS.characters.remove))))),
      "In Build a person, press Save as character to keep someone exactly as they are.");

    const all = CS.bans.all();
    await CS.api.need(Object.keys(all));
    fill("#libBans", Object.keys(all).sort().filter(n => { const d = CS.api.cached(n); return CS.adult || !d || !d.a; }).map(n => el("li", {}, el("b", { title: n }, CS.friendly(n)), ...all[n].map(t =>
      el("div", { class: "banrow" }, el("span", {}, t.replace(/__(\S+?)__(?![a-z0-9_])/g, (m, r) => "[" + CS.friendly(r) + "]")), btn("Allow again", async () => { await CS.bans.remove(n, t); again(); }))))),
      "Press 🚫 beside a part in Detailed mode, or ⊘ beside a line in a list's menu, and Random never picks that line again.");

    const pre = CS.presets || {};
    fill("#libPresets", Object.keys(pre).sort((a, b) => a.localeCompare(b)).filter(n => CS.adult || !(pre[n].subject && pre[n].subject.a)).map(n => el("li", {}, el("b", {}, n), el("div", { class: "lm" }, (pre[n].subject && pre[n].subject.l) || ""),
      el("div", { class: "la" }, btn("Open", async () => { CS.showPage("create"); await CS.C.restore(pre[n]); CS.C.snapshot(); }),
        btn("Delete", () => drop("Delete the preset", n, async k => { delete pre[k]; await CS.api.storePut("presets", pre); CS.C.loadPresets(); }))))), "Save preset (on the Create page) keeps a subject with its choices.");
  };
})(window.CS);
