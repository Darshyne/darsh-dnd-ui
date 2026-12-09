/**
 * Dead creatures on the Initiative Strip (world setting `friezeDeadMode`, PR #43 by JRII972, reshaped 2026-12-09):
 *  - `off` (default): nothing changes;
 *  - `hide`: defeated creatures disappear from the players' Strip, the GM still sees them (the old `friezeHideDefeated` box);
 *  - `remove`: creatures the Core judges dead (`api.combat.isDead`: never the PC party or an initiative event) leave the combat,
 *    their tokens and actors kept.
 * Skipping a defeated NPC's turn stays the Core's (`skipDefeatedNpcs`).
 */
export const DEAD_MODES = Object.freeze(["off", "hide", "remove"]);

/**
 * The mode in effect. Until a GM saves the new setting, the old checkbox still counts: checked means `hide`.
 * @param {string} mode         The `friezeDeadMode` value.
 * @param {boolean} legacyHide  The old `friezeHideDefeated` value.
 * @returns {"off"|"hide"|"remove"}
 */
export function deadModeOf(mode, legacyHide = false) {
  if ( DEAD_MODES.includes(mode) && (mode !== "off") ) return mode;
  return legacyHide ? "hide" : "off";
}
