/* Drop and Create: saved files and recent prompts. */
(function (CS) {
  const { el, $ } = CS;

  /* History is kept in this browser only. Prompts made with 19+ on are marked and hidden while it's off. */
  CS.history = {
    add(text, recipe, copied) {
      if (!text) return;
      const h = CS.store.get("history", []);
      if (h[0] && h[0].t === text) { if (copied) h[0].c = 1; CS.store.set("history", h); return; }
      h.unshift({ t: text, r: recipe, w: Date.now(), a: CS.adult ? 1 : 0, c: copied ? 1 : 0 });
      CS.store.set("history", h.slice(0, 200));
    },
    list: () => CS.store.get("history", []).filter(x => CS.adult || !x.a),
  };

  function lineItem(t, extra) {
    return el("li", {}, el("div", { class: "lt", title: "Click to show it all", onclick: e => e.target.closest("li").classList.toggle("open") }, t), extra ? el("div", { class: "lm" }, extra) : null,
      el("div", { class: "la" },
        el("button", { onclick: () => CS.copy(t) }, "Copy"),
        el("button", { onclick: () => { CS.U.add(t, "Saved"); CS.toast("Added to UberPrompt"); } }, "→ UberPrompt"),
        CS.inForge ? el("button", { class: "forge", onclick: () => CS.forgeDialog(t) }, "Forge…") : null,
        CS.inForge ? el("button", { class: "forge", onclick: () => CS.queue.dialog([t]) }, "Pictures…") : null));
  }

  /* Folders and tags for the saved files (_tags.json): only labels, the files stay where they are. */
  let tags = {}, inFolder = "", withTag = "";
  const tagsOf = f => (tags[f] && tags[f].tags) || [], folderOf = f => (tags[f] && tags[f].folder) || "";
  function fileMeta(f) {
    const box = $("#fileMeta");
    box.classList.remove("hidden"); box.innerHTML = "";
    box.append(el("span", { class: "muted small" }, folderOf(f) ? "📁 " + folderOf(f) : "No folder"), ...tagsOf(f).map(t => el("span", { class: "badge" }, t)),
      el("button", { class: "ghost small", onclick: async () => {
        const got = await CS.modal((m, close) => {
          const fo = el("input", { type: "text", maxlength: "60", value: folderOf(f), list: "folderNames" }), tg = el("input", { type: "text", maxlength: "200", value: tagsOf(f).join(", ") });
          m.append(el("h3", {}, "Folder and tags"), el("datalist", { id: "folderNames" }, ...[...new Set(Object.values(tags).map(t => t.folder).filter(Boolean))].map(n => el("option", { value: n }))),
            el("div", { class: "field" }, el("label", {}, "Folder"), fo), el("div", { class: "field" }, el("label", {}, "Tags, with commas between them"), tg),
            el("p", { class: "muted small" }, "These only sort the list here. The file itself stays in the saved prompts folder."),
            el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"), el("button", { class: "primary", onclick: () => close({ folder: fo.value.trim(), tags: [...new Set(tg.value.split(",").map(t => t.trim()).filter(Boolean))] }) }, "Save")));
        });
        if (!got) return;
        if (got.folder || got.tags.length) tags[f] = got; else delete tags[f];
        await CS.api.storePut("tags", tags); inFolder = withTag = ""; refresh();
      } }, "Folder and tags…"));
  }

  let current = null;
  async function showFile(f) {
    current = f;
    CS.$$("#fileList button").forEach(b => b.classList.toggle("active", b.dataset.f === f));
    const d = await CS.api.file(f);
    $("#fileTitle").textContent = f;
    fileMeta(f);
    const ff = $("#fileFilter"); ff.classList.remove("hidden"); ff.value = "";
    const draw = () => {
      const q = ff.value.toLowerCase();
      const ol = $("#fileLines"); ol.innerHTML = "";
      const lines = d.lines.filter(l => l.trim());
      lines.filter(l => !q || l.toLowerCase().includes(q)).forEach(l => ol.append(lineItem(l)));
      if (lines.length > 1) ol.prepend(el("li", {}, el("div", { class: "la" },
        el("button", { onclick: () => CS.copy(lines.join("\n")) }, `Copy all ${lines.length}`),
        CS.inForge ? el("button", { class: "forge", onclick: () => CS.forgeDialog(lines.join("\n"), lines) }, "Send all to Forge…") : null,
        CS.inForge ? el("button", { class: "forge", onclick: () => CS.queue.dialog(lines) }, "Make pictures…") : null)));
    };
    ff.oninput = CS.debounce(draw, 120);
    draw();
  }

  async function refresh() {
    $("#savedDir").textContent = CS.metaInfo.saved_dir || "";
    const ul = $("#fileList"); ul.innerHTML = "";
    let files = [];
    try { files = await CS.api.files(); } catch (e) { ul.append(el("li", { class: "muted" }, e.message)); }
    if (!files.length) ul.append(el("li", { class: "muted small" }, "Nothing saved yet."));
    try { tags = await CS.api.storeGet("tags"); } catch { tags = {}; }
    const drop = (id, first, values, now, on) => { const s = $(id); s.innerHTML = ""; s.append(el("option", { value: "" }, first), ...values.map(v => el("option", { value: v }, v))); s.value = values.includes(now) ? now : ""; s.classList.toggle("hidden", !values.length); s.onchange = () => { on(s.value); refresh(); }; };
    const sorted = a => [...new Set(a)].filter(Boolean).sort((x, y) => x.localeCompare(y));
    drop("#folderSelect", "Every folder", sorted(files.map(f => folderOf(f.file))), inFolder, v => inFolder = v);
    drop("#tagSelect", "Every tag", sorted(files.flatMap(f => tagsOf(f.file))), withTag, v => withTag = v);
    let head = "";
    files.filter(f => (!inFolder || folderOf(f.file) === inFolder) && (!withTag || tagsOf(f.file).includes(withTag)))
      .sort((a, b) => (folderOf(a.file) ? 0 : 1) - (folderOf(b.file) ? 0 : 1) || folderOf(a.file).localeCompare(folderOf(b.file)) || 0).forEach(f => {
        const fo = folderOf(f.file);
        if (fo !== head) { ul.append(el("li", { class: "grouphead" }, fo ? "📁 " + fo : "No folder")); head = fo; }
        const b = el("button", { dataset: { f: f.file }, onclick: () => showFile(f.file) }, el("span", {}, f.file, ...tagsOf(f.file).map(t => el("span", { class: "badge" }, t))), el("span", { class: "muted small" }, String(f.lines)));
        ul.append(el("li", {}, b));
      });
    if (current && files.some(f => f.file === current)) showFile(current);
    const hl = $("#historyList"); hl.innerHTML = "";
    const h = CS.history.list();
    if (!h.length) hl.append(el("li", { class: "muted small" }, "Prompts you make appear here."));
    h.slice(0, 100).forEach(x => {
      const li = lineItem(x.t, new Date(x.w).toLocaleString() + (x.c ? " · copied" : ""));
      if (x.r && x.r.subject) li.querySelector(".la").append(el("button", { onclick: async () => {
        document.querySelector('.tab[data-page="create"]').click(); await CS.C.restore(x.r);
      } }, "Reopen"));
      hl.append(li);
    });
  }
  CS.initSaved = () => {};
  CS.refreshSaved = refresh;
})(window.CS);
