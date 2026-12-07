/**
 * Initiative deaths (world setting `friezeDeadMode`): `off` none; `remove` removed from combat by the Core; `skip` hidden
 * in the Frieze and their turn skipped. The PC group is never affected (the Core excludes it in `api.combat.isDead`).
 */
export const DEAD_MODES = Object.freeze(["off", "remove", "skip"]);

/** The active mode: the old `friezeHideDefeated` checkbox checked means “remove” until the new setting is chosen. */
export function deadModeOf(mode, legacyHide=false) {
  if ( DEAD_MODES.includes(mode) && (mode !== "off") ) return mode;
  return legacyHide ? "remove" : "off";
}

/**
 * Skip the turn that is starting? Only in `skip` mode, for a dead combatant, and if someone remains to pass to (otherwise `nextTurn`
 * tournerait sans fin sur un combat de morts).
 */
export function skipsTurn(mode, { dead, anyAlive }) {
  return (mode === "skip") && !!dead && !!anyAlive;
}
