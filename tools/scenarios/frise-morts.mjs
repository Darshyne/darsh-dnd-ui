/**
 * Dead creatures on the Initiative Strip (setting `friezeDeadMode`, PR #43 by JRII972 reshaped 2026-12-09, runtime/frieze-dead.mjs).
 * On a temporary scene viewed by the GM, in initiative: Hero (character), Goblin A and Goblin B (NPCs), Ogre (NPC). Checks:
 *  1. the setting is off by default: Goblin A dropped to 0 HP stays in the combat;
 *  2. « Hide from players »: Goblin B dropped to 0 HP stays in the combat too (display only);
 *  3. « Remove from combat »: switching to it removes Goblin A and Goblin B; the Hero at 0 HP and the Ogre stay;
 *  4. still in that mode, the Ogre dropped to 0 HP leaves by itself (hit point change), tokens and actors kept.
 * Put back: the setting, the scene, the actors, the combat.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
const UI_ID = "darsh-dnd-ui";

export default {
  name: "Strip: dead creatures — off, hidden, removed from combat (friezeDeadMode)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const pause = ms => new Promise(r => setTimeout(r, ms));

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const before = game.settings.get("${UI_ID}", "friezeDeadMode");
      const make = (name, type, hp) => Actor.implementation.create({ name, type, img: "icons/svg/mystery-man.svg", flags: TEST,
        system: { attributes: { hp: { value: hp, max: 10 } } } });
      const actors = [await make("DAS strip Hero", "character", 10), await make("DAS strip Goblin A", "npc", 7),
        await make("DAS strip Goblin B", "npc", 7), await make("DAS strip Ogre", "npc", 10)];
      const scene = await Scene.create({ name: "DAS strip dead (test)", width: 1000, height: 600, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, flags: TEST });
      const tokens = await scene.createEmbeddedDocuments("Token", actors.map((a, i) => ({ name: a.name, actorId: a.id, actorLink: true,
        x: 100 + 150 * i, y: 200 })));
      await scene.view();
      const combat = await Combat.implementation.create({ scene: scene.id, active: true, flags: TEST });
      await combat.createEmbeddedDocuments("Combatant", tokens.map((t, i) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId,
        initiative: 20 - i })));
      await combat.startCombat();
      await game.settings.set("${UI_ID}", "friezeDeadMode", "off");
      return { before, combat: combat.id, scene: scene.id, actors: actors.map(a => a.id), tokens: tokens.map(t => t.id),
        viewed: game.combats.viewed?.id === combat.id, previousScene: canvas.scene?.id };`);
    if ( !ctx.expect(setup?.combat, "test scene, actors and combat ready") ) return;
    ctx.restore(() => gm(`
      await game.settings.set("${UI_ID}", "friezeDeadMode", args.before);
      await game.combats.get(args.combat)?.delete();
      await game.scenes.get(args.scene)?.delete();
      await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.get(id)));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    ctx.expect(setup.viewed, "the GM views the test combat");

    const state = () => gm(`
      const combat = game.combats.get(args.combat);
      return { left: combat.combatants.map(c => c.name).sort(),
        tokens: args.tokens.filter(id => game.scenes.get(args.scene)?.tokens.get(id)).length,
        actors: args.actors.filter(id => game.actors.get(id)).length };`, setup);
    const drop = name => gm(`await game.actors.find(a => a.name === args.name)?.update({ "system.attributes.hp.value": 0 }); return true;`,
      { name });
    const all = ["DAS strip Goblin A", "DAS strip Goblin B", "DAS strip Hero", "DAS strip Ogre"];

    // 1. Off by default.
    await drop("DAS strip Goblin A");
    await drop("DAS strip Hero");
    await pause(1500);
    let s = await state();
    ctx.expect(JSON.stringify(s?.left) === JSON.stringify(all), `off: nobody leaves the combat (${JSON.stringify(s?.left)})`);

    // 2. Hide from players: display only.
    await gm(`await game.settings.set("${UI_ID}", "friezeDeadMode", "hide"); return true;`);
    await drop("DAS strip Goblin B");
    await pause(1500);
    s = await state();
    ctx.expect(JSON.stringify(s?.left) === JSON.stringify(all), `hide: nobody leaves the combat (${JSON.stringify(s?.left)})`);

    // 3. Remove from combat: the dead already there leave when the mode is chosen.
    await gm(`await game.settings.set("${UI_ID}", "friezeDeadMode", "remove"); return true;`);
    await pause(1500);
    s = await state();
    ctx.expect(JSON.stringify(s?.left) === JSON.stringify(["DAS strip Hero", "DAS strip Ogre"]),
      `remove: both goblins leave, the Hero at 0 HP and the Ogre stay (${JSON.stringify(s?.left)})`);

    // 4. A new death leaves by itself; tokens and actors kept.
    await drop("DAS strip Ogre");
    await pause(1500);
    s = await state();
    ctx.expect(JSON.stringify(s?.left) === JSON.stringify(["DAS strip Hero"]), `remove: the Ogre at 0 HP leaves by itself (${JSON.stringify(s?.left)})`);
    ctx.expect(s?.tokens === setup.tokens.length && s?.actors === setup.actors.length,
      `every token and actor kept (${s?.tokens} tokens, ${s?.actors} actors)`);
  }
};
