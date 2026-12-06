/**
 * Disposition de la Barre, pure (testée par Vitest). Stockée dans un flag d'acteur
 * (`flags["darsh-dnd-ui"].layout`, SPEC §5.6) ; chaque fonction rend une nouvelle disposition.
 *
 * Une case contient une référence relative à l'acteur : "Item.<id>", "Item.<id>.Activity.<id>" ou
 * "Macro.<id>" (monde). Les conteneurs sont des listes à trous, remplies ligne par ligne : la place i est
 * en (i % colonnes, ⌊i / colonnes⌋). Réduire un conteneur ne perd rien : les cases au-delà sont gardées,
 * seulement masquées.
 */

/** 2 : les aptitudes passives qui portent une activité ont quitté la vue par défaut (0.12.0, `withdrawRefs`). */
export const VERSION = 2;

/** Conteneurs de la vue par défaut, de gauche à droite (capture : Commun, Classe, Objets). */
export const CONTAINERS = ["common", "class", "items"];

/** Largeurs par défaut en colonnes (capture : ≈ 7 / 5 / 2). */
export const DEFAULT_WIDTHS = { common: 7, class: 5, items: 2 };

export const MIN_ROWS = 2;
export const MAX_ROWS = 4;

/**
 * Onglets qui sont aussi des conteneurs à part entière (demande de l'utilisateur, 2026-09-27) : remplis au départ
 * avec ce qui s'y range, puis réorganisables et épurables comme le reste. Clés sans point (`tab_common`) : Foundry
 * développerait une clé pointée en objet à l'écriture du flag.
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
    zoneOrder: {},
    weapons: { sets: [[null, null], [null, null]], active: 0, lost: [], summoned: [], temp: [], wield: null }
  };
}

/** §52 : jeux d'armes gardés au plus dans une disposition (le réglage de chaque client en montre de 2 à ce nombre). */
export const MAX_WEAPON_SETS = 6;

/** Les jeux d'armes d'une disposition lue : 2 au moins, MAX_WEAPON_SETS au plus, chacun (main principale, main secondaire). */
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
    wield: (typeof raw?.wield === "string") ? raw.wield : null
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

/** Complète une disposition lue (ancienne, partielle ou absente). */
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
    zoneOrder: Object.fromEntries(Object.entries(raw.zoneOrder ?? {})
      .filter(([key, refs]) => /^[A-Za-z0-9_-]{1,48}$/.test(key) && Array.isArray(refs))
      .map(([key, refs]) => [key, [...new Set(refs.filter(ref => typeof ref === "string"))]])),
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

/** Colonnes d'un conteneur (Personnalisé et les onglets prennent toute la largeur). */
export function columnsOf(layout, container) {
  if ( container === "custom" || isTabContainer(container) || (typeof container === "string" && container.startsWith("zone_")) ) return totalColumns(layout);
  return layout.widths[container] ?? 1;
}

/**
 * Glisser d'un conteneur à l'autre : déplacement (ou échange) dans la vue par défaut et à l'intérieur d'un même
 * conteneur ; copie sinon (d'un onglet vers la vue par défaut ou Personnalisé, l'icône reste dans son onglet).
 */
export function isMove(from, to) {
  if ( from === to ) return true;
  return CONTAINERS.includes(from) && CONTAINERS.includes(to);
}

/**
 * 0.20.2 : un objet rangé dans un onglet généré qui n'est plus le sien (son classement a changé : Vœu d'hostilité, de Passifs à Classe)
 * en sort, et redevient « nouveau » pour son onglet — `populateTab` l'y place ensuite. Un objet retiré à la main n'est pas concerné :
 * il n'est plus dans aucun onglet.
 * @param {object} layout
 * @param {(ref: string) => string|null} tabFor  L'onglet où l'objet se range aujourd'hui (null : aucun, ou objet disparu — laissé).
 * @returns {{layout: object, changed: boolean}}
 */
export function retab(layout, tabFor, tabs=TABS) {
  let out = null;
  for ( const tab of tabs ) {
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
 * Remplissage d'un onglet : ce qui s'y range et n'y a jamais été placé va dans la première place libre (l'onglet
 * s'allonge au besoin). Retiré à la main, un objet ne revient pas (`tabKnown`).
 * @param {string[]} refs   Ce qui se range dans l'onglet, dans l'ordre voulu.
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

/**
 * Colonnes à dessiner pour `count` cases sur `rows` rangées fixes : au moins la largeur visible `cols`, plus ce qu'il
 * faut pour tout montrer — le surplus défile horizontalement au lieu d'ajouter des rangées.
 */
export function scrollColumns(count, cols, rows) {
  const visible = Math.max(1, Number(cols) || 1);
  const r = Math.max(1, Number(rows) || 1);
  return Math.max(visible, Math.ceil((Number(count) || 0) / r));
}

/**
 * Cases à dessiner pour une zone : toutes ses rangées sur la largeur visible, même vides (automatique compris : sinon une zone
 * pleine largeur tenait sur une rangée et les rangées ajoutées n'apparaissaient pas), plus une case libre pour déposer (`spare`).
 */
export function zoneCellCount(count, cols, rows, { spare = false } = {}) {
  const visible = Math.max(1, Number(cols) || 1) * Math.max(1, Number(rows) || 1);
  return Math.max((Number(count) || 0) + (spare ? 1 : 0), visible);
}

/**
 * Cases à dessiner pour chaque groupe d'une zone groupée : chacun sur ses colonnes, et le dernier complété de cases vides pour
 * que la zone garde au moins sa largeur visible (sinon une zone groupée peu remplie rétrécissait la Barre).
 * @param {number[]} counts  Cases de chaque groupe (objets montrés, case libre comprise).
 * @returns {number[]}
 */
export function groupCellCounts(counts, cols, rows) {
  const r = Math.max(1, Number(rows) || 1);
  const out = counts.map(n => Math.max(1, Number(n) || 0));
  if ( !out.length ) return out;
  const used = out.reduce((sum, n) => sum + Math.ceil(n / r), 0);
  const missing = Math.max(0, Math.max(1, Number(cols) || 1) - used);
  out[out.length - 1] = (Math.ceil(out.at(-1) / r) + missing) * r;
  return out;
}

/** Toutes les références présentes dans la vue par défaut. */
export function placedRefs(layout) {
  return new Set(CONTAINERS.flatMap(c => layout.cells[c]).filter(Boolean));
}

/** Pose une référence à une place (écrase ce qui s'y trouvait). */
export function place(layout, container, index, ref) {
  const out = clone(layout);
  const list = out.cells[container] ??= [];
  while ( list.length <= index ) list.push(null);
  list[index] = ref;
  return out;
}

/** Persists the order of an automatically selected zone without changing its live membership. */
export function setZoneOrder(layout, key, refs) {
  if ( !/^[A-Za-z0-9_-]{1,48}$/.test(key) || !Array.isArray(refs) ) return layout;
  const order = [...new Set(refs.filter(ref => typeof ref === "string"))];
  if ( JSON.stringify(layout.zoneOrder?.[key] ?? []) === JSON.stringify(order) ) return layout;
  const out = clone(layout);
  out.zoneOrder ??= {};
  out.zoneOrder[key] = order;
  return out;
}

export function remove(layout, container, index) {
  const out = clone(layout);
  if ( out.cells[container]?.[index] !== undefined ) out.cells[container][index] = null;
  return out;
}

/** Déplace une case vers une autre ; si la destination est occupée, les deux s'échangent. */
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
 * Remplissage automatique (SPEC §5.6) : chaque entrée jamais placée va dans la première place libre de
 * son conteneur, sans jamais déplacer ce que le joueur a posé. Une entrée placée est retenue (`known`) :
 * retirée à la main, elle ne revient pas.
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
    if ( index < 0 ) continue;                    // plein : on réessaiera quand il y aura de la place
    out = place(out, container, index, ref);
    out.known.push(ref);
    known.add(ref);
    placed.add(ref);
    changed = true;
  }
  return { layout: out, changed };
}

/**
 * Oublie les références qui n'existent plus (objet supprimé, activité retirée).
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
  for ( const [key, refs] of Object.entries(out.zoneOrder ?? {}) ) {
    const kept = refs.filter(ref => valid.has(ref));
    if ( kept.length !== refs.length ) { out.zoneOrder[key] = kept; changed = true; }
  }
  // 0.19.0 : une arme qui quitte la fiche (lâchée, lancée, posée) laisse sa place — retenue (`weapons.lost`) pour l'y remettre
  // quand elle revient (restoreLost). Les plus anciennes s'oublient au-delà de LOST_MAX.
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

/** Le nombre de places d'armes retenues au plus (`weapons.lost`). */
export const LOST_MAX = 12;

/**
 * 0.19.0 : les armes revenues sur la fiche reprennent la place qu'elles avaient quittée, si elle est libre et qu'elles ne sont pas
 * déjà dans un jeu ; l'entrée retenue s'efface dès que l'arme est retrouvée. Retrouvée : sa référence est de nouveau valide, ou
 * `matchOf(entrée)` rend la référence de l'objet revenu sous un autre identifiant (Darsh Loot recrée l'objet au sol puis au
 * ramassage — reconnu par son nom, son type et sa source : adapter/weapon-return.mjs).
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
 * that one ends.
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
  out.weapons.temp = (out.weapons.temp ?? []).filter(e => e.ref !== ref)
    .map(e => ({ ...e, hands: e.hands.map(h => (h === ref ? null : h)) }));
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

/** Les armes du jeu en main (références). */
export const activeWeaponRefs = layout => heldHands(layout).filter(Boolean);

/**
 * Passage à la version 2 : retire des conteneurs remplis automatiquement (vue par défaut, onglets Commun, Classe,
 * Objets) les références données — Personnalisé et l'onglet Passifs gardent tout. Elles restent connues : le
 * remplissage ne les remet pas.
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

/**
 * Libère la place des références masquées (`hideInBar`) dans les conteneurs remplis automatiquement, et les oublie :
 * la case ne reste pas vide, le remplissage la donne à la nouveauté suivante, et l'objet revient s'il est démasqué.
 * @param {Set<string>} refs
 * @returns {{layout: object, changed: boolean}}
 */
export function releaseRefs(layout, refs) {
  if ( !refs.size ) return { layout, changed: false };
  const containers = [...CONTAINERS, ...["common", "class", "items"].map(tabContainer)];
  const held = containers.some(k => (layout.cells[k] ?? []).some(ref => ref && refs.has(ref)))
    || layout.known.some(ref => refs.has(ref))
    || Object.values(layout.tabKnown ?? {}).some(list => list.some(ref => refs.has(ref)));
  if ( !held ) return { layout, changed: false };
  const out = clone(layout);
  for ( const k of containers ) {
    if ( out.cells[k] ) out.cells[k] = out.cells[k].map(ref => (ref && refs.has(ref) ? null : ref));
  }
  out.known = out.known.filter(ref => !refs.has(ref));
  for ( const k of Object.keys(out.tabKnown ?? {}) ) out.tabKnown[k] = out.tabKnown[k].filter(ref => !refs.has(ref));
  return { layout: out, changed: true };
}

/** Tire la barre rouge entre deux conteneurs voisins : l'un gagne ce que l'autre perd (1 colonne au moins). */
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

/** Un emplacement d'arme valide : jeu entier de 0 à MAX_WEAPON_SETS - 1, main 0 ou 1. */
export const isWeaponSlot = (set, hand) => Number.isInteger(set) && (set >= 0) && (set < MAX_WEAPON_SETS) && [0, 1].includes(hand);

/** §52 : une copie de la disposition avec au moins `count` jeux d'armes (MAX_WEAPON_SETS au plus). */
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
 * §52 : le jeu d'armes voisin dans la rotation de ce client (`count` jeux montrés), en boucle. Un jeu actif au-delà (choisi sur un
 * client qui en montre plus) compte comme le dernier.
 */
export function cycleWeaponSet(active, delta, count) {
  const n = Math.max(1, count);
  const a = Math.min(Math.max(active, 0), n - 1);
  return (((a + delta) % n) + n) % n;
}

/**
 * §52 : la colonne des petits jeux sous les grands emplacements (demande de l'utilisateur, 2026-10-24) — le jeu suivant au-dessus, le
 * jeu actif au milieu, le précédent en dessous ; avec deux jeux, l'autre au-dessus et rien en dessous.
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
 * §52 : poser une arme dans un jeu, comme le demande l'utilisateur (2026-10-24) — la main principale (à gauche) d'abord : lâchée
 * sur la main secondaire alors que la principale est vide, elle va à gauche ; une arme à deux mains prend la main principale et
 * vide la secondaire ; la main secondaire derrière une arme à deux mains est refusée (`hand: null`, disposition inchangée).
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
 * Premier remplissage des jeux d'armes : armes équipées dans le jeu 1, première arme à distance restante
 * dans le jeu 2 (SPEC §5.7). Ne fait rien si un jeu est déjà rempli.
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
 * Clé stable d'une forme (Forme sauvage, métamorphose) : l'empreinte des objets que la forme apporte, absents
 * de l'acteur d'origine. dnd5e recopie les objets de la créature source avec leurs ids (documents/actor/actor.mjs,
 * `transformInto` : `items: sourceData.items`) : la même forme redonne la même clé, transformation après
 * transformation, alors que l'acteur transformé, lui, est recréé à chaque fois.
 * @param {string[]} shapedIds     Ids des objets de l'acteur transformé (hors objets posés à chaque fois).
 * @param {string[]} originalIds   Ids des objets de l'acteur d'origine.
 * @returns {string|null}          null si la forme n'apporte aucun objet.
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
