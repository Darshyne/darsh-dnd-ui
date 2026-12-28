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

  it("gives no color in the default disposition mode", () => {
    expect(initiativeColorOf(token, "disposition")).toBe(null);
    expect(initiativeColorOf(token)).toBe(null);
  });
  it("faction mode uses the configured faction color, not the disposition", () => {
    expect(initiativeColorOf(token, "faction")).toBe("#aa44ff");
  });
  it("gives no color (theme neutral) when no faction or no token exists", () => {
    expect(initiativeColorOf({}, "faction")).toBe(null);
    expect(initiativeColorOf(null, "faction")).toBe(null);
  });
  it("does not use an invalid faction color as CSS", () => {
    factions.list = () => [{ id: "undead", color: "red; opacity:0" }];
    expect(initiativeColorOf(token, "faction")).toBe(null);
  });
  it("party mode uses the Core relation to the party, not the NPC's friendly disposition", () => {
    expect(initiativeColorOf(token, "party")).toBe("hostile");
    expect(factions.relation).toHaveBeenCalledWith(token, { actor: { type: "character" }, disposition: 1 });
  });
  it("allies use the party's configured color rather than their own", () => {
    factions.relation.mockReturnValue("allied");
    expect(initiativeColorOf(token, "party")).toBe("#123456");
  });
  it("neutral creatures get no color (theme neutral)", () => {
    factions.relation.mockReturnValue("neutral");
    expect(initiativeColorOf(token, "party")).toBe(null);
  });
  it("recognizes nested and dotted faction or stance changes", () => {
    expect(factionAppearanceChanged({ flags: { "dnd5e-combat": { faction: "undead" } } })).toBe(true);
    expect(factionAppearanceChanged({ "flags.dnd5e-combat.-=stance": null })).toBe(true);
    expect(factionAppearanceChanged({ x: 20 })).toBe(false);
  });
});
