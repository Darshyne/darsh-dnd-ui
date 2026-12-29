/**
 * Softened token movement: a single speed profile for the whole path.
 *
 * The V14 core animates a movement segment by segment, each at constant speed
 * (client/canvas/placeables/token.mjs:4215, one chained animation per point of the path). A curve
 * applied to each segment would make the token brake at each square; so a curve is computed for
 * the whole path, then each segment is given its duration and the piece of curve that falls to it.
 *
 * "Softened trapezoid" profile: the speed rises from 0 to normal speed in `ramp` ms (half cosine),
 * stays at normal speed, then comes down the same way. The token thus keeps its usual cruising
 * speed; the whole path only lasts `(ramp up + ramp down) / 2` ms longer.
 */

/** Distance covered (in ms of normal speed) at time `t` of a ramp-up of duration `a`. */
function rampDistance(t, a) {
  if ( a <= 0 ) return 0;
  return (t / 2) - ((a / (2 * Math.PI)) * Math.sin(Math.PI * t / a));
}

/**
 * @param {number} linear     Duration of the path at constant speed (ms).
 * @param {number} ramp       Wanted duration of the ramp-up and ramp-down (ms).
 * @param {{accel?: boolean, decel?: boolean}} [options]  Without ramp-up: the token is already rolling (continuation
 *                            of a movement); without ramp-down: another segment will follow.
 * @returns {{duration: number, at: (t: number) => number, inverse: (u: number) => number}}
 *   `at(t)`: distance covered (in ms of normal speed) at real time `t`; `inverse`: the inverse.
 */
export function profile(linear, ramp, { accel = true, decel = true } = {}) {
  let a1 = accel ? Math.max(ramp, 0) : 0;
  let a2 = decel ? Math.max(ramp, 0) : 0;
  // Path too short to reach normal speed: the ramps shorten together.
  if ( (a1 + a2) / 2 > linear ) {
    const k = (a1 + a2) > 0 ? (2 * linear) / (a1 + a2) : 0;
    a1 *= k;
    a2 *= k;
  }
  const duration = linear + ((a1 + a2) / 2);
  const at = t => {
    if ( t <= 0 ) return 0;
    if ( t >= duration ) return linear;
    if ( t < a1 ) return rampDistance(t, a1);
    if ( t <= duration - a2 ) return (a1 / 2) + (t - a1);
    return linear - rampDistance(duration - t, a2);
  };
  const inverse = u => {
    if ( u <= 0 ) return 0;
    if ( u >= linear ) return duration;
    let lo = 0;
    let hi = duration;
    for ( let n = 0; n < 40; n++ ) {
      const mid = (lo + hi) / 2;
      if ( at(mid) < u ) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  return { duration, at, inverse };
}

/**
 * Cuts a profile over the segments of a path.
 * @param {number[]} lengths   Duration of each segment at constant speed (ms).
 * @param {number} ramp        Duration of the ramp-up and ramp-down (ms).
 * @param {{accel?: boolean, decel?: boolean}} [options]
 * @returns {{duration: number, easing: (pt: number) => number}[]}  Per segment: its real duration and
 *   the function that converts the share of elapsed time into the share of segment covered.
 */
export function segmentPlan(lengths, ramp, options) {
  const linear = lengths.reduce((s, l) => s + l, 0);
  const p = profile(linear, ramp, options);
  const plan = [];
  let u0 = 0;
  let t0 = 0;
  for ( const length of lengths ) {
    const u1 = u0 + length;
    const t1 = p.inverse(u1);
    const span = t1 - t0;
    const start = t0;
    const from = u0;
    plan.push({
      duration: span,
      easing: (length > 0) && (span > 0)
        ? pt => Math.min(Math.max((p.at(start + (pt * span)) - from) / length, 0), 1)
        : pt => pt
    });
    u0 = u1;
    t0 = t1;
  }
  return plan;
}
