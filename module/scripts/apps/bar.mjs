/**
 * La Barre : HUD du bas façon BG3 (SPEC §5).
 *
 *   [d20] (portrait) [armes] | filtres au-dessus | grille à conteneurs + barres rouges | [verrou + −] (Fin du tour)
 *                            | onglets en dessous                                        |
 *
 * Composant DOM posé dans #ui-bottom. Toute action passe par le système : `activity.use()` / `item.use()`
 * (le moteur de combat s'y branche), `combat.nextTurn()`, `actor.shortRest()`… La disposition (cases,
 * largeurs, rangées, jeux d'armes) est un flag de l'acteur, modifié par glisser-déposer.
 */
import { Portrait } from "./portrait.mjs";
import { D20Panel } from "./d20.mjs";
import { shortTooltip, fullTooltip } from "./tooltip.mjs";
import {
  CONTAINERS, TABS, tabContainer, isMove, normalize, columnsOf, place, remove, move, populate, populateTab, retab, cleanup, withdrawRefs, VERSION,
  resize, setRows, setWeapon, setActiveWeapons, seedWeapons, restoreLost, moveWeapon, unpair, activeWeaponRefs,
  heldHands, summonedSet, equipView, SUMMONED_SET, weaponRotation, cycleWeaponKey, holdWeaponKey, summonedRefs
} from "../core/layout.mjs";
import { roman, matchesFilter, hidesUnprepared } from "../core/cells.mjs";
import { rememberedTab, rememberTab } from "../core/bar-tab.mjs";
import { restoreShortTooltips } from "../core/short-tooltips.mjs";
import {
  refOf, resolveRef, validRefs, inactiveRefs, autoEntries, tabRefs, classLabel, slotsOf, hasCantrips, classResources,
  cellView, castActivityOf, weaponsOf, equipWeaponSet, enchantmentsOf, tabOf, offhandMode, isTwoHanded, pairOf
} from "../adapter/items.mjs";
import { iconEffectsOf, adjustHP } from "../adapter/actor.mjs";
import { hpMenuAnchor, planOf } from "../core/hp-adjust.mjs";
import { layoutHost, readLayout, writeLayout } from "../adapter/forms.mjs";
import { matcherFor, equipActive } from "../adapter/weapon-return.mjs";
import { isSpellWeaponRef, isHandOnlyRef, isSpellWeaponItem } from "../adapter/spell-weapons.mjs";
import { viewedCombat, nameFor } from "../adapter/combat.mjs";
import { combatantOf, currentActor } from "../adapter/party.mjs";
import { budgetOf, movementOf, multiattackOf, lightOf, carriedLightOf, toggleLight, sneakingOf, toggleSneak, climbOf, climbEntriesOf, issuesOf, nonLethalOf, setNonLethalOf, ammoOf, setAmmoOf, withoutDasAvailable, useWithoutDas, correctionAvailable, openCorrection, useFromBar, gripOf } from "../adapter/engine.mjs";
import { climbButtonShown, ringTooltip } from "../core/climb.mjs";
import { WeaponSetsConfig } from "./weapon-sets.mjs";
import {
  extTabsOf, extZonesOf, actionView, useAction, extButtonsOf, clickButton, hasCellDecorators, decorateCell, hasUseHandlers,
  runUseHandlers, isActionRef
} from "../adapter/extensions.mjs";
import { isExtTab, zoneColumns, normalizeOptions } from "../core/extensions.mjs";
import { badgeHTML } from "./ext-dom.mjs";
import { MODULE_ID, loc, setting } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/**
 * Issue #31 du moteur : la règle maison des potions de soins (action Bonus : soin lancé ; action : soin maximal) — `api.ui.potion` du
 * moteur, null sans la règle, pour autre chose qu'une potion de soins, ou avec un moteur plus ancien.
 */
function potionChoiceOf(activity) {
  try { return activity ? (game.modules.get("dnd5e-combat")?.api?.ui?.potion?.(activity) ?? null) : null; } catch { return null; }
}

/** Touches des 12 premières cases de l'onglet Personnalisé (BG3 : 1 – 0, -, =). */
export const CUSTOM_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];

/** §52 : durée de l'animation de rotation des jeux d'armes (la même qu'en CSS, `ddu-weapons-spin`). */
const WEAPON_SPIN_MS = 280;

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
    this.menu ??= this.#contextMenu();
  }

  scheduleRender = foundry.utils.debounce(() => this.render(), 40);

  /* -------------------------------------------- */
  /*  Données                                     */
  /* -------------------------------------------- */

  /** Acteur montré : le token contrôlé (s'il le possède, ou MJ), sinon son personnage. */
  #pickActor() {
    const actor = currentActor();
    if ( !actor ) return null;
    if ( !(game.user.isGM || actor.testUserPermission(game.user, "OBSERVER")) ) return null;
    if ( !["character", "npc"].includes(actor.type) ) return null;
    return actor;
  }

  /** Peut agir et réarranger : propriétaire de l'acteur montré et de celui qui porte la disposition. */
  get canEdit() {
    return !!this.actor?.isOwner && (this.host?.host?.isOwner ?? true);
  }

  get locked() {
    return !!this.layout?.locked || (!game.user.isGM && setting("barLockPlayers"));
  }

  /**
   * Peut changer la disposition des icônes : ni verrou, ni lecture seule. Le verrou fige tout (demande de
   * l'utilisateur, 2026-09-27) : glisser, déposer, retirer, barres rouges. Utiliser les cases, changer de jeu
   * d'armes et le nombre de rangées restent libres.
   */
  get canArrange() {
    return this.canEdit && !this.locked;
  }

  /**
   * Lit la disposition, retire ce qui n'existe plus, place les nouveautés ; enregistre si besoin. Un acteur
   * transformé a la sienne par forme, rangée sur l'acteur d'origine (adapter/forms.mjs).
   */
  #loadLayout(actor) {
    let layout = normalize(readLayout(this.host));
    let dirty = false;
    const c = cleanup(layout, validRefs(actor));
    if ( c.changed ) { layout = c.layout; dirty = true; }
    // 0.19.0 : une arme revenue (ramassée, sous un nouvel identifiant) reprend la place qu'elle avait quittée ; équipée si son jeu
    // est en main (adapter/weapon-return.mjs). Le MJ actif le fait aussi à l'arrivée de l'objet, même sans Barre ouverte.
    const back = restoreLost(layout, validRefs(actor), matcherFor(actor, layout), pairOf(actor));
    if ( back.changed ) {
      layout = back.layout;
      dirty = true;
      if ( this.canEdit && back.restored.length ) equipActive(actor, layout, back.restored);
    }
    if ( layout.v < VERSION ) { layout = withdrawRefs(layout, inactiveRefs(actor)); dirty = true; }
    const p = populate(layout, autoEntries(actor));
    if ( p.changed ) { layout = p.layout; dirty = true; }
    // 0.20.2 : un objet que son classement a changé d'onglet y part (puis populateTab l'y range).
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
   * Écriture groupée de la disposition. Tant qu'elle n'est pas partie et revenue, la disposition locale fait
   * foi : sinon l'`updateActor` d'une écriture précédente relirait un flag plus ancien et annulerait le
   * dernier geste (bogue vu en jeu : verrou, rangée et barre rouge revenaient en arrière).
   */
  #save(layout) {
    this.pending = true;
    this.#flush(this.host, layout);
  }

  #flush = foundry.utils.debounce(async (host, layout) => {
    try {
      await writeLayout(host, layout);
    } finally {
      if ( this.layout === layout ) this.pending = false;
    }
  }, 250);

  /** Change la disposition : affichage immédiat, écriture groupée. */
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
  /*  Rendu                                       */
  /* -------------------------------------------- */

  render({ keepLayout = false } = {}) {
    const actor = setting("bar") ? this.#pickActor() : null;
    if ( actor !== this.actor ) {
      this.portrait?.destroy();
      this.portrait = null;
      this.filter = null;
      this.pending = false;
      // Calculé une fois par acteur montré : un objet ramassé en forme animale ne doit pas changer de clé.
      this.host = actor ? layoutHost(actor) : null;
      // §62 (issue #9) : l'onglet retenu pour ce personnage sur ce client (le filtre, lui, repart à zéro).
      this.tab = this.#restoreTab();
    } else if ( this.pending ) keepLayout = true;   // une écriture est en route : garder le dernier geste
    // §58 : le tiroir des PV survit à un rendu du même acteur (ses PV changent pendant la saisie) : rouvert ensuite, saisie gardée.
    const hpDraft = (actor && (actor === this.actor) && (this.popupRef === "hp"))
      ? (this.popup?.querySelector(".ddu-bar__hpinput")?.value ?? "") : null;
    this.actor = actor;
    this.element.hidden = !actor;
    this.#closePopup();
    // Le panneau du d20 est un enfant de la Barre : le redessin l'enlève de la page. Fermé pour de bon, sinon il se croyait encore
    // ouvert et le clic suivant sur le d20 « fermait » un panneau déjà parti (il fallait cliquer deux fois).
    this.d20.close();
    if ( hpDraft !== null ) queueMicrotask(() => this.#reopenHPPopup(hpDraft));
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

    // §51 : repliée, seul le bouton pour la déplier reste. L'acteur et la disposition restent chargés : les touches 1 – 0 et la manette
    // (`pages()`, `use()`) continuent de servir. Repliée, `#views` est vide : `refreshPosition` repasse par ici.
    const collapsed = !!setting("barCollapsed");
    this.element.classList.toggle("ddu-bar--collapsed", collapsed);
    // Tour d'un personnage que l'on joue : la Barre ne s'estompe pas (demande de l'utilisateur, 2026-10-01).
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
    // §53 : le cercle Repos / Fin du tour se centre sur la hauteur de la grille, qui dépend des rangées affichées (CSS, `.ddu-bar__end`).
    this.element.style.setProperty("--ddu-grid-rows", String(this.gridRows ?? this.layout.rows));
    WeaponSetsConfig.refresh(this);   // §52 : la fenêtre des jeux d'armes suit la Barre
  }

  /** §51 : repliée, seul ce bouton reste à la place de la Barre (la déplier). Dépliée, il est en tête de `#rowControls`. */
  #collapseToggle() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ddu-bar__collapse";
    button.dataset.action = "collapse";
    button.dataset.tooltip = loc("Bar.Expand");
    button.innerHTML = `<i class="fa-solid fa-chevron-up"></i>`;
    return button;
  }

  /** §51 : replier ou déplier la Barre (réglage client). @returns {boolean} false si aucune Barre n'est affichée. */
  toggleCollapsed() {
    if ( !this.actor || this.element.hidden ) return false;
    game.settings.set(MODULE_ID, "barCollapsed", !setting("barCollapsed"));
    return true;
  }

  /** Les cases du dernier rendu : `conteneur:index` → { container, index, view } (0.25.2, `refreshPosition`). */
  #views = new Map();

  /**
   * 0.25.2 : après un déplacement, seul ce qui dépend de la position est recalculé — les raisons de grisé des cases (le moteur, `issues` :
   * entrer dans un Silence, une antimagie, un nuage qui interdit d'agir), l'anneau de déplacement et les boutons de « Fin du tour »
   * (escalade, furtivité). Le coût des cases, le rituel, les emplacements et les utilisations ne bougent pas avec un pas : ils sont repris du
   * dernier rendu. Une case n'est réécrite que si ses raisons ont changé. Le rendu complet coûtait ~45 ms avec trois rangées (dont ~1/3
   * pour ces raisons), mesuré le 2026-10-18. Rendu complet si l'acteur montré a changé.
   */
  refreshPosition() {
    const actor = setting("bar") ? this.#pickActor() : null;
    if ( !actor || (actor !== this.actor) || !this.#views.size ) return this.render({ keepLayout: true });
    const ctx = this.#context();
    this.ctx = ctx;
    for ( const [key, entry] of this.#views ) {
      const activity = entry.view.primary;
      if ( !activity ) continue;
      const issues = issuesOf(activity) ?? [];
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
    if ( game.user.isGM ) portraitBox.append(...this.#gmButtons());

    box.append(d20, portraitBox, this.#extButtons("portrait"), this.#weapons());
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

  /** Boutons du MJ autour du portrait : soigner (PV au maximum) en haut à gauche, tuer (0 PV) en bas à droite. */
  #gmButtons() {
    return [["gmHeal", "heal", "fa-heart-pulse", "Bar.GMHeal"], ["gmKill", "kill", "fa-skull", "Bar.GMKill"]]
      .map(([action, kind, icon, key]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `ddu-bar__gm ddu-bar__gm--${kind} ddu-frame ddu-frame--gm`;
        button.dataset.action = action;
        button.dataset.tooltip = loc(key);
        button.setAttribute("aria-label", loc(key));
        button.innerHTML = `<i class="fa-solid ${icon}"></i>`;
        return button;
      });
  }

  /**
   * Écrit les PV par une simple mise à jour : le moteur réagit au changement de PV (son runtime/death.mjs : à 0, Mort
   * ou Inconscient selon la créature ; au-dessus, il retire ses états Mort et Stabilisé), comme le système
   * (`updateDowned`). PV max effectifs = max + max temporaires (dnd5e data/actor/templates/attributes.mjs:468).
   */
  #setHP(full) {
    const hp = this.actor?.system.attributes?.hp;
    if ( !game.user.isGM || !hp ) return;
    const value = full ? Math.max(0, hp.effectiveMax ?? hp.max ?? 0) : 0;
    if ( hp.value === value ) return;
    return this.actor.update({ "system.attributes.hp.value": value });
  }

  /**
   * §58 (issue #8) : tiroir des PV, ouvert par un clic droit sur le portrait. Champ (« 7 », « -7 », « +5 ») et trois
   * boutons : Dégâts, Soin, PV temporaires. Entrée applique (le signe décide, dégâts sans signe), Échap ferme. Le propriétaire de
   * l'acteur seulement (le MJ pour tous, le joueur pour son personnage) ; la règle passe par dnd5e (adapter/actor `adjustHP`).
   */
  #openHPPopup(anchor) {
    if ( !this.actor?.isOwner || !this.actor.system.attributes?.hp ) return;
    if ( this.popup && (this.popupRef === "hp") ) return this.#closePopup();
    const button = (kind, icon) => `<button type="button" data-action="hpApply" data-kind="${kind}"
      data-tooltip="${esc(loc(`Bar.HP.${kind}Tip`))}"><i class="fa-solid ${icon}"></i> ${esc(loc(`Bar.HP.${kind}`))}</button>`;
    this.#openPopup(anchor, `<input type="text" class="ddu-bar__hpinput" inputmode="numeric" autocomplete="off"
      placeholder="${esc(loc("Bar.HP.Placeholder"))}" aria-label="${esc(loc("Bar.HP.Amount"))}">`
      + button("damage", "fa-burst") + button("heal", "fa-heart") + button("temp", "fa-shield-heart"), "ddu-bar__hppop");
    this.popupRef = "hp";
    const input = this.popup.querySelector("input");
    // Entrée et Échap écoutés sur le champ seulement (la Barre n'écoute jamais ces touches ailleurs, SPEC §8.4).
    input.addEventListener("keydown", event => {
      if ( event.key === "Enter" ) {
        event.preventDefault();
        this.#applyHP(null);
      }
      else if ( event.key === "Escape" ) {
        event.preventDefault();
        event.stopPropagation();
        this.#closePopup();
      }
    });
    input.focus();
  }

  /** §58 : rouvre le tiroir des PV après un rendu, avec la saisie en cours (rien si un autre tiroir s'est ouvert entre-temps). */
  #reopenHPPopup(draft) {
    const anchor = this.element.querySelector(".ddu-bar__portrait .ddu-portrait__hp");
    if ( this.popup || !anchor || anchor.hidden ) return;
    this.#openHPPopup(anchor);
    const input = this.popup?.querySelector(".ddu-bar__hpinput");
    if ( input ) input.value = draft;
  }

  /** §58 : applique la saisie du tiroir des PV (`kind` : le bouton cliqué, null pour Entrée). Saisie invalide : le champ tremble. */
  async #applyHP(kind) {
    const input = this.popup?.querySelector(".ddu-bar__hpinput");
    if ( !input ) return;
    const plan = planOf(input.value, kind);
    if ( !plan ) {
      input.classList.remove("ddu-bar__hpinput--bad");
      void input.offsetWidth;
      input.classList.add("ddu-bar__hpinput--bad");
      return input.focus();
    }
    const actor = this.actor;
    this.#closePopup();
    return adjustHP(actor, plan);
  }

  /** Token du personnage de la Barre sur la scène : le contrôlé s'il le porte, sinon le premier. */
  #token() {
    const controlled = canvas.tokens?.controlled.find(t => t.actor === this.actor);
    return controlled ?? this.actor?.getActiveTokens?.(false, false)?.[0] ?? null;
  }

  /**
   * Témoin de luminosité (soleil, demi-lune, lune) : calcul et infobulle du moteur (adapter/engine `lightOf`), affiché
   * si le moteur est là et que son réglage client « Indicateur de lumière » est actif.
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

  /** Recalcul du seul témoin de lumière (l'éclairage change souvent : pas de redessin complet). */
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

  #weapons() {
    const { sets } = this.layout.weapons;
    const count = this.#weaponSetCount();
    const box = document.createElement("div");
    box.className = "ddu-bar__weapons";
    // §52 : l'animation de rotation d'un changement de jeu ; un nouveau dessin pendant qu'elle se joue (l'équipement qui suit) la reprend
    // où elle en était (délai négatif) au lieu de la couper.
    const spin = this.weaponSpin;
    const elapsed = spin ? Date.now() - spin.at : Infinity;
    if ( elapsed < WEAPON_SPIN_MS ) {
      box.classList.add(`ddu-weapons--spin-${spin.dir}`);
      box.style.setProperty("--ddu-spin-delay", `-${elapsed}ms`);
    } else this.weaponSpin = null;
    // §76: the summoned set (Flame Blade…) — apart from the numbered sets, locked: nothing is dragged into or out of it.
    const summon = summonedSet(this.layout);
    const handsOf = key => ((key === SUMMONED_SET) ? (summon?.hands ?? [null, null]) : (sets[key] ?? [null, null]));
    // §52 : derrière une arme à deux mains, la main secondaire est grisée et ne reçoit rien.
    const slot = (key, hand, big) => {
      const hands = handsOf(key);
      const locked = key === SUMMONED_SET;
      const ref = hands[hand] ?? null;
      const item = resolveRef(this.actor, ref)?.item;
      const mainItem = resolveRef(this.actor, hands[0])?.item;
      const blocked = !item && (hand === 1) && isTwoHanded(mainItem);
      // 2026-12-01: a Versatile weapon held with both hands (engine §588, `api.ui.grip`) greys the empty off hand too, with the same
      // « 2H » badge — but the slot still takes a drop: a shield or a dagger put there brings the weapon back to one hand.
      const bothHands = !item && (hand === 1) && !!mainItem && !locked && !blocked && (gripOf(mainItem)?.hands === 2);
      const ghost = (blocked || bothHands) ? mainItem : null;
      const img = item?.img ?? ghost?.img;
      const enchant = enchantmentsOf(item);
      const tip = item ? (enchant.length ? `${item.name} — ${loc("Bar.Enchanted", { names: enchant.join(", ") })}` : item.name)
        : blocked ? loc("Bar.TwoHandedOff", { name: mainItem.name })
        : bothHands ? loc("Bar.VersatileBothHands", { name: mainItem.name })
        : loc(hand ? "Bar.OffHand" : "Bar.MainHand");
      const classes = ["ddu-weapon", big ? "ddu-weapon--big" : "ddu-weapon--small", ghost ? "ddu-weapon--ghost" : "",
        blocked ? "ddu-weapon--blocked" : "", bothHands ? "ddu-weapon--both-hands" : "", locked ? "ddu-weapon--summoned" : ""].filter(Boolean).join(" ");
      const twoHandBadge = ghost ? `<span class="ddu-weapon__two-hands">${esc(loc("Bar.TwoHandsBadge"))}</span>` : "";
      return `<div class="${classes}"
        data-weapon-set="${key}" data-weapon-hand="${hand}" ${big && !blocked ? 'data-action="useWeapon"' : ""}
        ${item && this.canArrange && !locked ? 'draggable="true"' : ""} data-tooltip="${esc(tip)}">
        ${img ? `<img src="${esc(img)}" alt="" draggable="false">` : ""}${enchant.length ? '<span class="ddu-enchant"></span>' : ""}${big ? this.#ammoBadge(item, hand) : ""}${twoHandBadge}</div>`;
    };
    // 0.25.5 : l'interrupteur des coups non létaux (moteur §210), au coin des armes en main — comme dans Baldur's Gate 3.
    const nonLethal = nonLethalOf(this.actor);
    const knock = (nonLethal === null) ? "" : `<button type="button" class="ddu-nonlethal${nonLethal ? " ddu-on" : ""}" data-action="nonLethal"
      ${this.canEdit ? "" : "disabled"} data-tooltip="${esc(loc(nonLethal ? "Bar.NonLethalOn" : "Bar.NonLethalOff"))}"><i class="fa-solid fa-hand-fist"></i></button>`;
    // §52 (maquette de l'utilisateur, 2026-10-24) : le jeu actif, ce sont les grands emplacements ; le jeu suivant en petit au-dessus, le
    // précédent en petit en dessous (à deux jeux, rien en dessous) ; les flèches à droite font défiler : ▲ amène le jeu du dessus, ▼ celui
    // du dessous. Pas de cadre autour de l'ensemble. §76: the summoned set comes after the numbered ones in that rotation.
    const { keys, current } = weaponRotation(this.layout, count);
    const at = keys.indexOf(current);
    const next = (keys.length > 1) ? keys[(at + 1) % keys.length] : null;
    const prev = (keys.length > 2) ? keys[(at - 1 + keys.length) % keys.length] : null;
    const summonTip = () => loc("Bar.WeaponSetSummoned", { name: resolveRef(this.actor, summon?.ref)?.item?.name ?? "" });
    const setTip = key => ((key === SUMMONED_SET) ? summonTip() : loc("Bar.WeaponSet", { n: key + 1 }));
    const summonClass = key => ((key === SUMMONED_SET) ? " ddu-weapons__set--summoned" : "");
    const small = (key, role) => (key === null) ? `<div class="ddu-weapons__set ddu-weapons__set--${role} ddu-weapons__set--empty"></div>`
      : `<div class="ddu-weapons__set ddu-weapons__set--${role}${summonClass(key)}"
          data-action="switchWeapons" data-weapon-set="${key}" data-tooltip="${esc(setTip(key))}">
          ${slot(key, 0, false)}${slot(key, 1, false)}</div>`;
    const arrow = (action, icon, key) => `<button type="button" class="ddu-weapons__arrow" data-action="${action}"
      ${this.canEdit ? "" : "disabled"} data-tooltip="${esc(loc(key))}"><i class="fa-solid ${icon}"></i></button>`;
    const badge = (current === SUMMONED_SET) ? `<span class="ddu-weapons__summoned-badge" data-tooltip="${esc(summonTip())}"><i class="fa-solid fa-lock"></i></span>` : "";
    box.innerHTML = `<div class="ddu-weapons__slots">${small(next, "next")}`
      + `<div class="ddu-weapons__active ddu-frame ddu-frame--weapons${summonClass(current)}">${slot(current, 0, true)}${slot(current, 1, true)}${knock}${badge}</div>`
      + `${small(prev, "prev")}</div>`
      + `<div class="ddu-weapons__arrows">${arrow("nextWeapons", "fa-caret-up", "Bar.NextWeapons")}`
      + `${arrow("prevWeapons", "fa-caret-down", "Bar.PrevWeapons")}`
      + `<button type="button" class="ddu-weapons__config" data-action="weaponConfig"
          data-tooltip="${esc(loc("Bar.WeaponConfig"))}"><i class="fa-solid fa-gear"></i></button></div>`;
    return box;
  }

  /**
   * §56 (issue #7) : la pastille ronde de munition, au coin d'une arme qui en tire (arc, arbalète, fronde) — l'icône et le reste de la
   * munition que le moteur tirera, grisée à 0 ; un clic choisit parmi celles que la créature porte, une munition glissée de la fiche s'y
   * dépose. Rien sans moteur qui publie `api.ammo`.
   */
  #ammoBadge(item, hand) {
    const ammo = item ? ammoOf(item) : null;
    if ( !ammo ) return "";
    const current = ammo.options.find(o => o.id === ammo.current) ?? null;
    const quantity = current?.quantity ?? 0;
    const tip = current ? loc("Bar.Ammo", { name: current.name, quantity }) : loc("Bar.AmmoNone");
    return `<button type="button" class="ddu-ammo${quantity ? "" : " ddu-ammo--empty"}" data-action="ammo" data-weapon-hand="${hand}"
      draggable="false" ${this.canEdit ? "" : "disabled"} data-tooltip="${esc(tip)}">
      ${current?.img ? `<img src="${esc(current.img)}" alt="" draggable="false">` : '<i class="fa-solid fa-bullseye"></i>'}
      <span class="ddu-ammo__qty">${quantity}</span></button>`;
  }

  /** L'arme du jeu actif tenue dans cette main. */
  #weaponInHand(hand) {
    // §76: the hands in hand — the summoned set's when it is in hand.
    return resolveRef(this.actor, heldHands(this.layout)[Number(hand)])?.item ?? null;
  }

  /** §56 : le tiroir des munitions de l'arme, au-dessus de sa pastille. */
  #openAmmoMenu(button) {
    const item = this.#weaponInHand(button.dataset.weaponHand);
    const ammo = item ? ammoOf(item) : null;
    if ( !ammo ) return;
    if ( !ammo.options.length ) return ui.notifications.warn(loc("Bar.AmmoNone"));
    this.#openPopup(button, ammo.options.map(o => `<button type="button" data-action="ammoPick" data-ammo-id="${esc(o.id)}"
        class="${o.id === ammo.current ? "ddu-on" : ""}" ${o.quantity > 0 ? "" : "disabled"}>
        ${o.img ? `<img src="${esc(o.img)}" alt="" draggable="false">` : ""}<span>${esc(o.name)}</span>
        <span class="ddu-ammo__count">× ${o.quantity}</span></button>`).join(""), "ddu-bar__ammomenu");
    this.popupRef = button.dataset.weaponHand;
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
      // Personnalisé et les onglets : toute la largeur ; un onglet s'allonge avec ce qu'il contient, en gardant
      // toujours une case libre au bout pour y déposer.
      const key = this.shownTab === "custom" ? "custom" : tabContainer(this.shownTab);
      const refs = this.layout.cells[key] ?? [];
      const cols = columnsOf(this.layout, key);
      let last = refs.length - 1;
      while ( last >= 0 && !refs[last] ) last--;
      // Issue #24: hidden unprepared spells do not take a row.
      const hidden = setting("barHideUnprepared")
        ? refs.slice(0, last + 1).filter(ref => ref && hidesUnprepared(cellView(this.actor, ref, ctx), key, true)).length : 0;
      const rows = Math.max(this.layout.rows, Math.ceil((last + 2 - hidden) / cols));
      grid.style.setProperty("--ddu-rows", String(Math.min(rows, 4)));
      this.gridRows = Math.min(rows, 4);
      grid.classList.toggle("ddu-bar__grid--scroll", rows > 4);
      grid.append(this.#container(key, refs, cols, ctx, rows));
    }
    return grid;
  }

  /**
   * @param {string} container   Nom du conteneur ("common", "custom", "tab_class"…).
   * @param {(string|null)[]} refs
   * @param {number} cols
   */
  #container(container, refs, cols, ctx, rows) {
    // Un nombre de rangées entier, sinon celui de la disposition (0.7.0 passait `true` : une seule rangée affichée).
    if ( !Number.isInteger(rows) || rows < 1 ) rows = this.layout.rows;
    const box = document.createElement("div");
    box.className = "ddu-bar__container";
    box.dataset.container = container;
    box.style.setProperty("--ddu-cols", String(cols));
    const html = [];
    const hideUnprepared = setting("barHideUnprepared");
    // Hidden cells do not count: draw until all rows of visible cells are filled.
    for ( let i = 0, shown = 0; shown < cols * rows; i++ ) {
      const ref = refs[i] ?? null;
      const view = ref ? cellView(this.actor, ref, ctx) : null;
      // Issue #24: hidden, not removed — the cell keeps its layout index (drag and drop).
      if ( hidesUnprepared(view, container, hideUnprepared) ) {
        html.push(`<div class="ddu-cell ddu-cell--hidden" data-container="${container}" data-index="${i}" hidden></div>`);
        continue;
      }
      shown++;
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
    if ( usesBadge ) badges.push(`<span class="ddu-cell__uses${usesBadge.cls ? ` ${usesBadge.cls}` : ""}">${esc(usesBadge.text ?? "")}</span>`);
    else if ( view.badge ) badges.push(`<span class="ddu-cell__uses">${esc(view.badge)}</span>`);
    else if ( view.uses ) badges.push(`<span class="ddu-cell__uses">${view.uses.value}/${view.uses.max}</span>`);
    else if ( view.quantity !== null && view.quantity !== undefined && view.quantity !== 1 ) {
      badges.push(`<span class="ddu-cell__uses">${view.quantity}</span>`);
    }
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

  /** Touche affichée sur une case Personnalisé : celle réellement liée dans les contrôles de Foundry. */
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
    // §51 : replier la Barre — toujours là, même en lecture seule (c'est un réglage de ce client, pas la disposition).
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
      // Nom selon ce que ce client a le droit de voir (« ??? » pour une créature au nom masqué).
      const current = ctx.combat.combatant;
      const label = ctx.myTurn ? loc("Bar.EndTurn") : loc("Bar.TurnOf", { name: current ? nameFor(current) : "" });
      box.innerHTML = `${ring}<button type="button" class="ddu-end${ctx.myTurn ? "" : " ddu-end--waiting"}"
        data-action="endTurn" ${ctx.myTurn && this.canEdit ? "" : "disabled"}
        data-tooltip="${esc(move ? this.#ringLabel(move) : label)}">
        <span>${esc(label)}</span></button>`;
    } else {
      // 0.23.0 : la Furtivité du moteur (son §183, §185), hors combat — se cacher ; caché, les cônes de vision des créatures vues s'affichent.
      const token = this.#sceneToken();
      const sneaking = sneakingOf(token);
      const sneak = (sneaking === null) ? "" : `<button type="button" class="ddu-sneak${sneaking ? " ddu-on" : ""}" data-action="sneak"
        ${this.canEdit ? "" : "disabled"} data-tooltip="${esc(loc(sneaking ? "Bar.SneakOff" : "Bar.SneakOn"))}"><i class="fa-solid fa-user-ninja"></i></button>`;
      // §46 : l'escalade du moteur (son §196) — « Grimper » ouvre les mêmes entrées que son menu (mur, plafond, descendre, lâcher).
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

  /** Le token de l'acteur de la Barre sur la scène affichée (contrôlé d'abord). */
  #sceneToken() {
    const tokens = this.actor?.getActiveTokens?.(false, true)?.filter(t => t.parent === canvas?.scene) ?? [];
    return tokens.find(t => t.object?.controlled) ?? tokens[0] ?? null;
  }

  /** L'infobulle de l'anneau : restant / permis ; en escalade, le coût d'une case (§46). */
  #ringLabel(move) {
    const { key, data } = ringTooltip(move, canvas?.scene?.grid?.distance ?? 5);
    return loc(key, data);
  }

  /** Déplacement restant ce tour (anneau), tel que le moteur le compte ; null sans vitesse, sans token ou sans moteur. */
  #movement(ctx) {
    const move = movementOf(ctx.combatant?.token);
    return (move && (move.allowed > 0)) ? move : null;
  }

  /* -------------------------------------------- */
  /*  Gestes                                      */
  /* -------------------------------------------- */

  #listen() {
    const el = this.element;
    el.addEventListener("click", event => this.#onClick(event));
    el.addEventListener("contextmenu", event => this.#onRightClick(event));
    el.addEventListener("pointerover", event => this.#previewCost(event, true), { passive: true });
    el.addEventListener("pointerout", event => this.#previewCost(event, false), { passive: true });
    el.addEventListener("pointerdown", event => this.#onSeparator(event));
    el.addEventListener("dragstart", event => this.#onDragStart(event));
    el.addEventListener("dragover", event => this.#onDragOver(event));
    el.addEventListener("dragleave", event => {
      if ( !el.contains(event.relatedTarget) ) this.#clearDrop();
    });
    el.addEventListener("drop", event => this.#onDrop(event));
    el.addEventListener("dragend", event => this.#onDragEnd(event));
    // Fermer un tiroir ouvert en cliquant ailleurs (sans rien empêcher : le moteur écoute le canevas).
    // Alt : infobulle complète tant qu'il est maintenu (Échap et Entrée ne sont jamais écoutés, SPEC §8.4).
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
      if ( this.popup && !this.popup.contains(event.target) ) this.#closePopup();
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
      case "gmHeal": return this.#setHP(true);
      case "gmKill": return this.#setHP(false);
      case "hpApply": return this.#applyHP(target.dataset.kind);
      case "endConcentration": return this.canEdit && this.actor.endConcentration();
      case "filter": return this.#toggleFilter(target);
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
      case "rest": return this.#openRestMenu(target);
      case "sneak": return toggleSneak(this.#sceneToken());
      case "nonLethal": {
        if ( !this.canEdit ) return;
        await setNonLethalOf(this.actor, !nonLethalOf(this.actor));
        return this.render({ keepLayout: true });
      }
      case "climb": return this.#openClimbMenu(target);
      case "ammo": {
        event.stopPropagation();
        if ( this.canEdit ) this.#openAmmoMenu(target);
        return;
      }
      case "ammoPick": {
        const item = this.#weaponInHand(this.popupRef);
        this.#closePopup();
        if ( item ) await setAmmoOf(item, target.dataset.ammoId);
        return;
      }
      case "climbEntry": {
        const entry = this.climbEntries?.[Number(target.dataset.index)];
        this.#closePopup();
        return entry?.run?.(event);
      }
      case "shortRest": this.#closePopup(); return this.actor.shortRest();
      case "longRest": this.#closePopup(); return this.actor.longRest();
      case "switchWeapons": return this.#switchWeapons(this.#weaponKey(target.dataset.weaponSet));
      case "prevWeapons": return this.cycleWeapons(-1);
      case "nextWeapons": return this.cycleWeapons(1);
      case "weaponConfig": return this.openWeaponConfig();
      case "useWeapon": {
        const ref = heldHands(this.layout)[Number(target.dataset.weaponHand)];
        const resolved = resolveRef(this.actor, ref);
        // §70: a spell weapon (Flame Blade) is the spell's attack activity — it is used as such (the engine plays it at the cast level).
        if ( resolved?.activity ) return resolved.activity.use({ event });
        const item = resolved?.item;
        // 0.20.3 : la main secondaire — l'attaque de l'arme Légère tenue dans l'autre main (mode « offhand » de dnd5e : sans le
        // modificateur positif aux dégâts ; le moteur la fait payer de l'action Bonus). Une arme qui n'a pas ce mode part normalement.
        const offhand = (Number(target.dataset.weaponHand) === 1) ? offhandMode(item) : null;
        // §56 : la munition de la pastille part avec l'attaque — le moteur ne rouvre pas sa fenêtre de choix.
        const ammunition = item ? (ammoOf(item)?.current ?? null) : null;
        const engine = { ...(offhand ? { attackMode: offhand } : {}), ...(ammunition ? { ammunition } : {}) };
        return item?.use({ event, ...(foundry.utils.isEmpty(engine) ? {} : { "dnd5e-combat": engine }) });
      }
      case "extButton": return clickButton(target.dataset.extId, this.actor, event);
      case "extChoice": return this.#settleChoice(target.dataset.choice);
      case "upcast": return this.#useCell(this.popupRef, event, target.dataset.slot);
      case "potion": return this.#useCell(this.popupRef, event, null, target.dataset.mode);
    }
    if ( target.classList.contains("ddu-cell") && target.dataset.ref ) return this.#onCellClick(target, event);
  }

  /** §62 : clé de mémoire de l'onglet — l'acteur qui porte la disposition (le druide pour sa forme sauvage). */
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
   * Clic sur une case : sort surchargeable → tiroir des niveaux (BG3 P8), sinon utilisation directe. §50 : un sort qui a encore une
   * incantation gratuite se lance par dnd5e (`item.use`), où le moteur la choisit ; Maj + clic garde le plus petit emplacement.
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
    // §63 (moteur §398, issue #31) : la règle maison des potions de soins — action Bonus (jet) ou action (soin maximal), au choix dans un
    // tiroir quand les deux sont libres. Maj + clic : l'action Bonus, comme sans la règle.
    const potion = event.shiftKey ? null : potionChoiceOf(view.activity ?? view.primary);
    if ( potion?.ask ) return this.#openPotion(cell, view, potion);
    if ( view.canUpcast && view.upcast.length > 1 && !event.shiftKey ) return this.#openUpcast(cell, view);
    return this.#useCell(ref, event, view.canUpcast ? view.upcast[0]?.key : null);
  }

  /**
   * Utilise une case par le système. Avec `slot`, le dialogue de dnd5e est sauté et l'emplacement choisi
   * est passé tel quel (`usageConfig.spell.slot`). Alt / Ctrl de l'événement restent lus par le système
   * et le moteur (avantage / désavantage).
   */
  async #useCell(ref, event, slot = null, potionMode = null) {
    this.#closePopup();
    const r = resolveRef(this.actor, ref);
    if ( !r ) return;
    if ( r.macro ) return r.macro.execute({ actor: this.actor });
    if ( !this.actor.isOwner ) return;
    const activities = r.item.system.activities;
    // 0.18.0 : une source de lumière sans activité pour l'allumer (la Torche du Manuel des joueurs n'a que son attaque) — la case
    // l'allume ou l'éteint par le moteur. Avec une activité « Lumière » (Lampe, Bougie), on l'utilise : son coût d'action compte.
    if ( !r.activity && carriedLightOf(r.item) && !activities?.some(a => a.type === "utility") ) return toggleLight(r.item);
    let activity = r.activity ?? (activities?.size === 1 ? activities.contents[0] : null);
    // Niveau choisi dans le tiroir : l'activité qui dépense l'emplacement (Marque du chasseur en a trois,
    // dont une seule le consomme), sinon dnd5e ouvrirait son choix d'activité et perdrait le niveau. Issue #11 : celle qui a un
    // temps d'incantation d'abord — une suite sans temps d'incantation laissée à « dépense un emplacement » partait à sa place.
    if ( slot && !activity ) activity = castActivityOf(r.item);
    // §65 : par le moteur — un sort refusé par le seul champ antimagie propose « le faire quand même » (adapter/engine.mjs).
    if ( slot && activity ) return useFromBar(activity, { event, spell: { slot } }, { configure: false });
    // Issue #31 (moteur) : le choix du tiroir des potions part avec l'utilisation — le moteur ne repose pas la question.
    // Maj + clic : l'action Bonus de la donnée (pas de tiroir, pas de question).
    const engine = potionMode ? { potionMode } : ((event?.shiftKey && potionChoiceOf(activity)) ? { potionMode: "bonus" } : null);
    if ( activity ) return useFromBar(activity, { event, ...(engine ? { "dnd5e-combat": engine } : {}) });
    return useFromBar(r.item, { event });
  }

  /**
   * Clic droit sur un effet actif : le retirer. Sur le portrait (tout entier depuis 2026-11-27) : le tiroir des PV (§58). Cases et armes ont leur
   * menu (#contextMenu).
   */
  #onRightClick(event) {
    const hp = hpMenuAnchor(event.target);
    if ( hp ) {
      event.preventDefault();
      event.stopPropagation();
      return this.#openHPPopup(hp);
    }
    const effect = event.target.closest(".ddu-bar__effect");
    if ( !effect ) return;
    event.preventDefault();
    if ( !this.canEdit ) return;
    const parent = fromUuidSync(effect.dataset.effectParent, { strict: false });
    return parent?.effects.get(effect.dataset.effectId)?.delete();
  }

  /** Référence d'une case ou d'un emplacement d'arme ciblé par le menu. */
  #refOf(el) {
    if ( el?.classList.contains("ddu-weapon") ) {
      const key = this.#weaponKey(el.dataset.weaponSet);
      const hands = (key === SUMMONED_SET) ? (summonedSet(this.layout)?.hands ?? []) : (this.layout.weapons.sets[key] ?? []);
      return hands[Number(el.dataset.weaponHand)] ?? null;
    }
    return el?.dataset.ref ?? null;
  }

  /**
   * Menu du clic droit sur une case ou une arme (demande de l'utilisateur, 2026-09-27) : Détails (infobulle complète
   * épinglée), Ouvrir la fiche, Retirer de la barre — ce dernier absent quand la barre est verrouillée.
   */
  #contextMenu() {
    return new foundry.applications.ux.ContextMenu(this.element, ".ddu-cell[data-ref], .ddu-weapon", [
      {
        label: "DDU.Bar.Menu.Details", icon: '<i class="fa-solid fa-circle-info"></i>',
        visible: t => t.classList.contains("ddu-cell") && !isActionRef(t.dataset.ref),
        onClick: (_e, t) => this.#showFull(t, { locked: true })
      },
      {
        // 0.18.0 : allumer / éteindre une source de lumière portée, case ou arme (une torche dans un jeu d'armes).
        label: "DDU.Bar.Menu.Light", icon: '<i class="fa-solid fa-fire"></i>',
        visible: t => {
          const item = resolveRef(this.actor, this.#refOf(t))?.item;
          return !!item?.isOwner && !!carriedLightOf(item);
        },
        onClick: (_e, t) => toggleLight(resolveRef(this.actor, this.#refOf(t))?.item)
      },
      {
        // §61 : ce seul lancement par dnd5e, sans DAS (moteur §395) — MJ et joueurs, sur ce qu'ils possèdent.
        label: "DDU.Bar.Menu.WithoutDas", icon: '<i class="fa-solid fa-dice-d20"></i>',
        visible: t => {
          const r = resolveRef(this.actor, this.#refOf(t));
          return !!r?.item?.isOwner && !!r.item.system.activities?.size && withoutDasAvailable();
        },
        onClick: (event, t) => {
          const r = resolveRef(this.actor, this.#refOf(t));
          if ( r?.item ) useWithoutDas(r.activity ?? r.item, event);
        }
      },
      {
        // §61 : la correction du MJ (moteur §396) — rattraper une erreur : dégâts, effets, concentration au choix.
        label: "DDU.Bar.Menu.Correction", icon: '<i class="fa-solid fa-screwdriver-wrench"></i>',
        visible: t => {
          const r = resolveRef(this.actor, this.#refOf(t));
          return !!r?.item?.system.activities?.size && correctionAvailable();
        },
        onClick: (_e, t) => {
          const r = resolveRef(this.actor, this.#refOf(t));
          if ( r?.item ) openCorrection(r.activity ?? r.item);
        }
      },
      {
        label: "DDU.Bar.Menu.Sheet", icon: '<i class="fa-solid fa-book-open"></i>',
        visible: t => {
          const r = resolveRef(this.actor, this.#refOf(t));
          return !!(r?.macro ?? r?.item)?.testUserPermission?.(game.user, "OBSERVER");
        },
        onClick: (_e, t) => {
          const r = resolveRef(this.actor, this.#refOf(t));
          (r?.macro ?? r?.item)?.sheet.render(true);
        }
      },
      {
        label: "DDU.Bar.Menu.Remove", icon: '<i class="fa-solid fa-trash"></i>',
        visible: t => this.canEdit && !this.locked && !!this.#refOf(t) && !t.classList.contains("ddu-weapon--summoned") && (t.dataset.extZone === undefined),
        onClick: (_e, t) => {
          if ( this.locked ) return;
          if ( t.classList.contains("ddu-weapon") ) {
            return this.#updateWeapons(setWeapon(this.layout, Number(t.dataset.weaponSet), Number(t.dataset.weaponHand), null));
          }
          this.#update(remove(this.layout, t.dataset.container, Number(t.dataset.index)));
        }
      }
    ], { jQuery: false, fixed: true });
  }

  /** Survol d'une case : les pastilles qu'elle consommerait s'allument (SPEC §5.4). */
  #previewCost(event, on) {
    const cell = event.target.closest?.(".ddu-cell[data-ref]");
    if ( !cell ) return;
    const related = event.relatedTarget?.closest?.(".ddu-cell");
    if ( related === cell ) return;
    for ( const el of this.element.querySelectorAll(".ddu-filter--preview") ) el.classList.remove("ddu-filter--preview");
    this.hoverCell = on ? cell : null;
    if ( !on ) return;
    if ( event.altKey ) this.altHeld = true;     // Alt pressed while the window had no focus: no keydown seen
    if ( setting("barFullTooltips") || event.altKey ) this.#showFull(cell, { now: event.altKey });
    const cost = cell.dataset.cost;
    if ( ["action", "bonus", "reaction"].includes(cost) ) {
      this.element.querySelector(`.ddu-filter[data-filter="${cost}"]`)?.classList.add("ddu-filter--preview");
    }
    const level = Number(cell.dataset.level);
    if ( level > 0 ) {
      const view = cellView(this.actor, cell.dataset.ref, this.ctx);
      const slot = view?.freeCast ? null : view?.upcast?.[0]?.key;   // §50 : l'incantation gratuite ne prend pas d'emplacement
      if ( slot ) this.element.querySelector(`.ddu-filter[data-slot="${slot}"]`)?.classList.add("ddu-filter--preview");
    }
  }

  /* -------------------------------------------- */
  /*  Infobulles complètes, épinglage, clavier    */
  /* -------------------------------------------- */

  /**
   * Remplace l'infobulle courte d'une case par la complète (description enrichie).
   * @param {HTMLElement} cell
   * @param {object} [options]
   * @param {boolean} [options.now]      L'afficher tout de suite (Alt), sinon au délai normal du cœur.
   * @param {boolean} [options.locked]   L'épingler (touche d'épinglage).
   */
  async #showFull(cell, { now = false, locked = false } = {}) {
    if ( this.popup ) return false;                // infobulles tues pendant un tiroir (#muteTooltips)
    const view = cellView(this.actor, cell.dataset.ref, this.ctx);
    if ( !view ) return false;
    cell.dataset.shortTooltip ??= cell.dataset.tooltipHtml;
    const html = await fullTooltip(view);
    if ( !cell.isConnected || this.popup ) return false;
    // Alt released while the description was being built: stay short (§80).
    if ( now && !locked && !this.altHeld && !setting("barFullTooltips") ) return false;
    cell.dataset.tooltipHtml = html;
    if ( now || locked ) game.tooltip.activate(cell, { html, locked, direction: "UP" });
    return true;
  }

  /**
   * Alt released: back to the short tooltip on EVERY slot that took the full one, not only the hovered one (§80, calliban:
   * the slots visited with Alt held kept the long one), muted slots of an open drawer included. With full tooltips
   * always on (`barFullTooltips`) there is nothing to restore.
   */
  #showShortAll() {
    if ( setting("barFullTooltips") || !this.element ) return;
    const cells = [...this.element.querySelectorAll(".ddu-cell[data-short-tooltip]")];
    const changed = new Set(restoreShortTooltips(cells.map(c => c.dataset)));
    const shown = game.tooltip.element;
    const cell = cells.find(c => c === shown);
    if ( cell && changed.has(cell.dataset) && !this.popup ) {
      game.tooltip.activate(cell, { html: cell.dataset.shortTooltip, direction: "UP" });
    }
  }

  /** Alt held over a slot: full tooltip (BG3: detailed tooltip key). Alt released, or the window lost: short everywhere. */
  onAltKey(down) {
    this.altHeld = down;
    if ( !down ) return this.#showShortAll();
    const cell = this.hoverCell;
    if ( cell?.isConnected ) this.#showFull(cell, { now: true });
  }

  /** Épingle l'infobulle complète de la case survolée. @returns {boolean} true si une case était survolée. */
  pinHovered() {
    const cell = this.hoverCell;
    if ( !cell?.isConnected || this.element.hidden ) return false;
    this.#showFull(cell, { locked: true });
    return true;
  }

  /**
   * Raccourci d'une case de l'onglet Personnalisé.
   * @returns {boolean} true si la case existait (sinon la touche garde son rôle dans le cœur : macro).
   */
  useCustomSlot(index, event) {
    if ( !this.actor || this.element.hidden ) return false;
    const ref = this.layout?.cells.custom?.[index];
    if ( !ref || !resolveRef(this.actor, ref) ) return false;
    this.#useCell(ref, event);
    return true;
  }

  /** Raccourci d'une action de base du moteur (clé `basicAction` : dash, dodge…). */
  useBasicAction(key, event) {
    const item = this.actor?.items.find(i => i.getFlag?.("dnd5e-combat", "basicAction") === key);
    if ( !item ) return false;
    this.#useCell(`Item.${item.id}`, event);
    return true;
  }

  /** Raccourci : passer à l'autre jeu d'armes. */
  swapWeapons() {
    return this.cycleWeapons(1);
  }

  /** §52 : le jeu d'armes suivant (`delta` 1) ou précédent (-1) dans la rotation de ce client, en boucle. */
  cycleWeapons(delta) {
    if ( !this.actor || this.element.hidden || !this.canEdit ) return false;
    this.#switchWeapons(cycleWeaponKey(this.layout, delta, this.#weaponSetCount()));
    return true;
  }

  /** §52 : jeux d'armes de ce client (réglage `weaponSets`), et au moins jusqu'au jeu actif (choisi sur un client qui en montre plus). */
  #weaponSetCount() {
    return Math.max(Number(setting("weaponSets")) || 2, 2, this.layout.weapons.active + 1);
  }

  /** §52 : nombre de jeux d'armes montrés par ce client (pour la fenêtre de configuration). */
  get weaponSetCount() {
    return this.layout ? this.#weaponSetCount() : 2;
  }

  /** §52 : la fenêtre de configuration de tous les jeux d'armes de l'acteur montré. */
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
    if ( this.#summonLocked(this.#weaponKey(set), ref) ) return;
    if ( ref ) return this.#placeWeapon(set, hand, ref, from);
    return this.#updateWeapons(setWeapon(this.layout, set, hand, null));
  }

  /** §52 : prendre en main un jeu d'armes. */
  selectWeaponSet(set) {
    return this.#switchWeapons(set);
  }

  /** §52 : une arme prend-elle les deux mains (référence) ? */
  #twoHanded = ref => isTwoHanded(resolveRef(this.actor, ref)?.item);

  /**
   * §52 : une nouvelle disposition des armes — écrite, puis les objets du jeu actif équipés, ceux des autres jeux et ceux qui sortent
   * du jeu actif (retirés, remplacés) déséquipés.
   */
  async #updateWeapons(layout) {
    if ( !this.canEdit || (layout === this.layout) ) return;
    const before = activeWeaponRefs(this.layout);
    this.#update(layout);
    const after = activeWeaponRefs(layout);
    const { sets, active } = equipView(layout);   // §76: the summoned set when it is in hand
    await equipWeaponSet(this.actor, sets, active, { released: before.filter(r => !after.includes(r)) });
  }

  /** §76: a `data-weapon-set` value — a numbered set (its index) or the summoned set. */
  #weaponKey(value) {
    return (value === SUMMONED_SET) ? SUMMONED_SET : Number(value);
  }

  /**
   * §76: what is summoned into the hands (Flame Blade…) cannot be put in a numbered set, nor anything into its summoned set — true when
   * refused (the player is told why).
   */
  #summonLocked(key, ref) {
    if ( key === SUMMONED_SET ) {
      ui.notifications.warn(loc("Bar.SummonedLocked"));
      return true;
    }
    const item = resolveRef(this.actor, ref)?.item;
    if ( !ref || !(isSpellWeaponRef(this.actor, ref) || summonedRefs(this.layout).includes(ref) || isSpellWeaponItem(this.actor, item)) ) return false;
    ui.notifications.warn(loc("Bar.SummonedOnlyInHand", { name: item?.name ?? "" }));
    return true;
  }

  /**
   * §52 : poser un objet de l'acteur dans un emplacement d'arme — la main principale d'abord, une arme à deux mains prend les deux ;
   * refusé derrière une arme à deux mains. 2026-12-01: `from`, the slot it comes from (a move, `moveWeapon`), else a copy.
   */
  #placeWeapon(set, hand, ref, from=null) {
    // §76: nothing goes into the summoned set, and what is summoned goes into no numbered set.
    if ( this.#summonLocked(this.#weaponKey(set), ref) ) return;
    const item = resolveRef(this.actor, ref)?.item;
    const itemRef = item ? `Item.${item.id}` : ref;
    const { layout, hand: used } = moveWeapon(this.layout, from, set, hand, itemRef, this.#twoHanded, pairOf(this.actor));
    if ( used === null ) {
      const main = resolveRef(this.actor, this.layout.weapons.sets[set]?.[0])?.item;
      return ui.notifications.info(loc("Bar.OffHandBlocked", { name: main?.name ?? "" }));
    }
    return this.#updateWeapons(layout);
  }

  /**
   * 0.21.0 : la Barre sans souris, pour une autre façon de jouer (manette : une roue d'actions) — ce que la Barre montre, page par
   * page, sans DOM. Pages : le jeu d'armes actif, la vue par défaut (conteneurs dans l'ordre), Personnalisé, puis les onglets
   * (sans Passifs, rien n'y est utilisable). Une page vide est omise. Chaque case est celle que dessine #cell : mêmes grisés,
   * mêmes raisons (traduites), mêmes niveaux de surcharge.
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
    add("default", loc("Bar.Tab.default"), CONTAINERS.flatMap(c => this.layout.cells[c] ?? []).map(ref => cell(ref)));
    add("custom", loc("Bar.Tab.custom"), (this.layout.cells.custom ?? []).map(ref => cell(ref)));
    for ( const tab of ["common", "class", "items"] ) {
      const label = tab === "class" ? (classLabel(this.actor) || loc("Bar.Tab.class")) : loc(`Bar.Tab.${tab}`);
      add(tab, label, (this.layout.cells[tabContainer(tab)] ?? []).map(ref => {
        const c = cell(ref);
        return (c && setting("barHideUnprepared") && hidesUnprepared(cellView(this.actor, ref, ctx), tabContainer(tab), true)) ? null : c;
      }));
    }
    // Tabs registered by other modules, their zones one after the other.
    for ( const t of extTabsOf(this.actor) ) {
      add(t.key, t.label, (extZonesOf(t.key, this.actor, refOf) ?? []).flatMap(z => z.cells).map(ref => cell(ref)));
    }
    return out;
  }

  /**
   * 0.21.0 : utilise une case comme un clic (voir pages()). `slot` : le niveau de surcharge choisi (clé de `upcast`), sans le tiroir.
   * `hand` : une arme du jeu actif (1 = main secondaire, attaque « offhand » de dnd5e). Les grisés ne bloquent pas, comme à la souris :
   * le moteur et le système décident.
   * @returns {boolean} false si la case n'existe pas (ou plus) pour l'acteur affiché.
   */
  use(ref, { slot = null, hand = null, event = null } = {}) {
    if ( !this.actor || this.element.hidden || !ref ) return false;
    if ( isActionRef(ref) ) return useAction(this.actor, ref, event);
    const r = resolveRef(this.actor, ref);
    if ( !r ) return false;
    if ( hand !== null ) {
      const offhand = (hand === 1) ? offhandMode(r.item) : null;
      if ( offhand ) r.item.use({ event, "dnd5e-combat": { attackMode: offhand } });
      else r.item.use({ event });
      return true;
    }
    this.#useCell(ref, event, slot);
    return true;
  }

  async #switchWeapons(key) {
    if ( !this.canEdit ) return;
    // §76: `key` a numbered set (its index) or the summoned set.
    const count = this.#weaponSetCount();
    const from = weaponRotation(this.layout, count).current;
    const layout = holdWeaponKey(this.layout, key);
    const to = weaponRotation(layout, count).current;
    if ( (layout === this.layout) || (to === from) ) return;
    // §52 : la rotation se voit — le jeu du dessus (suivant) descend au milieu, celui du dessous (précédent) y monte.
    const dir = (cycleWeaponKey(this.layout, 1, count) === to) ? "next" : (cycleWeaponKey(this.layout, -1, count) === to) ? "prev" : "jump";
    this.weaponSpin = { dir, at: Date.now() };
    await this.#updateWeapons(layout);
  }

  /* -------------------------------------------- */
  /*  Barres rouges                               */
  /* -------------------------------------------- */

  #onSeparator(event) {
    const sep = event.target.closest?.(".ddu-bar__separator");
    if ( !sep || !this.canArrange || event.button !== 0 ) return;
    event.preventDefault();
    const cellWidth = this.element.querySelector(".ddu-cell")?.getBoundingClientRect().width || 52;
    const startX = event.clientX;
    const start = this.layout;
    let applied = 0;
    this.pending = true;          // pendant le geste, rien ne relit le flag
    const onMove = e => {
      const delta = Math.round((e.clientX - startX) / cellWidth);
      if ( delta === applied ) return;
      const next = resize(start, sep.dataset.left, sep.dataset.right, delta);
      if ( next === start ) return;
      applied = delta;
      this.layout = next;
      this.render({ keepLayout: true });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if ( this.layout !== start ) this.#save(this.layout);
      else this.pending = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  /* -------------------------------------------- */
  /*  Glisser-déposer                             */
  /* -------------------------------------------- */

  #onDragStart(event) {
    const cell = event.target.closest?.(".ddu-cell[data-ref]");
    const weapon = event.target.closest?.(".ddu-weapon");
    this.dropped = false;
    this.drag = null;
    if ( !this.canArrange ) return;
    if ( cell ) {
      this.drag = { kind: "cell", container: cell.dataset.container, index: Number(cell.dataset.index), ref: cell.dataset.ref };
    } else if ( weapon ) {
      // §76: nothing leaves the summoned set.
      if ( weapon.classList.contains("ddu-weapon--summoned") ) return event.preventDefault();
      const set = Number(weapon.dataset.weaponSet);
      const hand = Number(weapon.dataset.weaponHand);
      this.drag = { kind: "weapon", set, hand, ref: this.layout.weapons.sets[set][hand] };
    } else return;
    // Données Foundry : l'objet se lâche aussi sur une fiche ou sur la barre de macros.
    const r = resolveRef(this.actor, this.drag.ref);
    const doc = r?.activity ?? r?.item ?? r?.macro;
    event.dataTransfer.effectAllowed = "copyMove";
    // 2026-12-01: a weapon slot says where it comes from — dropped on another slot (here or in the weapon sets window) it moves.
    const dduWeaponSlot = (this.drag.kind === "weapon") ? { set: this.drag.set, hand: this.drag.hand } : undefined;
    event.dataTransfer.setData("text/plain", JSON.stringify({ type: doc?.documentName ?? "Item", uuid: doc?.uuid, dduWeaponSlot }));
  }

  #dropTarget(event) {
    const ammo = event.target.closest?.(".ddu-ammo");
    if ( ammo ) return { kind: "ammo", el: ammo, hand: Number(ammo.dataset.weaponHand) };
    const cell = event.target.closest?.(".ddu-cell");
    if ( cell && (cell.dataset.extZone !== undefined) ) return null;   // an extension tab is computed: nothing is dropped there
    if ( cell ) return { kind: "cell", el: cell, container: cell.dataset.container, index: Number(cell.dataset.index) };
    const weapon = event.target.closest?.(".ddu-weapon");
    if ( weapon ) {
      return { kind: "weapon", el: weapon, set: this.#weaponKey(weapon.dataset.weaponSet), hand: Number(weapon.dataset.weaponHand) };
    }
    return null;
  }

  #onDragOver(event) {
    const target = this.#dropTarget(event);
    if ( !target || !((target.kind === "ammo") ? this.canEdit : this.canArrange) ) return;
    event.preventDefault();
    this.#clearDrop();
    target.el.classList.add("ddu-drop");
  }

  #clearDrop() {
    for ( const el of this.element.querySelectorAll(".ddu-drop") ) el.classList.remove("ddu-drop");
  }

  async #onDrop(event) {
    const target = this.#dropTarget(event);
    this.#clearDrop();
    if ( target?.kind === "ammo" ) return this.#dropAmmo(event, target);
    if ( !target || !this.canArrange ) return;
    event.preventDefault();
    event.stopPropagation();
    this.dropped = true;

    // Depuis la Barre elle-même.
    const drag = this.drag;
    if ( drag ) {
      this.drag = null;
      if ( (target.kind === "weapon") && (await this.#ammoOnWeapon(target, resolveRef(this.actor, drag.ref)?.item)) ) return;
      // 2026-12-01: slot to slot moves (the origin is emptied); a cell dropped on a slot is copied.
      if ( target.kind === "weapon" ) {
        return this.#placeWeapon(target.set, target.hand, drag.ref, (drag.kind === "weapon") ? { set: drag.set, hand: drag.hand } : null);
      }
      if ( this.#handsOnly(drag.ref) ) return;
      // Dans la vue par défaut et dans un même conteneur : on déplace (ou on échange) ; d'un onglet vers ailleurs :
      // on copie, l'icône reste dans son onglet (core/layout.mjs#isMove).
      if ( drag.kind === "cell" && isMove(drag.container, target.container) ) {
        return this.#update(move(this.layout, drag, target));
      }
      return this.#update(place(this.layout, target.container, target.index, drag.ref));
    }

    // Depuis une fiche, un compendium, la barre de macros.
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    const doc = data?.uuid ? await fromUuid(data.uuid) : null;
    if ( !doc ) return;
    if ( doc.documentName === "Macro" ) {
      if ( target.kind === "cell" ) this.#update(place(this.layout, target.container, target.index, `Macro.${doc.id}`));
      return;
    }
    const item = doc.documentName === "Item" ? doc : doc.item;
    if ( !item || item.parent?.id !== this.actor.id ) {
      return ui.notifications.warn(loc("Bar.NotOwnedItem"));
    }
    const ref = refOf(doc);
    if ( (target.kind === "weapon") && (await this.#ammoOnWeapon(target, item)) ) return;
    // §76: what is summoned into the hands is refused there (#placeWeapon), and in any classic cell (#handsOnly).
    // 2026-12-01: a slot of the weapon sets window dropped here moves (`dduWeaponSlot`); anything else is copied.
    if ( target.kind === "weapon" ) {
      return this.#placeWeapon(target.set, target.hand, isSpellWeaponRef(this.actor, ref) ? ref : `Item.${item.id}`, data.dduWeaponSlot ?? null);
    }
    if ( this.#handsOnly(ref) ) return;
    this.#update(place(this.layout, target.container, target.index, ref));
  }

  /**
   * §72: a spell weapon (Flame Blade) dropped on a classic cell is refused — there it would stay usable after the spell ends. True
   * when refused (the player is told why).
   */
  #handsOnly(ref) {
    if ( !isHandOnlyRef(this.actor, this.layout, ref) ) return false;
    const name = resolveRef(this.actor, ref)?.item?.name ?? "";
    ui.notifications.warn(loc("Bar.SpellWeaponHandsOnly", { name }));
    return true;
  }

  /**
   * §56 (retour de l'utilisateur, 2026-10-28) : une munition lâchée sur l'arme elle-même — la pastille est petite, le joueur vise souvent
   * l'arme. Elle devient la munition de l'arme si celle-ci la tire, sinon elle est refusée ; jamais une munition à la place de l'arme.
   * true : le dépôt est traité (équipé ou refusé).
   */
  async #ammoOnWeapon(target, item) {
    if ( (item?.type !== "consumable") || (item.system.type?.value !== "ammo") ) return false;
    const hands = (target.set === SUMMONED_SET) ? (summonedSet(this.layout)?.hands ?? []) : (this.layout.weapons.sets[target.set] ?? []);
    const weapon = resolveRef(this.actor, hands[target.hand])?.item ?? null;
    if ( !weapon || !ammoOf(weapon) ) {
      ui.notifications.warn(loc("Bar.AmmoNoWeapon", { ammo: item.name }));
      return true;
    }
    if ( !(await setAmmoOf(weapon, item.id)) ) ui.notifications.warn(loc("Bar.AmmoWrong", { ammo: item.name, weapon: weapon.name }));
    return true;
  }

  /** §56 : une munition de la fiche lâchée sur la pastille d'une arme devient celle qu'elle tire. */
  async #dropAmmo(event, target) {
    event.preventDefault();
    event.stopPropagation();
    this.dropped = true;
    this.drag = null;
    if ( !this.canEdit ) return;
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    const doc = data?.uuid ? await fromUuid(data.uuid) : null;
    const weapon = this.#weaponInHand(target.hand);
    if ( !doc || (doc.documentName !== "Item") || !weapon ) return;
    if ( doc.parent?.id !== this.actor.id ) return ui.notifications.warn(loc("Bar.NotOwnedItem"));
    if ( !(await setAmmoOf(weapon, doc.id)) ) ui.notifications.warn(loc("Bar.AmmoWrong", { ammo: doc.name, weapon: weapon.name }));
  }

  /** Lâché hors de la Barre : la case est retirée (BG3), sauf si la barre est verrouillée. */
  #onDragEnd(event) {
    const drag = this.drag;
    this.drag = null;
    this.#clearDrop();
    if ( !drag || this.dropped || !this.canEdit ) return;
    const inside = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("#ddu-bar");
    if ( inside || this.locked ) return;
    if ( drag.kind === "weapon" ) return this.#updateWeapons(setWeapon(this.layout, drag.set, drag.hand, null));
    this.#update(remove(this.layout, drag.container, drag.index));
  }

  /* -------------------------------------------- */
  /*  Tiroirs                                     */
  /* -------------------------------------------- */

  #openPopup(anchor, html, cls) {
    this.#closePopup();
    const pop = document.createElement("div");
    pop.className = `ddu-bar__popup ${cls}`;
    pop.innerHTML = html;
    this.element.append(pop);
    const a = anchor.getBoundingClientRect();
    const b = this.element.getBoundingClientRect();
    pop.style.left = `${a.left - b.left + (a.width / 2)}px`;
    pop.style.bottom = `${b.bottom - a.top + 6}px`;
    this.popup = pop;
    this.#muteTooltips(true);
    // Les clics dans le tiroir passent par #onClick (data-action) : il est dans la Barre.
  }

  #closePopup() {
    if ( this.popup ) this.#muteTooltips(false);
    this.popup?.remove();
    this.popup = null;
    this.popupRef = null;
    // A choice drawer closed without a choice (click elsewhere, redraw, another drawer): its promise answers null.
    this.#settleChoice(null, { close: false });
  }

  /** The choice drawer waiting for an answer (api.ext.bar.choose): `{ options, resolve }`, or null. */
  #choice = null;

  #settleChoice(id, { close = true } = {}) {
    const choice = this.#choice;
    if ( !choice ) return;
    const option = (id === null) ? null : choice.options.find(o => o.id === id);
    if ( option?.disabled ) return;
    this.#choice = null;
    if ( close ) this.#closePopup();
    choice.resolve(option ? option.value : null);
  }

  /**
   * The Bar's drawer on another module's options (api.ext.bar.choose, docs/EXTENSION-API.md): above the cell `anchor` (a reference)
   * when it is shown, else above the grid. Resolves to the id of the option chosen; to null when the drawer is closed without a
   * choice, or cannot open (Bar hidden or collapsed, no option) — the caller then asks its own way.
   * @param {object} options
   * @param {string} [options.title]
   * @param {object[]} options.options   `{ id, label, img, icon, hint, color, disabled }`
   * @param {string} [options.anchor]    A cell reference.
   * @returns {Promise<*>}
   */
  choose({ title = "", options = [], anchor = null } = {}) {
    const list = normalizeOptions(options);
    const grid = this.element.querySelector(".ddu-bar__grid");
    if ( !this.actor || this.element.hidden || !grid || !list.length ) return Promise.resolve(null);
    const cells = anchor ? [...this.element.querySelectorAll(".ddu-cell[data-ref]")].filter(c => c.dataset.ref === anchor) : [];
    const at = cells[0] ?? grid;
    const html = (title ? `<div class="ddu-bar__choicetitle">${esc(game.i18n.localize(String(title)))}</div>` : "")
      + `<div class="ddu-bar__choices">${list.map(o => `<button type="button" data-action="extChoice" data-choice="${esc(o.id)}"${o.disabled ? " disabled" : ""}
        ${o.color ? `style="--ddu-ext-color: ${esc(o.color)}" class="ddu-ext-colored"` : ""}${o.hint ? ` data-tooltip="${esc(game.i18n.localize(o.hint))}"` : ""}>
        ${o.img ? `<img src="${esc(o.img)}" alt="" draggable="false">` : o.icon ? `<i class="${esc(o.icon)}"></i>` : ""}
        <span>${esc(game.i18n.localize(o.label))}</span></button>`).join("")}</div>`;
    this.#openPopup(at, html, "ddu-bar__upcast ddu-bar__choice");
    return new Promise(resolve => { this.#choice = { options: list, resolve }; });
  }

  /**
   * Tiroir ouvert : les infobulles du reste de la Barre se taisent. Celle du cœur est un popover, dans la couche
   * supérieure du navigateur (client/helpers/interaction/tooltip-manager.mjs:272, `showPopover`) : aucun z-index ne la
   * passe, et celle de la case cliquée, ouverte vers le haut, couvrait le tiroir (demande de l'utilisateur, 2026-10-03).
   */
  #muteTooltips(mute) {
    const keys = ["tooltip", "tooltipHtml", "tooltipText"];
    if ( mute ) {
      for ( const el of this.element.querySelectorAll("[data-tooltip], [data-tooltip-html], [data-tooltip-text]") ) {
        if ( this.popup?.contains(el) ) continue;
        const saved = Object.fromEntries(keys.filter(k => k in el.dataset).map(k => [k, el.dataset[k]]));
        keys.forEach(k => delete el.dataset[k]);
        el.dataset.dduMuted = JSON.stringify(saved);
      }
      if ( game.tooltip.element && !this.popup?.contains(game.tooltip.element) ) game.tooltip.deactivate();
      else game.tooltip.clearPending();
      return;
    }
    for ( const el of this.element.querySelectorAll("[data-ddu-muted]") ) {
      Object.assign(el.dataset, JSON.parse(el.dataset.dduMuted));
      delete el.dataset.dduMuted;
    }
  }

  /** Issue #31 (moteur) : le tiroir des potions de soins — action Bonus (le soin lancé) ou action (soin maximal). */
  #openPotion(cell, view, potion) {
    const button = (mode, pip, label) => `<button type="button" data-action="potion" data-mode="${mode}"${potion.available[mode] ? "" : " disabled"}>
      <span class="ddu-pip ddu-pip--${pip}"></span><span>${esc(label)}</span></button>`;
    this.#openPopup(cell, [
      button("bonus", "bonus", loc("Bar.Potion.Bonus", { formula: potion.formula ?? "?" })),
      button("action", "action", loc("Bar.Potion.Action", { max: potion.max ?? "?" }))
    ].join(""), "ddu-bar__upcast ddu-bar__potion");
    this.popupRef = view.ref;
  }

  #openUpcast(cell, view) {
    this.#openPopup(cell, view.upcast.map(s => `<button type="button" data-action="upcast" data-slot="${s.key}"
      data-tooltip="${esc(loc(s.pact ? "Bar.Filter.pact" : "Bar.Filter.level", { level: s.level, value: s.value, max: s.max }))}">
      <span class="ddu-filter__level">${s.pact ? "P" : ""}${roman(s.level)}</span>
      <span class="ddu-slots">${Array.from({ length: s.max }, (_, i) =>
        `<span class="ddu-slot${i < s.value ? " ddu-slot--on" : ""}"></span>`).join("")}</span></button>`).join(""),
    "ddu-bar__upcast ddu-bar__levels");
    this.popupRef = view.ref;
  }

  /** §46 : les entrées d'escalade du moteur, dans un tiroir au-dessus du bouton (la fenêtre « combien de cases » reste la sienne). */
  #openClimbMenu(button) {
    const entries = climbEntriesOf(this.#sceneToken());
    this.climbEntries = entries;
    if ( !entries.length ) return;
    this.#openPopup(button, entries.map((e, index) => `<button type="button" data-action="climbEntry" data-index="${index}">
        <i class="${esc(e.icon)}"></i> ${esc(e.label)}</button>`).join(""), "ddu-bar__climbmenu");
  }

  #openRestMenu(button) {
    this.#openPopup(button, `<button type="button" data-action="shortRest"><i class="fa-solid fa-hourglass-half"></i>
        ${esc(loc("Bar.ShortRest"))}</button>
      <button type="button" data-action="longRest"><i class="fa-solid fa-bed"></i> ${esc(loc("Bar.LongRest"))}</button>`,
    "ddu-bar__restmenu");
  }
}

function round(n) {
  return Math.round(n * 10) / 10;
}
