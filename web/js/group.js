/* Drop and Create: the group builder, for 2, 3 or 4 people.
   It uses the release's own group scenes (clothing/dressed_groups/grp_2_*, grp_3_*; for four people the
   crawls, fundraisers, mascots and memes of raise_the_bar, rtb_*_group_prompt), which follow the
   release's rule for more than one person: each person is named first, then described, then how they
   get on, their expressions, the place and the camera. The app adds no words of its own.
   Each person is designed on their own: as the scene has them, or built here from the release's
   named person makers (kind, age band, length, clothing; several kinds or bands at once if wanted).
   Person 1 is always described first. */
(function (CS) {
  const { el } = CS;
  // Which of the scene's name slots (women's or men's names) a kind goes in; kinds left out fit either.
  const FAM = {
    woman: "f", trans_woman: "f", intersex_woman: "f", nonbinary_person_leaning_feminine: "f", person_in_transition_feminine: "f",
    man: "m", trans_man: "m", intersex_man: "m", nonbinary_person_leaning_masculine: "m", person_in_transition_masculine: "m",
  };
  const SCENE_AGES = ["18-24", "25-34", "35-44", "45-54", "55-64", "65-74", "75-84", "85-94", "95-120"];
  const MOODS = [["", "Any"], ["positive", "Positive"], ["mixed", "Mixed"], ["negative", "Negative"]];
  const CLOTH = [["w_clothes", "With clothes"], ["body", "Body only"], ["nude", "Nude", 1]];
  const LEN = [["short", "Short"], ["full", "Full"]];
  const BLANK = { kinds: null, age: "", ages: null, len: "short", cloth: "w_clothes" };
  const person = who => Object.assign({ who }, BLANK);
  let st = { n: 2, mood: "", people: [person("scene_f"), person("scene_m"), person("scene_f"), person("scene_m")], ev: "", era: "" };

  /* Four people: every scene of raise_the_bar with four named people. In those scenes each person's
     outfit is said separately, so people built here come without clothes of their own. */
  let four = null;   // [{ name, ev, era, order }]
  const SLOT4 = /^(?:[fm]_create_|any_create_|rtb_person_)/;
  const isFour = list => /^rtb_.+_group_prompt$/.test(list);
  const slots4 = line => refsOf(line).filter(r => SLOT4.test(r)).map(r => /^f_|_w$/.test(r) ? "f" : /^m_|_m$/.test(r) ? "m" : "");
  async function ensure4() {
    if (four) return;
    const names = [...new Set(Object.values(await CS.api.browse("raise_the_bar")).flat().filter(isFour))];
    await CS.api.need(names);
    four = [];
    for (const name of names) {
      const d = CS.api.cached(name);
      if (!d.lines.some(l => slots4(l).length === 4)) continue;
      const m = /^rtb_(.+?)(?:_(today|medieval|f?\d{4}s?(?:_\d{2,4}s?)?))?_group_prompt$/.exec(name);
      const when = !m[2] ? "" : m[2][0] === "f" ? "Around " + m[2].slice(1) : m[2].charAt(0).toUpperCase() + m[2].slice(1).replace("_", " to ");
      const year = !m[2] ? 0 : m[2] === "medieval" ? 1200 : m[2] === "today" ? 2025 : parseInt(m[2].replace("f", ""));
      four.push({ name, ev: CS.friendly("rtb_" + m[1]), era: when, order: year, a: !!d.a });
    }
  }
  const pool4 = q => { q = Object.assign({ ev: st.ev, era: st.era }, q || {}); return four.filter(s => (CS.adult || !s.a) && (!q.ev || s.ev === q.ev) && (!q.era || s.era === q.era)); };

  const isScene = p => p.who.startsWith("scene_");
  const kindsOf = p => p.kinds && p.kinds.length ? p.kinds : [p.who];
  const agesOf = p => p.ages && p.ages.length ? p.ages : [p.age];
  const fits = (k, sex) => !FAM[k] || FAM[k] === sex;
  /* The name slots a person can go in: "f" (a woman's name), "m" (a man's), or both. */
  const sexes = p => {
    if (isScene(p)) return [p.who.slice(-1)];
    const s = new Set();
    for (const k of kindsOf(p)) { if (FAM[k]) s.add(FAM[k]); else { s.add("f"); s.add("m"); } }
    return [...s].sort();
  };
  const people = () => st.people.slice(0, st.n);
  const refsOf = line => CS.R.refsIn(line.p);
  // The release's named makers: "named" plus Short, and With clothes or Nude. Full exists only without clothes.
  const optsOf = p => ["named"].concat(p.len === "short" ? ["short"] : [], p.cloth !== "body" && st.n < 4 ? [p.cloth] : []);

  /* Every maker a built person can be, for one name slot (or any): each ticked kind x each ticked band.
     Any age uses the release's own by-population maker, or every band when there is none. */
  function makersFor(p, sex, q) {
    q = Object.assign({}, p, q || {});
    const o = optsOf(q), out = [];
    for (const k of kindsOf(q)) {
      if (sex && !fits(k, sex)) continue;
      for (const a of agesOf(q)) {
        if (a) { const m = CS.P.maker(k, o, a); if (m) out.push(m); continue; }
        const m = CS.P.maker(k, o, null);
        if (m) out.push(m);
        else for (const b of CS.P.agesWith(k, o)) out.push(CS.P.maker(k, o, b));
      }
    }
    return out.filter(Boolean);
  }
  const ok = (p, q) => makersFor(p, null, q).length > 0;
  // A kind is offered when the release has any named maker for it (the other choices then follow it).
  const anyOk = k => CLOTH.some(([c, , adult]) => (CS.adult || !adult) && LEN.some(([l]) => ok({ who: k }, { kinds: null, age: "", ages: null, len: l, cloth: c })));

  /* Only offer what exists: move each person to the nearest choices the release has. */
  function repair() {
    while (st.people.length < 4) st.people.push(person(st.people.length % 2 ? "scene_m" : "scene_f"));  // groups saved before four people came in
    for (const p of st.people) {
      for (const k in BLANK) if (!(k in p)) p[k] = BLANK[k];   // groups saved before Several… came in
      if (isScene(p)) {
        p.kinds = null;
        if (p.age && !SCENE_AGES.includes(p.age)) p.age = "";
        if (p.ages) { p.ages = p.ages.filter(a => SCENE_AGES.includes(a)); if (p.ages.length < 2) { p.age = p.ages[0] || ""; p.ages = null; } }
        continue;
      }
      if (p.kinds) { p.kinds = p.kinds.filter(CS.P.hasKind); if (p.kinds.length < 2) p.kinds = null; }
      if (!CS.P.hasKind(p.who)) { Object.assign(p, person("scene_f")); continue; }
      if (p.cloth === "nude" && !CS.adult) p.cloth = "w_clothes";
      const tries = [q => q, q => { q.ages = null; q.age = ""; }, q => q.len = "short", q => q.cloth = "w_clothes", q => q.cloth = "body"];
      const q = Object.assign({}, p);
      for (const t of tries) { t(q); if (ok(q)) { Object.assign(p, q); break; } }
    }
  }

  /* Which lines a roll may use: scenes with the right mix of women's and men's names, in Person 1, 2, 3
     order, and the chosen mood. */
  function filter(list, line) {
    if (st.n === 4) {
      if (list.startsWith("@grp4:")) { const d = CS.api.cached(refsOf(line)[0]); return !d || d.lines.some(l => filter(d.name, l)); }
      if (!isFour(list)) return true;
      const got = slots4(line);
      return got.length === 4 && got.every((s, i) => !s || sexes(st.people[i]).includes(s));
    }
    if (list === "grp_prompt_master_" + st.n) {
      const m = /^grp_(\d)_([mw]+)$/.exec(refsOf(line)[0] || "");
      if (!m || +m[1] !== st.n) return false;
      const w = (m[2].match(/w/g) || []).length, mm = (m[2].match(/m/g) || []).length;
      const ps = people().map(sexes);
      return w >= ps.filter(s => s.length === 1 && s[0] === "f").length && mm >= ps.filter(s => s.length === 1 && s[0] === "m").length;
    }
    if (/^grp_[23]_[mw]+$/.test(list)) {
      const refs = refsOf(line);
      const slots = refs.filter(r => /^grp_person_[fm]$/.test(r));
      if (slots.length !== st.n) return false;
      if (!slots.every((r, i) => sexes(st.people[i]).includes(r.slice(-1)))) return false;
      if (st.mood && !refs.includes("grp_relation_" + st.mood)) return false;
    }
    return true;
  }

  /* Puts each person in their place in the scene: the scene's own person (at the band(s) asked for),
     or the person built here. Several makers become one list that picks among them. */
  function swap(ref, ctx, slot) {
    if (st.n === 4) {
      if (!slot || !isFour(slot.list) || !SLOT4.test(ref)) return null;
      ctx.gpos = (ctx.gpos == null ? -1 : ctx.gpos) + 1;
      const p = st.people[ctx.gpos], sex = slots4({ p: [{ r: ref }] })[0];
      if (!p) return null;
      if (sex && !sexes(p).includes(sex)) (ctx.warnings = ctx.warnings || []).push(
        `Person ${ctx.gpos + 1} sits in a place the locked scene gives a ${sex === "f" ? "woman's" : "man's"} name. Unlock the scene (🔓) or change Person ${ctx.gpos + 1}.`);
      if (isScene(p) && !agesOf(p).some(Boolean)) return !sex ? CS.P.maker(p.who === "scene_f" ? "woman" : "man", ["named", "short", "20up"], null) : null;
      const q = isScene(p) ? Object.assign({}, p, { who: p.who === "scene_f" ? "woman" : "man", kinds: null, len: "short", cloth: "body" }) : p;
      let ms = makersFor(q, sex || null);
      if (!ms.length) ms = makersFor(q, null);
      return ms.length ? CS.P.mixList("@grp:", ms, `Person ${ctx.gpos + 1} mix`) : null;
    }
    if (!/^grp_person_[fm]$/.test(ref)) return null;
    ctx.gpos = (ctx.gpos == null ? -1 : ctx.gpos) + 1;
    const i = ctx.gpos, p = st.people[i], sex = ref.slice(-1);
    if (!p || i >= st.n) return null;
    if (!sexes(p).includes(sex)) (ctx.warnings = ctx.warnings || []).push(
      `Person ${i + 1} sits in a place the locked scene gives a ${sex === "f" ? "woman's" : "man's"} name. Unlock the scene (🔓) or change Person ${i + 1}.`);
    if (isScene(p)) {
      const bands = agesOf(p).filter(Boolean);
      return bands.length ? CS.P.mixList("@grp:", bands.map(a => `grp_${sex}_age${a.replace("-", "_")}`), `Person ${i + 1} mix`) : null;
    }
    let ms = makersFor(p, sex);
    if (!ms.length) ms = makersFor(p, null);
    return ms.length ? CS.P.mixList("@grp:", ms, `Person ${i + 1} mix`) : null;
  }

  async function render(box, onChange) {
    await CS.P.ensure();
    if (st.n === 4 && !CS.canBuild("group4")) st.n = 3;
    if (st.n === 4) { await ensure4(); if (!pool4().length) st.ev = st.era = ""; }
    repair();
    box.innerHTML = "";
    const changed = () => { repair(); render(box, onChange); onChange(); };
    const seg = (label, tip, value, items, on) => {
      const sg = el("div", { class: "seg" });
      for (const [v, t, adultOnly, dis] of items) {
        if (adultOnly && !CS.adult) continue;
        const b = el("button", { class: (v === value ? "on " : "") + (adultOnly ? "a" : ""), disabled: !!dis && v !== value }, t);
        b.onclick = () => { on(v); changed(); };
        sg.append(b);
      }
      return el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), sg);
    };
    const top = el("div", { class: "opts" });
    top.append(seg("People", "How many people are in the picture. The scenes for 2 and 3 are the release's group scenes; those for 4 are its crawls, fundraisers, mascots and memes, where the scene dresses everyone.", String(st.n), [["2", "2"], ["3", "3"], ...(CS.canBuild("group4") ? [["4", "4"]] : [])], v => st.n = +v));
    if (st.n === 4) {
      const drop = (label, tip, value, first, items, on) => {
        const s = el("select", {}, el("option", { value: "" }, first), ...items.map(([v, dis]) => el("option", { value: v, disabled: dis }, v)));
        s.value = value; s.onchange = () => { on(s.value); changed(); };
        return el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), s);
      };
      const evs = [...new Set(pool4({ ev: "", era: "" }).map(s => s.ev))].sort((a, b) => a.localeCompare(b));
      const eras = [...new Map(pool4({ ev: "", era: "" }).filter(s => s.era).map(s => [s.era, s.order]))].sort((a, b) => a[1] - b[1]).map(x => x[0]);
      top.append(drop("Event", "What the four are doing. Greyed out: not in the era beside it.", st.ev, `Any of ${pool4({ ev: "" }).length}`, evs.map(v => [v, !pool4({ ev: v }).length]), v => st.ev = v));
      top.append(drop("Era", "When it is. Greyed out: that event isn't in that era.", st.era, "Any", eras.map(v => [v, !pool4({ era: v }).length]), v => st.era = v));
    } else top.append(seg("Mood", "How the people get on: picks scenes whose relationship, interaction and expressions are positive, mixed or negative. Any: all of them.", st.mood, MOODS, v => st.mood = v));
    box.append(top);

    const kinds = CS.P.KINDS.filter(([k]) => CS.P.hasKind(k));
    const aname = a => a.replace("-", "–") + " years";
    people().forEach((p, i) => {
      const row = el("div", { class: "opts grp" });
      row.append(el("div", { class: "gnum" }, `Person ${i + 1}`));
      const scene = isScene(p);
      const whoItems = [["scene_f", "Woman (from the scene)", 0, false], ["scene_m", "Man (from the scene)", 0, false],
        ...kinds.map(([k, t]) => [k, t, !anyOk(k)])];
      row.append(CS.P.multiSel("Who", "From the scene: the scene's own woman or man, dressed as the scene has them. Otherwise build this person: their kind, age band, length and clothing. Several…: tick more than one kind, and each roll picks one that fits the name the scene gives (a woman's or a man's). Person 1 is described first.",
        p.who, scene ? null : p.kinds, whoItems,
        v => { p.who = v; p.kinds = null; },
        vs => { p.who = vs[0]; p.kinds = vs.length > 1 ? vs : null; }, `Person ${i + 1}: tick the kinds of person to pick from`, changed));
      const bands = scene ? SCENE_AGES : [...new Set(kindsOf(p).flatMap(k => CS.P.agesFor(k)))].sort((a, b) => parseInt(a) - parseInt(b));
      const ageItems = [["", "Any age (by population)"],
        ...bands.map(a => [a, aname(a), !scene && !ok(p, { age: a, ages: null })])];
      row.append(CS.P.multiSel("Age band", "Only the bands the release has for this person are offered; greyed out: not with the other choices. Several…: tick the bands to pick from, each equally likely. The release keeps age and face in the same half of each band.",
        p.age, p.ages, ageItems, v => { p.age = v; p.ages = null; },
        vs => { p.age = vs[0]; p.ages = vs.length > 1 ? vs : null; }, `Person ${i + 1}: tick the age bands to pick from`, changed));
      if (!scene) {
        row.append(seg("Length", "How much is said about this person. The release's named people (the ones a group uses) come Short, and Full without clothes for some kinds; greyed out: not made with the other choices.",
          p.len, LEN.map(([v, t]) => [v, t, 0, !ok(p, { len: v })]), v => p.len = v));
        if (st.n === 4) row.append(el("div", { class: "opt" }, el("label", {}, "Clothing"), el("span", { class: "muted small" }, "The scene dresses them")));
        else row.append(seg("Clothing", "With clothes: an outfit is described. Body only: the body is described and clothes are not. Nude is shown only while “I'm 19+” is on.",
          p.cloth, CLOTH.map(([v, t, a]) => [v, t, a, !ok(p, { cloth: v })]), v => p.cloth = v));
        const n = makersFor(p, null).length;
        if (n > 1) row.append(el("div", { class: "muted small gnote" }, `Each roll picks one of ${n} person makers that fit this place.`));
      } else row.append(el("div", { class: "opt" }, el("label", {}, "Clothing"), el("span", { class: "muted small" }, "As the scene has them")));
      box.append(row);
    });
    const mix = people().map(p => sexes(p).length === 2 ? "either" : sexes(p)[0] === "f" ? "woman's" : "man's");
    if (st.n === 4) { box.append(el("div", { class: "muted small", style: "margin-top:6px" }, `Each roll picks one of ${pool4().length} scenes with four named people. In Detailed mode, open the scene to pick anyone's look, outfit or face.`)); return; }
    box.append(el("div", { class: "muted small", style: "margin-top:6px" }, "Uses ", el("code", {}, "grp_prompt_master_" + st.n),
      `: the release's scenes for ${st.n} people. Names: ${mix.map((m, i) => `Person ${i + 1} ${m}`).join(", ")}. Each person is named first, then described; then how they get on, the place and the camera. In Detailed mode, open a person to pick their build, hair, face, skin and more.`));
  }

  CS.G = {
    render,
    listName: () => {
      if (st.n < 4) return "grp_prompt_master_" + st.n;
      const list = pool4();
      return CS.virtualList("@grp4:" + [st.ev, st.era, CS.adult ? 1 : 0].join("|"), "Scene for four", list.map(s => ({ p: [{ r: s.name }], c: 1, a: s.a })));
    },
    ctxOpts: () => ({ filter, swap }),
    // Wildcard form keeps the rolled scene (names, order, mood) and puts each built person's list in
    // their place; everything else in it stays a __list__ for Dynamic Prompts.
    // A list is kept only when your choices narrow it, or a built person needs their place in it.
    keep: slot => {
      if (st.n === 4) return isFour(slot.list);
      if (!/^grp_prompt_master_[23]$|^grp_[23]_[mw]+$/.test(slot.list)) return false;
      if (slot.list.startsWith("grp_") && !slot.list.startsWith("grp_prompt") && people().some(p => !isScene(p) || p.age || p.ages)) return true;
      const d = CS.api.cached(slot.list);
      return !d || d.lines.some(l => !filter(slot.list, l));
    },
    state: () => JSON.parse(JSON.stringify(st)),
    setState: s => { if (s && s.people) st = JSON.parse(JSON.stringify(s)); },
  };
})(window.CS);
