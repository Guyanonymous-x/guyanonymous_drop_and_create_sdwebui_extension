"""Build the Drop and Create index from an unzipped Guyanonymous' Wildcards 2027 folder.

Reads the wildcards folder (never writes to it) and writes wildcards_index/:
  meta.json            release, counts, menus with subject counts, add-ons
  names.json           name -> [path, lines, distinct lines, flags]  (flags: 'a' = 19+)
  subjects/<menu>.json  subjects shown in each menu
  browse/<module>.json  folder -> list names (for Browse everything)
  makers.json          person makers parsed into kind / options / age band
  addons.json          lists offered as add-ons (style, camera, setting, action)

Usage: python tools/build_index.py [--wildcards DIR] [--out DIR] [--taxonomy FILE]
Standard library only, so it runs both standalone and inside Forge.
"""
import argparse, json, os, re, sys, time
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
INDEX_VERSION = 1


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
    for k, nm in enumerate(sorted(names)):
        lines = read_lines(os.path.join(src, paths[nm]))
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
    log(f"read all in {time.time()-t0:.1f}s; unknown calls: {len(unknown)}")

    # 3. 19+ flags. A list is 19+ if it sits in an adult folder, has an adult word in its name,
    #    or every one of its lines calls a 19+ list.
    afold = [f.rstrip("/") + "/" for f in tax["adult_folders"]]
    atok = set(tax["adult_name_tokens"])
    adult = set()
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
            if rl and all(any(x in adult for x in r) for r in rl.values()):
                adult.add(nm)
                changed = True
    by_mod = Counter(paths[n].split("/")[0] for n in adult)
    log(f"19+ lists: {len(adult)} ({dict(by_mod)}) after {rounds} rounds")

    os.makedirs(os.path.join(a.out, "subjects"), exist_ok=True)
    os.makedirs(os.path.join(a.out, "browse"), exist_ok=True)

    def dump(rel, obj):
        with open(os.path.join(a.out, rel), "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))

    dump("names.json", {nm: v + (["a"] if nm in adult else []) for nm, v in info.items()})

    # 4. Subjects: families (X with X_short/_medium/_long), plus entry _prompt and _scene lists.
    def first_text(nm, limit=140):
        if nm not in calls or not calls[nm]:
            return ""
        l = next(iter(calls[nm]))
        l = re.sub(r"\$\{[^}]*\}", "", l)
        for r in sorted(calls[nm][l], key=len, reverse=True):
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

    # labels: strip prefixes shared by many subjects in the same folder
    by_folder = defaultdict(list)
    for b in subjects:
        by_folder[os.path.dirname(paths[b])].append(b)
    for folder, bs in by_folder.items():
        toks = {b: b.split("_") for b in bs}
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
            if core and core[-1] in ("prompt", "scene"):
                core = core[:-1]
            subjects[b]["l"] = prettify(core) or prettify(t)
            if strip[b]:
                subjects[b]["t"] = " ".join(t[: strip[b]])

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
        m["count"] = n
        m["adult_count"] = sum(1 for x in out for s in x["items"] if s.get("a"))
        menus_meta.append(m)
        log(f"menu {menu['id']}: {n} subjects in {len(out)} folders")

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
           "traits", "named", "nobuild"]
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
        fold = ad["folder"].rstrip("/") + "/"
        rx = re.compile(ad["match"]) if ad.get("match") else None
        items = defaultdict(list)
        for nm, p in paths.items():
            if p.startswith(fold) and (rx is None or rx.search(nm)):
                items[os.path.dirname(p)].append(nm)
        addons.append({"id": ad["id"], "label": ad["label"],
                       "groups": [{"g": g, "items": sorted(v)} for g, v in sorted(items.items())]})
    dump("addons.json", addons)

    rel = "unknown"
    readme = os.path.join(src, "README_Guyanonymous_Wildcards_2027.txt")
    if os.path.exists(readme):
        m = re.search(r"v(\d+\.\d+)", open(readme, encoding="utf-8", errors="replace").readline())
        if m:
            rel = "v" + m.group(1)
    meta = {"index_version": INDEX_VERSION, "release": rel, "built": time.strftime("%Y-%m-%d %H:%M"),
            "source": src, "lists": len(names), "adult_lists": len(adult), "subjects": len(subjects),
            "unknown_calls": sorted(unknown)[:50], "modules": modules, "menus": menus_meta}
    dump("meta.json", meta)
    log(f"done in {time.time()-t0:.1f}s -> {a.out}")


if __name__ == "__main__":
    main()
