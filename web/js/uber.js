/* Drop and Create: the UberPrompt page. Prompts sit in boxes you can drag into order; on boxes are joined with one space. */
(function (CS) {
  const { el, $ } = CS;
  let boxes = CS.store.get("uber", []); // [{id, text, src, on}]
  let dragFrom = null;

  const save = () => { CS.store.set("uber", boxes); $("#uberCount").textContent = boxes.length || ""; };
  const joined = () => boxes.filter(b => b.on !== false && b.text.trim()).map(b => b.text.trim().replace(/\s+/g, " ")).join(" ");
  const uid = () => Math.random().toString(36).slice(2, 10);

  function add(text, src) {
    text = String(text || "").trim();
    if (!text) return;
    boxes.push({ id: uid(), text, src: src || "", on: true });
    save(); render();
  }

  function move(i, j) {
    if (j < 0 || j >= boxes.length || i === j) return;
    const [b] = boxes.splice(i, 1); boxes.splice(j, 0, b);
    save(); render();
  }

  function render() {
    const ul = $("#uberBoxes");
    if (!ul) return;
    ul.innerHTML = "";
    if (!boxes.length) ul.append(el("li", { class: "empty" }, "No pieces yet. Send prompts here from Create (→ UberPrompt), add text, or load a .txt file."));
    boxes.forEach((b, i) => {
      const ta = el("textarea", { rows: 2 }, b.text);
      ta.oninput = CS.debounce(() => { b.text = ta.value; save(); out(); }, 200);
      const li = el("li", { class: "box" + (b.on === false ? " off" : ""), draggable: "true" },
        el("span", { class: "grip", title: "Drag to move" }, "⋮⋮"),
        el("span", { class: "num" }, String(i + 1)),
        el("div", { class: "bmain" }, ta, b.src ? el("div", { class: "src" }, b.src) : null),
        el("div", { class: "bctl" },
          el("button", { title: "Move up", onclick: () => move(i, i - 1) }, "↑"),
          el("button", { title: "Move down", onclick: () => move(i, i + 1) }, "↓"),
          el("button", { title: b.on === false ? "Use this piece" : "Leave this piece out for now", onclick: () => { b.on = b.on === false; save(); render(); } }, b.on === false ? "○" : "●"),
          el("button", { title: "Duplicate", onclick: () => { boxes.splice(i + 1, 0, Object.assign({}, b, { id: uid() })); save(); render(); } }, "⧉"),
          el("button", { title: "Remove", onclick: () => { boxes.splice(i, 1); save(); render(); } }, "✕")));
      li.addEventListener("dragstart", e => {
        if (document.activeElement === ta) { e.preventDefault(); return; }
        dragFrom = i; li.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i));
      });
      li.addEventListener("dragend", () => { li.classList.remove("dragging"); dragFrom = null; CS.$$(".box.over").forEach(x => x.classList.remove("over")); });
      li.addEventListener("dragover", e => { if (dragFrom == null) return; e.preventDefault(); li.classList.add("over"); });
      li.addEventListener("dragleave", () => li.classList.remove("over"));
      li.addEventListener("drop", e => { e.preventDefault(); li.classList.remove("over"); if (dragFrom != null) move(dragFrom, i); });
      ul.append(li);
    });
    out();
  }

  function out() {
    const t = joined();
    $("#uberPreview").textContent = t || "";
    $("#uberMeter").textContent = CS.meter(t);
  }

  /* A file with more than one line: choose which lines to add. */
  function chooseLines(lines, src) {
    if (lines.length === 1) { add(lines[0], src); return; }
    return CS.modal((box, close) => {
      const q = el("input", { type: "search", placeholder: `Search ${lines.length} lines…` });
      const list = el("div", { class: "checklist" });
      const checks = [];
      const draw = () => {
        list.innerHTML = ""; checks.length = 0;
        const w = q.value.toLowerCase().split(/\s+/).filter(Boolean);
        lines.forEach((t, i) => {
          if (w.length && !w.every(x => t.toLowerCase().includes(x))) return;
          const c = el("input", { type: "checkbox" }); c.dataset.i = i; checks.push(c);
          list.append(el("label", {}, c, el("span", {}, `${i + 1}. ${t}`)));
        });
      };
      q.oninput = CS.debounce(draw, 100);
      const sel = el("select", {}, el("option", { value: "" }, "…or pick one line"), ...lines.map((t, i) => el("option", { value: i }, `${i + 1}. ${t.slice(0, 120)}`)));
      sel.onchange = () => { if (sel.value !== "") { add(lines[+sel.value], `${src} · line ${+sel.value + 1}`); close(); } };
      box.append(el("h3", {}, `${src}: ${lines.length} prompts`), sel, el("div", { style: "height:8px" }), q, el("div", { style: "height:6px" }), list,
        el("div", { class: "btns" },
          el("button", { onclick: () => close() }, "Cancel"),
          el("button", { onclick: () => { lines.forEach((t, i) => add(t, `${src} · line ${i + 1}`)); close(); } }, "Add all"),
          el("button", { class: "primary", onclick: () => {
            const picked = checks.filter(c => c.checked).map(c => +c.dataset.i);
            picked.forEach(i => add(lines[i], `${src} · line ${i + 1}`)); close();
          } }, "Add ticked")));
      draw();
    });
  }

  async function loadSaved() {
    let files = [];
    try { files = await CS.api.files(); } catch (e) { CS.toast(e.message); return; }
    const f = await CS.modal((box, close) => {
      box.append(el("h3", {}, "Load from saved prompts"));
      if (!files.length) box.append(el("p", { class: "muted" }, "No saved files yet."));
      const ul = el("ul", { class: "filelist" }, ...files.map(f => el("li", {}, el("button", { onclick: () => close(f.file) }, el("span", {}, f.file), el("span", { class: "muted small" }, `${f.lines} lines`)))));
      box.append(ul, el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel")));
    });
    if (!f) return;
    const d = await CS.api.file(f);
    await chooseLines(d.lines.filter(l => l.trim()), f);
  }

  function loadLocal(file) {
    const r = new FileReader();
    r.onload = () => {
      const lines = String(r.result).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (!lines.length) { CS.toast("That file is empty."); return; }
      chooseLines(lines, file.name);
    };
    r.readAsText(file);
  }

  /* Saved layouts (the boxes, in order) */
  async function projects() {
    let all = {};
    try { all = await CS.api.storeGet("uber"); } catch { }
    const sel = $("#uberProjects");
    sel.innerHTML = ""; sel.append(el("option", { value: "" }, "Saved layouts…"));
    Object.keys(all).sort().forEach(k => sel.append(el("option", { value: k }, `${k} (${all[k].length})`)));
    sel.onchange = async () => {
      const k = sel.value; sel.value = "";
      if (!k) return;
      if (boxes.length && !(await CS.confirm("Open layout", `Replace the ${boxes.length} boxes here with “${k}”?`, "Open"))) return;
      boxes = all[k].map(b => Object.assign({}, b, { id: uid() })); save(); render();
    };
    return all;
  }

  CS.U = { add, render, joined };
  CS.initUber = function () {
    $("#uberCount").textContent = boxes.length || "";
    $("#uberAddText").onclick = () => { boxes.push({ id: uid(), text: "", src: "Typed", on: true }); save(); render(); const t = CS.$$("#uberBoxes textarea").pop(); if (t) t.focus(); };
    $("#uberLoadSaved").onclick = loadSaved;
    $("#uberFile").onchange = e => { for (const f of e.target.files) loadLocal(f); e.target.value = ""; };
    $("#uberClear").onclick = async () => { if (boxes.length && await CS.confirm("Clear", `Remove all ${boxes.length} boxes?`, "Clear")) { boxes = []; save(); render(); } };
    $("#uberSaveProject").onclick = async () => {
      if (!boxes.length) return;
      const name = await CS.modal((box, close) => {
        const inp = el("input", { type: "text" });
        inp.onkeydown = e => { if (e.key === "Enter") close(inp.value.trim()); };
        box.append(el("h3", {}, "Save this layout"), el("p", { class: "muted small" }, "Keeps the boxes and their order, so you can come back and try other orders."),
          el("div", { class: "field" }, el("label", {}, "Name"), inp),
          el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"), el("button", { class: "primary", onclick: () => close(inp.value.trim()) }, "Save")));
      });
      if (!name) return;
      const all = await projects(); all[name] = boxes; await CS.api.storePut("uber", all); await projects(); CS.toast("Layout saved");
    };
    $("#uberCopy").onclick = () => { const t = joined(); if (t) CS.copy(t); };
    $("#uberSave").onclick = () => { const t = joined(); if (t) CS.saveDialog([t], [{ uber: boxes.filter(b => b.on !== false).map(b => b.text) }], "Save this UberPrompt"); };
    $("#uberForge").onclick = () => { const t = joined(); if (t) CS.forgeDialog(t); };
    projects();
    render();
  };
})(window.CS);
