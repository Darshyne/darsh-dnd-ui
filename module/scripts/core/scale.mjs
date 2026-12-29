/**
 * Interface scale (SPEC §3): the "Taille de l'interface" setting multiplied, if automatic
 * adaptation is on, by a factor drawn from the window size.
 *
 * The factor is 1 in a 1920 × 1080 window (the size for which the theme's dimensions are
 * written) and follows the most constrained side: a wide but low window does not enlarge the interface.
 */

/** Reference window: the one where `--ddu-scale` is 1 without a setting. */
export const REFERENCE = Object.freeze({ width: 1920, height: 1080 });

/** Bounds of the automatic factor: below them the cells become unreadable, above them they eat the scene. */
export const AUTO_MIN = 0.6;
export const AUTO_MAX = 2;

/**
 * Automatic factor for a given window.
 * @param {number} width    Window width (CSS px).
 * @param {number} height   Window height (CSS px).
 * @returns {number}        Between AUTO_MIN and AUTO_MAX; 1 if the size is unknown.
 */
export function autoFactor(width, height) {
  const w = Number(width);
  const h = Number(height);
  if ( !(w > 0) || !(h > 0) ) return 1;
  const factor = Math.min(w / REFERENCE.width, h / REFERENCE.height);
  return Math.min(AUTO_MAX, Math.max(AUTO_MIN, factor));
}

/**
 * Value of `--ddu-scale`.
 * @param {object} options
 * @param {number} [options.percent=100]   "Taille de l'interface" setting (%).
 * @param {boolean} [options.auto=false]   Adapt to the window size.
 * @param {number} [options.width]
 * @param {number} [options.height]
 * @returns {number}                       Rounded to the hundredth (no style rewrite for one pixel).
 */
export function scaleFor({ percent = 100, auto = false, width, height } = {}) {
  const manual = (Number(percent) || 100) / 100;
  const scale = manual * (auto ? autoFactor(width, height) : 1);
  return Math.round(scale * 100) / 100;
}

/**
 * Value of `--ddu-fade-opacity` for the "Opacité hors survol" setting (%).
 * @param {number} percent   10 to 100; 100 = no fade.
 * @returns {number}         Between 0.1 and 1.
 */
export function fadeOpacity(percent) {
  const p = Number(percent);
  if ( !Number.isFinite(p) ) return 1;
  return Math.min(100, Math.max(10, p)) / 100;
}

/*
 * Layout step A2: a resting opacity per component (Bar, Party, Strip). Each one is a choice: "inherit" (default) follows the
 * general « fadeOpacity » setting exactly as before A2, or a percentage of its own. Only a component with its own value gets
 * its own CSS variable; the others keep reading `--ddu-fade-opacity`.
 */

/** The value that follows the general setting. */
export const FADE_INHERIT = "inherit";

/** The choices of a per-component setting: inherit, then 10 to 100 by 5 (same range as the general setting). */
export const FADE_CHOICES = Object.freeze([FADE_INHERIT, ...Array.from({ length: 19 }, (_, i) => String(10 + (i * 5)))]);

/** Component → its setting and the CSS variable that setting fills. */
export const FADE_PARTS = Object.freeze([
  { key: "fadeBar", variable: "--ddu-fade-opacity-bar" },
  { key: "fadeParty", variable: "--ddu-fade-opacity-party" },
  { key: "fadeFrieze", variable: "--ddu-fade-opacity-frieze" }
]);

/**
 * A component's own resting opacity, or null when it follows the general setting.
 * @param {string|number|null|undefined} value   The stored choice.
 * @returns {number|null}
 */
export function componentFade(value) {
  if ( (value === undefined) || (value === null) || (value === "") || (value === FADE_INHERIT) ) return null;
  if ( !Number.isFinite(Number(value)) ) return null;
  return fadeOpacity(value);
}
