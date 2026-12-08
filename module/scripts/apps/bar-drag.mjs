/**
 * Rearranging the Bar with the mouse (apps/bar.mjs): the red bars between the containers (their width), and drag and drop — a
 * cell or a weapon slot of the Bar moved, copied or dragged out, an object dropped from a sheet, a compendium or the macro bar,
 * an ammunition dropped on a weapon (§56). The Bar wires its element's events to these handlers; what is being dragged stays on
 * the Bar (`bar.drag`, `bar.dropped`: the weapon sets window reads them), and a layout change goes back through the Bar
 * (`host.update`, `host.save`).
 */
import { isMove, place, remove, move, resize, setWeapon, summonedSet, SUMMONED_SET } from "../core/layout.mjs";
import { refOf, resolveRef } from "../adapter/items.mjs";
import { isSpellWeaponRef, isHandOnlyRef } from "../adapter/spell-weapons.mjs";
import { ammoOf, setAmmoOf } from "../adapter/engine.mjs";
import { loc } from "../shared.mjs";

export class BarDrag {
  /**
   * @param {import("./bar.mjs").Bar} bar
   * @param {import("./bar-weapons.mjs").BarWeapons} weapons   The Bar's weapon sets.
   * @param {{update: (layout: object) => void, save: (layout: object) => void}} host
   *   What the Bar lends: `update` shows a new layout at once and writes it, `save` only writes it.
   */
  constructor(bar, weapons, host) {
    this.bar = bar;
    this.weapons = weapons;
    this.host = host;
  }

  onSeparator(event) {
    const sep = event.target.closest?.(".ddu-bar__separator");
    if ( !sep || !this.bar.canArrange || event.button !== 0 ) return;
    event.preventDefault();
    const cellWidth = this.bar.element.querySelector(".ddu-cell")?.getBoundingClientRect().width || 52;
    const startX = event.clientX;
    const start = this.bar.layout;
    let applied = 0;
    this.bar.pending = true;          // pendant le geste, rien ne relit le flag
    const onMove = e => {
      const delta = Math.round((e.clientX - startX) / cellWidth);
      if ( delta === applied ) return;
      const next = resize(start, sep.dataset.left, sep.dataset.right, delta);
      if ( next === start ) return;
      applied = delta;
      this.bar.layout = next;
      this.bar.render({ keepLayout: true });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if ( this.bar.layout !== start ) this.host.save(this.bar.layout);
      else this.bar.pending = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  onStart(event) {
    const cell = event.target.closest?.(".ddu-cell[data-ref]");
    const weapon = event.target.closest?.(".ddu-weapon");
    this.bar.dropped = false;
    this.bar.drag = null;
    if ( !this.bar.canArrange ) return;
    if ( cell ) {
      this.bar.drag = { kind: "cell", container: cell.dataset.container, index: Number(cell.dataset.index), ref: cell.dataset.ref };
    } else if ( weapon ) {
      // §76: nothing leaves the summoned set.
      if ( weapon.classList.contains("ddu-weapon--summoned") ) return event.preventDefault();
      const set = Number(weapon.dataset.weaponSet);
      const hand = Number(weapon.dataset.weaponHand);
      this.bar.drag = { kind: "weapon", set, hand, ref: this.bar.layout.weapons.sets[set][hand] };
    } else return;
    // Données Foundry : l'objet se lâche aussi sur une fiche ou sur la barre de macros.
    const r = resolveRef(this.bar.actor, this.bar.drag.ref);
    const doc = r?.activity ?? r?.item ?? r?.macro;
    event.dataTransfer.effectAllowed = "copyMove";
    // 2026-12-01: a weapon slot says where it comes from — dropped on another slot (here or in the weapon sets window) it moves.
    const dduWeaponSlot = (this.bar.drag.kind === "weapon") ? { set: this.bar.drag.set, hand: this.bar.drag.hand } : undefined;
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
      return { kind: "weapon", el: weapon, set: this.weapons.key(weapon.dataset.weaponSet), hand: Number(weapon.dataset.weaponHand) };
    }
    return null;
  }

  onOver(event) {
    const target = this.#dropTarget(event);
    if ( !target || !((target.kind === "ammo") ? this.bar.canEdit : this.bar.canArrange) ) return;
    event.preventDefault();
    this.clear();
    target.el.classList.add("ddu-drop");
  }

  clear() {
    for ( const el of this.bar.element.querySelectorAll(".ddu-drop") ) el.classList.remove("ddu-drop");
  }

  async onDrop(event) {
    const target = this.#dropTarget(event);
    this.clear();
    if ( target?.kind === "ammo" ) return this.#dropAmmo(event, target);
    if ( !target || !this.bar.canArrange ) return;
    event.preventDefault();
    event.stopPropagation();
    this.bar.dropped = true;

    // Depuis la Barre elle-même.
    const drag = this.bar.drag;
    if ( drag ) {
      this.bar.drag = null;
      if ( (target.kind === "weapon") && (await this.#ammoOnWeapon(target, resolveRef(this.bar.actor, drag.ref)?.item)) ) return;
      // 2026-12-01: slot to slot moves (the origin is emptied); a cell dropped on a slot is copied.
      if ( target.kind === "weapon" ) {
        return this.weapons.place(target.set, target.hand, drag.ref, (drag.kind === "weapon") ? { set: drag.set, hand: drag.hand } : null);
      }
      if ( this.#handsOnly(drag.ref) ) return;
      // Dans la vue par défaut et dans un même conteneur : on déplace (ou on échange) ; d'un onglet vers ailleurs :
      // on copie, l'icône reste dans son onglet (core/layout.mjs#isMove).
      if ( drag.kind === "cell" && isMove(drag.container, target.container) ) {
        return this.host.update(move(this.bar.layout, drag, target));
      }
      return this.host.update(place(this.bar.layout, target.container, target.index, drag.ref));
    }

    // Depuis une fiche, un compendium, la barre de macros.
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    const doc = data?.uuid ? await fromUuid(data.uuid) : null;
    if ( !doc ) return;
    if ( doc.documentName === "Macro" ) {
      if ( target.kind === "cell" ) this.host.update(place(this.bar.layout, target.container, target.index, `Macro.${doc.id}`));
      return;
    }
    const item = doc.documentName === "Item" ? doc : doc.item;
    if ( !item || item.parent?.id !== this.bar.actor.id ) {
      return ui.notifications.warn(loc("Bar.NotOwnedItem"));
    }
    const ref = refOf(doc);
    if ( (target.kind === "weapon") && (await this.#ammoOnWeapon(target, item)) ) return;
    // §76: what is summoned into the hands is refused there (#placeWeapon), and in any classic cell (#handsOnly).
    // 2026-12-01: a slot of the weapon sets window dropped here moves (`dduWeaponSlot`); anything else is copied.
    if ( target.kind === "weapon" ) {
      return this.weapons.place(target.set, target.hand, isSpellWeaponRef(this.bar.actor, ref) ? ref : `Item.${item.id}`, data.dduWeaponSlot ?? null);
    }
    if ( this.#handsOnly(ref) ) return;
    this.host.update(place(this.bar.layout, target.container, target.index, ref));
  }

  /**
   * §72: a spell weapon (Flame Blade) dropped on a classic cell is refused — there it would stay usable after the spell ends. True
   * when refused (the player is told why).
   */
  #handsOnly(ref) {
    if ( !isHandOnlyRef(this.bar.actor, this.bar.layout, ref) ) return false;
    const name = resolveRef(this.bar.actor, ref)?.item?.name ?? "";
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
    const hands = (target.set === SUMMONED_SET) ? (summonedSet(this.bar.layout)?.hands ?? []) : (this.bar.layout.weapons.sets[target.set] ?? []);
    const weapon = resolveRef(this.bar.actor, hands[target.hand])?.item ?? null;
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
    this.bar.dropped = true;
    this.bar.drag = null;
    if ( !this.bar.canEdit ) return;
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    const doc = data?.uuid ? await fromUuid(data.uuid) : null;
    const weapon = this.weapons.inHand(target.hand);
    if ( !doc || (doc.documentName !== "Item") || !weapon ) return;
    if ( doc.parent?.id !== this.bar.actor.id ) return ui.notifications.warn(loc("Bar.NotOwnedItem"));
    if ( !(await setAmmoOf(weapon, doc.id)) ) ui.notifications.warn(loc("Bar.AmmoWrong", { ammo: doc.name, weapon: weapon.name }));
  }

  /** Lâché hors de la Barre : la case est retirée (BG3), sauf si la barre est verrouillée. */
  onEnd(event) {
    const drag = this.bar.drag;
    this.bar.drag = null;
    this.clear();
    if ( !drag || this.bar.dropped || !this.bar.canEdit ) return;
    const inside = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("#ddu-bar");
    if ( inside || this.bar.locked ) return;
    if ( drag.kind === "weapon" ) return this.weapons.update(setWeapon(this.bar.layout, drag.set, drag.hand, null));
    this.host.update(remove(this.bar.layout, drag.container, drag.index));
  }
}
