/**
 * #47 (layout correction, the owner's remark after playing the mode): while the « Disposition de l'interface » mode is open, a
 * component switched on but not drawn (no combat: no Strip; no party member: no Party; no token controlled and no character:
 * no Bar) is shown as a stand-in, so that it can be moved, resized and faded like a real one.
 * The stand-in is drawn inside the component's own element, with the component's own classes: it sits in the same host, takes
 * the same `--ddu-scale` and the same placement (the Party's own `place`), so a position saved on it is right when the real
 * component appears. Party and Strip: five sample portraits (Foundry's plain silhouette, no actor); the Bar: a round portrait
 * and a grid of an ordinary character's size, in cells. Nothing is written to any document and no hook is fired.
 * When the component draws itself (its own render empties the element), the stand-in is gone; `syncStandIns` puts one back if
 * it is still absent. `clearStandIns` gives each element back its attributes of before the mode.
 */
import { setting } from "../shared.mjs";
import { SAMPLE_COUNT, standInParts } from "../core/layout-mode.mjs";
import { viewedCombat } from "../adapter/combat.mjs";

const MARK = "ddu-standin";
const SILHOUETTE = "icons/svg/mystery-man.svg";
const portrait = kind => `<div class="ddu-portrait ddu-portrait--${kind === "bar" ? "round" : `card ddu-portrait--${kind}`} ddu-frame ddu-frame--portrait">`
  + `<div class="ddu-portrait__image"><img src="${SILHOUETTE}" alt="" draggable="false"></div></div>`;
const samples = (tag, cls, kind) => Array.from({ length: SAMPLE_COUNT }, () => `<${tag} class="${cls}">${portrait(kind)}</${tag}>`).join("");
const MARKUP = {
  bar: `<div class="ddu-bar__left ${MARK}"><div class="ddu-bar__portrait">${portrait("bar")}</div></div>`
    + `<div class="ddu-bar__grid ${MARK}"><div class="ddu-standin__cells"></div></div>`,
  party: `<ol class="ddu-party__list ${MARK}">${samples("li", "ddu-party__member", "party")}</ol>`,
  frieze: `<div class="ddu-frieze__bar ${MARK}"><div class="ddu-frieze__ornament ddu-ornament--left"></div>`
    + `<ol class="ddu-frieze__track">${samples("li", "ddu-frieze__slot", "frieze")}</ol>`
    + `<div class="ddu-frieze__ornament ddu-ornament--right"></div></div><div class="ddu-frieze__caption ${MARK}"></div>`
};

/** The attributes of each element before its first stand-in (`hidden`, `class`, `style`), given back on close. */
const before = new Map();

/** Whether this element holds a stand-in now. */
export const isStandIn = element => !!element?.querySelector(`:scope > .${MARK}`);

/**
 * Puts a stand-in in each component switched on and not drawn; returns the parts whose stand-in was just drawn.
 * @param {() => void} place   Places the Party again (it centres on its own height).
 */
export function syncStandIns(place) {
  const combat = viewedCombat();
  const element = part => document.querySelector(`.ddu-${part}`);
  const state = {
    bar: { enabled: !!setting("bar") },
    party: { enabled: !!setting("party") && (setting("partyPosition") !== "hidden") && !(setting("partyHideInCombat") && combat?.started) },
    frieze: { enabled: !!setting("frieze") }
  };
  for ( const [part, s] of Object.entries(state) ) s.drawn = !element(part)?.hidden && !isStandIn(element(part));
  const drawn = [];
  for ( const part of standInParts(state) ) {
    const el = element(part);
    if ( !el || isStandIn(el) ) continue;
    if ( !before.has(el) ) before.set(el, { class: el.className, style: el.getAttribute("style") });
    el.insertAdjacentHTML("beforeend", MARKUP[part]);
    el.hidden = false;
    if ( part === "party" ) place();
    drawn.push(part);
  }
  return drawn;
}

/** Removes every stand-in: an element still holding one gets back its attributes of before the mode. */
export function clearStandIns() {
  for ( const [el, was] of before ) {
    if ( !isStandIn(el) ) continue;    // drawn for real meanwhile: its own render owns it now
    for ( const node of el.querySelectorAll(`:scope > .${MARK}`) ) node.remove();
    el.hidden = true;
    el.className = was.class;
    if ( was.style === null ) el.removeAttribute("style");
    else el.setAttribute("style", was.style);
  }
  before.clear();
}
