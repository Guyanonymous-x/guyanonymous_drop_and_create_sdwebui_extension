"""Build the Drop and Create index from an unzipped Guyanonymous' Wildcards 2027 folder.

Reads the wildcards folder (never writes to it) and writes wildcards_index/:
  meta.json            release, counts, menus with subject counts, add-ons
  names.json           name -> [path, lines, distinct lines, flags]  (flags: 'a' = 19+)
  subjects/<menu>.json  subjects shown in each menu
  browse/<module>.json  folder -> list names (for Browse everything)
  makers.json          person makers parsed into kind / options / age band
  addons.json          lists offered as add-ons (style, camera, setting, action)
  text/<module>.z      every distinct line with its list's name, for "Search inside the lists"
                       (blocks of about 1 MB, each zlib-compressed after its length in 4 bytes)

Usage: python tools/build_index.py [--wildcards DIR] [--out DIR] [--taxonomy FILE]
Standard library only, so it runs both standalone and inside Forge.
"""
import argparse, json, os, re, sys, time, zlib
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
INDEX_VERSION = 2


def read_lines(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        return [l.rstrip("\r\n") for l in f if l.strip() and not l.lstrip().startswith("#")]


def parse_refs(line, names):
    """Return the list names called in a line. Names may contain '__', so the longest known name wins."""
    out, i, n = [], 0, len(line)
    while True:
        p = line.find("__", i)
        if p < 0:
            break
        start = p + 2
        best = None
        q = line.find("__", start)
        while q >= 0:
            cand = line[start:q]
            if not cand or " " in cand:
                break
            if cand in names:
                best = q
            q = line.find("__", q + 1)
        if best is None:
            q = line.find("__", start)
            if q < 0:
                break
            cand = line[start:q]
            if cand and " " not in cand and re.fullmatch(r"[A-Za-z0-9_\-/.]+", cand):
                out.append(cand)  # unknown name, kept so it can be reported
            i = q + 2 if cand and " " not in cand else start
            continue
        out.append(line[start:best])
        i = best + 2
    return out


# Names that say where a scene is from before what it shows: cities_na_ny_e1_pl_harbor, hr_cca3_pl_march_1977.
SCENE_RX = re.compile(r"^(?:cities_na_[a-z]+|hr_[a-z0-9]+|ferries_[a-z]+)_(?:(?:e\d+|now)_)?(?:pl|s|h|f|look)_(.+)$")

# When a subject is set. Sort key and label, from the years or period words in a list's name or first line.
PERIODS = [("prehistory", -9, "Prehistory"), ("ancient", -8, "Ancient"), ("medieval", -7, "Medieval"),
           ("f2050", 2050, "Around 2050"), ("f2125", 2125, "Around 2125"), ("f3025", 3025, "Around 3025"),
           ("near_future", 2050, "Around 2050"), ("today", 2030, "Today"), ("now", 2030, "Today")]


def era_of_year(year):
    if year < 500:
        return -8, "Ancient"
    if year < 1500:
        return -7, "Medieval"
    if year < 1800:
        return 1500, "1500s to 1700s"
    if year < 1850:
        return 1800, "1800s"
    return year // 10 * 10, f"{year // 10 * 10}s"


def era_from_name(name):
    for word, order, label in PERIODS:
        if re.search(rf"(^|_){word}(_|$)", name):
            return order, label
    found = re.search(r"(?:^|_)(1[0-9]\d\d|20[0-2]\d)s?(?:_|$)", name)
    return era_of_year(int(found.group(1))) if found else None


def era_from_text(text):
    if re.search(r"\b(present-day|today)\b", text, re.I):
        return 2030, "Today"
    found = re.search(r"\b(1[0-9]\d\d|20[0-2]\d)s?\b", text)
    return era_of_year(int(found.group(1))) if found else None


def prettify(tokens):
    words = " ".join(tokens).replace("  ", " ").strip()
    return words[:1].upper() + words[1:] if words else ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wildcards", default=os.path.join(ROOT, "wildcards"))
    ap.add_argument("--out", default=os.path.join(ROOT, "wildcards_index"))
    ap.add_argument("--taxonomy", default=os.path.join(ROOT, "data", "taxonomy.json"))
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()
    log = (lambda *x: None) if a.quiet else (lambda *x: print(*x, flush=True))
    t0 = time.time()
    src = os.path.abspath(a.wildcards)
    tax = json.load(open(a.taxonomy, encoding="utf-8"))

    # 1. Walk the lists. First file in sorted path order wins for a duplicated name.
    paths = {}
    dup = 0
    for dp, dns, fns in os.walk(src):
        dns.sort()
        for fn in sorted(fns):
            if not fn.lower().endswith(".txt") or fn.startswith("README"):
                continue
            rel = os.path.relpath(os.path.join(dp, fn), src).replace("\\", "/")
            nm = fn[:-4]
            if nm in paths:
                dup += 1
                continue
            paths[nm] = rel
    # sorted path order (not walk order) decides duplicates
    allfiles = defaultdict(list)
    for dp, dns, fns in os.walk(src):
        for fn in fns:
            if fn.lower().endswith(".txt") and not fn.startswith("README"):
                allfiles[fn[:-4]].append(os.path.relpath(os.path.join(dp, fn), src).replace("\\", "/"))
    for nm, ps in allfiles.items():
        if len(ps) > 1:
            paths[nm] = sorted(ps)[0]
    names = set(paths)
    log(f"lists: {len(names)} names ({dup} duplicate files) in {time.time()-t0:.1f}s")

    # 2. Read every list once: counts and calls.
    info = {}
    calls = {}
    unknown = Counter()
    ordered = sorted(names)
    readers = ThreadPoolExecutor(8)  # opening the files is the slow part, so a few are read at once

    def read_block(block):
        return [read_lines(os.path.join(src, paths[nm])) for nm in block]

    def all_lines():
        blocks = [ordered[i:i + 250] for i in range(0, len(ordered), 250)]
        for start in range(0, len(blocks), 32):  # a window at a time, to keep memory low
            for got in readers.map(read_block, blocks[start:start + 32]):
                yield from got

    for k, (nm, lines) in enumerate(zip(ordered, all_lines())):
        c = Counter(lines)
        refs_per_line = {}
        for l in c:
            r = parse_refs(l, names) if "__" in l else []
            refs_per_line[l] = r
            for x in r:
                if x not in names:
                    unknown[x] += 1
        info[nm] = [paths[nm], len(lines), len(c)]
        calls[nm] = refs_per_line
        if k % 40000 == 0 and k:
            log(f"  read {k} lists ({time.time()-t0:.0f}s)")
    readers.shutdown()
    log(f"read all in {time.time()-t0:.1f}s; unknown calls: {len(unknown)}")

    # 3. 19+ flags. A list is 19+ if it sits in an adult folder, has an adult word in its name,
    #    or every one of its lines has explicit wording or calls a 19+ list.
    afold = [f.rstrip("/") + "/" for f in tax["adult_folders"]]
    atok = set(tax["adult_name_tokens"])
    adult = set()
    words = re.compile(tax["adult_words"], re.I) if tax.get("adult_words") else None
    explicit = {}  # list name -> its lines with explicit wording
    if words:
        for nm, rl in calls.items():
            if words.search("\n".join(rl)):  # the whole list at once first; most have none
                explicit[nm] = {l for l in rl if words.search(l)}
    for nm in names:
        p = paths[nm]
        if any(p.startswith(f) for f in afold) or atok & set(nm.split("_")):
            adult.add(nm)
    changed = True
    rounds = 0
    while changed:
        changed = False
        rounds += 1
        for nm in names:
            if nm in adult:
                continue
            rl = calls[nm]
            own = explicit.get(nm, ())
            if rl and all(l in own or any(x in adult for x in r) for l, r in rl.items()):
                adult.add(nm)
                changed = True
    by_mod = Counter(paths[n].split("/")[0] for n in adult)
    log(f"19+ lists: {len(adult)} ({dict(by_mod)}) after {rounds} rounds")

    os.makedirs(os.path.join(a.out, "subjects"), exist_ok=True)
    os.makedirs(os.path.join(a.out, "browse"), exist_ok=True)
    os.makedirs(os.path.join(a.out, "text"), exist_ok=True)

    def dump(rel, obj):
        with open(os.path.join(a.out, rel), "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))

    dump("names.json", {nm: v + (["a"] if nm in adult else []) for nm, v in info.items()})

    # 4. Subjects: families (X with X_short/_medium/_long), plus entry _prompt and _scene lists.
    def first_text(nm, limit=140):
        if nm not in calls or not calls[nm]:
            return ""
        l = next(iter(calls[nm]))
        refs = calls[nm][l]
        l = re.sub(r"\$\{[^}]*\}", "", l)
        for r in sorted(refs, key=len, reverse=True):
            l = l.replace("__" + r + "__", "…")
        l = re.sub(r"(…\s*){2,}", "… ", l).strip()
        return l[:limit] + ("…" if len(l) > limit else "")

    LEN = ("short", "medium", "long")
    fam = {}
    for nm in names:
        m = re.match(r"^(.+)_(short|medium|long)$", nm)
        if m and m.group(1) in names:
            fam.setdefault(m.group(1), set()).add(m.group(2))
    member = set()
    for b, ls in fam.items():
        for s in ls:
            member.add(f"{b}_{s}")
        for s in ("vis_medium", "vis_long", "named", "prompt"):
            member.add(f"{b}_{s}")
    subjects = {}
    for b, ls in fam.items():
        subjects[b] = {"id": b, "k": "f", "len": "".join(x[0] for x in LEN if x in ls)}
    called_by_prompt = set()
    for nm in names:
        if nm.endswith("_prompt") or nm.endswith("_scene"):
            for r in calls[nm].values():
                called_by_prompt.update(r)
    for nm in names:
        if nm in member or nm in subjects:
            continue
        if nm.endswith("_prompt"):
            subjects[nm] = {"id": nm, "k": "p"}
        elif nm.endswith("_scene") and nm not in called_by_prompt:
            subjects[nm] = {"id": nm, "k": "s"}
    for b, s in subjects.items():
        if s["k"] == "f":
            v = "".join(x for x, suf in (("m", "_vis_medium"), ("l", "_vis_long")) if b + suf in names)
            if v:
                s["vis"] = v
            if b + "_named" in names:
                s["nm"] = 1
            if b + "_prompt" in names:
                s["pr"] = 1
            s["pv"] = first_text(b + "_" + ("short" if "s" in s["len"] else LEN["sml".index(s["len"][0])]))
        else:
            s["pv"] = first_text(b)
        if b in adult:
            s["a"] = 1

    # 4b. "Show": the same thing in different shots (a place empty, framed or with people; a pub crawl
    #     with one person, a pair, a group or a crowd) is one subject with a choice of views.
    views = [v[0] for v in tax.get("views", [])]
    view_rx = re.compile(r"^(.+)_(" + "|".join(views) + r")_(?:prompt|scene)$") if views else None
    level_rx = re.compile(r"^(graphic_.+?)_l([1-6])((?:_.+)?)_(prompt|scene)$")
    sets = defaultdict(dict)
    for b, s in subjects.items():
        flag = b in adult
        level = level_rx.match(b)
        if level:
            sets[(level.group(1) + level.group(3) + "_" + level.group(4), flag)]["l" + level.group(2)] = b
            continue
        view = view_rx.match(b) if view_rx else None
        if view:
            sets[(view.group(1), flag)][view.group(2)] = b
        elif s["k"] == "f":
            sets[(b, flag)]["desc"] = b
        elif b.endswith("_prompt"):
            sets[(b[:-7], flag)]["main"] = b
    order = {v: i for i, v in enumerate(["desc", "main"] + views + ["l1", "l2", "l3", "l4", "l5", "l6"])}
    for (base, _), have in sets.items():
        if len(have) < 2:
            continue
        toks = sorted(have, key=order.get)
        keep = subjects[have[toks[0]]]
        keep["v"] = [[t, have[t]] for t in toks if t != "desc"]
        keep["base"] = base
        for t in toks[1:]:
            del subjects[have[t]]

    # 4c. Where and when: the city, and the era the subject is set in. "New" marks, and plain search text.
    cities = tax.get("cities", {})
    eras = defaultdict(Counter)
    for b, s in subjects.items():
        m = re.match(r"^cities_na_([a-z]+)_(?:(e\d+|now)_)?", b)
        if m:
            s["city"] = m.group(1)
            s["_en"] = m.group(2) or "now"
            if s["_en"] != "now":
                got = era_from_text(s["pv"])
                if got and got[0] != 2030:
                    eras[(m.group(1), m.group(2))][got] += 1
    kinds = {"pl": "place", "h": "house", "f": "fest", "s": "life", "people": "people"}
    for b, s in subjects.items():
        if "city" in s:
            code, en = s["city"], s.pop("_en")
            own = era_from_text(s["pv"]) if en != "now" else None
            era = (2030, "Today") if en == "now" else own if own and own[0] != 2030 else \
                (eras[(code, en)].most_common(1)[0][0] if eras[(code, en)] else None)
            s["w"] = cities.get(code, code)
            part = next((kinds[t] for t in b.split("_")[3:6] if t in kinds), None)
            if part:
                s["kd"] = part
            del s["city"]
        else:
            era = era_from_name(b)
        if era:
            s["e"] = list(era)
    rel = "unknown"
    readme = os.path.join(src, "README_Guyanonymous_Wildcards_2027.txt")
    if os.path.exists(readme):
        m = re.search(r"v(\d+\.\d+)", open(readme, encoding="utf-8", errors="replace").readline())
        if m:
            rel = "v" + m.group(1)
    tax_new = {}
    new_file = os.path.join(os.path.dirname(os.path.abspath(a.taxonomy)), "new_lists.json")
    if os.path.exists(new_file):
        tax_new = json.load(open(new_file, encoding="utf-8"))
    for release, part in tax_new.items():
        if rel != "unknown" and [int(x) for x in release[1:].split(".")] > [int(x) for x in rel[1:].split(".")]:
            continue  # lists older than that release
        folders = tuple(f.rstrip("/") + "/" for f in part["folders"])
        single = set(part["names"])
        for b, s in subjects.items():
            if (paths[b].startswith(folders) if folders else False) or b in single:
                s["new"] = release

    # labels: strip prefixes shared by many subjects in the same folder
    by_folder = defaultdict(list)
    for b in subjects:
        by_folder[os.path.dirname(paths[b])].append(b)
    for folder, bs in by_folder.items():
        toks = {b: re.sub(r"_l[1-6](?=_)", "", subjects[b].get("base", b)).split("_") for b in bs}
        strip = {b: 0 for b in bs}
        for depth in range(3):
            cnt = Counter(tuple(t[: strip[b] + 1]) for b, t in toks.items() if len(t) > strip[b] + 1)
            if len(bs) < 4:
                break
            moved = False
            for b, t in toks.items():
                key = tuple(t[: strip[b] + 1])
                if len(t) > strip[b] + 1 and cnt[key] >= max(3, 0.25 * len(bs)) and len(t[strip[b]]) <= 10:
                    strip[b] += 1
                    moved = True
            if not moved:
                break
        for b in bs:
            t = toks[b]
            core = t[strip[b]:]
            scene = SCENE_RX.match("_".join(t))
            if scene:  # the city, group or fleet is shown by its folder and the era by its badge
                core, strip[b] = scene.group(1).split("_"), 0
            if core and core[-1] in ("prompt", "scene"):
                core = core[:-1]
            subjects[b]["l"] = prettify(core) or prettify(t)
            if strip[b]:
                subjects[b]["t"] = " ".join(t[: strip[b]])
            subjects[b].pop("base", None)

    # 5. Menus.
    menus_meta = []
    for menu in tax["menus"]:
        inc = [p.rstrip("/") + "/" for p in menu["include"]]
        exc = [p.rstrip("/") + "/" for p in menu.get("exclude", [])]
        groups = defaultdict(list)
        for b, s in subjects.items():
            p = paths[b]
            if any(p.startswith(x) for x in inc) and not any(p.startswith(x) for x in exc):
                g = os.path.dirname(p)
                groups[g].append(s)
        out = []
        for g in sorted(groups):
            items = sorted(groups[g], key=lambda s: s["l"].lower())
            out.append({"g": g, "items": items})
        n = sum(len(x["items"]) for x in out)
        dump(f"subjects/{menu['id']}.json", out)
        m = {k: v for k, v in menu.items() if k not in ("include", "exclude")}
        m["new_count"] = sum(1 for x in out for s in x["items"] if s.get("new") and (menu.get("adult") or not s.get("a")))
        m["count"] = n
        m["adult_count"] = sum(1 for x in out for s in x["items"] if s.get("a"))
        menus_meta.append(m)
        log(f"menu {menu['id']}: {n} subjects in {len(out)} folders")

    shown = [p.rstrip("/") + "/" for menu in tax["menus"] for p in menu["include"]]
    left = Counter("/".join(paths[b].split("/")[:3]) for b in subjects if not paths[b].startswith(tuple(shown)))
    if left:
        log(f"in no menu: {sum(left.values())} subjects in {len(left)} folders: {left.most_common(12)}")

    # 5b. One text file per module, for "Search inside the lists": name, tab, line. 19+ lists start with "!".
    for old in os.listdir(os.path.join(a.out, "text")):
        os.remove(os.path.join(a.out, "text", old))
    by_module = defaultdict(list)
    for nm in ordered:
        by_module[paths[nm].split("/")[0]].append(nm)
    for mod, members in by_module.items():
        block, size = [], 0
        with open(os.path.join(a.out, "text", mod + ".z"), "wb") as f:
            def flush():
                packed = zlib.compress("".join(block).encode("utf-8"), 3)
                f.write(len(packed).to_bytes(4, "big") + packed)
                block.clear()
            for nm in members:
                own = explicit.get(nm, ())
                for l, r in calls[nm].items():
                    if r and len(re.sub(r"__\S+?__", "", l)) <= 12:
                        continue  # only calls other lists
                    block.append(("!" if nm in adult or l in own or any(x in adult for x in r) else "") + f"{nm}\t{l}\n")
                    size += len(block[-1])
                if size > 1 << 20:
                    flush()
                    size = 0
            if block:
                flush()

    # 6. Browse tree per module.
    tree = defaultdict(lambda: defaultdict(list))
    for nm, p in paths.items():
        mod = p.split("/")[0]
        tree[mod][os.path.dirname(p)].append(nm)
    modules = []
    for mod in sorted(tree):
        dump(f"browse/{mod}.json", {f: sorted(v) for f, v in sorted(tree[mod].items())})
        modules.append({"id": mod, "lists": sum(len(v) for v in tree[mod].values()),
                        "adult": mod in ("adult", "medical_graphic")})

    # 7. Person makers.
    mk_rx = re.compile(r"^(f|m|any)_create_random_(.+)$")
    OPT = ["apparent_age", "unlinked", "nude", "topless", "bottomless", "w_clothes", "short", "medium", "long",
           "traits", "named", "nobuild", "nohairstyle", "20up"]
    makers = []
    for nm in names:
        m = mk_rx.match(nm)
        if not m:
            continue
        rest = m.group(2)
        opts = []

        def strip_opts(rest):
            changed = True
            while changed:
                changed = False
                for o in OPT:
                    if rest.endswith("_" + o):
                        opts.append(o)
                        rest = rest[: -len(o) - 1]
                        changed = True
            return rest

        # Options can come after the age too (..._w_clothes_short_age25_34_named).
        rest = strip_opts(rest)
        age = None
        am = re.search(r"_age(\d+)_(\d+)$", rest)
        if am:
            age = f"{am.group(1)}-{am.group(2)}"
            rest = rest[: am.start()]
        rest = strip_opts(rest)
        makers.append({"n": nm, "kind": rest, "o": sorted(opts), "age": age, "a": 1 if nm in adult else 0})
    dump("makers.json", makers)
    log(f"makers: {len(makers)}")

    # 8. Add-ons.
    addons = []
    for ad in tax.get("addons", []):
        items = defaultdict(list)
        for part in [ad] + ad.get("more", []):
            fold = part["folder"].rstrip("/") + "/"
            rx = re.compile(part["match"]) if part.get("match") else None
            for nm, p in paths.items():
                if p.startswith(fold) and (rx is None or rx.search(nm)):
                    items[os.path.dirname(p)].append(nm)
        addons.append({"id": ad["id"], "label": ad["label"],
                       "groups": [{"g": g, "items": sorted(v)} for g, v in sorted(items.items())]})
    dump("addons.json", addons)

    meta = {"index_version": INDEX_VERSION, "release": rel, "built": time.strftime("%Y-%m-%d %H:%M"),
            "source": src, "lists": len(names), "adult_lists": len(adult), "subjects": len(subjects),
            "unknown_calls": sorted(unknown)[:50], "modules": modules, "menus": menus_meta,
            "views": tax.get("views", []), "folders": tax.get("folders", {}), "new_since": tax.get("new_since", "")}
    dump("meta.json", meta)
    log(f"done in {time.time()-t0:.1f}s -> {a.out}")


if __name__ == "__main__":
    main()
