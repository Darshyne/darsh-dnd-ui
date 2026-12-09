#!/usr/bin/env node
/**
 * Builds (or resets) the « Arène de vérification UI » in the world open in the GM's Foundry, through the universal connector: a
 * scene to look at, by eye, what Combat UI 0.44.0 brings (JRII972's PRs #37, #40, #44, #45, merged 2026-12-09).
 *
 *  - Guerrière (PHB pre-generated Fighter, owned by `claude player`): 10 Oil flasks (single use each, #37: the Bar shows « 10 »),
 *    3 Potions of Healing, and a Wand of Magic Missiles 7/7 when the DMG is installed (several uses: the Bar keeps « x/y »).
 *  - Mage (PHB pre-generated Wizard, owned by `claude player`): extra level 1–2 Wizard spells left UNPREPARED in the spellbook,
 *    beside the prepared ones and the cantrips (#44: « Bar: hide unprepared spells » hides them, leaves no hole).
 *  - Groupe d'aventuriers: a dnd5e Group actor holding Mage then Guerrière, set as dnd5e's Primary Party (#45: Party « who is in it »
 *    → « dnd5e Primary Party »).
 *  - Gobelin, Ogre (hostile), Garde (a friendly Commoner), Roturier (neutral): different sides on the Initiative Strip (#40: « Strip:
 *    colors » → Disposition / Faction / Side against the party).
 *  - A combat with every token, initiative rolled, so the Strip is shown.
 *
 *   node tools/arene-verification-ui.mjs     (MCP_URL defaults to the user's connector, http://localhost:31416/mcp)
 *
 * Idempotent: actors are found by name in their folder, the scene by its name; nothing outside the folder is touched. Uses the
 * Core's arena builder (sibling repository `Foundry dnd5e moteur de combat/tools/lib/`).
 */
import { buildArena } from "../../Foundry dnd5e moteur de combat/tools/lib/arena.mjs";
import { connect } from "../../Foundry dnd5e moteur de combat/tools/lib/connector.mjs";

const PHB = "Compendium.dnd-players-handbook.actors.";
const STAGE = Object.freeze({
  name: "Arène de vérification UI",
  cols: 20, rows: 10, grid: 140,
  tokens: Object.freeze({ "Guerrière": [5, 4], "Mage": [5, 6], "Garde": [7, 5], "Gobelin": [13, 3], "Ogre": [14, 6], "Roturier": [10, 8] })
});

const ACTORS = {
  "Guerrière": { pack: PHB, base: "phbprgFighter000", keepItems: true, disposition: 1, system: {}, owners: ["claude player"], token: { sight: { enabled: true } } },
  "Mage": { pack: PHB, base: "phbprgWizard0000", keepItems: true, disposition: 1, system: {}, owners: ["claude player"], token: { sight: { enabled: true } } },
  "Garde": { base: "mmCommoner000000", keepItems: true, disposition: 1 },
  "Gobelin": { base: "mmGoblinWarrior0", keepItems: true, disposition: -1 },
  "Ogre": { base: "mmOgre0000000000", keepItems: true, disposition: -1 },
  "Roturier": { base: "mmCommoner000000", keepItems: true, disposition: 0 }
};

const { sceneId, actorIds } = await buildArena({ stage: STAGE, folder: "DAS · Vérification UI", flag: "verification-ui", actors: ACTORS });

const mcp = await connect();
try {
  const r = await mcp.call("run-script", { code: `
    const out = {};
    /** First entry of the installed Item packs whose name matches, as creation data. */
    const findItem = async (names, packFilter = () => true) => {
      for ( const pack of game.packs.filter(p => (p.documentName === "Item") && packFilter(p)) ) {
        const index = await pack.getIndex();
        const hit = index.find(e => names.includes(e.name));
        if ( hit ) { const doc = await pack.getDocument(hit._id); const data = doc.toObject(); delete data._id;
          data._stats = { ...(data._stats ?? {}), compendiumSource: doc.uuid }; return data; }
      }
      return null;
    };
    const upsert = async (actor, data, system) => {
      if ( !data ) return null;
      const old = actor.items.find(i => i.name === data.name);
      if ( old ) { await old.update(system); return old.name; }
      foundry.utils.mergeObject(data, foundry.utils.expandObject(system));
      const [item] = await actor.createEmbeddedDocuments("Item", [data]);
      return item.name;
    };

    // #37: consumables. Oil (single use, quantity 10), Potion of Healing (3), a wand with several uses when the DMG is there.
    const fighter = game.actors.get(args.fighter);
    out.fighter = [
      await upsert(fighter, await findItem(["Oil", "Huile", "Oil (flask)", "Flask of Oil"]), { "system.quantity": 10, "system.uses.spent": 0 }),
      await upsert(fighter, await findItem(["Potion of Healing", "Potion de soins"]), { "system.quantity": 3 }),
      await upsert(fighter, await findItem(["Wand of Magic Missiles", "Baguette de projectiles magiques"]), { "system.quantity": 1, "system.uses.spent": 0 })
    ].filter(Boolean);

    // #44: Wizard spells added unprepared (dnd5e 6.x: system.prepared 0), the pre-generated ones left as they are.
    const mage = game.actors.get(args.mage);
    // Found by dnd5e identifier, not by name: Babele translates the names in a French client.
    const wanted = ["burning-hands", "charm-person", "feather-fall", "misty-step", "mirror-image", "web"];
    const spellPack = game.packs.get("dnd-players-handbook.spells");
    const index = spellPack ? await spellPack.getIndex({ fields: ["system.identifier"] }) : [];
    const added = [];
    for ( const identifier of wanted ) {
      if ( mage.items.some(i => (i.type === "spell") && (i.system.identifier === identifier) && i.system.prepared) ) continue;
      const hit = index.find(e => e.system?.identifier === identifier);
      if ( !hit ) continue;
      const doc = await spellPack.getDocument(hit._id);
      const data = doc.toObject(); delete data._id;
      data._stats = { ...(data._stats ?? {}), compendiumSource: doc.uuid };
      const done = await upsert(mage, data, { "system.prepared": 0, "system.method": "spell" });
      if ( done ) added.push(done);
    }
    out.mageUnprepared = added;
    out.magePrepared = mage.items.filter(i => (i.type === "spell") && (i.system.level > 0) && i.system.prepared).map(i => i.name);

    // #45: a dnd5e Group actor with Mage then Guerrière, set as the Primary Party.
    const folder = game.folders.find(f => (f.type === "Actor") && (f.name === "DAS · Vérification UI"));
    let group = game.actors.find(a => (a.type === "group") && (a.name === "Groupe d'aventuriers") && (a.folder?.id === folder?.id));
    if ( !group ) group = await Actor.create({ name: "Groupe d'aventuriers", type: "group", folder: folder?.id });
    await group.update({ "system.members": [{ actor: args.mage }, { actor: args.fighter }] });
    await game.settings.set("dnd5e", "primaryParty", { actor: group.id });
    out.primaryParty = group.name;

    // A combat with every token of the scene, initiative rolled, so the Initiative Strip shows.
    const scene = game.scenes.get(args.scene);
    await scene.view();
    for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
    const combat = await Combat.create({ scene: scene.id, active: true });
    await combat.createEmbeddedDocuments("Combatant", scene.tokens.map(t => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId })));
    await combat.rollAll();
    await combat.startCombat();
    out.combatants = combat.combatants.size;
    return out;
  `, args: { fighter: actorIds["Guerrière"], mage: actorIds["Mage"], scene: sceneId } });
  console.log(`Vérification UI : ${JSON.stringify(r?.result ?? r)}`);
}
finally { await mcp.close?.(); }
