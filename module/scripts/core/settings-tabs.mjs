/**
 * Le plan de la fenêtre de réglages de Combat UI (runtime/settings-window.mjs) : onglets, réglages rangés, outils. Pur.
 */

/** Le plan : chaque onglet, ses réglages (clés de ce module) et ses outils. */
export const TABS = Object.freeze([
  { id: "appearance", icon: "fa-solid fa-palette",
    keys: ["portraitImage", "scaleBar", "scaleFrieze", "scaleParty", "scaleAuto", "fadeOpacity", "fadeBar", "fadeParty", "fadeFrieze", "enemyHealth", "rollWindow", "calendarsHideInCombat"],
    tools: [{ id: "theme", icon: "fa-solid fa-palette", everyone: true }, { id: "layout", icon: "fa-solid fa-up-down-left-right", everyone: true },
      { id: "iconPack", icon: "fa-solid fa-icons", everyone: true }] },   // #49 (B4): each user's own packs; the table's, the GM's only
  { id: "bar", icon: "fa-solid fa-table-cells", keys: ["bar", "barHideHotbar", "barGMHotbar", "barFullTooltips", "barLockPlayers", "barRememberTab", "weaponSets"] },
  { id: "frieze", icon: "fa-solid fa-list-ol",
    keys: ["frieze", "friezeRound", "friezeInitiativeText", "friezeAutoSelect", "friezeAutoSelectGM", "friezePrepToPlayers", "friezeEnemyInitiative", "friezeDeadMode", "friezeDeathSavesPublic", "friezeColors"] },
  { id: "party", icon: "fa-solid fa-users",
    keys: ["party", "partyPosition", "partyPlacement", "partyHideInCombat", "partyMembers", "partyConnectedOnly", "partyCompanions", "partyCompanionsPlace", "partyHealthExact"] },
  { id: "board", icon: "fa-solid fa-map", keys: ["softPath", "rulerOutOfCombat", "smoothMovement", "cameraFollow"] }
]);

/**
 * Defaults that depend on the engine's automation level (`registerWindow`'s `levelDefaults`, the engine's #423): setting key →
 * { level: default }. A setting nobody has set follows the level, a stored value is kept; the other levels keep the registered
 * default. Owner's go of 2026-12-13: the follow camera is on by default at the Cinematic level only.
 */
export const LEVEL_DEFAULTS = Object.freeze({
  cameraFollow: Object.freeze({ cinematic: true })
});
