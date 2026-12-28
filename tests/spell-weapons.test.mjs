import { describe, it, expect } from "vitest";
import {
  emptyLayout, normalize, holdSpellWeapon, releaseSpellWeapon, spellWeaponHand, summonedRefs, setActiveWeapons, place, withWeaponSets,
  MAX_WEAPON_SETS, heldHands, summonedSet, wieldedSummon, wieldSummon, equipView, activeWeaponRefs, weaponRotation, cycleWeaponKey,
  holdWeaponKey, SUMMONED_SET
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
const json = x => JSON.parse(JSON.stringify(x));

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

describe("§76: a summoned set, apart from the numbered sets", () => {
  it("weapon and shield, the shield put away: the summoned set in hand, the numbered sets untouched", () => {
    const l0 = withSet("Item.sword", "Item.shield");
    const r = holdSpellWeapon(l0, BLADE, twoHanded, "Item.shield");
    expect(r.changed).toBe(true);
    expect(r.slot).toEqual({ hand: 1, previous: "Item.shield" });
    expect(r.layout.weapons.sets).toEqual(l0.weapons.sets);
    expect(r.layout.weapons.active).toBe(0);
    expect(summonedSet(r.layout)).toEqual({ ref: BLADE, hands: ["Item.sword", BLADE] });
    expect(wieldedSummon(r.layout)?.ref).toBe(BLADE);
    expect(heldHands(r.layout)).toEqual(["Item.sword", BLADE]);
    expect(activeWeaponRefs(r.layout)).toEqual(["Item.sword", BLADE]);
    expect(summonedRefs(r.layout)).toEqual([BLADE]);
  });

  it("six numbered sets: none is used (user's report, 2026-11-29)", () => {
    let l = withWeaponSets(withSet("Item.sword", "Item.shield"), MAX_WEAPON_SETS);
    l.weapons.sets[5] = ["Item.bow", null];
    const r = holdSpellWeapon(l, BLADE, twoHanded, "Item.sword");
    expect(r.layout.weapons.sets).toEqual(l.weapons.sets);
    expect(heldHands(r.layout)).toEqual([BLADE, "Item.shield"]);
  });

  it("equipping: the summoned set is the set in hand, the numbered ones are not", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    expect(equipView(l)).toEqual({ sets: [["Item.sword", "Item.shield"], [null, null], ["Item.sword", BLADE]], active: 2 });
    expect(equipView(withSet("Item.sword", null))).toEqual({ sets: [["Item.sword", null], [null, null]], active: 0 });
  });

  it("at the end the summoned set goes and the numbered set is in hand again, as it was", () => {
    const l0 = withSet("Item.sword", "Item.shield");
    const l = holdSpellWeapon(l0, BLADE, twoHanded, "Item.shield").layout;
    const back = releaseSpellWeapon(l, BLADE, valid);
    expect(back.changed).toBe(true);
    expect(back.layout.weapons.sets).toEqual(l0.weapons.sets);
    expect(back.layout.weapons.active).toBe(0);
    expect(back.layout.weapons.temp).toEqual([]);
    expect(back.layout.weapons.wield).toBe(null);
    expect(summonedRefs(back.layout)).toEqual([]);
  });

  it("made from the second set: the second set is in hand again", () => {
    const l = holdSpellWeapon(withSet("Item.bow", null, 1), BLADE, twoHanded).layout;
    expect(heldHands(l)).toEqual(["Item.bow", BLADE]);
    expect(releaseSpellWeapon(l, BLADE, valid).layout.weapons.active).toBe(1);
  });

  it("a two-handed weapon put away: the blade alone", () => {
    const l = holdSpellWeapon(withSet("Item.greatsword", null), BLADE, twoHanded, "Item.greatsword").layout;
    expect(heldHands(l)).toEqual([BLADE, null]);
    expect(heldHands(releaseSpellWeapon(l, BLADE, valid).layout)).toEqual(["Item.greatsword", null]);
  });

  it("the player takes a numbered set meanwhile: it stays in hand at the end; they can take the summoned set back", () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    l = setActiveWeapons(l, 1);
    expect(wieldedSummon(l)).toBe(null);
    expect(summonedSet(l)?.ref).toBe(BLADE);
    expect(heldHands(wieldSummon(l))).toEqual(["Item.sword", BLADE]);
    const back = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(back.weapons.active).toBe(1);
    expect(back.weapons.sets.length).toBe(2);
  });

  it("taking set 1 back while the summoned set (made from set 1) is in hand: set 1 in hand", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    const back = setActiveWeapons(l, 0);
    expect(wieldedSummon(back)).toBe(null);
    expect(heldHands(back)).toEqual(["Item.sword", "Item.shield"]);
  });

  it("cast again (the same attack already in a set): nothing changes", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    expect(holdSpellWeapon(l, BLADE, twoHanded, null).changed).toBe(false);
  });

  it("the note survives a read of the layout; broken notes are dropped", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    const n = normalize(json(l));
    expect(n.weapons.temp).toEqual([{ ref: BLADE, hands: ["Item.sword", BLADE] }]);
    expect(n.weapons.wield).toBe(BLADE);
    expect(normalize({ weapons: { temp: [{ ref: 3 }, null, { ref: BLADE, hands: "x" }], wield: BLADE } }).weapons)
      .toMatchObject({ temp: [], wield: null });
  });

  it("a layout written by §75 (the set inside `sets`) is moved out", () => {
    const raw = { weapons: { sets: [["Item.sword", "Item.shield"], [null, null], ["Item.sword", BLADE]], active: 2,
      temp: [{ ref: BLADE, set: 2, from: 0 }] } };
    const n = normalize(raw);
    expect(n.weapons.sets).toEqual([["Item.sword", "Item.shield"], [null, null]]);
    expect(n.weapons.active).toBe(0);
    expect(n.weapons.temp).toEqual([{ ref: BLADE, hands: ["Item.sword", BLADE] }]);
    expect(n.weapons.wield).toBe(BLADE);
  });
});

describe("§76: the summoned set in the Bar's rotation", () => {
  it("after the numbered sets; in hand, it is the current one", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    expect(weaponRotation(l, 2)).toEqual({ keys: [0, 1, SUMMONED_SET], current: SUMMONED_SET });
    expect(cycleWeaponKey(l, 1, 2)).toBe(0);
    expect(cycleWeaponKey(l, -1, 2)).toBe(1);
  });
  it("from a numbered set the arrows reach it, and taking it puts it in hand", () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, "Item.shield").layout;
    l = holdWeaponKey(l, 1);
    expect(weaponRotation(l, 2).current).toBe(1);
    expect(cycleWeaponKey(l, 1, 2)).toBe(SUMMONED_SET);
    expect(wieldedSummon(holdWeaponKey(l, SUMMONED_SET))?.ref).toBe(BLADE);
  });
  it("no summoned set: only the numbered sets", () => {
    expect(weaponRotation(withSet(null, null), 3)).toEqual({ keys: [0, 1, 2], current: 0 });
  });
});

describe("§76: two spell weapons (Flame Blade after Produce Flame)", () => {
  const two = () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.dagger"), FLAME, twoHanded, "Item.dagger").layout;
    l = holdSpellWeapon(l, BLADE, twoHanded, null).layout;
    return l;
  };

  it("the blade's set is made from the flame's", () => {
    const l = two();
    expect(l.weapons.temp).toEqual([{ ref: FLAME, hands: ["Item.sword", FLAME] }, { ref: BLADE, hands: ["Item.sword", BLADE] }]);
    expect(wieldedSummon(l)?.ref).toBe(BLADE);
  });

  it("the blade ends first: the flame's set in hand, then the numbered set", () => {
    let l = releaseSpellWeapon(two(), BLADE, valid).layout;
    expect(heldHands(l)).toEqual(["Item.sword", FLAME]);
    l = releaseSpellWeapon(l, FLAME, valid).layout;
    expect(heldHands(l)).toEqual(["Item.sword", "Item.dagger"]);
    expect(l.weapons.temp).toEqual([]);
  });

  it("the flame ends first: the blade's set stays in hand, then the numbered set", () => {
    let l = releaseSpellWeapon(two(), FLAME, valid).layout;
    expect(heldHands(l)).toEqual(["Item.sword", BLADE]);
    l = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(heldHands(l)).toEqual(["Item.sword", "Item.dagger"]);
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

  it("in a numbered set (an old layout): it goes all the same", () => {
    const l = withSet(null, BLADE);
    expect(holdSpellWeapon(l, BLADE).changed).toBe(false);
    expect(releaseSpellWeapon(l, BLADE, valid).layout.weapons.sets[0]).toEqual([null, null]);
  });

  it("nothing to take back: unchanged", () => {
    expect(releaseSpellWeapon(withSet("Item.sword", null), BLADE, valid).changed).toBe(false);
  });
});

// §85 (engine §641): two spell weapons, an object put away for each — when the first one ends, its hand takes back what it had replaced.
describe("§85: a spell weapon ends while a later summoned set still holds it", () => {
  const both = () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), FLAME, twoHanded, "Item.sword").layout;
    l = holdSpellWeapon(l, BLADE, twoHanded, "Item.shield").layout;
    return l;
  };

  it("flame for the sword, blade for the shield: both in hand, the summoned sets in their known shape", () => {
    const l = both();
    expect(heldHands(l)).toEqual([FLAME, BLADE]);
    expect(l.weapons.temp).toEqual([{ ref: FLAME, hands: [FLAME, "Item.shield"] }, { ref: BLADE, hands: [FLAME, BLADE] }]);
    expect(l.weapons.replaced).toEqual([{ ref: FLAME, previous: "Item.sword" }, { ref: BLADE, previous: "Item.shield" }]);
  });

  it("the flame ends first: the sword is back in its hand beside the blade, then the numbered set", () => {
    let l = releaseSpellWeapon(both(), FLAME, valid).layout;
    expect(heldHands(l)).toEqual(["Item.sword", BLADE]);
    expect(l.weapons.replaced).toEqual([{ ref: BLADE, previous: "Item.shield" }]);
    l = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(heldHands(l)).toEqual(["Item.sword", "Item.shield"]);
    expect(l.weapons.temp).toEqual([]);
    expect(l.weapons.replaced).toEqual([]);
  });

  it("the blade ends first: the flame's set in hand, then the numbered set", () => {
    let l = releaseSpellWeapon(both(), BLADE, valid).layout;
    expect(heldHands(l)).toEqual([FLAME, "Item.shield"]);
    l = releaseSpellWeapon(l, FLAME, valid).layout;
    expect(heldHands(l)).toEqual(["Item.sword", "Item.shield"]);
  });

  it("the object left the sheet meanwhile: the hand stays empty", () => {
    const l = releaseSpellWeapon(both(), FLAME, new Set(["Item.shield", BLADE, FLAME])).layout;
    expect(heldHands(l)).toEqual([null, BLADE]);
  });

  it("a free hand taken (nothing replaced): nothing is kept, the hand is empty again", () => {
    let l = holdSpellWeapon(withSet("Item.sword", null), FLAME, twoHanded, null).layout;
    expect(l.weapons.replaced).toEqual([]);
    l = holdSpellWeapon(l, BLADE, twoHanded, "Item.sword").layout;
    expect(heldHands(releaseSpellWeapon(l, FLAME, valid).layout)).toEqual([BLADE, null]);
  });

  it("normalize keeps the list only for summoned sets that exist", () => {
    const n = normalize({ weapons: { temp: [{ ref: BLADE, hands: ["Item.sword", BLADE] }], wield: BLADE,
      replaced: [{ ref: BLADE, previous: "Item.shield" }, { ref: FLAME, previous: "Item.sword" }, { ref: BLADE }, null] } });
    expect(n.weapons.replaced).toEqual([{ ref: BLADE, previous: "Item.shield" }]);
  });
});
