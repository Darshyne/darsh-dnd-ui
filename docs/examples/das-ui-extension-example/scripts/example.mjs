/**
 * Example for the DAS · Combat UI extension API (version 1) — see docs/EXTENSION-API.md in the darsh-dnd-ui repository.
 *
 * Copy this folder into `Data/modules/`, enable it with DAS · Combat UI, and read each block: every extension point is used once.
 * Nothing here writes to a document; disable the module and the interface is exactly as before.
 */
const ID = "das-ui-extension-example";

Hooks.once("setup", () => {
  const ext = game.modules.get("darsh-dnd-ui")?.api?.ext;
  // Always check the version you were written for: a later major version may change the functions below.
  if ( ext?.version !== 1 ) return console.warn(`${ID} | DAS · Combat UI extension API version 1 not found`);

  /* ---------------------------------------- */
  /*  Bar: a "Spells" tab, one zone per level  */
  /* ---------------------------------------- */

  const ready = spell => (spell.system.level === 0) || !spell.system.canPrepare || (spell.system.prepared > 0);
  ext.bar.registerTab({
    id: `${ID}.spells`,
    label: "Spells",
    icon: "fa-solid fa-wand-sparkles",
    // Only for an actor with spells.
    visible: actor => actor.items.some(i => i.type === "spell"),
    // Called at each draw of the tab: the prepared spells, by level then by name. A cell is an Item, an Activity, a Macro, or a
    // reference string ("Item.<id>", "Item.<id>.Activity.<id>", "Macro.<id>", or ext.bar.actionRef(id) for a registered action).
    zones: actor => {
      const byLevel = new Map();
      for ( const spell of actor.items.filter(i => (i.type === "spell") && ready(i) && i.system.activities?.size) ) {
        const level = spell.system.level;
        if ( !byLevel.has(level) ) byLevel.set(level, []);
        byLevel.get(level).push(spell);
      }
      return [...byLevel.keys()].sort((a, b) => a - b).map(level => ({
        id: `level${level}`,
        label: level === 0 ? "Cantrips" : `Level ${level}`,
        cells: byLevel.get(level).sort((a, b) => a.name.localeCompare(b.name))
      })).concat([{ id: "tools", label: "Tools", cells: [ext.bar.actionRef(`${ID}.ping`)] }]);
    }
  });

  /* ---------------------------------------- */
  /*  Bar: an action that is not an item       */
  /* ---------------------------------------- */

  ext.bar.registerAction({
    id: `${ID}.ping`,
    label: "Ping my token",
    icon: "fa-solid fa-location-crosshairs",   // or img: "icons/…"
    tooltip: "Shows everyone where this character is.",
    // Optional: greyed with reasons, lit, a short badge, or hidden for this actor.
    state: actor => {
      const token = actor.getActiveTokens()[0];
      return token ? {} : { disabled: true, reasons: ["No token on this scene"] };
    },
    use: actor => {
      const token = actor.getActiveTokens()[0];
      if ( token ) canvas.ping(token.center);
    }
  });

  /* ---------------------------------------- */
  /*  Bar: a small button beside the portrait  */
  /* ---------------------------------------- */

  let quantityBadges = true;
  ext.bar.registerButton({
    id: `${ID}.toggle-quantity`,
    slot: "portrait",                           // or "end": under the Rest / End turn circle
    icon: "fa-solid fa-hashtag",
    tooltip: "Example: quantity badges on consumables",
    active: () => quantityBadges,
    onClick: () => {
      quantityBadges = !quantityBadges;
      ext.bar.refresh();                        // your own state changed: ask for a redraw
    }
  });

  /* ---------------------------------------- */
  /*  Bar: decorate the cells                  */
  /* ---------------------------------------- */

  ext.bar.registerDecorator(`${ID}.quantity`, cell => {
    const item = cell.item;
    if ( !quantityBadges || (item?.type !== "consumable") ) return null;
    const quantity = item.system.quantity ?? 1;
    if ( (quantity < 2) || (cell.uses?.max !== 1) ) return null;
    // `replaces: "uses"` takes the place of the built-in « 1/1 » badge; without it the badge goes in a corner (tl, tr, bl, br).
    return { badges: [{ text: quantity, replaces: "uses" }], tooltip: [`${quantity} left`] };
  });

  /* ---------------------------------------- */
  /*  Bar: take a click, ask in the drawer     */
  /* ---------------------------------------- */

  // Shift + click on a spell with several slot levels: ask the level in the Bar's own drawer, then cast.
  ext.bar.registerUseHandler(`${ID}.level-choice`, async use => {
    if ( !use.event?.shiftKey || (use.upcast.length < 2) ) return false;   // not for us: the Bar goes on as usual
    const slot = await ext.bar.choose({
      title: `${use.name} — which level?`,
      anchor: use.ref,
      options: use.upcast.map(s => ({ id: s.key, label: `Level ${s.level} (${s.value}/${s.max})`, disabled: s.value < 1 }))
    });
    if ( slot ) ext.bar.use(use.ref, { slot });  // as a click would, without coming back through the use handlers
    return true;                                 // handled, even when the drawer was closed without a choice
  });

  /* ---------------------------------------- */
  /*  Party column                             */
  /* ---------------------------------------- */

  // Who is in the party: here, dnd5e's Primary Party when the world has one.
  ext.party.registerMembers(`${ID}.primary-party`, actors => {
    const group = game.settings.get("dnd5e", "primaryParty")?.actor;
    const members = group?.system?.members?.map(m => m.actor).filter(a => a?.type === "character") ?? [];
    return members.length ? members : actors;
  });

  ext.party.registerDecorator(`${ID}.exhaustion`, ({ actor, companion }) => {
    const level = actor.system.attributes?.exhaustion ?? 0;
    if ( companion || !level ) return null;
    return { badges: [{ icon: "fa-solid fa-bed", text: level, corner: "bl", tooltip: `Exhaustion ${level}` }], tooltip: [`Exhaustion ${level}`] };
  });

  ext.party.registerMenu(`${ID}.menu`, ({ actor }) => [{
    label: "Example: say hello",
    icon: "fa-solid fa-hand-peace",
    visible: () => actor.isOwner,
    onClick: () => ui.notifications.info(`Hello, ${actor.name}!`)
  }]);

  /* ---------------------------------------- */
  /*  Initiative Strip                         */
  /* ---------------------------------------- */

  // A border colour by token disposition, a class of your own for your own CSS.
  const COLORS = { 1: "#4a9d5b", 0: "#c9a227", [-1]: "#b8433a" };
  ext.frieze.registerDecorator(`${ID}.sides`, ({ combatant }) => {
    const disposition = combatant.token?.disposition;
    return (disposition in COLORS) ? { color: COLORS[disposition], classes: [`${ID}-side`] } : null;
  });

  // Hide the defeated NPCs from the players (display only: they keep their turn in the combat).
  ext.frieze.registerFilter(`${ID}.hide-dead-npcs`, ({ combatant }) =>
    game.user.isGM || !combatant.isDefeated || combatant.hasPlayerOwner);

  ext.frieze.registerControl({
    id: `${ID}.remove-dead`,
    icon: "fa-solid fa-skull-crossbones",
    tooltip: "Example: remove the defeated NPCs from the combat",
    visible: combat => game.user.isGM && combat.combatants.some(c => c.isDefeated && !c.hasPlayerOwner),
    onClick: combat => combat.deleteEmbeddedDocuments("Combatant",
      combat.combatants.filter(c => c.isDefeated && !c.hasPlayerOwner).map(c => c.id))
  });

  /* ---------------------------------------- */
  /*  Portraits (Bar, Party, Strip)            */
  /* ---------------------------------------- */

  // Death saves stay between a player and the GM: hidden on the portraits of the characters you do not own.
  ext.portrait.registerDecorator(`${ID}.private-death-saves`, ({ actor }) =>
    ((game.user.isGM || actor.isOwner) ? null : { hide: ["death"] }));
});
