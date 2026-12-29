/**
 * Only file that knows the `dnd5e-combat` engine (SPEC §4, §8.2), which this module has depended on since 0.8.0
 * (`relationships.requires`). Only what it publishes is read: `api.active`, `api.reason` and its interface API
 * `api.ui` (engine ≥ 0.146.0, its SPEC §40.1); never an import of its files, and no calculation is redone here.
 * The engine may be installed but dormant (Midi-QOL, dnd5e < 6): everything then returns null, and the interface does
 * without budget, movement ring and reasons.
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

/** Is the engine active in this world (installed, enabled, not dormant because of Midi / dnd5e < 6)? */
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

/** Why the engine is dormant, if it is (`midi-qol`, `system`), otherwise null. */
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

/** A read of `api.ui`; null if the engine is dormant, too old, or if the read fails. */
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
 * Carried light source (torch, lamp, lantern, candle), according to the engine (≥ 0.206.0, its SPEC §121): lit or not, time
 * left (seconds), fuel. null if the item is not one.
 * @returns {{uuid: string, name: string, lit: boolean, left: number|null, full: number|null, fuel: object|null}|null}
 */
export function carriedLightOf(item) {
  return item ? read("carriedLight", item) : null;
}

/** Light or put out a carried source through the engine (free hand, duration, oil); returns its result, or null. */
export function toggleLight(item) {
  return item ? read("toggleLight", item) : null;
}

/**
 * Light where a token stands, computed by the engine: bright light / dim / (magical) darkness, and what it
 * changes.
 * @returns {{key: string, icon: string, name: string, tooltip: string, enabled: boolean}|null}
 */
export function lightOf(token) {
  return token ? read("light", token) : null;
}

/**
 * Turn budget of a combatant, judged by the engine (action still open thanks to attacks left to make, reaction already
 * taken this turn).
 * @returns {{action: boolean, bonus: boolean, reaction: boolean, attacksLeft: number}|null}
 *   null if the engine is dormant, out of combat, or if this client must not see this budget (GM creature).
 */
export function budgetOf(combatant) {
  if ( !combatant || !(game.user.isGM || combatant.isOwner) ) return null;
  const b = read("budget", combatant);
  return b ? { action: b.action, bonus: b.bonus, reaction: b.reaction, attacksLeft: b.attacks.left } : null;
}

/**
 * A token's movement for the turn (ring around End turn): what really remains according to the engine (Dash,
 * stairs, standing up, dragged victim, turn ended by a command), in grid units.
 * @returns {{spent: number, allowed: number, left: number, ratio: number}|null}  null out of combat or without the engine.
 */
export function movementOf(token) {
  const m = token ? read("movement", token) : null;
  if ( !m ) return null;
  // Engine ≥ 0.244 (its §196): the movement mode (`climb` on a wall) and what one foot costs in that mode (×2 without a climb speed).
  return { spent: m.spent, allowed: m.allowance, left: m.left, ratio: m.allowance > 0 ? Math.min(1, m.left / m.allowance) : 0,
    mode: m.mode ?? null, multiplier: Number(m.multiplier) || 1 };
}

/**
 * What would be wrong if the activity were used now, according to the engine (turn, budget, slot already cast, Silence,
 * Rage, Incapacitated condition…): sentences already translated. null if the engine is dormant.
 * @returns {string[]|null}
 */
export function issuesOf(activity) {
  return activity ? read("issues", activity) : null;
}

/**
 * 0.25.3: reasons and cost of a cell in a single engine computation (≥ 0.247.0, `api.ui.cell`, its §205) — they went twice through
 * the same computation. Older engine: the two separate calls. `{ issues: string[]|null, cost: string|null, resources?: boolean }`.
 */
export function cellStateOf(activity) {
  if ( !activity ) return { issues: null, cost: null };
  const both = read("cell", activity);
  // 0.35.0: `resources` — the engine (≥ its §410) also judges slots, uses, quantity and preparation.
  if ( both ) return { issues: both.issues ?? [], cost: both.cost ?? null, resources: both.resources === true };
  return { issues: issuesOf(activity), cost: read("cost", activity) };
}

/**
 * What the token in hand (the only controlled one, one's own) can do with this token: the entries of the engine's context menu
 * (right-click on the canvas) — follow, be followed, observe, and those of neighbouring modules ("Échanger" from Darsh
 * Loot). Engine ≥ 0.147.0 (`api.ui.tokenMenu`, its SPEC §41.4); empty otherwise, or without a token in hand.
 * @returns {{icon: string, label: string, run: (event?: Event) => void}[]}
 */
export function tokenMenuOf(token) {
  const entries = token ? read("tokenMenu", token) : null;
  return Array.isArray(entries) ? entries : [];
}

/**
 * §61: "Lancer sans DAS" — the item or activity goes through dnd5e alone, and everything that follows from it (engine ≥ 0.280.0,
 * `api.vanilla.use`, its SPEC §395). Returns null if the engine does not offer it.
 */
export function withoutDasAvailable() {
  return engineActive() && (typeof game.modules.get(ENGINE_ID).api.vanilla?.use === "function");
}

export function useWithoutDas(subject, event=null) {
  if ( !withoutDasAvailable() ) return null;
  return game.modules.get(ENGINE_ID).api.vanilla.use(subject, { event });
}

/**
 * Use an item or an activity from the bar (same arguments as dnd5e). Engine ≥ its §436 (`api.antimagic.use`): in an antimagic
 * field, dnd5e refuses a spell without any hook (`activity.use` stops on `canUse`); the engine then offers "do it anyway"
 * and warns the GM (suite rule: every refusal can be forced). Without that engine, dnd5e as is.
 * @param {Item|Activity} subject
 */
export function useFromBar(subject, usage={}, dialog={}, message={}) {
  const use = engineActive() ? game.modules.get(ENGINE_ID).api.antimagic?.use : null;
  if ( typeof use === "function" ) return use(subject, usage, dialog, message);
  return subject.use(usage, dialog, message);
}

/** §61: the GM's correction (engine ≥ 0.280.0, `api.correction.open`, its SPEC §396) — damage, effects, concentration as chosen. */
export function correctionAvailable() {
  return game.user.isGM && engineActive() && (typeof game.modules.get(ENGINE_ID).api.correction?.open === "function");
}

export function openCorrection(subject) {
  if ( !correctionAvailable() ) return null;
  return game.modules.get(ENGINE_ID).api.correction.open(subject);
}

/**
 * GM: gives or removes a player character's Heroic Inspiration — through the engine ≥ 0.267.0 (`api.heroic.set`, its SPEC §282: card
 * and feedback to the whole table), otherwise through the sheet's checkbox (dnd5e `system.attributes.inspiration`).
 */
export async function setHeroicOf(actor, on) {
  if ( !game.user.isGM || (actor?.type !== "character") ) return;
  const set = engineActive() ? game.modules.get(ENGINE_ID).api.heroic?.set : null;
  if ( typeof set === "function" ) return set(actor, on);
  return actor.update({ "system.attributes.inspiration": !!on });
}

/**
 * A movable area already placed by this activity (Moonbeam): using it moves it, without a slot. Engine ≥ 0.198.4
 * (`api.ui.movableZone`, its SPEC §111); false otherwise.
 */
export function movableZoneOf(activity) {
  return activity ? read("movableZone", activity) === true : false;
}

/**
 * Active pools that absorb damage (Arcane Ward): points left and maximum. Engine ≥ 0.198.1
 * (`api.ui.wards`, its SPEC §108); empty otherwise.
 * @returns {{name: string, img: string, identifier: string, value: number, max: number}[]}
 */
export function wardsOf(actor) {
  const wards = actor ? read("wards", actor) : null;
  return Array.isArray(wards) ? wards : [];
}

/**
 * Multiattack open this turn for the actor: uuids of the items still playable and of those with nothing left.
 * @returns {{left: Set<string>, spent: Set<string>}|null}  null without an open plan.
 */
export function multiattackOf(actor) {
  const m = actor ? read("multiattackLeft", actor) : null;
  return m ? { left: new Set(m.left), spent: new Set(m.spent) } : null;
}

/**
 * Is the token hidden (engine Stealth ≥ 0.239.0, its SPEC §183, §185): true / false, or null if the engine does not publish it.
 */
/**
 * 0.25.5: the actor's non-lethal blows (engine ≥ 0.251.0, `api.nonLethal`, its §210) — true / false, or null without the engine or API.
 */
export function nonLethalOf(actor) {
  if ( !engineActive() || !actor ) return null;
  const api = game.modules.get(ENGINE_ID).api.nonLethal;
  return typeof api?.get === "function" ? api.get(actor) : null;
}

/** Turns the actor's non-lethal blows on or off; returns the new value, or null without the API. */
export function setNonLethalOf(actor, on) {
  if ( !engineActive() || !actor ) return null;
  const api = game.modules.get(ENGINE_ID).api.nonLethal;
  return typeof api?.set === "function" ? api.set(actor, on) : null;
}

/**
 * §56 (issue #7): a weapon's ammunition according to the engine (≥ 0.266.0, `api.ammo.options`, its §274) — `{ options: [{ id, name, img,
 * quantity }], current, ask }`, or null if the weapon fires none or if the engine does not publish it (badge hidden).
 */
export function ammoOf(item) {
  if ( !engineActive() || !item ) return null;
  const api = game.modules.get(ENGINE_ID).api.ammo;
  if ( typeof api?.options !== "function" ) return null;
  try { return api.options(item) ?? null; } catch ( err ) { log.warn("engine: api.ammo.options failed", err); return null; }
}

/** Remembers the ammunition the weapon will fire (`api.ammo.set`): the engine no longer opens its choice window for it. */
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
 * A token's climbing according to the engine (≥ 0.244, its SPEC §196, `api.climb.state`): on a wall or ceiling, height above the ground,
 * speed, and what its menu would offer (climb, run on the wall, ceiling, climb down, let go). null if the engine does not publish it.
 */
export function climbOf(token) {
  if ( !engineActive() || !token ) return null;
  const api = game.modules.get(ENGINE_ID).api.climb;
  if ( typeof api?.state !== "function" ) return null;
  try { return api.state(token) ?? null; } catch ( err ) { log.warn("engine: api.climb.state failed", err); return null; }
}

/**
 * The climbing entries of the engine's menu for this token (`api.climb.entries`: `{ icon, label, run }`), the same as its right-click —
 * "Grimper au mur", "Grimper au plafond", "Descendre le long du mur", "Se laisser tomber"…; `run()` opens its "how many
 * squares" window if needed. Empty without an engine that publishes it.
 */
export function climbEntriesOf(token) {
  if ( !engineActive() || !token ) return [];
  const api = game.modules.get(ENGINE_ID).api.climb;
  if ( typeof api?.entries !== "function" ) return [];
  try { return api.entries(token) ?? []; } catch ( err ) { log.warn("engine: api.climb.entries failed", err); return []; }
}

/** Hide (Stealth action out of combat) or stop hiding, through the engine; returns `{ hidden, reason? }`, or null. */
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

/** The Advantage / Disadvantage the system will give this roll (`api.rolls.mode`), read again when an effect changes; null without a recent enough engine. */
export function rollMode(actor, request) {
  const fn = engineActive() ? game.modules.get(ENGINE_ID).api.rolls?.mode : null;
  if ( typeof fn !== "function" ) return null;
  try { return fn(actor, request); }
  catch ( err ) {
    log.warn("engine: api.rolls.mode failed", err);
    return null;
  }
}

/** Is the message the roll of a GM request (engine flags, §242)? */
export const isGroupRollResult = message => !!message?.getFlag?.(ENGINE_ID, "groupRollResult");

/** An actor's bonus tiles for a request (`api.rolls.breakdown`), read again after a help; null without a recent enough engine. */
export function rollBreakdown(actor, request) {
  const fn = engineActive() ? game.modules.get(ENGINE_ID).api.rolls?.breakdown : null;
  if ( typeof fn !== "function" ) return null;
  try { return fn(actor, request); }
  catch ( err ) {
    log.warn("engine: api.rolls.breakdown failed", err);
    return null;
  }
}

/** Issue #35 (engine §381, `api.ui.awaiting`): the hook the engine calls on each client when the list of pending waits changes. */
export const AWAITING_HOOK = `${ENGINE_ID}.awaiting`;

/** #49 (Core #417, `api.ui.cursorKinds`): the board's situational cursor kinds `[{ kind, variable, … }]`; [] with an older Core. */
export function cursorKindsOf() {
  const list = read("cursorKinds");
  return Array.isArray(list) ? list : [];
}

/**
 * Who the table is waiting for (engine §381): the engine's public list, with what this client shows of it (`shown`). Empty with an
 * older or dormant engine.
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
