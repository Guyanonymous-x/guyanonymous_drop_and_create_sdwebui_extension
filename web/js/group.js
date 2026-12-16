/* Drop and Create: the group builder, for 2 or 3 people.
   It uses the release's own group scenes (clothing/dressed_groups/grp_2_*, grp_3_*), which follow the
   release's rule for more than one person: each person is named first, then described, then how they
   get on, their expressions, the place and the camera. The app adds no words of its own.
   Each person can stay as the scene has them, or be built here; Person 1 is always described first. */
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
  const OPTS = { body: ["named", "short"], w_clothes: ["named", "short", "w_clothes"], nude: ["named", "nude", "short"] };
  const person = who => ({ who, age: "", cloth: "w_clothes" });
  let st = { n: 2, mood: "", people: [person("scene_f"), person("scene_m"), person("scene_f")] };

  const sexes = p => p.who === "scene_f" ? ["f"] : p.who === "scene_m" ? ["m"] : FAM[p.who] ? [FAM[p.who]] : ["f", "m"];
  const people = () => st.people.slice(0, st.n);
  const refsOf = line => CS.R.refsIn(line.p);

  /* Only offer what exists: drop choices that have no list behind them. */
  function repair() {
    for (const p of st.people) {
      if (p.who.startsWith("scene_")) { if (p.age && !SCENE_AGES.includes(p.age)) p.age = ""; continue; }
      if (!CS.P.hasKind(p.who)) { p.who = "scene_f"; p.age = ""; continue; }
      if ((p.cloth === "nude" && !CS.adult) || !clothOk(p.who, p.cloth)) p.cloth = clothOk(p.who, "w_clothes") ? "w_clothes" : "body";
      if (p.age && !CS.P.agesWith(p.who, OPTS[p.cloth]).includes(p.age)) p.age = "";
    }
  }
  const clothOk = (kind, cloth) => !!CS.P.maker(kind, OPTS[cloth], null) || CS.P.agesWith(kind, OPTS[cloth]).length > 0;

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

  /* Puts each built person in their place in the scene (the scene's own person otherwise). */
  function swap(ref, ctx) {
    if (!/^grp_person_[fm]$/.test(ref)) return null;
    ctx.gpos = (ctx.gpos == null ? -1 : ctx.gpos) + 1;
    const i = ctx.gpos, p = st.people[i], sex = ref.slice(-1);
    if (!p || i >= st.n) return null;
    if (!sexes(p).includes(sex)) (ctx.warnings = ctx.warnings || []).push(
      `Person ${i + 1} sits in a place the locked scene gives a ${sex === "f" ? "woman's" : "man's"} name. Unlock the scene (🔓) or change Person ${i + 1}.`);
    if (p.who.startsWith("scene_")) return p.age ? `grp_${sex}_age${p.age.replace("-", "_")}` : null;
    const opts = OPTS[p.cloth];
    let age = p.age;
    if (!age && !CS.P.maker(p.who, opts, null)) {   // e.g. with clothes: the release has these by age band only
      const bands = CS.P.agesWith(p.who, opts);
      age = bands.length ? bands[Math.floor(ctx.rng() * bands.length)] : "";
    }
    return CS.P.maker(p.who, opts, age || null) || null;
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
    people().forEach((p, i) => {
      const row = el("div", { class: "opts grp" });
      row.append(el("div", { class: "gnum" }, `Person ${i + 1}`));
      const who = el("select", {});
      who.append(el("optgroup", { label: "As the scene has them" },
        el("option", { value: "scene_f" }, "Woman (from the scene)"), el("option", { value: "scene_m" }, "Man (from the scene)")));
      who.append(el("optgroup", { label: "Build this person" }, ...kinds.map(([k, t]) => el("option", { value: k }, t))));
      who.value = p.who;
      who.onchange = () => { p.who = who.value; changed(); };
      row.append(el("div", { class: "opt" }, el("label", {}, "Who", CS.tip(
        "From the scene: the scene's own woman or man, dressed as the scene has them. Build this person: pick the kind of person, then their age band and clothing. Person 1 is described first.")), who));
      const scene = p.who.startsWith("scene_");
      const bands = scene ? SCENE_AGES : CS.P.agesWith(p.who, OPTS[p.cloth]);
      const age = el("select", {}, el("option", { value: "" }, "Any age (by population)"), ...bands.map(a => el("option", { value: a }, a.replace("-", "–") + " years")));
      age.value = p.age;
      age.onchange = () => { p.age = age.value; changed(); };
      row.append(el("div", { class: "opt" }, el("label", {}, "Age band", CS.tip("Only the bands the release has for this person are offered. The release keeps age and face in the same half of each band.")), age));
      if (!scene) row.append(seg("Clothing", "With clothes: an outfit is described. Body only: the body is described and clothes are not. Nude is shown only while “I'm 19+” is on.",
        p.cloth, CLOTH.map(([v, t, a]) => [v, t, a, !clothOk(p.who, v)]), v => p.cloth = v));
      else row.append(el("div", { class: "opt" }, el("label", {}, "Clothing"), el("span", { class: "muted small" }, "As the scene has them")));
      box.append(row);
    });
    const mix = people().map(p => sexes(p).length === 2 ? "either" : sexes(p)[0] === "f" ? "woman's" : "man's");
    box.append(el("div", { class: "muted small", style: "margin-top:6px" }, "Uses ", el("code", {}, "grp_prompt_master_" + st.n),
      `: the release's scenes for ${st.n} people. Names: ${mix.map((m, i) => `Person ${i + 1} ${m}`).join(", ")}. Each person is named first, then described; then how they get on, the place and the camera.`));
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
      if (slot.list.startsWith("grp_") && !slot.list.startsWith("grp_prompt") && people().some(p => !p.who.startsWith("scene_") || p.age)) return true;
      const d = CS.api.cached(slot.list);
      return !d || d.lines.some(l => !filter(slot.list, l));
    },
    state: () => JSON.parse(JSON.stringify(st)),
    setState: s => { if (s && s.people) st = JSON.parse(JSON.stringify(s)); },
  };
})(window.CS);
