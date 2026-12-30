# Guyanonymous' Drop and Create for Forge Neo

The Drop and Create prompt builder as a tab in **Forge Neo**, and other WebUIs of the same family (Forge, reForge, AUTOMATIC1111). It builds prompts from **Guyanonymous' Wildcards 2027** lists and sends them where you want them.

The extension only reads the lists. It never changes them, and the subjects are the lists' own text; only the builders put a few joining words between the parts ("She wears").

**Guides:** [Install, step by step](docs/INSTALL.md) · [Using Drop and Create](docs/USER_GUIDE.md) · [What changed in the lists since v3.1](docs/WHATS_NEW_V6.md)

## Install

Any one of these:

- **From the WebUI:** open **Extensions ▸ Install from URL**, enter
  `https://github.com/Guyanonymous-x/guyanonymous_drop_and_create_sdwebui_extension`
  and click **Install**. Then go to **Extensions ▸ Installed** and click **Apply and restart UI**. If the tab doesn't appear, close the WebUI and start it again.
- **With git:** in your WebUI's `extensions` folder, run
  ```
  git clone https://github.com/Guyanonymous-x/guyanonymous_drop_and_create_sdwebui_extension.git
  ```
  then restart the WebUI.
- **Without git:** download `Drop_and_Create_Forge_Neo_extension_v6.0.1.zip` from https://github.com/Guyanonymous-x/guyanonymous_drop_and_create_sdwebui_extension/releases/latest, unzip it into your WebUI's `extensions` folder, then restart the WebUI.

A **Drop and Create** tab appears. On the first start the extension downloads **Guyanonymous' Wildcards 2027 v6.0** (the 25 module zips, about 195 MB, about 1.7 GB once unzipped, from https://github.com/Guyanonymous-x/guyanonymous_wildcards_2027/releases) into its `wildcards` folder, checks each against its known checksum, and reads every list once (a few minutes in all). This runs in the background: the WebUI works as usual meanwhile, its console window shows progress, and the tab fills in when it's ready. If the download stops part way, restart the WebUI and it carries on.

Already have the lists? Unzip the v6.0 module zips (not the ALLMODULES or CORE_Modules bundles) into the extension's `wildcards` folder, with Guy's `README_Guyanonymous_Wildcards_2027.txt` beside them, or choose another folder under *Settings ▸ Drop and Create*. Then nothing is downloaded.

No extra Python packages are needed. To update, use **Extensions ▸ Installed ▸ Check for updates**, or `git pull` in the extension's folder. When a new version needs newer lists, a bar at the top of the tab says so: click **Get the new lists**. Your old lists are moved aside, not deleted.

## Sending prompts

Every result, saved prompt and UberPrompt has a **Send to Forge…** button:

- **txt2img / img2img prompt:** replace what is there, or add at the beginning or end.
- **Prompts from file or textbox:** add the prompt (or a whole list, one prompt per line) to the beginning or end of that script's *List of prompt inputs*. The extension picks the script under *Script* for you if it isn't picked yet, and keeps the lines already in the box. If your WebUI's script menu can't be set from outside, you're told to pick the script yourself; the lines are still added.
- Tick *Go to that tab after sending* to jump there.
- **Make pictures…** (after *Make variations…*, and on saved prompts) has Forge make them one after another in txt2img, with the model and settings you have there. Choose the seed, the size and how many of each; stop it at any time. Your own prompt, seed and size are put back at the end.

## Where it reads the lists from

Settings ▸ **Drop and Create**:

- *This extension's wildcards folder* (the default),
- *Dynamic Prompts' wildcards folder*, or
- *Another folder*.

A change takes effect after a restart. Each folder gets its own index (`wildcards_index…`), so switching back is quick.

## Files

| Folder | What it holds |
|---|---|
| `scripts\drop_and_create.py` | Adds the tab, the settings and the app's routes (`/drop_and_create/app/`, `/drop_and_create/api/`). |
| `web\js\forge.js` | Puts sent prompts into Forge's boxes (the tab's page fills them directly, so it also works when the extension folder is a link). |
| `wildcards\` | Guy's lists, downloaded on first start. |
| `web\`, `server\`, `data\`, `tools\` | The app, copied from the standalone Drop and Create by `tools\sync_extension.py` there. Change them there, not here. |
| `saved_prompts\` | Your saved prompt files, presets, mixes, characters, banned lines and UberPrompt layouts. |

The **I'm 19+** switch (top right of the tab) shows adult, nudity, graphic medical and 18+ faith content while it's on. It is always off when the WebUI starts.

## License

Free for non-commercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). The prompts and images you create with it are yours, including for commercial use such as selling your images. For any other commercial use of the software, open an issue to ask for permission.

Guyanonymous' Wildcards 2027 is Guy's work and isn't covered by this license; it is downloaded from his own releases page.