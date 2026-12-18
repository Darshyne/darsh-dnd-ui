/**
 * Raccourcis clavier (SPEC §8.4), modifiables dans « Configurer les contrôles » de Foundry.
 * Chaque raccourci ne « prend » la touche (retour true) que s'il a quelque chose à faire ; sinon la touche
 * garde son rôle dans le cœur (client/helpers/interaction/client-keybindings.mjs) :
 * - 1 – 0 : cases de l'onglet Personnalisé, avant les macros du cœur (`executeMacro`, DEFERRED, :654) ;
 *   une case vide laisse passer la macro ;
 * - T : épingle l'infobulle de la case survolée ; sinon le ciblage du cœur (`target`, :411) ;
 * - F : jeu d'armes suivant (Maj+F : précédent, §52), sauf pendant une règle ou un glisser de token (`rulerWaypoint`, :647).
 * Jamais Échap ni Entrée (le moteur de combat les écoute pour sa visée). Aucune touche pour Fin du tour
 * (décision de l'utilisateur, SPEC §11).
 */
import { CUSTOM_KEYS } from "../apps/bar.mjs";
import { MODULE_ID } from "../shared.mjs";
import { LayoutMode } from "../apps/layout-mode.mjs";
import { applyFade, applyScale } from "./display.mjs";
import { getParty } from "./party.mjs";

/** Layout step A3a (§95, #47): opens « Disposition de l'interface » (settings-window button and keybinding). */
export function openLayoutMode() {
  LayoutMode.open({ redraw: () => { applyScale(); applyFade(); }, place: () => getParty()?.place() });
  return true;
}

/** Actions de base du moteur qu'on peut lier à une touche (aucune par défaut : Foundry prend déjà beaucoup de lettres). */
const BASIC_ACTIONS = ["dash", "disengage", "dodge", "hide", "search", "help", "ready", "escape"];

const KEY_CODES = {
  "1": "Digit1", "2": "Digit2", "3": "Digit3", "4": "Digit4", "5": "Digit5", "6": "Digit6",
  "7": "Digit7", "8": "Digit8", "9": "Digit9", "0": "Digit0", "-": "Minus", "=": "Equal"
};

/** @param {() => import("../apps/bar.mjs").Bar|null} getBar */
export function registerKeys(getBarOutsideLayout) {
  // While the layout mode is on, the Bar's keys do nothing (its content is inert): the key keeps its role in the core.
  const getBar = () => (LayoutMode.active ? null : getBarOutsideLayout());
  const PRIORITY = CONST.KEYBINDING_PRECEDENCE.PRIORITY;

  CUSTOM_KEYS.forEach((key, i) => {
    game.keybindings.register(MODULE_ID, `customSlot${i + 1}`, {
      // Une clé par case, sans variable : au hook init les traductions ne sont pas chargées (le cœur les charge juste après), un
      // nom mis en forme ici restait la clé brute et « Configurer les contrôles » affichait douze fois le texte avec « {n} ».
      name: `DDU.Keys.CustomSlot${i + 1}`,
      hint: "DDU.Keys.CustomSlotHint",
      editable: [{ key: KEY_CODES[key] }],
      precedence: PRIORITY,
      onDown: context => !!getBar()?.useCustomSlot(i, context.event)
    });
  });

  game.keybindings.register(MODULE_ID, "pinTooltip", {
    name: "DDU.Keys.PinTooltip",
    hint: "DDU.Keys.PinTooltipHint",
    editable: [{ key: "KeyT" }],
    precedence: PRIORITY,
    onDown: () => !!getBar()?.pinHovered()
  });

  game.keybindings.register(MODULE_ID, "swapWeapons", {
    name: "DDU.Keys.SwapWeapons",
    hint: "DDU.Keys.SwapWeaponsHint",
    editable: [{ key: "KeyF" }],
    precedence: PRIORITY,
    onDown: () => {
      // Pendant une mesure ou un glisser de token, F pose un point de passage (cœur) : on laisse faire.
      if ( canvas.ready && (canvas.controls?.ruler?.active || canvas.tokens?._draggedToken) ) return false;
      return !!getBar()?.swapWeapons();
    }
  });

  // §52 : le jeu d'armes précédent (F : le suivant), Maj+F par défaut.
  game.keybindings.register(MODULE_ID, "prevWeapons", {
    name: "DDU.Keys.PrevWeapons",
    hint: "DDU.Keys.PrevWeaponsHint",
    editable: [{ key: "KeyF", modifiers: [foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS.SHIFT] }],
    precedence: PRIORITY,
    onDown: () => {
      if ( canvas.ready && (canvas.controls?.ruler?.active || canvas.tokens?._draggedToken) ) return false;
      return !!getBar()?.cycleWeapons(-1);
    }
  });

  // §51 : replier / déplier la Barre. Aucune touche par défaut, comme les actions de base.
  game.keybindings.register(MODULE_ID, "toggleBar", {
    name: "DDU.Keys.ToggleBar",
    hint: "DDU.Keys.ToggleBarHint",
    editable: [],
    onDown: () => !!getBar()?.toggleCollapsed()
  });

  // Layout step A3a: Shift+L by default (no core binding on L).
  game.keybindings.register(MODULE_ID, "layoutMode", {
    name: "DDU.Keys.LayoutMode",
    hint: "DDU.Keys.LayoutModeHint",
    editable: [{ key: "KeyL", modifiers: [foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS.SHIFT] }],
    onDown: () => openLayoutMode()
  });

  for ( const action of BASIC_ACTIONS ) {
    game.keybindings.register(MODULE_ID, `basic.${action}`, {
      name: `DDU.Keys.Basic.${action}`,
      hint: "DDU.Keys.BasicHint",
      editable: [],
      onDown: context => !!getBar()?.useBasicAction(action, context.event)
    });
  }
}
