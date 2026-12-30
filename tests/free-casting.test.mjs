import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { easiestWay } from "../module/scripts/core/cells.mjs";
import { cellView, slotsOf } from "../module/scripts/adapter/items.mjs";
import { onlyFreeCast, waysOf } from "../module/scripts/adapter/castings.mjs";

/**
 * Issue #53: a spell granted with a free casting stays active in the Bar of a character without spell slots, as long as one way of
 * casting it is available. The engine is a fake one that answers per activity, as the Core's `api.ui.cell` does.
 */

const NO_SLOT = "no slot";
const NO_USES = "no uses";
const ACTION_USED = "action already used";
const UNPREPARED = "not prepared";

/** The turn as the fake engine sees it. `core`: "new" knows the free casting; "old" said "no slot" of it too (Core before UI#53's fix). */
let state;

const forwardOf = main => ({ id: `${main.id}-free`, type: "forward", activity: { id: main.id }, requiresSpellSlot: true,
  activation: { type: main.activation.type }, consumption: { spellSlot: true, targets: [{ type: "itemUses", target: "", value: "1" }] } });
const casting = (id="cast", time="action") => ({ id, type: "heal", requiresSpellSlot: true, activation: { type: time },
  consumption: { spellSlot: true, targets: [] } });
const followUp = (id, time) => ({ id, type: "utility", requiresSpellSlot: true, activation: { type: time }, consumption: { spellSlot: false, targets: [] } });

/** A character holding one spell; `slots`: level 1 slots left (of 2), null for a character who has none. */
function setup({ acts=[casting()], free=null, slots=null, level=1, prepared=2, running=false, ritual="none" }={}) {
  const main = acts[0];
  const contents = free ? [main, forwardOf(main), ...acts.slice(1)] : acts;
  const item = { id: "spell1", uuid: "spell1", type: "spell", name: "Spell", img: "a.webp", effects: [], getFlag: () => undefined,
    system: { level, method: "spell", canPrepare: true, prepared, canScale: true, identifier: "spell", properties: new Set(),
      uses: free ? { max: free.max, value: free.value, recovery: [{ period: "lr" }] } : { max: "" },
      activities: { contents, size: contents.length, get: id => contents.find(a => a.id === id), [Symbol.iterator]: () => contents[Symbol.iterator]() } } };
  const actor = { items: new Map([[item.id, item]]), concentration: { items: new Set(running ? [item] : []) },
    system: { spells: { spell1: { value: slots ?? 0, max: slots === null ? 0 : 2 } } } };
  item.actor = actor;
  for ( const a of contents ) { a.item = item; a.actor = actor; }
  state.ritual = ritual;
  return { actor, item };
}

/** What the Core answers about ONE activity: turn, slot, uses, preparation. */
function cell(a) {
  const { system } = a.item;
  const issues = [];
  if ( state.used.includes(a.activation.type) ) issues.push(ACTION_USED);
  const slot = a.consumption.spellSlot && ((a.type !== "forward") || (state.core === "old"));
  if ( (system.level > 0) && slot && (state.ritual === "none") && !(a.actor.system.spells.spell1.value > 0) ) issues.push(NO_SLOT);
  if ( a.consumption.targets.length && !(system.uses.value > 0) ) issues.push(NO_USES);
  if ( (system.level > 0) && !system.prepared && (state.ritual === "none") ) issues.push(UNPREPARED);
  return { issues, cost: a.activation.type || null, resources: true };
}

beforeEach(() => {
  state = { used: [], core: "new", ritual: "none" };
  const api = { active: true, ui: { cell, ritual: () => state.ritual, movableZone: () => false } };
  globalThis.game = { modules: new Map([["dnd5e-combat", { active: true, api }]]) };
  globalThis.CONFIG = { DND5E: { spellcasting: { spell: { slots: true } } } };
});
afterEach(() => { delete globalThis.game; delete globalThis.CONFIG; });

const look = ({ actor }, ref="Item.spell1") => cellView(actor, ref, { slots: slotsOf(actor), multi: null });
const told = view => [...view.reasons, ...view.issues];

describe("issue #53: a spell with a free casting, in the Bar", () => {
  it("no slot, free casting available: active, and announced as a free casting", () => {
    const view = look(setup({ free: { max: 1, value: 1 } }));
    expect(told(view)).toEqual([]);
    expect(view).toMatchObject({ freeCast: true, needsSlot: false, cost: "action", uses: { value: 1, max: 1 } });
  });

  it("several free uses, one left: active", () => {
    expect(told(look(setup({ free: { max: 3, value: 1 } })))).toEqual([]);
  });

  it("free casting spent and no slot: greyed out for the slot", () => {
    const view = look(setup({ free: { max: 1, value: 0 } }));
    expect(told(view)).toEqual([NO_SLOT]);
    expect(view.freeCast).toBe(false);
  });

  it("free casting spent, a slot left: active", () => {
    expect(told(look(setup({ free: { max: 1, value: 0 }, slots: 1 })))).toEqual([]);
  });

  it("no free casting and no slot: greyed out", () => {
    expect(told(look(setup({ slots: 0 })))).toEqual([NO_SLOT]);
  });

  it("action already used: greyed out for that reason only, not for the slot the free casting does not need", () => {
    state.used = ["action"];
    expect(told(look(setup({ free: { max: 1, value: 1 } })))).toEqual([ACTION_USED]);
    expect(told(look(setup({ free: { max: 1, value: 1 }, slots: 2 })))).toEqual([ACTION_USED]);
  });

  it("reaction already used: the same for a Reaction spell", () => {
    state.used = ["reaction"];
    const view = look(setup({ acts: [casting("cast", "reaction")], free: { max: 1, value: 1 } }));
    expect(told(view)).toEqual([ACTION_USED]);
    expect(view.cost).toBe("reaction");
  });

  it("an unprepared spell stays greyed out", () => {
    expect(told(look(setup({ prepared: 0, slots: 2 })))).toEqual([UNPREPARED]);
    expect(told(look(setup({ prepared: 0, free: { max: 1, value: 1 } })))).toEqual([UNPREPARED]);
  });

  it("a ritual out of combat, a cantrip: active without a slot", () => {
    expect(told(look(setup({ ritual: "ritual" })))).toEqual([]);
    expect(told(look(setup({ level: 0 })))).toEqual([]);
  });

  it("each activity in its own cell: the free casting active, the ordinary casting greyed out", () => {
    const s = setup({ free: { max: 1, value: 1 } });
    expect(told(look(s, "Item.spell1.Activity.cast-free"))).toEqual([]);
    expect(told(look(s, "Item.spell1.Activity.cast"))).toEqual([NO_SLOT]);
  });

  it("with a Core older than its own fix: greyed out as before, no error", () => {
    state.core = "old";
    expect(told(look(setup({ free: { max: 1, value: 1 } })))).toEqual([NO_SLOT]);
  });

  it("with an engine that does not judge resources: the Bar's own reasons", () => {
    game.modules.get("dnd5e-combat").api.ui = { issues: () => [], cost: () => "action" };
    expect(told(look(setup({ free: { max: 1, value: 1 } })))).toEqual([]);
    expect(told(look(setup({ slots: 0 })))).toEqual(["NoSlot"]);
  });
});

describe("a concentration spell already ongoing", () => {
  const acts = () => [casting("cast", "bonus"), followUp("damage", ""), followUp("move", "bonus")];

  it("no slot left: active, to move the mark", () => {
    expect(told(look(setup({ acts: acts(), slots: 0, running: true })))).toEqual([]);
  });

  it("Bonus Action used: greyed out — the follow-up without a casting time is not a way to use it", () => {
    state.used = ["bonus"];
    expect(told(look(setup({ acts: acts(), slots: 0, running: true })))).toEqual([ACTION_USED]);
  });

  it("not ongoing, no slot: greyed out (moving the mark casts nothing)", () => {
    expect(told(look(setup({ acts: acts(), slots: 0 })))).toEqual([NO_SLOT]);
  });
});

describe("what a click uses", () => {
  const only = options => { const s = setup(options); return onlyFreeCast(s.item, slotsOf(s.actor))?.id ?? null; };

  it("no slot left: the only free casting, without dnd5e's activity choice", () => {
    expect(only({ free: { max: 1, value: 1 } })).toBe("cast-free");
  });

  it("the choice stays where it was: a slot left, a spent casting, an ongoing spell, a ritual, a cantrip", () => {
    expect(only({ free: { max: 1, value: 1 }, slots: 1 })).toBeNull();
    expect(only({ free: { max: 1, value: 0 } })).toBeNull();
    expect(only({ free: { max: 1, value: 1 }, running: true })).toBeNull();
    expect(only({ free: { max: 1, value: 1 }, ritual: "ask" })).toBeNull();
    expect(only({ free: { max: 1, value: 1 }, level: 0 })).toBeNull();
    expect(onlyFreeCast({ type: "weapon", system: {} }, [])).toBeNull();
  });

  it("two free castings (two activities that cast): the player chooses", () => {
    const wall = casting("wall"), ring = casting("ring");
    expect(only({ acts: [wall, ring, forwardOf(ring)], free: { max: 1, value: 1 } })).toBeNull();
  });
});

describe("easiestWay, waysOf", () => {
  it("the first with the fewest reasons; a dormant engine has none", () => {
    expect(easiestWay([{ n: 1, issues: ["a", "b"] }, { n: 2, issues: ["a"] }, { n: 3, issues: ["c"] }]).n).toBe(2);
    expect(easiestWay([{ n: 1, issues: null }, { n: 2, issues: [] }]).n).toBe(1);
    expect(easiestWay([])).toBeNull();
  });

  it("anything but a leveled spell is judged on its first activity alone", () => {
    const first = casting();
    expect(waysOf({ type: "feat", system: { activities: { contents: [first, casting("other")] } } }, first)).toEqual([first]);
    expect(waysOf({ type: "feat", system: {} }, null)).toEqual([]);
  });
});
