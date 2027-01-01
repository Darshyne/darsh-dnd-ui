/**
 * Issue #55: how far the Strip's track of portraits scrolls. Pure numbers, in the track's own pixels: the DOM side is
 * apps/frieze.mjs.
 */

/** Pixels of one wheel line, for the browsers that count the wheel in lines (`WheelEvent.DOM_DELTA_LINE`). */
const LINE = 32;

/**
 * The scroll that shows a cell entirely, centred; null when it is already entirely in view.
 * @param {object} cell
 * @param {number} cell.start    Left edge of the cell in the whole track.
 * @param {number} cell.size     Its width.
 * @param {number} cell.view     Width of the visible part of the track.
 * @param {number} cell.scroll   Current scroll.
 * @returns {number|null}
 */
export function scrollToShow({ start, size, view, scroll }) {
  if ( (start >= scroll) && ((start + size) <= (scroll + view)) ) return null;
  return Math.max(0, start - ((view - size) / 2));
}

/**
 * The sideways scroll asked by a mouse wheel over the portraits; 0 when it is not ours: zoom (Ctrl), or a wheel or touchpad that
 * already goes sideways, which the browser handles.
 * @param {{deltaX?: number, deltaY?: number, deltaMode?: number, ctrlKey?: boolean}} wheel
 * @param {number} view   Width of the visible part of the track (a wheel counted in pages).
 * @returns {number}
 */
export function wheelScroll({ deltaX = 0, deltaY = 0, deltaMode = 0, ctrlKey = false }, view) {
  if ( ctrlKey || (Math.abs(deltaX) >= Math.abs(deltaY)) ) return 0;
  return deltaY * (deltaMode === 1 ? LINE : deltaMode === 2 ? view : 1);
}
