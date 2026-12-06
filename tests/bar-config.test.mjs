import { describe, it, expect } from "vitest";
import {
  defaultBarConfig, normalizeBarConfig, visibleTabs, zoneEntries, orderedRefs, groupedRefs, spellPreset, limitedRefs
} from "../module/scripts/core/bar-config.mjs";

const entries = [
  { ref: "Item.cure", name: "Cure Wounds", category: "spells", level: 1, cost: "action" },
  { ref: "Item.fire", name: "Fire Bolt", category: "spells", level: 0, cost: "action" },
  { ref: "Item.bless", name: "Bless", category: "spells", level: 1, cost: "action" },
  { ref: "Item.feat", name: "Channel Divinity", category: "features", level: null, cost: "bonus" },
  { ref: "Item.potion", name: "Potion", category: "items", level: null, cost: null }
];

describe("configuration des onglets et zones de la Barre", () => {
  it("trie la Classe mais préserve l'ordre historique de Commun et Personnalisé", () => {
    const config = normalizeBarConfig();
    expect(config).toEqual(defaultBarConfig());
    expect(config.tabs.find(tab => tab.id === "class").zones[0]).toMatchObject({
      mode: "auto", sort: true, group: "class", cellKey: "tab_class", costs: ["action", "bonus", "reaction"]
    });
    expect(config.tabs.find(tab => tab.id === "custom").zones[0]).toMatchObject({
      mode: "manual", sort: false, cellKey: "custom"
    });
    const commonEntries = [
      { ref: "Item.dodge", name: "Dodge", category: "common" },
      { ref: "Item.dash", name: "Dash", category: "common" },
      { ref: "Item.attack", name: "Attack", category: "weapons" }
    ];
    const original = commonEntries.map(entry => entry.ref);
    for ( const id of ["default", "common"] ) {
      const zone = config.tabs.find(tab => tab.id === id).zones.find(zone => zone.id === "common");
      expect(zone.sort).toBe(false);
      expect(orderedRefs(original, commonEntries, zone.sort)).toEqual(original);
    }
    const saved = defaultBarConfig();
    saved.tabs.find(tab => tab.id === "common").zones[0].sort = true;
    expect(normalizeBarConfig(saved).tabs.find(tab => tab.id === "common").zones[0].sort).toBe(true);
  });

  it("préserve noms, ordre, désactivation et zones configurables", () => {
    const config = normalizeBarConfig({ tabs: [
      { id: "spells", label: "Magie", zones: [{ id: "level", cellKey: "zone_spells_level", mode: "auto",
        categories: ["spells"], levels: [0, 1], costs: [], sort: false, group: "level" }] },
      { id: "class", enabled: false, label: "Classe renommée" }
    ] });
    expect(config.tabs.map(tab => tab.id)).toEqual(["spells", "class", "default", "common", "items", "passives", "custom"]);
    expect(config.tabs[0]).toMatchObject({ label: "Magie", enabled: true });
    expect(config.tabs[1]).toMatchObject({ label: "Classe renommée", enabled: false });
    expect(visibleTabs(config).some(tab => tab.id === "class")).toBe(false);
  });

  it("limite les objets affichés : 4 pour Objets de la vue par défaut, sans limite pour une configuration déjà enregistrée", () => {
    const items = config => config.tabs.find(tab => tab.id === "default").zones.find(zone => zone.id === "items");
    expect(items(defaultBarConfig()).limit).toBe(4);
    expect(items(normalizeBarConfig()).limit).toBe(4);
    const old = defaultBarConfig();
    delete items(old).limit;
    expect(items(normalizeBarConfig(old)).limit).toBe(null);
    const cleared = defaultBarConfig();
    items(cleared).limit = null;
    expect(items(normalizeBarConfig(cleared)).limit).toBe(null);
    expect(limitedRefs(["a", "b", "c", "d", "e"], { limit: 4 })).toEqual(["a", "b", "c", "d"]);
    expect(limitedRefs(["a", "b"], { limit: null })).toEqual(["a", "b"]);
  });

  it("réactive un onglet si une configuration invalide les a tous désactivés et borne la largeur", () => {
    const config = normalizeBarConfig({ tabs: defaultBarConfig().tabs.map(tab => ({
      ...tab, enabled: false, zones: tab.zones.map(zone => ({ ...zone, columns: 99 }))
    })) });
    expect(visibleTabs(config)).toHaveLength(1);
    expect(config.tabs[0].enabled).toBe(true);
    expect(config.tabs[0].zones[0].columns).toBe(24);
  });

  it("respecte la suppression d'une zone prédéfinie", () => {
    const defaults = defaultBarConfig();
    const config = normalizeBarConfig({ tabs: defaults.tabs.map(tab => tab.id === "default"
      ? { ...tab, zones: tab.zones.filter(zone => zone.id !== "common") } : tab) });
    expect(config.tabs.find(tab => tab.id === "default").zones.map(zone => zone.id)).toEqual(["class", "items"]);
  });

  it("filtre en OU par catégorie, par niveau exact pour les sorts, et par coût optionnel", () => {
    const zone = { mode: "auto", categories: ["spells", "items"], levels: [0, 1], costs: ["bonus"] };
    expect(zoneEntries(entries, zone)).toEqual([]);
    expect(zoneEntries(entries, { ...zone, costs: [] }).map(entry => entry.ref)).toEqual([
      "Item.cure", "Item.fire", "Item.bless", "Item.potion"
    ]);
    expect(zoneEntries(entries, { ...zone, categories: ["spells"], levels: [1], costs: ["action"] })
      .map(entry => entry.ref)).toEqual(["Item.cure", "Item.bless"]);
    // Tous les coûts cochés : aucun filtre (la potion, sans coût, reste).
    expect(zoneEntries(entries, { ...zone, costs: ["action", "bonus", "reaction"] }).map(entry => entry.ref))
      .toContain("Item.potion");
  });

  it("trie les groupes non-magiques par nom, puis les sorts par niveau et nom localisé", () => {
    expect(orderedRefs(entries.map(entry => entry.ref), entries, true)).toEqual([
      "Item.feat", "Item.potion", "Item.fire", "Item.bless", "Item.cure"
    ]);
    expect(orderedRefs(["Item.cure", "Item.fire", "Item.bless"], entries, false))
      .toEqual(["Item.cure", "Item.fire", "Item.bless"]);
  });

  it("sépare les aptitudes des sorts et regroupe les sorts par niveau", () => {
    expect(groupedRefs(["Item.feat", "Item.bless", "Item.fire"], entries, "class")).toEqual([
      { id: "features", refs: ["Item.feat"] },
      { id: "spells", refs: ["Item.bless", "Item.fire"] }
    ]);
    expect(groupedRefs(["Item.bless", "Item.fire"], entries, "level")).toEqual([
      { id: "level-1", refs: ["Item.bless"] },
      { id: "level-0", refs: ["Item.fire"] }
    ]);
  });

  it("offre un modèle Sorts optionnel avec les niveaux 1 à 9 et tri", () => {
    expect(spellPreset()).toMatchObject({
      id: "spells", label: "BarConfig.SpellsPreset",
      zones: [{ mode: "auto", categories: ["spells"], levels: [1, 2, 3, 4, 5, 6, 7, 8, 9], sort: true, group: "level" }]
    });
  });
});
