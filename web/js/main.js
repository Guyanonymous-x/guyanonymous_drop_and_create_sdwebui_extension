/* Drop and Create: start-up, tabs, theme, the 19+ switch and settings. */
(function (CS) {
  const { el, $, $$ } = CS;

  CS.settings = Object.assign({ theme: "auto", sort: "az", counts: true, recipes: false, mode: "quick", mixForm: "inline", mixDir: "", size: 1, compact: false, key: true }, CS.store.get("settings", {}));
  CS.saveSettings = () => CS.store.set("settings", CS.settings);

  /* The 19+ switch sits at the right of the top bar on every page. It stays as set until changed,
     and is never stored, so it is always off when the app starts. */
  CS.adult = false;

  function applyTheme() {
    const t = CS.settings.theme;
    const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }

  function showPage(p) {
    $$(".tab").forEach(t => t.classList.toggle("active", t.dataset.page === p));
    $$(".page").forEach(s => s.classList.toggle("active", s.id === "page-" + p));
    if (p === "saved") CS.refreshSaved();
    if (p === "uber") CS.U.render();
    if (p === "library") CS.renderLibrary();
  }
  CS.showPage = p => { if (!$("#page-" + p).classList.contains("active")) showPage(p); };

  /* "Get the new lists": the server downloads the release this version is made for, checks it, puts it in
     place (the old folder is kept beside it) and reads it. Offered when the lists in use are another release. */
  async function listsUpdate() {
    let s;
    try { s = await CS.api.listsState(); } catch { return; }
    const newer = s.have && s.made_for && s.have !== s.made_for;
    $("#updateRow").classList.toggle("hidden", !newer && s.state !== "working");
    $("#updateLists").disabled = !s.can;
    $("#updateNote").textContent = s.can ? `Gets Wildcards 2027 ${s.made_for} (about ${s.mb} MB) from GitHub in place of ${s.have}. Your old lists folder is kept beside it.`
      : `Your lists are ${s.have}; this version is made for ${s.made_for}. They are in a folder of your own, so unzip the new release there yourself, then rebuild the index.`;
    const banner = $("#listsBanner");
    function bar() {   // what it says while they are fetched, too, so the window can be closed meanwhile
      const at = s.state === "working" ? (s.log || []).slice(-1)[0] || "" : "";
      banner.classList.toggle("hidden", !newer && s.state !== "working");
      banner.innerHTML = "";
      if (s.state === "working") banner.append(el("span", {}, `Getting the new lists: ${at} `), el("button", { class: "small", onclick: run }, "Show"));
      else if (s.state === "done") banner.append(el("span", {}, "The new lists are ready. "), el("button", { class: "small", onclick: () => location.reload() }, "Start using them"));
      else banner.append(el("span", {}, `This version is made for Wildcards 2027 ${s.made_for}, but the lists in use are ${s.have}. `), s.can ? el("button", { class: "small", onclick: run }, "Get the new lists") : "Settings says how to update them.");
    }
    bar();
    async function run() {
      if (s.state !== "working") {
        if (!(await CS.confirm("Get the new lists", `This downloads Wildcards 2027 ${s.made_for} from GitHub (about ${s.mb} MB, 1.7 GB once unzipped) and reads it, which takes a few minutes, or an hour or more on an external hard drive. You can go on using the app meanwhile. Your old lists folder is kept beside the new one.`, "Get them"))) return;
        try { s = await CS.api.updateLists(); } catch (e) { CS.toast(e.message, 6000); return; }
      }
      CS.modal((box, close) => {
        log = el("pre", { class: "joblog" }); done = el("button", { class: "primary" });
        done.onclick = () => s.state === "done" ? location.reload() : close();
        box.append(el("h3", {}, "Getting the new lists"), log, el("div", { class: "btns" }, done));
        show();
      });
      follow();
    }
    let log, done, following = false;   // the window, when it has been opened
    function show() {
      bar();
      if (!log) return;
      log.textContent = (s.log || []).slice(-14).join("\n") + (s.state === "done" && s.kept ? `\nThe old lists are in ${s.kept}.` : "");
      log.scrollTop = log.scrollHeight;
      done.textContent = { working: "Go on using the app", done: "Start using them" }[s.state] || "Close";
    }
    async function follow() {
      if (following) return;
      following = true;
      do {
        await new Promise(r => setTimeout(r, 1500));
        try { s = await CS.api.listsState(); } catch { continue; }
        show();
      } while (s.state === "working");
      following = false;
    }
    $("#updateLists").onclick = run;
    if (s.state === "working") follow();
  }

  /* Back up and restore: the server's files, plus what this browser keeps. */
  const LOCAL = ["settings", "favs", "recent", "history", "uber"];
  async function backup() {
    const b = await CS.api.backup();
    b.local = Object.fromEntries(LOCAL.map(k => [k, CS.store.get(k, null)]).filter(x => x[1] != null));
    const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(b)], { type: "application/json" })), download: `drop-and-create-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    $("#backupNote").textContent = `${Object.keys(b.files).length} files and everything else, saved by your browser.`;
  }
  async function restoreBackup(file) {
    let b;
    try { b = JSON.parse(await file.text()); } catch { CS.toast("That file isn't a Drop and Create backup.", 4000); return; }
    if (!(await CS.confirm("Restore a backup", `Puts back the backup made ${b.made || "earlier"}. What you have now is kept: a prompt file that differs gets the backup's copy beside it, and a safety copy goes in the saved prompts folder first. Presets, mixes and characters with the same name are replaced by the backup's.`, "Restore"))) return;
    let r;
    try { r = await CS.api.restore(b); } catch (e) { CS.toast(e.message, 6000); return; }
    const l = b.local || {}, merge = (k, id, max) => { if (!Array.isArray(l[k])) return; const now = CS.store.get(k, []), have = new Set(now.map(id)); CS.store.set(k, now.concat(l[k].filter(x => !have.has(id(x)))).slice(0, max)); };
    merge("favs", x => x.id, 300); merge("recent", x => x.id, 30); merge("history", x => x.t, 200); merge("uber", x => x.text, 500);
    if (l.settings) CS.store.set("settings", Object.assign({}, CS.settings, l.settings));
    CS.toast(`Restored: ${r.files} files${r.beside ? `, ${r.beside} of them beside yours` : ""}`, 3000);
    setTimeout(() => location.reload(), 1500);
  }

  function adultState() {
    $("#setAdultState").textContent = CS.adult ? "Shown (switch “I'm 19+” off at the top right to hide it)" : "Hidden (switch on “I'm 19+” at the top right). Always off when the app starts.";
  }

  async function onAdult(e) {
    const box = e.target;
    if (box.checked) {
      const ok = await CS.confirm("I'm 19+", "This shows adult, nudity, graphic medical and 18+ faith content. It stays on until you switch it off, and is off again next time the app starts.", "I'm 19 or older");
      if (!ok) { box.checked = false; return; }
    }
    CS.adult = box.checked;
    adultState();
    await CS.onAdultChange();
    if ($("#page-saved").classList.contains("active")) CS.refreshSaved();
    if ($("#page-library").classList.contains("active")) CS.renderLibrary();
  }

  function help() {
    CS.modal((box, close) => {
      const k = (keys, what) => el("tr", {}, el("td", {}, ...keys.split("+").flatMap((x, i) => i ? ["+", el("span", { class: "kbd" }, x)] : [el("span", { class: "kbd" }, x)])), el("td", {}, what));
      box.append(el("h3", {}, "How it works"),
        el("p", {}, "Pick what to create on the left, then a subject. ", el("b", {}, "Quick"), " mode rolls everything at random, weighted the way the lists are. ",
          el("b", {}, "Detailed"), " mode shows every choice inside: click one to pick from its options, ↻ to roll only that part, 🔓 to keep what was rolled, 🚫 to never get that line again. Click any coloured part of the prompt to jump to its choice."),
        el("p", {}, el("b", {}, "Wildcard form"), " keeps the parts you left on Random as __list__ names, for Dynamic Prompts to vary per image."),
        el("table", {}, k("Ctrl+Enter", "Roll again"), k("Ctrl+Shift+C", "Copy the prompt"), k("Ctrl+Z", "Undo"), k("Ctrl+Y", "Redo"), k("/", "Search everything"), k("Esc", "Close a menu or dialog")),
        el("div", { class: "btns" }, el("button", { class: "primary", onclick: () => close() }, "OK")));
    });
  }

  async function start() {
    applyTheme(); CS.applyLook();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
    $("#adultToggle").checked = false;
    CS.layout.init();
    $("#resetLayout").onclick = () => { CS.layout.resetAll(); CS.toast("Panels reset to equal widths"); };
    if (CS.inForge) $$(".forge-only").forEach(e => e.classList.remove("hidden"));
    else $$(".forge-only").forEach(e => e.classList.add("hidden"));

    // wait for the index (built on first run)
    let info;
    for (let i = 0; ; i++) {
      try { info = await CS.api.meta(); } catch (e) { info = null; }
      if (info && info.ready && info.meta) break;
      $("#builderEmpty").innerHTML = "<h2>Getting the lists ready…</h2><p>The first start reads every list in the release (about a minute).</p>";
      await new Promise(r => setTimeout(r, 2000));
      if (i > 300) { CS.toast("The server isn't answering."); return; }
    }
    CS.metaInfo = info; CS.meta = info.meta;
    const appV = info.app_version || "", relV = CS.meta.release || "";
    $("#appVersion").textContent = appV;
    $("#releaseTag").textContent = "Wildcards 2027 " + relV;
    // A third number (v3.1.1, v3.1.2) is a change to the app itself; the first two are the Wildcards release it is made for.
    const madeFor = appV.replace(/^(v\d+\.\d+)\.\d+$/, "$1");
    $("#setAppVersion").textContent = appV + (madeFor && relV && madeFor !== relV ? ` — made for Wildcards 2027 ${madeFor}, but the lists in use are ${relV}` : "");
    $("#setRelease").textContent = `${CS.meta.release || "?"} · ${CS.meta.lists.toLocaleString()} lists · index built ${CS.meta.built}`;
    $("#setSource").textContent = info.wildcards_dir;
    $("#setSaved").textContent = info.saved_dir;

    $$(".tab").forEach(t => t.onclick = () => showPage(t.dataset.page));
    $("#adultToggle").addEventListener("change", onAdult);
    $("#themeBtn").onclick = () => {
      const cur = document.documentElement.dataset.theme;
      CS.settings.theme = cur === "dark" ? "light" : "dark"; CS.saveSettings(); applyTheme(); $("#setTheme").value = CS.settings.theme;
    };
    $("#helpBtn").onclick = help;

    // settings
    $("#setTheme").value = CS.settings.theme; $("#setTheme").onchange = e => { CS.settings.theme = e.target.value; CS.saveSettings(); applyTheme(); };
    $("#setSort").value = CS.settings.sort; $("#setSort").onchange = e => { CS.settings.sort = e.target.value; CS.saveSettings(); };
    $("#setSize").value = String(CS.settings.size || 1); $("#setSize").onchange = e => { CS.settings.size = +e.target.value; CS.saveSettings(); CS.applyLook(); };
    $("#setCompact").checked = !!CS.settings.compact; $("#setCompact").onchange = e => { CS.settings.compact = e.target.checked; CS.saveSettings(); CS.applyLook(); };
    $("#setKey").checked = CS.settings.key !== false; $("#setKey").onchange = e => { CS.settings.key = e.target.checked; CS.saveSettings(); CS.C.rewild(); };
    $("#backupBtn").onclick = () => backup().catch(e => CS.toast(e.message, 5000));
    $("#restoreFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) restoreBackup(f); };
    $("#setCounts").checked = CS.settings.counts; $("#setCounts").onchange = e => { CS.settings.counts = e.target.checked; CS.saveSettings(); };
    $("#setRecipes").checked = CS.settings.recipes; $("#setRecipes").onchange = e => { CS.settings.recipes = e.target.checked; CS.saveSettings(); };
    $("#setMode").value = CS.settings.mode; $("#setMode").onchange = e => { CS.settings.mode = e.target.value; CS.saveSettings(); };
    // Ticked lines ("Pick several") in wildcard form, and where their wildcard files go.
    const mixDirShow = async () => {
      $(".mixdirset").classList.toggle("dim", CS.settings.mixForm !== "file");
      try { const r = await CS.api.get("mixfolder", { dir: CS.settings.mixDir || "" }); $("#setMixDirOut").textContent = "Files go in " + r.folder; }
      catch (e) { $("#setMixDirOut").textContent = e.message; }
    };
    $("#setMixForm").value = CS.settings.mixForm; $("#setMixForm").onchange = e => { CS.settings.mixForm = e.target.value; CS.saveSettings(); mixDirShow(); CS.C.rewild(); };
    $("#setMixDir").value = CS.settings.mixDir || "";
    $("#setMixDir").onchange = e => { CS.settings.mixDir = e.target.value.trim(); CS.saveSettings(); mixDirShow(); CS.C.rewild(); };
    (info.mix_dirs || []).forEach(d => $("#mixDirList").append(el("option", { value: d })));
    mixDirShow();
    adultState();
    $("#checkRelease").onclick = async () => {
      $("#releaseResult").textContent = "Checking GitHub…";
      try {
        const r = await CS.api.releaseCheck();
        $("#releaseResult").innerHTML = "";
        $("#releaseResult").append(r.latest && r.latest !== r.have
          ? el("span", {}, `Newer release: ${r.latest} (you have ${r.have}). `, el("a", { href: r.url, target: "_blank", rel: "noopener" }, "Open the release page"))
          : `You have the newest (${r.have}).`);
      } catch (e) { $("#releaseResult").textContent = "Couldn't check: " + e.message; }
    };
    $("#rebuildIndex").onclick = async () => {
      if (!(await CS.confirm("Rebuild the index", "Reads every list again (about a minute). The lists themselves are not changed.", "Rebuild"))) return;
      CS.toast("Rebuilding…", 60000);
      try { const r = await CS.api.rebuild(); CS.meta = r.meta; CS.api.clearCache(); CS.toast("Index rebuilt"); location.reload(); }
      catch (e) { CS.toast("Rebuild failed: " + e.message, 5000); }
    };

    await Promise.all([CS.mixes.load(), CS.bans.load(), CS.characters.load()]);
    CS.renderStart();
    listsUpdate();
    CS.initCreate();
    CS.initUber();
    CS.initSaved();
    CS.queue.init();
    CS.tips.scan();
    if (CS.inForge) window.addEventListener("message", e => {
      if (e.origin === location.origin && e.data && e.data.type === "drop-and-create-sent") CS.toast(e.data.ok ? "Sent to Forge" : (e.data.msg || "Forge didn't take it"), 4000);
    });
  }
  window.addEventListener("DOMContentLoaded", start);
})(window.CS);
