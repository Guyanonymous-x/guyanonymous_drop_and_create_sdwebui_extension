/* Drop and Create: the searchable dropdown used for every list. Each option shows once. */
(function (CS) {
  const el = CS.el;
  const MAX = 600;

  /* Text of a line for showing in a dropdown; calls to other lists become chips. */
  function lineHTML(parts) {
    return parts.map(p => {
      if (typeof p === "string") return CS.esc(p);
      if (p.r) return `<span class="ref" title="${CS.esc(p.r)}">${CS.esc(CS.friendly(p.r))}</span>`;
      if (p.get) return `<span class="ref">${CS.esc(p.get)}</span>`;
      return p.end ? "." : "";
    }).join("") || "<i>(empty)</i>";
  }
  function lineText(parts, old) {
    return parts.map(p => typeof p === "string" ? p : p.r ? "[" + CS.friendly(p.r, old) + "]" : p.get ? "[" + p.get + "]" : p.end ? "." : "").join("").trim();
  }
  /* The line as it is written in the list; banned lines and mixes are kept by this. */
  function lineKey(parts) {
    return parts.map(p => typeof p === "string" ? p : p.r ? `__${p.r}__` : p.set ? "${" + p.set + "=" + lineKey(p.v) + "}" : p.get ? "${" + p.get + "}" : p.end ? "." : "").join("").trim();
  }
  CS.lineHTML = lineHTML; CS.lineText = lineText; CS.lineKey = lineKey;

  /* Saved mixes: ticked lines of one list, kept by name in the saved prompts folder (_mixes.json).
     Lines are kept as text, so a mix still works after the index is rebuilt. */
  let mixes = {};
  CS.mixes = {
    async load() { try { mixes = await CS.api.storeGet("mixes"); } catch { mixes = {}; } },
    all: () => mixes,
    async rename(from, to) { mixes[to] = mixes[from]; delete mixes[from]; await CS.api.storePut("mixes", mixes); },
    forList: list => Object.keys(mixes).filter(k => mixes[k].list === list).sort((a, b) => a.localeCompare(b)).map(k => ({ name: k, lines: mixes[k].lines })),
    /* The line numbers of a mix's lines in the list as it is now. */
    idxs(mixLines, d) {
      const want = new Set(mixLines);
      const out = [];
      // Mixes saved before v6.0 hold the text shown in the menu instead of the line itself.
      d.lines.forEach((l, i) => { if (want.has(lineKey(l.p)) || want.has(lineText(l.p)) || want.has(lineText(l.p, true))) out.push(i); });
      return out;
    },
    async save(name, list, idxs, d) {
      mixes[name] = { list, lines: idxs.map(i => lineKey(d.lines[i].p)), saved: new Date().toISOString().slice(0, 10) };
      await CS.api.storePut("mixes", mixes);
    },
    async remove(name) { delete mixes[name]; await CS.api.storePut("mixes", mixes); },
    /* The saved mix with exactly these lines, if there is one. */
    nameOf(list, idxs, d) {
      if (!idxs || !d) return null;
      const have = [...idxs].sort((a, b) => a - b).join();
      const m = CS.mixes.forList(list).find(x => CS.mixes.idxs(x.lines, d).join() === have);
      return m ? m.name : null;
    },
  };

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

  /* open(anchor, listName, {pick, only, onPick(idx|null), onOnly(idxs, mixName), adult, ticks})
     onPick(null) is Random from the whole list. onOnly gets the ticked lines ("Pick several").
     ticks: open straight in the tick list. */
  async function open(anchor, listName, opts) {
    close();
    await CS.api.need([listName]);
    const d = CS.api.cached(listName);
    if (!d || d.missing) { CS.toast("That list isn't in the wildcards folder."); return; }
    const pop = CS.$("#picker");
    const total = d.lines.reduce((a, l) => a + l.c, 0);
    const rows = d.lines.map((l, i) => ({ i, l, text: lineText(l.p), lower: lineText(l.p).toLowerCase() }))
      .filter(r => opts.adult || !r.l.a);
    const canTick = !!opts.onOnly && rows.length > 1;
    const search = el("input", { type: "search", placeholder: `Search ${rows.length} options…` });
    const sort = el("select", { title: "Order" },
      el("option", { value: "az" }, "A–Z"), el("option", { value: "common" }, "Most common"),
      el("option", { value: "orig" }, "Original order"), el("option", { value: "group" }, "Grouped"));
    sort.value = CS.settings.sort;
    const list = el("div", { class: "plist" });
    const info = el("div", { class: "pinfo" });
    const foot = el("div", { class: "pfoot hidden" });
    const label = d.label || CS.friendly(listName);
    pop.innerHTML = "";
    pop.append(el("div", { class: "phead" }, search, sort), el("div", { class: "pinfo" },
      `${label} · ${d.u} option${d.u === 1 ? "" : "s"}${d.n !== d.u ? ` (${d.n} lines with repeats)` : ""}`, d.virtual ? "" : " · ", d.virtual ? "" : el("code", {}, listName)), list, info, foot);
    let kb = -1, shown = [];
    // Tick mode: which lines are ticked.
    let ticking = !!opts.ticks && canTick;
    const banned = (CS.bans && !d.virtual && CS.bans.idxs(listName, d)) || new Set();
    const ticked = new Set(opts.only && opts.only.length ? opts.only : opts.pick != null ? [opts.pick] : []);
    const mixesHere = canTick ? CS.mixes.forList(listName) : [];
    let filtered = [];

    function sorted() {
      const q = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let rs = rows.filter(r => q.every(w => r.lower.includes(w)));
      const mode = sort.value;
      if (mode === "az") rs.sort((a, b) => a.lower.localeCompare(b.lower));
      else if (mode === "common") rs.sort((a, b) => b.l.c - a.l.c || a.i - b.i);
      else if (mode === "group") rs.sort((a, b) => groupKey(a).localeCompare(groupKey(b)) || a.lower.localeCompare(b.lower));
      return rs;
    }
    function pct(r) {
      return CS.settings.counts && d.n !== d.u ? el("span", { class: "pc" }, `×${r.l.c} · ${(100 * r.l.c / total).toFixed(r.l.c / total < 0.01 ? 2 : 1)}%`) : null;
    }
    function render() { if (ticking) renderTicks(); else renderPick(); }

    function renderPick() {
      foot.classList.add("hidden");
      const rs = sorted(), mode = sort.value;
      list.innerHTML = "";
      shown = [];
      const only = opts.only && opts.only.length ? opts.only : null;
      const rnd = el("button", { class: "po" + (opts.pick == null && !only ? " cur" : "") }, el("span", { class: "pt" }, "🎲 Random (weighted by the list)"));
      rnd.onclick = () => { opts.onPick(null); close(); };
      list.append(rnd); shown.push(rnd);
      if (only) {
        const b = el("button", { class: "po" + (opts.pick == null ? " cur" : "") }, el("span", { class: "pt" }, `🎲 Random from the ${only.length} you ticked`));
        b.onclick = () => { opts.onOnly(only, CS.mixes.nameOf(listName, only, d)); close(); };
        list.append(b); shown.push(b);
      }
      if (canTick) {
        const b = el("button", { class: "po tickgo" }, el("span", { class: "pt" }, "☑ Pick several…"), el("span", { class: "pc" }, "Random picks only from the ones you tick"));
        b.onclick = () => { ticking = true; search.value = ""; render(); place(); search.focus(); };
        list.append(b); shown.push(b);
        for (const m of mixesHere) {
          const idxs = CS.mixes.idxs(m.lines, d).filter(i => opts.adult || !d.lines[i].a);
          const b = el("button", { class: "po mix" + (only && CS.mixes.nameOf(listName, only, d) === m.name ? " cur" : ""), disabled: !idxs.length },
            el("span", { class: "pt" }, `★ ${m.name}`), el("span", { class: "pc" }, `${idxs.length} ticked`));
          b.onclick = () => { opts.onOnly(idxs, m.name); close(); };
          const del = el("span", { class: "mixdel", title: "Delete this mix", role: "button" }, "✕");
          del.onclick = async e => {
            e.stopPropagation();
            await CS.mixes.remove(m.name);
            mixesHere.splice(mixesHere.indexOf(m), 1);
            CS.toast(`Mix “${m.name}” deleted`); render();
          };
          b.append(del);
          list.append(b); shown.push(b);
        }
      }
      let lastG = null;
      for (const r of rs.slice(0, MAX)) {
        if (mode === "group") {
          const g = groupKey(r);
          if (g !== lastG) { list.append(el("div", { class: "grouphead" }, g || "Text")); lastG = g; }
        }
        const b = el("button", { class: "po ln" + (r.i === opts.pick ? " cur" : "") + (r.l.a ? " a" : "") });
        b.append(el("span", { class: "pt", html: lineHTML(r.l.p) }));
        const c = pct(r); if (c) b.append(c);
        b.onclick = () => { opts.onPick(r.i); close(); };
        if (!d.virtual && rows.length > 1) {  // never roll this line; it can still be picked by hand
          const off = banned.has(r.i);
          b.classList.toggle("banned", off);
          const x = el("span", { class: "mixdel", role: "button", title: off ? "Banned: Random never picks it. Click to allow it again" : "Ban: Random never picks this line" }, off ? "🚫" : "⊘");
          x.onclick = async e => {
            e.stopPropagation();
            if (banned.has(r.i)) { banned.delete(r.i); await CS.bans.remove(listName, lineKey(r.l.p)); } else { banned.add(r.i); await CS.bans.add(listName, r.l); }
            const at = list.scrollTop; render(); list.scrollTop = at;
          };
          b.append(x);
        }
        list.append(b); shown.push(b);
      }
      info.textContent = rs.length > MAX ? `Showing ${MAX} of ${rs.length}. Type to narrow it down.` : "";
      kb = -1;
    }

    function renderTicks() {
      const rs = sorted(), mode = sort.value;
      filtered = rs;
      list.innerHTML = "";
      shown = [];
      const q = search.value.trim();
      const all = el("button", { class: "ghost small" }, q ? "Tick all shown" : "Tick all");
      all.onclick = () => { rs.forEach(r => ticked.add(r.i)); render(); };
      const none = el("button", { class: "ghost small" }, q ? "Untick all shown" : "Untick all");
      none.onclick = () => { rs.forEach(r => ticked.delete(r.i)); render(); };
      const back = el("button", { class: "ghost small" }, "← Back");
      back.onclick = () => { ticking = false; render(); place(); };
      list.append(el("div", { class: "tickbar" }, back, all, none));
      let lastG = null;
      for (const r of rs.slice(0, MAX)) {
        if (mode === "group") {
          const g = groupKey(r);
          if (g !== lastG) { list.append(el("div", { class: "grouphead" }, g || "Text")); lastG = g; }
        }
        const cb = el("input", { type: "checkbox", tabindex: "-1" }); cb.checked = ticked.has(r.i);
        const b = el("label", { class: "po tick" + (r.l.a ? " a" : "") }, cb, el("span", { class: "pt", html: lineHTML(r.l.p) }));
        const c = pct(r); if (c) b.append(c);
        cb.onchange = () => { if (cb.checked) ticked.add(r.i); else ticked.delete(r.i); drawFoot(); };
        list.append(b); shown.push(b);
      }
      info.textContent = rs.length > MAX ? `Showing ${MAX} of ${rs.length}. Type to narrow it down (Tick all shown ticks all ${rs.length}).` : "";
      kb = -1;
      drawFoot();
    }
    const name = el("input", { type: "text", placeholder: "Name, to save as a mix", maxlength: "60" });
    function drawFoot() {
      const n = ticked.size;
      foot.innerHTML = "";
      foot.classList.remove("hidden");
      const use = el("button", { class: "primary", disabled: !n }, "Use these");
      use.onclick = () => { opts.onOnly([...ticked], CS.mixes.nameOf(listName, [...ticked], d)); close(); };
      const save = el("button", { disabled: !n }, "Save as mix");
      save.onclick = async () => {
        const nm = name.value.trim();
        if (!nm) { name.focus(); CS.toast("Type a name for the mix first."); return; }
        try { await CS.mixes.save(nm, listName, [...ticked], d); } catch (e) { CS.toast("Couldn't save: " + e.message, 4000); return; }
        CS.toast(`Mix “${nm}” saved: it's at the top of this list's menu from now on.`, 3500);
        opts.onOnly([...ticked], nm); close();
      };
      name.onkeydown = e => { if (e.key === "Enter") save.click(); };
      foot.append(el("div", { class: "muted small" }, `${n} of ${rows.length} ticked. Random picks only from these, weighted the way the list is.`),
        el("div", { class: "pfootrow" }, use, name, save));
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
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (ticking) { const t = shown[kb] || shown[0]; if (t) t.querySelector("input").click(); }
        else (shown[kb] || shown.find(b => b.classList.contains("ln")) || shown[0]).click();
      }
      else if (e.key === "Escape") close();
    };
    function place() {
      const r = anchor.getBoundingClientRect();
      const w = pop.offsetWidth, h = pop.offsetHeight;
      let left = Math.min(r.left, window.innerWidth - w - 8);
      let top = r.bottom + 4;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
      pop.style.left = Math.max(8, left) + "px"; pop.style.top = top + "px";
    }
    render();
    pop.classList.remove("hidden");
    place();
    current = { anchor };
    setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
    search.focus();
  }

  CS.picker = { open, close };
})(window.CS);
