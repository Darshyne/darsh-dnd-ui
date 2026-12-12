/**
 * Layout steps A6–A7 (#47), moved out of apps/layout-mode.mjs (no behaviour change) to make room for named layouts (A7b): the
 * layout file's download and reading, and the GM's « Disposition de la table ». A7b: the named layouts' list and dialogs.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { normalizeLayout } from "../core/layout-table.mjs";
import { NAME_MAX, exportLayout, importLayout } from "../core/layout-file.mjs";
import { normalizeNamed } from "../core/layout-named.mjs";

const dialogs = () => foundry.applications.api.DialogV2;    // read when used: the file is also imported by tests without Foundry
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
export const TABLE_ENTRY = "@table";

/**
 * A7: a layout saved as a file, with Foundry's own download (the theme export's gesture). No name: a file meant for other tables
 * holds nothing of this client or this world (named layouts, A7b, would bring one).
 */
export function downloadLayout(values, name = "") {
  const data = exportLayout(values, name);
  foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", `${MODULE_ID}-layout.json`);
}

/** A7: a layout file chosen by the user, read with Foundry's helper and parsed; null when none was chosen or it is not JSON. */
export async function pickLayoutFile() {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json" });
  const file = await new Promise(resolve => {
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });    // the picker closed without a file
    input.click();
  });
  if ( !file ) return null;
  try { return JSON.parse(await foundry.utils.readTextFromFile(file)); }
  catch {
    ui.notifications.error(loc("Layout.ImportFormat"), { console: false });
    return null;
  }
}

/** A7: a layout file's content (parsed, untrusted) read through the rules; a refused file is told on screen and gives null. */
export function readLayoutFile(data) {
  try { return importLayout(data); }
  catch ( error ) {
    // A refused file is the user's, not a fault of the module: told on screen, not logged as an error.
    ui.notifications.error(loc(error.message === "version" ? "Layout.ImportVersion" : "Layout.ImportFormat"), { console: false });
    return null;
  }
}

/** A7: what a loaded file says on screen (its words only as format arguments, which Foundry escapes: text, never markup). */
export function tellLoaded(read) {
  if ( read.rejected.length ) ui.notifications.warn("DDU.Layout.ImportRejected", { format: { keys: read.rejected.join(", ") } });
  ui.notifications.info("DDU.Layout.Imported", { format: { name: read.name || loc("Layout.Unnamed") } });
}

/** A6: the GM makes a layout the table's, after a confirmation; players without a layout of their own follow it. */
export async function makeTableLayout(values) {
  const ok = await dialogs().confirm({ classes: ["dnd5e2"], window: { title: loc("Layout.MakeTable") },
    content: `<p>${loc("Layout.MakeTableConfirm")}</p>` });
  if ( !ok || !game.user.isGM ) return;
  await game.settings.set(MODULE_ID, "layoutTable", normalizeLayout(values));
  ui.notifications.info(loc("Layout.TableSaved"));
}

/** A7b: this browser's named layouts, read safely. */
export const namedLayouts = () => normalizeNamed(game.settings.get(MODULE_ID, "layoutNamed"));

/** A7b: the list's options: a prompt, the table's layout (fixed first entry), then the named layouts (names escaped). */
export function namedOptions(selected) {
  const option = (value, label) => `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`;
  return [option("", loc("Layout.NamedPick")), option(TABLE_ENTRY, loc("Layout.TableEntry"))]
    .concat(namedLayouts().map(e => option(e.name, e.name))).join("");
}

/** A7b: a name asked for (« Enregistrer sous », rename); null when the dialog is closed. */
export function askName(title, value) {
  return dialogs().prompt({ classes: ["dnd5e2"], window: { title: loc(title) }, rejectClose: false,
    content: `<label>${loc("Layout.NameLabel")} <input type="text" name="name" maxlength="${NAME_MAX}" value="${esc(value)}" autofocus></label>`,
    ok: { callback: (event, button) => button.form.elements.name.value } });
}

/** A7b: a yes / no question about a named layout (replace, delete); the name only as escaped text. */
export function askSure(text, name) {
  return dialogs().confirm({ classes: ["dnd5e2"], window: { title: loc("Layout.Title") }, rejectClose: false,
    content: `<p>${esc(game.i18n.format(text, { name }))}</p>` });
}
