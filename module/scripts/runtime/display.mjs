/**
 * Scale and fade of the whole module interface (SPEC §3): two CSS variables kept up to date,
 * `--ddu-scale` (each component's own size × adaptation to the window — set on the Strip, the Party and the Bar,
 * and on the root for the rest, without a setting) and `--ddu-fade-opacity`
 * (opacity of a component the mouse is not hovering). The fade itself is in the stylesheet.
 */
import { scaleFor, fadeOpacity, componentFade, FADE_PARTS } from "../core/scale.mjs";
import { applyPositions } from "../apps/layout-mode.mjs";
import { route } from "./router.mjs";
import { MODULE_ID, SCALE_KEYS, setting } from "../shared.mjs";
import { getBar } from "./bar.mjs";
import { getFrieze } from "./frieze.mjs";
import { getParty } from "./party.mjs";

/** Class set on a component that a drag hovers: it stays crisp (CSS hover is frozen during a drag). */
const AWAKE = "ddu-awake";

/**
 * Recomputes `--ddu-scale`: on the root (window adaptation only) and on each component (its size × that
 * adaptation). The stylesheet redeclares the derived sizes (`--ddu-cell`, portraits) on each component, so
 * they follow its own scale. The value passed wins over the setting (call from its `onChange`).
 * @param {object} [options]
 * @param {boolean} [options.auto]
 */
export function applyScale({ auto = setting("scaleAuto") } = {}) {
  const size = { auto, width: window.innerWidth, height: window.innerHeight };
  let changed = setScale(document.documentElement, scaleFor(size));
  changed = setScale(getFrieze()?.element, scaleFor({ ...size, percent: setting("scaleFrieze") })) || changed;
  const party = setScale(getParty()?.element, scaleFor({ ...size, percent: setting("scaleParty") }));
  changed = setScale(getBar()?.element, scaleFor({ ...size, percent: setting("scaleBar") })) || changed;
  if ( party || changed ) getParty()?.place();    // the column centres according to its height, which has just changed
}

/** Sets `--ddu-scale` on an element; true if the value changed. */
function setScale(element, scale) {
  if ( !element ) return false;
  const value = String(scale);
  if ( element.style.getPropertyValue("--ddu-scale") === value ) return false;
  element.style.setProperty("--ddu-scale", value);
  return true;
}

/**
 * 0.14.0: the old single "Taille de l'interface" setting becomes the starting value of the three per-component
 * settings, once, on this client (none of the three saved yet).
 */
export async function migrateScale() {
  const legacy = setting("scale");
  if ( legacy === 100 ) return;
  const storage = game.settings.storage.get("client");
  if ( SCALE_KEYS.some(key => storage.getItem(`${MODULE_ID}.${key}`) !== null) ) return;
  for ( const key of SCALE_KEYS ) await game.settings.set(MODULE_ID, key, legacy);
  await game.settings.set(MODULE_ID, "scale", 100);
}

/**
 * Sets `--ddu-fade-opacity` (general setting, 1 = no fade) and, for each component with a value of its own (layout step A2),
 * `--ddu-fade-opacity-<part>`; a component that follows the general setting has no variable of its own.
 * @param {number} [percent]   The general setting (passed by its onChange).
 */
export function applyFade(percent = setting("fadeOpacity")) {
  const root = document.documentElement.style;
  root.setProperty("--ddu-fade-opacity", String(fadeOpacity(percent)));
  for ( const { key, variable } of FADE_PARTS ) {
    const own = componentFade(setting(key));
    if ( own === null ) root.removeProperty(variable);
    else root.setProperty(variable, String(own));
  }
}

/** At ready, once the three components are placed: window size tracking, wake-up on drag. */
export function startDisplay() {
  window.addEventListener("resize", foundry.utils.debounce(() => applyScale(), 50));

  // Layout step A4 (§97): free positions kept in view. The sidebar animates its width: fitted again once it has settled.
  // The Party on the right is placed from the sidebar's left edge: placed again first, since a glued slide is measured from
  // where the Party sits in its flow (layout-place.mjs).
  const refit = foundry.utils.debounce(() => { getParty()?.place(); applyPositions(); }, 30);
  window.addEventListener("resize", refit);
  route("collapseSidebar", "free positions", () => { refit(); setTimeout(refit, 500); });
  route("renderSceneControls", "free positions", refit);
  // Issue #55: the Strip starts after the list of scenes.
  route("renderSceneNavigation", "strip zone", refit);
  route("collapseSceneNavigation", "strip zone", () => { refit(); setTimeout(refit, 500); });
  const observer = new ResizeObserver(refit);
  for ( const element of [getBar()?.element, getParty()?.element, getFrieze()?.element] ) if ( element ) observer.observe(element);
  // The sidebar folded or unfolded slides in 250 ms (foundry2.css, #sidebar-content margin transition) after the
  // collapseSidebar hook (client/applications/sidebar/sidebar.mjs:293): its own size change follows the slide to its end.
  const sidebar = document.getElementById("sidebar");
  if ( sidebar ) observer.observe(sidebar);
  applyPositions();

  for ( const element of [getBar()?.element, getParty()?.element, getFrieze()?.element] ) {
    if ( !element ) continue;
    const sleep = () => element.classList.remove(AWAKE);
    element.addEventListener("dragenter", () => element.classList.add(AWAKE));
    element.addEventListener("dragleave", event => {
      if ( !element.contains(event.relatedTarget) ) sleep();
    });
    for ( const type of ["drop", "dragend", "mouseleave"] ) element.addEventListener(type, sleep);
  }
}
