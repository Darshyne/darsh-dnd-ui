import { describe, it, expect } from "vitest";
import { castActivity } from "../module/scripts/core/cells.mjs";
import { castActivityOf } from "../module/scripts/adapter/items.mjs";

/**
 * Issue #11: a spell with several activities cast from the Bar with a slot already chosen. The activity that casts the spell has
 * a casting time; a follow-up the spell triggers afterwards (extra damage on each attack that hits) has none.
 * When the data leaves that follow-up "spends a slot" (dnd5e's default value), the Bar took it for
 * the casting: damage right away, and no curse applied.
 */

/** An activity as dnd5e prepares it on a spell using slots: `slot` = its "spends a slot" checkbox. */
const activity = (id, type, { time="", slot=true }={}) => ({ id, type, requiresSpellSlot: true, activation: { type: time },
  consumption: { spellSlot: slot } });
/** A spell: its activities in the order dnd5e stores them (`contents`). */
const spell = (...acts) => ({ type: "spell", system: { level: 1, activities: { contents: acts, size: acts.length } } });

describe("issue #11 : l'activité qui lance le sort, emplacement choisi", () => {
  it("donnée officielle : la suite ne dépense pas d'emplacement — l'incantation", () => {
    const item = spell(activity("lancer", "utility", { time: "bonus" }), activity("suite", "damage", { slot: false }),
      activity("deplacer", "utility", { time: "bonus", slot: false }));
    expect(castActivityOf(item)?.id).toBe("lancer");
  });

  it("la suite, rangée avant et laissée à « dépense un emplacement » : l'incantation quand même", () => {
    const item = spell(activity("suite", "damage"), activity("lancer", "utility", { time: "bonus" }),
      activity("deplacer", "utility", { time: "bonus", slot: false }));
    expect(castActivityOf(item)?.id).toBe("lancer");
  });

  it("deux façons de lancer (mur ou anneau) : la première, comme avant", () => {
    const item = spell(activity("mur", "save", { time: "action" }), activity("anneau", "save", { time: "action" }));
    expect(castActivityOf(item)?.id).toBe("mur");
  });

  it("aucune activité à temps d'incantation ne dépense l'emplacement : la première qui le dépense, comme avant", () => {
    const item = spell(activity("gratuite", "utility", { time: "action", slot: false }), activity("seule", "save"));
    expect(castActivityOf(item)?.id).toBe("seule");
  });

  it("rien ne dépense d'emplacement, ou pas d'activité : null (dnd5e pose sa question)", () => {
    expect(castActivityOf(spell(activity("a", "utility", { time: "action", slot: false })))).toBeNull();
    expect(castActivityOf(spell())).toBeNull();
    expect(castActivityOf(null)).toBeNull();
  });

  it("hors d'un lanceur à emplacements (`requiresSpellSlot` faux) : null", () => {
    const item = spell({ ...activity("lancer", "utility", { time: "bonus" }), requiresSpellSlot: false });
    expect(castActivityOf(item)).toBeNull();
  });
});

describe("castActivity (règle pure)", () => {
  it("la première qui dépense l'emplacement et a un temps d'incantation, sinon la première qui le dépense", () => {
    expect(castActivity([{ id: "a", slot: true, timed: false }, { id: "b", slot: true, timed: true }])).toBe("b");
    expect(castActivity([{ id: "a", slot: false, timed: true }, { id: "b", slot: true, timed: false }])).toBe("b");
    expect(castActivity([{ id: "a", slot: false, timed: true }])).toBeNull();
    expect(castActivity()).toBeNull();
  });
});
