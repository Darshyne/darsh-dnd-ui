import { describe, it, expect } from "vitest";
import { PACK_FORMAT, PACK_ACTIONS, cleanPath, normalizePack, cursorPlan } from "../module/scripts/core/icon-pack.mjs";

const KINDS = [{ kind: "move", variable: "--dnd5e-combat-cursor-move" }, { kind: "melee", variable: "--dnd5e-combat-cursor-melee" },
  { kind: "outOfRange", variable: "--dnd5e-combat-cursor-out-of-range" }];
const route = p => `/${p}`;

describe("icon and pointer pack (#49, B2)", () => {
  it("an empty pack changes nothing: no icon, every cursor variable removed", () => {
    for ( const raw of [undefined, null, {}, [], "pack", { actions: {}, cursors: {} }] ) {
      const pack = normalizePack(raw);
      expect(pack).toEqual({ format: PACK_FORMAT, version: 1, actions: {}, cursors: {} });
      expect(cursorPlan(pack, KINDS, route)).toEqual(KINDS.map(k => [k.variable, null]));
    }
  });

  it("a basic action's image, by the Core's key; unknown keys dropped", () => {
    const pack = normalizePack({ actions: { dash: "icons/svg/wing.svg", fly: "icons/svg/x.svg" }, extra: 1 });
    expect(pack.actions).toEqual({ dash: "icons/svg/wing.svg" });
    expect(PACK_ACTIONS).toHaveLength(10);
  });

  it("a cursor variable's value: the routed image and its hotspot; the kinds without entry removed", () => {
    const pack = normalizePack({ cursors: { melee: { image: "Visuels/Curseurs/épée.png", x: 3.4, y: "5" } } });
    expect(cursorPlan(pack, KINDS, p => `/prefix/${p}`)).toEqual([
      ["--dnd5e-combat-cursor-move", null],
      ["--dnd5e-combat-cursor-melee", 'url("/prefix/Visuels/Curseurs/épée.png") 3 5'],
      ["--dnd5e-combat-cursor-out-of-range", null]
    ]);
  });

  it("hostile or broken paths refused", () => {
    for ( const bad of ["javascript:alert(1).png", "data:image/png;base64,AAAA.png", 'a").png', "a(b).png", "../secret.png",
      "/icons/a.png", "icons//a.png", "icons/./a.png", "https://x.org/a.png", "a\\b.png", "icons/a.txt", "", 5, null, "a".repeat(260) + ".png",
      "icons/a.png\"); background: red; x(\".png"] ) {
      expect(cleanPath(bad)).toBeNull();
    }
    expect(cleanPath(" modules/my-pack/icons/dash 2.webp ")).toBe("modules/my-pack/icons/dash 2.webp");
  });

  it("hotspots clamped to whole numbers 0–127", () => {
    const pack = normalizePack({ cursors: { move: { image: "a.svg", x: -4, y: 900 }, melee: { image: "b.svg", x: "nope", y: Infinity } } });
    expect(pack.cursors).toEqual({ move: { image: "a.svg", x: 0, y: 127 }, melee: { image: "b.svg", x: 0, y: 0 } });
  });

  it("another format, a newer version, an inherited value, a foreign variable: nothing taken", () => {
    expect(normalizePack({ format: "other", actions: { dash: "a.svg" } }).actions).toEqual({});
    expect(normalizePack({ version: 2, actions: { dash: "a.svg" } }).actions).toEqual({});
    expect(normalizePack({ actions: Object.create({ dash: "a.svg" }) }).actions).toEqual({});
    const pack = normalizePack({ cursors: { move: { image: "a.svg" } } });
    expect(cursorPlan(pack, [{ kind: "move", variable: "color" }, { kind: "move", variable: "--x; color: red" }], route)).toEqual([]);
    expect(cursorPlan(pack, KINDS.slice(0, 1), () => 'x") 0 0, auto')).toEqual([["--dnd5e-combat-cursor-move", null]]);
  });
});

describe("icon pack editor, pure part (#49, B3)", async () => {
  const { pathError, sizeVerdict, hotspotAt, withEntry } = await import("../module/scripts/core/icon-pack.mjs");

  it("the reason a path is refused", () => {
    expect(["", "a".repeat(260) + ".png", "https://x.org/a.png", "/icons/a.png", 'a".png', "icons/../a.png", "icons/a.txt"].map(pathError))
      .toEqual(["empty", "long", "scheme", "absolute", "chars", "segment", "extension"]);
    expect(pathError("icons/svg/sword.svg")).toBeNull();
  });

  it("a cursor image's size: unknown, refused above 128, large above 32", () => {
    expect([[0, 0], [129, 20], [20, 200], [64, 64], [32, 32], [128, 128]].map(([w, h]) => sizeVerdict(w, h)))
      .toEqual(["unknown", "tooBig", "tooBig", "large", "ok", "large"]);
  });

  it("a click on the enlarged preview gives a hotspot inside the image", () => {
    expect(hotspotAt(40, 100, { width: 128, height: 128 }, { width: 32, height: 32 })).toEqual({ x: 10, y: 25 });
    expect(hotspotAt(500, -3, { width: 128, height: 128 }, { width: 32, height: 32 })).toEqual({ x: 31, y: 0 });
  });

  it("the draft: an entry set, a refused one not kept, removed; « Par défaut » is the empty pack", () => {
    let draft = withEntry({}, "actions", "dash", "icons/a.svg");
    draft = withEntry(draft, "cursors", "melee", { image: "icons/b.svg", x: 4, y: 300 });
    expect(draft.actions).toEqual({ dash: "icons/a.svg" });
    expect(draft.cursors).toEqual({ melee: { image: "icons/b.svg", x: 4, y: 127 } });
    expect(withEntry(draft, "actions", "dodge", "javascript:x.png").actions).toEqual({ dash: "icons/a.svg" });
    expect(withEntry(draft, "actions", "dash", null).actions).toEqual({});
    expect(normalizePack({})).toEqual({ format: PACK_FORMAT, version: 1, actions: {}, cursors: {} });
  });
});
