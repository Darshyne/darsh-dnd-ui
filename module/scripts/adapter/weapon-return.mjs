/**
 * 0.19.0: a weapon of a weapon set that leaves the sheet (dropped, "Drop" Command, thrown, put on the ground) takes its place back when
 * it returns (picked up), and is equipped if that set is the one in hand (Darsh Loot unequips it when it leaves).
 *
 * Darsh Loot recreates the item at each step (on the ground, then on pickup: a new id — seen on 2026-10-10): it cannot be
 * found by its reference. When it leaves, the active GM notes its description — name, type, compendium source — in a separate
 * flag (`flags.darsh-dnd-ui.departed.<id>`), so as not to cross the Bar's layout writes; when it returns, an item with
 * the same description that is in no set takes the place back. A place erased by the Bar's cleanup (`weapons.lost`,
 * core/layout.mjs) and a place left on the old reference (no Bar was displaying that character) are handled the same way
 * (`cleanup` then `restoreLost`).
 */
import { MODULE_ID } from "../shared.mjs";
import { layoutHost, readLayout, writeLayout } from "./forms.mjs";
import { validRefs, refOf, pairOf } from "./items.mjs";
import { normalize, cleanup, restoreLost, activeWeaponRefs, LOST_MAX } from "../core/layout.mjs";

const DEPARTED = "departed";

const signature = item => ({ name: item.name, type: item.type, source: item._stats?.compendiumSource ?? null });
const idOf = ref => String(ref ?? "").split(".")[1];

/** On the active GM, before an item leaves the sheet: if it is a weapon of a set, its description is noted. */
export async function recordDeparture(item) {
  const actor = item?.parent;
  if ( actor?.documentName !== "Actor" ) return false;
  const raw = readLayout(layoutHost(actor));
  const ref = refOf(item);
  if ( !raw?.weapons?.sets?.some?.(set => set?.includes?.(ref)) ) return false;
  const departed = { ...(actor.getFlag(MODULE_ID, DEPARTED) ?? {}), [item.id]: { ...signature(item), at: Date.now() } };
  const keep = new Set(Object.entries(departed).sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0)).slice(0, LOST_MAX).map(([id]) => id));
  await actor.setFlag(MODULE_ID, `${DEPARTED}.${item.id}`, departed[item.id]);
  for ( const id of Object.keys(departed).filter(id => !keep.has(id)) ) await actor.unsetFlag(MODULE_ID, `${DEPARTED}.${id}`);
  return true;
}

/**
 * Matching a lost place with a returned item: same name, same type, same source, in no set.
 * @returns {(lost: {ref: string}) => string|null}
 */
export function matcherFor(actor, layout) {
  const departed = actor?.getFlag(MODULE_ID, DEPARTED) ?? {};
  const placed = new Set(layout.weapons.sets.flat().filter(Boolean));
  return lost => {
    const info = departed[idOf(lost.ref)];
    if ( !info ) return null;
    const back = actor.items.find(i => !placed.has(refOf(i)) && (i.type === info.type) && (i.name === info.name)
      && ((i._stats?.compendiumSource ?? null) === (info.source ?? null)));
    return back ? refOf(back) : null;
  };
}

/** The descriptions that have been used are erased. */
async function forget(actor, restored) {
  for ( const r of restored ) {
    const id = idOf(r.from);
    if ( actor.getFlag(MODULE_ID, `${DEPARTED}.${id}`) ) await actor.unsetFlag(MODULE_ID, `${DEPARTED}.${id}`);
  }
}

/** Weapons returned to the set in hand are equipped. Returns the number of weapons equipped. */
export async function equipActive(actor, layout, restored) {
  const held = new Set(activeWeaponRefs(layout));
  const updates = restored.filter(r => held.has(r.ref)).map(r => actor.items.get(idOf(r.ref)))
    .filter(i => i && !i.system.equipped).map(i => ({ _id: i.id, "system.equipped": true }));
  if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
  return updates.length;
}

/**
 * On the active GM, when an item arrives: puts the returned weapons back, saves the layout, equips those of the set in
 * hand. Returns the places given back.
 * @param {Actor} actor
 */
export async function returnWeapons(actor) {
  const host = layoutHost(actor);
  const raw = readLayout(host);
  if ( !raw ) return [];
  const valid = validRefs(actor);
  const c = cleanup(normalize(raw), valid);
  const r = restoreLost(c.layout, valid, matcherFor(actor, c.layout), pairOf(actor));
  if ( !r.restored.length ) return [];
  await writeLayout(host, r.layout);
  await equipActive(actor, r.layout, r.restored);
  await forget(actor, r.restored);
  return r.restored;
}
