/**
 * #47 (layout correction): which components the layout mode shows as stand-ins (core/layout-mode.mjs).
 */
import { describe, it, expect } from "vitest";
import { SAMPLE_COUNT, standInParts } from "../module/scripts/core/layout-mode.mjs";

const on = (drawn = false) => ({ enabled: true, drawn });

describe("layout mode: stand-ins", () => {
  it("shows all three when nothing is drawn: no combat, no party member, no token controlled", () => {
    expect(standInParts({ bar: on(), party: on(), frieze: on() })).toEqual(["bar", "party", "frieze"]);
  });
  it("keeps a drawn component as it is, whatever its number of members or combatants", () => {
    expect(standInParts({ bar: on(true), party: on(true), frieze: on() })).toEqual(["frieze"]);
  });
  it("gives none to a component switched off by a setting (Party hidden on this client, Strip or Bar off)", () => {
    expect(standInParts({ bar: { enabled: false, drawn: false }, party: { enabled: false, drawn: false }, frieze: on() })).toEqual(["frieze"]);
  });
  it("reads a missing or broken state as « nothing to show »", () => {
    expect(standInParts(undefined)).toEqual([]);
    expect(standInParts({ bar: null, party: {}, frieze: on() })).toEqual(["frieze"]);
  });
  it("samples about five characters", () => {
    expect(SAMPLE_COUNT).toBe(5);
  });
});
