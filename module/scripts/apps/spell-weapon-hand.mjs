/**
 * §72: both hands are full when a spell weapon appears (Flame Blade, Produce Flame) — the caster chooses the hand, seeing what each
 * choice sets aside (it comes back when the spell ends), or keeps the weapon out of hand (it stays usable from the sheet's favorites).
 * Wears dnd5e's look (`dnd5e2`); that class hides a DialogV2's title, so the question is in the content.
 */
import { loc } from "../shared.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/**
 * @param {{actor: Actor, ref: string, choices: {hand: number, previous: string, name: string}[]}} request
 * @returns {Promise<number|null>}  The hand (0 main, 1 off), or null: not in hand.
 */
export async function askSpellWeaponHand({ actor, ref, choices }) {
  const weapon = actor?.items?.get?.(ref.split(".")[1])?.name ?? "";
  const label = c => loc(c.hand === 0 ? "SpellWeapon.MainHand" : "SpellWeapon.OffHand", { name: c.name });
  const buttons = choices.map((c, i) => ({
    action: `hand-${c.hand}`, label: label(c), icon: c.hand === 0 ? "fa-solid fa-hand-fist" : "fa-solid fa-hand", default: i === 0,
    callback: () => c.hand
  }));
  buttons.push({ action: "none", label: loc("SpellWeapon.NotInHand"), icon: "fa-solid fa-xmark", callback: () => null });
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: loc("SpellWeapon.Title", { name: weapon }) },
    classes: ["dnd5e2", "ddu-spell-weapon-hand"],
    content: `<p><strong>${esc(loc("SpellWeapon.Title", { name: weapon }))}</strong></p>`
      + `<p>${esc(loc("SpellWeapon.Hint", { name: weapon }))}</p>`,
    buttons,
    rejectClose: false
  });
  return Number.isInteger(result) ? result : null;
}
