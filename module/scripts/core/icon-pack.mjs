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
/** The board's cursor kinds: the Core's (`api.ui.cursorKinds()`, #417), then those of DAS · Loot & Trade (`api.cursorKinds()`). */
export const PACK_CURSORS = Object.freeze(["move", "stairs", "melee", "ranged", "spell", "outOfRange", "invalid",
  "loot", "lootFar", "lootGo", "disarm", "disarmFar", "locked", "use", "steal", "shop"]);

/** A browser draws a cursor image of at most 128 px a side: a hotspot lies inside it. */
const HOTSPOT_MAX = 127;
const IMAGE = /\.(?:svg|png|webp|jpe?g|gif|avif)$/i;
/** Letters (accents too), digits, space and `_ - . / % ~ +`: no quote, parenthesis, backslash or colon (so no `javascript:`, `data:`). */
const SAFE = /^[\p{L}\p{N} _\-./%~+]+$/u;
/**
 * The Forge's assets library: what its file picker returns (forge-vtt 1.17.0, `ASSETS_LIBRARY_URL_PREFIX` + owner id + path). The one
 * absolute address kept, written exactly so (lower case, no port, no user info); its path passes the same rules as a local one.
 */
const FORGE = "https://assets.forge-vtt.com/";

/**
 * Why a path is refused (B3 shows it): `empty`, `long` (over 256), `scheme` (a `:`, so `https:`, `data:`…), `absolute` (leading `/`),
 * `chars` (a quote, parenthesis, backslash…), `segment` (`..`, `.` or empty), `extension` (not an image); null when kept.
 * An address of the Forge's assets library (`FORGE`) is judged by its path, so no query, fragment or port can follow.
 */
export function pathError(path) {
  let p = (typeof path === "string") ? path.trim() : "";
  if ( p.startsWith(FORGE) ) p = p.slice(FORGE.length);
  if ( !p ) return "empty";
  if ( p.length > 256 ) return "long";
  if ( p.includes(":") ) return "scheme";
  if ( p.startsWith("/") ) return "absolute";
  if ( !SAFE.test(p) ) return "chars";
  if ( p.split("/").some(part => (part === "..") || (part === ".") || !part) ) return "segment";
  return IMAGE.test(p) ? null : "extension";
}

/** The address a browser loads for a pack's image (`route`: Foundry's getRoute); one place for the Bar, the board and the editor. */
export function servedPath(path, route) {
  return String(path).startsWith(FORGE) ? path : route(path);    // getRoute would put the route prefix before `https:`
}

/** A path of this Foundry's data kept as is (trimmed), else null: see `pathError`. */
export function cleanPath(path) {
  return pathError(path) ? null : path.trim();
}

/** B3: a cursor image's size verdict — `unknown` (not read), `tooBig` (over 128 px a side: refused), `large` (over 32), `ok`. */
export const CURSOR_SIZE = Object.freeze({ recommended: 32, max: HOTSPOT_MAX + 1 });
export function sizeVerdict(width, height) {
  if ( !(width > 0) || !(height > 0) ) return "unknown";
  if ( (width > CURSOR_SIZE.max) || (height > CURSOR_SIZE.max) ) return "tooBig";
  return ((width > CURSOR_SIZE.recommended) || (height > CURSOR_SIZE.recommended)) ? "large" : "ok";
}

/** B3: the hotspot of a click at (x, y) on a preview `shown` px wide showing an image of `size` px: inside the image, whole numbers. */
export function hotspotAt(x, y, shown, size) {
  const at = v => Math.min(Math.max(Math.floor(v * size.width / shown.width), 0), size.width - 1, HOTSPOT_MAX);
  const atY = v => Math.min(Math.max(Math.floor(v * size.height / shown.height), 0), size.height - 1, HOTSPOT_MAX);
  return { x: at(x), y: atY(y) };
}

/** B3: the draft with one entry changed (null removes it), normalised again: nothing the normaliser refuses stays. */
export function withEntry(pack, part, key, value) {
  const next = { ...normalizePack(pack), actions: { ...pack?.actions }, cursors: { ...pack?.cursors } };
  if ( value === null ) delete next[part][key];
  else next[part][key] = value;
  return normalizePack(next);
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
 * The CSS variables to set on the root for the board's cursor kinds: `[[variable, value | null]]`, null = remove. The value is built
 * here only (`url("<routed>") x y`); `route` gives the served path (Foundry's getRoute), checked again before use.
 * @param {object} pack                 A normalised pack.
 * @param {Array<{kind, variable}>} kinds  The published lists (adapter/cursors.mjs).
 * @param {(path: string) => string} route
 */
export function cursorPlan(pack, kinds, route) {
  const plan = [];
  for ( const { kind, variable } of Array.isArray(kinds) ? kinds : [] ) {
    if ( !/^--[a-z0-9-]+$/.test(variable ?? "") ) continue;   // a custom property name, nothing else
    const entry = own(pack?.cursors, kind) ? pack.cursors[kind] : null;
    const served = entry ? String(servedPath(entry.image, route) ?? "") : "";
    const safe = served && SAFE.test(served.startsWith(FORGE) ? served.slice(FORGE.length) : served);    // the colon only in FORGE
    plan.push([variable, safe ? `url("${served}") ${entry.x} ${entry.y}` : null]);
  }
  return plan;
}
