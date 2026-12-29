/**
 * Wiring of the Bar to the core hooks (SPEC §4.3).
 */
import { Bar } from "../apps/bar.mjs";
import { route } from "./router.mjs";
import { setting, log } from "../shared.mjs";
import { recordDeparture, returnWeapons } from "../adapter/weapon-return.mjs";
import { syncSpellWeapons, deciderOf } from "../adapter/spell-weapons.mjs";
import { SPELL_WEAPON_HOOK } from "../adapter/engine.mjs";

/** @type {Bar|null} */
let bar = null;

export function getBar() {
  return bar;
}

export function startBar() {
  bar = new Bar();
  bar.attach();
  bar.render();
}


/** The fields a walking step changes (`_id` is always there). */
// 0.25.1: `_movementHistory` (in combat, each step carries the movement history) and `_regions` (regions crossed) are
// steps too — without them, each square of a walk in combat redrew the whole Bar (~55 ms with three rows, measured on 2026-10-18).
const MOVE_KEYS = new Set(["_id", "x", "y", "elevation", "rotation", "level", "sort", "movementAction", "_movementHistory", "_regions"]);
const onlyMoved = changes => Object.keys(changes ?? {}).every(k => MOVE_KEYS.has(k));

export function registerBar() {
  const redraw = () => bar?.scheduleRender();
  const mine = actor => !!bar?.actor && (actor?.id === bar.actor.id);
  // 0.25.1: as long as the Bar's token walks, it does not redraw; only once, still for half a second. A click-to-move
  // walk of the engine chains core movements; on The Forge each piece waits for the server, and the old fixed delay
  // (0.4 s) expired mid-walk — a full redraw per piece, the animation frozen. Walking: core movement pending or
  // paused, or walk animation in progress (V14, documents/token.mjs `movement.state`, canvas/placeables/token.mjs `animationContexts`).
  const moving = doc => ["pending", "paused"].includes(doc?.movement?.state)
    || !!doc?.object?.animationContexts?.has?.(doc.object.movementAnimationName);
  const walking = () => (bar?.actor?.getActiveTokens?.(false, true) ?? []).some(moving);
  // 0.25.2: when still, the Bar only recomputes what depends on the position (`refreshPosition`: greying reasons, ring) — unless the
  // sheet, an item, an effect or the combatant changed during the walk: then a full render.
  let waiting = null;
  let full = false;
  const redrawWhenStill = ({ complete=false }={}) => {
    full ||= complete;
    if ( waiting ) return;
    let still = 0;
    const check = () => {
      still = walking() ? 0 : still + 1;
      if ( still < 2 ) { waiting = setTimeout(check, 250); return; }
      waiting = null;
      const wasFull = full;
      full = false;
      if ( wasFull || !bar?.refreshPosition ) redraw();
      else bar.refreshPosition();
    };
    waiting = setTimeout(check, 250);
  };
  // What changes during the walk (sheet, effects, budget) also waits for the end, and asks for a full render.
  const redrawMine = () => (walking() ? redrawWhenStill({ complete: true }) : redraw());

  for ( const hook of [
    "controlToken", "canvasReady", "createCombat", "updateCombat", "deleteCombat", "combatStart",
    "combatTurnChange", "createCombatant", "deleteCombatant"
  ] ) route(hook, "bar", redraw);

  route("updateUser", "bar", (user, changes) => {
    if ( user.isSelf && ("character" in changes) ) redraw();
  });
  route("updateActor", "bar", actor => {
    if ( mine(actor) ) redrawMine();
  });
  for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
    route(hook, "bar", item => {
      if ( mine(item.parent) ) redrawMine();
    });
  }
  // 0.19.0: a weapon of a set leaving the sheet is noted; picked up, it takes its place back (equipped if its set is in hand).
  // On the active GM (adapter/weapon-return.mjs).
  route("preDeleteItem", "bar", item => {
    if ( game.users.activeGM?.isSelf ) recordDeparture(item);
  });
  route("createItem", "bar", async item => {
    if ( !game.users.activeGM?.isSelf || (item.parent?.documentName !== "Actor") ) return;
    const back = await returnWeapons(item.parent);
    for ( const r of back ) log.info?.(`${item.parent.name}: ${item.name} back in weapon set ${r.set + 1}`);
  });
  // §70 (engine §554): a spell weapon (Flame Blade, Produce Flame) goes into a hand of the weapon set in hand while the spell lasts,
  // then leaves the Bar. §72: done by the actor's decider (its player, else the active GM). §76: in a summoned set, apart from the numbered sets; the hand
  // was chosen before the cast, in the engine's window (engine §567).
  route(SPELL_WEAPON_HOOK, "bar", async ({ actor, item, activity, active }={}) => {
    if ( (actor?.documentName !== "Actor") || !deciderOf(actor)?.isSelf ) return;
    const ref = (item?.id && activity?.id) ? `Item.${item.id}.Activity.${activity.id}` : null;
    const { held, released } = await syncSpellWeapons(actor, {
      added: active ? ref : null, ended: active ? null : ref
    });
    if ( held.length || released.length ) log.info?.(`${actor.name}: spell weapon ${active ? "in hand" : "gone"} (${[...held, ...released].join(", ")})`);
  });
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, "bar", effect => {
      const actor = effect.parent?.documentName === "Item" ? effect.parent.parent : effect.parent;
      if ( mine(actor) ) redrawMine();
    });
  }
  // The engine's budget (combatant flags) and movement (token history): pips and ring.
  route("updateCombatant", "bar", combatant => {
    if ( mine(combatant.actor) ) redrawMine();
  });
  // Lighting recomputed by the core (light moved, scene darkness, magical darkness): the indicator alone.
  route("lightingRefresh", "bar", () => bar?.refreshLight());
  // A simple walking step (position, rotation, level): the Bar redraws only once, the token stopped. A click-to-move walk
  // of the engine updates the token at each checkpoint; a full redraw (35-45 ms for a PC, measured on 2026-10-17) per
  // square froze the animation — jerky on The Forge, where each piece also waits for the server.
  route("updateToken", "bar", (token, changes) => {
    // Transformation (Wild Shape, polymorph): the token keeps its id but changes actor; if it is
    // controlled, the Bar must follow the new actor (no controlToken is emitted).
    if ( ("actorId" in changes) && token.object?.controlled ) return redraw();
    if ( !mine(token.actor) ) return;
    if ( onlyMoved(changes) ) return redrawWhenStill();
    redrawMine();
  });
}

/**
 * Collapse the core macro bar when the Bar replaces it. World setting for the GM: keep their
 * macro bar, the Bar sitting above it (it is the first child of #ui-bottom, the macro bar
 * follows).
 */
export function applyHotbarSetting() {
  const gmKeeps = game.user?.isGM && setting("barGMHotbar");
  document.body.classList.toggle("ddu-hide-hotbar", !!bar && setting("barHideHotbar") && !gmKeeps);
}
