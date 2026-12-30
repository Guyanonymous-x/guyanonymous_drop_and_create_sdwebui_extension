# Installing Guyanonymous' Drop and Create for Forge Neo

This works in **Forge Neo**, **Forge**, **reForge** and **AUTOMATIC1111**. You need no extra Python packages. You need an internet connection for the first start, and about 2.2 GB of free disk space.

Prefer a standalone app with no WebUI? See [Drop and Create](https://github.com/Guyanonymous-x/guyanonymous_drop_and_create).

## Step 1: Install the extension

Choose one way.

### A. From inside the WebUI (easiest)

1. Start your WebUI and open the **Extensions** tab.
2. Open **Install from URL**.
3. In *URL for extension's git repository*, paste:
   ```
   https://github.com/Guyanonymous-x/guyanonymous_drop_and_create_sdwebui_extension
   ```
4. Click **Install** and wait for the message that it's installed.
5. Go to **Extensions ▸ Installed** and click **Apply and restart UI**. Better still, close the WebUI's console window and start the WebUI again.

### B. With git

1. Open a terminal in your WebUI's `extensions` folder.
2. Run:
   ```
   git clone https://github.com/Guyanonymous-x/guyanonymous_drop_and_create_sdwebui_extension.git
   ```
3. Start the WebUI.

### C. Without git

1. Go to https://github.com/Guyanonymous-x/guyanonymous_drop_and_create_sdwebui_extension/releases/latest and, under **Assets**, click **Drop_and_Create_Forge_Neo_extension_v6.0.1.zip**.
2. Unzip it into your WebUI's `extensions` folder. It makes a folder called `guyanonymous_drop_and_create_sdwebui_extension`, so the files end up at `extensions\guyanonymous_drop_and_create_sdwebui_extension\scripts\…`. If your unzip tool adds one more folder around it, move that folder up so it's not one folder deeper.
3. Start the WebUI.

## Step 2: The first start

A **Drop and Create** tab appears. On the first start the extension, in the background:

1. downloads **Guyanonymous' Wildcards 2027 v6.0** (25 zip files, about 195 MB) from [Guy's releases page](https://github.com/Guyanonymous-x/guyanonymous_wildcards_2027/releases/tag/v6.0), checks each against its known checksum, and unzips them into its `wildcards` folder (about 1.7 GB);
2. reads every list once to build its index (two or three minutes).

The WebUI works as usual while this runs. Lines starting with `[Drop and Create]` in the WebUI's console window show the progress, and the tab fills in when it's ready. Later starts take a few seconds.

If the download stops part way, restart the WebUI and it carries on where it stopped.

## Using lists you already have

Under **Settings ▸ Drop and Create**, choose where the lists come from:

- **This extension's wildcards folder** (the default; downloaded on the first start)
- **Dynamic Prompts' wildcards folder**, if you've put Wildcards 2027 there
- **Another folder**, which you type below

Restart the WebUI after changing this. When you use another folder, nothing is downloaded. Each folder gets its own index, so switching back is quick.

## Updating

- **Extensions ▸ Installed ▸ Check for updates**, then **Apply and restart UI**; or
- `git pull` in the extension's folder, then restart the WebUI.

The version number matches the Wildcards 2027 release the extension is made for. When it moves to a new release, a bar at the top of the tab says so: click **Get the new lists**. They are downloaded, unzipped and read while the WebUI and the tab work as usual, and the bar shows how far it is. There are over 300,000 small files: a few minutes on a fast drive, but an hour or more on an external hard drive. Your old `wildcards` folder is moved aside to `wildcards_old_…`, not deleted; once you've checked that nothing of your own is in it, you can delete it. If your lists are in Dynamic Prompts' folder or another folder, the extension won't touch them: unzip the new release there yourself, then click **Settings ▸ Rebuild the index** on the tab.

**From v3.1 to v6.0:** your saved prompts, presets and mixes still work. The same seed gives a different roll than it did in v3.1.

## Removing it

Delete the extension's folder from `extensions` and restart the WebUI. Your saved prompts are in its `saved_prompts` folder, so copy that first if you want to keep them.

## If something goes wrong

| What you see | What to do |
|---|---|
| No Drop and Create tab | Fully restart the WebUI (close its console window and start it again). Check the console for lines starting with `[Drop and Create]`. |
| `[Drop and Create] Could not download the lists` | Check your internet connection and restart the WebUI. |
| The tab says the index isn't ready | Wait a few minutes on the first start, or click **Rebuild the index** on the tab's **Settings** page. |
| A send says to pick the script yourself | Select **Prompts from file or textbox** under **Script**; the lines are added anyway. |
| The tab looks out of date after an update | Restart the WebUI, then reload the page (Ctrl+F5). |

For how to use the tab, see the [user guide](USER_GUIDE.md).
