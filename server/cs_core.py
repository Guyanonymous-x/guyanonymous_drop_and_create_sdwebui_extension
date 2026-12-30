"""Drop and Create core: reads the wildcards index and lists, and saves prompts.

Used by serve.py (standalone app) and by the Forge Neo extension, so both answer the same API.
Never changes the lists. Writes inside the saved-prompts folder, and mix files ("Pick several" in
wildcard form) only in a dc_mixes folder inside the folder the user chose for them.
"""
import json, os, re, subprocess, sys, threading, time, urllib.request, zlib
from collections import Counter, OrderedDict

VAR_RX = re.compile(r"\$\{(\w+)(=([^{}]*))?\}")
SAFE_FILE = re.compile(r"^[A-Za-z0-9 _\-.()]+$")
MIX_NAME = re.compile(r"[a-z0-9_]{1,80}")
STORES = ("presets", "uber", "history", "mixes", "bans", "characters", "tags")
BACKUP_KIND = "drop-and-create-backup"
# Drop and Create's version is the Wildcards 2027 release it is made for.
# Change both together when moving to a new release.
APP_VERSION = "v6.0"
MIX_SUB = "dc_mixes"
INDEX_VERSION = 2   # what tools/build_index.py writes; an index made by an older version is rebuilt
RELEASE_API ="https://api.github.com/repos/Guyanonymous-x/guyanonymous_wildcards_2027/releases/latest"


class Library:
    def __init__(self, root, wildcards_dir=None, index_dir=None, saved_dir=None, taxonomy=None, builder=None, mix_dirs=None):
        self.root = root
        # Wildcard folders the WebUI's wildcard extensions read, offered as places for mix files.
        self.mix_dirs = [d for d in (mix_dirs or []) if d and os.path.isdir(d)]
        self.wildcards = wildcards_dir or os.path.join(root, "wildcards")
        self.index = index_dir or os.path.join(root, "wildcards_index")
        self.saved = saved_dir or os.path.join(root, "saved_prompts")
        self.taxonomy = taxonomy or os.path.join(root, "data", "taxonomy.json")
        self.builder = builder or os.path.join(root, "tools", "build_index.py")
        self.lock = threading.Lock()
        # Lines with explicit wording are 19+ wherever they are (the same check as the index builder's).
        self.adult_words = None
        try:
            with open(self.taxonomy, encoding="utf-8") as f:
                words = json.load(f).get("adult_words")
            self.adult_words = re.compile(words, re.I) if words else None
        except (OSError, ValueError):
            pass
        self.cache = OrderedDict()
        self.names = {}
        self.meta = {}
        self.search_rows = []
        self.loaded = False
        self.job = {"state": "idle", "log": []}   # "Get the new lists"
        self.load()

    # ---------- index ----------
    def index_ok(self):
        try:
            with open(os.path.join(self.index, "meta.json"), encoding="utf-8") as f:
                version = json.load(f).get("index_version")
        except (OSError, ValueError):
            return False
        return version == INDEX_VERSION and os.path.exists(os.path.join(self.index, "names.json"))

    def rebuild(self):
        cmd = [sys.executable, "-I", self.builder, "--wildcards", self.wildcards, "--out", self.index,
               "--taxonomy", self.taxonomy, "--quiet"]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError("Index build failed: " + (r.stderr or r.stdout)[-2000:])
        self.load()

    def load(self):
        with self.lock:
            self.cache.clear()
            if not self.index_ok():
                self.loaded = False
                return
            self.meta = json.load(open(os.path.join(self.index, "meta.json"), encoding="utf-8"))
            self.names = json.load(open(os.path.join(self.index, "names.json"), encoding="utf-8"))
            rows = []
            for m in self.meta.get("menus", []):
                p = os.path.join(self.index, "subjects", m["id"] + ".json")
                if not os.path.exists(p):
                    continue
                for grp in json.load(open(p, encoding="utf-8")):
                    for s in grp["items"]:
                        key = " ".join([s.get("l", ""), s.get("t", ""), s["id"].replace("_", " "), s.get("pv", "")]).lower()
                        rows.append((key, m["id"], grp["g"], s))
            self.search_rows = rows
            self.loaded = True

    def ensure(self):
        if not self.loaded:
            self.rebuild()

    def is_adult(self, name):
        v = self.names.get(name)
        return bool(v and len(v) > 3 and v[3] == "a")

    # ---------- parsing ----------
    def parse_refs(self, text):
        """Split text into strings and {'r': name}. Longest known name wins (names may contain '__')."""
        parts, i, buf = [], 0, ""
        while True:
            p = text.find("__", i)
            if p < 0:
                buf += text[i:]
                break
            start = p + 2
            best = None
            q = text.find("__", start)
            while q >= 0:
                cand = text[start:q]
                if not cand or " " in cand:
                    break
                if cand in self.names:
                    best = q
                q = text.find("__", q + 1)
            if best is None:
                buf += text[i:start]
                i = start
                continue
            buf += text[i:p]
            if buf:
                parts.append(buf)
                buf = ""
            parts.append({"r": text[start:best]})
            i = best + 2
        if buf:
            parts.append(buf)
        return parts

    def parse_line(self, line):
        parts, pos = [], 0
        for m in VAR_RX.finditer(line):
            if m.start() > pos:
                parts += self.parse_refs(line[pos:m.start()])
            if m.group(2) is not None:
                parts.append({"set": m.group(1), "v": self.parse_refs(m.group(3) or "")})
            else:
                parts.append({"get": m.group(1)})
            pos = m.end()
        if pos < len(line):
            parts += self.parse_refs(line[pos:])
        return parts

    def _refs_of(self, parts):
        for p in parts:
            if isinstance(p, dict):
                if "r" in p:
                    yield p["r"]
                elif "v" in p:
                    yield from self._refs_of(p["v"])

    def get_list(self, name):
        self.ensure()
        with self.lock:
            if name in self.cache:
                self.cache.move_to_end(name)
                return self.cache[name]
        v = self.names.get(name)
        if not v:
            return {"name": name, "missing": True, "lines": []}
        path = os.path.join(self.wildcards, v[0])
        try:
            with open(path, encoding="utf-8", errors="replace") as f:
                raw = [l.rstrip("\r\n") for l in f if l.strip() and not l.lstrip().startswith("#")]
        except OSError:
            return {"name": name, "missing": True, "lines": []}
        c = Counter(raw)
        lines = []
        for text, n in c.items():  # Counter keeps first-seen order
            parts = self.parse_line(text)
            a = any(self.is_adult(r) for r in self._refs_of(parts)) or bool(self.adult_words and self.adult_words.search(text))
            row = {"p": parts, "c": n}
            if a:
                row["a"] = 1
            lines.append(row)
        out = {"name": name, "path": v[0], "n": len(raw), "u": len(c), "a": 1 if self.is_adult(name) else 0, "lines": lines}
        with self.lock:
            self.cache[name] = out
            if len(self.cache) > 4000:
                self.cache.popitem(last=False)
        return out

    def search(self, q, adult=False, limit=80):
        self.ensure()
        words = [w for w in q.lower().split() if w]
        if not words:
            return []
        hits = []
        for key, menu, g, s in self.search_rows:
            if not adult and s.get("a"):
                continue
            if all(w in key for w in words):
                score = (0 if words[0] in s.get("l", "").lower() else 1, len(s.get("l", "")))
                hits.append((score, menu, g, s))
                if len(hits) > 3000:
                    break
        hits.sort(key=lambda h: h[0])
        return [{"menu": m, "g": g, "s": s} for _, m, g, s in hits[:limit]]

    def search_lines(self, q, adult=False, modules=None, limit=200):
        """Lines that hold every word of q, from the text files the index builder writes. Returns
        {hits: [{list, line, module}], more: True if there are more than limit}."""
        self.ensure()
        words = [w.encode("utf-8") for w in q.lower().split() if w]
        folder = os.path.join(self.index, "text")
        if not words or not os.path.isdir(folder):
            return {"hits": [], "more": False, "missing": not os.path.isdir(folder)}
        first = max(words, key=len)
        known = [m["id"] for m in self.meta.get("modules", []) if adult or not m.get("adult")]
        hits, more = [], False
        for mod in known:
            if modules and mod not in modules:
                continue
            path = os.path.join(folder, mod + ".z")
            if not os.path.exists(path):
                continue
            room = limit if modules else max(25, limit // 6)   # a share for every module
            got = []
            with open(path, "rb") as f:
                while len(got) <= room:
                    size = f.read(4)
                    if len(size) < 4:
                        break
                    raw = zlib.decompress(f.read(int.from_bytes(size, "big")))
                    low = raw.lower()   # ASCII letters only, so both copies keep the same length
                    pos = low.find(first)
                    while pos >= 0 and len(got) <= room:
                        start = low.rfind(b"\n", 0, pos) + 1
                        end = low.find(b"\n", pos)
                        end = len(low) if end < 0 else end
                        tab = low.find(b"\t", start, end)
                        if tab >= 0 and (adult or raw[start:start + 1] != b"!") and all(low.find(w, tab, end) >= 0 for w in words):
                            got.append({"list": raw[start:tab].decode("utf-8").lstrip("!"), "line": raw[tab + 1:end].decode("utf-8"), "module": mod})
                        pos = low.find(first, end)
            more = more or len(got) > room
            hits += got[:room]
            if len(hits) >= limit:
                return {"hits": hits[:limit], "more": True}
        return {"hits": hits, "more": more}

    # ---------- get the new lists ----------
    def _get_lists(self):
        folder = os.path.dirname(os.path.abspath(self.builder))
        if folder not in sys.path:
            sys.path.append(folder)
        import get_lists
        return get_lists

    def lists_state(self):
        """Which release is in the lists folder, which one this version is made for, and whether the app may fetch it."""
        out = dict(self.job, have=self.meta.get("release"), made_for=".".join(APP_VERSION.split(".")[:2]), can=False)
        try:
            out["mb"] = round(sum(f[1] for f in self._get_lists().FILES) / 1e6)
        except Exception:
            return out
        root, here = (os.path.normcase(os.path.abspath(p)) for p in (self.root, self.wildcards))
        # Only a lists folder inside the app's own folder is replaced, never one you pointed it at.
        out["can"] = here.startswith(root + os.sep)
        return out

    def update_lists(self):
        with self.lock:
            if self.job["state"] == "working":
                return self.lists_state()
            if not self.lists_state()["can"]:
                raise ValueError("The lists are in a folder of your own, so the app won't replace them. Unzip the new release there yourself, then rebuild the index.")
            self.job = {"state": "working", "log": []}

        def log(text):
            self.job["log"].append(str(text).strip())

        def run():
            try:
                kept = self._get_lists().get_lists(self.wildcards, log=log, replace=True)
                log("Reading the new lists (two or three minutes)...")
                self.rebuild()
                log("Ready.")
                self.job = {"state": "done", "log": self.job["log"], "kept": kept if isinstance(kept, str) else None}
            except Exception as e:
                log(f"Stopped: {e}")
                self.job = {"state": "failed", "log": self.job["log"], "error": str(e)}
        threading.Thread(target=run, daemon=True).start()
        return self.lists_state()

    # ---------- backup ----------
    def backup(self):
        """Every saved prompt file and store, as one object the browser saves as a file."""
        files = {}
        os.makedirs(self.saved, exist_ok=True)
        for fn in sorted(os.listdir(self.saved)):
            p = os.path.join(self.saved, fn)
            if os.path.isfile(p) and fn.lower().endswith((".txt", ".recipes.jsonl")):
                with open(p, encoding="utf-8", errors="replace") as f:
                    files[fn] = f.read()
        return {"kind": BACKUP_KIND, "version": 1, "app": APP_VERSION, "made": time.strftime("%Y-%m-%d %H:%M"),
                "files": files, "stores": {k: self.store_get(k) for k in STORES}}

    def restore(self, data):
        """Puts a backup back. Nothing is lost: what is here now is backed up first, and a prompt file that
        is here with other text is kept, with the backup's copy beside it as "<name> (restored).txt"."""
        if not isinstance(data, dict) or data.get("kind") != BACKUP_KIND:
            raise ValueError("That file isn't a Drop and Create backup.")
        stores, files = data.get("stores") or {}, data.get("files") or {}
        if not isinstance(stores, dict) or not isinstance(files, dict):
            raise ValueError("That backup is damaged.")
        for fn in files:
            if not SAFE_FILE.match(str(fn)) or fn.startswith((".", "_")) or not fn.lower().endswith((".txt", ".recipes.jsonl")):
                raise ValueError("Bad file name in the backup: " + str(fn)[:80])
        os.makedirs(self.saved, exist_ok=True)
        safety = os.path.join(self.saved, f"_before_restore_{time.strftime('%Y-%m-%d_%H%M%S')}.json")
        with open(safety, "w", encoding="utf-8") as f:
            json.dump(self.backup(), f, ensure_ascii=False)
        added, kept = 0, 0
        for fn, text in files.items():
            p = os.path.join(self.saved, fn)
            if os.path.exists(p):
                with open(p, encoding="utf-8", errors="replace") as f:
                    if f.read() == text:
                        continue
                stem, ext = (fn[:-14], fn[-14:]) if fn.lower().endswith(".recipes.jsonl") else (fn[:-4], fn[-4:])
                p = os.path.join(self.saved, f"{stem} (restored){ext}")
                kept += 1
            with open(p, "w", encoding="utf-8", newline="\n") as f:
                f.write(str(text))
            added += 1
        for kind, value in stores.items():
            if kind in STORES and isinstance(value, dict):
                self.store_put(kind, dict(self.store_get(kind), **value))
        return {"files": added, "beside": kept, "stores": len(stores), "safety": os.path.basename(safety)}

    # ---------- saved prompts ----------
    def _safe(self, fname, ext=".txt"):
        fname = (fname or "").strip()
        if fname.lower().endswith(ext):
            fname = fname[: -len(ext)]
        if not fname or not SAFE_FILE.match(fname) or fname.startswith("."):
            raise ValueError("Use letters, numbers, spaces, - _ . ( ) only for the file name.")
        os.makedirs(self.saved, exist_ok=True)
        return os.path.join(self.saved, fname + ext), fname + ext

    def list_files(self):
        os.makedirs(self.saved, exist_ok=True)
        out = []
        for fn in sorted(os.listdir(self.saved), key=str.lower):
            p = os.path.join(self.saved, fn)
            if fn.lower().endswith(".txt") and os.path.isfile(p):
                with open(p, encoding="utf-8", errors="replace") as f:
                    n = sum(1 for l in f if l.strip())
                out.append({"file": fn, "lines": n, "modified": time.strftime("%Y-%m-%d %H:%M", time.localtime(os.path.getmtime(p)))})
        return out

    def read_file(self, fname):
        p, fn = self._safe(fname)
        if not os.path.exists(p):
            raise ValueError("No such file: " + fn)
        with open(p, encoding="utf-8", errors="replace") as f:
            return {"file": fn, "lines": [l.rstrip("\r\n") for l in f if l.strip()]}

    def save(self, fname, lines, mode="append", recipes=None):
        lines = [" ".join(str(l).split()) for l in lines if str(l).strip()]
        if not lines:
            raise ValueError("Nothing to save.")
        p, fn = self._safe(fname)
        if mode == "new" and os.path.exists(p):
            base = fn[:-4]
            k = 2
            while os.path.exists(os.path.join(self.saved, f"{base} ({k}).txt")):
                k += 1
            p, fn = self._safe(f"{base} ({k})")
        need_nl = os.path.exists(p) and os.path.getsize(p) > 0 and not open(p, "rb").read()[-1:] in (b"\n",)
        with open(p, "a", encoding="utf-8", newline="\n") as f:
            if need_nl:
                f.write("\n")
            for l in lines:
                f.write(l + "\n")
        if recipes:
            with open(p[:-4] + ".recipes.jsonl", "a", encoding="utf-8", newline="\n") as f:
                for r in recipes:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
        return {"file": fn, "added": len(lines)}

    def store_get(self, kind):
        if kind not in STORES:
            raise ValueError("Unknown store")
        p = os.path.join(self.saved, f"_{kind}.json")
        if not os.path.exists(p):
            return {}
        return json.load(open(p, encoding="utf-8"))

    def store_put(self, kind, data):
        if kind not in STORES:
            raise ValueError("Unknown store")
        os.makedirs(self.saved, exist_ok=True)
        p = os.path.join(self.saved, f"_{kind}.json")
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, p)
        return {"ok": True}

    def mix_folder(self, folder):
        """Where mix files go: <folder>/dc_mixes, or <saved prompts>/wildcard_mixes/dc_mixes if no folder is set."""
        folder = (folder or "").strip().strip('"')
        if folder:
            folder = os.path.abspath(os.path.expanduser(folder))
            if not os.path.isdir(folder):
                raise ValueError("That folder doesn't exist: " + folder)
        else:
            folder = os.path.join(self.saved, "wildcard_mixes")
        return os.path.join(folder, MIX_SUB)

    def write_mix_files(self, folder, files):
        out = self.mix_folder(folder)
        os.makedirs(out, exist_ok=True)
        n = 0
        for f in (files or [])[:50]:
            name = str(f.get("name", ""))
            if not MIX_NAME.fullmatch(name):
                raise ValueError("Bad mix name: " + name[:80])
            lines = [" ".join(str(l).split()) for l in (f.get("lines") or [])[:5000]]
            lines = [l for l in lines if l]
            if not lines:
                continue
            p = os.path.join(out, name + ".txt")
            tmp = p + ".tmp"
            with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
                fh.write("\n".join(lines) + "\n")
            os.replace(tmp, p)
            n += 1
        return {"folder": out, "written": n}

    def release_check(self):
        req = urllib.request.Request(RELEASE_API, headers={"User-Agent": "Guyanonymous-Drop-and-Create", "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            d = json.load(r)
        return {"latest": d.get("tag_name") or d.get("name"), "url": d.get("html_url"), "have": self.meta.get("release")}

    # ---------- one entry point for both servers ----------
    def handle(self, method, path, query, body):
        """Returns (status, object). path is the part after /api/."""
        try:
            if path == "meta":
                return 200, {"ready": self.index_ok(), "meta": self.meta if self.loaded else None,
                             "saved_dir": self.saved, "wildcards_dir": self.wildcards, "app_version": APP_VERSION,
                             "mix_dirs": self.mix_dirs, "mix_default": self.mix_folder("")}
            if path == "lists_state":
                return 200, self.lists_state()
            if path == "update_lists" and method == "POST":
                return 200, self.update_lists()
            if path == "backup":
                return 200, self.backup()
            if path == "restore" and method == "POST":
                return 200, self.restore(body)
            if self.job["state"] == "working" and not self.index_ok():
                return 503, {"error": "The new lists are being read. Try again in a minute."}
            self.ensure()
            if path == "subjects":
                mid = query.get("menu", "")
                if not re.fullmatch(r"\w+", mid):
                    return 400, {"error": "bad menu"}
                return 200, json.load(open(os.path.join(self.index, "subjects", mid + ".json"), encoding="utf-8"))
            if path in ("makers", "addons"):
                return 200, json.load(open(os.path.join(self.index, path + ".json"), encoding="utf-8"))
            if path == "browse":
                mod = query.get("module", "")
                if not re.fullmatch(r"\w+", mod):
                    return 400, {"error": "bad module"}
                path = os.path.join(self.index, "browse", mod + ".json")
                if not os.path.exists(path):   # older lists don't have this module
                    return 200, {}
                return 200, json.load(open(path, encoding="utf-8"))
            if path == "list":
                return 200, self.get_list(query.get("name", ""))
            if path == "lists" and method == "POST":
                names = (body or {}).get("names", [])[:400]
                return 200, {n: self.get_list(n) for n in names}
            if path == "search":
                return 200, self.search(query.get("q", ""), query.get("adult") == "1")
            if path == "search_lines":
                mods = [m for m in query.get("modules", "").split(",") if re.fullmatch(r"\w+", m)]
                return 200, self.search_lines(query.get("q", ""), query.get("adult") == "1", mods)
            if path == "files":
                return 200, self.list_files()
            if path == "file":
                return 200, self.read_file(query.get("name", ""))
            if path == "save" and method == "POST":
                b = body or {}
                lines = b.get("lines") or [b.get("text", "")]
                return 200, self.save(b.get("file", ""), lines, b.get("mode", "append"), b.get("recipes"))
            if path == "store":
                if method == "POST":
                    return 200, self.store_put((body or {}).get("kind", ""), (body or {}).get("data", {}))
                return 200, self.store_get(query.get("kind", ""))
            if path == "mixfiles" and method == "POST":
                b = body or {}
                return 200, self.write_mix_files(b.get("dir", ""), b.get("files", []))
            if path == "mixfolder":
                return 200, {"folder": self.mix_folder(query.get("dir", ""))}
            if path == "rebuild" and method == "POST":
                self.rebuild()
                return 200, {"ok": True, "meta": self.meta}
            if path == "release_check":
                return 200, self.release_check()
            return 404, {"error": "unknown endpoint " + path}
        except ValueError as e:
            return 400, {"error": str(e)}
        except Exception as e:  # report, don't crash the server
            return 500, {"error": f"{type(e).__name__}: {e}"}
