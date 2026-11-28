/**
 * Client setting `damageTypePicker`: when enabled, the damage-type drawer (damage-color buttons) replaces the dialog
 * “Damage Type” from the Core (registered with it); when disabled, the Core dialog. Table colors (`damageColors`) are
 * set as CSS variables at startup and whenever they change.
 */
import { setting } from "../shared.mjs";
import { pickDamageType, closeDamageTypePicker } from "../apps/damage-type-picker.mjs";
import { paintDamageColors } from "../adapter/damage-colors.mjs";
import { setDamageTypePickerOf } from "../adapter/engine.mjs";

export function applyDamageTypePicker() {
  const on = !!setting("damageTypePicker");
  if ( !on ) closeDamageTypePicker();
  setDamageTypePickerOf(on ? pickDamageType : null);
}

export function startDamageTypePicker() {
  paintDamageColors();
  applyDamageTypePicker();
}
