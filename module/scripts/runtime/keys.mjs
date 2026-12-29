/**
 * Keyboard shortcuts (SPEC §8.4), editable in Foundry's "Configure Controls".
 * Each shortcut only "takes" the key (returns true) if it has something to do; otherwise the key
 * keeps its core role (client/helpers/interaction/client-keybindings.mjs):
 * - 1 – 0: cells of the Custom tab, before the core macros (`executeMacro`, DEFERRED, :654);
 *   an empty cell lets the macro through;
 * - T: pins the tooltip of the hovered cell; otherwise the core targeting (`target`, :411);
 * - F: next weapon set (Shift+F: previous, §52), except during a ruler or a token drag (`rulerWaypoint`, :647).
 * Never Escape or Enter (the combat engine listens to them for its aiming). No key for End turn
 * (user decision, SPEC §11).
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

/** The engine's basic actions that can be bound to a key (none by default: Foundry already takes many letters). */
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
      // One key per cell, without variable: at the init hook the translations are not loaded (the core loads them right after), a
      // name formatted here stayed the raw key and "Configure Controls" showed the text with "{n}" twelve times.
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
      // During a measurement or a token drag, F sets a waypoint (core): leave it be.
      if ( canvas.ready && (canvas.controls?.ruler?.active || canvas.tokens?._draggedToken) ) return false;
      return !!getBar()?.swapWeapons();
    }
  });

  // §52: the previous weapon set (F: the next one), Shift+F by default.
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

  // §51: fold / unfold the Bar. No default key, like the basic actions.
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
