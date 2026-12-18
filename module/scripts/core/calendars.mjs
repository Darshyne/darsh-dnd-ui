/**
 * Layout step A1: the calendars of other modules hidden while a combat is started. Pure.
 *
 * Named exception (ARCHITECTURE §0 point 9): this file lists the root ids of other modules' calendar widgets. Nothing of those
 * modules is called, patched, closed or written: a CSS rule hides their root element while two classes are on `body`, and they
 * come back as soon as a class goes. Ids read in their sources on 2026-12-12:
 * - dnd5e 6.1.2 calendar HUD: `id: "calendar-hud"` (systems/dnd5e/dnd5e.mjs:3850-3863);
 * - Calendaria 1.4.11 widgets: `calendaria-hud` (scripts/applications/hud/hud.mjs:117), `calendaria-mini-cal`
 *   (calendar/mini-cal.mjs:156), `calendaria-timekeeper` (time/time-keeper.mjs:63), `calendaria-sun-dial` (time/sun-dial.mjs:99),
 *   read in calendaria.mjs.map. The stopwatch and the big calendar (a window opened on purpose) are left alone;
 * - Simple Timekeeping & Calendar 2.0.3: the id is the class name in kebab case (scripts/lib/utils.js:53-58, class
 *   `SimpleTimekeeping`, kept by name in its bundle index.js), so `simple-timekeeping`. To confirm in game.
 */

/** Root ids of the calendar widgets hidden in combat. */
export const CALENDAR_IDS = Object.freeze([
  "calendar-hud",
  "calendaria-hud",
  "calendaria-mini-cal",
  "calendaria-timekeeper",
  "calendaria-sun-dial",
  "simple-timekeeping"
]);

/** Class on `body` while a combat is started on the viewed scene. */
export const IN_COMBAT_CLASS = "ddu-in-combat";

/** Class on `body` while the client setting `calendarsHideInCombat` is on. */
export const HIDE_CALENDARS_CLASS = "ddu-hide-calendars";

/**
 * Whether the combat counts as "in combat": the same rule as the Party's `partyHideInCombat` (apps/party.mjs), a combat
 * that has started. The caller passes the combat this client views (`game.combats.viewed`).
 * @param {{started?: boolean}|null|undefined} combat
 * @returns {boolean}
 */
export function inCombat(combat) {
  return !!combat?.started;
}

/**
 * The stylesheet that hides the calendars: one rule, active only while both classes are on `body`.
 * @param {readonly string[]} [ids]
 * @returns {string}
 */
export function calendarsCss(ids = CALENDAR_IDS) {
  const targets = ids.map(id => `#${id}`).join(", ");
  return `body.${HIDE_CALENDARS_CLASS}.${IN_COMBAT_CLASS} :is(${targets}) { display: none !important; }`;
}
