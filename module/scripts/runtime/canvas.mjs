/**
 * Scene: wiring of the softened path drawing, the softened movement and the following camera (apps/canvas.mjs).
 */
import { installRuler, installMotion, followToken, quietCorePan, refreshRulers, stopCameraFollow } from "../apps/canvas.mjs";
import { route } from "./router.mjs";

/** At `init`: the core then freezes the movement actions (client/game.mjs:812). */
export function registerCanvas() {
  installMotion();
  for ( const hook of ["combatStart", "updateCombat", "deleteCombat", "createCombatant", "deleteCombatant"] ) {
    route(hook, "token ruler: combat or not", refreshRulers);
  }
  route("moveToken", "camera: follow own token", (document, movement, operation, user) =>
    followToken(document, movement, user));
  route("preUpdateToken", "camera: skip the core quick pan", quietCorePan);
  route("canvasTearDown", "camera: stop following", stopCameraFollow);
}

/** At `setup`: ruler class already set by the system, scene not yet drawn. */
export function setupCanvas() {
  installRuler();
}
