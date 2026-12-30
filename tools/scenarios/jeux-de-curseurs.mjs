/**
 * The built-in cursor sets, on the GM's client and on a player's (« claude player », opened by the bench). No token needed: the probe
 * sets the body attribute the Core's pointer would set, and reads the board's cursor for each of the seven kinds.
 *  1. nobody chose: « Old Gold » on both clients, each image served by Foundry at its size, its hotspot and the Core's keyword kept;
 *  2. the GM chooses « Bone White » for the table in the window: nothing before « Save », then both clients, without a reload;
 *  3. a cursor customised in the table's pack wins over the set, on both clients, the others stay the set's;
 *  4. the player's window: the table's list is locked, their own choice « Original Alpha » gives back the Core's cursors (no variable
 *     left but the pack's), the GM's client does not change; « Same as the table » undoes it;
 *  5. the GM's « Defaults » empties the pack and leaves the set alone; « Original Alpha » for the table: the first cursors everywhere.
 * Put back: the four settings on both clients, this user's interface theme.
 *
 * Bench: `npm run banc:passe -- --banc auto --module darsh-dnd-ui "<worktree>" "<this file>"`. Screenshots with `DAS_CAPTURE_DIR`.
 */
import { capture } from "./groupe-compagnons.mjs";

const UI_ID = "darsh-dnd-ui";
const FILES = { move: "move", stairs: "stairs", melee: "melee", ranged: "ranged", spell: "spell", outOfRange: "out-of-range", invalid: "invalid" };

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const { IconPackEditor } = await import("/modules/${UI_ID}/scripts/apps/icon-pack-editor.mjs");
  const app = () => foundry.applications.instances.get("ddu-pack-editor");
  const field = name => app()?.element.querySelector('[name="' + name + '"]');
  const open = async () => { await app()?.close(); new IconPackEditor().render(true); for ( let i = 0; i < 30 && !app()?.rendered; i++ ) await pause(100); await pause(500); };
  const put = async (name, value) => { const f = field(name); f.value = value; f.dispatchEvent(new Event("change", { bubbles: true })); await pause(500); };
  const press = async action => { app().element.querySelector('[data-action="' + action + '"]').click(); await pause(1200); };
  const write = (key, value) => game.settings.set("${UI_ID}", key, value);
  const read = () => {
    const board = document.getElementById("board"), before = document.body.dataset.dnd5eCombatCursor, cursors = {};
    for ( const kind of ${JSON.stringify(Object.keys(FILES))} ) { document.body.dataset.dnd5eCombatCursor = kind; cursors[kind] = getComputedStyle(board).cursor; }
    if ( before ) document.body.dataset.dnd5eCombatCursor = before; else delete document.body.dataset.dnd5eCombatCursor;
    return { cursors, variables: [...document.documentElement.style].filter(p => p.startsWith("--dnd5e-combat-cursor-")).length };
  };
`;

/** The kinds whose cursor is not the expected set's image (`skip`: customised kinds). */
const strangers = (state, set, skip = []) => Object.entries(FILES).filter(([kind]) => !skip.includes(kind)).filter(([kind, file]) => {
  const wanted = (set === "alpha") ? `/modules/dnd5e-combat/assets/cursors/${file}.svg")` : `/modules/${UI_ID}/assets/cursors/${set}/${file}.png")`;
  return !new RegExp(`^url\\([^,]*\\) \\d+ \\d+, (pointer|crosshair|not-allowed)$`).test(state?.cursors?.[kind] ?? "") || !state.cursors[kind].includes(wanted);
}).map(([kind]) => `${kind}: ${state?.cursors?.[kind]}`);

export default {
  name: "Combat UI cursor sets: the table's, a browser's own, a customised cursor on top, back to the first ones (GM and player)",
  players: true,

  async run(ctx) {
    const gm = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const player = (code, args = {}) => ctx.asPlayer(`${PRELUDE}\n${code}`, args);
    const holds = (state, set, what, skip) => { const s = strangers(state, set, skip); ctx.expect(!s.length, `${what}${s.length ? ` (${s.join(" | ")})` : ""}`); };
    const shot = async (name, asPlayer) => { const file = await capture(name, asPlayer).catch(err => err.message); if ( file ) ctx.log(`screenshot: ${file}`); };

    const KEEP = `return { set: game.settings.get("${UI_ID}", "cursorSet"), pack: game.settings.get("${UI_ID}", "iconPack"), mine: game.settings.get("${UI_ID}", "cursorSetMine"),
      packs: game.settings.get("${UI_ID}", "iconPacks") };`;
    const was = { gm: await gm(KEEP), player: await player(KEEP) };
    // The player's client is closed before the restorations run: its own settings are put back at the end of the steps.
    const own = `await app()?.close(); await write("cursorSetMine", args.mine); await write("iconPacks", args.packs);`;
    ctx.restore(async () => {
      await gm(`${own} await write("cursorSet", args.set); await write("iconPack", args.pack); return true;`, was.gm);
    });
    const FRESH = `await write("cursorSetMine", ""); await write("iconPacks", {});`;
    await gm(`${FRESH} await write("cursorSet", ""); await write("iconPack", {}); return true;`);
    await player(`${FRESH} await pause(800); return true;`);

    try { await this.steps(ctx, { gm, player, holds, shot }); }
    finally { await player(`${own} return true;`, was.player); }
  },

  async steps(ctx, { gm, player, holds, shot }) {
    // 1. Nobody chose.
    const served = await gm(`const out = read(); out.sizes = [];
      for ( const value of Object.values(out.cursors) ) { const img = new Image(); img.src = value.match(/url\\("([^"]+)"\\)/)?.[1] ?? ""; await img.decode().catch(() => {}); out.sizes.push(img.naturalWidth + "x" + img.naturalHeight); }
      return out;`);
    holds(served, "gold", "1. GM: « Old Gold » by default");
    ctx.expect(served?.sizes?.length === 7 && served.sizes.every(s => s === "40x40"), `1. the seven images are served, 40 × 40 (${served?.sizes})`);
    holds(await player("return read();"), "gold", "1. player: « Old Gold » by default");

    // 2. The GM's window.
    const draft = await gm(`await open(); const first = { table: field("setTable").value, mine: field("setMine").value, locked: field("setTable").disabled,
        images: app().element.querySelectorAll(".ddu-pack-editor__set:not(.ddu-pack-editor__set--icons) img").length,
        kinds: (await import("/modules/${UI_ID}/scripts/adapter/cursors.mjs")).boardCursorKinds().length };
      await put("setTable", "bone");
      return { first, ...read(), stored: game.settings.get("${UI_ID}", "cursorSet"), rowPreview: app().element.querySelector(".ddu-pack-editor__cursor img").getAttribute("src") };`);
    ctx.expect(draft?.first?.table === "gold" && draft.first.mine === "" && !draft.first.locked && (draft.first.images === 2 * draft.first.kinds) && (draft.first.kinds >= 7), `2. the window shows the two choices and their cursors (${JSON.stringify(draft?.first)})`);
    ctx.expect(/cursors\/bone\//.test(draft?.rowPreview ?? ""), `2. the cursors listed below follow the choice (${draft?.rowPreview})`);
    ctx.expect(draft?.stored === "", "2. nothing written before « Save »");
    holds(draft, "gold", "2. nothing changed on the board before « Save »");
    // The suite's light and dark themes (Core), this user's.
    const THEME = 'await game.settings.set("dnd5e-combat", "uiThemeUser", args.theme); await pause(1000); return true;';
    const themeUser = await gm('return game.settings.get("dnd5e-combat", "uiThemeUser");');
    ctx.restore(() => gm(THEME, { theme: themeUser }));
    for ( const mode of ["light", "dark"] ) { await gm(THEME, { theme: `dnd5e-${mode}` }); await shot(`cursor-sets-gm-${mode}`); }
    await gm(THEME, { theme: themeUser });
    holds(await gm(`await press("save"); return read();`), "bone", "2. saved: « Bone White » on the GM's client");
    holds(await player("await pause(500); return read();"), "bone", "2. and on the player's, without a reload");

    // 3. A customised cursor.
    const PACK = { cursors: { melee: { image: "icons/vtt.png", x: 4, y: 6 } } };
    const custom = [await gm(`await write("iconPack", args.pack); await pause(800); return read();`, { pack: PACK }), await player("await pause(500); return read();")];
    for ( const [i, who] of ["GM", "player"].entries() ) {
      ctx.expect(/\/icons\/vtt\.png"\) 4 6, crosshair$/.test(custom[i]?.cursors?.melee ?? ""), `3. ${who}: the customised cursor wins (${custom[i]?.cursors?.melee})`);
      holds(custom[i], "bone", `3. ${who}: the others stay the set's`, ["melee"]);
    }

    // 4. The player's own choice.
    const theirs = await player(`await open(); const locked = field("setTable").disabled, same = field("setMine").selectedOptions[0].textContent;
      await put("setMine", "alpha"); return { locked, same };`);
    ctx.expect(theirs?.locked === true, "4. player: the table's list is locked");
    ctx.expect(/\(.+\)/.test(theirs?.same ?? ""), `4. player: « same as the table » names the table's set (${theirs?.same})`);
    await shot("cursor-sets-player", true);
    const own = await player(`await press("save"); return read();`);
    holds(own, "alpha", "4. player: the first cursors back in one choice", ["melee"]);
    ctx.expect(own?.variables === 1, `4. player: only the customised cursor's variable is left (${own?.variables})`);
    holds(await gm("return read();"), "bone", "4. the GM's client does not change", ["melee"]);
    holds(await player(`await open(); await put("setMine", ""); await press("save"); return read();`), "bone", "4. player: « same as the table » undoes it", ["melee"]);

    // 5. Defaults, then the first cursors for the table.
    const cleared = await gm(`await open(); await put("edit", ""); await press("defaults"); await press("save"); return { ...read(), set: game.settings.get("${UI_ID}", "cursorSet") };`);
    ctx.expect(cleared?.set === "bone", `5. « Defaults » leaves the set alone (${cleared?.set})`);
    holds(cleared, "bone", "5. the customised cursor is gone, the set's shows");
    const back = [await gm(`await open(); await put("setTable", "alpha"); await press("save"); return read();`), await player("await pause(500); return read();")];
    for ( const [i, who] of ["GM", "player"].entries() ) {
      holds(back[i], "alpha", `5. ${who}: « Original Alpha » for the table, the first cursors`);
      ctx.expect(back[i]?.variables === 0, `5. ${who}: no variable left (${back[i]?.variables})`);
    }
  }
};
