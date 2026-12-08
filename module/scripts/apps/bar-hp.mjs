/**
 * Hit points on the Bar (apps/bar.mjs): the GM's heal and kill buttons around the portrait, and the HP drawer opened by a
 * right-click on the portrait (§58: damage, healing, temporary HP). The rules go through dnd5e (adapter/actor.mjs `adjustHP`).
 */
import { planOf } from "../core/hp-adjust.mjs";
import { adjustHP } from "../adapter/actor.mjs";
import { loc } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export class BarHP {
  /**
   * @param {import("./bar.mjs").Bar} bar
   * @param {import("./bar-popups.mjs").BarPopups} popups   The Bar's drawers.
   */
  constructor(bar, popups) {
    this.bar = bar;
    this.popups = popups;
  }

  /** Boutons du MJ autour du portrait : soigner (PV au maximum) en haut à gauche, tuer (0 PV) en bas à droite. */
  gmButtons() {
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
  set(full) {
    const hp = this.bar.actor?.system.attributes?.hp;
    if ( !game.user.isGM || !hp ) return;
    const value = full ? Math.max(0, hp.effectiveMax ?? hp.max ?? 0) : 0;
    if ( hp.value === value ) return;
    return this.bar.actor.update({ "system.attributes.hp.value": value });
  }

  /**
   * §58 (issue #8) : tiroir des PV, ouvert par un clic droit sur le portrait. Champ (« 7 », « -7 », « +5 ») et trois
   * boutons : Dégâts, Soin, PV temporaires. Entrée applique (le signe décide, dégâts sans signe), Échap ferme. Le propriétaire de
   * l'acteur seulement (le MJ pour tous, le joueur pour son personnage) ; la règle passe par dnd5e (adapter/actor `adjustHP`).
   */
  open(anchor) {
    if ( !this.bar.actor?.isOwner || !this.bar.actor.system.attributes?.hp ) return;
    if ( this.bar.popup && (this.bar.popupRef === "hp") ) return this.popups.close();
    const button = (kind, icon) => `<button type="button" data-action="hpApply" data-kind="${kind}"
      data-tooltip="${esc(loc(`Bar.HP.${kind}Tip`))}"><i class="fa-solid ${icon}"></i> ${esc(loc(`Bar.HP.${kind}`))}</button>`;
    this.popups.open(anchor, `<input type="text" class="ddu-bar__hpinput" inputmode="numeric" autocomplete="off"
      placeholder="${esc(loc("Bar.HP.Placeholder"))}" aria-label="${esc(loc("Bar.HP.Amount"))}">`
      + button("damage", "fa-burst") + button("heal", "fa-heart") + button("temp", "fa-shield-heart"), "ddu-bar__hppop");
    this.bar.popupRef = "hp";
    const input = this.bar.popup.querySelector("input");
    // Entrée et Échap écoutés sur le champ seulement (la Barre n'écoute jamais ces touches ailleurs, SPEC §8.4).
    input.addEventListener("keydown", event => {
      if ( event.key === "Enter" ) {
        event.preventDefault();
        this.apply(null);
      }
      else if ( event.key === "Escape" ) {
        event.preventDefault();
        event.stopPropagation();
        this.popups.close();
      }
    });
    input.focus();
  }

  /** §58 : rouvre le tiroir des PV après un rendu, avec la saisie en cours (rien si un autre tiroir s'est ouvert entre-temps). */
  reopen(draft) {
    const anchor = this.bar.element.querySelector(".ddu-bar__portrait .ddu-portrait__hp");
    if ( this.bar.popup || !anchor || anchor.hidden ) return;
    this.open(anchor);
    const input = this.bar.popup?.querySelector(".ddu-bar__hpinput");
    if ( input ) input.value = draft;
  }

  /** §58 : applique la saisie du tiroir des PV (`kind` : le bouton cliqué, null pour Entrée). Saisie invalide : le champ tremble. */
  async apply(kind) {
    const input = this.bar.popup?.querySelector(".ddu-bar__hpinput");
    if ( !input ) return;
    const plan = planOf(input.value, kind);
    if ( !plan ) {
      input.classList.remove("ddu-bar__hpinput--bad");
      void input.offsetWidth;
      input.classList.add("ddu-bar__hpinput--bad");
      return input.focus();
    }
    const actor = this.bar.actor;
    this.popups.close();
    return adjustHP(actor, plan);
  }
}
