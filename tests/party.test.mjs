import { describe, it, expect } from "vitest";
import { orderMembers, mergeOrder, moveMember, effectColumn, companionRows } from "../module/scripts/core/party.mjs";

const m = (id, name) => ({ id, name });
const members = [m("c", "Clerc"), m("a", "Ariane"), m("r", "Roublard"), m("b", "Basile")];
const ids = list => list.map(x => x.id);

describe("orderMembers", () => {
  it("par nom sans ordre enregistré", () => {
    expect(ids(orderMembers(members))).toEqual(["a", "b", "c", "r"]);
  });
  it("ordre enregistré d'abord, les autres ensuite par nom", () => {
    expect(ids(orderMembers(members, ["r", "c"]))).toEqual(["r", "c", "a", "b"]);
  });
  it("le personnage du joueur en tête", () => {
    expect(ids(orderMembers(members, ["r", "c"], "c"))).toEqual(["c", "r", "a", "b"]);
  });
  it("ignore un id enregistré qui n'est plus là", () => {
    expect(ids(orderMembers(members, ["x", "b"]))).toEqual(["b", "a", "c", "r"]);
  });
});

describe("moveMember", () => {
  it("déplace vers le haut et vers le bas", () => {
    expect(moveMember(["a", "b", "c", "d"], "d", 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveMember(["a", "b", "c", "d"], "a", 3)).toEqual(["b", "c", "d", "a"]);
  });
  it("membre inconnu : rien", () => {
    expect(moveMember(["a", "b"], "z", 0)).toEqual(["a", "b"]);
  });
});

describe("effectColumn", () => {
  it("concentration d'abord, reste compté", () => {
    const col = effectColumn([{ id: 1 }, { id: 2 }, { id: 3, concentration: true }, { id: 4 }, { id: 5 }]);
    expect(col.shown.map(e => e.id)).toEqual([3, 1, 2]);
    expect(col.more).toBe(2);
    expect(col.rest.map(e => e.id)).toEqual([4, 5]);
  });
});

describe("issue #25: dnd5e Primary Party", () => {
  const actor = (id, owners = []) => ({ id, type: "character", testUserPermission: u => owners.includes(u.id) });
  const setup = party => {
    const a = actor("a", ["u1"]), b = actor("b", ["u2"]), c = actor("c", ["u1"]);
    globalThis.canvas = { scene: null };
    globalThis.game = {
      users: [{ id: "u1", isGM: false, active: true, character: a }, { id: "u2", isGM: false, active: false, character: null }],
      actors: Object.assign([a, b, c], { party: party?.([a, b, c]) ?? null }),
      settings: { get: () => null }
    };
    return { a, b, c };
  };
  it("its members, in its order", async () => {
    const { partyActors } = await import("../module/scripts/adapter/party.mjs");
    setup(([, b, c]) => ({ system: { members: [{ actor: c }, { actor: b }] } }));
    expect(partyActors({ mode: "primary" }).map(x => x.id)).toEqual(["c", "b"]);
    expect(partyActors({ mode: "primary", connectedOnly: true }).map(x => x.id)).toEqual(["c"]);
  });
  it("without a Primary Party: every owned character", async () => {
    const { partyActors } = await import("../module/scripts/adapter/party.mjs");
    setup(null);
    expect(partyActors({ mode: "primary" }).map(x => x.id).sort()).toEqual(["a", "b", "c"]);
  });
});

describe("mergeOrder (issue #25)", () => {
  it("keeps the GM's order first and appends the rest of the fallback", () => {
    const order = mergeOrder(["b", "a"], ["a", "c", "b"]);
    expect(order).toEqual(["b", "a", "c"]);
    const members = ["a", "b", "c"].map(id => ({ id, name: id }));
    expect(orderMembers(members, order).map(m => m.id)).toEqual(["b", "a", "c"]);
  });
});

describe("companions beside their character (PR #36)", () => {
  const c = id => ({ id }), k = id => ({ id, companion: true });
  it("one row per character, its companions in their order", () => {
    const rows = companionRows([c("a"), k("a1"), c("b"), c("d"), k("d1"), k("d2"), k("d3")]);
    expect(rows.map(r => [r.member.id, ...r.companions.map(x => x.id)])).toEqual([["a", "a1"], ["b"], ["d", "d1", "d2", "d3"]]);
    expect(companionRows([])).toEqual([]);
  });
  it("is a choice of each client, beneath by default", async () => {
    const { registerPartySettings } = await import("../module/scripts/settings.mjs");
    const previousGame = globalThis.game;
    const registered = new Map();
    globalThis.game = { settings: { register: (_id, key, data) => registered.set(key, data) } };
    try {
      registerPartySettings(() => {}, () => {});
      const place = registered.get("partyCompanionsPlace");
      expect(place).toMatchObject({ scope: "client", config: true, default: "beneath" });
      expect(Object.keys(place.choices)).toEqual(["beneath", "beside"]);
    } finally {
      if ( previousGame === undefined ) delete globalThis.game;
      else globalThis.game = previousGame;
    }
  });
});
