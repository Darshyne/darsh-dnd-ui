import { describe, it, expect } from "vitest";
import { autoEntries, cellView, inactiveRefs, tabOf } from "../module/scripts/adapter/items.mjs";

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
});
