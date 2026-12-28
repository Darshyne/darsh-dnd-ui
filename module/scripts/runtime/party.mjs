/**
 * Branchement du Groupe sur les hooks du cœur (SPEC §4.3).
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

  // Personnage assigné, couleur du joueur.
  route("updateUser", "party", (_user, changes) => {
    if ( ("character" in changes) || ("color" in changes) ) redraw();
  });
  // Nom, image, propriété, main levée, inspiration ; les PV passent par le portrait seul.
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
    // actorId : transformation (la forme remplace le personnage dans la colonne).
    if ( ["name", "texture", "actorLink", "flags", "actorId"].some(k => k in changes) ) redraw();
  });
  route("hoverToken", "party", (token, hovered) => party?.onTokenHover(token, hovered));
  // Issue #35 : qui la table attend (moteur §381) — le sablier seul, sans redessin.
  route(AWAITING_HOOK, "party: awaiting", () => party?.markAwaited());
  // Les outils de scène changent de hauteur avec la couche active : la colonne peut passer du bord à côté d'eux.
  route("renderSceneControls", "party", () => requestAnimationFrame(() => party?.place()));
}
