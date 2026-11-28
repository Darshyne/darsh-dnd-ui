/**
 * The BG3-style level choice: the spell once per offered level, with the level large above the icon and remaining slots for
 * that level below; on hover, the tooltip for the level cell (damage, targets, duration… from the Core, `castPreviewOf`). On
 * the Bar when it shows the caster (temporary bar), otherwise floating; the Core opens it instead of the dnd5e dialog
 * (`api.ui.setLevelPicker`), and the Bar opens it itself when a spell is clicked.
 */
import { loc } from "../shared.mjs";
import { upcastTooltip } from "./tooltip.mjs";
import { roman, upcastOptions } from "../core/cells.mjs";
import { slotsOf } from "../adapter/items.mjs";
import { castPreviewOf } from "../adapter/engine.mjs";
import { choiceCaption, closeDrawer, openDrawer, trackPointer } from "./floating-drawer.mjs";

export { trackPointer };

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** Ferme le choix ouvert (renoncer). */
export const closeLevelPicker = closeDrawer;

/** Une option : le niveau au-dessus, la case du sort (touche dans le coin), les emplacements de ce niveau dessous. */
export function levelOption(view, slot, preview, index=null) {
  const pips = Array.from({ length: slot.max }, (_, i) => `<span class="ddu-slot${i < slot.value ? " ddu-slot--on" : ""}"></span>`);
  return `<button type="button" class="ddu-choice__option ddu-choice--level${slot.pact ? " ddu-choice--pact" : ""}"
    data-pick="${esc(slot.key)}" data-tooltip-html="${esc(upcastTooltip(view, slot, preview))}" data-tooltip-direction="UP">
    <span class="ddu-choice__level">${slot.pact ? "P" : ""}${roman(slot.level)}</span>
    <span class="ddu-choice__cell"><img src="${esc(view.img)}" alt="">${index ? `<span class="ddu-choice__key">${index}</span>` : ""}</span>
    <span class="ddu-slots">${pips.join("")}</span></button>`;
}

/**
 * Opens the choice for `activity` (spell of level `level`); returns the chosen slot key, or null (cancel).
 * @param {Activity} activity
 * @param {{level?: number, signal?: AbortSignal|null}} [options]
 * @returns {Promise<string|null>}
 */
export function pickLevel(activity, { level, signal=null }={}) {
  const options = upcastOptions(slotsOf(activity?.actor), Number(level) || 0);
  if ( options.length <= 1 ) return Promise.resolve(options[0]?.key ?? null);
  const item = activity.item;
  const view = { name: item.name, img: item.img, item, primary: activity, cost: activity.activation?.type,
    concentration: !!activity.duration?.concentration };
  const pop = document.createElement("div");
  pop.classList.add("ddu-choice", "ddu-choice--levels");
  pop.innerHTML = choiceCaption(item, loc("LevelPicker.Title", { item: item.name }), loc("Choice.Cancel"))
    + `<div class="ddu-choice__options">${options.map((s, i) =>
      levelOption(view, s, castPreviewOf(activity, s.level), (i < 9) ? i + 1 : null)).join("")}</div>`;
  return openDrawer(pop, { signal, digits: true, actor: activity.actor });
}
