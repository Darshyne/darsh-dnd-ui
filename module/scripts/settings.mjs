/**
 * Réglages du socle. Les réglages propres à la Barre, au Groupe et à la Frise arrivent avec eux
 * (SPEC §9).
 */
import { MODULE_ID, SCALE_KEYS } from "./shared.mjs";
import { POLICIES } from "./core/health.mjs";
import { GM_SELECT_MODES } from "./core/select.mjs";
import { PATH_STYLES } from "./core/path-style.mjs";
import { DEAD_MODES } from "./core/dead-mode.mjs";
import { Portrait } from "./apps/portrait.mjs";

const refreshAll = () => Portrait.refreshFor(null, { flash: false });

/**
 * @param {Function} rescale   Recalculer l'échelle (`{ auto }` : la valeur qui vient de changer).
 * @param {Function} refade    Recalculer l'opacité hors survol (%).
 */
export function registerSettings(rescale, refade) {
  // §54 : la fenêtre de jet à la BG3 quand le MJ demande un jet (runtime/roll-window.mjs) ; coupée, celle de dnd5e.
  game.settings.register(MODULE_ID, "rollWindow", {
    name: "DDU.Settings.rollWindow.Name", hint: "DDU.Settings.rollWindow.Hint", scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "portraitImage", {
    name: "DDU.Settings.PortraitImage.Name",
    hint: "DDU.Settings.PortraitImage.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: {
      actor: "DDU.Settings.PortraitImage.Actor",
      token: "DDU.Settings.PortraitImage.Token"
    },
    default: "actor",
    onChange: refreshAll
  });

  // Ancien réglage unique, remplacé par un réglage par composant (0.14.0) ; gardé caché pour reprendre sa valeur
  // (runtime/display.mjs, `migrateScale`).
  game.settings.register(MODULE_ID, "scale", {
    scope: "client", config: false, type: Number, default: 100
  });
  for ( const key of SCALE_KEYS ) {
    game.settings.register(MODULE_ID, key, {
      name: `DDU.Settings.${key}.Name`,
      hint: `DDU.Settings.${key}.Hint`,
      scope: "client",
      config: true,
      type: Number,
      range: { min: 50, max: 150, step: 5 },
      default: 100,
      onChange: () => rescale()
    });
  }

  game.settings.register(MODULE_ID, "scaleAuto", {
    name: "DDU.Settings.ScaleAuto.Name",
    hint: "DDU.Settings.ScaleAuto.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: auto => rescale({ auto })
  });

  game.settings.register(MODULE_ID, "fadeOpacity", {
    name: "DDU.Settings.FadeOpacity.Name",
    hint: "DDU.Settings.FadeOpacity.Hint",
    scope: "client",
    config: true,
    type: Number,
    range: { min: 10, max: 100, step: 5 },
    default: 50,
    onChange: refade
  });

  game.settings.register(MODULE_ID, "enemyHealth", {
    name: "DDU.Settings.EnemyHealth.Name",
    hint: "DDU.Settings.EnemyHealth.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: Object.fromEntries(POLICIES.map(p => [p, `DDU.Settings.EnemyHealth.${p}`])),
    default: "tiers",
    onChange: refreshAll
  });
}

/** Réglages de la Frise (SPEC §7, §9). `redraw` : redessiner la Frise. */
export function registerFriezeSettings(redraw) {
  const client = (key, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DDU.Settings.${key}.Name`, hint: `DDU.Settings.${key}.Hint`,
    scope: "client", config: true, type: Boolean, default: def, onChange: redraw, ...extra
  });
  const world = (key, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DDU.Settings.${key}.Name`, hint: `DDU.Settings.${key}.Hint`,
    scope: "world", config: true, type: Boolean, default: def, onChange: redraw, ...extra
  });
  client("frieze", true);
  client("friezeRound", true);
  client("friezeInitiativeText", true);
  client("friezeAutoSelect", false, { onChange: undefined });
  // §48 : le MJ choisit à part — aucun, PNJ seulement, tous (réglage de monde : la fenêtre ne le montre qu'au MJ).
  world("friezeAutoSelectGM", "none", { type: String, onChange: undefined,
    choices: Object.fromEntries(GM_SELECT_MODES.map(m => [m, `DDU.Settings.friezeAutoSelectGM.${m}`])) });
  world("friezePrepToPlayers", true);
  world("friezeEnemyInitiative", true);
  // Initiative deaths: none, removed from combat (Core `api.combat.removeDead`), or hidden and their turns skipped. The PC
  // party is never affected. `friezeHideDefeated` (0.39 checkbox) remains hidden for restoring its value (runtime/frieze.mjs).
  world("friezeDeadMode", "off", { type: String,
    choices: Object.fromEntries(DEAD_MODES.map(m => [m, `DDU.Settings.friezeDeadMode.${m}`])) });
  game.settings.register(MODULE_ID, "friezeHideDefeated", { scope: "world", config: false, type: Boolean, default: false });
  world("friezeFactionColors", true);
}

/**
 * Réglages du Groupe (SPEC §6, §9).
 * @param {Function} redraw     Redessiner le Groupe.
 * @param {Function} reattach   Le déplacer (changement de côté).
 */
export function registerPartySettings(redraw, reattach) {
  const reg = (key, scope, type, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DDU.Settings.${key}.Name`, hint: `DDU.Settings.${key}.Hint`,
    scope, config: true, type, default: def, onChange: redraw, ...extra
  });
  reg("party", "client", Boolean, true);
  reg("partyPosition", "client", String, "left", {
    choices: {
      left: "DDU.Settings.partyPosition.left",
      right: "DDU.Settings.partyPosition.right",
      hidden: "DDU.Settings.partyPosition.hidden"
    },
    onChange: reattach
  });
  reg("partyPlacement", "client", String, "auto", {
    choices: {
      auto: "DDU.Settings.partyPlacement.auto",
      edge: "DDU.Settings.partyPlacement.edge",
      beside: "DDU.Settings.partyPlacement.beside"
    },
    onChange: reattach
  });
  reg("partyHideInCombat", "client", Boolean, false);
  reg("partyMembers", "world", String, "owned", {
    choices: { owned: "DDU.Settings.partyMembers.owned", assigned: "DDU.Settings.partyMembers.assigned",
      primary: "DDU.Settings.partyMembers.primary" }
  });
  reg("partyConnectedOnly", "world", Boolean, false);
  reg("partyCompanions", "world", Boolean, true);
  reg("partyHealthExact", "world", Boolean, true);
  // Replié par le bouton en tête du Groupe (0.16.1).
  game.settings.register(MODULE_ID, "partyCollapsed", {
    scope: "client", config: false, type: Boolean, default: false, onChange: redraw
  });
  game.settings.register(MODULE_ID, "partyOrder", {
    scope: "world", config: false, type: Array, default: [], onChange: redraw
  });
}

/**
 * Réglages du plateau (SPEC §10, 0.15.0) : tracé du chemin, déplacement et caméra.
 * @param {Function} rulers   Redessiner les règles affichées.
 */
export function registerCanvasSettings(rulers) {
  const reg = (key, scope, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DDU.Settings.${key}.Name`, hint: `DDU.Settings.${key}.Hint`,
    scope, config: true, type: Boolean, default: def, ...extra
  });
  // §49 : aplats / pastilles fondues / petits ronds — une case à cocher avant la 0.27.0 (relue par `pathStyleOf`).
  reg("softPath", "client", "soft", { onChange: rulers, type: String,
    choices: Object.fromEntries(PATH_STYLES.map(k => [k, `DDU.Settings.softPath.${k}`])) });
  reg("rulerOutOfCombat", "client", false, { onChange: rulers });
  reg("smoothMovement", "world", true);
  reg("cameraFollow", "client", true);
}

/**
 * Réglages de la Barre (SPEC §5, §9).
 * @param {Function} redraw   Redessiner la Barre.
 * @param {Function} hotbar   Appliquer « replier la barre de macros ».
 * @param {Function} [picker] Apply the level drawer (register with the Core).
 * @param {Function} [damagePicker] Apply the damage-type drawer (register with the Core).
 * @param {Function} [damageColors]  Reapply damage colors.
 */
export function registerBarSettings(redraw, hotbar, picker, damagePicker, damageColors) {
  const reg = (key, scope, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DDU.Settings.${key}.Name`, hint: `DDU.Settings.${key}.Hint`,
    scope, config: true, type: Boolean, default: def, onChange: redraw, ...extra
  });
  reg("bar", "client", true);
  reg("barHideHotbar", "client", true, { onChange: hotbar });
  reg("barGMHotbar", "world", false, { onChange: hotbar });
  reg("barFullTooltips", "client", false);
  // Issue #24: class tabs omit unprepared spells (a ritual-castable spell remains).
  reg("barHideUnprepared", "client", false);
  // BG3-style level drawer for every upcastable spell everywhere (Bar, sheet, HUD); disabled: dnd5e dialog.
  reg("upcastPicker", "client", true, { onChange: () => { redraw(); picker?.(); } });
  // Damage-type drawer (Chromatic Orb, Dragon Breath…) instead of the Core dialog; disabled: Core dialog.
  reg("damageTypePicker", "client", true, { onChange: () => damagePicker?.() });
  // Damage-type colors for the table (“Damage Colors” tool): only values that differ from the palette.
  game.settings.register(MODULE_ID, "damageColors", {
    scope: "world", config: false, type: Object, default: {}, onChange: () => damageColors?.()
  });
  reg("barLockPlayers", "world", false);
  // §62 (issue #9) : l'onglet choisi est retenu par personnage sur ce client (mémoire dans `barTabs`, caché).
  reg("barRememberTab", "client", true);
  game.settings.register(MODULE_ID, "barTabs", { scope: "client", config: false, type: Object, default: {} });
  // §52 : jeux d'armes en rotation sur ce client (flèches et raccourcis), de 2 à 6.
  game.settings.register(MODULE_ID, "weaponSets", {
    name: "DDU.Settings.weaponSets.Name", hint: "DDU.Settings.weaponSets.Hint",
    scope: "client", config: true, type: Number, range: { min: 2, max: 6, step: 1 }, default: 2, onChange: redraw
  });
  // §51 : repliée par sa languette (ou le raccourci) — seul l'onglet reste. Réglage client, comme `partyCollapsed`.
  game.settings.register(MODULE_ID, "barCollapsed", {
    scope: "client", config: false, type: Boolean, default: false, onChange: redraw
  });
}
