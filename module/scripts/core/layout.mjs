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

export const MIN_ROWS = 1;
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
    weapons: { sets: [[null, null], [null, null]], active: 0, lost: [], summoned: [], temp: [] }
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
    // §75: the temporary weapon sets of spell weapons — `{ ref, set, from }`: the set made for `ref`, and the set it was made from.
    temp: (Array.isArray(raw?.temp) ? raw.temp : [])
      .filter(e => e && (typeof e.ref === "string") && Number.isInteger(e.set) && (e.set >= 0) && (e.set < count)
        && Number.isInteger(e.from) && (e.from >= 0) && (e.from < count) && (e.from !== e.set))
      .map(e => ({ ref: e.ref, set: e.set, from: e.from }))
  };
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
    weapons: normalizeWeapons(raw.weapons),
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

/** Colonnes d'un conteneur (Personnalisé et les onglets prennent toute la largeur). */
export function columnsOf(layout, container) {
  if ( container === "custom" || isTabContainer(container) ) return totalColumns(layout);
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
  // 0.19.0 : une arme qui quitte la fiche (lâchée, lancée, posée) laisse sa place — retenue (`weapons.lost`) pour l'y remettre
  // quand elle revient (restoreLost). Les plus anciennes s'oublient au-delà de LOST_MAX.
  out.weapons.lost ??= [];
  out.weapons.sets.forEach((set, s) => {
    for ( let h = 0; h < 2; h++ ) {
      if ( !set[h] || valid.has(set[h]) ) continue;
      out.weapons.lost = [...out.weapons.lost.filter(l => l.ref !== set[h]), { ref: set[h], set: s, hand: h }].slice(-LOST_MAX);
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
 * @returns {{layout: object, changed: boolean, restored: Array<{ref: string, from: string, set: number, hand: number}>}}
 */
export function restoreLost(layout, valid, matchOf=null) {
  const lost = layout.weapons.lost ?? [];
  const found = new Map();
  for ( const l of lost ) {
    const ref = valid.has(l.ref) ? l.ref : (matchOf?.(l) ?? null);
    if ( ref && ![...found.values()].includes(ref) ) found.set(l, ref);
  }
  if ( !found.size ) return { layout, changed: false, restored: [] };
  const out = clone(layout);
  const restored = [];
  for ( const [l, ref] of found ) {
    const placed = out.weapons.sets.some(set => set.includes(ref));
    if ( !placed && !out.weapons.sets[l.set][l.hand] ) {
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
 * §75 (user's request, 2026-11-29): a spell weapon appears in a **temporary weapon set**, made from the set in hand — the blade in its
 * hand, the other hand unchanged — and that set is put in hand. The original set is not touched: when the spell ends
 * (`releaseSpellWeapon`), the temporary set goes and, if it was still in hand, the original set comes back in hand as it was. A ref
 * already in a weapon set is left where it is. With no room for one more set (MAX_WEAPON_SETS), the blade replaces the object in the
 * set in hand, which is noted (`weapons.summoned`) and comes back at the end (the §70 way).
 * @param {string|null} [setAside]  The ref of the object put away for it (`Item.<id>`), or null.
 * @param {(ref: string) => boolean} twoHanded
 * @returns {{layout: object, changed: boolean, slot: {set: number, hand: number, previous: string|null, temporary: boolean}|null}}
 */
export function holdSpellWeapon(layout, ref, twoHanded=() => false, setAside=null) {
  if ( !ref || layout.weapons.sets.some(set => set.includes(ref)) ) return { layout, changed: false, slot: null };
  const from = layout.weapons.active;
  const base = layout.weapons.sets[from] ?? [null, null];
  const hand = spellWeaponHand(base, setAside, twoHanded);
  const previous = base[hand] ?? null;
  const out = clone(layout);
  if ( out.weapons.sets.length < MAX_WEAPON_SETS ) {
    const set = out.weapons.sets.length;
    const made = [...base];
    made[hand] = ref;
    out.weapons.sets.push(made);
    out.weapons.temp = [...(out.weapons.temp ?? []).filter(e => e.ref !== ref), { ref, set, from }];
    out.weapons.active = set;
    return { layout: out, changed: true, slot: { set, hand, previous, temporary: true } };
  }
  out.weapons.sets[from][hand] = ref;
  out.weapons.summoned = [...(out.weapons.summoned ?? []).filter(e => e.ref !== ref), { ref, set: from, hand, previous }];
  return { layout: out, changed: true, slot: { set: from, hand, previous, temporary: false } };
}

/**
 * §75: removes the temporary set `index` — later set indices move down by one everywhere they are noted (temporary sets, lost
 * weapons, §70 notes, the set in hand). A temporary set made from this one is now made from this one's origin. In hand, the origin
 * comes back in hand. Mutates `out`.
 */
function dropTemporarySet(out, entry) {
  const { set: index, from } = entry;
  const shift = n => (n > index ? n - 1 : n);
  out.weapons.sets.splice(index, 1);
  while ( out.weapons.sets.length < 2 ) out.weapons.sets.push([null, null]);
  out.weapons.temp = (out.weapons.temp ?? []).filter(e => e !== entry)
    .map(e => ({ ...e, from: shift(e.from === index ? from : e.from), set: shift(e.set) }));
  out.weapons.lost = (out.weapons.lost ?? []).filter(l => l.set !== index).map(l => ({ ...l, set: shift(l.set) }));
  out.weapons.summoned = (out.weapons.summoned ?? []).filter(e => e.set !== index).map(e => ({ ...e, set: shift(e.set) }));
  out.weapons.active = (out.weapons.active === index) ? shift(from) : shift(out.weapons.active);
}

/** §75: the temporary weapon sets in a layout (indices) — the Bar marks them. */
export const temporarySets = layout => (layout.weapons.temp ?? []).map(e => e.set);

/**
 * §70: the spell weapon goes (the spell ended). §75: its temporary weapon set goes, and the set it was made from comes back in hand
 * when the temporary one was in hand (the player switched to another set meanwhile: that set stays in hand). It leaves every weapon slot and every cell of the Bar — wherever it is, placed by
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
  const temp = (layout.weapons.temp ?? []).filter(e => e.ref === ref);
  if ( !ref || (!entries.length && !inSlot && !inCells && !handedOver && !temp.length) ) return { layout, changed: false, restored: [] };
  const out = clone(layout);
  // §75: its temporary set goes; the original set comes back in hand if the temporary one was in hand.
  for ( const e of [...(out.weapons.temp ?? []).filter(t => t.ref === ref)].sort((x, y) => y.set - x.set) ) dropTemporarySet(out, e);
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
    if ( !back || !valid.has(back) || out.weapons.sets.some(set => set.includes(back)) || out.weapons.sets[e.set]?.[e.hand] ) continue;
    out.weapons.sets[e.set][e.hand] = back;
    restored.push(back);
  }
  out.weapons.summoned = others;
  return { layout: out, changed: true, restored };
}

/** §70: the spell weapons placed by `holdSpellWeapon` and not yet taken back (refs) — §75: in a temporary set or in place. */
export const summonedRefs = layout => [...new Set([...(layout.weapons.summoned ?? []), ...(layout.weapons.temp ?? [])].map(e => e.ref))];

/** Les armes du jeu en main (références). */
export const activeWeaponRefs = layout => (layout.weapons.sets[layout.weapons.active] ?? []).filter(Boolean);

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

/** Jeux d'armes : N jeux × (main principale, main secondaire). */
export function setWeapon(layout, set, hand, ref) {
  // 0.32.1 : un jeu ou une main hors bornes (NaN : un bouton sans `data-set`) laisse la disposition inchangée.
  if ( !isWeaponSlot(set, hand) ) return layout;
  const out = withWeaponSets(layout, set + 1);
  // Une même arme n'est que dans une main d'un jeu à la fois.
  for ( const s of out.weapons.sets ) for ( let h = 0; h < 2; h++ ) if ( ref && s[h] === ref ) s[h] = null;
  out.weapons.sets[set][hand] = ref;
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
 * @param {(ref: string) => boolean} twoHanded
 * @returns {{layout: object, hand: 0|1|null}}
 */
export function placeWeapon(layout, set, hand, ref, twoHanded=() => false) {
  if ( !isWeaponSlot(set, hand) ) return { layout, hand: null };
  const current = layout.weapons.sets[set] ?? [null, null];
  const main = (current[0] === ref) ? null : current[0];
  let h = hand;
  if ( twoHanded(ref) || !main ) h = 0;
  else if ( (h === 1) && twoHanded(main) ) return { layout, hand: null };
  const out = setWeapon(layout, set, h, ref);
  if ( (h === 0) && twoHanded(ref) ) out.weapons.sets[set][1] = null;
  return { layout: out, hand: h };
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
