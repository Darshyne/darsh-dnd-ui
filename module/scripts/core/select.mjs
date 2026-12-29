/**
 * The preselection of the active combatant at each turn (runtime/frieze.mjs, SPEC §48). Pure.
 */

/** The GM's choices (world setting `friezeAutoSelectGM`). */
export const GM_SELECT_MODES = Object.freeze(["none", "npc", "all"]);

/**
 * Must the token whose turn it is be selected on this client? The GM follows their setting (`none` / `npc`: only a
 * combatant without a player owner / `all`); a player, their `friezeAutoSelect` checkbox, for their own combatants only.
 * @param {{isGM: boolean, gmMode: string, playerOn: boolean, isOwner: boolean, isNPC: boolean}} state
 */
export function autoSelectsTurn({ isGM, gmMode, playerOn, isOwner, isNPC }) {
  if ( !isOwner ) return false;
  if ( isGM ) return (gmMode === "all") || ((gmMode === "npc") && isNPC);
  return !!playerOn;
}
