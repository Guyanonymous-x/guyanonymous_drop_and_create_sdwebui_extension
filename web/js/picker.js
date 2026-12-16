/* CreateSomething: the searchable dropdown used for every list. Each option shows once. */
(function (CS) {
  const el = CS.el;
  const MAX = 600;

  /* Text of a line for showing in a dropdown; calls to other lists become chips. */
  function lineHTML(parts) {
    return parts.map(p => {
      if (typeof p === "string") return CS.esc(p);
      if (p.r) return `<span class="ref" title="${CS.esc(p.r)}">${CS.esc(CS.friendly(p.r))}</span>`;
      if (p.get) return `<span class="ref">${CS.esc(p.get)}</span>`;
      return "";
    }).join("") || "<i>(empty)</i>";
  }
  function lineText(parts) {
    return parts.map(p => typeof p === "string" ? p : p.r ? "[" + CS.friendly(p.r) + "]" : p.get ? "[" + p.get + "]" : "").join("").trim();
  }
  CS.lineHTML = lineHTML; CS.lineText = lineText;

  let current = null;
  function close() {
    const pop = CS.$("#picker");
    pop.classList.add("hidden");
    pop.innerHTML = "";
    document.removeEventListener("mousedown", outside, true);
    if (current && current.anchor) current.anchor.focus();
    current = null;
  }
  function outside(e) { if (!CS.$("#picker").contains(e.target)) close(); }

  /* open(anchor, listName, {pick, onPick(idx|null), adult}) */
  async function open(anchor, listName, opts) {
    close();
    await CS.api.need([listName]);
    const d = CS.api.cached(listName);
    if (!d || d.missing) { CS.toast("That list isn't in the wildcards folder."); return; }
    const pop = CS.$("#picker");
    const total = d.lines.reduce((a, l) => a + l.c, 0);
    const rows = d.lines.map((l, i) => ({ i, l, text: lineText(l.p), lower: lineText(l.p).toLowerCase() }))
      .filter(r => opts.adult || !r.l.a);
    const search = el("input", { type: "search", placeholder: `Search ${rows.length} options…` });
    const sort = el("select", { title: "Order" },
      el("option", { value: "az" }, "A–Z"), el("option", { value: "common" }, "Most common"),
      el("option", { value: "orig" }, "Original order"), el("option", { value: "group" }, "Grouped"));
    sort.value = CS.settings.sort;
    const list = el("div", { class: "plist" });
    const info = el("div", { class: "pinfo" });
    pop.innerHTML = "";
    pop.append(el("div", { class: "phead" }, search, sort), el("div", { class: "pinfo" },
      `${CS.friendly(listName)} · ${d.u} option${d.u === 1 ? "" : "s"}${d.n !== d.u ? ` (${d.n} lines with repeats)` : ""} · `, el("code", {}, listName)), list, info);
    let kb = -1, shown = [];

    function render() {
      const q = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let rs = rows.filter(r => q.every(w => r.lower.includes(w)));
      const mode = sort.value;
      if (mode === "az") rs.sort((a, b) => a.lower.localeCompare(b.lower));
      else if (mode === "common") rs.sort((a, b) => b.l.c - a.l.c || a.i - b.i);
      else if (mode === "group") rs.sort((a, b) => groupKey(a).localeCompare(groupKey(b)) || a.lower.localeCompare(b.lower));
      list.innerHTML = "";
      shown = [];
      const rnd = el("button", { class: "po" + (opts.pick == null ? " cur" : "") }, el("span", { class: "pt" }, "🎲 Random (weighted by the list)"));
      rnd.onclick = () => { opts.onPick(null); close(); };
      list.append(rnd); shown.push(rnd);
      let lastG = null;
      for (const r of rs.slice(0, MAX)) {
        if (mode === "group") {
          const g = groupKey(r);
          if (g !== lastG) { list.append(el("div", { class: "grouphead" }, g || "Text")); lastG = g; }
        }
        const b = el("button", { class: "po" + (r.i === opts.pick ? " cur" : "") + (r.l.a ? " a" : "") });
        b.append(el("span", { class: "pt", html: lineHTML(r.l.p) }));
        if (CS.settings.counts && d.n !== d.u) b.append(el("span", { class: "pc" }, `×${r.l.c} · ${(100 * r.l.c / total).toFixed(r.l.c / total < 0.01 ? 2 : 1)}%`));
        b.onclick = () => { opts.onPick(r.i); close(); };
        list.append(b); shown.push(b);
      }
      info.textContent = rs.length > MAX ? `Showing ${MAX} of ${rs.length}. Type to narrow it down.` : "";
      kb = -1;
    }
    function groupKey(r) {
      const refs = CS.R.refsIn(r.l.p);
      if (refs.length) return CS.friendly(refs[0]);
      return (r.text[0] || "#").toUpperCase();
    }
    search.oninput = render;
    sort.onchange = () => { CS.settings.sort = sort.value; CS.saveSettings(); render(); };
    search.onkeydown = e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (shown[kb]) shown[kb].classList.remove("kb");
        kb = Math.max(0, Math.min(shown.length - 1, kb + (e.key === "ArrowDown" ? 1 : -1)));
        shown[kb].classList.add("kb"); shown[kb].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") { e.preventDefault(); (shown[kb] || shown[1] || shown[0]).click(); }
      else if (e.key === "Escape") close();
    };
    render();
    // place it
    pop.classList.remove("hidden");
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let left = Math.min(r.left, window.innerWidth - w - 8);
    let top = r.bottom + 4;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
    pop.style.left = Math.max(8, left) + "px"; pop.style.top = top + "px";
    current = { anchor };
    setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
    search.focus();
  }

  CS.picker = { open, close };
})(window.CS);
