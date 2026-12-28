/**
 * Échelle et fondu de toute l'interface du module (SPEC §3) : deux variables CSS tenues à jour,
 * `--ddu-scale` (taille propre à chaque composant × adaptation à la fenêtre — posée sur la Frise, le Groupe et la Barre,
 * et sur la racine pour le reste, sans réglage) et `--ddu-fade-opacity`
 * (opacité d'un composant que la souris ne survole pas). Le fondu lui-même est dans la feuille de style.
 */
import { scaleFor, fadeOpacity, componentFade, FADE_PARTS } from "../core/scale.mjs";
import { applyPositions } from "../apps/layout-mode.mjs";
import { route } from "./router.mjs";
import { MODULE_ID, SCALE_KEYS, setting } from "../shared.mjs";
import { getBar } from "./bar.mjs";
import { getFrieze } from "./frieze.mjs";
import { getParty } from "./party.mjs";

/** Classe posée sur un composant qu'un glisser survole : il reste net (le survol CSS est figé pendant un glisser). */
const AWAKE = "ddu-awake";

/**
 * Recalcule `--ddu-scale` : sur la racine (adaptation à la fenêtre seule) et sur chaque composant (sa taille × cette
 * adaptation). La feuille de style redéclare les tailles dérivées (`--ddu-cell`, portraits) sur chaque composant, pour
 * qu'elles suivent sa propre échelle. La valeur passée prime sur le réglage (appel depuis son `onChange`).
 * @param {object} [options]
 * @param {boolean} [options.auto]
 */
export function applyScale({ auto = setting("scaleAuto") } = {}) {
  const size = { auto, width: window.innerWidth, height: window.innerHeight };
  let changed = setScale(document.documentElement, scaleFor(size));
  changed = setScale(getFrieze()?.element, scaleFor({ ...size, percent: setting("scaleFrieze") })) || changed;
  const party = setScale(getParty()?.element, scaleFor({ ...size, percent: setting("scaleParty") }));
  changed = setScale(getBar()?.element, scaleFor({ ...size, percent: setting("scaleBar") })) || changed;
  if ( party || changed ) getParty()?.place();    // la colonne se centre d'après sa hauteur, qui vient de changer
}

/** Pose `--ddu-scale` sur un élément ; vrai si la valeur a changé. */
function setScale(element, scale) {
  if ( !element ) return false;
  const value = String(scale);
  if ( element.style.getPropertyValue("--ddu-scale") === value ) return false;
  element.style.setProperty("--ddu-scale", value);
  return true;
}

/**
 * 0.14.0 : l'ancien réglage unique « Taille de l'interface » devient la valeur de départ des trois réglages par
 * composant, une fois, sur ce client (aucun des trois encore enregistré).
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

/** Au ready, une fois les trois composants posés : suivi de la taille de la fenêtre, réveil au glisser. */
export function startDisplay() {
  window.addEventListener("resize", foundry.utils.debounce(() => applyScale(), 50));

  // Layout step A4 (§97): free positions kept in view. The sidebar animates its width: fitted again once it has settled.
  // The Party on the right is placed from the sidebar's left edge: placed again first, since a glued slide is measured from
  // where the Party sits in its flow (layout-place.mjs).
  const refit = foundry.utils.debounce(() => { getParty()?.place(); applyPositions(); }, 30);
  window.addEventListener("resize", refit);
  route("collapseSidebar", "free positions", () => { refit(); setTimeout(refit, 500); });
  route("renderSceneControls", "free positions", refit);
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
