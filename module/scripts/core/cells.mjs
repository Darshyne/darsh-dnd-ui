/**
 * Display rules of the Bar's cells, pure (tested by Vitest): filters, slots for
 * upcasting, reasons for a greyed-out cell that come from the cell itself. No game rule is decided here:
 * turn, budget and conditions are judged by the engine (adapter/engine.mjs `issuesOf`), and a greyed-out cell
 * remains clickable (SPEC §5.5).
 */

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

export function roman(n) {
  return ROMAN[n] ?? String(n);
}

/**
 * Counter of a cell: its uses, or the quantity of an item with a single use per unit (10 flasks of oil with 1 use each used to
 * show "1/1"). A quantity of 1 keeps showing the uses.
 * @param {{uses?: {value: number, max: number}|null, quantity?: number|null}} cell
 * @returns {string|null}
 */
export function countBadge(cell) {
  const { uses, quantity } = cell;
  const counted = (quantity !== null) && (quantity !== undefined);
  if ( uses && (!counted || (uses.max > 1) || (quantity === 1)) ) return `${uses.value}/${uses.max}`;
  if ( counted && (quantity !== 1) ) return String(quantity);
  return null;
}

/**
 * Does the cell pass the chosen filter?
 * @param {{cost?: string, spellLevel?: number|null}} cell
 * @param {null|"action"|"bonus"|"reaction"|"cantrip"|{level: number}} filter
 *   A level shows the spells of that level and below (BG3), cantrips included.
 */
export function matchesFilter(cell, filter) {
  if ( !filter ) return true;
  if ( typeof filter === "object" ) {
    return Number.isInteger(cell.spellLevel) && cell.spellLevel <= filter.level;
  }
  if ( filter === "cantrip" ) return cell.spellLevel === 0;
  return cell.cost === filter;
}

/**
 * Slots usable to cast a spell of this level (upcasting included), from lowest to highest.
 * @param {{key: string, level: number, value: number, max: number}[]} slots
 */
export function upcastOptions(slots, level) {
  return slots.filter(s => s.level >= level && s.value > 0 && s.max > 0)
    .sort((a, b) => (a.level - b.level) || (a.key === "pact" ? 1 : -1));
}

/**
 * The activity that CASTS a spell using slots, when the level is already chosen and it must be designated without dnd5e's
 * question. The one that spends the slot and has a casting time; failing that, the first one that spends it. A follow-up of the spell
 * (extra damage on each attack that hits) has no casting time: if the data leaves it "spends a
 * slot" (dnd5e's default value), it is not taken for the casting (issue #11). Same criterion as the engine
 * (its SPEC §42.1).
 * @param {{id: string, slot: boolean, timed: boolean}[]} activities  In the item's order. `slot`: it spends the slot;
 *   `timed`: it has a casting time (action, Bonus Action, reaction, minute…).
 * @returns {string|null}  Its id, or null: none spends a slot.
 */
export function castActivity(activities=[]) {
  const slotted = activities.filter(a => a.slot);
  return (slotted.find(a => a.timed) ?? slotted[0])?.id ?? null;
}

/**
 * #53: a cell that stands for several ways of casting a spell (with a slot, for free) shows the state of the easiest one: the first
 * with the fewest reasons against it — none, and the cell is active; all refused (action already used), and the reasons told are those
 * that remain whatever the way. On a tie, the first: the ordinary casting.
 * @param {{issues?: string[]|null}[]} states
 * @returns {object|null}
 */
export function easiestWay(states) {
  const count = s => s.issues?.length ?? 0;
  return states.reduce((best, s) => ((best === null) || (count(s) < count(best))) ? s : best, null);
}

/**
 * Issue #24: the Bar's « hide unprepared spells » button (filter row, apps/bar-unprepared.mjs) — a cell holding an unprepared
 * spell is hidden in every view (default, custom, generated tabs). A ritual-castable spell is not “unprepared”
 * (adapter/items.mjs, `ritualCast`): it remains.
 * @param {{unprepared?: boolean}|null} view
 * @param {boolean} on
 */
export function hidesUnprepared(view, on) {
  return !!on && !!view?.unprepared;
}

/**
 * Reasons specific to the cell for which it is greyed out (DDU.Reason.* translation keys). Those of the turn (not
 * their turn, action spent, Incapacitated…) come from the engine, already translated.
 * @param {object} c
 * @param {{value: number, max: number}|null} [c.uses]
 * @param {number|null} [c.quantity]
 * @param {number|null} [c.spellLevel]
 * @param {boolean} [c.needsSlot]
 * @param {boolean} [c.unprepared]
 * @param {object[]} [c.slots]           The actor's slots.
 * @returns {string[]}
 */
export function reasonsFor(c) {
  const out = [];
  if ( c.uses && c.uses.max > 0 && c.uses.value <= 0 ) out.push("NoUses");
  if ( (c.quantity !== null) && (c.quantity !== undefined) && (c.quantity <= 0) ) out.push("NoQuantity");
  if ( c.unprepared ) out.push("Unprepared");
  if ( c.needsSlot && (c.spellLevel > 0) && !upcastOptions(c.slots ?? [], c.spellLevel).length ) out.push("NoSlot");
  return out;
}
