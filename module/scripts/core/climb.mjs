/**
 * Climbing (SPEC §46): what the interface shows of the state the engine publishes (`api.climb.state`, its SPEC §196). Pure: no rule
 * here, only the formatting — the engine says who is climbing, at what height, and what its menu would offer.
 */

/**
 * The portrait indicator: on a wall or ceiling, with the height above the ground. null when the creature is not climbing.
 * @param {{climbing: boolean, onCeiling: boolean, height: number, units: string}|null} state
 * @returns {{kind: "wall"|"ceiling", icon: string, key: string, height: number, units: string}|null}
 */
export function climbBadge(state) {
  if ( !state?.climbing ) return null;
  const ceiling = !!state.onCeiling;
  return {
    kind: ceiling ? "ceiling" : "wall",
    icon: ceiling ? "fa-spider" : "fa-mountain",
    key: ceiling ? "Climb.OnCeiling" : "Climb.OnWall",
    height: Math.round((Number(state.height) || 0) * 10) / 10,
    units: state.units ?? ""
  };
}

/** Does the Bar's "Grimper" button (out of combat) have anything to offer? */
export function climbButtonShown(state) {
  return !!state && !!(state.canClimb || state.canRun || state.canCeiling || state.canDown || state.canDrop);
}

/**
 * The movement ring tooltip: when climbing, the cost of one square (dnd5e's ×2 without a climb speed) in addition.
 * Returns the translation key and its parameters.
 * @param {{left: number, allowed: number, mode?: string|null, multiplier?: number}} move
 * @param {number} gridDistance
 */
export function ringTooltip(move, gridDistance) {
  const round = n => Math.round(n * 10) / 10;
  const base = { left: round(move.left), allowed: round(move.allowed) };
  if ( move.mode !== "climb" ) return { key: "Bar.Movement", data: base };
  return { key: "Bar.MovementClimb", data: { ...base, cost: round((Number(move.multiplier) || 1) * gridDistance) } };
}
