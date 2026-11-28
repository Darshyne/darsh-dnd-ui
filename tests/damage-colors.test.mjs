import { describe, it, expect } from "vitest";
import { DEFAULT_DAMAGE_COLORS, damageColor, storedColors, textOn } from "../module/scripts/core/damage-colors.mjs";

describe("damage-type colors", () => {
  it("la table d'abord, puis la palette, puis dnd5e, puis gris", () => {
    expect(damageColor("fire", { fire: "#123456" })).toBe("#123456");
    expect(damageColor("fire", { fire: "rouge" })).toBe(DEFAULT_DAMAGE_COLORS.fire);
    expect(damageColor("ectoplasm", {}, "#AABBCC")).toBe("#aabbcc");
    expect(damageColor("ectoplasm")).toBe("#777777");
  });

  it("un texte lisible sur le fond", () => {
    expect(textOn("#ffd700")).toBe("#1b1b1b");
    expect(textOn("#3f6f55")).toBe("#ffffff");
  });

  it("stores only values that differ from the palette", () => {
    expect(storedColors({ fire: DEFAULT_DAMAGE_COLORS.fire, cold: "#000000", ectoplasm: "#AABBCC" }, { ectoplasm: "#aabbcc" }))
      .toEqual({ cold: "#000000" });
  });
});
