/**
 * Layout step A6: the table's layout (core/layout-table.mjs).
 */
import { describe, it, expect } from "vitest";
import { TABLE_KEYS, layoutValue, matchesTable, normalizeLayout, ownsLayout, settleFollower } from "../module/scripts/core/layout-table.mjs";

const defaults = { scaleBar: 100, scaleParty: 100, scaleFrieze: 100, fadeBar: "inherit", fadeParty: "inherit", fadeFrieze: "inherit",
  layoutPositions: {}, partyPosition: "left" };
const table = { scaleBar: 120, fadeParty: "60", layoutPositions: { bar: { x: 0.5, y: 0.8 } }, partyPosition: "right" };

describe("table layout: what a layout holds", () => {
  it("the sizes, resting opacities, free positions and the Party's side, nothing else", () => {
    expect(TABLE_KEYS).toEqual(["scaleBar", "fadeBar", "scaleParty", "fadeParty", "scaleFrieze", "fadeFrieze", "layoutPositions", "partyPosition"]);
  });
  it("keeps valid values through the mode's clamps, drops the rest", () => {
    expect(normalizeLayout({ scaleBar: 1e9, scaleParty: "abc", scaleFrieze: "", fadeBar: "55", fadeParty: "57", theme: "dark",
      layoutPositions: { bar: { x: 2, y: 0.5 }, party: { x: 0.1, y: 0.2 } }, partyPosition: "hidden" }))
      .toEqual({ scaleBar: 150, fadeBar: "55", layoutPositions: { party: { x: 0.1, y: 0.2 } } });
    expect(normalizeLayout(null)).toEqual({});
  });
});

describe("table layout: client value, else the table's, else the default", () => {
  it("a client that never wrote a layout setting follows the table", () => {
    expect(ownsLayout([])).toBe(false);
    expect(ownsLayout(["portraitImage", "rollWindow"])).toBe(false);
    expect(layoutValue("scaleBar", { own: false, client: 100, table })).toBe(120);
    expect(layoutValue("partyPosition", { own: false, client: "left", table })).toBe("right");
  });
  it("what the table does not set stays the default", () => {
    expect(layoutValue("scaleParty", { own: false, client: 100, table })).toBe(100);
    expect(layoutValue("scaleBar", { own: false, client: 100, table: {} })).toBe(100);
  });
  it("a client with one layout setting of its own keeps its whole layout, the GM's table moves nothing", () => {
    expect(ownsLayout(["scaleParty"])).toBe(true);
    expect(layoutValue("scaleBar", { own: true, client: 100, table })).toBe(100);
    expect(layoutValue("partyPosition", { own: true, client: "left", table })).toBe("left");
  });
  it("other settings never come from the table", () => {
    expect(layoutValue("portraitImage", { own: false, client: "actor", table: { portraitImage: "token" } })).toBe("actor");
  });
});

describe("table layout: « Réinitialiser » then « Enregistrer » follows the table again", () => {
  it("a layout equal to the table's (missing values = defaults) matches it", () => {
    expect(matchesTable({ ...defaults, ...table }, table, defaults)).toBe(true);
    expect(matchesTable(defaults, {}, defaults)).toBe(true);
  });
  it("one value apart: no match", () => {
    expect(matchesTable({ ...defaults, ...table, scaleBar: 125 }, table, defaults)).toBe(false);
    expect(matchesTable({ ...defaults, ...table, layoutPositions: {} }, table, defaults)).toBe(false);
  });
});

describe("table layout: a follower's setting written outside the layout mode", () => {
  const table = { scaleBar: 120, fadeFrieze: "70", layoutPositions: { bar: { x: 0.5, y: 0.8 } }, partyPosition: "right" };
  it("one real change: every other key the table sets is copied, the client has its own layout", () => {
    expect(settleFollower({ written: { fadeParty: "60" }, defaults, table })).toEqual({ following: false, remove: [],
      write: [["scaleBar", 120], ["fadeFrieze", "70"], ["layoutPositions", { bar: { x: 0.5, y: 0.8 } }], ["partyPosition", "right"]] });
  });
  it("the settings window submitted untouched (every field at its default): removed again, still following", () => {
    const untouched = { scaleBar: 100, fadeBar: "inherit", scaleParty: 100, fadeParty: "inherit", scaleFrieze: 100, fadeFrieze: "inherit", partyPosition: "left" };
    expect(settleFollower({ written: untouched, defaults, table })).toEqual({ following: true, remove: Object.keys(untouched), write: [] });
  });
  it("the same window with one field changed: that field kept, the untouched ones replaced by the table's values", () => {
    const r = settleFollower({ written: { scaleBar: 100, scaleParty: 90, fadeFrieze: "inherit" }, defaults, table });
    expect(r.following).toBe(false);
    expect(r.write).toEqual([["scaleBar", 120], ["fadeFrieze", "70"], ["layoutPositions", { bar: { x: 0.5, y: 0.8 } }], ["partyPosition", "right"]]);
  });
  it("the Party set to « hidden »: its side is the client's, sizes, opacities and positions copied", () => {
    const r = settleFollower({ written: { partyPosition: "hidden" }, defaults, table });
    expect(r.write.map(([k]) => k)).toEqual(["scaleBar", "fadeFrieze", "layoutPositions"]);
  });
  it("the table's layout empty: nothing copied", () => {
    expect(settleFollower({ written: { fadeParty: "60" }, defaults, table: {} })).toEqual({ following: false, remove: [], write: [] });
  });
});
