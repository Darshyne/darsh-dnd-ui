/**
 * Issue #55: the Strip stays inside its own space and only its portraits scroll (core/strip-scroll.mjs, core/layout-position.mjs). Its width is laid out by
 * the browser: the bench scenario tools/scenarios/strip-width.mjs measures it.
 */
import { describe, it, expect } from "vitest";
import { scrollToShow, wheelScroll } from "../module/scripts/core/strip-scroll.mjs";
import { alongFrom, middleOf, stripStart } from "../module/scripts/core/layout-position.mjs";

describe("Strip: the active combatant brought into view", () => {
  const view = { size: 80, view: 400 };
  it("does not move when the cell is entirely in view, edges included", () => {
    expect(scrollToShow({ ...view, start: 0, scroll: 0 })).toBeNull();
    expect(scrollToShow({ ...view, start: 320, scroll: 0 })).toBeNull();
  });
  it("centres a cell cut or out of view, on either side", () => {
    expect(scrollToShow({ ...view, start: 321, scroll: 0 })).toBe(161);
    expect(scrollToShow({ ...view, start: 1000, scroll: 0 })).toBe(840);
    expect(scrollToShow({ ...view, start: 600, scroll: 900 })).toBe(440);
  });
  it("never asks for less than the start of the track", () => {
    expect(scrollToShow({ ...view, start: 0, scroll: 500 })).toBe(0);
  });
});

describe("Strip: the mouse wheel over the portraits", () => {
  it("turns an up / down wheel sideways, in pixels, lines or pages", () => {
    expect(wheelScroll({ deltaY: 100 }, 400)).toBe(100);
    expect(wheelScroll({ deltaY: -3, deltaMode: 1 }, 400)).toBe(-96);
    expect(wheelScroll({ deltaY: 1, deltaMode: 2 }, 400)).toBe(400);
  });
  it("leaves the zoom and a wheel already sideways to the browser", () => {
    expect(wheelScroll({ deltaY: 100, ctrlKey: true }, 400)).toBe(0);
    expect(wheelScroll({ deltaX: 50, deltaY: 10 }, 400)).toBe(0);
    expect(wheelScroll({}, 400)).toBe(0);
  });
});

describe("Strip: clear of the scene controls and the sidebar", () => {
  const zone = { start: 88, end: 1092 };
  it("grows from the middle of the free space, by as much on both sides", () => {
    expect(stripStart(0, 200, zone)).toBe(490);
    expect(stripStart(0, 864, zone)).toBe(158);
  });
  it("moved, grows from its own centre, until it meets an edge", () => {
    const centre = size => stripStart(0.5, size, zone) + (size / 2);
    expect(centre(100)).toBe(841);
    expect(centre(500)).toBe(841);
    expect(stripStart(0.5, 700, zone)).toBe(392);
    expect(stripStart(-1, 300, zone)).toBe(88);
  });
  it("is centred on a zone too small for it", () => {
    expect(stripStart(1, 1104, zone)).toBe(38);
  });
  it("gives back the place it was dropped at", () => {
    const along = alongFrom(841, middleOf(zone), zone);
    expect(along).toBe(0.5);
  });
});
