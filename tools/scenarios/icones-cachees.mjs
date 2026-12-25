/**
 * Issue #51: a state icon (skull, crown, crossed swords) stays hidden when another module adds Font Awesome's CSS outside the cascade
 * layers. Foundry imports a module's stylesheet inside the `modules` layer: an unlayered `.fa-solid { display: … }` beats it.
 * On a temporary scene viewed by the GM: Alive (10/10 HP, in combat, hand raised), Dead (« dead » status, in combat) and Idle (alive,
 * not in combat), three characters of the Party. The style of the issue is written here, nothing is loaded from outside.
 *  1. without the style: skull on Dead only, in the Bar, the Party and the Strip; crown on the controlled one only; swords on the
 *     two in combat; raised hand on Alive;
 *  2. with the style (`inline-block`, then `inline-flex` as the kit of the issue): the same icons shown, every other icon of
 *     Combat UI shown or hidden as before, and those shown keep their place and size.
 * Put back: settings, actors, scene, combat, style.
 *
 * Bench: `npm run banc:passe -- --banc auto --module darsh-dnd-ui "<worktree>" "<this file>"`. Screenshots (read-only) with
 * `DAS_CAPTURE_DIR`, through the debugging port of the bench's GM Chrome.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const UI_ID = "darsh-dnd-ui";
const SETTINGS = { party: true, partyMembers: "owned", partyConnectedOnly: false, partyCollapsed: false, partyPosition: "left",
  partyHideInCombat: false, friezeDeadMode: "off", bar: true, frieze: true };
const STYLES = { none: null, block: ".fa-solid, .fas, .fa-regular, .far { display: var(--fa-display, inline-block); }",
  flex: ":root { --fa-display: inline-flex; } .fa-solid, .fas, .fa-regular, .far { display: var(--fa-display, inline-block); }" };

/** A PNG of the bench's GM page (reads the page, changes nothing). */
async function capture(name) {
  const dir = process.env.DAS_CAPTURE_DIR;
  const port = process.env.DAS_CAPTURE_CDP ?? { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
  if ( !dir || !port ) return null;
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => (t.type === "page") && t.url.includes("/game"));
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

export default {
  name: "Combat UI: state icons stay hidden under an unlayered Font Awesome (#51)",

  async run(ctx) {
    const gm = async (code, args = {}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const before = Object.fromEntries(Object.keys(args.settings).map(k => [k, game.settings.get("${UI_ID}", k)]));
      const previousScene = canvas.scene?.id ?? null;
      for ( const app of [...foundry.applications.instances.values()] ) if ( app.id === "das-release-notes" ) await app.close();
      const make = (name, flags = {}) => Actor.implementation.create({ name, type: "character", img: "icons/svg/mystery-man.svg",
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, flags: { ...TEST, ...flags },
        system: { attributes: { hp: { value: 10, max: 10 } } } });
      const actors = [await make("DAS icon Alive", { "${UI_ID}": { handRaised: true } }), await make("DAS icon Dead"), await make("DAS icon Idle")];
      const scene = await Scene.create({ name: "DAS icons (test)", width: 1000, height: 600, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, flags: TEST });
      const tokens = await scene.createEmbeddedDocuments("Token", actors.map((a, i) => ({ name: a.name, actorId: a.id, actorLink: true,
        x: 200 + 200 * i, y: 200 })));
      await scene.view();
      const combat = await Combat.implementation.create({ scene: scene.id, active: true, flags: TEST });
      await combat.createEmbeddedDocuments("Combatant", tokens.slice(0, 2).map((t, i) => ({ tokenId: t.id, sceneId: scene.id,
        actorId: t.actorId, initiative: 20 - i })));
      await combat.startCombat();
      for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("${UI_ID}", k, v);
      await actors[1].toggleStatusEffect("dead", { active: true, overlay: true });
      return { before, previousScene, combat: combat.id, scene: scene.id, actors: actors.map(a => a.id), tokens: tokens.map(t => t.id),
        dead: actors[1].statuses.has("dead") };`, { settings: SETTINGS });
    if ( !ctx.expect(setup?.combat && setup.dead, "test scene, actors and combat ready, one creature dead") ) return;
    ctx.restore(() => gm(`
      document.getElementById("das-test-fa")?.remove();
      for ( const [k, v] of Object.entries(args.before) ) await game.settings.set("${UI_ID}", k, v);
      await game.combats.get(args.combat)?.delete();
      if ( args.previousScene ) await game.scenes.get(args.previousScene)?.view();
      await game.scenes.get(args.scene)?.delete();
      await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.get(id)));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    /** The icons drawn, the token `index` in hand and one of the styles in the page. */
    const read = (index, css) => gm(`
      document.getElementById("das-test-fa")?.remove();
      if ( args.css ) {
        const style = Object.assign(document.createElement("style"), { id: "das-test-fa", textContent: args.css });
        document.head.append(style);
      }
      canvas.tokens.get(args.tokens[args.index]).control({ releaseOthers: true });
      await new Promise(r => setTimeout(r, 1500));
      const look = el => {
        if ( !el ) return null;
        const r = el.getBoundingClientRect();
        // The place is read from the frame of the icon: the components may move on the screen, the icon in its frame may not.
        const f = el.parentElement.getBoundingClientRect();
        const s = getComputedStyle(el);
        // An icon wider than its glyph (the skull): what centres the glyph depends on the display it ends up with.
        const align = r.width > 1.5 * parseFloat(s.fontSize) ? (s.display.includes("flex") ? s.justifyContent : s.textAlign) : "";
        return { shown: s.display !== "none" && r.width > 0,
          box: [r.left - f.left, r.top - f.top, r.width, r.height].map(n => Math.round(n * 10) / 10).join(" ") + (align && \` \${align}\`) };
      };
      const member = i => document.querySelector(\`#ddu-party .ddu-party__member[data-actor-id="\${args.actors[i]}"]\`);
      const slot = i => [...document.querySelectorAll(".ddu-frieze__slot")].find(s => s.dataset.tokenId === args.tokens[i]);
      const names = ["Alive", "Dead", "Idle"];
      const icons = { [\`bar skull \${names[args.index]}\`]: look(document.querySelector("#ddu-bar .ddu-portrait__skull")) };
      names.forEach((n, i) => {
        icons[\`party skull \${n}\`] = look(member(i)?.querySelector(".ddu-portrait__skull"));
        icons[\`party crown \${n}\`] = look(member(i)?.querySelector(".ddu-party__crown"));
        icons[\`party swords \${n}\`] = look(member(i)?.querySelector(".ddu-party__swords"));
        if ( i < 2 ) icons[\`strip skull \${n}\`] = look(slot(i)?.querySelector(".ddu-portrait__skull"));
      });
      icons["party hand Alive"] = look(member(0)?.querySelector(".ddu-party__hand"));
      // Every icon of Combat UI in the page: how many are shown, by classes.
      const all = {};
      for ( const el of document.querySelectorAll("[class*='ddu-'] [class*='fa-']") ) {
        const shown = el.checkVisibility({ visibilityProperty: true });
        const key = \`\${el.className} \${shown ? "shown" : "hidden"}\`;
        all[key] = (all[key] ?? 0) + 1;
      }
      return { icons, all };`, { ...setup, index, css });

    const shownWith = index => new Set([...["party", "strip"].map(c => `${c} skull Dead`), "party swords Alive", "party swords Dead", "party hand Alive",
      `party crown ${["Alive", "Dead", "Idle"][index]}`, ...(index === 1 ? ["bar skull Dead"] : [])]);

    for ( const index of [0, 1] ) {
      const who = ["Alive", "Dead"][index];
      let bare = null;
      for ( const [label, css] of Object.entries(STYLES) ) {
        const r = await read(index, css);
        const file = await capture(`${who.toLowerCase()}-in-hand-${label}`).catch(err => err.message);
        if ( file ) ctx.log(`screenshot: ${file}`);
        const absent = Object.entries(r.icons).filter(([, v]) => !v).map(([k]) => k);
        ctx.expect(!absent.length, `${who} in hand, style ${label}: every icon found in the page (${absent.join(", ") || "all"})`);
        const wanted = shownWith(index);
        const wrong = Object.entries(r.icons).filter(([k, v]) => v && (v.shown !== wanted.has(k))).map(([k, v]) => `${k} ${v.shown ? "shown" : "hidden"}`);
        ctx.expect(!wrong.length, `${who} in hand, style ${label}: only the icons of a true state are shown (${wrong.join(", ") || "none wrong"})`);
        if ( !bare ) { bare = r; ctx.log(JSON.stringify(r.icons)); continue; }
        const moved = Object.entries(r.icons).filter(([k, v]) => v?.shown && bare.icons[k]?.shown && (v.box !== bare.icons[k].box))
          .map(([k, v]) => `${k}: ${bare.icons[k].box} → ${v.box}`);
        ctx.expect(!moved.length, `${who} in hand, style ${label}: the icons shown keep their place and size (${moved.join(", ") || "same"})`);
        const keys = new Set([...Object.keys(r.all), ...Object.keys(bare.all)]);
        const other = [...keys].filter(k => r.all[k] !== bare.all[k]).map(k => `${k}: ${bare.all[k] ?? 0} → ${r.all[k] ?? 0}`);
        ctx.expect(!other.length, `${who} in hand, style ${label}: no other icon of Combat UI changes (${other.join(", ") || "same"})`);
      }
    }
  }
};
