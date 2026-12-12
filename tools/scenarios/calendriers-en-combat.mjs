/**
 * Layout step A1 (journal §93): the calendars of dnd5e, Calendaria and Simple Timekeeping & Calendar hidden while a combat is
 * started on the viewed scene, with the client setting `calendarsHideInCombat` on.
 * Each id of `core/calendars.mjs` is checked on the real widget when its module drew it, and on a stand-in `<div>` with the same id
 * otherwise (the rule is by id); Calendaria's stopwatch and big calendar get stand-ins too, and must stay visible.
 *  1. The generated rule is in the page, and lists the ids.
 *  2. Setting on, no combat: everything visible, no `ddu-in-combat` on body.
 *  3. A combat created on the scene but not started: everything visible.
 *  4. Combat started: both classes on body, every calendar hidden, the stopwatch and big calendar visible.
 *  5. Setting turned off during the combat: everything visible at once, except what a module hides by its own option; on again:
 *     hidden again.
 *  6. Combat deleted: everything visible, `ddu-in-combat` gone.
 * Restored: the setting, the combat, the stand-ins.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`;
 * add `ACTIVER=3ds-atlas,calendaria,simple-timekeeping` to draw the real widgets).
 */
const UI_ID = "darsh-dnd-ui";
const KEPT = ["calendaria-stopwatch", "calendaria-big-cal"];

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const style = document.getElementById("ddu-calendars-in-combat");
  const ids = (style?.dataset.ids ?? "").split(" ").filter(Boolean);
  const kept = ${JSON.stringify(KEPT)};
  const shown = id => { const el = document.getElementById(id); return el ? getComputedStyle(el).display !== "none" : null; };
  const look = () => ({
    inCombat: document.body.classList.contains("ddu-in-combat"),
    hideOn: document.body.classList.contains("ddu-hide-calendars"),
    hidden: ids.filter(id => shown(id) === false),
    visible: ids.filter(id => shown(id) === true),
    kept: kept.filter(id => shown(id) === true),
    // Hidden by its own module (Simple Timekeeping's own "hide in combat" puts the class 'hidden' on its root, SimpleTimekeeping.js:938).
    own: ids.filter(id => document.getElementById(id)?.classList.contains("hidden"))
  });
`;

export default {
  name: "Combat UI layout A1: calendars hidden while a combat is started, back when it ends (Combat UI §93)",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const has = await ctx.call("run-script", { code: `return game.settings.settings.has("${UI_ID}.calendarsHideInCombat");` });
    if ( has?.result !== true ) { ctx.log("setting calendarsHideInCombat missing (Combat UI without step A1): not applicable"); return; }
    const { tokens } = await ctx.scene();
    const token = tokens.find(t => t.actorId);
    if ( !token ) { ctx.log("no token with an actor on the scene: not applicable"); return; }

    // 1. The rule, the real widgets, the stand-ins.
    const start = await script(`
      const before = game.settings.get("${UI_ID}", "calendarsHideInCombat");
      const real = ids.filter(id => document.getElementById(id));
      for ( const id of [...ids, ...kept] ) {
        if ( document.getElementById(id) ) continue;
        const el = document.createElement("div");
        el.id = id; el.dataset.dasBench = "calendars"; el.textContent = id;
        (document.querySelector("#ui-top") ?? document.body).append(el);
      }
      const active = Object.fromEntries(["calendaria", "simple-timekeeping", "3ds-atlas"].map(m => [m, !!game.modules.get(m)?.active]));
      active.stHideInCombat = active["simple-timekeeping"] ? !!game.settings.get("simple-timekeeping", "configuration")?.hideInCombat : null;
      return { before, real, active, css: style?.textContent ?? null, combats: game.combats.filter(c => c.scene?.id === canvas.scene?.id).length };`);
    ctx.log(`1. modules ${JSON.stringify(start?.active)}; real widgets drawn: ${JSON.stringify(start?.real)}; rule: ${start?.css}`);
    ctx.expect(!!start?.css && ["calendar-hud", "calendaria-hud", "simple-timekeeping"].every(id => start.css.includes(`#${id}`)),
      "1. the generated rule is in the page and lists dnd5e's, Calendaria's and Simple Timekeeping's ids");
    if ( start?.combats ) { ctx.log(`a combat already exists on this scene (${start.combats}): not applicable`); return; }

    ctx.restore(() => script(`
      for ( const c of game.combats.filter(c => c.getFlag?.("world", "dasBenchCalendars")) ) await c.delete();
      document.querySelectorAll('[data-das-bench="calendars"]').forEach(el => el.remove());
      await game.settings.set("${UI_ID}", "calendarsHideInCombat", args.before);
      return true;`, { before: start?.before ?? false }));

    // 2. Setting on, no combat.
    const s2 = await script(`await game.settings.set("${UI_ID}", "calendarsHideInCombat", true); await pause(200); return look();`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2?.hideOn && !s2.inCombat && !s2.hidden.length, "2. setting on, no combat: every calendar visible");

    // 3. A combat created, not started.
    const s3 = await script(`
      const combat = await Combat.create({ scene: canvas.scene.id, active: true, flags: { world: { dasBenchCalendars: true } } });
      await combat.createEmbeddedDocuments("Combatant", [{ tokenId: args.token, sceneId: canvas.scene.id, actorId: args.actor }]);
      await pause(400);
      return { ...look(), viewed: game.combats.viewed?.id === combat.id, started: combat.started };`, { token: token.id, actor: token.actorId });
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3?.viewed && !s3.started && !s3.inCombat && !s3.hidden.length, "3. combat created, not started: every calendar visible");

    // 4. Combat started.
    const s4 = await script(`
      const combat = game.combats.find(c => c.getFlag("world", "dasBenchCalendars"));
      await combat.startCombat();
      await pause(600);
      return { ...look(), started: combat.started };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(s4?.started && s4.inCombat && s4.hideOn, "4. combat started: both classes on body");
    ctx.expect(s4 && !s4.visible.length && s4.hidden.length >= 6, `4. combat started: every calendar hidden (hidden ${s4?.hidden?.length}, visible ${JSON.stringify(s4?.visible)})`);
    ctx.expect(s4?.kept?.length === KEPT.length, "4. Calendaria's stopwatch and big calendar stay visible");

    // 5. Setting off, then on again, during the combat.
    const s5 = await script(`
      await game.settings.set("${UI_ID}", "calendarsHideInCombat", false); await pause(200);
      const off = look();
      await game.settings.set("${UI_ID}", "calendarsHideInCombat", true); await pause(200);
      return { off, on: look() };`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    ctx.expect(s5?.off && !s5.off.hideOn && s5.off.inCombat && s5.off.hidden.every(id => s5.off.own.includes(id)),
      `5. setting off during the combat: every calendar back at once (still hidden by its own module: ${JSON.stringify(s5?.off?.own)})`);
    ctx.expect(s5?.on && !s5.on.visible.length, "5. setting on again: hidden again");

    // 6. Combat deleted.
    const s6 = await script(`
      for ( const c of game.combats.filter(c => c.getFlag("world", "dasBenchCalendars")) ) await c.delete();
      await pause(600);
      return look();`);
    ctx.log(`6. ${JSON.stringify(s6)}`);
    ctx.expect(s6 && !s6.inCombat && !s6.hidden.length, "6. combat ended: every calendar back");

    // Simple Timekeeping logs its own errors when the world's calendar does not suit it ("Failed to generate full date text"): not
    // this module's. They are drained here and counted; any other error still fails the scenario.
    const errors = (await ctx.clientErrors()) ?? [];
    const text = e => String(e?.message ?? e?.text ?? e);
    const theirs = errors.filter(e => /Failed to generate full date text|modules\/simple-timekeeping\//.test(text(e)));
    if ( theirs.length ) ctx.log(`Simple Timekeeping logged ${theirs.length} error(s) of its own (its calendar settings), not counted`);
    const rest = errors.filter(e => !theirs.includes(e));
    ctx.expect(!rest.length, `no other error in the GM console${rest.length ? ` — ${rest.map(text).join(" | ").slice(0, 1500)}` : ""}`);
  }
};
