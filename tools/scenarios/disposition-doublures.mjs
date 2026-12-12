/**
 * Layout correction (#47, the owner's remark after playing the mode): in the « Disposition de l'interface » mode, an absent
 * component (no combat: no Strip; no party member: no Party; no token controlled and no character: no Bar) is shown as a
 * stand-in of the size it would have with about five characters, so that it can be placed; and the mode's banner opens at the
 * centre of the window, above the frames.
 *  1. Start: no combat on the scene, the Party emptied (world setting « connected players only », only the GM is connected),
 *     no token controlled: the three components are absent.
 *  2. Mode opened: three frames, each over a stand-in of its component (5 sample portraits for the Party and the Strip); the
 *     banner centred in the window, nothing over its centre.
 *  3. « Annuler »: no stand-in left, the three components absent again, their attributes as before the mode.
 *  4. Mode opened again, each frame dragged, the Bar made larger, « Enregistrer »: three centres stored, no stand-in left.
 *  5. The real components made to appear (the Party filled, a combat of five started, a token controlled): each one at its
 *     stored centre, within a few pixels.
 * The Party is put on the right side: its frame's controls must open toward the inside, whole on screen.
 * Restored: `layoutPositions`, `scaleBar`, `partyConnectedOnly`, `partyPosition`, the combat created, the token released.
 *
 * Run on the bench: `npm run banc:passe -- --banc auto --module darsh-dnd-ui "<worktree>" "<this file>"`.
 */
const UI_ID = "darsh-dnd-ui";
const PARTS = ["bar", "party", "frieze"];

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
  const box = e => { const r = e?.getBoundingClientRect(); return r?.width ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) } : null; };
  const drawn = p => !!el(p) && !el(p).hidden && !!el(p).getBoundingClientRect().width;
  const attrs = p => ({ hidden: el(p)?.hidden, cls: el(p)?.className, kids: el(p)?.children.length });
  const stored = () => game.settings.get("${UI_ID}", "layoutPositions");
  const drag = async (p, dx, dy) => {
    const f = frame(p); const r = f.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.bottom - 6;
    const fire = (target, type, ox, oy) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x + ox, clientY: y + oy }));
    fire(f, "pointerdown", 0, 0); fire(window, "pointermove", dx / 2, dy / 2); fire(window, "pointermove", dx, dy); fire(window, "pointerup", dx, dy);
    await pause(400);
  };
  const closeNotes = async () => { for ( const app of [...foundry.applications.instances.values()] ) if ( app.id === "das-release-notes" ) await app.close(); };`;

export default {
  name: "Combat UI layout: stand-ins for absent components, banner at the centre (#47)",

  async run(ctx) {
    const script = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;

    // 1. Start: the three components absent.
    const s1 = await script(`
      await closeNotes();
      if ( game.combats.some(c => c.scene?.id === canvas.scene?.id) ) return { busy: true };
      const before = { positions: stored(), scaleBar: game.settings.get("${UI_ID}", "scaleBar"),
        connected: game.settings.get("${UI_ID}", "partyConnectedOnly"), side: game.settings.get("${UI_ID}", "partyPosition") };
      await game.settings.set("${UI_ID}", "partyPosition", "right");    // the Party's frame against the window's right edge
      await game.settings.set("${UI_ID}", "layoutPositions", {});
      await game.settings.set("${UI_ID}", "partyConnectedOnly", true);
      canvas.tokens.releaseAll();
      await pause(1500);
      return { before, character: !!game.user.character, drawn: Object.fromEntries(${JSON.stringify(PARTS)}.map(p => [p, drawn(p)])),
        attrs: Object.fromEntries(${JSON.stringify(PARTS)}.map(p => [p, attrs(p)])) };`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    if ( s1?.busy ) { ctx.log("a combat already exists on this scene: not played"); return; }
    if ( !s1?.before ) { ctx.expect(false, "1. start state read"); return; }
    ctx.restore(() => script(`
      if ( root() ) await click("cancel");
      for ( const c of game.combats.filter(c => c.getFlag?.("world", "dasBenchStandIn")) ) await c.delete();
      await pause(1000);
      canvas.tokens.releaseAll();
      await game.settings.set("${UI_ID}", "layoutPositions", args.positions ?? {});
      await game.settings.set("${UI_ID}", "scaleBar", args.scaleBar);
      await game.settings.set("${UI_ID}", "partyConnectedOnly", args.connected);
      await game.settings.set("${UI_ID}", "partyPosition", args.side);
      return true;`, s1.before));
    if ( !ctx.expect(PARTS.every(p => !s1.drawn[p]), "1. no combat, the Party empty, no token controlled: the three components absent") ) return;

    // 2. The mode: three frames over stand-ins; the banner centred.
    const s2 = await script(`
      await open();
      const banner = root()?.querySelector(".ddu-layout__banner"); const b = box(banner);
      const hit = b ? document.elementFromPoint(b.x, b.y) : null;
      const out = { banner: b, view: { w: window.innerWidth, h: window.innerHeight }, onTop: !!hit && banner.contains(hit),
        cap: Math.round(34 * parseFloat(getComputedStyle(document.documentElement).fontSize)) + 1 };    // the banner's 34rem cap
      // #47: every frame control whole on screen (the Party's frame is against the right edge).
      out.cut = [...root().querySelectorAll(".ddu-layout__frame:not([hidden]) > .ddu-layout__name, .ddu-layout__frame:not([hidden]) > .ddu-layout__row")]
        .map(r => r.getBoundingClientRect()).filter(r => (r.left < 0) || (r.top < 0) || (r.right > window.innerWidth) || (r.bottom > window.innerHeight))
        .map(r => [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
      for ( const p of ${JSON.stringify(PARTS)} ) {
        out[p] = { frame: !frame(p)?.hidden && box(frame(p)), comp: box(el(p)), standIn: el(p)?.querySelectorAll(".ddu-standin").length ?? 0,
          portraits: el(p)?.querySelectorAll(".ddu-standin .ddu-portrait").length ?? 0,
          portrait: box(el(p)?.querySelector(".ddu-standin .ddu-portrait")), scale: el(p)?.style.getPropertyValue("--ddu-scale") };
      }
      return out;`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    for ( const p of PARTS ) {
      ctx.expect(s2?.[p]?.frame && s2[p].standIn > 0 && s2[p].comp && Math.abs(s2[p].frame.x - s2[p].comp.x) <= 2,
        `2. ${p}: a frame over its stand-in (${JSON.stringify(s2?.[p]?.comp)})`);
    }
    ctx.expect(s2?.party?.portraits === 5 && s2?.frieze?.portraits === 5, "2. five sample portraits in the Party's and the Strip's stand-ins");
    const b = s2?.banner;
    ctx.expect(!!b && Math.abs(b.x - (s2.view.w / 2)) <= 4 && Math.abs(b.y - (s2.view.h / 2)) <= 4 && s2.onTop && (b.w <= Math.min(s2.cap, s2.view.w - 16)) && (b.h <= s2.view.h - 16),
      `2. the banner centred in the window (${b?.x}, ${b?.y} for ${s2?.view?.w} × ${s2?.view?.h}), a compact panel no wider than ${s2?.cap} px, whole on screen (${b?.w} × ${b?.h}), nothing over it`);
    ctx.expect(Array.isArray(s2?.cut) && !s2.cut.length, `2. every frame control whole on screen, the Party on the right (cut: ${JSON.stringify(s2?.cut)})`);

    // 3. « Annuler » leaves nothing behind.
    const s3 = await script(`
      await click("cancel");
      return { left: document.querySelectorAll(".ddu-standin").length, root: !!root(),
        attrs: Object.fromEntries(${JSON.stringify(PARTS)}.map(p => [p, attrs(p)])) };`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3 && !s3.root && s3.left === 0 && PARTS.every(p => JSON.stringify(s3.attrs[p]) === JSON.stringify(s1.attrs[p])),
      "3. « Annuler »: no stand-in left, the three components as before the mode (hidden, classes, children)");

    // 4. Placed on the stand-ins, saved.
    const s4 = await script(`
      await open();
      await drag("party", 260, -40); await drag("frieze", -120, 180); await drag("bar", 80, -160);
      await click("size+", "bar");
      const seen = Object.fromEntries(${JSON.stringify(PARTS)}.map(p => [p, box(el(p))]));
      await click("save"); await pause(500);
      return { seen, stored: stored(), scaleBar: game.settings.get("${UI_ID}", "scaleBar"), left: document.querySelectorAll(".ddu-standin").length,
        drawn: Object.fromEntries(${JSON.stringify(PARTS)}.map(p => [p, drawn(p)])), view: { w: window.innerWidth, h: window.innerHeight } };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(PARTS.every(p => s4?.stored?.[p]), "4. « Enregistrer » on the stand-ins: the three centres stored");
    ctx.expect(s4?.scaleBar === s1.before.scaleBar + 5, `4. the Bar made larger on its stand-in: scaleBar ${s1.before.scaleBar} → ${s4?.scaleBar}`);
    ctx.expect(s4?.left === 0 && PARTS.every(p => !s4.drawn[p]), "4. after « Enregistrer »: no stand-in left, the three components absent again");

    // 5. The real components appear where their stand-ins were.
    const { tokens } = await ctx.scene();
    const five = tokens.filter(t => t.actorId).slice(0, 5);
    const s5 = await script(`
      await game.settings.set("${UI_ID}", "partyConnectedOnly", false);
      const combat = await Combat.create({ scene: canvas.scene.id, active: true, flags: { world: { dasBenchStandIn: true } } });
      await combat.createEmbeddedDocuments("Combatant", args.ids.map(id => ({ tokenId: id, sceneId: canvas.scene.id })));
      await combat.startCombat();
      canvas.tokens.get(args.ids.at(-1))?.control({ releaseOthers: true });
      await pause(2500); await closeNotes();
      const want = stored(); const W = window.innerWidth, H = window.innerHeight;
      const out = {};
      for ( const p of ${JSON.stringify(PARTS)} ) {
        const real = box(el(p));
        out[p] = { real, want: want[p] && { x: Math.round(want[p].x * W), y: Math.round(want[p].y * H) },
          free: el(p)?.classList.contains("ddu-free"), standIn: el(p)?.querySelectorAll(".ddu-standin").length };
      }
      return out;`, { ids: five.map(t => t.id) });
    ctx.log(`5. ${JSON.stringify(s5)}`);
    for ( const p of PARTS ) {
      const r = s5?.[p];
      const seen = s4?.seen?.[p];
      ctx.log(`5. ${p}: stand-in ${seen?.w} × ${seen?.h}, real ${r?.real?.w} × ${r?.real?.h}`);
      ctx.expect(r?.real && r.free && !r.standIn && Math.abs(r.real.x - seen.x) <= 4 && Math.abs(r.real.y - seen.y) <= 4,
        `5. ${p}: the real component where its stand-in was saved (${seen?.x}, ${seen?.y} → ${r?.real?.x}, ${r?.real?.y})`);
    }
  }
};
