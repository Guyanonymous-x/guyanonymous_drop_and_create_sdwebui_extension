/* Drop and Create: the person builder. Turns simple choices into one of the release's person makers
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
  // kinds / ages: several ticked at once (null = just kind / age). Each roll then picks one of the makers they give.
  let st = { kind: "woman", kinds: null, age: "", ages: null, len: "full", cloth: "body", apparent: false, unlinked: false, traits: false, named: false, era: "" };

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
  const kindsOf = s => s.kinds && s.kinds.length ? s.kinds : [s.kind];
  const agesOf = s => s.ages && s.ages.length ? s.ages : [s.age];
  /* Dressed for a decade: the release's fashion of that decade (1850s to 2020s) with a maker that leaves the
     clothes out, and the decade's own hair where the release has it, with a maker that leaves the hairstyle out. */
  const DECADES = ["1850", "1860", "1870", "1880", "1890", "1900", "1910", "1920", "1930", "1940", "1950", "1960", "1970", "1980", "1990", "2000", "2010", "2020"];
  const ERA_HAIR = { f: ["1860", "1870", "1890", "1910", "1920", "1930", "1940", "1950", "1960", "1970", "1980", "2000", "2010", "2020"], m: ["1920", "1930", "1960", "1980", "1990", "2000"] };
  const SAYS = { f: ["She wears", "Her hair is"], m: ["He wears", "His hair is"], n: ["They wear", "Their hair is"] };
  function eraLines(s) {
    const out = [];
    for (const k of kindsOf(s)) for (const a of agesOf(s)) for (const sex of PRON[k] === "f" || PRON[k] === "m" ? [PRON[k]] : ["f", "m"]) {
      const hair = ERA_HAIR[sex].includes(s.era);
      const get = o => byKey.get(key(k, o, a));
      const own = hair && get(["named", "nohairstyle", "short"]), m = own || get(["named", "short"]);
      if (!m || (!CS.adult && m.a)) continue;
      const [wears, has] = SAYS[PRON[k] || "n"];
      out.push({ p: [s.named ? { r: m.n } : { r: m.n, cap: 1 }, { end: 1 }, ` ${wears} `, { r: `culture_gw_tr${s.era}_${sex}` }, { end: 1 },
        ...(own ? [` ${has} `, { r: `culture_tr${s.era}_hair_${sex}` }, { end: 1 }] : [])], c: 1, a: !!m.a });
    }
    return out;
  }

  /* Every maker the choices give (several kinds x several age bands); combinations that don't exist are left out. */
  function combos(s) {
    const o = optsOf(s), out = [];
    for (const k of kindsOf(s)) for (const a of agesOf(s)) {
      const m = byKey.get(key(k, o, a));
      if (m && (CS.adult || !m.a)) out.push(m);
    }
    return out;
  }
  const exists = s => (s.era ? eraLines(s) : combos(s)).length > 0;

  /* If the current mix doesn't exist, move to the nearest one that does. */
  function repair() {
    if (exists(st)) return;
    const tries = [
      s => { s.age = ""; s.ages = null; }, s => s.traits = false, s => s.named = false, s => s.unlinked = false, s => s.apparent = false,
      s => s.cloth = "body", s => s.len = "full", s => s.len = "short",
    ];
    let s = Object.assign({}, st);
    if (s.era) { s.age = ""; s.ages = null; if (!exists(s)) s.era = ""; if (exists(s)) { st = s; return; } }
    for (const t of tries) { t(s); if (exists(s)) { st = s; return; } }
    st = { kind: st.kind, kinds: null, age: "", ages: null, len: "full", cloth: "body", apparent: false, unlinked: false, traits: false, named: false, era: "" };
    if (!exists(st)) st.kind = "woman";
  }

  async function ensure() {
    if (makers) return;
    makers = await CS.api.makers();
    for (const m of makers) byKey.set(key(m.kind, m.o, m.age), m);
  }

  function ages(kind) {
    const ks = Array.isArray(kind) ? kind : [kind];
    const s = new Set(makers.filter(m => ks.includes(m.kind) && m.age).map(m => m.age));
    return [...s].sort((a, b) => parseInt(a) - parseInt(b) || parseInt(a.split("-")[1]) - parseInt(b.split("-")[1]));
  }

  async function render(box, onChange) {
    await ensure();
    repair();
    box.innerHTML = "";
    const row = el("div", { class: "opts" });
    const changed = () => { repair(); render(box, onChange); onChange(); };
    const kinds = KINDS.filter(([k]) => makers.some(m => m.kind === k));
    const aname = a => a ? a.replace("-", "–") + " years" : "Any age";
    const multi = (...a) => multiSel(...a, changed);
    row.append(multi("Who", "The kind of person, as the release's person makers have them. Several…: tick more than one, and each roll picks one of them. The lists call women “she” and men “he”, and every other kind “they”; add-on lines that don't fit are skipped (with mixed kinds, they are read from the finished text).",
      st.kind, st.kinds, kinds, v => { st.kind = v; st.kinds = null; },
      vs => { st.kind = vs[0]; st.kinds = vs.length > 1 ? vs : null; }, "Who: tick the kinds of person to pick from"));
    const ag = ages(kindsOf(st));
    const ageItems = [["", "Any age (by population)"], ...ag.map(a => [a, aname(a), !exists(Object.assign({}, st, { age: a, ages: null }))])];
    row.append(multi("Age band", "Any age picks a band the way the release does (by population). Several…: tick the bands to pick from, each equally likely. Bands this person doesn't have with the other choices are greyed out. The release keeps age and face in the same half of each band.",
      st.age, st.ages, ageItems, v => { st.age = v; st.ages = null; },
      vs => { st.age = vs[0]; st.ages = vs.length > 1 ? vs : null; }, "Age band: tick the bands to pick from"));
    const seg = (label, value, items, on, tip) => {
      const sg = el("div", { class: "seg" });
      for (const [v, t, adultOnly] of items) {
        if (adultOnly && !CS.adult) continue;
        const test = Object.assign({}, st); on.call(null, v, test);
        const b = el("button", { class: (v === value ? "on " : "") + (adultOnly ? "a" : ""), disabled: !exists(test) && v !== value }, t);
        b.onclick = () => { on(v, st); changed(); };
        sg.append(b);
      }
      return el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), sg);
    };
    const dec = el("select", {}, el("option", { value: "" }, "As chosen at Clothing"), ...DECADES.map(d => el("option", { value: d }, `Fashion of the ${d}s`)));
    dec.value = st.era || "";
    dec.onchange = () => { st.era = dec.value; changed(); };
    row.append(el("div", { class: "opt" }, el("label", {}, "Dressed for", CS.tip("A decade dresses this person in the release's own fashion of that time, 1850s to 2020s, and gives them that decade's hair where the release has it. For any other clothes, use + Clothes under Add to the prompt.")), dec));
    if (st.era) {
      row.append(el("div", { class: "opt" }, el("label", {}, "Name", CS.tip("Named: the description starts “a woman, …” so it can follow a name of your own.")),
        el("div", { class: "seg" }, ...[[false, "No name"], [true, "Named"]].map(([v, t]) => el("button", { class: st.named === v ? "on" : "", onclick: () => { st.named = v; changed(); } }, t)))));
      box.append(row, el("div", { class: "muted small", style: "margin-top:6px" }, "A short description, then the clothes and hair of the decade. In Detailed mode, open it to pick any of them."));
      return;
    }
    row.append(seg("Length", st.len, LEN, (v, s) => s.len = v, "How much is said about the person: Full is the longest, Short the briefest. Greyed out: not made for this mix of choices."));
    row.append(seg("Clothing", st.cloth, CLOTH, (v, s) => s.cloth = v,
      "Body only: the body is described and clothes are not; pick clothes with an add-on or in the Outfit menu. With clothes: an outfit is described too. Topless, bottomless and nude are shown only while “I'm 19+” is on."));
    row.append(seg("Age shown", st.apparent ? "y" : "n", [["n", "As stated"], ["y", "Looks older"]], (v, s) => s.apparent = v === "y",
      "Looks older: the person is described as looking older than their stated age."));
    row.append(seg("Heritage & look", st.unlinked ? "y" : "n", [["n", "Linked"], ["y", "Unlinked"]], (v, s) => s.unlinked = v === "y",
      "Linked: hair, skin and features follow the person's heritage. Unlinked: they are picked on their own."));
    row.append(seg("Name", st.named ? "y" : "n", [["n", "No name"], ["y", "Named"]], (v, s) => s.named = v === "y",
      "Named: the description starts “a woman, …” so it can follow a name of your own (“Anna is a woman, …”). It doesn't add a name itself. The group builder uses these."));
    row.append(seg("Traits", st.traits ? "y" : "n", [["n", "Off"], ["y", "On"]], (v, s) => s.traits = v === "y",
      "On: adds more about the body and look, such as frame, chest, makeup and conditions. Only the gender-diverse kinds have it."));
    box.append(row);
    const cs = combos(st);
    if (cs.length > 1) box.append(el("div", { class: "muted small", style: "margin-top:6px" },
      `Each roll picks one of ${cs.length} person makers (every kind and age band you ticked that exists with these choices). In Detailed mode, open it to pick the build, hair texture, heritage, face, skin and more.`));
    else box.append(el("div", { class: "muted small", style: "margin-top:6px" }, "Uses ", el("code", {}, cs[0] ? cs[0].n : "—"),
      ". In Detailed mode, open it to pick the build, hair texture, heritage, face, skin and more."));
  }

  /* The pronouns the release itself uses for each kind (checked against its text, Wildcards 2027 v3.1):
     she/her for women, he/him for men, they/them ("n") for every other kind. The mixed kind can be any
     of these, so its pronouns are read from the finished text instead. */
  const PRON = { woman: "f", man: "m" };
  for (const [k] of KINDS) if (!PRON[k] && k !== "mix_10_45_45_person") PRON[k] = "n";

  /* A dropdown that can also take several: "Several…" opens a tick list. items [[value, label, disabled]];
     items with tick: false (or an empty value) are left out of the tick list. */
  function multiSel(label, tip, value, many, items, setOne, setMany, title, changed) {
    const s = el("select", {});
    if (many) s.append(el("option", { value: "__many" }, `${many.length} ticked: ${many.map(v => (items.find(i => i[0] === v) || [v, v])[1]).join(", ")}`));
    for (const [v, t, dis] of items) s.append(el("option", { value: v, disabled: !!dis }, t));
    s.append(el("option", { value: "__several" }, "Several…"));
    s.value = many ? "__many" : value;
    s.onchange = async () => {
      if (s.value === "__several") {
        const got = await tickModal(title, items.filter(i => i[3] !== false), many || [value]);
        if (got && got.length) setMany(got);
      } else if (s.value !== "__many") setOne(s.value);
      changed();
    };
    return el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), s);
  }

  /* A tick list in a dialog: items [[value, label, disabled]], returns the ticked values or null. */
  function tickModal(title, items, ticked) {
    return CS.modal((box, close) => {
      const on = new Set(ticked.filter(Boolean));
      const list = el("div", { class: "checklist ticks" });
      const draw = () => {
        list.innerHTML = "";
        for (const [v, t, dis] of items) {
          if (!v) continue;
          const cb = el("input", { type: "checkbox", disabled: !!dis }); cb.checked = on.has(v) && !dis;
          cb.onchange = () => { if (cb.checked) on.add(v); else on.delete(v); };
          list.append(el("label", { class: "tickrow" + (dis ? " muted" : "") }, cb, " ", t));
        }
      };
      draw();
      const all = el("button", { class: "ghost small", onclick: () => { items.forEach(([v, , d]) => { if (v && !d) on.add(v); }); draw(); } }, "Tick all");
      const none = el("button", { class: "ghost small", onclick: () => { on.clear(); draw(); } }, "Untick all");
      box.append(el("h3", {}, title), el("div", { class: "actions" }, all, none), list,
        el("p", { class: "muted small" }, "Each roll picks one of the ticked ones, each equally likely. Greyed out: doesn't exist with the other choices."),
        el("div", { class: "btns" }, el("button", { onclick: () => close(null) }, "Cancel"),
          el("button", { class: "primary", onclick: () => close(items.map(i => i[0]).filter(v => v && on.has(v))) }, "Use these")));
    });
  }

  /* One list for the root: the maker itself, or a list made here that calls each maker the choices give. */
  function listName() {
    if (st.era) {
      const lines = eraLines(st);
      return CS.virtualList("@person:" + st.era + (st.named ? "n" : "") + ":" + lines.map(l => l.p[0].r + l.p[3].r.slice(-1)).join("+"), "Person", lines);
    }
    const cs = combos(st);
    if (!cs.length) { const m = find(st); return m ? m.n : "f_create_random_woman"; }
    if (cs.length === 1) return cs[0].n;
    const names = cs.map(m => m.n).sort();
    const name = "@person:" + names.join("+");
    if (!CS.api.cached(name)) CS.api.register(name, {
      virtual: true, label: "Person mix", u: names.length, n: names.length,
      lines: cs.map(m => ({ p: [{ r: m.n }], c: 1, a: !!m.a })),
    });
    return name;
  }

  CS.P = {
    render, ensure, KINDS, CLOTH, PRON, multiSel,
    listName,
    /* The pronouns the add-ons must fit, or null when the ticked kinds differ (then read from the text). */
    pron: () => { const ps = [...new Set(kindsOf(st).map(k => PRON[k]))]; return ps.length === 1 ? ps[0] || null : null; },
    state: () => Object.assign({}, st),
    setState: s => { if (s) st = Object.assign({}, st, s); },
    /* For the group builder: the maker for a kind, options and age band, or null. */
    maker: (kind, opts, age) => { const m = byKey.get(key(kind, [...opts].sort(), age)); return m && (CS.adult || !m.a) ? m.n : null; },
    agesFor: kind => ages(kind),
    /* A list made here that calls each of these lists, each equally likely (shown as label). */
    mixList: (prefix, names, label) => {
      names = [...new Set(names)].sort();
      if (names.length === 1) return names[0];
      const name = prefix + names.join("+");
      if (!CS.api.cached(name)) CS.api.register(name, {
        virtual: true, label, u: names.length, n: names.length,
        lines: names.map(n => { const m = makers.find(x => x.n === n); return { p: [{ r: n }], c: 1, a: !!(m && m.a) }; }),
      });
      return name;
    },
    /* Age bands that have a maker for this kind with exactly these options. */
    agesWith: (kind, opts) => {
      const o = [...opts].sort().join(",");
      const s = new Set(makers.filter(m => m.kind === kind && m.age && m.o.join(",") === o && (CS.adult || !m.a)).map(m => m.age));
      return [...s].sort((a, b) => parseInt(a) - parseInt(b) || parseInt(a.split("-")[1]) - parseInt(b.split("-")[1]));
    },
    hasKind: kind => !!makers && makers.some(m => m.kind === kind),
  };
})(window.CS);
