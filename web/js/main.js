/* Drop and Create: start-up, tabs, theme, the 19+ switch and settings. */
(function (CS) {
  const { el, $, $$ } = CS;

  CS.settings = Object.assign({ theme: "auto", sort: "az", counts: true, recipes: false, mode: "quick", mixForm: "inline", mixDir: "" }, CS.store.get("settings", {}));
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
  }

  function help() {
    CS.modal((box, close) => {
      const k = (keys, what) => el("tr", {}, el("td", {}, ...keys.split("+").flatMap((x, i) => i ? ["+", el("span", { class: "kbd" }, x)] : [el("span", { class: "kbd" }, x)])), el("td", {}, what));
      box.append(el("h3", {}, "How it works"),
        el("p", {}, "Pick what to create on the left, then a subject. ", el("b", {}, "Quick"), " mode rolls everything at random, weighted the way the lists are. ",
          el("b", {}, "Detailed"), " mode shows every choice inside: click one to pick from its options, 🔓 to keep what was rolled. Click any coloured part of the prompt to jump to its choice."),
        el("p", {}, el("b", {}, "Wildcard form"), " keeps the parts you left on Random as __list__ names, for Dynamic Prompts to vary per image."),
        el("table", {}, k("Ctrl+Enter", "Roll again"), k("Ctrl+Shift+C", "Copy the prompt"), k("Ctrl+Z", "Undo"), k("Ctrl+Y", "Redo"), k("/", "Search everything"), k("Esc", "Close a menu or dialog")),
        el("div", { class: "btns" }, el("button", { class: "primary", onclick: () => close() }, "OK")));
    });
  }

  async function start() {
    applyTheme();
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

    $("#builderEmpty").innerHTML = "<h2>What do you want to create?</h2><p>Pick a menu on the left, then a subject. Or search everything at the top left (press <span class='kbd'>/</span>).</p>";
    CS.initCreate();
    CS.initUber();
    CS.initSaved();
    CS.tips.scan();
    if (CS.inForge) window.addEventListener("message", e => {
      if (e.origin === location.origin && e.data && e.data.type === "drop-and-create-sent") CS.toast(e.data.ok ? "Sent to Forge" : (e.data.msg || "Forge didn't take it"), 4000);
    });
  }
  window.addEventListener("DOMContentLoaded", start);
})(window.CS);
