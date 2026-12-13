/**
 * Foundry's right sidebar folded and unfolded: the Party on the right follows the sidebar's edge, the Bar and the Strip stay
 * inside the space between the scene controls and the sidebar. Played on the bench's GM client (Sylaene's token controlled).
 *  1. Default layout (no stored position), the Party on the right, sidebar unfolded: the Party sits 8 px left of the sidebar.
 *  2. Sidebar folded (ui.sidebar.toggleExpanded(false), animated 250 ms): the Party again 8 px left of the sidebar's new edge,
 *     the Bar and the Strip whole between the scene controls and the sidebar.
 *  3. Sidebar unfolded again: the same, the Party not over the sidebar.
 *  4. The Party glued and slid down (`{ along: 0.3 }`): folded then unfolded, it keeps 8 px from the sidebar and its share.
 * Restored: `layoutPositions`, `partyPosition`, the sidebar's state, the token released.
 */
const UI_ID = "darsh-dnd-ui";

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const el = p => document.querySelector(".ddu-" + p);
  const rect = e => { const r = e?.getBoundingClientRect(); return r?.width ? { left: Math.round(r.left), right: Math.round(r.right),
    top: Math.round(r.top), bottom: Math.round(r.bottom) } : null; };
  const measure = () => ({ party: rect(el("party")), bar: rect(el("bar")), frieze: rect(el("frieze")),
    sidebar: rect(document.getElementById("sidebar")), controls: rect(document.getElementById("scene-controls")),
    expanded: ui.sidebar.expanded, stored: game.settings.get("${UI_ID}", "layoutPositions") });
  const fold = async expanded => { ui.sidebar.toggleExpanded(expanded); await pause(900); return measure(); };
`;

/** The checks shared by every state: the Party's gap to the sidebar, the Bar and the Strip inside the zone. */
function check(ctx, label, m) {
  const gap = m?.party && m.sidebar ? m.sidebar.left - m.party.right : null;
  ctx.expect(gap !== null && gap >= 0 && gap <= 16, `${label}: the Party left of the sidebar, ${gap} px from its edge (sidebar left ${m?.sidebar?.left})`);
  for ( const part of ["bar", "frieze"] ) {
    const r = m?.[part];
    if ( !r ) continue;
    ctx.expect(r.right <= m.sidebar.left + 2 && r.left >= (m.controls?.right ?? 0) - 2,
      `${label}: the ${part} between the scene controls and the sidebar (${r.left}–${r.right}, zone ${m.controls?.right}–${m.sidebar.left})`);
  }
}

export default {
  name: "Combat UI: the right sidebar folded and unfolded — the Party follows its edge, the Bar and the Strip stay in the zone",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const script = async (code, args = {}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;

    // 1. Default layout, sidebar unfolded.
    const s1 = await script(`
      const storage = game.settings.storage.get("client");
      const keys = ["layoutPositions", "partyPosition"];
      const before = { raw: Object.fromEntries(keys.map(k => [k, storage.getItem("${UI_ID}." + k)])),
        values: Object.fromEntries(keys.map(k => [k, game.settings.get("${UI_ID}", k)])), expanded: ui.sidebar.expanded };
      await game.settings.set("${UI_ID}", "layoutPositions", {});
      await game.settings.set("${UI_ID}", "partyPosition", "right");
      canvas.tokens.releaseAll(); canvas.tokens.get(args.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( el("bar")?.querySelector(".ddu-cell") ) break;
      await pause(800);
      return { before, m: await fold(true) };`, { id: druid.id });
    ctx.restore(async () => {
      await script(`
        const storage = game.settings.storage.get("client");
        // Set through the settings (their onChange moves the Party back to its side), then the raw keys as they were.
        for ( const [k, v] of Object.entries(args.values) ) await game.settings.set("${UI_ID}", k, v);
        for ( const [k, v] of Object.entries(args.raw) ) if ( v === null ) storage.removeItem("${UI_ID}." + k);
        ui.sidebar.toggleExpanded(args.expanded); canvas.tokens.releaseAll(); return true;`, s1.before);
    });
    ctx.log(`1. ${JSON.stringify(s1?.m)}`);
    if ( !ctx.expect(s1?.m?.party && s1.m.expanded, "1. the Party drawn on the right, the sidebar unfolded") ) return;
    check(ctx, "1. unfolded", s1.m);

    // 2. Folded.
    const s2 = await script(`return fold(false);`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2 && !s2.expanded && s2.sidebar.left > s1.m.sidebar.left + 100, `2. the sidebar folded (left ${s1.m.sidebar.left} → ${s2?.sidebar?.left})`);
    check(ctx, "2. folded", s2);

    // 3. Unfolded again.
    const s3 = await script(`return fold(true);`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    check(ctx, "3. unfolded again", s3);

    // 4. The Party glued and slid down: folded, then unfolded.
    const s4 = await script(`
      await game.settings.set("${UI_ID}", "layoutPositions", { party: { along: 0.3 } }); await pause(600);
      const start = measure(); const folded = await fold(false); const unfolded = await fold(true);
      return { start, folded, unfolded };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    check(ctx, "4. slid, folded", s4?.folded);
    check(ctx, "4. slid, unfolded again", s4?.unfolded);
    ctx.expect(s4?.unfolded?.stored?.party?.along === 0.3 && Math.abs((s4.unfolded.party?.top ?? 0) - (s4.start.party?.top ?? 0)) <= 4,
      `4. the share kept (${JSON.stringify(s4?.unfolded?.stored?.party)}), the Party at the same height (${s4?.start?.party?.top} → ${s4?.unfolded?.party?.top})`);
  }
};
