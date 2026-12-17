/* Drop and Create: the group builder, for 2 or 3 people.
   It uses the release's own group scenes (clothing/dressed_groups/grp_2_*, grp_3_*), which follow the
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
  let st = { n: 2, mood: "", people: [person("scene_f"), person("scene_m"), person("scene_f")] };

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
  const optsOf = p => ["named"].concat(p.len === "short" ? ["short"] : [], p.cloth !== "body" ? [p.cloth] : []);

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
  function swap(ref, ctx) {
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
    top.append(seg("People", "How many people are in the picture. The release's group scenes have 2 or 3.", String(st.n), [["2", "2"], ["3", "3"]], v => st.n = +v));
    top.append(seg("Mood", "How the people get on: picks scenes whose relationship, interaction and expressions are positive, mixed or negative. Any: all of them.", st.mood, MOODS, v => st.mood = v));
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
        row.append(seg("Clothing", "With clothes: an outfit is described. Body only: the body is described and clothes are not. Nude is shown only while “I'm 19+” is on.",
          p.cloth, CLOTH.map(([v, t, a]) => [v, t, a, !ok(p, { cloth: v })]), v => p.cloth = v));
        const n = makersFor(p, null).length;
        if (n > 1) row.append(el("div", { class: "muted small gnote" }, `Each roll picks one of ${n} person makers that fit this place.`));
      } else row.append(el("div", { class: "opt" }, el("label", {}, "Clothing"), el("span", { class: "muted small" }, "As the scene has them")));
      box.append(row);
    });
    const mix = people().map(p => sexes(p).length === 2 ? "either" : sexes(p)[0] === "f" ? "woman's" : "man's");
    box.append(el("div", { class: "muted small", style: "margin-top:6px" }, "Uses ", el("code", {}, "grp_prompt_master_" + st.n),
      `: the release's scenes for ${st.n} people. Names: ${mix.map((m, i) => `Person ${i + 1} ${m}`).join(", ")}. Each person is named first, then described; then how they get on, the place and the camera. In Detailed mode, open a person to pick their build, hair, face, skin and more.`));
  }

  CS.G = {
    render,
    listName: () => "grp_prompt_master_" + st.n,
    ctxOpts: () => ({ filter, swap }),
    // Wildcard form keeps the rolled scene (names, order, mood) and puts each built person's list in
    // their place; everything else in it stays a __list__ for Dynamic Prompts.
    // A list is kept only when your choices narrow it, or a built person needs their place in it.
    keep: slot => {
      if (!/^grp_prompt_master_[23]$|^grp_[23]_[mw]+$/.test(slot.list)) return false;
      if (slot.list.startsWith("grp_") && !slot.list.startsWith("grp_prompt") && people().some(p => !isScene(p) || p.age || p.ages)) return true;
      const d = CS.api.cached(slot.list);
      return !d || d.lines.some(l => !filter(slot.list, l));
    },
    state: () => JSON.parse(JSON.stringify(st)),
    setState: s => { if (s && s.people) st = JSON.parse(JSON.stringify(s)); },
  };
})(window.CS);
