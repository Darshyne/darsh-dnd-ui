/**
 * Seul fichier qui connaît le moteur de combat `dnd5e-combat` (SPEC §4, §8.2), dont ce module dépend depuis la 0.8.0
 * (`relationships.requires`). On ne lit que ce qu'il publie : `api.active`, `api.reason` et son API d'interface
 * `api.ui` (moteur ≥ 0.146.0, son SPEC §40.1) ; jamais un import de ses fichiers, plus aucun calcul refait ici.
 * Le moteur peut être installé mais en veille (Midi-QOL, dnd5e < 6) : tout rend alors null, et l'interface se passe
 * de budget, d'anneau de déplacement et de raisons.
 */
import { log } from "../shared.mjs";

const ENGINE_ID = "dnd5e-combat";
export const FACTIONS_CHANGED_HOOK = `${ENGINE_ID}.factionsChanged`;

export function factionAppearanceChanged(changes) {
  return ENGINE_ID in (changes.flags ?? {})
    || Object.keys(changes).some(key => key === `flags.${ENGINE_ID}` || key.startsWith(`flags.${ENGINE_ID}.`));
}

/**
 * Initiative Strip colour of a token (setting `friezeColors`).
 * - "faction": the colour of its faction in the Core's faction table;
 * - "party": its relation to the PC party — allies wear the party faction's colour, enemies "hostile".
 * @returns {string|null}  A "#rrggbb" colour, "hostile" (the theme's hostile colour), or null (the theme's neutral one).
 */
export function initiativeColorOf(token, mode) {
  const valid = color => (/^#[0-9a-f]{6}$/i.test(color ?? "") ? color : null);
  const api = game.modules.get(ENGINE_ID)?.api?.factions;
  if ( !api || !token || !["faction", "party"].includes(mode) ) return null;
  try {
    const factions = api.list();
    if ( mode === "faction" ) {
      const faction = api.of(token);
      return valid(factions.find(f => f.id === faction)?.color);
    }
    // A virtual party token applies the Core's matrix, attitudes and grudges.
    const relation = api.relation(token, { actor: { type: "character" }, disposition: 1 });
    if ( relation === "hostile" ) return "hostile";
    return (relation === "allied") ? valid(factions.find(f => f.id === api.PARTY)?.color) : null;
  } catch ( err ) {
    log.warn("engine: faction color failed", err);
    return null;
  }
}

/** Le moteur est-il actif dans ce monde (installé, activé, pas en veille à cause de Midi / dnd5e < 6) ? */
/**
 * Take out of a combat the creatures the Core judges dead (`api.combat.removeDead`, Core 0.303.0): never the PC party or an
 * initiative event, tokens and actors kept. GM only. An older Core without it: nothing removed.
 * @returns {Promise<number>}  How many combatants left.
 */
export async function removeDeadCombatants(combat) {
  const remove = game.modules.get(ENGINE_ID)?.api?.combat?.removeDead;
  return (typeof remove === "function") ? remove(combat) : 0;
}

export function engineActive() {
  const mod = game.modules.get(ENGINE_ID);
  return !!(mod?.active && mod.api?.active);
}

/** Pourquoi le moteur est en veille, s'il l'est (`midi-qol`, `system`), sinon null. */
export function engineReason() {
  return game.modules.get(ENGINE_ID)?.api?.reason ?? null;
}

/**
 * The engine's verdict on each hit point change (Core with `api.floats.hpChangeSilent`, 2026-12-06): it then publishes, on every
 * client, the hook `dnd5e-combat.hpChange` `({ actor, kind, value, source, byGM, silent })` a short moment after the change, `silent`
 * when the GM changed the hit points by hand and the world keeps such changes silent (Core setting `floatHpGmSilent`).
 */
export function engineHpVerdicts() {
  const mod = game.modules.get(ENGINE_ID);
  return !!(mod?.active && (typeof mod.api?.floats?.hpChangeSilent === "function"));
}

/** The engine's hook carrying that verdict. */
export const HP_CHANGE_HOOK = `${ENGINE_ID}.hpChange`;

/* -------------------------------------------- */
/*  Engine flags and usage options              */
/* -------------------------------------------- */

/** One of the engine's flags on a document (item, token, combatant), read as is; undefined without the document or the flag. */
function engineFlag(doc, key) {
  return doc?.getFlag?.(ENGINE_ID, key);
}

/** The key of the engine's basic action this item is (`dash`, `dodge`…), from `flags.dnd5e-combat.basicAction`; undefined otherwise. */
export function basicActionOf(item) {
  return engineFlag(item, "basicAction");
}

/** Is this item one of the engine's basic actions (Dash, Dodge…)? */
export function isBasicAction(item) {
  return !!basicActionOf(item);
}

/** Is this item the engine's « Revert form » action, posted on a transformed actor (`flags.dnd5e-combat.revertForm`)? */
export function isRevertForm(item) {
  return !!engineFlag(item, "revertForm");
}

/** Is this token document one of the engine's objects (a trap, a lever: `flags.dnd5e-combat.object`)? */
export function isEngineObject(tokenDoc) {
  return !!engineFlag(tokenDoc, "object");
}

/** The uuid of the summoner's effect the engine marks a summoned token with (`flags.dnd5e-combat.summonedBy`); undefined otherwise. */
export function summonedByOf(tokenDoc) {
  return engineFlag(tokenDoc, "summonedBy");
}

/** Path of the engine's flags in a document's update `changes` (`foundry.utils.hasProperty(changes, ENGINE_FLAGS)`). */
export const ENGINE_FLAGS = `flags.${ENGINE_ID}`;

/** The engine's flags carried by an update's `changes` (`changes.flags["dnd5e-combat"]`), or undefined. */
export function engineFlagChanges(changes) {
  return changes?.flags?.[ENGINE_ID];
}

/** Usage options for the engine (`attackMode`, `ammunition`, `potionMode`…), keyed as `item.use()` / `activity.use()` expect them. */
export function engineUsage(options) {
  return { [ENGINE_ID]: options };
}

/* -------------------------------------------- */
/*  Direct API calls (no `api.active` check)    */
/* -------------------------------------------- */

/**
 * How the engine casts this spell activity (`api.ui.ritual`): `"ritual"` when it will cast it as a ritual on its own (out of combat,
 * no slot, engine §139). Called whenever the engine publishes it, even asleep — as the Bar always did.
 */
export function ritualOf(activity) {
  return game.modules.get(ENGINE_ID)?.api?.ui?.ritual?.(activity);
}

/**
 * The healing-potion house rule (engine issue #31, `api.ui.potion`): the choice for this activity, null without the rule, for anything
 * but a healing potion, with an older engine or when the call fails.
 */
export function potionOf(activity) {
  try { return activity ? (game.modules.get(ENGINE_ID)?.api?.ui?.potion?.(activity) ?? null) : null; } catch { return null; }
}

/** The engine's `api.settings.registerWindow` (engine ≥ 0.241.0), or null with an older engine. */
export function settingsWindowRegistrar() {
  const register = game.modules.get(ENGINE_ID)?.api?.settings?.registerWindow;
  return (typeof register === "function") ? register : null;
}

/** Une lecture de `api.ui` ; null si le moteur est en veille, trop ancien, ou si la lecture échoue. */
function read(name, ...args) {
  if ( !engineActive() ) return null;
  const fn = game.modules.get(ENGINE_ID).api.ui?.[name];
  if ( typeof fn !== "function" ) return null;
  try {
    return fn(...args) ?? null;
  } catch ( err ) {
    log.warn(`engine: api.ui.${name} failed`, err);
    return null;
  }
}

/**
 * Source de lumière portée (torche, lampe, lanterne, bougie), d'après le moteur (≥ 0.206.0, son SPEC §121) : allumée ou non, temps
 * restant (secondes), combustible. null si l'item n'en est pas une.
 * @returns {{uuid: string, name: string, lit: boolean, left: number|null, full: number|null, fuel: object|null}|null}
 */
export function carriedLightOf(item) {
  return item ? read("carriedLight", item) : null;
}

/** Allumer ou éteindre une source portée par le moteur (main libre, durée, huile) ; rend son résultat, ou null. */
export function toggleLight(item) {
  return item ? read("toggleLight", item) : null;
}

/** Show the range of a Core activity around the Bar token on this client. */
export function showRangeOf(token, activity, options={}) {
  return (token && activity) ? read("showRange", token, activity, options) : null;
}

/** Clear the range outline shown by the Core on this client. */
export function clearRangeOf() {
  return read("clearRange");
}

/**
 * Lumière où se tient un token, calculée par le moteur : lumière vive / faible / ténèbres (magiques), et ce que ça
 * change.
 * @returns {{key: string, icon: string, name: string, tooltip: string, enabled: boolean}|null}
 */
export function lightOf(token) {
  return token ? read("light", token) : null;
}

/**
 * Budget du tour d'un combattant, jugé par le moteur (action encore ouverte par des attaques à donner, réaction déjà
 * prise ce tour-ci).
 * @returns {{action: boolean, bonus: boolean, reaction: boolean, attacksLeft: number}|null}
 *   null si le moteur est en veille, hors combat, ou si ce client ne doit pas voir ce budget (créature du MJ).
 */
export function budgetOf(combatant) {
  if ( !combatant || !(game.user.isGM || combatant.isOwner) ) return null;
  const b = read("budget", combatant);
  return b ? { action: b.action, bonus: b.bonus, reaction: b.reaction, attacksLeft: b.attacks.left } : null;
}

/**
 * Déplacement du tour d'un token (anneau autour de Fin du tour) : ce qui reste réellement selon le moteur (Foncer,
 * escaliers, relevé, victime traînée, tour achevé par un ordre), dans l'unité de la grille.
 * @returns {{spent: number, allowed: number, left: number, ratio: number}|null}  null hors combat ou sans moteur.
 */
export function movementOf(token) {
  const m = token ? read("movement", token) : null;
  if ( !m ) return null;
  // Moteur ≥ 0.244 (son §196) : le mode de déplacement (`climb` au mur) et ce que coûte un pied dans ce mode (×2 sans vitesse d'escalade).
  return { spent: m.spent, allowed: m.allowance, left: m.left, ratio: m.allowance > 0 ? Math.min(1, m.left / m.allowance) : 0,
    mode: m.mode ?? null, multiplier: Number(m.multiplier) || 1 };
}

/**
 * Ce qui cloche si l'activité était utilisée maintenant, selon le moteur (tour, budget, emplacement déjà lancé, Silence,
 * Rage, état Neutralisé…) : des phrases déjà traduites. null si le moteur est en veille.
 * @returns {string[]|null}
 */
export function issuesOf(activity) {
  return activity ? read("issues", activity) : null;
}

/**
 * 0.25.3 : raisons et coût d'une case en un seul calcul du moteur (≥ 0.247.0, `api.ui.cell`, son §205) — ils passaient deux fois par
 * le même calcul. Moteur plus ancien : les deux appels séparés. `{ issues: string[]|null, cost: string|null, resources?: boolean }`.
 */
export function cellStateOf(activity) {
  if ( !activity ) return { issues: null, cost: null };
  const both = read("cell", activity);
  // 0.35.0 : `resources` — le moteur (≥ son §410) juge aussi emplacements, utilisations, quantité et préparation.
  if ( both ) return { issues: both.issues ?? [], cost: both.cost ?? null, resources: both.resources === true };
  return { issues: issuesOf(activity), cost: read("cost", activity) };
}

/**
 * Ce que le token en main (le seul contrôlé, à soi) peut faire de ce token : les entrées du menu contextuel du moteur
 * (clic droit sur le canevas) — suivre, se faire suivre, observer, et celles des modules voisins (« Échanger » de Darsh
 * Loot). Moteur ≥ 0.147.0 (`api.ui.tokenMenu`, son SPEC §41.4) ; vide sinon, ou sans token en main.
 * @returns {{icon: string, label: string, run: (event?: Event) => void}[]}
 */
export function tokenMenuOf(token) {
  const entries = token ? read("tokenMenu", token) : null;
  return Array.isArray(entries) ? entries : [];
}

/**
 * §61 : « Lancer sans DAS » — l'objet ou l'activité passe par dnd5e seul, et tout ce qui en découle (moteur ≥ 0.280.0, `api.vanilla.use`,
 * son SPEC §395). Rend null si le moteur ne le propose pas.
 */
export function withoutDasAvailable() {
  return engineActive() && (typeof game.modules.get(ENGINE_ID).api.vanilla?.use === "function");
}

export function useWithoutDas(subject, event=null) {
  if ( !withoutDasAvailable() ) return null;
  return game.modules.get(ENGINE_ID).api.vanilla.use(subject, { event });
}

/**
 * Utiliser un item ou une activité depuis la barre (mêmes arguments que dnd5e). Moteur ≥ son §436 (`api.antimagic.use`) : dans un champ
 * antimagie, dnd5e refuse un sort sans aucun hook (`activity.use` s'arrête sur `canUse`) ; le moteur propose alors « le faire quand même »
 * et prévient le MJ (règle de la suite : tout refus est forçable). Sans ce moteur, dnd5e tel quel.
 * @param {Item|Activity} subject
 */
export function useFromBar(subject, usage={}, dialog={}, message={}) {
  const use = engineActive() ? game.modules.get(ENGINE_ID).api.antimagic?.use : null;
  if ( typeof use === "function" ) return use(subject, usage, dialog, message);
  return subject.use(usage, dialog, message);
}

/** §61 : la correction du MJ (moteur ≥ 0.280.0, `api.correction.open`, son SPEC §396) — dégâts, effets, concentration au choix. */
export function correctionAvailable() {
  return game.user.isGM && engineActive() && (typeof game.modules.get(ENGINE_ID).api.correction?.open === "function");
}

export function openCorrection(subject) {
  if ( !correctionAvailable() ) return null;
  return game.modules.get(ENGINE_ID).api.correction.open(subject);
}

/**
 * MJ : donne ou retire l'Inspiration héroïque d'un personnage joueur — par le moteur ≥ 0.267.0 (`api.heroic.set`, son SPEC §282 : carte
 * et retour à toute la table), sinon par la case de la fiche (dnd5e `system.attributes.inspiration`).
 */
export async function setHeroicOf(actor, on) {
  if ( !game.user.isGM || (actor?.type !== "character") ) return;
  const set = engineActive() ? game.modules.get(ENGINE_ID).api.heroic?.set : null;
  if ( typeof set === "function" ) return set(actor, on);
  return actor.update({ "system.attributes.inspiration": !!on });
}

/**
 * Une zone déplaçable déjà posée par cette activité (Rayon de lune) : l'utiliser la déplace, sans emplacement. Moteur ≥ 0.198.4
 * (`api.ui.movableZone`, son SPEC §111) ; faux sinon.
 */
export function movableZoneOf(activity) {
  return activity ? read("movableZone", activity) === true : false;
}

/**
 * Réserves actives qui absorbent les dégâts (Égide arcanique) : points restants et maximum. Moteur ≥ 0.198.1
 * (`api.ui.wards`, son SPEC §108) ; vide sinon.
 * @returns {{name: string, img: string, identifier: string, value: number, max: number}[]}
 */
export function wardsOf(actor) {
  const wards = actor ? read("wards", actor) : null;
  return Array.isArray(wards) ? wards : [];
}

/**
 * Attaques multiples ouvertes ce tour par l'acteur : uuids des items encore jouables et de ceux qui n'ont plus rien.
 * @returns {{left: Set<string>, spent: Set<string>}|null}  null sans plan ouvert.
 */
export function multiattackOf(actor) {
  const m = actor ? read("multiattackLeft", actor) : null;
  return m ? { left: new Set(m.left), spent: new Set(m.spent) } : null;
}

/**
 * Le token est-il caché (Furtivité du moteur ≥ 0.239.0, son SPEC §183, §185) : true / false, ou null si le moteur ne le publie pas.
 */
/**
 * 0.25.5 : les coups non létaux de l'acteur (moteur ≥ 0.251.0, `api.nonLethal`, son §210) — vrai / faux, ou null sans le moteur ni l'API.
 */
export function nonLethalOf(actor) {
  if ( !engineActive() || !actor ) return null;
  const api = game.modules.get(ENGINE_ID).api.nonLethal;
  return typeof api?.get === "function" ? api.get(actor) : null;
}

/** Active ou coupe les coups non létaux de l'acteur ; rend la nouvelle valeur, ou null sans l'API. */
export function setNonLethalOf(actor, on) {
  if ( !engineActive() || !actor ) return null;
  const api = game.modules.get(ENGINE_ID).api.nonLethal;
  return typeof api?.set === "function" ? api.set(actor, on) : null;
}

/**
 * §56 (issue #7) : les munitions d'une arme selon le moteur (≥ 0.266.0, `api.ammo.options`, son §274) — `{ options: [{ id, name, img,
 * quantity }], current, ask }`, ou null si l'arme n'en tire pas ou si le moteur ne le publie pas (pastille masquée).
 */
export function ammoOf(item) {
  if ( !engineActive() || !item ) return null;
  const api = game.modules.get(ENGINE_ID).api.ammo;
  if ( typeof api?.options !== "function" ) return null;
  try { return api.options(item) ?? null; } catch ( err ) { log.warn("engine: api.ammo.options failed", err); return null; }
}

/** Retient la munition que l'arme tirera (`api.ammo.set`) : le moteur n'ouvre plus sa fenêtre de choix pour elle. */
export async function setAmmoOf(item, ammoId) {
  if ( !engineActive() || !item ) return false;
  const api = game.modules.get(ENGINE_ID).api.ammo;
  return typeof api?.set === "function" ? api.set(item, ammoId) : false;
}

export function sneakingOf(token) {
  if ( !engineActive() || !token ) return null;
  const api = game.modules.get(ENGINE_ID).api.sneak;
  return typeof api?.is === "function" ? api.is(token) : null;
}

/**
 * L'escalade d'un token selon le moteur (≥ 0.244, son SPEC §196, `api.climb.state`) : au mur ou au plafond, hauteur au-dessus du sol,
 * vitesse, et ce que son menu proposerait (grimper, courir sur le mur, plafond, descendre, lâcher). null si le moteur ne la publie pas.
 */
export function climbOf(token) {
  if ( !engineActive() || !token ) return null;
  const api = game.modules.get(ENGINE_ID).api.climb;
  if ( typeof api?.state !== "function" ) return null;
  try { return api.state(token) ?? null; } catch ( err ) { log.warn("engine: api.climb.state failed", err); return null; }
}

/**
 * Les entrées d'escalade du menu du moteur pour ce token (`api.climb.entries` : `{ icon, label, run }`), les mêmes que son clic droit —
 * « Grimper au mur », « Grimper au plafond », « Descendre le long du mur », « Se laisser tomber »… ; `run()` ouvre au besoin sa fenêtre
 * « combien de cases ». Vide sans moteur qui la publie.
 */
export function climbEntriesOf(token) {
  if ( !engineActive() || !token ) return [];
  const api = game.modules.get(ENGINE_ID).api.climb;
  if ( typeof api?.entries !== "function" ) return [];
  try { return api.entries(token) ?? []; } catch ( err ) { log.warn("engine: api.climb.entries failed", err); return []; }
}

/** Se cacher (action Furtivité hors combat) ou ne plus l'être, par le moteur ; rend `{ hidden, reason? }`, ou null. */
export async function toggleSneak(token) {
  if ( !engineActive() || !token ) return null;
  const api = game.modules.get(ENGINE_ID).api.sneak;
  return typeof api?.toggle === "function" ? api.toggle(token) : null;
}

/**
 * §54 (issue #6): rolls requested by the GM (engine >= 0.262.0, its SPEC §242). The engine opens the request on the player's side
 * through the `dnd5e-combat.groupRollPrompt` hook: an interface takes it by filling `prompt.result` (the promise of its outcome);
 * with no taker, it opens dnd5e's roll window. The engine's results summary (`dnd5e-combat.groupRoll`) is not listened to here.
 */
export const GROUP_ROLL_PROMPT_HOOK = `${ENGINE_ID}.groupRollPrompt`;

/** L'Avantage / le Désavantage que le système donnera à ce jet (`api.rolls.mode`), relu quand un effet change ; null sans moteur assez récent. */
export function rollMode(actor, request) {
  const fn = engineActive() ? game.modules.get(ENGINE_ID).api.rolls?.mode : null;
  if ( typeof fn !== "function" ) return null;
  try { return fn(actor, request); }
  catch ( err ) {
    log.warn("engine: api.rolls.mode failed", err);
    return null;
  }
}

/** Le message est-il le jet d'une demande du MJ (flags du moteur, §242) ? */
export const isGroupRollResult = message => !!message?.getFlag?.(ENGINE_ID, "groupRollResult");

/** Les tuiles de bonus d'un acteur pour une demande (`api.rolls.breakdown`), relues après une aide ; null sans moteur assez récent. */
export function rollBreakdown(actor, request) {
  const fn = engineActive() ? game.modules.get(ENGINE_ID).api.rolls?.breakdown : null;
  if ( typeof fn !== "function" ) return null;
  try { return fn(actor, request); }
  catch ( err ) {
    log.warn("engine: api.rolls.breakdown failed", err);
    return null;
  }
}

/** Issue #35 (moteur §381, `api.ui.awaiting`) : le hook que le moteur appelle sur chaque client quand la liste des attentes change. */
export const AWAITING_HOOK = `${ENGINE_ID}.awaiting`;

/** #49 (Core #417, `api.ui.cursorKinds`): the board's situational cursor kinds `[{ kind, variable, … }]`; [] with an older Core. */
export function cursorKindsOf() {
  const list = read("cursorKinds");
  return Array.isArray(list) ? list : [];
}

/**
 * Qui la table attend (moteur §381) : la liste publique du moteur, avec ce que ce client en montre (`shown`). Vide avec un moteur plus
 * ancien ou en veille.
 * @returns {Array<{id: string, token: string|null, actor: string|null, userName: string, kind: string, shown: string}>}
 */
export function awaitingOf() {
  const list = read("awaiting");
  return Array.isArray(list) ? list : [];
}

/**
 * 2026-12-01 (engine §588, `api.ui.grip`): the grip the next attack with this weapon takes — `{ hands, mode, versatile }`, `hands` 2 for
 * a Two-Handed weapon or a Versatile one the engine (or the player's last choice, below Full automation) holds with both hands. null with
 * an older engine, one in standby, or an item that is not a weapon.
 * @param {Item5e} item
 * @returns {{hands: 1|2, mode: string|null, versatile: boolean}|null}
 */
export function gripOf(item) {
  const grip = item ? read("grip", item) : null;
  return (grip && typeof grip === "object") ? grip : null;
}

/**
 * §70 (engine §553, `api.ui.spellWeapons`): the hook the engine calls on every client when a spell weapon (Flame Blade, Produce Flame)
 * appears or goes: `({ actor, item, activity, effect, active })`.
 */
export const SPELL_WEAPON_HOOK = `${ENGINE_ID}.spellWeapon`;

/**
 * §70: the actor's active spell weapons, as the engine judges them — `[{ uuid, item, itemId, activityId, effect, name, img, level }]`.
 * Empty with an older engine or one in standby.
 */
export function spellWeaponsOf(actor) {
  const list = actor ? read("spellWeapons", actor) : null;
  return Array.isArray(list) ? list : [];
}

/**
 * The suite's interface theme, carried by the Core since 2026-11-28 (`api.ui.theme()`): `{ id, scheme, interfaceScheme }`, `id`
 * among `dnd5e-auto`, `dnd5e-light`, `dnd5e-dark`, `bg3`. Read even when the Core is on standby (its windows are themed then too);
 * null with an older Core.
 * @returns {{ id: string, scheme: string, interfaceScheme: string }|null}
 */
export function suiteTheme() {
  const fn = game.modules.get(ENGINE_ID)?.api?.ui?.theme;
  if ( typeof fn !== "function" ) return null;
  try {
    return fn() ?? null;
  } catch ( err ) {
    log.warn("engine: api.ui.theme failed", err);
    return null;
  }
}

/** The Core's hook when the suite's theme this user sees changes. */
export const SUITE_THEME_HOOK = `${ENGINE_ID}.themeChanged`;

/**
 * Hands a theme choice over to the Core (one-time migration of this module's own setting): the table's (`world`, GM only, Core
 * setting `uiTheme`) or this user's (`uiThemeUser`). Returns false when the Core has no such setting (older Core).
 */
export async function handThemeToSuite(id, { world=false }={}) {
  const key = world ? "uiTheme" : "uiThemeUser";
  if ( !game.settings.settings.has(`${ENGINE_ID}.${key}`) ) return false;
  await game.settings.set(ENGINE_ID, key, id);
  return true;
}
