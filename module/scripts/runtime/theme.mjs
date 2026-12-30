/**
 * Colour themes (SPEC §45): settings, the « Interface colours » button in the module settings (open to all: everyone picks
 * their theme; the GM also picks the table's), applied on load, on each change, and when Foundry's light / dark scheme changes.
 */
import { MODULE_ID, log, setting } from "../shared.mjs";
import { applyTheme, migrateThemeToSuite } from "../adapter/theme.mjs";
import { SUITE_THEME_HOOK } from "../adapter/engine.mjs";
import { boardCursorKinds } from "../adapter/cursors.mjs";
import { loadPackIcons } from "../adapter/items.mjs";
import { cursorPlan } from "../core/icon-pack.mjs";
import { packInForce } from "../core/icon-packs.mjs";
import { cursorsOver, setInForce } from "../core/cursor-sets.mjs";
import { ICON_SETS, iconSetInForce } from "../core/icon-sets.mjs";
import { getBar } from "./bar.mjs";
import { route } from "./router.mjs";
import { ThemeEditor } from "../apps/theme-editor.mjs";

export function registerTheme() {
  const hidden = (key, scope, type, def) => game.settings.register(MODULE_ID, key, {
    scope, config: false, type, default: def, onChange: () => applyTheme()
  });
  hidden("themeWorld", "world", String, "");   // "": the suite's theme, chosen in the DAS settings (Core, 2026-11-28)
  hidden("themeWorldLibrary", "world", Array, []);
  hidden("theme", "user", String, "");
  hidden("themeLibrary", "user", Array, []);
  // #49 (B2): the table's icon and pointer pack (no window yet: B3), applied on every client at each change.
  game.settings.register(MODULE_ID, "iconPack", { scope: "world", config: false, type: Object, default: {}, onChange: () => applyIconPack() });
  // #49 (B4): this browser's own named packs and the one in use (config: false, so the settings form never stores one by itself).
  game.settings.register(MODULE_ID, "iconPacks", { scope: "client", config: false, type: Object, default: {}, onChange: () => applyIconPack() });
  // The built-in cursor set: the table's (the GM's choice), and this browser's own ("": the table's). Chosen in the pack window.
  game.settings.register(MODULE_ID, "cursorSet", { scope: "world", config: false, type: String, default: "", onChange: () => applyIconPack() });
  game.settings.register(MODULE_ID, "cursorSetMine", { scope: "client", config: false, type: String, default: "", onChange: () => applyIconPack() });
  // The built-in set of basic-action icons, chosen the same way.
  game.settings.register(MODULE_ID, "iconSet", { scope: "world", config: false, type: String, default: "", onChange: () => applyIconPack() });
  game.settings.register(MODULE_ID, "iconSetMine", { scope: "client", config: false, type: String, default: "", onChange: () => applyIconPack() });
  game.settings.registerMenu(MODULE_ID, "themeMenu", {
    name: "DDU.Theme.Menu.Name", label: "DDU.Theme.Menu.Label", hint: "DDU.Theme.Menu.Hint",
    icon: "fa-solid fa-palette", type: ThemeEditor, restricted: false
  });
  // The « dnd5e auto » theme follows Foundry's light / dark interface setting: repaint once Foundry has moved its classes.
  route("clientSettingChanged", "theme: follow the interface scheme", key => {
    if ( key === "core.uiConfig" ) requestAnimationFrame(() => applyTheme());
  });
  // The suite's theme (Core, DAS settings): the table's or this user's choice changed, or Foundry's scheme under « dnd5e auto ».
  route(SUITE_THEME_HOOK, "theme: follow the suite's theme", () => applyTheme());
}

/** On `ready`: a choice made here before the suite's theme moves to the Core, then the theme in force. */
export async function startTheme() {
  applyTheme();
  try { await migrateThemeToSuite(); } catch ( err ) { log.warn("theme: move to the suite's theme failed", err); }
  applyTheme();
  await applyIconPack();
}

/**
 * #49: the pack in force over the cursor and icon sets in force — the cursor variables of the Core and of Loot & Trade set on the root (or removed: the original set
 * where the pack holds nothing, an older Core that lists no kind), then the Bar redrawn with the basic-action icons that loaded.
 */
export async function applyIconPack() {
  const pack = packInForce(setting("iconPacks"), setting("iconPack"));
  const cursors = cursorsOver(setInForce(setting("cursorSetMine"), setting("cursorSet")), pack);
  const root = document.documentElement;
  for ( const [variable, value] of cursorPlan({ cursors }, boardCursorKinds(), p => foundry.utils.getRoute(p)) ) {
    if ( value ) root.style.setProperty(variable, value);
    else root.style.removeProperty(variable);
  }
  await loadPackIcons(ICON_SETS[iconSetInForce(setting("iconSetMine"), setting("iconSet"))], pack.actions);
  getBar()?.render();
}
