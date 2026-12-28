/**
 * Layout step A7b (#47): named layouts, kept per browser (client setting `layoutNamed`). Each holds exactly what a layout holds
 * (TABLE_KEYS, through `normalizeLayout`) and a name (text only, capped: `cleanName`). Pure.
 */
import { normalizeLayout } from "./layout-table.mjs";
import { cleanName } from "./layout-file.mjs";

/** How many named layouts a browser keeps. */
export const NAMED_MAX = 20;

/** The stored list as every reader sees it: named entries only, names unique, at most NAMED_MAX, each layout normalised. */
export function normalizeNamed(raw) {
  const list = [];
  for ( const entry of Array.isArray(raw) ? raw : [] ) {
    const name = cleanName(entry && (typeof entry === "object") && Object.hasOwn(entry, "name") ? entry.name : "");
    if ( !name || list.some(e => e.name === name) || (list.length >= NAMED_MAX) ) continue;
    list.push({ name, layout: normalizeLayout(entry.layout) });
  }
  return list;
}

/**
 * The list with a layout stored under a name: replaced in place when the name exists (`replaced`), else added at the end.
 * Throws "name" for an empty name, "full" when NAMED_MAX are already kept.
 */
export function storeNamed(raw, name, layout) {
  const list = normalizeNamed(raw);
  const clean = cleanName(name);
  if ( !clean ) throw new Error("name");
  const replaced = list.some(e => e.name === clean);
  if ( !replaced && (list.length >= NAMED_MAX) ) throw new Error("full");
  const entry = { name: clean, layout: normalizeLayout(layout) };
  return { list: replaced ? list.map(e => (e.name === clean ? entry : e)) : [...list, entry], name: clean, replaced };
}

/** The list with one entry renamed. Throws "name" for an empty name or one already taken by another entry. */
export function renameNamed(raw, from, to) {
  const list = normalizeNamed(raw);
  const clean = cleanName(to);
  if ( !clean || list.some(e => (e.name === clean) && (e.name !== from)) ) throw new Error("name");
  return list.map(e => (e.name === from ? { ...e, name: clean } : e));
}

/** The list without one entry. */
export function deleteNamed(raw, name) {
  return normalizeNamed(raw).filter(e => e.name !== name);
}
