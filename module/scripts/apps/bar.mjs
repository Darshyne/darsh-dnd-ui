/**
 * The Bar: BG3-style bottom HUD (SPEC §5).
 *
 *   [d20] (portrait) [weapons] | filters above         | grid of containers + red bars      | [lock + −] (End turn)
 *                              | tabs below                                               |
 *
 * DOM component placed in #ui-bottom. Every action goes through the system: `activity.use()` / `item.use()`
 * (the combat engine hooks in there), `combat.nextTurn()`, `actor.shortRest()`… The layout (cells,
 * widths, rows, weapon sets) is an actor flag, changed by drag and drop.
 */
import { Portrait } from "./portrait.mjs";
import { D20Panel } from "./d20.mjs";
import { shortTooltip } from "./tooltip.mjs";
import {
  CONTAINERS, TABS, tabContainer, normalize, columnsOf, populate, populateTab, retab, cleanup, withdrawRefs, VERSION,
  setRows, setWeapon, setActiveWeapons, seedWeapons, restoreLost, unpair,
  heldHands, cycleWeaponKey
} from "../core/layout.mjs";
import { roman, matchesFilter, countBadge } from "../core/cells.mjs";
import { hiddenCount, shownRefs, cellsToDraw, unpreparedButton, toggleUnprepared } from "./bar-unprepared.mjs";
import { rememberedTab, rememberTab } from "../core/bar-tab.mjs";
import {
  refOf, resolveRef, validRefs, inactiveRefs, autoEntries, tabRefs, classLabel, slotsOf, hasCantrips, classResources,
  cellView, castActivityOf, weaponsOf, tabOf, offhandMode, pairOf
} from "../adapter/items.mjs";
import { iconEffectsOf } from "../adapter/actor.mjs";
import { hpMenuAnchor } from "../core/hp-adjust.mjs";
import { isGone, layoutHost, readLayout, writeLayout } from "../adapter/forms.mjs";
import { matcherFor, equipActive } from "../adapter/weapon-return.mjs";
import { viewedCombat, nameFor } from "../adapter/combat.mjs";
import { combatantOf, currentActor } from "../adapter/party.mjs";
import { stateOfWays, onlyFreeCast } from "../adapter/castings.mjs";
import { budgetOf, movementOf, multiattackOf, lightOf, carriedLightOf, toggleLight, sneakingOf, toggleSneak, climbOf, useFromBar, potionOf, engineUsage, basicActionOf } from "../adapter/engine.mjs";
import { climbButtonShown, ringTooltip } from "../core/climb.mjs";
import { WeaponSetsConfig } from "./weapon-sets.mjs";
import {
  extTabsOf, extZonesOf, actionView, useAction, extButtonsOf, clickButton, hasCellDecorators, decorateCell, hasUseHandlers,
  runUseHandlers, isActionRef
} from "../adapter/extensions.mjs";
import { isExtTab, zoneColumns } from "../core/extensions.mjs";
import { badgeHTML } from "./ext-dom.mjs";
import { BarPopups } from "./bar-popups.mjs";
import { BarHP } from "./bar-hp.mjs";
import { BarWeapons } from "./bar-weapons.mjs";
import { BarDrag } from "./bar-drag.mjs";
import { BarTooltips } from "./bar-tooltips.mjs";
import { BarMenu } from "./bar-menu.mjs";
import { MODULE_ID, loc, setting } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** Keys of the first 12 cells of the Custom tab (BG3: 1 – 0, -, =). */
export const CUSTOM_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];

export class Bar {
  constructor() {
    this.element = document.createElement("section");
    this.element.id = "ddu-bar";
    this.element.className = "ddu-bar";
    this.element.hidden = true;
    this.actor = null;
    this.portrait = null;
    this.tab = "default";
    this.filter = null;
    this.layout = null;
    this.drag = null;          // { kind: "cell"|"weapon", container, index, set, hand, ref }
    this.dropped = false;
    this.d20 = new D20Panel(this);
    this.#listen();
  }

  attach() {
    const host = document.getElementById("ui-bottom") ?? document.getElementById("interface") ?? document.body;
    host.prepend(this.element);
    this.menu ??= this.#menus.create();
  }

  scheduleRender = foundry.utils.debounce(() => this.render(), 40);

  /* -------------------------------------------- */
  /*  Families (each in its own file)             */
  /* -------------------------------------------- */

  /** What the families may ask of the Bar's private side: `update` shows a new layout at once and writes it, `save` only writes it. */
  #host = { update: layout => this.#update(layout), save: layout => this.#save(layout) };

  /** The drawers: slot levels, potion, rest, climbing, another module's options (bar-popups.mjs). */
  #popups = new BarPopups(this);

  /** Hit points: the GM's heal and kill buttons, the HP drawer of the portrait (bar-hp.mjs). */
  #hp = new BarHP(this, this.#popups);

  /** The weapon sets: their drawing, slots, rotation, ammunition (bar-weapons.mjs). */
  #weapons = new BarWeapons(this, this.#popups, this.#host);

  /** Rearranging with the mouse: the red bars, drag and drop (bar-drag.mjs). */
  #dnd = new BarDrag(this, this.#weapons, this.#host);

  /** Hovering a cell: the cost preview, the full tooltip with Alt or pinned (bar-tooltips.mjs). */
  #tooltips = new BarTooltips(this);

  /** The right-click menu of the cells and the weapon slots (bar-menu.mjs). */
  #menus = new BarMenu(this, this.#weapons, this.#tooltips, this.#host);

  /* -------------------------------------------- */
  /*  Data                                        */
  /* -------------------------------------------- */

  /** Displayed actor: the controlled token (if owned, or GM), otherwise their character. */
  #pickActor() {
    const actor = currentActor();
    if ( !actor ) return null;
    if ( !(game.user.isGM || actor.testUserPermission(game.user, "OBSERVER")) ) return null;
    if ( !["character", "npc"].includes(actor.type) ) return null;
    return actor;
  }

  /** Can act and rearrange: owner of the displayed actor and of the one carrying the layout. */
  get canEdit() {
    return !!this.actor?.isOwner && (this.host?.host?.isOwner ?? true);
  }

  get locked() {
    return !!this.layout?.locked || (!game.user.isGM && setting("barLockPlayers"));
  }

  /**
   * Can change the icon layout: neither lock nor read only. The lock freezes everything (user
   * request, 2026-09-27): drag, drop, remove, red bars. Using cells, switching weapon
   * sets and the number of rows remain free.
   */
  get canArrange() {
    return this.canEdit && !this.locked;
  }

  /**
   * Reads the layout, removes what no longer exists, places the new things; saves if needed. A transformed
   * actor has its own per form, stored on the original actor (adapter/forms.mjs).
   */
  #loadLayout(actor) {
    let layout = normalize(readLayout(this.host));
    let dirty = false;
    const c = cleanup(layout, validRefs(actor));
    if ( c.changed ) { layout = c.layout; dirty = true; }
    // 0.19.0: a returned weapon (picked up, under a new id) takes back the place it had left; equipped if its set
    // is in hand (adapter/weapon-return.mjs). The active GM also does it when the item arrives, even without an open Bar.
    const back = restoreLost(layout, validRefs(actor), matcherFor(actor, layout), pairOf(actor));
    if ( back.changed ) {
      layout = back.layout;
      dirty = true;
      if ( this.canEdit && back.restored.length ) equipActive(actor, layout, back.restored);
    }
    if ( layout.v < VERSION ) { layout = withdrawRefs(layout, inactiveRefs(actor)); dirty = true; }
    const p = populate(layout, autoEntries(actor));
    if ( p.changed ) { layout = p.layout; dirty = true; }
    // 0.20.2: an item whose classification moved it to another tab goes there (then populateTab files it).
    const moved = retab(layout, ref => { const item = actor.items.get(ref.split(".")[1]); return item ? tabOf(item) : null; });
    if ( moved.changed ) { layout = moved.layout; dirty = true; }
    for ( const tab of TABS ) {
      const t = populateTab(layout, tab, tabRefs(actor, tab));
      if ( t.changed ) { layout = t.layout; dirty = true; }
    }
    // §82: the same object in both hands of a set stays there only while it is a stack of two or more (one dagger of two thrown).
    const u = unpair(layout, pairOf(actor));
    if ( u.changed ) { layout = u.layout; dirty = true; }
    const w = seedWeapons(layout, weaponsOf(actor));
    if ( w.changed ) { layout = w.layout; dirty = true; }
    if ( dirty && this.canEdit ) this.#save(layout);
    return layout;
  }

  /**
   * Batched write of the layout. As long as it has not gone and come back, the local layout is
   * authoritative: otherwise the `updateActor` of an earlier write would read back an older flag and undo the
   * last gesture (bug seen in game: lock, row and red bar went backwards).
   */
  #save(layout) {
    this.pending = true;
    this.#flush(this.host, layout);
  }

  #flush = foundry.utils.debounce(async (host, layout) => {
    try {
      // The write waits 250 ms: a summon dismissed meanwhile took its actor along, the server would refuse (« undefined id »).
      if ( isGone(host.host) ) return;
      await writeLayout(host, layout);
    } finally {
      if ( this.layout === layout ) this.pending = false;
    }
  }, 250);

  /** Changes the layout: immediate display, batched write. */
  #update(layout) {
    if ( !this.canEdit || layout === this.layout ) return;
    this.layout = layout;
    this.#save(layout);
    this.render({ keepLayout: true });
  }

  #context() {
    const actor = this.actor;
    const combat = viewedCombat();
    const combatant = combatantOf(actor, combat);
    const inCombat = !!(combat?.started && combatant);
    const myTurn = inCombat && combat.combatant?.id === combatant.id;
    return {
      combat, combatant, inCombat, myTurn,
      budget: inCombat ? budgetOf(combatant) : null,
      slots: slotsOf(actor),
      multi: inCombat ? multiattackOf(actor) : null
    };
  }

  /* -------------------------------------------- */
  /*  Render                                      */
  /* -------------------------------------------- */

  render({ keepLayout = false } = {}) {
    const actor = setting("bar") ? this.#pickActor() : null;
    if ( actor !== this.actor ) {
      this.portrait?.destroy();
      this.portrait = null;
      this.filter = null;
      this.pending = false;
      // Computed once per displayed actor: an item picked up in animal form must not change the key.
      this.host = actor ? layoutHost(actor) : null;
      // §62 (issue #9): the tab remembered for this character on this client (the filter, on the other hand, starts from scratch).
      this.tab = this.#restoreTab();
    } else if ( this.pending ) keepLayout = true;   // a write is on its way: keep the last gesture
    // §58: the HP drawer survives a render of the same actor (its HP change while typing): reopened afterwards, input kept.
    const hpDraft = (actor && (actor === this.actor) && (this.popupRef === "hp"))
      ? (this.popup?.querySelector(".ddu-bar__hpinput")?.value ?? "") : null;
    this.actor = actor;
    this.element.hidden = !actor;
    this.#popups.close();
    // The d20 panel is a child of the Bar: the redraw removes it from the page. Closed for good, otherwise it believed it was still
    // open and the next click on the d20 "closed" a panel already gone (two clicks were needed).
    this.d20.close();
    if ( hpDraft !== null ) queueMicrotask(() => this.#hp.reopen(hpDraft));
    if ( !actor ) {
      this.element.replaceChildren();
      return;
    }
    if ( !keepLayout || !this.layout ) this.layout = this.#loadLayout(actor);
    const ctx = this.#context();
    this.ctx = ctx;
    // Extension tabs (api.ext.bar.registerTab) shown for this actor; one that is gone (module off, `visible` now false) gives the
    // default view back, for this draw only — the tab chosen is kept, it may come back.
    this.extTabs = extTabsOf(actor);
    this.shownTab = (isExtTab(this.tab) && !this.extTabs.some(t => t.key === this.tab)) ? "default" : this.tab;

    // §51: folded, only the button to unfold it remains. The actor and the layout stay loaded: keys 1 – 0 and the gamepad
    // (`pages()`, `use()`) keep working. Folded, `#views` is empty: `refreshPosition` comes back through here.
    const collapsed = !!setting("barCollapsed");
    this.element.classList.toggle("ddu-bar--collapsed", collapsed);
    // Turn of a character one plays: the Bar does not fade (user request, 2026-10-01).
    this.element.classList.toggle("ddu-bar--turn", ctx.myTurn && this.canEdit);
    if ( collapsed ) {
      this.#views = new Map();
      this.element.replaceChildren(this.#collapseToggle());
      return;
    }

    this.portrait ??= new Portrait({ actor, shape: "round", policy: "exact", where: "bar" });
    this.portrait.refresh({ flash: false });

    this.element.classList.toggle("ddu-bar--locked", this.locked);
    this.element.classList.toggle("ddu-bar--readonly", !this.canEdit);
    this.#views = new Map();
    this.element.replaceChildren(
      this.#left(ctx),
      this.#center(ctx),
      this.#rowControls(),
      this.#endButton(ctx)
    );
    // §53: the Rest / End turn circle is centred on the grid height, which depends on the rows shown (CSS, `.ddu-bar__end`).
    this.element.style.setProperty("--ddu-grid-rows", String(this.gridRows ?? this.layout.rows));
    WeaponSetsConfig.refresh(this);   // §52: the weapon sets window follows the Bar
  }

  /** §51: folded, only this button remains in place of the Bar (to unfold it). Unfolded, it is at the head of `#rowControls`. */
  #collapseToggle() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ddu-bar__collapse";
    button.dataset.action = "collapse";
    button.dataset.tooltip = loc("Bar.Expand");
    button.innerHTML = `<i class="fa-solid fa-chevron-up"></i>`;
    return button;
  }

  /** §51: fold or unfold the Bar (client setting). @returns {boolean} false if no Bar is displayed. */
  toggleCollapsed() {
    if ( !this.actor || this.element.hidden ) return false;
    game.settings.set(MODULE_ID, "barCollapsed", !setting("barCollapsed"));
    return true;
  }

  /** The cells of the last render: `container:index` → { container, index, view } (0.25.2, `refreshPosition`). */
  #views = new Map();

  /**
   * 0.25.2: after a move, only what depends on the position is recomputed — the cells' greying reasons (the engine, `issues`:
   * entering a Silence, an antimagic field, a cloud that forbids acting), the movement ring and the "End turn" buttons
   * (climbing, stealth). The cells' cost, the ritual, the slots and the uses do not change with a step: they are taken from the
   * last render. A cell is only rewritten if its reasons have changed. The full render cost ~45 ms with three rows (of which ~1/3
   * for these reasons), measured on 2026-10-18. Full render if the displayed actor has changed.
   */
  refreshPosition() {
    const actor = setting("bar") ? this.#pickActor() : null;
    if ( !actor || (actor !== this.actor) || !this.#views.size ) return this.render({ keepLayout: true });
    const ctx = this.#context();
    this.ctx = ctx;
    for ( const [key, entry] of this.#views ) {
      if ( !entry.view.ways?.length ) continue;
      const issues = stateOfWays(entry.view.ways).issues ?? [];
      if ( JSON.stringify(issues) === JSON.stringify(entry.view.issues ?? []) ) continue;
      const view = { ...entry.view, issues };
      this.#views.set(key, { ...entry, view });
      const el = this.element.querySelector(`.ddu-cell[data-${entry.ext ? "ext-zone" : "container"}="${entry.container}"][data-index="${entry.index}"]`);
      if ( el ) el.outerHTML = this.#cell(entry.container, entry.index, view, { ext: !!entry.ext });
    }
    this.element.classList.toggle("ddu-bar--turn", ctx.myTurn && this.canEdit);
    this.element.querySelector(".ddu-bar__end")?.replaceWith(this.#endButton(ctx));
  }

  #left() {
    const box = document.createElement("div");
    box.className = "ddu-bar__left";

    const d20 = document.createElement("button");
    d20.type = "button";
    d20.className = "ddu-bar__d20 ddu-frame ddu-frame--d20";
    d20.dataset.action = "d20";
    d20.dataset.tooltip = loc("Bar.Checks");
    d20.innerHTML = '<i class="fa-solid fa-dice-d20"></i>';

    const portraitBox = document.createElement("div");
    portraitBox.className = "ddu-bar__portrait";
    portraitBox.dataset.action = "portrait";
    portraitBox.append(this.portrait.element);
    const ac = this.actor.system.attributes?.ac?.value;
    const speed = this.actor.system.attributes?.movement?.walk;
    portraitBox.dataset.tooltip = [this.actor.name, this.host?.key ? loc("Bar.Form", { name: this.host.form }) : null,
      ac ? `${loc("Bar.AC")} ${ac}` : null,
      speed ? `${loc("Bar.Speed")} ${speed}` : null].filter(Boolean).join(" · ")
      + (this.actor.isOwner && this.actor.system.attributes?.hp ? `<br>${loc("Bar.HP.Hint")}` : "");

    const conc = this.#concentration();
    if ( conc ) portraitBox.append(conc);
    const light = document.createElement("div");
    light.className = "ddu-bar__light ddu-frame ddu-frame--light";
    portraitBox.append(light);
    this.#fillLight(light);
    if ( game.user.isGM ) portraitBox.append(...this.#hp.gmButtons());

    box.append(d20, portraitBox, this.#extButtons("portrait"), this.#weapons.draw());
    return box;
  }

  /**
   * Buttons registered by other modules (api.ext.bar.registerButton) for a slot: a small column beside the portrait, or beside the
   * Rest / End turn circle. Hidden when there is none.
   */
  #extButtons(slot) {
    const box = document.createElement("div");
    box.className = `ddu-bar__ext ddu-bar__ext--${slot}`;
    const buttons = extButtonsOf(slot, this.actor);
    box.hidden = !buttons.length;
    box.innerHTML = buttons.map(b => `<button type="button" class="ddu-ext-button${b.active ? " ddu-on" : ""}" data-action="extButton"
      data-ext-id="${esc(b.id)}" data-tooltip="${esc(b.tooltip)}"><i class="${esc(b.icon)}"></i></button>`).join("");
    return box;
  }

  /** Token of the Bar's character on the scene: the controlled one if it carries them, otherwise the first. */
  #token() {
    const controlled = canvas.tokens?.controlled.find(t => t.actor === this.actor);
    return controlled ?? this.actor?.getActiveTokens?.(false, false)?.[0] ?? null;
  }

  /**
   * Light level indicator (sun, half moon, moon): computation and tooltip from the engine (adapter/engine `lightOf`), shown
   * if the engine is there and its "Indicateur de lumière" client setting is on.
   */
  #fillLight(el) {
    const state = lightOf(this.#token());
    el.hidden = !(state?.enabled);
    if ( el.hidden ) return;
    if ( el.dataset.key !== state.key ) {
      el.dataset.key = state.key;
      el.innerHTML = `<i class="fa-solid ${state.icon}"></i>`;
    }
    el.dataset.tooltipHtml = state.tooltip;
    el.dataset.tooltipDirection = "UP";
    el.setAttribute("aria-label", state.name);
  }

  /** Recomputes the light indicator alone (lighting changes often: no full redraw). */
  refreshLight = foundry.utils.debounce(() => {
    const el = this.element.querySelector(".ddu-bar__light");
    if ( el && this.actor ) this.#fillLight(el);
  }, 150);

  #concentration() {
    const effect = [...(this.actor.concentration?.effects ?? [])][0];
    if ( !effect ) return null;
    const itemData = effect.getFlag?.("dnd5e", "item");
    const item = itemData?.id ? this.actor.items.get(itemData.id) : null;
    const el = document.createElement("div");
    el.className = "ddu-bar__concentration ddu-frame ddu-frame--concentration";
    el.dataset.tooltip = loc("Bar.Concentration", { name: item?.name ?? effect.name });
    el.innerHTML = `<img src="${esc(item?.img ?? effect.img)}" alt="">`
      + (this.canEdit ? `<button type="button" data-action="endConcentration" aria-label="${esc(loc("Bar.EndConcentration"))}">`
        + '<i class="fa-solid fa-xmark"></i></button>' : "");
    return el;
  }

  #center(ctx) {
    const box = document.createElement("div");
    box.className = "ddu-bar__center";
    const top = document.createElement("div");
    top.className = "ddu-bar__top";
    top.append(this.#filters(ctx), this.#effects());
    box.append(top, this.#grid(ctx), this.#tabs());
    return box;
  }

  #filters(ctx) {
    const box = document.createElement("div");
    box.className = "ddu-bar__filters ddu-frame ddu-frame--filters";
    const f = this.filter;
    const budget = ctx.budget;
    const pip = (kind, on) => `<button type="button" class="ddu-filter${f === kind ? " ddu-filter--on" : ""}"
      data-action="filter" data-filter="${kind}" data-tooltip="${esc(loc(`Bar.Filter.${kind}`))}">
      <span class="ddu-pip ddu-pip--${kind}${on === false ? " ddu-pip--spent" : ""}"></span></button>`;
    let html = pip("action", budget ? budget.action : undefined)
      + pip("bonus", budget ? budget.bonus : undefined)
      + pip("reaction", budget ? budget.reaction : undefined);
    for ( const s of ctx.slots ) {
      const on = typeof f === "object" && f?.level === s.level && !s.pact;
      html += `<button type="button" class="ddu-filter ddu-filter--slot${on ? " ddu-filter--on" : ""}${s.pact ? " ddu-filter--pact" : ""}"
        data-action="filter" data-filter="level" data-level="${s.level}" data-slot="${s.key}"
        data-tooltip="${esc(loc(s.pact ? "Bar.Filter.pact" : "Bar.Filter.level", { level: s.level, value: s.value, max: s.max }))}">
        <span class="ddu-filter__level">${s.pact ? "P" : roman(s.level)}</span>
        <span class="ddu-slots">${Array.from({ length: s.max }, (_, i) =>
          `<span class="ddu-slot${i < s.value ? " ddu-slot--on" : ""}"></span>`).join("")}</span></button>`;
    }
    if ( hasCantrips(this.actor) ) html += pip("cantrip");
    html += unpreparedButton(this.actor);
    for ( const r of classResources(this.actor).slice(0, 4) ) {
      const shown = Math.min(r.max, 10);
      html += `<div class="ddu-resource" data-tooltip="${esc(`${r.item.name} ${r.value}/${r.max}`)}">
        <img src="${esc(r.item.img)}" alt="">${r.max > 10 ? `<span class="ddu-resource__count">${r.value}</span>`
          : `<span class="ddu-slots">${Array.from({ length: shown }, (_, i) =>
            `<span class="ddu-slot ddu-slot--resource${i < r.value ? " ddu-slot--on" : ""}"></span>`).join("")}</span>`}</div>`;
    }
    box.innerHTML = html;
    return box;
  }

  #effects() {
    const box = document.createElement("div");
    box.className = "ddu-bar__effects ddu-frame ddu-frame--effects";
    const effects = iconEffectsOf(this.actor);
    const none = game.i18n.localize("COMMON.None");
    box.innerHTML = effects.slice(0, 8).map(e => {
      const d = e.duration?.label && e.duration.label !== none ? ` (${e.duration.label})` : "";
      return `<img class="ddu-bar__effect" src="${esc(e.img)}" alt="" data-effect-id="${e.id}"
        data-effect-parent="${esc(e.parent?.uuid ?? "")}"
        data-tooltip="${esc(`${e.name}${d}${this.canEdit ? ` — ${loc("Bar.RemoveEffect")}` : ""}`)}">`;
    }).join("") + (effects.length > 8 ? `<span class="ddu-bar__more">+${effects.length - 8}</span>` : "");
    box.hidden = !effects.length;
    return box;
  }

  #grid(ctx) {
    const grid = document.createElement("div");
    grid.className = "ddu-bar__grid";
    grid.style.setProperty("--ddu-rows", String(this.layout.rows));
    this.gridRows = this.layout.rows;
    const zones = isExtTab(this.shownTab) ? extZonesOf(this.shownTab, this.actor, refOf) : null;
    if ( zones ) {
      // A tab registered by another module: its zones side by side, computed at each draw, nothing stored in the layout —
      // so nothing is dragged in or out, and no red bar between them.
      const rows = this.layout.rows;
      zones.forEach((zone, i) => {
        if ( i > 0 ) grid.insertAdjacentHTML("beforeend", '<div class="ddu-bar__zonegap"></div>');
        grid.append(this.#extZone(zone, ctx, rows));
      });
      grid.classList.add("ddu-bar__grid--ext");
    } else if ( this.shownTab === "default" ) {
      CONTAINERS.forEach((c, i) => {
        if ( i > 0 ) {
          const sep = document.createElement("div");
          sep.className = "ddu-bar__separator";
          sep.dataset.left = CONTAINERS[i - 1];
          sep.dataset.right = c;
          sep.dataset.tooltip = loc("Bar.Separator");
          grid.append(sep);
        }
        grid.append(this.#container(c, this.layout.cells[c], columnsOf(this.layout, c), ctx, this.layout.rows));
      });
    } else {
      // Custom and the tabs: full width; a tab grows with what it contains, always keeping
      // a free cell at the end to drop into.
      const key = this.shownTab === "custom" ? "custom" : tabContainer(this.shownTab);
      const refs = this.layout.cells[key] ?? [];
      const cols = columnsOf(this.layout, key);
      let last = refs.length - 1;
      while ( last >= 0 && !refs[last] ) last--;
      const rows = Math.max(this.layout.rows, Math.ceil((last + 2 - hiddenCount(this.actor, refs.slice(0, last + 1), ctx)) / cols));
      grid.style.setProperty("--ddu-rows", String(Math.min(rows, 4)));
      this.gridRows = Math.min(rows, 4);
      grid.classList.toggle("ddu-bar__grid--scroll", rows > 4);
      grid.append(this.#container(key, refs, cols, ctx, rows));
    }
    return grid;
  }

  /**
   * @param {string} container   Name of the container ("common", "custom", "tab_class"…).
   * @param {(string|null)[]} refs
   * @param {number} cols
   */
  #container(container, refs, cols, ctx, rows) {
    // An integer number of rows, otherwise that of the layout (0.7.0 passed `true`: only one row displayed).
    if ( !Number.isInteger(rows) || rows < 1 ) rows = this.layout.rows;
    const box = document.createElement("div");
    box.className = "ddu-bar__container";
    box.dataset.container = container;
    box.style.setProperty("--ddu-cols", String(cols));
    const html = [];
    for ( const { i, view, html: hidden } of cellsToDraw(this.actor, refs, container, ctx, cols * rows) ) {
      if ( hidden ) { html.push(hidden); continue; }
      if ( view ) this.#views.set(`${container}:${i}`, { container, index: i, view });
      html.push(this.#cell(container, i, view));
    }
    box.innerHTML = html.join("");
    return box;
  }

  /** A cell's view: an item, an activity, a macro (`cellView`), or an action registered by another module (`Ext.<id>`). */
  #viewOf(ref, ctx) {
    return isActionRef(ref) ? actionView(this.actor, ref) : cellView(this.actor, ref, ctx);
  }

  /** A zone of an extension tab: its title above when it has one, its cells on the rows of the Bar. */
  #extZone(zone, ctx, rows) {
    const box = document.createElement("div");
    box.className = "ddu-bar__zone";
    box.dataset.extZone = zone.id;
    if ( zone.label ) box.insertAdjacentHTML("beforeend", `<div class="ddu-bar__zonelabel">${esc(zone.label)}</div>`);
    const cells = document.createElement("div");
    cells.className = "ddu-bar__container";
    const cols = zoneColumns(zone.cells.length, rows, zone.columns);
    cells.style.setProperty("--ddu-cols", String(cols));
    const count = Math.max(cols * rows, zone.cells.length);
    const html = [];
    for ( let i = 0; i < count; i++ ) {
      const ref = zone.cells[i] ?? null;
      const view = ref ? this.#viewOf(ref, ctx) : null;
      if ( view ) this.#views.set(`ext:${zone.id}:${i}`, { container: zone.id, index: i, view, ext: true });
      html.push(this.#cell(zone.id, i, view, { ext: true }));
    }
    cells.innerHTML = html.join("");
    box.append(cells);
    return box;
  }

  /**
   * What a decorator of another module sees of a cell (api.ext.bar.registerDecorator): plain values and the documents, never the
   * Bar's own view object.
   */
  #publicCell(view, container) {
    return {
      actor: this.actor, ref: view.ref, kind: view.kind, item: view.item ?? null, activity: view.activity ?? view.primary ?? null,
      name: view.name, cost: view.cost ?? null, spellLevel: view.spellLevel ?? null,
      uses: view.uses ? { value: view.uses.value, max: view.uses.max } : null, quantity: view.quantity ?? null,
      disabled: !!(view.reasons?.length || view.issues?.length || view.disabled), tab: this.shownTab ?? this.tab, container
    };
  }

  #cell(container, index, view, { ext = false } = {}) {
    // A cell of an extension tab is not a place of the layout: no `data-container`, so nothing is dropped on it or removed from it.
    const attrs = `data-${ext ? "ext-zone" : "container"}="${esc(container)}" data-index="${index}"`;
    if ( !view ) return `<div class="ddu-cell ddu-cell--empty" ${attrs}></div>`;
    const cls = ["ddu-cell"];
    if ( view.reasons.length || view.issues.length || view.disabled ) cls.push("ddu-cell--disabled");
    if ( view.kind === "extension" ) cls.push("ddu-cell--ext");
    if ( view.active ) cls.push("ddu-on");
    // Decorations of other modules (api.ext.bar.registerDecorator): classes, badges, tooltip lines.
    const deco = hasCellDecorators() ? decorateCell(this.#publicCell(view, container)) : null;
    if ( deco ) cls.push(...deco.classes);
    const usesBadge = deco?.badges.find(b => b.replaces === "uses") ?? null;
    if ( view.multi ) cls.push(`ddu-cell--multi-${view.multi}`);
    if ( !matchesFilter(view, this.filter) ) cls.push("ddu-cell--dim");
    if ( view.cost === "bonus" || view.cost === "reaction" ) cls.push(`ddu-cell--${view.cost}`);
    if ( view.enchantments?.length ) cls.push("ddu-cell--enchanted");
    if ( view.light?.lit ) cls.push("ddu-cell--lit");
    // A spell with a real choice of slot level (a click opens the level drawer): violet halo and chip, easy to spot in play.
    const levelChoice = view.canUpcast && view.upcast?.length > 1;
    if ( levelChoice ) cls.push("ddu-cell--upcast");
    const draggable = this.canArrange && !ext;
    const badges = [];
    const count = countBadge(view);
    if ( usesBadge ) badges.push(`<span class="ddu-cell__uses${usesBadge.cls ? ` ${usesBadge.cls}` : ""}">${esc(usesBadge.text ?? "")}</span>`);
    else if ( view.badge ) badges.push(`<span class="ddu-cell__uses">${esc(view.badge)}</span>`);
    else if ( count ) badges.push(`<span class="ddu-cell__uses">${count}</span>`);
    if ( view.spellLevel > 0 ) badges.push(`<span class="ddu-cell__level">${roman(view.spellLevel)}</span>`);
    if ( levelChoice ) badges.push('<span class="ddu-cell__upcast ddu-cell__upcast--choice">+</span>');
    else if ( view.canUpcast ) badges.push('<span class="ddu-cell__upcast">+</span>');
    if ( view.concentration ) badges.push('<span class="ddu-cell__conc">C</span>');
    if ( view.enchantments?.length ) badges.push('<span class="ddu-enchant"></span>');
    if ( view.light?.lit ) badges.push('<span class="ddu-cell__flame"><i class="fa-solid fa-fire"></i></span>');
    const key = (container === "custom") && !ext ? this.#keyLabel(index) : null;
    if ( key ) badges.push(`<span class="ddu-cell__key">${esc(key)}</span>`);
    for ( const badge of deco?.badges ?? [] ) if ( badge !== usesBadge ) badges.push(badgeHTML(badge));
    const style = deco?.color ? ` style="--ddu-ext-color: ${esc(deco.color)}"` : "";
    const tip = shortTooltip(deco?.tooltip.length ? { ...view, extLines: deco.tooltip } : view);
    // A registered action may show a Font Awesome icon instead of an image.
    const face = (view.kind === "extension") && view.icon ? `<i class="ddu-cell__icon ${esc(view.icon)}"></i>`
      : `<img src="${esc(view.img)}" alt="" draggable="false">`;
    return `<div class="${cls.join(" ")}" ${attrs} data-ref="${esc(view.ref)}" data-cost="${view.cost ?? ""}"
      data-level="${view.spellLevel ?? ""}" ${draggable ? 'draggable="true"' : ""}${style}
      data-tooltip-html="${esc(tip)}" data-tooltip-direction="UP">
      ${face}${badges.join("")}</div>`;
  }

  /** Key shown on a Custom cell: the one actually bound in the Foundry controls. */
  #keyLabel(index) {
    if ( index >= CUSTOM_KEYS.length ) return null;
    const binding = game.keybindings.get(MODULE_ID, `customSlot${index + 1}`)?.[0];
    if ( !binding?.key ) return null;
    const key = binding.key.replace(/^Digit/, "").replace("Minus", "-").replace("Equal", "=").replace(/^Key/, "");
    const mods = (binding.modifiers ?? []).map(m => `${m}+`).join("");
    return `${mods}${key}`;
  }

  #tabs() {
    const box = document.createElement("div");
    box.className = "ddu-bar__tabs";
    const shown = this.shownTab ?? this.tab;
    const tab = (id, label, icon = null) => `<button type="button" class="ddu-tab${shown === id ? " ddu-tab--active" : ""}${icon === null ? "" : " ddu-tab--ext"}"
      data-action="tab" data-tab="${esc(id)}">${icon ? `<i class="${esc(icon)}"></i> ` : ""}${esc(label)}</button>`;
    const classes = classLabel(this.actor) || loc("Bar.Tab.class");
    box.innerHTML = `<button type="button" class="ddu-tab ddu-tab--default${shown === "default" ? " ddu-tab--active" : ""}"
        data-action="tab" data-tab="default" data-tooltip="${esc(loc("Bar.Tab.default"))}"><i class="fa-solid fa-angles-right"></i></button>`
      + tab("common", loc("Bar.Tab.common")) + tab("class", classes) + tab("items", loc("Bar.Tab.items"))
      + tab("passives", loc("Bar.Tab.passives")) + tab("custom", loc("Bar.Tab.custom"))
      // Tabs registered by other modules (api.ext.bar.registerTab), after the built-in ones.
      + (this.extTabs ?? []).map(t => tab(t.key, t.label, t.icon ?? "")).join("");
    return box;
  }

  #rowControls() {
    const box = document.createElement("div");
    box.className = "ddu-bar__rows";
    const hidden = this.canEdit ? "" : " hidden";
    // §51: fold the Bar — always there, even when read only (it is a setting of this client, not the layout).
    box.innerHTML = `<button type="button" data-action="collapse" data-tooltip="${esc(loc("Bar.Collapse"))}">
        <i class="fa-solid fa-chevron-down"></i></button>
      <button type="button" data-action="lock" class="${this.layout.locked ? "ddu-on" : ""}"${hidden}
        data-tooltip="${esc(loc(this.layout.locked ? "Bar.Unlock" : "Bar.Lock"))}">
        <i class="fa-solid ${this.layout.locked ? "fa-lock" : "fa-lock-open"}"></i></button>
      <button type="button" data-action="addRow"${hidden} data-tooltip="${esc(loc("Bar.AddRow"))}"><i class="fa-solid fa-plus"></i></button>
      <button type="button" data-action="removeRow"${hidden} data-tooltip="${esc(loc("Bar.RemoveRow"))}"><i class="fa-solid fa-minus"></i></button>`;
    return box;
  }

  #endButton(ctx) {
    const box = document.createElement("div");
    box.className = "ddu-bar__end ddu-frame ddu-frame--end";
    if ( ctx.inCombat ) {
      const move = this.#movement(ctx);
      const r = 46;
      const c = 2 * Math.PI * r;
      const ring = move ? `<svg class="ddu-ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle class="ddu-ring__track" cx="50" cy="50" r="${r}"></circle>
          <circle class="ddu-ring__left" cx="50" cy="50" r="${r}" stroke-dasharray="${c * move.ratio} ${c}"></circle>
        </svg>` : "";
      // Name according to what this client may see ("???" for a creature with a masked name).
      const current = ctx.combat.combatant;
      const label = ctx.myTurn ? loc("Bar.EndTurn") : loc("Bar.TurnOf", { name: current ? nameFor(current) : "" });
      box.innerHTML = `${ring}<button type="button" class="ddu-end${ctx.myTurn ? "" : " ddu-end--waiting"}"
        data-action="endTurn" ${ctx.myTurn && this.canEdit ? "" : "disabled"}
        data-tooltip="${esc(move ? this.#ringLabel(move) : label)}">
        <span>${esc(label)}</span></button>`;
    } else {
      // 0.23.0: the engine's Stealth (its §183, §185), out of combat — hide; hidden, the vision cones of the seen creatures are shown.
      const token = this.#sceneToken();
      const sneaking = sneakingOf(token);
      const sneak = (sneaking === null) ? "" : `<button type="button" class="ddu-sneak${sneaking ? " ddu-on" : ""}" data-action="sneak"
        ${this.canEdit ? "" : "disabled"} data-tooltip="${esc(loc(sneaking ? "Bar.SneakOff" : "Bar.SneakOn"))}"><i class="fa-solid fa-user-ninja"></i></button>`;
      // §46: the engine's climbing (its §196) — "Grimper" opens the same entries as its menu (wall, ceiling, climb down, let go).
      const climbing = climbOf(token);
      const climb = climbButtonShown(climbing) ? `<button type="button" class="ddu-climb${climbing.climbing ? " ddu-on" : ""}"
        data-action="climb" ${this.canEdit ? "" : "disabled"} data-tooltip="${esc(loc(climbing.climbing ? "Bar.ClimbMenu" : "Bar.Climb"))}">
        <i class="fa-solid ${climbing.onCeiling ? "fa-spider" : "fa-mountain"}"></i></button>` : "";
      box.innerHTML = `<button type="button" class="ddu-end ddu-end--rest" data-action="rest"
        ${this.canEdit ? "" : "disabled"} data-tooltip="${esc(loc("Bar.Rest"))}">
        <i class="fa-solid fa-campground"></i><span>${esc(loc("Bar.Rest"))}</span></button>${sneak}${climb}`;
    }
    box.append(this.#extButtons("end"));
    return box;
  }

  /** The token of the Bar's actor on the displayed scene (controlled first). */
  #sceneToken() {
    const tokens = this.actor?.getActiveTokens?.(false, true)?.filter(t => t.parent === canvas?.scene) ?? [];
    return tokens.find(t => t.object?.controlled) ?? tokens[0] ?? null;
  }

  /** The ring tooltip: left / allowed; when climbing, the cost of one square (§46). */
  #ringLabel(move) {
    const { key, data } = ringTooltip(move, canvas?.scene?.grid?.distance ?? 5);
    return loc(key, data);
  }

  /** Movement left this turn (ring), as the engine counts it; null without speed, without a token or without the engine. */
  #movement(ctx) {
    const move = movementOf(ctx.combatant?.token);
    return (move && (move.allowed > 0)) ? move : null;
  }

  /* -------------------------------------------- */
  /*  Gestures                                    */
  /* -------------------------------------------- */

  #listen() {
    const el = this.element;
    el.addEventListener("click", event => this.#onClick(event));
    el.addEventListener("contextmenu", event => this.#onRightClick(event));
    el.addEventListener("pointerover", event => this.#tooltips.hover(event, true), { passive: true });
    el.addEventListener("pointerout", event => this.#tooltips.hover(event, false), { passive: true });
    el.addEventListener("pointerdown", event => this.#dnd.onSeparator(event));
    el.addEventListener("dragstart", event => this.#dnd.onStart(event));
    el.addEventListener("dragover", event => this.#dnd.onOver(event));
    el.addEventListener("dragleave", event => {
      if ( !el.contains(event.relatedTarget) ) this.#dnd.clear();
    });
    el.addEventListener("drop", event => this.#dnd.onDrop(event));
    el.addEventListener("dragend", event => this.#dnd.onEnd(event));
    // Close an open drawer by clicking elsewhere (without preventing anything: the engine listens to the canvas).
    // Alt: full tooltip while held (Escape and Enter are never listened to, SPEC §8.4).
    document.addEventListener("keydown", event => {
      if ( event.key === "Alt" && !event.repeat ) this.onAltKey(true);
    });
    document.addEventListener("keyup", event => {
      if ( event.key === "Alt" ) this.onAltKey(false);
    });
    // Alt-Tab never sends the keyup: losing the focus counts as releasing Alt (§80).
    window.addEventListener("blur", () => this.onAltKey(false));
    document.addEventListener("visibilitychange", () => {
      if ( document.hidden ) this.onAltKey(false);
    });
    document.addEventListener("pointerdown", event => {
      if ( this.popup && !this.popup.contains(event.target) ) this.#popups.close();
      if ( this.d20.element && !this.d20.element.contains(event.target)
        && !event.target.closest?.('[data-action="d20"]') ) this.d20.close();
    });
  }

  async #onClick(event) {
    if ( !this.actor ) return;
    const target = event.target.closest("[data-action], .ddu-cell");
    if ( !target ) return;
    const action = target.dataset.action;
    switch ( action ) {
      case "d20": return this.d20.toggle(target);
      case "portrait": return this.actor.sheet.render(true);
      case "collapse": return this.toggleCollapsed();
      case "gmHeal": return this.#hp.set(true);
      case "gmKill": return this.#hp.set(false);
      case "hpApply": return this.#hp.apply(target.dataset.kind);
      case "endConcentration": return this.canEdit && this.actor.endConcentration();
      case "filter": return this.#toggleFilter(target);
      case "hideUnprepared": return toggleUnprepared();
      case "tab":
        this.tab = target.dataset.tab;
        this.#saveTab();
        return this.render({ keepLayout: true });
      case "lock": return this.#update({ ...this.layout, locked: !this.layout.locked });
      case "addRow": return this.#update(setRows(this.layout, this.layout.rows + 1));
      case "removeRow": return this.#update(setRows(this.layout, this.layout.rows - 1));
      case "endTurn": {
        const combat = viewedCombat();
        const mine = combatantOf(this.actor, combat);
        if ( mine && (combat.combatant?.id === mine.id) && mine.isOwner ) return combat.nextTurn();
        return;
      }
      case "rest": return this.#popups.openRestMenu(target);
      case "sneak": return toggleSneak(this.#sceneToken());
      case "nonLethal": return this.#weapons.toggleNonLethal();
      case "climb": return this.#popups.openClimbMenu(target, this.#sceneToken());
      case "ammo": {
        event.stopPropagation();
        if ( this.canEdit ) this.#weapons.openAmmoMenu(target);
        return;
      }
      case "ammoPick": return this.#weapons.pickAmmo(target.dataset.ammoId);
      case "climbEntry": {
        const entry = this.climbEntries?.[Number(target.dataset.index)];
        this.#popups.close();
        return entry?.run?.(event);
      }
      case "shortRest": this.#popups.close(); return this.actor.shortRest();
      case "longRest": this.#popups.close(); return this.actor.longRest();
      case "switchWeapons": return this.#weapons.switchTo(this.#weapons.key(target.dataset.weaponSet));
      case "prevWeapons": return this.cycleWeapons(-1);
      case "nextWeapons": return this.cycleWeapons(1);
      case "weaponConfig": return this.openWeaponConfig();
      case "useWeapon": return this.#weapons.useHeld(target.dataset.weaponHand, event);
      case "extButton": return clickButton(target.dataset.extId, this.actor, event);
      case "extChoice": return this.#popups.settleChoice(target.dataset.choice);
      case "upcast": return this.#useCell(this.popupRef, event, target.dataset.slot);
      case "potion": return this.#useCell(this.popupRef, event, null, target.dataset.mode);
    }
    if ( target.classList.contains("ddu-cell") && target.dataset.ref ) return this.#onCellClick(target, event);
  }

  /** §62: tab memory key — the actor carrying the layout (the druid for their wild shape). */
  #tabKey() {
    return this.host?.host?.id ?? this.actor?.id ?? null;
  }

  #restoreTab() {
    const key = this.#tabKey();
    const { tab, stale } = rememberedTab(setting("barTabs"), key, !!setting("barRememberTab"));
    if ( stale ) game.settings.set(MODULE_ID, "barTabs", rememberTab(setting("barTabs"), key, "default"));
    return tab;
  }

  #saveTab() {
    if ( !setting("barRememberTab") ) return;
    const key = this.#tabKey();
    const memory = setting("barTabs") ?? {};
    if ( (memory[key] ?? "default") === this.tab ) return;
    game.settings.set(MODULE_ID, "barTabs", rememberTab(memory, key, this.tab));
  }

  #toggleFilter(button) {
    const kind = button.dataset.filter;
    const next = kind === "level" ? { level: Number(button.dataset.level) } : kind;
    const same = kind === "level"
      ? (typeof this.filter === "object" && this.filter?.level === next.level)
      : this.filter === kind;
    this.filter = same ? null : next;
    this.render({ keepLayout: true });
  }

  /**
   * Click on a cell: upcastable spell → level drawer (BG3 P8), otherwise direct use. §50: a spell that still has a
   * free casting goes through dnd5e (`item.use`), where the engine chooses it; Shift + click keeps the smallest slot.
   */
  async #onCellClick(cell, event) {
    const ref = cell.dataset.ref;
    // An action registered by another module (api.ext.bar.registerAction): its own `use`.
    if ( isActionRef(ref) ) return useAction(this.actor, ref, event);
    const view = cellView(this.actor, ref, this.ctx);
    if ( !view ) return;
    // Use handlers of other modules (api.ext.bar.registerUseHandler) pass first: one that answers true has taken the click (its own
    // choice bar, say) and finishes with `api.ext.bar.use(ref, { slot })`, which does not come back here.
    if ( hasUseHandlers() ) {
      const actor = this.actor;
      const handled = await runUseHandlers({
        ...this.#publicCell(view, cell.dataset.container ?? cell.dataset.extZone ?? null), event,
        upcast: (view.canUpcast ? view.upcast : []).map(s => ({ key: s.key, level: s.level, pact: !!s.pact, value: s.value, max: s.max }))
      });
      if ( handled || (this.actor !== actor) || !cell.isConnected ) return;
    }
    if ( view.freeCast && !event.shiftKey ) return this.#useCell(ref, event);
    // §63 (engine §398, issue #31): the healing potion house rule — Bonus Action (roll) or action (maximum healing), chosen in a
    // drawer when both are free. Shift + click: the Bonus Action, as without the rule.
    const potion = event.shiftKey ? null : potionOf(view.activity ?? view.primary);
    if ( potion?.ask ) return this.#popups.openPotion(cell, view, potion);
    if ( view.canUpcast && view.upcast.length > 1 && !event.shiftKey ) return this.#popups.openUpcast(cell, view);
    return this.#useCell(ref, event, view.canUpcast ? view.upcast[0]?.key : null);
  }

  /**
   * Uses a cell through the system. With `slot`, the dnd5e dialog is skipped and the chosen slot
   * is passed as is (`usageConfig.spell.slot`). The event's Alt / Ctrl remain read by the system
   * and the engine (advantage / disadvantage).
   */
  async #useCell(ref, event, slot = null, potionMode = null) {
    this.#popups.close();
    const r = resolveRef(this.actor, ref);
    if ( !r ) return;
    if ( r.macro ) return r.macro.execute({ actor: this.actor });
    if ( !this.actor.isOwner ) return;
    const activities = r.item.system.activities;
    // 0.18.0: a light source with no activity to light it (the Player's Handbook Torch only has its attack) — the cell
    // lights it or puts it out through the engine. With a "Lumière" activity (Lamp, Candle), it is used: its action cost counts.
    if ( !r.activity && carriedLightOf(r.item) && !activities?.some(a => a.type === "utility") ) return toggleLight(r.item);
    let activity = r.activity ?? (activities?.size === 1 ? activities.contents[0] : (slot || event?.shiftKey) ? null : onlyFreeCast(r.item, this.ctx?.slots));
    // Level chosen in the drawer: the activity that spends the slot (Hunter's Mark has three,
    // only one of which consumes it), otherwise dnd5e would open its activity choice and lose the level. Issue #11: the one with a
    // casting time first — a follow-up without casting time left on "spends a slot" was going off in its place.
    if ( slot && !activity ) activity = castActivityOf(r.item);
    // §65: through the engine — a spell refused only by the antimagic field offers "do it anyway" (adapter/engine.mjs).
    if ( slot && activity ) return useFromBar(activity, { event, spell: { slot } }, { configure: false });
    // Issue #31 (engine): the choice from the potion drawer goes with the use — the engine does not ask again.
    // Shift + click: the Bonus Action of the data (no drawer, no question).
    const engine = potionMode ? { potionMode } : ((event?.shiftKey && potionOf(activity)) ? { potionMode: "bonus" } : null);
    if ( activity ) return useFromBar(activity, { event, ...(engine ? engineUsage(engine) : {}) });
    return useFromBar(r.item, { event });
  }

  /**
   * Right-click on an active effect: remove it. On the portrait (all of it since 2026-11-27): the HP drawer (§58). Cells and weapons have their
   * menu (#contextMenu).
   */
  #onRightClick(event) {
    const hp = hpMenuAnchor(event.target);
    if ( hp ) {
      event.preventDefault();
      event.stopPropagation();
      return this.#hp.open(hp);
    }
    const effect = event.target.closest(".ddu-bar__effect");
    if ( !effect ) return;
    event.preventDefault();
    if ( !this.canEdit ) return;
    const parent = fromUuidSync(effect.dataset.effectParent, { strict: false });
    return parent?.effects.get(effect.dataset.effectId)?.delete();
  }

  /* -------------------------------------------- */
  /*  Full tooltips, pinning, keyboard            */
  /* -------------------------------------------- */

  /** Alt held over a slot: full tooltip (BG3: detailed tooltip key). Alt released, or the window lost: short everywhere. */
  onAltKey(down) {
    return this.#tooltips.altKey(down);
  }

  /** Pins the full tooltip of the hovered cell. @returns {boolean} true if a cell was hovered. */
  pinHovered() {
    return this.#tooltips.pinHovered();
  }

  /**
   * Shortcut of a cell of the Custom tab.
   * @returns {boolean} true if the cell existed (otherwise the key keeps its core role: macro).
   */
  useCustomSlot(index, event) {
    if ( !this.actor || this.element.hidden ) return false;
    const ref = this.layout?.cells.custom?.[index];
    if ( !ref || !resolveRef(this.actor, ref) ) return false;
    this.#useCell(ref, event);
    return true;
  }

  /** Shortcut of one of the engine's basic actions (`basicAction` key: dash, dodge…). */
  useBasicAction(key, event) {
    const item = this.actor?.items.find(i => basicActionOf(i) === key);
    if ( !item ) return false;
    this.#useCell(`Item.${item.id}`, event);
    return true;
  }

  /** Shortcut: switch to the other weapon set. */
  swapWeapons() {
    return this.cycleWeapons(1);
  }

  /** §52: the next (`delta` 1) or previous (-1) weapon set in this client's rotation, looping. */
  cycleWeapons(delta) {
    if ( !this.actor || this.element.hidden || !this.canEdit ) return false;
    this.#weapons.switchTo(cycleWeaponKey(this.layout, delta, this.#weapons.setCount()));
    return true;
  }

  /** §52: number of weapon sets shown by this client (for the configuration window). */
  get weaponSetCount() {
    return this.layout ? this.#weapons.setCount() : 2;
  }

  /** §52: the configuration window of all the weapon sets of the displayed actor. */
  openWeaponConfig() {
    if ( !this.actor ) return null;
    return new WeaponSetsConfig(this).render({ force: true });
  }

  /**
   * §52: puts an object (`Item.<id>`) in a slot, or empties it (null) — same rules as drag and drop. 2026-12-01: `from` (`{set, hand}`),
   * the slot it was dragged from — a move: that slot is emptied; without it, a copy (an object may sit in several sets).
   */
  async setWeaponSlot(set, hand, ref, from=null) {
    if ( !this.canArrange ) return;
    if ( this.#weapons.summonLocked(this.#weapons.key(set), ref) ) return;
    if ( ref ) return this.#weapons.place(set, hand, ref, from);
    return this.#weapons.update(setWeapon(this.layout, set, hand, null));
  }

  /** §52: take a weapon set in hand. */
  selectWeaponSet(set) {
    return this.#weapons.switchTo(set);
  }

  /**
   * 0.21.0: the Bar without a mouse, for another way of playing (gamepad: an action wheel) — what the Bar shows, page by
   * page, without DOM. Pages: the active weapon set, the default view (containers in order), Custom, then the tabs
   * (without Passives, nothing there is usable). An empty page is omitted. Each cell is the one #cell draws: same greying,
   * same reasons (translated), same upcast levels.
   * @returns {{tab: string, label: string, cells: object[]}[]}
   */
  pages() {
    if ( !this.actor || this.element.hidden || !this.layout ) return [];
    const ctx = this.ctx ?? this.#context();
    const out = [];
    const cell = (ref, extra = {}) => {
      const view = ref ? this.#viewOf(ref, ctx) : null;
      if ( !view ) return null;
      return {
        ref: view.ref, name: view.name, img: view.img, cost: view.cost ?? null, spellLevel: view.spellLevel ?? null,
        uses: view.uses ? { value: view.uses.value, max: view.uses.max } : null, quantity: view.quantity ?? null,
        concentration: !!view.concentration, ritualCast: !!view.ritualCast, multi: view.multi ?? null,
        reasons: [...(view.reasons ?? []).map(r => loc(`Reason.${r}`)), ...(view.issues ?? [])],
        disabled: !!(view.reasons?.length || view.issues?.length || view.disabled),
        upcast: (view.canUpcast ? view.upcast : []).map(s => ({ key: s.key, level: s.level, pact: !!s.pact, value: s.value, max: s.max })),
        ...extra
      };
    };
    const add = (tab, label, cells) => {
      const list = cells.filter(Boolean);
      if ( list.length ) out.push({ tab, label, cells: list });
    };
    // §76: the hands in hand — the summoned set's when it is in hand.
    const held = heldHands(this.layout);
    add("weapons", loc("Bar.WeaponSet", { n: this.layout.weapons.active + 1 }), [0, 1].map(hand => {
      const item = resolveRef(this.actor, held[hand])?.item;
      if ( !item || (hand === 1 && !offhandMode(item)) ) return null;
      return cell(held[hand], { hand });
    }));
    add("default", loc("Bar.Tab.default"), shownRefs(this.actor, CONTAINERS.flatMap(c => this.layout.cells[c] ?? []), ctx).map(ref => cell(ref)));
    add("custom", loc("Bar.Tab.custom"), shownRefs(this.actor, this.layout.cells.custom ?? [], ctx).map(ref => cell(ref)));
    for ( const tab of ["common", "class", "items"] ) {
      const label = tab === "class" ? (classLabel(this.actor) || loc("Bar.Tab.class")) : loc(`Bar.Tab.${tab}`);
      add(tab, label, shownRefs(this.actor, this.layout.cells[tabContainer(tab)] ?? [], ctx).map(ref => cell(ref)));
    }
    // Tabs registered by other modules, their zones one after the other.
    for ( const t of extTabsOf(this.actor) ) {
      add(t.key, t.label, (extZonesOf(t.key, this.actor, refOf) ?? []).flatMap(z => z.cells).map(ref => cell(ref)));
    }
    return out;
  }

  /**
   * 0.21.0: uses a cell like a click (see pages()). `slot`: the chosen upcast level (key of `upcast`), without the drawer.
   * `hand`: a weapon of the active set (1 = off hand, dnd5e "offhand" attack). Greyed-out cells do not block, as with the mouse:
   * the engine and the system decide.
   * @returns {boolean} false if the cell does not (or no longer) exist for the displayed actor.
   */
  use(ref, { slot = null, hand = null, event = null } = {}) {
    if ( !this.actor || this.element.hidden || !ref ) return false;
    if ( isActionRef(ref) ) return useAction(this.actor, ref, event);
    const r = resolveRef(this.actor, ref);
    if ( !r ) return false;
    if ( hand !== null ) {
      const offhand = (hand === 1) ? offhandMode(r.item) : null;
      if ( offhand ) r.item.use({ event, ...engineUsage({ attackMode: offhand }) });
      else r.item.use({ event });
      return true;
    }
    this.#useCell(ref, event, slot);
    return true;
  }

  /* -------------------------------------------- */
  /*  Drawers                                     */
  /* -------------------------------------------- */

  /**
   * The Bar's drawer on another module's options (api.ext.bar.choose, docs/EXTENSION-API.md) — bar-popups.mjs `choose`.
   * @param {object} options   `{ title, options, anchor }`
   * @returns {Promise<*>}     The id of the option chosen, or null.
   */
  choose(options) {
    return this.#popups.choose(options);
  }
}

function round(n) {
  return Math.round(n * 10) / 10;
}
