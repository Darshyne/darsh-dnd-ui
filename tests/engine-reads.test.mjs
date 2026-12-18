import { describe, it, expect, afterEach, vi } from "vitest";
import {
  basicActionOf, isBasicAction, isRevertForm, isEngineObject, summonedByOf, ENGINE_FLAGS, engineFlagChanges, engineUsage,
  ritualOf, potionOf, settingsWindowRegistrar, cursorKindsOf
} from "../module/scripts/adapter/engine.mjs";

/**
 * The engine reads of adapter/engine.mjs (wave D, 2026-12-08): every other file reaches the engine through them, so they must keep the
 * semantics of the direct reads they replaced — flags read as is, direct API calls made even while the engine is asleep, the potion
 * read swallowing errors.
 */

/** A document carrying `flags["dnd5e-combat"]` the way Foundry's getFlag reads them. */
const doc = (flags = {}) => ({ getFlag: (scope, key) => (scope === "dnd5e-combat" ? flags[key] : undefined) });

/** game.modules with the engine's module, `api` as given (active false: the engine asleep). */
function withEngine(api, { active = true } = {}) {
  globalThis.game = { modules: new Map([["dnd5e-combat", { active, api: { active, ...api } }]]) };
}

afterEach(() => { delete globalThis.game; });

describe("engine flags", () => {
  it("basic action: the key as stored, and a boolean test", () => {
    const dash = doc({ basicAction: "dash" });
    expect(basicActionOf(dash)).toBe("dash");
    expect(isBasicAction(dash)).toBe(true);
    expect(isBasicAction(doc())).toBe(false);
    expect(basicActionOf(doc())).toBeUndefined();
  });

  it("revert form, engine object, summoner", () => {
    expect(isRevertForm(doc({ revertForm: true }))).toBe(true);
    expect(isRevertForm(doc({ basicAction: "dash" }))).toBe(false);
    expect(isEngineObject(doc({ object: { kind: "lever" } }))).toBe(true);
    expect(isEngineObject(undefined)).toBe(false);   // an actor with no token
    expect(summonedByOf(doc({ summonedBy: "Actor.a.ActiveEffect.e" }))).toBe("Actor.a.ActiveEffect.e");
  });

  it("a document without getFlag (a plain object) reads nothing", () => {
    expect(isBasicAction({})).toBe(false);
    expect(summonedByOf(null)).toBeUndefined();
  });

  it("flag changes in an update: the path for hasProperty, and the raw value", () => {
    expect(ENGINE_FLAGS).toBe("flags.dnd5e-combat");
    expect(engineFlagChanges({ flags: { "dnd5e-combat": { climb: 1 } } })).toEqual({ climb: 1 });
    expect(engineFlagChanges({ flags: { "darsh-dnd-ui": {} } })).toBeUndefined();
    expect(engineFlagChanges({ elevation: 5 })).toBeUndefined();
  });

  it("usage options are keyed by the engine's id", () => {
    expect(engineUsage({ attackMode: "offhand" })).toEqual({ "dnd5e-combat": { attackMode: "offhand" } });
  });
});

describe("direct API calls", () => {
  it("ritual: called even while the engine is asleep, as the Bar always did", () => {
    const ritual = vi.fn(() => "ritual");
    withEngine({ ui: { ritual } }, { active: false });
    expect(ritualOf("act")).toBe("ritual");
    expect(ritual).toHaveBeenCalledWith("act");
  });

  it("ritual: undefined with an engine that does not publish it", () => {
    withEngine({ ui: {} });
    expect(ritualOf("act")).toBeUndefined();
  });

  it("potion: null without an activity, without the rule, or when the call throws", () => {
    withEngine({ ui: { potion: a => (a === "potion" ? { ask: true } : undefined) } });
    expect(potionOf("potion")).toEqual({ ask: true });
    expect(potionOf("sword")).toBeNull();
    expect(potionOf(null)).toBeNull();
    withEngine({ ui: { potion: () => { throw new Error("boom"); } } });
    expect(potionOf("potion")).toBeNull();
  });

  it("settings window: the engine's registerWindow, or null with an older engine", () => {
    const registerWindow = () => {};
    withEngine({ settings: { registerWindow } });
    expect(settingsWindowRegistrar()).toBe(registerWindow);
    withEngine({ settings: {} });
    expect(settingsWindowRegistrar()).toBeNull();
    globalThis.game = { modules: new Map() };
    expect(settingsWindowRegistrar()).toBeNull();
  });
});

describe("cursor kinds (#49, Core #417)", () => {
  it("the Core's list as published; [] with a Core that lacks it, asleep, or a list that is not one", () => {
    const kinds = [{ kind: "move", variable: "--dnd5e-combat-cursor-move" }];
    withEngine({ ui: { cursorKinds: () => kinds } });
    expect(cursorKindsOf()).toBe(kinds);
    withEngine({ ui: {} });
    expect(cursorKindsOf()).toEqual([]);
    withEngine({ ui: { cursorKinds: () => kinds } }, { active: false });
    expect(cursorKindsOf()).toEqual([]);
    withEngine({ ui: { cursorKinds: () => "move" } });
    expect(cursorKindsOf()).toEqual([]);
  });
});
