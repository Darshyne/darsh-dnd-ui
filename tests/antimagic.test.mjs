import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useFromBar } from "../module/scripts/adapter/engine.mjs";

/**
 * §65: a spell cast from the bar goes through the engine (`api.antimagic.use`) — in an antimagic field, dnd5e refuses it without a hook,
 * the engine offers "do it anyway" and warns the GM. Without that engine (dormant, too old), dnd5e as is.
 */
describe("§65 : barre et champ antimagie", () => {
  let api;
  const setEngine = (active, extra={}) => {
    api = { active, ...extra };
    globalThis.game = { modules: { get: id => (id === "dnd5e-combat" ? { active: true, api } : undefined) } };
  };
  const subject = () => ({ use: vi.fn(async () => "dnd5e") });

  beforeEach(() => setEngine(true));
  afterEach(() => { delete globalThis.game; });

  it("moteur actif avec api.antimagic.use : tout passe par lui, mêmes arguments", async () => {
    const use = vi.fn(async () => "moteur");
    setEngine(true, { antimagic: { use } });
    const activity = subject();
    const usage = { event: null, spell: { slot: "spell3" } };
    expect(await useFromBar(activity, usage, { configure: false })).toBe("moteur");
    expect(use).toHaveBeenCalledWith(activity, usage, { configure: false }, {});
    expect(activity.use).not.toHaveBeenCalled();
  });

  it("moteur sans api.antimagic (plus ancien) : dnd5e directement", async () => {
    const activity = subject();
    expect(await useFromBar(activity, { event: null })).toBe("dnd5e");
    expect(activity.use).toHaveBeenCalledWith({ event: null }, {}, {});
  });

  it("moteur en veille : dnd5e directement, même si l'API existe", async () => {
    const use = vi.fn();
    setEngine(false, { antimagic: { use } });
    const item = subject();
    await useFromBar(item, { event: null });
    expect(use).not.toHaveBeenCalled();
    expect(item.use).toHaveBeenCalled();
  });
});
