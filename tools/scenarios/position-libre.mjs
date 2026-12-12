/**
 * Layout step A4 (journal §97, #47): free position, played on the Party (the component the bench client draws) with pointer
 * events on its frame in the « Disposition de l'interface » mode.
 *  1. The client setting `layoutPositions` exists; the Party has no free position at the start.
 *  2. Frame dragged 200 px right: the Party follows (preview, class `ddu-free`), nothing written.
 *  3. « Annuler »: the Party back in its place, no class, nothing written.
 *  4. Dragged again, « Enregistrer »: its centre stored in fractions of the window, the Party stays there.
 *  5. The GM page reloaded: the Party comes back at the stored centre.
 *  6. Dragged far to the left: kept right of the scene controls (allowed zone); « Annuler ».
 *  7. « Réinitialiser », « Enregistrer »: the stored centre removed, the Party back in its place of today.
 * Restored: `layoutPositions`, the mode closed.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
const UI_ID = "darsh-dnd-ui";
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const party = () => document.querySelector(".ddu-party");
  const root = () => document.getElementById("ddu-layout-mode");
  const frame = () => root()?.querySelector('.ddu-layout__frame[data-part="party"]');
  const open = async () => { game.keybindings.actions.get("${UI_ID}.layoutMode").onDown({}); await pause(300); };
  const click = async (action, p) => {
    root()?.querySelector(\`button[data-action="\${action}"]\${p ? \`[data-part="\${p}"]\` : ""}\`)?.click();
    await pause(400);
  };
  const centre = () => { const r = party().getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), left: Math.round(r.left) }; };
  const stored = () => game.settings.settings.has("${UI_ID}.layoutPositions") ? game.settings.get("${UI_ID}", "layoutPositions") : undefined;
  // A drag on the frame itself, away from its controls (its middle-bottom), by pointer events.
  const drag = async (dx, dy) => {
    const f = frame(); const r = f.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.bottom - 6;
    const fire = (target, type, ox, oy) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x + ox, clientY: y + oy }));
    fire(f, "pointerdown", 0, 0); fire(window, "pointermove", dx / 2, dy / 2); fire(window, "pointermove", dx, dy); fire(window, "pointerup", dx, dy);
    await pause(400);
  };
  const look = () => ({ ...centre(), free: party().classList.contains("ddu-free"), on: !!root(), stored: stored() ?? null });
`;

export default {
  name: "Combat UI layout A4: free position — drag, cancel, save, kept after a reload, allowed zone, reset (Combat UI §97)",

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

    // 1. Start.
    const s1 = await script(`
      if ( !party() ) return { noParty: true };
      const before = stored();
      if ( before !== undefined ) await game.settings.set("${UI_ID}", "layoutPositions", {});
      await pause(400);
      return { before: before ?? null, has: before !== undefined, ...look(), controls: Math.round(document.getElementById("scene-controls")?.getBoundingClientRect().right ?? 0) };`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    if ( s1?.noParty ) { ctx.log("no Party drawn on this client: not applicable"); return; }
    if ( !ctx.expect(s1?.has, "1. the client setting layoutPositions exists") ) return;
    ctx.restore(() => script(`
      if ( root() ) await click("cancel");
      await game.settings.set("${UI_ID}", "layoutPositions", args.before ?? {});
      return true;`, { before: s1.before }));
    ctx.expect(!s1.free, "1. the Party has no free position at the start");
    const home = { x: s1.x, y: s1.y };

    // 2. Drag, preview.
    const s2 = await script(`await open(); await drag(200, 0); return look();`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2?.free && Math.abs(s2.x - (home.x + 200)) <= 2 && Math.abs(s2.y - home.y) <= 2,
      `2. frame dragged 200 px right: the Party follows (${home.x} → ${s2?.x})`);
    ctx.expect(JSON.stringify(s2?.stored) === "{}", "2. nothing written during the drag");

    // 3. Cancel.
    const s3 = await script(`await click("cancel"); return look();`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3 && !s3.on && !s3.free && Math.abs(s3.x - home.x) <= 2 && Math.abs(s3.y - home.y) <= 2,
      "3. « Annuler »: the Party back in its place, no free position");
    ctx.expect(JSON.stringify(s3?.stored) === "{}", "3. « Annuler »: nothing written");

    // 4. Save.
    const s4 = await script(`await open(); await drag(200, 0); await click("save"); return { ...look(), w: window.innerWidth, h: window.innerHeight };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    const p = s4?.stored?.party;
    ctx.expect(!!p && s4.free && Math.abs((p.x * s4.w) - s4.x) <= 2 && Math.abs((p.y * s4.h) - s4.y) <= 2,
      "4. « Enregistrer »: the centre stored in fractions of the window, the Party stays there");

    // 5. Reload.
    await reload();
    const s5 = await script(`await pause(500); return { ...look(), w: window.innerWidth, h: window.innerHeight };`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    ctx.expect(s5?.free && !!p && Math.abs((p.x * s5.w) - s5.x) <= 2 && Math.abs((p.y * s5.h) - s5.y) <= 2,
      "5. after a reload of the page, the Party is back at the stored centre");

    // 6. Allowed zone.
    const s6 = await script(`await open(); await drag(-3000, 0); const after = look(); await click("cancel"); return after;`);
    ctx.log(`6. ${JSON.stringify(s6)}`);
    ctx.expect(s6 && s6.left >= s1.controls - 1, `6. dragged far left: kept right of the scene controls (left ${s6?.left} ≥ ${s1.controls})`);

    // 7. Reset.
    const s7 = await script(`await open(); await click("reset", "party"); await click("save"); return look();`);
    ctx.log(`7. ${JSON.stringify(s7)}`);
    ctx.expect(s7 && !s7.free && !s7.stored?.party && Math.abs(s7.x - home.x) <= 2 && Math.abs(s7.y - home.y) <= 2,
      "7. « Réinitialiser » then « Enregistrer »: stored centre removed, the Party back in its place of today");
  }
};
