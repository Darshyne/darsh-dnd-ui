/**
 * #49 (step B3): the editor of the table's pack, as the GM. On the « Arène de test », Sylaene's Bar (her token controlled by the GM).
 * The FilePicker itself is bypassed: a field is set and its `change` sent, as the picker's callback does.
 *  1. Opened from a fresh pack: Dash's icon and the melee cursor (a 32 × 32 image of Foundry) set, its hotspot typed; a refused path
 *     (`https:`) shows its reason and is not kept; a cursor of 512 × 512 is refused by size; nothing written, nothing changed on the
 *     board while the window is open; « Enregistrer » refused while a cursor is too big, then accepted once it is cleared;
 *  2. after « Enregistrer »: the setting holds the pack, B2's effects are there (Bar icon, melee cursor with its hotspot);
 *  3. reopened: the fields show the values;
 *  4. a change then « Annuler »: nothing written;
 *  5. « Par défaut » then « Enregistrer »: the pack empty, the Core's icon and cursor back.
 * Restored: the setting as it was, the token's control.
 */
const UI_ID = "darsh-dnd-ui";
const CURSOR = "icons/vtt.png";

const PRELUDE = `
  const bar = game.modules.get("${UI_ID}").api.bar;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const click = target => target?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const { IconPackEditor } = await import("/modules/${UI_ID}/scripts/apps/icon-pack-editor.mjs");
  const app = () => foundry.applications.instances.get("ddu-pack-editor");
  const open = async () => { await app()?.close(); new IconPackEditor().render(true); for ( let i = 0; i < 30 && !app()?.rendered; i++ ) await pause(100); await pause(400); return app()?.element; };
  const put = async (name, value) => { const input = app().element.querySelector('input[name="' + name + '"]'); if ( !input ) return false;
    input.value = value; input.dispatchEvent(new Event("change", { bubbles: true })); await pause(600); return true; };
  const field = name => app()?.element.querySelector('input[name="' + name + '"]')?.value ?? null;
  const notes = () => [...(app()?.element.querySelectorAll(".ddu-pack-editor__note--error") ?? [])].map(n => n.textContent.trim());
  const press = async action => { click(app().element.querySelector('[data-action="' + action + '"]')); await pause(800); };
  const stored = () => game.settings.get("${UI_ID}", "iconPack");
  const dash = () => { const item = bar.actor?.items.find(i => i.flags?.["dnd5e-combat"]?.basicAction === "dash");
    return bar.element.querySelector('.ddu-cell[data-ref="Item.' + item?.id + '"] img')?.getAttribute("src") ?? null; };
  const cursor = kind => { document.body.dataset.dnd5eCombatCursor = kind; const c = getComputedStyle(document.getElementById("board")).cursor;
    delete document.body.dataset.dnd5eCombatCursor; return c; };
  const showCommon = async () => { click(bar.element.querySelector('.ddu-tab[data-tab="common"]')); await pause(300); };
`;

export default {
  name: "Combat UI pack editor (#49, B3): the GM sets icons and cursors, saves, reopens, cancels, goes back to the defaults",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const druid = await ctx.token("Sylaene");
    const before = await script(`return { value: game.settings.get("${UI_ID}", "iconPack") };`).catch(() => null);
    ctx.restore(() => script(`
      await app()?.close();
      await game.settings.set("${UI_ID}", "iconPack", args.value ?? {});
      canvas.tokens.releaseAll();
      return true;`, { value: before?.value ?? {} }));

    // 1. Opened from a fresh pack, fields set (short page scripts: the window's state carries over between them).
    const one = {};
    const step = async (label, code, args) => { const r = await script(code, args); ctx.log(`${label}: ${JSON.stringify(r)}`); return r; };
    Object.assign(one, await step("open", `
      await game.settings.set("${UI_ID}", "iconPack", {});
      canvas.tokens.releaseAll();
      canvas.tokens.get(args.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( bar.element.querySelector(".ddu-cell[data-ref]") ) break;
      await showCommon();
      const today = { dash: dash(), melee: cursor("melee") };
      const el = await open();
      if ( !el ) return { error: "window not open" };
      return { today, classes: [...el.classList], rows: el.querySelectorAll("input[type=text][name^='actions.'], input[type=text][name^='cursors.']").length,
        kinds: (await import("/modules/darsh-dnd-ui/scripts/adapter/cursors.mjs")).boardCursorKinds().length };`, { id: druid.id }));
    if ( !one.error ) Object.assign(one, await step("fields", `
      await put("actions.dash", "icons/svg/explosion.svg");
      await put("actions.dodge", "https://example.org/a.png");
      const refused = { dodge: field("actions.dodge"), notes: notes() };
      await put("cursors.melee", "${CURSOR}");
      await pause(800);
      await put("cursors.melee.x", "5");
      await put("cursors.melee.y", "6");
      await put("cursors.ranged", "icons/svg/sword.svg");
      await pause(1000);
      return { refused, big: notes(), whileOpen: { stored: stored(), melee: cursor("melee"), dash: dash() } };`));
    if ( !one.error ) Object.assign(one, await step("save", `
      await press("save");
      const refusedSave = { open: !!app()?.rendered, stored: stored() };
      await put("cursors.ranged", "");
      await press("save");
      await pause(1500);
      await showCommon();
      return { refusedSave, saved: { open: !!app()?.rendered, stored: stored(), dash: dash(), melee: cursor("melee"), ranged: cursor("ranged") } };`));
    ctx.log(`1–2. ${JSON.stringify(one)}`);
    if ( !ctx.expect(!!one && !one.error, `the window opened (${one?.error ?? ""})`) ) return;
    ctx.expect(one.classes?.includes("dnd5e2") && (one.kinds >= 7) && (one.rows === 10 + one.kinds), `1. a dnd5e2 window, ten icons and every published cursor (${one.rows} rows)`);
    ctx.expect((one.refused?.dodge === "") && one.refused.notes.some(n => /https/.test(n)), `1. an https path is refused and says why (${one.refused?.notes})`);
    ctx.expect(one.big?.some(n => /512 × 512/.test(n)), `1. a 512 × 512 cursor is refused by size (${one.big})`);
    ctx.expect(JSON.stringify(one.whileOpen?.stored) === "{}" && (one.whileOpen.melee === one.today.melee) && (one.whileOpen.dash === one.today.dash),
      "1. nothing written and nothing changed on the Bar or the board while the window is open");
    ctx.expect(one.refusedSave?.open && JSON.stringify(one.refusedSave.stored) === "{}", "1. « Enregistrer » refused while a cursor is too big");
    const pack = one.saved?.stored;
    ctx.expect(!one.saved?.open && (pack?.actions?.dash === "icons/svg/explosion.svg") && !pack.actions.dodge
      && (JSON.stringify(pack.cursors) === JSON.stringify({ melee: { image: CURSOR, x: 5, y: 6 } })), `2. saved: the pack written (${JSON.stringify(pack)})`);
    ctx.expect(/(^|\/)icons\/svg\/explosion\.svg$/.test(one.saved?.dash ?? ""), `2. the Bar shows the pack's Dash (${one.saved?.dash})`);
    ctx.expect(/\/icons\/vtt\.png"\) 5 6, crosshair$/.test(one.saved?.melee ?? ""), `2. the melee cursor is the pack's, hotspot 5 6 (${one.saved?.melee})`);

    // 3–5. Reopened, cancelled, defaults.
    const rest = await script(`
      await open();
      const out = { shown: { dash: field("actions.dash"), melee: field("cursors.melee"), x: field("cursors.melee.x"), y: field("cursors.melee.y") } };
      await put("actions.dash", "icons/svg/skull.svg");
      await press("cancel");
      out.cancelled = { open: !!app()?.rendered, stored: stored() };
      await open();
      await press("defaults");
      out.defaultsDraft = { dash: field("actions.dash"), melee: field("cursors.melee"), stored: stored() };
      await press("save");
      await pause(1500);
      await showCommon();
      out.after = { stored: stored(), dash: dash(), melee: cursor("melee") };
      return out;`);
    ctx.log(`3–5. ${JSON.stringify(rest)}`);
    ctx.expect((rest?.shown?.dash === "icons/svg/explosion.svg") && (rest.shown.melee === CURSOR) && (rest.shown.x === "5") && (rest.shown.y === "6"), "3. reopened: the fields show the pack");
    ctx.expect(!rest?.cancelled?.open && (rest.cancelled.stored?.actions?.dash === "icons/svg/explosion.svg"), "4. « Annuler »: nothing written");
    ctx.expect((rest?.defaultsDraft?.dash === "") && (rest.defaultsDraft.melee === "") && (rest.defaultsDraft.stored?.actions?.dash === "icons/svg/explosion.svg"),
      "5. « Par défaut »: the fields empty, still nothing written");
    ctx.expect(!Object.keys(rest?.after?.stored?.actions ?? {}).length && !Object.keys(rest.after.stored?.cursors ?? {}).length
      && (rest.after.dash === one.today.dash) && (rest.after.melee === one.today.melee), "5. saved: the pack empty, the Core's icon and cursor back");
  }
};
