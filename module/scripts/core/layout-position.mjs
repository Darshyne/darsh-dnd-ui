/**
 * Layout step A4 (journal §97, request #47): free position of the Bar, the Party and the Strip, pure part. A moved component is
 * stored as the centre of its box in fractions of the window (client setting `layoutPositions`), so a change of window, size or
 * theme keeps it in place; each time it is drawn, that centre is kept inside the allowed zone: right of the scene controls, left
 * of the sidebar, within the window's height. A component with no stored centre keeps Foundry's own flow (no class, no variable).
 * Pure: no Foundry global.
 */

/** The three components that can be moved. */
export const POSITION_PARTS = Object.freeze(["bar", "party", "frieze"]);

/**
 * The zone a component's box must stay in.
 * @param {object} edges
 * @param {number} edges.width            The window's inner width.
 * @param {number} edges.height           The window's inner height.
 * @param {number} [edges.controlsRight]  Right edge of the scene controls (0 when absent).
 * @param {number} [edges.sidebarLeft]    Left edge of the sidebar (the window's width when absent).
 * @returns {{left: number, top: number, right: number, bottom: number}}
 */
export function allowedZone({ width, height, controlsRight = 0, sidebarLeft = width }) {
  const left = Math.max(0, Number(controlsRight) || 0);
  const right = Math.min(width, Number.isFinite(Number(sidebarLeft)) ? Number(sidebarLeft) : width);
  return { left, top: 0, right: Math.max(left, right), bottom: height };
}

/**
 * A centre kept so that a box of this size stays inside the zone; a box larger than the zone is centred on it on that axis.
 * @param {{x: number, y: number}} centre   In pixels.
 * @param {{width: number, height: number}} size
 * @param {{left: number, top: number, right: number, bottom: number}} zone
 * @returns {{x: number, y: number}}
 */
export function clampCentre(centre, size, zone) {
  const axis = (value, half, low, high) => {
    if ( (high - low) <= (2 * half) ) return (low + high) / 2;
    return Math.min(high - half, Math.max(low + half, value));
  };
  return {
    x: axis(Number(centre.x) || 0, (size.width || 0) / 2, zone.left, zone.right),
    y: axis(Number(centre.y) || 0, (size.height || 0) / 2, zone.top, zone.bottom)
  };
}

/** A centre in pixels → fractions of the window (rounded to 0.0001). */
export function toFraction({ x, y }, { width, height }) {
  const round = v => Math.round(v * 10000) / 10000;
  return { x: round(x / width), y: round(y / height) };
}

/** A stored centre (fractions) → pixels for this window. */
export function fromFraction({ x, y }, { width, height }) {
  return { x: x * width, y: y * height };
}

/**
 * The stored positions, cleaned: only known components, only centres with both fractions between 0 and 1.
 * @param {unknown} stored
 * @returns {Record<string, {x: number, y: number}>}
 */
export function normalizePositions(stored) {
  const out = {};
  for ( const part of POSITION_PARTS ) {
    const p = stored?.[part];
    const ok = v => Number.isFinite(v) && (v >= 0) && (v <= 1);
    if ( p && ok(p.x) && ok(p.y) ) out[part] = { x: p.x, y: p.y };
  }
  return out;
}

/** True when two sets of positions differ (what « Enregistrer » has to write). */
export function positionsChanged(a, b) {
  return JSON.stringify(normalizePositions(a)) !== JSON.stringify(normalizePositions(b));
}

/**
 * Where to put the box so that its centre lands on `centre`, inside a containing block whose origin is at `origin` on screen and
 * scaled by `scale` (Foundry's `#ui-middle` is transformed by its UI scale: a fixed box inside it is placed in its coordinates).
 * @returns {{left: number, top: number}}   In the containing block's own pixels.
 */
export function boxOffset(centre, size, origin, scale = 1) {
  const s = scale > 0 ? scale : 1;
  return { left: (centre.x - (size.width / 2) - origin.x) / s, top: (centre.y - (size.height / 2) - origin.y) / s };
}
