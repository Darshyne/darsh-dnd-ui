import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let BarConfig;
let editor;
let listeners;
let content;

const click = (action, data={}) => listeners.click({
  target: { closest: () => ({ dataset: { action, ...data } }) }
});
const change = (part, value, data={}) => listeners.change({
  target: { dataset: { part, ...data }, value, checked: true }
});
const html = async () => (await editor._renderHTML()).innerHTML;

beforeAll(async () => {
  vi.stubGlobal("foundry", {
    applications: { api: { ApplicationV2: class { render() {} } } },
    utils: {
      escapeHTML: value => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"),
      randomID: () => "abcdefghijkl"
    }
  });
  vi.stubGlobal("document", { createElement: () => ({}) });
  vi.stubGlobal("game", { user: { isGM: true }, i18n: { localize: key => key, format: key => key } });
  vi.stubGlobal("ui", { notifications: { error: vi.fn(), warn: vi.fn() } });
  ({ BarConfig } = await import("../module/scripts/apps/bar-config.mjs"));
});

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  editor = new BarConfig({ name: "Caster", items: [], getFlag: () => null });
  listeners = {};
  content = {
    querySelector: () => null,
    addEventListener: (type, handler) => { listeners[type] = handler; }
  };
  editor.element = { querySelector: () => content };
  editor._onRender();
});

describe("éditeur des onglets de la Barre", () => {
  it("crée immédiatement un onglet et permet de le sélectionner et déplacer depuis le volet", async () => {
    const before = editor.draft.tabs.length;
    await click("addTab");
    const created = editor.selectedTab;
    expect(editor.draft.tabs).toHaveLength(before + 1);
    expect(editor.draft.tabs.at(-1).id).toBe(created);
    await click("tabUp", { tab: created });
    expect(editor.draft.tabs.at(-2).id).toBe(created);
    await click("selectTab", { tab: "common" });
    expect(editor.selectedTab).toBe("common");
    const markup = await html();
    const sidebar = markup.slice(markup.indexOf("<nav"), markup.indexOf("</nav>"));
    expect(sidebar).toContain(`data-action="selectTab" data-tab="${created}"`);
    expect(sidebar.lastIndexOf('data-action="addTab"')).toBeGreaterThan(sidebar.lastIndexOf('data-action="spellPreset"'));
  });

  it("masque les filtres manuels et ne montre les niveaux que si les sorts sont cochés", async () => {
    editor.selectedTab = "custom";
    let markup = await html();
    const manualRow = markup.slice(markup.indexOf('ddu-bar-config__zone-options'));
    expect(manualRow.slice(0, manualRow.indexOf("</div>"))).toMatch(/data-part="mode"[\s\S]*data-part="group"[\s\S]*data-part="sort"/);
    expect(markup).not.toContain('data-part="category"');
    expect(markup).not.toContain('data-part="cost"');
    expect(markup).not.toContain('data-part="level"');
    expect(markup).toContain('data-part="group"');
    expect(markup).toContain('data-part="sort"');
    expect(markup).toContain('title="DDU.BarConfig.SortHint"');

    change("mode", "auto", { zone: "custom" });
    markup = await html();
    expect(markup).toContain('data-part="category"');
    expect(markup).toContain('data-part="cost"');
    expect(markup).not.toContain('data-part="level"');
    change("category", "spells", { zone: "custom" });
    expect(await html()).toContain('data-part="level"');
    change("mode", "manual", { zone: "custom" });
    expect(await html()).not.toContain('data-part="category"');
    change("mode", "auto", { zone: "custom" });
    expect(await html()).toContain('data-part="level"');
  });

  it("conserve le repli d'une zone après réordonnancement et changement d'onglet", async () => {
    await click("toggleZone", { tab: "default", zone: "common" });
    let markup = await html();
    const card = markup.slice(markup.indexOf('data-zone-key="default:common"'));
    expect(card.slice(0, card.indexOf("</article>"))).not.toContain('data-part="mode"');
    expect(card.slice(0, card.indexOf("</article>"))).toContain('data-action="removeZone"');
    await click("zoneDown", { tab: "default", zone: "common" });
    expect(editor.draft.tabs[0].zones[1].id).toBe("common");
    await click("selectTab", { tab: "common" });
    expect(await html()).not.toContain("is-collapsed");
    await click("selectTab", { tab: "default" });
    expect(await html()).toContain('ddu-bar-config__zone is-collapsed" data-zone-card="common" data-zone-key="default:common"');
    await click("toggleZone", { tab: "default", zone: "common" });
    expect(await html()).not.toContain("is-collapsed");
  });

  it("attache les événements au contenu remplacé plutôt qu'à la fenêtre persistante", () => {
    const addToWindow = vi.fn();
    editor.element.addEventListener = addToWindow;
    const oldClick = listeners.click;
    editor._onRender();
    expect(addToWindow).not.toHaveBeenCalled();
    expect(listeners.click).not.toBe(oldClick);
  });
});
