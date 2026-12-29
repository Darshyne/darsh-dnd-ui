/**
 * Party reading for the portrait column (SPEC §6).
 * - Summons: the engine marks the token (`flags["dnd5e-combat"].summonedBy` = uuid of an effect of the
 *   summoner, engine adapter/summons.mjs:76); dnd5e marks the summoned actor
 *   (`flags.dnd5e.summon.origin` = uuid of the summoning item, documents/activity/summon.mjs:145).
 * - Heroic Inspiration: system.attributes.inspiration (data/actor/character.mjs:83).
 */
import { iconEffectsOf } from "./actor.mjs";
import { summonedByOf } from "./engine.mjs";

/**
 * Issue #25: members of the dnd5e Primary Party (`game.actors.party`, setting `dnd5e.primaryParty`), in order, or null
 * if there is none.
 * @returns {Actor[]|null}
 */
export function primaryPartyMembers() {
  const party = game.actors?.party ?? game.settings.get("dnd5e", "primaryParty")?.actor ?? null;
  const members = party?.system?.members;
  if ( !members ) return null;
  return Array.from(members, m => m?.actor).filter(Boolean);
}

/**
 * Party characters.
 * @param {"assigned"|"owned"|"primary"} mode  assigned: the players' `user.character`; owned: also every character a player
 *                                   owns; primary (issue #25): members of the dnd5e Primary Party (otherwise owned).
 * @param {boolean} connectedOnly    Only those with a connected player.
 * @returns {Actor[]}
 */
export function partyActors({ mode = "owned", connectedOnly = false } = {}) {
  const players = game.users.filter(u => !u.isGM && (!connectedOnly || u.active));
  if ( mode === "primary" ) {
    const members = primaryPartyMembers();
    if ( members ) {
      const shown = connectedOnly ? members.filter(a => players.some(u => a.testUserPermission(u, "OWNER"))) : members;
      return shown.filter(a => !a.isPolymorphed).map(a => currentFormOf(a) ?? a);
    }
    mode = "owned";
  }
  const set = new Set();
  for ( const user of players ) if ( user.character ) set.add(user.character);
  if ( mode === "owned" ) {
    for ( const actor of game.actors ) {
      if ( actor.type !== "character" || actor.isPolymorphed ) continue;
      if ( players.some(u => actor.testUserPermission(u, "OWNER")) ) set.add(actor);
    }
  }
  // A transformed character (Wild Shape): the form takes their place in the column, as long as it has a token
  // on the scene; otherwise the original is kept (a form left without a token is only a leftover).
  return [...set].filter(a => !a.isPolymorphed).map(a => currentFormOf(a) ?? a);
}

/** The current form of an original actor (transformed actor with a token on the scene), or null. */
export function currentFormOf(original) {
  const scene = canvas.scene;
  if ( !scene ) return null;
  for ( const token of scene.tokens ) {
    const actor = token.actor;
    if ( actor?.isPolymorphed && (actor.getFlag("dnd5e", "originalActor") === original.id) ) return actor;
  }
  return null;
}

/** Actor who summoned this token (engine or dnd5e), or null. */
export function summonerOf(tokenDoc) {
  const effectUuid = summonedByOf(tokenDoc);
  if ( effectUuid ) {
    const effect = fromUuidSync(effectUuid, { strict: false });
    const owner = effect?.parent?.documentName === "Item" ? effect.parent.parent : effect?.parent;
    if ( owner ) return owner;
  }
  const origin = tokenDoc.actor?.getFlag?.("dnd5e", "summon.origin");
  if ( origin ) {
    const item = fromUuidSync(origin, { strict: false });
    if ( item?.parent ) return item.parent;
  }
  return null;
}

/**
 * A character's companions on the displayed scene: their summons, and the other tokens their
 * players own (familiar, mount…) without being party members themselves.
 * @param {Actor} actor
 * @param {Set<Actor>} members
 * @returns {TokenDocument[]}
 */
export function companionsOf(actor, members) {
  const scene = canvas.scene;
  if ( !scene ) return [];
  const owners = game.users.filter(u => !u.isGM && actor.testUserPermission(u, "OWNER"));
  const out = [];
  for ( const token of scene.tokens ) {
    const tActor = token.actor;
    if ( !tActor || members.has(tActor) || tActor.id === actor.id ) continue;
    const summoner = summonerOf(token);
    if ( summoner ) {
      if ( summoner.id === actor.id ) out.push(token);
      continue;
    }
    if ( tActor.type === "character" ) continue;
    if ( owners.length && owners.every(u => tActor.testUserPermission(u, "OWNER")) ) out.push(token);
  }
  return out;
}

/** Colour of the player who owns this character (the first one found). */
export function ownerColor(actor) {
  const user = game.users.find(u => !u.isGM && u.character?.id === actor.id)
    ?? game.users.find(u => !u.isGM && actor.testUserPermission(u, "OWNER"));
  return user?.color?.css ?? user?.color ?? null;
}

/** Character this client currently controls (the one the Bar will display). */
export function currentActor() {
  const controlled = canvas.tokens?.controlled ?? [];
  if ( controlled.length ) return controlled.at(-1).actor ?? null;
  return game.user.character ?? null;
}

/** Token of this character on the displayed scene (the first one). */
export function tokenOnScene(actor) {
  return actor?.getActiveTokens?.(false, true)?.[0] ?? null;
}

/**
 * Combatant of this character in the displayed combat, or null.
 * An unlinked token actor (three Ghouls of one same sheet) carries the id of its sheet: it is recognised by its token,
 * otherwise all the copies would return the first one's combatant. A linked actor present several times: the one whose
 * turn it is, otherwise the first.
 */
export function combatantOf(actor, combat) {
  if ( !combat || !actor ) return null;
  if ( actor.isToken ) return combat.combatants.find(c => c.tokenId === actor.token?.id) ?? null;
  const all = combat.combatants.filter(c => (c.actorId === actor.id) || (c.actor?.id === actor.id));
  const linked = all.filter(c => c.token?.actorLink);
  const pool = linked.length ? linked : all;
  return pool.find(c => c.id === combat.combatant?.id) ?? pool[0] ?? null;
}

/**
 * Effects to show next to the portrait (those whose icon the token shows), concentration marked.
 * @returns {{id: string, name: string, img: string, concentration: boolean, duration: string}[]}
 */
export function effectsOf(actor) {
  return iconEffectsOf(actor).map(e => ({
    id: e.id,
    name: e.name,
    img: e.img,
    concentration: !!e.statuses?.has("concentrating"),
    duration: e.duration?.label ?? ""
  }));
}

export function hasInspiration(actor) {
  return !!actor?.system?.attributes?.inspiration;
}
