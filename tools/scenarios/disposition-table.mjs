/**
 * Layout step A6 (journal §99, #47): the table's layout, played on the bench's GM client (its Party is the component drawn).
 *  1. A fresh client: every layout setting removed from this client's storage, the table's layout empty.
 *  2. Mode opened, Party size +2 steps, « Disposition de la table », confirmed, « Annuler »: the table's layout holds the Party's
 *     size; nothing stored on the client; the client follows it (the Party's size in force and drawn).
 *  3. A client with a layout of its own (one setting changed, the rest copied from the table): the GM changes the table's layout
 *     again: this client does not move.
 *  4. « Réinitialiser » on the three frames, « Enregistrer »: the client's own values cleared, it follows the table again.
 *  5. The settings window submitted untouched (every field written with the value it shows, config.mjs:252): still following.
 *  6. One layout setting written from outside the mode (as the settings window does): the client takes a whole copy of the table's
 *     layout, the other components keep the table's values; a later change of the table's layout moves it no more.
 * Restored: this client's stored layout settings and the table's layout as they were, the page reloaded.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
const UI_ID = "darsh-dnd-ui";
const KEYS = ["scaleBar", "fadeBar", "scaleParty", "fadeParty", "scaleFrieze", "fadeFrieze", "layoutPositions", "partyPosition"];
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const KEYS = ${JSON.stringify(KEYS)};
  const storage = game.settings.storage.get("client");
  const root = () => document.getElementById("ddu-layout-mode");
  const open = async () => { game.keybindings.actions.get("${UI_ID}.layoutMode").onDown({}); await pause(300); };
  const click = async (action, p) => {
    root()?.querySelector(\`button[data-action="\${action}"]\${p ? \`[data-part="\${p}"]\` : ""}\`)?.click();
    await pause(400);
  };
  const storedKeys = () => KEYS.filter(k => storage.getItem("${UI_ID}." + k) !== null);
  const hasTable = () => game.settings.settings.has("${UI_ID}.layoutTable");
  const look = () => ({ stored: storedKeys(), table: hasTable() ? game.settings.get("${UI_ID}", "layoutTable") : null,
    drawn: document.querySelector(".ddu-party")?.style.getPropertyValue("--ddu-scale") ?? null,
    own: game.settings.get("${UI_ID}", "scaleParty") });
`;

export default {
  name: "Combat UI layout A6: the table's layout — set by the GM, followed by a fresh client, not by one with its own, reset (Combat UI §99)",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const reload = async () => {
      const before = await ctx.engine("status");
      await ctx.engine("reload").catch(() => {});
      for ( const until = Date.now() + 120000; Date.now() < until; ) {
        await sleep(2000);
        const now = await ctx.engine("status").catch(() => null);
        if ( now?.ready && (now.bootedAt !== before.bootedAt) ) { await sleep(3000); return now; }
      }
      throw new Error("the GM client did not come back after its reload (120 s)");
    };

    // 1. A fresh client.
    const s1 = await script(`
      if ( !document.querySelector(".ddu-party") ) return { noParty: true };
      const raw = Object.fromEntries(KEYS.map(k => [k, storage.getItem("${UI_ID}." + k)]));
      const table = hasTable() ? game.settings.get("${UI_ID}", "layoutTable") : null;
      for ( const k of KEYS ) storage.removeItem("${UI_ID}." + k);
      // As a fresh client: the module's in-memory follower state put back too (read once per load otherwise).
      (await import("/modules/${UI_ID}/scripts/shared.mjs")).setFollowsTable?.(true);
      if ( hasTable() ) await game.settings.set("${UI_ID}", "layoutTable", {});
      await pause(300);
      return { raw, table, has: hasTable(), ...look() };`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    if ( s1?.noParty ) { ctx.log("no Party drawn on this client: not applicable"); return; }
    ctx.restore(async () => {
      await script(`
        if ( root() ) await click("cancel");
        for ( const [k, v] of Object.entries(args.raw) ) {
          if ( v === null ) storage.removeItem("${UI_ID}." + k); else storage.setItem("${UI_ID}." + k, v);
        }
        if ( hasTable() ) await game.settings.set("${UI_ID}", "layoutTable", args.table ?? {});
        return true;`, { raw: s1.raw, table: s1.table });
      await reload();
    });
    if ( !ctx.expect(s1?.has, "1. the world setting layoutTable exists") ) return;
    ctx.expect(!s1.stored.length, "1. a fresh client: no layout setting stored");

    // 2. The GM makes the draft the table's layout.
    const s2 = await script(`
      await open(); await click("size+", "party"); await click("size+", "party");
      const button = root()?.querySelector('button[data-action="table"]');
      button?.click(); await pause(600);
      const dialog = [...document.querySelectorAll("dialog, .application")].find(d => d.querySelector('button[data-action="yes"]'));
      dialog?.querySelector('button[data-action="yes"]')?.click(); await pause(800);
      await click("cancel"); await pause(300);
      return { button: !!button, dialog: !!dialog, ...look() };`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2?.button && s2.dialog, "2. the GM's button « Disposition de la table » and its confirmation");
    ctx.expect(s2?.table?.scaleParty === 110, `2. the table's layout holds the Party's size (${s2?.table?.scaleParty})`);
    ctx.expect(s2 && !s2.stored.length, "2. nothing written for the client itself (« Annuler »)");
    ctx.expect(s2?.own === 100 && s2.drawn !== s1.drawn, `2. the fresh client follows the table: Party drawn at ${s2?.drawn} (was ${s1.drawn})`);

    // 3. A client with a layout of its own does not move when the table's layout changes.
    const s3 = await script(`
      await game.settings.set("${UI_ID}", "scaleBar", 105);
      await pause(800);
      const before = look();
      await game.settings.set("${UI_ID}", "layoutTable", { scaleParty: 130, partyPosition: "right" });
      await pause(600);
      return { before, after: look(), side: document.querySelector(".ddu-party").classList.contains("ddu-party--right") };`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3?.before?.stored?.includes("scaleBar") && s3.before.drawn === s2?.drawn && s3.before.table?.scaleParty === 110,
      "3. one setting changed: the client has its own layout, a copy of the table's (the Party stays at the table's size)");
    ctx.expect(s3?.after?.drawn === s3?.before?.drawn && !s3.side, "3. the GM changes the table's layout: this client's Party does not move");

    // 4. « Réinitialiser » on the three frames, « Enregistrer »: follows the table again.
    const s4 = await script(`
      await open();
      for ( const p of ["bar", "party", "frieze"] ) await click("reset", p);
      await click("save"); await pause(800);
      return { ...look(), side: document.querySelector(".ddu-party").classList.contains("ddu-party--right") };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(s4 && !s4.stored.length, "4. « Réinitialiser » ×3 then « Enregistrer »: the client's own values cleared");
    ctx.expect(s4?.drawn !== s3?.after?.drawn && s4.side, `4. it follows the table again: Party at the table's size (${s4?.drawn}) and on its side (right)`);
    // 5. The settings window submitted untouched: each layout field written with the value it shows.
    const s5 = await script(`
      await game.settings.set("${UI_ID}", "layoutTable", { scaleBar: 120, scaleParty: 130, fadeFrieze: "70", partyPosition: "right" });
      await pause(400);
      for ( const k of ["scaleBar", "fadeBar", "scaleParty", "fadeParty", "scaleFrieze", "fadeFrieze", "partyPosition"] ) {
        await game.settings.set("${UI_ID}", k, game.settings.get("${UI_ID}", k));
      }
      await pause(800);
      return { ...look(), side: document.querySelector(".ddu-party").classList.contains("ddu-party--right") };`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    ctx.expect(s5 && !s5.stored.length && s5.side, `5. settings window submitted untouched: nothing stays stored, still following (${s5?.stored})`);

    // 6. One real change from outside the mode.
    const s6 = await script(`
      await game.settings.set("${UI_ID}", "fadeParty", "60");
      await pause(800);
      const raw = Object.fromEntries(KEYS.map(k => [k, game.settings.get("${UI_ID}", k)]));
      await game.settings.set("${UI_ID}", "layoutTable", { scaleBar: 140 });
      await pause(600);
      return { ...look(), raw, after: game.settings.get("${UI_ID}", "scaleBar"), side: document.querySelector(".ddu-party").classList.contains("ddu-party--right") };`);
    ctx.log(`6. ${JSON.stringify(s6)}`);
    ctx.expect(s6?.raw?.fadeParty === "60" && s6.raw.scaleBar === 120 && s6.raw.scaleParty === 130 && s6.raw.fadeFrieze === "70"
      && s6.raw.partyPosition === "right", "6. one setting written outside the mode: the other values are the table's, copied on the client");
    ctx.expect(s6?.after === 120 && s6.side, "6. the table's layout changed afterwards: this client keeps its copy");
  }
};
