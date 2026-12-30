/**
 * The built-in sets of basic-action icons, pure. As the cursor sets (core/cursor-sets.mjs), the set in force lies under the icon pack:
 * an icon the pack customises wins, action by action. Images of 128 × 128 px, cream on a transparent ground.
 */
import { PACK_ACTIONS } from "./icon-pack.mjs";

const images = set => Object.freeze(Object.fromEntries(PACK_ACTIONS.map(key => [key, `modules/darsh-dnd-ui/assets/actions/${set}/${key}.png`])));

/** Set id → its icons, by `basicAction` key. `core` holds none: the Core's own icons show. */
export const ICON_SETS = Object.freeze({ core: Object.freeze({}), pen: images("pen") });

export const DEFAULT_ICON_SET = "core";

/** A stored choice as every reader sees it: a known set's id, else "" (nothing chosen). */
export function cleanIconSet(id) {
  return (typeof id === "string") && Object.hasOwn(ICON_SETS, id) ? id : "";
}

/** The set in force on this client: the one chosen in this browser, else the table's, else the default. */
export function iconSetInForce(mine, table) {
  return cleanIconSet(mine) || cleanIconSet(table) || DEFAULT_ICON_SET;
}
