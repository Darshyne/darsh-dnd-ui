/**
 * Réglages du socle. Les réglages propres à la Barre, au Groupe et à la Frise arrivent avec eux
 * (SPEC §9).
 */
import { MODULE_ID, SCALE_KEYS, followsTable, layoutWritten, replayLayout } from "./shared.mjs";
import { FADE_CHOICES, FADE_INHERIT } from "./core/scale.mjs";
import { applyPositions } from "./apps/layout-mode.mjs";
import { POLICIES } from "./core/health.mjs";
import { GM_SELECT_MODES } from "./core/select.mjs";
import { DEAD_MODES } from "./core/dead-mode.mjs";
import { PATH_STYLES } from "./core/path-style.mjs";
import { Portrait } from "./apps/portrait.mjs";

/** A6: a layout setting's reaction, first told to the table-layout follower logic (shared.mjs layoutWritten). */
const layout = (key, react) => value => { layoutWritten(key, value); return react?.(value); };

const refreshAll = () => Portrait.refreshFor(null, { flash: false });

/**
 * @param {Function} rescale   Recalculer l'échelle (`{ auto }` : la valeur qui vient de changer).
 * @param {Function} refade    Recalculer l'opacité hors survol (%).
 * @param {Function} recalendar Re-apply the calendars-in-combat classes (runtime/calendars.mjs).
 */
export function registerSettings(rescale, refade, recalendar) {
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
      onChange: layout(key, () => rescale())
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
  // Layout step A2: a resting opacity per component; "inherit" (default) follows fadeOpacity above (core/scale.mjs).
  game.settings.register(MODULE_ID, "fadeBar", { ...fadeChoice("fadeBar"), config: true, onChange: layout("fadeBar", () => refade()) });
  game.settings.register(MODULE_ID, "fadeParty", { ...fadeChoice("fadeParty"), config: true, onChange: layout("fadeParty", () => refade()) });
  game.settings.register(MODULE_ID, "fadeFrieze", { ...fadeChoice("fadeFrieze"), config: true, onChange: layout("fadeFrieze", () => refade()) });
  // Layout step A4: free positions, centres in fractions of the window, set in the layout mode only (core/layout-position.mjs).
  game.settings.register(MODULE_ID, "layoutPositions", {
    scope: "client", config: false, type: Object, default: {}, onChange: layout("layoutPositions", () => applyPositions())
  });
  // A6: the table's layout, set by the GM in the layout mode; a client without a layout of its own follows it (shared.mjs setting).
  game.settings.register(MODULE_ID, "layoutTable", {
    scope: "world", config: false, type: Object, default: {}, onChange: () => { if ( followsTable() ) replayLayout(); }
  });
  // A7b: this browser's named layouts (core/layout-named.mjs); config: false, so the settings form never stores one by itself.
  game.settings.register(MODULE_ID, "layoutNamed", { scope: "client", config: false, type: Array, default: [] });
  // Layout step A1: dnd5e's, Calendaria's and Simple Timekeeping's calendars hidden while a combat is started (core/calendars.mjs).
  game.settings.register(MODULE_ID, "calendarsHideInCombat", {
    name: "DDU.Settings.calendarsHideInCombat.Name", hint: "DDU.Settings.calendarsHideInCombat.Hint",
    scope: "client", config: true, type: Boolean, default: false, onChange: () => recalendar()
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

/** Initiative Strip colours: the disposition frame (today's look), faction colours, or side against the party. */
const FRIEZE_COLORS = Object.freeze(["disposition", "faction", "party"]);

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
  // Dead creatures (PR #43): off, hidden from the players' Strip, or removed from combat by the Core. The old checkbox stays,
  // hidden, until the active GM migrates it (runtime/frieze-dead.mjs).
  world("friezeDeadMode", "off", { type: String,
    choices: Object.fromEntries(DEAD_MODES.map(m => [m, `DDU.Settings.friezeDeadMode.${m}`])) });
  game.settings.register(MODULE_ID, "friezeHideDefeated", { scope: "world", config: false, type: Boolean, default: false });
  // PR #31: death save counters shown to everyone (default, as before), or to the GM and owners only.
  world("friezeDeathSavesPublic", true);
  // Faction or party-side colours on the strip: off by default, the disposition frame stays.
  world("friezeColors", "disposition", { type: String,
    choices: Object.fromEntries(FRIEZE_COLORS.map(m => [m, `DDU.Settings.friezeColors.${m}`])) });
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
    onChange: layout("partyPosition", reattach)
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
  // PR #36: where each user sees them; « beneath » is the display from before.
  reg("partyCompanionsPlace", "client", String, "beneath", {
    choices: { beneath: "DDU.Settings.partyCompanionsPlace.beneath", beside: "DDU.Settings.partyCompanionsPlace.beside" }
  });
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
  // Off by default since the owner's order of 2026-12-13, on by default at the engine's Cinematic level only (core/settings-tabs.mjs
  // LEVEL_DEFAULTS, the engine's #423). With it off, the core's own quick pan (a token leaving the view) is back.
  reg("cameraFollow", "client", false);
}

/**
 * Réglages de la Barre (SPEC §5, §9).
 * @param {Function} redraw   Redessiner la Barre.
 * @param {Function} hotbar   Appliquer « replier la barre de macros ».
 */
export function registerBarSettings(redraw, hotbar) {
  const reg = (key, scope, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `DDU.Settings.${key}.Name`, hint: `DDU.Settings.${key}.Hint`,
    scope, config: true, type: Boolean, default: def, onChange: redraw, ...extra
  });
  reg("bar", "client", true);
  reg("barHideHotbar", "client", true, { onChange: hotbar });
  reg("barGMHotbar", "world", false, { onChange: hotbar });
  reg("barFullTooltips", "client", false);
  // Issue #24: the Bar's « hide unprepared spells » button (apps/bar-unprepared.mjs) — not in the settings window.
  game.settings.register(MODULE_ID, "barHideUnprepared", { scope: "client", config: false, type: Boolean, default: false, onChange: redraw });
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

/** The shared shape of a per-component resting opacity (layout step A2): a client choice, numbers shown as they are. */
function fadeChoice(key) {
  const choices = Object.fromEntries(FADE_CHOICES.map(v => [v, v === FADE_INHERIT ? "DDU.Settings.FadeInherit" : v]));
  return { name: `DDU.Settings.${key}.Name`, hint: `DDU.Settings.${key}.Hint`, scope: "client", type: String, choices, default: FADE_INHERIT };
}
