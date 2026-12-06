/**
 * The extensions other modules registered through `api.ext` (core/extensions.mjs, docs/EXTENSION-API.md), as the components read
 * them: the one registry of this client, and one read per extension point. Every callback of an extension goes through
 * `registry.call` — a failing one is reported once and the component draws without it.
 */
import {
  createRegistry, actionRef, actionIdOf, isActionRef, tabKey, tabIdOf,
  normalizeZones, normalizeDecoration, mergeDecorations, normalizeActionState, normalizeMenu, BUTTON_SLOTS
} from "../core/extensions.mjs";
import { log } from "../shared.mjs";

export const registry = createRegistry({ warn: (message, err) => log.warn(message, err ?? "") });

const text = value => ((typeof value === "string") ? game.i18n.localize(value) : "");

/** The merged decoration of every decorator of a kind for this detail (skipping the ones already reported as failing). */
function decorate(kind, detail) {
  const entries = registry.list(kind);
  if ( !entries.length ) return null;
  const out = [];
  for ( const entry of entries ) {
    if ( registry.hasFailed(entry, "run") ) continue;
    out.push(normalizeDecoration(registry.call(entry, "run", [detail], null)));
  }
  return mergeDecorations(out);
}

/** Context menu entries of a kind for this detail, as Foundry's ContextMenu takes them. */
function menu(kind, detail) {
  const out = [];
  for ( const entry of registry.list(kind) ) {
    for ( const e of normalizeMenu(registry.call(entry, "run", [detail], [])) ) {
      out.push({
        label: text(e.label), icon: `<i class="${e.icon ?? "fa-solid fa-puzzle-piece"}"></i>`, group: "extension",
        visible: () => (e.visible ? !!registry.call({ ...entry, visible: e.visible }, "visible", [detail], false) : true),
        onClick: event => registry.call({ ...entry, onClick: e.onClick }, "onClick", [event, detail])
      });
    }
  }
  return out;
}

/* -------------------------------------------- */
/*  Bar                                         */
/* -------------------------------------------- */

/** The registered tabs shown for this actor: `[{ key, id, label, icon }]`. */
export function extTabsOf(actor) {
  const out = [];
  for ( const entry of registry.list("bar.tab") ) {
    if ( !registry.call(entry, "visible", [actor], true) ) continue;
    const label = text(registry.call(entry, "label", [actor], ""));
    if ( !label ) continue;
    out.push({ key: tabKey(entry.id), id: entry.id, label, icon: (typeof entry.icon === "string") ? entry.icon : null });
  }
  return out;
}

/** The zones of a registered tab for this actor (cells as references), or null when the tab is not there (any more). */
export function extZonesOf(tab, actor, refOf) {
  const entry = registry.get("bar.tab", tabIdOf(tab));
  if ( !entry || !registry.call(entry, "visible", [actor], true) ) return null;
  const raw = registry.call(entry, "zones", [actor], []);
  // A cell may be given as a document (an Item, an Activity, a Macro): its reference is taken here.
  const ref = c => ((c && (typeof c === "object")) ? refOf(c) : c);
  const toRefs = Array.isArray(raw) ? raw.map(z => ((z && (typeof z === "object") && Array.isArray(z.cells)) ? { ...z, cells: z.cells.map(ref) } : ref(z))) : raw;
  return normalizeZones(toRefs).map(z => ({ ...z, label: text(z.label) }));
}

/**
 * The view of a registered action, shaped like `cellView` gives one for an item (what `Bar.#cell` and the tooltip read), or null:
 * unknown action, or hidden for this actor.
 */
export function actionView(actor, ref) {
  const entry = registry.get("bar.action", actionIdOf(ref));
  if ( !entry ) return null;
  const state = normalizeActionState(registry.call(entry, "state", [actor], null));
  if ( state.hidden ) return null;
  const cost = ["action", "bonus", "reaction"].includes(entry.cost) ? entry.cost : null;
  return {
    ref, kind: "extension", ext: entry, name: text(registry.call(entry, "label", [actor], "")) || entry.id,
    img: (typeof entry.img === "string") ? entry.img : "icons/svg/item-bag.svg",
    icon: (typeof entry.icon === "string") ? entry.icon : null,
    item: null, activity: null, primary: null, cost, spellLevel: null, uses: null, quantity: null,
    reasons: [], issues: state.reasons, active: state.active, disabled: state.disabled, badge: state.badge,
    canUpcast: false, upcast: [], concentration: false, multi: null,
    hint: text(entry.tooltip)
  };
}

/** Run a registered action as a click on its cell. @returns {boolean} false when it is not registered (any more) */
export function useAction(actor, ref, event) {
  const entry = registry.get("bar.action", actionIdOf(ref));
  if ( !entry ) return false;
  registry.call(entry, "use", [actor, event]);
  return true;
}

/** The registered buttons of a slot shown for this actor: `[{ id, icon, tooltip, active }]`. */
export function extButtonsOf(slot, actor) {
  if ( !BUTTON_SLOTS.includes(slot) ) return [];
  const out = [];
  for ( const entry of registry.list("bar.button") ) {
    if ( (entry.slot !== slot) || !registry.call(entry, "visible", [actor], true) ) continue;
    out.push({
      id: entry.id, icon: entry.icon, tooltip: text(registry.call(entry, "tooltip", [actor], "")),
      active: !!registry.call(entry, "active", [actor], false)
    });
  }
  return out;
}

export function clickButton(id, actor, event) {
  const entry = registry.get("bar.button", id);
  if ( entry ) registry.call(entry, "onClick", [actor, event]);
}

/** Whether any cell decorator is registered (the Bar builds the public view of a cell only then). */
export const hasCellDecorators = () => registry.list("bar.decorator").length > 0;
export const decorateCell = detail => decorate("bar.decorator", detail);

/**
 * The use handlers, in order, on a click of a cell: the first that answers `true` (or a promise of it) has taken the click.
 * @returns {Promise<boolean>}
 */
export async function runUseHandlers(detail) {
  for ( const entry of registry.list("bar.useHandler") ) {
    let handled = false;
    try {
      handled = (await registry.call(entry, "run", [detail], false)) === true;
    } catch (err) {
      log.warn(`ext: bar.useHandler "${entry.id}" rejected`, err);
    }
    if ( handled ) return true;
  }
  return false;
}
export const hasUseHandlers = () => registry.list("bar.useHandler").length > 0;

/* -------------------------------------------- */
/*  Party                                       */
/* -------------------------------------------- */

/** The party after the registered member providers: each receives the list so far and gives the next one (actors only). */
export function extMembers(actors, context) {
  let list = actors;
  for ( const entry of registry.list("party.members") ) {
    const next = registry.call(entry, "run", [[...list], context], null);
    if ( Array.isArray(next) ) list = [...new Set(next.filter(a => a?.documentName === "Actor"))];
  }
  return list;
}

/** The companions of a member after the registered providers: tokens of the viewed scene, added to the built-in ones, no doubles. */
export function extCompanions(actor, members, base) {
  const entries = registry.list("party.companions");
  if ( !entries.length ) return base;
  const out = [...base];
  const seen = new Set(base.map(t => t.id));
  for ( const entry of entries ) {
    const more = registry.call(entry, "run", [actor, { members: [...members], companions: [...out] }], null);
    for ( const token of Array.isArray(more) ? more : [] ) {
      if ( (token?.documentName !== "Token") || !token.actor || seen.has(token.id) ) continue;
      seen.add(token.id);
      out.push(token);
    }
  }
  return out;
}

export const decorateMember = detail => decorate("party.decorator", detail);
export const partyMenu = detail => menu("party.menu", detail);

/* -------------------------------------------- */
/*  Initiative Strip                            */
/* -------------------------------------------- */

/** The entries left after the registered filters: one answering `false` hides the entry on this client (display only). */
export function extFriezeEntries(entries, combat) {
  const filters = registry.list("frieze.filter");
  if ( !filters.length ) return entries;
  return entries.filter(e => filters.every(entry => registry.call(entry, "run", [{ ...e, combat }], true) !== false));
}

export const decorateSlot = detail => decorate("frieze.decorator", detail);
export const friezeMenu = detail => menu("frieze.menu", detail);

/** The registered controls shown for this combat: `[{ id, icon, tooltip }]`. */
export function extControlsOf(combat) {
  const out = [];
  for ( const entry of registry.list("frieze.control") ) {
    if ( !registry.call(entry, "visible", [combat], true) ) continue;
    out.push({ id: entry.id, icon: entry.icon, tooltip: text(registry.call(entry, "tooltip", [combat], "")) });
  }
  return out;
}

export function clickControl(id, combat, event) {
  const entry = registry.get("frieze.control", id);
  if ( entry ) registry.call(entry, "onClick", [combat, event]);
}

/* -------------------------------------------- */
/*  Portraits                                   */
/* -------------------------------------------- */

export const hasPortraitDecorators = () => registry.list("portrait.decorator").length > 0;
export const decoratePortrait = detail => decorate("portrait.decorator", detail);

export { actionRef, isActionRef };
