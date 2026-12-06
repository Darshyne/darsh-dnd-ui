import { describe, it, expect } from "vitest";
import {
  emptyLayout, normalize, capacity, place, remove, move, populate, cleanup, resize, setRows, scrollColumns, zoneCellCount, groupCellCounts,
  setWeapon, seedWeapons, totalColumns, formKey, populateTab, columnsOf, isMove, withdrawRefs, releaseRefs, setZoneOrder, VERSION
} from "../module/scripts/core/layout.mjs";

describe("objets masqués de la Barre", () => {
  it("libèrent leur case pleine pour la nouveauté suivante, et reviennent si démasqués", () => {
    let layout = normalize({ v: VERSION, widths: { common: 2, class: 1, items: 1 },
      cells: { common: ["Item.i", "Item.a"], tab_common: ["Item.i"], custom: ["Item.i"] },
      known: ["Item.i", "Item.a"], tabKnown: { tab_common: ["Item.i"] } });
    const r = releaseRefs(layout, new Set(["Item.i"]));
    expect(r.changed).toBe(true);
    layout = r.layout;
    expect(layout.cells.common[0]).toBeNull();
    expect(layout.cells.common[1]).toBe("Item.a");
    expect(layout.cells.tab_common[0]).toBeNull();
    expect(layout.cells.custom[0]).toBe("Item.i");
    expect(layout.known).toEqual(["Item.a"]);
    expect(layout.tabKnown.tab_common).toEqual([]);
    expect(populate(layout, [{ ref: "Item.f", container: "common" }]).layout.cells.common[0]).toBe("Item.f");
    expect(releaseRefs(layout, new Set(["Item.i"])).changed).toBe(false);
  });
});

describe("version 2 : passifs retirés", () => {
  it("retire des conteneurs automatiques, garde Personnalisé et Passifs, reste connu", () => {
    let layout = normalize({ v: 1, cells: { class: ["Item.p", "Item.a"], custom: ["Item.p"],
      tab_class: ["Item.p.Activity.x"], tab_passives: ["Item.p"] }, known: ["Item.p", "Item.a"] });
    expect(layout.v).toBe(1);
    layout = withdrawRefs(layout, new Set(["Item.p", "Item.p.Activity.x"]));
    expect(layout.v).toBe(VERSION);
    expect(layout.cells.class).toEqual([null, "Item.a"]);
    expect(layout.cells.tab_class).toEqual([null]);
    expect(layout.cells.custom).toEqual(["Item.p"]);
    expect(layout.cells.tab_passives).toEqual(["Item.p"]);
    expect(populate(layout, [{ ref: "Item.p", container: "class" }]).changed).toBe(false);
  });
  it("une disposition neuve est déjà à jour", () => {
    expect(normalize(null).v).toBe(VERSION);
  });
});

describe("onglets conteneurs", () => {
  it("mémorise l'ordre manuel d'une zone automatique sans doublons", () => {
    const layout = setZoneOrder(emptyLayout(), "zone_spells", ["Item.b", "Item.a", "Item.b"]);
    expect(layout.zoneOrder.zone_spells).toEqual(["Item.b", "Item.a"]);
    expect(setZoneOrder(layout, "zone_spells", ["Item.b", "Item.a"])).toBe(layout);
    expect(setZoneOrder(layout, "unsafe.key", ["Item.c"])).toBe(layout);
    expect(cleanup(layout, new Set(["Item.a"])).layout.zoneOrder.zone_spells).toEqual(["Item.a"]);
  });
  it("remplis au départ, dans l'ordre, et prolongés au besoin", () => {
    const { layout, changed } = populateTab(emptyLayout(), "class", ["Item.a", "Item.b", "Item.c"]);
    expect(changed).toBe(true);
    expect(layout.cells.tab_class).toEqual(["Item.a", "Item.b", "Item.c"]);
    expect(layout.tabKnown.tab_class).toEqual(["Item.a", "Item.b", "Item.c"]);
  });
  it("réorganisés par le joueur, les nouveautés comblent les trous sans rien déplacer", () => {
    let { layout } = populateTab(emptyLayout(), "class", ["Item.a", "Item.b", "Item.c"]);
    layout = move(layout, { container: "tab_class", index: 0 }, { container: "tab_class", index: 5 });
    layout = populateTab(layout, "class", ["Item.a", "Item.b", "Item.c", "Item.d"]).layout;
    expect(layout.cells.tab_class).toEqual(["Item.d", "Item.b", "Item.c", null, null, "Item.a"]);
  });
  it("retiré à la main, ne revient pas", () => {
    let { layout } = populateTab(emptyLayout(), "items", ["Item.p"]);
    layout = remove(layout, "tab_items", 0);
    expect(populateTab(layout, "items", ["Item.p"]).changed).toBe(false);
  });
  it("nettoyés comme le reste", () => {
    const { layout } = populateTab(emptyLayout(), "passives", ["Item.x", "Item.y"]);
    const c = cleanup(layout, new Set(["Item.y"]));
    expect(c.layout.cells.tab_passives).toEqual([null, "Item.y"]);
    expect(c.layout.tabKnown.tab_passives).toEqual(["Item.y"]);
  });
  it("toute la largeur ; déplacement dans la vue par défaut, copie depuis un onglet", () => {
    expect(columnsOf(emptyLayout(), "tab_class")).toBe(14);
    expect(isMove("common", "class")).toBe(true);
    expect(isMove("tab_class", "tab_class")).toBe(true);
    expect(isMove("tab_class", "custom")).toBe(false);
    expect(isMove("tab_class", "common")).toBe(false);
  });
  it("aucune clé pointée (Foundry les développerait à l'écriture)", () => {
    expect(Object.keys(emptyLayout().cells).some(k => k.includes("."))).toBe(false);
  });
});

describe("formKey", () => {
  const druid = ["d1", "d2", "d3"];
  it("même forme, même clé, quel que soit l'ordre", () => {
    expect(formKey(["d1", "w1", "w2"], druid)).toBe(formKey(["w2", "d2", "w1"], druid));
  });
  it("formes différentes, clés différentes", () => {
    expect(formKey(["d1", "w1", "w2"], druid)).not.toBe(formKey(["d1", "b1"], druid));
  });
  it("sans objet propre à la forme : pas de clé", () => {
    expect(formKey(["d1", "d2"], druid)).toBe(null);
  });
  it("clé utilisable comme segment de flag (pas de point)", () => {
    expect(formKey(["x.y", "z"], [])).toMatch(/^f[0-9a-z]+$/);
  });
});

describe("normalize", () => {
  it("rend une disposition complète à partir de rien", () => {
    const l = normalize(undefined);
    expect(l.rows).toBe(2);
    expect(l.widths).toEqual({ common: 7, class: 5, items: 2 });
    expect(l.weapons.sets).toEqual([[null, null], [null, null]]);
  });
  it("borne les rangées et garde ce qui est connu", () => {
    const l = normalize({ rows: 9, widths: { common: 3 }, cells: { common: ["Item.a"] } });
    expect(l.rows).toBe(4);
    expect(l.widths.common).toBe(3);
    expect(l.widths.class).toBe(5);
    expect(l.cells.common).toEqual(["Item.a"]);
    expect(l.cells.custom).toEqual([]);
  });
});

describe("capacité", () => {
  it("colonnes × rangées ; Personnalisé prend toute la largeur", () => {
    const l = emptyLayout();
    expect(capacity(l, "common")).toBe(14);
    expect(totalColumns(l)).toBe(14);
    expect(capacity(l, "custom")).toBe(28);
  });
});

describe("placer, retirer, déplacer", () => {
  it("place loin sans trou manquant", () => {
    const l = place(emptyLayout(), "class", 3, "Item.x");
    expect(l.cells.class).toEqual([null, null, null, "Item.x"]);
  });
  it("retire", () => {
    const l = remove(place(emptyLayout(), "items", 0, "Item.p"), "items", 0);
    expect(l.cells.items[0]).toBe(null);
  });
  it("déplace vers une case vide, échange avec une case pleine", () => {
    let l = place(place(emptyLayout(), "common", 0, "Item.a"), "class", 1, "Item.b");
    l = move(l, { container: "common", index: 0 }, { container: "class", index: 1 });
    expect(l.cells.common[0]).toBe("Item.b");
    expect(l.cells.class[1]).toBe("Item.a");
    l = move(l, { container: "class", index: 1 }, { container: "items", index: 2 });
    expect(l.cells.class[1]).toBe(null);
    expect(l.cells.items[2]).toBe("Item.a");
  });
  it("ne modifie jamais l'original", () => {
    const l = emptyLayout();
    place(l, "common", 0, "Item.a");
    expect(l.cells.common).toEqual([]);
  });
});

describe("populate", () => {
  const entries = [
    { ref: "Item.sword", container: "common" },
    { ref: "Item.bless", container: "class" },
    { ref: "Item.potion", container: "items" }
  ];
  it("remplit les premières places libres et retient", () => {
    const { layout, changed } = populate(emptyLayout(), entries);
    expect(changed).toBe(true);
    expect(layout.cells.common[0]).toBe("Item.sword");
    expect(layout.cells.class[0]).toBe("Item.bless");
    expect(layout.known).toEqual(["Item.sword", "Item.bless", "Item.potion"]);
  });
  it("ne déplace pas ce que le joueur a posé", () => {
    const start = place(emptyLayout(), "class", 0, "Item.custom");
    const { layout } = populate(start, entries);
    expect(layout.cells.class).toEqual(["Item.custom", "Item.bless"]);
  });
  it("une entrée retirée à la main ne revient pas", () => {
    let { layout } = populate(emptyLayout(), entries);
    layout = remove(layout, "class", 0);
    const again = populate(layout, entries);
    expect(again.changed).toBe(false);
    expect(again.layout.cells.class[0]).toBe(null);
  });
  it("conteneur plein : l'entrée attend", () => {
    let l = setRows(emptyLayout(), 2);
    l = resize(l, "items", "class", -1);         // items : 1 colonne
    l = place(l, "items", 0, "Item.full");
    l = place(l, "items", 1, "Item.full2");
    const { layout, changed } = populate(l, [{ ref: "Item.potion", container: "items" }]);
    expect(changed).toBe(false);
    expect(layout.known).not.toContain("Item.potion");
  });
});

describe("cleanup", () => {
  it("oublie les références disparues, garde les macros", () => {
    let l = place(place(emptyLayout(), "common", 0, "Item.gone"), "common", 1, "Macro.m");
    l = setWeapon(l, 0, 0, "Item.gone");
    l.known.push("Item.gone");
    const { layout, changed } = cleanup(l, new Set(["Item.kept"]));
    expect(changed).toBe(true);
    expect(layout.cells.common).toEqual([null, "Macro.m"]);
    expect(layout.known).toEqual([]);
    expect(layout.weapons.sets[0][0]).toBe(null);
  });
});

describe("resize, rangées", () => {
  it("la barre rouge prend à l'un ce qu'elle donne à l'autre", () => {
    const l = resize(emptyLayout(), "common", "class", 2);
    expect(l.widths).toEqual({ common: 9, class: 3, items: 2 });
  });
  it("jamais moins d'une colonne", () => {
    const l = emptyLayout();
    expect(resize(l, "class", "items", 2)).toBe(l);
  });
  it("2 à 4 rangées", () => {
    expect(setRows(emptyLayout(), 1).rows).toBe(2);
    expect(setRows(emptyLayout(), 7).rows).toBe(4);
  });
  it("retirer une rangée garde les cases déjà posées", () => {
    let l = setRows(emptyLayout(), 3);
    l = resize(l, "items", "class", -1);
    for ( let i = 0; i < 3; i++ ) l = place(l, "items", i, `Item.i${i}`);
    l = setRows(l, 2);
    expect(l.rows).toBe(2);
    expect(l.cells.items.filter(Boolean)).toHaveLength(3);
  });
});

describe("zoneCellCount", () => {
  it("fills every visible row, even for an auto zone with few entries", () => {
    expect(zoneCellCount(3, 10, 2)).toBe(20);
    expect(zoneCellCount(3, 10, 3)).toBe(30);
  });
  it("keeps overflow entries and a spare drop cell for manual zones", () => {
    expect(zoneCellCount(25, 10, 2)).toBe(25);
    expect(zoneCellCount(25, 10, 2, { spare: true })).toBe(26);
  });
});

describe("groupCellCounts", () => {
  it("pads the last group so a sparse grouped zone keeps its visible width", () => {
    expect(groupCellCounts([1, 7], 10, 2)).toEqual([1, 18]);
  });
  it("leaves groups that already overflow the visible width untouched", () => {
    expect(groupCellCounts([12, 13], 10, 2)).toEqual([12, 14]);
  });
});

describe("scrollColumns", () => {
  it("les rangées restent fixes : le surplus ajoute des colonnes à faire défiler", () => {
    expect(scrollColumns(4, 3, 2)).toBe(3);
    expect(scrollColumns(9, 3, 2)).toBe(5);
    expect(scrollColumns(0, 0, 2)).toBe(1);
  });
});

describe("armes", () => {
  it("2026-12-01: the same weapon may sit in several sets, in one hand of each", () => {
    let l = setWeapon(emptyLayout(), 0, 0, "Item.axe");
    l = setWeapon(l, 1, 1, "Item.axe");
    expect(l.weapons.sets).toEqual([["Item.axe", null], [null, "Item.axe"]]);
    l = setWeapon(l, 1, 0, "Item.axe");
    expect(l.weapons.sets).toEqual([["Item.axe", null], ["Item.axe", null]]);
  });
  it("premier remplissage : équipées puis une arme à distance", () => {
    const { layout, changed } = seedWeapons(emptyLayout(), [
      { ref: "Item.sword", equipped: true, ranged: false },
      { ref: "Item.shield", equipped: true, ranged: false },
      { ref: "Item.bow", equipped: false, ranged: true }
    ]);
    expect(changed).toBe(true);
    expect(layout.weapons.sets).toEqual([["Item.sword", "Item.shield"], ["Item.bow", null]]);
  });
  it("ne réécrit pas des jeux déjà remplis", () => {
    const l = setWeapon(emptyLayout(), 1, 0, "Item.bow");
    expect(seedWeapons(l, [{ ref: "Item.sword", equipped: true }]).changed).toBe(false);
  });
});

import { restoreLost, activeWeaponRefs, LOST_MAX } from "../module/scripts/core/layout.mjs";

describe("0.19.0 : une arme lâchée reprend sa place quand elle revient", () => {
  const base = () => {
    const l = emptyLayout();
    l.weapons.sets = [["Item.sword", "Item.shield"], ["Item.bow", null]];
    return l;
  };
  it("le nettoyage retient la place d'une arme partie", () => {
    const { layout, changed } = cleanup(base(), new Set(["Item.shield", "Item.bow"]));
    expect(changed).toBe(true);
    expect(layout.weapons.sets[0]).toEqual([null, "Item.shield"]);
    expect(layout.weapons.lost).toEqual([{ ref: "Item.sword", set: 0, hand: 0 }]);
  });
  it("revenue, elle reprend sa place ; l'entrée s'efface", () => {
    const gone = cleanup(base(), new Set(["Item.shield", "Item.bow"])).layout;
    const r = restoreLost(gone, new Set(["Item.sword", "Item.shield", "Item.bow"]));
    expect(r.changed).toBe(true);
    expect(r.layout.weapons.sets[0]).toEqual(["Item.sword", "Item.shield"]);
    expect(r.restored).toEqual([{ ref: "Item.sword", from: "Item.sword", set: 0, hand: 0 }]);
    expect(r.layout.weapons.lost).toEqual([]);
    expect(activeWeaponRefs(r.layout)).toEqual(["Item.sword", "Item.shield"]);
  });
  it("place prise entre-temps : elle n'écrase rien, l'entrée s'efface quand même", () => {
    const gone = cleanup(base(), new Set(["Item.shield", "Item.bow", "Item.axe"])).layout;
    gone.weapons.sets[0][0] = "Item.axe";
    const r = restoreLost(gone, new Set(["Item.sword", "Item.shield", "Item.bow", "Item.axe"]));
    expect(r.layout.weapons.sets[0]).toEqual(["Item.axe", "Item.shield"]);
    expect(r.restored).toEqual([]);
    expect(r.layout.weapons.lost).toEqual([]);
  });
  it("pas encore revenue : rien ne change", () => {
    const gone = cleanup(base(), new Set(["Item.shield", "Item.bow"])).layout;
    expect(restoreLost(gone, new Set(["Item.shield", "Item.bow"])).changed).toBe(false);
  });
  it("une ancienne disposition sans liste se normalise ; la liste est bornée", () => {
    expect(normalize({ weapons: { sets: [[null, null], [null, null]], active: 0 } }).weapons.lost).toEqual([]);
    let l = emptyLayout();
    for ( let i = 0; i < LOST_MAX + 5; i++ ) {
      l.weapons.sets[0][0] = `Item.w${i}`;
      l = cleanup(l, new Set()).layout;
    }
    expect(l.weapons.lost.length).toBe(LOST_MAX);
    expect(l.weapons.lost.at(-1).ref).toBe(`Item.w${LOST_MAX + 4}`);
  });
});

describe("0.19.0 : revenue sous un autre identifiant", () => {
  it("le rapprochement donne la nouvelle référence", () => {
    const l = emptyLayout();
    l.weapons.sets = [["Item.old", null], [null, null]];
    const gone = cleanup(l, new Set(["Item.new"])).layout;
    const r = restoreLost(gone, new Set(["Item.new"]), e => (e.ref === "Item.old" ? "Item.new" : null));
    expect(r.layout.weapons.sets[0]).toEqual(["Item.new", null]);
    expect(r.restored).toEqual([{ ref: "Item.new", from: "Item.old", set: 0, hand: 0 }]);
    expect(r.layout.weapons.lost).toEqual([]);
  });
  it("2026-12-01: an object in two sets comes back to both places", () => {
    const l = emptyLayout();
    l.weapons.sets = [["Item.dagger", null], [null, "Item.dagger"]];
    const gone = cleanup(l, new Set()).layout;
    expect(gone.weapons.lost).toEqual([{ ref: "Item.dagger", set: 0, hand: 0 }, { ref: "Item.dagger", set: 1, hand: 1 }]);
    const r = restoreLost(gone, new Set(["Item.new"]), e => (e.ref === "Item.dagger" ? "Item.new" : null));
    expect(r.layout.weapons.sets).toEqual([["Item.new", null], [null, "Item.new"]]);
    expect(r.restored.length).toBe(2);
    expect(r.layout.weapons.lost).toEqual([]);
  });
  it("deux places perdues ne prennent pas le même objet", () => {
    const l = emptyLayout();
    l.weapons.sets = [["Item.a", "Item.b"], [null, null]];
    const gone = cleanup(l, new Set(["Item.c"])).layout;
    const r = restoreLost(gone, new Set(["Item.c"]), () => "Item.c");
    expect(r.layout.weapons.sets[0]).toEqual(["Item.c", null]);
    expect(r.layout.weapons.lost.map(e => e.ref)).toEqual(["Item.b"]);
  });
});
