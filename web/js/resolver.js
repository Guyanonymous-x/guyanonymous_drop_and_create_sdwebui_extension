/* CreateSomething: fills in lists the way the wildcard extensions do, with choices the user can fix.

A slot is one call of a list:  { list, pick, used, kids: { lineIndex: [slot, ...] }, open }
  pick  null = Random (weighted by how often a line is repeated), or the index of a line
  used  the line the last roll used (so it can be shown and locked)
  kids  one slot per list called by that line, in order
*/
(function (CS) {
  const parentOf = new WeakMap();

  function newSlot(list, parent) {
    const s = { list, pick: null, used: null, kids: {}, open: false };
    if (parent) parentOf.set(s, parent);
    return s;
  }

  function refsIn(parts, out = []) {
    for (const p of parts) {
      if (p && typeof p === "object") {
        if (p.r) out.push(p.r);
        else if (p.v) refsIn(p.v, out);
      }
    }
    return out;
  }

  function kidsFor(slot, idx) {
    if (!slot.kids[idx]) {
      const d = CS.api.cached(slot.list);
      const line = d && d.lines[idx];
      slot.kids[idx] = line ? refsIn(line.p).map(r => newSlot(r, slot)) : [];
    }
    return slot.kids[idx];
  }

  function relink(slot, parent) {
    if (parent) parentOf.set(slot, parent);
    for (const arr of Object.values(slot.kids || {})) for (const k of arr) relink(k, slot);
    return slot;
  }

  function allowed(d, adult) {
    const out = [];
    d.lines.forEach((l, i) => { if (adult || !l.a) out.push(i); });
    return out;
  }

  function weighted(d, idxs, r) {
    let total = 0; for (const i of idxs) total += d.lines[i].c;
    let x = r * total;
    for (const i of idxs) { x -= d.lines[i].c; if (x < 0) return i; }
    return idxs[idxs.length - 1];
  }

  let sidCounter = 0;
  const sidMap = new Map(); // sid -> slot (for clicks in the preview)

  async function resolve(slot, ctx, depth = 0) {
    const node = { sid: ++sidCounter, slot, depth, parts: [], text: "" };
    sidMap.set(node.sid, slot);
    await CS.api.need([slot.list]);
    const d = CS.api.cached(slot.list);
    const r = ctx.rng();
    if (!d || d.missing) { node.text = `__${slot.list}__`; node.parts = [node.text]; node.missing = true; return node; }
    if (d.a && !ctx.adult) { node.blocked = true; return node; }
    const idxs = allowed(d, ctx.adult);
    if (!idxs.length) { node.blocked = true; return node; }
    const idx = (slot.pick != null && idxs.includes(slot.pick)) ? slot.pick : weighted(d, idxs, r);
    slot.used = idx;
    const line = d.lines[idx];
    const kids = kidsFor(slot, idx);
    await CS.api.need(refsIn(line.p));
    let k = 0;
    const walk = async (parts, sink) => {
      for (const p of parts) {
        if (typeof p === "string") sink.push(p);
        else if (p.r) {
          const kid = kids[k++];
          if (depth >= ctx.maxDepth) sink.push(`__${p.r}__`);
          else sink.push(await resolve(kid, ctx, depth + 1));
        } else if (p.set) {
          const tmp = [];
          await walk(p.v, tmp);
          if (!(p.set in ctx.env)) ctx.env[p.set] = textOf(tmp);
        } else if (p.get) {
          ctx.usedVars.add(p.get);
          sink.push(ctx.env[p.get] ?? "");
        }
      }
    };
    await walk(line.p, node.parts);
    node.text = textOf(node.parts);
    return node;
  }

  function textOf(parts) {
    return parts.map(p => typeof p === "string" ? p : p.text).join("");
  }

  /* Wildcard form: parts left on Random stay as __name__ so Dynamic Prompts varies them per image. */
  function wild(slot) {
    if (slot.pick == null) return `__${slot.list}__`;
    const d = CS.api.cached(slot.list);
    if (!d || !d.lines[slot.pick]) return `__${slot.list}__`;
    const kids = kidsFor(slot, slot.pick);
    let k = 0;
    const out = parts => parts.map(p => {
      if (typeof p === "string") return p;
      if (p.r) return wild(kids[k++]);
      if (p.set) return "${" + p.set + "=" + out(p.v) + "}";
      if (p.get) return "${" + p.get + "}";
      return "";
    }).join("");
    return out(d.lines[slot.pick].p);
  }

  function walkSlots(slot, fn, onlyUsed = true) {
    fn(slot);
    const keys = onlyUsed ? (slot.used != null ? [slot.used] : []) : Object.keys(slot.kids);
    for (const key of keys) for (const k of (slot.kids[key] || [])) walkSlots(k, fn, onlyUsed);
  }

  /* Setting a choice deep down fixes the lines above it, so the choice is actually used. */
  function setPick(slot, idx) {
    slot.pick = idx;
    let p = parentOf.get(slot), child = slot;
    while (p) {
      if (p.pick == null) {
        const key = Object.keys(p.kids).find(k => p.kids[k].includes(child));
        if (key != null) p.pick = +key;
      }
      child = p; p = parentOf.get(p);
    }
  }

  function serialize(slot) {
    const o = { l: slot.list };
    if (slot.pick != null) o.p = slot.pick;
    if (slot.open) o.o = 1;
    const k = {};
    for (const [key, arr] of Object.entries(slot.kids)) {
      const ser = arr.map(serialize);
      if (ser.some(x => x.p != null || x.k || x.o)) k[key] = ser;
    }
    if (Object.keys(k).length) o.k = k;
    return o;
  }
  function deserialize(o, parent) {
    const s = newSlot(o.l, parent);
    if (o.p != null) s.pick = o.p;
    if (o.o) s.open = true;
    for (const [key, arr] of Object.entries(o.k || {})) s.kids[key] = arr.map(x => deserialize(x, s));
    return s;
  }

  CS.R = { newSlot, resolve, wild, walkSlots, setPick, serialize, deserialize, relink, refsIn, kidsFor, textOf, parentOf, sidMap,
    ctx: (seed, adult, env = {}) => ({ rng: CS.rng(seed), adult, env, usedVars: new Set(), maxDepth: 40 }) };
})(window.CS);
