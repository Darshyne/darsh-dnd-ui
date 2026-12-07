/**
 * Client setting `upcastPicker`: when enabled, the level drawer opens for every spell that can be upcast — including the Bar, and
 * everywhere else instead of the dnd5e dialog (registered with the Core); with no slot available, nothing opens or
 * launches. Disabled: the dnd5e dialog, including on the Bar. The same setting puts the Core's other extra questions
 * (`api.choose`, special ammunition before the shot) in the same drawer.
 */
import { setting } from "../shared.mjs";
import { pickLevel, trackPointer, closeLevelPicker } from "../apps/level-picker.mjs";
import { pickChoice } from "../apps/choice-picker.mjs";
import { setLevelPickerOf, setChoicePickerOf } from "../adapter/engine.mjs";

export function applyLevelPicker() {
  const on = !!setting("upcastPicker");
  if ( !on ) closeLevelPicker();
  setLevelPickerOf(on ? pickLevel : null);
  setChoicePickerOf(on ? pickChoice : null);
}

export function startLevelPicker() {
  trackPointer();
  applyLevelPicker();
}
