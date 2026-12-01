import { describe, expect, it } from "vitest";
import { normalize, setWeapon } from "../module/scripts/core/layout.mjs";
import { adoptLitLight, planQuickLight } from "../module/scripts/core/quick-light.mjs";

const lantern = { item: { id: "lantern" }, ref: "Item.lantern", state: { lit: false } };
const torch = { item: { id: "torch" }, ref: "Item.torch", state: { lit: false } };
const options = {
  firstInventory: () => torch,
  firstLit: () => null,
  fromRef: ref => [lantern, torch].find(source => source.ref === ref),
  twoHanded: ref => ref === "Item.greatsword",
  hasFreeHand: () => true
};

describe("commande rapide d'éclairage", () => {
  it("prend le jeu contenant une lanterne avant de prendre une torche de l'inventaire", () => {
    const layout = setWeapon(normalize(), 1, 0, lantern.ref);
    const plan = planQuickLight(layout, 2, options);
    expect(plan.source).toBe(lantern);
    expect(plan.layout.weapons.active).toBe(1);
  });

  it("place la première source dans la main libre du jeu actif", () => {
    const layout = setWeapon(normalize(), 0, 0, "Item.sword");
    const plan = planQuickLight(layout, 2, options);
    expect(plan.layout.weapons.active).toBe(0);
    expect(plan.layout.weapons.sets[0]).toEqual(["Item.sword", torch.ref]);
  });

  it("garde l'arme à deux mains et choisit un autre jeu libre", () => {
    const layout = setWeapon(normalize(), 0, 0, "Item.greatsword");
    const plan = planQuickLight(layout, 2, options);
    expect(plan.layout.weapons.active).toBe(1);
    expect(plan.layout.weapons.sets[0][0]).toBe("Item.greatsword");
    expect(plan.layout.weapons.sets[1][0]).toBe(torch.ref);
  });

  it("ne fait aucun échange pour éteindre une lanterne déjà allumée", () => {
    const layout = setWeapon(normalize(), 1, 0, lantern.ref);
    const lit = { ...lantern, state: { lit: true } };
    const plan = planQuickLight(layout, 2, { ...options, fromRef: ref => ref === lit.ref ? lit : null });
    expect(plan.source).toBe(lit);
    expect(plan.layout).toBe(layout);
  });

  it("affiche l'extinction pour une source allumée depuis l'inventaire", () => {
    const layout = setWeapon(normalize(), 0, 0, lantern.ref);
    const lit = { ...torch, state: { lit: true } };
    const plan = planQuickLight(layout, 2, { ...options, firstLit: () => lit });
    expect(plan.source).toBe(lit);
    expect(plan.layout).toBe(layout);
  });

  it("masque la commande quand aucune source utilisable ne reste", () => {
    expect(planQuickLight(normalize(), 2, { ...options, firstInventory: () => null })).toBeNull();
  });

  it("échange les sources entre les jeux sans toucher à l'autre main", () => {
    let layout = setWeapon(normalize(), 0, 0, "Item.sword");
    layout = setWeapon(layout, 0, 1, lantern.ref);
    layout = setWeapon(layout, 1, 0, torch.ref);
    const next = adoptLitLight(layout, torch.ref, ["lantern"], options.twoHanded);
    expect(next.weapons.active).toBe(0);
    expect(next.weapons.sets[0]).toEqual(["Item.sword", torch.ref]);
    expect(next.weapons.sets[1][0]).toBe(lantern.ref);
  });
});
