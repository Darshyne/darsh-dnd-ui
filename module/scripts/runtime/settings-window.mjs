/**
 * La fenêtre de réglages de Combat UI (2026-10-18) : la même que celle du moteur (« DAS · Core »), déclarée par son API publique
 * `api.settings.registerWindow` (moteur ≥ 0.241.0). Cinq onglets ; l'éditeur de couleurs y devient un outil ouvert à tous (chacun
 * choisit son thème). Au `setup`, quand tous les modules ont posé leur API : avec un moteur plus ancien, rien ne change — les réglages
 * restent dans la liste de Foundry, avec le bouton des couleurs.
 */
import { MODULE_ID } from "../shared.mjs";
import { route } from "./router.mjs";
import { ThemeEditor } from "../apps/theme-editor.mjs";
import { BarConfig } from "../apps/bar-config.mjs";
import { TABS, LIVE_KEYS } from "../core/settings-tabs.mjs";
import { applyScale } from "./display.mjs";

const OPEN = Object.freeze({
  theme: () => new ThemeEditor().render(true),
  barConfig: () => new BarConfig().render(true)
});

export function registerSettingsWindow() {
  route("renderDasSettingsApp", "live interface sizes", (app, element) => liveSizes(element));
  route("setup", "settings window", () => {
    game.settings.registerMenu(MODULE_ID, "barConfigMenu", {
      name: "DDU.SettingsWindow.Tool.barConfig.Name", label: "DDU.SettingsWindow.Tool.barConfig.Button",
      hint: "DDU.SettingsWindow.Tool.barConfig.Hint", icon: "fa-solid fa-table-cells", type: BarConfig, restricted: false
    });
    const register = game.modules.get("dnd5e-combat")?.api?.settings?.registerWindow;
    if ( typeof register !== "function" ) return;   // moteur antérieur à 0.241.0 : la liste de Foundry
    register({
      namespace: MODULE_ID, title: "DDU.SettingsWindow.Title",
      menu: { name: "DDU.SettingsWindow.Menu.Name", label: "DDU.SettingsWindow.Menu.Label", hint: "DDU.SettingsWindow.Menu.Hint" },
      tabs: TABS.map(t => ({ ...t, label: `DDU.SettingsWindow.Tab.${t.id}`,
        tools: (t.tools ?? []).map(tool => ({ ...tool, name: `DDU.SettingsWindow.Tool.${tool.id}.Name`,
          hint: `DDU.SettingsWindow.Tool.${tool.id}.Hint`, button: `DDU.SettingsWindow.Tool.${tool.id}.Button`, open: OPEN[tool.id] })) }))
    });
    // Le bouton des couleurs passe dans la fenêtre (onglet Apparence) : il quitte la liste de Foundry.
    game.settings.menus.delete(`${MODULE_ID}.themeMenu`);
    game.settings.menus.delete(`${MODULE_ID}.barConfigMenu`);
  });
}

/**
 * Les tailles de l'interface s'appliquent en direct dans la fenêtre du moteur : le curseur montre la taille pendant qu'on le
 * glisse, et la valeur lâchée est enregistrée sur ce poste (réglages client) sans attendre « Enregistrer ».
 * @param {HTMLElement} element
 */
function liveSizes(element) {
  const root = element instanceof HTMLElement ? element : element?.[0];
  for ( const key of LIVE_KEYS ) {
    const id = `${MODULE_ID}.${key}`;
    for ( const input of root?.querySelectorAll(`.ctl [data-key="${CSS.escape(id)}"]`) ?? [] ) {
      if ( input.disabled ) continue;
      const read = () => {
        if ( input.type === "checkbox" ) return input.checked;
        const range = game.settings.settings.get(id)?.range;
        const n = Number(input.value);
        return range && Number.isFinite(n) ? Math.min(range.max, Math.max(range.min, n)) : n;
      };
      input.addEventListener("input", () => {
        if ( input.type !== "checkbox" && Number.isFinite(read()) ) applyScale({ preview: { [key]: read() } });
      });
      input.addEventListener("change", () => {
        const value = read();
        if ( (input.type === "checkbox" || Number.isFinite(value)) && game.settings.get(MODULE_ID, key) !== value ) {
          game.settings.set(MODULE_ID, key, value);
        }
      });
    }
  }
}
