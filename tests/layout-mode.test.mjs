/**
 * Layout step A3a: the « Disposition de l'interface » draft (core/layout-mode.mjs).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { LAYOUT_KEYS, SCALE_RANGE, clampScale, draftFrom, layoutChanges, scaleFromDrag, stepFade, stepScale } from "../module/scripts/core/layout-mode.mjs";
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

describe("layout mode: resize handle (A3b)", () => {
  it("grows the setting in the proportion of the displayed size, on both sides of a centred component", () => {
    expect(scaleFromDrag(100, 400, 20)).toBe(110);     // 400 → 440 px: +10 %
    expect(scaleFromDrag(100, 400, -20)).toBe(90);
    expect(scaleFromDrag(100, 400, 10, 1)).toBe(105);  // one side only
  });
  it("cancels the window factor: the same drag on a component shown at 1.5× moves the setting the same way", () => {
    // Setting 80 shown at 1.5 (Adapter à la fenêtre): 480 px wide; +48 px on each side is +20 % of what is shown → 96 → 95.
    expect(scaleFromDrag(80, 480, 48)).toBe(95);
    expect(scaleFromDrag(80, 320, 32)).toBe(95);        // same setting shown at 1: same result
  });
  it("uses the same steps and bounds as − / +", () => {
    expect(scaleFromDrag(100, 400, 3)).toBe(100);       // +1.5 %: below half a step
    expect(scaleFromDrag(140, 400, 400)).toBe(150);
    expect(scaleFromDrag(60, 400, -190)).toBe(50);
    expect(scaleFromDrag(100, 400, 2000)).toBe(stepScale(150, 1));
  });
  it("keeps the starting size when the component has no size or the distance is unreadable", () => {
    expect(scaleFromDrag(85, 0, 50)).toBe(85);
    expect(scaleFromDrag(85, 400, Number.NaN)).toBe(85);
  });
});
