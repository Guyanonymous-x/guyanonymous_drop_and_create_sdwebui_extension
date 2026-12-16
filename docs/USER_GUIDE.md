# Using Guyanonymous' Drop and Create

Drop and Create builds image prompts from **Guyanonymous' Wildcards 2027**: 210,968 lists in 18 modules, covering people, clothing, jobs, animals, creatures, vehicles, objects, rooms, places, events, styles and more. You choose what you care about, and the rest is picked at random, weighted the way the lists are.

The app only reads the lists. It never changes them, and it never adds words of its own to your prompt.

The top bar has four pages, **Create**, **UberPrompt**, **Saved & history** and **Settings**, and on the right the **I'm 19+** switch, a light/dark button and **?** for keyboard shortcuts.

## 1. Your first prompt in 30 seconds

1. On **Create**, pick a menu on the left, for example **Vehicle**.
2. Pick a subject in the middle column, for example a submarine.
3. Your prompt appears on the right. Click **🎲 New roll** (or press Ctrl+Enter) for another.
4. Click **Copy**, then paste it into your image generator.

## 2. The Create page

The page has four columns. Drag the bars between them to resize them; double-click a bar to make them all equal again.

### Menus (left)

- **What do you want to create?** Person, Outfit & clothing, Job, role & activity, Animal & plant, Creature & fantasy being, Vehicle, Object & product, Furniture & fixtures, Toy, game & amusement, Interior, Exterior & landscape, Event & occasion, Medical, Look & style, and 19+ (only while the 19+ switch is on).
- **Search everything** at the top finds subjects in every menu, for example *yurt*, *Kawasaki* or *nun*. Press `/` to jump to it.
- **More:** ★ **Favourites**, 🕘 **Recent subjects**, and 🗂️ **Browse all lists**, which shows every list folder by module.

### Subjects (second column)

The subjects in the chosen menu. Use the folder dropdown and the **Filter…** box to narrow them down. Click ☆ next to a subject's title to make it a favourite.

### The builder (third column)

- **Options**, when the subject has them:
  - **Short / Medium / Long:** how much detail.
  - **Look only:** just the look, without the scene.
  - **Named:** includes a name.
  - **Full scene:** the subject in a complete setting.
- **Person** subjects have their own form:
  - **Who:** woman, man, trans, intersex, nonbinary and more, or *Anyone*.
  - **Age band:** *Any age* follows the population.
  - **Length:** Full, Short, Medium or Long.
  - **Clothing:** *Body only* describes the body without clothes; pick clothes with an add-on or the Outfit menu. *With clothes* includes them. Topless, Bottomless and Nude appear only while 19+ is on.
  - **Age shown:** *Looks older* shows the person as looking older than their stated age.
  - **Heritage & look:** *Linked* has hair, skin and features follow the person's heritage. *Unlinked* picks them independently.
  - **Name** and **Traits:** each switches on or off.
  - Only combinations that exist in the lists can be chosen.
- **Quick or Detailed:**
  - **Quick** rolls everything inside at random.
  - **Detailed** shows every choice inside the subject, as deep as it goes. Click a choice to pick from its options (each option is listed once). Click 🔓 to keep what was rolled, so new rolls leave it alone.
- **Add to the prompt:**
  - **+ Art style:** wraps your subject when the style has a place for it.
  - **+ Camera, lens & light**, **+ Weather & setting** and **+ Action & pose.**
  - Each add-on has 📌 (keep it when you change subject), ↑ (move it up) and ✕ (remove it).
- **Presets:** **Save preset** keeps the subject, its options, every choice you've fixed and the add-ons. Load one from the **Presets…** dropdown. Random parts stay random.

### The prompt (right)

- Click any coloured part of the prompt to jump to the choice that made it.
- **Seed:** the same seed with the same choices gives the same prompt.
- **Wildcard form:** parts you left on Random stay as `__list__` names, so Dynamic Prompts (or a similar extension) varies them on every image.
- **🎲 New roll** rolls again. **🔒 Lock all** keeps everything as it is. **🔓 Unlock all** sets everything back to Random.
- **Copy**, **Save…**, **→ UberPrompt** and **Make variations…**, all described below.
- **↶ Undo** and **↷ Redo** (Ctrl+Z / Ctrl+Y).

## 3. Saving prompts

Click **Save…** and choose how:

- **Add to a prompt list (one prompt per line):** pick an existing list, or *New list…* and give it a name. This is the format "Prompts from file or textbox" and batch tools use.
- **Save as its own new file.**
- **Also save the choices**, so the prompt can be reopened and changed later. The choices go in a `.recipes.jsonl` file beside the list.

Files go in the `saved_prompts` folder. Only letters, numbers, spaces and `- _ . ( )` are allowed in file names.

**Make variations…** makes up to 500 prompts at once. It keeps every choice you've fixed and re-rolls the Random parts. You can then **Copy all**, **Save…** them as a list, or send them **→ UberPrompt**.

## 4. UberPrompt

UberPrompt joins several prompts, or pieces of prompts, into one.

- Add boxes with **→ UberPrompt** on the Create page, **+ Empty box**, **+ From a saved file…** or **+ From a .txt file…**.
- Drag a box by ⋮⋮, or use ↑ ↓, to try different orders. ⧉ duplicates a box and ✕ removes it. Switch a box off to test without it.
- The **Combined UberPrompt** below joins the boxes that are on, with a single space between them. Drag the bar above it to make it taller.
- **Save layout** keeps the boxes and their order, so you can come back to them. **Save…** saves the combined prompt, one UberPrompt per line.

## 5. Saved & history

- **Saved prompt files:** click a file to see its prompts. Filter them, **Copy** one, **Copy all**, or send one **→ UberPrompt**.
- **Recent prompts:** the last 100 prompts you made. **Reopen** puts one back on the Create page with all its choices, ready to change.

## 6. Settings

- **Theme:** match your computer, light or dark.
- **Dropdown order:** A–Z, most common first, original order, or grouped.
- **Show how common each option is.**
- **Save the choices with each saved prompt** by default.
- **Start in** Quick or Detailed mode.
- **Panel sizes:** **Make all equal again**.
- **Wildcards:** shows the version, the lists folder and the saved prompts folder. **Check for a newer release** asks GitHub, and only when you click it. **Rebuild the index** is needed only after you change the lists yourself.

## 7. The I'm 19+ switch

Adult, nudity, graphic medical and 18+ faith content stays hidden unless **I'm 19+** (top right, on every page) is switched on. It stays as you set it until you change it, and it is **always off when the app starts**. When it's off, 19+ subjects, options, presets and history entries don't appear.

## 8. In Forge (the extension)

In the Forge extension, every prompt, list of variations, saved prompt and UberPrompt also has a **Send to Forge…** button:

- **Where:**
  - **txt2img prompt** or **img2img prompt**
  - **txt2img · Prompts from file or textbox** or **img2img · Prompts from file or textbox**
- **How:**
  - **Replace what is there** (prompt boxes only)
  - **Add at the beginning**
  - **Add at the end**
- **Go to that tab after sending**, if you want to jump there.

For *Prompts from file or textbox*, the extension selects that script under **Script** if it isn't selected yet, and keeps the lines already in its box.

## Keyboard shortcuts

| Keys | Does |
|---|---|
| Ctrl+Enter | New roll |
| Ctrl+Shift+C | Copy the prompt |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| / | Search everything |
