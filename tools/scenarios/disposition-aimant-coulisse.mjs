/**
 * #47 (the owner's correction of step A5): a component glued to its edge slides along it, played on the bench's GM client
 * (Sylaene's token controlled for the Bar, the Party on the right side, the Strip as its stand-in).
 *  1. Start: no stored position, the Party on the right.
 *  2. Mode opened, the Bar dragged left inside its bottom band, « Enregistrer »: stored as a share `{ along }` below 0, the Bar
 *     still in Foundry's flow (no free position), its bottom edge where it was, its centre moved left.
 *  3. The GM page reloaded: the same share, the Bar at the same place.
 *  4. Mode opened, the Bar made larger twice: its bottom edge has not moved (it grows from its edge); « Annuler ».
 *  5. The Party dragged down inside its right band, « Enregistrer »: `{ along }` above 0, its centre lower, no free position.
 *  6. The Strip's stand-in dragged out of its top band: a free position `{ x, y }`; « Annuler ».
 *  7. « Réinitialiser » on the Bar, « Enregistrer »: no stored position, the Bar back in the middle of its edge.
 *  8. A table layout with the Bar slid right reaches this client following the table: the Bar slides right.
 * Restored: `layoutPositions`, `partyPosition`, `scaleBar`, the table's layout, the token released.
 */
const UI_ID = "darsh-dnd-ui";

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const root = () => document.getElementById("ddu-layout-mode");
  const el = p => document.querySelector(".ddu-" + p);
  const frame = p => root()?.querySelector(\`.ddu-layout__frame[data-part="\${p}"]\`);
  const open = async () => { game.keybindings.actions.get("${UI_ID}.layoutMode").onDown({}); await pause(600); };
  const click = async (action, p) => {
    root()?.querySelector(\`button[data-action="\${action}"]\${p ? \`[data-part="\${p}"]\` : ""}\`)?.click();
    await pause(500);
  };
  const box = p => { const r = el(p)?.getBoundingClientRect(); return r?.width ? { cx: Math.round(r.left + r.width / 2),
    cy: Math.round(r.top + r.height / 2), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width) } : null; };
  const stored = () => game.settings.get("${UI_ID}", "layoutPositions");
  const free = p => el(p)?.classList.contains("ddu-free") ?? null;
  const slide = p => el(p)?.style.getPropertyValue("--ddu-slide") || "";
  // A drag of a frame (from its middle-bottom) by pointer events, released at (tx, ty).
  const dragTo = async (p, tx, ty) => {
    const f = frame(p); const r = f.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.bottom - 6;
    const fire = (target, type, px, py) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: px, clientY: py }));
    fire(f, "pointerdown", x, y); fire(window, "pointermove", (x + tx) / 2, (y + ty) / 2); fire(window, "pointermove", tx, ty);
    const during = { free: free(p), slide: slide(p) };
    fire(window, "pointerup", tx, ty); await pause(500);
    return during;
  };
  const sidebar = () => document.getElementById("sidebar")?.getBoundingClientRect().left ?? window.innerWidth;
`;

export default {
  name: "Combat UI layout (#47): magnets slide along their edge — Bar left, Party down, Strip out free, reset, table follower",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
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
    const control = () => script(`canvas.tokens.releaseAll(); canvas.tokens.get(args.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( el("bar")?.querySelector(".ddu-cell") ) break;
      await pause(800); return true;`, { id: druid.id });

    // 1. Start.
    const s1 = await script(`
      const storage = game.settings.storage.get("client");
      const before = { raw: Object.fromEntries(["layoutPositions", "partyPosition", "scaleBar"].map(k => [k, storage.getItem("${UI_ID}." + k)])),
        table: game.settings.get("${UI_ID}", "layoutTable"),
        follows: (await import("/modules/${UI_ID}/scripts/shared.mjs")).followsTable() };
      await game.settings.set("${UI_ID}", "layoutPositions", {});
      await game.settings.set("${UI_ID}", "partyPosition", "right");
      return before;`);
    ctx.restore(async () => {
      await script(`
        if ( root() ) await click("cancel");
        const storage = game.settings.storage.get("client");
        await game.settings.set("${UI_ID}", "layoutTable", args.table ?? {});
        for ( const [k, v] of Object.entries(args.raw) ) (v === null ? storage.removeItem("${UI_ID}." + k) : storage.setItem("${UI_ID}." + k, v));
        const shared = await import("/modules/${UI_ID}/scripts/shared.mjs"); shared.setFollowsTable(args.follows); shared.replayLayout();
        canvas.tokens.releaseAll(); return true;`, s1);
    });
    await control();
    const s1b = await script(`return { bar: box("bar"), party: box("party"), stored: stored() };`);
    ctx.log(`1. ${JSON.stringify(s1b)}`);
    if ( !ctx.expect(s1b?.bar && s1b.party && !Object.keys(s1b.stored ?? {}).length, "1. the Bar and the Party drawn, no stored position") ) return;

    // 2. The Bar slid left along the bottom.
    const s2 = await script(`
      await open();
      const during = await dragTo("bar", args.bar.cx - 300, window.innerHeight - 20);
      await click("save"); await pause(800);
      return { during, stored: stored(), bar: box("bar"), free: free("bar"), slide: slide("bar") };`, s1b);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2?.during && !s2.during.free && parseFloat(s2.during.slide) < 0, "2. during the drag inside the band: glued (no free position), slid left");
    ctx.expect(s2?.stored?.bar?.along < 0 && !s2.free, `2. saved: the Bar stored as a share along its edge (${JSON.stringify(s2?.stored?.bar)}), no free position`);
    ctx.expect(Math.abs((s2?.bar?.bottom ?? 0) - s1b.bar.bottom) <= 2 && (s2?.bar?.cx ?? 9999) < s1b.bar.cx - 100,
      `2. its bottom edge kept (${s1b.bar.bottom} → ${s2?.bar?.bottom}), its centre moved left (${s1b.bar.cx} → ${s2?.bar?.cx})`);

    // 3. After a reload.
    await reload();
    await control();
    const s3 = await script(`return { stored: stored(), bar: box("bar"), free: free("bar") };`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3?.stored?.bar?.along === s2?.stored?.bar?.along && !s3.free && Math.abs((s3?.bar?.cx ?? 0) - s2.bar.cx) <= 4,
      "3. after a reload of the page: the same share, the Bar at the same place, glued");

    // 4. The Bar grows from its edge.
    const s4 = await script(`
      await open(); const start = box("bar");
      await click("size+", "bar"); await click("size+", "bar"); await pause(500);
      const grown = box("bar"); await click("cancel");
      return { start, grown };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(s4?.grown && (s4.grown.w > s4.start.w) && Math.abs(s4.grown.bottom - s4.start.bottom) <= 2,
      `4. the Bar made larger: wider (${s4?.start?.w} → ${s4?.grown?.w}), its bottom edge has not moved (${s4?.start?.bottom} → ${s4?.grown?.bottom})`);

    // 5. The Party slid down its right side.
    const s5 = await script(`
      await open(); const start = box("party");
      const pointerY = frame("party").getBoundingClientRect().bottom - 6;    // where dragTo grabs the frame
      const during = await dragTo("party", sidebar() - 20, pointerY + 150);
      await click("save"); await pause(800);
      return { start, during, stored: stored(), party: box("party"), free: free("party") };`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    ctx.expect(s5?.stored?.party?.along > 0 && !s5.free && (s5?.party?.cy ?? 0) > s5.start.cy + 50,
      `5. the Party slid down its side: stored ${JSON.stringify(s5?.stored?.party)}, centre ${s5?.start?.cy} → ${s5?.party?.cy}, no free position`);

    // 6. The Strip (its stand-in) dragged out of its band: free.
    const s6 = await script(`
      await open(); const start = box("frieze");
      if ( !start ) { await click("cancel"); return { none: true }; }
      await dragTo("frieze", start.cx, Math.round(window.innerHeight / 2) - 120);
      const draft = (await import("/modules/${UI_ID}/scripts/apps/layout-mode.mjs")).LayoutMode.current?.positions?.frieze;
      const isFree = free("frieze"); await click("cancel");
      return { draft, free: isFree };`);
    ctx.log(`6. ${JSON.stringify(s6)}`);
    ctx.expect(s6?.draft && Number.isFinite(s6.draft.x) && Number.isFinite(s6.draft.y) && s6.free, "6. the Strip dragged out of its band: a free position");

    // 7. « Réinitialiser » on the Bar.
    const s7 = await script(`
      await open(); await click("reset", "bar"); await click("save"); await pause(800);
      return { stored: stored(), bar: box("bar"), slide: slide("bar") };`);
    ctx.log(`7. ${JSON.stringify(s7)}`);
    ctx.expect(s7 && !s7.stored?.bar && !s7.slide && Math.abs((s7?.bar?.cx ?? 0) - s1b.bar.cx) <= 4,
      `7. « Réinitialiser »: no stored position, the Bar back in the middle of its edge (${s1b.bar.cx} → ${s7?.bar?.cx})`);

    // 8. A table layout with an offset reaches a follower.
    const s8 = await script(`
      const storage = game.settings.storage.get("client");
      const shared = await import("/modules/${UI_ID}/scripts/shared.mjs");
      for ( const k of ["scaleBar", "fadeBar", "scaleParty", "fadeParty", "scaleFrieze", "fadeFrieze", "layoutPositions", "partyPosition"] ) storage.removeItem("${UI_ID}." + k);
      shared.setFollowsTable(true);
      await game.settings.set("${UI_ID}", "layoutTable", { layoutPositions: { bar: { along: 0.5 } }, partyPosition: "right" });
      await pause(1200);
      return { follows: shared.followsTable(), slide: slide("bar"), bar: box("bar") };`);
    ctx.log(`8. ${JSON.stringify(s8)}`);
    ctx.expect(s8?.follows && parseFloat(s8.slide) > 0 && (s8?.bar?.cx ?? 0) > s1b.bar.cx + 50,
      `8. the table's layout with the Bar slid right reaches the follower (slide ${s8?.slide}, centre ${s1b.bar.cx} → ${s8?.bar?.cx})`);
  }
};
