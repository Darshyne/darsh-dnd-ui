/**
 * BG3-style choices (spell level, damage type): only one open at a time. When the Bar shows the character, the choice is a
 * temporary action bar placed exactly over its grid (nothing is redrawn beneath); otherwise a floating drawer above
 * the last click. Escape, right-click, “Cancel”, a click outside, or the `signal` (Core dialog timeout) cancel it.
 */

let pointer = null;
let open = null;

/** Retenir la position du dernier clic : le tiroir flottant s'ouvre au-dessus. */
export function trackPointer() {
  document.addEventListener("pointerdown", e => { pointer = { x: e.clientX, y: e.clientY }; }, { capture: true });
}

/** Fermer le choix ouvert (renoncer). */
export function closeDrawer() {
  open?.finish(null);
}

/** The Bar grid when it shows `actor` (expanded and visible), otherwise null. */
export function barGridOf(actor) {
  const bar = document.getElementById("ddu-bar");
  if ( !actor || !bar || bar.hidden || (bar.dataset.actor !== actor.uuid) ) return null;
  const grid = bar.querySelector(".ddu-bar__grid");
  const box = grid?.getBoundingClientRect();
  return (box?.width && box.height) ? grid : null;
}

/** Place `pop` on the grid: at least the same width, centered above it, bottom aligned with the grid (it grows upward). */
function overlay(pop, grid) {
  const box = grid.getBoundingClientRect();
  pop.style.minWidth = `${box.width}px`;
  pop.style.minHeight = `${box.height}px`;
  const width = pop.getBoundingClientRect().width;
  const left = box.left + (box.width / 2) - (width / 2);
  pop.style.left = `${Math.min(Math.max(left, 8), window.innerWidth - width - 8)}px`;
  pop.style.top = "";
  pop.style.bottom = `${window.innerHeight - box.bottom}px`;
}

function floating(pop) {
  const box = pop.getBoundingClientRect();
  const half = box.width / 2;
  const at = pointer ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  pop.style.left = `${Math.min(Math.max(at.x, half + 8), window.innerWidth - half - 8)}px`;
  pop.style.top = `${Math.max(8, at.y - box.height - 12)}px`;
}

/**
 * Opens `pop`; clicking `button[data-pick]` returns its value, keys 1–9 select the nth button, and `[data-cancel]` cancels.
 * @param {HTMLElement} pop
 * @param {{signal?: AbortSignal|null, digits?: boolean, actor?: Actor|null}} [options]  `actor`: on the Bar if shown there.
 * @returns {Promise<string|null>}  La valeur choisie, ou null pour renoncer.
 */
export function openDrawer(pop, { signal=null, digits=false, actor=null }={}) {
  closeDrawer();
  const grid = barGridOf(actor);
  if ( grid ) {
    pop.classList.add("ddu-choice-bar");
    const scale = getComputedStyle(grid.closest(".ddu-bar")).getPropertyValue("--ddu-scale").trim();
    if ( scale ) pop.style.setProperty("--ddu-scale", scale);
  } else pop.classList.add("ddu-bar__popup", "ddu-level-picker");
  document.body.append(pop);
  const place = () => {
    const current = grid?.isConnected ? grid : barGridOf(actor);
    if ( current ) overlay(pop, current);
    else if ( !grid ) floating(pop);
  };
  place();

  return new Promise(resolve => {
    const buttons = () => [...pop.querySelectorAll("button[data-pick]")];
    const onKey = e => {
      if ( e.key === "Escape" ) { e.preventDefault(); e.stopPropagation(); finish(null); return; }
      const n = digits && /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      const button = n ? buttons()[n - 1] : null;
      if ( button ) { e.preventDefault(); e.stopPropagation(); finish(button.dataset.pick); }
    };
    const onDown = e => { if ( !pop.contains(e.target) ) finish(null); };
    const onAbort = () => finish(null);
    const finish = value => {
      if ( open?.pop !== pop ) return;
      open = null;
      document.removeEventListener("keydown", onKey, { capture: true });
      document.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("resize", place);
      signal?.removeEventListener("abort", onAbort);
      game.tooltip?.deactivate?.();
      pop.remove();
      resolve(value);
    };
    pop.addEventListener("click", e => {
      if ( e.target.closest("[data-cancel]") ) return finish(null);
      const button = e.target.closest("button[data-pick]");
      if ( button ) finish(button.dataset.pick);
    });
    pop.addEventListener("contextmenu", e => { e.preventDefault(); finish(null); });
    open = { pop, finish };
    if ( signal?.aborted ) return finish(null);
    signal?.addEventListener("abort", onAbort, { once: true });
    document.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("resize", place);
    // The click that opened the choice has already passed: only a later click outside cancels it.
    setTimeout(() => { if ( open?.pop === pop ) document.addEventListener("pointerdown", onDown, { capture: true }); }, 0);
  });
}

/** The choice header: spell icon and name, what is being chosen, and the “Cancel” button. */
export function choiceCaption(item, title, cancel) {
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  return `<div class="ddu-choice__caption">
    ${item?.img ? `<img src="${esc(item.img)}" alt="">` : ""}<span class="ddu-choice__title">${esc(title)}</span>
    <button type="button" class="ddu-choice__cancel" data-cancel data-tooltip="${esc(cancel)}"><i class="fa-solid fa-xmark"></i></button>
  </div>`;
}
