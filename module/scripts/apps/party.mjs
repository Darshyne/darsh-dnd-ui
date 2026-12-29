/**
 * The Party: column of character portraits on the side (SPEC §6).
 * DOM component in fixed position (see #place).
 *
 * Per member: card portrait (veil, HP), crown on the controlled character, crossed swords if in
 * combat, effects column on the right (concentration first), raised hand, inspiration, player's edging.
 * Their companions and summons follow, smaller. Portraits are kept from one render to the next.
 */
import { Portrait } from "./portrait.mjs";
import { markAwaited } from "./awaiting.mjs";
import { orderMembers, mergeOrder, moveMember, effectColumn, companionRows } from "../core/party.mjs";
import {
  partyActors, primaryPartyMembers, companionsOf, ownerColor, currentActor, tokenOnScene, combatantOf, effectsOf, hasInspiration
} from "../adapter/party.mjs";
import { viewedCombat } from "../adapter/combat.mjs";
import { budgetOf, setHeroicOf, tokenMenuOf } from "../adapter/engine.mjs";
import { extMembers, extCompanions, decorateMember, partyMenu } from "../adapter/extensions.mjs";
import { applyDecoration } from "./ext-dom.mjs";
import { MODULE_ID, loc, setting } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export class Party {
  constructor() {
    this.element = document.createElement("section");
    this.element.id = "ddu-party";
    this.element.className = "ddu-party";
    /** @type {Map<string, Portrait>} key: "a:<actorId>" or "t:<tokenId>" */
    this.portraits = new Map();
    this.highlighted = null;
    this.dragId = null;
    this.#listen();
  }

  attach() {
    const right = setting("partyPosition") === "right";
    this.element.classList.toggle("ddu-party--right", right);
    (document.getElementById("interface") ?? document.body).append(this.element);
    if ( !this.menu ) this.menu = this.#contextMenu();
    if ( !this.onResize ) {
      this.onResize = foundry.utils.debounce(() => this.#place(), 50);
      window.addEventListener("resize", this.onResize);
    }
    this.#place();
  }

  /**
   * Fixed position, centred vertically. On the left: **stuck to the screen edge** (user request,
   * 2026-09-27), unless it would overlap the scene tools (the GM has a long column of them): it then goes
   * next to them, in the 2nd column of #ui-left. On the right: against the sidebar.
   */
  #place() {
    const style = this.element.style;
    if ( this.element.classList.contains("ddu-party--right") ) {
      const sidebar = document.getElementById("sidebar")?.getBoundingClientRect();
      style.left = "";
      style.right = `${Math.round(sidebar ? window.innerWidth - sidebar.left + 8 : 16)}px`;
      return;
    }
    style.right = "";
    const height = this.element.getBoundingClientRect().height;
    const top = (window.innerHeight - height) / 2;
    // Real bottom of the scene tools: the last button displayed, not the element (which stretches).
    let controlsBottom = 0;
    for ( const b of document.querySelectorAll("#scene-controls button") ) {
      const r = b.getBoundingClientRect();
      if ( r.height ) controlsBottom = Math.max(controlsBottom, r.bottom);
    }
    const players = document.getElementById("players")?.getBoundingClientRect();
    // "Groupe : placement" client setting: automatic (edge if nothing is overlapped), always at the edge,
    // always next to the tools.
    const placement = setting("partyPlacement");
    const clear = placement === "edge" ? true : placement === "beside" ? false
      : (top > controlsBottom + 8) && (!players?.height || (top + height < players.top - 8));
    if ( clear ) style.left = "0px";
    else {
      const column = document.getElementById("ui-left-column-2")?.getBoundingClientRect();
      style.left = `${Math.round(column?.left ?? 104)}px`;
    }
    this.element.classList.toggle("ddu-party--edge", clear);
  }

  /** Side change: the element is simply moved. */
  reattach() {
    this.element.remove();
    this.attach();
    this.render();
  }

  scheduleRender = foundry.utils.debounce(() => this.render(), 30);

  render() {
    const combat = viewedCombat();
    const show = setting("party") && setting("partyPosition") !== "hidden"
      && !(setting("partyHideInCombat") && combat?.started);
    // Other modules may change who is in the party (api.ext.party.registerMembers).
    const actors = show ? extMembers(partyActors({ mode: setting("partyMembers"), connectedOnly: setting("partyConnectedOnly") }),
      { mode: setting("partyMembers"), connectedOnly: !!setting("partyConnectedOnly") }) : [];
    this.element.hidden = !actors.length;

    const members = new Set(actors);
    const mine = game.user.character ?? null;
    // Issue #25: the dnd5e Primary Party sets the order for members the GM has not arranged (instead of name).
    const primary = (setting("partyMembers") === "primary") ? (primaryPartyMembers() ?? []).map(a => a.id) : [];
    const ordered = orderMembers(actors.map(a => ({ id: a.id, name: a.name, actor: a })),
      mergeOrder(setting("partyOrder") ?? [], primary), mine?.id ?? null);
    const current = currentActor();

    // Build the list of entries (members then their companions) before reusing the portraits.
    const entries = [];
    for ( const { actor } of ordered ) {
      entries.push({ key: `a:${actor.id}`, actor, token: null, companion: false });
      if ( setting("partyCompanions") ) {
        // … and add companions to a member (api.ext.party.registerCompanions).
        for ( const token of extCompanions(actor, members, companionsOf(actor, members)) ) {
          entries.push({ key: `t:${token.id}`, actor: token.actor, token, companion: true, of: actor });
        }
      }
    }
    const keep = new Set(entries.map(e => e.key));
    for ( const [key, p] of this.portraits ) {
      if ( !keep.has(key) ) { p.destroy(); this.portraits.delete(key); }
    }

    this.element.replaceChildren();
    if ( !entries.length ) { this.#placedShape = null; return; }
    // Button at the head of the column: fold the Party (only the button remains) or unfold it. Client setting.
    const collapsed = !!setting("partyCollapsed");
    this.element.classList.toggle("ddu-party--collapsed", collapsed);
    // PR #36: companions beside their character (client setting) instead of beneath.
    const beside = setting("partyCompanionsPlace") === "beside";
    this.element.classList.toggle("ddu-party--beside", beside);
    const left = setting("partyPosition") !== "right";
    const icon = collapsed ? "fa-users" : (left ? "fa-chevron-left" : "fa-chevron-right");
    this.element.insertAdjacentHTML("beforeend", `<button type="button" class="ddu-party__toggle" data-tooltip="${
      esc(loc(collapsed ? "Party.Show" : "Party.Hide"))}"><i class="fa-solid ${icon}"></i></button>`);
    // The place depends on the column's height: who is in it, folded or not, and the side. None of that has changed (an HP, an
    // effect, a selected token): the column stays where it is, without measuring.
    const shape = `${collapsed}|${left}|${beside}|${entries.map(e => e.key).join(",")}`;
    if ( !collapsed ) {
      const list = document.createElement("ol");
      list.className = "ddu-party__list";
      if ( beside ) for ( const row of companionRows(entries) ) list.append(this.#row(row, combat, current));
      else for ( const entry of entries ) list.append(this.#member(entry, combat, current));
      this.element.append(list);
      this.markAwaited();
    }
    if ( shape !== this.#placedShape ) {
      this.#placedShape = shape;
      this.#placeSoon();
    }
  }

  /** What the column was last placed for (see `render`). */
  #placedShape = null;

  /** A measurement requested, not yet done. */
  #placing = null;

  /**
   * Place the column at the next frame, only once. `#place` measures the column, the scene tools and the player list
   * (`getBoundingClientRect`): done right here, just after redrawing, the measurement forced the browser to redo the whole
   * interface layout at each drawing of the Party.
   */
  #placeSoon() {
    this.#placing ??= requestAnimationFrame(() => {
      this.#placing = null;
      if ( !this.element.hidden ) this.#place();
    });
  }

  /** Issue #35: the hourglass on the portrait of whoever the table is waiting for (engine §381), without redrawing the column. */
  markAwaited() {
    markAwaited(this.element, ".ddu-party__member", ".ddu-party__frame");
  }

  /** Place the column again (scene tools changed, window resized). */
  place() {
    if ( !this.element.hidden ) this.#place();
  }

  /* -------------------------------------------- */

  /** A character and its companions on one row: the companions beside the portrait, toward the inside of the screen. */
  #row({ member, companions }, combat, current) {
    const row = document.createElement("li");
    row.className = "ddu-party__row";
    row.append(this.#member(member, combat, current, "div"));
    if ( companions.length ) {
      const side = document.createElement("div");
      side.className = "ddu-party__companions";
      side.append(...companions.map(c => this.#member(c, combat, current, "div")));
      row.append(side);
    }
    return row;
  }

  #member({ key, actor, token, companion }, combat, current, tag = "li") {
    const li = document.createElement(tag);
    li.className = "ddu-party__member";
    li.classList.toggle("ddu-party__member--companion", companion);
    li.dataset.key = key;
    li.dataset.actorId = actor.id;
    if ( token ) li.dataset.tokenId = token.id;
    // Drag: the GM reorders the party; a player places their character's token if it is not already on the scene.
    // Never a companion or a summon: their token already exists, the core would place a double of it (Lumière, 0.16.2).
    if ( game.user.isGM && !companion ) li.draggable = true;
    else if ( actor.isOwner && !companion && !tokenOnScene(actor) ) li.draggable = true;

    const color = ownerColor(actor);
    if ( color ) li.style.setProperty("--ddu-player", color);

    // Combat: in combat (swords), its turn (golden edging), already played this round.
    const combatant = combatantOf(actor, combat);
    const index = combatant ? combat.turns.indexOf(combatant) : -1;
    li.classList.toggle("ddu-party__member--combat", !!combatant);
    li.classList.toggle("ddu-party__member--turn", !!combatant && combat.started && index === combat.turn);
    li.classList.toggle("ddu-party__member--played", !!combatant && combat.started && index < combat.turn);
    li.classList.toggle("ddu-party__member--current", !companion && current?.id === actor.id);

    let portrait = this.portraits.get(key);
    if ( portrait ) portrait.refresh();
    else {
      portrait = new Portrait({
        actor, token, shape: "card", policy: setting("partyHealthExact") ? "exact" : null, where: "party"
      });
      portrait.element.classList.add("ddu-portrait--party");
      this.portraits.set(key, portrait);
    }

    const frame = document.createElement("div");
    frame.className = "ddu-party__frame";
    frame.append(portrait.element);
    if ( !companion ) {
      frame.insertAdjacentHTML("beforeend", '<i class="ddu-party__crown fa-solid fa-crown"></i>'
        + '<i class="ddu-party__swords fa-solid fa-swords"></i>');
      if ( actor.getFlag(MODULE_ID, "handRaised") ) {
        frame.insertAdjacentHTML("beforeend",
          `<i class="ddu-party__hand fa-solid fa-hand" data-tooltip="${esc(loc("Party.HandRaised"))}"></i>`);
      }
      // Engine §282: the GM sees the star of each player character, dimmed when they do not have Inspiration; a click gives or removes it.
      const inspired = hasInspiration(actor);
      const gm = game.user.isGM && (actor.type === "character");
      if ( inspired || gm ) {
        const tip = gm ? loc(inspired ? "Party.InspirationRemove" : "Party.InspirationGive") : loc("Party.Inspiration");
        frame.insertAdjacentHTML("beforeend", `<i class="ddu-party__inspiration ${inspired ? "fa-solid" : "fa-regular ddu-party__inspiration--off"}`
          + `${gm ? " ddu-party__inspiration--gm" : ""} fa-star" data-tooltip="${esc(tip)}"></i>`);
      }
      const budget = combatant && combat.started ? budgetOf(combatant) : null;
      if ( budget ) {
        const pip = (on, kind) => `<span class="ddu-pip ddu-pip--${kind}${on ? "" : " ddu-pip--spent"}"></span>`;
        frame.insertAdjacentHTML("beforeend", `<span class="ddu-party__budget">${pip(budget.action, "action")}`
          + `${pip(budget.bonus, "bonus")}${pip(budget.reaction, "reaction")}</span>`);
      }
    }
    li.append(frame);

    // Effects column on the right: concentration first, 3 visible + "+n".
    const { shown, rest, more } = effectColumn(effectsOf(actor), companion ? 1 : 3);
    if ( shown.length ) {
      const col = document.createElement("div");
      col.className = "ddu-party__effects";
      const none = game.i18n.localize("COMMON.None");
      col.innerHTML = shown.map(e => {
        const tip = e.duration && e.duration !== none ? `${e.name} (${e.duration})` : e.name;
        return `<img class="ddu-party__effect${e.concentration ? " ddu-party__effect--concentration" : ""}" `
          + `src="${esc(e.img)}" alt="" data-tooltip="${esc(tip)}">`;
      }).join("") + (more ? `<span class="ddu-party__more" data-tooltip="${esc(
        rest.map(e => e.name).join(", "))}">+${more}</span>` : "");
      li.append(col);
    }

    li.dataset.tooltip = token?.name ?? actor.name;
    li.dataset.tooltipDirection = setting("partyPosition") === "right" ? "LEFT" : "RIGHT";
    // Decorations of other modules (api.ext.party.registerDecorator): classes and colour on the member, badges on its frame,
    // lines after the name in the tooltip.
    const detail = { actor, token: token ?? null, companion: !!companion, combatant: combatant ?? null };
    const deco = decorateMember(detail);
    if ( deco ) {
      applyDecoration(li, deco, { badgeHost: frame, detail });
      if ( deco.tooltip.length ) {
        li.dataset.tooltipHtml = `<div class="ddu-tooltip">${[li.dataset.tooltip, ...deco.tooltip.map(t => game.i18n.localize(t))].map(esc).join("<br>")}</div>`;
        delete li.dataset.tooltip;
      }
    }
    return li;
  }

  /* -------------------------------------------- */
  /*  Gestures                                    */
  /* -------------------------------------------- */

  #resolve(target) {
    const li = target?.closest?.(".ddu-party__member");
    if ( !li ) return null;
    const token = li.dataset.tokenId ? canvas.scene?.tokens.get(li.dataset.tokenId) : null;
    const actor = token?.actor ?? game.actors.get(li.dataset.actorId);
    // `tokenOnScene` already returns a TokenDocument (`getActiveTokens(false, true)`): before 0.9.0 `.document` was read from it,
    // so nothing — a character's portrait had neither click selection, nor "Cibler", nor "Signaler".
    return actor ? { li, actor, token: token ?? tokenOnScene(actor) ?? null } : null;
  }

  #listen() {
    const el = this.element;
    el.addEventListener("click", event => {
      if ( event.target.closest?.(".ddu-party__toggle") ) {
        return game.settings.set(MODULE_ID, "partyCollapsed", !setting("partyCollapsed"));
      }
      const r = this.#resolve(event.target);
      if ( !r ) return;
      if ( event.target.closest?.(".ddu-party__inspiration--gm") ) return setHeroicOf(r.actor, !hasInspiration(r.actor));
      const placeable = r.token?.object;
      if ( !placeable || !placeable.visible ) return;
      if ( r.actor.isOwner ) placeable.control({ releaseOthers: !(event.ctrlKey || event.metaKey || event.shiftKey) });
      canvas.animatePan({ x: placeable.center.x, y: placeable.center.y });
    });
    el.addEventListener("dblclick", event => {
      const r = this.#resolve(event.target);
      if ( r?.actor.testUserPermission(game.user, "OBSERVER") ) r.actor.sheet.render(true);
    });
    el.addEventListener("pointerover", event => this.#onHover(event, true), { passive: true });
    el.addEventListener("pointerout", event => this.#onHover(event, false), { passive: true });

    // Drag: on the canvas, the core places the actor's token (Actor data); in the column,
    // the GM reorders the party.
    el.addEventListener("dragstart", event => {
      const r = this.#resolve(event.target);
      if ( !r ) return;
      if ( !r.li.draggable ) return event.preventDefault();
      this.dragId = r.li.classList.contains("ddu-party__member--companion") ? null : r.actor.id;
      event.dataTransfer.effectAllowed = "copyMove";
      event.dataTransfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: r.actor.uuid }));
    });
    el.addEventListener("dragover", event => {
      if ( !this.dragId || !game.user.isGM ) return;
      const li = event.target.closest?.(".ddu-party__member:not(.ddu-party__member--companion)");
      if ( !li ) return;
      event.preventDefault();
      this.#clearDropMarks();
      li.classList.add(this.#dropSide(event, li) === "before" ? "ddu-drop--before" : "ddu-drop--after");
    });
    el.addEventListener("drop", event => this.#onDrop(event));
    el.addEventListener("dragend", () => {
      this.dragId = null;
      this.#clearDropMarks();
    });
  }

  #onHover(event, entering) {
    const li = event.target.closest?.(".ddu-party__member");
    const related = event.relatedTarget?.closest?.(".ddu-party__member");
    if ( li && related === li ) return;
    this.highlighted?._onHoverOut?.(event);
    this.highlighted = null;
    if ( !entering || !li ) return;
    const placeable = this.#resolve(li)?.token?.object;
    if ( placeable?.visible && placeable._canHover(game.user, event) ) {
      placeable._onHoverIn(event, { hoverOutOthers: true });
      this.highlighted = placeable;
    }
  }

  /** Hovering a token on the canvas: highlight its portrait. */
  onTokenHover(token, hovered) {
    const actorId = token.actor?.id;
    for ( const li of this.element.querySelectorAll(".ddu-party__member") ) {
      const match = li.dataset.tokenId ? li.dataset.tokenId === token.id : li.dataset.actorId === actorId;
      if ( match ) li.classList.toggle("ddu-party__member--hover", hovered);
    }
  }

  #dropSide(event, li) {
    const box = li.getBoundingClientRect();
    return event.clientY < box.top + (box.height / 2) ? "before" : "after";
  }

  #clearDropMarks() {
    for ( const li of this.element.querySelectorAll(".ddu-drop--before, .ddu-drop--after") ) {
      li.classList.remove("ddu-drop--before", "ddu-drop--after");
    }
  }

  async #onDrop(event) {
    const id = this.dragId;
    this.dragId = null;
    const li = event.target.closest?.(".ddu-party__member:not(.ddu-party__member--companion)");
    const side = li ? this.#dropSide(event, li) : null;
    this.#clearDropMarks();
    if ( !id || !li || !game.user.isGM ) return;
    event.preventDefault();
    event.stopPropagation();
    const visible = [...this.element.querySelectorAll(".ddu-party__member:not(.ddu-party__member--companion)")]
      .map(x => x.dataset.actorId);
    const from = visible.indexOf(id);
    let to = visible.indexOf(li.dataset.actorId) + (side === "after" ? 1 : 0);
    if ( from < to ) to -= 1;
    await game.settings.set(MODULE_ID, "partyOrder", moveMember(visible, id, to));
  }

  #contextMenu() {
    const resolve = target => this.#resolve(target);
    const base = [
      {
        label: "DDU.Party.Menu.Sheet", icon: '<i class="fa-solid fa-user"></i>',
        visible: t => !!resolve(t)?.actor.testUserPermission(game.user, "OBSERVER"),
        onClick: (_e, t) => resolve(t)?.actor.sheet.render(true)
      },
      {
        label: "DDU.Party.Menu.Target", icon: '<i class="fa-solid fa-bullseye"></i>',
        visible: t => !!resolve(t)?.token?.object?.visible,
        onClick: (_e, t) => {
          const placeable = resolve(t)?.token?.object;
          placeable?.setTarget(!placeable.isTargeted, { releaseOthers: false });
        }
      },
      {
        label: "DDU.Party.Menu.RaiseHand", icon: '<i class="fa-solid fa-hand"></i>',
        visible: t => {
          const r = resolve(t);
          return !!r?.actor.isOwner && !r.li.classList.contains("ddu-party__member--companion")
            && !r.actor.getFlag(MODULE_ID, "handRaised");
        },
        onClick: (_e, t) => resolve(t)?.actor.setFlag(MODULE_ID, "handRaised", true)
      },
      {
        label: "DDU.Party.Menu.LowerHand", icon: '<i class="fa-regular fa-hand"></i>',
        visible: t => {
          const r = resolve(t);
          return !!(r?.actor.isOwner || game.user.isGM) && !!r?.actor.getFlag(MODULE_ID, "handRaised");
        },
        onClick: (_e, t) => resolve(t)?.actor.unsetFlag(MODULE_ID, "handRaised")
      },
      {
        label: "DDU.Party.Menu.GiveHeroic", icon: '<i class="fa-solid fa-star"></i>',
        visible: t => { const a = resolve(t)?.actor; return game.user.isGM && (a?.type === "character") && !hasInspiration(a); },
        onClick: (_e, t) => setHeroicOf(resolve(t)?.actor, true)
      },
      {
        label: "DDU.Party.Menu.RemoveHeroic", icon: '<i class="fa-regular fa-star"></i>',
        visible: t => { const a = resolve(t)?.actor; return game.user.isGM && (a?.type === "character") && hasInspiration(a); },
        onClick: (_e, t) => setHeroicOf(resolve(t)?.actor, false)
      },
      {
        label: "DDU.Party.Menu.Ping", icon: '<i class="fa-solid fa-location-crosshairs"></i>',
        visible: t => !!resolve(t)?.token?.object?.visible,
        onClick: (_e, t) => {
          const placeable = resolve(t)?.token?.object;
          if ( placeable ) canvas.ping(placeable.center);
        }
      }
    ];
    const menu = new foundry.applications.ux.ContextMenu(this.element, ".ddu-party__member", base, { jQuery: false, fixed: true });
    // SPEC §6.4 (0.9.0): below the portrait's entries, those of the engine's context menu for this token — what the
    // token in hand can do with it (follow, trade, observe…), without having to look for it on the map. Read again at
    // each opening: `onOpen` runs before the menu renders (applications/ux/context-menu.mjs:599).
    menu.onOpen = target => {
      // The engine also offers "Donner / Retirer l'Inspiration héroïque" to the GM: those of the portrait are enough.
      const own = new Set(["DND5ECOMBAT.Heroique.MenuDonner", "DND5ECOMBAT.Heroique.MenuRetirer"].map(k => game.i18n.localize(k)));
      const extra = tokenMenuOf(resolve(target)?.token).filter(entry => !own.has(entry.label)).map(entry => ({
        label: entry.label, icon: `<i class="${foundry.utils.escapeHTML(entry.icon ?? "")}"></i>`, group: "engine",
        onClick: event => entry.run(event)
      }));
      // Entries of other modules for this portrait (api.ext.party.registerMenu).
      const r = resolve(target);
      const more = r ? partyMenu({ actor: r.actor, token: r.token ?? null, companion: r.li.classList.contains("ddu-party__member--companion") }) : [];
      menu.menuItems = [...base, ...extra, ...more];
    };
    return menu;
  }
}
