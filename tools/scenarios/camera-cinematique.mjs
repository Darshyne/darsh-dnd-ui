/**
 * The follow camera on by default at the Core's Cinematic automation level only (owner's go of 2026-12-13, dnd5e-combat#423),
 * declared through `api.settings.registerWindow`'s `levelDefaults`. Played on the bench's GM client with Sylaene's token controlled.
 *  1. Full, client reloaded, nothing stored: `cameraFollow` reads false.
 *  2. Cinematic, client reloaded, nothing stored: it reads true (the registered default too), and a token moved 3 squares inside
 *     the view is followed by the view.
 *  3. Cinematic, a stored false, client reloaded: it stays false (still stored).
 * Restored: the automation level it found (with a reload), the raw key `cameraFollow`, the token's place, the view.
 */
const UI_ID = "darsh-dnd-ui";
const CORE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const view = () => ({ x: Math.round(canvas.stage.pivot.x), y: Math.round(canvas.stage.pivot.y) });
  const token = () => canvas.tokens.get(args.id);
  const storage = game.settings.storage.get("client");
  const key = "${UI_ID}.cameraFollow";
  const state = () => ({ stored: storage.getItem(key) !== null, value: game.settings.get("${UI_ID}", "cameraFollow"),
    default: game.settings.settings.get(key)?.default });
`;

export default {
  name: "Combat UI: the follow camera on by default at the Cinematic level, off at Full, a stored false kept (dnd5e-combat#423)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const script = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args: { id: druid.id, ...args }, waitMs: 30000 }))?.result;
    const api = (fn, args = {}) => ctx.call("call-module-api", { moduleId: CORE_ID, fn, args, waitMs: 5000 }).then(r => r?.result).catch(() => null);
    const reload = async () => {   // the GM client's F5, back with a new boot time (as the Core's niveau-cinematique-defauts)
      const before = await api("status");
      await api("reload");
      for ( let i = 0; i < 45; i++ ) {
        await pause(2000);
        const now = await api("status");
        if ( now?.ready && (now.bootedAt !== before?.bootedAt) ) { await pause(2000); return true; }
      }
      return false;
    };
    const setLevel = value => script(`await game.settings.set("${CORE_ID}", "automationLevel", args.value); return true;`, { value });

    const found = (await ctx.engine("setting", { key: "automationLevel" }))?.now ?? "full";
    const before = await script(`return { raw: storage.getItem(key), x: token().document.x, y: token().document.y, view: view() };`);
    if ( !ctx.expect(before && ("raw" in before), `the starting state is read (${JSON.stringify(before)})`) ) return;
    ctx.log(`found: level ${found}, ${JSON.stringify(before)}`);
    ctx.restore(async () => {
      await setLevel(found).catch(() => {});
      await reload();
      await script(`
        if ( args.raw === null ) storage.removeItem(key); else storage.setItem(key, args.raw);
        await token().document.update({ x: args.x, y: args.y }, { animate: false, pan: false });
        canvas.pan(args.view); canvas.tokens.releaseAll(); return true;`, before).catch(() => {});
    });

    // 1. Full, nothing stored.
    await setLevel("full");
    ctx.expect(await reload(), "1. the GM client is back after the reload");
    const s1 = await script(`storage.removeItem(key); return state();`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    ctx.expect(s1?.stored === false && s1.value === false, `1. Full, nothing stored: cameraFollow reads ${s1?.value}`);

    // 2. Cinematic, nothing stored: on, and the view follows.
    await setLevel("cinematic");
    ctx.expect(await reload(), "2. the GM client is back after the reload");
    const s2 = await script(`
      const read = state();
      canvas.tokens.releaseAll(); token().control({ releaseOthers: true });
      canvas.pan({ ...token().center, scale: 1 }); await pause(300);
      const start = view(), r = canvas.dimensions.sceneRect, c = token().center;
      const dx = ((r.right - c.x) > (c.x - r.left) ? 1 : -1) * 3 * canvas.grid.size;
      await token().document.update({ x: token().document.x + dx }); await pause(2500);
      return { ...read, start, view: view(), token: Math.round(token().center.x) };`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2?.stored === false && s2.value === true && s2.default === true,
      `2. Cinematic, nothing stored: cameraFollow reads ${s2?.value} (default ${s2?.default})`);
    ctx.expect(s2 && Math.abs(s2.view.x - s2.token) <= 8 && Math.abs(s2.view.x - s2.start.x) > 100,
      `2. Cinematic: the view follows the token (view ${s2?.start?.x} → ${s2?.view?.x}, token at ${s2?.token})`);

    // 3. Cinematic, a stored false survives a reload.
    await script(`await game.settings.set("${UI_ID}", "cameraFollow", false); return true;`);
    ctx.expect(await reload(), "3. the GM client is back after the reload");
    const s3 = await script(`return state();`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3?.stored === true && s3.value === false, `3. Cinematic, a stored false: cameraFollow reads ${s3?.value} (stored ${s3?.stored})`);
  }
};
