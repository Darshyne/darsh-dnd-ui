/**
 * DAS Loot & Trade (`darsh-loot`), s'il est actif : seulement son API publique (`game.modules.get("darsh-loot").api`).
 * Issue Core#327 : Loot & Trade donne à chaque personnage l'action « Fouiller les environs » (un item, `flags.darsh-loot.searchAction`)
 * quand le MJ ne l'a pas fusionnée avec la « Chercher » du moteur ; elle n'est proposée que hors combat, sauf si le MJ la permet en
 * combat (`api.searchAvailable()`). La Barre cache l'item quand l'action n'est pas proposée.
 */
export const LOOT_ID = "darsh-loot";

/** Hook de Loot & Trade quand le MJ change la fusion de Chercher et de la fouille, ou la fouille en combat. */
export const LOOT_SEARCH_MODE_HOOK = `${LOOT_ID}.searchMode`;

function lootApi() {
  const loot = game.modules.get(LOOT_ID);
  return loot?.active ? loot.api ?? null : null;
}

/** L'item « Fouiller les environs » de Loot & Trade (une action de base, rangée avec « Chercher ») ? */
export const isLootSearch = item => item?.flags?.[LOOT_ID]?.searchAction === true;

/** L'item « Fouiller les environs » de Loot & Trade est-il à cacher de la Barre (action non proposée maintenant) ? */
export function lootSearchHidden(item) {
  if ( !isLootSearch(item) ) return false;
  const available = lootApi()?.searchAvailable;
  if ( typeof available !== "function" ) return true;
  try { return available() !== true; }
  catch { return true; }
}
