/**
 * DAS Loot & Trade (`darsh-loot`), s'il est actif : seulement son API publique (`game.modules.get("darsh-loot").api`).
 * Issue Core#327 : « Fouiller les environs » en action à part de la Barre, quand le MJ n'a pas fusionné cette fouille avec la
 * « Chercher » du moteur.
 */
export const LOOT_ID = "darsh-loot";

/** Hook de Loot & Trade quand le MJ change la fusion de Chercher et de la fouille. */
export const LOOT_SEARCH_MODE_HOOK = `${LOOT_ID}.searchMode`;

function lootApi() {
  const loot = game.modules.get(LOOT_ID);
  return loot?.active ? loot.api ?? null : null;
}

/** La Barre propose-t-elle « Fouiller les environs » à part (Loot & Trade actif, mode « separate ») ? */
export function separateSearchAvailable() {
  const api = lootApi();
  if ( typeof api?.search !== "function" ) return false;
  try { return api.searchMode?.() === "separate"; }
  catch { return false; }
}

/** Lance « Fouiller les environs » pour ce token (Loot & Trade demande Perception ou Investigation). */
export function searchSurroundings(token) {
  const fn = lootApi()?.search;
  return (token && (typeof fn === "function")) ? fn(token) : null;
}
