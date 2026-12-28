/**
 * The Bar writes a layout 250 ms after the change. A summon dismissed meanwhile takes its actor along: nothing is written on it (the
 * server refused, « undefined id » in the GM's console).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../module/scripts/apps/bar-weapons.mjs", () => ({ BarWeapons: class { constructor(_bar, _popups, host) { this.host = host; } } }));
vi.mock("../module/scripts/apps/bar-drag.mjs", () => ({ BarDrag: class { constructor(bar, _weapons, host) { bar.testHost = host; } } }));

const listener = { addEventListener() {}, removeEventListener() {} };
const fakeElement = () => ({ ...listener, style: { setProperty() {} }, classList: { toggle() {} }, querySelector: () => null });

let Bar, late;
beforeEach(async () => {
  late = [];
  globalThis.document = { ...listener, createElement: fakeElement, getElementById: () => null };
  globalThis.window = { ...listener };
  globalThis.foundry = { utils: { debounce: fn => (...args) => { late.push(() => fn(...args)); } }, applications: { api: { ApplicationV2: class {} } } };
  globalThis.game = { user: { isGM: true }, i18n: { localize: k => k, format: k => k }, settings: { get: () => false }, modules: new Map() };
  ({ Bar } = await import("../module/scripts/apps/bar.mjs"));
});
afterEach(() => { for ( const key of ["document", "window", "foundry", "game"] ) delete globalThis[key]; });

/** A layout saved by the Bar of `actor`; what happens before the delayed write; then the write. */
async function saved(actor, meanwhile=() => {}) {
  const bar = new Bar();
  const layout = {};
  Object.assign(bar, { actor, layout, host: { host: actor, key: null, form: null } });
  bar.testHost.save(layout);
  expect(bar.pending).toBe(true);
  meanwhile();
  for ( const write of late ) await write();
  return bar;
}
const summon = () => {
  const tokens = new Map([["weapon", {}]]);
  return { tokens, actor: { isOwner: true, token: { id: "weapon", parent: { tokens } }, setFlag: vi.fn(async () => {}) } };
};

describe("the delayed write of a layout", () => {
  it("its token deleted meanwhile: nothing is written, and the Bar waits for no write", async () => {
    const { actor, tokens } = summon();
    const bar = await saved(actor, () => tokens.delete("weapon"));
    expect(actor.setFlag).not.toHaveBeenCalled();
    expect(bar.pending).toBe(false);
  });

  it("opposite: its token still there, the layout is written", async () => {
    const { actor } = summon();
    const bar = await saved(actor);
    expect(actor.setFlag).toHaveBeenCalledWith("darsh-dnd-ui", "layout", {});
    expect(bar.pending).toBe(false);
  });

  it("opposite: an actor of the world has no token of its own, its layout is written", async () => {
    const actor = { isOwner: true, token: null, setFlag: vi.fn(async () => {}) };
    await saved(actor);
    expect(actor.setFlag).toHaveBeenCalledOnce();
  });
});
