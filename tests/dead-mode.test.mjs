import { describe, expect, it } from "vitest";
import { DEAD_MODES, deadModeOf } from "../module/scripts/core/dead-mode.mjs";

describe("deadModeOf (Strip: dead creatures)", () => {
  it("offers off, hide and remove", () => {
    expect(DEAD_MODES).toEqual(["off", "hide", "remove"]);
  });
  it("keeps a chosen mode", () => {
    expect(deadModeOf("hide")).toBe("hide");
    expect(deadModeOf("remove", false)).toBe("remove");
    expect(deadModeOf("remove", true)).toBe("remove");
  });
  it("reads the old checkbox as hide, never as remove", () => {
    expect(deadModeOf("off", true)).toBe("hide");
    expect(deadModeOf(undefined, true)).toBe("hide");
  });
  it("is off by default and for unknown values", () => {
    expect(deadModeOf("off", false)).toBe("off");
    expect(deadModeOf("skip", false)).toBe("off");
    expect(deadModeOf(undefined)).toBe("off");
  });
});
