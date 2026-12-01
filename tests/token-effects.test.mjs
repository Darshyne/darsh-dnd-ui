import { describe, expect, it } from "vitest";
import { activeTokenEffects } from "../module/scripts/apps/token-effects.mjs";

describe("liste des états et effets du token", () => {
  it("inclut les états sans durée et les effets temporaires sans icône", () => {
    const prone = { active: true, statuses: new Set(["prone"]) };
    const timed = { active: true, isTemporary: true };
    const concentration = { active: true };
    const passive = { active: true };
    const expired = { active: false, isTemporary: true };
    const actor = { allApplicableEffects: () => [prone, timed, concentration, passive, expired],
      concentration: { effects: new Set([concentration]) } };
    expect(activeTokenEffects(actor)).toEqual([prone, timed, concentration]);
  });
});
