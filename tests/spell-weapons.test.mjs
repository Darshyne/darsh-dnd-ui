import { describe, it, expect } from "vitest";
import { emptyLayout, normalize, holdSpellWeapon, releaseSpellWeapon, spellWeaponHands, summonedRefs, setActiveWeapons, place } from "../module/scripts/core/layout.mjs";

const BLADE = "Item.spell.Activity.dnd5eactivity000";
const withSet = (main, off, active=0) => {
  const l = setActiveWeapons(emptyLayout(), active);
  l.weapons.sets[active] = [main, off];
  return l;
};
const twoHanded = ref => ref === "Item.greatsword";

describe("§70: a spell weapon in a free hand of the active weapon set", () => {
  it("takes the main hand when the set is empty", () => {
    const r = holdSpellWeapon(withSet(null, null), BLADE);
    expect(r.layout.weapons.sets[0]).toEqual([BLADE, null]);
    expect(r.slot).toEqual({ set: 0, hand: 0, previous: null });
  });

  it("takes the free off-hand beside a one-handed weapon", () => {
    const r = holdSpellWeapon(withSet("Item.sword", null), BLADE, twoHanded);
    expect(r.layout.weapons.sets[0]).toEqual(["Item.sword", BLADE]);
  });

  it("no free hand: the off-hand's object is set aside, then comes back", () => {
    const l = withSet("Item.sword", "Item.shield");
    const r = holdSpellWeapon(l, BLADE, twoHanded);
    expect(r.layout.weapons.sets[0]).toEqual(["Item.sword", BLADE]);
    expect(summonedRefs(r.layout)).toEqual([BLADE]);
    const back = releaseSpellWeapon(r.layout, BLADE, new Set(["Item.sword", "Item.shield", BLADE]));
    expect(back.layout.weapons.sets[0]).toEqual(["Item.sword", "Item.shield"]);
    expect(back.restored).toEqual(["Item.shield"]);
    expect(summonedRefs(back.layout)).toEqual([]);
  });

  it("behind a two-handed weapon: the two-handed weapon is set aside", () => {
    const r = holdSpellWeapon(withSet("Item.greatsword", null), BLADE, twoHanded);
    expect(r.layout.weapons.sets[0]).toEqual([BLADE, null]);
    const back = releaseSpellWeapon(r.layout, BLADE, new Set(["Item.greatsword"]));
    expect(back.layout.weapons.sets[0]).toEqual(["Item.greatsword", null]);
  });

  it("uses the set in hand", () => {
    const r = holdSpellWeapon(withSet(null, null, 1), BLADE);
    expect(r.layout.weapons.sets[1]).toEqual([BLADE, null]);
    expect(r.layout.weapons.sets[0]).toEqual([null, null]);
  });

  it("leaves a spell weapon the player put in a set where it is; at the end it goes all the same (§72)", () => {
    const l = withSet(null, BLADE);
    expect(holdSpellWeapon(l, BLADE).changed).toBe(false);
    const back = releaseSpellWeapon(l, BLADE, new Set());
    expect(back.changed).toBe(true);
    expect(back.layout.weapons.sets[0]).toEqual([null, null]);
  });

  it("moved by the player: still taken back; a gone or re-placed object does not come back", () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE).layout;
    l.weapons.sets[1] = [BLADE, null];
    l.weapons.sets[0][1] = null;
    const back = releaseSpellWeapon(l, BLADE, new Set(["Item.sword"]));
    expect(back.layout.weapons.sets[1]).toEqual([null, null]);
    expect(back.layout.weapons.sets[0]).toEqual(["Item.sword", null]);
  });

  it("the note survives a read of the layout", () => {
    const l = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE).layout;
    const n = normalize(JSON.parse(JSON.stringify(l)));
    expect(n.weapons.summoned).toEqual([{ ref: BLADE, set: 0, hand: 1, previous: "Item.shield" }]);
    expect(normalize({ weapons: { summoned: [{ ref: 3 }, null, { ref: BLADE, set: 9, hand: 0 }] } }).weapons.summoned).toEqual([]);
  });
});

const FLAME = "Item.flame.Activity.dnd5eactivity000";

describe("§72: which hand, what it replaces, and nothing left behind", () => {
  it("a free hand: taken without asking", () => {
    expect(spellWeaponHands(withSet(null, "Item.shield"), BLADE)).toMatchObject({ placed: false, free: 0, choices: [] });
    expect(spellWeaponHands(withSet("Item.sword", null), BLADE, twoHanded)).toMatchObject({ free: 1, choices: [] });
    expect(spellWeaponHands(withSet(null, BLADE), BLADE).placed).toBe(true);
  });

  it("both hands full: both hands offered, with what each sets aside; behind a two-handed weapon, only the main hand", () => {
    expect(spellWeaponHands(withSet("Item.sword", "Item.shield"), BLADE).choices)
      .toEqual([{ hand: 0, previous: "Item.sword" }, { hand: 1, previous: "Item.shield" }]);
    expect(spellWeaponHands(withSet("Item.greatsword", null), BLADE, twoHanded).choices).toEqual([{ hand: 0, previous: "Item.greatsword" }]);
  });

  it("the chosen hand is used, and what it held comes back at the end", () => {
    const r = holdSpellWeapon(withSet("Item.sword", "Item.shield"), BLADE, twoHanded, 0);
    expect(r.layout.weapons.sets[0]).toEqual([BLADE, "Item.shield"]);
    const back = releaseSpellWeapon(r.layout, BLADE, new Set(["Item.sword", "Item.shield"]));
    expect(back.layout.weapons.sets[0]).toEqual(["Item.sword", "Item.shield"]);
  });

  it("a hand not offered falls back to the default one", () => {
    const r = holdSpellWeapon(withSet("Item.greatsword", null), BLADE, twoHanded, 1);
    expect(r.layout.weapons.sets[0]).toEqual([BLADE, null]);
  });

  it("a flame in one hand and an object in the other: the blade lands in the chosen hand and stays there (no ping-pong)", () => {
    let l = holdSpellWeapon(withSet(null, "Item.dagger"), FLAME).layout;
    expect(l.weapons.sets[0]).toEqual([FLAME, "Item.dagger"]);
    l = holdSpellWeapon(l, BLADE, twoHanded, 1).layout;
    expect(l.weapons.sets[0]).toEqual([FLAME, BLADE]);
    expect(holdSpellWeapon(l, FLAME).changed).toBe(false);
    expect(holdSpellWeapon(l, BLADE).changed).toBe(false);
  });

  it("the blade over the flame: the flame comes back when the blade ends first", () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.dagger"), FLAME, twoHanded, 1).layout;
    l = holdSpellWeapon(l, BLADE, twoHanded, 1).layout;
    expect(l.weapons.sets[0]).toEqual(["Item.sword", BLADE]);
    const back = releaseSpellWeapon(l, BLADE, new Set(["Item.sword", "Item.dagger", FLAME]));
    expect(back.layout.weapons.sets[0]).toEqual(["Item.sword", FLAME]);
  });

  it("the blade over the flame: the flame ends first, its dagger comes back when the blade ends", () => {
    let l = holdSpellWeapon(withSet("Item.sword", "Item.dagger"), FLAME, twoHanded, 1).layout;
    l = holdSpellWeapon(l, BLADE, twoHanded, 1).layout;
    const valid = new Set(["Item.sword", "Item.dagger", FLAME, BLADE]);
    l = releaseSpellWeapon(l, FLAME, valid).layout;
    expect(l.weapons.sets[0]).toEqual(["Item.sword", BLADE]);
    expect(l.weapons.summoned).toEqual([{ ref: BLADE, set: 0, hand: 1, previous: "Item.dagger" }]);
    l = releaseSpellWeapon(l, BLADE, valid).layout;
    expect(l.weapons.sets[0]).toEqual(["Item.sword", "Item.dagger"]);
  });

  it("the attack left in a classic cell leaves it when the spell ends", () => {
    let l = holdSpellWeapon(withSet(null, null), BLADE).layout;
    l = place(l, "common", 3, BLADE);
    l = place(l, "custom", 0, BLADE);
    const back = releaseSpellWeapon(l, BLADE, new Set());
    expect(back.layout.cells.common[3]).toBe(null);
    expect(back.layout.cells.custom[0]).toBe(null);
    expect(back.layout.weapons.sets[0]).toEqual([null, null]);
  });

  it("nothing to take back: unchanged", () => {
    expect(releaseSpellWeapon(withSet("Item.sword", null), BLADE, new Set()).changed).toBe(false);
  });
});
