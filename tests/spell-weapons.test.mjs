import { describe, it, expect } from "vitest";
import {
  emptyLayout, normalize, holdSpellWeapon, releaseSpellWeapon, spellWeaponHand, summonedRefs, temporarySets, setActiveWeapons, place,
  withWeaponSets, MAX_WEAPON_SETS
} from "../module/scripts/core/layout.mjs";

const BLADE = "Item.spell.Activity.dnd5eactivity000";
const FLAME = "Item.flame.Activity.dnd5eactivity000";
const withSet = (main, off, active=0) => {
  const l = setActiveWeapons(emptyLayout(), active);
  l.weapons.sets[active] = [main, off];
  return l;
};
const twoHanded = ref => ref === "Item.greatsword";
const valid = new Set(["Item.sword", "Item.shield", "Item.dagger", "Item.greatsword", "Item.bow", BLADE, FLAME]);

describe("§75: the hand a spell weapon takes", () => {
  it("the hand of the object put away before the cast", () => {
    expect(spellWeaponHand(["Item.sword", "Item.shield"], "Item.sword", twoHanded)).toBe(0);
    expect(spellWeaponHand(["Item.sword", "Item.shield"], "Item.shield", twoHanded)).toBe(1);
    expect(spellWeaponHand(["Item.greatsword", null], "Item.greatsword", twoHanded)).toBe(0);
  });
  it("else the free hand", () => {
    expect(spellWeaponHand([null, null])).toBe(0);
    expect(spellWeaponHand([null, "Item.shield"])).toBe(0);
    expect(spellWeaponHand(["Item.sword", null], null, twoHanded)).toBe(1);
  });
  it("nothing asked and no free hand: the off-hand, behind a two-handed weapon the main hand", () => {
    expect(spellWeaponHand(["Item.sword", "Item.shield"], null, twoHanded)).toBe(1);
    expect(spellWeaponHand(["Item.greatsword", null], null, twoHanded)).toBe(0);
  });
});

describe("§75: a temporary weapon set for the spell's duration", () => {
  it("weapon and shield, the shield put away: a new set in hand, the original untouched", () => {
    const r = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield");
    expect(r.changed).toBe(true);
    expect(r.slot).toEqual({ set: 2, hand: 1, previous: "Item.shield", temporary: true });
    expect(r.layout.weapons.sets[0]).toEqual(["Item.sword", "Item.shield"]);
    expect(r.layout.weapons.sets[2]).toEqual(["Item.sword", BLADE]);
    expect(r.layout.weapons.active).toBe(2);
    expect(temporarySets(r.layout)).toEqual([2]);
    expect(summonedRefs(r.layout)).toEqual([BLADE]);
  });

  it("the sword put away: the blade in the main hand, the shield kept", () => {
    const r = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.sword");
    expect(r.layout.weapons.sets[2]).toEqual([BLADE, "Item.shield"]);
  });

  it("at the end the temporary set goes and the original set is back in hand, as it was", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    const back = releaseSpellWeapon(l, BLADE, valid);
    expect(back.changed).toBe(true);
    expect(back.layout.weapons.sets).toEqual([["Item.sword", "Item.shield"], [null, null]]);
    expect(back.layout.weapons.active).toBe(0);
    expect(back.layout.weapons.temp).toEqual([]);
    expect(summonedRefs(back.layout)).toEqual([]);
  });

  it("made from the second set: the second set comes back", () => {
    const l = holdSpellWeapon(withSet("Item.bow", null, 1), BLADE, twoHanded).layout;
    expect(l.weapons.sets[2]).toEqual(["Item.bow", BLADE]);
    expect(releaseSpellWeapon(l, BLADE, valid).layout.weapons.active).toBe(1);
  });

  it("a two-handed weapon put away: the blade alone (user's decision, 2026-11-29)", () => {
    const l = holdSpellWeapon(withSet("Item.greatsword", null), BLADE, twoHanded, "Item.greatsword").layout;
    expect(l.weapons.sets[2]).toEqual([BLADE, null]);
    const back = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(back.weapons.sets[0]).toEqual(["Item.greatsword", null]);
    expect(back.weapons.active).toBe(0);
  });

  it("the player switched to another set meanwhile: that set stays in hand (user's decision, 2026-11-29)", () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    l = setActiveWeapons(l, 1);
    const back = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(back.weapons.active).toBe(1);
    expect(back.weapons.sets.length).toBe(2);
  });

  it("the player switched to a set after the temporary one: its index moves down with it", () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    l = withWeaponSets(l, 4);
    l.weapons.sets[3] = ["Item.bow", null];
    l = setActiveWeapons(l, 3);
    const back = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(back.weapons.sets[2]).toEqual(["Item.bow", null]);
    expect(back.weapons.active).toBe(2);
  });

  it("cast again (the same attack already in a set): nothing changes", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    expect(holdSpellWeapon(l, BLADE, twoHanded, null).changed).toBe(false);
  });

  it("no room for one more set: the blade takes the place in the set in hand, and what it replaced comes back (§70)", () => {
    let l = withWeaponSets(withSet("Item.sword", "Item.shield"), MAX_WEAPON_SETS);
    const r = holdSpellWeapon(l, BLADE, twoHanded, "Item.shield");
    expect(r.slot.temporary).toBe(false);
    expect(r.layout.weapons.sets[0]).toEqual(["Item.sword", BLADE]);
    const back = releaseSpellWeapon(r.layout, BLADE, valid);
    expect(back.layout.weapons.sets[0]).toEqual(["Item.sword", "Item.shield"]);
    expect(back.restored).toEqual(["Item.shield"]);
  });

  it("the note survives a read of the layout; broken notes are dropped", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    const n = normalize(JSON.parse(JSON.stringify(l)));
    expect(n.weapons.temp).toEqual([{ ref: BLADE, set: 2, from: 0 }]);
    expect(n.weapons.active).toBe(2);
    expect(normalize({ weapons: { temp: [{ ref: 3 }, null, { ref: BLADE, set: 9, from: 0 }, { ref: BLADE, set: 1, from: 1 }] } }).weapons.temp)
      .toEqual([]);
  });
});

describe("§75: two spell weapons (Flame Blade after Produce Flame)", () => {
  const twoTemps = () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.dagger"), FLAME, twoHanded, "Item.dagger").layout;
    l = holdSpellWeapon(l, BLADE, twoHanded, null).layout;
    return l;
  };

  it("the blade's set is made from the flame's set", () => {
    const l = twoTemps();
    expect(l.weapons.sets[2]).toEqual(["Item.sword", FLAME]);
    expect(l.weapons.sets[3]).toEqual(["Item.sword", BLADE]);
    expect(l.weapons.active).toBe(3);
  });

  it("the blade ends first: the flame's set comes back, then the original", () => {
    let l = releaseSpellWeapon(twoTemps(), BLADE, valid).layout;
    expect(l.weapons.active).toBe(2);
    expect(l.weapons.sets[2]).toEqual(["Item.sword", FLAME]);
    l = releaseSpellWeapon(l, FLAME, valid).layout;
    expect(l.weapons.active).toBe(0);
    expect(l.weapons.sets).toEqual([["Item.sword", "Item.dagger"], [null, null]]);
  });

  it("the flame ends first: the blade's set stays in hand, and leads back to the original set", () => {
    let l = releaseSpellWeapon(twoTemps(), FLAME, valid).layout;
    expect(l.weapons.sets[2]).toEqual(["Item.sword", BLADE]);
    expect(l.weapons.active).toBe(2);
    expect(l.weapons.temp).toEqual([{ ref: BLADE, set: 2, from: 0 }]);
    l = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(l.weapons.active).toBe(0);
    expect(l.weapons.sets[0]).toEqual(["Item.sword", "Item.dagger"]);
  });
});

describe("§72: nothing left behind", () => {
  it("the attack left in a classic cell leaves it when the spell ends", () => {
    let l = holdSpellWeapon(withSet(null, null), BLADE).layout;
    l = place(l, "common", 3, BLADE);
    l = place(l, "custom", 0, BLADE);
    const back = releaseSpellWeapon(l, BLADE, valid);
    expect(back.layout.cells.common[3]).toBe(null);
    expect(back.layout.cells.custom[0]).toBe(null);
    expect(back.layout.weapons.sets).toEqual([[null, null], [null, null]]);
  });

  it("put in a set by the player: it goes all the same", () => {
    const l = withSet(null, BLADE);
    expect(holdSpellWeapon(l, BLADE).changed).toBe(false);
    const back = releaseSpellWeapon(l, BLADE, valid);
    expect(back.layout.weapons.sets[0]).toEqual([null, null]);
  });

  it("nothing to take back: unchanged", () => {
    expect(releaseSpellWeapon(withSet("Item.sword", null), BLADE, valid).changed).toBe(false);
  });
});
