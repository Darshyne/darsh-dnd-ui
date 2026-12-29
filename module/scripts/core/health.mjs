/**
 * Reading of hit points, pure: no reference to Foundry or dnd5e (tested by Vitest).
 * Gives the height of a portrait's red veil (SPEC §7.3) according to what the viewer may see.
 */

/** Threshold (in % of max HP) below which one is "critical". */
export const CRITICAL_PCT = 25;

/**
 * Veil height shown for each health tier, best to worst, when exact HP must not be given. "bloodied" is the 2024 rules term.
 */
export const TIER_VEIL = { unhurt: 0, hurt: 0.25, bloodied: 0.6, critical: 0.85, down: 1 };

/** Display policies for the HP of a creature one does not own (world setting). */
export const POLICIES = ["exact", "tiers", "none"];

/**
 * Normalises raw HP.
 * @param {{value?: number, max?: number, temp?: number, bloodied?: number}} hp
 *   `max` = effective max HP; `bloodied` = "bloodied" threshold in % (dnd5e: 50 by default).
 */
export function readHealth(hp = {}) {
  const max = Math.max(0, Number(hp.max) || 0);
  const value = Math.min(Math.max(0, Number(hp.value) || 0), max || Infinity);
  const temp = Math.max(0, Number(hp.temp) || 0);
  const bloodied = Number.isFinite(Number(hp.bloodied)) ? Number(hp.bloodied) : 50;
  const pct = max > 0 ? (value / max) * 100 : 100;
  return { value, max, temp, bloodied, pct, lost: max > 0 ? 1 - value / max : 0 };
}

/** Tier of a normalised health. A creature without max HP is never wounded. */
export function tierOf(health) {
  if ( health.max <= 0 ) return "unhurt";
  if ( health.value <= 0 ) return "down";
  if ( health.pct <= CRITICAL_PCT ) return "critical";
  if ( health.pct <= health.bloodied ) return "bloodied";
  if ( health.pct < 100 ) return "hurt";
  return "unhurt";
}

/**
 * What the portrait shows.
 * @param {object} health   Return of readHealth.
 * @param {"exact"|"tiers"|"none"} policy
 * @returns {{tier: string, veil: number, numbers: boolean, label: boolean}}
 *   `veil` ∈ [0, 1]: part of the portrait covered in red, from the bottom. `label`: the tier is written out ("Blessé")
 *   instead of the numbers — in tier mode, and when down in "none" mode (table feedback of 2026-10-18: the setting named
 *   tiers that nothing wrote).
 */
export function veilFor(health, policy = "exact") {
  const tier = tierOf(health);
  if ( policy === "exact" ) return { tier, veil: clamp01(health.lost), numbers: true, label: false };
  if ( policy === "tiers" ) return { tier, veil: TIER_VEIL[tier], numbers: false, label: true };
  const down = tier === "down";
  return { tier: down ? "down" : "unhurt", veil: down ? 1 : 0, numbers: false, label: down };
}

/**
 * Direction of an HP change, for the portrait flash: "damage", "heal" or null.
 * Temporary HP count: losing them is taking a hit.
 */
export function changeOf(before, after) {
  if ( !before || !after ) return null;
  const a = before.value + before.temp;
  const b = after.value + after.temp;
  if ( b < a ) return "damage";
  if ( after.value > before.value ) return "heal";
  return null;
}

function clamp01(n) {
  return Math.min(1, Math.max(0, n));
}
