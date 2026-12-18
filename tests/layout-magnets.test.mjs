/**
 * Layout step A5: magnets (core/layout-position.mjs).
 */
import { describe, it, expect } from "vitest";
import { MAGNET_DEPTH, allowedZone, magnetAt, magnetZones, partySave, partySideAfter } from "../module/scripts/core/layout-position.mjs";

const zone = allowedZone({ width: 1920, height: 1080, controlsRight: 88, sidebarLeft: 1620 });

describe("magnets: each component its own edge", () => {
  it("the Strip snaps only at the top, the Bar only at the bottom", () => {
    expect(magnetAt({ x: 800, y: 20 }, magnetZones("frieze", zone))).toBe("top");
    expect(magnetAt({ x: 800, y: 1060 }, magnetZones("frieze", zone))).toBeNull();
    expect(magnetAt({ x: 800, y: 1060 }, magnetZones("bar", zone))).toBe("bottom");
    expect(magnetAt({ x: 800, y: 20 }, magnetZones("bar", zone))).toBeNull();
  });
  it("the Party snaps on its two sides, not at the top or the bottom", () => {
    const party = magnetZones("party", zone);
    expect(magnetAt({ x: 100, y: 500 }, party)).toBe("left");
    expect(magnetAt({ x: 1600, y: 500 }, party)).toBe("right");
    expect(magnetAt({ x: 800, y: 20 }, party)).toBeNull();
  });
  it("the band is the depth inside the allowed zone, nothing outside it", () => {
    expect(magnetAt({ x: 800, y: MAGNET_DEPTH + 1 }, magnetZones("frieze", zone))).toBeNull();
    expect(magnetAt({ x: 800, y: MAGNET_DEPTH }, magnetZones("frieze", zone))).toBe("top");
    expect(magnetAt({ x: 1700, y: 500 }, magnetZones("party", zone))).toBeNull();     // over the sidebar
    expect(magnetAt({ x: 40, y: 500 }, magnetZones("party", zone))).toBeNull();       // over the scene controls
  });
  it("in a narrow window where both sides overlap, the nearer side wins", () => {
    const narrow = allowedZone({ width: 300, height: 600, controlsRight: 88, sidebarLeft: 180 });
    const party = magnetZones("party", narrow);
    expect(magnetAt({ x: 100, y: 300 }, party)).toBe("left");
    expect(magnetAt({ x: 170, y: 300 }, party)).toBe("right");
  });
  it("an unknown component has no magnet", () => {
    expect(magnetZones("other", zone)).toEqual([]);
  });
});

describe("magnets: what « Enregistrer » writes for the Party (side follows the last gesture)", () => {
  const stored = "left";
  const save = (...edges) => partySave(edges.reduce((_, e) => partySideAfter(stored, e), stored), stored);
  it("snapped on the other side: that side written, no free position", () => {
    expect(save("right")).toEqual({ side: "right", keepPosition: false });
  });
  it("snapped on the other side, then dropped outside any magnet: free position kept, side unchanged", () => {
    expect(save("right", null)).toEqual({ side: null, keepPosition: true });
  });
  it("snapped on the other side, then « Réinitialiser »: nothing written for the side", () => {
    expect(save("right", undefined)).toEqual({ side: null, keepPosition: true });
  });
  it("snapped on the other side, then back on its own side: nothing written for the side", () => {
    expect(save("right", "left")).toEqual({ side: null, keepPosition: true });
  });
});
