/**
 * Portrait commun à la Barre (rond), au Groupe et à la Frise (cartes verticales) : image, voile rouge
 * des PV perdus (SPEC §7.3), PV en chiffres, jets contre la mort, flash au changement de PV.
 *
 * Composant DOM simple (pas une application) : chaque zone crée les siens et les pose où elle veut.
 * Les instances vivantes sont suivies pour être rafraîchies quand leur acteur change (runtime/portraits).
 * Classes stables pour l'habillage de la V2 (SPEC §10 bis) : .ddu-frame, .ddu-frame--portrait, etc.
 */
import { veilFor, changeOf } from "../core/health.mjs";
import { healthOf, deathSavesOf, isDead, portraitImage, healthPolicyFor, sideOf } from "../adapter/actor.mjs";
import { wardsOf, climbOf, engineHpVerdicts } from "../adapter/engine.mjs";
import { setStill } from "../adapter/media.mjs";
import { climbBadge } from "../core/climb.mjs";
import { hasPortraitDecorators, decoratePortrait } from "../adapter/extensions.mjs";
import { PORTRAIT_PARTS } from "../core/extensions.mjs";
import { applyDecoration } from "./ext-dom.mjs";
import { loc, setting } from "../shared.mjs";

/** @type {Set<Portrait>} */
const live = new Set();

/**
 * How long a flash held for the engine's verdict waits (ms): the engine answers about 250 ms after the change; past this, the change
 * is dropped without a flash (no verdict: better quiet than a leak).
 */
export const VERDICT_WAIT = 2000;

/**
 * Whether this client flashes a hit point change at once, or holds it until the engine tells whether the change is silent
 * (2026-12-06, Discord report: the initiative cards flashed on the GM's silent changes, so the players knew the GM had touched an
 * NPC's hit points). Pure.
 * @param {object} viewer
 * @param {boolean} viewer.seesSheet  This user sees the actor's sheet (GM, owner, observer): they see every change anyway.
 * @param {boolean} viewer.verdicts   The engine publishes its verdict (`engineHpVerdicts`); without it, the flash is immediate as before.
 * @returns {"now"|"hold"}
 */
export function flashTiming({ seesSheet = false, verdicts = false } = {}) {
  return (seesSheet || !verdicts) ? "now" : "hold";
}

export class Portrait {
  /**
   * @param {object} options
   * @param {Actor} [options.actor]
   * @param {TokenDocument} [options.token]   Prioritaire : un token non lié a son propre acteur.
   * @param {"round"|"card"} [options.shape]
   * @param {boolean} [options.showSide]      Cadre coloré selon la disposition (Frise).
   * @param {boolean} [options.showDeathSavesToEveryone] Show death saves to non-owners (PR #31, Strip setting `friezeDeathSavesPublic`).
   * @param {string} [options.policy]         Politique de PV imposée ("exact"…) ; sinon selon les droits.
   * @param {string} [options.label]          Nom à donner à l'image (ex. « ??? » pour une créature au nom
   *                                          masqué) ; sinon celui du token ou de l'acteur.
   * @param {string} [options.img]            Image montrée quand il n'y a ni token ni acteur : un évènement de l'initiative
   *                                          du moteur (un piège, une action d'antre, son §250), qui n'est pas une créature.
   * @param {string} [options.where]          The component showing it ("bar", "party", "frieze", "preview"), told to the decorators
   *                                          of other modules (api.ext.portrait.registerDecorator).
   */
  constructor({ actor, token, shape = "card", showSide = false, showDeathSavesToEveryone = true, policy = null, label = null, img = null,
    where = null } = {}) {
    this.where = where;
    this.token = token ?? null;
    this.actor = token?.actor ?? actor ?? null;
    this.shape = shape;
    this.showSide = showSide;
    this.showDeathSavesToEveryone = showDeathSavesToEveryone;
    this.policy = policy;
    this.label = label;
    this.img = img;
    this.element = this.#build();
    this.health = null;
    /** A flash waiting for the engine's verdict (`Portrait.verdict`): `{ kind, at }`, or null. */
    this.held = null;
    this.refresh({ flash: false });
    live.add(this);
  }

  /** Acteur réellement affiché (utile aux zones qui filtrent les mises à jour). */
  get subject() {
    return this.token?.actor ?? this.actor;
  }

  #build() {
    const el = document.createElement("div");
    el.className = `ddu-portrait ddu-portrait--${this.shape} ddu-frame ddu-frame--portrait`;
    el.innerHTML = `
      <div class="ddu-portrait__image"><img alt="" draggable="false"></div>
      <div class="ddu-portrait__veil"></div>
      <div class="ddu-portrait__flash"></div>
      <i class="ddu-portrait__skull fa-solid fa-skull"></i>
      <div class="ddu-portrait__hp"></div>
      <div class="ddu-portrait__ward" hidden></div>
      <div class="ddu-portrait__climb" hidden></div>
      <div class="ddu-portrait__death"></div>`;
    // Le flash joué, sa classe s'en va : sinon le navigateur le rejoue chaque fois que le portrait est remis dans la page
    // (le Groupe se redessine à chaque déplacement en combat — clignotement vert ou rouge, 0.16.1).
    el.addEventListener("animationend", () => el.classList.remove("ddu-flash--damage", "ddu-flash--heal"));
    return el;
  }

  /** Relit l'acteur et met le DOM à jour. `flash` : animer un changement de PV. */
  refresh({ flash = true } = {}) {
    const actor = this.subject;
    const el = this.element;
    if ( !actor ) {
      // 2026-11-06 : un évènement de l'initiative (le piège de DAS · Loot & Trade) n'a ni token ni acteur — son image seule, sans PV ;
      // sans image, rien (le portrait se cachait toujours : sa carte manquait dans la Frise).
      el.hidden = !this.img;
      if ( this.img ) this.#renderEvent();
      return;
    }
    el.hidden = false;
    el.classList.remove("ddu-portrait--event");

    const img = el.querySelector(".ddu-portrait__image img");
    const src = portraitImage(actor, this.token, setting("portraitImage"));
    // Token vidéo (JB2A, §64) : sa vignette fixe, l'image de l'acteur en attendant — jamais la vidéo dans l'<img>.
    setStill(img, src, actor.img);
    img.alt = this.label ?? this.token?.name ?? actor.name;

    if ( this.showSide ) el.dataset.side = sideOf(this.token ?? actor.prototypeToken);

    const health = healthOf(actor);
    const view = health
      ? veilFor(health, this.policy ?? healthPolicyFor(actor, setting("enemyHealth")))
      : { tier: "unhurt", veil: 0, numbers: false };
    const dead = isDead(actor);
    el.dataset.tier = dead ? "dead" : view.tier;
    el.style.setProperty("--ddu-veil", String(dead ? 1 : view.veil));

    const hp = el.querySelector(".ddu-portrait__hp");
    // Mode paliers : le palier en toutes lettres à la place des chiffres (« Blessé », « À terre », « Mort »).
    const label = health && !view.numbers && (view.label || dead) ? loc(`Portrait.Tier.${dead ? "dead" : view.tier}`) : null;
    hp.hidden = !(health && (view.numbers || label));
    hp.classList.toggle("ddu-portrait__hp--tier", !!label);
    if ( label ) {
      hp.textContent = label;
      hp.classList.remove("ddu-portrait__hp--temp");
    }
    else if ( health && view.numbers ) {
      // PV temporaires en clair, à la suite (0.17.1) : l'infobulle d'avant ne s'ouvrait jamais (le chiffre ignore la souris).
      hp.textContent = `${health.value}/${health.max}`;
      if ( health.temp > 0 ) {
        const temp = document.createElement("span");
        temp.className = "ddu-portrait__temp";
        temp.textContent = ` +${health.temp}`;
        hp.append(temp);
      }
      hp.classList.toggle("ddu-portrait__hp--temp", health.temp > 0);
    }

    // Égide arcanique (réserve du moteur) : une bulle avec ses points, là où les PV se montrent en chiffres (0.16.3).
    const ward = el.querySelector(".ddu-portrait__ward");
    const wards = (health && view.numbers && !dead) ? wardsOf(actor) : [];
    ward.hidden = !wards.length;
    if ( wards.length ) {
      ward.textContent = String(wards.reduce((n, w) => n + w.value, 0));
      ward.dataset.tooltip = wards.map(w => loc("Portrait.Ward", { name: w.name, value: w.value, max: w.max })).join(" · ");
      ward.classList.toggle("ddu-portrait__ward--empty", wards.every(w => w.value <= 0));
    }

    this.#renderClimb(actor);
    this.#renderDeath(deathSavesOf(actor));
    this.#decorate(actor);

    if ( flash && health ) {
      const change = changeOf(this.health, health);
      if ( change ) {
        const seesSheet = game.user.isGM || !!actor.testUserPermission?.(game.user, "OBSERVER");
        if ( flashTiming({ seesSheet, verdicts: engineHpVerdicts() }) === "now" ) this.#flash(change);
        else this.held = { kind: change, at: Date.now() };
      }
    }
    this.health = health;
  }

  /**
   * §46 : au mur ou au plafond (l'escalade du moteur, son §196), un témoin en bas à gauche avec la hauteur au-dessus du sol. Le token
   * du portrait, sinon celui de l'acteur sur la scène affichée (la Barre et le Groupe montrent un acteur).
   */
  #renderClimb(actor) {
    const el = this.element.querySelector(".ddu-portrait__climb");
    const token = this.token ?? actor.getActiveTokens?.(false, true)?.find(t => t.parent === canvas?.scene) ?? null;
    const badge = climbBadge(token ? climbOf(token) : null);
    el.hidden = !badge;
    if ( !badge ) return;
    el.dataset.kind = badge.kind;
    el.innerHTML = `<i class="fa-solid ${badge.icon}"></i>`;
    el.dataset.tooltip = loc(badge.key, { height: badge.height, units: badge.units });
  }

  /** Un évènement de l'initiative : son image, son nom, rien d'une créature (PV, voile, mort, égide, escalade). */
  #renderEvent() {
    const el = this.element;
    el.classList.add("ddu-portrait--event");
    const img = el.querySelector(".ddu-portrait__image img");
    setStill(img, this.img, null);
    img.alt = this.label ?? "";
    if ( this.showSide ) el.dataset.side = "neutral";   // ni allié ni ennemi : le cadre neutre du thème
    el.dataset.tier = "unhurt";
    el.style.setProperty("--ddu-veil", "0");
    for ( const part of el.querySelectorAll(".ddu-portrait__hp, .ddu-portrait__ward, .ddu-portrait__climb, .ddu-portrait__death") ) part.hidden = true;
    this.health = null;
  }

  /** Whether the last refresh carried a decoration (to clear it once the last decorator is gone). */
  #decorated = false;

  /**
   * Decorations of other modules (api.ext.portrait.registerDecorator, docs/EXTENSION-API.md): classes, badges, a colour, and parts
   * hidden (`hide`: hp, ward, climb, death) — after the portrait's own drawing, which showed or hid them by its own rules.
   */
  #decorate(actor) {
    const el = this.element;
    for ( const part of PORTRAIT_PARTS ) el.classList.remove(`ddu-portrait--no-${part}`);
    if ( !hasPortraitDecorators() ) {
      if ( this.#decorated ) applyDecoration(el, null);
      this.#decorated = false;
      return;
    }
    const detail = { actor, token: this.token, shape: this.shape, where: this.where };
    const deco = decoratePortrait(detail);
    applyDecoration(el, deco, { detail });
    this.#decorated = true;
    for ( const part of deco?.hide ?? [] ) if ( PORTRAIT_PARTS.includes(part) ) el.classList.add(`ddu-portrait--no-${part}`);
  }

  #renderDeath(saves) {
    const box = this.element.querySelector(".ddu-portrait__death");
    const privateToOwner = !this.showDeathSavesToEveryone && !game.user.isGM && !this.subject?.isOwner;
    box.hidden = !saves || privateToOwner;
    if ( box.hidden ) return;
    const pips = (n, kind) => Array.from({ length: 3 }, (_, i) =>
      `<span class="ddu-pip ddu-pip--${kind}${i < n ? " ddu-pip--on" : ""}"></span>`).join("");
    box.innerHTML = `<span class="ddu-death ddu-death--success">${pips(saves.success, "success")}</span>`
      + `<span class="ddu-death ddu-death--failure">${pips(saves.failure, "failure")}</span>`;
  }

  #flash(kind) {
    const el = this.element;
    el.classList.remove("ddu-flash--damage", "ddu-flash--heal");
    void el.offsetWidth; // relance l'animation
    el.classList.add(`ddu-flash--${kind}`);
  }

  destroy() {
    live.delete(this);
    this.element.remove();
  }

  /**
   * The engine's verdict on a hit point change of `actor` (hook `dnd5e-combat.hpChange`): each of its portraits holding a flash plays
   * it, unless the change is silent; the held flash is dropped either way.
   * @param {Actor} actor
   * @param {boolean} silent
   */
  static verdict(actor, silent) {
    const now = Date.now();
    for ( const p of live ) {
      if ( !p.held ) continue;
      if ( !((p.subject === actor) || (actor?.uuid && (p.subject?.uuid === actor.uuid))) ) continue;
      const { kind, at } = p.held;
      p.held = null;
      if ( !silent && ((now - at) <= VERDICT_WAIT) && p.element.isConnected ) p.#flash(kind);
    }
  }

  /** Rafraîchit les portraits d'un acteur (ou de tous). Appelé par les hooks (runtime/portraits). */
  static refreshFor(actor, options) {
    for ( const p of live ) {
      // Hors de la page (Groupe ou Barre repliés) : sauté, pas oublié — sa zone le garde et le reposera tel quel, et il doit
      // alors suivre de nouveau les PV. Seul destroy() le retire du suivi.
      if ( !p.element.isConnected ) continue;
      if ( !actor || p.subject === actor || p.subject?.id === actor.id ) p.refresh(options);
    }
  }

  /** Rafraîchit les portraits d'un token (image, nom, disposition). */
  static refreshToken(tokenDoc) {
    for ( const p of live ) {
      if ( p.token === tokenDoc || (p.token?.id === tokenDoc.id) ) p.refresh({ flash: false });
    }
  }
}
