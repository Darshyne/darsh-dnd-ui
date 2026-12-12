/**
 * Layout step A7a (journal §100, request #47): a layout in a JSON file. The file holds exactly what A6 calls a layout (TABLE_KEYS:
 * sizes, resting opacities, free positions, the Party's side), a format name and a version; never the theme. Import treats the
 * file as untrusted: unknown format or version refused, every value through the mode's own clamps, unknown keys dropped. Pure.
 */
import { TABLE_KEYS, normalizeLayout } from "./layout-table.mjs";

export const LAYOUT_FORMAT = "darsh-dnd-ui-layout";
export const LAYOUT_VERSION = 1;
export const NAME_MAX = 60;

/** A layout's name as plain text: control characters removed, trimmed, capped. Shown escaped, never as markup. */
export function cleanName(name) {
  return String(name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, NAME_MAX);
}

/**
 * A layout's export file.
 * @param {object} values    A layout (TABLE_KEYS); anything else is left out.
 * @param {string} [name]
 */
export function exportLayout(values, name) {
  return { format: LAYOUT_FORMAT, version: LAYOUT_VERSION, name: cleanName(name), layout: normalizeLayout(values) };
}

/**
 * Reads a layout file (already parsed). Returns `{ name, layout, rejected }` (`rejected`: the keys left out, unknown or invalid),
 * or throws an Error whose message is "format" or "version": a refused file changes nothing.
 */
export function importLayout(data) {
  if ( !data || (typeof data !== "object") || (data.format !== LAYOUT_FORMAT) ) throw new Error("format");
  if ( data.version !== LAYOUT_VERSION ) throw new Error("version");
  const raw = (data.layout && (typeof data.layout === "object")) ? data.layout : {};
  const layout = normalizeLayout(raw);
  const rejected = Object.keys(raw).filter(k => !(k in layout) || !TABLE_KEYS.includes(k)).slice(0, 20).map(cleanName);
  const positions = raw.layoutPositions;
  if ( positions && (typeof positions === "object") ) {
    for ( const part of Object.keys(positions) ) if ( !(part in (layout.layoutPositions ?? {})) ) rejected.push(cleanName(`layoutPositions.${part}`));
  }
  return { name: cleanName(data.name), layout, rejected };
}
