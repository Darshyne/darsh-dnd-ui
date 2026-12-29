/**
 * Layout of the Bar, pure (tested by Vitest). Stored in an actor flag
 * (`flags["darsh-dnd-ui"].layout`, SPEC §5.6); each function returns a new layout.
 *
 * A cell holds a reference relative to the actor: "Item.<id>", "Item.<id>.Activity.<id>" or
 * "Macro.<id>" (world). Containers are sparse lists, filled row by row: place i is
 * at (i % columns, ⌊i / columns⌋). Shrinking a container loses nothing: the cells beyond are kept,
 * only hidden.
 */

/** 2: the passive features carrying an activity left the default view (0.12.0, `withdrawRefs`). */
export const VERSION = 2;

/** Containers of the default view, from left to right (screenshot: Common, Class, Items). */
export const CONTAINERS = ["common", "class", "items"];

/** Default widths in columns (screenshot: ≈ 7 / 5 / 2). */
export const DEFAULT_WIDTHS = { common: 7, class: 5, items: 2 };

export const MIN_ROWS = 1;
export const MAX_ROWS = 4;

/**
 * Tabs that are also containers in their own right (user request, 2026-09-27): filled at the start
 * with what goes there, then reorganisable and prunable like the rest. Keys without a dot (`tab_common`): Foundry
 * would expand a dotted key into an object when writing the flag.
 */
export const TABS = ["common", "class", "items", "passives"];
export const tabContainer = tab => `tab_${tab}`;
export const isTabContainer = container => typeof container === "string" && container.startsWith("tab_");

export function emptyLayout() {
  return {
    v: VERSION,
    rows: 2,
    locked: false,
    widths: { ...DEFAULT_WIDTHS },
    cells: {
      common: [], class: [], items: [], custom: [],
      ...Object.fromEntries(TABS.map(t => [tabContainer(t), []]))
    },
    known: [],
    tabKnown: Object.fromEntries(TABS.map(t => [tabContainer(t), []])),
    weapons: { sets: [[null, null], [null, null]], active: 0, lost: [], summoned: [], temp: [], wield: null, replaced: [] }
  };
}

/** §52: weapon sets kept at most in a layout (each client's setting shows from 2 up to this number). */
export const MAX_WEAPON_SETS = 6;

/** The weapon sets of a read layout: at least 2, at most MAX_WEAPON_SETS, each (main hand, off hand). */
function normalizeWeapons(raw) {
  const count = clamp(Array.isArray(raw?.sets) ? raw.sets.length : 0, 2, MAX_WEAPON_SETS);
  const active = Number.isInteger(raw?.active) && (raw.active >= 0) && (raw.active < count) ? raw.active : 0;
  return {
    active,
    sets: Array.from({ length: count }, (_, s) => [0, 1].map(h => raw?.sets?.[s]?.[h] ?? null)),
    lost: (Array.isArray(raw?.lost) ? raw.lost : [])
      .filter(l => l && (typeof l.ref === "string") && Number.isInteger(l.set) && (l.set >= 0) && (l.set < count) && [0, 1].includes(l.hand))
      .map(l => ({ ...l })),
    summoned: (Array.isArray(raw?.summoned) ? raw.summoned : [])
      .filter(e => e && (typeof e.ref === "string") && isWeaponSlot(e.set, e.hand) && (e.set < count))
      .map(e => ({ ref: e.ref, set: e.set, hand: e.hand, previous: (typeof e.previous === "string") ? e.previous : null })),
    // §76: the summoned sets of spell weapons, apart from the numbered sets — `{ ref, hands: [main, off] }` (§75 kept them inside
    // `sets` as `{ ref, set, from }`: `normalizeSummoned` moves such an entry out).
    temp: (Array.isArray(raw?.temp) ? raw.temp : [])
      .filter(e => e && (typeof e.ref === "string") && Array.isArray(e.hands))
      .map(e => ({ ref: e.ref, hands: [0, 1].map(h => (typeof e.hands[h] === "string") ? e.hands[h] : null) })),
    wield: (typeof raw?.wield === "string") ? raw.wield : null,
    // §85: what each summoned spell weapon replaced in its hand — `{ ref, previous }`, kept only while its summoned set exists.
    replaced: (Array.isArray(raw?.replaced) ? raw.replaced : [])
      .filter(e => e && (typeof e.ref === "string") && (typeof e.previous === "string")
        && (Array.isArray(raw?.temp) ? raw.temp : []).some(t => t?.ref === e.ref))
      .map(e => ({ ref: e.ref, previous: e.previous }))
  };
}

/**
 * §76: a layout written by §75 kept a spell weapon's set inside `sets` (`temp: [{ ref, set, from }]`): that set leaves the numbered
 * sets and becomes a summoned set; in hand, it stays in hand (`wield`) and the set it was made from is the numbered set in hand again.
 * A `wield` that names no summoned set is dropped.
 */
function normalizeSummoned(weapons, raw) {
  const old = (Array.isArray(raw?.temp) ? raw.temp : [])
    .filter(e => e && (typeof e.ref === "string") && Number.isInteger(e.set) && (e.set >= 0) && (e.set < weapons.sets.length)
      && !Array.isArray(e.hands))
    .sort((x, y) => y.set - x.set);
  for ( const e of old ) {
    const hands = weapons.sets[e.set];
    weapons.sets.splice(e.set, 1);
    while ( weapons.sets.length < 2 ) weapons.sets.push([null, null]);
    weapons.temp = [...weapons.temp.filter(t => t.ref !== e.ref), { ref: e.ref, hands: [...hands] }];
    if ( weapons.active === e.set ) {
      weapons.wield = e.ref;
      weapons.active = Number.isInteger(e.from) ? e.from : 0;
    }
    else if ( weapons.active > e.set ) weapons.active -= 1;
    weapons.active = clamp(weapons.active, 0, weapons.sets.length - 1);
  }
  if ( weapons.wield && !weapons.temp.some(t => t.ref === weapons.wield) ) weapons.wield = null;
  return weapons;
}

/** Completes a read layout (old, partial or missing). */
export function normalize(raw) {
  const base = emptyLayout();
  if ( !raw || typeof raw !== "object" ) return base;
  const out = {
    ...base,
    ...raw,
    widths: { ...base.widths, ...(raw.widths ?? {}) },
    cells: { ...base.cells, ...(raw.cells ?? {}) },
    weapons: normalizeSummoned(normalizeWeapons(raw.weapons), raw.weapons),
    v: Number(raw.v) || 1,
    known: Array.isArray(raw.known) ? [...raw.known] : [],
    tabKnown: Object.fromEntries(TABS.map(t => {
      const k = tabContainer(t);
      return [k, Array.isArray(raw.tabKnown?.[k]) ? [...raw.tabKnown[k]] : []];
    }))
  };
  out.rows = clamp(Number(out.rows) || 2, MIN_ROWS, MAX_ROWS);
  for ( const c of CONTAINERS ) out.widths[c] = Math.max(1, Math.round(Number(out.widths[c]) || 1));
  for ( const k of Object.keys(out.cells) ) out.cells[k] = Array.isArray(out.cells[k]) ? [...out.cells[k]] : [];
  return out;
}

/** Columns of a container (Custom and the tabs take the full width). */
export function columnsOf(layout, container) {
  if ( container === "custom" || isTabContainer(container) ) return totalColumns(layout);
  return layout.widths[container] ?? 1;
}

/**
 * Dragging from one container to another: move (or swap) in the default view and within a same
 * container; copy otherwise (from a tab to the default view or Custom, the icon stays in its tab).
 */
export function isMove(from, to) {
  if ( from === to ) return true;
  return CONTAINERS.includes(from) && CONTAINERS.includes(to);
}

/**
 * 0.20.2: an item filed in a generated tab that is no longer its own (its classification changed: Vow of Enmity, from Passives to Class)
 * leaves it, and becomes "new" again for its tab — `populateTab` then places it there. An item removed by hand is not concerned:
 * it is no longer in any tab.
 * @param {object} layout
 * @param {(ref: string) => string|null} tabFor  The tab the item goes to today (null: none, or item gone — left).
 * @returns {{layout: object, changed: boolean}}
 */
export function retab(layout, tabFor) {
  let out = null;
  for ( const tab of TABS ) {
    const key = tabContainer(tab);
    (layout.cells[key] ?? []).forEach((ref, i) => {
      if ( !ref ) return;
      const now = tabFor(ref);
      if ( !now || (now === tab) || !TABS.includes(now) ) return;
      out ??= clone(layout);
      out.cells[key][i] = null;
      const known = out.tabKnown?.[tabContainer(now)];
      if ( known ) out.tabKnown[tabContainer(now)] = known.filter(r => r !== ref);
    });
  }
  return out ? { layout: out, changed: true } : { layout, changed: false };
}

/**
 * Filling a tab: what goes there and has never been placed there goes into the first free place (the tab
 * grows as needed). Removed by hand, an item does not come back (`tabKnown`).
 * @param {string[]} refs   What goes into the tab, in the wanted order.
 */
export function populateTab(layout, tab, refs) {
  const key = tabContainer(tab);
  const known = new Set(layout.tabKnown?.[key] ?? []);
  const present = new Set((layout.cells[key] ?? []).filter(Boolean));
  const fresh = refs.filter(r => !known.has(r) && !present.has(r));
  if ( !fresh.length ) return { layout, changed: false };
  const out = clone(layout);
  const list = out.cells[key] ??= [];
  out.tabKnown ??= {};
  const mark = out.tabKnown[key] ??= [];
  let i = 0;
  for ( const ref of fresh ) {
    while ( list[i] ) i++;
    list[i] = ref;
    mark.push(ref);
  }
  for ( let j = 0; j < list.length; j++ ) list[j] ??= null;
  return { layout: out, changed: true };
}

export function totalColumns(layout) {
  return CONTAINERS.reduce((n, c) => n + layout.widths[c], 0);
}

export function capacity(layout, container) {
  return columnsOf(layout, container) * layout.rows;
}

/** All the references present in the default view. */
export function placedRefs(layout) {
  return new Set(CONTAINERS.flatMap(c => layout.cells[c]).filter(Boolean));
}

/** Puts a reference in a place (overwrites what was there). */
export function place(layout, container, index, ref) {
  const out = clone(layout);
  const list = out.cells[container] ??= [];
  while ( list.length <= index ) list.push(null);
  list[index] = ref;
  return out;
}

export function remove(layout, container, index) {
  const out = clone(layout);
  if ( out.cells[container]?.[index] !== undefined ) out.cells[container][index] = null;
  return out;
}

/** Moves a cell to another; if the destination is occupied, the two are swapped. */
export function move(layout, from, to) {
  if ( (from.container === to.container) && (from.index === to.index) ) return layout;
  const out = clone(layout);
  const a = out.cells[from.container] ??= [];
  const b = out.cells[to.container] ??= [];
  const moving = a[from.index] ?? null;
  const there = b[to.index] ?? null;
  while ( b.length <= to.index ) b.push(null);
  b[to.index] = moving;
  a[from.index] = there;
  return out;
}

/**
 * Automatic filling (SPEC §5.6): each entry never placed goes into the first free place of
 * its container, without ever moving what the player has placed. A placed entry is remembered (`known`):
 * removed by hand, it does not come back.
 * @param {{ref: string, container: string}[]} entries
 * @returns {{layout: object, changed: boolean}}
 */
export function populate(layout, entries) {
  let out = layout;
  let changed = false;
  const known = new Set(layout.known);
  const placed = placedRefs(layout);
  for ( const { ref, container } of entries ) {
    if ( known.has(ref) || placed.has(ref) || !CONTAINERS.includes(container) ) continue;
    const list = out.cells[container] ?? [];
    const cap = capacity(out, container);
    let index = -1;
    for ( let i = 0; i < cap; i++ ) if ( !list[i] ) { index = i; break; }
    if ( index < 0 ) continue;                    // full: will retry when there is room
    out = place(out, container, index, ref);
    out.known.push(ref);
    known.add(ref);
    placed.add(ref);
    changed = true;
  }
  return { layout: out, changed };
}

/**
 * Forgets references that no longer exist (deleted item, removed activity).
 * @param {Set<string>} valid
 */
export function cleanup(layout, valid) {
  let changed = false;
  const out = clone(layout);
  for ( const k of Object.keys(out.cells) ) {
    out.cells[k] = out.cells[k].map(ref => {
      if ( ref && !valid.has(ref) && !ref.startsWith("Macro.") ) { changed = true; return null; }
      return ref;
    });
  }
  const known = out.known.filter(ref => valid.has(ref));
  if ( known.length !== out.known.length ) changed = true;
  out.known = known;
  for ( const [k, list] of Object.entries(out.tabKnown ?? {}) ) {
    const kept = list.filter(ref => valid.has(ref));
    if ( kept.length !== list.length ) { out.tabKnown[k] = kept; changed = true; }
  }
  // 0.19.0: a weapon leaving the sheet (dropped, thrown, put down) leaves its place — remembered (`weapons.lost`) to put it back
  // there when it returns (restoreLost). The oldest ones are forgotten beyond LOST_MAX.
  out.weapons.lost ??= [];
  out.weapons.sets.forEach((set, s) => {
    for ( let h = 0; h < 2; h++ ) {
      if ( !set[h] || valid.has(set[h]) ) continue;
      // 2026-12-01: one entry per place — an object in several sets (allowed since then) comes back to each of them.
      const same = l => (l.ref === set[h]) && (l.set === s) && (l.hand === h);
      out.weapons.lost = [...out.weapons.lost.filter(l => !same(l)), { ref: set[h], set: s, hand: h }].slice(-LOST_MAX);
      set[h] = null;
      changed = true;
    }
  });
  return { layout: out, changed };
}

/** The maximum number of remembered weapon places (`weapons.lost`). */
export const LOST_MAX = 12;

/**
 * 0.19.0: weapons returned to the sheet take back the place they had left, if it is free and they are not
 * already in a set; the remembered entry is erased as soon as the weapon is found again. Found: its reference is valid again, or
 * `matchOf(entry)` returns the reference of the item returned under another id (Darsh Loot recreates the item on the ground and then on
 * pickup — recognised by its name, type and source: adapter/weapon-return.mjs).
 * @param {Set<string>} valid
 * @param {(lost: {ref: string, set: number, hand: number}) => string|null} [matchOf]
 * @param {(ref: string) => boolean} [pair]  §82: a stack of two or more (it may sit in both hands of a set).
 * @returns {{layout: object, changed: boolean, restored: Array<{ref: string, from: string, set: number, hand: number}>}}
 */
export function restoreLost(layout, valid, matchOf=null, pair=() => false) {
  const lost = layout.weapons.lost ?? [];
  const found = new Map();
  for ( const l of lost ) {
    const ref = valid.has(l.ref) ? l.ref : (matchOf?.(l) ?? null);
    // Two places lost by two different objects never take the same one back; two places of the same object (one object in several
    // sets, 2026-12-01) both take it.
    if ( ref && ![...found].some(([o, r]) => (r === ref) && (o.ref !== l.ref)) ) found.set(l, ref);
  }
  if ( !found.size ) return { layout, changed: false, restored: [] };
  const out = clone(layout);
  const restored = [];
  for ( const [l, ref] of found ) {
    // 2026-12-01: not already in that set (the same object may sit in several sets, never in both hands of one).
    // §82: a stack of two or more may take both hands back.
    const placed = (out.weapons.sets[l.set] ?? []).includes(ref) && !pair(ref);
    if ( !placed && out.weapons.sets[l.set] && !out.weapons.sets[l.set][l.hand] ) {
      out.weapons.sets[l.set][l.hand] = ref;
      restored.push({ ref, from: l.ref, set: l.set, hand: l.hand });
    }
  }
  out.weapons.lost = lost.filter(l => !found.has(l));
  return { layout: out, changed: true, restored };
}

/**
 * §75 (engine §567): the hand a spell weapon (Flame Blade, Produce Flame: the attack of a spell, `Item.<id>.Activity.<id>`) takes in a
 * set made from `base` (`[main, off]`). `setAside`: the object put away for it before the cast (the engine asked the caster) — its
 * hand. Else the free hand: the main hand if empty, else the off-hand if empty and the main hand holds no two-handed weapon. Else
 * (nothing was asked: the hands rule is off for this creature, or the layout differs from what is equipped) the off-hand — behind a
 * two-handed weapon, the main hand.
 * @param {[string|null, string|null]} base
 * @param {string|null} setAside
 * @param {(ref: string) => boolean} twoHanded
 * @returns {0|1}
 */
export function spellWeaponHand(base, setAside=null, twoHanded=() => false) {
  const [main, off] = base ?? [null, null];
  if ( setAside && (main === setAside) ) return 0;
  if ( setAside && (off === setAside) ) return 1;
  const twoHandedMain = !!main && twoHanded(main);
  if ( !main ) return 0;
  if ( !off && !twoHandedMain ) return 1;
  return twoHandedMain ? 0 : 1;
}

/**
 * §76 (user's request, 2026-11-29, after §75): what is summoned into the hands (Flame Blade, Produce Flame) appears in a **summoned
 * set**, kept apart from the player's numbered sets — none of them is used, changed or removed. It is made from the hands in hand:
 * the summoned weapon in its hand, the other hand unchanged; and it is put in hand (`wield`). It cannot be touched (no drag in or out,
 * no removal: the Bar and the weapon sets window lock it). When the spell ends (`releaseSpellWeapon`) it goes; the numbered set in hand
 * before is in hand again (it never left `active`). A ref already in a set (numbered or summoned) is left where it is.
 * @param {string|null} [setAside]  The ref of the object put away for it (`Item.<id>`), or null.
 * @param {(ref: string) => boolean} twoHanded
 * @returns {{layout: object, changed: boolean, slot: {hand: number, previous: string|null}|null}}
 */
export function holdSpellWeapon(layout, ref, twoHanded=() => false, setAside=null) {
  const inSet = layout.weapons.sets.some(set => set.includes(ref)) || (layout.weapons.temp ?? []).some(e => e.hands.includes(ref));
  if ( !ref || inSet ) return { layout, changed: false, slot: null };
  const base = heldHands(layout);
  const hand = spellWeaponHand(base, setAside, twoHanded);
  const previous = base[hand] ?? null;
  const out = clone(layout);
  const hands = [...base];
  hands[hand] = ref;
  out.weapons.temp = [...(out.weapons.temp ?? []).filter(e => e.ref !== ref), { ref, hands }];
  // §85: what this hand held before is kept — another summoned set made from this one gets it back in that hand when this spell ends.
  out.weapons.replaced = [...(out.weapons.replaced ?? []).filter(e => e.ref !== ref), ...(previous ? [{ ref, previous }] : [])];
  out.weapons.wield = ref;
  return { layout: out, changed: true, slot: { hand, previous } };
}

/** §76: the summoned set in hand, `{ ref, hands }`, or null (a numbered set is in hand). */
export const wieldedSummon = layout => (layout.weapons.wield ? (layout.weapons.temp ?? []).find(e => e.ref === layout.weapons.wield) ?? null : null);

/** §76: the hands in hand — the summoned set's when one is in hand, else the numbered set in hand. */
export const heldHands = layout => [...(wieldedSummon(layout)?.hands ?? layout.weapons.sets[layout.weapons.active] ?? [null, null])];

/** §76: the summoned set the Bar and the weapon sets window show — the latest one, or null. */
export const summonedSet = layout => (layout.weapons.temp ?? []).at(-1) ?? null;

/** §76: puts the summoned set `ref` in hand (the latest one by default). Unchanged when there is none. */
export function wieldSummon(layout, ref=null) {
  const entry = ref ? (layout.weapons.temp ?? []).find(e => e.ref === ref) : summonedSet(layout);
  if ( !entry || (layout.weapons.wield === entry.ref) ) return layout;
  const out = clone(layout);
  out.weapons.wield = entry.ref;
  return out;
}

/**
 * §76: what `equipWeaponSet` (adapter/items.mjs) is given — `{ sets, active }`: with a summoned set in hand, the numbered sets plus
 * that set, in hand; else the numbered sets as they are. The objects of the other sets are unequipped as usual.
 */
export function equipView(layout) {
  const summon = wieldedSummon(layout);
  if ( !summon ) return { sets: layout.weapons.sets, active: layout.weapons.active };
  return { sets: [...layout.weapons.sets, summon.hands], active: layout.weapons.sets.length };
}

/** §76: the key of the summoned set in the Bar's rotation and in `data-weapon-set` (numbered sets are their index). */
export const SUMMONED_SET = "summon";

/**
 * §76: the Bar's rotation — the numbered sets this client shows, then the summoned set when there is one; `current` the key in hand.
 * @returns {{keys: (number|string)[], current: number|string}}
 */
export function weaponRotation(layout, count) {
  const n = Math.max(1, count);
  const keys = [...Array.from({ length: n }, (_, i) => i), ...(summonedSet(layout) ? [SUMMONED_SET] : [])];
  const current = wieldedSummon(layout) ? SUMMONED_SET : Math.min(Math.max(layout.weapons.active, 0), n - 1);
  return { keys, current };
}

/** §76: the key `delta` steps from the one in hand, in the rotation, looping. */
export function cycleWeaponKey(layout, delta, count) {
  const { keys, current } = weaponRotation(layout, count);
  const i = keys.indexOf(current);
  return keys[(((i + delta) % keys.length) + keys.length) % keys.length];
}

/** §76: takes the set `key` in hand — a numbered set (its index) or the summoned set. */
export const holdWeaponKey = (layout, key) => ((key === SUMMONED_SET) ? wieldSummon(layout) : setActiveWeapons(layout, Number(key)));

/**
 * §70: the spell weapon goes (the spell ended). §76: its summoned set goes; if it was in hand, the numbered set in hand before is in
 * hand again (the player took another set meanwhile: that set stays in hand). It leaves every weapon slot and every cell of the Bar — wherever it is, placed by
 * `holdSpellWeapon` or by the player: an attack whose spell has ended must not stay usable. What it had replaced (`weapons.summoned`)
 * comes back to its slot if that slot is free and the object is still on the sheet (`valid`) and in no other slot. When another spell
 * weapon had replaced this one (Flame Blade over Produce Flame), what this one had replaced is handed over to it, to come back when
 * that one ends. §85: a later summoned set made from this one (the flame in one hand, then Flame Blade in the other) gets back, in the
 * hand this spell weapon held, what was there before it (the sword put away for the flame) — if still on the sheet and not in that set.
 * @param {Set<string>} valid
 * @returns {{layout: object, changed: boolean, restored: string[]}}
 */
export function releaseSpellWeapon(layout, ref, valid) {
  const summoned = layout.weapons.summoned ?? [];
  const entries = summoned.filter(e => e.ref === ref);
  const inSlot = layout.weapons.sets.some(set => set.includes(ref));
  const inCells = Object.values(layout.cells ?? {}).some(list => Array.isArray(list) && list.includes(ref));
  const handedOver = summoned.some(e => (e.ref !== ref) && (e.previous === ref));
  const inSummoned = (layout.weapons.temp ?? []).some(e => (e.ref === ref) || e.hands.includes(ref));
  if ( !ref || (!entries.length && !inSlot && !inCells && !handedOver && !inSummoned) ) return { layout, changed: false, restored: [] };
  const out = clone(layout);
  // §76: its summoned set goes (and it leaves any other summoned set). In hand, the summoned set before it is in hand again if one is
  // left, else the numbered set in hand before (`active`, never changed by a summoned set).
  const wasWielded = out.weapons.wield === ref;
  const before = (out.weapons.replaced ?? []).find(e => e.ref === ref)?.previous ?? null;
  const again = (before && valid.has(before)) ? before : null;
  out.weapons.replaced = (out.weapons.replaced ?? []).filter(e => e.ref !== ref);
  out.weapons.temp = (out.weapons.temp ?? []).filter(e => e.ref !== ref)
    .map(e => ({ ...e, hands: e.hands.map(h => ((h !== ref) ? h : (e.hands.includes(again) ? null : again))) }));
  if ( wasWielded ) out.weapons.wield = out.weapons.temp.at(-1)?.ref ?? null;
  out.weapons.sets.forEach(set => { for ( let h = 0; h < 2; h++ ) if ( set[h] === ref ) set[h] = null; });
  for ( const list of Object.values(out.cells ?? {}) ) {
    if ( Array.isArray(list) ) list.forEach((r, i) => { if ( r === ref ) list[i] = null; });
  }
  const others = (out.weapons.summoned ?? []).filter(e => e.ref !== ref);
  for ( const o of others ) {
    if ( o.previous !== ref ) continue;
    o.previous = entries.find(e => (e.set === o.set) && (e.hand === o.hand))?.previous ?? null;
  }
  const restored = [];
  for ( const e of entries ) {
    const back = e.previous;
    if ( !back || !valid.has(back) || out.weapons.sets[e.set]?.includes(back) || out.weapons.sets[e.set]?.[e.hand] ) continue;
    out.weapons.sets[e.set][e.hand] = back;
    restored.push(back);
  }
  out.weapons.summoned = others;
  return { layout: out, changed: true, restored };
}

/** §70: the spell weapons placed by `holdSpellWeapon` and not yet taken back (refs) — §76: in a summoned set, or in place (§70). */
export const summonedRefs = layout => [...new Set([...(layout.weapons.summoned ?? []), ...(layout.weapons.temp ?? [])].map(e => e.ref))];

/** The weapons of the set in hand (references). */
export const activeWeaponRefs = layout => heldHands(layout).filter(Boolean);

/**
 * Move to version 2: removes the given references from the automatically filled containers (default view, Common, Class,
 * Items tabs) — Custom and the Passives tab keep everything. They remain known: the
 * filling does not put them back.
 * @param {Set<string>} refs
 */
export function withdrawRefs(layout, refs) {
  const out = clone(layout);
  const containers = [...CONTAINERS, ...["common", "class", "items"].map(tabContainer)];
  for ( const k of containers ) {
    out.cells[k] = (out.cells[k] ?? []).map(ref => (ref && refs.has(ref) ? null : ref));
  }
  out.v = VERSION;
  return out;
}

/** Drags the red bar between two neighbouring containers: one gains what the other loses (1 column at least). */
export function resize(layout, left, right, delta) {
  const a = layout.widths[left] + delta;
  const b = layout.widths[right] - delta;
  if ( a < 1 || b < 1 || !delta ) return layout;
  const out = clone(layout);
  out.widths[left] = a;
  out.widths[right] = b;
  return out;
}

export function setRows(layout, rows) {
  const n = clamp(rows, MIN_ROWS, MAX_ROWS);
  if ( n === layout.rows ) return layout;
  return { ...clone(layout), rows: n };
}

/**
 * Weapon sets: N sets × (main hand, off hand).
 * 2026-12-01 (user's request): the same object may sit in several sets (the dagger in set 1 and set 3); inside one set it is in one
 * hand only (one physical object) — put in the other hand, it leaves the first. `pair` (§82, user's decision 2026-12-01): the object is a
 * stack of two or more (two daggers on one inventory line) — it may then fill both hands of the set.
 */
export function setWeapon(layout, set, hand, ref, pair=false) {
  // 0.32.1: a set or hand out of bounds (NaN: a button without `data-set`) leaves the layout unchanged.
  if ( !isWeaponSlot(set, hand) ) return layout;
  const out = withWeaponSets(layout, set + 1);
  const hands = out.weapons.sets[set];
  if ( ref && !pair && (hands[1 - hand] === ref) ) hands[1 - hand] = null;
  hands[hand] = ref;
  return out;
}

/** A valid weapon slot: integer set from 0 to MAX_WEAPON_SETS - 1, hand 0 or 1. */
export const isWeaponSlot = (set, hand) => Number.isInteger(set) && (set >= 0) && (set < MAX_WEAPON_SETS) && [0, 1].includes(hand);

/** §52: a copy of the layout with at least `count` weapon sets (MAX_WEAPON_SETS at most). */
export function withWeaponSets(layout, count) {
  const out = clone(layout);
  while ( out.weapons.sets.length < Math.min(count, MAX_WEAPON_SETS) ) out.weapons.sets.push([null, null]);
  return out;
}

export function setActiveWeapons(layout, set) {
  const n = clamp(set, 0, MAX_WEAPON_SETS - 1);
  const out = withWeaponSets(layout, n + 1);
  out.weapons.active = n;
  out.weapons.wield = null;   // §76: a numbered set taken in hand: the summoned set leaves the hand (it stays there)
  return out;
}

/**
 * §52: the neighbouring weapon set in this client's rotation (`count` sets shown), looping. An active set beyond that (chosen on a
 * client that shows more) counts as the last one.
 */
export function cycleWeaponSet(active, delta, count) {
  const n = Math.max(1, count);
  const a = Math.min(Math.max(active, 0), n - 1);
  return (((a + delta) % n) + n) % n;
}

/**
 * §52: the column of small sets below the large slots (user request, 2026-10-24) — the next set above, the
 * active set in the middle, the previous one below; with two sets, the other above and nothing below.
 * @returns {{next: number|null, current: number, prev: number|null}}
 */
export function weaponColumn(active, count) {
  const n = Math.max(1, count);
  const current = Math.min(Math.max(active, 0), n - 1);
  const next = (n > 1) ? cycleWeaponSet(current, 1, n) : null;
  const prev = (n > 2) ? cycleWeaponSet(current, -1, n) : null;
  return { next, current: active, prev };
}

/**
 * §52: put a weapon in a set, as the user asks (2026-10-24) — main hand (left) first: dropped
 * on the off hand while the main one is empty, it goes left; a two-handed weapon takes the main hand and
 * empties the off hand; the off hand behind a two-handed weapon is refused (`hand: null`, layout unchanged).
 * §82: `pair(ref)` — a stack of two or more (quantity ≥ 2, one-handed): it may sit in both hands of the set.
 * @param {(ref: string) => boolean} twoHanded
 * @param {(ref: string) => boolean} [pair]
 * @returns {{layout: object, hand: 0|1|null}}
 */
export function placeWeapon(layout, set, hand, ref, twoHanded=() => false, pair=() => false) {
  if ( !isWeaponSlot(set, hand) ) return { layout, hand: null };
  const current = layout.weapons.sets[set] ?? [null, null];
  const both = !twoHanded(ref) && pair(ref);
  const main = ((current[0] === ref) && !both) ? null : current[0];
  let h = hand;
  if ( twoHanded(ref) || !main ) h = 0;
  else if ( (h === 1) && twoHanded(main) ) return { layout, hand: null };
  const out = setWeapon(layout, set, h, ref, both);
  if ( (h === 0) && twoHanded(ref) ) out.weapons.sets[set][1] = null;
  return { layout: out, hand: h };
}

/**
 * 2026-12-01: moves an object from one weapon slot (`from`: `{set, hand}`) to another, with `placeWeapon`'s rules. Since an object may
 * sit in several sets, placing no longer empties the origin: a move (a slot dragged onto another slot) empties it here, once the
 * placing is accepted. Within one set, `placeWeapon` already takes it out of the other hand. Without `from`: a plain `placeWeapon` (a
 * copy from the pool, the sheet or a cell). §82: within one set, the origin is emptied first (a stack of two in both hands moves, it
 * does not copy into the other hand).
 * @param {{set: number, hand: number}|null} from
 * @returns {{layout: object, hand: 0|1|null}}
 */
export function moveWeapon(layout, from, set, hand, ref, twoHanded=() => false, pair=() => false) {
  const valid = !!from && isWeaponSlot(from.set, from.hand) && (layout.weapons.sets[from.set]?.[from.hand] === ref);
  if ( valid && (from.set === set) ) {
    if ( from.hand === hand ) return { layout, hand };
    const emptied = clone(layout);
    emptied.weapons.sets[set][from.hand] = null;
    const placed = placeWeapon(emptied, set, hand, ref, twoHanded, pair);
    return (placed.hand === null) ? { layout, hand: null } : placed;
  }
  const placed = placeWeapon(layout, set, hand, ref, twoHanded, pair);
  if ( (placed.hand === null) || !valid ) return placed;
  const out = placed.layout;
  out.weapons.sets[from.set][from.hand] = null;
  return { layout: out, hand: placed.hand };
}

/**
 * §82: a set holding the same object in both hands keeps it there only while it is still a stack of two or more (`pair(ref)`): one
 * dagger thrown from a pair of two leaves one, which stays in the main hand only.
 * @param {(ref: string) => boolean} pair
 * @returns {{layout: object, changed: boolean}}
 */
export function unpair(layout, pair) {
  const doubled = layout.weapons.sets.some(([a, b]) => a && (a === b) && !pair(a));
  if ( !doubled ) return { layout, changed: false };
  const out = clone(layout);
  for ( const hands of out.weapons.sets ) if ( hands[0] && (hands[0] === hands[1]) && !pair(hands[0]) ) hands[1] = null;
  return { layout: out, changed: true };
}

/**
 * First filling of the weapon sets: equipped weapons in set 1, first remaining ranged weapon
 * in set 2 (SPEC §5.7). Does nothing if a set is already filled.
 * @param {{ref: string, equipped: boolean, ranged: boolean}[]} weapons
 */
export function seedWeapons(layout, weapons) {
  if ( layout.weapons.sets.flat().some(Boolean) || !weapons.length ) return { layout, changed: false };
  const out = clone(layout);
  const equipped = weapons.filter(w => w.equipped).slice(0, 2);
  equipped.forEach((w, i) => { out.weapons.sets[0][i] = w.ref; });
  const ranged = weapons.find(w => w.ranged && !equipped.includes(w));
  if ( ranged ) out.weapons.sets[1][0] = ranged.ref;
  return { layout: out, changed: true };
}

/**
 * Stable key of a form (Wild Shape, polymorph): the fingerprint of the items the form brings, absent
 * from the original actor. dnd5e copies the source creature's items with their ids (documents/actor/actor.mjs,
 * `transformInto`: `items: sourceData.items`): the same form gives the same key again, transformation after
 * transformation, while the transformed actor is recreated each time.
 * @param {string[]} shapedIds     Ids of the transformed actor's items (excluding items placed each time).
 * @param {string[]} originalIds   Ids of the original actor's items.
 * @returns {string|null}          null if the form brings no item.
 */
export function formKey(shapedIds, originalIds) {
  const own = new Set(originalIds);
  const ids = [...new Set(shapedIds)].filter(id => !own.has(id)).sort();
  if ( !ids.length ) return null;
  let h = 5381;
  for ( const ch of ids.join(",") ) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return `f${h.toString(36)}`;
}

function clone(layout) {
  return typeof structuredClone === "function" ? structuredClone(layout) : JSON.parse(JSON.stringify(layout));
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}
