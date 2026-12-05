import { describe, it, expect, afterEach } from "vitest";
import { tabOf } from "../module/scripts/adapter/items.mjs";

/** Issue Core#327 : l'action « Fouiller les environs » de Loot & Trade ne paraît dans la Barre que quand Loot la propose. */
const searchItem = { type: "feat", flags: { "darsh-loot": { searchAction: true } }, getFlag: () => null,
  system: { activities: { contents: [], size: 0 } } };
const withLoot = api => { globalThis.game = { modules: { get: () => (api ? { active: true, api } : undefined) } }; };

describe("« Fouiller les environs » dans la Barre", () => {
  afterEach(() => { delete globalThis.game; });

  it("cachée quand Loot & Trade ne la propose pas (en combat, fusionnée) ou n'est pas actif", () => {
    withLoot({ searchAvailable: () => false });
    expect(tabOf(searchItem)).toBeNull();
    withLoot(null);
    expect(tabOf(searchItem)).toBeNull();
  });

  it("rangée avec les actions de base (« Chercher ») quand Loot & Trade la propose", () => {
    withLoot({ searchAvailable: () => true });
    expect(tabOf(searchItem)).toBe("common");
  });
});
