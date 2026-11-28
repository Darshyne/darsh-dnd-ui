import { describe, expect, it } from "vitest";
import { deadModeOf, skipsTurn } from "../module/scripts/core/dead-mode.mjs";

describe("dead combatants mode", () => {
  it("keeps the 0.39 checkbox as removal until a mode is chosen", () => {
    expect(deadModeOf("off", true)).toBe("remove");
    expect(deadModeOf("skip", true)).toBe("skip");
    expect(deadModeOf("off", false)).toBe("off");
    expect(deadModeOf("bogus", false)).toBe("off");
  });
  it("skips only a dead combatant's turn when someone is left to play", () => {
    expect(skipsTurn("skip", { dead: true, anyAlive: true })).toBe(true);
    expect(skipsTurn("skip", { dead: true, anyAlive: false })).toBe(false);
    expect(skipsTurn("skip", { dead: false, anyAlive: true })).toBe(false);
    expect(skipsTurn("remove", { dead: true, anyAlive: true })).toBe(false);
  });
});
