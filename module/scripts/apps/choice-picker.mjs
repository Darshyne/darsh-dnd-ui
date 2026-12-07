/**
 * The generic choice drawer: any extra question the Core asks with a drawer (`api.choose`, the activity of a special ammunition
 * before the shot — Phoenix Arrow command word…) opens here instead of its window (`api.ui.setChoicePicker`), like the level
 * drawer. One tile per option (its image, or its initials), its action cost underlined in the bar colors, the label below.
 * Keys 1–9; Escape, right-click or “Cancel” give up.
 */
import { loc } from "../shared.mjs";
import { choiceCaption, closeDrawer, openDrawer } from "./floating-drawer.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export const closeChoicePicker = closeDrawer;

const COSTS = new Set(["action", "bonus", "reaction"]);

/** A tile: image or initials, key in the corner, cost (action, bonus, reaction) underlined, label below. */
export function choiceOption(option, index=null) {
  const label = String(option.label ?? option.id);
  const cost = COSTS.has(option.cost) ? option.cost : null;
  const glyph = option.img ? `<img src="${esc(option.img)}" alt="">` : `<span class="ddu-choice__initial">${esc(label.slice(0, 2))}</span>`;
  const costLabel = cost ? game.i18n.localize(CONFIG.DND5E?.activityActivationTypes?.[cost]?.label ?? cost) : "";
  const tooltip = [option.hint, costLabel].filter(Boolean).join(" — ") || label;
  return `<button type="button" class="ddu-choice__option ddu-choice--generic${cost ? ` ddu-choice--cost-${cost}` : ""}"
    data-pick="${esc(option.id)}" data-tooltip="${esc(tooltip)}" data-tooltip-direction="UP">
    <span class="ddu-choice__cell">${glyph}${index ? `<span class="ddu-choice__key">${index}</span>` : ""}</span>
    <span class="ddu-choice__label">${esc(label)}</span></button>`;
}

/**
 * Opens the choice for `actor`; returns the chosen option id, or null (give up).
 * @param {Actor} actor
 * @param {{title?: string, prompt?: string, options: {id: string, label: string, img?: string, cost?: string, hint?: string}[],
 *   signal?: AbortSignal|null}} choice
 * @returns {Promise<string|null>}
 */
export function pickChoice(actor, { title=null, prompt=null, options=[], signal=null }={}) {
  if ( !options.length ) return Promise.resolve(null);
  const pop = document.createElement("div");
  pop.classList.add("ddu-choice", "ddu-choice--generics");
  pop.innerHTML = choiceCaption(null, prompt || title || "", loc("Choice.Cancel"))
    + `<div class="ddu-choice__options">${options.map((o, i) => choiceOption(o, (i < 9) ? i + 1 : null)).join("")}</div>`;
  return openDrawer(pop, { signal, digits: true, actor: actor ?? null });
}
