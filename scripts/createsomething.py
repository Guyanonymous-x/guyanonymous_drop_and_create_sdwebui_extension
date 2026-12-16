"""CreateSomething for Forge Neo, Forge, reForge and AUTOMATIC1111-style WebUIs.

Adds a "CreateSomething" tab (the same app as the standalone version) and lets it send prompts to
txt2img / img2img, or to the start or end of the "Prompts from file or textbox" script's list.
It only reads the wildcard lists; it never changes them.
"""
import hashlib
import json
import os
import sys
import threading

import gradio as gr
from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from modules import script_callbacks, shared

EXT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(EXT, "server"))
from cs_core import Library  # noqa: E402


class _FreshStaticFiles(StaticFiles):
    """The app's files, with the browser told to check for a newer copy each time
    (so an updated extension shows up without clearing the browser's cache)."""

    def file_response(self, *args, **kwargs):
        resp = super().file_response(*args, **kwargs)
        resp.headers["Cache-Control"] = "no-cache"
        return resp

WEB = os.path.join(EXT, "web")
SECTION = ("createsomething", "CreateSomething")
SRC_OWN = "This extension's wildcards folder"
SRC_DP = "Dynamic Prompts' wildcards folder"
SRC_CUSTOM = "Another folder (below)"

_lib = None
_lib_lock = threading.Lock()


def _config():
    try:
        return json.load(open(os.path.join(EXT, "createsomething.config.json"), encoding="utf-8-sig"))
    except Exception:
        return {}


def _opt(name, default=None):
    return getattr(shared.opts, name, default) if hasattr(shared, "opts") else default


def _dynamic_prompts_dir():
    d = _opt("wildcard_dir")  # sd-dynamic-prompts' own setting
    if d and os.path.isdir(d):
        return d
    ext_root = os.path.dirname(EXT)
    for name in sorted(os.listdir(ext_root)):
        if "dynamic-prompts" in name.lower() or "dynamic_prompts" in name.lower():
            w = os.path.join(ext_root, name, "wildcards")
            if os.path.isdir(w):
                return w
    return None


def _source():
    cfg = _config()
    own = os.path.join(EXT, cfg.get("wildcardsDir", "wildcards"))
    choice = _opt("createsomething_source", SRC_OWN)
    if choice == SRC_DP:
        d = _dynamic_prompts_dir()
        if d:
            return d
        print("[CreateSomething] Dynamic Prompts' wildcards folder not found; using this extension's own.")
    elif choice == SRC_CUSTOM:
        d = (_opt("createsomething_custom_dir", "") or "").strip()
        if d and os.path.isdir(d):
            return d
        print("[CreateSomething] The folder in settings was not found; using this extension's own.")
    return own


def get_lib():
    global _lib
    with _lib_lock:
        if _lib is None:
            cfg = _config()
            src = _source()
            own = os.path.normcase(os.path.abspath(os.path.join(EXT, cfg.get("wildcardsDir", "wildcards"))))
            if os.path.normcase(os.path.abspath(src)) == own:
                index = os.path.join(EXT, cfg.get("indexDir", "wildcards_index"))
            else:  # a separate index for each other folder, so switching back is quick
                index = os.path.join(EXT, "wildcards_index_" + hashlib.sha1(os.path.abspath(src).encode()).hexdigest()[:8])
            _lib = Library(EXT, wildcards_dir=src, index_dir=index,
                           saved_dir=os.path.join(EXT, cfg.get("savedDir", "saved_prompts")))
        return _lib


def _build_in_background():
    own = os.path.join(EXT, _config().get("wildcardsDir", "wildcards"))
    if os.path.normcase(os.path.abspath(_source())) == os.path.normcase(os.path.abspath(own)):
        sys.path.insert(0, os.path.join(EXT, "tools"))
        import get_lists
        if not get_lists.have_lists(own):
            try:
                get_lists.get_lists(own, log=lambda m: print("[CreateSomething]", m, flush=True))
            except Exception as e:  # keep Forge running whatever happens
                print("[CreateSomething] Could not download the lists:", e)
                return
    lib = get_lib()
    if not lib.loaded:
        print("[CreateSomething] Reading the wildcard lists (first start, about a minute)...")
        try:
            lib.rebuild()
            print("[CreateSomething] Ready.")
        except Exception as e:  # keep Forge running whatever happens
            print("[CreateSomething] Could not build the index:", e)


def on_app_started(_demo, app):
    async def api(path: str, request: Request):
        body = None
        if request.method == "POST":
            try:
                body = await request.json()
            except Exception:
                return JSONResponse({"error": "bad JSON"}, status_code=400)
        q = dict(request.query_params)
        from starlette.concurrency import run_in_threadpool
        status, obj = await run_in_threadpool(get_lib().handle, request.method, path, q, body)
        return JSONResponse(obj, status_code=status, headers={"Cache-Control": "no-store"})

    app.add_api_route("/createsomething/api/{path:path}", api, methods=["GET", "POST"], include_in_schema=False)
    app.mount("/createsomething/app", _FreshStaticFiles(directory=WEB, html=True), name="createsomething_app")
    threading.Thread(target=_build_in_background, daemon=True).start()


def on_ui_tabs():
    with gr.Blocks(analytics_enabled=False) as tab:
        gr.HTML('<iframe id="createsomething_frame" src="createsomething/app/index.html?host=forge" '
                'style="width:100%;height:calc(100vh - 140px);min-height:640px;border:0;border-radius:8px" '
                'title="CreateSomething"></iframe>')
    return [(tab, "CreateSomething", "createsomething")]


def on_ui_settings():
    shared.opts.add_option("createsomething_source", shared.OptionInfo(
        SRC_OWN, "Where CreateSomething reads the wildcard lists from", gr.Radio,
        {"choices": [SRC_OWN, SRC_DP, SRC_CUSTOM]}, section=SECTION).needs_restart())
    shared.opts.add_option("createsomething_custom_dir", shared.OptionInfo(
        "", "Other folder (when 'Another folder' is chosen above)", section=SECTION).needs_restart())


script_callbacks.on_app_started(on_app_started)
script_callbacks.on_ui_tabs(on_ui_tabs)
script_callbacks.on_ui_settings(on_ui_settings)
