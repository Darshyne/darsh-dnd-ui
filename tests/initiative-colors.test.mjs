import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { initiativeColorOf, factionAppearanceChanged } from "../module/scripts/adapter/engine.mjs";

describe("initiative faction and party-side colors", () => {
  let factions, token;
  beforeEach(() => {
    token = { faction: "undead", disposition: 1 };
    factions = {
      PARTY: "party",
      list: () => [{ id: "party", color: "#123456" }, { id: "undead", color: "#aa44ff" }],
      of: t => t.faction,
      relation: vi.fn(() => "hostile")
    };
    vi.stubGlobal("game", { modules: { get: () => ({ api: { factions } }) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("defaults to the configured faction color, not the disposition", () => {
    expect(initiativeColorOf(token)).toBe("#aa44ff");
  });
  it("uses gray when no faction or no token exists", () => {
    expect(initiativeColorOf({})).toBe("#888888");
    expect(initiativeColorOf(null)).toBe("#888888");
  });
  it("does not use an invalid faction color as CSS", () => {
    factions.list = () => [{ id: "undead", color: "red; opacity:0" }];
    expect(initiativeColorOf(token)).toBe("#888888");
  });
  it("camp mode uses the Core relation to the party, not the NPC's friendly disposition", () => {
    expect(initiativeColorOf(token, { byFaction: false })).toBe("#c43c3c");
    expect(factions.relation).toHaveBeenCalledWith(token, { actor: { type: "character" }, disposition: 1 });
  });
  it("allies use the party's configured color rather than their own", () => {
    factions.relation.mockReturnValue("allied");
    expect(initiativeColorOf(token, { byFaction: false })).toBe("#123456");
  });
  it("neutral creatures use gray", () => {
    factions.relation.mockReturnValue("neutral");
    expect(initiativeColorOf(token, { byFaction: false })).toBe("#888888");
  });
  it("recognizes nested and dotted faction or stance changes", () => {
    expect(factionAppearanceChanged({ flags: { "dnd5e-combat": { faction: "undead" } } })).toBe(true);
    expect(factionAppearanceChanged({ "flags.dnd5e-combat.-=stance": null })).toBe(true);
    expect(factionAppearanceChanged({ x: 20 })).toBe(false);
  });
});
