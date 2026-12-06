/**
 * Le plan de la fenêtre de réglages de Combat UI (runtime/settings-window.mjs) : onglets, réglages rangés, outils. Pur.
 */

/** Les tailles de l'interface ; « Taille des cases » est grisée tant que la taille automatique des cases est cochée. */
const SIZE_KEYS = Object.freeze(["scaleBar", "barCellAuto", "barCellSize", "scaleFrieze", "scaleParty", "scaleAuto"]);
const LOOK_KEYS = Object.freeze(["portraitImage", "fadeOpacity", "enemyHealth", "rollWindow"]);

/** Réglages appliqués en direct dès qu'on bouge leur curseur ou leur case (runtime/settings-window.mjs). */
export const LIVE_KEYS = Object.freeze([...SIZE_KEYS]);

/** Le plan : chaque onglet, ses réglages (clés de ce module) et ses outils. */
export const TABS = Object.freeze([
  { id: "appearance", icon: "fa-solid fa-palette",
    keys: [...LOOK_KEYS.slice(0, 1), ...SIZE_KEYS, ...LOOK_KEYS.slice(1)],
    groups: [
      { id: "size", icon: "fa-solid fa-up-right-and-down-left-from-center", keys: SIZE_KEYS,
        sub: { barCellSize: { parent: "barCellAuto", off: [true] } } },
      { id: "look", icon: "fa-solid fa-eye", keys: LOOK_KEYS }
    ],
    tools: [{ id: "theme", icon: "fa-solid fa-palette", everyone: true }] },
  { id: "bar", icon: "fa-solid fa-table-cells", keys: ["bar", "barHideHotbar", "barGMHotbar", "barFullTooltips", "barLockPlayers", "barRememberTab", "weaponSets"],
    tools: [{ id: "barConfig", icon: "fa-solid fa-table-cells", everyone: true }] },
  { id: "frieze", icon: "fa-solid fa-list-ol",
    keys: ["frieze", "friezeRound", "friezeInitiativeText", "friezeAutoSelect", "friezeAutoSelectGM", "friezePrepToPlayers", "friezeEnemyInitiative", "friezeHideDefeated"] },
  { id: "party", icon: "fa-solid fa-users",
    keys: ["party", "partyPosition", "partyPlacement", "partyHideInCombat", "partyMembers", "partyConnectedOnly", "partyCompanions", "partyHealthExact"] },
  { id: "board", icon: "fa-solid fa-map", keys: ["softPath", "rulerOutOfCombat", "smoothMovement", "cameraFollow"] }
]);
