/**
 * Combat reading for the Strip. Nothing is copied: everything is read from the core Combat at each render.
 * Core V14 read in place: Combat#turns / #turn / #started (client/documents/combat.mjs:70,488),
 * Combatant#visible, #isDefeated, #isOwner; native tracker for the gestures (combat-tracker.mjs:555-672).
 */
import { hasPlayed } from "../core/initiative.mjs";
import { deadModeOf } from "../core/dead-mode.mjs";
import { setting } from "../shared.mjs";

/** The combat displayed by this client (that of the native tracker). */
export function viewedCombat() {
  return game.combats?.viewed ?? null;
}

/**
 * Should the Strip be shown for this combat?
 * GM: as soon as there are combatants; players: once the combat has started (or before, if the world wants it).
 */
export function friezeWanted(combat, { prepToPlayers = false } = {}) {
  if ( !combat || !combat.turns?.length ) return false;
  if ( combat.scene && canvas.scene && combat.scene.id !== canvas.scene.id ) return false;
  if ( game.user.isGM ) return true;
  return combat.started || prepToPlayers;
}

/** Dead creatures on the Strip, the mode in effect on this world (core/dead-mode.mjs). */
export function deadMode() {
  return deadModeOf(setting("friezeDeadMode"), setting("friezeHideDefeated"));
}

/**
 * Combatants to show, in the core's order.
 * @returns {{combatant: Combatant, index: number, active: boolean, played: boolean}[]}
 */
export function entriesOf(combat, { hideDefeated = false } = {}) {
  const out = [];
  combat.turns.forEach((combatant, index) => {
    if ( !combatant.visible ) return;             // hidden: players do not see it (the GM does)
    if ( hideDefeated && combatant.isDefeated && !game.user.isGM ) return;
    out.push({
      combatant,
      index,
      active: combat.started && index === combat.turn,
      played: hasPlayed(index, combat.turn, combat.started)
    });
  });
  return out;
}

/** Name shown to this client: the combatant's, except for a GM creature with a masked name. */
export function nameFor(combatant) {
  if ( game.user.isGM || combatant.isOwner ) return combatant.name;
  const token = combatant.token;
  const M = CONST.TOKEN_DISPLAY_MODES;
  if ( !token || [M.HOVER, M.ALWAYS].includes(token.displayName) ) return combatant.name;
  return "???";
}

/** "Niv. 5" for a PC, "FP 2" for an NPC (CR only for the GM and owners). */
export function subtitleFor(combatant) {
  const actor = combatant.actor;
  if ( !actor ) return "";
  if ( actor.type === "character" ) {
    const level = actor.system.details?.level;
    return level ? game.i18n.format("DDU.Frieze.Level", { level }) : "";
  }
  if ( !(game.user.isGM || combatant.isOwner) ) return "";
  const cr = actor.system.details?.cr;
  if ( cr === null || cr === undefined ) return "";
  const label = cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : String(cr);
  return game.i18n.format("DDU.Frieze.CR", { cr: label });
}

/** Is the initiative shown to this client for this combatant? */
export function initiativeVisible(combatant, { enemyInitiative = true } = {}) {
  if ( game.user.isGM || combatant.isOwner ) return true;
  return enemyInitiative;
}

/** Is the combatant's token visible on this client's canvas (native tracker rule)? */
export function tokenVisible(combatant) {
  const token = combatant.token?.object;
  return !!(token && canvas.ready && combatant.sceneId === canvas.scene?.id && token.visible);
}

/** Toggle "defeated" like the native tracker (combat-tracker.mjs:667). */
export async function toggleDefeated(combatant) {
  const isDefeated = !combatant.isDefeated;
  await combatant.update({ defeated: isDefeated });
  await combatant.actor?.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { overlay: true, active: isDefeated });
}

/**
 * Roll a combatant's initiative. A player goes through the dnd5e dialog (advantage, bonus:
 * Actor5e#rollInitiativeDialog, documents/actor/actor.mjs:1909); the GM rolls directly.
 */
export function rollInitiativeFor(combat, combatant, event) {
  if ( !game.user.isGM && combatant.actor ) return combatant.actor.rollInitiativeDialog({ event });
  return combat.rollInitiative([combatant.id]);
}
