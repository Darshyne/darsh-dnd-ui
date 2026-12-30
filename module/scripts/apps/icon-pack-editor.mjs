/**
 * #49 (step B3): the icon and pointer pack editor. Every icon of the Core's basic actions and every situational cursor, with its
 * preview; a file through Foundry's FilePicker, a cursor's hotspot (two fields, or a click on the enlarged preview). The draft lives
 * in the window only: nothing is written and nothing changes on the Bar or the board before "Enregistrer"; "Annuler" closes;
 * "Par défaut" empties the pack shown. Every value goes through core/icon-pack.mjs: a refused file is not kept, its reason shown.
 * Step B4: the window edits the table's pack (world setting `iconPack`, the GM's only; a player sees it, unchanged) or one of this
 * browser's own named packs (client setting `iconPacks`, core/icon-packs.mjs): create, duplicate the table's, rename (the name
 * field), delete (confirmed), choose the one in use here or "the table's"; export and import a pack file (into the draft).
 * At the top, the built-in cursor set (core/cursor-sets.mjs) and icon set (core/icon-sets.mjs) of the table and of this browser: what a
 * cursor or an icon shows when the pack has none for it.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { PACK_ACTIONS, normalizePack, pathError, servedPath, sizeVerdict, hotspotAt, withEntry, CURSOR_SIZE } from "../core/icon-pack.mjs";
import { PACKS_MAX, exportPack, freeName, importPack, normalizePacks } from "../core/icon-packs.mjs";
import { CURSOR_SETS, DEFAULT_CURSOR_SET, cleanSet, setInForce } from "../core/cursor-sets.mjs";
import { DEFAULT_ICON_SET, ICON_SETS, cleanIconSet, iconSetInForce } from "../core/icon-sets.mjs";
import { cleanName } from "../core/layout-file.mjs";
import { boardCursorKinds } from "../adapter/cursors.mjs";

/** The address loaded for a pack's image, as the Bar and the board load it. */
const served = path => servedPath(path, p => foundry.utils.getRoute(p));

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const PREVIEW = 96;

export class IconPackEditor extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ddu-pack-editor",
    classes: ["ddu-pack-editor", "dnd5e2", "titlebar", "das-themed"],
    window: { title: "DDU.Pack.Title", resizable: true, icon: "fa-solid fa-icons" },
    position: { width: 560, height: 760 },
    actions: {
      pick: IconPackEditor.#pick, clear: IconPackEditor.#clear, hotspot: IconPackEditor.#hotspot,
      add: IconPackEditor.#add, copy: IconPackEditor.#add, remove: IconPackEditor.#remove,
      export: IconPackEditor.#export, import: IconPackEditor.#import,
      defaults: IconPackEditor.#defaults, cancel: IconPackEditor.#cancel, save: IconPackEditor.#save
    }
  };

  /** The drafts: the table's pack, this browser's packs; `#edit` names the pack shown ("" = the table's). */
  #table = null;
  #mine = null;
  #edit = "";
  /** The sets chosen, drafts too: cursors (`table`, `mine`) and icons (`iconTable`, `iconMine`); this browser's "" = the table's. */
  #sets = null;
  /** Per field (`actions.dash`, `cursors.melee`): why the last file given was refused. */
  #errors = new Map();
  /** Image sizes read in the browser, by path: `{ width, height }`, `null` while reading, `false` when it failed. */
  #sizes = new Map();
  #reads = new Map();    // path → the promise of its size being read

  get #draft() { return this.#edit ? this.#mine.packs.find(p => p.name === this.#edit) : this.#table; }
  set #draft(pack) {
    if ( !this.#edit ) this.#table = pack;
    else this.#mine.packs = this.#mine.packs.map(p => (p.name === this.#edit ? { name: p.name, actions: pack.actions, cursors: pack.cursors } : p));
  }

  get #editable() { return !!this.#edit || game.user.isGM; }

  /** What a cursor of the pack shown looks like when the pack has none for it: its set's image, else the Core's. */
  #setImage(kind, image) {
    return CURSOR_SETS[setInForce(this.#edit ? this.#sets.mine : "", this.#sets.table)][kind]?.image ?? image;
  }

  /** What a basic action's icon looks like when the pack shown has none for it: its set's image, or none (the Core's). */
  #setIcon(key) {
    return ICON_SETS[iconSetInForce(this.#edit ? this.#sets.iconMine : "", this.#sets.iconTable)][key] ?? "";
  }

  /** The two choices of a built-in set, the table's and this browser's, each with the images it shows (`strip`). */
  #choicesHTML({ legend, hint, ids, names, fields, table, mine, shown, strip }) {
    const name = id => loc(`Pack.${names}.${id}`);
    const options = selected => ids.map(id => `<option value="${id}"${id === selected ? " selected" : ""}>${esc(name(id))}</option>`).join("");
    const row = (field, label, list, id, off) => `<div class="form-group stacked"><label>${esc(loc(label))}</label>
      <div class="form-fields"><select name="${field}"${off ? " disabled" : ""}>${list}</select>${strip(id)}</div></div>`;
    const same = `<option value="">${esc(loc("Pack.Set.same", { name: name(table) }))}</option>`;
    return `<fieldset><legend>${esc(loc(legend))}</legend>
      ${row(fields[0], "Pack.SetTable", options(table), table, !game.user.isGM)}
      ${row(fields[1], "Pack.Active", same + options(mine), shown)}
      <p class="hint">${esc(loc(hint))}</p></fieldset>`;
  }

  #setsHTML(kinds) {
    const strip = id => `<span class="ddu-pack-editor__set">${kinds.map(({ kind, image }) =>
      `<img src="${esc(served(CURSOR_SETS[id][kind]?.image ?? image))}" alt="" data-tooltip="${esc(loc(`Pack.Cursor.${kind}`))}">`).join("")}</span>`;
    const { table, mine, iconTable, iconMine } = this.#sets;
    // The Core's own icons are not published: its set shows no strip.
    const icons = id => (id === "core") ? "" : `<span class="ddu-pack-editor__set ddu-pack-editor__set--icons">${PACK_ACTIONS.map(key =>
      `<img src="${esc(served(ICON_SETS[id][key]))}" alt="" data-tooltip="${esc(loc(`Pack.Action.${key}`))}">`).join("")}</span>`;
    const cursors = !kinds.length ? "" : this.#choicesHTML({ legend: "Pack.Sets", hint: "Pack.SetsHint", ids: Object.keys(CURSOR_SETS), names: "Set",
      fields: ["setTable", "setMine"], table, mine, shown: setInForce(mine, table), strip });
    return cursors + this.#choicesHTML({ legend: "Pack.IconSets", hint: "Pack.IconSetsHint", ids: Object.keys(ICON_SETS), names: "IconSet",
      fields: ["setIconTable", "setIconMine"], table: iconTable, mine: iconMine, shown: iconSetInForce(iconMine, iconTable), strip: icons });
  }

  async _renderHTML() {
    if ( !this.#mine ) {
      this.#table = normalizePack(game.settings.get(MODULE_ID, "iconPack"));
      this.#mine = normalizePacks(game.settings.get(MODULE_ID, "iconPacks"));
      this.#edit = this.#mine.active;
      this.#sets = {
        table: cleanSet(game.settings.get(MODULE_ID, "cursorSet")) || DEFAULT_CURSOR_SET, mine: cleanSet(game.settings.get(MODULE_ID, "cursorSetMine")),
        iconTable: cleanIconSet(game.settings.get(MODULE_ID, "iconSet")) || DEFAULT_ICON_SET, iconMine: cleanIconSet(game.settings.get(MODULE_ID, "iconSetMine"))
      };
    }
    const off = this.#editable ? "" : " disabled";
    const browse = game.user.can("FILES_BROWSE");
    const note = (key, path, cursor) => {
      const missing = this.#sizes.get(path) === false;
      const n = this.#errors.has(key) ? { kind: "error", text: this.#errors.get(key) }
        : cursor ? this.#sizeNote(path) : missing ? { kind: "error", text: loc("Pack.Missing") } : null;
      return n ? `<p class="hint ddu-pack-editor__note ddu-pack-editor__note--${n.kind}">${esc(n.text)}</p>` : "";
    };
    const field = (key, value, preview, empty) => `<div class="form-fields">${preview}
      <input type="text" name="${key}" value="${esc(value)}" list="ddu-pack-paths" placeholder="${esc(loc(empty))}"${off}>
      <button type="button" class="icon fa-solid fa-file-image" data-action="pick" data-key="${key}" data-tooltip="${esc(loc(browse ? "Pack.Pick" : "Pack.NoBrowse"))}"${browse ? off : " disabled"}></button>
      <button type="button" class="icon fa-solid fa-xmark" data-action="clear" data-key="${key}" data-tooltip="${esc(loc("Pack.Clear"))}"${off}></button></div>`;
    const actions = PACK_ACTIONS.map(k => {
      const path = this.#draft.actions[k] ?? "";
      const src = path || this.#setIcon(k);
      const img = src ? `<img class="ddu-pack-editor__icon" src="${esc(served(src))}" alt="">` : `<i class="ddu-pack-editor__icon fa-solid fa-dice-d20"></i>`;
      return `<div class="form-group"><label>${esc(loc(`Pack.Action.${k}`))}</label>${field(`actions.${k}`, path, img, this.#setIcon(k) ? "Pack.IconSetDefault" : "Pack.CoreDefault")}${note(`actions.${k}`, path, false)}</div>`;
    }).join("");
    const kinds = boardCursorKinds();
    const cursors = kinds.map(({ kind, image }) => {
      const entry = this.#draft.cursors[kind];
      const src = entry?.image ?? this.#setImage(kind, image);
      const size = this.#sizes.get(src);
      const mark = entry && size ? `<span class="ddu-pack-editor__spot" style="left:${(entry.x + 0.5) * PREVIEW / size.width}px;top:${(entry.y + 0.5) * PREVIEW / size.height}px"></span>` : "";
      const preview = `<span class="ddu-pack-editor__cursor" ${entry && !off ? `data-action="hotspot" data-kind="${kind}" data-tooltip="${esc(loc("Pack.HotspotClick"))}"` : ""}>
        <img src="${esc(served(src))}" alt="" draggable="false">${mark}</span>`;
      const spot = entry ? `<div class="form-fields ddu-pack-editor__xy"><label>${esc(loc("Pack.Hotspot"))}</label>
        <input type="number" name="cursors.${kind}.x" value="${entry.x}" min="0" max="127" step="1"${off}>
        <input type="number" name="cursors.${kind}.y" value="${entry.y}" min="0" max="127" step="1"${off}></div>` : "";
      return `<div class="form-group stacked"><label>${esc(loc(`Pack.Cursor.${kind}`))}</label>${field(`cursors.${kind}`, entry?.image ?? "", preview, "Pack.SetDefault")}${spot}${note(`cursors.${kind}`, entry?.image, true)}</div>`;
    }).join("") || `<p class="hint">${esc(loc("Pack.NoCursors"))}</p>`;
    const options = selected => [`<option value="">${esc(loc("Pack.Table"))}</option>`]
      .concat(this.#mine.packs.map(p => `<option value="${esc(p.name)}"${p.name === selected ? " selected" : ""}>${esc(p.name)}</option>`)).join("");
    const tool = (action, icon, label, disabled) => `<button type="button" class="icon fa-solid ${icon}" data-action="${action}" data-tooltip="${esc(loc(label))}"${disabled ? " disabled" : ""}></button>`;
    const paths = new Set([...Object.values(this.#table.actions), ...Object.values(this.#table.cursors).map(c => c.image)]);
    const root = document.createElement("form");
    root.className = "standard-form ddu-pack-editor__body";
    root.innerHTML = `<p class="hint">${esc(loc("Pack.Intro"))}</p>
      ${this.#setsHTML(kinds)}
      <fieldset><legend>${esc(loc("Pack.Packs"))}</legend>
        <div class="form-group"><label>${esc(loc("Pack.Edited"))}</label><div class="form-fields"><select name="edit">${options(this.#edit)}</select>
          ${tool("add", "fa-plus", "Pack.Add")}${tool("copy", "fa-copy", "Pack.Copy")}${tool("remove", "fa-trash", "Pack.Remove", !this.#edit)}
          ${tool("export", "fa-file-export", "Pack.Export")}${tool("import", "fa-file-import", "Pack.Import")}</div></div>
        ${this.#edit ? `<div class="form-group"><label>${esc(loc("Pack.Name"))}</label><input type="text" name="name" value="${esc(this.#edit)}" maxlength="60"></div>` : ""}
        <div class="form-group"><label>${esc(loc("Pack.Active"))}</label><select name="active">${options(this.#mine.active)}</select></div>
        <p class="hint">${esc(loc("Pack.InForce"))}</p>
        ${off ? `<p class="hint">${esc(loc("Pack.TableLocked"))}</p>` : ""}${browse ? "" : `<p class="hint">${esc(loc("Pack.NoBrowseHint"))}</p>`}
      </fieldset>
      <fieldset><legend>${esc(loc("Pack.Actions"))}</legend>${actions}</fieldset>
      <fieldset><legend>${esc(loc("Pack.Cursors"))}</legend><p class="hint">${esc(loc("Pack.SizeHint"))}</p>${cursors}</fieldset>
      <datalist id="ddu-pack-paths">${[...paths].map(p => `<option value="${esc(p)}"></option>`).join("")}</datalist>
      <footer class="form-footer">
        <button type="button" data-action="defaults"${off}><i class="fa-solid fa-rotate-left"></i> ${esc(loc("Pack.Defaults"))}</button>
        <button type="button" data-action="cancel"><i class="fa-solid fa-xmark"></i> ${esc(loc("Pack.Cancel"))}</button>
        <button type="button" data-action="save"><i class="fa-solid fa-floppy-disk"></i> ${esc(loc("Pack.Save"))}</button></footer>`;
    for ( const { kind } of kinds ) this.#measure(this.#draft.cursors[kind]?.image);
    for ( const path of Object.values(this.#draft.actions) ) this.#measure(path);
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    result.addEventListener("change", event => this.#changed(event.target));
  }

  /** A field changed (typed, or set by the FilePicker): the draft takes it if the rules do, else the reason is shown. */
  #changed(input) {
    if ( input.name === "edit" ) { this.#edit = input.value; this.#errors.clear(); return this.render(); }
    const set = { setTable: ["table", cleanSet], setMine: ["mine", cleanSet], setIconTable: ["iconTable", cleanIconSet], setIconMine: ["iconMine", cleanIconSet] }[input.name];
    if ( set ) { this.#sets[set[0]] = set[1](input.value); return this.render(); }
    if ( input.name === "active" ) { this.#mine.active = input.value; return; }
    if ( input.name === "name" ) return this.#rename(cleanName(input.value));
    const [part, key, axis] = (input.name ?? "").split(".");
    if ( !part || !key || !this.#editable ) return;
    const field = `${part}.${key}`;
    const value = input.value.trim();
    this.#errors.delete(field);
    if ( axis ) {
      const entry = this.#draft.cursors[key];
      if ( entry ) this.#draft = withEntry(this.#draft, part, key, { ...entry, [axis]: Number(input.value) });
    } else if ( !value ) this.#draft = withEntry(this.#draft, part, key, null);
    else if ( pathError(value) ) this.#errors.set(field, loc(`Pack.Refused.${pathError(value)}`));
    else this.#draft = withEntry(this.#draft, part, key, (part === "cursors") ? { image: value, x: this.#draft.cursors[key]?.x ?? 0, y: this.#draft.cursors[key]?.y ?? 0 } : value);
    this.render();
  }

  /** B4: the pack shown renamed (in the draft); an empty or taken name is refused. */
  #rename(name) {
    if ( name === this.#edit ) return;
    if ( !name || this.#mine.packs.some(p => p.name === name) ) ui.notifications.warn(loc("Pack.NameTaken"));
    else {
      this.#mine.packs = this.#mine.packs.map(p => (p.name === this.#edit ? { ...p, name } : p));
      if ( this.#mine.active === this.#edit ) this.#mine.active = name;
      this.#edit = name;
    }
    this.render();
  }

  /** B4: a new pack of this browser, empty or a copy of the table's; or one read from a file. Shown at once. */
  #addPack(base, pack) {
    if ( this.#mine.packs.length >= PACKS_MAX ) return ui.notifications.warn(game.i18n.format("DDU.Pack.TooMany", { max: PACKS_MAX }));
    const name = freeName(this.#mine.packs, base);
    this.#mine.packs = [...this.#mine.packs, { name, actions: { ...pack.actions }, cursors: structuredClone(pack.cursors) }];
    this.#edit = name;
    this.#errors.clear();
    this.render();
  }

  /**
   * An image's size, read once per path in the browser; the window is drawn again once it is known (or missing). Resolves when it is
   * known (`#save` waits for every pack's cursor images).
   */
  #measure(path) {
    if ( !path ) return Promise.resolve();
    if ( this.#reads.has(path) ) return this.#reads.get(path);
    this.#sizes.set(path, null);
    const read = new Promise(resolve => {
      const img = new Image();
      img.onload = () => { this.#sizes.set(path, { width: img.naturalWidth, height: img.naturalHeight }); this.render(); resolve(); };
      img.onerror = () => { this.#sizes.set(path, false); this.render(); resolve(); };
      img.src = served(path);
    });
    this.#reads.set(path, read);
    return read;
  }

  /** What the window says of a cursor image's size: reading, missing, refused above 128 px, 32 × 32 advised. */
  #sizeNote(path) {
    if ( !path ) return null;
    const size = this.#sizes.get(path);
    if ( !size ) return (size === false) ? { kind: "error", text: loc("Pack.Missing") } : { kind: "info", text: loc("Pack.Reading") };
    const verdict = sizeVerdict(size.width, size.height);
    const text = game.i18n.format(`DDU.Pack.Size.${verdict}`, { width: size.width, height: size.height, max: CURSOR_SIZE.max, best: CURSOR_SIZE.recommended });
    return { kind: (verdict === "tooBig") ? "error" : (verdict === "ok") ? "ok" : "info", text };
  }

  #isTooBig(path) {
    const size = this.#sizes.get(path);
    return !!size && (sizeVerdict(size.width, size.height) === "tooBig");
  }

  static #pick(event, target) {
    const input = this.element.querySelector(`input[name="${target.dataset.key}"]`);
    const FilePicker = foundry.applications.apps.FilePicker.implementation;
    new FilePicker({ type: "image", current: input.value, callback: path => { input.value = path; this.#changed(input); } }).render(true);
  }

  static #clear(event, target) {
    const input = this.element.querySelector(`input[name="${target.dataset.key}"]`);
    input.value = "";
    this.#changed(input);
  }

  /** A click on the enlarged preview of a cursor: its hotspot, once the image's size is known. */
  static #hotspot(event, target) {
    const kind = target.dataset.kind;
    const entry = this.#draft.cursors[kind];
    const size = this.#sizes.get(entry?.image);
    if ( !entry || !size ) return;
    const box = target.querySelector("img").getBoundingClientRect();
    const spot = hotspotAt(event.clientX - box.left, event.clientY - box.top, box, size);
    this.#draft = withEntry(this.#draft, "cursors", kind, { ...entry, ...spot });
    this.render();
  }

  static #add(event, target) {
    if ( target.dataset.action === "copy" ) this.#addPack(loc("Pack.CopyName"), this.#table);
    else this.#addPack(loc("Pack.NewName"), normalizePack({}));
  }

  static async #remove() {
    const name = this.#edit;
    const ok = name && await DialogV2.confirm({ classes: ["dnd5e2"], window: { title: loc("Pack.Remove") },
      content: `<p>${esc(game.i18n.format("DDU.Pack.RemoveConfirm", { name }))}</p>` });
    if ( !ok ) return;
    this.#mine.packs = this.#mine.packs.filter(p => p.name !== name);
    if ( this.#mine.active === name ) this.#mine.active = "";
    this.#edit = "";
    this.render();
  }

  /** B4: the pack shown, as a file (Foundry's own download): format, version, name and entries only. */
  static #export() {
    const data = exportPack(this.#draft, this.#edit);
    foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", `${MODULE_ID}-icon-pack.json`);
  }

  /** B4: a pack file chosen by the user, read with Foundry's helper, then loaded into the draft. */
  static async #import() {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json" });
    const file = await new Promise(resolve => {
      input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
      input.addEventListener("cancel", () => resolve(null), { once: true });    // the picker closed without a file
      input.click();
    });
    if ( !file ) return;
    let parsed = null;
    try { parsed = JSON.parse(await foundry.utils.readTextFromFile(file)); }
    catch { return ui.notifications.error(loc("Pack.ImportFormat"), { console: false }); }
    this.load(parsed);
  }

  /**
   * B4: a pack file's content (parsed, untrusted) into the draft — the table's when the GM shows it, else a new pack of this browser.
   * A refused file changes nothing. Returns what was read, or null.
   */
  load(data) {
    let read;
    try { read = importPack(data); }
    catch ( error ) {
      ui.notifications.error(loc(error.message === "version" ? "Pack.ImportVersion" : "Pack.ImportFormat"), { console: false });
      return null;
    }
    if ( !this.#edit && game.user.isGM ) { this.#table = read.pack; this.#errors.clear(); this.render(); }
    else this.#addPack(read.name || loc("Pack.Unnamed"), read.pack);
    // The file's words reach the page only as format arguments, which Foundry escapes: text, never markup.
    if ( read.rejected.length ) ui.notifications.warn("DDU.Pack.ImportRejected", { format: { keys: read.rejected.join(", ") } });
    ui.notifications.info("DDU.Pack.Imported", { format: { name: read.name || loc("Pack.Unnamed") } });
    return read;
  }

  static #defaults() {
    if ( !this.#editable ) return;
    this.#draft = normalizePack({});
    this.#errors.clear();
    this.render();
  }

  static #cancel() {
    this.close();
  }

  /**
   * Written only if no cursor image of any pack is too big (each read first, opened in this window or not; a missing one is kept:
   * the Core's cursor shows instead).
   * This browser's packs and sets always (if changed); the table's by the GM only (if changed).
   */
  static async #save() {
    const images = [this.#table, ...this.#mine.packs].flatMap(p => Object.values(p.cursors).map(c => c.image));
    await Promise.all(images.map(p => this.#measure(p)));
    if ( images.some(p => this.#isTooBig(p)) ) return ui.notifications.warn(loc("Pack.SaveRefused"));
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const chosen = key => game.settings.get(MODULE_ID, key);
    if ( this.#sets.mine !== cleanSet(chosen("cursorSetMine")) ) await game.settings.set(MODULE_ID, "cursorSetMine", this.#sets.mine);
    if ( game.user.isGM && (this.#sets.table !== setInForce("", chosen("cursorSet"))) ) await game.settings.set(MODULE_ID, "cursorSet", this.#sets.table);
    if ( this.#sets.iconMine !== cleanIconSet(chosen("iconSetMine")) ) await game.settings.set(MODULE_ID, "iconSetMine", this.#sets.iconMine);
    if ( game.user.isGM && (this.#sets.iconTable !== iconSetInForce("", chosen("iconSet"))) ) await game.settings.set(MODULE_ID, "iconSet", this.#sets.iconTable);
    const mine = normalizePacks(this.#mine);
    if ( !same(mine, normalizePacks(game.settings.get(MODULE_ID, "iconPacks"))) ) await game.settings.set(MODULE_ID, "iconPacks", mine);
    const table = normalizePack(this.#table);
    if ( game.user.isGM && !same(table, normalizePack(game.settings.get(MODULE_ID, "iconPack"))) ) await game.settings.set(MODULE_ID, "iconPack", table);
    ui.notifications.info(loc("Pack.Saved"));
    this.close();
  }
}
