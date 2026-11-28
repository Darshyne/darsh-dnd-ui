/**
 * Damage-type colors for the table (world setting `damageColors`, read by `damageColorOf`) and their CSS variables
 * `--ddu-damage-<type>` set on the page for every module view.
 */
import { MODULE_ID } from "../shared.mjs";
import { damageColor, storedColors } from "../core/damage-colors.mjs";

const stored = () => game.settings.get(MODULE_ID, "damageColors") ?? {};
const systemColor = type => {
  const color = CONFIG.DND5E?.damageTypes?.[type]?.color ?? CONFIG.DND5E?.healingTypes?.[type]?.color;
  return color?.css ?? (typeof color === "string" ? color : null);
};

/** dnd5e damage types (including types added by modules): `{ type, label, icon }`. */
export function damageTypes() {
  return Object.entries(CONFIG.DND5E?.damageTypes ?? {}).map(([type, c]) => ({
    type, label: game.i18n.localize(c.label ?? type), icon: c.icon ?? null
  }));
}

export const damageColorOf = (type, colors=stored()) => damageColor(type, colors, systemColor(type));

/** Colors to store for the table (only those that differ from the palette). */
export function saveDamageColors(colors) {
  const system = Object.fromEntries(damageTypes().map(({ type }) => [type, systemColor(type)]));
  return game.settings.set(MODULE_ID, "damageColors", storedColors(colors, system));
}

/** Sets `--ddu-damage-<type>` on the page; `colors`: a preview not yet stored. */
export function paintDamageColors(colors=stored()) {
  const root = document.documentElement.style;
  for ( const { type } of damageTypes() ) root.setProperty(`--ddu-damage-${type}`, damageColorOf(type, colors));
}
