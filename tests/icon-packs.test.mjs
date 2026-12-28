/**
 * #49 (step B4): personal packs, the pack in force, a pack in a file (core/icon-packs.mjs).
 */
import { describe, it, expect } from "vitest";
import { PACKS_MAX, exportPack, freeName, importPack, normalizePacks, packInForce } from "../module/scripts/core/icon-packs.mjs";
import { PACK_FORMAT, PACK_VERSION } from "../module/scripts/core/icon-pack.mjs";

const table = { actions: { dash: "t/dash.png", dodge: "t/dodge.png" }, cursors: { melee: { image: "t/melee.png", x: 2, y: 3 } } };
const mine = { active: "Mine", packs: [{ name: "Mine", actions: { dash: "m/dash.png" }, cursors: {} }, { name: "Other", actions: {}, cursors: {} }] };

describe("icon packs: the pack in force", () => {
  it("is the user's active pack, whole: the table's other entries do not show through (per pack)", () => {
    const pack = packInForce(mine, table);
    expect(pack.actions).toEqual({ dash: "m/dash.png" });
    expect(pack.cursors).toEqual({});
  });
  it("is the table's when the user chose « the table's », or an active name that no longer exists", () => {
    expect(packInForce({ ...mine, active: "" }, table).actions).toEqual(table.actions);
    expect(packInForce({ ...mine, active: "Gone" }, table).cursors.melee).toEqual({ image: "t/melee.png", x: 2, y: 3 });
  });
  it("is empty (the Core's icons) with no pack at all", () => {
    expect(packInForce(undefined, undefined)).toMatchObject({ actions: {}, cursors: {} });
  });
});

describe("icon packs: this browser's packs read safely", () => {
  it("keeps named packs only, names unique, text only and capped, at most PACKS_MAX", () => {
    const many = Array.from({ length: PACKS_MAX + 5 }, (_, i) => ({ name: `P${i}`, actions: {} }));
    const read = normalizePacks({ active: "P1", packs: [{ name: "" }, { name: "P1" }, { name: "P1", actions: { dash: "x/y.png" } }, ...many, "junk", null] });
    expect(read.packs.length).toBe(PACKS_MAX);
    expect(read.packs.filter(p => p.name === "P1")).toHaveLength(1);
    expect(read.active).toBe("P1");
    expect(normalizePacks({ packs: [{ name: `<img src=x onerror=alert(1)>\u0000${"a".repeat(80)}` }] }).packs[0].name).toHaveLength(60);
  });
  it("reads a corrupted setting as no pack", () => {
    for ( const raw of [null, "x", 3, [], { packs: "x" }, { packs: [1, 2] }] ) expect(normalizePacks(raw)).toEqual({ active: "", packs: [] });
  });
  it("gives a free name", () => {
    expect(freeName([{ name: "My pack" }, { name: "My pack (2)" }], "My pack")).toBe("My pack (3)");
  });
});

describe("icon packs: a pack in a file", () => {
  it("export holds the format, the version, the name and the entries, nothing else", () => {
    const data = exportPack({ ...table, user: "Alice", world: "w1", format: "x" }, "  Nice\u0007 ");
    expect(Object.keys(data).sort()).toEqual(["actions", "cursors", "format", "name", "version"]);
    expect(data).toMatchObject({ format: PACK_FORMAT, version: PACK_VERSION, name: "Nice" });
  });
  it("round-trips: export then import gives the same pack and name, nothing rejected", () => {
    const read = importPack(JSON.parse(JSON.stringify(exportPack(table, "Round"))));
    expect(read).toEqual({ name: "Round", pack: expect.objectContaining({ actions: table.actions, cursors: table.cursors }), rejected: [] });
  });
  it("refuses another format or an unknown version", () => {
    for ( const bad of [null, [], "x", { version: 1 }, { format: "darsh-dnd-ui-layout", version: 1 }] ) expect(() => importPack(bad)).toThrow("format");
    for ( const v of [2, 0, "1", 1.5, undefined] ) expect(() => importPack({ format: PACK_FORMAT, version: v })).toThrow("version");
  });
  it("drops and lists unknown keys, hostile paths and hotspots kept in bounds; the name is text only", () => {
    const read = importPack({ format: PACK_FORMAT, version: 1, name: { toString: () => "x" }, extra: 1,
      actions: { dash: "javascript:alert(1)", dodge: "../../etc/a.png", fly: "a.png", hide: "ok/hide.webp" },
      cursors: { melee: { image: "c.png", x: 9999, y: -4 }, spell: { image: "url(x).png" }, nope: { image: "a.png" } } });
    expect(read.name).toBe("");
    expect(read.pack.actions).toEqual({ hide: "ok/hide.webp" });
    expect(read.pack.cursors).toEqual({ melee: { image: "c.png", x: 127, y: 0 } });
    expect(read.rejected.sort()).toEqual(["actions.dash", "actions.dodge", "actions.fly", "cursors.nope", "cursors.spell", "extra"]);
  });
});
