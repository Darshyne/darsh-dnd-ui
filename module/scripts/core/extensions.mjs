/**
 * The public extension API of DAS · Combat UI (`game.modules.get("darsh-dnd-ui").api.ext`, docs/EXTENSION-API.md): what another module
 * registers to add to the Bar, the Party column, the Initiative Strip and the portraits, without a line of its code in this module.
 *
 * Pure (tested by Vitest): the registry, the validation of what is registered, the clean-up of what a callback returns, and the API
 * object itself, built around a `host` that the runtime supplies (redraw, resolve a reference, open the choice drawer).
 *
 * Nothing registered is ever written to a document: an extension that goes away leaves the components exactly as they were.
 * Every callback of an extension runs through `registry.call`: an error is reported once and the component draws without it.
 */

/** Version of the extension API. Additions only within a version; a break means a new number. */
export const EXT_VERSION = 1;

const fn = v => typeof v === "function";
const str = v => (typeof v === "string") && (v.length > 0);

/**
 * What can be registered: `spec` kinds take an object, `fn` kinds take `(id, callback)`.
 * `needs` : fields that must be functions; `text` : fields that must be a non-empty string (or a function returning one when listed in
 * `lazy`); `component` : what is redrawn when the registration changes.
 */
export const EXT_KINDS = Object.freeze({
  "bar.tab": { component: "bar", shape: "spec", needs: ["zones"], text: ["label"], lazy: ["label"], optional: ["visible"] },
  "bar.action": { component: "bar", shape: "spec", needs: ["use"], text: ["label"], lazy: ["label"], optional: ["state"] },
  "bar.button": { component: "bar", shape: "spec", needs: ["onClick"], text: ["icon", "tooltip"], lazy: ["tooltip"], optional: ["visible", "active"] },
  "bar.decorator": { component: "bar", shape: "fn" },
  "bar.useHandler": { component: "bar", shape: "fn" },
  "party.members": { component: "party", shape: "fn" },
  "party.companions": { component: "party", shape: "fn" },
  "party.decorator": { component: "party", shape: "fn" },
  "party.menu": { component: "party", shape: "fn" },
  "frieze.decorator": { component: "frieze", shape: "fn" },
  "frieze.filter": { component: "frieze", shape: "fn" },
  "frieze.control": { component: "frieze", shape: "spec", needs: ["onClick"], text: ["icon", "tooltip"], lazy: ["tooltip"], optional: ["visible"] },
  "frieze.menu": { component: "frieze", shape: "fn" },
  "portrait.decorator": { component: "portrait", shape: "fn" }
});

/** Where a Bar button can go: around the portrait, or around the Rest / End turn circle. */
export const BUTTON_SLOTS = Object.freeze(["portrait", "end"]);

/** An extension id: `<module id>.<name>` — the module id as Foundry writes it, then a name of letters, digits, `_` or `-`. */
const ID = /^[a-z0-9][a-z0-9_-]*\.[A-Za-z0-9][A-Za-z0-9_-]*$/;
export const isExtId = id => (typeof id === "string") && (id.length <= 96) && ID.test(id);

/**
 * Check what is registered and give back the entry to keep. Throws a `TypeError` that names the fault: a wrong registration is the
 * extension author's bug, to be seen at once in their console (unlike a callback failing later, which never breaks a component).
 * @param {string} kind   A key of EXT_KINDS.
 * @param {object} spec   `{ id, … }` ; for an `fn` kind, `{ id, run }`.
 * @returns {object}      A frozen copy.
 */
export function validateSpec(kind, spec) {
  const rule = EXT_KINDS[kind];
  const fail = why => { throw new TypeError(`darsh-dnd-ui | api.ext: ${kind} — ${why}`); };
  if ( !rule ) fail("unknown kind");
  if ( !spec || (typeof spec !== "object") ) fail("an object is expected");
  if ( !isExtId(spec.id) ) fail(`"${String(spec.id)}" is not a valid id (expected "<module id>.<name>")`);
  if ( rule.shape === "fn" ) {
    if ( !fn(spec.run) ) fail(`${spec.id}: a function is expected`);
    return Object.freeze({ id: spec.id, run: spec.run, order: Number(spec.order) || 0 });
  }
  for ( const key of rule.needs ?? [] ) if ( !fn(spec[key]) ) fail(`${spec.id}: "${key}" must be a function`);
  for ( const key of rule.optional ?? [] ) if ( (spec[key] !== undefined) && !fn(spec[key]) ) fail(`${spec.id}: "${key}" must be a function`);
  for ( const key of rule.text ?? [] ) {
    const lazy = rule.lazy?.includes(key) && fn(spec[key]);
    if ( !lazy && !str(spec[key]) ) fail(`${spec.id}: "${key}" must be a non-empty string`);
  }
  if ( (kind === "bar.button") && !BUTTON_SLOTS.includes(spec.slot ?? "portrait") ) fail(`${spec.id}: "slot" must be one of ${BUTTON_SLOTS.join(", ")}`);
  const out = { ...spec, order: Number(spec.order) || 0 };
  if ( kind === "bar.button" ) out.slot = spec.slot ?? "portrait";
  return Object.freeze(out);
}

/**
 * The registry of extensions.
 * @param {object} [options]
 * @param {(message: string, error?: Error) => void} [options.warn]  Where a failing callback is reported (once per entry and callback).
 */
export function createRegistry({ warn = () => {} } = {}) {
  /** @type {Map<string, Map<string, object>>} */
  const store = new Map(Object.keys(EXT_KINDS).map(kind => [kind, new Map()]));
  const listeners = new Set();
  const failed = new Set();
  let seq = 0;

  const notify = kind => {
    for ( const listener of listeners ) {
      try { listener(EXT_KINDS[kind].component, kind); } catch (err) { warn("ext: a change listener failed", err); }
    }
  };

  return {
    /** Register (or replace, same kind and id). @returns {string} the id */
    add(kind, spec) {
      const entry = validateSpec(kind, spec);
      store.get(kind).set(entry.id, Object.freeze({ ...entry, kind, seq: seq++ }));
      for ( const key of failed ) if ( key.startsWith(`${kind}|${entry.id}|`) ) failed.delete(key);
      notify(kind);
      return entry.id;
    },
    /** Remove what was registered under this id — of one kind, or of every kind. @returns {boolean} whether something went */
    remove(id, kind = null) {
      let gone = false;
      for ( const [k, entries] of store ) {
        if ( kind && (k !== kind) ) continue;
        if ( entries.delete(id) ) { gone = true; notify(k); }
      }
      return gone;
    },
    /** Entries of a kind: by `order`, then in the order they were registered. */
    list(kind) {
      return [...(store.get(kind)?.values() ?? [])].sort((a, b) => (a.order - b.order) || (a.seq - b.seq));
    },
    get(kind, id) {
      return store.get(kind)?.get(id) ?? null;
    },
    /** Every id registered, by kind (for `api.ext.list()`). */
    ids() {
      return Object.fromEntries([...store].map(([kind, entries]) => [kind, [...entries.keys()]]));
    },
    /**
     * Run a callback of an entry. An error never leaves: it is reported once, and `fallback` is the answer.
     * A string (or anything else) where a function could be is returned as is: `label` may be either.
     */
    call(entry, key, args = [], fallback = undefined) {
      const value = entry?.[key];
      if ( value === undefined ) return fallback;
      if ( !fn(value) ) return value;
      try {
        const out = value(...args);
        return (out === undefined) ? fallback : out;
      } catch (err) {
        const mark = `${entry.kind}|${entry.id}|${key}`;
        if ( !failed.has(mark) ) {
          failed.add(mark);
          warn(`ext: ${entry.kind} "${entry.id}" failed in ${key}() — ignored from now on until it is registered again`, err);
        }
        return fallback;
      }
    },
    /** A callback already reported as failing (skipped by the components that would call it for every cell). */
    hasFailed(entry, key) {
      return failed.has(`${entry.kind}|${entry.id}|${key}`);
    },
    /** `listener(component, kind)` after each change. @returns {() => void} to stop listening */
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

/* -------------------------------------------- */
/*  References                                  */
/* -------------------------------------------- */

/** A registered Bar action as a cell reference: `Ext.<id>`. */
export const actionRef = id => `Ext.${id}`;
export const isActionRef = ref => (typeof ref === "string") && ref.startsWith("Ext.");
export const actionIdOf = ref => (isActionRef(ref) ? ref.slice(4) : null);

/** A registered tab as the Bar's tab key: `ext:<id>`. */
export const tabKey = id => `ext:${id}`;
export const isExtTab = tab => (typeof tab === "string") && tab.startsWith("ext:");
export const tabIdOf = tab => (isExtTab(tab) ? tab.slice(4) : null);

/* -------------------------------------------- */
/*  What a callback returns, cleaned            */
/* -------------------------------------------- */

const MAX_ZONES = 12;
const MAX_CELLS = 240;
const ZONE_ID = /^[A-Za-z0-9_-]{1,48}$/;

/**
 * The zones of a registered tab. A callback may return a flat list of references (one zone) or a list of zones
 * `{ id, label, cells, columns }`; a cell is a reference (`Item.<id>`, `Item.<id>.Activity.<id>`, `Macro.<id>`, `Ext.<id>`) or `null`
 * (an empty place).
 * @returns {{id: string, label: string, cells: (string|null)[], columns: number|null}[]}
 */
export function normalizeZones(raw) {
  if ( !Array.isArray(raw) ) return [];
  const flat = raw.every(x => (x === null) || (typeof x === "string"));
  const zones = flat ? [{ id: "main", cells: raw }] : raw;
  const out = [];
  const seen = new Set();
  let budget = MAX_CELLS;
  for ( const [index, zone] of zones.entries() ) {
    if ( out.length >= MAX_ZONES ) break;
    if ( !zone || (typeof zone !== "object") || !Array.isArray(zone.cells) ) continue;
    let id = ZONE_ID.test(String(zone.id ?? "")) ? String(zone.id) : `zone${index + 1}`;
    while ( seen.has(id) ) id = `${id}_`;
    seen.add(id);
    const cells = zone.cells.map(c => (str(c) ? c : null)).slice(0, Math.max(0, budget));
    budget -= cells.length;
    const columns = Number.isInteger(zone.columns) ? Math.max(1, Math.min(24, zone.columns)) : null;
    out.push({ id, label: str(zone.label) ? zone.label.slice(0, 60) : "", cells, columns });
  }
  return out;
}

/** Columns of a zone drawn on `rows` rows: what the zone asks, else just enough for its cells. */
export function zoneColumns(count, rows, columns = null) {
  if ( Number.isInteger(columns) && (columns > 0) ) return columns;
  return Math.max(1, Math.ceil(Math.max(0, count) / Math.max(1, rows)));
}

const CLASS = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;
const ICON = /^[A-Za-z0-9_\- ]{1,80}$/;
/** A CSS colour as written by hand: no `url(`, no `;`, no braces. */
const COLOR = /^[#A-Za-z0-9(),.%\s/-]{1,80}$/;
export const isSafeColor = v => (typeof v === "string") && COLOR.test(v) && !/url|expression|image/i.test(v);

export const BADGE_CORNERS = Object.freeze(["tl", "tr", "bl", "br"]);
/** Parts of a portrait a decorator may hide. */
export const PORTRAIT_PARTS = Object.freeze(["hp", "ward", "climb", "death"]);

function normalizeBadge(raw) {
  if ( !raw || (typeof raw !== "object") ) return null;
  const badge = {
    text: (raw.text === undefined || raw.text === null) ? null : String(raw.text).slice(0, 12),
    icon: (str(raw.icon) && ICON.test(raw.icon)) ? raw.icon : null,
    img: str(raw.img) ? raw.img : null,
    tooltip: str(raw.tooltip) ? raw.tooltip : null,
    cls: (str(raw.cls) && CLASS.test(raw.cls)) ? raw.cls : null,
    color: isSafeColor(raw.color) ? raw.color : null,
    corner: BADGE_CORNERS.includes(raw.corner) ? raw.corner : "tl",
    replaces: (raw.replaces === "uses") ? "uses" : null,
    onClick: fn(raw.onClick) ? raw.onClick : null
  };
  return (badge.text !== null || badge.icon || badge.img) ? badge : null;
}

/**
 * What a decorator returns, cleaned: `{ classes, badges, tooltip, color, hide }`. Anything else it returns is dropped.
 * - `classes` : CSS classes added to the element (your own, styled by your own CSS);
 * - `badges`  : `{ text | icon | img, tooltip, cls, color, corner, replaces, onClick }`;
 * - `tooltip` : lines added to the tooltip (plain text);
 * - `color`   : a CSS colour, published on the element as `--ddu-ext-color` (the Initiative Strip draws its border with it);
 * - `hide`    : parts hidden (portraits: PORTRAIT_PARTS).
 */
export function normalizeDecoration(raw) {
  const empty = { classes: [], badges: [], tooltip: [], color: null, hide: [] };
  if ( !raw || (typeof raw !== "object") ) return empty;
  const list = v => (Array.isArray(v) ? v : (v === undefined || v === null) ? [] : [v]);
  return {
    classes: list(raw.classes).filter(c => str(c) && CLASS.test(c)).slice(0, 12),
    badges: list(raw.badges).map(normalizeBadge).filter(Boolean).slice(0, 6),
    tooltip: list(raw.tooltip).filter(str).map(s => s.slice(0, 300)).slice(0, 8),
    color: isSafeColor(raw.color) ? raw.color : null,
    hide: list(raw.hide).filter(str)
  };
}

/** Several decorations as one: lists joined, the last colour wins. */
export function mergeDecorations(list) {
  const out = { classes: [], badges: [], tooltip: [], color: null, hide: [] };
  for ( const d of list ) {
    if ( !d ) continue;
    out.classes.push(...d.classes);
    out.badges.push(...d.badges);
    out.tooltip.push(...d.tooltip);
    out.hide.push(...d.hide);
    if ( d.color ) out.color = d.color;
  }
  out.classes = [...new Set(out.classes)];
  out.hide = [...new Set(out.hide)];
  return out;
}

export const isEmptyDecoration = d => !d || !(d.classes.length || d.badges.length || d.tooltip.length || d.color || d.hide.length);

/** The state of a registered action, as its `state()` gives it. */
export function normalizeActionState(raw) {
  const s = (raw && (typeof raw === "object")) ? raw : {};
  return {
    hidden: !!s.hidden,
    disabled: !!s.disabled,
    active: !!s.active,
    reasons: (Array.isArray(s.reasons) ? s.reasons : []).filter(str).map(r => r.slice(0, 200)).slice(0, 6),
    badge: (s.badge === undefined || s.badge === null || s.badge === "") ? null : String(s.badge).slice(0, 8)
  };
}

/**
 * The options of a choice drawer: `{ id, label, img, icon, hint, color, disabled }`; an option without `id` or `label`, or with an id
 * already seen, is dropped.
 */
export function normalizeOptions(raw) {
  const out = [];
  const seen = new Set();
  for ( const o of Array.isArray(raw) ? raw : [] ) {
    if ( !o || (typeof o !== "object") ) continue;
    const id = (typeof o.id === "number") ? String(o.id) : o.id;
    if ( !str(id) || seen.has(id) || !str(o.label) ) continue;
    seen.add(id);
    out.push({
      id, value: o.id, label: o.label.slice(0, 60),
      img: str(o.img) ? o.img : null,
      icon: (str(o.icon) && ICON.test(o.icon)) ? o.icon : null,
      hint: str(o.hint) ? o.hint.slice(0, 200) : null,
      color: isSafeColor(o.color) ? o.color : null,
      disabled: !!o.disabled
    });
    if ( out.length >= 24 ) break;
  }
  return out;
}

/** Context menu entries from an extension: `{ label, icon, onClick, visible }` — `label` and `onClick` required. */
export function normalizeMenu(raw) {
  return (Array.isArray(raw) ? raw : []).filter(e => e && str(e.label) && fn(e.onClick)).slice(0, 12).map(e => ({
    label: e.label,
    icon: (str(e.icon) && ICON.test(e.icon)) ? e.icon : null,
    onClick: e.onClick,
    visible: fn(e.visible) ? e.visible : null
  }));
}

/* -------------------------------------------- */
/*  The API object                              */
/* -------------------------------------------- */

/**
 * The public object, `api.ext`. Everything on it is the promise of version EXT_VERSION (tests/extensions.test.mjs holds its shape).
 * @param {ReturnType<typeof createRegistry>} registry
 * @param {object} host   Supplied by the runtime, each optional (a missing one answers null):
 *   `refresh(component|null)`, `resolve(ref)`, `use(ref, options)`, `choose(options)`, `current()`.
 */
export function createExtApi(registry, host = {}) {
  const spec = kind => s => registry.add(kind, s);
  const callback = kind => (id, run, options = {}) => registry.add(kind, { id, run, order: options?.order });
  const refresh = component => () => { host.refresh?.(component); };
  const deep = o => {
    for ( const v of Object.values(o) ) if ( v && (typeof v === "object") ) deep(v);
    return Object.freeze(o);
  };
  return deep({
    version: EXT_VERSION,
    /** Remove everything registered under this id. */
    unregister: id => registry.remove(id),
    /** Redraw every component. */
    refresh: refresh(null),
    /** What is registered, by kind. */
    list: () => registry.ids(),
    bar: {
      registerTab: spec("bar.tab"),
      registerAction: spec("bar.action"),
      registerButton: spec("bar.button"),
      registerDecorator: callback("bar.decorator"),
      registerUseHandler: callback("bar.useHandler"),
      /** The cell reference of a registered action, to put in a tab's zones. */
      actionRef,
      /** `{ item, activity, macro }` for a cell reference of the actor shown, or null. */
      resolve: ref => host.resolve?.(ref) ?? null,
      /** Use a cell as a click would, without the use handlers. `{ slot, event }`. */
      use: (ref, options = {}) => host.use?.(ref, options) ?? false,
      /** Open the Bar's drawer on your own options; resolves to the chosen option's id, or null. */
      choose: (options = {}) => Promise.resolve(host.choose?.(options) ?? null),
      /** `{ actor, tab, visible }` of the Bar right now. */
      current: () => host.current?.() ?? { actor: null, tab: null, visible: false },
      refresh: refresh("bar")
    },
    party: {
      registerMembers: callback("party.members"),
      registerCompanions: callback("party.companions"),
      registerDecorator: callback("party.decorator"),
      registerMenu: callback("party.menu"),
      refresh: refresh("party")
    },
    frieze: {
      registerDecorator: callback("frieze.decorator"),
      registerFilter: callback("frieze.filter"),
      registerControl: spec("frieze.control"),
      registerMenu: callback("frieze.menu"),
      refresh: refresh("frieze")
    },
    portrait: {
      registerDecorator: callback("portrait.decorator"),
      refresh: refresh("portrait")
    }
  });
}

/** The shape of `api.ext`: every public name, by group. A test compares it to the object built — change both on purpose only. */
export const EXT_SURFACE = Object.freeze({
  "": ["bar", "frieze", "list", "party", "portrait", "refresh", "unregister", "version"],
  bar: ["actionRef", "choose", "current", "refresh", "registerAction", "registerButton", "registerDecorator", "registerTab", "registerUseHandler", "resolve", "use"],
  party: ["refresh", "registerCompanions", "registerDecorator", "registerMembers", "registerMenu"],
  frieze: ["refresh", "registerControl", "registerDecorator", "registerFilter", "registerMenu"],
  portrait: ["refresh", "registerDecorator"]
});
