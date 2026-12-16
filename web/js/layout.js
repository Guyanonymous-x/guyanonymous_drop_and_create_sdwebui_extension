/* CreateSomething — adjustable panels.
   Column panels get drag handles between them; they start at equal widths.
   Drag a handle to resize the two panels beside it; double-click it to make all equal again.
   Widths are remembered per page (localStorage cs.layout.<key>). */
(function () {
  const MIN = 160;            // narrowest a column may get, in px
  const GUT = 6;              // handle width, px

  function columns(container, key) {
    const panels = Array.from(container.children).filter(e => !e.classList.contains("gutter"));
    const n = panels.length;
    const equal = () => Array(n).fill(1);
    let fr = CS.store.get("layout." + key, null);
    if (!Array.isArray(fr) || fr.length !== n || fr.some(v => !(v > 0))) fr = equal();

    function apply() {
      const parts = [];
      fr.forEach((f, i) => { if (i) parts.push(GUT + "px"); parts.push(`minmax(${MIN}px, ${f.toFixed(4)}fr)`); });
      container.style.setProperty("--cols", parts.join(" "));
    }
    function save() { CS.store.set("layout." + key, fr); }

    panels.forEach((p, i) => {
      if (!i) return;
      const g = document.createElement("div");
      g.className = "gutter";
      g.title = "Drag to resize · double-click to make all columns equal";
      g.setAttribute("role", "separator");
      g.setAttribute("aria-orientation", "vertical");
      container.insertBefore(g, p);
      g.addEventListener("dblclick", () => { fr = equal(); apply(); save(); });
      g.addEventListener("pointerdown", ev => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        g.setPointerCapture(ev.pointerId);
        const widths = panels.map(x => x.getBoundingClientRect().width);
        const a = i - 1, b = i, pair = widths[a] + widths[b];
        const x0 = ev.clientX;
        document.body.classList.add("resizing");
        g.classList.add("drag");
        const move = e => {
          let wa = widths[a] + (e.clientX - x0);
          wa = Math.max(MIN, Math.min(pair - MIN, wa));
          const w = widths.slice(); w[a] = wa; w[b] = pair - wa;
          const total = w.reduce((s, v) => s + v, 0);
          fr = w.map(v => v / total * n);
          apply();
        };
        const up = () => {
          g.removeEventListener("pointermove", move);
          g.removeEventListener("pointerup", up);
          g.removeEventListener("pointercancel", up);
          document.body.classList.remove("resizing");
          g.classList.remove("drag");
          save();
        };
        g.addEventListener("pointermove", move);
        g.addEventListener("pointerup", up);
        g.addEventListener("pointercancel", up);
      });
    });
    apply();
    return { reset() { fr = equal(); apply(); save(); } };
  }

  /* A handle along the top edge of a panel that changes the height of `target`. */
  function height(handle, target, key, def) {
    let h = CS.store.get("layout." + key, def);
    const apply = () => { target.style.height = h + "px"; target.style.maxHeight = "none"; };
    const reset = () => { h = def; target.style.height = ""; target.style.maxHeight = ""; CS.store.set("layout." + key, null); };
    if (typeof h === "number") apply(); else h = def;
    handle.title = "Drag to resize · double-click to reset";
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "horizontal");
    handle.addEventListener("dblclick", reset);
    handle.addEventListener("pointerdown", ev => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      handle.setPointerCapture(ev.pointerId);
      const y0 = ev.clientY, h0 = target.getBoundingClientRect().height;
      document.body.classList.add("resizing", "rows");
      const move = e => {
        h = Math.round(Math.max(60, Math.min(window.innerHeight * 0.8, h0 - (e.clientY - y0))));
        apply();
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        document.body.classList.remove("resizing", "rows");
        CS.store.set("layout." + key, h);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
    return { reset };
  }

  const created = [];
  CS.layout = {
    init() {
      created.push(columns(document.getElementById("page-create"), "create"));
      created.push(columns(document.querySelector("#page-saved .savedwrap"), "saved"));
      const out = document.querySelector(".uberout");
      const hh = document.createElement("div");
      hh.className = "hgutter";
      out.insertBefore(hh, out.firstChild);
      created.push(height(hh, document.getElementById("uberPreview"), "uberPreview", null));
    },
    resetAll() { created.forEach(c => c.reset()); },
  };
})();
