import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { DEFAULT_ICON_SET, ICON_SETS, cleanIconSet, iconSetInForce } from "../module/scripts/core/icon-sets.mjs";
import { PACK_ACTIONS, cleanPath } from "../module/scripts/core/icon-pack.mjs";

const file = path => new URL(`../module/${path.replace("modules/darsh-dnd-ui/", "")}`, import.meta.url);

describe("the built-in icon sets", () => {
  it("the Core's set changes nothing", () => expect(ICON_SETS.core).toEqual({}));
  it("the quill set has an image for each basic action, accepted by the pack's rules, and its file is there", () => {
    expect(Object.keys(ICON_SETS.pen)).toEqual([...PACK_ACTIONS]);
    for ( const path of Object.values(ICON_SETS.pen) ) {
      expect(cleanPath(path)).toBe(path);
      expect(existsSync(file(path)), path).toBe(true);
    }
  });
});

describe("the set in force", () => {
  it("nothing chosen: the Core's icons, an update changes nothing", () => {
    expect(DEFAULT_ICON_SET).toBe("core");
    expect(iconSetInForce("", "")).toBe("core");
    expect(iconSetInForce(undefined, undefined)).toBe("core");
  });
  it("this browser's choice, else the table's", () => {
    expect(iconSetInForce("", "pen")).toBe("pen");
    expect(iconSetInForce("core", "pen")).toBe("core");
    expect(iconSetInForce("pen", "core")).toBe("pen");
  });
  it("an unknown value counts as not chosen", () => {
    for ( const id of ["gold", "toString", "__proto__", 3, null, {}] ) expect(cleanIconSet(id)).toBe("");
    expect(iconSetInForce("gone", "pen")).toBe("pen");
  });
});
