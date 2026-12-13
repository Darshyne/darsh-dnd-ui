/**
 * Layout step A7b (#47): named layouts, kept per browser, played on the bench's GM client (its Party is the component measured).
 *  1. The client setting `layoutNamed` exists.
 *  2. Mode opened, the Party made larger, « Enregistrer sous » « Combat »: the list holds it with the draft's size; nothing else
 *     written (the layout settings untouched), the list shows it.
 *  3. « Annuler », mode opened again, « Combat » chosen in the list: loaded into the draft (previewed), nothing written;
 *     « Annuler »: the preview back.
 *  4. « Combat » chosen, « Enregistrer »: the client's layout takes its size.
 *  5. « Combat » renamed « Exploration »; the page reloaded: the list still holds it.
 *  6. « Exploration » deleted (confirmed): the list empty.
 * Restored: the layout settings stored on this client and the list, as they were.
 */
const UI_ID = "darsh-dnd-ui";

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const KEYS = ["scaleBar", "fadeBar", "scaleParty", "fadeParty", "scaleFrieze", "fadeFrieze", "layoutPositions", "partyPosition"];
  const root = () => document.getElementById("ddu-layout-mode");
  const open = async () => { game.keybindings.actions.get("${UI_ID}.layoutMode").onDown({}); await pause(400); };
  const click = async (action, p) => {
    root()?.querySelector(\`button[data-action="\${action}"]\${p ? \`[data-part="\${p}"]\` : ""}\`)?.click();
    await pause(500);
  };
  const storage = game.settings.storage.get("client");
  const snapshot = () => JSON.stringify(KEYS.map(k => storage.getItem("${UI_ID}." + k)));
  const named = () => game.settings.get("${UI_ID}", "layoutNamed");
  const list = () => [...(root()?.querySelectorAll('select[name="named"] option') ?? [])].map(o => o.value);
  const choose = async value => { const s = root().querySelector('select[name="named"]'); s.value = value; s.dispatchEvent(new Event("change", { bubbles: true })); await pause(600); };
  const dialog = () => [...foundry.applications.instances.values()].find(a => a instanceof foundry.applications.api.DialogV2);
  // Answers the open dialog: a name typed (prompt) and its button pressed.
  const answer = async (button, text) => {
    for ( let i = 0; i < 20 && !dialog()?.rendered; i++ ) await pause(100);
    const d = dialog(); if ( !d ) return false;
    if ( text !== undefined ) d.element.querySelector('input[name="name"]').value = text;
    d.element.querySelector(\`button[data-action="\${button}"]\`)?.click();
    await pause(700); return true;
  };
  const drawn = () => document.querySelector(".ddu-party")?.style.getPropertyValue("--ddu-scale") ?? null;
  const mode = async () => (await import("/modules/${UI_ID}/scripts/apps/layout-mode.mjs")).LayoutMode.current;
`;

export default {
  name: "Combat UI layout A7b: named layouts — save as, load into the draft, cancel, save, rename, kept after a reload, delete (#47)",

  async run(ctx) {
    const script = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const reload = async () => {
      const before = await ctx.engine("status");
      await ctx.engine("reload").catch(() => {});
      for ( const until = Date.now() + 120000; Date.now() < until; ) {
        await new Promise(r => setTimeout(r, 2000));
        const now = await ctx.engine("status").catch(() => null);
        if ( now?.ready && (now.bootedAt !== before.bootedAt) ) { await new Promise(r => setTimeout(r, 3000)); return now; }
      }
      throw new Error("the GM client did not come back after its reload (120 s)");
    };

    // 1. Start.
    const s1 = await script(`
      if ( !document.querySelector(".ddu-party") ) return { noParty: true };
      const has = game.settings.settings.has("${UI_ID}.layoutNamed");
      return { has, items: KEYS.map(k => storage.getItem("${UI_ID}." + k)), list: has ? named() : null, scale: game.settings.get("${UI_ID}", "scaleParty") };`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    if ( s1?.noParty ) { ctx.log("no Party drawn on this client: not applicable"); return; }
    ctx.restore(() => script(`
      if ( root() ) await click("cancel");
      await dialog()?.close();
      args.items.forEach((v, i) => (v === null ? storage.removeItem("${UI_ID}." + KEYS[i]) : storage.setItem("${UI_ID}." + KEYS[i], v)));
      if ( args.has ) await game.settings.set("${UI_ID}", "layoutNamed", args.list ?? []);
      // The raw values put back are drawn again (each layout setting's own reaction), as the next scenario measures them.
      (await import("/modules/${UI_ID}/scripts/shared.mjs")).replayLayout();
      return true;`, s1));
    if ( !ctx.expect(s1?.has, "1. the client setting layoutNamed exists") ) return;

    // 2. Save as.
    const s2 = await script(`
      await game.settings.set("${UI_ID}", "layoutNamed", []);
      const before = snapshot();
      await open(); await click("size+", "party"); await click("size+", "party");
      const draft = (await mode()).draft.scaleParty;
      await click("saveAs"); const asked = await answer("ok", "Combat");
      return { asked, draft, list: named(), shown: list(), same: snapshot() === before, open: !!root() };`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2?.asked && s2.list?.length === 1 && s2.list[0].name === "Combat" && s2.list[0].layout?.scaleParty === s2.draft,
      `2. « Enregistrer sous » « Combat »: stored with the draft's Party size (${s2?.draft})`);
    ctx.expect(s2?.same && s2.open && s2.shown?.includes("Combat"), "2. nothing else written, the mode still open, « Combat » in the list");

    // 3. Load into the draft, cancel.
    const s3 = await script(`
      await click("cancel"); const start = drawn(); const before = snapshot();
      await open(); await choose("Combat");
      const loaded = { draft: (await mode()).draft.scaleParty, drawn: drawn(), same: snapshot() === before };
      await click("cancel");
      return { start, loaded, after: drawn(), same: snapshot() === before };`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3?.loaded?.draft === s2?.draft && s3.loaded.drawn !== s3.start && s3.loaded.same,
      "3. « Combat » chosen: loaded into the draft and previewed, nothing written");
    ctx.expect(s3?.after === s3?.start && s3.same, "3. « Annuler »: the preview back, nothing written");

    // 4. Load and save.
    const s4 = await script(`await open(); await choose("Combat"); await click("save"); await pause(500);
      return { scale: game.settings.get("${UI_ID}", "scaleParty") };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(s4?.scale === s2?.draft, `4. « Combat » then « Enregistrer »: the client's Party size is ${s2?.draft}`);

    // 5. Rename, reload.
    const s5 = await script(`await open(); await choose("Combat"); await click("rename"); const asked = await answer("ok", "Exploration");
      const shown = list(); await click("cancel"); return { asked, shown, list: named() };`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    ctx.expect(s5?.asked && JSON.stringify(s5.list?.map(e => e.name)) === JSON.stringify(["Exploration"]) && s5.shown?.includes("Exploration"),
      "5. « Combat » renamed « Exploration »");
    await reload();
    const s5b = await script(`return { list: named() };`);
    ctx.log(`5. after reload: ${JSON.stringify(s5b)}`);
    ctx.expect(s5b?.list?.[0]?.name === "Exploration" && s5b.list[0].layout?.scaleParty === s2?.draft, "5. after a reload of the page, the list still holds it");

    // 6. Delete.
    const s6 = await script(`await open(); await choose("Exploration"); await click("delete"); const asked = await answer("yes");
      const shown = list(); await click("cancel"); return { asked, shown, list: named() };`);
    ctx.log(`6. ${JSON.stringify(s6)}`);
    ctx.expect(s6?.asked && s6.list?.length === 0 && !s6.shown?.includes("Exploration"), "6. « Exploration » deleted after the confirmation: the list empty");
  }
};
