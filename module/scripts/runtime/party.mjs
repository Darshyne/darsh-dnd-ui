/**
 * Wiring of the Party to the core hooks (SPEC §4.3).
 */
import { Party } from "../apps/party.mjs";
import { route } from "./router.mjs";
import { AWAITING_HOOK, ENGINE_FLAGS } from "../adapter/engine.mjs";
import { MODULE_ID } from "../shared.mjs";

/** @type {Party|null} */
let party = null;

export function getParty() {
  return party;
}

export function startParty() {
  party = new Party();
  party.attach();
  party.render();
}

export function registerParty() {
  const redraw = () => party?.scheduleRender();

  for ( const hook of [
    "canvasReady", "controlToken", "userConnected",
    "createActor", "deleteActor", "createToken", "deleteToken",
    "createCombat", "updateCombat", "deleteCombat", "combatStart", "combatTurnChange",
    "createCombatant", "deleteCombatant",
    "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"
  ] ) route(hook, "party", redraw);

  // Assigned character, player colour.
  route("updateUser", "party", (_user, changes) => {
    if ( ("character" in changes) || ("color" in changes) ) redraw();
  });
  // Name, image, ownership, raised hand, inspiration; HP go through the portrait alone.
  route("updateActor", "party", (actor, changes) => {
    if ( ["name", "img", "ownership"].some(k => k in changes)
      || ((actor.type === "group") && foundry.utils.hasProperty(changes, "system.members"))
      || foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)
      || foundry.utils.hasProperty(changes, "system.attributes.inspiration") ) redraw();
  });
  // Issue #25: dnd5e Primary Party selected or removed.
  route("updateSetting", "party: primary party", changed => {
    if ( changed.key === "dnd5e.primaryParty" ) redraw();
  });
  route("updateCombatant", "party", (_c, changes) => {
    if ( foundry.utils.hasProperty(changes, ENGINE_FLAGS) || ("initiative" in changes) ) redraw();
  });
  route("updateToken", "party", (_t, changes) => {
    // actorId: transformation (the form replaces the character in the column).
    if ( ["name", "texture", "actorLink", "flags", "actorId"].some(k => k in changes) ) redraw();
  });
  route("hoverToken", "party", (token, hovered) => party?.onTokenHover(token, hovered));
  // Issue #35: who the table is waiting for (engine §381) — the hourglass alone, without redraw.
  route(AWAITING_HOOK, "party: awaiting", () => party?.markAwaited());
  // The scene tools change height with the active layer: the column can move from the edge to next to them.
  route("renderSceneControls", "party", () => requestAnimationFrame(() => party?.place()));
}
