/**
 * Layout step A6 (journal §99, request #47): the table's layout. The GM makes a layout the table's default (world setting
 * `layoutTable`); a client that has never written any layout setting follows it; a client with a layout of its own keeps it until
 * « Réinitialiser ». Pure: no Foundry global.
 */
import { FADE_CHOICES } from "./scale.mjs";
import { LAYOUT_KEYS, clampScale } from "./layout-mode.mjs";
import { normalizePositions } from "./layout-position.mjs";

/** What a layout holds: the three sizes, the three resting opacities, the free positions, the Party's side. Never the theme. */
export const TABLE_KEYS = Object.freeze([...LAYOUT_KEYS, "layoutPositions", "partyPosition"]);

/** The Party's sides a layout may carry (« hidden » is a choice of the client, not a layout). */
export const PARTY_SIDES = Object.freeze(["left", "right"]);

/**
 * Keeps the valid values of a layout, each through the mode's own clamps; anything else is dropped.
 * @param {object} raw
 * @returns {object}
 */
export function normalizeLayout(raw) {
  const out = {};
  if ( !raw || (typeof raw !== "object") ) return out;
  const own = key => (Object.hasOwn(raw, key) ? raw[key] : undefined);    // never a value inherited from a prototype
  for ( const key of LAYOUT_KEYS ) {
    const value = own(key);
    if ( key.startsWith("scale") ) {
      if ( ((typeof value === "number") || ((typeof value === "string") && (value.trim() !== ""))) && Number.isFinite(Number(value)) ) {
        out[key] = clampScale(value);
      }
    }
    else if ( FADE_CHOICES.includes(String(value)) && (value !== null) && (value !== undefined) ) out[key] = String(value);
  }
  if ( own("layoutPositions") && (typeof raw.layoutPositions === "object") ) out.layoutPositions = normalizePositions(raw.layoutPositions);
  if ( PARTY_SIDES.includes(own("partyPosition")) ) out.partyPosition = raw.partyPosition;
  return out;
}

/**
 * Whether a client has a layout of its own: one of the layout settings is stored on it. Foundry stores a client setting only once it
 * has been written (client-settings.mjs:318), so a client that never changed one stores none, whatever the defaults.
 * @param {string[]} storedKeys    The keys of this module stored on the client.
 */
export function ownsLayout(storedKeys) {
  return TABLE_KEYS.some(k => storedKeys.includes(k));
}

/**
 * The value in force for one setting: the client's own if it has a layout, else the table's, else the module default (which is
 * what Foundry returns for a client setting never written).
 * @param {string} key
 * @param {{own: boolean, client: *, table: object}} sources
 */
export function layoutValue(key, { own, client, table }) {
  if ( own || !TABLE_KEYS.includes(key) ) return client;
  const fromTable = normalizeLayout(table);
  return key in fromTable ? fromTable[key] : client;
}

/**
 * Whether a layout is exactly the table's (its missing values are the defaults): then « Enregistrer » lets the client follow the
 * table again instead of keeping a copy.
 * @param {object} values      A complete layout (every TABLE_KEYS).
 * @param {object} table       The world setting `layoutTable`.
 * @param {object} defaults    The module default of every TABLE_KEYS.
 */
export function matchesTable(values, table, defaults) {
  const target = { ...defaults, ...normalizeLayout(table) };
  const mine = { ...defaults, ...normalizeLayout(values) };
  return TABLE_KEYS.every(k => JSON.stringify(mine[k]) === JSON.stringify(target[k]));
}

/**
 * What becomes of layout settings written, outside the layout mode, on a client that was following the table (the settings window
 * writes every field it shows, even untouched: config.mjs:252, and client-settings.mjs:318 then stores it).
 * - Only values equal to the module defaults (fields left as they were): they are removed again, the client still follows.
 * - At least one real change: the client takes a whole copy of the table's layout for every other key, so nothing else moves; it
 *   has its own layout from then on. A Party set to "hidden" is such a change: the side is then the client's, the rest copied.
 * @param {{written: object, defaults: object, table: object}} state   `written`: key → value written while following.
 * @returns {{following: boolean, remove: string[], write: Array<[string, *]>}}
 */
export function settleFollower({ written, defaults, table }) {
  const keys = Object.keys(written ?? {}).filter(k => TABLE_KEYS.includes(k));
  const real = keys.filter(k => JSON.stringify(written[k]) !== JSON.stringify(defaults?.[k]));
  if ( !real.length ) return { following: true, remove: keys, write: [] };
  const fromTable = normalizeLayout(table);
  return { following: false, remove: [], write: TABLE_KEYS.filter(k => !real.includes(k) && (k in fromTable)).map(k => [k, fromTable[k]]) };
}
