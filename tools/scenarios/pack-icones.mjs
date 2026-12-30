/**
 * #49 (step B2): the table's icon and pointer pack (world setting `iconPack`, no window yet). On the « Arène de test », Sylaene's
 * Bar (her token controlled by the GM), « Common » tab; files of Foundry's own `icons/` folder:
 *  1. a pack set: Dash shows the pack's image in the Bar, the sheet's item keeps its image (nothing written); Dodge, whose pack
 *     file does not exist, keeps the Core's icon; the board's melee cursor is the pack's (routed path, hotspot), the others today's;
 *  2. the pack emptied: Dash's icon and the melee cursor back to today's, no cursor variable left on the root.
 * Played with the sets « Original Alpha » and « Core icons » (nothing set by the built-in sets: `jeux-de-curseurs.mjs` and `jeux-d-icones.mjs` play those).
 * Restored: the settings as they were, the tab, the token's control.
 * Needs a Core with `api.ui.cursorKinds()` (#417, Core 7fc11d62 or later); without it the cursor checks are not applicable.
 */
const UI_ID = "darsh-dnd-ui";
const PACK = {
  format: "darsh-dnd-ui-icon-pack", version: 1,
  actions: { dash: "icons/svg/explosion.svg", dodge: "icons/svg/no-such-file.svg" },
  cursors: { melee: { image: "icons/svg/sword.svg", x: 4, y: 6 } }
};

const PRELUDE = `
  const bar = game.modules.get("${UI_ID}").api.bar;
  const el = bar.element;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const click = target => target?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const basic = key => bar.actor?.items.find(i => i.flags?.["dnd5e-combat"]?.basicAction === key) ?? null;
  const cellImg = item => el.querySelector('.ddu-cell[data-ref="Item.' + item?.id + '"] img')?.getAttribute("src") ?? null;
  const cursor = kind => { document.body.dataset.dnd5eCombatCursor = kind; const c = getComputedStyle(document.getElementById("board")).cursor;
    delete document.body.dataset.dnd5eCombatCursor; return c; };
  const read = () => ({
    dash: cellImg(basic("dash")), dashItem: basic("dash")?.img ?? null, dodge: cellImg(basic("dodge")), dodgeItem: basic("dodge")?.img ?? null,
    melee: cursor("melee"), ranged: cursor("ranged"), move: cursor("move"),
    variables: [...document.documentElement.style].filter(p => p.startsWith("--dnd5e-combat-cursor-"))
  });
`;

export default {
  name: "Combat UI pack (#49, B2): the table's pack changes the Bar's basic-action icons and the board's cursors, emptied it gives them back",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const druid = await ctx.token("Sylaene");
    const before = await script(`return { has: game.settings.settings.has("${UI_ID}.iconPack"), value: game.settings.settings.has("${UI_ID}.iconPack") ? game.settings.get("${UI_ID}", "iconPack") : null,
      mine: game.settings.get("${UI_ID}", "cursorSetMine"), icons: game.settings.get("${UI_ID}", "iconSetMine"), kinds: !!game.modules.get("dnd5e-combat")?.api?.ui?.cursorKinds };`);
    ctx.log(`before: ${JSON.stringify(before)}`);
    ctx.restore(() => script(`
      if ( args.before?.has ) await game.settings.set("${UI_ID}", "iconPack", args.before.value ?? {});
      await game.settings.set("${UI_ID}", "cursorSetMine", args.before?.mine ?? "");
      await game.settings.set("${UI_ID}", "iconSetMine", args.before?.icons ?? "");
      canvas.tokens.releaseAll();
      return true;`, { before }));

    const shown = await script(`
      await game.settings.set("${UI_ID}", "cursorSetMine", "alpha");
      await game.settings.set("${UI_ID}", "iconSetMine", "core");
      await pause(800);
      canvas.tokens.releaseAll();
      canvas.tokens.get(args.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( el.querySelector(".ddu-cell[data-ref]") ) break;
      click(el.querySelector('.ddu-tab[data-tab="common"]'));
      await pause(300);
      return read();`, { id: druid.id });
    ctx.log(`today: ${JSON.stringify(shown)}`);
    if ( !ctx.expect(!!shown?.dash && !!shown.dodge, `Sylaene's Bar shows Dash and Dodge (${shown?.dash}, ${shown?.dodge})`) ) return;

    // 1. A pack set.
    const set = await script(`
      try { await game.settings.set("${UI_ID}", "iconPack", args.pack); } catch ( err ) { return { error: err.message }; }
      await pause(1500);
      click(el.querySelector('.ddu-tab[data-tab="common"]'));
      await pause(300);
      return read();`, { pack: PACK });
    ctx.log(`1. pack set: ${JSON.stringify(set)}`);
    ctx.expect(before?.has && !set?.error, `1. the world setting iconPack exists (${set?.error ?? ""})`);
    ctx.expect(/(^|\/)icons\/svg\/explosion\.svg$/.test(set?.dash ?? ""), `1. Dash shows the pack's image in the Bar (${set?.dash})`);
    ctx.expect(set?.dashItem === shown.dashItem, `1. the item keeps its own image: nothing written (${set?.dashItem})`);
    ctx.expect(set?.dodge === shown.dodge, `1. Dodge, whose pack file does not exist, keeps the Core's icon (${set?.dodge})`);
    if ( before?.kinds ) {
      ctx.expect(/\/icons\/svg\/sword\.svg"\) 4 6, crosshair$/.test(set?.melee ?? ""), `1. the board's melee cursor is the pack's (${set?.melee})`);
      ctx.expect((set?.ranged === shown.ranged) && (set?.move === shown.move), "1. the other cursors are today's");
      ctx.expect(set?.variables?.join() === "--dnd5e-combat-cursor-melee", `1. one variable on the root (${set?.variables})`);
    } else ctx.log("1. the Core has no api.ui.cursorKinds: cursor checks not applicable");

    // 2. The pack emptied.
    const empty = await script(`
      await game.settings.set("${UI_ID}", "iconPack", {});
      await pause(1000);
      click(el.querySelector('.ddu-tab[data-tab="common"]'));
      await pause(300);
      return read();`);
    ctx.log(`2. pack emptied: ${JSON.stringify(empty)}`);
    ctx.expect(empty?.dash === shown.dash, `2. Dash's icon back to the Core's (${empty?.dash})`);
    ctx.expect((empty?.melee === shown.melee) && !empty?.variables?.length, `2. the melee cursor back to today's, no variable left (${empty?.melee})`);
  }
};
