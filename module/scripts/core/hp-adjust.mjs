/**
 * §58 (issue #8): input of the Bar's HP drawer. Pure: no Foundry API.
 *
 * The field accepts a number ("7"), or a signed number ("-7": damage, "+5": healing). A sign wins over
 * Enter's default button; a clicked button (damage, healing, temporary HP) wins over the sign.
 */

/** Reads the field: `{ value, sign }` (`sign` -1, +1, or 0 without a sign), or null if it is not a positive integer. */
export function parseAmount(text) {
  const m = /^\s*([+-]?)\s*(\d+)\s*$/.exec(String(text ?? ""));
  if ( !m ) return null;
  const value = Number(m[2]);
  if ( !Number.isSafeInteger(value) || (value <= 0) ) return null;
  return { value, sign: m[1] === "-" ? -1 : (m[1] === "+" ? 1 : 0) };
}

/**
 * What to do: `{ kind: "damage" | "heal" | "temp", value }`, or null. `kind`: the button clicked; absent
 * (Enter), the sign decides, and without a sign it is damage.
 */
export function planOf(text, kind=null) {
  const amount = parseAmount(text);
  if ( !amount ) return null;
  const chosen = ["damage", "heal", "temp"].includes(kind) ? kind : (amount.sign > 0 ? "heal" : "damage");
  return { kind: chosen, value: amount.value };
}

/**
 * Where a right-click on the Bar opens the HP drawer (user request, 2026-11-27): anywhere on the portrait, not only on its
 * HP numbers. Returns the element the drawer is anchored to (the HP numbers when shown, so the drawer sits where it always
 * did; otherwise the portrait itself), or null when the click is outside the portrait.
 */
export function hpMenuAnchor(target) {
  const portrait = target?.closest?.(".ddu-bar__portrait");
  if ( !portrait ) return null;
  const hp = portrait.querySelector(".ddu-portrait__hp");
  return (hp && !hp.hidden) ? hp : portrait;
}
