import { describe, it, expect } from "vitest";
import { autoEntries, cellView, flaggedCost, inactiveRefs, tabOf, tabRefs } from "../module/scripts/adapter/items.mjs";

function item(id, flags, type="feat") {
  return {
    id, type, sort: 0, name: id, img: "",
    system: { activities: { size: 0, contents: [] } },
    getFlag: (scope, key) => flags[scope]?.[key] ?? null
  };
}

describe("DAS UI bar flags", () => {
  it("hides flagged items from tabs, auto entries, passive refs, and cells", () => {
    const hidden = item("intention", { "darsh-dnd-ui": { hideInBar: true } });
    const actor = { items: Object.assign([hidden], { get: id => id === hidden.id ? hidden : null }) };

    expect(tabOf(hidden)).toBeNull();
    expect(autoEntries(actor)).toEqual([]);
    expect(inactiveRefs(actor)).toEqual(new Set());
    expect(cellView(actor, "Item.intention", {})).toBeNull();
  });

  it("allows an external item to request the common tab", () => {
    const action = item("retarder", { "darsh-dnd-ui": { barTab: "common" } });
    const actor = { items: [action] };

    expect(tabOf(action)).toBe("common");
    expect(autoEntries(actor)).toEqual([{ ref: "Item.retarder", container: "common" }]);
  });

  it("keeps the original module order for common actions instead of alphabetizing them", () => {
    const flags = { "darsh-dnd-ui": { barTab: "common" } };
    const dash = { ...item("dash", flags), name: "Dash", sort: 30 };
    const dodge = { ...item("dodge", flags), name: "Dodge", sort: 10 };
    const attack = { ...item("attack", flags), name: "Attack", sort: 20 };
    const items = [dash, dodge, attack];
    items.get = id => items.find(entry => entry.id === id);
    const actor = { items };
    const expected = ["Item.dodge", "Item.attack", "Item.dash"];
    expect(autoEntries(actor).map(entry => entry.ref)).toEqual(expected);
    expect(tabRefs(actor, "common")).toEqual(expected);
  });

  it("lets an external item set the cost the bar shows and filters", () => {
    expect(flaggedCost(item("retarder", { "darsh-dnd-ui": { barCost: "reaction" } }))).toBe("reaction");
    expect(flaggedCost(item("odd", { "darsh-dnd-ui": { barCost: "minute" } }))).toBeNull();
    expect(flaggedCost(item("plain", {}))).toBeNull();
  });
});
