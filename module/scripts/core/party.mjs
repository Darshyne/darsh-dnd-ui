/**
 * Order of the Party, pure (tested by Vitest). The order chosen by the GM is a list of ids; members
 * absent from the list come after, by name; the character of the watching player comes first.
 */

/**
 * @param {{id: string, name: string}[]} members
 * @param {string[]} saved          Saved order (ids).
 * @param {string|null} firstId     Member to put first (the player's character), or null.
 * @returns {{id: string, name: string}[]}
 */
export function orderMembers(members, saved = [], firstId = null) {
  const rank = new Map(saved.map((id, i) => [id, i]));
  const sorted = [...members].sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : Infinity;
    const rb = rank.has(b.id) ? rank.get(b.id) : Infinity;
    if ( ra !== rb ) return ra - rb;
    return a.name.localeCompare(b.name);
  });
  if ( !firstId ) return sorted;
  const i = sorted.findIndex(m => m.id === firstId);
  if ( i > 0 ) sorted.unshift(...sorted.splice(i, 1));
  return sorted;
}

/**
 * The saved order followed by a fallback order (issue #25: the dnd5e Primary Party), without repeating an id: `orderMembers`
 * keeps the last rank of a repeated id, so a member listed in both would lose the place the GM gave it.
 * @param {string[]} saved
 * @param {string[]} fallback
 * @returns {string[]}
 */
export function mergeOrder(saved = [], fallback = []) {
  const seen = new Set(saved);
  return [...saved, ...fallback.filter(id => !seen.has(id))];
}

/**
 * New order saved after moving a member.
 * @param {string[]} visible   Displayed order (ids), as the GM sees it.
 * @param {string} id          Moved member.
 * @param {number} toIndex     Its wanted place in the list without it.
 * @returns {string[]}
 */
export function moveMember(visible, id, toIndex) {
  const list = visible.filter(x => x !== id);
  if ( list.length === visible.length ) return [...visible];
  list.splice(Math.max(0, Math.min(toIndex, list.length)), 0, id);
  return list;
}

/**
 * Effect icons to show next to a portrait: concentration first, then the others;
 * beyond `max`, the rest is counted.
 * @param {{id: string, concentration?: boolean}[]} effects
 * @returns {{shown: object[], rest: object[], more: number}}
 */
export function effectColumn(effects, max = 3) {
  const sorted = [...effects].sort((a, b) => Number(!!b.concentration) - Number(!!a.concentration));
  const rest = sorted.slice(max);
  return { shown: sorted.slice(0, max), rest, more: rest.length };
}

/**
 * The entries of the column (each character followed by its companions) grouped by character, for the « beside » placement (PR #36).
 * @template {{companion?: boolean}} T
 * @param {T[]} entries
 * @returns {{member: T, companions: T[]}[]}
 */
export function companionRows(entries) {
  const rows = [];
  for ( const entry of entries ) {
    if ( entry.companion && rows.length ) rows.at(-1).companions.push(entry);
    else rows.push({ member: entry, companions: [] });
  }
  return rows;
}
