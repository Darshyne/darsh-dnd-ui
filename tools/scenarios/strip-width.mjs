/**
 * Issue #55: a long initiative Strip stays inside its own space, on the GM's page and on a player's (`players: true`).
 * On a temporary scene, a Hero owned by the player and Goblins, in initiative, five then forty combatants. Checks:
 *  1. Each page, every mix of window size, « Strip size » 100 / 150 % and « Fit size to the window » on / off: #interface keeps the
 *     width it has without the Strip, the sidebar's right edge is inside the window, the round and the buttons are entirely visible
 *     (nothing over them, the unfolded sidebar included), the Strip is centred between the list of scenes and the sidebar, only the portraits scroll (and do not when five fit).
 *  2. The active combatant is brought into view at each turn, on both pages.
 *  3. Real mouse, scrolled Strip (GM): the wheel scrolls it, a hit point change does not move it, hover names the portrait under the
 *     pointer, the initiative is edited, a portrait is dragged before another.
 *  4. Strip moved by the layout mode (free, or slid along the top), five then forty combatants, in each window: inside the free
 *     space, its centre kept in proportion of the window, grown by as much on both sides until it meets an edge.
 * Also logged: whether the action Bar alone can widen #interface.
 * Put back: client settings of both pages, combat, scene, actors. Window sizes are emulated, and end with the connection.
 *
 * Bench: `npm run banc:passe -- --banc auto --capture --module darsh-dnd-ui "<worktree>" "<this file>"`. Screenshots with
 * `DAS_CAPTURE_DIR` (and `DAS_CAPTURE_PREFIX`), through the debugging ports of the bench's two Chromes.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const UI_ID = "darsh-dnd-ui";
const KEYS = ["frieze", "friezeRound", "scaleFrieze", "scaleBar", "scaleAuto", "layoutPositions"];
const SIZES = [[2560, 1440], [1440, 900], [1024, 700]];
const pause = ms => new Promise(r => setTimeout(r, ms));

/** A page of the bench through Chrome's protocol: the GM's, or the player's (its port + 10). Null outside the bench. */
async function connect(player) {
  const port = { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
  if ( !port ) return null;
  const list = await (await fetch(`http://127.0.0.1:${port + (player ? 10 : 0)}/json/list`)).json();
  const target = list.find(t => (t.type === "page") && t.url.includes("/game"));
  if ( !target ) return null;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error("page unreachable")); });
  const waiting = new Map();
  const events = new Map();
  let last = 0;
  ws.onmessage = m => {
    const r = JSON.parse(m.data);
    if ( r.id ) { waiting.get(r.id)?.(r); waiting.delete(r.id); }
    else events.get(r.method)?.(r.params);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++last;
    const timer = setTimeout(() => reject(new Error(`${method}: no answer`)), 20000);
    waiting.set(id, r => { clearTimeout(timer); if ( r.error ) reject(new Error(`${method}: ${r.error.message}`)); else resolve(r.result); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (code, args = {}) => {
    const r = await send("Runtime.evaluate", { awaitPromise: true, returnByValue: true,
      expression: `(async args => { const UI = "${UI_ID}"; ${code}\n})(${JSON.stringify(args)})` });
    if ( r.exceptionDetails ) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const mouse = (type, x, y, more = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...more });
  return { send, run, mouse, close: () => ws.close(),
    size: ([width, height]) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    once: method => new Promise(resolve => events.set(method, p => { events.delete(method); resolve(p); })),
    async shot(name) {
      const dir = process.env.DAS_CAPTURE_DIR;
      if ( !dir ) return null;
      await mkdir(dir, { recursive: true });
      const file = join(dir, `${process.env.DAS_CAPTURE_PREFIX ?? ""}${name}.png`);
      await writeFile(file, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
      return file;
    } };
}

/** The Strip at rest: the portraits change size over 200 ms, then the layout places it again (5 s at most). */
const SETTLED = `const at = () => { const r = document.querySelector(".ddu-frieze").getBoundingClientRect(); return [r.left, r.right, r.top].join(); };
  await new Promise(r => setTimeout(r, 300));
  for ( let last = null, same = 0, i = 0; (same < 3) && (i < 50); i++ ) { const now = at(); same = now === last ? same + 1 : 0; last = now; await new Promise(r => setTimeout(r, 60)); }`;

const SET = `ui.notifications.clear();    // Foundry's own alert, at a window below its minimum size, lies over the top of the page
  for ( const [k, v] of Object.entries(args) ) if ( JSON.stringify(game.settings.get(UI, k)) !== JSON.stringify(v) ) await game.settings.set(UI, k, v);
  ${SETTLED}`;

/** What is on screen: every number in window pixels. */
const MEASURE = `
  const box = s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r?.width ? { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) } : null; };
  const track = document.querySelector(".ddu-frieze__track");
  const active = document.querySelector(".ddu-frieze__slot--active")?.getBoundingClientRect();
  const t = track?.getBoundingClientRect();
  const over = [];
  const covered = [...document.querySelectorAll(".ddu-frieze__round, .ddu-frieze__controls button")].filter(e => {
    const r = e.getBoundingClientRect();
    return [r.left + 2, r.right - 2].some(x => {
      const top = document.elementFromPoint(x, r.top + r.height / 2);
      if ( e.contains(top) ) return false;
      over.push((e.dataset.action ?? "round") + " at " + Math.round(x) + "," + Math.round(r.top + r.height / 2) + " under " + (top?.id || top?.className || top?.tagName));
      return true;
    });
  }).length;
  return { covered, over, left: box("#sidebar")?.l, tools: box("#scene-controls")?.r ?? 0, start: Math.round(Math.max(...[...document.querySelectorAll("#scene-controls, #scene-navigation .scene, #scene-navigation-expand")].map(e => e.getBoundingClientRect().right))), win: window.innerWidth, iface: box("#interface")?.w, side: box("#sidebar")?.r, strip: box(".ddu-frieze"), middle: box("#ui-middle")?.w,
    round: box(".ddu-frieze__round"), controls: box(".ddu-frieze__controls"), track: box(".ddu-frieze__track"),
    cells: document.querySelectorAll(".ddu-frieze__slot").length, ornaments: document.querySelectorAll(".ddu-frieze__ornament").length,
    scroll: Math.round(track?.scrollLeft ?? 0), overflows: !!track && (track.scrollWidth > track.clientWidth),
    active: !!active && (active.left >= t.left - 1) && (active.right <= t.right + 1) };`;

const centre = selector => `const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };`;
const slot = id => `.ddu-frieze__slot[data-combatant-id="${id}"]`;

export default {
  name: "Strip (#55): forty combatants stay inside their space — sidebar, buttons, scroll, GM and player",
  levels: ["full"],
  kind: "regression",
  fails: "the sidebar stays inside the window",
  players: true,

  async run(ctx) {
    const gm = await connect(false);
    const player = await connect(true);
    if ( !gm || !player ) { ctx.log("not on the test bench: not applicable"); return; }
    const pages = { GM: gm, player };
    const world = async (code, args = {}) => (await ctx.call("run-script", { code, args, waitMs: 9000 }))?.result;

    const setup = await world(`
      const TEST = { "dnd5e-combat": { test: true } };
      const user = game.users.find(u => u.active && !u.isGM);
      const hp = { attributes: { hp: { value: 20, max: 20 } } };
      const hero = await Actor.implementation.create({ name: "DAS strip Hero", type: "character", img: "icons/svg/cowled.svg", flags: TEST,
        system: hp, ownership: { default: 0, [user.id]: 3 }, prototypeToken: { actorLink: true, sight: { enabled: true } } });
      const goblin = await Actor.implementation.create({ name: "DAS strip Goblin", type: "npc", img: "icons/svg/skull.svg", flags: TEST, system: hp });
      const scene = await Scene.create({ name: "DAS strip width (test)", width: 2000, height: 1200, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, ownership: { default: 2 }, flags: TEST });
      const at = i => ({ x: 200 + 100 * (i % 14), y: 300 + 100 * Math.floor(i / 14) });
      const art = ["abilities/bull-head-horns-glowing", "abilities/wolf-heads-swirl-purple", "magical/construct-face-stone-pink",
        "slimes/slime-face-melting-green", "slimes/slime-face-teeth-purple", "fish/fish-man-eye-green"].map(f => "icons/creatures/" + f + ".webp");
      const tokens = await scene.createEmbeddedDocuments("Token", [{ name: "Hero", actorId: hero.id, actorLink: true, texture: { src: hero.img }, ...at(0) },
        ...Array.from({ length: 39 }, (_, i) => ({ name: "Goblin " + (i + 1), actorId: goblin.id, actorLink: false, disposition: -1,
          texture: { src: art[i % art.length] }, ...at(i + 1) }))]);
      const combat = await Combat.implementation.create({ scene: scene.id, active: true, flags: TEST });
      return { paused: game.paused, user: user.id, previous: canvas.scene?.id, scene: scene.id, actors: [hero.id, goblin.id], tokens: tokens.map(t => t.id), combat: combat.id };`);
    if ( !ctx.expect(setup?.combat, "test scene, actors and combat ready") ) return;
    ctx.restore(async () => {
      gm.close(); player.close();
      await world(`await game.combats.get(args.combat)?.delete(); await game.scenes.get(args.previous)?.view();
        await game.scenes.get(args.scene)?.delete(); await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.get(id))); return true;`, setup);
    });
    const READ = `const s = game.settings.storage.get("client"); return Object.fromEntries(args.keys.map(k => [k, s.getItem(UI + "." + k)]));`;
    const PUT = `const UI = "${UI_ID}"; const s = game.settings.storage.get("client");
      for ( const [k, v] of Object.entries(args.raw) ) {
        await game.settings.set(UI, k, v === null ? game.settings.settings.get(UI + "." + k).default : JSON.parse(v));
        if ( v === null ) s.removeItem(UI + "." + k);
      } return true;`;
    const raw = { GM: await gm.run(READ, { keys: KEYS }), player: await player.run(READ, { keys: KEYS }) };
    ctx.restore(() => world(PUT, { raw: raw.GM }));
    ctx.restorePlayer(PUT, { raw: raw.player });
    ctx.restorePlayer(`await game.scenes.get(args.previous)?.view(); return true;`, setup);

    const add = (from, to) => world(`const combat = game.combats.get(args.combat); const scene = game.scenes.get(args.scene);
      await combat.createEmbeddedDocuments("Combatant", args.tokens.slice(args.from, args.to).map((id, i) => ({ tokenId: id, sceneId: scene.id,
        actorId: scene.tokens.get(id).actorId, initiative: 60 - args.from - i })));
      if ( !combat.started ) await combat.startCombat(); return true;`, { ...setup, from, to });
    const turn = n => world(`await game.combats.get(args.combat).update({ turn: args.n }); return true;`, { ...setup, n });
    await world(`if ( args.paused ) await game.togglePause(false, { broadcast: true }); return true;`, setup);
    ctx.restore(() => world(`if ( args.paused ) await game.togglePause(true, { broadcast: true }); return true;`, setup));
    await add(0, 5);
    for ( const page of Object.values(pages) ) {
      await page.run(`for ( let i = 0; (i < 50) && !game.scenes.get(args.scene); i++ ) await new Promise(r => setTimeout(r, 200));
        for ( const app of [...foundry.applications.instances.values()] ) if ( app.hasFrame && app.rendered ) await app.close();
        await game.scenes.get(args.scene).view(); ui.sidebar.changeTab("chat", "primary"); ui.sidebar.expand?.();`, setup);
      await page.run(SET, { frieze: true, friezeRound: true, layoutPositions: {} });
    }
    await pause(1500);

    // 1. Every mix of window, size and fit, on both pages at once.
    const matrix = async (name, page, count) => {
      const wrong = { side: [], iface: [], parts: [], centre: [], scroll: [] };
      for ( const size of SIZES ) {
        await page.size(size);
        await page.run(SET, { frieze: false });
        const alone = await page.run(MEASURE);
        await page.run(SET, { frieze: true });
        for ( const scaleAuto of [true, false] ) for ( const scaleFrieze of [100, 150] ) {
          await page.run(SET, { scaleAuto, scaleFrieze });
          const m = await page.run(MEASURE);
          const what = `${size.join("x")} ${scaleFrieze}% fit ${scaleAuto ? "on" : "off"}`;
          ctx.log(`${name}, ${count} combatants, ${what}: #interface ${alone.iface} -> ${m.iface}, sidebar right edge ${m.side} / ${m.win}, `
            + `strip ${m.strip?.l}-${m.strip?.r} (sidebar from ${m.left}), portraits ${m.track?.w}${m.overflows ? " (scroll)" : ""}${m.covered ? `, covered: ${m.over.join("; ")}` : ""}`);
          if ( m.side > m.win + 1 ) wrong.side.push(what);
          if ( m.iface !== alone.iface ) wrong.iface.push(what);
          const inside = b => b && (b.l >= m.strip.l - 1) && (b.r <= m.strip.r + 1) && (b.l >= 0) && (b.r <= m.win);
          if ( !inside(m.round) || ((name === "GM") && !inside(m.controls)) || m.covered || (m.cells !== count) || !(m.track?.w > 50) || (m.strip.w > m.middle + 1) )
            wrong.parts.push(what);
          if ( Math.abs(((m.strip.l + m.strip.r) / 2) - ((m.start + m.left) / 2)) > 2 ) wrong.centre.push(what);
          // Five fit in the wide window; forty fit in none of these.
          if ( (count === 5) && (size[0] === 2560) && m.overflows ) wrong.scroll.push(what);
          if ( (count === 40) && !m.overflows ) wrong.scroll.push(what);
        }
        if ( count === 40 ) {
          await page.run(SET, { scaleAuto: true, scaleFrieze: 100 });
          const file = await page.shot(`${name}-40-${size.join("x")}`);
          if ( file ) ctx.log(`screenshot: ${file}`);
        }
      }
      const list = l => l.length ? `: wrong at ${l.join(", ")}` : "";
      ctx.expect(!wrong.side.length, `1. ${name}, ${count} combatants: the sidebar stays inside the window${list(wrong.side)}`);
      ctx.expect(!wrong.iface.length, `1. ${name}, ${count} combatants: #interface is not widened${list(wrong.iface)}`);
      ctx.expect(!wrong.parts.length, `1. ${name}, ${count} combatants: round and buttons entirely visible${list(wrong.parts)}`);
      ctx.expect(!wrong.centre.length, `1. ${name}, ${count} combatants: centred in the free space${list(wrong.centre)}`);
      ctx.expect(!wrong.scroll.length, `1. ${name}, ${count} combatants: the portraits scroll only when they do not fit${list(wrong.scroll)}`);
    };
    await Promise.all(Object.entries(pages).map(([name, page]) => matrix(name, page, 5)));
    await add(5, 40);
    await pause(1000);
    await Promise.all(Object.entries(pages).map(([name, page]) => matrix(name, page, 40)));

    // 2. The active combatant at each turn.
    for ( const page of Object.values(pages) ) {
      await page.size(SIZES[1]);
      await page.run(SET, { scaleAuto: true, scaleFrieze: 100 });
    }
    for ( const n of [30, 31, 39, 0, 20] ) {
      await turn(n);
      await pause(700);
      for ( const [name, page] of Object.entries(pages) ) {
        const m = await page.run(MEASURE);
        ctx.expect(m.active, `2. ${name}, turn ${n + 1}: the active combatant is in view (scroll ${m.scroll})`);
        if ( n === 30 ) await page.shot(`${name}-40-turn-31`);
      }
    }

    // 3. Real mouse on the scrolled Strip (GM).
    const order = () => world(`return game.combats.get(args.combat).turns.map(c => ({ id: c.id, name: c.name, initiative: c.initiative }));`, setup);
    let turns = await order();
    const before = await gm.run(MEASURE);
    const over = await gm.run(centre(".ddu-frieze__track"));
    await gm.mouse("mouseMoved", over.x, over.y);
    await gm.mouse("mouseWheel", over.x, over.y, { deltaX: 0, deltaY: 600 });
    await pause(400);
    const wheeled = await gm.run(MEASURE);
    ctx.expect(wheeled.scroll > before.scroll + 300, `3. the wheel scrolls the portraits (${before.scroll} -> ${wheeled.scroll})`);
    await world(`await game.scenes.get(args.scene).tokens.get(args.tokens[3]).actor.update({ "system.attributes.hp.value": 9 });
      await game.scenes.get(args.scene).tokens.get(args.tokens[3]).actor.toggleStatusEffect("prone", { active: true }); return true;`, setup);
    await pause(800);
    const kept = await gm.run(MEASURE);
    ctx.expect(Math.abs(kept.scroll - wheeled.scroll) <= 1, `3. damage and an effect leave it where it is (${wheeled.scroll} -> ${kept.scroll})`);

    const seen = (await gm.run(`const t = document.querySelector(".ddu-frieze__track").getBoundingClientRect();
      return [...document.querySelectorAll(".ddu-frieze__slot")].filter(li => { const r = li.getBoundingClientRect(); return r.left >= t.left && r.right <= t.right; })
        .map(li => li.dataset.combatantId);`)).filter(id => turns.find(t => t.id === id));
    const nameOf = id => turns.find(t => t.id === id)?.name;
    const [first, , , fourth, fifth] = seen;
    const hover = await gm.run(centre(slot(fifth)));
    await gm.mouse("mouseMoved", hover.x, hover.y);
    await pause(200);
    const caption = await gm.run(`return document.querySelector(".ddu-frieze__name")?.textContent;`);
    ctx.expect(caption === nameOf(fifth), `3. hover names the portrait under the pointer (${caption} / ${nameOf(fifth)})`);

    const pill = await gm.run(centre(`${slot(fifth)} .ddu-frieze__init`));
    for ( const type of ["mousePressed", "mouseReleased"] ) await gm.mouse(type, pill.x, pill.y, { button: "left", clickCount: 1 });
    await gm.send("Input.insertText", { text: String(turns.find(t => t.id === fifth).initiative + 0.5) });
    for ( const type of ["keyDown", "keyUp"] ) await gm.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await pause(700);
    const edited = (await order()).find(t => t.id === fifth);
    const afterEdit = await gm.run(MEASURE);
    ctx.expect(edited.initiative === turns.find(t => t.id === fifth).initiative + 0.5 && Math.abs(afterEdit.scroll - kept.scroll) <= 1,
      `3. the initiative is edited in place (${edited.initiative}), the Strip not moved (${afterEdit.scroll})`);

    // The browser hands the drag over instead of starting a real one on the computer.
    await gm.send("Input.setInterceptDrags", { enabled: true });
    const from = await gm.run(centre(slot(fourth)));
    const to = await gm.run(centre(slot(first)));
    const handed = gm.once("Input.dragIntercepted");
    await gm.mouse("mouseMoved", from.x, from.y);
    await gm.mouse("mousePressed", from.x, from.y, { button: "left", buttons: 1, clickCount: 1 });
    for ( const d of [6, 14, 24] ) await gm.mouse("mouseMoved", from.x - d, from.y, { button: "left", buttons: 1 });
    const drag = await Promise.race([handed, pause(5000)]);
    if ( ctx.expect(drag, "3. a portrait can be picked up") ) {
      const x = to.x - to.w / 4;
      for ( const type of ["dragEnter", "dragOver", "drop"] ) await gm.send("Input.dispatchDragEvent", { type, x, y: to.y, data: drag.data });
    }
    await gm.mouse("mouseReleased", to.x, to.y, { button: "left", clickCount: 1 });
    await gm.send("Input.setInterceptDrags", { enabled: false });
    await pause(900);
    turns = await order();
    const place = id => turns.findIndex(t => t.id === id);
    const afterDrag = await gm.run(MEASURE);
    ctx.expect(place(fourth) === place(first) - 1 && Math.abs(afterDrag.scroll - kept.scroll) <= 1,
      `3. dropped just before its target (places ${place(fourth) + 1} and ${place(first) + 1}), the Strip not moved (${afterDrag.scroll})`);

    // 4. Moved by the layout mode: forty combatants, then five, at the same places.
    const spots = [{ x: 0.5, y: 0.5 }, { x: 0.3, y: 0.4 }, { x: 0.65, y: 0.4 }, { along: -0.4 }, { along: 0.4 }, { along: 1 }];
    const moved = async count => {
      for ( const size of SIZES ) {
        await gm.size(size);
        const wrong = { inside: [], centre: [] };
        for ( const spot of spots ) {
          await gm.run(SET, { layoutPositions: { frieze: spot } });
          const m = await gm.run(MEASURE);
          const free = spot.along === undefined;
          const low = free ? m.tools : m.start;
          const wanted = free ? spot.x * m.win : ((low + m.left) / 2) + (spot.along * (m.left - low) / 2);
          // The centre asked for, moved only as far as an edge requires.
          const centre = Math.max(low + m.strip.w / 2, Math.min(m.left - m.strip.w / 2, wanted));
          const what = `${JSON.stringify(spot)} (${m.strip.l}-${m.strip.r}, centre ${(m.strip.l + m.strip.r) / 2} for ${Math.round(wanted)})`;
          ctx.log(`moved, ${count} combatants, ${size.join("x")}: ${what}, free space ${low}-${m.left}`);
          if ( m.side > m.win + 1 || m.strip.l < low - 1 || m.strip.r > m.left + 1 || (!free && m.covered) ) wrong.inside.push(what);
          if ( Math.abs(((m.strip.l + m.strip.r) / 2) - centre) > 2 ) wrong.centre.push(what);
          if ( free && (size === SIZES[1]) && (spot.x === 0.3) ) await gm.shot(`GM-${count}-moved`);
        }
        const list = l => l.length ? `: wrong at ${l.join(", ")}` : "";
        ctx.expect(!wrong.inside.length, `4. moved, ${count} combatants, ${size.join("x")}: inside the free space${list(wrong.inside)}`);
        ctx.expect(!wrong.centre.length, `4. moved, ${count} combatants, ${size.join("x")}: grown from its centre${list(wrong.centre)}`);
      }
    };
    await moved(40);
    await world(`const c = game.combats.get(args.combat); await c.deleteEmbeddedDocuments("Combatant", c.turns.slice(5).map(t => t.id)); return true;`, setup);
    await pause(600);
    await moved(5);
    await gm.run(SET, { layoutPositions: {} });

    // The Bar alone: logged only.
    await gm.run(SET, { frieze: false });
    for ( const size of SIZES ) for ( const scaleBar of [100, 150] ) {
      await gm.size(size);
      await gm.run(`canvas.tokens.releaseAll(); await new Promise(r => setTimeout(r, 500));`);
      const none = await gm.run(MEASURE);
      await gm.run(SET, { scaleBar, scaleAuto: false });
      await gm.run(`canvas.tokens.get(args.tokens[0])?.control({ releaseOthers: true }); await new Promise(r => setTimeout(r, 900));`, setup);
      const m = await gm.run(MEASURE);
      const bar = await gm.run(`return Math.round(document.querySelector(".ddu-bar").getBoundingClientRect().width);`);
      ctx.log(`Bar alone, ${size.join("x")}, ${scaleBar}%, fit off: bar ${bar}, #interface ${none.iface} -> ${m.iface}, sidebar right edge ${m.side} / ${m.win}`);
    }
  }
};
