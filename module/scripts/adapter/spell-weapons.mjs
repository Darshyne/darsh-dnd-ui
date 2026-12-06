/**
 * §70 (engine §554): a spell weapon (Flame Blade, Produce Flame) goes into a hand while the spell lasts, ready to use, and leaves the
 * Bar when the spell ends. §75 (engine §567): with both hands full, the engine asks the caster BEFORE the cast what to put away, or not
 * to cast — this module asks nothing. §76: the blade appears in a summoned set, apart from the numbered sets and locked, made from the
 * hands in hand; at the end it goes and the numbered set in hand before is in hand again. Done by one client, the actor's decider (`deciderOf`): its player when one is connected, else the active GM.
 */
import { layoutHost, readLayout, writeLayout } from "./forms.mjs";
import { validRefs, isTwoHanded, resolveRef, equipWeaponSet, weaponsOf } from "./items.mjs";
import { spellWeaponsOf } from "./engine.mjs";
import { normalize, holdSpellWeapon, releaseSpellWeapon, summonedRefs, activeWeaponRefs, seedWeapons, equipView }
  from "../core/layout.mjs";

/** The layout ref of a spell weapon's attack. */
export const spellWeaponRef = weapon => `Item.${weapon.itemId}.Activity.${weapon.activityId}`;

/** §76: is this item the spell of one of the actor's active spell weapons (Flame Blade dragged from the sheet's spell list)? */
export function isSpellWeaponItem(actor, item) {
  return !!item && spellWeaponsOf(actor).some(w => w.itemId === item.id);
}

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
  const { sets, active } = equipView(layout);   // §76: the summoned set when it is in hand
  await equipWeaponSet(actor, sets, active, { released: was.filter(r => !now.includes(r)) });
}

/**
 * Brings the actor's Bar in line with its active spell weapons. Takes back every placed one whose spell ended, and `ended` (the attack
 * of the trace that just ended) wherever it is — its summoned set goes, the numbered set comes back in hand (§76). Then places
 * `added` (the attack of the trace that just started) in a summoned set made from the hands in hand: in the hand of the object the
 * caster put away before the cast (engine §567, `setAside`), else in the free hand. Decider only.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.added]
 * @param {string|null} [options.ended]
 * @returns {Promise<{held: string[], released: string[]}>}
 */
export function syncSpellWeapons(actor, options={}) {
  // §84 (engine §640): one spell weapon may end while another starts (the Produce Flame flame put away for Flame Blade). Run concurrently,
  // the two syncs would each read the layout and the later write would undo the other (the blade lost): one after the other, per actor.
  const key = actor?.uuid ?? "";
  const run = () => syncNow(actor, options);
  const step = (syncQueue.get(key) ?? Promise.resolve()).then(run, run);
  const tail = step.catch(() => null);
  syncQueue.set(key, tail);
  tail.then(() => { if ( syncQueue.get(key) === tail ) syncQueue.delete(key); });
  return step;
}

/** §84: the pending sync of each actor (uuid → promise), so that syncs run one after the other. */
const syncQueue = new Map();

async function syncNow(actor, { added=null, ended=null }={}) {
  const weapons = spellWeaponsOf(actor);
  const active = weapons.map(spellWeaponRef);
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
  const aside = weapons.find(w => spellWeaponRef(w) === added)?.setAside ?? null;
  const before = layout;
  const r = holdSpellWeapon(layout, added, twoHanded, aside ? `Item.${aside}` : null);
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
