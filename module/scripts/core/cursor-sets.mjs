/**
 * The built-in sets of situational cursors, pure. The set in force lies under the icon pack (core/icon-packs.mjs): a cursor the pack
 * customises wins, kind by kind. Images of 40 × 40 px; `x`, `y`: the hotspot, the pixel that aims.
 */
const at = (set, file, x, y) => Object.freeze({ image: `modules/darsh-dnd-ui/assets/cursors/${set}/${file}.png`, x, y });

/** Set id → its cursors, by the Core's kinds. `alpha` holds none: the Core's own images show. */
export const CURSOR_SETS = Object.freeze({
  gold: Object.freeze({
    move: at("gold", "move", 1, 1), stairs: at("gold", "stairs", 20, 18), melee: at("gold", "melee", 1, 0), ranged: at("gold", "ranged", 2, 1),
    spell: at("gold", "spell", 9, 10), outOfRange: at("gold", "out-of-range", 1, 0), invalid: at("gold", "invalid", 20, 20)
  }),
  bone: Object.freeze({
    move: at("bone", "move", 1, 1), stairs: at("bone", "stairs", 20, 18), melee: at("bone", "melee", 1, 0), ranged: at("bone", "ranged", 1, 0),
    spell: at("bone", "spell", 9, 10), outOfRange: at("bone", "out-of-range", 1, 0), invalid: at("bone", "invalid", 20, 20)
  }),
  alpha: Object.freeze({})
});

export const DEFAULT_CURSOR_SET = "gold";

/** A stored choice as every reader sees it: a known set's id, else "" (nothing chosen). */
export function cleanSet(id) {
  return (typeof id === "string") && Object.hasOwn(CURSOR_SETS, id) ? id : "";
}

/** The set in force on this client: the one chosen in this browser, else the table's, else the default. */
export function setInForce(mine, table) {
  return cleanSet(mine) || cleanSet(table) || DEFAULT_CURSOR_SET;
}

/** The cursors to show: the set's, each kind replaced by the pack's when it has one. */
export function cursorsOver(set, pack) {
  return { ...CURSOR_SETS[cleanSet(set) || DEFAULT_CURSOR_SET], ...pack?.cursors };
}
