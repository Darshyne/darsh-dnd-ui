/**
 * The BG3-style damage-type choice (Chromatic Orb, Dragon Breath, Divine Spark…): one tile per type, with a ring and glyph in
 * its color (setting `damageColors`) and the label below. On the Bar when it shows the character (temporary bar), otherwise floating.
 * The Core opens it instead of its “Damage Type” dialog (`api.ui.setDamageTypePicker`), at use before level selection, and the Bar
 * opens it itself on click. Keys 1–9; Escape, right-click or “Cancel” cancel.
 */
import { loc } from "../shared.mjs";
import { textOn } from "../core/damage-colors.mjs";
import { damageColorOf } from "../adapter/damage-colors.mjs";
import { choiceCaption, closeDrawer, openDrawer } from "./floating-drawer.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export const closeDamageTypePicker = closeDrawer;

const configOf = type => CONFIG.DND5E?.damageTypes?.[type] ?? CONFIG.DND5E?.healingTypes?.[type] ?? {};

/** A type button (table-colors preview): background in its color, readable text, dnd5e icon. */
export function damageTypeButton(type, { pick=true, index=null, color=null }={}) {
  const config = configOf(type);
  color ??= damageColorOf(type);
  const label = game.i18n.localize(config.label ?? type);
  const key = index ? `<span class="ddu-damage__key">${index}</span>` : "";
  return `<button type="button" class="ddu-damage__option" ${pick ? `data-pick="${esc(type)}"` : ""} data-type="${esc(type)}"
    style="--ddu-dmg: ${color}; --ddu-dmg-text: ${textOn(color)};">
    ${config.icon ? `<span class="ddu-damage__icon" style="--ddu-dmg-icon: url('${esc(config.icon)}')"></span>` : ""}
    <span class="ddu-damage__label">${esc(label)}</span>${key}</button>`;
}

/** A choice option: the tile (ring and glyph in the type color, key in the corner), label below. */
export function damageTypeOption(type, index=null) {
  const config = configOf(type);
  const label = game.i18n.localize(config.label ?? type);
  const glyph = config.icon
    ? `<span class="ddu-choice__glyph" style="--ddu-dmg-icon: url('${esc(config.icon)}')"></span>`
    : `<span class="ddu-choice__initial">${esc(label.slice(0, 2))}</span>`;
  return `<button type="button" class="ddu-choice__option ddu-choice--damage" data-pick="${esc(type)}" data-type="${esc(type)}"
    style="--ddu-dmg: ${damageColorOf(type)};" data-tooltip="${esc(label)}" data-tooltip-direction="UP">
    <span class="ddu-choice__cell">${glyph}${index ? `<span class="ddu-choice__key">${index}</span>` : ""}</span>
    <span class="ddu-choice__label">${esc(label)}</span></button>`;
}

/**
 * Ouvre le choix pour `activity` ; rend le type choisi, ou null (renoncer : le Core annule si `cancellable`, sinon prend le premier).
 * @param {Activity} activity
 * @param {{types: string[], signal?: AbortSignal|null}} options
 * @returns {Promise<string|null>}
 */
export function pickDamageType(activity, { types=[], signal=null }={}) {
  if ( types.length <= 1 ) return Promise.resolve(types[0] ?? null);
  const item = activity?.item;
  const pop = document.createElement("div");
  pop.classList.add("ddu-choice", "ddu-choice--damages");
  pop.innerHTML = choiceCaption(item, loc("DamagePicker.Title", { item: item?.name ?? "" }), loc("Choice.Cancel"))
    + `<div class="ddu-choice__options">${types.map((t, i) => damageTypeOption(t, (i < 9) ? i + 1 : null)).join("")}</div>`;
  return openDrawer(pop, { signal, digits: true, actor: activity?.actor ?? null });
}
