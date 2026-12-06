/**
 * What an extension's decoration (core/extensions.mjs `normalizeDecoration`) becomes in the page, the same way in every component:
 * classes on the element, `--ddu-ext-color`, badges (`.ddu-ext-badge`, one corner each).
 */
import { log } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

function badgeInner(badge) {
  if ( badge.img ) return `<img src="${esc(badge.img)}" alt="" draggable="false">`;
  if ( badge.icon ) return `<i class="${esc(badge.icon)}"></i>${badge.text !== null ? `<span>${esc(badge.text)}</span>` : ""}`;
  return `<span>${esc(badge.text)}</span>`;
}

function badgeClass(badge) {
  return `ddu-ext-badge ddu-ext-badge--${badge.corner}${badge.cls ? ` ${badge.cls}` : ""}${badge.onClick ? " ddu-ext-badge--button" : ""}`;
}

/** A badge as HTML, for what is written as a string (a Bar cell): never clickable, the cell takes the click. */
export function badgeHTML(badge) {
  const style = badge.color ? ` style="--ddu-ext-color: ${esc(badge.color)}"` : "";
  return `<span class="${badgeClass({ ...badge, onClick: null })}"${style}>${badgeInner(badge)}</span>`;
}

/** A badge as an element; with `onClick`, a click runs it (and goes no further: the portrait under it is not clicked). */
export function badgeElement(badge, detail) {
  const el = document.createElement("span");
  el.className = badgeClass(badge);
  el.innerHTML = badgeInner(badge);
  if ( badge.color ) el.style.setProperty("--ddu-ext-color", badge.color);
  if ( badge.tooltip ) el.dataset.tooltip = game.i18n.localize(badge.tooltip);
  if ( badge.onClick ) {
    const run = event => {
      event.preventDefault();
      event.stopPropagation();
      try { badge.onClick(event, detail); } catch (err) { log.warn("ext: a badge's onClick failed", err); }
    };
    el.addEventListener("click", run);
    // A double click on a badge is not a double click on the portrait (it would open the sheet).
    el.addEventListener("dblclick", event => event.stopPropagation());
  }
  return el;
}

/**
 * Put a decoration on an element that lives across redraws (a portrait) or is built fresh (a party member, a strip slot): what the
 * previous decoration added is taken away first. `null` clears.
 * @param {HTMLElement} el
 * @param {object|null} deco
 * @param {object} [options]
 * @param {HTMLElement} [options.badgeHost]  Where the badges go (default: the element).
 * @param {object} [options.detail]          Given to a badge's `onClick`.
 */
export function applyDecoration(el, deco, { badgeHost = el, detail = null } = {}) {
  for ( const cls of (el.dataset.dduExt ?? "").split(" ").filter(Boolean) ) el.classList.remove(cls);
  delete el.dataset.dduExt;
  for ( const old of badgeHost.querySelectorAll(":scope > .ddu-ext-badge") ) old.remove();
  el.style.removeProperty("--ddu-ext-color");
  el.classList.remove("ddu-ext-colored");
  if ( !deco ) return;
  if ( deco.classes.length ) {
    el.classList.add(...deco.classes);
    el.dataset.dduExt = deco.classes.join(" ");
  }
  if ( deco.color ) {
    el.style.setProperty("--ddu-ext-color", deco.color);
    el.classList.add("ddu-ext-colored");
  }
  for ( const badge of deco.badges ) badgeHost.append(badgeElement(badge, detail));
}
