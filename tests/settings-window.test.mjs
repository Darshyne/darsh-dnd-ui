import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { TABS } from "../module/scripts/core/settings-tabs.mjs";
import { registerFriezeSettings, registerCanvasSettings } from "../module/scripts/settings.mjs";

/** Les réglages visibles déclarés (config: true), relevés dans le code : `name: "DDU.Settings.<clé>.Name"` ou `DDU.Settings.${key}`. */
function visibleKeys() {
  const src = readFileSync(new URL("../module/scripts/settings.mjs", import.meta.url), "utf8");
  const shared = readFileSync(new URL("../module/scripts/shared.mjs", import.meta.url), "utf8");
  const scale = JSON.parse(shared.match(/SCALE_KEYS = Object\.freeze\((\[[^\]]*\])\)/)[1]);
  const direct = [...src.matchAll(/register\(MODULE_ID, "(\w+)", \{[^}]*?config: true/gs)].map(m => m[1]);
  const helpers = [...src.matchAll(/^\s*(?:client|world|reg)\("(\w+)"/gm)].map(m => m[1]);
  return [...new Set([...direct, ...scale, ...helpers])];
}

describe("fenêtre de réglages", () => {
  it("chaque réglage visible est rangé une fois, et rien d'autre", () => {
    const placed = TABS.flatMap(t => t.keys);
    expect(new Set(placed).size).toBe(placed.length);
    expect([...placed].sort()).toEqual(visibleKeys().sort());
  });
  it("every tool has an id, every one open to all (#49 B4: each user keeps icon packs of their own)", () => {
    const tools = TABS.flatMap(t => t.tools ?? []);
    expect(tools.map(t => t.id)).toEqual(["theme", "layout", "iconPack"]);
    expect(tools.filter(t => t.everyone).map(t => t.id)).toEqual(["theme", "layout", "iconPack"]);
  });
  it("leaves the follow camera off by default (kept for the Cinematic level, owner's order of 2026-12-13)", () => {
    const previousGame = globalThis.game;
    const registered = [];
    globalThis.game = { settings: { register: (...args) => registered.push(args) } };
    try {
      registerCanvasSettings(() => {});
      const setting = registered.find(([, key]) => key === "cameraFollow");
      expect(setting?.[2]).toMatchObject({ scope: "client", default: false });
    } finally {
      if ( previousGame === undefined ) delete globalThis.game;
      else globalThis.game = previousGame;
    }
  });
  it("shows death saves to everyone by default", () => {
    const previousGame = globalThis.game;
    const registered = [];
    globalThis.game = { settings: { register: (...args) => registered.push(args) } };
    try {
      registerFriezeSettings(() => {});
      const setting = registered.find(([, key]) => key === "friezeDeathSavesPublic");
      expect(setting?.[2]).toMatchObject({ scope: "world", default: true });
    } finally {
      if ( previousGame === undefined ) delete globalThis.game;
      else globalThis.game = previousGame;
    }
  });
});
