/**
 * Branchement de la Frise sur les hooks du cœur (SPEC §4.3).
 */
import { Frieze } from "../apps/frieze.mjs";
import { route } from "./router.mjs";
import { AWAITING_HOOK, FACTIONS_CHANGED_HOOK, factionAppearanceChanged, removeDeadCombatants, isDeadCombatant } from "../adapter/engine.mjs";
import { viewedCombat, deadMode } from "../adapter/combat.mjs";
import { setting, MODULE_ID, log, loc } from "../shared.mjs";
import { autoSelectsTurn } from "../core/select.mjs";
import { skipsTurn } from "../core/dead-mode.mjs";

/** @type {Frieze|null} */
let frieze = null;
let removalTimer = null;

export function scheduleDeadRemoval() {
  clearTimeout(removalTimer);
  removalTimer = null;
  if ( !game.users.activeGM?.isSelf || (deadMode() !== "remove") ) return;
  // Let the Core resolve 0 HP states and death-prevention abilities before judging.
  removalTimer = setTimeout(() => {
    removalTimer = null;
    if ( !game.users.activeGM?.isSelf || (deadMode() !== "remove") ) return;
    const combat = viewedCombat();
    if ( !combat ) return;
    removeDeadCombatants(combat).catch(err => {
      log.error("Frieze: dead combatants removal failed", err);
      ui.notifications.error(loc("Frieze.RemoveDeadError", { error: err.message }));
    });
  }, 600);
}

const skipping = new Set();

/**
 * Skip-turn mode: on the active GM, a dead combatant's turn (outside the PC party, judged by the Core) immediately passes to the next. Each
 * `nextTurn` retriggers `combatTurnChange`: consecutive dead combatants are skipped one after another. Nothing if everyone is dead.
 */
async function skipDeadTurn(combat) {
  if ( !game.users.activeGM?.isSelf || !combat?.started || (combat !== game.combat) ) return;
  const combatant = combat.combatant;
  if ( !combatant ) return;
  const key = `${combat.id}:${combat.round}:${combat.turn}:${combatant.id}`;
  if ( skipping.has(key) ) return;
  const anyAlive = combat.turns.some(c => (c !== combatant) && !isDeadCombatant(c));
  if ( !skipsTurn(deadMode(), { dead: isDeadCombatant(combatant), anyAlive }) ) return;
  skipping.add(key);
  try {
    log.info(`Frieze: dead "${combatant.name}" — turn skipped`);
    await combat.nextTurn();
  } catch ( err ) {
    log.error("Frieze: skipping a dead combatant's turn failed", err);
  } finally {
    skipping.delete(key);
  }
}

/** 0.40: the old “remove the dead” checkbox checked becomes remove mode (GM, once). */
async function migrateDeadMode() {
  if ( !game.user.isGM || !setting("friezeHideDefeated") ) return;
  if ( setting("friezeDeadMode") === "off" ) await game.settings.set(MODULE_ID, "friezeDeadMode", "remove");
  await game.settings.set(MODULE_ID, "friezeHideDefeated", false);
}

export function getFrieze() {
  return frieze;
}

/** Au ready : crée la Frise. */
export function startFrieze() {
  frieze = new Frieze();
  frieze.attach();
  frieze.render();
  scheduleDeadRemoval();
  migrateDeadMode().catch(err => log.error("Frieze: dead mode migration failed", err));
  skipDeadTurn(viewedCombat());
}

/**
 * « Sélectionner le combattant actif » : à chaque changement de tour (`combatTurnChange`, émis sur tous les clients au début du
 * combat comme à chaque tour, client/documents/combat.mjs:888), le token dont c'est le tour est contrôlé et la vue recentrée sur
 * lui (`Canvas#animatePan`, comme un clic sur son portrait). Un joueur : sa case `friezeAutoSelect`, seulement le sien. Le MJ
 * (§48) : réglage de monde `friezeAutoSelectGM` — aucun, PNJ seulement (`Combatant#isNPC` du cœur : sans joueur propriétaire,
 * client/documents/combatant.mjs:64), tous. Rien si le token n'est pas sur la scène affichée.
 * @param {Combat} combat
 */
function selectCurrent(combat) {
  if ( combat !== game.combat ) return;
  const combatant = combat.combatant;
  const token = combatant?.token?.object;
  if ( !token || (token.document.parent !== canvas.scene) ) return;
  if ( !autoSelectsTurn({ isGM: game.user.isGM, gmMode: setting("friezeAutoSelectGM"), playerOn: setting("friezeAutoSelect"),
    isOwner: combatant.isOwner, isNPC: combatant.isNPC }) ) return;
  if ( !token.controlled || (canvas.tokens.controlled.length > 1) ) token.control({ releaseOthers: true });
  canvas.animatePan({ x: token.center.x, y: token.center.y });
}

export function registerFrieze() {
  const redraw = () => frieze?.scheduleRender();
  const refresh = () => { redraw(); scheduleDeadRemoval(); };
  for ( const hook of [
    "createCombat", "updateCombat", "deleteCombat", "combatStart", "combatTurnChange",
    "createCombatant", "updateCombatant", "deleteCombatant", "canvasReady", FACTIONS_CHANGED_HOOK
  ] ) route(hook, "frieze", refresh);

  // Nom, image, disposition d'un token ; effets (pastille d'état) : redessin léger.
  route("updateToken", "frieze", (token, changes) => {
    if ( ["name", "texture", "disposition", "displayName", "hidden"].some(k => k in changes)
      || factionAppearanceChanged(changes) ) redraw();
    if ( Object.keys(changes).some(k => k === "delta" || k.startsWith("delta.") || k === "actorId") ) scheduleDeadRemoval();
  });
  route("updateActor", "frieze", (actor, changes) => {
    if ( factionAppearanceChanged(changes)
      || foundry.utils.hasProperty(changes, "system.details.type")
      || foundry.utils.hasProperty(changes, "system.identifier") || "ownership" in changes ) redraw();
    scheduleDeadRemoval();
  });
  for ( const hook of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"] ) {
    route(hook, "frieze", refresh);
  }
  route("updateSetting", "frieze: remove dead", changed => {
    if ( ![`${MODULE_ID}.friezeHideDefeated`, `${MODULE_ID}.friezeDeadMode`].includes(changed.key) ) return;
    redraw();
    scheduleDeadRemoval();
    skipDeadTurn(game.combat);
  });

  route("combatStart", "frieze-initiative", combat => frieze?.announceInitiative(combat));
  route("combatTurnChange", "frieze-select", selectCurrent);
  route("combatTurnChange", "frieze: skip dead", skipDeadTurn);
  route("hoverToken", "frieze", (token, hovered) => frieze?.onTokenHover(token, hovered));
  // Issue #35 : qui la table attend (moteur §381) — le sablier seul, sans redessin.
  route(AWAITING_HOOK, "frieze: awaiting", () => frieze?.markAwaited());
}
