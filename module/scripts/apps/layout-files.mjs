/**
 * Layout steps A6–A7 (#47), moved out of apps/layout-mode.mjs (no behaviour change) to make room for named layouts (A7b): the
 * layout file's download and reading, and the GM's « Disposition de la table ».
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { normalizeLayout } from "../core/layout-table.mjs";
import { exportLayout, importLayout } from "../core/layout-file.mjs";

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
  const ok = await foundry.applications.api.DialogV2.confirm({ classes: ["dnd5e2"], window: { title: loc("Layout.MakeTable") },
    content: `<p>${loc("Layout.MakeTableConfirm")}</p>` });
  if ( !ok || !game.user.isGM ) return;
  await game.settings.set(MODULE_ID, "layoutTable", normalizeLayout(values));
  ui.notifications.info(loc("Layout.TableSaved"));
}
