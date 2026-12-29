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

  /** GM buttons around the portrait: heal (HP to maximum) top left, kill (0 HP) bottom right. */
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
   * Writes the HP with a simple update: the engine reacts to the HP change (its runtime/death.mjs: at 0, Dead
   * or Unconscious depending on the creature; above, it removes its Dead and Stable conditions), like the system
   * (`updateDowned`). Effective max HP = max + temporary max (dnd5e data/actor/templates/attributes.mjs:468).
   */
  set(full) {
    const hp = this.bar.actor?.system.attributes?.hp;
    if ( !game.user.isGM || !hp ) return;
    const value = full ? Math.max(0, hp.effectiveMax ?? hp.max ?? 0) : 0;
    if ( hp.value === value ) return;
    return this.bar.actor.update({ "system.attributes.hp.value": value });
  }

  /**
   * §58 (issue #8): HP drawer, opened by a right-click on the portrait. A field ("7", "-7", "+5") and three
   * buttons: Damage, Healing, Temporary HP. Enter applies (the sign decides, damage without a sign), Escape closes. The actor's
   * owner only (the GM for all, the player for their character); the rule goes through dnd5e (adapter/actor `adjustHP`).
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
    // Enter and Escape listened to on the field only (the Bar never listens to these keys elsewhere, SPEC §8.4).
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

  /** §58: reopens the HP drawer after a render, with the input in progress (nothing if another drawer opened in the meantime). */
  reopen(draft) {
    const anchor = this.bar.element.querySelector(".ddu-bar__portrait .ddu-portrait__hp");
    if ( this.bar.popup || !anchor || anchor.hidden ) return;
    this.open(anchor);
    const input = this.bar.popup?.querySelector(".ddu-bar__hpinput");
    if ( input ) input.value = draft;
  }

  /** §58: applies the HP drawer input (`kind`: the button clicked, null for Enter). Invalid input: the field shakes. */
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
