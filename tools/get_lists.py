"""Download Guyanonymous' Wildcards 2027 lists into a wildcards folder.

    python tools/get_lists.py [wildcards folder]

Gets the 25 module zips of the release this version of Drop and Create is made for from Guy's
GitHub releases page, checks each against its known checksum, and unzips them. About 195 MB to
download; about 1.7 GB once unzipped. If it stops part way, run it again: finished downloads are kept
until everything is unzipped. Only Python's standard library is used.
"""
import hashlib
import os
import shutil
import sys
import time
import urllib.request
import zipfile

RELEASE = "v6.0"
BASE = f"https://github.com/Guyanonymous-x/guyanonymous_wildcards_2027/releases/download/{RELEASE}/"
P = "Guyanonymous_Wildcards_2027_"
# name, size, sha256 (from the release page)
FILES = [
    (P + "Adult_v6.0.zip", 8828223, "fe7fa0186511e5aa959112dd02bc8dbb419336c7e7e656666f0102400e9dc353"),
    (P + "Animals_v6.0.zip", 434766, "51ea94107e0194320da6c847c10903fb1ab9a1a097320e6dd3cdaf20a272ab46"),
    (P + "CORE_Clothing_v6.0.zip", 41375122, "e86332ee8970b5ec44b82230607faeb4526423af62faf7617f3168869e56de10"),
    (P + "CORE_Helpers_v6.0.zip", 3880813, "92952aa26d53632f78ec55123bdfb8aed34dc0bc4ecdba86e43f4006333d22c3"),
    (P + "CORE_People_v6.0.zip", 25059209, "7ec75500c1e7960ba8ba5647cc63df86251e9e2d3666775c0b83909161748478"),
    (P + "Cities_NorthAmerica_v6.0.zip", 16610738, "d45ba94bd7235e6c67f9ed6303cdc5aaea69822afdd622603f29cc4da9ae96b1"),
    (P + "Everyday_Places_v6.0.zip", 18512559, "af69cc102c7c78439c67a1b2a558ef33bd09b798c3b0925e7ab4a04bda8cb69b"),
    (P + "Faiths_v6.0.zip", 12851077, "80cc0d238631dc14dd213419725441782f3720fedf19a7a8c17cccf17df1488e"),
    (P + "Fashion_v6.0.zip", 158081, "80b7e9f3b827c9776cc7e08b77b61072d263c184a196cea967c239c8a716173e"),
    (P + "Ferries_v6.0.zip", 760130, "9ad63ef0251d1b58c3844ef9a56cd94298040391028e94447fd8b6b9f535e37c"),
    (P + "Genres_v6.0.zip", 4322971, "dd1930c2fbae6a04eac0a457d61bff9b8e311b322f4ccb971c970b8e1917bf26"),
    (P + "GuysStyles_v6.0.zip", 214288, "705b1511abe377c259e39e7df4caa02cc403fefb0f9df611cf8a663005542610"),
    (P + "HumanRights_v6.0.zip", 3227234, "9edc730b88a7800fc658e6037a8f702fb42dcabe5cdb07e7e8842ea43209e895"),
    (P + "Jobs_v6.0.zip", 6074041, "58085ff8ff8c54c59d5d455964b954957c5e91c60a0d001213f35cc53a74ff95"),
    (P + "Lairs_v6.0.zip", 2218700, "7e3fca7a2c9c38ee0f349fccad851814c669282097c56df368b132082255cb78"),
    (P + "Medical_Graphic_v6.0.zip", 2805491, "9ed6c582bcbe5c225d41616b24eaae685d8998b94b1f977a016a59645342532f"),
    (P + "Medical_v6.0.zip", 1419541, "3a76a8bb961a411a0339b19e43dff74ad4aa3721a296811787a86a89ecbdcbc0"),
    (P + "Objects_v6.0.zip", 12750609, "f8ccf76270eb2db0c5e2b38bc1bf0924ef4c65133685ea4c0c991858fa7b4e79"),
    (P + "Odd_Places_v6.0.zip", 2840025, "ac28e88ce2040190a8cdda37330574a9d843dd3f609117003d8b0ff1340901af"),
    (P + "RaiseTheBar_v6.0.zip", 5196386, "e8157201a4237eeaf5d8b3f263f03bcd063cb92b2d67fcb0f86ea3964ea55d82"),
    (P + "Toys_v6.0.zip", 3363077, "817451e2d0f548e23b5d303700f348ef894b30aa3838fac6c7bb520c6805c620"),
    (P + "Vehicles_v6.0.zip", 11263101, "7bde83023fcbd36d86af217cb1cbf1fbef29afe1f24ce22776d0c2e29fb6e3e3"),
    (P + "Vice_v6.0.zip", 1918710, "2c330435131d34cca8232e98cef5a27f1e37ad8b8fe8d8f95cd385e628d93cd6"),
    (P + "Weapons_v6.0.zip", 2394146, "e99b5002b99167e518c8bf29c89d0c035c2790b9293dc557a22ad6a374b18bfc"),
    (P + "Wrestling_v6.0.zip", 5262324, "b40dec1c8c9d7c67666dc21c45891e5d52ba5e6ac0a105889afac99f01a2f2d4"),
    ("README_Guyanonymous_Wildcards_2027.txt", 38079, "8ee000bf1460db1a2f4d9be7c6892a3865985805e3f8ea67add8188593f41c12"),
]
README = "README_Guyanonymous_Wildcards_2027.txt"


def have_lists(dest):
    """True when dest holds an unzipped release (the index builder needs Guy's README)."""
    return os.path.isfile(os.path.join(dest, README))


def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _download(name, size, sha, folder, log):
    path = os.path.join(folder, name)
    if os.path.isfile(path) and os.path.getsize(path) == size and _sha256(path) == sha:
        return path
    req = urllib.request.Request(BASE + name, headers={"User-Agent": "Guyanonymous-Drop-and-Create"})
    tmp = path + ".part"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
            break
        except OSError as e:
            if attempt == 2:
                raise RuntimeError(f"Could not download {name}: {e}")
            log(f"  retrying {name} ({e})")
            time.sleep(3)
    if os.path.getsize(tmp) != size or _sha256(tmp) != sha:
        os.remove(tmp)
        raise RuntimeError(f"{name} did not match its checksum. Try again later.")
    os.replace(tmp, path)
    return path


def _progress(total, log):
    """Counts unzipped files, and says how far it is every 5% or every minute."""
    start = said = time.time()
    count = last = 0

    def step():
        nonlocal count, last, said
        count += 1
        now = time.time()
        if count < total and (count - last) * 20 < total and now - said < 60:
            return
        last, said = count, now
        left = (now - start) / count * (total - count)
        log(f"  {count / total:4.0%}  unzipped" + (f", about {left / 60:.0f} minutes left" if left >= 90 else ""))
    return step


def _rename(old, new):
    """Rename a folder, waiting a little if something (a virus scanner, an open file) holds it for a moment."""
    for wait in (1, 2, 4, 8, 15, 0):
        try:
            return os.replace(old, new)
        except PermissionError:
            if not wait:
                raise
            time.sleep(wait)


def _unzip(path, dest, step=None):
    root = os.path.normpath(dest)
    with zipfile.ZipFile(path) as zf:
        for m in zf.infolist():
            p = os.path.normpath(os.path.join(root, m.filename))
            if not p.startswith(root + os.sep):
                raise RuntimeError(f"Unsafe path in {os.path.basename(path)}: {m.filename}")
        for m in zf.infolist():
            zf.extract(m, root)
            if step:
                step()


def _move_aside(dest, log):
    """Make room for the release at dest without losing anything already there.

    A folder with files in it (for example someone's own lists) is renamed to
    <dest>_old_<date and time>; an empty folder is removed. Nothing is deleted.
    Returns the new name of a folder it kept.
    """
    if not os.path.isdir(dest):
        return
    if not os.listdir(dest):
        os.rmdir(dest)
        return
    old = f"{dest}_old_{time.strftime('%Y-%m-%d_%H%M%S')}"
    n = 2
    while os.path.exists(old):
        old = f"{dest}_old_{time.strftime('%Y-%m-%d_%H%M%S')}_{n}"
        n += 1
    _rename(dest, old)
    log(f"Your files in {dest} were kept: that folder is now {old}")
    return old


def get_lists(dest, log=print, replace=False):
    """Download and unzip the release into dest. Does nothing if dest already has lists, unless replace is
    set ("Get the new lists" in Settings): then the folder there now is kept beside it under another name."""
    dest = os.path.abspath(dest)
    if have_lists(dest) and not replace:
        return False
    parent = os.path.dirname(dest)
    cache = os.path.join(parent, "wildcards_download")
    work = dest + "_unzipping"
    os.makedirs(cache, exist_ok=True)
    total = sum(s for _, s, _ in FILES)
    log(f"Downloading Guyanonymous' Wildcards 2027 {RELEASE} from GitHub ({total / 1e6:.0f} MB)...")
    got = 0
    paths = []
    for name, size, sha in FILES:
        paths.append(_download(name, size, sha, cache, log))
        got += size
        log(f"  {got / total:4.0%}  {name}")
    total = 0
    for p in paths:
        if p.endswith(".zip"):
            with zipfile.ZipFile(p) as zf:
                total += len(zf.infolist())
    log(f"Unzipping {total:,} files (minutes on a fast drive; an external hard drive can need an hour or more)...")
    step = _progress(total, log)
    if os.path.isdir(work):
        shutil.rmtree(work)
    os.makedirs(work)
    for p in paths:
        if p.endswith(".zip"):
            _unzip(p, work, step)
        else:
            shutil.copy2(p, work)
    old = _move_aside(dest, log)
    _rename(work, dest)
    shutil.rmtree(cache, ignore_errors=True)
    log(f"The lists are in {dest}")
    return old or True


if __name__ == "__main__":
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "wildcards")
    try:
        get_lists(target)
    except RuntimeError as e:
        sys.exit(str(e))
