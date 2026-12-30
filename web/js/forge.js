/* Drop and Create inside Forge / reForge / A1111: puts prompts where you chose.
   The app's page is served by Forge itself (same address), so it fills Forge's boxes directly.
   Targets: txt2img / img2img prompt box, or the "List of prompt inputs" box of the
   "Prompts from file or textbox" script (added at the beginning or end; existing lines are kept). */
(function (CS) {
  const PFF_TITLE = "Prompts from file or textbox";
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const P = () => window.parent;
  const app = () => { const p = P(); return typeof p.gradioApp === "function" ? p.gradioApp() : p.document; };
  // Gradio's option rows start with a "✓" mark; ignore it.
  const plain = t => (t || "").replace(/^[\s✓✔]+/, "").trim();
  const same = (t, title) => plain(t).toLowerCase() === title.toLowerCase();

  function setText(ta, value) {
    const p = P();
    ta.value = value;
    if (typeof p.updateInput === "function") p.updateInput(ta);
    else ta.dispatchEvent(new p.Event("input", { bubbles: true }));
  }

  function combine(old, add, where, sep) {
    old = (old || "").replace(/\s+$/, "");
    if (where === "replace" || !old.trim()) return add;
    return where === "start" ? add + sep + old.replace(/^\s+/, "") : old + sep + add;
  }

  function pffTextarea(tab) {
    const r = app();
    let ta = r.querySelector(`#script_${tab}_prompts_from_file_or_textbox_prompt_txt textarea`);
    if (ta) return ta;
    const cont = r.querySelector(`#${tab}_script_container`) || r;
    for (const lab of cont.querySelectorAll("label, span")) {
      if (lab.textContent.trim() === "List of prompt inputs") {
        const box = lab.closest(".block, .gradio-textbox, div");
        ta = box && box.querySelector("textarea");
        if (ta) return ta;
      }
    }
    return null;
  }

  function scriptInput(tab) {
    const cont = app().querySelector(`#${tab}_script_container`);
    if (!cont) return null;
    return cont.querySelector("#script_list input") || cont.querySelector("#script_list select");
  }

  /* Pick a script in the Script dropdown, the way a click would. */
  async function selectScript(tab, title) {
    const p = P(), inp = scriptInput(tab);
    if (!inp) return false;
    if (same(inp.value, title)) return true;
    if (inp.tagName === "SELECT") {
      const opt = [...inp.options].find(o => same(o.textContent, title));
      if (!opt) return false;
      inp.value = opt.value; inp.dispatchEvent(new p.Event("change", { bubbles: true }));
      return true;
    }
    inp.focus();
    inp.dispatchEvent(new p.MouseEvent("mousedown", { bubbles: true }));
    inp.click();
    await sleep(200);
    const wrap = inp.closest("#script_list") || inp.parentElement;
    let items = [...(wrap ? wrap.querySelectorAll("li, [role=option]") : [])];
    if (!items.length) items = [...app().querySelectorAll("ul.options li, [role=option]")];
    const li = items.find(x => same(x.textContent, title));
    if (!li) { inp.blur(); return false; }
    li.dispatchEvent(new p.MouseEvent("mousedown", { bubbles: true }));
    li.click();
    await sleep(300);
    inp.blur();
    return same(inp.value, title);
  }

  function goTo(tab) {
    const p = P();
    if (tab === "txt2img" && typeof p.switch_to_txt2img === "function") return p.switch_to_txt2img();
    if (tab === "img2img" && typeof p.switch_to_img2img === "function") return p.switch_to_img2img();
    const btn = [...app().querySelectorAll("#tabs > .tab-nav button, #tabs button")].find(b => b.textContent.trim() === tab);
    if (btn) btn.click();
  }

  // The main tab bar comes first in the page, before any tab bars inside tabs.
  const currentTab = () => [...app().querySelectorAll("#tabs button")].find(b => b.classList.contains("selected"));

  /* Gradio only opens a dropdown on a tab that is showing: show it while picking, then come back (unless stay). */
  async function chooseScript(tab, title, stay) {
    if (await selectScript(tab, title)) return true;
    const back = (currentTab() || {}).textContent;  // Gradio redraws the tab buttons, so keep the name
    goTo(tab); await sleep(400);
    const picked = await selectScript(tab, title);
    if (!stay && back) { goTo(back.trim()); await sleep(100); }
    return picked;
  }
  const scriptNow = tab => {
    const i = scriptInput(tab);
    return i ? plain(i.tagName === "SELECT" ? (i.selectedOptions[0] || {}).textContent : i.value) : "";
  };
  CS.forgeScript = { choose: chooseScript, now: scriptNow };

  async function handle(d) {
    const pff = d.target.endsWith("_pff");
    const tab = d.target.replace("_pff", "");
    if (!pff) {
      const ta = app().querySelector(`#${tab}_prompt textarea`);
      if (!ta) return { ok: false, msg: `Couldn't find the ${tab} prompt box.` };
      setText(ta, combine(ta.value, String(d.text || ""), d.where, " "));
      if (d.go) goTo(tab);
      return { ok: true, msg: `Sent to the ${tab} prompt.` };
    }
    const picked = await chooseScript(tab, PFF_TITLE, d.go);
    await sleep(150);
    const ta = pffTextarea(tab);
    if (!ta) return { ok: false, msg: `Couldn't find "List of prompt inputs" in ${tab}. Choose "${PFF_TITLE}" under Script, then send again.` };
    const lines = (d.lines && d.lines.length ? d.lines : [String(d.text || "")]).map(s => s.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
    setText(ta, combine(ta.value, lines.join("\n"), d.where === "start" ? "start" : "end", "\n"));
    if (d.go) goTo(tab);
    const n = `${lines.length} line${lines.length === 1 ? "" : "s"}`;
    return { ok: true, msg: picked ? `Added ${n} to ${PFF_TITLE} (${tab}).` : `Added ${n}. Choose "${PFF_TITLE}" under Script in ${tab} to use them.` };
  }

  /* Returns {ok, msg} and shows it. */
  CS.forgeSend = async function (text, target, where, lines, go) {
    let res;
    try {
      void P().document; // throws if Forge's page isn't reachable from here
      res = await handle({ text, target, where, lines, go: !!go });
    } catch (err) { res = { ok: false, msg: "Couldn't reach Forge's page: " + err.message }; }
    CS.toast(res.msg, res.ok ? 3000 : 6000);
    return res;
  };
})(window.CS);

/* Make pictures: a queue that presses Generate in txt2img, one prompt after another. Forge makes the pictures
   with the model, sampler and settings that are set there; only the prompt, and the seed and size if you ask
   for that, are changed. A script chosen there (it would make its own pictures instead) is set to None
   meanwhile. All of it is put back at the end. Forge saves the pictures as it always does. */
(function (CS) {
  const { el, $ } = CS;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const P = () => window.parent;
  const app = () => { const p = P(); return typeof p.gradioApp === "function" ? p.gradioApp() : p.document; };
  const field = id => app().querySelector(`#txt2img_${id} textarea, #txt2img_${id} input[type=number], #txt2img_${id} input`);
  const busy = () => { const b = app().querySelector("#txt2img_interrupt"), c = app().querySelector("#txt2img_interrupting"); return [b, c].some(x => x && x.style.display === "block"); };
  /* The gallery's pictures, once each. Forge can put an unsaved copy (tmp….png, a grid of one) beside the saved
     picture, and shows live previews there too: when saved ones are there, only those count. */
  const pictures = () => {
    const all = [...new Set([...app().querySelectorAll("#txt2img_gallery img")].filter(i => !i.closest(".livePreview")).map(i => i.src))];
    const saved = all.filter(src => !/\/tmp[^/]*\.\w+(\?.*)?$/.test(src));
    return saved.length ? saved : all;
  };
  function put(id, value) {
    const f = field(id), p = P();
    if (!f) return;
    // Set it the way typing would, so Gradio notices even when the box is controlled by its own script.
    const proto = f.tagName === "TEXTAREA" ? p.HTMLTextAreaElement.prototype : p.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(f, String(value));
    f.dispatchEvent(new p.Event("input", { bubbles: true })); f.dispatchEvent(new p.Event("change", { bubbles: true }));
  }
  let jobs = [], running = false, stop = false, small = false;   // { text, seed, w, h, state, pics }

  function draw() {
    const box = $("#queueBox");
    box.classList.toggle("hidden", !jobs.length);
    if (!jobs.length) return;
    const done = jobs.filter(j => j.state === "done").length, left = jobs.filter(j => j.state === "waiting").length;
    box.classList.toggle("small", small);
    box.innerHTML = "";
    box.append(el("div", { class: "qhead" }, el("b", {}, "Pictures"), el("span", { class: "muted small" }, running ? `${done} of ${jobs.length} done` : `${done} made`), el("span", { class: "spacer" }),
      running ? el("button", { class: "small", disabled: stop, title: "Finishes the picture being made, then stops", onclick: () => { stop = true; draw(); } }, stop ? "Stopping…" : "Stop") : null,
      !running && left ? el("button", { class: "small", onclick: run }, `Go on (${left})`) : null,
      el("button", { class: "small", title: small ? "Show the pictures" : "Make this box small", onclick: () => { small = !small; draw(); } }, small ? "▴" : "▾"),
      running ? null : el("button", { class: "small", title: "Clear this list (the pictures stay in Forge's output folder)", onclick: () => { jobs = []; keep(); draw(); } }, "✕")));
    if (small) return;
    box.append(el("div", { class: "qlist" }, ...[...jobs].reverse().map(j => el("div", { class: "qjob " + j.state },
      ...(j.pics && j.pics.length ? j.pics.map(src => el("a", { href: src, target: "_blank", rel: "noopener", title: j.text }, el("img", { src, loading: "lazy", alt: "" }))) : [el("div", { class: "qwait" }, { waiting: "Waiting", working: "Making it…", failed: "No picture" }[j.state] || "")]),
      el("div", { class: "qt muted small", title: j.text }, j.text), el("div", { class: "la" }, el("button", { class: "small", onclick: () => CS.copy(j.text) }, "Copy"), j.seed != null && j.seed !== -1 ? el("span", { class: "muted small" }, "seed " + j.seed) : null)))));
  }
  const keep = () => CS.store.set("pictures", jobs.filter(j => j.state === "done").slice(-60));

  async function run() {
    if (running) return;
    running = true; stop = false; draw();
    const ids = ["prompt", "seed", "width", "height"], before = {};
    ids.forEach(k => { const f = field(k); if (f) before[k] = f.value; });
    const script = CS.forgeScript.now("txt2img"), scripted = !!script && script.toLowerCase() !== "none";
    try {
      while (busy() && !stop) await sleep(700);
      if (scripted && !stop && !(await CS.forgeScript.choose("txt2img", "None"))) {
        stop = true;
        CS.toast(`Set Script to None in txt2img first: "${script}" would make its own pictures.`, 7000);
      }
      for (const j of jobs) {
        if (stop) break;
        if (j.state !== "waiting") continue;
        while (busy() && !stop) await sleep(700);   // something of your own is being made: wait for it
        if (stop) break;
        j.state = "working"; draw();
        put("prompt", j.text);
        if (j.seed != null) put("seed", j.seed);
        if (j.w) { put("width", j.w); put("height", j.h); }
        await sleep(350);
        const old = pictures().join("|");
        app().querySelector("#txt2img_generate").click();
        let began = false;
        for (let i = 0; i < 40 && !began; i++) { await sleep(250); began = busy(); }
        if (!began) { j.state = "failed"; draw(); CS.toast("Forge didn't start. Look at its txt2img page.", 5000); break; }
        while (busy()) await sleep(500);
        for (let i = 0; i < 40 && (pictures().join("|") === old || !pictures().length); i++) await sleep(250);
        j.pics = pictures().join("|") === old ? [] : pictures().slice(0, 4);
        j.state = j.pics.length ? "done" : "failed";
        keep(); draw();
      }
    } catch (e) { CS.toast("The queue stopped: " + e.message, 6000); }
    Object.keys(before).forEach(k => put(k, before[k]));
    if (scripted && !(await CS.forgeScript.choose("txt2img", script).catch(() => false))) CS.toast(`Choose "${script}" under Script in txt2img again.`, 7000);
    jobs.forEach(j => { if (j.state === "working") j.state = "failed"; });
    running = false; draw();
  }

  CS.queue = {
    dialog(prompts) {
      let f; try { f = field("prompt"); } catch { }
      if (!f || !app().querySelector("#txt2img_generate")) { CS.toast("Couldn't find Forge's txt2img page.", 5000); return; }
      const now = { w: (field("width") || {}).value, h: (field("height") || {}).value, s: (field("seed") || {}).value }, last = CS.store.get("queueSet", {});
      return CS.modal((box, close) => {
        const seed = el("select", {}, el("option", { value: "each" }, "A new one for every picture"), el("option", { value: "same" }, "The same one for all of them (to compare)"), el("option", { value: "forge" }, `As set in Forge (${now.s ?? "?"})`));
        const size = el("select", {}, el("option", { value: "" }, `As set in Forge (${now.w} × ${now.h})`), ...["1024x1024", "1152x896", "896x1152", "1216x832", "832x1216", "1344x768", "768x1344", "1408x1408"].map(x => el("option", { value: x }, x.replace("x", " × "))), el("option", { value: "own" }, "My own size…"));
        const w = el("input", { type: "number", min: 64, max: 4096, step: 8, value: last.w || now.w || 1024 }), h = el("input", { type: "number", min: 64, max: 4096, step: 8, value: last.h || now.h || 1024 });
        const own = el("div", { class: "row field hidden" }, w, h);
        const each = el("input", { type: "number", min: 1, max: 20, value: 1 });
        if (last.seed) seed.value = last.seed;
        if (last.size) size.value = last.size;
        if (size.selectedIndex < 0) size.value = "";
        const sync = () => own.classList.toggle("hidden", size.value !== "own");
        size.onchange = sync; sync();
        box.append(el("h3", {}, "Make pictures"), el("p", { class: "muted small" }, `${prompts.length} prompt${prompts.length === 1 ? "" : "s"}, made in Forge's txt2img with the model and settings you have there. Your prompt, seed, size and script there are put back at the end.`),
          el("div", { class: "field" }, el("label", {}, "Pictures of each prompt"), each), el("div", { class: "field" }, el("label", {}, "Seed"), seed), el("div", { class: "field" }, el("label", {}, "Size"), size), own,
          el("div", { class: "btns" }, el("button", { onclick: () => close() }, "Cancel"), el("button", { class: "primary", onclick: () => {
            const [sw, sh] = size.value === "own" ? [+w.value, +h.value] : size.value ? size.value.split("x").map(Number) : [];
            CS.store.set("queueSet", { seed: seed.value, size: size.value, w: +w.value, h: +h.value });
            const one = CS.newSeed(), n = Math.min(20, Math.max(1, Math.floor(+each.value) || 1));
            for (const t of prompts) for (let i = 0; i < n; i++) jobs.push({ text: t.replace(/\s*\n\s*/g, " ").trim(), seed: seed.value === "each" ? CS.newSeed() : seed.value === "same" ? (one + i) % 4294967295 : null, w: sw || 0, h: sh || 0, state: "waiting", pics: [] });
            small = false; close(); draw(); run();
          } }, "Start")));
      });
    },
    init() { if (!CS.inForge) return; jobs = CS.store.get("pictures", []); small = true; draw(); },
  };
})(window.CS);
