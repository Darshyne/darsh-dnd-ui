/**
 * #49 (step B2): the table's icon and pointer pack, pure. One shape for the world setting now and the pack files later (B4):
 * `{ format, version, actions: { <basic action>: <path> }, cursors: { <kind>: { image: <path>, x, y } } }`.
 * Every reader goes through `normalizePack`: unknown keys dropped, hotspots clamped, paths kept only when `cleanPath` accepts them.
 * An empty pack changes nothing.
 */
export const PACK_FORMAT = "darsh-dnd-ui-icon-pack";
export const PACK_VERSION = 1;

/** The Core's basic actions, by their `basicAction` key (Core `content/actions.mjs`). */
export const PACK_ACTIONS = Object.freeze(["dash", "disengage", "dodge", "escape", "ready", "improvised", "hide", "search", "help", "unarmed"]);
/** The Core's situational cursor kinds (Core `api.ui.cursorKinds()`, #417). */
export const PACK_CURSORS = Object.freeze(["move", "stairs", "melee", "ranged", "spell", "outOfRange", "invalid"]);

/** A browser draws a cursor image of at most 128 px a side: a hotspot lies inside it. */
const HOTSPOT_MAX = 127;
const IMAGE = /\.(?:svg|png|webp|jpe?g|gif|avif)$/i;
/** Letters (accents too), digits, space and `_ - . / % ~ +`: no quote, parenthesis, backslash or colon (so no `javascript:`, `data:`). */
const SAFE = /^[\p{L}\p{N} _\-./%~+]+$/u;

/**
 * A path of this Foundry's data kept as is, else null: a relative path (no leading `/`, no `..` segment, no scheme), of safe
 * characters only, ending with an image extension, at most 256 characters.
 */
export function cleanPath(path) {
  if ( typeof path !== "string" ) return null;
  const p = path.trim();
  if ( !p || (p.length > 256) || p.startsWith("/") || !SAFE.test(p) || !IMAGE.test(p) ) return null;
  return p.split("/").some(part => (part === "..") || (part === ".") || !part) ? null : p;
}

const own = (obj, key) => !!obj && (typeof obj === "object") && Object.hasOwn(obj, key);
const hotspot = value => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), HOTSPOT_MAX) : 0;
};

/** The pack as every reader sees it. Another format, or a newer version, reads as an empty pack. */
export function normalizePack(raw) {
  const pack = { format: PACK_FORMAT, version: PACK_VERSION, actions: {}, cursors: {} };
  if ( !raw || (typeof raw !== "object") || Array.isArray(raw) ) return pack;
  if ( own(raw, "format") && (raw.format !== PACK_FORMAT) ) return pack;
  if ( own(raw, "version") && !(Number(raw.version) <= PACK_VERSION) ) return pack;
  for ( const key of PACK_ACTIONS ) {
    const path = own(raw.actions, key) ? cleanPath(raw.actions[key]) : null;
    if ( path ) pack.actions[key] = path;
  }
  for ( const kind of PACK_CURSORS ) {
    const entry = own(raw.cursors, kind) ? raw.cursors[kind] : null;
    const image = own(entry, "image") ? cleanPath(entry.image) : null;
    if ( image ) pack.cursors[kind] = { image, x: hotspot(entry.x), y: hotspot(entry.y) };
  }
  return pack;
}

/**
 * The CSS variables to set on the root for the Core's cursor kinds: `[[variable, value | null]]`, null = remove. The value is built
 * here only (`url("<routed>") x y`); `route` gives the served path (Foundry's getRoute), checked again before use.
 * @param {object} pack                 A normalised pack.
 * @param {Array<{kind, variable}>} kinds  The Core's list.
 * @param {(path: string) => string} route
 */
export function cursorPlan(pack, kinds, route) {
  const plan = [];
  for ( const { kind, variable } of Array.isArray(kinds) ? kinds : [] ) {
    if ( !/^--[a-z0-9-]+$/.test(variable ?? "") ) continue;   // a custom property name, nothing else
    const entry = own(pack?.cursors, kind) ? pack.cursors[kind] : null;
    const served = entry ? String(route(entry.image) ?? "") : "";
    const safe = served && /^[\p{L}\p{N} _\-./%~+]+$/u.test(served);
    plan.push([variable, safe ? `url("${served}") ${entry.x} ${entry.y}` : null]);
  }
  return plan;
}
