/**
 * Issue #24: the « hide unprepared spells » button at the end of the Bar's filter row. On, every view (default, custom, generated
 * tabs) leaves out unprepared spells. The choice is a hidden client setting (`barHideUnprepared`, off by default): its onChange
 * redraws the Bar. A hidden cell is not removed from the layout: it keeps its index, so drag and drop and turning the button off
 * restore everything. The rule itself (which cell hides) is `hidesUnprepared`, core/cells.mjs.
 */
import { hidesUnprepared } from "../core/cells.mjs";
import { cellView, hasPreparableSpells } from "../adapter/items.mjs";
import { MODULE_ID, loc, setting } from "../shared.mjs";

const SETTING = "barHideUnprepared";

/** Does this ref hide, with the button as it is on this client? */
function hides(actor, ref, ctx) {
  return !!ref && hidesUnprepared(cellView(actor, ref, ctx), setting(SETTING));
}

/**
 * The button, for an actor with spells to prepare; nothing for the others.
 * @param {Actor} actor
 * @returns {string}
 */
export function unpreparedButton(actor) {
  if ( !hasPreparableSpells(actor) ) return "";
  const on = !!setting(SETTING);
  const tip = loc(on ? "Bar.Filter.unpreparedOn" : "Bar.Filter.unprepared");
  return `<button type="button" class="ddu-filter ddu-filter--unprepared${on ? " ddu-filter--on" : ""}" data-action="hideUnprepared"
    data-tooltip="${foundry.utils.escapeHTML(tip)}" aria-pressed="${on}"><i class="fa-solid ${on ? "fa-book" : "fa-book-open"}" inert></i></button>`;
}

/** The button's click: flips the setting on this client (its onChange redraws the Bar). */
export function toggleUnprepared() {
  return game.settings.set(MODULE_ID, SETTING, !setting(SETTING));
}

/**
 * How many of these refs are hidden: they do not take a row.
 * @param {Actor} actor
 * @param {(string|null)[]} refs
 * @returns {number}
 */
export function hiddenCount(actor, refs, ctx) {
  if ( !setting(SETTING) ) return 0;
  return refs.filter(ref => hides(actor, ref, ctx)).length;
}

/**
 * The refs a list of the Bar shows (`Bar#pages`): the hidden ones left out.
 * @param {Actor} actor
 * @param {(string|null)[]} refs
 * @returns {(string|null)[]}
 */
export function shownRefs(actor, refs, ctx) {
  if ( !setting(SETTING) ) return refs;
  return refs.filter(ref => !hides(actor, ref, ctx));
}

/**
 * The cells to draw in a container until `count` visible cells are drawn (hidden cells do not count). A hidden cell comes
 * with its `html`, an empty placeholder that keeps its index; the others with their view.
 * @param {Actor} actor
 * @param {(string|null)[]} refs
 * @param {string} container
 * @param {number} count
 * @returns {{i: number, view: object|null, html?: string}[]}
 */
export function cellsToDraw(actor, refs, container, ctx, count) {
  const hide = setting(SETTING);
  const out = [];
  for ( let i = 0, shown = 0; shown < count; i++ ) {
    const ref = refs[i] ?? null;
    const view = ref ? cellView(actor, ref, ctx) : null;
    if ( hidesUnprepared(view, hide) ) {
      out.push({ i, view, html: `<div class="ddu-cell ddu-cell--hidden" data-container="${container}" data-index="${i}" hidden></div>` });
      continue;
    }
    shown++;
    out.push({ i, view });
  }
  return out;
}
