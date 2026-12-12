import { TABLE_KEYS, layoutValue, ownsLayout, settleFollower } from "./core/layout-table.mjs";

export const MODULE_ID = "darsh-dnd-ui";

/** Réglages de taille, un par composant (Frise, Groupe, Barre). */
export const SCALE_KEYS = Object.freeze(["scaleFrieze", "scaleParty", "scaleBar"]);

export const log = {
  info: (...a) => console.log(`${MODULE_ID} |`, ...a),
  warn: (...a) => console.warn(`${MODULE_ID} |`, ...a),
  error: (...a) => console.error(`${MODULE_ID} |`, ...a)
};

/** Traduction d'une clé du module (`DDU.x` → `DDU.x`). */
export function loc(key, data) {
  const full = `DDU.${key}`;
  return data ? game.i18n.format(full, data) : game.i18n.localize(full);
}

/** A setting's value; for a layout setting, the value in force (A6: the client's own layout, else the table's, else the default). */
export function setting(key) {
  const value = game.settings.get(MODULE_ID, key);
  if ( !TABLE_KEYS.includes(key) || !game.settings.settings.has(`${MODULE_ID}.layoutTable`) ) return value;
  return layoutValue(key, { own: !followsTable(), client: value, table: game.settings.get(MODULE_ID, "layoutTable") });
}

/*
 * A6: whether this client follows the table's layout, kept in memory. Read once from the client storage at the first layout read
 * (no layout setting stored: it follows), then changed only here: by the layout mode, and by `layoutWritten` below.
 */
let following = null;
let replaying = false;
let written = {};
let settleTimer = null;

/** Whether this client follows the table's layout (it has no layout of its own). */
export function followsTable() {
  if ( following === null ) {
    const storage = game.settings.storage.get("client");
    following = !ownsLayout(TABLE_KEYS.filter(k => storage?.getItem(`${MODULE_ID}.${k}`) != null));
  }
  return following;
}

/** The layout mode sets it: false before it writes a whole copy, true once it has cleared the client's own values. */
export function setFollowsTable(value) {
  following = !!value;
  written = {};
  clearTimeout(settleTimer);
}

/**
 * Every layout setting's reaction to a change starts here (settings.mjs). On a client following the table, the writes made outside
 * the layout mode (the settings window writes every field, even untouched) are gathered, then settled together (core settleFollower).
 */
export function layoutWritten(key, value) {
  if ( replaying || !followsTable() ) return;
  written[key] = value;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(settleWritten, 300);
}

async function settleWritten() {
  const defaults = Object.fromEntries(TABLE_KEYS.map(k => [k, game.settings.settings.get(`${MODULE_ID}.${k}`)?.default]));
  const result = settleFollower({ written, defaults, table: game.settings.get(MODULE_ID, "layoutTable") });
  written = {};
  const storage = game.settings.storage.get("client");
  for ( const key of result.remove ) storage.removeItem(`${MODULE_ID}.${key}`);
  following = result.following;
  for ( const [key, value] of result.write ) await game.settings.set(MODULE_ID, key, value);
  replayLayout();
}

/** Runs each layout setting's own reaction again (size, opacity, positions, side), as if it had just been written. */
export function replayLayout() {
  replaying = true;
  try {
    for ( const key of TABLE_KEYS ) game.settings.settings.get(`${MODULE_ID}.${key}`)?.onChange?.(setting(key));
  }
  finally { replaying = false; }
}
