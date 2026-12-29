/**
 * The drawing of the path squares (client setting `softPath`, apps/canvas.mjs, SPEC §49). Pure.
 */

/** The choices: the system's flat fills, patches with faded edges, small dots. */
export const PATH_STYLES = Object.freeze(["flat", "soft", "dots"]);

/** Diameter of a small dot, as a share of a square's height (user request, 2026-10-22). */
export const DOT_SIZE = 1 / 3;

/**
 * The style read from the setting. Before 0.27.0, `softPath` was a checkbox: true → faded patches, false → flat fills;
 * a value saved back then reads back as a boolean or as text ("true" / "false").
 * @param {unknown} value
 * @returns {"flat"|"soft"|"dots"}
 */
export function pathStyleOf(value) {
  if ( (value === true) || (value === "true") ) return "soft";
  if ( (value === false) || (value === "false") ) return "flat";
  return PATH_STYLES.includes(value) ? value : "soft";
}

/**
 * Does a token's ruler show? In combat, or out of combat if the setting asks. A pathfinding module
 * (Wayfinder) draws nothing itself: its route only has this ruler to be seen, so it also shows out of combat while
 * a movement is being planned (the drag).
 * @param {{base: boolean, always: boolean, inCombat: boolean, pathfinder: boolean, planned: boolean}} facts
 * @returns {boolean}
 */
export function rulerShown({ base, always, inCombat, pathfinder, planned }) {
  if ( !base ) return false;
  return always || inCombat || (pathfinder && planned);
}
