/**
 * PR #36: companions and summons in the Party, beneath their character (default) or beside it (client setting `partyCompanionsPlace`),
 * on the GM's client and on a player's (« claude player », opened by the bench). A temporary illustrated scene, a dnd5e Primary Party of
 * three characters: a ranger with one creature its player owns, a necromancer with five summons, a fighter with nothing.
 *  1. nobody touched the setting: beneath on both clients, one flat list as before;
 *  2. the GM chooses « beside »: the player's column does not change; then the player chooses it too;
 *  3. beside, Party on the left, on the right, at 60 % and 150 %, at a free position: companions on the inner side of the portrait,
 *     two at most in height, the first ones against the portrait, nothing cut off;
 *  4. the mouse: a companion answers; the empty space beside a character without companion belongs to the map;
 *  5. the GM still reorders the characters by drag and drop;
 *  6. the setting's row is in the settings window, tab Party (light and dark interface).
 * Put back: settings (raw client values), primary party, scenes, actors.
 *
 * Bench: `npm run banc:passe -- --banc auto --module darsh-dnd-ui "<worktree>" "<this file>"`. Screenshots with `DAS_CAPTURE_DIR`,
 * through the debugging ports of the bench's two Chromes.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const UI_ID = "darsh-dnd-ui";
const KEYS = ["partyCompanionsPlace", "partyPosition", "partyPlacement", "partyCollapsed", "scaleParty", "layoutPositions", "party", "partyHideInCombat"];

/** A PNG of a page of the bench: the GM's Chrome, or the player's (its port + 10). */
export async function capture(name, player = false) {
  const dir = process.env.DAS_CAPTURE_DIR;
  const port = { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
  if ( !dir || !port ) return null;
  const page = (await (await fetch(`http://127.0.0.1:${port + (player ? 10 : 0)}/json/list`)).json())
    .find(t => (t.type === "page") && t.url.includes("/game"));
  if ( !page ) return null;
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const data = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("screenshot timed out")), 15000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png" } }));
    ws.onmessage = m => { const r = JSON.parse(m.data); if ( r.id === 1 ) { clearTimeout(timer); resolve(r.result?.data); } };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("no page")); };
  }).finally(() => ws.close());
  if ( !data ) return null;
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${name}.png`);
  await writeFile(file, Buffer.from(data, "base64"));
  return file;
}

/** In a page: writes the client settings of `args.set`, waits for the column, reads where each portrait is. */
const LOOK = `
  for ( const [k, v] of Object.entries(args.set ?? {}) ) await game.settings.set("${UI_ID}", k, v);
  await new Promise(r => setTimeout(r, 700));
  const el = document.getElementById("ddu-party");
  const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const face = m => box(m.querySelector(".ddu-portrait"));
  const groups = [];
  for ( const m of el.querySelectorAll(".ddu-party__member") ) {
    if ( m.classList.contains("ddu-party__member--companion") ) {
      const c = box(m), hit = document.elementFromPoint((face(m).l + face(m).r) / 2, (face(m).t + face(m).b) / 2);
      groups.at(-1).companions.push({ ...face(m), member: c, hit: hit?.closest(".ddu-party__member") === m });
    } else groups.push({ id: m.dataset.actorId, ...face(m), companions: [] });
  }
  const last = groups.find(g => g.id === args.none), right = el.classList.contains("ddu-party--right");
  const beside = last ? document.elementFromPoint(right ? last.l - 60 : last.r + 60, (last.t + last.b) / 2) : null;
  return { value: game.settings.get("${UI_ID}", "partyCompanionsPlace"), raw: game.settings.storage.get("client").getItem("${UI_ID}.partyCompanionsPlace"),
    column: box(el), right, w: innerWidth, h: innerHeight, cut: el.scrollWidth > el.clientWidth + 1, tall: el.scrollHeight > el.clientHeight + 1,
    rows: el.querySelectorAll(".ddu-party__row").length, flat: el.querySelectorAll(".ddu-party__list > li.ddu-party__member").length,
    map: beside ? { board: beside.id === "board", inParty: !!beside.closest("#ddu-party"), what: beside.id || beside.className } : null, groups };`;

/** What is wrong with a column drawn « beneath » (as before the setting). */
function beneathFaults(s, counts) {
  const out = [];
  if ( s.rows || (s.flat !== counts.reduce((a, n) => a + n + 1, 0)) ) out.push(`not one flat list (${s.rows} rows, ${s.flat} members)`);
  s.groups.forEach((g, i) => {
    if ( g.companions.length !== counts[i] ) out.push(`character ${i}: ${g.companions.length} companions`);
    let top = g.b;
    for ( const c of g.companions ) { if ( c.t < top - 1 ) out.push(`character ${i}: a companion is not beneath`); top = c.b; }
  });
  return out;
}

/** What is wrong with a column drawn « beside ». */
function besideFaults(s, counts) {
  const out = [];
  if ( s.rows !== counts.length ) out.push(`${s.rows} rows`);
  if ( s.cut ) out.push("the column scrolls sideways");
  if ( (s.column.l < -1) || (s.column.r > s.w + 1) ) out.push("the column leaves the window");
  const away = (a, b) => (s.right ? b.l - a.r : a.l - b.r);    // the gap from b to a, going inside the screen
  s.groups.forEach((g, i) => {
    if ( g.companions.length !== counts[i] ) out.push(`character ${i}: ${g.companions.length} companions`);
    g.companions.forEach((c, n) => {
      if ( away(c, g) < 7 ) out.push(`character ${i}, companion ${n + 1}: not on the inner side, or its colour line touches the portrait`);
      if ( (c.t < g.t - 2) || (c.b > g.b + 3) ) out.push(`character ${i}, companion ${n + 1}: taller than the portrait`);
      if ( !s.tall && !c.hit ) out.push(`character ${i}, companion ${n + 1}: the mouse does not reach it`);
      if ( (n >= 2) && (away(c, g.companions[n - 2]) < 6) ) out.push(`character ${i}, companion ${n + 1}: not past companion ${n - 1}`);
    });
  });
  return out;
}

export default {
  name: "Combat UI: companions beneath or beside their character (PR #36)",
  players: true,

  async run(ctx) {
    const gm = async (code, args = {}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const shot = async (name, player) => {
      const file = await capture(name, player).catch(err => err.message);
      if ( file ) ctx.log(`screenshot: ${file}`);
    };
    const READ = `const s = game.settings.storage.get("client"); return Object.fromEntries(args.keys.map(k => [k, s.getItem("${UI_ID}." + k)]));`;
    // A value never chosen goes back to « never chosen »: its default is set first (the page redraws), then the key removed.
    const PUT = `const s = game.settings.storage.get("client");
      for ( const [k, v] of Object.entries(args.raw) ) {
        const def = game.settings.settings.get("${UI_ID}." + k).default;
        await game.settings.set("${UI_ID}", k, v === null ? def : JSON.parse(v));
        if ( v === null ) s.removeItem("${UI_ID}." + k);
      }
      return true;`;
    const rawGm = await gm(READ, { keys: KEYS });
    ctx.restore(() => gm(PUT, { raw: rawGm }));
    const rawPlayer = await ctx.asPlayer(READ, { keys: KEYS });
    ctx.restorePlayer(PUT, { raw: rawPlayer });

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      // Windows other modules open on load would cover the column.
      for ( const app of [...foundry.applications.instances.values()] ) if ( app.hasFrame && app.rendered ) await app.close();
      ui.notifications.clear();
      const paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const player = game.users.getName("claude player"), OWN = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
      const world = Object.fromEntries(["partyMembers", "partyConnectedOnly", "partyCompanions", "partyOrder"].map(k => [k, game.settings.get("${UI_ID}", k)]));
      const primary = game.settings.get("dnd5e", "primaryParty")?.actor?.id ?? null;
      const active = game.scenes.active?.id ?? null;
      const T = "systems/dnd5e/tokens/";
      const make = (name, type, img, extra = {}) => Actor.implementation.create({ name, type, img: T + img, ownership: { default: 0, ...extra.ownership },
        prototypeToken: { texture: { src: T + img }, actorLink: true, disposition: 1 }, flags: { ...TEST, ...extra.flags },
        system: { attributes: { hp: { value: extra.hp ?? 30, max: 30 } } } });
      const mine = { ownership: { [player.id]: OWN } };
      const ranger = await make("Ranger", "character", "heroes/RangerBow.webp", mine);
      const wizard = await make("Necromancer", "character", "heroes/WizardTome.webp");
      const fighter = await make("Fighter", "character", "heroes/FighterShield.webp");
      const [spell] = await wizard.createEmbeddedDocuments("Item", [{ name: "Animate Dead", type: "spell", img: "icons/svg/skull.svg" }]);
      const wolf = await make("Wolf", "npc", "beast/DireWolf.webp", mine);
      const dead = [];
      for ( const [i, img] of ["Skeleton", "SkeletonArmed", "Ghoul", "Ghast", "Mummy"].entries() ) {
        dead.push(await make(img, "npc", "undead/" + img + ".webp", { hp: 30 - (6 * i), flags: { dnd5e: { summon: { origin: spell.uuid } } } }));
      }
      const group = await Actor.implementation.create({ name: "DAS companions (test)", type: "group", flags: TEST,
        system: { members: [ranger, wizard, fighter].map(a => ({ actor: a.id })) } });
      const scene = await Scene.create({ name: "DAS companions (test)", width: 3500, height: 3800, padding: 0, grid: { size: 100, distance: 5 },
        levels: [{ _id: "dasCompanionsLvl", name: "Tomb", elevation: { bottom: 0, top: 20 },
          background: { src: "modules/das-tomb-serpent-kings/assets/maps/level2-upper-lower-tombs.webp" } }], initialLevel: "dasCompanionsLvl",
        tokenVision: false, flags: TEST, ownership: { default: 2 } });
      const cast = [ranger, wolf, wizard, ...dead, fighter];
      await wizard.toggleStatusEffect("blinded", { active: true });
      await dead[0].toggleStatusEffect("prone", { active: true });
      const docs = [];
      for ( const [i, a] of cast.entries() ) docs.push((await a.getTokenDocument({ x: 1500 + (100 * (i % 3)), y: 1500 + (100 * Math.floor(i / 3)) })).toObject());
      await scene.createEmbeddedDocuments("Token", docs);
      await scene.activate();
      for ( const end = Date.now() + 15000; (Date.now() < end) && ((canvas.scene?.id !== scene.id) || !canvas.ready || canvas.loading); ) await new Promise(r => setTimeout(r, 200));
      if ( canvas.scene?.id !== scene.id ) await scene.view();
      await canvas.pan({ x: 1650, y: 1650, scale: 1 });
      await game.settings.set("dnd5e", "primaryParty", { actor: group.id });
      for ( const [k, v] of Object.entries({ partyMembers: "primary", partyConnectedOnly: false, partyCompanions: true, partyOrder: [] }) ) await game.settings.set("${UI_ID}", k, v);
      return { world, primary, active, paused, scene: scene.id, actors: [...cast, group].map(a => a.id), ranger: ranger.id, wizard: wizard.id, none: fighter.id,
        tokens: scene.tokens.size };`);
    if ( !ctx.expect(setup?.tokens === 9, "test scene, party and companions ready") ) return;
    ctx.restore(() => gm(`
      for ( const [k, v] of Object.entries(args.world) ) await game.settings.set("${UI_ID}", k, v);
      await game.settings.set("dnd5e", "primaryParty", { actor: args.primary });
      if ( args.paused ) await game.togglePause(true, { broadcast: true });
      if ( args.active ) await game.scenes.get(args.active)?.activate();
      for ( const end = Date.now() + 15000; (Date.now() < end) && ((canvas.scene?.id === args.scene) || !canvas.ready || canvas.loading); ) await new Promise(r => setTimeout(r, 200));
      await game.scenes.get(args.scene)?.delete();
      await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.get(id)));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const COUNTS = [1, 5, 0];
    const base = { partyPosition: "left", partyPlacement: "auto", partyCollapsed: false, scaleParty: 100, layoutPositions: {}, party: true, partyHideInCombat: false };
    const sides = { GM: set => gm(LOOK, { set, none: setup.none }), player: set => ctx.asPlayer(LOOK, { set, none: setup.none }) };
    await ctx.asPlayer(`for ( const end = Date.now() + 20000; (Date.now() < end) && ((canvas.scene?.id !== args.scene) || !canvas.ready); ) await new Promise(r => setTimeout(r, 200));
      ui.notifications.clear();
      await canvas.pan({ x: 1650, y: 1650, scale: 1 });
      return true;`, { scene: setup.scene });
    const ORDER = [setup.ranger, setup.wizard, setup.none];
    const check = (who, what, state, faults) => {
      const order = state.groups.map(g => g.id).join() === ORDER.join() ? [] : ["characters missing or in another order"];
      const wrong = [...order, ...(order.length ? [] : faults(state, COUNTS))];
      ctx.expect(!wrong.length, `${who}, ${what} (${wrong.join("; ") || "all in place"})`);
    };

    // 1. Nobody chose.
    for ( const [who, look] of Object.entries(sides) ) {
      const s = await look(base);
      ctx.expect((s.value === "beneath") && (s.raw === null), `${who}: nothing chosen, the value is « beneath » (${s.value}, stored ${s.raw})`);
      check(who, "nothing chosen: beneath, as before", s, beneathFaults);
      await shot(`${who.toLowerCase()}-beneath-left`, who === "player");
    }
    // 2. Each client its own choice.
    check("GM", "beside, left", await sides.GM({ partyCompanionsPlace: "beside" }), besideFaults);
    check("player", "the GM chose beside: the player's column is unchanged", await sides.player({}), beneathFaults);

    // 3 and 4. Beside, on both clients.
    for ( const [who, look] of Object.entries(sides) ) {
      const player = who === "player", tag = who.toLowerCase();
      const left = await look({ partyCompanionsPlace: "beside" });
      check(who, "beside, left", left, besideFaults);
      ctx.expect(left.map?.board, `${who}: left, the space beside the character without companion is the map's (${left.map?.what})`);
      await shot(`${tag}-beside-left`, player);
      const right = await look({ partyPosition: "right" });
      check(who, "beside, right", right, besideFaults);
      ctx.expect(right.right && right.map?.board, `${who}: right, the space beside the character without companion is the map's (${right.map?.what})`);
      await shot(`${tag}-beside-right`, player);
      check(who, "beneath, right", await look({ partyCompanionsPlace: "beneath" }), beneathFaults);
      await shot(`${tag}-beneath-right`, player);
      for ( const percent of [60, 150] ) {
        check(who, `beside, right, size ${percent} %`, await look({ partyCompanionsPlace: "beside", scaleParty: percent }), besideFaults);
        check(who, `beside, left, size ${percent} %`, await look({ partyPosition: "left", scaleParty: percent }), besideFaults);
        await shot(`${tag}-beside-left-${percent}`, player);
        await look({ partyPosition: "right" });
      }
      check(who, "beside, free position", await look({ partyPosition: "left", scaleParty: 100, layoutPositions: { party: { x: 0.5, y: 0.45 } } }), besideFaults);
      await shot(`${tag}-beside-free`, player);
      await look({ layoutPositions: {} });
      check(who, "back to beneath", await look({ partyCompanionsPlace: "beneath" }), beneathFaults);
    }

    // 5. The GM's drag and drop: the fighter before the ranger, with « beside ».
    const moved = await gm(`
      await game.settings.set("${UI_ID}", "partyCompanionsPlace", "beside");
      await new Promise(r => setTimeout(r, 800));
      const member = id => document.querySelector('#ddu-party .ddu-party__member:not(.ddu-party__member--companion)[data-actor-id="' + id + '"]');
      const dataTransfer = new DataTransfer(), target = member(args.ranger).getBoundingClientRect();
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, clientX: target.left + 20, clientY: target.top + 5 }));
      fire(member(args.none), "dragstart"); fire(member(args.ranger), "dragover"); fire(member(args.ranger), "drop");
      await new Promise(r => setTimeout(r, 1200));
      return [...document.querySelectorAll("#ddu-party .ddu-party__member:not(.ddu-party__member--companion)")].map(m => m.dataset.actorId);`, setup);
    ctx.expect(moved?.join() === [setup.none, setup.ranger, setup.wizard].join(), "GM, beside: a character dragged above another takes its place");

    // The suite's light and dark themes (Core), this user's.
    const themeUser = await gm('return game.settings.get("dnd5e-combat", "uiThemeUser");');
    const THEME = 'await game.settings.set("dnd5e-combat", "uiThemeUser", args.theme); await new Promise(r => setTimeout(r, 1000)); return true;';
    ctx.restore(() => gm(THEME, { theme: themeUser }));

    // 6. The row of the settings window.
    const scheme = await gm(`return game.settings.get("core", "uiConfig")?.colorScheme ?? null;`);
    const SCHEME = `const c = foundry.utils.deepClone(game.settings.get("core", "uiConfig")); c.colorScheme = args.scheme; await game.settings.set("core", "uiConfig", c);`;
    ctx.restore(() => gm(`${SCHEME} return true;`, { scheme }));
    for ( const mode of ["dark", "light"] ) {
      await gm(THEME, { theme: `dnd5e-${mode}` });
      await shot(`gm-beside-theme-${mode}`);
      const row = await gm(`${SCHEME}
        game.modules.get("dnd5e-combat").api.settings.open("${UI_ID}");
        await new Promise(r => setTimeout(r, 1200));
        const app = [...foundry.applications.instances.values()].find(a => a.element?.querySelector?.('.das-settings__tab[data-tab="party"]'));
        app?.element.querySelector('.das-settings__tab[data-tab="party"]').click();
        await new Promise(r => setTimeout(r, 600));
        const el = app?.element.querySelector('.das-settings__row[data-key$="partyCompanionsPlace"]');
        el?.scrollIntoView({ block: "center" });
        const select = el?.querySelector("select");
        return { found: !!el, value: select?.value, options: [...(select?.options ?? [])].map(o => o.textContent.trim()), id: app?.id };`, { scheme: mode });
      ctx.expect(row?.found && (row.value === "beside") && (row.options.length === 2), `settings window, ${mode}: the row and its two choices (${JSON.stringify(row)})`);
      await shot(`settings-${mode}`);
      await gm(`await foundry.applications.instances.get(args.id)?.close(); return true;`, { id: row?.id ?? "" });
    }
  }
};
