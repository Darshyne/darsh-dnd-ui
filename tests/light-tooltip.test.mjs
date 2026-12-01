import { afterEach, expect, it, vi } from "vitest";
import { fullTooltip, shortTooltip, updateLightTooltip } from "../module/scripts/apps/tooltip.mjs";

afterEach(() => vi.unstubAllGlobals());

it("updates the fuel in open and cached tooltips as the clock advances", async () => {
  const enrichHTML = vi.fn(async () => "<p>Light source</p>");
  vi.stubGlobal("foundry", {
    utils: { escapeHTML: value => value },
    applications: { ux: { TextEditor: { implementation: { enrichHTML } } } }
  });
  vi.stubGlobal("game", { i18n: { localize: key => key,
    format: (_key, { h, m, s }) => s === undefined ? ` ${h}:${m}` : ` ${s} s` } });
  const view = { ref: "Item.torch", name: "Torch", reasons: [], light: { lit: true, left: 3600 },
    item: { system: { description: { value: "Light source" } } } };
  const short = shortTooltip(view);
  expect(short).toContain("1:00");
  expect(await fullTooltip(view)).toContain("1:00");
  view.light = { lit: true, left: 1200 };
  expect(updateLightTooltip(short, view.light)).toContain("0:20");
  expect(await fullTooltip(view)).toContain("0:20");
  view.light.left = 60;
  expect(updateLightTooltip(short, view.light)).toContain("60 s");
  view.light.left = 19;
  expect(await fullTooltip(view)).toContain("19 s");
  view.light.left = 0.1;
  expect(await fullTooltip(view)).toContain("1 s");
  view.light.left = 0;
  expect(await fullTooltip(view)).toContain("DDU.Bar.Light.Empty");
  expect(await fullTooltip(view)).toContain("<p>Light source</p>");
  expect(enrichHTML).toHaveBeenCalledOnce();
});
