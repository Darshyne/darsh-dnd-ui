/**
 * Damage-type colors (damage-type drawer and any other view that uses them): a BG3-style default palette,
 * which the GM can customize for the table (world setting `damageColors`, “Damage Colors” tool). Pure.
 */

export const DEFAULT_DAMAGE_COLORS = Object.freeze({
  acid: "#9cb82a",
  bludgeoning: "#8c7b6b",
  cold: "#5fb8e0",
  fire: "#e0582a",
  force: "#9b59d0",
  lightning: "#3d8fe8",
  necrotic: "#3f6f55",
  piercing: "#8a9298",
  poison: "#4f9a3a",
  psychic: "#d0479a",
  radiant: "#e0b93a",
  slashing: "#9e5f4e",
  thunder: "#6f74b8",
  healing: "#46c252",
  temphp: "#4b66de"
});

export const FALLBACK_DAMAGE_COLOR = "#777777";

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = value => HEX.test(value ?? "");

/**
 * La couleur d'un type : celle choisie pour la table, sinon la palette, sinon celle de dnd5e (`system`), sinon gris.
 * @param {string} type
 * @param {object} [stored]   Table colors (setting `damageColors`).
 * @param {string|null} [system]  dnd5e's color for this type (types added by a module).
 */
export function damageColor(type, stored={}, system=null) {
  if ( isHex(stored?.[type]) ) return stored[type].toLowerCase();
  if ( DEFAULT_DAMAGE_COLORS[type] ) return DEFAULT_DAMAGE_COLORS[type];
  return isHex(system) ? system.toLowerCase() : FALLBACK_DAMAGE_COLOR;
}

/** Le texte lisible sur ce fond : sombre sur une couleur claire, blanc sinon (luminance relative WCAG). */
export function textOn(hex) {
  if ( !isHex(hex) ) return "#ffffff";
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.4 ? "#1b1b1b" : "#ffffff";
}

/** Colors to keep for the table: only those that differ from the palette (others follow palette changes). */
export function storedColors(colors, system={}) {
  return Object.fromEntries(Object.entries(colors ?? {})
    .filter(([type, hex]) => isHex(hex) && (hex.toLowerCase() !== damageColor(type, {}, system[type] ?? null)))
    .map(([type, hex]) => [type, hex.toLowerCase()]));
}
