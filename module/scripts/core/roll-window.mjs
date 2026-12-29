/**
 * The BG3-style roll window (SPEC §54, issue #6): what is computed without Foundry — the range of the total bonus
 * ("Bonus total 7~10") from the tiles, and the number of d20s shown.
 *
 * Pure: no dependency on Foundry.
 */

const TERM = /([+-])\s*(\d*)d(\d+)|([+-])\s*(\d+)/gi;

/**
 * The range of a sum of signed terms: "+3", "+1d4", "-1d6", "+2d4".
 * @param {string[]} values
 * @returns {{min: number, max: number}}
 */
export function bonusRange(values) {
  let min = 0;
  let max = 0;
  for ( const raw of values ?? [] ) {
    const text = /^[+-]/.test(String(raw).trim()) ? String(raw).trim() : `+${String(raw).trim()}`;
    for ( const m of text.matchAll(TERM) ) {
      if ( m[3] ) {
        const count = Number(m[2] || 1);
        const faces = Number(m[3]);
        const lo = count;
        const hi = count * faces;
        if ( m[1] === "-" ) { min -= hi; max -= lo; }
        else { min += lo; max += hi; }
      }
      else {
        const n = Number(m[5]) * (m[4] === "-" ? -1 : 1);
        min += n;
        max += n;
      }
    }
  }
  return { min, max };
}

/** "+5", "+7~10", "-1~2": the range written like BG3. */
export function rangeText({ min, max }) {
  const signed = n => (n >= 0 ? `+${n}` : `${n}`);
  return (min === max) ? signed(min) : `${signed(min)}~${max}`;
}

/** Two d20s with Advantage or Disadvantage, only one when the two cancel out or with nothing. */
export function diceShown({ advantage=false, disadvantage=false }) {
  return (advantage !== disadvantage) ? 2 : 1;
}

/**
 * The roll mode: forced by the player, otherwise what the GM (the request), Help and the system give (sheet, effects, conditions, rules —
 * read by the engine); Advantage and Disadvantage together cancel out (PHB 2024).
 * @param {{request?: object, system?: {advantage?: boolean, disadvantage?: boolean}, helped?: boolean, forced?: string|null}} input
 * @returns {{mode: "advantage"|"disadvantage"|"normal", sources: {advantage: string[], disadvantage: string[]}}}  `sources`: where
 *   each comes from (`gm`, `help`, `system`, `forced`).
 */
export function effectiveMode({ request={}, system={}, helped=false, forced=null }={}) {
  if ( (forced === "advantage") || (forced === "disadvantage") ) {
    return { mode: forced, sources: { advantage: forced === "advantage" ? ["forced"] : [], disadvantage: forced === "disadvantage" ? ["forced"] : [] } };
  }
  const advantage = [request.advantage && "gm", helped && "help", system.advantage && "system"].filter(Boolean);
  const disadvantage = [request.disadvantage && "gm", system.disadvantage && "system"].filter(Boolean);
  const mode = (advantage.length && !disadvantage.length) ? "advantage" : (disadvantage.length && !advantage.length) ? "disadvantage" : "normal";
  return { mode, sources: { advantage, disadvantage } };
}
