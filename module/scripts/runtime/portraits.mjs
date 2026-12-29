/**
 * Refresh of the live portraits when their actor or token changes.
 */
import { Portrait } from "../apps/portrait.mjs";
import { route } from "./router.mjs";
import { HP_CHANGE_HOOK, engineFlagChanges } from "../adapter/engine.mjs";

/** Actor carrying an effect (the effect can live on an item of the actor). */
function actorOfEffect(effect) {
  const parent = effect?.parent;
  return parent?.documentName === "Item" ? parent.parent : parent;
}

export function registerPortraits() {
  route("updateActor", "portraits", actor => Portrait.refreshFor(actor));
  // The engine's verdict on a hit point change: a flash held for a player plays, unless the GM's change is silent (apps/portrait.mjs).
  route(HP_CHANGE_HOOK, "portraits", change => Portrait.verdict(change?.actor, !!change?.silent));
  route("updateToken", "portraits", (token, changes) => {
    // An unlinked token keeps its HP in its delta: it is a real HP change.
    if ( "delta" in changes ) Portrait.refreshFor(token.actor);
    // §46: the climber's height (climbing indicator) — an actor's portrait (Bar, Party) has no token of its own.
    else if ( ("elevation" in changes) || ("movementAction" in changes) || engineFlagChanges(changes) ) Portrait.refreshFor(token.actor, { flash: false });
    else Portrait.refreshToken(token);
  });
  // The points of a pool (Arcane Ward) are the uses of its item.
  route("updateItem", "portraits", item => {
    if ( item.parent?.documentName === "Actor" ) Portrait.refreshFor(item.parent, { flash: false });
  });
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, "portraits", effect => {
      const actor = actorOfEffect(effect);
      if ( actor ) Portrait.refreshFor(actor, { flash: false });
    });
  }
}
