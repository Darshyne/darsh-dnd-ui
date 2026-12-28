/**
 * Layout step A1: calendars hidden while a combat is started (core/calendars.mjs).
 */
import { describe, it, expect } from "vitest";
import { CALENDAR_IDS, HIDE_CALENDARS_CLASS, IN_COMBAT_CLASS, calendarsCss, inCombat } from "../module/scripts/core/calendars.mjs";
import { TABS } from "../module/scripts/core/settings-tabs.mjs";

describe("calendars: in combat means a started viewed combat", () => {
  it("no combat, or a combat not started yet, is not in combat", () => {
    expect(inCombat(null)).toBe(false);
    expect(inCombat(undefined)).toBe(false);
    expect(inCombat({ started: false })).toBe(false);
  });
  it("a started combat is in combat", () => {
    expect(inCombat({ started: true })).toBe(true);
  });
});

describe("calendars: the hiding rule", () => {
  const css = calendarsCss();

  it("lists the three calendar modules' root ids, and leaves the windows opened on purpose alone", () => {
    expect(CALENDAR_IDS).toEqual(expect.arrayContaining(["calendar-hud", "calendaria-hud", "simple-timekeeping"]));
    expect(CALENDAR_IDS).not.toContain("calendaria-big-cal");
    expect(CALENDAR_IDS).not.toContain("calendaria-stopwatch");
  });
  it("hides every listed id, only while both classes are on body", () => {
    expect(css.startsWith(`body.${HIDE_CALENDARS_CLASS}.${IN_COMBAT_CLASS} :is(`)).toBe(true);
    for ( const id of CALENDAR_IDS ) expect(css).toContain(`#${id}`);
    expect(css).toContain("display: none !important");
    expect(css.match(/\{/g)).toHaveLength(1);
  });
  it("the setting is placed in the Appearance tab", () => {
    expect(TABS.find(t => t.id === "appearance").keys).toContain("calendarsHideInCombat");
  });
});
