/**
 * §54 (issue #6): when the GM asks for a roll (engine ≥ 0.262.0, its SPEC §242), the BG3-style window takes the request
 * on the machine of whoever rolls — client setting `rollWindow` (settings.mjs, on by default); off, the engine opens the dnd5e window.
 *
 * Dice So Nice, if installed, rolls the dice of this roll as usual — but each one only sees their own roll: on the other machines, the
 * `diceSoNiceMessagePreProcess` hook (provided by Dice So Nice so a module can change its decision to animate, its main.js 6.4.4) turns it off.
 */
import { MODULE_ID } from "../shared.mjs";
import { route } from "./router.mjs";
import { RollWindow, OPEN_WINDOWS } from "../apps/roll-window.mjs";
import { GROUP_ROLL_PROMPT_HOOK, isGroupRollResult } from "../adapter/engine.mjs";

export function registerRollWindow() {
  // One window at a time: a request arriving while another is open waits for it to close (seen in game: two requests to the same
  // character overlapped). If its delay passes during the wait, the engine rolls and it does not open.
  let queue = Promise.resolve();
  route(GROUP_ROLL_PROMPT_HOOK, "BG3 roll window", prompt => {
    if ( prompt.result || !game.settings.get(MODULE_ID, "rollWindow") ) return;
    prompt.result = queue.then(() => (prompt.signal?.aborted ? null : new RollWindow(prompt).run()));
    // A failing window does not hold back the following ones: the failure stays that of its request (the engine logs it), the queue
    // moves on. Without that, all later requests were rejected straight away, with neither window nor roll, until reload.
    queue = prompt.result.catch(() => {});
  });
  // An effect applied, changed or removed on the character of an open window: its tiles and mode are read again (on the next turn of the
  // loop: the actor has then prepared its new data).
  const onEffect = effect => {
    const actor = (effect?.parent instanceof Actor) ? effect.parent : effect?.parent?.actor;
    if ( !actor ) return;
    for ( const w of OPEN_WINDOWS ) if ( w.actor?.uuid === actor.uuid ) setTimeout(() => w.refreshFromActor(), 0);
  };
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) route(hook, "BG3 roll window: effects", onEffect);
  route("diceSoNiceMessagePreProcess", "requested rolls: only one's own 3D dice", (messageId, interception) => {
    const message = game.messages.get(messageId);
    if ( isGroupRollResult(message) && !message.author?.isSelf ) interception.willTrigger3DRoll = false;
  });
}
