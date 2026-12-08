/**
 * The Bar's drawers (apps/bar.mjs): the one small panel that opens above a cell or a button — slot levels, healing potion, rest,
 * climbing, another module's options (api.ext.bar.choose, docs/EXTENSION-API.md). One at a time; while it is open the tooltips of
 * the rest of the Bar are muted. The drawer is a child of the Bar's element: its clicks go through the Bar's own click handler
 * (`data-action`). The open drawer and what it is about stay on the Bar (`bar.popup`, `bar.popupRef`).
 */
import { roman } from "../core/cells.mjs";
import { normalizeOptions } from "../core/extensions.mjs";
import { climbEntriesOf } from "../adapter/engine.mjs";
import { loc } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export class BarPopups {
  /** @param {import("./bar.mjs").Bar} bar */
  constructor(bar) {
    this.bar = bar;
  }

  open(anchor, html, cls) {
    this.close();
    const pop = document.createElement("div");
    pop.className = `ddu-bar__popup ${cls}`;
    pop.innerHTML = html;
    this.bar.element.append(pop);
    const a = anchor.getBoundingClientRect();
    const b = this.bar.element.getBoundingClientRect();
    pop.style.left = `${a.left - b.left + (a.width / 2)}px`;
    pop.style.bottom = `${b.bottom - a.top + 6}px`;
    this.bar.popup = pop;
    this.#muteTooltips(true);
    // Les clics dans le tiroir passent par #onClick (data-action) : il est dans la Barre.
  }

  close() {
    if ( this.bar.popup ) this.#muteTooltips(false);
    this.bar.popup?.remove();
    this.bar.popup = null;
    this.bar.popupRef = null;
    // A choice drawer closed without a choice (click elsewhere, redraw, another drawer): its promise answers null.
    this.settleChoice(null, { close: false });
  }

  /** The choice drawer waiting for an answer (api.ext.bar.choose): `{ options, resolve }`, or null. */
  #choice = null;

  settleChoice(id, { close = true } = {}) {
    const choice = this.#choice;
    if ( !choice ) return;
    const option = (id === null) ? null : choice.options.find(o => o.id === id);
    if ( option?.disabled ) return;
    this.#choice = null;
    if ( close ) this.close();
    choice.resolve(option ? option.value : null);
  }

  /**
   * The Bar's drawer on another module's options (api.ext.bar.choose, docs/EXTENSION-API.md): above the cell `anchor` (a reference)
   * when it is shown, else above the grid. Resolves to the id of the option chosen; to null when the drawer is closed without a
   * choice, or cannot open (Bar hidden or collapsed, no option) — the caller then asks its own way.
   * @param {object} options
   * @param {string} [options.title]
   * @param {object[]} options.options   `{ id, label, img, icon, hint, color, disabled }`
   * @param {string} [options.anchor]    A cell reference.
   * @returns {Promise<*>}
   */
  choose({ title = "", options = [], anchor = null } = {}) {
    const list = normalizeOptions(options);
    const grid = this.bar.element.querySelector(".ddu-bar__grid");
    if ( !this.bar.actor || this.bar.element.hidden || !grid || !list.length ) return Promise.resolve(null);
    const cells = anchor ? [...this.bar.element.querySelectorAll(".ddu-cell[data-ref]")].filter(c => c.dataset.ref === anchor) : [];
    const at = cells[0] ?? grid;
    const html = (title ? `<div class="ddu-bar__choicetitle">${esc(game.i18n.localize(String(title)))}</div>` : "")
      + `<div class="ddu-bar__choices">${list.map(o => `<button type="button" data-action="extChoice" data-choice="${esc(o.id)}"${o.disabled ? " disabled" : ""}
        ${o.color ? `style="--ddu-ext-color: ${esc(o.color)}" class="ddu-ext-colored"` : ""}${o.hint ? ` data-tooltip="${esc(game.i18n.localize(o.hint))}"` : ""}>
        ${o.img ? `<img src="${esc(o.img)}" alt="" draggable="false">` : o.icon ? `<i class="${esc(o.icon)}"></i>` : ""}
        <span>${esc(game.i18n.localize(o.label))}</span></button>`).join("")}</div>`;
    this.open(at, html, "ddu-bar__upcast ddu-bar__choice");
    return new Promise(resolve => { this.#choice = { options: list, resolve }; });
  }

  /**
   * Tiroir ouvert : les infobulles du reste de la Barre se taisent. Celle du cœur est un popover, dans la couche
   * supérieure du navigateur (client/helpers/interaction/tooltip-manager.mjs:272, `showPopover`) : aucun z-index ne la
   * passe, et celle de la case cliquée, ouverte vers le haut, couvrait le tiroir (demande de l'utilisateur, 2026-10-03).
   */
  #muteTooltips(mute) {
    const keys = ["tooltip", "tooltipHtml", "tooltipText"];
    if ( mute ) {
      for ( const el of this.bar.element.querySelectorAll("[data-tooltip], [data-tooltip-html], [data-tooltip-text]") ) {
        if ( this.bar.popup?.contains(el) ) continue;
        const saved = Object.fromEntries(keys.filter(k => k in el.dataset).map(k => [k, el.dataset[k]]));
        keys.forEach(k => delete el.dataset[k]);
        el.dataset.dduMuted = JSON.stringify(saved);
      }
      if ( game.tooltip.element && !this.bar.popup?.contains(game.tooltip.element) ) game.tooltip.deactivate();
      else game.tooltip.clearPending();
      return;
    }
    for ( const el of this.bar.element.querySelectorAll("[data-ddu-muted]") ) {
      Object.assign(el.dataset, JSON.parse(el.dataset.dduMuted));
      delete el.dataset.dduMuted;
    }
  }

  /** Issue #31 (moteur) : le tiroir des potions de soins — action Bonus (le soin lancé) ou action (soin maximal). */
  openPotion(cell, view, potion) {
    const button = (mode, pip, label) => `<button type="button" data-action="potion" data-mode="${mode}"${potion.available[mode] ? "" : " disabled"}>
      <span class="ddu-pip ddu-pip--${pip}"></span><span>${esc(label)}</span></button>`;
    this.open(cell, [
      button("bonus", "bonus", loc("Bar.Potion.Bonus", { formula: potion.formula ?? "?" })),
      button("action", "action", loc("Bar.Potion.Action", { max: potion.max ?? "?" }))
    ].join(""), "ddu-bar__upcast ddu-bar__potion");
    this.bar.popupRef = view.ref;
  }

  openUpcast(cell, view) {
    this.open(cell, view.upcast.map(s => `<button type="button" data-action="upcast" data-slot="${s.key}"
      data-tooltip="${esc(loc(s.pact ? "Bar.Filter.pact" : "Bar.Filter.level", { level: s.level, value: s.value, max: s.max }))}">
      <span class="ddu-filter__level">${s.pact ? "P" : ""}${roman(s.level)}</span>
      <span class="ddu-slots">${Array.from({ length: s.max }, (_, i) =>
        `<span class="ddu-slot${i < s.value ? " ddu-slot--on" : ""}"></span>`).join("")}</span></button>`).join(""),
    "ddu-bar__upcast ddu-bar__levels");
    this.bar.popupRef = view.ref;
  }

  /** §46 : les entrées d'escalade du moteur, dans un tiroir au-dessus du bouton (la fenêtre « combien de cases » reste la sienne). */
  openClimbMenu(button, token) {
    const entries = climbEntriesOf(token);
    this.bar.climbEntries = entries;
    if ( !entries.length ) return;
    this.open(button, entries.map((e, index) => `<button type="button" data-action="climbEntry" data-index="${index}">
        <i class="${esc(e.icon)}"></i> ${esc(e.label)}</button>`).join(""), "ddu-bar__climbmenu");
  }

  openRestMenu(button) {
    this.open(button, `<button type="button" data-action="shortRest"><i class="fa-solid fa-hourglass-half"></i>
        ${esc(loc("Bar.ShortRest"))}</button>
      <button type="button" data-action="longRest"><i class="fa-solid fa-bed"></i> ${esc(loc("Bar.LongRest"))}</button>`,
    "ddu-bar__restmenu");
  }
}
