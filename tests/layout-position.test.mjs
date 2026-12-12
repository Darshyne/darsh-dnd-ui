/**
 * Layout step A4: free position, pure part (core/layout-position.mjs).
 */
import { describe, it, expect } from "vitest";
import { allowedZone, boxOffset, clampCentre, fromFraction, normalizePositions, positionsChanged, toFraction }
  from "../module/scripts/core/layout-position.mjs";

const view = { width: 1920, height: 1080 };
const zone = allowedZone({ ...view, controlsRight: 88, sidebarLeft: 1620 });

describe("free position: allowed zone", () => {
  it("runs from the scene controls to the sidebar, over the window's height", () => {
    expect(zone).toEqual({ left: 88, top: 0, right: 1620, bottom: 1080 });
  });
  it("is the whole window without scene controls or sidebar, and never inverted", () => {
    expect(allowedZone(view)).toEqual({ left: 0, top: 0, right: 1920, bottom: 1080 });
    expect(allowedZone({ ...view, controlsRight: 500, sidebarLeft: 300 })).toEqual({ left: 500, top: 0, right: 500, bottom: 1080 });
  });
  it("follows a folded sidebar (its left edge moves right)", () => {
    expect(allowedZone({ ...view, controlsRight: 88, sidebarLeft: 1880 }).right).toBe(1880);
  });
});

describe("free position: clamp", () => {
  const size = { width: 200, height: 400 };
  it("leaves a centre that fits", () => {
    expect(clampCentre({ x: 800, y: 500 }, size, zone)).toEqual({ x: 800, y: 500 });
  });
  it("keeps the box right of the scene controls, left of the sidebar, inside the height", () => {
    expect(clampCentre({ x: -500, y: 500 }, size, zone).x).toBe(188);
    expect(clampCentre({ x: 5000, y: 500 }, size, zone).x).toBe(1520);
    expect(clampCentre({ x: 800, y: -50 }, size, zone).y).toBe(200);
    expect(clampCentre({ x: 800, y: 2000 }, size, zone).y).toBe(880);
  });
  it("centres a box larger than the zone on that axis", () => {
    expect(clampCentre({ x: 100, y: 100 }, { width: 3000, height: 1200 }, zone)).toEqual({ x: 854, y: 540 });
  });
});

describe("free position: re-fit after a resize", () => {
  it("keeps the same fractions of the window, then clamps in the new zone", () => {
    const stored = toFraction({ x: 1500, y: 540 }, view);
    expect(stored).toEqual({ x: 0.7813, y: 0.5 });
    const small = { width: 1000, height: 700 };
    const smallZone = allowedZone({ ...small, controlsRight: 88, sidebarLeft: 700 });
    const centre = clampCentre(fromFraction(stored, small), { width: 200, height: 100 }, smallZone);
    expect(centre).toEqual({ x: 600, y: 350 });          // 781 px wanted, held left of the sidebar (700 − 100)
  });
  it("comes back to the stored place when the window grows again", () => {
    const stored = toFraction({ x: 1500, y: 540 }, view);
    expect(clampCentre(fromFraction(stored, view), { width: 200, height: 100 }, zone).x).toBeCloseTo(1500, 0);
  });
});

describe("free position: stored data and box offset", () => {
  it("keeps only known components with fractions between 0 and 1", () => {
    expect(normalizePositions({ bar: { x: 0.5, y: 0.9 }, party: { x: -1, y: 0.5 }, other: { x: 0.1, y: 0.1 }, frieze: null }))
      .toEqual({ bar: { x: 0.5, y: 0.9 } });
    expect(normalizePositions(undefined)).toEqual({});
  });
  it("tells what « Enregistrer » has to write", () => {
    expect(positionsChanged({}, {})).toBe(false);
    expect(positionsChanged({}, { party: { x: 0.2, y: 0.5 } })).toBe(true);
    expect(positionsChanged({ party: { x: 0.2, y: 0.5 } }, {})).toBe(true);
  });
  it("places the box in a scaled containing block's own pixels", () => {
    expect(boxOffset({ x: 500, y: 300 }, { width: 200, height: 100 }, { x: 0, y: 0 })).toEqual({ left: 400, top: 250 });
    expect(boxOffset({ x: 500, y: 300 }, { width: 200, height: 100 }, { x: 100, y: 50 }, 2)).toEqual({ left: 150, top: 100 });
  });
});
