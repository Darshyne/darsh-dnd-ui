import { describe, it, expect, beforeAll, afterAll } from "vitest";

/**
 * §54: roll requests open one at a time, in a queue. A failing window must not take the following ones with it: the engine
 * considers a request whose promise is rejected as answered, without a roll.
 */
describe("§54 : file des fenêtres de jet", () => {
  let ask;

  beforeAll(async () => {
    const handlers = new Map();
    globalThis.Hooks = { on: (hook, fn) => handlers.set(hook, fn) };
    globalThis.game = { settings: { get: () => true } };
    const { registerRollWindow } = await import("../module/scripts/runtime/roll-window.mjs");
    registerRollWindow();
    ask = prompt => { handlers.get("dnd5e-combat.groupRollPrompt")(prompt); return prompt.result; };
  });
  afterAll(() => {
    for ( const k of ["Hooks", "game"] ) delete globalThis[k];
  });

  /** A request the window cannot open. */
  const broken = () => ({ get actor() { throw new Error("demande illisible"); } });
  /** A request whose delay passed during the wait: no window, null outcome. */
  const expired = () => ({ signal: { aborted: true } });

  it("une demande dont le délai est passé ne s'ouvre pas", async () => {
    await expect(ask(expired())).resolves.toBe(null);
  });

  it("une fenêtre qui échoue : sa demande le voit, les suivantes s'ouvrent quand même", async () => {
    const first = ask(broken());
    const second = ask(expired());
    await expect(first).rejects.toThrow("demande illisible");
    await expect(second).resolves.toBe(null);
    await expect(ask(expired())).resolves.toBe(null);
  });
});
