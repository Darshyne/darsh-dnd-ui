/**
 * Layout step A4 (journal §97, #47): free position, played on the Party (the component the bench client draws) with pointer
 * events on its frame in the « Disposition de l'interface » mode.
 *  1. The client setting `layoutPositions` exists; the Party set on the left (this scenario's steps assume it, whatever the
 *     bench client kept from earlier passes), with no free position at the start.
 *  2. Frame dragged 200 px right: the Party follows (preview, class `ddu-free`), nothing written.
 *  3. « Annuler »: the Party back in its place, no class, nothing written.
 *  4. Dragged again, « Enregistrer »: its centre stored in fractions of the window, the Party stays there.
 *  5. The GM page reloaded: the Party comes back at the stored centre.
 *  6. Dragged far to the left: kept right of the scene controls (allowed zone); « Annuler ».
 *  7. « Réinitialiser », « Enregistrer »: the stored centre removed, the Party back in its place of today.
 *  8–9. The Bar (a token controlled) and the Strip (a combat started), each: frame dragged, « Enregistrer », page reloaded; its
 *     on-screen box inside the allowed zone at the stored centre, the element under its centre belongs to it (it takes the
 *     pointer), Foundry's hotbar noted. For the Bar, a filter button found at its point and clicked: the Bar's own handler
 *     toggles it (clicked twice, back as it was).
 * Restored: `layoutPositions`, `partyPosition` (value and raw key), the table follower state, the mode closed, the combat created, the token released.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
const UI_ID = "darsh-dnd-ui";
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const party = () => document.querySelector(".ddu-party");
  const root = () => document.getElementById("ddu-layout-mode");
  const frame = (p = "party") => root()?.querySelector(\`.ddu-layout__frame[data-part="\${p}"]\`);
  const open = async () => { game.keybindings.actions.get("${UI_ID}.layoutMode").onDown({}); await pause(300); };
  const click = async (action, p) => {
    root()?.querySelector(\`button[data-action="\${action}"]\${p ? \`[data-part="\${p}"]\` : ""}\`)?.click();
    await pause(400);
  };
  const centre = () => { const r = party().getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), left: Math.round(r.left) }; };
  const stored = () => game.settings.settings.has("${UI_ID}.layoutPositions") ? game.settings.get("${UI_ID}", "layoutPositions") : undefined;
  // A drag on the frame itself, away from its controls (its middle-bottom), by pointer events.
  const drag = async (dx, dy, p = "party") => {
    const f = frame(p); const r = f.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.bottom - 6;
    const fire = (target, type, ox, oy) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x + ox, clientY: y + oy }));
    fire(f, "pointerdown", 0, 0); fire(window, "pointermove", dx / 2, dy / 2); fire(window, "pointermove", dx, dy); fire(window, "pointerup", dx, dy);
    await pause(400);
  };
  // A5: a drag that ends with the pointer at (tx, ty), held before the release to read the magnets.
  const dragTo = async (p, tx, ty) => {
    const f = frame(p); const r = f.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.bottom - 6;
    const fire = (target, type, px, py) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: px, clientY: py }));
    const lit = () => [...root().querySelectorAll(".ddu-layout__magnet")].filter(m => !m.hidden)
      .map(m => m.dataset.edge + (m.classList.contains("ddu-layout__magnet--on") ? "*" : ""));
    fire(f, "pointerdown", x, y); fire(window, "pointermove", (x + tx) / 2, (y + ty) / 2);
    const away = lit();
    fire(window, "pointermove", tx, ty);
    const during = lit();
    fire(window, "pointerup", tx, ty); await pause(400);
    return { away, during, after: lit(), free: document.querySelector(".ddu-" + p)?.classList.contains("ddu-free") };
  };
  // A component's box on screen, against the allowed zone and its stored centre; what the pointer finds at its centre.
  const inspect = p => {
    const el = document.querySelector(".ddu-" + p); const r = el?.getBoundingClientRect();
    if ( !r?.width ) return { drawn: false };
    const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const zone = { left: document.getElementById("scene-controls")?.getBoundingClientRect().right ?? 0,
      right: document.getElementById("sidebar")?.getBoundingClientRect().left ?? window.innerWidth };
    const want = stored()?.[p];
    const hot = document.getElementById("hotbar"); const hr = hot?.getBoundingClientRect();
    return { drawn: true, free: el.classList.contains("ddu-free"), box: [r.left, r.top, r.right, r.bottom].map(Math.round),
      inZone: r.left >= zone.left - 1 && r.right <= zone.right + 1 && r.top >= -1 && r.bottom <= window.innerHeight + 1,
      atStored: !!want && Math.abs(want.x * window.innerWidth - c.x) <= 3 && Math.abs(want.y * window.innerHeight - c.y) <= 3,
      hit: (() => {
        // A control of its own (button, portrait, cell): the box itself lets the pointer through where it has nothing (Foundry, pointer-events: none).
        const own = [...el.querySelectorAll("button, .ddu-portrait, .ddu-cell")].find(e => e.getBoundingClientRect().width);
        const o = own?.getBoundingClientRect();
        return o ? el.contains(document.elementFromPoint(o.left + o.width / 2, o.top + o.height / 2)) : null;
      })(),
      at: (() => {
        const own = [...el.querySelectorAll("button, .ddu-portrait, .ddu-cell")].find(e => e.getBoundingClientRect().width);
        const o = own?.getBoundingClientRect(); if ( !o ) return null;
        const chain = []; for ( let e = document.elementFromPoint(o.left + o.width / 2, o.top + o.height / 2); e && chain.length < 6; e = e.parentElement ) chain.push(e.tagName + (e.id ? "#" + e.id : "") + (e.classList[0] ? "." + e.classList[0] : ""));
        return { own: own.tagName + "." + own.classList[0], box: [o.left, o.top].map(Math.round), chain };
      })(),
      hotbar: hot ? { shown: !!hr?.width && getComputedStyle(hot).display !== "none", box: [hr.left, hr.top, hr.right, hr.bottom].map(Math.round) } : null };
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
      // The Party on the left, set here rather than taken from the bench client's state (a scenario sets what it checks).
      const shared = await import("/modules/${UI_ID}/scripts/shared.mjs");
      const sideBefore = { raw: game.settings.storage.get("client").getItem("${UI_ID}.partyPosition"),
        value: game.settings.get("${UI_ID}", "partyPosition"), follows: shared.followsTable() };
      shared.setFollowsTable(false);
      await game.settings.set("${UI_ID}", "partyPosition", "left");
      await pause(400);
      return { before: before ?? null, has: before !== undefined, sideBefore, ...look(), controls: Math.round(document.getElementById("scene-controls")?.getBoundingClientRect().right ?? 0) };`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    if ( s1?.noParty ) { ctx.log("no Party drawn on this client: not applicable"); return; }
    if ( !ctx.expect(s1?.has, "1. the client setting layoutPositions exists") ) return;
    ctx.restore(() => script(`
      if ( root() ) await click("cancel");
      await game.settings.set("${UI_ID}", "layoutPositions", args.before ?? {});
      await game.settings.set("${UI_ID}", "partyPosition", args.side.value);
      if ( args.side.raw === null ) game.settings.storage.get("client").removeItem("${UI_ID}.partyPosition");
      (await import("/modules/${UI_ID}/scripts/shared.mjs")).setFollowsTable(args.side.follows);
      return true;`, { before: s1.before, side: s1.sideBefore }));
    ctx.expect(!s1.free, "1. the Party has no free position at the start");
    const home = { x: s1.x, y: s1.y, left: s1.left };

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
    // Since A6, « Réinitialiser » also gives the Party the table's size (else the default): its left edge, where it is anchored, is the check.
    ctx.expect(s7 && !s7.free && !s7.stored?.party && Math.abs(s7.left - home.left) <= 2 && Math.abs(s7.y - home.y) <= 4,
      "7. « Réinitialiser » then « Enregistrer »: stored centre removed, the Party back in its place of today");

    // 8–9. The Bar and the Strip: a token controlled (the Bar draws), a combat started (the Strip draws).
    const { tokens } = await ctx.scene();
    const token = tokens.find(t => t.actorId);
    if ( !token ) { ctx.log("8. no token with an actor on the scene: Bar and Strip not played"); return; }
    // The DAS release-notes window opens on the bench at each load and covers the top of the screen: closed (it is not this test).
    const control = `for ( const app of [...foundry.applications.instances.values()] ) if ( app.id === "das-release-notes" ) await app.close();
      const t = canvas.tokens.get(args.token); t?.control({ releaseOthers: true }); await pause(1500);`;
    const setup = await script(`
      if ( game.combats.some(c => c.scene?.id === canvas.scene?.id) ) return { busy: true };
      const combat = await Combat.create({ scene: canvas.scene.id, active: true, flags: { world: { dasBenchPosition: true } } });
      await combat.createEmbeddedDocuments("Combatant", [{ tokenId: args.token, sceneId: canvas.scene.id, actorId: args.actor }]);
      await combat.startCombat();
      ${control}
      return { bar: inspect("bar"), frieze: inspect("frieze") };`, { token: token.id, actor: token.actorId });
    ctx.log(`8. before: ${JSON.stringify(setup)}`);
    ctx.restore(() => script(`
      // The combat ended while the token is still controlled, so the Bar redraws out of its turn before it is hidden.
      for ( const c of game.combats.filter(c => c.getFlag?.("world", "dasBenchPosition")) ) await c.delete();
      await pause(1500);
      canvas.tokens.get(args.token)?.release();
      await pause(500);
      return true;`, { token: token.id }));
    if ( setup?.busy ) { ctx.log("8. a combat already exists on this scene: Bar and Strip not played"); return; }
    if ( !ctx.expect(setup?.bar?.drawn && setup?.frieze?.drawn, "8. token controlled and combat started: the Bar and the Strip are drawn") ) return;

    for ( const [p, dx, dy, label] of [["bar", 100, -250, "Bar"], ["frieze", 150, 200, "Strip"]] ) {
      const saved = await script(`${control} await open(); await drag(args.dx, args.dy, args.p); await click("save"); return inspect(args.p);`,
        { token: token.id, p, dx, dy });
      ctx.log(`${label} saved: ${JSON.stringify(saved)}`);
      await reload();
      const after = await script(`
        ${control}
        const seen = inspect(args.p);
        let clickTest = null;
        if ( args.p === "bar" ) {
          const button = document.querySelector('.ddu-bar [data-action="filter"][data-filter="action"]');
          const r = button?.getBoundingClientRect();
          const target = r?.width ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("button") : null;
          const state = () => !!document.querySelector('.ddu-bar [data-action="filter"][data-filter="action"]')?.classList.contains("ddu-filter--on");
          const before = state(); target?.click(); await pause(400); const toggled = state();
          document.querySelector('.ddu-bar [data-action="filter"][data-filter="action"]')?.click(); await pause(400);
          clickTest = { found: target === button, before, toggled, back: state() };
        }
        return { ...seen, click: clickTest };`, { token: token.id, p });
      ctx.log(`${label} after reload: ${JSON.stringify(after)}`);
      ctx.expect(after?.drawn && after.free && after.inZone && after.atStored,
        `${label}: after a reload, inside the allowed zone at the stored centre (${JSON.stringify(after?.box)})`);
      ctx.expect(after?.hit, `${label}: the element under one of its own controls belongs to it (it takes the pointer)`);
      if ( p === "bar" ) {
        ctx.expect(after?.click?.found && (after.click.toggled !== after.click.before) && (after.click.back === after.click.before),
          "Bar: a filter button found at its point, clicked: the Bar's own handler toggles it");
        ctx.log(`Bar: Foundry's hotbar ${JSON.stringify(after?.hotbar)} (before the move: ${JSON.stringify(setup.bar.hotbar)})`);
      }
    }

    // 10–12 (A5, magnets). The Bar and the Strip are free here (saved above).
    const m = await script(`${control} await open();
      const H = window.innerHeight, sideLeft = document.getElementById("sidebar").getBoundingClientRect().left;
      const strip = document.querySelector(".ddu-frieze").getBoundingClientRect();
      const out = await dragTo("frieze", strip.left + strip.width / 2, H / 2);           // ends outside: stays free
      const strip2 = document.querySelector(".ddu-frieze").getBoundingClientRect();
      const top = await dragTo("frieze", strip2.left + strip2.width / 2, 20);             // ends in the top band
      const bar = document.querySelector(".ddu-bar").getBoundingClientRect();
      const bottom = await dragTo("bar", bar.left + bar.width / 2, H - 20);               // ends in the bottom band
      await click("save");
      const s = stored();
      return { out, top, bottom, stored: s, barVars: document.querySelector(".ddu-bar").style.getPropertyValue("--ddu-free-left"),
        friezeVars: document.querySelector(".ddu-frieze").style.getPropertyValue("--ddu-free-left"), sideLeft };`, { token: token.id });
    ctx.log(`10. magnets: ${JSON.stringify(m)}`);
    ctx.expect(m?.out?.during?.join() === "top" && m.out.after.length === 0 && m.out.free,
      "10. Strip dragged to mid-screen: only its top edge shown during the drag, none after, it stays free");
    ctx.expect(m?.top?.away?.join() === "top" && m.top.during.join() === "top*" && m.top.after.length === 0 && !m.top.free,
      "11. Strip dropped in its top band: the edge lit during the drag only, back into Foundry's flow (no free class)");
    // #47 (magnets that slide): dropped in its band, a component is glued to its edge where it was dropped (`{ along }`, or nothing
    // when dropped in the middle), never a free position.
    const glued = v => (v === undefined) || ((v.x === undefined) && Number.isFinite(v.along));
    ctx.expect(m?.bottom?.during?.join() === "bottom*" && !m.bottom.free && glued(m.stored?.bar) && glued(m.stored?.frieze) && !m.barVars && !m.friezeVars,
      `11. Bar dropped in its bottom band, then « Enregistrer »: Bar and Strip glued to their edges, no free class or variable (${JSON.stringify(m?.stored)})`);

    const side = await script(`await open();
      const before = game.settings.get("${UI_ID}", "partyPosition");
      const sideLeft = document.getElementById("sidebar").getBoundingClientRect().left;
      const d = await dragTo("party", sideLeft - 20, window.innerHeight / 2);
      const unsaved = game.settings.get("${UI_ID}", "partyPosition");
      await click("save"); await pause(600);
      const r = document.querySelector(".ddu-party").getBoundingClientRect();
      return { before, d, unsaved, after: game.settings.get("${UI_ID}", "partyPosition"), stored: stored(),
        free: document.querySelector(".ddu-party").classList.contains("ddu-free"), right: Math.round(r.right), sideLeft: Math.round(sideLeft) };`);
    ctx.log(`12. Party to the right: ${JSON.stringify(side)}`);
    if ( side?.before ) ctx.restore(() => script(`await game.settings.set("${UI_ID}", "partyPosition", args.v); return true;`, { v: side.before }));
    ctx.expect(side?.d?.during?.join() === "left,right*" && side.unsaved === side.before,
      "12. Party dragged to the right edge: both sides shown, the right lit; the side setting untouched before « Enregistrer »");
    ctx.expect(side?.after === "right" && !side.stored?.party && !side.free && (side.sideLeft - side.right) <= 40,
      "12. « Enregistrer »: side setting « right », no free position, the Party in its own placement on the right");

    // 13. The side follows the last gesture only: snapped on the other side (left), then dropped mid-screen, saved: the side is
    //     unchanged and the Party stays at its free position.
    const last = await script(`await open();
      const before = game.settings.get("${UI_ID}", "partyPosition");
      const left = document.getElementById("scene-controls").getBoundingClientRect().right;
      const snapped = await dragTo("party", left + 20, window.innerHeight / 2);
      const dropped = await dragTo("party", window.innerWidth / 2, window.innerHeight / 2);
      await click("save"); await pause(600);
      const r = document.querySelector(".ddu-party").getBoundingClientRect();
      return { before, snapped, dropped, after: game.settings.get("${UI_ID}", "partyPosition"), stored: stored(),
        free: document.querySelector(".ddu-party").classList.contains("ddu-free"), x: Math.round(r.left + r.width / 2), w: window.innerWidth };`);
    ctx.log(`13. snapped left, then dropped mid-screen: ${JSON.stringify(last)}`);
    ctx.expect(last?.snapped?.during?.join() === "left*,right" && !last.dropped?.during?.some(e => e.endsWith("*")),
      "13. snapped on the other side, then dragged to mid-screen: no edge lit at the drop");
    ctx.expect(last?.after === last?.before && last?.free && !!last.stored?.party && Math.abs(last.x - last.w / 2) <= 12 && Math.abs(last.stored.party.x * last.w - last.x) <= 5,
      `13. « Enregistrer »: side setting unchanged (${last?.before} → ${last?.after}), the Party kept at its free position mid-screen`);
  }
};
