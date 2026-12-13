/**
 * #49: addresses of The Forge's assets library, the one absolute address a pack keeps (core/icon-pack.mjs).
 */
import { describe, it, expect } from "vitest";
import { cleanPath, cursorPlan, normalizePack, pathError, servedPath } from "../module/scripts/core/icon-pack.mjs";
import { exportPack, importPack } from "../module/scripts/core/icon-packs.mjs";

const FORGE = "https://assets.forge-vtt.com/5f2a9c0e1b/cursors/sword%20gold.png";
const route = p => `/prefix/${p}`;

describe("Forge assets addresses (#49)", () => {
  it("keeps the address its file picker gives, served as is (no route prefix)", () => {
    expect(pathError(FORGE)).toBeNull();
    expect(cleanPath(`  ${FORGE} `)).toBe(FORGE);
    expect(servedPath(FORGE, route)).toBe(FORGE);
    expect(servedPath("icons/a.png", route)).toBe("/prefix/icons/a.png");
    expect(pathError("https://assets.forge-vtt.com/bazaar/core/icons/svg/sword.svg")).toBeNull();
  });
  it("refuses look-alikes and anything after the path", () => {
    const refused = {
      "https://assets.forge-vtt.com.evil.example/a/b.png": "scheme",
      "https://evil.example/assets.forge-vtt.com/a/b.png": "scheme",
      "http://assets.forge-vtt.com/a/b.png": "scheme",
      "https://assets.forge-vtt.com:443/a/b.png": "scheme",
      "https://user@assets.forge-vtt.com/a/b.png": "scheme",
      "https://assets.forge-vtt.com@evil.example/a/b.png": "scheme",
      "HTTPS://ASSETS.FORGE-VTT.COM/a/b.png": "scheme",
      "https://Assets.Forge-VTT.com/a/b.png": "scheme",
      "https://assets.forge-vtt.com/a/b.png?optimizer=disabled": "chars",
      "https://assets.forge-vtt.com/a/b.png#x": "chars",
      "https://assets.forge-vtt.com/a/b\".png": "chars",
      "https://assets.forge-vtt.com/a/b).png": "chars",
      "https://assets.forge-vtt.com/a/../b.png": "segment",
      "https://assets.forge-vtt.com//a/b.png": "absolute",
      "https://assets.forge-vtt.com/https://evil.example/b.png": "scheme",
      "https://assets.forge-vtt.com/a/b.txt": "extension"
    };
    for ( const [path, reason] of Object.entries(refused) ) expect([path, pathError(path)]).toEqual([path, reason]);
  });
  it("builds the cursor value with that address only, and keeps it through export and import", () => {
    const pack = normalizePack({ actions: { dash: FORGE }, cursors: { melee: { image: FORGE, x: 3, y: 4 } } });
    const kinds = [{ kind: "melee", variable: "--dnd5e-combat-cursor-melee" }];
    expect(cursorPlan(pack, kinds, route)).toEqual([["--dnd5e-combat-cursor-melee", `url("${FORGE}") 3 4`]]);
    expect(cursorPlan(pack, kinds, () => "https://evil.example/a.png")[0][1]).toBe(`url("${FORGE}") 3 4`);
    const local = normalizePack({ cursors: { melee: { image: "icons/a.png", x: 0, y: 0 } } });
    expect(cursorPlan(local, kinds, () => "https://evil.example/a.png")[0][1]).toBeNull();
    const read = importPack(JSON.parse(JSON.stringify(exportPack(pack, "Forge"))));
    expect(read.rejected).toEqual([]);
    expect(read.pack.actions.dash).toBe(FORGE);
    expect(read.pack.cursors.melee.image).toBe(FORGE);
  });
});
