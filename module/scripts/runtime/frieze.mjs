/**
 * Wiring of the Strip to the core hooks (SPEC §4.3).
 */
import { Frieze } from "../apps/frieze.mjs";
import { route } from "./router.mjs";
import { AWAITING_HOOK, FACTIONS_CHANGED_HOOK, factionAppearanceChanged } from "../adapter/engine.mjs";
import { setting } from "../shared.mjs";
import { autoSelectsTurn } from "../core/select.mjs";
import { registerFriezeDead, startFriezeDead } from "./frieze-dead.mjs";

/** @type {Frieze|null} */
let frieze = null;

export function getFrieze() {
  return frieze;
}

/** At ready: creates the Strip. */
export function startFrieze() {
  frieze = new Frieze();
  frieze.attach();
  frieze.render();
  startFriezeDead();
}

/**
 * "Sélectionner le combattant actif": at each turn change (`combatTurnChange`, emitted on all clients at the start of
 * combat as at each turn, client/documents/combat.mjs:888), the token whose turn it is is controlled and the view recentred on
 * it (`Canvas#animatePan`, like a click on its portrait). A player: their `friezeAutoSelect` checkbox, only their own. The GM
 * (§48): world setting `friezeAutoSelectGM` — none, NPCs only (the core's `Combatant#isNPC`: without a player owner,
 * client/documents/combatant.mjs:64), all. Nothing if the token is not on the displayed scene.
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
  for ( const hook of [
    "createCombat", "updateCombat", "deleteCombat", "combatStart", "combatTurnChange",
    "createCombatant", "updateCombatant", "deleteCombatant", "canvasReady", FACTIONS_CHANGED_HOOK
  ] ) route(hook, "frieze", redraw);

  // Name, image, disposition of a token; effects (condition badge): light redraw.
  route("updateToken", "frieze", (token, changes) => {
    if ( ["name", "texture", "disposition", "displayName", "hidden"].some(k => k in changes)
      || factionAppearanceChanged(changes) ) redraw();
  });
  route("updateActor", "frieze", (actor, changes) => {
    if ( factionAppearanceChanged(changes)
      || foundry.utils.hasProperty(changes, "system.details.type")
      || foundry.utils.hasProperty(changes, "system.identifier") || "ownership" in changes ) redraw();
  });
  for ( const hook of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"] ) {
    route(hook, "frieze", redraw);
  }

  route("combatStart", "frieze-initiative", combat => frieze?.announceInitiative(combat));
  route("combatTurnChange", "frieze-select", selectCurrent);
  route("hoverToken", "frieze", (token, hovered) => frieze?.onTokenHover(token, hovered));
  // Issue #35: who the table is waiting for (engine §381) — the hourglass alone, without redraw.
  route(AWAITING_HOOK, "frieze: awaiting", () => frieze?.markAwaited());
  registerFriezeDead();
}
