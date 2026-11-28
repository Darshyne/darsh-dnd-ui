/**
 * §70 (engine §554): a spell weapon (Flame Blade, Produce Flame) goes into a hand of the active weapon set while the spell lasts, ready
 * to use, and leaves the Bar when the spell ends — what it replaced comes back. With a free hand it takes it; with both hands full the
 * player chooses the hand, or keeps it out of hand (`ask`, apps/spell-weapon-hand.mjs). Done by one client, the actor's decider
 * (`deciderOf`): its player when one is connected, else the active GM.
 */
import { layoutHost, readLayout, writeLayout } from "./forms.mjs";
import { validRefs, isTwoHanded, resolveRef, equipWeaponSet, weaponsOf } from "./items.mjs";
import { spellWeaponsOf } from "./engine.mjs";
import { normalize, holdSpellWeapon, releaseSpellWeapon, spellWeaponHands, summonedRefs, activeWeaponRefs, seedWeapons }
  from "../core/layout.mjs";

/** The layout ref of a spell weapon's attack. */
export const spellWeaponRef = weapon => `Item.${weapon.itemId}.Activity.${weapon.activityId}`;

/** Is this ref the attack of one of the actor's active spell weapons? */
export function isSpellWeaponRef(actor, ref) {
  return spellWeaponsOf(actor).some(w => spellWeaponRef(w) === ref);
}

/**
 * The user who places and takes back the actor's spell weapons: the connected player whose character it is, else a connected
 * non-GM owner, else the active GM. The one who asks which hand must be the one who cast.
 * @returns {User|null}
 */
export function deciderOf(actor) {
  const players = game.users.filter(u => u.active && !u.isGM);
  return players.find(u => u.character?.id === actor?.id)
    ?? players.find(u => actor?.testUserPermission?.(u, "OWNER"))
    ?? game.users.activeGM ?? null;
}

/** The actor's layout, ready to change (its weapons first when it was never shown in a Bar). */
function layoutOf(actor) {
  const raw = readLayout(layoutHost(actor));
  let layout = normalize(raw);
  // Never shown in a Bar yet: its weapons first (as the Bar's first fill would), so the blade does not stop that fill.
  if ( !raw ) layout = seedWeapons(layout, weaponsOf(actor)).layout;
  return { raw, layout };
}

/** Writes a changed layout, then equips the set in hand (what left it is unequipped). */
async function commit(actor, before, layout) {
  await writeLayout(layoutHost(actor), layout);
  const was = activeWeaponRefs(before);
  const now = activeWeaponRefs(layout);
  await equipWeaponSet(actor, layout.weapons.sets, layout.weapons.active, { released: was.filter(r => !now.includes(r)) });
}

/**
 * Brings the actor's Bar in line with its active spell weapons. Takes back every placed one whose spell ended, and `ended` (the attack
 * of the trace that just ended) wherever it is; then places `added` (the attack of the trace that just started): in the free hand, or,
 * both hands full, in the hand `ask` returns (null: not in hand). Decider only.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.added]
 * @param {string|null} [options.ended]
 * @param {(request: {actor: Actor, ref: string, choices: {hand: number, previous: string, name: string}[]}) => Promise<number|null>} [options.ask]
 * @returns {Promise<{held: string[], released: string[]}>}
 */
export async function syncSpellWeapons(actor, { added=null, ended=null, ask=null }={}) {
  const active = spellWeaponsOf(actor).map(spellWeaponRef);
  const held = [];
  const released = [];
  let { raw, layout } = layoutOf(actor);
  if ( !raw && !active.length ) return { held, released };
  const start = layout;
  const gone = new Set(summonedRefs(layout).filter(ref => !active.includes(ref)));
  if ( ended && !active.includes(ended) ) gone.add(ended);
  const valid = validRefs(actor);
  for ( const ref of gone ) {
    const r = releaseSpellWeapon(layout, ref, valid);
    if ( r.changed ) { layout = r.layout; released.push(ref); }
  }
  if ( released.length ) await commit(actor, start, layout);
  if ( !added || !active.includes(added) ) return { held, released };

  const twoHanded = ref => isTwoHanded(resolveRef(actor, ref)?.item);
  const where = spellWeaponHands(layout, added, twoHanded);
  if ( where.placed ) return { held, released };
  let hand = where.free;
  if ( hand === null ) {
    const choices = where.choices.map(c => ({ ...c, name: resolveRef(actor, c.previous)?.item?.name ?? "" }));
    hand = ask ? await ask({ actor, ref: added, choices }) : choices.at(-1).hand;
    if ( hand === null ) return { held, released };
    // The window may stay open a while: read again, and check the spell still lasts.
    if ( !isSpellWeaponRef(actor, added) ) return { held, released };
    layout = layoutOf(actor).layout;
  }
  const before = layout;
  const r = holdSpellWeapon(layout, added, twoHanded, hand);
  if ( !r.changed ) return { held, released };
  await commit(actor, before, r.layout);
  held.push(added);
  return { held, released };
}

/**
 * §72: a ref that may only go in a hand — the attack of an active spell weapon, or one still noted as placed. In a classic cell it
 * would stay usable after the spell ends.
 */
export function isHandOnlyRef(actor, layout, ref) {
  return !!ref && (isSpellWeaponRef(actor, ref) || summonedRefs(layout ?? normalize(null)).includes(ref));
}
