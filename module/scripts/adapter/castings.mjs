/**
 * The ways a spell can be cast or used from its cell (issue #53). A granted spell (Magic Initiate, a species' spell) carries the
 * ordinary casting, which spends a slot, and dnd5e's free casting, which does not: the cell stands for both, so it is judged on all of
 * them — asking the engine about the first activity alone greyed out the spell of a character without slots, free casting or not.
 * Like adapter/items.mjs, reads dnd5e's fields; the reasons themselves are the engine's (adapter/engine.mjs `cellStateOf`).
 */
import { easiestWay, upcastOptions } from "../core/cells.mjs";
import { cellStateOf, movableZoneOf, ritualOf } from "./engine.mjs";

/** Limited uses of an item or an activity: `{ value, max, period }`, or null without a maximum. */
export function usesOf(doc) {
  const u = doc?.system?.uses ?? doc?.uses;
  const max = Number(u?.max) || 0;
  if ( !max ) return null;
  const value = Number.isFinite(u.value) ? u.value : max - (u.spent ?? 0);
  return { value, max, period: u.recovery?.[0]?.period ?? null };
}

const activitiesOf = item => item?.system?.activities?.contents ?? [];
const spent = u => (u?.max > 0) && (u.value <= 0);
const usesItem = a => (a?.consumption?.targets ?? []).some(t => (t.type === "itemUses") && !t.target);

/**
 * Does this activity spend a slot? Like dnd5e, `requiresSpellSlot && consumption.spellSlot` — except the "forward" activity it creates
 * for a free casting (SpellConfigurationData#applySpellChanges): it recasts the spell without a slot (ForwardActivity#use:
 * `spellSlot: false`) and spends the item's uses, though its own data still says "spends a slot".
 */
export const slotted = a => !!(a?.requiresSpellSlot && a.consumption?.spellSlot) && (a.type !== "forward");

/** An activity that spends no slot and has uses left (its own, or the item's when it spends them). */
const free = (item, a) => !slotted(a) && !spent(usesOf(a)) && !(usesItem(a) && spent(usesOf(item)));

/**
 * The free castings of a spell that remain. 0.20.2: an activity that CASTS the spell without a slot — dnd5e's "forward", or an
 * activity with limited uses (its own or the item's). The slot-less activities of an ongoing spell (Hunter's Mark's bonus damage, moving
 * the mark) are not: they left the cell active without a slot, and the click did nothing (dnd5e refused the casting).
 */
export function freeCastsOf(item) {
  return activitiesOf(item).filter(a => free(item, a) && ((a.type === "forward") || (usesOf(a)?.max > 0) || usesItem(a)));
}

/**
 * Is the spell already ongoing (concentration on it)? Cast by another item (Favored Enemy), the concentration bears on the spell copy
 * dnd5e creates: same identifier.
 */
export function isRunning(item) {
  return (item?.type === "spell") && Array.from(item.actor?.concentration?.items ?? []).some(i => (i === item)
    || (!!item.system.identifier && (i.system?.identifier === item.system.identifier)));
}

/**
 * The activities an item cell stands for, the ordinary one first: for a leveled spell, also its free castings that remain and, once the
 * spell is ongoing, its slot-less activities with a casting time (moving the mark; not its follow-ups, which nobody triggers). A single
 * activity for everything else, and for a movable area already placed (using it moves it).
 * @param {Item} item
 * @param {object|null} primary   The item's first activity.
 * @returns {object[]}
 */
export function waysOf(item, primary) {
  if ( !primary ) return [];
  if ( (item.type !== "spell") || !(item.system.level > 0) || movableZoneOf(primary) ) return [primary];
  const ongoing = isRunning(item) ? activitiesOf(item).filter(a => free(item, a) && a.activation?.type) : [];
  return [...new Set([primary, ...freeCastsOf(item), ...ongoing])];
}

/** The engine's word (`cellStateOf`) on the easiest of these ways: active as soon as one of them has nothing against it. */
export function stateOfWays(ways) {
  return easiestWay(ways.map(cellStateOf)) ?? cellStateOf(null);
}

/**
 * The free casting, when it is the only way to cast the spell: no slot left for it, a single free casting, the spell neither ongoing nor
 * castable as a ritual. A click then uses it, without dnd5e's "which activity?" (whose other answer needs a slot). Otherwise null: the
 * choice stays where it was (dnd5e's window, answered by the engine for a spell it knows).
 * @param {Item} item
 * @param {object[]} slots   The actor's slots (adapter/items.mjs `slotsOf`).
 * @returns {object|null}
 */
export function onlyFreeCast(item, slots) {
  if ( (item?.type !== "spell") || !(item.system.level > 0) || isRunning(item) ) return null;
  if ( upcastOptions(slots ?? [], item.system.level).length ) return null;
  const casts = freeCastsOf(item);
  if ( casts.length !== 1 ) return null;
  return ["ritual", "ask"].includes(ritualOf(activitiesOf(item)[0])) ? null : casts[0];
}
