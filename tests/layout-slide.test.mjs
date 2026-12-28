/**
 * #47: magnets that slide along their edge (core/layout-position.mjs).
 */
import { describe, it, expect } from "vitest";
import { alongFrom, normalizePositions, slideAxis, slideOffset } from "../module/scripts/core/layout-position.mjs";
import { exportLayout, importLayout } from "../module/scripts/core/layout-file.mjs";
import { normalizeNamed, storeNamed } from "../module/scripts/core/layout-named.mjs";
import { normalizeLayout } from "../module/scripts/core/layout-table.mjs";

const zone = { start: 100, end: 1100 };    // 1000 px of room
const box = { start: 450, end: 750 };       // 300 px box, centred: 350 px free on each side

describe("magnets that slide (#47)", () => {
  it("slides on the component's own axis", () => {
    expect([slideAxis("bar"), slideAxis("frieze"), slideAxis("party")]).toEqual(["x", "x", "y"]);
  });
  it("turns a drag into a share of the room on that side, and back", () => {
    expect(alongFrom(600, box, zone)).toBe(0);
    expect(alongFrom(425, box, zone)).toBe(-0.5);
    expect(alongFrom(950, box, zone)).toBe(1);
    expect(alongFrom(5000, box, zone)).toBe(1);
    expect(alongFrom(-5000, box, zone)).toBe(-1);
    expect(slideOffset(-0.5, box, zone)).toBe(-175);
    expect(slideOffset(1, box, zone)).toBe(350);
  });
  it("never leaves the zone: a smaller room shrinks the offset, no room gives none", () => {
    expect(slideOffset(1, box, { start: 100, end: 850 })).toBe(100);          // the sidebar opened
    expect(slideOffset(-1, { start: 50, end: 1150 }, zone)).toBe(-0);          // a box larger than the zone stays centred
    expect(slideOffset(9, box, zone)).toBe(350);
    expect(slideOffset("x", box, zone)).toBe(0);
    expect(alongFrom(200, { start: 100, end: 400 }, zone)).toBe(0);           // already against the start
  });
  it("keeps a glued place in the stored positions, an old one reads centred", () => {
    expect(normalizePositions({ bar: { along: -0.33333 }, party: { along: 0.5 }, frieze: { x: 0.5, y: 0.1 } }))
      .toEqual({ bar: { along: -0.3333 }, party: { along: 0.5 }, frieze: { x: 0.5, y: 0.1 } });
    expect(normalizePositions({ bar: { along: 2 }, party: { along: "0.5" }, frieze: { along: NaN } })).toEqual({});
    expect(normalizePositions({})).toEqual({});
  });
  it("goes through the file and the named list", () => {
    const layout = normalizeLayout({ layoutPositions: { bar: { along: -0.4 } } });
    const read = importLayout(JSON.parse(JSON.stringify(exportLayout(layout, "Gauche"))));
    expect(read.layout.layoutPositions).toEqual({ bar: { along: -0.4 } });
    const named = normalizeNamed(JSON.parse(JSON.stringify(storeNamed([], "Gauche", layout).list)));
    expect(named[0].layout.layoutPositions).toEqual({ bar: { along: -0.4 } });
    expect(importLayout({ format: "darsh-dnd-ui-layout", version: 1, layout: { scaleBar: 90 } }).layout.layoutPositions ?? {}).toEqual({});
  });
});
