"""Drop and Create core: reads the wildcards index and lists, and saves prompts.

Used by serve.py (standalone app) and by the Forge Neo extension, so both answer the same API.
Never changes the lists. Writes inside the saved-prompts folder, and mix files ("Pick several" in
wildcard form) only in a dc_mixes folder inside the folder the user chose for them.
"""
import json, os, re, subprocess, sys, threading, time, urllib.request
from collections import Counter, OrderedDict

VAR_RX = re.compile(r"\$\{(\w+)(=([^{}]*))?\}")
SAFE_FILE = re.compile(r"^[A-Za-z0-9 _\-.()]+$")
MIX_NAME = re.compile(r"[a-z0-9_]{1,80}")
STORES = ("presets", "uber", "history", "mixes")
# Drop and Create's version is the Wildcards 2027 release it is made for.
# Change both together when moving to a new release.
APP_VERSION = "v3.1.4"
MIX_SUB = "dc_mixes"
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
        self.cache = OrderedDict()
        self.names = {}
        self.meta = {}
        self.search_rows = []
        self.loaded = False
        self.load()

    # ---------- index ----------
    def index_ok(self):
        return os.path.exists(os.path.join(self.index, "meta.json")) and os.path.exists(os.path.join(self.index, "names.json"))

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
            a = any(self.is_adult(r) for r in self._refs_of(parts))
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
                return 200, json.load(open(os.path.join(self.index, "browse", mod + ".json"), encoding="utf-8"))
            if path == "list":
                return 200, self.get_list(query.get("name", ""))
            if path == "lists" and method == "POST":
                names = (body or {}).get("names", [])[:400]
                return 200, {n: self.get_list(n) for n in names}
            if path == "search":
                return 200, self.search(query.get("q", ""), query.get("adult") == "1")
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
