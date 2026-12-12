/**
 * Layout step A1: hides the calendars of dnd5e, Calendaria and Simple Timekeeping & Calendar while a combat is started on the
 * viewed scene (client setting `calendarsHideInCombat`). Two classes on `body` and one generated rule (core/calendars.mjs):
 * nothing of those modules is called, patched, closed or written.
 */
import { CALENDAR_IDS, HIDE_CALENDARS_CLASS, IN_COMBAT_CLASS, calendarsCss, inCombat } from "../core/calendars.mjs";
import { viewedCombat } from "../adapter/combat.mjs";
import { setting } from "../shared.mjs";
import { route } from "./router.mjs";

const STYLE_ID = "ddu-calendars-in-combat";

/** Puts both classes on `body` from the setting and the viewed combat. */
export function applyCalendars() {
  const body = document.body;
  if ( !body ) return;
  body.classList.toggle(IN_COMBAT_CLASS, inCombat(viewedCombat()));
  body.classList.toggle(HIDE_CALENDARS_CLASS, !!setting("calendarsHideInCombat"));
}

/** At init: the same combat hooks the Party listens to for `partyHideInCombat` (runtime/party.mjs), plus the scene change. */
export function registerCalendars() {
  for ( const hook of ["canvasReady", "createCombat", "updateCombat", "deleteCombat", "combatStart"] ) {
    route(hook, "calendars", applyCalendars);
  }
}

/** At ready: the rule, once, then the classes. */
export function startCalendars() {
  if ( !document.getElementById(STYLE_ID) ) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.dataset.ids = CALENDAR_IDS.join(" ");
    style.textContent = calendarsCss();
    document.head.append(style);
  }
  applyCalendars();
}
