/**
 * Issue #35 (engine §381): the hourglass on the Party portraits and the Strip cells. Put and removed without redrawing the component:
 * each element carries `data-token-id` / `data-actor-id`, the badge goes in its frame. The list comes from the engine (`awaitingOf`), which
 * decides what this client may see; nothing is computed here.
 */

import { awaitedKeys, awaitedNames } from "../core/awaiting.mjs";
import { awaitingOf } from "../adapter/engine.mjs";
import { loc } from "../shared.mjs";

const BADGE = "ddu-awaiting";

/**
 * Puts or removes the hourglass on each element of `root` that matches `selector`.
 * @param {HTMLElement|null} root
 * @param {string} selector             The elements of a creature (Party `li`, Strip cell).
 * @param {string} [frameSelector]      Where to put the badge in the element (default: the element itself).
 */
export function markAwaited(root, selector, frameSelector=null) {
  if ( !root ) return;
  const keys = awaitedKeys(awaitingOf());
  for ( const el of root.querySelectorAll(selector) ) {
    const names = awaitedNames(keys, { tokenId: el.dataset.tokenId ?? null, actorId: el.dataset.actorId ?? null });
    const host = (frameSelector && el.querySelector(frameSelector)) || el;
    const badge = host.querySelector(`:scope > .${BADGE}`);
    el.classList.toggle(`${BADGE}--on`, !!names);
    if ( !names ) { badge?.remove(); continue; }
    // Just the hourglass: no name (the user, 2026-11-06).
    const tip = loc("Awaiting.Someone");
    if ( badge ) { badge.dataset.tooltip = tip; continue; }
    host.insertAdjacentHTML("beforeend", `<i class="${BADGE} fa-solid fa-hourglass-half" data-tooltip="${foundry.utils.escapeHTML(tip)}"></i>`);
  }
}
