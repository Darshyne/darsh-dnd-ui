/** The board's cursor list: the Core's kinds, then Loot & Trade's when that module is active and publishes them. */
import { afterEach, describe, it, expect } from "vitest";
import { boardCursorKinds } from "../module/scripts/adapter/cursors.mjs";

const world = loot => {
  const core = { active: true, api: { active: true, ui: { cursorKinds: () => [{ kind: "move", variable: "--m", image: "m.svg" }] } } };
  globalThis.game = { modules: new Map([["dnd5e-combat", core], ...(loot ? [["darsh-loot", loot]] : [])]) };
  return boardCursorKinds().map(k => k.kind);
};
const api = { cursorKinds: () => [{ kind: "loot", variable: "--l", image: "l.svg" }] };
afterEach(() => { delete globalThis.game; });

describe("board cursors", () => {
  it("the Core's, then Loot & Trade's", () => expect(world({ active: true, api })).toEqual(["move", "loot"]));
  it("the Core's alone without that module, switched off, older, or not ready", () => {
    for ( const loot of [null, { active: false, api }, { active: true, api: {} }, { active: true }] ) expect(world(loot)).toEqual(["move"]);
  });
});
