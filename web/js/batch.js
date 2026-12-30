/* Drop and Create: make variations (random, or one of each choice of a part) and compare rolls. */
(function (CS) {
  const { el } = CS;
  const MOST = 500;

  /* Rolls once with this seed, without changing what is on screen. */
  const once = async seed => { const b = await CS.C.build(seed >>> 0); return b.text; };

  /* The lines "One of each" goes through for a part: the ticked ones, or every line that may be rolled. */
  function linesOf(slot) {
    const d = CS.api.cached(slot.list);
    if (!d) return [];
    const banned = !d.virtual && CS.bans.idxs(slot.list, d);
    const ok = i => (CS.adult || !d.lines[i].a) && !(banned && banned.has(i));
    return (slot.only && slot.only.length ? slot.only : d.lines.map((_, i) => i)).filter(ok);
  }

  CS.variations = async function () {
    const C = CS.C;
    if (!C.root) return;
    const parts = C.partsNow();
    const want = await CS.modal((box, close) => {
      const how = el("select", {}, el("option", { value: "random" }, "Random: roll the unlocked parts again each time"), el("option", { value: "each", disabled: !parts.length }, "One of each: go through a part's choices"));
      const last = CS.store.get("batch", {});
      how.value = parts.length && last.how === "each" ? "each" : "random";
      const num = el("input", { type: "number", min: 1, max: MOST, value: CS.store.get("batchN", 10) });
      const part = el("select", {}, ...parts.map(([slot, name, depth], i) => el("option", { value: i }, "\u00a0\u00a0".repeat(depth) + `${name} (${linesOf(slot).length}${slot.only && slot.only.length ? " ticked" : ""})`)));
      const same = el("input", { type: "checkbox" }); same.checked = last.same !== false;
      const note = el("p", { class: "muted small" });
      const fNum = el("div", { class: "field" }, el("label", {}, "How many"), num);
      const fPart = el("div", { class: "field" }, el("label", {}, "Which part"), part);
      const fSame = el("label", { class: "small" }, same, " Keep everything else the same (untick to roll the other parts too)");
      const sync = () => {
        const each = how.value === "each";
        fNum.classList.toggle("hidden", each); fPart.classList.toggle("hidden", !each); fSame.classList.toggle("hidden", !each);
        const n = each && parts[+part.value] ? linesOf(parts[+part.value][0]).length : 0;
        note.textContent = each ? (n > MOST ? `That part has ${n} choices; the first ${MOST} are made. Tick the ones you want in its menu to choose.` : `Makes ${n} prompts, one for each choice.`) : "Keeps every choice you've locked and rolls the rest with new seeds.";
      };
      how.onchange = sync; part.onchange = sync; sync();
      box.append(el("h3", {}, "Make variations"), el("div", { class: "field" }, el("label", {}, "How"), how), fNum, fPart, fSame, note,
        el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"),
          el("button", { class: "primary", onclick: () => close({ how: how.value, n: Math.min(MOST, Math.max(1, Math.floor(+num.value) || 1)), part: +part.value, same: same.checked }) }, "Make them")));
    });
    if (!want) return;
    CS.store.set("batch", { how: want.how, same: want.same });
    CS.toast("Making them…", 60000);
    const out = [], recs = [];
    const seed = C.seed, before = C.recipe();
    const add = (text, s) => { out.push(text); C.seed = s; recs.push(JSON.parse(JSON.stringify(C.recipe()))); C.seed = seed; };
    try {
      if (want.how === "random") {
        CS.store.set("batchN", want.n);
        for (let i = 0; i < want.n; i++) { const s = CS.newSeed(); add(await once(s), s); }
      } else {
        const slot = parts[want.part][0];
        for (const i of linesOf(slot).slice(0, MOST)) {
          CS.R.setPick(slot, i);
          const s = want.same ? seed : CS.newSeed();
          add(await once(s), s);
        }
      }
    } catch (e) { CS.toast("Stopped: " + e.message, 5000); }
    await C.restore(JSON.parse(JSON.stringify(before)));
    CS.toast(`${out.length} made`);
    if (out.length) await results(out, recs);
  };

  function results(out, recs) {
    const label = CS.C.subject.l || CS.C.subject.id;
    return CS.modal((box, close) => {
      const same = out.length - new Set(out).size;
      const ol = el("ol", { class: "lines" }, ...out.map((t, i) => el("li", {}, el("div", { class: "lt", title: "Click to show it all", onclick: e => e.target.closest("li").classList.toggle("open") }, t),
        el("div", { class: "la" }, el("button", { onclick: () => CS.copy(t) }, "Copy"), el("button", { onclick: async () => { close(); await CS.C.restore(recs[i]); CS.C.snapshot(); } }, "Open this one")))));
      box.append(el("h3", {}, `${out.length} variations`), same ? el("p", { class: "muted small" }, `${same} came out the same as another one.`) : "", ol,
        el("div", { class: "btns" },
          el("button", { onclick: () => CS.copy(out.join("\n")) }, "Copy all"),
          el("button", { onclick: async () => { close(); await CS.saveDialog(out, recs, `Save ${out.length} prompts`); } }, "Save…"),
          el("button", { onclick: () => { out.forEach(t => CS.U.add(t, "Variation of " + label)); CS.toast("Added to UberPrompt"); } }, "→ UberPrompt"),
          CS.inForge ? el("button", { class: "forge", onclick: () => { close(); CS.forgeDialog(out.join("\n"), out); } }, "Send to Forge…") : null,
          CS.inForge ? el("button", { class: "forge", onclick: () => { close(); CS.queue.dialog(out); } }, "Make pictures…") : null,
          el("button", { class: "primary", onclick: () => close() }, "Done")));
    });
  }

  /* Several rolls side by side; keep the one you like. Locked parts are the same in all of them. */
  CS.compareRolls = async function () {
    const C = CS.C;
    if (!C.root) return;
    const seed = C.seed, before = JSON.parse(JSON.stringify(C.recipe()));
    const got = await CS.modal((box, close) => {
      const grid = el("div", { class: "compare" });
      let busy = false;
      const more = async () => {
        if (busy) return;
        busy = true; grid.innerHTML = "<p class='muted'>Rolling…</p>";
        const rolls = [];
        for (let i = 0; i < 4; i++) { const s = CS.newSeed(); rolls.push([s, await once(s)]); }
        grid.innerHTML = "";
        for (const [s, t] of [[seed, C.text], ...rolls]) grid.append(el("div", { class: "cmp" }, el("div", { class: "muted small" }, s === seed ? "The one you have" : "Seed " + s), el("div", { class: "ctext" }, t),
          el("button", { class: s === seed ? "" : "primary", onclick: () => close(s) }, "Keep this one")));
        busy = false;
      };
      box.classList.add("wide");
      box.append(el("h3", {}, "Compare rolls"), el("p", { class: "muted small" }, "The same choices with other seeds. Parts you locked stay the same."), grid,
        el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"), el("button", { onclick: more }, "🎲 Roll 4 more")));
      more();
    });
    CS.$("#modalBox").classList.remove("wide");
    before.seed = got == null ? seed : got;
    await C.restore(before); C.snapshot();
  };
})(window.CS);
