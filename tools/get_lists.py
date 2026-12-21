"""Download Guyanonymous' Wildcards 2027 lists into a wildcards folder.

    python tools/get_lists.py [wildcards folder]

Gets the 18 module zips of the release this version of Drop and Create is made for from Guy's
GitHub releases page, checks each against its known checksum, and unzips them. About 140 MB to
download; about 1 GB once unzipped. If it stops part way, run it again: finished downloads are kept
until everything is unzipped. Only Python's standard library is used.
"""
import hashlib
import os
import shutil
import sys
import time
import urllib.request
import zipfile

RELEASE = "v3.1"
BASE = f"https://github.com/Guyanonymous-x/guyanonymous_wildcards_2027/releases/download/{RELEASE}/"
P = "Guyanonymous_Wildcards_2027_"
# name, size, sha256 (from the release page)
FILES = [
    (P + "Adult_v3.1.zip", 6910630, "8562d0d17935cab4390d6e581aee5be1e5e899fdd1fbdd6c02ce740e21a12507"),
    (P + "Animals_v3.1.zip", 432763, "f909e1dce325ee03a74426ceced593f8ae65bf29c2f07902aa30f6364a8b0793"),
    (P + "CORE_Clothing_v3.1.zip", 35433466, "7c6240309ab93b9dcc79ba825f8d3c151a1a8baaaaeafc340fb3ac4b9b8e6b3b"),
    (P + "CORE_Helpers_v3.1.zip", 3726587, "73825237e96ab88b198247f848d956ef7bcd033601ba34712b1b4cca67d8340a"),
    (P + "CORE_People_v3.1.zip", 21507238, "ed921eeae959e0c8713246f78fe4ea7043af23f49eebb1f875e95f1f8dbea107"),
    (P + "Everyday_Places_v3.1.zip", 18111690, "3598eb6403da62add9a69c401ccf7fc81430f6d8e665fbe8c3d1aba76ba1707a"),
    (P + "Faiths_v3.1.zip", 11684691, "1acdca759763f651fe12301f00948a77b38f56f33f3f4e6b0a3ee78b4df4a194"),
    (P + "Genres_v3.1.zip", 4321071, "cfd80ec6b4d0e48b6ad95aeda128f222d204047558a6593084619428a13ac6e8"),
    (P + "Jobs_v3.1.zip", 6047449, "2f9b6602f54fc7b2f046ac5cd65e56fc03246f39c7a3fc3a495a8504c2d589f7"),
    (P + "Lairs_v3.1.zip", 2216641, "2e829046ee9904b72cfbe963a065a49d12eb936c8c5d37d7c4480f9454b75311"),
    (P + "Medical_Graphic_v3.1.zip", 894467, "bcb7ea1fb4913b0317afcdb7a911378119b6060c8fcd5236a223c93ac7080f1c"),
    (P + "Medical_v3.1.zip", 1417385, "d303b79896a5e39ea5b376170b3cfa83ce33a7c48565b07fab98062315bbd226"),
    (P + "Objects_v3.1.zip", 12697796, "2ab4085ae6e478a056bff76f4dc15b2219a5056b43823d4026f814324e65f189"),
    (P + "Odd_Places_v3.1.zip", 2395844, "3c05855b2c41b2d128043f979f408d1fc094430cf4ea000d4193b4ba9d40a323"),
    (P + "Toys_v3.1.zip", 3004901, "62532dc28803eb0d2e5601df1e532c753ef097acd5e3328b27ca74af7a131acd"),
    (P + "Vehicles_v3.1.zip", 8059208, "5e983e11b76ce5961540d5a4dcd0102ea409a28735abd2d7b25e4b96efc1923d"),
    (P + "Vice_v3.1.zip", 1916761, "a29bbaa86874b69489b1457550f4db8536a9ff802a158b4ee709f7695be08919"),
    (P + "Weapons_v3.1.zip", 148747, "f7c12131bfc7b05d855cef9801d2dfcc26ea1524902c4b3cde984cc9d692d89a"),
    ("README_Guyanonymous_Wildcards_2027.txt", 20235, "eae377df10c84ec9a2673061b4b63261881011dd3750460bc3a3e99f12ac973f"),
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


def _unzip(path, dest):
    root = os.path.normpath(dest)
    with zipfile.ZipFile(path) as zf:
        for m in zf.infolist():
            p = os.path.normpath(os.path.join(root, m.filename))
            if not p.startswith(root + os.sep):
                raise RuntimeError(f"Unsafe path in {os.path.basename(path)}: {m.filename}")
        zf.extractall(root)


def _move_aside(dest, log):
    """Make room for the release at dest without losing anything already there.

    A folder with files in it (for example someone's own lists) is renamed to
    <dest>_old_<date and time>; an empty folder is removed. Nothing is deleted.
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
    os.replace(dest, old)
    log(f"Your files in {dest} were kept: that folder is now {old}")


def get_lists(dest, log=print):
    """Download and unzip the release into dest. Does nothing if dest already has it."""
    dest = os.path.abspath(dest)
    if have_lists(dest):
        return False
    parent = os.path.dirname(dest)
    cache = os.path.join(parent, "wildcards_download")
    work = dest + "_unzipping"
    os.makedirs(cache, exist_ok=True)
    total = sum(s for _, s, _ in FILES)
    log(f"Downloading Guyanonymous' Wildcards 2027 {RELEASE} from GitHub ({total / 1e6:.0f} MB, first start only)...")
    got = 0
    paths = []
    for name, size, sha in FILES:
        paths.append(_download(name, size, sha, cache, log))
        got += size
        log(f"  {got / total:4.0%}  {name}")
    log("Unzipping...")
    if os.path.isdir(work):
        shutil.rmtree(work)
    os.makedirs(work)
    for p in paths:
        if p.endswith(".zip"):
            _unzip(p, work)
        else:
            shutil.copy2(p, work)
    _move_aside(dest, log)
    os.replace(work, dest)
    shutil.rmtree(cache, ignore_errors=True)
    log(f"The lists are in {dest}")
    return True


if __name__ == "__main__":
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "wildcards")
    try:
        get_lists(target)
    except RuntimeError as e:
        sys.exit(str(e))
