/* Drop and Create: the place, mascot and injury builders.
   Each one is a small form over the release's own lists: it chooses which list to start from, which of its
   lines may be rolled (filter) and which level of a part is used (swap). The app adds no words of its own.

   CS.builders[kind] = { title, blurb, menu, crumb, render(box, onChange), listName(), ctxOpts(), state(), setState(s) }
   In wildcard form, the rolled line is kept wherever these choices narrow a list (narrowed, in create.js). */
(function (CS) {
  const { el } = CS;
  const B = CS.builders = {};
  /* These need lists that came with v6.0; with older lists they aren't offered (a bar offers the new lists). */
  const SINCE_6 = ["place", "mascot", "injury", "group4"];
  CS.canBuild = kind => { const m = /^v(\d+)/.exec(CS.meta.release || ""); return !m || +m[1] >= 6 || !SINCE_6.includes(kind); };
  const refsOf = line => CS.R.refsIn(line.p);

  /* A labelled dropdown. items: [[value, text, disabled]] */
  function pick(label, tip, value, items, on) {
    const s = el("select", {});
    for (const [v, t, dis] of items) s.append(el("option", { value: v, disabled: !!dis }, t));
    s.value = value;
    if (s.selectedIndex < 0) s.selectedIndex = 0;
    s.onchange = () => on(s.value);
    return el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), s);
  }
  function seg(label, tip, value, items, on) {
    const sg = el("div", { class: "seg" });
    for (const [v, t, dis] of items) {
      const b = el("button", { class: v === value ? "on" : "", disabled: !!dis && v !== value }, t);
      b.onclick = () => on(v);
      sg.append(b);
    }
    return el("div", { class: "opt" }, el("label", {}, label, CS.tip(tip)), sg);
  }
  const note = (...parts) => el("div", { class: "muted small", style: "margin-top:6px" }, ...parts);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const words = s => cap(s.replace(/_/g, " "));

  /* A list made in the app: one line per entry, each equally likely. */
  function virtual(name, label, lines) {
    if (!CS.api.cached(name)) CS.api.register(name, { virtual: true, label, u: lines.length, n: lines.length, lines });
    return name;
  }
  CS.virtualList = virtual;

  /* ---------------- place and time ---------------- */
  (function () {
    const SETS = [["cities", "Cities & real places"], ["history", "People's history"], ["wrestling", "Wrestling"], ["party", "Mascots, crawls & memes"]];
    const WHERE = { cities: "City", history: "Movement or generation", wrestling: "Style", party: "Kind" };
    const KINDS = [["place", "Places"], ["house", "Houses"], ["fest", "Celebrations"], ["life", "Street life"], ["people", "People"]];
    const BLANK = { set: "cities", where: "", era: "", kd: "", id: "", view: "" };
    let st = Object.assign({}, BLANK), sets = {};

    async function ensure() {
      if (sets[st.set]) return;
      const out = [];
      for (const g of await CS.api.subjects(st.set)) for (const s of g.items) out.push(Object.assign({ where: s.w || CS.folderName(g.g) }, s));
      sets[st.set] = out;
    }
    const fits = (s, q) => (CS.adult || !s.a) && (!q.where || s.where === q.where) && (!q.era || (s.e && s.e[1] === q.era)) &&
      (!q.kd || s.kd === q.kd) && (!q.id || s.id === q.id) && (!q.view || !s.v || s.v.some(v => v[0] === q.view));
    const found = q => (sets[st.set] || []).filter(s => fits(s, Object.assign({}, st, q)));
    const listOf = s => { const v = st.view && s.v && s.v.find(x => x[0] === st.view); return v ? v[1] : s.id; };
    function repair() {
      for (const k of ["id", "view", "kd", "era", "where"]) { if (found({}).length) return; st[k] = ""; }
    }
    const uniq = (rows, key) => { const m = new Map(); for (const s of rows) { const k = key(s); if (k != null) m.set(k[0], k); } return [...m.values()]; };

    B.place = {
      title: "Build a place and time", icon: "🗺️", menu: "cities", crumb: "Cities, history, wrestling and crawls › by place and era",
      blurb: "Pick a city and an era, or leave either on Any; then one place, or any that fits.",
      async render(box, onChange) {
        await ensure(); repair();
        const redo = fn => async v => { fn(v); await ensure(); repair(); await B.place.render(box, onChange); onChange(); };
        const row = el("div", { class: "opts" });
        row.append(pick("From", "Which part of the release to look in. All four sort their scenes by place or kind, and by era.", st.set, SETS, redo(v => { st = Object.assign({}, BLANK, { set: v }); })));
        const all = found({ where: "", era: "", kd: "", id: "", view: "" });
        const wheres = uniq(all, s => [s.where]).map(x => x[0]).sort((a, b) => a.localeCompare(b));
        row.append(pick(WHERE[st.set], "Any, or one. Greyed out: nothing there with the other choices.", st.where,
          [["", "Any"], ...wheres.map(w => [w, w, !found({ where: w, id: "" }).length])], redo(v => { st.where = v; st.id = ""; })));
        const eras = uniq(all, s => s.e ? [s.e[1], s.e[0]] : null).sort((a, b) => a[1] - b[1]);
        row.append(pick("Era", "Read from the scene's own dates. Greyed out: nothing from then with the other choices.", st.era,
          [["", "Any"], ...eras.map(([t]) => [t, t, !found({ era: t, id: "" }).length])], redo(v => { st.era = v; st.id = ""; })));
        if (st.set === "cities") row.append(pick("What", "Places, houses, the city's celebrations, scenes of its street life, or its people.", st.kd,
          [["", "Any"], ...KINDS.map(([v, t]) => [v, t, !found({ kd: v, id: "" }).length])], redo(v => { st.kd = v; st.id = ""; })));
        const here = found({ id: "" }).sort((a, b) => a.l.localeCompare(b.l));
        row.append(pick("Scene", "One scene, or any that fits the choices beside it.", st.id,
          [["", `Any of these ${here.length}`], ...here.slice(0, 600).map(s => [s.id, st.where && st.era ? s.l : `${s.l} (${[st.where ? "" : s.where, st.era || !s.e ? "" : s.e[1]].filter(Boolean).join(", ")})`])],
          redo(v => { st.id = v; })));
        const views = CS.viewsIn(found({ view: "" }));
        if (views.length > 1) row.append(pick("Show", "The same scene in different shots. As it comes: the scene's own first version.", st.view,
          [["", "As it comes"], ...views.map(v => [v, CS.viewName(v, views)])], redo(v => { st.view = v; })));
        box.innerHTML = "";
        box.append(row, note(st.id ? "One scene; its parts still roll." : `Each roll picks one of ${found({}).length.toLocaleString()} scenes, each equally likely.`));
      },
      listName() {
        const rows = found({});
        if (rows.length === 1) return listOf(rows[0]);
        return virtual("@place:" + [st.set, st.where, st.era, st.kd, st.view, CS.adult ? 1 : 0].join("|"), "Place and time",
          rows.map(s => ({ p: [{ r: listOf(s) }], c: 1, a: !!s.a })));
      },
      ctxOpts: () => ({}),
      state: () => Object.assign({}, st),
      setState: s => { st = Object.assign({}, BLANK, s || {}); },
    };
  })();

  /* ---------------- mascot and costume ---------------- */
  (function () {
    const KIND = { bighead: "Big head", wholeskin: "Whole suit", giant: "Giant", helmet: "Helmet", facemask: "Face mask", headdress: "Headdress", cape: "Cape", backpiece: "Back piece",
      carried: "Carried figure", riding: "Ridden", stilts: "On stilts", inflatable: "Inflatable", twoperson: "Two people inside", onskin: "Painted on skin", notworn: "Not worn" };
    const BUILD = new RegExp("^rtb_style_(.+)_(" + Object.keys(KIND).join("|") + ")_build$");
    const WHAT = [["", "What fits the era"], ["animal", "Any animal"], ["food", "Any food"], ["object", "Any object"], ["plant", "Any plant"], ["vehicle", "Any vehicle"], ["building", "Any building"], ["instrument", "Any instrument"]];
    // The part of a line that says what the mascot is; "What" puts another list in its place.
    const SUBJECT = /^rtb_(?:masc|trad)_.+_(?:character|animals|bareanimals|spangled|plumed|beasts?|people|mounts|giants|maskfaces|masked|hooded|straw|strawcape|folded|winged|lanternparade|apes|shaggy|alebrijes|others|buttoned|zentai|mummers|green|leafcape|tourney|horses|wildfolk|fools)$|^rtb_subj_any$/;
    const LEVELS = { skill: ["Workmanship", ["Clumsy", "Rough", "Fair", "Good", "Superb"]], cost: ["Budget", ["Next to nothing", "Small", "Medium", "Large", "Lavish"]], cond: ["Condition", ["Falling apart", "Worn", "Used", "Good", "Like new"]] };
    const BLANK = { out: "costume", era: "masc:today", style: "", kind: "", what: "", skill: "", cost: "", cond: "" };
    let st = Object.assign({}, BLANK), rated = null, scenes = null, options = [];

    const eraText = t => t.split("_").reduce((a, w) => { const f = /^f(\d+)$/.exec(w); a.push(f ? "around " + f[1] : w); return a; }, []).join(" ")
      .replace(/(\d{4}) (\d{4})/, "$1 to $2").replace(/(\d0s) (\d+s)/, "$1 and $2");
    const root = () => st.out === "scene" ? `rtb_mix_${st.era.split(":")[1]}_costume_prompt` : `rtb_${st.era.split(":")[0]}_${st.era.split(":")[1]}_${st.era.startsWith("masc") ? "mascot" : "figure"}_rated`;

    async function ensure() {
      if (!rated) {
        const part = (await CS.api.browse("clothing"))["clothing/mascot_builder"] || [];
        rated = part.map(n => /^rtb_(masc|trad)_(.+)_(?:mascot|figure)_rated$/.exec(n)).filter(Boolean).map(m => m[1] + ":" + m[2]);
        scenes = [];
        for (const names of Object.values(await CS.api.browse("raise_the_bar"))) for (const n of names) {
          const m = /^rtb_mix_(.+)_costume_prompt$/.exec(n); if (m) scenes.push("masc:" + m[1]);
        }
      }
      const eras = st.out === "scene" ? scenes : rated;
      if (!eras.includes(st.era)) st.era = eras.includes("masc:today") ? "masc:today" : eras[0];
      await CS.api.need([root()]);
      const top = CS.api.cached(root());
      const worn = [...new Set(top.lines.flatMap(l => refsOf(l).filter(r => r.startsWith("rtb_mix_worn_"))))];
      if (worn.length) await CS.api.need(worn);
      options = [];
      for (const d of [top, ...worn.map(n => CS.api.cached(n))]) for (const l of d.lines) {
        const m = refsOf(l).map(r => BUILD.exec(r)).find(Boolean);
        if (m) options.push([m[1], m[2]]);
      }
      if (st.style && !options.some(o => o[0] === st.style)) st.style = "";
      if (st.kind && !options.some(o => o[1] === st.kind && (!st.style || o[0] === st.style))) st.kind = "";
    }
    const lineOk = line => {
      const m = refsOf(line).map(r => BUILD.exec(r)).find(Boolean);
      return !m || ((!st.style || m[1] === st.style) && (!st.kind || m[2] === st.kind));
    };

    B.mascot = {
      title: "Build a mascot or costume", icon: "🎭", menu: "party", crumb: "Mascots › every costume style",
      blurb: "What it is, how it's made and worn, then workmanship, budget and condition from 1 to 5.",
      async render(box, onChange) {
        await ensure();
        const redo = k => async v => { st[k] = v; await B.mascot.render(box, onChange); onChange(); };
        const row = el("div", { class: "opts" });
        row.append(seg("Output", "The costume: only the mascot or figure. In a picture: a whole scene, with the wearer hidden inside; the 1 to 5 levels aren't part of those scenes.", st.out,
          [["costume", "The costume"], ["scene", "In a picture"]], redo("out")));
        const eras = st.out === "scene" ? scenes : rated;
        const label = e => (e.startsWith("trad") ? "Folk tradition, " : "Mascot, ") + eraText(e.split(":")[1]);
        row.append(pick("Era and place", "Mascots, or the costumed figures of folk traditions, in the eras and places the release has.", st.era, eras.map(e => [e, label(e)]).sort((a, b) => a[1].localeCompare(b[1])), redo("era")));
        row.append(pick("What it is", "What fits the era: the release's own characters for that time. Or any animal, food, object and so on, from the lists of everything as a costume.", st.what, WHAT, redo("what")));
        const styles = [...new Set(options.map(o => o[0]))].sort();
        row.append(pick("Made of", "How it is made. Only the ways known in that era are offered.", st.style, [["", "Any"], ...styles.map(s => [s, words(s), !!st.kind && !options.some(o => o[0] === s && o[1] === st.kind)])], redo("style")));
        const kinds = [...new Set(options.map(o => o[1]))].sort();
        row.append(pick("Worn as", "How the wearer carries it. Greyed out: not made that way.", st.kind, [["", "Any"], ...kinds.map(k => [k, KIND[k], !!st.style && !options.some(o => o[1] === k && o[0] === st.style)])], redo("kind")));
        if (st.out === "costume") for (const [k, [name, steps]] of Object.entries(LEVELS))
          row.append(pick(name, `The release's five levels, 1 (${steps[0].toLowerCase()}) to 5 (${steps[4].toLowerCase()}).`, st[k], [["", "Any"], ...steps.map((t, i) => [String(i + 1), `${i + 1} · ${t}`])], redo(k)));
        box.innerHTML = "";
        box.append(row, note("Uses ", el("code", {}, root()), ". In Detailed mode, open it to pick any part."));
      },
      listName: root,
      ctxOpts: () => ({
        filter: (list, line) => {
          const inner = refsOf(line).find(r => r.startsWith("rtb_mix_worn_"));
          if (inner && list === root()) { const d = CS.api.cached(inner); return !d || d.lines.some(lineOk); }
          return lineOk(line);
        },
        swap: ref => {
          const level = /^rtb_style_.+_(cond|cost|skill)$/.exec(ref);
          if (level) return st.out === "costume" && st[level[1]] ? ref + "_" + st[level[1]] : null;
          return st.what && SUBJECT.test(ref) ? "rtb_subj_" + st.what : null;
        },
      }),
      state: () => Object.assign({}, st),
      setState: s => { st = Object.assign({}, BLANK, s || {}); },
    };
  })();

  /* ---------------- injury ---------------- */
  (function () {
    const STAGES = [["", "Any"], ["hour1", "First hour"], ["day1", "Day 1"], ["day3", "Day 3"], ["week1", "Week 1"], ["week2", "Week 2"], ["week6", "Week 6"], ["months", "Months later"]];
    const CARE = [["", "Either"], ["treated", "Treated"], ["untreated", "Untreated"]];
    const SKIN = [["", "Any"], ["lighter", "Lighter"], ["medium", "Medium"], ["darker", "Darker"]];
    // Marks of self-harm and strangling are offered only while "I'm 19+" is on.
    const SENSITIVE = /self_harm|ligature|petechiae|hanging|strang|smother|suicid/;
    const BLANK = { by: "injury", inj: "", cause: "", stage: "", care: "", skin: "" };
    let st = Object.assign({}, BLANK), injuries = null, causes = null, all = null;

    async function ensure() {
      if (injuries) return;
      const names = (await CS.api.browse("people"))["people/features/injuries"] || [];
      all = new Set(names);
      injuries = names.map(n => /^inj_(.+)_name$/.exec(n)).filter(m => m && all.has(`inj_${m[1]}_course`)).map(m => m[1]).sort();
      causes = names.filter(n => /^inj_cause_/.test(n)).map(n => n.slice(10)).sort();
    }
    const shown = list => list.filter(n => CS.adult || !SENSITIVE.test(n));
    /* "an abrasion … on the right knee" + "from a trip …" + "; " + the wound and its stage: the order the
       release's own cause lists use. A few injuries have no cause list, so theirs is left out. */
    const line = n => ({ p: [{ r: `inj_${n}_name` }, ...(all.has(`inj_${n}_cause`) ? [" ", { r: `inj_${n}_cause` }] : []), "; ", { r: `inj_${n}_course` }], c: 1, a: SENSITIVE.test(n) });
    const anyList = () => virtual("@inj:any", "Injury", injuries.map(line));

    B.injury = {
      title: "Build an injury", icon: "🩹", menu: "person", crumb: "People › injuries (PG-13)",
      blurb: "The injury or its cause, how long ago, treated or not, and the skin it shows on.",
      ensure, async anyList() { await ensure(); return anyList(); },
      async render(box, onChange) {
        await ensure();
        if (!CS.adult) for (const k of ["inj", "cause"]) if (SENSITIVE.test(st[k])) st[k] = "";
        const redo = k => async v => { st[k] = v; await B.injury.render(box, onChange); onChange(); };
        const row = el("div", { class: "opts" });
        row.append(seg("Start from", "The injury itself, or what caused it (the release then picks an injury that cause gives).", st.by, [["injury", "The injury"], ["cause", "The cause"]], redo("by")));
        if (st.by === "injury") row.append(pick("Injury", "102 injuries, each with its own causes, wound and healing.", st.inj, [["", "Any"], ...shown(injuries).map(n => [n, words(n)])], redo("inj")));
        else row.append(pick("Cause", "What happened.", st.cause, shown(causes).map(n => [n, words(n)]), redo("cause")));
        row.append(pick("How long ago", "Seven stages, from the first hour to months later. A few injuries don't have the last ones.", st.stage, STAGES, redo("stage")));
        row.append(seg("Care", "Treated: cleaned, stitched, dressed or set, as that injury would be.", st.care, CARE, redo("care")));
        row.append(seg("Skin", "Bruises, redness and scars look different on lighter, medium and darker skin.", st.skin, SKIN, redo("skin")));
        box.innerHTML = "";
        box.append(row, note("The release calls these lists far from perfect, but a good start. Open wounds are in Medical Graphic, shown only while “I'm 19+” is on."));
      },
      listName() {
        if (st.by === "cause") return "inj_cause_" + (st.cause || shown(causes)[0]);
        return st.inj ? virtual("@inj:" + st.inj, "Injury", [line(st.inj)]) : anyList();
      },
      ctxOpts: () => ({
        filter: (list, ln) => {
          if (!/^inj_/.test(list)) return true;
          const refs = refsOf(ln).filter(r => /^inj_/.test(r));
          if (!CS.adult && refs.some(r => SENSITIVE.test(r))) return false;
          return refs.every(r => {
            const care = /_(treated|untreated)(?:_(lighter|medium|darker))?$/.exec(r);
            if (care && st.care && care[1] !== st.care) return false;
            if (care && care[2] && st.skin && care[2] !== st.skin) return false;
            const stage = /_(hour1|day1|day3|week1|week2|week6|months)_(?:un)?treated/.exec(r);
            return !(stage && st.stage && stage[1] !== st.stage);
          });
        },
      }),
      state: () => Object.assign({}, st),
      setState: s => { st = Object.assign({}, BLANK, s || {}); },
    };
  })();

  /* ---------------- views ("Show") ---------------- */
  const LEVEL = /^l([1-6])$/;
  CS.viewName = function (v, among) {
    if (v === "desc") return "Description";
    if (v === "main") return among && among.includes("empty") ? "With people" : "Full scene";
    const level = LEVEL.exec(v);
    if (level) return "Level " + level[1];
    return ((CS.meta.views || []).find(x => x[0] === v) || [v, words(v)])[1];
  };
  CS.viewsIn = function (rows) {
    const have = new Set(rows.flatMap(s => (s.v || []).map(v => v[0])));
    const order = ["main", ...(CS.meta.views || []).map(v => v[0]), "l1", "l2", "l3", "l4", "l5", "l6"];
    return order.filter(v => have.has(v));
  };
})(window.CS);
