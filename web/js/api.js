/* Drop and Create: talks to the local server (serve.py or the Forge extension). */
(function (CS) {
  const base = (() => {
    const p = location.pathname;
    const i = p.lastIndexOf("/app/");
    return i >= 0 ? p.slice(0, i) + "/api/" : "/api/";
  })();
  async function call(path, opts = {}) {
    const r = await fetch(base + path, opts);
    let d; try { d = await r.json(); } catch { d = { error: "Bad reply from the server" }; }
    if (!r.ok || (d && d.error && !Array.isArray(d))) throw new Error(d.error || ("HTTP " + r.status));
    return d;
  }
  const get = (p, q) => call(p + (q ? "?" + new URLSearchParams(q) : ""));
  const post = (p, body) => call(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const lists = new Map();      // name -> list data
  const pending = new Map();    // name -> promise

  CS.api = {
    base, get, post,
    meta: () => get("meta"),
    subjects: menu => get("subjects", { menu }),
    makers: () => get("makers"),
    addons: () => get("addons"),
    browse: module => get("browse", { module }),
    search: (q, adult) => get("search", { q, adult: adult ? 1 : 0 }),
    files: () => get("files"),
    file: name => get("file", { name }),
    save: body => post("save", body),
    storeGet: kind => get("store", { kind }),
    storePut: (kind, data) => post("store", { kind, data }),
    rebuild: () => post("rebuild", {}),
    mixFiles: (dir, files) => post("mixfiles", { dir, files }),
    /* A list made in the app (a person mix); it lives only in this page. */
    register(name, data) { lists.set(name, data); },
    releaseCheck: () => get("release_check"),
    searchLines: (q, adult, modules) => get("search_lines", { q, adult: adult ? 1 : 0, modules: (modules || []).join(",") }),
    listsState: () => get("lists_state"),
    updateLists: () => post("update_lists", {}),
    backup: () => get("backup"),
    restore: data => post("restore", data),
    cached: name => lists.get(name),
    /* Fetch many lists at once; returns when all are in the cache. */
    async need(names) {
      const want = [...new Set(names)].filter(n => n && !lists.has(n));
      const wait = want.filter(n => pending.has(n)).map(n => pending.get(n));
      const fresh = want.filter(n => !pending.has(n));
      for (let i = 0; i < fresh.length; i += 300) {
        const chunk = fresh.slice(i, i + 300);
        const pr = post("lists", { names: chunk }).then(d => {
          for (const [k, v] of Object.entries(d)) lists.set(k, v);
          chunk.forEach(n => pending.delete(n));
        });
        chunk.forEach(n => pending.set(n, pr));
        wait.push(pr);
      }
      await Promise.all(wait);
    },
    clearCache() { lists.clear(); },
  };
})(window.CS);
