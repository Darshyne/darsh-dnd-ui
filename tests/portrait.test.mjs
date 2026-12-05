import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Portrait, flashTiming, VERDICT_WAIT } from "../module/scripts/apps/portrait.mjs";

/**
 * Un portrait gardé par sa zone mais sorti de la page (Groupe replié, Barre repliée) doit rester suivi : remis dans la page, il
 * suit de nouveau les PV de son acteur. Faux DOM minimal — juste ce que Portrait touche.
 */
function fakeElement() {
  const classes = new Set();
  const parts = new Map();
  const attrs = new Map();
  return {
    isConnected: false, hidden: false, dataset: {}, innerHTML: "", textContent: "", offsetWidth: 0,
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: c => classes.has(c)
    },
    style: { setProperty() {} },
    querySelector(selector) {
      if ( !parts.has(selector) ) parts.set(selector, fakeElement());
      return parts.get(selector);
    },
    querySelectorAll: () => [],
    addEventListener() {},
    append() {},
    remove() { this.isConnected = false; },
    getAttribute: k => attrs.get(k) ?? null,
    removeAttribute: k => attrs.delete(k)
  };
}

const actorWith = (id, value) => ({
  id, name: id, type: "npc", img: `${id}.webp`, statuses: new Set(),
  system: { attributes: { hp: { value, max: 30, temp: 0 } } }
});

const characterWithDeathSaves = ({ isOwner = false } = {}) => ({
  id: "hero", name: "hero", type: "character", img: "hero.webp", isOwner, statuses: new Set(),
  testUserPermission: () => false,
  system: { attributes: { hp: { value: 0, max: 30, temp: 0 }, death: { success: 2, failure: 1 } } }
});

describe("Portrait : suivi des portraits vivants", () => {
  const made = [];
  const portraitOf = actor => {
    const p = new Portrait({ actor, policy: "exact" });
    made.push(p);
    return p;
  };

  beforeEach(() => {
    globalThis.document = { createElement: fakeElement };
    globalThis.CONST = { DEFAULT_TOKEN: "icons/svg/mystery-man.svg", VIDEO_FILE_EXTENSIONS: { webm: "video/webm" } };
    globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "dead" } };
    globalThis.canvas = { scene: null, tokens: { controlled: [] } };
    globalThis.game = {
      user: { isGM: true },
      settings: { get: () => "actor" },
      modules: { get: () => undefined },
      i18n: { localize: k => k, format: k => k }
    };
  });
  afterEach(() => {
    for ( const p of made.splice(0) ) p.destroy();
    for ( const k of ["document", "CONST", "CONFIG", "canvas", "game"] ) delete globalThis[k];
  });

  it("dans la page : suit les PV de son acteur", () => {
    const hero = actorWith("hero", 30);
    const portrait = portraitOf(hero);
    portrait.element.isConnected = true;
    hero.system.attributes.hp.value = 25;
    Portrait.refreshFor(hero);
    expect(portrait.health.value).toBe(25);
  });

  it("sorti de la page pendant qu'un autre acteur change, puis remis : suit toujours les PV", () => {
    const hero = actorWith("hero", 30);
    const other = actorWith("other", 30);
    const portrait = portraitOf(hero);
    portrait.element.isConnected = true;

    portrait.element.isConnected = false;      // le Groupe se replie : il garde le portrait, sans le poser
    Portrait.refreshFor(other);                // n'importe quel updateActor pendant ce temps
    portrait.element.isConnected = true;       // le Groupe se déplie et réutilise le même portrait
    portrait.refresh();

    hero.system.attributes.hp.value = 10;
    Portrait.refreshFor(hero);
    expect(portrait.health.value).toBe(10);
  });

  it("hors de la page : pas rafraîchi (le flash se rejouerait à son retour)", () => {
    const hero = actorWith("hero", 30);
    const portrait = portraitOf(hero);
    hero.system.attributes.hp.value = 10;
    Portrait.refreshFor(hero);
    expect(portrait.health.value).toBe(30);
  });

  it("détruit : n'est plus rafraîchi", () => {
    const hero = actorWith("hero", 30);
    const portrait = portraitOf(hero);
    portrait.element.isConnected = true;
    portrait.destroy();
    portrait.element.isConnected = true;
    hero.system.attributes.hp.value = 10;
    Portrait.refreshFor(hero);
    expect(portrait.health.value).toBe(30);
  });

  it("hides death saves from non-owners when asked", () => {
    game.user.isGM = false;
    const portrait = new Portrait({ actor: characterWithDeathSaves(), showDeathSavesToEveryone: false });
    made.push(portrait);
    expect(portrait.element.querySelector(".ddu-portrait__death").hidden).toBe(true);
  });

  it("keeps death saves visible to the owner in private mode", () => {
    game.user.isGM = false;
    const portrait = new Portrait({ actor: characterWithDeathSaves({ isOwner: true }), showDeathSavesToEveryone: false });
    made.push(portrait);
    expect(portrait.element.querySelector(".ddu-portrait__death").hidden).toBe(false);
  });

  it("keeps death saves visible to the GM in private mode", () => {
    const portrait = new Portrait({ actor: characterWithDeathSaves(), showDeathSavesToEveryone: false });
    made.push(portrait);
    expect(portrait.element.querySelector(".ddu-portrait__death").hidden).toBe(false);
  });

  it("shows death saves to everyone when asked", () => {
    game.user.isGM = false;
    const portrait = new Portrait({ actor: characterWithDeathSaves(), showDeathSavesToEveryone: true });
    made.push(portrait);
    expect(portrait.element.querySelector(".ddu-portrait__death").hidden).toBe(false);
  });
});

describe("Portrait: the flash waits for the engine's verdict (GM's silent changes)", () => {
  const made = [];
  let verdicts;
  const portraitOf = actor => {
    const p = new Portrait({ actor, shape: "card", showSide: false });
    p.element.isConnected = true;
    made.push(p);
    return p;
  };
  const flashed = p => p.element.classList.contains("ddu-flash--damage") || p.element.classList.contains("ddu-flash--heal");
  const npc = (id, value) => ({ ...actorWith(id, value), uuid: `Actor.${id}`, testUserPermission: () => false });

  beforeEach(() => {
    verdicts = true;
    globalThis.document = { createElement: fakeElement };
    globalThis.CONST = { DEFAULT_TOKEN: "icons/svg/mystery-man.svg", VIDEO_FILE_EXTENSIONS: { webm: "video/webm" } };
    globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "dead" } };
    globalThis.canvas = { scene: null, tokens: { controlled: [] } };
    globalThis.game = {
      user: { isGM: false },
      settings: { get: key => (key === "enemyHealth" ? "none" : "actor") },
      modules: { get: id => (id === "dnd5e-combat" && verdicts ? { active: true, api: { floats: { hpChangeSilent: () => false } } } : undefined) },
      i18n: { localize: k => k, format: k => k }
    };
  });
  afterEach(() => {
    for ( const p of made.splice(0) ) p.destroy();
    for ( const k of ["document", "CONST", "CONFIG", "canvas", "game"] ) delete globalThis[k];
  });

  it("flashTiming: the sheet's viewers, or an engine without verdicts, flash at once", () => {
    expect(flashTiming({ seesSheet: true, verdicts: true })).toBe("now");
    expect(flashTiming({ seesSheet: false, verdicts: false })).toBe("now");
    expect(flashTiming({ seesSheet: false, verdicts: true })).toBe("hold");
    expect(flashTiming()).toBe("now");
  });

  it("a player: the GM's silent change never flashes the NPC's card", () => {
    const goblin = npc("goblin", 30);
    const card = portraitOf(goblin);
    goblin.system.attributes.hp.value = 20;
    Portrait.refreshFor(goblin);
    expect(flashed(card)).toBe(false);
    expect(card.held?.kind).toBe("damage");
    Portrait.verdict(goblin, true);
    expect(flashed(card)).toBe(false);
    expect(card.held).toBe(null);
  });

  it("a player: damage that is not silent flashes once the verdict comes", () => {
    const goblin = npc("goblin", 30);
    const card = portraitOf(goblin);
    goblin.system.attributes.hp.value = 20;
    Portrait.refreshFor(goblin);
    Portrait.verdict(goblin, false);
    expect(card.element.classList.contains("ddu-flash--damage")).toBe(true);
  });

  it("the verdict about another actor leaves the held flash alone", () => {
    const goblin = npc("goblin", 30);
    const card = portraitOf(goblin);
    goblin.system.attributes.hp.value = 20;
    Portrait.refreshFor(goblin);
    Portrait.verdict(npc("orc", 30), false);
    expect(flashed(card)).toBe(false);
    expect(card.held?.kind).toBe("damage");
  });

  it("a verdict that comes too late plays nothing", () => {
    const goblin = npc("goblin", 30);
    const card = portraitOf(goblin);
    goblin.system.attributes.hp.value = 20;
    Portrait.refreshFor(goblin);
    card.held.at -= VERDICT_WAIT + 1;
    Portrait.verdict(goblin, false);
    expect(flashed(card)).toBe(false);
  });

  it("the GM's client flashes at once, silent or not", () => {
    game.user.isGM = true;
    const goblin = npc("goblin", 30);
    const card = portraitOf(goblin);
    goblin.system.attributes.hp.value = 20;
    Portrait.refreshFor(goblin);
    expect(card.element.classList.contains("ddu-flash--damage")).toBe(true);
    expect(card.held).toBe(null);
  });

  it("an engine without verdicts: the player's card flashes at once, as before", () => {
    verdicts = false;
    const goblin = npc("goblin", 30);
    const card = portraitOf(goblin);
    goblin.system.attributes.hp.value = 20;
    Portrait.refreshFor(goblin);
    expect(card.element.classList.contains("ddu-flash--damage")).toBe(true);
  });
});
