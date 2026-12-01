import { describe, it, expect } from "vitest";
import { restoreShortTooltips } from "../module/scripts/core/short-tooltips.mjs";

/** Combat UI §80: releasing Alt puts the short tooltip back on every slot visited, not only the hovered one. */
describe("Bar slots: short tooltip back after Alt", () => {
  const slot = (full = true) => ({ shortTooltip: "<b>short</b>", tooltipHtml: full ? "<b>full</b>" : "<b>short</b>" });

  it("restores every slot that holds the full tooltip", () => {
    const slots = [slot(), slot(), slot()];
    const changed = restoreShortTooltips(slots);
    expect(changed).toHaveLength(3);
    for ( const s of slots ) expect(s.tooltipHtml).toBe("<b>short</b>");
  });

  it("leaves alone a slot already short or never hovered with Alt", () => {
    const short = slot(false);
    const never = { tooltipHtml: "<b>never</b>" };
    expect(restoreShortTooltips([short, never])).toEqual([]);
    expect(never.tooltipHtml).toBe("<b>never</b>");
  });

  it("rewrites the saved tooltip of a slot muted by an open drawer", () => {
    const muted = { shortTooltip: "S", dduMuted: JSON.stringify({ tooltipHtml: "F", tooltipDirection: "UP" }) };
    expect(restoreShortTooltips([muted])).toEqual([muted]);
    expect(JSON.parse(muted.dduMuted)).toEqual({ tooltipHtml: "S", tooltipDirection: "UP" });
    expect(muted.tooltipHtml).toBeUndefined();
  });

  it("survives a damaged muted record", () => {
    const bad = { shortTooltip: "S", dduMuted: "{oops" };
    expect(restoreShortTooltips([bad, null])).toEqual([]);
  });
});
