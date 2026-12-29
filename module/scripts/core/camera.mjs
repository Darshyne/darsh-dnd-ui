/**
 * Camera that follows a token: damped spring with capped speed (the "SmoothDamp" of game engines). The view starts
 * gently, never exceeds `maxSpeed` — far from the token, it thus takes the time it needs instead of crossing the map
 * in one go — and brakes without oscillating on arrival. Pure: called at each frame by apps/canvas.mjs.
 */

/**
 * One step of one axis.
 * @param {number} current     Current position.
 * @param {number} target      Target position.
 * @param {number} velocity    Current speed (units / s).
 * @param {number} smoothTime  Approximate response time (s): the larger it is, the slower the view is to catch up.
 * @param {number} maxSpeed    Maximum speed (units / s).
 * @param {number} dt          Frame duration (s).
 * @returns {{ value: number, velocity: number }}
 */
export function smoothDamp(current, target, velocity, smoothTime, maxSpeed, dt) {
  smoothTime = Math.max(0.0001, smoothTime);
  if ( !(dt > 0) ) return { value: current, velocity };
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const exp = 1 / (1 + x + (0.48 * x * x) + (0.235 * x * x * x));
  const maxChange = maxSpeed * smoothTime;
  const change = Math.min(Math.max(current - target, -maxChange), maxChange);
  const clampedTarget = current - change;
  const temp = (velocity + (omega * change)) * dt;
  let nextVelocity = (velocity - (omega * temp)) * exp;
  let value = clampedTarget + ((change + temp) * exp);
  // No overshoot of the target.
  if ( ((target - current) > 0) === (value > target) ) {
    value = target;
    nextVelocity = (value - target) / dt;
  }
  return { value, velocity: nextVelocity };
}

/**
 * One step in two dimensions, the maximum speed applying to the norm (a diagonal is not faster).
 * @param {{x: number, y: number}} current
 * @param {{x: number, y: number}} target
 * @param {{x: number, y: number}} velocity
 * @returns {{ position: {x: number, y: number}, velocity: {x: number, y: number} }}
 */
export function smoothDamp2D(current, target, velocity, smoothTime, maxSpeed, dt) {
  const dx = target.x - current.x, dy = target.y - current.y;
  const length = Math.hypot(dx, dy);
  // Split the cap between the axes according to the direction.
  const sx = length ? Math.abs(dx) / length : 1, sy = length ? Math.abs(dy) / length : 1;
  const ax = smoothDamp(current.x, target.x, velocity.x, smoothTime, maxSpeed * sx, dt);
  const ay = smoothDamp(current.y, target.y, velocity.y, smoothTime, maxSpeed * sy, dt);
  return { position: { x: ax.value, y: ay.value }, velocity: { x: ax.velocity, y: ay.velocity } };
}

/** Has the camera arrived (close enough, almost still)? */
export function settled(current, target, velocity, { distance=1, speed=5 }={}) {
  return (Math.hypot(target.x - current.x, target.y - current.y) <= distance) && (Math.hypot(velocity.x, velocity.y) <= speed);
}

/**
 * Must the view stay where it is during this movement? Yes if it is already closer to the arrival than the token:
 * the token comes towards it, bringing it back onto the token would be moving back (user request, 2026-10-06).
 * @param {{x: number, y: number}} view    Centre of the view.
 * @param {{x: number, y: number}} token   Centre of the token at the start.
 * @param {{x: number, y: number}} goal    Centre of the token on arrival.
 */
export function viewAhead(view, token, goal) {
  return Math.hypot(goal.x - view.x, goal.y - view.y) < Math.hypot(goal.x - token.x, goal.y - token.y);
}
