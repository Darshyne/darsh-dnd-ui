# DAS · Combat UI — extension API (version 1)

DAS · Combat UI lets other modules add to its four components — the **Bar**, the **Party** column, the **Initiative Strip** and the
**portraits** — from their own code, without patching anything.

```js
const ext = game.modules.get("darsh-dnd-ui")?.api?.ext;
```

A complete example module that uses every extension point once is in
[`docs/examples/das-ui-extension-example/`](examples/das-ui-extension-example/): copy it into `Data/modules/` and read
`scripts/example.mjs`.

## The rules of the game

- **When to register.** `api.ext` exists from DAS · Combat UI's `init`. Register in your `setup` or `ready` hook (or any time
  later): the component concerned redraws by itself.
- **Check the version.** `ext.version` is `1`. Within a version there are only additions; a breaking change means a new number,
  announced one release ahead with console warnings. Write `if ( ext?.version !== 1 ) return;`.
- **Ids.** Everything you register has an id `"<your module id>.<name>"` (`"my-module.spells"`). Registering the same id again
  replaces the previous registration; `ext.unregister(id)` removes everything under that id.
- **Nothing is stored.** No registration is ever written to an actor, a combat or a setting. Disable your module and the
  interface is exactly as before. An extension tab is computed at each draw: nothing can be dragged into or out of it.
- **Your callbacks are isolated.** A registration with a wrong shape throws a `TypeError` at once (your bug, visible in your
  console). A callback that throws later is reported once in the console and skipped from then on until you register it again:
  the component draws without it.
- **Your callbacks are called often** (a cell decorator runs for every cell at every draw of the Bar): keep them cheap and
  synchronous, read documents, do not write. When your own state changes, call `ext.bar.refresh()` (or `ext.party.refresh()`…).
- **The interface decides no rule.** A cell is used through `activity.use()` / `item.use()`, where dnd5e and DAS · Core judge.
  An extension that wants a rule (skip a turn, spend a resource) does it itself, through Foundry's and dnd5e's own methods.
- **Texts** you give (`label`, `tooltip`, menu labels, tooltip lines) are shown as plain text and passed through
  `game.i18n.localize`: give a translated string or a key of your own lang files.

### What is public, what is not

Public and stable in version 1: the functions of `api.ext` listed below, the objects they pass to your callbacks, and these
selectors, for your own CSS and event listeners:

| Selector | What it is |
|---|---|
| `#ddu-bar`, `#ddu-party`, `#ddu-frieze` | the three components (each element lives for the whole session) |
| `.ddu-cell[data-ref]` | a cell of the Bar; `data-ref` is its reference, `ext.bar.resolve(ref)` gives its documents |
| `.ddu-party__member[data-actor-id]` (`[data-token-id]` for a companion) | a member of the Party column |
| `.ddu-frieze__slot[data-combatant-id]` | a slot of the Initiative Strip |
| `.ddu-portrait` | a portrait |
| `.ddu-ext-badge`, `.ddu-ext-button`, `.ddu-ext-control`, `--ddu-ext-color` | what your extensions add |

Example — a range outline while a cell is hovered needs no extension point:

```js
document.getElementById("ddu-bar").addEventListener("pointerover", event => {
  const ref = event.target.closest?.(".ddu-cell[data-ref]")?.dataset.ref;
  const { item, activity } = ext.bar.resolve(ref) ?? {};
  // … draw your outline for `activity ?? item`
});
```

Everything else is private and may change in any release: the other properties of `api` (`api.bar`, `api.party`… are the
component instances, for DAS's own modules), the layout stored in actor flags, the other CSS classes and `data-` attributes, the
structure of the HTML inside a cell or a portrait.

## Common functions

| Function | |
|---|---|
| `ext.version` | `1` |
| `ext.unregister(id)` | removes everything registered under this id; `true` when something was removed |
| `ext.refresh()` | redraws every component (`ext.bar.refresh()`, `ext.party.refresh()`, `ext.frieze.refresh()`, `ext.portrait.refresh()` for one) |
| `ext.list()` | the ids registered, by kind (for debugging) |

### Decorations

Every `registerDecorator(id, fn, { order })` callback receives a detail object and returns `null` (nothing) or a decoration:

```js
{
  classes: ["my-module-low"],          // CSS classes added to the element — style them in your own CSS
  color: "#b8433a",                    // a CSS colour, published on the element as --ddu-ext-color
  tooltip: ["Exhaustion 2"],           // lines added to the tooltip
  badges: [{                           // small marks in a corner
    text: "3",                         // and / or icon: "fa-solid fa-fire", or img: "icons/…"
    corner: "br",                      // "tl" (default), "tr", "bl", "br"
    tooltip: "3 left",                 // not on a Bar cell (the cell has its own tooltip: use `tooltip` above)
    color: "#f80",
    cls: "my-module-badge",
    onClick: (event, detail) => {}     // not on a Bar cell (the cell takes the click)
  }],
  hide: ["death"]                      // portraits only: "hp", "ward", "climb", "death"
}
```

Several decorators add up; for `color`, the last one wins. Anything else in the object is ignored.

## The Bar — `ext.bar`

### `registerTab(spec)`

A tab after the built-in ones, computed at each draw.

| Field | |
|---|---|
| `id` | required |
| `label` | required — a string, or `actor => string` |
| `zones(actor)` | required — what the tab shows (below) |
| `visible(actor)` | optional — `false` hides the tab for this actor |
| `icon` | optional — Font Awesome classes, shown before the label |
| `order` | optional number — lower first among extension tabs |

`zones` returns either a flat list of cells (one zone), or a list of zones drawn side by side:

```js
zones: actor => [
  { id: "cantrips", label: "Cantrips", cells: [...] },
  { id: "level1", label: "Level 1", cells: [...], columns: 4 }   // columns: optional, else just enough for the rows shown
]
```

A cell is an `Item` of the actor, one of its activities, a `Macro`, a reference string (`"Item.<id>"`,
`"Item.<id>.Activity.<id>"`, `"Macro.<id>"`, `ext.bar.actionRef(id)`), or `null` for an empty place. Cells behave like the
built-in ones: same greying, same tooltip, same level drawer, same right-click menu (without « Remove »). Limits: 12 zones,
240 cells. The tab chosen is not remembered when the Bar switches to another character.

### `registerAction(spec)`

A cell that is not an item of the sheet. Put it in a tab with `ext.bar.actionRef(id)`.

| Field | |
|---|---|
| `id`, `label` | required (`label`: string or `actor => string`) |
| `use(actor, event)` | required — the click |
| `img` or `icon` | an image path, or Font Awesome classes |
| `tooltip` | a line of description |
| `cost` | `"action"`, `"bonus"` or `"reaction"`: the cell follows the Bar's cost filters and shows the cost's colour (display only — nothing is spent for you) |
| `state(actor)` | optional — `{ hidden, disabled, reasons: [strings], active, badge }`; a disabled cell stays clickable, like every cell of the Bar |

### `registerButton(spec)`

A small round button: `slot: "portrait"` (beside the portrait, default) or `slot: "end"` (under the Rest / End turn circle).
Fields: `id`, `icon`, `tooltip` (string or `actor => string`), `onClick(actor, event)`; optional `visible(actor)`,
`active(actor)` (lit), `order`.

### `registerDecorator(id, fn)`

`fn(cell)` is called for every cell drawn and returns a [decoration](#decorations). `cell`:

```js
{ actor, ref, kind,            // kind: "item", "activity", "macro" or "extension"
  item, activity,              // the documents (null for a macro or a registered action)
  name, cost, spellLevel,      // cost: "action" | "bonus" | "reaction" | "other" | null
  uses: { value, max } | null, quantity, disabled,
  tab, container }             // where it is drawn
```

A badge with `replaces: "uses"` takes the place of the built-in uses / quantity badge (bottom right).

### `registerUseHandler(id, fn)`

`fn(use)` runs before the Bar handles a click on a cell (item, activity or macro cells of the grid; not the weapon slots, not the
keyboard shortcuts, not `ext.bar.use`). `use` is the `cell` object above plus `event` and
`upcast: [{ key, level, pact, value, max }]` (the slot levels the spell can be cast with, empty otherwise).

Return `true` (or a promise of it) to take the click: the Bar stops there, and you finish with `ext.bar.use(ref, { slot })`
when you are ready. Return anything else to let the next handler, then the Bar, go on. Handlers run in `order`, then in
registration order; the first that takes the click wins.

### `choose({ title, options, anchor })`

Opens the Bar's own drawer on your options and returns a promise: the `id` of the option chosen, or `null` — drawer closed
without a choice (click elsewhere, the Bar redrawn), or no drawer possible (Bar hidden or collapsed, no valid option). On
`null`, do nothing or ask your own way.

```js
const type = await ext.bar.choose({
  title: "Damage type",
  anchor: use.ref,                                   // the cell the drawer opens above (optional)
  options: [{ id: "fire", label: "Fire", icon: "fa-solid fa-fire", color: "#e25822", hint: "…", disabled: false }]
});
```

An option needs `id` and `label`; `img`, `icon`, `hint` (tooltip), `color` and `disabled` are optional. 24 options at most.

### Also

| Function | |
|---|---|
| `actionRef(id)` | the cell reference of a registered action |
| `resolve(ref)` | `{ item, activity }` or `{ macro }` for a reference of the actor shown, or `null` |
| `use(ref, { slot, event })` | uses a cell as a click would, without the use handlers; `slot` is a key of `upcast`. `false` when the cell does not exist for the actor shown |
| `current()` | `{ actor, tab, visible }` of the Bar right now |

## The Party column — `ext.party`

| Function | |
|---|---|
| `registerMembers(id, fn)` | `fn(actors, { mode, connectedOnly })` receives the party so far and returns the party you want (an array of `Actor`): add, remove, reorder. The GM's manual order still applies on top |
| `registerCompanions(id, fn)` | `fn(actor, { members, companions })` returns `TokenDocument`s of the viewed scene to show as companions of this member, added to the built-in ones (summons, owned creatures) |
| `registerDecorator(id, fn)` | `fn({ actor, token, companion, combatant })` returns a [decoration](#decorations): classes and colour on the member, badges on its frame |
| `registerMenu(id, fn)` | `fn({ actor, token, companion })` returns entries added to the right-click menu: `[{ label, icon, onClick(event, detail), visible(detail) }]` |

## The Initiative Strip — `ext.frieze`

| Function | |
|---|---|
| `registerDecorator(id, fn)` | `fn({ combatant, combat, active, played })` returns a [decoration](#decorations); `color` becomes the border colour of the card |
| `registerFilter(id, fn)` | `fn({ combatant, combat, index, active, played })`: return `false` to hide this entry **on this client** — display only, the combat is untouched |
| `registerControl(spec)` | a button after the built-in controls: `id`, `icon`, `tooltip` (string or `combat => string`), `onClick(combat, event)`; optional `visible(combat)`, `order` |
| `registerMenu(id, fn)` | `fn({ combatant, combat })` returns entries added to the right-click menu of a slot (same shape as the Party's) |

## The portraits — `ext.portrait`

`registerDecorator(id, fn)`: `fn({ actor, token, shape, where })` returns a [decoration](#decorations) for a portrait wherever
it is shown — `where` is `"bar"`, `"party"`, `"frieze"` or `"preview"`, `shape` is `"round"` or `"card"`. `hide` removes parts
of the portrait for this client: `"hp"` (numbers or tier label), `"ward"`, `"climb"`, `"death"` (death saves). Portraits are
refreshed when their actor, its effects or its token change; call `ext.portrait.refresh()` when your own state changes.

## Not in version 1

- Dragging extension cells into the built-in containers or the Custom tab.
- Filtering or re-sorting the built-in containers and tabs (make your own tab instead).
- A hook at each draw.

Open an issue on the repository if you need one of these, with the use case.
