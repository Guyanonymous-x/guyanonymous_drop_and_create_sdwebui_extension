/* CreateSomething inside Forge / reForge / A1111: puts prompts where you chose.
   The app's page is served by Forge itself (same address), so it fills Forge's boxes directly.
   Targets: txt2img / img2img prompt box, or the "List of prompt inputs" box of the
   "Prompts from file or textbox" script (added at the beginning or end; existing lines are kept). */
(function (CS) {
  const PFF_TITLE = "Prompts from file or textbox";
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const P = () => window.parent;
  const app = () => { const p = P(); return typeof p.gradioApp === "function" ? p.gradioApp() : p.document; };
  // Gradio's option rows start with a "✓" mark; ignore it.
  const same = t => (t || "").replace(/^[\s✓✔]+/, "").trim().toLowerCase() === PFF_TITLE.toLowerCase();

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

  /* Pick the script in the Script dropdown, the way a click would. */
  async function selectPff(tab) {
    const p = P(), inp = scriptInput(tab);
    if (!inp) return false;
    if (same(inp.value)) return true;
    if (inp.tagName === "SELECT") {
      const opt = [...inp.options].find(o => same(o.textContent));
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
    const li = items.find(x => same(x.textContent));
    if (!li) { inp.blur(); return false; }
    li.dispatchEvent(new p.MouseEvent("mousedown", { bubbles: true }));
    li.click();
    await sleep(300);
    inp.blur();
    return same(inp.value);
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
    // Gradio only opens a dropdown on a tab that is showing: show it while picking, then come back.
    let picked = await selectPff(tab);
    if (!picked) {
      const back = (currentTab() || {}).textContent;  // Gradio redraws the tab buttons, so keep the name
      goTo(tab); await sleep(400);
      picked = await selectPff(tab);
      if (!d.go && back) { goTo(back.trim()); await sleep(100); }
    }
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
