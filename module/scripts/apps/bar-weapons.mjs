/**
 * The weapon sets of the Bar (apps/bar.mjs, §52): what is drawn beside the portrait (the set in hand in large, the next and the
 * previous in small, the arrows, the non-lethal switch, the ammunition badge of §56), and what changes them — putting an object in
 * a slot, taking a set in hand (the objects are then equipped and unequipped), the summoned set of §76, attacking with a held
 * weapon. The layout itself stays the Bar's (`bar.layout`); a change goes back through the Bar (`host.update`).
 */
import {
  activeWeaponRefs, heldHands, summonedSet, equipView, SUMMONED_SET, weaponRotation, cycleWeaponKey, holdWeaponKey, summonedRefs, moveWeapon
} from "../core/layout.mjs";
import { resolveRef, equipWeaponSet, enchantmentsOf, offhandMode, isTwoHanded, pairOf } from "../adapter/items.mjs";
import { isSpellWeaponRef, isSpellWeaponItem } from "../adapter/spell-weapons.mjs";
import { nonLethalOf, setNonLethalOf, ammoOf, setAmmoOf, gripOf, engineUsage } from "../adapter/engine.mjs";
import { loc, setting } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** §52 : durée de l'animation de rotation des jeux d'armes (la même qu'en CSS, `ddu-weapons-spin`). */
const WEAPON_SPIN_MS = 280;

export class BarWeapons {
  /**
   * @param {import("./bar.mjs").Bar} bar
   * @param {import("./bar-popups.mjs").BarPopups} popups   The Bar's drawers.
   * @param {{update: (layout: object) => void}} host       What the Bar lends: `update` shows a new layout at once and writes it.
   */
  constructor(bar, popups, host) {
    this.bar = bar;
    this.popups = popups;
    this.host = host;
  }

  draw() {
    const { sets } = this.bar.layout.weapons;
    const count = this.setCount();
    const box = document.createElement("div");
    box.className = "ddu-bar__weapons";
    // §52 : l'animation de rotation d'un changement de jeu ; un nouveau dessin pendant qu'elle se joue (l'équipement qui suit) la reprend
    // où elle en était (délai négatif) au lieu de la couper.
    const spin = this.bar.weaponSpin;
    const elapsed = spin ? Date.now() - spin.at : Infinity;
    if ( elapsed < WEAPON_SPIN_MS ) {
      box.classList.add(`ddu-weapons--spin-${spin.dir}`);
      box.style.setProperty("--ddu-spin-delay", `-${elapsed}ms`);
    } else this.bar.weaponSpin = null;
    // §76: the summoned set (Flame Blade…) — apart from the numbered sets, locked: nothing is dragged into or out of it.
    const summon = summonedSet(this.bar.layout);
    const handsOf = key => ((key === SUMMONED_SET) ? (summon?.hands ?? [null, null]) : (sets[key] ?? [null, null]));
    // §52 : derrière une arme à deux mains, la main secondaire est grisée et ne reçoit rien.
    const slot = (key, hand, big) => {
      const hands = handsOf(key);
      const locked = key === SUMMONED_SET;
      const ref = hands[hand] ?? null;
      const item = resolveRef(this.bar.actor, ref)?.item;
      const mainItem = resolveRef(this.bar.actor, hands[0])?.item;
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
        ${item && this.bar.canArrange && !locked ? 'draggable="true"' : ""} data-tooltip="${esc(tip)}">
        ${img ? `<img src="${esc(img)}" alt="" draggable="false">` : ""}${enchant.length ? '<span class="ddu-enchant"></span>' : ""}${big ? this.#ammoBadge(item, hand) : ""}${twoHandBadge}</div>`;
    };
    // 0.25.5 : l'interrupteur des coups non létaux (moteur §210), au coin des armes en main — comme dans Baldur's Gate 3.
    const nonLethal = nonLethalOf(this.bar.actor);
    const knock = (nonLethal === null) ? "" : `<button type="button" class="ddu-nonlethal${nonLethal ? " ddu-on" : ""}" data-action="nonLethal"
      ${this.bar.canEdit ? "" : "disabled"} data-tooltip="${esc(loc(nonLethal ? "Bar.NonLethalOn" : "Bar.NonLethalOff"))}"><i class="fa-solid fa-hand-fist"></i></button>`;
    // §52 (maquette de l'utilisateur, 2026-10-24) : le jeu actif, ce sont les grands emplacements ; le jeu suivant en petit au-dessus, le
    // précédent en petit en dessous (à deux jeux, rien en dessous) ; les flèches à droite font défiler : ▲ amène le jeu du dessus, ▼ celui
    // du dessous. Pas de cadre autour de l'ensemble. §76: the summoned set comes after the numbered ones in that rotation.
    const { keys, current } = weaponRotation(this.bar.layout, count);
    const at = keys.indexOf(current);
    const next = (keys.length > 1) ? keys[(at + 1) % keys.length] : null;
    const prev = (keys.length > 2) ? keys[(at - 1 + keys.length) % keys.length] : null;
    const summonTip = () => loc("Bar.WeaponSetSummoned", { name: resolveRef(this.bar.actor, summon?.ref)?.item?.name ?? "" });
    const setTip = key => ((key === SUMMONED_SET) ? summonTip() : loc("Bar.WeaponSet", { n: key + 1 }));
    const summonClass = key => ((key === SUMMONED_SET) ? " ddu-weapons__set--summoned" : "");
    const small = (key, role) => (key === null) ? `<div class="ddu-weapons__set ddu-weapons__set--${role} ddu-weapons__set--empty"></div>`
      : `<div class="ddu-weapons__set ddu-weapons__set--${role}${summonClass(key)}"
          data-action="switchWeapons" data-weapon-set="${key}" data-tooltip="${esc(setTip(key))}">
          ${slot(key, 0, false)}${slot(key, 1, false)}</div>`;
    const arrow = (action, icon, key) => `<button type="button" class="ddu-weapons__arrow" data-action="${action}"
      ${this.bar.canEdit ? "" : "disabled"} data-tooltip="${esc(loc(key))}"><i class="fa-solid ${icon}"></i></button>`;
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
      draggable="false" ${this.bar.canEdit ? "" : "disabled"} data-tooltip="${esc(tip)}">
      ${current?.img ? `<img src="${esc(current.img)}" alt="" draggable="false">` : '<i class="fa-solid fa-bullseye"></i>'}
      <span class="ddu-ammo__qty">${quantity}</span></button>`;
  }

  /** L'arme du jeu actif tenue dans cette main. */
  inHand(hand) {
    // §76: the hands in hand — the summoned set's when it is in hand.
    return resolveRef(this.bar.actor, heldHands(this.bar.layout)[Number(hand)])?.item ?? null;
  }

  /** §56 : le tiroir des munitions de l'arme, au-dessus de sa pastille. */
  openAmmoMenu(button) {
    const item = this.inHand(button.dataset.weaponHand);
    const ammo = item ? ammoOf(item) : null;
    if ( !ammo ) return;
    if ( !ammo.options.length ) return ui.notifications.warn(loc("Bar.AmmoNone"));
    this.popups.open(button, ammo.options.map(o => `<button type="button" data-action="ammoPick" data-ammo-id="${esc(o.id)}"
        class="${o.id === ammo.current ? "ddu-on" : ""}" ${o.quantity > 0 ? "" : "disabled"}>
        ${o.img ? `<img src="${esc(o.img)}" alt="" draggable="false">` : ""}<span>${esc(o.name)}</span>
        <span class="ddu-ammo__count">× ${o.quantity}</span></button>`).join(""), "ddu-bar__ammomenu");
    this.bar.popupRef = button.dataset.weaponHand;
  }

  /** §52 : jeux d'armes de ce client (réglage `weaponSets`), et au moins jusqu'au jeu actif (choisi sur un client qui en montre plus). */
  setCount() {
    return Math.max(Number(setting("weaponSets")) || 2, 2, this.bar.layout.weapons.active + 1);
  }

  /** §52 : une arme prend-elle les deux mains (référence) ? */
  #twoHanded = ref => isTwoHanded(resolveRef(this.bar.actor, ref)?.item);

  /**
   * §52 : une nouvelle disposition des armes — écrite, puis les objets du jeu actif équipés, ceux des autres jeux et ceux qui sortent
   * du jeu actif (retirés, remplacés) déséquipés.
   */
  async update(layout) {
    if ( !this.bar.canEdit || (layout === this.bar.layout) ) return;
    const before = activeWeaponRefs(this.bar.layout);
    this.host.update(layout);
    const after = activeWeaponRefs(layout);
    const { sets, active } = equipView(layout);   // §76: the summoned set when it is in hand
    await equipWeaponSet(this.bar.actor, sets, active, { released: before.filter(r => !after.includes(r)) });
  }

  /** §76: a `data-weapon-set` value — a numbered set (its index) or the summoned set. */
  key(value) {
    return (value === SUMMONED_SET) ? SUMMONED_SET : Number(value);
  }

  /**
   * §76: what is summoned into the hands (Flame Blade…) cannot be put in a numbered set, nor anything into its summoned set — true when
   * refused (the player is told why).
   */
  summonLocked(key, ref) {
    if ( key === SUMMONED_SET ) {
      ui.notifications.warn(loc("Bar.SummonedLocked"));
      return true;
    }
    const item = resolveRef(this.bar.actor, ref)?.item;
    if ( !ref || !(isSpellWeaponRef(this.bar.actor, ref) || summonedRefs(this.bar.layout).includes(ref) || isSpellWeaponItem(this.bar.actor, item)) ) return false;
    ui.notifications.warn(loc("Bar.SummonedOnlyInHand", { name: item?.name ?? "" }));
    return true;
  }

  /**
   * §52 : poser un objet de l'acteur dans un emplacement d'arme — la main principale d'abord, une arme à deux mains prend les deux ;
   * refusé derrière une arme à deux mains. 2026-12-01: `from`, the slot it comes from (a move, `moveWeapon`), else a copy.
   */
  place(set, hand, ref, from=null) {
    // §76: nothing goes into the summoned set, and what is summoned goes into no numbered set.
    if ( this.summonLocked(this.key(set), ref) ) return;
    const item = resolveRef(this.bar.actor, ref)?.item;
    const itemRef = item ? `Item.${item.id}` : ref;
    const { layout, hand: used } = moveWeapon(this.bar.layout, from, set, hand, itemRef, this.#twoHanded, pairOf(this.bar.actor));
    if ( used === null ) {
      const main = resolveRef(this.bar.actor, this.bar.layout.weapons.sets[set]?.[0])?.item;
      return ui.notifications.info(loc("Bar.OffHandBlocked", { name: main?.name ?? "" }));
    }
    return this.update(layout);
  }

  async switchTo(key) {
    if ( !this.bar.canEdit ) return;
    // §76: `key` a numbered set (its index) or the summoned set.
    const count = this.setCount();
    const from = weaponRotation(this.bar.layout, count).current;
    const layout = holdWeaponKey(this.bar.layout, key);
    const to = weaponRotation(layout, count).current;
    if ( (layout === this.bar.layout) || (to === from) ) return;
    // §52 : la rotation se voit — le jeu du dessus (suivant) descend au milieu, celui du dessous (précédent) y monte.
    const dir = (cycleWeaponKey(this.bar.layout, 1, count) === to) ? "next" : (cycleWeaponKey(this.bar.layout, -1, count) === to) ? "prev" : "jump";
    this.bar.weaponSpin = { dir, at: Date.now() };
    await this.update(layout);
  }

  /** The reference in a weapon slot (`.ddu-weapon`), a numbered set's or the summoned set's; null when empty. */
  refAt(el) {
    const key = this.key(el.dataset.weaponSet);
    const hands = (key === SUMMONED_SET) ? (summonedSet(this.bar.layout)?.hands ?? []) : (this.bar.layout.weapons.sets[key] ?? []);
    return hands[Number(el.dataset.weaponHand)] ?? null;
  }

  /** A click on a large slot: attack with the weapon held in this hand (`hand`: the slot's `data-weapon-hand`). */
  useHeld(hand, event) {
    const ref = heldHands(this.bar.layout)[Number(hand)];
    const resolved = resolveRef(this.bar.actor, ref);
    // §70: a spell weapon (Flame Blade) is the spell's attack activity — it is used as such (the engine plays it at the cast level).
    if ( resolved?.activity ) return resolved.activity.use({ event });
    const item = resolved?.item;
    // 0.20.3 : la main secondaire — l'attaque de l'arme Légère tenue dans l'autre main (mode « offhand » de dnd5e : sans le
    // modificateur positif aux dégâts ; le moteur la fait payer de l'action Bonus). Une arme qui n'a pas ce mode part normalement.
    const offhand = (Number(hand) === 1) ? offhandMode(item) : null;
    // §56 : la munition de la pastille part avec l'attaque — le moteur ne rouvre pas sa fenêtre de choix.
    const ammunition = item ? (ammoOf(item)?.current ?? null) : null;
    const engine = { ...(offhand ? { attackMode: offhand } : {}), ...(ammunition ? { ammunition } : {}) };
    return item?.use({ event, ...(foundry.utils.isEmpty(engine) ? {} : engineUsage(engine)) });
  }

  /** §56: a click in the ammunition drawer — this ammunition for the weapon the drawer was opened on. */
  async pickAmmo(id) {
    const item = this.inHand(this.bar.popupRef);
    this.popups.close();
    if ( item ) await setAmmoOf(item, id);
  }

  /** 0.25.5: the non-lethal switch at the corner of the weapons in hand. */
  async toggleNonLethal() {
    if ( !this.bar.canEdit ) return;
    await setNonLethalOf(this.bar.actor, !nonLethalOf(this.bar.actor));
    return this.bar.render({ keepLayout: true });
  }
}
