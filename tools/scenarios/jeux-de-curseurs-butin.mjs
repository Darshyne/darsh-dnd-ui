/**
 * The cursor sets on DAS · Loot & Trade's map cursors (search, disarm, their « too far » and « walk there »), GM and player. The probe sets
 * the body attribute that module's pointer sets, and reads the board's cursor for each of its nine kinds.
 *  1. nobody chose: « Old Gold » for the five drawn kinds, that module's own image for the four others, each keyword kept;
 *  2. the GM chooses « Bone White » in the window: both clients, without a reload; the window lists the nine cursors;
 *  3. a cursor customised in the table's pack wins, a kind no set draws (locked) included;
 *  4. the player's own « Original Alpha »: that module's first images, no variable left but the pack's.
 * Needs a Loot & Trade that publishes `api.cursorKinds()`: give both modules to the pass (`--module darsh-loot "<worktree>"`).
 */
import { capture } from "./groupe-compagnons.mjs";

const UI_ID = "darsh-dnd-ui";
const DRAWN = { loot: "loot", far: "loot-far", go: "loot-go", disarm: "disarm", "disarm-far": "disarm-far" };
const FIRST = { loot: "loot", far: "loot-far", go: "go", disarm: "disarm", "disarm-far": "disarm-far", locked: "locked", use: "use", steal: "steal", shop: "shop" };

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const { IconPackEditor } = await import("/modules/${UI_ID}/scripts/apps/icon-pack-editor.mjs");
  const app = () => foundry.applications.instances.get("ddu-pack-editor");
  const field = name => app()?.element.querySelector('[name="' + name + '"]');
  const open = async () => { await app()?.close(); new IconPackEditor().render(true); for ( let i = 0; i < 30 && !app()?.rendered; i++ ) await pause(100); await pause(500); };
  const put = async (name, value) => { const f = field(name); f.value = value; f.dispatchEvent(new Event("change", { bubbles: true })); await pause(500); };
  const press = async action => { app().element.querySelector('[data-action="' + action + '"]').click(); await pause(1200); };
  const write = (key, value) => game.settings.set("${UI_ID}", key, value);
  const read = async () => {
    const body = document.body.dataset, before = body.darshLootCursor, cursors = {}, sizes = [];
    for ( const state of ${JSON.stringify(Object.keys(FIRST))} ) { body.darshLootCursor = state; cursors[state] = getComputedStyle(document.getElementById("board")).cursor; }
    if ( before ) body.darshLootCursor = before; else delete body.darshLootCursor;
    for ( const value of Object.values(cursors) ) { const img = new Image(); img.src = value.match(/url\\("([^"]+)"\\)/)?.[1] ?? ""; await img.decode().catch(() => {}); sizes.push(img.naturalWidth); }
    return { cursors, sizes, variables: [...document.documentElement.style].filter(p => p.startsWith("--darsh-loot-cursor-")).length };
  };
`;

/** The states whose cursor is not the expected image (`skip`: customised ones). */
const strangers = (state, set, skip = []) => Object.keys(FIRST).filter(s => !skip.includes(s)).filter(s => {
  const wanted = (DRAWN[s] && (set !== "alpha")) ? `/modules/${UI_ID}/assets/cursors/${set}/${DRAWN[s]}.png")` : `/modules/darsh-loot/assets/cursors/${FIRST[s]}.svg")`;
  const value = state?.cursors?.[s] ?? "";
  return !/^url\([^,]*\) \d+ \d+, (pointer|grab|not-allowed)$/.test(value) || !value.includes(wanted);
}).map(s => `${s}: ${state?.cursors?.[s]}`);

export default {
  name: "Combat UI cursor sets on Loot & Trade's cursors: search, disarm, too far, walk there (GM and player)",
  players: true,

  async run(ctx) {
    const gm = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const player = (code, args = {}) => ctx.asPlayer(`${PRELUDE}\n${code}`, args);
    const holds = (state, set, what, skip) => { const s = strangers(state, set, skip); ctx.expect(!s.length, `${what}${s.length ? ` (${s.join(" | ")})` : ""}`); };

    const KEEP = `return Object.fromEntries(["cursorSet", "iconPack", "cursorSetMine", "iconPacks"].map(k => [k, game.settings.get("${UI_ID}", k)]));`;
    const was = { gm: await gm(KEEP), player: await player(KEEP) };
    const own = `await app()?.close(); await write("cursorSetMine", args.cursorSetMine); await write("iconPacks", args.iconPacks);`;
    ctx.restore(() => gm(`${own} await write("cursorSet", args.cursorSet); await write("iconPack", args.iconPack); return true;`, was.gm));
    const FRESH = `await write("cursorSetMine", ""); await write("iconPacks", {});`;
    await gm(`${FRESH} await write("cursorSet", ""); await write("iconPack", {}); return true;`);
    await player(`${FRESH} await pause(800); return true;`);
    try { await this.steps(ctx, { gm, player, holds }); }
    finally { await player(`${own} return true;`, was.player); }   // before the bench closes the player's client
  },

  async steps(ctx, { gm, player, holds }) {
    // 1. Nobody chose.
    const first = await gm("return read();");
    holds(first, "gold", "1. GM: « Old Gold » on search and disarm, the four others as before");
    ctx.expect(first?.sizes?.every((w, i) => w === (DRAWN[Object.keys(FIRST)[i]] ? 40 : 32)), `1. the nine images are served (${first?.sizes})`);
    holds(await player("return read();"), "gold", "1. player: the same");

    // 2. The GM's window.
    const { rows, cut } = await gm(`await open(); await put("setTable", "bone");
      const frame = app().element.querySelector(".ddu-pack-editor__body").getBoundingClientRect();
      const cut = [...app().element.querySelectorAll(".ddu-pack-editor__set img")].filter(i => { const r = i.getBoundingClientRect(); return (r.left < frame.left) || (r.right > frame.right); }).length;
      const rows = ["loot", "lootFar", "lootGo", "disarm", "disarmFar", "locked", "use", "steal", "shop"].map(k => {
        const group = field("cursors." + k)?.closest(".form-group"); return { k, label: group?.querySelector("label").textContent, src: group?.querySelector("img").getAttribute("src") }; });
      return { rows, cut };`);
    ctx.expect(cut === 0, `2. no image of the strips is cut by the window (${cut})`);
    ctx.expect(rows?.length === 9 && rows.every(r => r.label && !r.label.startsWith("DDU.") && r.src), `2. the window lists the nine cursors, each with its name and image (${rows?.map(r => r.label).join(", ")})`);
    ctx.expect(rows?.slice(0, 5).every(r => r.src.includes("/cursors/bone/")), "2. the drawn ones follow the choice");
    const file = await capture("cursor-sets-loot-window").catch(err => err.message);
    if ( file ) ctx.log(`screenshot: ${file}`);
    holds(await gm(`await press("save"); return read();`), "bone", "2. saved: « Bone White » on the GM's client");
    holds(await player("await pause(800); return read();"), "bone", "2. and on the player's, without a reload");

    // 3. Customised cursors.
    const PACK = { cursors: { loot: { image: "icons/vtt.png", x: 4, y: 6 }, locked: { image: "icons/vtt.png", x: 7, y: 8 } } };
    const custom = [await gm(`await write("iconPack", args.pack); await pause(800); return read();`, { pack: PACK }), await player("await pause(800); return read();")];
    for ( const [i, who] of ["GM", "player"].entries() ) {
      const { loot = "", locked = "" } = custom[i]?.cursors ?? {};
      ctx.expect(/\/icons\/vtt\.png"\) 4 6, pointer$/.test(loot) && /\/icons\/vtt\.png"\) 7 8, pointer$/.test(locked), `3. ${who}: the customised cursors win (${loot} | ${locked})`);
      holds(custom[i], "bone", `3. ${who}: the others stay the set's`, ["loot", "locked"]);
    }

    // 4. The player's own choice.
    const theirs = await player(`await open(); await put("setMine", "alpha"); await press("save"); return read();`);
    holds(theirs, "alpha", "4. player: Loot & Trade's first cursors back in one choice", ["loot", "locked"]);
    ctx.expect(theirs?.variables === 2, `4. player: only the customised cursors' variables are left (${theirs?.variables})`);
    holds(await gm("return read();"), "bone", "4. the GM's client does not change", ["loot", "locked"]);
  }
};
