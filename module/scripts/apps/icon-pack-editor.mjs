/**
 * #49 (step B3): the editor of the table's icon and pointer pack (world setting `iconPack`, applied by runtime/theme.mjs), the GM's.
 * Every icon of the Core's basic actions and every situational cursor, with its preview; a file through Foundry's FilePicker, a
 * cursor's hotspot (two fields, or a click on the enlarged preview). The draft lives in the window only: nothing is written and
 * nothing changes on the Bar or the board before « Enregistrer »; « Annuler » closes; « Par défaut » empties the draft.
 * Every value goes through core/icon-pack.mjs: a refused file is not kept, its reason is shown. B4 adds a « which pack » choice
 * above the lists (`#target`), the rest stays.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { PACK_ACTIONS, normalizePack, pathError, sizeVerdict, hotspotAt, withEntry, CURSOR_SIZE } from "../core/icon-pack.mjs";
import { cursorKindsOf } from "../adapter/engine.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const PREVIEW = 96;

export class IconPackEditor extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ddu-pack-editor",
    classes: ["ddu-pack-editor", "dnd5e2", "titlebar", "das-themed"],
    window: { title: "DDU.Pack.Title", resizable: true, icon: "fa-solid fa-icons" },
    position: { width: 560, height: 720 },
    actions: {
      pick: IconPackEditor.#pick, clear: IconPackEditor.#clear, hotspot: IconPackEditor.#hotspot,
      defaults: IconPackEditor.#defaults, cancel: IconPackEditor.#cancel, save: IconPackEditor.#save
    }
  };

  /** The pack edited (B3: the table's world setting; B4 adds the user's own). */
  #target = "iconPack";
  #draft = null;
  /** Per field (`actions.dash`, `cursors.melee`): why the last file given was refused. */
  #errors = new Map();
  /** Cursor image sizes read in the browser, by path: `{ width, height }`, `null` while reading, `false` when it failed. */
  #sizes = new Map();

  async _renderHTML() {
    this.#draft ??= normalizePack(game.settings.get(MODULE_ID, this.#target));
    const note = (key, path) => {
      const n = this.#errors.has(key) ? { kind: "error", text: this.#errors.get(key) } : this.#sizeNote(path);
      return n ? `<p class="hint ddu-pack-editor__note ddu-pack-editor__note--${n.kind}">${esc(n.text)}</p>` : "";
    };
    const field = (key, value, preview) => `<div class="form-fields">${preview}
      <input type="text" name="${key}" value="${esc(value)}" placeholder="${esc(loc("Pack.CoreDefault"))}">
      <button type="button" class="icon fa-solid fa-file-image" data-action="pick" data-key="${key}" data-tooltip="${esc(loc("Pack.Pick"))}"></button>
      <button type="button" class="icon fa-solid fa-xmark" data-action="clear" data-key="${key}" data-tooltip="${esc(loc("Pack.Clear"))}"></button></div>`;
    const actions = PACK_ACTIONS.map(k => {
      const path = this.#draft.actions[k] ?? "";
      const img = path ? `<img class="ddu-pack-editor__icon" src="${esc(path)}" alt="">` : `<i class="ddu-pack-editor__icon fa-solid fa-dice-d20"></i>`;
      return `<div class="form-group"><label>${esc(loc(`Pack.Action.${k}`))}</label>${field(`actions.${k}`, path, img)}${note(`actions.${k}`, null)}</div>`;
    }).join("");
    const kinds = cursorKindsOf();
    const cursors = kinds.map(({ kind, image }) => {
      const entry = this.#draft.cursors[kind];
      const src = entry?.image ?? image;
      const size = this.#sizes.get(src);
      const mark = entry && size ? `<span class="ddu-pack-editor__spot" style="left:${(entry.x + 0.5) * PREVIEW / size.width}px;top:${(entry.y + 0.5) * PREVIEW / size.height}px"></span>` : "";
      const preview = `<span class="ddu-pack-editor__cursor" ${entry ? `data-action="hotspot" data-kind="${kind}" data-tooltip="${esc(loc("Pack.HotspotClick"))}"` : ""}>
        <img src="${esc(src)}" alt="" draggable="false">${mark}</span>`;
      const spot = entry ? `<div class="form-fields ddu-pack-editor__xy"><label>${esc(loc("Pack.Hotspot"))}</label>
        <input type="number" name="cursors.${kind}.x" value="${entry.x}" min="0" max="127" step="1">
        <input type="number" name="cursors.${kind}.y" value="${entry.y}" min="0" max="127" step="1"></div>` : "";
      return `<div class="form-group stacked"><label>${esc(loc(`Pack.Cursor.${kind}`))}</label>${field(`cursors.${kind}`, entry?.image ?? "", preview)}${spot}${note(`cursors.${kind}`, src)}</div>`;
    }).join("") || `<p class="hint">${esc(loc("Pack.NoCursors"))}</p>`;
    const root = document.createElement("form");
    root.className = "standard-form ddu-pack-editor__body";
    root.innerHTML = `<p class="hint">${esc(loc("Pack.Intro"))}</p>
      <fieldset><legend>${esc(loc("Pack.Actions"))}</legend>${actions}</fieldset>
      <fieldset><legend>${esc(loc("Pack.Cursors"))}</legend><p class="hint">${esc(loc("Pack.SizeHint"))}</p>${cursors}</fieldset>
      <footer class="form-footer">
        <button type="button" data-action="defaults"><i class="fa-solid fa-rotate-left"></i> ${esc(loc("Pack.Defaults"))}</button>
        <button type="button" data-action="cancel"><i class="fa-solid fa-xmark"></i> ${esc(loc("Pack.Cancel"))}</button>
        <button type="button" data-action="save"><i class="fa-solid fa-floppy-disk"></i> ${esc(loc("Pack.Save"))}</button></footer>`;
    for ( const { kind, image } of kinds ) this.#measure(this.#draft.cursors[kind]?.image ?? image);
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    result.addEventListener("change", event => this.#changed(event.target));
  }

  /** A field changed (typed, or set by the FilePicker): the draft takes it if the rules do, else the reason is shown. */
  #changed(input) {
    const [part, key, axis] = (input.name ?? "").split(".");
    if ( !part || !key ) return;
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

  /** A cursor image's size, read once per path in the browser; the window is drawn again once it is known. */
  #measure(path) {
    if ( !path || this.#sizes.has(path) ) return;
    this.#sizes.set(path, null);
    const img = new Image();
    img.onload = () => { this.#sizes.set(path, { width: img.naturalWidth, height: img.naturalHeight }); this.render(); };
    img.onerror = () => { this.#sizes.set(path, false); this.render(); };
    img.src = foundry.utils.getRoute(path);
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

  static #defaults() {
    this.#draft = normalizePack({});
    this.#errors.clear();
    this.render();
  }

  static #cancel() {
    this.close();
  }

  /** Written only if no cursor image is still being read or too big; the pack written is the normalised draft. */
  static async #save() {
    const images = Object.values(this.#draft.cursors).map(c => c.image);
    if ( images.some(p => this.#sizes.get(p) === null) ) return ui.notifications.warn(loc("Pack.StillReading"));
    if ( images.some(p => this.#isTooBig(p) || (this.#sizes.get(p) === false)) ) return ui.notifications.warn(loc("Pack.SaveRefused"));
    await game.settings.set(MODULE_ID, this.#target, normalizePack(this.#draft));
    ui.notifications.info(loc("Pack.Saved"));
    this.close();
  }
}
