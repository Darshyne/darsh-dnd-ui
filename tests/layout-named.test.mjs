/**
 * Layout step A7b (#47): named layouts (core/layout-named.mjs).
 */
import { describe, it, expect } from "vitest";
import { NAMED_MAX, deleteNamed, normalizeNamed, renameNamed, storeNamed } from "../module/scripts/core/layout-named.mjs";

const layout = { scaleBar: 80, fadeParty: "40", layoutPositions: { bar: { x: 0.5, y: 0.8 } }, partyPosition: "left" };

describe("named layouts", () => {
  it("stores a layout under a name, holding only what a layout holds", () => {
    const { list, replaced } = storeNamed([], "Combat", { ...layout, theme: "dark", user: "Alice" });
    expect(replaced).toBe(false);
    expect(list).toEqual([{ name: "Combat", layout: expect.not.objectContaining({ theme: expect.anything() }) }]);
    expect(list[0].layout.scaleBar).toBe(80);
    expect(Object.keys(list[0].layout)).not.toContain("user");
  });
  it("replaces an entry of the same name in place", () => {
    const first = storeNamed([], "A", layout).list;
    const both = storeNamed(first, "B", layout).list;
    const again = storeNamed(both, "A", { scaleBar: 120 });
    expect(again.replaced).toBe(true);
    expect(again.list.map(e => e.name)).toEqual(["A", "B"]);
    expect(again.list[0].layout.scaleBar).toBe(120);
  });
  it("renames, refusing an empty or taken name", () => {
    const list = storeNamed(storeNamed([], "A", layout).list, "B", layout).list;
    expect(renameNamed(list, "A", "  Exploration ").map(e => e.name)).toEqual(["Exploration", "B"]);
    expect(() => renameNamed(list, "A", "B")).toThrow("name");
    expect(() => renameNamed(list, "A", "  ")).toThrow("name");
    expect(renameNamed(list, "A", "A").map(e => e.name)).toEqual(["A", "B"]);
  });
  it("deletes one entry", () => {
    const list = storeNamed(storeNamed([], "A", layout).list, "B", layout).list;
    expect(deleteNamed(list, "A").map(e => e.name)).toEqual(["B"]);
    expect(deleteNamed(list, "Z").map(e => e.name)).toEqual(["A", "B"]);
  });
  it("keeps at most NAMED_MAX: a new name is refused when full, a replacement is not", () => {
    let list = [];
    for ( let i = 0; i < NAMED_MAX; i++ ) list = storeNamed(list, `L${i}`, layout).list;
    expect(() => storeNamed(list, "One more", layout)).toThrow("full");
    expect(storeNamed(list, "L3", layout).replaced).toBe(true);
    expect(() => storeNamed(list, "", layout)).toThrow("name");
  });
  it("makes a hostile name plain text, capped", () => {
    const { list } = storeNamed([], `<img src=x onerror=alert(1)>\u0000\u001b${"x".repeat(90)}`, layout);
    expect(list[0].name).toHaveLength(60);
    expect(list[0].name).not.toMatch(/[\u0000-\u001f]/);
  });
  it("reads a corrupted stored list back safely", () => {
    for ( const raw of [null, "x", 5, {}, [null, 3, "a", { name: "" }, { layout }]] ) expect(normalizeNamed(raw)).toEqual([]);
    const read = normalizeNamed([{ name: "A", layout: { scaleBar: 9999, fadeBar: "nope", __proto__: { scaleParty: 70 } } }, { name: "A" }]);
    expect(read).toHaveLength(1);
    expect(read[0].layout.scaleBar).toBe(150);
    expect(read[0].layout).not.toHaveProperty("fadeBar");
    expect(read[0].layout).not.toHaveProperty("scaleParty");
  });
});
