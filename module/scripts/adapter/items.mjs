/**
 * dnd5e 6 reading of an actor's items for the Bar. Fields checked in the vendored source
 * (Foundry dnd5e-automation/references/dnd5e-6/src/module):
 * - activities: item.system.activities (collection), activity.activation.type (config.mjs:998),
 *   activity.requiresSpellSlot, activity.img (data/activity/base-activity.mjs:57);
 * - uses: { spent, max, value, recovery[].period } (data/shared/uses-field.mjs:20);
 * - spells: system.level, system.method, system.prepared (0 unprepared, 1 prepared, 2 always;
 *   data/item/spell.mjs:52, config.mjs:3235), canPrepare (spell.mjs:193);
 * - slots: actor.system.spells.<spell1…spell9|pact>.{value, max, level}
 *   (data/actor/templates/creature.mjs:104-139);
 * - override: usageConfig.spell.slot = slot key (documents/activity/mixin.mjs:487-495).
 * The engine's basic actions: items carrying flags["dnd5e-combat"].basicAction (SPEC §4.1).
 */
import { reasonsFor, upcastOptions, castActivity } from "../core/cells.mjs";
import { servedPath } from "../core/icon-pack.mjs";
import { cellStateOf, movableZoneOf, carriedLightOf, spellWeaponsOf, isBasicAction, basicActionOf, isEngineObject, ritualOf } from "./engine.mjs";
import { log } from "../shared.mjs";

/** #49 (B2): the pack's basic-action icons that loaded, by `basicAction` key. Display only: nothing is written to the item. */
let packIcons = new Map();

/**
 * #49: loads the pack's basic-action images; only those that load replace the Core's icon in the Bar (a missing file never shows a
 * broken image: the Core's icon stays). Resolves once every image has loaded or failed.
 * @param {Object<string, string>} actions  `basicAction` key → path (a normalised pack's `actions`).
 */
export async function loadPackIcons(actions) {
  const entries = Object.entries(actions ?? {});
  const loaded = await Promise.all(entries.map(([key, path]) => new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve([key, path]);
    img.onerror = () => { log.warn(`icon pack: ${path} could not be loaded, the Core's icon stays`); resolve(null); };
    img.src = servedPath(path, p => foundry.utils.getRoute(p));
  })));
  packIcons = new Map(loaded.filter(Boolean));
}

const TIMED = ["action", "bonus", "reaction"];

/* -------------------------------------------- */
/*  References                                  */
/* -------------------------------------------- */

/** Reference stored in the layout, relative to the actor (or to the world for a macro). */
export function refOf(doc) {
  if ( !doc ) return null;
  if ( doc.documentName === "Macro" ) return `Macro.${doc.id}`;
  if ( doc.documentName === "Item" ) return `Item.${doc.id}`;
  if ( doc.documentName === "Activity" || doc.item ) return `Item.${doc.item.id}.Activity.${doc.id}`;
  return null;
}

/** @returns {{item?: Item, activity?: object, macro?: Macro}|null} */
export function resolveRef(actor, ref) {
  if ( !ref ) return null;
  const parts = ref.split(".");
  if ( parts[0] === "Macro" ) {
    const macro = game.macros.get(parts[1]);
    return macro ? { macro } : null;
  }
  const item = actor?.items.get(parts[1]);
  if ( !item ) return null;
  if ( parts[2] === "Activity" ) {
    const activity = item.system.activities?.get(parts[3]);
    return activity ? { item, activity } : null;
  }
  return { item };
}

/** All the actor's valid references (items and their activities). */
export function validRefs(actor) {
  const set = new Set();
  for ( const item of actor?.items ?? [] ) {
    set.add(`Item.${item.id}`);
    for ( const a of item.system.activities ?? [] ) set.add(`Item.${item.id}.Activity.${a.id}`);
  }
  return set;
}

/* -------------------------------------------- */
/*  Categories and tabs                         */
/* -------------------------------------------- */

function hasActivities(item) {
  return (item.system.activities?.size ?? 0) > 0;
}

/**
 * Activity that one triggers oneself. An activity is passive if it has no activation type (dnd5e 6 gives one to many
 * passive features: Regeneration, Elemental Affinity…) or a type that dnd5e marks `passive` (rest, start
 * and end of turn, encounter; config.mjs:1031-1096, read the same way by the NPC sheet, applications/actor/npc-sheet.mjs:514).
 * Except "Special", also marked passive but carried by features one clicks (Action Surge, Brutal Strike).
 * 0.20.2: without an activation type, an activity that spends the uses of ANOTHER item (an option of a shared pool) is still
 * triggered — Vow of Enmity (2024: "when you take the Attack action", no cost of its own) spends Channel
 * Divinity and stayed in the Passives, impossible to use. A feature that only spends its own uses (Relentless Endurance,
 * Lucky: the engine plays them) stays passive.
 */
function spendsUses(activity) {
  const own = activity?.item?.id;
  return (activity?.consumption?.targets ?? []).some(t => (t.type === "itemUses") && t.target && (t.target !== own));
}

/**
 * A trap actor: custom creature type "Trap" (the traps of the 2024 DMG), or the token of an engine object. Its activities
 * have no activation type ("Trigger Trap") but the GM uses them by hand: they go in the Bar, not in the Passives.
 */
const TRAP_TYPE = /^(traps?|pièges?)$/i;
function trapActor(actor) {
  const type = actor?.system?.details?.type;
  if ( (type?.value === "custom") && TRAP_TYPE.test(String(type.custom ?? "").trim()) ) return true;
  return isEngineObject(actor?.token);
}

function isActiveActivity(activity) {
  const type = activity?.activation?.type;
  if ( !type || (type === "none") ) return spendsUses(activity) || trapActor(activity?.actor);
  if ( type === "special" ) return true;
  return !CONFIG.DND5E.activityActivationTypes[type]?.passive;
}

/** Item that has at least one activity one triggers oneself. */
export function isActiveItem(item) {
  return (item.system.activities ?? []).some(isActiveActivity);
}

/** Spell usable without preparation, or prepared. */
export function isSpellReady(item) {
  if ( item.type !== "spell" ) return true;
  if ( item.system.level === 0 ) return true;
  return !item.system.canPrepare || (item.system.prepared ?? 0) > 0;
}

/**
 * Tab an item goes to: "common" (basic actions, weapons), "class" (spells, features),
 * "items" (consumables and other items with an activity), "passives" (feature with no activity one triggers) or null.
 */
export function tabOf(item) {
  // 0.20.2: the copy of a spell that dnd5e keeps for a "cast" activity (Favored Enemy → Hunter's Mark, magic item) — the
  // dnd5e sheet hides it; the Bar made a second "unprepared" cell out of it.
  if ( item?.getFlag?.("dnd5e", "cachedFor") ) return null;
  if ( isBasicAction(item) ) return "common";
  if ( !hasActivities(item) ) return ["feat", "spell"].includes(item.type) ? "passives" : null;
  if ( item.type === "weapon" ) return "common";
  if ( item.type === "spell" ) return "class";
  // Feature with no triggerable activity: nothing to click in the Bar (request of 2026-10-03). Items
  // are not concerned: a lamp carries an activity without activation type and must stay.
  if ( (item.type === "feat") && !isActiveItem(item) ) return "passives";
  if ( item.type === "spell" || item.type === "feat" ) return "class";
  return "items";
}

/**
 * Entries to place automatically in the default view (SPEC §5.6): basic actions, equipped
 * weapons, ready spells, features with an activity, consumables.
 * @returns {{ref: string, container: string}[]}
 */
export function autoEntries(actor) {
  const out = [];
  const items = [...(actor?.items ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  for ( const item of items ) {
    const tab = tabOf(item);
    if ( !tab || tab === "passives" ) continue;
    // A natural weapon (the Monk's Unarmed Strike, claws…) is never "equipped": it is not held in hand.
    // Seen in game on 2026-10-10: the Monk had no attack in their Bar.
    if ( item.type === "weapon" && !item.system.equipped && (item.system.type?.value !== "natural") ) continue;
    if ( item.type === "spell" && !isSpellReady(item) ) continue;
    out.push({ ref: `Item.${item.id}`, container: tab });
  }
  // Spells by level, then name: the Class tab reads like a grimoire.
  return out.sort((a, b) => spellOrder(actor, a.ref) - spellOrder(actor, b.ref));
}

function spellOrder(actor, ref) {
  const item = actor.items.get(ref.split(".")[1]);
  return item?.type === "spell" ? 1 + item.system.level : 0;
}

/** References (items and activities) of what does not belong in the default view (passive features). */
export function inactiveRefs(actor) {
  const set = new Set();
  for ( const item of actor?.items ?? [] ) {
    if ( ["common", "class", "items"].includes(tabOf(item)) ) continue;
    set.add(`Item.${item.id}`);
    for ( const a of item.system.activities ?? [] ) set.add(`Item.${item.id}.Activity.${a.id}`);
  }
  return set;
}

/** References of a generated tab (everything that goes there, ready or not). */
export function tabRefs(actor, tab) {
  const items = [...(actor?.items ?? [])].filter(i => tabOf(i) === tab);
  items.sort((a, b) => {
    const la = a.type === "spell" ? a.system.level : -1;
    const lb = b.type === "spell" ? b.system.level : -1;
    return (la - lb) || a.name.localeCompare(b.name);
  });
  return items.map(i => `Item.${i.id}`);
}

/**
 * Name of the Class tab: the actor's classes ("Clerc", "Clerc / Guerrier"). In animal form, the
 * name of the form (dnd5e names the actor "Druide (Loup)" and gives it a "Temporary Class").
 */
export function classLabel(actor) {
  if ( actor?.isPolymorphed ) {
    const form = actor.name.match(/\(([^()]+)\)\s*$/)?.[1];
    if ( form ) return form;
  }
  const names = actor?.items.filter(i => i.type === "class").map(i => i.name) ?? [];
  return names.join(" / ");
}

/* -------------------------------------------- */
/*  Resources                                   */
/* -------------------------------------------- */

/** The actor's spell slots (those they have). */
export function slotsOf(actor) {
  const spells = actor?.system?.spells ?? {};
  const out = [];
  for ( const [key, s] of Object.entries(spells) ) {
    if ( !(s?.max > 0) ) continue;
    const level = key === "pact" ? (s.level ?? 0) : Number(key.replace("spell", ""));
    if ( !(level > 0) ) continue;
    out.push({ key, level, value: s.value ?? 0, max: s.max, pact: key === "pact" });
  }
  return out.sort((a, b) => (a.level - b.level) || (a.pact ? 1 : -1));
}

/** Does the actor have cantrips? (to show the filter) */
export function hasCantrips(actor) {
  return !!actor?.items.some(i => i.type === "spell" && i.system.level === 0);
}

/** Has spells that are prepared or not (dnd5e `system.canPrepare`): the Bar shows its « hide unprepared » button. */
export function hasPreparableSpells(actor) {
  return !!actor?.items.some(i => (i.type === "spell") && (i.system.level > 0) && i.system.canPrepare);
}

function usesOf(doc) {
  const u = doc?.system?.uses ?? doc?.uses;
  const max = Number(u?.max) || 0;
  if ( !max ) return null;
  const value = Number.isFinite(u.value) ? u.value : max - (u.spent ?? 0);
  return { value, max, period: u.recovery?.[0]?.period ?? null };
}

/**
 * Class resources: features with limited uses that are recovered on a rest (Channel Divinity,
 * Ki, Bardic Inspiration…). Deduced from the items, not from a hard-coded list (SPEC §5.4).
 */
export function classResources(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    if ( item.type !== "feat" || isBasicAction(item) ) continue;
    const uses = usesOf(item);
    if ( !uses || !["sr", "lr", "day", "dawn", "dusk"].includes(uses.period) ) continue;
    out.push({ item, ...uses });
  }
  return out;
}

/* -------------------------------------------- */
/*  Cell                                        */
/* -------------------------------------------- */

/**
 * Enchantments applied to an item (Elemental Weapon, Magic Weapon, Pact of the Blade…): effects of type
 * "enchantment" placed on the item (`ActiveEffect5e#isAppliedEnchantment`, documents/active-effect.mjs:163;
 * `EnchantmentData#isApplied` = `transfer` on an item, data/active-effect/enchantment.mjs:50).
 * @returns {string[]}  Names of the active enchantments.
 */
export function enchantmentsOf(item) {
  return (item?.effects ?? []).filter(e => e.isAppliedEnchantment && !e.disabled && !e.isSuppressed).map(e => e.name);
}

/**
 * The activity of this spell that the Bar uses with the chosen slot (core/cells.mjs `castActivity`), or null. Read like dnd5e:
 * `requiresSpellSlot && consumption.spellSlot` for the slot, `activation.type` for the casting time.
 * @param {Item} item
 * @returns {object|null}
 */
export function castActivityOf(item) {
  const acts = item?.system?.activities?.contents ?? [];
  const slot = a => !!(a.requiresSpellSlot && a.consumption?.spellSlot);
  const id = castActivity(acts.map(a => ({ id: a.id, slot: slot(a), timed: !!a.activation?.type })));
  return id ? (acts.find(a => a.id === id) ?? null) : null;
}

/**
 * Display model of a cell.
 * @param {Actor} actor
 * @param {string} ref
 * @param {object} ctx   { slots, multi }
 *   `reasons`: DDU.Reason.* keys specific to the cell; `issues`: sentences from the engine (turn, budget, conditions), already translated.
 */
export function cellView(actor, ref, ctx) {
  const r = resolveRef(actor, ref);
  if ( !r ) return null;
  if ( r.macro ) {
    return { ref, kind: "macro", name: r.macro.name, img: r.macro.img, cost: null, reasons: [], issues: [], spellLevel: null };
  }
  const { item } = r;
  if ( item.getFlag?.("dnd5e", "cachedFor") ) return null;   // 0.20.2: spell copy of a "cast" activity (see tabOf)
  const activity = r.activity ?? item.system.activities?.contents?.[0] ?? null;
  const type = activity?.activation?.type ?? null;
  // 0.19.2: the cost the engine will charge (Observant: Search as a Bonus Action), otherwise the activation in the data.
  // 0.25.3: with the reasons, in a single engine computation (`cellStateOf`).
  const engineState = cellStateOf(activity);
  const engineCost = engineState.cost;
  const cost = TIMED.includes(engineCost) ? engineCost : TIMED.includes(type) ? type : (type ? "other" : null);
  const isSpell = item.type === "spell";
  const spellLevel = isSpell ? item.system.level : null;
  // 0.16.5: an area already placed, to be moved (Moonbeam), spends no slot — neither greyed out nor a level drawer.
  const moves = movableZoneOf(activity);
  // 0.19.1: like dnd5e (`requiresSpellSlot && consumption.spellSlot`), an activity that spends no slot asks for
  // none — the "free casting (1/day)" of Magic Initiate greyed out the spell on a Monk without slots. An
  // item cell is only greyed out if none of its activities can be used without a slot (uses included).
  const leveled = !moves && isSpell && spellLevel > 0;
  const acts = item.system.activities?.contents ?? [];
  // The "forward" activity that dnd5e creates for a free casting (SpellConfigurationData#applySpellChanges) recasts the spell
  // without a slot (ForwardActivity#use: `spellSlot: false`) and spends the item's uses.
  const slotted = a => !!(a?.requiresSpellSlot && a.consumption?.spellSlot) && (a.type !== "forward");
  const spent = u => (u?.max > 0) && (u.value <= 0);
  const itemSpent = a => (a?.consumption?.targets ?? []).some(t => t.type === "itemUses" && !t.target) && spent(usesOf(item));
  const free = a => !slotted(a) && !spent(usesOf(a)) && !itemSpent(a);
  // 0.20.2: a free casting is an activity that CASTS the spell without a slot — dnd5e's "forward", or an activity
  // with limited uses (its own or the item's). The slot-less activities of an ongoing spell (Hunter's Mark's "Dégâts bonus de
  // marque", "Déplacer la marque") are not: they left the cell active without a slot, and the click
  // did nothing (dnd5e refused the casting).
  const limited = a => (usesOf(a)?.max > 0) || (a?.consumption?.targets ?? []).some(t => (t.type === "itemUses") && !t.target);
  const freeCast = a => free(a) && ((a.type === "forward") || limited(a));
  // The spell already ongoing (concentration on it): its slot-less activities are used (move the mark).
  // Cast by another item (Favored Enemy), the concentration bears on the spell copy dnd5e creates: same identifier.
  const running = isSpell && Array.from(item.actor?.concentration?.items ?? []).some(i => (i === item)
    || (!!item.system.identifier && (i.system?.identifier === item.system.identifier)));
  // 0.20.0: a spell the engine will cast as a ritual by itself (out of combat, without a slot — even unprepared with Ritual Adept,
  // engine §139) is neither greyed out nor "unprepared" nor "no slot", and does not open the level drawer.
  const ritualCast = isSpell && !!activity && (ritualOf(r.activity ?? activity) === "ritual");
  const needsSlot = !ritualCast && !running && leveled && (r.activity ? slotted(r.activity)
    : acts.length ? (acts.some(slotted) && !acts.some(freeCast)) : !!CONFIG.DND5E.spellcasting[item.system.method]?.slots);
  const castsWithSlot = leveled && (r.activity ? slotted(r.activity) : acts.some(slotted));
  const uses = usesOf(r.activity) ?? usesOf(item) ?? (r.activity ? null : usesOf(activity));
  // 0.20.1: a weapon counts too (javelins, daggers) — thrown or dropped by darsh-loot, the last one stays on the sheet at 0 and the cell
  // still threw it. Not a natural weapon (Unarmed Strike, claws).
  const counted = (item.type === "consumable") || ((item.type === "weapon") && (item.system.type?.value !== "natural"));
  const quantity = counted ? (item.system.quantity ?? null) : null;
  const unprepared = isSpell && !ritualCast && !isSpellReady(item);
  const view = {
    ref, kind: r.activity ? "activity" : "item", item, activity: r.activity ?? null, primary: activity,
    name: r.activity ? `${item.name} : ${r.activity.name}` : item.name,
    // §72: a spell weapon's attack (Flame Blade) shows the spell's icon, not the generic one of its attack activity.
    img: packIcons.get(basicActionOf(item)) ?? ((r.activity && !spellWeaponsOf(actor).some(w => (w.itemId === item.id) && (w.activityId === r.activity.id)) && r.activity.img) || item.img),
    cost, spellLevel, needsSlot, uses, quantity, unprepared, moves,
    // §50: a free casting stays (Faithful Steed: Find Steed 1/long rest) — the click goes through dnd5e's activity
    // choice, where the engine takes it (its §230), instead of the level drawer which spends a slot.
    freeCast: leveled && !running && !r.activity && acts.some(freeCast),
    canUpcast: !ritualCast && castsWithSlot && !!item.system.canScale,
    ritualCast,
    concentration: !!(item.system.properties?.has?.("concentration") || activity?.duration?.concentration),
    ritual: !!item.system.properties?.has?.("ritual"),
    equipped: item.system.equipped ?? null,
    basic: isBasicAction(item),
    enchantments: enchantmentsOf(item),
    // 0.18.0: torch, lamp, lantern, candle — lit or not, time left (engine, SPEC §121).
    light: carriedLightOf(item)
  };
  // 0.35.0: the engine (≥ its §410) judges slots, uses, quantity and preparation itself, and the click opens its "Utiliser
  // quand même" window: its reasons are enough (ours duplicated them). Older engine: ours.
  view.reasons = engineState.resources ? [] : reasonsFor({ ...view, slots: ctx.slots });
  view.issues = engineState.issues ?? [];
  // Multiattack opened by the engine this turn: what remains to be played, what has nothing left.
  view.multi = ctx.multi?.left.has(item.uuid) ? "left" : ctx.multi?.spent.has(item.uuid) ? "spent" : null;
  view.upcast = view.canUpcast ? upcastOptions(ctx.slots, spellLevel) : [];
  return view;
}

/* -------------------------------------------- */
/*  Weapons                                     */
/* -------------------------------------------- */

/**
 * 0.20.3: the weapon's "off-hand" mode according to dnd5e (a Light weapon: "offhand", "thrown-offhand" for a thrown
 * weapon), or null — a weapon without this mode makes no off-hand attack.
 */
export function offhandMode(item) {
  const modes = (item?.system?.attackModes ?? []).map(m => m.value);
  return modes.includes("offhand") ? "offhand" : modes.includes("thrown-offhand") ? "thrown-offhand" : null;
}

/** The actor's weapons for the first filling of the weapon sets. */
export function weaponsOf(actor) {
  return (actor?.items ?? []).filter(i => i.type === "weapon").map(i => ({
    ref: `Item.${i.id}`,
    equipped: !!i.system.equipped,
    ranged: ["simpleR", "martialR"].includes(i.system.type?.value) || !!i.system.range?.long
  }));
}

/** Weapon set switches in progress, per actor: each one waits for the previous one. */
const equipping = new WeakMap();

/**
 * Switch from one weapon set to another: equips the items of the chosen set, unequips those of the other sets
 * (only them: the rest of the equipment is not touched). A single batched update.
 * §52: N sets; `released` — references taken out of the active set (removed, replaced): unequipped too.
 * One after the other for the same actor: the items only change here when the server answers, and a switch computed before that
 * answer compared with the earlier state — it sent nothing, and the first one stayed alone (set 1 displayed, set 2 in hand).
 */
export function equipWeaponSet(actor, sets, active, options={}) {
  const run = () => equipNow(actor, sets, active, options);
  // A failure of the previous one does not hold back the next; each caller only sees its own.
  const step = (equipping.get(actor) ?? Promise.resolve()).then(run, run);
  equipping.set(actor, step);
  return step;
}

async function equipNow(actor, sets, active, { released=[] }={}) {
  const idOf = r => r.split(".")[1];
  const want = new Set((sets[active] ?? []).filter(Boolean).map(idOf));
  const other = new Set([...sets.flatMap((set, s) => ((s === active) ? [] : set)), ...released].filter(Boolean).map(idOf));
  const updates = [];
  for ( const id of new Set([...want, ...other]) ) {
    const item = actor.items.get(id);
    if ( !item || !("equipped" in (item.system ?? {})) ) continue;
    const equipped = want.has(id);
    if ( item.system.equipped !== equipped ) updates.push({ _id: id, "system.equipped": equipped });
  }
  if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
}

/**
 * §82 (user's decision, 2026-12-01): for an actor, whether a weapon slot reference (`Item.<id>`) is a stack of two or more (two daggers on
 * one inventory line) — it may then sit in both hands of one weapon set.
 * @returns {(ref: string) => boolean}
 */
export function pairOf(actor) {
  return ref => {
    const id = ref?.startsWith?.("Item.") ? ref.split(".")[1] : null;
    const item = (id && !ref.includes(".Activity.")) ? actor?.items?.get(id) : null;
    return (Number(item?.system?.quantity) || 0) >= 2;
  };
}

/** §52: a two-handed weapon (dnd5e "two" property) — it takes both hands of a set. */
export function isTwoHanded(item) {
  return (item?.type === "weapon") && (item.system.properties?.has?.("two") === true);
}

/**
 * §52: what can be put in a weapon set, for the configuration window: the weapons (without the unarmed strike or the
 * basic actions the engine places) and shields; `extra(item)` adds others (a carried light source). By name.
 */
export function weaponSetCandidates(actor, extra=() => false) {
  return (actor?.items?.contents ?? Array.from(actor?.items ?? []))
    .filter(i => ((i.type === "weapon") && (i.system.identifier !== "unarmed-strike") && !isBasicAction(i))
      || ((i.type === "equipment") && (i.system.type?.value === "shield")) || extra(i))
    .sort((a, b) => a.name.localeCompare(b.name));
}
