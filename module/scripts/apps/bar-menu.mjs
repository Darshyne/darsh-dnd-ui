/**
 * The right-click menu of the Bar's cells and weapon slots (apps/bar.mjs; user request, 2026-09-27): details (the full tooltip,
 * pinned), light, use without DAS, the GM's correction, open the sheet, remove from the Bar.
 */
import { remove, setWeapon } from "../core/layout.mjs";
import { resolveRef } from "../adapter/items.mjs";
import { isActionRef } from "../adapter/extensions.mjs";
import { carriedLightOf, toggleLight, withoutDasAvailable, useWithoutDas, correctionAvailable, openCorrection } from "../adapter/engine.mjs";

export class BarMenu {
  /**
   * @param {import("./bar.mjs").Bar} bar
   * @param {import("./bar-weapons.mjs").BarWeapons} weapons     The Bar's weapon sets.
   * @param {import("./bar-tooltips.mjs").BarTooltips} tooltips   The Bar's tooltips.
   * @param {{update: (layout: object) => void}} host            What the Bar lends: `update` shows a new layout at once and writes it.
   */
  constructor(bar, weapons, tooltips, host) {
    this.bar = bar;
    this.weapons = weapons;
    this.tooltips = tooltips;
    this.host = host;
  }

  /** Référence d'une case ou d'un emplacement d'arme ciblé par le menu. */
  #refOf(el) {
    if ( el?.classList.contains("ddu-weapon") ) return this.weapons.refAt(el);
    return el?.dataset.ref ?? null;
  }

  /**
   * Menu du clic droit sur une case ou une arme (demande de l'utilisateur, 2026-09-27) : Détails (infobulle complète
   * épinglée), Ouvrir la fiche, Retirer de la barre — ce dernier absent quand la barre est verrouillée.
   */
  create() {
    return new foundry.applications.ux.ContextMenu(this.bar.element, ".ddu-cell[data-ref], .ddu-weapon", [
      {
        label: "DDU.Bar.Menu.Details", icon: '<i class="fa-solid fa-circle-info"></i>',
        visible: t => t.classList.contains("ddu-cell") && !isActionRef(t.dataset.ref),
        onClick: (_e, t) => this.tooltips.showFull(t, { locked: true })
      },
      {
        // 0.18.0 : allumer / éteindre une source de lumière portée, case ou arme (une torche dans un jeu d'armes).
        label: "DDU.Bar.Menu.Light", icon: '<i class="fa-solid fa-fire"></i>',
        visible: t => {
          const item = resolveRef(this.bar.actor, this.#refOf(t))?.item;
          return !!item?.isOwner && !!carriedLightOf(item);
        },
        onClick: (_e, t) => toggleLight(resolveRef(this.bar.actor, this.#refOf(t))?.item)
      },
      {
        // §61 : ce seul lancement par dnd5e, sans DAS (moteur §395) — MJ et joueurs, sur ce qu'ils possèdent.
        label: "DDU.Bar.Menu.WithoutDas", icon: '<i class="fa-solid fa-dice-d20"></i>',
        visible: t => {
          const r = resolveRef(this.bar.actor, this.#refOf(t));
          return !!r?.item?.isOwner && !!r.item.system.activities?.size && withoutDasAvailable();
        },
        onClick: (event, t) => {
          const r = resolveRef(this.bar.actor, this.#refOf(t));
          if ( r?.item ) useWithoutDas(r.activity ?? r.item, event);
        }
      },
      {
        // §61 : la correction du MJ (moteur §396) — rattraper une erreur : dégâts, effets, concentration au choix.
        label: "DDU.Bar.Menu.Correction", icon: '<i class="fa-solid fa-screwdriver-wrench"></i>',
        visible: t => {
          const r = resolveRef(this.bar.actor, this.#refOf(t));
          return !!r?.item?.system.activities?.size && correctionAvailable();
        },
        onClick: (_e, t) => {
          const r = resolveRef(this.bar.actor, this.#refOf(t));
          if ( r?.item ) openCorrection(r.activity ?? r.item);
        }
      },
      {
        label: "DDU.Bar.Menu.Sheet", icon: '<i class="fa-solid fa-book-open"></i>',
        visible: t => {
          const r = resolveRef(this.bar.actor, this.#refOf(t));
          return !!(r?.macro ?? r?.item)?.testUserPermission?.(game.user, "OBSERVER");
        },
        onClick: (_e, t) => {
          const r = resolveRef(this.bar.actor, this.#refOf(t));
          (r?.macro ?? r?.item)?.sheet.render(true);
        }
      },
      {
        label: "DDU.Bar.Menu.Remove", icon: '<i class="fa-solid fa-trash"></i>',
        visible: t => this.bar.canEdit && !this.bar.locked && !!this.#refOf(t) && !t.classList.contains("ddu-weapon--summoned") && (t.dataset.extZone === undefined),
        onClick: (_e, t) => {
          if ( this.bar.locked ) return;
          if ( t.classList.contains("ddu-weapon") ) {
            return this.weapons.update(setWeapon(this.bar.layout, Number(t.dataset.weaponSet), Number(t.dataset.weaponHand), null));
          }
          this.host.update(remove(this.bar.layout, t.dataset.container, Number(t.dataset.index)));
        }
      }
    ], { jQuery: false, fixed: true });
  }
}
