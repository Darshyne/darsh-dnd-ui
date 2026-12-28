/**
 * Dead creatures on the Initiative Strip, « remove from combat » mode (core/dead-mode.mjs; PR #43 by JRII972, reshaped 2026-12-09).
 * On the active GM only, a short while after a hit point or status change, the Core takes out of the viewed combat the creatures it
 * judges dead (`api.combat.removeDead`): never the PC party or an initiative event, tokens and actors kept. The wait lets the Core
 * settle 0 HP first (Undead Fortitude, Relentless Endurance…). The « hide » mode is display only: apps/frieze.mjs.
 */
import { route } from "./router.mjs";
import { removeDeadCombatants } from "../adapter/engine.mjs";
import { viewedCombat, deadMode } from "../adapter/combat.mjs";
import { MODULE_ID, log, setting } from "../shared.mjs";

/** How long the Core gets to settle a 0 HP state before the dead are judged (ms). */
const SETTLE_MS = 600;

let timer = null;

const removes = () => !!game.users.activeGM?.isSelf && (deadMode() === "remove");

/** Ask the Core to remove the dead of the viewed combat, once the changes of the moment have settled. */
function scheduleRemoval() {
  clearTimeout(timer);
  timer = null;
  if ( !removes() || !viewedCombat() ) return;
  timer = setTimeout(async () => {
    timer = null;
    const combat = viewedCombat();
    if ( !removes() || !combat ) return;
    try {
      const removed = await removeDeadCombatants(combat);
      if ( removed ) log.info?.(`Strip: ${removed} dead combatant(s) removed from combat`);
    } catch ( err ) {
      log.error("Strip: removing the dead from combat failed", err);
    }
  }, SETTLE_MS);
}

/** Is this actor in the viewed combat? */
const fights = actor => !!actor && !!viewedCombat()?.combatants.some(c => c.actor === actor);

/** The old « Strip: hide defeated » checkbox becomes the `hide` mode, once, on the active GM. */
async function migrate() {
  if ( !game.users.activeGM?.isSelf || !setting("friezeHideDefeated") ) return;
  if ( setting("friezeDeadMode") === "off" ) await game.settings.set(MODULE_ID, "friezeDeadMode", "hide");
  await game.settings.set(MODULE_ID, "friezeHideDefeated", false);
}

/** At ready: migrate the old setting, then clear the dead already there. */
export function startFriezeDead() {
  migrate().catch(err => log.error("Strip: dead mode migration failed", err)).finally(scheduleRemoval);
}

export function registerFriezeDead() {
  for ( const hook of ["combatStart", "createCombatant", "updateCombat"] ) route(hook, "frieze: remove dead", scheduleRemoval);
  route("updateActor", "frieze: remove dead", (actor, changes) => {
    if ( foundry.utils.hasProperty(changes, "system.attributes.hp") && fights(actor) ) scheduleRemoval();
  });
  // An unlinked token's hit points live in its delta.
  route("updateToken", "frieze: remove dead", (token, changes) => {
    if ( foundry.utils.hasProperty(changes, "delta.system.attributes.hp") && fights(token.actor) ) scheduleRemoval();
  });
  for ( const hook of ["createActiveEffect", "deleteActiveEffect"] ) {
    route(hook, "frieze: remove dead", effect => {
      const actor = (effect.parent?.documentName === "Item") ? effect.parent.parent : effect.parent;
      if ( fights(actor) ) scheduleRemoval();
    });
  }
  route("updateSetting", "frieze: remove dead", changed => {
    if ( changed.key === `${MODULE_ID}.friezeDeadMode` ) scheduleRemoval();
  });
}
