/**
 * Layout step A7a: a layout in a JSON file (core/layout-file.mjs).
 */
import { describe, it, expect } from "vitest";
import { LAYOUT_FORMAT, NAME_MAX, exportLayout, importLayout } from "../module/scripts/core/layout-file.mjs";

const layout = { scaleBar: 120, fadeBar: "60", scaleParty: 90, fadeParty: "inherit", scaleFrieze: 100, fadeFrieze: "85",
  layoutPositions: { bar: { x: 0.5, y: 0.8 } }, partyPosition: "right" };

describe("layout file: round trip", () => {
  it("export → import gives the same layout and name", () => {
    const file = JSON.parse(JSON.stringify(exportLayout(layout, "Soirée")));
    expect(file).toMatchObject({ format: LAYOUT_FORMAT, version: 1, name: "Soirée" });
    expect(importLayout(file)).toEqual({ name: "Soirée", layout, rejected: [] });
  });
  it("the mode's export, with no name: exactly format, version, an empty name and the layout keys", () => {
    const file = exportLayout({ ...layout, theme: "dark", user: "Alice" }, "");
    expect(file).toEqual({ format: LAYOUT_FORMAT, version: 1, name: "", layout });
    expect(Object.keys(file.layout).sort()).toEqual(["fadeBar", "fadeFrieze", "fadeParty", "layoutPositions", "partyPosition", "scaleBar", "scaleFrieze", "scaleParty"]);
  });
  it("the export holds the layout only, never the theme or anything else", () => {
    expect(Object.keys(exportLayout({ ...layout, theme: "dark", portraitImage: "token" }).layout).sort())
      .toEqual(Object.keys(layout).sort());
  });
});

describe("layout file: refused files change nothing", () => {
  it("a file of another kind, or none", () => {
    for ( const bad of [null, "text", 42, {}, { format: "darsh-dnd-ui-theme", version: 1 }] ) expect(() => importLayout(bad)).toThrow("format");
  });
  it("an unknown version", () => {
    expect(() => importLayout({ format: LAYOUT_FORMAT, version: 2, layout })).toThrow("version");
    expect(() => importLayout({ format: LAYOUT_FORMAT, version: "1", layout })).toThrow("version");
  });
});

describe("layout file: hostile and out-of-range values", () => {
  const read = (l, name) => importLayout({ format: LAYOUT_FORMAT, version: 1, name, layout: l });
  it("a huge number and a string where a number is expected", () => {
    const r = read({ scaleBar: 1e308, scaleParty: "<b>big</b>", scaleFrieze: -5 });
    expect(r.layout).toEqual({ scaleBar: 150, scaleFrieze: 50 });
    expect(r.rejected).toEqual(["scaleParty"]);
  });
  it("unknown keys, wrong fades, positions outside the window, a hidden or odd side: dropped and named", () => {
    const r = read({ fadeBar: "33", theme: "x", layoutPositions: { bar: { x: 5, y: 0.5 }, party: { x: 0.2, y: 0.3 }, evil: {} },
      partyPosition: "hidden", __proto__: { scaleBar: 70 } });
    expect(r.layout).toEqual({ layoutPositions: { party: { x: 0.2, y: 0.3 } } });
    expect(r.rejected).toEqual(["fadeBar", "theme", "partyPosition", "layoutPositions.bar", "layoutPositions.evil"]);
  });
  it("a name with markup stays text, control characters removed, its length capped", () => {
    expect(read({}, "<img src=x onerror=alert(1)>").name).toBe("<img src=x onerror=alert(1)>");
    expect(read({}, "a\u0000b\nc").name).toBe("a b c");
    expect(read({}, "x".repeat(500)).name).toHaveLength(NAME_MAX);
    expect(read({}, { toString: () => "obj" }).name).toBe("obj");
  });
});
