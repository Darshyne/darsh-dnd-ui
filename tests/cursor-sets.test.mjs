/**
 * The built-in cursor sets (core/cursor-sets.mjs): complete, their files present and small enough, the set in force, the pack on top.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CURSOR_SETS, DEFAULT_CURSOR_SET, cleanSet, cursorsOver, setInForce } from "../module/scripts/core/cursor-sets.mjs";
import { PACK_CURSORS, cursorPlan, normalizePack, sizeVerdict } from "../module/scripts/core/icon-pack.mjs";

const drawn = Object.entries(CURSOR_SETS).filter(([id]) => id !== "alpha");

describe("cursor sets: what they hold", () => {
  it.each(drawn)("%s has every kind but the four not drawn yet, as entries a pack would keep", (id, set) => {
    expect(PACK_CURSORS.filter(kind => !set[kind])).toEqual(["locked", "use", "steal", "shop"]);
    expect(Object.keys(set).filter(kind => !PACK_CURSORS.includes(kind))).toEqual([]);
    expect(normalizePack({ cursors: set }).cursors).toEqual(set);
  });
  it.each(drawn)("%s: each image is a PNG a browser accepts, its hotspot inside", (id, set) => {
    for ( const { image, x, y } of Object.values(set) ) {
      const png = readFileSync(new URL(`../${image.replace("modules/darsh-dnd-ui", "module")}`, import.meta.url));
      const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
      expect(sizeVerdict(width, height), image).not.toBe("tooBig");
      expect(x < width && y < height, image).toBe(true);
    }
  });
  it("the original set changes nothing", () => {
    expect(CURSOR_SETS.alpha).toEqual({});
  });
});

describe("cursor sets: the one in force", () => {
  it("is this browser's, else the table's, else the default", () => {
    expect(setInForce("bone", "alpha")).toBe("bone");
    expect(setInForce("", "alpha")).toBe("alpha");
    expect(setInForce(undefined, undefined)).toBe(DEFAULT_CURSOR_SET);
  });
  it("an unknown value counts as not chosen", () => {
    for ( const junk of ["silver", "constructor", "__proto__", 3, null, {}] ) expect(cleanSet(junk)).toBe("");
    expect(setInForce("silver", "bone")).toBe("bone");
  });
});

describe("cursor sets: under the pack", () => {
  const kinds = PACK_CURSORS.map(kind => ({ kind, variable: `--c-${kind.toLowerCase()}` }));
  const plan = (set, pack) => Object.fromEntries(cursorPlan({ cursors: cursorsOver(set, pack) }, kinds, p => `/${p}`));
  it("a cursor of the pack wins, the others are the set's", () => {
    const values = plan("bone", normalizePack({ cursors: { melee: { image: "my/axe.png", x: 4, y: 5 } } }));
    expect(values["--c-melee"]).toBe('url("/my/axe.png") 4 5');
    expect(values["--c-spell"]).toBe('url("/modules/darsh-dnd-ui/assets/cursors/bone/spell.png") 9 10');
  });
  it("the original set with an empty pack removes every variable", () => {
    expect(Object.values(plan("alpha", normalizePack({}))).every(v => v === null)).toBe(true);
  });
});
