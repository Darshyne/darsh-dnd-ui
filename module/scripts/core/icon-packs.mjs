/**
 * #49 (step B4): personal icon packs, the pack in force on a client, and a pack in a JSON file. Pure.
 * A user keeps named packs of their own (client setting `iconPacks`: `{ active, packs: [{ name, actions, cursors }] }`); the GM sets
 * the table's (world setting `iconPack`). In force on a client, **per pack**: the user's own active pack if they chose one, else the
 * table's, else none (the Core's icons and cursors). A personal pack that sets only Dash shows the Core's other icons, not the
 * table's: what the user sees in their pack is what they get (a mix of two packs would show entries they never chose).
 */
import { PACK_ACTIONS, PACK_CURSORS, PACK_FORMAT, PACK_VERSION, cleanPath, normalizePack } from "./icon-pack.mjs";
import { cleanName } from "./layout-file.mjs";

/** How many personal packs a client keeps. */
export const PACKS_MAX = 20;

const own = (obj, key) => !!obj && (typeof obj === "object") && Object.hasOwn(obj, key);
const entries = pack => ({ actions: pack.actions, cursors: pack.cursors });

/**
 * A client's personal packs as every reader sees them: named (text only, capped), names unique, at most PACKS_MAX, each pack
 * normalised; `active` names one of them, else "" (the table's).
 */
export function normalizePacks(raw) {
  const packs = [];
  for ( const p of Array.isArray(raw?.packs) ? raw.packs : [] ) {
    const name = cleanName(own(p, "name") ? p.name : "");
    if ( !name || packs.some(q => q.name === name) || (packs.length >= PACKS_MAX) ) continue;
    packs.push({ name, ...entries(normalizePack({ actions: p.actions, cursors: p.cursors })) });
  }
  const active = own(raw, "active") ? cleanName(raw.active) : "";
  return { active: packs.some(p => p.name === active) ? active : "", packs };
}

/** The pack in force on this client: the active personal pack, else the table's (normalised). */
export function packInForce(personal, table) {
  const mine = normalizePacks(personal);
  const chosen = mine.packs.find(p => p.name === mine.active);
  return normalizePack(chosen ?? table);
}

/** A name not yet taken among the packs: `base`, else `base (2)`, `base (3)`… */
export function freeName(packs, base) {
  const taken = new Set((packs ?? []).map(p => p.name));
  const root = cleanName(base) || "Pack";
  for ( let n = 1; ; n++ ) {
    const name = cleanName(n === 1 ? root : `${root} (${n})`);
    if ( !taken.has(name) ) return name;
  }
}

/** A pack's export file: format, version, name and entries, nothing else of the client or the world. */
export function exportPack(pack, name) {
  return { format: PACK_FORMAT, version: PACK_VERSION, name: cleanName(name), ...entries(normalizePack(pack)) };
}

/**
 * Reads a pack file (already parsed, untrusted). Returns `{ name, pack, rejected }` (`rejected`: what was left out, unknown or
 * invalid), or throws an Error whose message is "format" or "version": a refused file changes nothing.
 */
export function importPack(data) {
  if ( !data || (typeof data !== "object") || Array.isArray(data) || (data.format !== PACK_FORMAT) ) throw new Error("format");
  if ( !Number.isInteger(data.version) || (data.version < 1) || (data.version > PACK_VERSION) ) throw new Error("version");
  const pack = normalizePack(data);
  const rejected = Object.keys(data).filter(k => !["format", "version", "name", "actions", "cursors"].includes(k));
  for ( const k of Object.keys(own(data, "actions") ? data.actions ?? {} : {}) ) {
    if ( !PACK_ACTIONS.includes(k) || !cleanPath(data.actions[k]) ) rejected.push(`actions.${k}`);
  }
  for ( const k of Object.keys(own(data, "cursors") ? data.cursors ?? {} : {}) ) {
    if ( !PACK_CURSORS.includes(k) || !pack.cursors[k] ) rejected.push(`cursors.${k}`);
  }
  return { name: cleanName(typeof data.name === "string" ? data.name : ""), pack, rejected };
}
