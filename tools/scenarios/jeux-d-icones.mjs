/**
 * The built-in sets of basic-action icons, read in the cells the Bar draws (« Common » tab), on the GM's client (Sylaene's token, « Arène de
 * test ») and on a player's (« claude player », their own character's Bar).
 *  1. nobody chose: « Scratched Quill » in both Bars, the items on the sheets keep their own image;
 *  2. the GM chooses « Core icons » for the table in the window: nothing before « Save », then every basic action shows its item's own image
 *     in both Bars, without a reload; « Scratched Quill » again: the quill icons are back;
 *  3. the table's pack: its Dash image wins over the set; its Dodge file does not exist: the set's icon shows, not a broken image;
 *  4. the player's window: the table's list is locked, their own choice « Core icons » gives back the first icons (but the pack's), the
 *     GM's Bar does not change.
 * Put back: the settings on both clients, this user's interface theme, the token's control.
 *
 * Bench: `npm run banc:passe -- --banc auto --module darsh-dnd-ui "<worktree>" "<this file>"`. Screenshots with `DAS_CAPTURE_DIR`.
 */
import { capture } from "./groupe-compagnons.mjs";

const UI_ID = "darsh-dnd-ui";
const PACK = { actions: { dash: "icons/svg/explosion.svg", dodge: "icons/svg/no-such-file.svg" } };

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const { IconPackEditor } = await import("/modules/${UI_ID}/scripts/apps/icon-pack-editor.mjs");
  const app = () => foundry.applications.instances.get("ddu-pack-editor");
  const field = name => app()?.element.querySelector('[name="' + name + '"]');
  const open = async () => { await app()?.close(); new IconPackEditor().render(true); for ( let i = 0; i < 30 && !app()?.rendered; i++ ) await pause(100); await pause(500); };
  const put = async (name, value) => { const f = field(name); f.value = value; f.dispatchEvent(new Event("change", { bubbles: true })); await pause(500); };
  const press = async action => { app().element.querySelector('[data-action="' + action + '"]').click(); await pause(1500); };
  const write = (key, value) => game.settings.set("${UI_ID}", key, value);
  const bar = game.modules.get("${UI_ID}").api.bar;
  const read = async () => {
    bar.element.querySelector('.ddu-tab[data-tab="common"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await pause(500);
    const cells = {};
    for ( const item of bar.actor?.items ?? [] ) {
      const key = item.flags?.["dnd5e-combat"]?.basicAction;
      const img = key && bar.element.querySelector('.ddu-cell[data-ref="Item.' + item.id + '"] img');
      if ( !img ) continue;
      await img.decode().catch(() => {});
      cells[key] = { shown: img.getAttribute("src"), item: item._source.img, drawn: img.naturalWidth > 0 };
    }
    return cells;
  };
`;

const isPen = (key, cell) => !!cell?.shown?.endsWith(`modules/${UI_ID}/assets/actions/pen/${key}.png`);
const isOwn = (key, cell) => !!cell?.shown?.endsWith(cell.item);

export default {
  name: "Combat UI action icon sets: the table's, a browser's own, a pack's icon on top, a missing file (GM and player)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const gm = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const player = (code, args = {}) => ctx.asPlayer(`${PRELUDE}\n${code}`, args);
    const holds = (cells, test, what, skip = []) => {
      const keys = Object.keys(cells ?? {}).filter(k => !skip.includes(k)), wrong = keys.filter(k => !test(k, cells[k]) || !cells[k].drawn);
      ctx.expect(keys.length >= 2 && !wrong.length, `${what} (${keys.length} cells${wrong.map(k => `; ${k}: ${cells[k].shown}`).join("")})`);
    };
    const shot = async (name, asPlayer) => { const file = await capture(name, asPlayer).catch(err => err.message); if ( file ) ctx.log(`screenshot: ${file}`); };

    const KEEP = `const get = key => game.settings.get("${UI_ID}", key); return { iconSet: get("iconSet"), iconPack: get("iconPack"), iconSetMine: get("iconSetMine"), iconPacks: get("iconPacks") };`;
    const was = { gm: await gm(KEEP), player: await player(KEEP) };
    const own = `await app()?.close(); await write("iconSetMine", args.iconSetMine); await write("iconPacks", args.iconPacks);`;
    ctx.restore(() => gm(`${own} await write("iconSet", args.iconSet); await write("iconPack", args.iconPack); canvas.tokens.releaseAll(); return true;`, was.gm));
    const druid = await ctx.token("Sylaene");
    const FRESH = `await write("iconSetMine", ""); await write("iconPacks", {});`;
    await gm(`${FRESH} await write("iconSet", ""); await write("iconPack", {});
      canvas.tokens.releaseAll(); canvas.tokens.get(args.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( bar.element.querySelector(".ddu-cell[data-ref]") ) break;
      return true;`, { id: druid.id });
    await player(`${FRESH} await pause(1000); return true;`);

    // The player's client is closed before the restorations run: its own settings are put back at the end of the steps.
    try { await this.steps(ctx, { gm, player, holds, shot }); }
    finally { await player(`${own} return true;`, was.player); }
  },

  async steps(ctx, { gm, player, holds, shot }) {
    // 1. Nobody chose.
    const first = await gm("return read();");
    holds(first, isPen, "1. GM: the quill icons by default");
    ctx.expect(Object.values(first ?? {}).every(c => !c.item.includes("/actions/pen/")), "1. the items keep their own image: nothing written");
    holds(await player("return read();"), isPen, "1. player: the quill icons by default");

    // 2. The GM's window.
    const draft = await gm(`await open(); const start = { table: field("setIconTable").value, mine: field("setIconMine").value, locked: field("setIconTable").disabled,
        strips: app().element.querySelectorAll(".ddu-pack-editor__set--icons img").length };
      const strip = [...app().element.querySelectorAll(".ddu-pack-editor__set--icons img")]; await Promise.all(strip.map(i => i.decode().catch(() => {})));
      const rows = app().element.querySelectorAll("img.ddu-pack-editor__icon").length;
      return { start, strip: strip.filter(i => i.naturalWidth === 128).length, rows };`);
    ctx.expect(draft?.start?.table === "pen" && draft.start.mine === "" && !draft.start.locked, `2. the window starts on the quill icons (${JSON.stringify(draft?.start)})`);
    ctx.expect(draft?.strip === 20 && draft.rows === 10, `2. the ten icons are shown for the table, for this browser and in the list below (${draft?.strip}, ${draft?.rows})`);
    const THEME = 'await game.settings.set("dnd5e-combat", "uiThemeUser", args.theme); await pause(1000); return true;';
    const themeUser = await gm('return game.settings.get("dnd5e-combat", "uiThemeUser");');
    ctx.restore(() => gm(THEME, { theme: themeUser }));
    for ( const mode of ["light", "dark"] ) { await gm(THEME, { theme: `dnd5e-${mode}` }); await shot(`icon-sets-window-${mode}`); }
    const chosen = await gm(`await put("setIconTable", "core"); return { stored: game.settings.get("${UI_ID}", "iconSet"), cells: await read() };`);
    ctx.expect(chosen?.stored === "", "2. nothing written before « Save »");
    holds(chosen?.cells, isPen, "2. nothing changed in the Bar before « Save »");
    holds(await gm(`await press("save"); return read();`), isOwn, "2. saved: the Core's icons in the GM's Bar");
    holds(await player("await pause(800); return read();"), isOwn, "2. and in the player's, without a reload");
    holds(await gm(`await open(); await put("setIconTable", "pen"); await press("save"); return read();`), isPen, "2. the quill icons again in the GM's Bar");
    holds(await player("await pause(800); return read();"), isPen, "2. and in the player's");
    // The windows other modules opened at the start would hide the Bar on the pictures; the Bar itself fades with the mouse away.
    const windows = value => gm(`for ( const w of foundry.applications.instances.values() ) if ( w.hasFrame && w.element ) w.element.style.visibility = args.value;
      bar.element.style.opacity = args.value ? "1" : ""; return true;`, { value });
    await windows("hidden");
    for ( const mode of ["light", "dark"] ) { await gm(THEME, { theme: `dnd5e-${mode}` }); await shot(`icon-sets-bar-${mode}`); }
    await windows("");
    await gm(THEME, { theme: themeUser });
    await shot("icon-sets-bar-player", true);

    // 3. A pack over the set.
    const packed = [await gm(`await write("iconPack", args.pack); await pause(1000); return read();`, { pack: PACK }), await player("await pause(800); return read();")];
    for ( const [i, who] of ["GM", "player"].entries() ) {
      ctx.expect(!!packed[i]?.dash?.shown.endsWith(PACK.actions.dash), `3. ${who}: the pack's Dash wins (${packed[i]?.dash?.shown})`);
      ctx.expect(isPen("dodge", packed[i]?.dodge) && packed[i].dodge.drawn, `3. ${who}: Dodge, whose pack file does not exist, shows the set's (${packed[i]?.dodge?.shown})`);
      holds(packed[i], isPen, `3. ${who}: the others stay the set's`, ["dash"]);
    }

    // 4. The player's own choice.
    const theirs = await player(`await open(); const locked = field("setIconTable").disabled; await put("setIconMine", "core"); await press("save"); return { locked, cells: await read() };`);
    ctx.expect(theirs?.locked === true, "4. player: the table's list is locked");
    holds(theirs?.cells, isOwn, "4. player: the Core's icons back in one choice", ["dash"]);
    holds(await gm("return read();"), isPen, "4. the GM's Bar does not change", ["dash"]);
  }
};
