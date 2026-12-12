/**
 * Layout step A3a: the « Disposition de l'interface » draft (core/layout-mode.mjs).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { LAYOUT_KEYS, SCALE_RANGE, clampScale, draftFrom, layoutChanges, stepFade, stepScale } from "../module/scripts/core/layout-mode.mjs";
import { FADE_INHERIT } from "../module/scripts/core/scale.mjs";

const today = { scaleBar: 75, scaleParty: 100, scaleFrieze: 140, fadeBar: "inherit", fadeParty: "40", fadeFrieze: "inherit" };

describe("layout mode: the draft", () => {
  it("starts from the current settings, and saves nothing when nothing changed (cancel or save untouched)", () => {
    const draft = draftFrom(today);
    expect(draft).toEqual(today);
    expect(layoutChanges(draftFrom(today), draft)).toEqual([]);
  });
  it("saves only the keys that changed, with their new value", () => {
    const initial = draftFrom(today);
    const draft = { ...initial, scaleBar: stepScale(initial.scaleBar, 1), fadeFrieze: stepFade(initial.fadeFrieze, -1, 50) };
    expect(layoutChanges(initial, draft)).toEqual([["scaleBar", 80], ["fadeFrieze", "45"]]);
  });
  it("a value changed then put back is not written", () => {
    const initial = draftFrom(today);
    const draft = { ...initial, scaleParty: stepScale(stepScale(100, 1), -1), fadeParty: stepFade(stepFade("40", 1, 50), -1, 50) };
    expect(layoutChanges(initial, draft)).toEqual([]);
  });
  it("edits exactly the six size and opacity settings", () => {
    expect([...LAYOUT_KEYS].sort()).toEqual(["fadeBar", "fadeFrieze", "fadeParty", "scaleBar", "scaleFrieze", "scaleParty"]);
  });
  it("replaces unreadable values by today's defaults", () => {
    expect(draftFrom({ scaleBar: "x", fadeBar: "7" })).toMatchObject({ scaleBar: 100, fadeBar: FADE_INHERIT });
  });
});

describe("layout mode: clamps", () => {
  it("size stays in the settings' range, on its step", () => {
    expect(stepScale(150, 1)).toBe(150);
    expect(stepScale(50, -1)).toBe(50);
    expect(clampScale(77)).toBe(75);
    expect(clampScale(300)).toBe(150);
  });
  it("the size range is the one of the scale settings", () => {
    const src = readFileSync(new URL("../module/scripts/settings.mjs", import.meta.url), "utf8");
    expect(src).toContain(`range: { min: ${SCALE_RANGE.min}, max: ${SCALE_RANGE.max}, step: ${SCALE_RANGE.step} }`);
  });
  it("opacity starts from the general value when inherited, and stays between 10 and 100", () => {
    expect(stepFade(FADE_INHERIT, -1, 50)).toBe("45");
    expect(stepFade(FADE_INHERIT, 1, 100)).toBe("100");
    expect(stepFade("10", -1, 50)).toBe("10");
    expect(stepFade("95", 1, 50)).toBe("100");
  });
});
