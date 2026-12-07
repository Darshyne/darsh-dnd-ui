/**
 * Règles d'affichage des cases de la Barre, pures (testées par Vitest) : filtres, emplacements pour la
 * surcharge, raisons d'une case grisée qui tiennent à la case elle-même. Aucune règle de jeu n'est décidée ici :
 * le tour, le budget et les états sont jugés par le moteur (adapter/engine.mjs `issuesOf`), et une case grisée
 * reste cliquable (SPEC §5.5).
 */

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

export function roman(n) {
  return ROMAN[n] ?? String(n);
}

/**
 * Counter of a cell: its uses, or the quantity of an item with a single use per unit (10 flasks of oil with 1 use each used to
 * show "1/1"). A quantity of 1 keeps showing the uses.
 * @param {{uses?: {value: number, max: number}|null, quantity?: number|null}} cell
 * @returns {string|null}
 */
export function countBadge(cell) {
  const { uses, quantity } = cell;
  const counted = (quantity !== null) && (quantity !== undefined);
  if ( uses && (!counted || (uses.max > 1) || (quantity === 1)) ) return `${uses.value}/${uses.max}`;
  if ( counted && (quantity !== 1) ) return String(quantity);
  return null;
}

/**
 * La case passe-t-elle le filtre choisi ?
 * @param {{cost?: string, spellLevel?: number|null}} cell
 * @param {null|"action"|"bonus"|"reaction"|"cantrip"|{level: number}} filter
 *   Un niveau montre les sorts de ce niveau et en dessous (BG3), sorts mineurs compris.
 */
export function matchesFilter(cell, filter) {
  if ( !filter ) return true;
  if ( typeof filter === "object" ) {
    return Number.isInteger(cell.spellLevel) && cell.spellLevel <= filter.level;
  }
  if ( filter === "cantrip" ) return cell.spellLevel === 0;
  return cell.cost === filter;
}

/**
 * Emplacements utilisables pour lancer un sort de ce niveau (surcharge comprise), du plus bas au plus haut.
 * @param {{key: string, level: number, value: number, max: number}[]} slots
 */
export function upcastOptions(slots, level) {
  return slots.filter(s => s.level >= level && s.value > 0 && s.max > 0)
    .sort((a, b) => (a.level - b.level) || (a.key === "pact" ? 1 : -1));
}

/**
 * L'activité qui LANCE un sort à emplacements, quand le niveau est déjà choisi et qu'il faut la désigner sans la question de
 * dnd5e. Celle qui dépense l'emplacement et a un temps d'incantation ; à défaut, la première qui le dépense. Une suite du sort
 * (des dégâts de plus à chaque attaque qui touche) n'a pas de temps d'incantation : si la donnée lui laisse « dépense un
 * emplacement » (la valeur par défaut de dnd5e), elle n'est pas prise pour l'incantation (issue #11). Même critère que le moteur
 * (son SPEC §42.1).
 * @param {{id: string, slot: boolean, timed: boolean}[]} activities  Dans l'ordre de l'objet. `slot` : elle dépense l'emplacement ;
 *   `timed` : elle a un temps d'incantation (action, action Bonus, réaction, minute…).
 * @returns {string|null}  Son identifiant, ou null : aucune ne dépense d'emplacement.
 */
export function castActivity(activities=[]) {
  const slotted = activities.filter(a => a.slot);
  return (slotted.find(a => a.timed) ?? slotted[0])?.id ?? null;
}

/**
 * Issue #24: “Hide Unprepared Spells” setting — a cell in a generated tab (`tab_*`) containing an unprepared spell is hidden.
 * A ritual-castable spell is not “unprepared” (adapter/items.mjs, `ritualCast`): it remains. Default and Custom views
 * keep what the player put there.
 * @param {{unprepared?: boolean}|null} view
 * @param {string} container
 * @param {boolean} on
 */
export function hidesUnprepared(view, container, on) {
  return !!on && !!view?.unprepared && String(container ?? "").startsWith("tab_");
}

/**
 * Raisons propres à la case pour lesquelles elle est grisée (clés de traduction DDU.Reason.*). Celles du tour (pas
 * son tour, action dépensée, Neutralisé…) viennent du moteur, déjà traduites.
 * @param {object} c
 * @param {{value: number, max: number}|null} [c.uses]
 * @param {number|null} [c.quantity]
 * @param {number|null} [c.spellLevel]
 * @param {boolean} [c.needsSlot]
 * @param {boolean} [c.unprepared]
 * @param {object[]} [c.slots]           Emplacements de l'acteur.
 * @returns {string[]}
 */
export function reasonsFor(c) {
  const out = [];
  if ( c.uses && c.uses.max > 0 && c.uses.value <= 0 ) out.push("NoUses");
  if ( (c.quantity !== null) && (c.quantity !== undefined) && (c.quantity <= 0) ) out.push("NoQuantity");
  if ( c.unprepared ) out.push("Unprepared");
  if ( c.needsSlot && (c.spellLevel > 0) && !upcastOptions(c.slots ?? [], c.spellLevel).length ) out.push("NoSlot");
  return out;
}
