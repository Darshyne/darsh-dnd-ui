/**
 * Hovering the cells of the Bar (apps/bar.mjs): the cost pips a cell would spend light up (SPEC §5.4), and its short tooltip
 * gives way to the full one — Alt held, the « always full » setting, or pinned (§80). What is hovered and whether Alt is held
 * stay on the Bar (`bar.hoverCell`, `bar.altHeld`).
 */
import { restoreShortTooltips } from "../core/short-tooltips.mjs";
import { clearRangeOf } from "../adapter/engine.mjs";
import { cellView } from "../adapter/items.mjs";
import { fullTooltip } from "./tooltip.mjs";
import { setting } from "../shared.mjs";

export class BarTooltips {
  /** @param {import("./bar.mjs").Bar} bar */
  constructor(bar) {
    this.bar = bar;
  }

  /** Survol d'une case : les pastilles qu'elle consommerait s'allument (SPEC §5.4). */
  hover(event, on) {
    const cell = event.target.closest?.(".ddu-cell[data-ref]");
    if ( !cell ) return;
    const related = event.relatedTarget?.closest?.(".ddu-cell");
    if ( related === cell ) return;
    for ( const el of this.bar.element.querySelectorAll(".ddu-filter--preview") ) el.classList.remove("ddu-filter--preview");
    this.bar.hoverCell = on ? cell : null;
    if ( !on ) { clearRangeOf(); return; }
    this.bar.previewRange(cell);
    if ( event.altKey ) this.bar.altHeld = true;     // Alt pressed while the window had no focus: no keydown seen
    if ( setting("barFullTooltips") || event.altKey ) this.showFull(cell, { now: event.altKey });
    const cost = cell.dataset.cost;
    if ( ["action", "bonus", "reaction"].includes(cost) ) {
      this.bar.element.querySelector(`.ddu-filter[data-filter="${cost}"]`)?.classList.add("ddu-filter--preview");
    }
    const level = Number(cell.dataset.level);
    if ( level > 0 ) {
      const view = cellView(this.bar.actor, cell.dataset.ref, this.bar.ctx);
      const slot = view?.freeCast ? null : view?.upcast?.[0]?.key;   // §50 : l'incantation gratuite ne prend pas d'emplacement
      if ( slot ) this.bar.element.querySelector(`.ddu-filter[data-slot="${slot}"]`)?.classList.add("ddu-filter--preview");
    }
  }

  /**
   * Remplace l'infobulle courte d'une case par la complète (description enrichie).
   * @param {HTMLElement} cell
   * @param {object} [options]
   * @param {boolean} [options.now]      L'afficher tout de suite (Alt), sinon au délai normal du cœur.
   * @param {boolean} [options.locked]   L'épingler (touche d'épinglage).
   */
  async showFull(cell, { now = false, locked = false } = {}) {
    if ( this.bar.popup ) return false;                // infobulles tues pendant un tiroir (#muteTooltips)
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

  /** Épingle l'infobulle complète de la case survolée. @returns {boolean} true si une case était survolée. */
  pinHovered() {
    const cell = this.bar.hoverCell;
    if ( !cell?.isConnected || this.bar.element.hidden ) return false;
    this.showFull(cell, { locked: true });
    return true;
  }
}
