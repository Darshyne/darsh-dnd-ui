import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { TABS } from "../module/scripts/core/settings-tabs.mjs";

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
  it("chaque outil a un id et les éditeurs sont ouverts à tous", () => {
    const tools = TABS.flatMap(t => t.tools ?? []);
    expect(tools.map(t => t.id)).toEqual(["theme", "barConfig"]);
    expect(tools.every(tool => tool.everyone)).toBe(true);
  });
  it("la taille des cases est grisée tant que la taille automatique des cases est cochée", () => {
    const appearance = TABS.find(t => t.id === "appearance");
    expect(appearance.groups.flatMap(g => g.keys).sort()).toEqual([...appearance.keys].sort());
    const size = appearance.groups.find(g => g.id === "size");
    expect(size.sub.barCellSize).toEqual({ parent: "barCellAuto", off: [true] });
    expect(size.keys.indexOf("barCellAuto")).toBeLessThan(size.keys.indexOf("barCellSize"));
  });
});
