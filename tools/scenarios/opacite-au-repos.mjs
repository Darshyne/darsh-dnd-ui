/**
 * Layout step A2 (journal §94): a resting opacity per component (Bar, Party, Strip). Each per-component setting is "inherit"
 * by default and then follows the general setting `fadeOpacity`, exactly as before A2.
 * The opacity read is the real computed `opacity` of `.ddu-bar`, `.ddu-party` and `.ddu-frieze` once the fade transition is over;
 * a component not drawn on this client gets a stand-in `<div>` with its class (the rule is by class), logged as such.
 *  1. All three on "inherit", general 30: the three at 0.3, no per-component variable on the root.
 *  2. Bar 70: the Bar at 0.7, the Party and the Strip still at 0.3.
 *  3. General moved to 60: the Bar stays at 0.7, the other two follow to 0.6.
 *  4. Party 100, Strip 10: Party 1, Strip 0.1, Bar 0.7.
 *  5. All three back to "inherit": the three at 0.6, the root variables gone.
 * Restored: the four settings, the stand-ins.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
const UI_ID = "darsh-dnd-ui";
const PARTS = { bar: "fadeBar", party: "fadeParty", frieze: "fadeFrieze" };

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const parts = ${JSON.stringify(Object.keys(PARTS))};
  const el = part => document.querySelector(".ddu-" + part);
  const read = () => Object.fromEntries(parts.map(p => [p, Math.round(Number(getComputedStyle(el(p)).opacity) * 100) / 100]));
  // The fade transition is switched off on the three components for the whole scenario (inline style, removed at the end), so
  // the computed opacity is the resting value at once; a component under the mouse or awake would read 1 by design: logged.
  const settle = async () => {
    await pause(200);
    const root = document.documentElement.style;
    const awake = parts.filter(p => el(p).matches(":hover, .ddu-awake, .ddu-bar--turn"));
    return { opacity: read(), vars: parts.filter(p => root.getPropertyValue("--ddu-fade-opacity-" + p) !== ""), awake };
  };
  const set = async (values) => { for ( const [k, v] of Object.entries(values) ) await game.settings.set("${UI_ID}", k, v); return settle(); };
`;

export default {
  name: "Combat UI layout A2: a resting opacity per component, the general setting by default (Combat UI §94)",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const has = await ctx.call("run-script", { code: `return game.settings.settings.has("${UI_ID}.fadeBar");` });
    if ( has?.result !== true ) { ctx.log("setting fadeBar missing (Combat UI without step A2): not applicable"); return; }

    const start = await script(`
      const keys = ["fadeOpacity", ...${JSON.stringify(Object.values(PARTS))}];
      const before = Object.fromEntries(keys.map(k => [k, game.settings.get("${UI_ID}", k)]));
      const standIns = [];
      for ( const p of parts ) {
        const own = el(p);
        // A component that sits under the mouse or holds its "awake" state stays at 1 by design: not a resting reading.
        if ( own && !own.matches(":hover, .ddu-awake, .ddu-bar--turn") ) continue;
        const div = document.createElement("div");
        div.className = "ddu-" + p; div.dataset.dasBench = "fade";
        if ( own ) own.classList.add("ddu-bench-skip");
        document.body.prepend(div);
        standIns.push(p);
      }
      for ( const p of parts ) { el(p).style.transition = "none"; el(p).dataset.dasBenchFade = "1"; }
      return { before, standIns };`);
    ctx.log(`start: ${JSON.stringify(start)}`);
    ctx.restore(() => script(`
      document.querySelectorAll('[data-das-bench="fade"]').forEach(e => e.remove());
      document.querySelectorAll(".ddu-bench-skip").forEach(e => e.classList.remove("ddu-bench-skip"));
      document.querySelectorAll("[data-das-bench-fade]").forEach(e => { e.style.transition = ""; delete e.dataset.dasBenchFade; });
      for ( const [k, v] of Object.entries(args.before) ) await game.settings.set("${UI_ID}", k, v);
      return true;`, { before: start?.before ?? {} }));

    const same = (got, want) => !!got && Object.entries(want).every(([p, v]) => got.opacity[p] === v);

    const s1 = await script(`return set({ fadeBar: "inherit", fadeParty: "inherit", fadeFrieze: "inherit", fadeOpacity: 30 });`);
    ctx.log(`1. ${JSON.stringify(s1)}`);
    ctx.expect(same(s1, { bar: 0.3, party: 0.3, frieze: 0.3 }) && !s1.vars.length,
      "1. all on « inherit », general 30: the three at 0.3, no per-component variable");

    const s2 = await script(`return set({ fadeBar: "70" });`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(same(s2, { bar: 0.7, party: 0.3, frieze: 0.3 }) && s2.vars.join() === "bar", "2. Bar 70: the Bar alone at 0.7");

    const s3 = await script(`return set({ fadeOpacity: 60 });`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(same(s3, { bar: 0.7, party: 0.6, frieze: 0.6 }), "3. general 60: the Bar keeps 0.7, the other two follow");

    const s4 = await script(`return set({ fadeParty: "100", fadeFrieze: "10" });`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(same(s4, { bar: 0.7, party: 1, frieze: 0.1 }), "4. Party 100, Strip 10: each its own value");

    const s5 = await script(`return set({ fadeBar: "inherit", fadeParty: "inherit", fadeFrieze: "inherit" });`);
    ctx.log(`5. ${JSON.stringify(s5)}`);
    ctx.expect(same(s5, { bar: 0.6, party: 0.6, frieze: 0.6 }) && !s5.vars.length,
      "5. all back to « inherit »: the three follow the general 60, the root variables gone");
  }
};
