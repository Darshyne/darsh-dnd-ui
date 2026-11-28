import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entriesOf } from "../module/scripts/adapter/combat.mjs";

describe("frieze entries and the dead", () => {
  beforeEach(() => vi.stubGlobal("game", { user: { isGM: false }, settings: { get: () => false } }));
  afterEach(() => vi.unstubAllGlobals());
  const c = (id, actor, extra={}) => ({ id, visible: true, actor, ...extra });
  it("never hides the players' party, even defeated or dead", () => {
    const pc = c("pc", { type: "character" }, { isDefeated: true, dead: true });
    const familiar = c("fam", { type: "npc", hasPlayerOwner: true }, { isDefeated: true, dead: true });
    const orc = c("orc", { type: "npc" }, { isDefeated: true, dead: true });
    const living = c("liv", { type: "npc" });
    const combat = { started: true, turn: 3, turns: [pc, familiar, orc, living] };
    const ids = entriesOf(combat, { hideDefeated: true, isDead: x => !!x.dead }).map(e => e.combatant.id);
    expect(ids).toEqual(["pc", "fam", "liv"]);
  });
  it("keeps the dead combatant whose turn it is until its turn is skipped", () => {
    const orc = c("orc", { type: "npc" }, { dead: true });
    const combat = { started: true, turn: 0, turns: [orc] };
    expect(entriesOf(combat, { isDead: x => !!x.dead }).map(e => e.combatant.id)).toEqual(["orc"]);
  });
});
