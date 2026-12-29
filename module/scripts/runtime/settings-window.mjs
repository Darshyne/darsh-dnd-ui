/**
 * Combat UI's settings window (2026-10-18): the same as the engine's ("DAS · Core"), declared through its public API
 * `api.settings.registerWindow` (engine ≥ 0.241.0). Five tabs; the colour editor becomes a tool open to all there (each one
 * chooses their theme). At `setup`, when all modules have set their API: with an older engine, nothing changes — the settings
 * stay in Foundry's list, with the colour button.
 */
import { MODULE_ID } from "../shared.mjs";
import { route } from "./router.mjs";
import { ThemeEditor } from "../apps/theme-editor.mjs";
import { TABS, LEVEL_DEFAULTS } from "../core/settings-tabs.mjs";
import { openLayoutMode } from "./keys.mjs";
import { settingsWindowRegistrar } from "../adapter/engine.mjs";
import { IconPackEditor } from "../apps/icon-pack-editor.mjs";

const OPEN = Object.freeze({ theme: () => new ThemeEditor().render(true), layout: openLayoutMode, iconPack: () => new IconPackEditor().render(true) });

export function registerSettingsWindow() {
  route("setup", "settings window", () => {
    const register = settingsWindowRegistrar();
    if ( !register ) return;   // engine earlier than 0.241.0: Foundry's list
    register({
      namespace: MODULE_ID, title: "DDU.SettingsWindow.Title",
      menu: { name: "DDU.SettingsWindow.Menu.Name", label: "DDU.SettingsWindow.Menu.Label", hint: "DDU.SettingsWindow.Menu.Hint" },
      tabs: TABS.map(t => ({ ...t, label: `DDU.SettingsWindow.Tab.${t.id}`,
        tools: (t.tools ?? []).map(tool => ({ ...tool, name: `DDU.SettingsWindow.Tool.${tool.id}.Name`,
          hint: `DDU.SettingsWindow.Tool.${tool.id}.Hint`, button: `DDU.SettingsWindow.Tool.${tool.id}.Button`, open: OPEN[tool.id] })) })),
      // The engine's #423: an engine that predates `levelDefaults` (0.303.0 and older) ignores the key (no check, no error).
      levelDefaults: LEVEL_DEFAULTS
    });
    // The colour button moves into the window (Appearance tab): it leaves Foundry's list.
    game.settings.menus.delete(`${MODULE_ID}.themeMenu`);
  });
}
