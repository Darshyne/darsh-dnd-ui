import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * What the Bar computes without drawing (wave D, 2026-12-08), as a net before apps/bar.mjs is split: the rights (canEdit, locked,
 * canArrange), the weapon set count, the pages a controller reads (`pages()`), and what reaches item.use / activity.use through the
 * shortcuts (`use`, `useBasicAction`, `useCustomSlot`). The Bar runs on a fake Foundry: no DOM, nothing rendered. A cell's view
 * (`cellView`, tested on its own through cells.mjs) is stubbed: these tests hold the Bar's own assembly, not dnd5e reading.
 */

const views = new Map();
vi.mock("../module/scripts/adapter/items.mjs", async importOriginal => ({
  ...(await importOriginal()),
  cellView: (_actor, ref) => views.get(ref) ?? null
}));

const listener = { addEventListener() {}, removeEventListener() {} };
const fakeElement = () => ({
  ...listener, hidden: true, id: "", className: "", style: { setProperty() {} },
  classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
  replaceChildren() {}, querySelector: () => null, contains: () => false, remove() {}
});

let settings;
function installFoundry({ isGM = false } = {}) {
  globalThis.document = { ...listener, createElement: fakeElement, getElementById: () => null, hidden: false };
  globalThis.window = { ...listener };
  globalThis.foundry = {
    utils: {
      debounce: fn => fn,
      escapeHTML: s => s,
      isEmpty: o => !o || !Object.keys(o).length
    },
    applications: { api: { ApplicationV2: class {} } }
  };
  globalThis.game = {
    user: { isGM },
    i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}` },
    settings: { get: (_m, key) => settings[key] },
    modules: new Map(),
    macros: new Map()
  };
  globalThis.ui = { notifications: { warn() {}, info() {} } };
}

/** A collection like Foundry's: get by id, iterable, find / filter, `size`, `contents`. */
function collection(docs) {
  const map = new Map(docs.map(d => [d.id, d]));
  return Object.assign(map, {
    contents: docs,
    find: fn => docs.find(fn),
    filter: fn => docs.filter(fn),
    [Symbol.iterator]: () => docs[Symbol.iterator]()
  });
}

function item(id, { type = "weapon", modes = [], flags = {}, activities = [] } = {}) {
  const it = {
    id, name: id, type,
    getFlag: (scope, key) => (scope === "dnd5e-combat" ? flags[key] : undefined),
    system: { attackModes: modes.map(value => ({ value })), activities: collection(activities) },
    use: vi.fn()
  };
  for ( const a of activities ) a.item = it;
  return it;
}

function activity(id) {
  return { id, use: vi.fn() };
}

let Bar;
let registry;
let layoutOf;
beforeEach(async () => {
  settings = { weaponSets: 2, barLockPlayers: false };
  views.clear();
  installFoundry();
  ({ Bar } = await import("../module/scripts/apps/bar.mjs"));
  ({ registry } = await import("../module/scripts/adapter/extensions.mjs"));
  const { emptyLayout } = await import("../module/scripts/core/layout.mjs");
  layoutOf = (fill = l => l) => fill(emptyLayout());
});

afterEach(() => {
  for ( const key of ["document", "window", "foundry", "game", "ui"] ) delete globalThis[key];
});

/** A Bar showing `actor` with `layout`, as render() leaves it (visible, layout loaded, context computed). */
function barFor(actor, layout, ctx = {}) {
  const bar = new Bar();
  bar.actor = actor;
  bar.layout = layout;
  bar.host = { host: actor, key: null, form: null };
  bar.ctx = ctx;
  bar.element.hidden = false;
  return bar;
}

function actorWith(items, { isOwner = true } = {}) {
  return { id: "hero", name: "Hero", type: "character", isOwner, items: collection(items) };
}

describe("rights", () => {
  it("an owner may act and arrange; a lock stops arranging only", () => {
    const bar = barFor(actorWith([]), layoutOf());
    expect([bar.canEdit, bar.locked, bar.canArrange]).toEqual([true, false, true]);
    bar.layout.locked = true;
    expect([bar.canEdit, bar.locked, bar.canArrange]).toEqual([true, true, false]);
  });

  it("not the owner of the actor, or of the actor holding the layout: read only", () => {
    expect(barFor(actorWith([], { isOwner: false }), layoutOf()).canEdit).toBe(false);
    const bar = barFor(actorWith([]), layoutOf());
    bar.host = { host: { isOwner: false } };
    expect([bar.canEdit, bar.canArrange]).toEqual([false, false]);
  });

  it("the world lock for players binds players, never the GM", () => {
    settings.barLockPlayers = true;
    expect(barFor(actorWith([]), layoutOf()).locked).toBe(true);
    game.user.isGM = true;
    expect(barFor(actorWith([]), layoutOf()).locked).toBe(false);
  });
});

describe("weapon set count", () => {
  it("the client's setting, never under 2, and at least up to the set in hand", () => {
    const bar = barFor(actorWith([]), layoutOf());
    expect(bar.weaponSetCount).toBe(2);
    settings.weaponSets = 4;
    expect(bar.weaponSetCount).toBe(4);
    settings.weaponSets = 2;
    bar.layout.weapons.active = 4;
    expect(bar.weaponSetCount).toBe(5);
    bar.layout = null;
    expect(bar.weaponSetCount).toBe(2);
  });
});

describe("pages()", () => {
  const view = (ref, extra = {}) => ({ ref, name: ref, img: `${ref}.webp`, ...extra });

  it("nothing while hidden, without an actor or without a layout", () => {
    const bar = barFor(actorWith([]), layoutOf());
    bar.element.hidden = true;
    expect(bar.pages()).toEqual([]);
    expect(barFor(null, layoutOf()).pages()).toEqual([]);
    expect(barFor(actorWith([]), null).pages()).toEqual([]);
  });

  it("weapons in hand first; the off hand only with dnd5e's offhand mode; empty pages left out", () => {
    const sword = item("sword", { modes: ["offhand"] });
    const axe = item("axe");
    views.set("Item.sword", view("Item.sword"));
    views.set("Item.axe", view("Item.axe"));
    const layout = layoutOf(l => { l.weapons.sets[0] = ["Item.axe", "Item.sword"]; return l; });
    let pages = barFor(actorWith([sword, axe]), layout).pages();
    expect(pages.map(p => p.tab)).toEqual(["weapons"]);
    expect(pages[0].label).toBe('DDU.Bar.WeaponSet {"n":1}');
    expect(pages[0].cells.map(c => [c.ref, c.hand])).toEqual([["Item.axe", 0], ["Item.sword", 1]]);
    // The light axe goes to the off hand: it has no offhand mode, it is left out.
    layout.weapons.sets[0] = ["Item.sword", "Item.axe"];
    pages = barFor(actorWith([sword, axe]), layout).pages();
    expect(pages[0].cells.map(c => c.ref)).toEqual(["Item.sword"]);
  });

  it("the default view walks the containers in order, then Custom and the tabs", () => {
    const ids = ["a", "b", "c", "d", "e"];
    for ( const id of ids ) views.set(`Item.${id}`, view(`Item.${id}`));
    const layout = layoutOf(l => {
      l.cells.items = ["Item.c"];
      l.cells.common = ["Item.a", null, "Item.gone"];
      l.cells.class = ["Item.b"];
      l.cells.custom = ["Item.d"];
      l.cells.tab_class = ["Item.e"];
      return l;
    });
    const actor = actorWith([...ids.map(id => item(id)), item("Wizard", { type: "class" })]);
    const pages = barFor(actor, layout).pages();
    expect(pages.map(p => [p.tab, p.label, p.cells.map(c => c.ref)])).toEqual([
      ["default", "DDU.Bar.Tab.default", ["Item.a", "Item.b", "Item.c"]],
      ["custom", "DDU.Bar.Tab.custom", ["Item.d"]],
      ["class", "Wizard", ["Item.e"]]
    ]);
  });

  it("a cell: reasons translated then the engine's issues, greyed when any, levels only when it can upcast", () => {
    views.set("Item.fire", view("Item.fire", {
      cost: "action", spellLevel: 1, concentration: 1, reasons: ["noSlot"], issues: ["Out of range"], multi: { left: 2 },
      uses: { value: 1, max: 3, spent: 2 }, canUpcast: true,
      upcast: [{ key: "spell2", level: 2, pact: 0, value: 1, max: 2, label: "II" }]
    }));
    views.set("Item.bow", view("Item.bow", { canUpcast: false, upcast: [{ key: "spell1" }], disabled: true }));
    const layout = layoutOf(l => { l.cells.common = ["Item.fire", "Item.bow"]; return l; });
    const [fire, bow] = barFor(actorWith([item("fire"), item("bow")]), layout).pages()[0].cells;
    expect(fire).toEqual({
      ref: "Item.fire", name: "Item.fire", img: "Item.fire.webp", cost: "action", spellLevel: 1,
      uses: { value: 1, max: 3 }, quantity: null, concentration: true, ritualCast: false, multi: { left: 2 },
      reasons: ["DDU.Reason.noSlot", "Out of range"], disabled: true,
      upcast: [{ key: "spell2", level: 2, pact: false, value: 1, max: 2 }]
    });
    expect([bow.disabled, bow.upcast, bow.reasons, bow.cost, bow.uses]).toEqual([true, [], [], null, null]);
  });

  it("an extension tab: its zones' cells one after the other", () => {
    for ( const id of ["x", "y"] ) views.set(`Item.${id}`, view(`Item.${id}`));
    registry.add("bar.tab", { id: "test.tab", label: "Mine", zones: () => [{ id: "one", cells: ["Item.x"] }, { id: "two", cells: ["Item.y"] }] });
    try {
      const pages = barFor(actorWith([item("x"), item("y")]), layoutOf()).pages();
      expect(pages.map(p => [p.label, p.cells.map(c => c.ref)])).toEqual([["Mine", ["Item.x", "Item.y"]]]);
    } finally {
      registry.remove("test.tab");
    }
  });
});

describe("shortcuts reach dnd5e with the engine's options", () => {
  it("use() with the off hand: dnd5e's offhand attack mode, under the engine's key", () => {
    const dagger = item("dagger", { modes: ["thrown-offhand"] });
    const bar = barFor(actorWith([dagger]), layoutOf());
    const event = { type: "click" };
    expect(bar.use("Item.dagger", { hand: 1, event })).toBe(true);
    expect(dagger.use).toHaveBeenCalledWith({ event, "dnd5e-combat": { attackMode: "thrown-offhand" } });
  });

  it("use() with the main hand, or an off hand without that mode: a plain use", () => {
    const club = item("club");
    const bar = barFor(actorWith([club]), layoutOf());
    bar.use("Item.club", { hand: 1 });
    bar.use("Item.club", { hand: 0 });
    expect(club.use.mock.calls).toEqual([[{ event: null }], [{ event: null }]]);
  });

  it("use() refuses an unknown cell, and anything while hidden", () => {
    const bar = barFor(actorWith([item("club")]), layoutOf());
    expect(bar.use("Item.nope", { hand: 0 })).toBe(false);
    bar.element.hidden = true;
    expect(bar.use("Item.club", { hand: 0 })).toBe(false);
  });

  it("useBasicAction() finds the engine's basic action by its key and uses its one activity", async () => {
    const run = activity("run");
    const dash = item("dash", { type: "feat", flags: { basicAction: "dash" }, activities: [run] });
    const bar = barFor(actorWith([item("club"), dash]), layoutOf());
    expect(bar.useBasicAction("dodge")).toBe(false);
    expect(bar.useBasicAction("dash", null)).toBe(true);
    await Promise.resolve();
    expect(run.use).toHaveBeenCalledWith({ event: null }, {}, {});
  });

  it("useCustomSlot(): the Custom cell at that index, false when empty (the key keeps its core role)", async () => {
    const shot = activity("shot");
    const bow = item("bow", { activities: [shot] });
    const layout = layoutOf(l => { l.cells.custom = [null, "Item.bow.Activity.shot"]; return l; });
    const bar = barFor(actorWith([bow]), layout);
    expect(bar.useCustomSlot(0)).toBe(false);
    expect(bar.useCustomSlot(1, null)).toBe(true);
    await Promise.resolve();
    expect(shot.use).toHaveBeenCalledWith({ event: null }, {}, {});
  });

  it("Shift on a healing potion: the engine's bonus-action potion mode goes with the use", async () => {
    const drink = activity("drink");
    const potion = item("potion", { type: "consumable", activities: [drink] });
    game.modules.set("dnd5e-combat", { active: true, api: { active: true, ui: { potion: a => (a === drink ? { ask: true } : null) } } });
    const layout = layoutOf(l => { l.cells.custom = ["Item.potion"]; return l; });
    const bar = barFor(actorWith([potion]), layout);
    const event = { shiftKey: true };
    bar.useCustomSlot(0, event);
    await Promise.resolve();
    expect(drink.use).toHaveBeenCalledWith({ event, "dnd5e-combat": { potionMode: "bonus" } }, {}, {});
  });
});
