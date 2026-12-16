/* CreateSomething: saved files and recent prompts. */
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
        CS.inForge ? el("button", { class: "forge", onclick: () => CS.forgeDialog(t) }, "Forge…") : null));
  }

  let current = null;
  async function showFile(f) {
    current = f;
    CS.$$("#fileList button").forEach(b => b.classList.toggle("active", b.dataset.f === f));
    const d = await CS.api.file(f);
    $("#fileTitle").textContent = f;
    const ff = $("#fileFilter"); ff.classList.remove("hidden"); ff.value = "";
    const draw = () => {
      const q = ff.value.toLowerCase();
      const ol = $("#fileLines"); ol.innerHTML = "";
      const lines = d.lines.filter(l => l.trim());
      lines.filter(l => !q || l.toLowerCase().includes(q)).forEach(l => ol.append(lineItem(l)));
      if (lines.length > 1) ol.prepend(el("li", {}, el("div", { class: "la" },
        el("button", { onclick: () => CS.copy(lines.join("\n")) }, `Copy all ${lines.length}`),
        CS.inForge ? el("button", { class: "forge", onclick: () => CS.forgeDialog(lines.join("\n"), lines) }, "Send all to Forge…") : null)));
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
    files.forEach(f => {
      const b = el("button", { dataset: { f: f.file }, onclick: () => showFile(f.file) }, el("span", {}, f.file), el("span", { class: "muted small" }, String(f.lines)));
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
