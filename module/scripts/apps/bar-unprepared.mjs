/**
 * Issue #24, setting `barHideUnprepared` (apps/bar.mjs): the generated tabs (`tab_*`) leave out unprepared spells. A hidden
 * cell is not removed from the layout: it keeps its index, so drag and drop and turning the setting off restore everything.
 * The rule itself (which cell hides) is `hidesUnprepared`, core/cells.mjs.
 */
import { hidesUnprepared } from "../core/cells.mjs";
import { cellView } from "../adapter/items.mjs";
import { setting } from "../shared.mjs";

/** Does this ref hide in this container, with the setting as it is on this client? */
function hides(actor, ref, container, ctx) {
  return !!ref && hidesUnprepared(cellView(actor, ref, ctx), container, setting("barHideUnprepared"));
}

/**
 * How many of these refs are hidden: they do not take a row.
 * @param {Actor} actor
 * @param {(string|null)[]} refs
 * @param {string} container
 * @returns {number}
 */
export function hiddenCount(actor, refs, container, ctx) {
  if ( !setting("barHideUnprepared") ) return 0;
  return refs.filter(ref => hides(actor, ref, container, ctx)).length;
}

/**
 * The refs a list of the tab shows (`Bar#pages`): the hidden ones left out.
 * @param {Actor} actor
 * @param {(string|null)[]} refs
 * @param {string} container
 * @returns {(string|null)[]}
 */
export function shownRefs(actor, refs, container, ctx) {
  if ( !setting("barHideUnprepared") ) return refs;
  return refs.filter(ref => !hides(actor, ref, container, ctx));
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
  const hide = setting("barHideUnprepared");
  const out = [];
  for ( let i = 0, shown = 0; shown < count; i++ ) {
    const ref = refs[i] ?? null;
    const view = ref ? cellView(actor, ref, ctx) : null;
    if ( hidesUnprepared(view, container, hide) ) {
      out.push({ i, view, html: `<div class="ddu-cell ddu-cell--hidden" data-container="${container}" data-index="${i}" hidden></div>` });
      continue;
    }
    shown++;
    out.push({ i, view });
  }
  return out;
}
