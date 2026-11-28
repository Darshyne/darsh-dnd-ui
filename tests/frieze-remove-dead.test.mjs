import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../module/scripts/apps/frieze.mjs", () => ({ Frieze: vi.fn() }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: vi.fn() }));
vi.mock("../module/scripts/adapter/engine.mjs", () => ({
  AWAITING_HOOK: "awaiting", FACTIONS_CHANGED_HOOK: "factions",
  factionAppearanceChanged: () => false, removeDeadCombatants: vi.fn(), isDeadCombatant: vi.fn(c => !!c.dead)
}));

import { registerFrieze, scheduleDeadRemoval } from "../module/scripts/runtime/frieze.mjs";
import { removeDeadCombatants } from "../module/scripts/adapter/engine.mjs";
import { route } from "../module/scripts/runtime/router.mjs";

describe("frieze dead-combatant removal", () => {
  let enabled, mode, combat;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    enabled = true;
    mode = null;
    combat = { id: "combat" };
    removeDeadCombatants.mockResolvedValue(1);
    vi.stubGlobal("game", {
      users: { activeGM: { isSelf: true } }, combats: { viewed: combat },
      settings: { get: (id, key) => (key === "friezeDeadMode" ? (mode ?? (enabled ? "remove" : "off")) : false), set: vi.fn() },
      i18n: { format: (key, data) => `${key}: ${data.error}` }
    });
    vi.stubGlobal("foundry", { utils: { hasProperty: () => false } });
    vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("debounces death changes until the Core has settled the actor's state", async () => {
    scheduleDeadRemoval();
    await vi.advanceTimersByTimeAsync(400);
    expect(removeDeadCombatants).not.toHaveBeenCalled();
    scheduleDeadRemoval();
    await vi.advanceTimersByTimeAsync(600);
    expect(removeDeadCombatants).toHaveBeenCalledExactlyOnceWith(combat);
  });
  it("never writes from another client or when the option is disabled", async () => {
    game.users.activeGM.isSelf = false;
    scheduleDeadRemoval();
    await vi.advanceTimersByTimeAsync(600);
    expect(removeDeadCombatants).not.toHaveBeenCalled();
    game.users.activeGM.isSelf = true;
    enabled = false;
    scheduleDeadRemoval();
    await vi.advanceTimersByTimeAsync(600);
    expect(removeDeadCombatants).not.toHaveBeenCalled();
  });
  it("rechecks the option before a scheduled deletion", async () => {
    scheduleDeadRemoval();
    enabled = false;
    await vi.advanceTimersByTimeAsync(600);
    expect(removeDeadCombatants).not.toHaveBeenCalled();
  });
  it("reacts to death effects and updates of unlinked token actors", async () => {
    registerFrieze();
    route.mock.calls.find(([hook]) => hook === "createActiveEffect")[2]({});
    route.mock.calls.find(([hook]) => hook === "updateToken")[2]({}, { delta: { system: { attributes: { hp: { value: 0 } } } } });
    await vi.advanceTimersByTimeAsync(600);
    expect(removeDeadCombatants).toHaveBeenCalledExactlyOnceWith(combat);
  });
  it("reports deletion errors visibly instead of swallowing them", async () => {
    removeDeadCombatants.mockRejectedValueOnce(new Error("Write denied"));
    scheduleDeadRemoval();
    await vi.advanceTimersByTimeAsync(600);
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining("Write denied"));
  });
  describe("skip-turn mode", () => {
    const turnChange = () => route.mock.calls.find(([hook, name]) => (hook === "combatTurnChange") && name.includes("skip"))[2];
    beforeEach(() => {
      mode = "skip";
      registerFrieze();
      const alive = { id: "a", name: "Alive" }, dead = { id: "d", name: "Dead", dead: true };
      combat = Object.assign(combat, { started: true, round: 1, turn: 1, turns: [alive, dead], combatant: dead,
        nextTurn: vi.fn(async () => {}) });
      game.combat = combat;
    });
    it("skips a dead combatant's turn on the active GM", async () => {
      await turnChange()(combat);
      expect(combat.nextTurn).toHaveBeenCalledOnce();
    });
    it("leaves living turns, other modes, other clients and all-dead combats alone", async () => {
      combat.combatant = combat.turns[0];
      await turnChange()(combat);
      combat.combatant = combat.turns[1];
      mode = "remove";
      await turnChange()(combat);
      mode = "skip";
      game.users.activeGM.isSelf = false;
      await turnChange()(combat);
      game.users.activeGM.isSelf = true;
      combat.turns[0].dead = true;
      await turnChange()(combat);
      expect(combat.nextTurn).not.toHaveBeenCalled();
    });
    it("does not remove anyone in skip mode", async () => {
      scheduleDeadRemoval();
      await vi.advanceTimersByTimeAsync(600);
      expect(removeDeadCombatants).not.toHaveBeenCalled();
    });
  });
});
