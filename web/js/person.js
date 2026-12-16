/* CreateSomething: the person builder. Turns simple choices into one of the release's person makers
   (e.g. f_create_random_woman_short_age25_34) and only offers combinations that exist. */
(function (CS) {
  const { el } = CS;
  const KINDS = [
    ["woman", "Woman"], ["man", "Man"], ["trans_woman", "Trans woman"], ["trans_man", "Trans man"],
    ["intersex_woman", "Intersex woman"], ["intersex_man", "Intersex man"], ["intersex_person", "Intersex person"],
    ["nonbinary_person", "Nonbinary person"], ["nonbinary_person_leaning_feminine", "Nonbinary, leaning feminine"],
    ["nonbinary_person_leaning_masculine", "Nonbinary, leaning masculine"], ["androgynous_person", "Androgynous person"],
    ["gender_diverse_person", "Gender-diverse person (any)"], ["person_in_transition_feminine", "Person in transition (feminine)"],
    ["person_in_transition_masculine", "Person in transition (masculine)"], ["person_base", "Anyone"],
    ["mix_10_45_45_person", "Anyone (mixed: 10% gender diverse)"],
  ];
  const CLOTH = [["body", "Body only"], ["w_clothes", "With clothes"], ["topless", "Topless", 1], ["bottomless", "Bottomless", 1], ["nude", "Nude", 1]];
  const LEN = [["full", "Full"], ["short", "Short"], ["medium", "Medium"], ["long", "Long"]];
  let makers = null, byKey = new Map();
  let st = { kind: "woman", age: "", len: "full", cloth: "body", apparent: false, unlinked: false, traits: false, named: false };

  function optsOf(s) {
    const o = [];
    if (s.len !== "full") o.push(s.len);
    if (s.cloth !== "body") o.push(s.cloth);
    if (s.apparent) o.push("apparent_age");
    if (s.unlinked) o.push("unlinked");
    if (s.traits) o.push("traits");
    if (s.named) o.push("named");
    return o.sort();
  }
  const key = (kind, o, age) => kind + "|" + o.join(",") + "|" + (age || "");
  const find = s => byKey.get(key(s.kind, optsOf(s), s.age));
  const exists = s => !!find(s) && (CS.adult || !find(s).a);

  /* If the current mix doesn't exist, move to the nearest one that does. */
  function repair() {
    if (exists(st)) return;
    const tries = [
      s => s.age = "", s => s.traits = false, s => s.named = false, s => s.unlinked = false, s => s.apparent = false,
      s => s.cloth = "body", s => s.len = "full", s => s.len = "short",
    ];
    let s = Object.assign({}, st);
    for (const t of tries) { t(s); if (exists(s)) { st = s; return; } }
    st = { kind: st.kind, age: "", len: "full", cloth: "body", apparent: false, unlinked: false, traits: false, named: false };
    if (!exists(st)) st.kind = "woman";
  }

  async function ensure() {
    if (makers) return;
    makers = await CS.api.makers();
    for (const m of makers) byKey.set(key(m.kind, m.o, m.age), m);
  }

  function ages(kind) {
    const s = new Set(makers.filter(m => m.kind === kind && m.age).map(m => m.age));
    return [...s].sort((a, b) => parseInt(a) - parseInt(b) || parseInt(a.split("-")[1]) - parseInt(b.split("-")[1]));
  }

  async function render(box, onChange) {
    await ensure();
    repair();
    box.innerHTML = "";
    const row = el("div", { class: "opts" });
    const changed = () => { repair(); render(box, onChange); onChange(); };
    const sel = (label, value, items, on, title) => {
      const s = el("select", { title: title || "" });
      for (const [v, t, dis] of items) s.append(el("option", { value: v, disabled: !!dis }, t));
      s.value = value; s.onchange = () => { on(s.value); changed(); };
      return el("div", { class: "opt" }, el("label", {}, label), s);
    };
    const kinds = KINDS.filter(([k]) => makers.some(m => m.kind === k));
    row.append(sel("Who", st.kind, kinds, v => st.kind = v));
    const ag = ages(st.kind);
    row.append(sel("Age band", st.age, [["", "Any age (by population)"], ...ag.map(a => [a, a.replace("-", "–") + " years", !exists(Object.assign({}, st, { age: a }))])], v => st.age = v,
      "The release keeps age and face in the same half of each band."));
    const seg = (label, value, items, on, title) => {
      const sg = el("div", { class: "seg", title: title || "" });
      for (const [v, t, adultOnly] of items) {
        if (adultOnly && !CS.adult) continue;
        const test = Object.assign({}, st); on.call(null, v, test);
        const b = el("button", { class: (v === value ? "on " : "") + (adultOnly ? "a" : ""), disabled: !exists(test) && v !== value }, t);
        b.onclick = () => { on(v, st); changed(); };
        sg.append(b);
      }
      return el("div", { class: "opt" }, el("label", {}, label), sg);
    };
    row.append(seg("Length", st.len, LEN, (v, s) => s.len = v));
    row.append(seg("Clothing", st.cloth, CLOTH, (v, s) => s.cloth = v, "Body only: the body is described and clothes are not. Pick clothes with an add-on or in the Outfit menu."));
    row.append(seg("Age shown", st.apparent ? "y" : "n", [["n", "As stated"], ["y", "Looks older"]], (v, s) => s.apparent = v === "y"));
    row.append(seg("Heritage & look", st.unlinked ? "y" : "n", [["n", "Linked"], ["y", "Unlinked"]], (v, s) => s.unlinked = v === "y",
      "Linked: hair, skin and features follow the person's heritage. Unlinked: they are picked on their own."));
    row.append(seg("Name", st.named ? "y" : "n", [["n", "No name"], ["y", "Named"]], (v, s) => s.named = v === "y"));
    row.append(seg("Traits", st.traits ? "y" : "n", [["n", "Off"], ["y", "On"]], (v, s) => s.traits = v === "y"));
    box.append(row);
    const m = find(st);
    box.append(el("div", { class: "muted small", style: "margin-top:6px" }, "Uses ", el("code", {}, m ? m.n : "—"),
      ". In Detailed mode, open it to pick the build, hair texture, heritage, face, skin and more."));
  }

  CS.P = {
    render,
    listName: () => { const m = find(st); return m ? m.n : "f_create_random_woman"; },
    state: () => Object.assign({}, st),
    setState: s => { if (s) st = Object.assign({}, st, s); },
  };
})(window.CS);
