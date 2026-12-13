/**
 * The follow camera off by default (owner's order of 2026-12-13, kept for the Core's future Cinematic level), played on the
 * bench's GM client with Sylaene's token controlled.
 *  1. A client that never chose (no stored key): `cameraFollow` reads false.
 *  2. Off: the token moved 3 squares inside the view, the view does not move.
 *  3. Off: the token moved far out of the view, the core's own pan is back (client/canvas/placeables/token.mjs:4074, panCanvas):
 *     the view moves towards it.
 *  4. A stored true: the token moved 3 squares inside the view, the view follows it.
 * Restored: the raw key `cameraFollow`, the token's place, the view.
 */
const UI_ID = "darsh-dnd-ui";

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const view = () => ({ x: Math.round(canvas.stage.pivot.x), y: Math.round(canvas.stage.pivot.y) });
  const token = () => canvas.tokens.get(args.id);
  const centre = async () => { canvas.pan({ ...token().center, scale: 1 }); await pause(300); return view(); };
  const moveBy = async (dx, dy) => {
    const d = token().document, size = canvas.grid.size;
    await d.update({ x: d.x + dx * size, y: d.y + dy * size }); await pause(2500);
    return { view: view(), token: { x: Math.round(token().center.x), y: Math.round(token().center.y) } };
  };
  // Squares towards the side of the scene with the most room (so a far move stays on the scene).
  const roomward = () => { const r = canvas.dimensions.sceneRect, c = token().center;
    return (r.right - c.x) > (c.x - r.left) ? 1 : -1; };
`;

export default {
  name: "Combat UI: the follow camera off by default — a fresh client does not follow, the core's pan is back, a stored true follows",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const script = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args: { id: druid.id, ...args }, waitMs: 30000 }))?.result;

    // 1. A client that never chose.
    const s1 = await script(`
      const storage = game.settings.storage.get("client");
      const before = { raw: storage.getItem("${UI_ID}.cameraFollow"), x: token().document.x, y: token().document.y, view: view() };
      storage.removeItem("${UI_ID}.cameraFollow");
      canvas.tokens.releaseAll(); token().control({ releaseOthers: true }); await pause(300);
      return { before, value: game.settings.get("${UI_ID}", "cameraFollow") };`);
    ctx.restore(async () => {
      await script(`
        const storage = game.settings.storage.get("client");
        if ( args.raw === null ) storage.removeItem("${UI_ID}.cameraFollow"); else storage.setItem("${UI_ID}.cameraFollow", args.raw);
        await token().document.update({ x: args.x, y: args.y }, { animate: false, pan: false });
        canvas.pan(args.view); canvas.tokens.releaseAll(); return true;`, s1?.before ?? {});
    });
    ctx.log(`1. ${JSON.stringify(s1)}`);
    ctx.expect(s1?.value === false, `1. a client that never chose: cameraFollow reads ${s1?.value}`);

    // 2. Off: a short move inside the view.
    const s2 = await script(`const start = await centre(); const after = await moveBy(3 * roomward(), 0); return { start, ...after };`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2 && Math.abs(s2.view.x - s2.start.x) <= 2 && Math.abs(s2.view.y - s2.start.y) <= 2,
      `2. off, the token moved 3 squares inside the view: the view stays (${s2?.start?.x} → ${s2?.view?.x})`);

    // 3. Off: a far move out of the view, the core pans.
    const s3 = await script(`
      const start = await centre(); const squares = Math.ceil(window.innerWidth / canvas.grid.size);
      const after = await moveBy(squares * roomward(), 0); return { start, squares, ...after };`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3 && Math.abs(s3.view.x - s3.start.x) > 200,
      `3. off, the token moved ${s3?.squares} squares out of the view: the core's own pan moves the view (${s3?.start?.x} → ${s3?.view?.x})`);

    // 4. A stored true follows.
    const s4 = await script(`
      await game.settings.set("${UI_ID}", "cameraFollow", true);
      const start = await centre(); const after = await moveBy(-3 * roomward(), 0);
      return { start, value: game.settings.get("${UI_ID}", "cameraFollow"), ...after };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(s4?.value === true && Math.abs(s4.view.x - s4.token.x) <= 8 && Math.abs(s4.view.x - s4.start.x) > 100,
      `4. a stored true: the view follows the token (view ${s4?.start?.x} → ${s4?.view?.x}, token at ${s4?.token?.x})`);
  }
};
