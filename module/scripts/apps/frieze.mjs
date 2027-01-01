/**
 * The Strip: turn order at the top of the screen, in combat only (SPEC §7).
 *
 * DOM component placed in #ui-top (not an ApplicationV2: no window, and HP refresh
 * portrait by portrait without redrawing the frieze). No model of its own: everything is read again from the core
 * Combat; every change goes through the core methods (rollInitiative, combatant.update, nextTurn…),
 * so the native tracker and the Strip stay in sync both ways.
 */
import { Portrait } from "./portrait.mjs";
import { markAwaited } from "./awaiting.mjs";
import { reorder } from "../core/initiative.mjs";
import { scrollToShow, wheelScroll } from "../core/strip-scroll.mjs";
import {
  viewedCombat, friezeWanted, entriesOf, nameFor, subtitleFor, initiativeVisible, tokenVisible,
  toggleDefeated, rollInitiativeFor, deadMode
} from "../adapter/combat.mjs";
import { budgetOf, initiativeColorOf } from "../adapter/engine.mjs";
import { iconEffectsOf, healthOf, healthPolicyFor, isDead } from "../adapter/actor.mjs";
import { veilFor } from "../core/health.mjs";
import { extFriezeEntries, decorateSlot, extControlsOf, clickControl, friezeMenu } from "../adapter/extensions.mjs";
import { applyDecoration } from "./ext-dom.mjs";
import { loc, setting } from "../shared.mjs";

/** Conditions shown as a badge on the portrait, from most to least important. */
const STATUS_PRIORITY = [
  "unconscious", "paralyzed", "petrified", "stunned", "incapacitated", "concentrating", "invisible",
  "restrained", "grappled", "frightened", "charmed", "blinded", "prone", "poisoned"
];

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export class Frieze {
  constructor() {
    this.element = document.createElement("section");
    this.element.id = "ddu-frieze";
    this.element.className = "ddu-frieze";
    this.element.hidden = true;
    /**
     * Portraits kept from one render to the next (per combatant): a redraw (effect applied, turn changing)
     * must not swallow the flash of an HP change — dnd5e adds / removes "bloodied" at the same moment.
     * @type {Map<string, Portrait>}
     */
    this.portraits = new Map();
    this.hoveredId = null;
    this.highlighted = null;
    this.dragId = null;
    this.#listen();
  }

  /** Places the Strip in the interface (once, at ready). */
  attach() {
    const host = document.getElementById("ui-top") ?? document.getElementById("interface") ?? document.body;
    host.prepend(this.element);
    this.#contextMenu();
  }

  /** Batched redraw: several hooks in the same frame only cost one render. */
  scheduleRender = foundry.utils.debounce(() => this.render(), 30);

  get combat() {
    return viewedCombat();
  }

  render() {
    const combat = this.combat;
    const show = setting("frieze") && friezeWanted(combat, { prepToPlayers: setting("friezePrepToPlayers") });
    this.element.hidden = !show;
    // Other modules may hide entries on this client (api.ext.frieze.registerFilter): display only, the combat is untouched.
    const entries = show ? extFriezeEntries(entriesOf(combat, { hideDefeated: deadMode() === "hide" }), combat) : [];

    // Portraits of departed combatants: destroyed; the others are reused by #slot.
    const keep = new Set(entries.map(e => e.combatant.id));
    for ( const [id, p] of this.portraits ) {
      if ( keep.has(id) && p.token === (entries.find(e => e.combatant.id === id).combatant.token ?? null) ) continue;
      p.destroy();
      this.portraits.delete(id);
    }
    this.element.replaceChildren();
    if ( !show ) return;
    this.element.classList.toggle("ddu-frieze--prep", !combat.started);
    this.element.classList.toggle("ddu-frieze--gm", game.user.isGM);

    const bar = document.createElement("div");
    bar.className = "ddu-frieze__bar";

    if ( setting("friezeRound") && combat.started ) {
      const round = document.createElement("div");
      round.className = "ddu-frieze__round";
      round.textContent = loc("Frieze.Round", { round: combat.round });
      bar.append(round);
    }

    const track = document.createElement("ol");
    track.className = "ddu-frieze__track";
    for ( const entry of entries ) track.append(this.#slot(combat, entry));
    bar.append(track, this.#controls(combat));

    const caption = document.createElement("div");
    caption.className = "ddu-frieze__caption";
    this.element.append(bar, caption);
    this.#updateCaption();
    this.markAwaited();

    this.#placeTrack(track, combat);
  }

  /** The observer that waits for the layout of a new track (see `#placeTrack`). */
  #trackWatch = null;

  /** Issue #55: where the portraits are scrolled, kept from one drawing to the next, and the turn last brought into view. */
  #scroll = { combat: null, left: 0, turn: null };

  /**
   * Scroll a new track, without a forced layout: back where the previous one was, then, at each new turn only, to the active
   * combatant if it is not entirely in view (a damage or an effect redraws the Strip too, and must not take it away from whoever is
   * looking further along). Scrolling here, right after replacing the cells, forced the browser to redo the whole interface layout at
   * each drawing of the Strip (measured in game: 316 ms of 376 spent in `render` during a fight with three creatures). A
   * `ResizeObserver` answers after the layout the browser does anyway, and before it paints.
   */
  #placeTrack(track, combat) {
    this.#trackWatch?.disconnect();
    if ( this.#scroll.combat !== combat.id ) this.#scroll = { combat: combat.id, left: 0, turn: null };
    const scroll = this.#scroll;
    const turn = combat.started ? `${combat.round}.${combat.combatant?.id}` : null;
    this.#trackWatch = new ResizeObserver((_entries, watch) => {
      watch.disconnect();
      if ( !track.isConnected ) return;
      if ( scroll.left ) track.scrollLeft = scroll.left;
      const active = track.querySelector(".ddu-frieze__slot--active");
      if ( active && (scroll.turn !== turn) ) {
        const left = scrollToShow({ start: active.offsetLeft, size: active.offsetWidth, view: track.clientWidth, scroll: track.scrollLeft });
        if ( left !== null ) track.scrollLeft = left;
      }
      scroll.turn = turn;
      track.addEventListener("scroll", () => { if ( track.isConnected ) scroll.left = track.scrollLeft; }, { passive: true });
      scroll.left = track.scrollLeft;
    });
    this.#trackWatch.observe(track);
  }

  /** Issue #35: the hourglass on the cell of whoever the table is waiting for (engine §381), without redrawing the Strip. */
  markAwaited() {
    markAwaited(this.element, ".ddu-frieze__slot");
  }

  /* -------------------------------------------- */
  /*  Construction                                */
  /* -------------------------------------------- */

  #slot(combat, { combatant, active, played }) {
    const li = document.createElement("li");
    li.className = "ddu-frieze__slot";
    li.dataset.combatantId = combatant.id;
    // Optional colours (off by default): without data-colors the slot keeps the disposition frame.
    const colors = setting("friezeColors");
    if ( colors !== "disposition" ) {
      li.dataset.colors = colors;
      const color = initiativeColorOf(combatant.token, colors);
      if ( color === "hostile" ) li.dataset.camp = "hostile";
      else if ( color ) li.style.setProperty("--ddu-faction-color", color);
    }
    // Issue #35: the hourglass is placed through the combatant's token (or actor).
    if ( combatant.tokenId ) li.dataset.tokenId = combatant.tokenId;
    if ( combatant.actorId ) li.dataset.actorId = combatant.actorId;
    li.classList.toggle("ddu-frieze__slot--active", active);
    li.classList.toggle("ddu-frieze__slot--played", played);
    li.classList.toggle("ddu-frieze__slot--hidden", combatant.hidden);
    li.classList.toggle("ddu-frieze__slot--defeated", combatant.isDefeated);
    if ( game.user.isGM ) li.draggable = true;

    let portrait = this.portraits.get(combatant.id);
    if ( portrait ) {
      portrait.label = nameFor(combatant);
      portrait.img = combatant.img || null;
      portrait.showDeathSavesToEveryone = setting("friezeDeathSavesPublic");
      portrait.refresh();   // flash only if the HP really changed
    } else {
      portrait = new Portrait({
        token: combatant.token, actor: combatant.actor, shape: "card", showSide: true, label: nameFor(combatant),
        showDeathSavesToEveryone: setting("friezeDeathSavesPublic"),
        // 2026-11-06: an event of the engine's initiative (trap, lair action) has neither token nor actor: its image.
        img: combatant.img || null, where: "frieze"
      });
      portrait.element.classList.add("ddu-portrait--frieze");
      this.portraits.set(combatant.id, portrait);
    }
    li.append(portrait.element);

    const status = this.#statusIcon(combatant.actor);
    if ( status ) {
      const s = document.createElement("img");
      s.className = "ddu-frieze__status";
      s.src = status.img;
      s.alt = "";
      li.append(s);
    }

    // Initiative: badge for the GM (clickable) and during the roll; elsewhere in the tooltip.
    const hasInit = Number.isFinite(combatant.initiative);
    if ( hasInit && (game.user.isGM || !combat.started) && initiativeVisible(combatant, this.#initOpts) ) {
      const init = document.createElement("span");
      init.className = "ddu-frieze__init";
      init.textContent = formatInit(combatant.initiative);
      if ( game.user.isGM ) init.dataset.action = "editInitiative";
      li.append(init);
    }
    if ( !hasInit && combatant.isOwner ) {
      const roll = document.createElement("button");
      roll.type = "button";
      roll.className = "ddu-frieze__roll";
      roll.dataset.action = "rollInitiative";
      roll.dataset.tooltip = loc("Frieze.RollInitiative");
      roll.innerHTML = '<i class="fa-solid fa-dice-d20"></i>';
      li.append(roll);
    }

    const marker = document.createElement("span");
    marker.className = "ddu-frieze__marker";
    li.append(marker);

    // Decorations of other modules (api.ext.frieze.registerDecorator): classes, a border colour (`--ddu-ext-color`), badges,
    // lines at the end of the tooltip.
    const detail = { combatant, combat, active: !!active, played: !!played };
    const deco = decorateSlot(detail);
    if ( deco ) applyDecoration(li, deco, { detail });
    li.dataset.tooltipHtml = this.#tooltip(combatant, deco?.tooltip ?? []);
    li.dataset.tooltipDirection = "DOWN";
    return li;
  }

  get #initOpts() {
    return { enemyInitiative: setting("friezeEnemyInitiative") };
  }

  #statusIcon(actor) {
    if ( !actor ) return null;
    const effects = iconEffectsOf(actor);
    for ( const status of STATUS_PRIORITY ) {
      const effect = effects.find(e => e.statuses?.has(status));
      if ( effect ) return effect;
    }
    return null;
  }

  #tooltip(combatant, more = []) {
    const lines = [`<strong>${esc(nameFor(combatant))}</strong>`];
    const sub = subtitleFor(combatant);
    if ( sub ) lines.push(esc(sub));
    if ( Number.isFinite(combatant.initiative) && initiativeVisible(combatant, this.#initOpts) ) {
      lines.push(esc(loc("Frieze.InitiativeValue", { value: formatInit(combatant.initiative) })));
    }
    const budget = budgetOf(combatant);
    if ( budget ) {
      const pip = (on, kind, label) =>
        `<span class="ddu-pip ddu-pip--${kind}${on ? "" : " ddu-pip--spent"}" aria-label="${label}"></span>`;
      lines.push(`<span class="ddu-budget">${pip(budget.action, "action", loc("Budget.Action"))}`
        + `${pip(budget.bonus, "bonus", loc("Budget.Bonus"))}${pip(budget.reaction, "reaction", loc("Budget.Reaction"))}`
        + `${budget.attacksLeft ? ` <span>${esc(loc("Budget.Attacks", { n: budget.attacksLeft }))}</span>` : ""}</span>`);
    }
    const actor = combatant.actor;
    // HP as the portrait shows them to this viewer (setting "PV des créatures vus par les joueurs"): the Strip hides
    // the portrait's number slot, the tooltip gives them — written tier in tier mode.
    const health = actor ? healthOf(actor) : null;
    if ( health && (game.user.isGM || combatant.isOwner || !combatant.hidden) ) {
      const view = veilFor(health, healthPolicyFor(actor, setting("enemyHealth")));
      if ( isDead(actor) ) lines.push(esc(loc("Portrait.Tier.dead")));
      else if ( view.numbers ) lines.push(esc(loc("Portrait.HP", { value: health.value, max: health.max })));
      else if ( view.label ) lines.push(esc(loc(`Portrait.Tier.${view.tier}`)));
    }
    if ( actor && (game.user.isGM || combatant.isOwner || !combatant.hidden) ) {
      const names = iconEffectsOf(actor).map(e => esc(e.name));
      if ( names.length ) lines.push(`<em>${names.join(", ")}</em>`);
    }
    for ( const line of more ) lines.push(`<span class="ddu-ext-line">${esc(game.i18n.localize(line))}</span>`);
    return `<div class="ddu-tooltip">${lines.join("<br>")}</div>`;
  }

  #controls(combat) {
    const box = document.createElement("div");
    box.className = "ddu-frieze__controls";
    const button = (action, icon, label) =>
      `<button type="button" data-action="${action}" data-tooltip="${esc(loc(label))}">`
      + `<i class="fa-solid ${icon}"></i></button>`;
    const html = [];
    if ( game.user.isGM ) {
      if ( !combat.started ) {
        html.push(button("rollAll", "fa-users", "Frieze.RollAll"));
        html.push(button("rollNPC", "fa-user-group", "Frieze.RollNPC"));
        html.push(button("resetAll", "fa-rotate-left", "Frieze.Reset"));
        html.push(button("startCombat", "fa-play", "Frieze.Start"));
      } else {
        html.push(button("previousRound", "fa-backward-fast", "Frieze.PreviousRound"));
        html.push(button("previousTurn", "fa-backward-step", "Frieze.PreviousTurn"));
        html.push(button("nextTurn", "fa-forward-step", "Frieze.NextTurn"));
        html.push(button("nextRound", "fa-forward-fast", "Frieze.NextRound"));
        html.push(button("endCombat", "fa-flag-checkered", "Frieze.End"));
      }
      html.push(button("openTracker", "fa-list", "Frieze.OpenTracker"));
    } else if ( combat.started && combat.combatant?.isOwner ) {
      html.push(button("endTurn", "fa-hourglass-end", "Frieze.EndTurn"));
    }
    // Controls of other modules (api.ext.frieze.registerControl), after the built-in ones.
    for ( const c of extControlsOf(combat) ) {
      html.push(`<button type="button" class="ddu-ext-control" data-action="extControl" data-ext-id="${esc(c.id)}" data-tooltip="${esc(c.tooltip)}">`
        + `<i class="${esc(c.icon)}"></i></button>`);
    }
    box.innerHTML = html.join("");
    box.hidden = !html.length;
    return box;
  }

  #updateCaption() {
    const caption = this.element.querySelector(".ddu-frieze__caption");
    if ( !caption ) return;
    const combat = this.combat;
    const combatant = (this.hoveredId && combat?.combatants.get(this.hoveredId)) || combat?.combatant;
    if ( !combatant || !combatant.visible ) {
      caption.replaceChildren();
      return;
    }
    const sub = subtitleFor(combatant);
    caption.innerHTML = `<span class="ddu-frieze__name">${esc(nameFor(combatant))}</span>`
      + (sub ? ` <span class="ddu-frieze__sub">${esc(sub)}</span>` : "");
    for ( const li of this.element.querySelectorAll(".ddu-frieze__slot") ) {
      li.classList.toggle("ddu-frieze__slot--hover", li.dataset.combatantId === this.hoveredId);
    }
  }

  /* -------------------------------------------- */
  /*  Gestures                                    */
  /* -------------------------------------------- */

  #combatantOf(target) {
    const id = target?.closest?.("[data-combatant-id]")?.dataset.combatantId;
    return id ? this.combat?.combatants.get(id) ?? null : null;
  }

  #listen() {
    const el = this.element;
    el.addEventListener("click", event => this.#onClick(event));
    el.addEventListener("dblclick", event => {
      const combatant = this.#combatantOf(event.target);
      if ( combatant?.actor?.testUserPermission(game.user, "OBSERVER") ) combatant.actor.sheet.render(true);
    });
    el.addEventListener("pointerover", event => this.#onHover(event, true), { passive: true });
    el.addEventListener("pointerout", event => this.#onHover(event, false), { passive: true });

    // Issue #55: the mouse wheel over the portraits scrolls them sideways when they do not all fit.
    el.addEventListener("wheel", event => {
      const track = event.target.closest?.(".ddu-frieze__track");
      if ( !track || (track.scrollWidth <= track.clientWidth) ) return;
      const by = wheelScroll(event, track.clientWidth);
      if ( !by ) return;
      event.preventDefault();
      track.scrollLeft += by;
    }, { passive: false });

    // GM drag and drop to reorder.
    el.addEventListener("dragstart", event => {
      const li = event.target.closest?.(".ddu-frieze__slot");
      if ( !li || !game.user.isGM ) return;
      this.dragId = li.dataset.combatantId;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", JSON.stringify({ type: "ddu-frieze", id: this.dragId }));
      li.classList.add("ddu-frieze__slot--dragging");
    });
    el.addEventListener("dragover", event => {
      if ( !this.dragId ) return;
      const li = event.target.closest?.(".ddu-frieze__slot");
      if ( !li ) return;
      event.preventDefault();
      this.#clearDropMarks();
      li.classList.add(this.#dropSide(event, li) === "before" ? "ddu-drop--before" : "ddu-drop--after");
    });
    el.addEventListener("dragleave", event => {
      if ( !el.contains(event.relatedTarget) ) this.#clearDropMarks();
    });
    el.addEventListener("drop", event => this.#onDrop(event));
    el.addEventListener("dragend", () => {
      this.dragId = null;
      this.#clearDropMarks();
      el.querySelector(".ddu-frieze__slot--dragging")?.classList.remove("ddu-frieze__slot--dragging");
    });
  }

  async #onClick(event) {
    const combat = this.combat;
    if ( !combat ) return;
    const actionEl = event.target.closest("[data-action]");
    const action = actionEl?.dataset.action;
    const combatant = this.#combatantOf(event.target);

    switch ( action ) {
      case "rollInitiative": return combatant && rollInitiativeFor(combat, combatant, event);
      case "editInitiative": return combatant && this.#editInitiative(actionEl, combatant);
      case "rollAll": return combat.rollAll();
      case "rollNPC": return combat.rollNPC();
      case "resetAll": return combat.resetAll();
      case "startCombat": return combat.startCombat();
      case "previousRound": return combat.previousRound();
      case "previousTurn": return combat.previousTurn();
      case "nextTurn": return combat.nextTurn();
      case "nextRound": return combat.nextRound();
      case "endCombat": return combat.endCombat();
      case "endTurn": return combat.combatant?.isOwner && combat.nextTurn();
      case "openTracker": return ui.combat.renderPopout();
      case "extControl": return clickControl(actionEl.dataset.extId, combat, event);
    }

    // Click on a portrait: take control of its token if owned, then centre the view.
    if ( !combatant || !tokenVisible(combatant) ) return;
    const token = combatant.token.object;
    if ( combatant.isOwner ) token.control({ releaseOthers: true });
    canvas.animatePan({ x: token.center.x, y: token.center.y });
  }

  #onHover(event, entering) {
    const li = event.target.closest?.(".ddu-frieze__slot");
    const related = event.relatedTarget?.closest?.(".ddu-frieze__slot");
    if ( !entering && li && related === li ) return;
    if ( entering && li && related === li ) return;
    this.highlighted?._onHoverOut?.(event);
    this.highlighted = null;
    this.hoveredId = entering ? li?.dataset.combatantId ?? null : null;
    if ( entering && li ) {
      // Token highlight, like the native tracker (combat-tracker.mjs:555-564).
      const combatant = this.combat?.combatants.get(this.hoveredId);
      const token = combatant?.token?.object;
      if ( token && tokenVisible(combatant) && token._canHover(game.user, event) ) {
        token._onHoverIn(event, { hoverOutOthers: true });
        this.highlighted = token;
      }
    }
    this.#updateCaption();
  }

  /** Hovering a token on the canvas: highlight its portrait (the other way round). */
  onTokenHover(token, hovered) {
    if ( this.element.hidden ) return;
    const combatant = this.combat?.getCombatantsByToken?.(token.document)?.[0]
      ?? this.combat?.combatants.find(c => c.tokenId === token.id);
    if ( !combatant ) return;
    if ( hovered ) this.hoveredId = combatant.id;
    else if ( this.hoveredId === combatant.id ) this.hoveredId = null;
    this.#updateCaption();
  }

  #editInitiative(pill, combatant) {
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.className = "ddu-frieze__init-input";
    input.value = Number.isFinite(combatant.initiative) ? String(combatant.initiative) : "";
    pill.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const commit = async save => {
      if ( done ) return;
      done = true;
      const raw = input.value.trim().replace(",", ".");
      if ( save ) {
        const value = raw === "" ? null : Number(raw);
        if ( value === null || Number.isFinite(value) ) await combatant.update({ initiative: value });
      }
      this.render();
    };
    input.addEventListener("keydown", event => {
      // Enter / Escape do not bubble up: the engine listens to them for its aiming (SPEC §8.4).
      if ( event.key === "Enter" ) { event.preventDefault(); event.stopPropagation(); commit(true); }
      else if ( event.key === "Escape" ) { event.preventDefault(); event.stopPropagation(); commit(false); }
    });
    input.addEventListener("blur", () => commit(true));
  }

  #dropSide(event, li) {
    const box = li.getBoundingClientRect();
    return event.clientX < box.left + (box.width / 2) ? "before" : "after";
  }

  #clearDropMarks() {
    for ( const li of this.element.querySelectorAll(".ddu-drop--before, .ddu-drop--after") ) {
      li.classList.remove("ddu-drop--before", "ddu-drop--after");
    }
  }

  async #onDrop(event) {
    const id = this.dragId;
    this.dragId = null;
    const li = event.target.closest?.(".ddu-frieze__slot");
    const side = li ? this.#dropSide(event, li) : null;
    this.#clearDropMarks();
    const combat = this.combat;
    if ( !id || !li || !combat || !game.user.isGM ) return;
    event.preventDefault();

    const order = combat.turns.map(c => ({ id: c.id, initiative: c.initiative }));
    const from = order.findIndex(c => c.id === id);
    const target = order.findIndex(c => c.id === li.dataset.combatantId);
    if ( from < 0 || target < 0 ) return;
    let to = side === "before" ? target : target + 1;   // place in the original list
    if ( from < to ) to -= 1;                           // … then without the moved element
    const updates = reorder(order, id, to);
    if ( !updates.length ) return;
    // The core keeps the active combatant on itself (Combatant._preUpdateOperation, combatant.mjs:249).
    await combat.updateEmbeddedDocuments("Combatant", updates.map(u => ({ _id: u.id, initiative: u.initiative })));
  }

  #contextMenu() {
    const combatantOf = target => this.#combatantOf(target);
    const gm = () => game.user.isGM;
    const base = [
      {
        label: "DDU.Frieze.Menu.Ping", icon: '<i class="fa-solid fa-bullseye"></i>',
        visible: target => tokenVisible(combatantOf(target) ?? {}),
        onClick: (_event, target) => {
          const c = combatantOf(target);
          if ( c && tokenVisible(c) ) canvas.ping(c.token.object.center);
        }
      },
      {
        label: "DDU.Frieze.Menu.Reroll", icon: '<i class="fa-solid fa-dice-d20"></i>',
        visible: target => !!combatantOf(target)?.isOwner,
        onClick: (event, target) => {
          const c = combatantOf(target);
          if ( c ) rollInitiativeFor(this.combat, c, event);
        }
      },
      {
        label: "DDU.Frieze.Menu.ClearInitiative", icon: '<i class="fa-solid fa-eraser"></i>',
        visible: gm,
        onClick: (_event, target) => combatantOf(target)?.update({ initiative: null })
      },
      {
        label: "DDU.Frieze.Menu.SetActive", icon: '<i class="fa-solid fa-play"></i>',
        visible: target => gm() && !!this.combat?.started && !!combatantOf(target),
        onClick: (_event, target) => {
          const index = this.combat.turns.findIndex(t => t.id === combatantOf(target)?.id);
          if ( index >= 0 ) this.combat.update({ turn: index });
        }
      },
      {
        label: "DDU.Frieze.Menu.ToggleHidden", icon: '<i class="fa-solid fa-eye-slash"></i>',
        visible: gm,
        onClick: (_event, target) => {
          const c = combatantOf(target);
          if ( c ) c.update({ hidden: !c.hidden });
        }
      },
      {
        label: "DDU.Frieze.Menu.ToggleDefeated", icon: '<i class="fa-solid fa-skull"></i>',
        visible: gm,
        onClick: (_event, target) => {
          const c = combatantOf(target);
          if ( c ) toggleDefeated(c);
        }
      },
      {
        label: "DDU.Frieze.Menu.Remove", icon: '<i class="fa-solid fa-trash"></i>',
        visible: gm,
        onClick: (_event, target) => combatantOf(target)?.delete()
      }
    ];
    const menu = new foundry.applications.ux.ContextMenu(this.element, ".ddu-frieze__slot", base, { jQuery: false, fixed: true });
    // Entries of other modules for this combatant (api.ext.frieze.registerMenu), read at each opening (`onOpen` runs before the
    // menu is drawn, as in the Party column).
    menu.onOpen = target => {
      const combatant = combatantOf(target);
      menu.menuItems = [...base, ...(combatant ? friezeMenu({ combatant, combat: this.combat }) : [])];
    };
  }

  /** On entering combat: the initiative value above each head (BG3), on this client. */
  announceInitiative(combat) {
    if ( !setting("friezeInitiativeText") || !canvas.ready ) return;
    for ( const combatant of combat.turns ) {
      if ( !Number.isFinite(combatant.initiative) || !combatant.visible ) continue;
      if ( !initiativeVisible(combatant, this.#initOpts) || !tokenVisible(combatant) ) continue;
      const token = combatant.token.object;
      canvas.interface.createScrollingText(token.center, loc("Frieze.InitiativeText", {
        value: formatInit(combatant.initiative)
      }), {
        anchor: CONST.TEXT_ANCHOR_POINTS.TOP, direction: CONST.TEXT_ANCHOR_POINTS.TOP,
        distance: token.h, duration: 2500, fontSize: 28, fill: getComputedStyle(document.documentElement).getPropertyValue("--ddu-text-on-image").trim() || "#f2e8d5", stroke: 0x000000, strokeThickness: 4
      });
    }
  }
}

function formatInit(value) {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}
