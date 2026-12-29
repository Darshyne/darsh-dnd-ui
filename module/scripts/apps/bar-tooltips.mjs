/**
 * Hovering the cells of the Bar (apps/bar.mjs): the cost pips a cell would spend light up (SPEC §5.4), and its short tooltip
 * gives way to the full one — Alt held, the « always full » setting, or pinned (§80). What is hovered and whether Alt is held
 * stay on the Bar (`bar.hoverCell`, `bar.altHeld`).
 */
import { restoreShortTooltips } from "../core/short-tooltips.mjs";
import { cellView } from "../adapter/items.mjs";
import { fullTooltip } from "./tooltip.mjs";
import { setting } from "../shared.mjs";

export class BarTooltips {
  /** @param {import("./bar.mjs").Bar} bar */
  constructor(bar) {
    this.bar = bar;
  }

  /** Hovering a cell: the pips it would consume light up (SPEC §5.4). */
  hover(event, on) {
    const cell = event.target.closest?.(".ddu-cell[data-ref]");
    if ( !cell ) return;
    const related = event.relatedTarget?.closest?.(".ddu-cell");
    if ( related === cell ) return;
    for ( const el of this.bar.element.querySelectorAll(".ddu-filter--preview") ) el.classList.remove("ddu-filter--preview");
    this.bar.hoverCell = on ? cell : null;
    if ( !on ) return;
    if ( event.altKey ) this.bar.altHeld = true;     // Alt pressed while the window had no focus: no keydown seen
    if ( setting("barFullTooltips") || event.altKey ) this.showFull(cell, { now: event.altKey });
    const cost = cell.dataset.cost;
    if ( ["action", "bonus", "reaction"].includes(cost) ) {
      this.bar.element.querySelector(`.ddu-filter[data-filter="${cost}"]`)?.classList.add("ddu-filter--preview");
    }
    const level = Number(cell.dataset.level);
    if ( level > 0 ) {
      const view = cellView(this.bar.actor, cell.dataset.ref, this.bar.ctx);
      const slot = view?.freeCast ? null : view?.upcast?.[0]?.key;   // §50: free casting takes no slot
      if ( slot ) this.bar.element.querySelector(`.ddu-filter[data-slot="${slot}"]`)?.classList.add("ddu-filter--preview");
    }
  }

  /**
   * Replaces a cell's short tooltip with the full one (enriched description).
   * @param {HTMLElement} cell
   * @param {object} [options]
   * @param {boolean} [options.now]      Show it right away (Alt), otherwise after the core's usual delay.
   * @param {boolean} [options.locked]   Pin it (pin key).
   */
  async showFull(cell, { now = false, locked = false } = {}) {
    if ( this.bar.popup ) return false;                // tooltips muted while a drawer is open (#muteTooltips)
    const view = cellView(this.bar.actor, cell.dataset.ref, this.bar.ctx);
    if ( !view ) return false;
    cell.dataset.shortTooltip ??= cell.dataset.tooltipHtml;
    const html = await fullTooltip(view);
    if ( !cell.isConnected || this.bar.popup ) return false;
    // Alt released while the description was being built: stay short (§80).
    if ( now && !locked && !this.bar.altHeld && !setting("barFullTooltips") ) return false;
    cell.dataset.tooltipHtml = html;
    if ( now || locked ) game.tooltip.activate(cell, { html, locked, direction: "UP" });
    return true;
  }

  /**
   * Alt released: back to the short tooltip on EVERY slot that took the full one, not only the hovered one (§80, calliban:
   * the slots visited with Alt held kept the long one), muted slots of an open drawer included. With full tooltips
   * always on (`barFullTooltips`) there is nothing to restore.
   */
  #showShortAll() {
    if ( setting("barFullTooltips") || !this.bar.element ) return;
    const cells = [...this.bar.element.querySelectorAll(".ddu-cell[data-short-tooltip]")];
    const changed = new Set(restoreShortTooltips(cells.map(c => c.dataset)));
    const shown = game.tooltip.element;
    const cell = cells.find(c => c === shown);
    if ( cell && changed.has(cell.dataset) && !this.bar.popup ) {
      game.tooltip.activate(cell, { html: cell.dataset.shortTooltip, direction: "UP" });
    }
  }

  /** Alt held over a slot: full tooltip (BG3: detailed tooltip key). Alt released, or the window lost: short everywhere. */
  altKey(down) {
    this.bar.altHeld = down;
    if ( !down ) return this.#showShortAll();
    const cell = this.bar.hoverCell;
    if ( cell?.isConnected ) this.showFull(cell, { now: true });
  }

  /** Pins the full tooltip of the hovered cell. @returns {boolean} true if a cell was hovered. */
  pinHovered() {
    const cell = this.bar.hoverCell;
    if ( !cell?.isConnected || this.bar.element.hidden ) return false;
    this.showFull(cell, { locked: true });
    return true;
  }
}
