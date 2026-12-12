import { TABLE_KEYS, layoutValue, ownsLayout } from "./core/layout-table.mjs";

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
  return layoutValue(key, { own: hasOwnLayout(), client: value, table: game.settings.get(MODULE_ID, "layoutTable") });
}

/** Whether this client has a layout of its own (A6): one of the layout settings is stored in its client storage. */
export function hasOwnLayout() {
  const storage = game.settings.storage.get("client");
  return ownsLayout(TABLE_KEYS.filter(k => storage?.getItem(`${MODULE_ID}.${k}`) != null));
}

/** Runs each layout setting's own reaction again (size, opacity, positions, side), as if it had just been written. */
export function replayLayout() {
  for ( const key of TABLE_KEYS ) game.settings.settings.get(`${MODULE_ID}.${key}`)?.onChange?.(setting(key));
}
