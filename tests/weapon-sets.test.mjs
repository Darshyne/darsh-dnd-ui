import { describe, it, expect } from "vitest";
import {
  emptyLayout, normalize, setWeapon, setActiveWeapons, placeWeapon, moveWeapon, unpair, restoreLost, cycleWeaponSet, weaponColumn, MAX_WEAPON_SETS
} from "../module/scripts/core/layout.mjs";

const twoHanded = ref => ref === "Item.greataxe";

describe("§52 : jeux d'armes", () => {
  it("la main principale d'abord : lâchée à droite sur un jeu vide, l'arme va à gauche", () => {
    const { layout, hand } = placeWeapon(emptyLayout(), 0, 1, "Item.staff", twoHanded);
    expect(hand).toBe(0);
    expect(layout.weapons.sets[0]).toEqual(["Item.staff", null]);
    const second = placeWeapon(layout, 0, 1, "Item.dagger", twoHanded);
    expect(second.layout.weapons.sets[0]).toEqual(["Item.staff", "Item.dagger"]);
  });

  it("une arme à deux mains prend la main principale et vide la secondaire ; la secondaire derrière elle est refusée", () => {
    let l = setWeapon(setWeapon(emptyLayout(), 0, 0, "Item.sword"), 0, 1, "Item.dagger");
    const placed = placeWeapon(l, 0, 1, "Item.greataxe", twoHanded);
    expect(placed.hand).toBe(0);
    expect(placed.layout.weapons.sets[0]).toEqual(["Item.greataxe", null]);
    const refused = placeWeapon(placed.layout, 0, 1, "Item.dagger", twoHanded);
    expect(refused.hand).toBe(null);
    expect(refused.layout).toBe(placed.layout);
  });

  it("déplacer l'arme principale vers la secondaire la ramène à gauche (la main principale serait vide)", () => {
    const l = setWeapon(emptyLayout(), 0, 0, "Item.staff");
    expect(placeWeapon(l, 0, 1, "Item.staff", twoHanded).layout.weapons.sets[0]).toEqual(["Item.staff", null]);
  });

  it("0.32.1 : un jeu hors bornes (NaN : bouton d'en-tête sans data-set) laisse la disposition inchangée", () => {
    const l = setWeapon(emptyLayout(), 0, 0, "Item.sword");
    expect(() => setWeapon(l, NaN, 1, null)).not.toThrow();
    expect(setWeapon(l, NaN, 1, null)).toBe(l);
    expect(setWeapon(l, MAX_WEAPON_SETS, 0, "Item.bow")).toBe(l);
    expect(setWeapon(l, -1, 0, "Item.bow")).toBe(l);
    expect(setWeapon(l, 0, 2, "Item.bow")).toBe(l);
    expect(placeWeapon(l, NaN, 0, "Item.bow", twoHanded)).toEqual({ layout: l, hand: null });
    expect(setWeapon(l, MAX_WEAPON_SETS - 1, 1, "Item.bow").weapons.sets.length).toBe(MAX_WEAPON_SETS);
  });

  it("plus de deux jeux : ajoutés à la demande, gardés à la relecture, bornés", () => {
    let l = setWeapon(emptyLayout(), 3, 0, "Item.bow");
    expect(l.weapons.sets.length).toBe(4);
    l = setActiveWeapons(l, 3);
    const read = normalize(JSON.parse(JSON.stringify(l)));
    expect(read.weapons.sets.length).toBe(4);
    expect(read.weapons.active).toBe(3);
    expect(read.weapons.sets[3][0]).toBe("Item.bow");
    expect(normalize({ weapons: { sets: Array(10).fill([null, null]), active: 9 } }).weapons).toMatchObject({ active: 0 });
    expect(normalize({ weapons: { sets: Array(10).fill([null, null]) } }).weapons.sets.length).toBe(MAX_WEAPON_SETS);
    expect(normalize({}).weapons.sets.length).toBe(2);
  });

  it("rotation en boucle sur les jeux de ce client ; un jeu actif au-delà compte comme le dernier", () => {
    expect(cycleWeaponSet(0, 1, 2)).toBe(1);
    expect(cycleWeaponSet(1, 1, 2)).toBe(0);
    expect(cycleWeaponSet(0, -1, 4)).toBe(3);
    expect(cycleWeaponSet(5, 1, 3)).toBe(0);
  });

  it("la colonne des petits jeux : suivant au-dessus, actif au milieu, précédent en dessous", () => {
    expect(weaponColumn(0, 2)).toEqual({ next: 1, current: 0, prev: null });
    expect(weaponColumn(1, 2)).toEqual({ next: 0, current: 1, prev: null });
    expect(weaponColumn(0, 4)).toEqual({ next: 1, current: 0, prev: 3 });
    expect(weaponColumn(3, 4)).toEqual({ next: 0, current: 3, prev: 2 });
  });
});

describe("2026-12-01: the same object in several weapon sets", () => {
  const sets = (...rows) => {
    const l = emptyLayout();
    l.weapons.sets = rows.map(r => [...r]);
    return l;
  };

  it("placing a copy keeps the object in its other sets", () => {
    const l = sets(["Item.sword", "Item.dagger"], [null, null], [null, null]);
    const { layout, hand } = placeWeapon(l, 2, 0, "Item.dagger", twoHanded);
    expect(hand).toBe(0);
    expect(layout.weapons.sets).toEqual([["Item.sword", "Item.dagger"], [null, null], ["Item.dagger", null]]);
  });

  it("inside one set the object is in one hand only", () => {
    const l = sets(["Item.sword", "Item.dagger"], [null, null]);
    expect(setWeapon(l, 0, 0, "Item.dagger").weapons.sets[0]).toEqual(["Item.dagger", null]);
  });

  it("slot to slot across sets moves: the origin is emptied", () => {
    const l = sets(["Item.sword", "Item.dagger"], ["Item.bow", null]);
    const { layout, hand } = moveWeapon(l, { set: 0, hand: 1 }, 1, 1, "Item.dagger", twoHanded);
    expect(hand).toBe(1);
    expect(layout.weapons.sets).toEqual([["Item.sword", null], ["Item.bow", "Item.dagger"]]);
  });

  it("a move onto a set that already holds the object only moves it there", () => {
    const l = sets(["Item.dagger", null], ["Item.bow", "Item.dagger"]);
    const { layout } = moveWeapon(l, { set: 0, hand: 0 }, 1, 0, "Item.dagger", twoHanded);
    expect(layout.weapons.sets).toEqual([[null, null], ["Item.dagger", null]]);
  });

  it("a move inside one set swaps hands as before", () => {
    const l = sets(["Item.sword", "Item.dagger"]);
    const { layout } = moveWeapon(l, { set: 0, hand: 1 }, 0, 0, "Item.dagger", twoHanded);
    expect(layout.weapons.sets[0]).toEqual(["Item.dagger", null]);
  });

  it("a refused move (off hand behind a two-handed weapon) leaves the origin in place", () => {
    const l = sets(["Item.sword", "Item.dagger"], ["Item.greataxe", null]);
    const r = moveWeapon(l, { set: 0, hand: 1 }, 1, 1, "Item.dagger", twoHanded);
    expect(r.hand).toBe(null);
    expect(r.layout).toBe(l);
  });

  it("without an origin (pool, sheet, a cell) it is a copy", () => {
    const l = sets(["Item.sword", "Item.dagger"], [null, null]);
    expect(moveWeapon(l, null, 1, 0, "Item.dagger", twoHanded).layout.weapons.sets)
      .toEqual([["Item.sword", "Item.dagger"], ["Item.dagger", null]]);
  });

  it("a two-handed weapon in two sets empties each off hand only in the set it lands in", () => {
    const l = sets(["Item.greataxe", null], ["Item.sword", "Item.shield"]);
    const { layout } = placeWeapon(l, 1, 0, "Item.greataxe", twoHanded);
    expect(layout.weapons.sets).toEqual([["Item.greataxe", null], ["Item.greataxe", null]]);
  });
});

describe("§82: a stack of two or more in both hands of one set", () => {
  const sets = (...rows) => {
    const l = emptyLayout();
    l.weapons.sets = rows.map(r => [...r]);
    return l;
  };
  const pair = ref => ["Item.daggers", "Item.greataxe"].includes(ref);   // quantity ≥ 2

  it("a stack of two may fill both hands", () => {
    const l = sets(["Item.daggers", null]);
    const { layout, hand } = placeWeapon(l, 0, 1, "Item.daggers", twoHanded, pair);
    expect(hand).toBe(1);
    expect(layout.weapons.sets[0]).toEqual(["Item.daggers", "Item.daggers"]);
  });

  it("a single object still leaves the other hand", () => {
    const l = sets(["Item.dagger", null]);
    expect(placeWeapon(l, 0, 1, "Item.dagger", twoHanded, pair).layout.weapons.sets[0]).toEqual(["Item.dagger", null]);
    const r = sets(["Item.sword", "Item.dagger"]);
    expect(placeWeapon(r, 0, 0, "Item.dagger", twoHanded, pair).layout.weapons.sets[0]).toEqual(["Item.dagger", null]);
  });

  it("the main hand first still holds: dropped on the off hand of an empty set, it goes to the main hand", () => {
    const l = sets([null, null]);
    expect(placeWeapon(l, 0, 1, "Item.daggers", twoHanded, pair).layout.weapons.sets[0]).toEqual(["Item.daggers", null]);
  });

  it("a two-handed weapon never fills both hands, even as a stack", () => {
    const l = sets(["Item.greataxe", null]);
    expect(placeWeapon(l, 0, 1, "Item.greataxe", twoHanded, pair).layout.weapons.sets[0]).toEqual(["Item.greataxe", null]);
  });

  it("a move inside the set moves the stack, it does not copy it", () => {
    const l = sets(["Item.daggers", "Item.daggers"]);
    expect(moveWeapon(l, { set: 0, hand: 1 }, 0, 0, "Item.daggers", twoHanded, pair).layout.weapons.sets[0])
      .toEqual(["Item.daggers", null]);
    const m = sets(["Item.sword", "Item.daggers"]);
    expect(moveWeapon(m, { set: 0, hand: 1 }, 0, 0, "Item.daggers", twoHanded, pair).layout.weapons.sets[0])
      .toEqual(["Item.daggers", null]);
  });

  it("unpair: back to one, the off hand copy goes; a stack keeps both", () => {
    const l = sets(["Item.daggers", "Item.daggers"], ["Item.dagger", "Item.dagger"]);
    const r = unpair(l, pair);
    expect(r.changed).toBe(true);
    expect(r.layout.weapons.sets).toEqual([["Item.daggers", "Item.daggers"], ["Item.dagger", null]]);
    expect(unpair(r.layout, pair).changed).toBe(false);
  });

  it("restoreLost gives both hands back to a returning stack", () => {
    const l = sets([null, null]);
    l.weapons.lost = [{ ref: "Item.daggers", set: 0, hand: 0 }, { ref: "Item.daggers", set: 0, hand: 1 }];
    const valid = new Set(["Item.daggers"]);
    expect(restoreLost(l, valid, null, pair).layout.weapons.sets[0]).toEqual(["Item.daggers", "Item.daggers"]);
    expect(restoreLost(l, valid).layout.weapons.sets[0]).toEqual(["Item.daggers", null]);
  });
});
