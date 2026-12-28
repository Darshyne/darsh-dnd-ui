/**
 * #49 (step B4): this browser's own icon packs over the table's, export and import. On the « Arène de test », Sylaene's Bar (her
 * token controlled by the GM). The bench drives the GM client; the player side is checked by hand (see the report).
 *  1. The table's pack sets Dash and Dodge: the Bar shows them.
 *  2. A personal pack « Perso » (Dash only) made active: the Bar shows its Dash, and the Core's Dodge (per pack, not per entry).
 *  3. In the window, « Pack de la table » chosen as the one in use, « Enregistrer »: the table's icons back; « Perso » kept.
 *  4. Export of « Perso » (Foundry's download caught): the file holds format, version, name and entries, nothing else.
 *  5. Import from a given object: it lands in the draft as a new pack (unknown keys listed), nothing written before « Enregistrer »;
 *     saved: the browser's packs hold it.
 *  6. A refused file (another format, an unknown version): nothing changes.
 *  7. A personal pack never shown in the window holds a 512 × 512 cursor: « Enregistrer » is refused all the same (every pack's
 *     cursor images are read before judging), the window stays open, nothing written.
 * Restored: `iconPack`, `iconPacks`, the token's control.
 */
const UI_ID = "darsh-dnd-ui";

const PRELUDE = `
  const bar = game.modules.get("${UI_ID}").api.bar;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const click = target => target?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const { IconPackEditor } = await import("/modules/${UI_ID}/scripts/apps/icon-pack-editor.mjs");
  const app = () => foundry.applications.instances.get("ddu-pack-editor");
  const open = async () => { await app()?.close(); new IconPackEditor().render(true); for ( let i = 0; i < 30 && !app()?.rendered; i++ ) await pause(100); await pause(500); return app()?.element; };
  const choose = async (name, value) => { const s = app().element.querySelector('select[name="' + name + '"]'); if ( !s ) return false;
    s.value = value; s.dispatchEvent(new Event("change", { bubbles: true })); await pause(600); return true; };
  const press = async action => { click(app().element.querySelector('[data-action="' + action + '"]')); await pause(900); };
  const mine = () => game.settings.get("${UI_ID}", "iconPacks");
  const icon = kind => { const item = bar.actor?.items.find(i => i.flags?.["dnd5e-combat"]?.basicAction === kind);
    return bar.element.querySelector('.ddu-cell[data-ref="Item.' + item?.id + '"] img')?.getAttribute("src") ?? null; };
  const showCommon = async () => { click(bar.element.querySelector('.ddu-tab[data-tab="common"]')); await pause(400); };
  const settle = async () => { await pause(1200); await showCommon(); return { dash: icon("dash"), dodge: icon("dodge") }; };
`;

export default {
  name: "Combat UI icon packs (#49, B4): a personal pack over the table's, « the table's » again, export, import, a refused file",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const druid = await ctx.token("Sylaene");
    const before = await script(`return { table: game.settings.get("${UI_ID}", "iconPack"),
      has: game.settings.settings.has("${UI_ID}.iconPacks"), mine: game.settings.settings.has("${UI_ID}.iconPacks") ? mine() : null };`);
    ctx.restore(() => script(`
      await app()?.close();
      await game.settings.set("${UI_ID}", "iconPack", args.table ?? {});
      if ( args.has ) await game.settings.set("${UI_ID}", "iconPacks", args.mine ?? {});
      canvas.tokens.releaseAll();
      return true;`, before ?? {}));
    if ( !ctx.expect(before?.has, "the client setting iconPacks exists") ) return;

    // 1. The table's pack.
    const s1 = await script(`
      await game.settings.set("${UI_ID}", "iconPacks", {});
      await game.settings.set("${UI_ID}", "iconPack", { actions: { dash: "icons/svg/explosion.svg", dodge: "icons/svg/statue.svg" } });
      canvas.tokens.releaseAll();
      canvas.tokens.get(args.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( bar.element.querySelector(".ddu-cell[data-ref]") ) break;
      return settle();`, { id: druid.id });
    ctx.log(`1. ${JSON.stringify(s1)}`);
    ctx.expect(/explosion\.svg$/.test(s1?.dash ?? "") && /statue\.svg$/.test(s1?.dodge ?? ""), "1. the table's pack: Dash and Dodge on the Bar");

    // 2. A personal pack made active: per pack.
    const s2 = await script(`
      await game.settings.set("${UI_ID}", "iconPacks", { active: "Perso", packs: [{ name: "Perso", actions: { dash: "icons/svg/fire.svg" } }] });
      return settle();`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(/fire\.svg$/.test(s2?.dash ?? ""), "2. « Perso » in use: its Dash on the Bar");
    ctx.expect(!!s2?.dodge && !/statue\.svg$/.test(s2.dodge), `2. Dodge: the Core's icon, not the table's (per pack) (${s2?.dodge})`);

    // 3. « Pack de la table » chosen again in the window.
    const s3 = await script(`
      const el = await open();
      if ( !el ) return { error: "window not open" };
      const shown = el.querySelector('select[name="edit"]')?.value;
      await choose("active", "");
      const unsaved = mine().active;
      await press("save");
      return { shown, unsaved, after: mine(), ...(await settle()) };`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3?.shown === "Perso" && s3.unsaved === "Perso", "3. the window opens on the pack in use; nothing written before « Enregistrer »");
    ctx.expect(s3?.after?.active === "" && s3.after.packs?.[0]?.name === "Perso" && /explosion\.svg$/.test(s3.dash ?? ""),
      "3. « Pack de la table » saved: the table's icons back, « Perso » kept");

    // 4. Export caught.
    const s4 = await script(`
      await open(); await choose("edit", "Perso");
      // foundry.utils is read-only: the download is caught at the Blob and the link Foundry's helper makes (as in disposition-fichier).
      const blobUrl = URL.createObjectURL, make = document.createElement; let blob = null, name = null;
      URL.createObjectURL = b => { blob = b; return blobUrl.call(URL, b); };
      document.createElement = function(tag, ...rest) {
        const element = make.call(document, tag, ...rest);
        if ( String(tag).toLowerCase() === "a" ) element.addEventListener("click", e => { name = element.download; e.preventDefault(); });
        return element;
      };
      try { await press("export"); }
      finally { URL.createObjectURL = blobUrl; document.createElement = make; }
      return blob && { file: JSON.parse(await blob.text()), type: blob.type, name };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(JSON.stringify(Object.keys(s4?.file ?? {}).sort()) === JSON.stringify(["actions", "cursors", "format", "name", "version"])
      && s4.file.name === "Perso" && s4.file.format === "darsh-dnd-ui-icon-pack" && s4.file.actions?.dash === "icons/svg/fire.svg",
      "4. export: format, version, name and entries only");

    // 5. Import from an object, into the draft; then saved.
    const s5 = await script(`
      const read = app().load({ format: "darsh-dnd-ui-icon-pack", version: 1, name: "Venu <b>d'ailleurs</b>", junk: 1,
        actions: { dodge: "icons/svg/shield.svg", fly: "a.png" } });
      await pause(800);
      const draft = { shown: app().element.querySelector('select[name="edit"]')?.value, stored: mine().packs.map(p => p.name) };
      await press("save");
      return { rejected: read?.rejected, draft, after: mine() };`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    ctx.expect(JSON.stringify(s5?.rejected) === JSON.stringify(["junk", "actions.fly"]), "5. import: unknown keys left out and listed");
    ctx.expect(s5?.draft?.shown === "Venu <b>d'ailleurs</b>" && JSON.stringify(s5.draft.stored) === JSON.stringify(["Perso"]),
      "5. the imported pack shown in the draft as a new pack (its name as text); nothing written before « Enregistrer »");
    ctx.expect(s5?.after?.packs?.some(p => p.name === "Venu <b>d'ailleurs</b>" && p.actions.dodge === "icons/svg/shield.svg"),
      "5. saved: the browser's packs hold it");

    // 6. A refused file changes nothing.
    const s6 = await script(`
      await open();
      const draft = () => [...app().element.querySelectorAll('select[name="edit"] option')].map(o => o.value);
      const start = draft();
      const a = app().load({ format: "darsh-dnd-ui-layout", version: 1, actions: { dash: "x.png" } });
      const b = app().load({ format: "darsh-dnd-ui-icon-pack", version: 9, actions: { dash: "x.png" } });
      await pause(500);
      const end = draft(); await press("cancel");
      return { a, b, same: JSON.stringify(start) === JSON.stringify(end), stored: mine().packs.length };`);
    ctx.log(`6. ${JSON.stringify(s6)}`);
    ctx.expect(s6 && s6.a === null && s6.b === null && s6.same && s6.stored === 2, "6. another format, an unknown version: refused, nothing changes");

    // 7. A too-big cursor in a pack not shown.
    const s7 = await script(`
      const packs = mine().packs.concat([{ name: "Gros", actions: {}, cursors: { ranged: { image: "icons/svg/sword.svg", x: 0, y: 0 } } }]);    // drawn 512 x 512 (pack-editeur)
      await game.settings.set("${UI_ID}", "iconPacks", { packs, active: "" });
      const before = JSON.stringify(mine());
      await open();
      const shown = app().element.querySelector('select[name="edit"]')?.value;
      await press("save"); await pause(800);
      const open7 = !!app()?.rendered; await app()?.close();
      return { shown, open: open7, same: JSON.stringify(mine()) === before };`);
    ctx.log(`7. ${JSON.stringify(s7)}`);
    ctx.expect(s7?.shown !== "Gros" && s7.open && s7.same, "7. a 512 × 512 cursor in a pack not shown: « Enregistrer » refused, nothing written");
  }
};
