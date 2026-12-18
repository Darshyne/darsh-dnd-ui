/**
 * Layout step A2: a resting opacity per component (core/scale.mjs), and the CSS that reads it.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { FADE_CHOICES, FADE_INHERIT, FADE_PARTS, componentFade, fadeOpacity } from "../module/scripts/core/scale.mjs";
import { TABS } from "../module/scripts/core/settings-tabs.mjs";

describe("fade per component: values", () => {
  it("follows the general setting when untouched or unreadable", () => {
    for ( const v of [undefined, null, "", FADE_INHERIT, "abc"] ) expect(componentFade(v)).toBeNull();
  });
  it("turns its own percentage into an opacity, clamped like the general setting", () => {
    expect(componentFade("40")).toBe(0.4);
    expect(componentFade(100)).toBe(1);
    expect(componentFade("5")).toBe(fadeOpacity(5));
    expect(componentFade("5")).toBe(0.1);
  });
  it("offers inherit first (the default), then 10 to 100 by 5", () => {
    expect(FADE_CHOICES[0]).toBe(FADE_INHERIT);
    expect(FADE_CHOICES.slice(1)).toEqual(["10", "15", "20", "25", "30", "35", "40", "45", "50", "55", "60", "65", "70", "75", "80", "85", "90", "95", "100"]);
  });
});

describe("fade per component: wiring", () => {
  const css = readFileSync(new URL("../module/styles/darsh-dnd-ui.css", import.meta.url), "utf8");
  const parts = { "--ddu-fade-opacity-bar": "ddu-bar", "--ddu-fade-opacity-party": "ddu-party", "--ddu-fade-opacity-frieze": "ddu-frieze" };

  it("each component reads its own variable, falling back to the general one", () => {
    for ( const { variable } of FADE_PARTS ) {
      expect(css).toContain(`.${parts[variable]} { opacity: var(${variable}, var(--ddu-fade-opacity)); }`);
    }
  });
  it("the three settings sit right after the general one, in the appearance tab", () => {
    const keys = TABS.find(t => t.id === "appearance").keys;
    const at = keys.indexOf("fadeOpacity");
    expect(keys.slice(at, at + 4)).toEqual(["fadeOpacity", ...FADE_PARTS.map(p => p.key)]);
  });
});
