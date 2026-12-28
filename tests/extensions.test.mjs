import { describe, it, expect, vi } from "vitest";
import {
  EXT_VERSION, EXT_KINDS, EXT_SURFACE, createRegistry, createExtApi, validateSpec, isExtId,
  actionRef, actionIdOf, isActionRef, tabKey, tabIdOf, isExtTab,
  normalizeZones, zoneColumns, normalizeDecoration, mergeDecorations, isEmptyDecoration,
  normalizeActionState, normalizeOptions, normalizeMenu, isSafeColor
} from "../module/scripts/core/extensions.mjs";

const noop = () => {};

describe("extension API: the public surface (version 1)", () => {
  it("api.ext has exactly the documented names — change EXT_SURFACE and docs/EXTENSION-API.md on purpose only", () => {
    const api = createExtApi(createRegistry());
    expect(api.version).toBe(EXT_VERSION);
    expect(EXT_VERSION).toBe(1);
    expect(Object.keys(api).sort()).toEqual(EXT_SURFACE[""]);
    for ( const group of ["bar", "party", "frieze", "portrait"] ) expect(Object.keys(api[group]).sort()).toEqual(EXT_SURFACE[group]);
  });
  it("is frozen: an extension cannot replace a function of the API", () => {
    const api = createExtApi(createRegistry());
    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.isFrozen(api.bar)).toBe(true);
    expect(() => { "use strict"; api.bar.registerTab = noop; }).toThrow();
  });
  it("every register function feeds a known kind", () => {
    const registry = createRegistry();
    const api = createExtApi(registry);
    api.bar.registerTab({ id: "m.tab", label: "Spells", zones: () => [] });
    api.bar.registerAction({ id: "m.act", label: "Search", use: noop });
    api.bar.registerButton({ id: "m.btn", icon: "fa-solid fa-fire", tooltip: "Light", onClick: noop });
    api.bar.registerDecorator("m.deco", noop);
    api.bar.registerUseHandler("m.use", noop);
    api.party.registerMembers("m.members", noop);
    api.party.registerCompanions("m.comp", noop);
    api.party.registerDecorator("m.deco", noop);
    api.party.registerMenu("m.menu", noop);
    api.frieze.registerDecorator("m.deco", noop);
    api.frieze.registerFilter("m.filter", noop);
    api.frieze.registerControl({ id: "m.ctl", icon: "fa-solid fa-skull", tooltip: "Remove the dead", onClick: noop });
    api.frieze.registerMenu("m.menu", noop);
    api.portrait.registerDecorator("m.deco", noop);
    const ids = api.list();
    expect(Object.keys(ids).sort()).toEqual(Object.keys(EXT_KINDS).sort());
    for ( const kind of Object.keys(EXT_KINDS) ) expect(ids[kind], kind).toHaveLength(1);
    // One id, several kinds: unregister takes them all.
    expect(api.unregister("m.deco")).toBe(true);
    expect(api.list()["bar.decorator"]).toEqual([]);
    expect(api.list()["portrait.decorator"]).toEqual([]);
    expect(api.unregister("m.deco")).toBe(false);
  });
  it("hands what needs the page to the host, and answers quietly without one", async () => {
    const bare = createExtApi(createRegistry());
    expect(bare.bar.resolve("Item.a")).toBe(null);
    expect(bare.bar.use("Item.a")).toBe(false);
    expect(await bare.bar.choose({ options: [] })).toBe(null);
    expect(bare.bar.current()).toEqual({ actor: null, tab: null, visible: false });
    expect(() => bare.refresh()).not.toThrow();
    const host = { refresh: vi.fn(), resolve: vi.fn(() => ({ item: 1 })), use: vi.fn(() => true), choose: vi.fn(async () => "fire") };
    const api = createExtApi(createRegistry(), host);
    api.refresh(); api.party.refresh(); api.portrait.refresh();
    expect(host.refresh.mock.calls).toEqual([[null], ["party"], ["portrait"]]);
    expect(api.bar.resolve("Item.a")).toEqual({ item: 1 });
    expect(api.bar.use("Item.a", { slot: "spell2" })).toBe(true);
    expect(host.use).toHaveBeenCalledWith("Item.a", { slot: "spell2" });
    expect(await api.bar.choose({ title: "t" })).toBe("fire");
  });
});

describe("extension API: registrations are checked at once", () => {
  it("an id is <module id>.<name>", () => {
    expect(isExtId("my-module.spells")).toBe(true);
    expect(isExtId("my_module.Spells-2")).toBe(true);
    for ( const bad of ["spells", "My.Module", "a.b.c", "a.", ".b", "a b.c", "", null, 4] ) expect(isExtId(bad), String(bad)).toBe(false);
  });
  it("a wrong registration throws a TypeError naming the kind, the id and the fault", () => {
    expect(() => validateSpec("bar.tab", { id: "m.t", label: "x" })).toThrow(/bar\.tab.*m\.t.*"zones" must be a function/);
    expect(() => validateSpec("bar.tab", { id: "m.t", zones: noop })).toThrow(/"label"/);
    expect(() => validateSpec("bar.tab", { id: "nope", label: "x", zones: noop })).toThrow(/not a valid id/);
    expect(() => validateSpec("bar.tab", { id: "m.t", label: "x", zones: noop, visible: true })).toThrow(/"visible" must be a function/);
    expect(() => validateSpec("bar.button", { id: "m.b", icon: "fa-fire", tooltip: "x", onClick: noop, slot: "top" })).toThrow(/"slot"/);
    expect(() => validateSpec("bar.decorator", { id: "m.d", run: "x" })).toThrow(/a function is expected/);
    expect(() => validateSpec("nope", { id: "m.d" })).toThrow(/unknown kind/);
    expect(() => validateSpec("bar.tab", null)).toThrow(TypeError);
  });
  it("a label may be a function; a button goes around the portrait by default", () => {
    expect(validateSpec("bar.tab", { id: "m.t", label: () => "x", zones: noop }).order).toBe(0);
    expect(validateSpec("bar.button", { id: "m.b", icon: "fa-fire", tooltip: "x", onClick: noop }).slot).toBe("portrait");
    expect(Object.isFrozen(validateSpec("bar.action", { id: "m.a", label: "x", use: noop }))).toBe(true);
  });
});

describe("extension API: the registry", () => {
  it("lists by order, then by registration; the same id replaces", () => {
    const r = createRegistry();
    r.add("bar.tab", { id: "m.b", label: "B", zones: noop });
    r.add("bar.tab", { id: "m.a", label: "A", zones: noop, order: -1 });
    r.add("bar.tab", { id: "m.c", label: "C", zones: noop });
    expect(r.list("bar.tab").map(e => e.id)).toEqual(["m.a", "m.b", "m.c"]);
    r.add("bar.tab", { id: "m.b", label: "B2", zones: noop });
    expect(r.list("bar.tab").map(e => e.label)).toEqual(["A", "C", "B2"]);
    expect(r.get("bar.tab", "m.c").label).toBe("C");
    expect(r.get("bar.tab", "m.zzz")).toBe(null);
  });
  it("tells which component to redraw on each change", () => {
    const r = createRegistry();
    const seen = [];
    const stop = r.onChange((component, kind) => seen.push(`${component}:${kind}`));
    r.add("frieze.filter", { id: "m.f", run: noop });
    r.add("portrait.decorator", { id: "m.p", run: noop });
    r.remove("m.f");
    stop();
    r.remove("m.p");
    expect(seen).toEqual(["frieze:frieze.filter", "portrait:portrait.decorator", "frieze:frieze.filter"]);
  });
  it("a failing callback never throws: reported once, the fallback is the answer", () => {
    const warn = vi.fn();
    const r = createRegistry({ warn });
    r.add("bar.decorator", { id: "m.bad", run: () => { throw new Error("boom"); } });
    const entry = r.get("bar.decorator", "m.bad");
    expect(r.call(entry, "run", [], "fallback")).toBe("fallback");
    expect(r.call(entry, "run", [], "fallback")).toBe("fallback");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/bar\.decorator "m\.bad" failed in run\(\)/);
    expect(r.hasFailed(entry, "run")).toBe(true);
    // Registered again (a fixed version): it gets a new chance.
    r.add("bar.decorator", { id: "m.bad", run: () => "ok" });
    expect(r.hasFailed(r.get("bar.decorator", "m.bad"), "run")).toBe(false);
    expect(r.call(r.get("bar.decorator", "m.bad"), "run")).toBe("ok");
  });
  it("call gives a plain value as is, and the fallback for what is missing or undefined", () => {
    const r = createRegistry();
    r.add("bar.tab", { id: "m.t", label: "Plain", zones: () => undefined });
    const entry = r.get("bar.tab", "m.t");
    expect(r.call(entry, "label", [], "?")).toBe("Plain");
    expect(r.call(entry, "visible", [], true)).toBe(true);
    expect(r.call(entry, "zones", [], [])).toEqual([]);
    expect(r.call(null, "zones", [], 3)).toBe(3);
  });
  it("a failing change listener does not stop a registration", () => {
    const warn = vi.fn();
    const r = createRegistry({ warn });
    r.onChange(() => { throw new Error("x"); });
    expect(r.add("party.menu", { id: "m.m", run: noop })).toBe("m.m");
    expect(warn).toHaveBeenCalled();
  });
});

describe("extension API: references", () => {
  it("an action is the cell Ext.<id>, a tab the key ext:<id>", () => {
    expect(actionRef("m.search")).toBe("Ext.m.search");
    expect(actionIdOf("Ext.m.search")).toBe("m.search");
    expect(actionIdOf("Item.abc")).toBe(null);
    expect(isActionRef("Ext.m.search")).toBe(true);
    expect(isActionRef("Item.abc")).toBe(false);
    expect(tabKey("m.spells")).toBe("ext:m.spells");
    expect(tabIdOf("ext:m.spells")).toBe("m.spells");
    expect(tabIdOf("class")).toBe(null);
    expect(isExtTab("ext:m.spells")).toBe(true);
    expect(isExtTab("custom")).toBe(false);
  });
});

describe("extension API: what a callback returns is cleaned", () => {
  it("zones: a flat list is one zone; a bad zone is dropped; ids are unique", () => {
    expect(normalizeZones(["Item.a", null, "Item.b"])).toEqual([{ id: "main", label: "", cells: ["Item.a", null, "Item.b"], columns: null }]);
    const zones = normalizeZones([
      { id: "lvl1", label: "Level 1", cells: ["Item.a", 7, { ref: "x" }], columns: 3 },
      { id: "lvl1", cells: ["Item.b"] },
      { id: "bad id!", cells: [] },
      { label: "no cells" }, null, "Item.z"
    ]);
    expect(zones.map(z => z.id)).toEqual(["lvl1", "lvl1_", "zone3"]);
    expect(zones[0]).toEqual({ id: "lvl1", label: "Level 1", cells: ["Item.a", null, null], columns: 3 });
    expect(normalizeZones("nope")).toEqual([]);
    expect(normalizeZones(undefined)).toEqual([]);
  });
  it("zones: bounded (12 zones, 240 cells, 24 columns)", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `z${i}`, cells: Array(30).fill("Item.a"), columns: 99 }));
    const zones = normalizeZones(many);
    expect(zones).toHaveLength(12);
    expect(zones[0].columns).toBe(24);
    expect(zones.reduce((n, z) => n + z.cells.length, 0)).toBe(240);
  });
  it("zone columns: asked, else just enough for the rows shown", () => {
    expect(zoneColumns(7, 2)).toBe(4);
    expect(zoneColumns(0, 2)).toBe(1);
    expect(zoneColumns(7, 2, 3)).toBe(3);
    expect(zoneColumns(5, 0)).toBe(5);
  });
  it("decoration: only safe classes, badges with something to show, plain lists", () => {
    const d = normalizeDecoration({
      classes: ["my-mod-low", "bad class", "x;y", 4],
      badges: [{ text: 3, corner: "br", replaces: "uses" }, { icon: "fa-solid fa-fire", onClick: noop }, { tooltip: "nothing to show" },
        { icon: 'fa" onmouseover="x' }, null],
      tooltip: "one line", color: "#ff8800", hide: ["death"]
    });
    expect(d.classes).toEqual(["my-mod-low"]);
    expect(d.badges).toHaveLength(2);
    expect(d.badges[0]).toMatchObject({ text: "3", corner: "br", replaces: "uses", onClick: null });
    expect(d.badges[1]).toMatchObject({ icon: "fa-solid fa-fire", corner: "tl", replaces: null });
    expect(typeof d.badges[1].onClick).toBe("function");
    expect(d.tooltip).toEqual(["one line"]);
    expect(d.color).toBe("#ff8800");
    expect(d.hide).toEqual(["death"]);
    expect(isEmptyDecoration(normalizeDecoration(undefined))).toBe(true);
    expect(isEmptyDecoration(normalizeDecoration("x"))).toBe(true);
    expect(isEmptyDecoration(d)).toBe(false);
  });
  it("a colour is a plain CSS colour: nothing that loads or breaks out", () => {
    for ( const ok of ["#f80", "rgb(255, 128, 0)", "var(--my-color)", "color-mix(in srgb, red 40%, blue)", "gold"] ) expect(isSafeColor(ok), ok).toBe(true);
    for ( const bad of ["url(x.png)", "red; background: blue", "red}", "", null, "image-set(x)"] ) expect(isSafeColor(bad), String(bad)).toBe(false);
  });
  it("decorations merge: lists joined without doubles, the last colour wins", () => {
    const a = normalizeDecoration({ classes: ["a", "b"], color: "red", tooltip: ["1"], hide: ["hp"] });
    const b = normalizeDecoration({ classes: ["b", "c"], color: "blue", badges: [{ text: "x" }], hide: ["hp", "death"] });
    const m = mergeDecorations([a, null, b]);
    expect(m.classes).toEqual(["a", "b", "c"]);
    expect(m.color).toBe("blue");
    expect(m.tooltip).toEqual(["1"]);
    expect(m.badges).toHaveLength(1);
    expect(m.hide).toEqual(["hp", "death"]);
    expect(isEmptyDecoration(mergeDecorations([]))).toBe(true);
  });
  it("action state: booleans, a few reasons, a short badge", () => {
    expect(normalizeActionState(undefined)).toEqual({ hidden: false, disabled: false, active: false, reasons: [], badge: null });
    expect(normalizeActionState({ disabled: 1, reasons: ["Too far", 3, ""], badge: 12, active: "yes" }))
      .toEqual({ hidden: false, disabled: true, active: true, reasons: ["Too far"], badge: "12" });
  });
  it("choice options: an id and a label, no doubles; the value given back is the id as registered", () => {
    const options = normalizeOptions([
      { id: "fire", label: "Fire", color: "#f40", icon: "fa-solid fa-fire" },
      { id: 3, label: "Level 3", disabled: true },
      { id: "fire", label: "Again" }, { id: "x" }, { label: "no id" }, null
    ]);
    expect(options.map(o => o.id)).toEqual(["fire", "3"]);
    expect(options[1]).toMatchObject({ value: 3, disabled: true, img: null, hint: null });
    expect(normalizeOptions(null)).toEqual([]);
    expect(normalizeOptions(Array.from({ length: 40 }, (_, i) => ({ id: `o${i}`, label: "x" })))).toHaveLength(24);
  });
  it("menu entries: a label and an onClick", () => {
    const menu = normalizeMenu([{ label: "Put out", icon: "fa-solid fa-fire", onClick: noop }, { label: "no click" }, { onClick: noop }, null]);
    expect(menu).toHaveLength(1);
    expect(menu[0]).toMatchObject({ label: "Put out", icon: "fa-solid fa-fire", visible: null });
    expect(normalizeMenu(undefined)).toEqual([]);
  });
});
