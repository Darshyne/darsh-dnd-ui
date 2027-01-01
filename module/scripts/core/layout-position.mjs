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
 * The stored positions, cleaned: only known components, only centres with both fractions between 0 and 1, or (#47) a place glued
 * to the component's edge, `{ along }` between -1 and 1 (see `slideOffset`). Anything else: Foundry's own place, centred.
 * @param {unknown} stored
 * @returns {Record<string, {x: number, y: number}|{along: number}>}
 */
export function normalizePositions(stored) {
  const out = {};
  for ( const part of POSITION_PARTS ) {
    const p = (stored && Object.hasOwn(stored, part)) ? stored[part] : undefined;    // own values only (A7: untrusted files)
    const ok = v => Number.isFinite(v) && (v >= 0) && (v <= 1);
    if ( p && ok(p.x) && ok(p.y) ) out[part] = { x: p.x, y: p.y };
    else if ( p && Number.isFinite(p.along) && (Math.abs(p.along) <= 1) ) out[part] = { along: Math.round(p.along * 10000) / 10000 };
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

/*
 * Layout step A5 (journal §98): magnets. Each component snaps only to its own edge of the allowed zone: the Strip to the top, the
 * Bar to the bottom, the Party to the left or the right. Dropped with the pointer in that edge's band, the component goes back to
 * its place of today (Bar and Strip: Foundry's flow; Party: its side, left or right).
 */

/** The edges each component may snap to. */
export const MAGNET_EDGES = Object.freeze({ bar: Object.freeze(["bottom"]), frieze: Object.freeze(["top"]),
  party: Object.freeze(["left", "right"]) });

/** Depth of an edge's band, in pixels. */
export const MAGNET_DEPTH = 64;

/**
 * The named bands a component may snap to, inside the allowed zone.
 * @returns {Array<{edge: string, left: number, top: number, right: number, bottom: number}>}
 */
export function magnetZones(part, zone, depth = MAGNET_DEPTH) {
  const band = {
    top: { left: zone.left, top: zone.top, right: zone.right, bottom: zone.top + depth },
    bottom: { left: zone.left, top: zone.bottom - depth, right: zone.right, bottom: zone.bottom },
    left: { left: zone.left, top: zone.top, right: zone.left + depth, bottom: zone.bottom },
    right: { left: zone.right - depth, top: zone.top, right: zone.right, bottom: zone.bottom }
  };
  return (MAGNET_EDGES[part] ?? []).map(edge => ({ edge, ...band[edge] }));
}

/**
 * The edge whose band holds the pointer, or null; when bands overlap (a narrow window), the edge nearest to the pointer.
 * @param {{x: number, y: number}} point
 * @param {ReturnType<typeof magnetZones>} zones
 * @returns {string|null}
 */
export function magnetAt(point, zones) {
  const inside = zones.filter(z => (point.x >= z.left) && (point.x <= z.right) && (point.y >= z.top) && (point.y <= z.bottom));
  const distance = z => ({ top: point.y - z.top, bottom: z.bottom - point.y, left: point.x - z.left, right: z.right - point.x })[z.edge];
  return inside.sort((a, b) => distance(a) - distance(b))[0]?.edge ?? null;
}

/**
 * The Party's side in the draft follows the last gesture only: a drop on a side's magnet gives that side; a drop outside any
 * magnet, or « Réinitialiser », gives back the stored side.
 * @param {string} storedSide          The setting `partyPosition`.
 * @param {string|null} [edge]         The magnet the Party was dropped on, if any.
 * @returns {string}
 */
export function partySideAfter(storedSide, edge = null) {
  return edge ?? storedSide;
}

/**
 * What « Enregistrer » writes for the Party: a side other than the stored one is written and the free position dropped (the
 * Party's own placement takes it there); otherwise no side, and the free position as drafted.
 * @returns {{side: string|null, keepPosition: boolean}}
 */
export function partySave(draftSide, storedSide) {
  return draftSide !== storedSide ? { side: draftSide, keepPosition: false } : { side: null, keepPosition: true };
}

/*
 * #47: magnets that slide. A component glued to its edge stays in Foundry's flow (it keeps its edge when it grows) and slides along
 * it: `along` is a share of the room left on the side it moves to, -1 against the zone's start (left or top), 1 against its end,
 * 0 centred. As a share, it survives another window size or a component that grows, and never leaves the zone.
 */

/** The axis a glued component slides on: the Party up and down its side, the Bar and the Strip left and right. */
export function slideAxis(part) {
  return part === "party" ? "y" : "x";
}

/**
 * The offset in pixels for a share `along`, from the box's place in the flow and the zone, on the slide's axis.
 * @param {number} along
 * @param {{start: number, end: number}} box    The box in the flow (no offset), on that axis.
 * @param {{start: number, end: number}} zone   The allowed zone on that axis.
 */
export function slideOffset(along, box, zone) {
  const before = Math.max(0, box.start - zone.start);
  const after = Math.max(0, zone.end - box.end);
  const f = Math.max(-1, Math.min(1, Number(along) || 0));
  return f < 0 ? f * before : f * after;
}

/*
 * Issue #55: the Strip grows from its centre. Glued to the top, its `along` is the place of that centre in the zone (0 its middle, not
 * the window's), whatever its width, where the other components' is a share of the room left beside them.
 */

/** The middle of the zone, as a box without width: what the Strip's `along` is counted from. */
export function middleOf(zone) {
  const middle = (zone.start + zone.end) / 2;
  return { start: middle, end: middle };
}

/** Where a Strip this wide starts: around its centre, moved only as far as an edge of the zone asks; wider than the zone, centred. */
export function stripStart(along, size, zone) {
  const middle = middleOf(zone);
  if ( size >= (zone.end - zone.start) ) return middle.start - (size / 2);
  const start = middle.start + slideOffset(along, middle, zone) - (size / 2);
  return Math.max(zone.start, Math.min(zone.end - size, start));
}

/** The share `along` that puts the box's centre at `centre` (a drag), kept within -1 and 1; no room on a side gives 0. */
export function alongFrom(centre, box, zone) {
  const d = centre - ((box.start + box.end) / 2);
  const room = d < 0 ? Math.max(0, box.start - zone.start) : Math.max(0, zone.end - box.end);
  const f = room ? Math.max(-1, Math.min(1, d / room)) : 0;
  return Math.round(f * 10000) / 10000;
}
