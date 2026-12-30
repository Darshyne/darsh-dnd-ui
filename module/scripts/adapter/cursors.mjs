/**
 * The board's replaceable cursors: the Core's situational ones, then those of DAS · Loot & Trade when it is active and publishes them
 * (`api.cursorKinds()`, same shape). The only file that reads that module; without it, or with an older one, the Core's alone.
 */
import { cursorKindsOf } from "./engine.mjs";

/** @returns {Array<{kind: string, variable: string, image: string}>} */
export function boardCursorKinds() {
  const loot = globalThis.game?.modules?.get("darsh-loot");
  const list = loot?.active ? loot.api?.cursorKinds?.() : null;
  return [...cursorKindsOf(), ...(Array.isArray(list) ? list : [])];
}
