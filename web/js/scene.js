/* Drop and Create: the scene builder. One picture, written in this order: the camera and framing; each
   person, opening with their place in the picture; then poses and facing; then the setting; then the light,
   always last. Names, places in the picture and anything you type are yours; the rest comes from the lists.
   Every sentence made here opens with the person's name, so no detail lands on the wrong one. */
(function (CS) {
  const { el } = CS;
  const TYPE = "=";      // a value starting with this is text the user typed
  const PICK = "?pick", WRITE = "?type";
  const SHOTS = [["xclose", "Extreme close-up", /^extreme close/i], ["close", "Close-up", /^(?:close|tight close|bust|head)/i], ["medium", "Medium", /medium|cowboy|waist|knee/i],
    ["whole", "The whole person", /whole figure|full[- ](?:body|length|figure)/i], ["wide", "Wide", /^(?!extreme)(?:.*\bwide|establishing)/i], ["xwide", "Extreme wide", /^extreme wide/i]];
  const PLACES = ["at the left of the frame", "in the middle of the frame", "at the right of the frame", "in the left foreground", "in the right foreground", "in the left background", "in the right background", "in the middle background"];
  const FACING = [["", "Leave out"], ["facing_camera", "Toward the camera"], ["facing_camera_left", "Toward the camera, turned left"], ["facing_camera_right", "Toward the camera, turned right"], ["facing_left", "Left"], ["facing_right", "Right"],
    ["facing_away", "Away"], ["facing_away_left", "Away, turned left"], ["facing_away_right", "Away, turned right"], ["facing_up", "Up"], ["facing_down", "Down"]];
  const POSES = [["", "Leave out"], ["pose_free", "Any pose"], ["pose_sitting", "Sitting"], ["pose_leaning", "Leaning"], ["pose_lying", "Lying down"], ["pose_action", "In action"], ["pose_activity", "Doing something"], ["pose_twist", "Turned or twisted"], ["pose_floating", "Floating"]];
  const FACE = [["", "Leave out"], ["rtb_expr_laugh", "Laughing"], ["rtb_expr_cheer", "Cheering"], ["rtb_expr_deadpan", "Deadpan"], ["rtb_expr_frozen", "Frozen"], ["rtb_expr_shock_cold", "Shocked by the cold"]];
  const SETTINGS = [["setting_prompt", "Anywhere"], ["setting_interior", "Indoors"], ["setting_exterior", "Outdoors"], ["", "Leave out"]];
  const LIGHTS = [["photostyle_lighting", "Any light"], ["parts", "Source, angle, colour and shadow"], ["frame_light", "Soft and clear"], ["", "Leave out"]];
  // The release's own sentence for the light (prompt_camera_light), without its camera part.
  const LIGHT_PARTS = ["The light comes from ", { r: "lite_source" }, " at ", { r: "lite_angle" }, ", with ", { r: "lite_color" }, " and ", { r: "lite_shadow" }];
  const someone = (name, kind, place) => ({ name, src: "maker", kind, age: "", wear: "scene", place, facing: "", pose: "", face: "" });
  const START = () => ({ shot: "", angle: true, people: [someone("", "woman", PLACES[0]), someone("", "man", PLACES[2])], setting: "setting_prompt", light: "photostyle_lighting" });
  let st = START(), decades = [];

  const NAMES = { woman: "f_names", man: "m_names" };
  async function newName(p) {
    const list = NAMES[p.kind] || "anyone_names";
    await CS.api.need([list]);
    const used = st.people.map(x => x.name);
    // A name that is also a colour, flower or month could be drawn as that thing.
    const free = CS.api.cached(list).lines.map(l => CS.lineText(l.p)).filter(n => !used.includes(n) && !/^(?:Rose|Lily|Violet|Ivy|Daisy|Iris|Jasmine|Hazel|Olive|Ruby|Amber|Scarlett?|Pearl|Jade|Opal|Crystal|Coral|Robin|Wren|Raven|Dawn|Autumn|Summer|April|May|June|August|Sky(?:e|ler)?|River|Rowan|Ash|Reed|Basil|Sage|Heath|Clay|Cliff|Rocky|Hunter|Angel|Penny|Grey|Gray)$/.test(n));
    p.name = free[Math.floor(Math.random() * free.length)] || "Alex";
  }
  const lower = t => t.replace(/^\s*(?:A|An)\s/, m => m.toLowerCase());

  function wearLists(p) {
    const sex = CS.P.PRON[p.kind];
    return sex === "f" || sex === "m" ? [sex] : ["f", "m"];
  }
  const makerOpts = p => ["named", "short", ...(p.wear === "scene" ? ["w_clothes"] : [])];
  /* The parts of one person's sentence, or null when the choices give nothing. */
  function describe(p) {
    const start = `${p.place.charAt(0).toUpperCase() + p.place.slice(1)}${p.place ? ", " : ""}${p.name} is `;
    if (p.src === "text") return p.text && p.text.trim() ? [start + lower(p.text.trim()), { end: 1 }, " "] : null;
    if (p.src.startsWith("char:")) {
      const c = CS.characters.get(p.src.slice(5));
      if (!c || (c.a && !CS.adult)) return null;
      return [/^\s*an?\s/i.test(c.text) ? start + lower(c.text.trim()) : `${start.replace(/ is $/, ": ")}${c.text.trim()}`, { end: 1 }, " "];
    }
    const era = /^\d{4}$/.test(p.wear) ? p.wear : "";
    const sex = wearLists(p)[0];
    const hairs = era && decades.includes(`culture_tr${era}_hair_${sex}`) ? `culture_tr${era}_hair_${sex}` : "";
    const get = o => CS.P.maker(p.kind, ["named", "short", ...o], p.age || null);
    let m = p.wear === "scene" ? get(["w_clothes"]) : hairs ? get(["nohairstyle"]) : get([]);
    const bald = hairs && m;
    // The dressed makers come only in age bands: Any age picks one of them.
    if (!m && !p.age) { const o = makerOpts(p), bands = CS.P.agesWith(p.kind, o); if (bands.length) m = CS.P.mixList("@scn:", bands.map(a => CS.P.maker(p.kind, o, a)), "Any age"); }
    m = m || get([]);
    if (!m) return null;
    const out = [start, { r: m }, { end: 1 }, " "];
    if (era) out.push(`${p.name} wears `, { r: `culture_gw_tr${era}_${sex}` }, { end: 1 }, " ");
    else if (p.wear !== "scene" && p.wear) out.push(`${p.name} wears `, ...source(p.wear), { end: 1 }, " ");
    if (bald) out.push(`${p.name}'s hair is `, { r: hairs }, { end: 1 }, " ");
    return out;
  }
  const source = (v, cap) => v.startsWith(TYPE) ? [v.slice(1)] : [cap ? { r: v, cap: 1 } : { r: v }];

  function line() {
    const p = ["The framing is ", { r: "cam_shot" }, ...(st.angle ? [", with ", { r: "cam_angle" }] : []), { end: 1 }, " "];
    const who = st.people.map(x => [x, describe(x)]).filter(x => x[1]);
    who.forEach(x => p.push(...x[1]));
    for (const [x] of who) {
      if (x.facing) p.push(`${x.name}: `, { r: x.facing }, { end: 1 }, " ");
      if (x.pose) p.push(`${x.name}: `, ...source(x.pose), { end: 1 }, " ");
      if (x.face) p.push(`${x.name}'s face shows `, { r: x.face }, { end: 1 }, " ");
    }
    if (st.setting && st.setting !== TYPE) p.push(...source(st.setting, true), { end: 1 }, " ");
    if (st.light === "parts") p.push(...LIGHT_PARTS, { end: 1 });
    else if (st.light && st.light !== TYPE) p.push(...source(st.light, true), { end: 1 });
    return p;
  }

  /* A dropdown that also takes "Another list…" and "Type it…". */
  function choose(label, tip, value, items, on, more) {
    const s = el("select", {});
    const known = items.some(i => i[0] === value);
    for (const [v, t, dis] of items) s.append(el("option", { value: v, disabled: !!dis }, t));
    if (!known && value) s.append(el("option", { value }, value.startsWith(TYPE) ? "Typed" : CS.friendly(value)));
    if (more && more.pick) s.append(el("option", { value: PICK }, "Another list…"));
    if (more && more.type) s.append(el("option", { value: WRITE }, "Type it…"));
    s.value = value;
    s.onchange = async () => {
      if (s.value === PICK) { const got = await more.pick(); if (got) on(got); else s.value = value; }
      else on(s.value === WRITE ? TYPE : s.value);
    };
    const box = el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), s);
    if (value && value.startsWith(TYPE)) {
      const t = el("textarea", { rows: 2, placeholder: "Your own words" }, value.slice(1));
      t.onchange = () => on(TYPE + t.value.trim());
      box.append(t);
    }
    return box;
  }
  const fromAddon = async (id, title) => {
    if (!CS.addons) CS.addons = await CS.api.addons();
    const ad = CS.addons.find(a => a.id === id);
    return CS.C.chooseFromGroups(title, ad.groups.map(g => ({ g: CS.folderName(g.g), items: g.items })));
  };
  async function pickPlace() {
    const empty = (await CS.C.loadSubjects("cities")).map(g => ({ g: "Cities: " + CS.folderName(g.g), items: g.items.filter(s => CS.adult || !s.a).map(s => ((s.v || []).find(v => v[0] === "empty") || [0, s.id])[1]) }));
    if (!CS.addons) CS.addons = await CS.api.addons();
    const ad = CS.addons.find(a => a.id === "setting");
    return CS.C.chooseFromGroups("The setting", [...ad.groups.map(g => ({ g: CS.folderName(g.g), items: g.items })), ...empty]);
  }
  async function pickClothes() {
    const groups = (await CS.C.loadSubjects("clothing")).map(g => ({ g: CS.folderName(g.g), items: g.items.filter(s => (CS.adult || !s.a) && !/_person_prompt$/.test(s.id)).map(s => s.id) })).filter(g => g.items.length);
    return CS.C.chooseFromGroups("What this person wears", groups);
  }

  CS.builders.scene = {
    title: "Build a scene", icon: "🎬", menu: "person", crumb: "Camera, people, poses, setting, light",
    blurb: "One picture in the order a prompt is best written: camera, each person and their place, poses, setting, light last.",
    async render(box, onChange) {
      await CS.P.ensure();
      if (!decades.length) decades = Object.values(await CS.api.browse("people")).flat().filter(n => /^culture_tr\d{4}_hair_[fm]$/.test(n));
      for (const p of st.people) if (!p.name) await newName(p);
      const again = async () => { await CS.builders.scene.render(box, onChange); onChange(); };
      const set = (o, k) => v => { o[k] = v; again(); };
      const step = (n, title, ...kids) => el("div", { class: "opts grp step" }, title ? el("div", { class: "gnum" }, `${n}. ${title}`) : null, ...kids);
      const out = [];
      const angle = el("input", { type: "checkbox" }); angle.checked = st.angle; angle.onchange = () => set(st, "angle")(angle.checked);
      out.push(step(1, "Camera",
        choose("Shot", "How much of the scene the picture shows. Any: all of the release's shots. A close-up has no room for more than one or two people.", st.shot, [["", "Any"], ...SHOTS.map(([v, t]) => [v, t])], set(st, "shot")),
        el("div", { class: "opt" }, el("label", {}, "Camera height"), el("label", { class: "small" }, angle, " Say the camera's height and angle"))));

      const chars = CS.characters.list();
      st.people.forEach((p, i) => {
        const name = el("input", { type: "text", value: p.name, maxlength: "40", style: "width:120px" });
        name.onchange = () => {
          const v = name.value.trim();
          if (!v) { name.value = p.name; return; }
          if (st.people.some(x => x !== p && x.name.toLowerCase() === v.toLowerCase())) { CS.toast("Each person needs a name of their own."); name.value = p.name; return; }
          set(p, "name")(v);
        };
        const dice = el("button", { class: "ghost small", title: "Another name from the release's names", onclick: async () => { await newName(p); again(); } }, "🎲");
        const items = [...CS.P.KINDS.filter(([k]) => CS.P.hasKind(k) && (CS.P.maker(k, ["named", "short"], null) || CS.P.agesWith(k, ["named", "short"]).length)).map(([k, t]) => ["kind:" + k, t]),
          ...chars.map(c => ["char:" + c.name, "🎴 " + c.name]), ["text", "Describe them yourself…"]];
        const row = step(i ? "" : 2, i ? "" : "People",
          el("div", { class: "opt" }, el("label", {}, "Name", CS.tip("Each part about this person opens with the name. Give each one a different name, and one that isn't also a colour, flower or bird.")), el("div", { class: "row" }, name, dice)),
          choose("Who", "A kind of person from the release, one of your saved characters (🎴), or your own description.", p.src === "maker" ? "kind:" + p.kind : p.src, items,
            v => { if (v.startsWith("kind:")) { p.src = "maker"; p.kind = v.slice(5); p.age = ""; } else p.src = v; again(); }));
        if (p.src === "text") {
          const t = el("textarea", { rows: 2, placeholder: "a tall woman of about 60, with short grey hair, in a green raincoat" }, p.text || "");
          t.onchange = () => set(p, "text")(t.value);
          row.append(el("div", { class: "opt", style: "flex:1 1 260px" }, el("label", {}, "Description"), t));
        } else if (p.src === "maker") {
          row.append(choose("Age band", "Only the bands the release has for this person.", p.age, [["", "Any age"], ...CS.P.agesWith(p.kind, makerOpts(p)).map(a => [a, a.replace("-", "–") + " years"])], set(p, "age")));
          row.append(choose("Wears", "Clothes described with the person, the fashion of a decade (with its hair, where the release has it), any clothing list, your own words, or nothing.", p.wear,
            [["scene", "An outfit from the release"], ["", "Say nothing"], ...["1850", "1860", "1870", "1880", "1890", "1900", "1910", "1920", "1930", "1940", "1950", "1960", "1970", "1980", "1990", "2000", "2010", "2020"].map(d => [d, `Fashion of the ${d}s`])],
            v => { p.wear = v; if (p.age && !CS.P.agesWith(p.kind, makerOpts(p)).includes(p.age)) p.age = ""; again(); }, { pick: pickClothes, type: true }));
        }
        const place = el("input", { type: "text", value: p.place, list: "scenePlaces", placeholder: "Where in the picture" });
        place.onchange = () => set(p, "place")(place.value.trim());
        row.append(el("div", { class: "opt" }, el("label", {}, "Place in the picture", CS.tip("Opens this person's sentence. Pick one or type your own. Left and right are always the frame's.")), place));
        if (st.people.length > 1) row.append(el("button", { class: "ghost small", title: "Take this person out", onclick: () => { st.people.splice(i, 1); again(); } }, "✕"));
        out.push(row);
      });
      out.push(el("datalist", { id: "scenePlaces" }, ...PLACES.map(x => el("option", { value: x }))));
      if (st.people.length < 6) out.push(el("button", { class: "ghost small", onclick: () => { st.people.push(someone("", st.people.length % 2 ? "man" : "woman", PLACES.find(x => !st.people.some(p => p.place === x)) || "")); again(); } }, "+ Another person"));

      st.people.forEach((p, i) => {
        const row = step(3, i ? "" : "Poses", el("div", { class: "opt who" }, el("label", {}, "Person"), el("b", {}, p.name)),
          choose("Facing", "Which way the body and face are turned. Without it, most models turn everyone toward the camera.", p.facing, FACING, set(p, "facing")),
          choose("Pose or action", "From the release's poses and actions, or your own words.", p.pose, POSES, set(p, "pose"), { pick: () => fromAddon("action", "Pose or action"), type: true }),
          choose("Face", "The expression.", p.face, FACE, set(p, "face")));
        out.push(row);
      });
      out.push(step(4, "Setting", choose("Where", "The place, after the people. Another list… has every setting, sky and weather list, and the places of the cities.", st.setting, SETTINGS, set(st, "setting"), { pick: pickPlace, type: true })));
      out.push(step(5, "Light", choose("Light", "Always the last thing in the prompt.", st.light, LIGHTS, set(st, "light"), { pick: () => fromAddon("camera", "Light"), type: true })));
      box.innerHTML = "";
      box.append(...out, el("div", { class: "muted small", style: "margin-top:6px" }, "In Detailed mode, every part can be opened, picked, locked or rolled again. Save a person built in “Build a person” as a character to use them here."));
    },
    listName() { const p = line(); return CS.virtualList("@scene:" + JSON.stringify(p), "Scene", [{ p, c: 1, a: st.people.some(x => x.src.startsWith("char:") && (CS.characters.get(x.src.slice(5)) || {}).a) }]); },
    ctxOpts: () => {
      const want = SHOTS.find(s => s[0] === st.shot);
      return { filter: (list, l) => !(want && list === "cam_shot") || want[2].test(CS.lineText(l.p)) };
    },
    state: () => JSON.parse(JSON.stringify(st)),
    setState: s => { st = s && s.people ? JSON.parse(JSON.stringify(s)) : START(); },
  };
})(window.CS);
