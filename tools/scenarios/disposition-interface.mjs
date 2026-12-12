/**
 * Layout step A3a (journal §95, #47): the « Disposition de l'interface » mode, played without a real mouse (buttons clicked in the
 * page, the mode opened by its keybinding's action).
 *  1. Opened: class on body, banner, a frame over each drawn component, the three components inert, the Bar's keys do nothing.
 *  2. Bar + (size) and Strip − (opacity): previewed on the CSS variables, no setting written.
 *  3. Escape: the mode stays.
 *  4. Cancel: mode closed, nothing inert, the Bar's size and the Strip's opacity back, no setting written.
 *  5. Opened again, Party + (size) and − (opacity), Save: exactly those two settings written, mode closed.
 *  6. Opened again, the character's turn starts (class `ddu-bar--turn` put on the Bar): closed without saving, with a message.
 *  7. (A3b) Opened again, the Party's resize handle dragged 20 px down by pointer events: the size shown in the frame and the
 *     Party's scale follow the drag (same steps and bounds as − / +), nothing written; Cancel: size back, nothing written.
 * Restored: the six settings, the Bar's class, the mode closed.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
const UI_ID = "darsh-dnd-ui";
const KEYS = ["scaleBar", "scaleParty", "scaleFrieze", "fadeBar", "fadeParty", "fadeFrieze"];

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const keys = ${JSON.stringify(KEYS)};
  const values = () => Object.fromEntries(keys.map(k => [k, game.settings.get("${UI_ID}", k)]));
  const part = p => document.querySelector(".ddu-" + p);
  const root = () => document.getElementById("ddu-layout-mode");
  const open = async () => { game.keybindings.actions.get("${UI_ID}.layoutMode").onDown({}); await pause(200); };
  const click = async (action, p) => {
    root()?.querySelector(\`button[data-action="\${action}"]\${p ? \`[data-part="\${p}"]\` : ""}\`)?.click();
    await pause(300);
  };
  const look = () => ({
    on: document.body.classList.contains("ddu-layout-mode"),
    banner: !!root()?.querySelector(".ddu-layout__banner"),
    frames: [...(root()?.querySelectorAll(".ddu-layout__frame:not([hidden])") ?? [])].map(f => f.dataset.part),
    drawn: ["bar", "party", "frieze"].filter(p => { const r = part(p)?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0; }),
    inert: ["bar", "party", "frieze"].filter(p => part(p)?.inert),
    barScale: part("bar")?.style.getPropertyValue("--ddu-scale") ?? null,
    friezeFade: document.documentElement.style.getPropertyValue("--ddu-fade-opacity-frieze"),
    settings: values()
  });
`;

export default {
  name: "Combat UI layout A3a: « Disposition de l'interface » — preview, cancel, save, inert content, closed at the turn (Combat UI §95)",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const has = await ctx.call("run-script", { code: `return !!game.keybindings.actions.get("${UI_ID}.layoutMode");` });
    if ( has?.result !== true ) { ctx.log("keybinding layoutMode missing (Combat UI without step A3a): not applicable"); return; }

    // A known starting point: sizes 100, opacities on « inherit ».
    const start = await script(`
      const before = values();
      for ( const k of keys ) await game.settings.set("${UI_ID}", k, k.startsWith("scale") ? 100 : "inherit");
      await pause(300);
      return { before, now: look() };`);
    ctx.log(`start: ${JSON.stringify(start)}`);
    ctx.restore(() => script(`
      if ( root() ) await click("cancel");
      part("bar")?.classList.remove("ddu-bar--turn");
      for ( const [k, v] of Object.entries(args.before) ) await game.settings.set("${UI_ID}", k, v);
      return true;`, { before: start?.before ?? {} }));
    const initial = start?.now?.settings;

    // 1. Opened.
    const s1 = await script(`
      await open();
      const slot = game.keybindings.actions.get("${UI_ID}.customSlot1").onDown({ event: new KeyboardEvent("keydown") });
      return { ...look(), slot };`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    ctx.expect(s1?.on && s1.banner, "1. mode opened: class on body and banner");
    ctx.expect(s1 && s1.drawn.length > 0 && s1.drawn.every(p => s1.frames.includes(p) && s1.inert.includes(p)),
      `1. each drawn component (${s1?.drawn}) has its frame and is inert`);
    ctx.expect(s1?.slot === false, "1. the Bar's key 1 does nothing while the mode is on");

    // 2. Preview.
    const s2 = await script(`await click("size+", "bar"); await click("fade", "frieze"); return look();`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(!!s2 && s2.barScale !== start?.now?.barScale && s2.friezeFade !== "",
      "2. Bar larger and Strip fainter, previewed on the CSS variables");
    ctx.expect(JSON.stringify(s2?.settings) === JSON.stringify(initial), "2. no setting written during the preview");

    // 3. Escape.
    const s3 = await script(`
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      await pause(300);
      return look();`);
    ctx.expect(s3?.on, "3. Escape does not close the mode");

    // 4. Cancel.
    const s4 = await script(`await click("cancel"); return look();`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(s4 && !s4.on && !s4.banner && !s4.inert.length, "4. cancel: mode closed, nothing inert");
    ctx.expect(s4 && s4.barScale === start?.now?.barScale && s4.friezeFade === "", "4. cancel: the Bar's size and the Strip's opacity back");
    ctx.expect(JSON.stringify(s4?.settings) === JSON.stringify(initial), "4. cancel: no setting written");

    // 5. Save.
    const s5 = await script(`await open(); await click("size+", "party"); await click("fade", "party"); await click("save"); await pause(300); return look();`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    const written = s5 ? KEYS.filter(k => String(s5.settings[k]) !== String(initial?.[k])) : [];
    ctx.expect(s5 && !s5.on && !s5.inert.length, "5. save: mode closed, nothing inert");
    ctx.expect(written.join() === "scaleParty,fadeParty" && s5.settings.scaleParty === 105 && s5.settings.fadeParty !== "inherit",
      `5. save: only the Party's size and opacity written (${JSON.stringify(written)})`);

    // 6. The character's turn starts while the mode is on.
    const s6 = await script(`
      await open();
      const bar = part("bar");
      if ( !bar ) return { skipped: true };
      const settings = JSON.stringify(values());
      bar.classList.add("ddu-bar--turn");
      await pause(400);
      const after = look();
      bar.classList.remove("ddu-bar--turn");
      return { ...after, same: settings === JSON.stringify(values()) };`);
    ctx.log(`6. ${JSON.stringify(s6)}`);
    if ( s6?.skipped ) ctx.log("6. no Bar drawn on this client: turn check not played");
    else ctx.expect(s6 && !s6.on && s6.same, "6. the character's turn starts: mode closed without saving");

    // 7. The Party's resize handle (A3b), dragged by pointer events (the window listens to the moves during the drag).
    const s7 = await script(`
      await open();
      const handle = root()?.querySelector('.ddu-layout__handle[data-part="party"]');
      const rect = part("party")?.getBoundingClientRect();
      if ( !handle || !rect?.height ) { await click("cancel"); return { skipped: true }; }
      const percent = game.settings.get("${UI_ID}", "scaleParty");
      const scaleBefore = part("party").style.getPropertyValue("--ddu-scale");
      const h = handle.getBoundingClientRect();
      const x = h.left + 5, y = h.top + 5;
      const fire = (target, type, dy) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y + dy }));
      fire(handle, "pointerdown", 0); fire(window, "pointermove", 10); fire(window, "pointermove", 20); fire(window, "pointerup", 20);
      await pause(200);
      const expected = Math.min(150, Math.max(50, Math.round((percent * (rect.height + 40) / rect.height) / 5) * 5));
      const shown = root().querySelector('.ddu-layout__frame[data-part="party"] [data-value="size"]').textContent;
      const scaleDragged = part("party").style.getPropertyValue("--ddu-scale");
      const written = game.settings.get("${UI_ID}", "scaleParty");
      fire(window, "pointermove", 80);    // after the end: no longer followed
      await pause(100);
      const afterEnd = root().querySelector('.ddu-layout__frame[data-part="party"] [data-value="size"]').textContent;
      await click("cancel");
      return { percent, height: rect.height, expected, shown, scaleBefore, scaleDragged, written, afterEnd,
        scaleCancelled: part("party").style.getPropertyValue("--ddu-scale"), settingCancelled: game.settings.get("${UI_ID}", "scaleParty") };`);
    ctx.log(`7. ${JSON.stringify(s7)}`);
    if ( s7?.skipped ) ctx.log("7. no Party drawn on this client: handle check not played");
    else {
      ctx.expect(s7 && s7.shown === `${s7.expected} %` && s7.expected !== s7.percent && s7.scaleDragged !== s7.scaleBefore,
        `7. handle dragged 20 px: size ${s7?.percent} → ${s7?.shown} (expected ${s7?.expected} %), previewed`);
      ctx.expect(s7 && s7.written === s7.percent && s7.afterEnd === s7.shown, "7. nothing written during the drag, nothing followed after it");
      ctx.expect(s7 && s7.settingCancelled === s7.percent && s7.scaleCancelled === s7.scaleBefore, "7. cancel: the Party's size back");
    }
  }
};
