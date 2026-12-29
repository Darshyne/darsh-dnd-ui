/**
 * Scene: softened path drawing, softened token movement, camera that follows its token.
 *
 * Nothing is patched: it goes through the extension points the core provides — the token ruler
 * class (`CONFIG.Token.rulerClass`, a subclass of the system's) and the default animation options
 * of each movement action (`CONFIG.Token.movement.actions[*]
 * .getAnimationOptions`, client/game.mjs:825). Purely visual and local to each client: no
 * document is written, the combat engine (which reads `_source`) sees nothing of it.
 */
import { setting } from "../shared.mjs";
import { pathStyleOf, rulerShown, DOT_SIZE } from "../core/path-style.mjs";
import { segmentPlan } from "../core/motion.mjs";
import { settled, smoothDamp2D, viewAhead } from "../core/camera.mjs";

/* -------------------------------------------- */
/*  Path drawing                                */
/* -------------------------------------------- */

const TEXTURE_SIZE = 128;
let softTexture = null;
let dotTexture = null;

/**
 * White patch with faded edges, then tinted with the square's colour (dnd5e's green / yellow / red).
 * A single small texture for the whole session: the drawing cost stays the core's,
 * one polygon per square.
 */
function cellTexture() {
  if ( softTexture?.valid ) return softTexture;
  const c = document.createElement("canvas");
  c.width = c.height = TEXTURE_SIZE;
  const ctx = c.getContext("2d");
  ctx.filter = "blur(6px)";
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(9, 9, TEXTURE_SIZE - 18, TEXTURE_SIZE - 18, 24);
  ctx.fill();
  softTexture = PIXI.Texture.from(c);
  return softTexture;
}

/**
 * §49: a small white dot in the centre of the square, a third of its height (`DOT_SIZE`), the edge barely softened. Tinted like the
 * patch; the texture covers the whole square, transparent outside the dot.
 */
function dotCellTexture() {
  if ( dotTexture?.valid ) return dotTexture;
  const c = document.createElement("canvas");
  c.width = c.height = TEXTURE_SIZE;
  const ctx = c.getContext("2d");
  ctx.filter = "blur(1px)";
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(TEXTURE_SIZE / 2, TEXTURE_SIZE / 2, (TEXTURE_SIZE * DOT_SIZE) / 2, 0, 2 * Math.PI);
  ctx.fill();
  dotTexture = PIXI.Texture.from(c);
  return dotTexture;
}

/**
 * Dresses the square style that the system's ruler returns (colour by speed, dnd5e
 * module/canvas/ruler.mjs:74): same colour, faded patch (`soft`) or small dot (`dots`, §49) instead of the flat fill (`flat`).
 */
function soften(style, offset) {
  const kind = pathStyleOf(setting("softPath"));
  if ( (kind === "flat") || !(style.alpha > 0) || (style.texture && (style.texture !== PIXI.Texture.WHITE)) ) {
    return style;
  }
  const vertices = canvas.grid.getVertices(offset);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for ( const { x, y } of vertices ) {
    if ( x < minX ) minX = x;
    if ( x > maxX ) maxX = x;
    if ( y < minY ) minY = y;
    if ( y > maxY ) maxY = y;
  }
  const s = TEXTURE_SIZE;
  return {
    ...style,
    // A small dot shows less than a full square: more opaque.
    alpha: (kind === "dots") ? Math.min(1, style.alpha * 1.6) : style.alpha * 0.85,
    texture: (kind === "dots") ? dotCellTexture() : cellTexture(),
    matrix: new PIXI.Matrix((maxX - minX) / s, 0, 0, (maxY - minY) / s, minX, minY)
  };
}

/** At the `setup` step: the system set its ruler class at its `init` (dnd5e.mjs:86). */
export function installRuler() {
  const Base = CONFIG.Token.rulerClass;
  if ( !Base ) return;
  CONFIG.Token.rulerClass = class DarshTokenRuler extends Base {
    /**
     * Out of combat, neither path nor ruler: path, dashes and labels follow this visibility
     * (client/canvas/placeables/tokens/ruler.mjs:181). The measuring "Ruler" tool is another class.
     * @override — client/canvas/placeables/tokens/base-ruler.mjs:79
     */
    get isVisible() {
      return rulerShown({ base: super.isVisible, always: !!setting("rulerOutOfCombat"), inCombat: inCombat(),
        pathfinder: game.modules.get("wayfinder")?.active === true,
        planned: Object.keys(this.token?._plannedMovement ?? {}).length > 0 });
    }

    /** @override — client/canvas/placeables/tokens/ruler.mjs:767 */
    _getGridHighlightStyle(waypoint, offset) {
      return soften(super._getGridHighlightStyle(waypoint, offset), offset);
    }
  };
}

/**
 * A started combat that has at least one combatant on the displayed scene. A started but empty combat, or one without a
 * scene and without a combatant here, does not count: the combat tracker shows nothing of it (case found in `dnd-6`).
 */
function inCombat() {
  const id = canvas.scene?.id;
  return game.combats.some(c => c.started && c.combatants.some(cb => (cb.sceneId ?? cb.token?.parent?.id) === id));
}

/** Redraws the displayed rulers (setting change, start or end of combat). */
export function refreshRulers() {
  if ( !canvas.ready ) return;
  for ( const token of canvas.tokens.placeables ) token.renderFlags.set({ refreshRuler: true, refreshState: true });
}

/* -------------------------------------------- */
/*  Token movement                              */
/* -------------------------------------------- */

/** Duration of the speed-up and of the braking (ms). */
const RAMP = 260;

/** Plan per movement: key = the operation's `document.movement` object (frozen, one per update). */
const plans = new WeakMap();

/**
 * Duration of a segment at constant speed, as the core computes it
 * (client/canvas/placeables/token.mjs:2232, `#getMovementAnimationDuration`).
 */
function linearDuration(from, to, speed) {
  const size = canvas.dimensions.size;
  const dz = ((from.elevation ?? 0) - (to.elevation ?? 0)) * canvas.dimensions.distancePixels;
  const dist = Math.hypot(from.x - to.x, from.y - to.y, dz) / size;
  const resize = Math.hypot((from.width ?? 0) - (to.width ?? 0), (from.height ?? 0) - (to.height ?? 0),
    (from.depth ?? 0) - (to.depth ?? 0)) * 0.5;
  return Math.max(dist, resize) / speed * 1000;
}

/**
 * The segments as the core animates them: every crossed point, except the non-explicit
 * intermediate ones (client/canvas/placeables/token.mjs:3698). The stops added for regions that
 * listen to animation entry/exit are not reproduced: in that case, no softening.
 */
function buildPlan(document, movement, original) {
  const object = document.object;
  if ( !object ) return null;
  const animated = document.parent?.regions?.some(r => !r.hidden && r.behaviors.some(b => !b.disabled
    && (b.hasEvent(CONST.REGION_EVENTS.TOKEN_ANIMATE_IN) || b.hasEvent(CONST.REGION_EVENTS.TOKEN_ANIMATE_OUT))));
  if ( animated ) return null;
  const forced = movement.updateOptions?.animation?.movementSpeed;
  const lengths = [];
  let from = movement.origin;
  for ( const waypoint of movement.passed.waypoints ) {
    if ( waypoint.intermediate && !waypoint.explicit ) continue;
    const base = original[waypoint.action]?.(document) ?? {};
    if ( base.duration !== undefined ) return null;   // action without animation (teleport…)
    let speed = (forced ?? base.movementSpeed ?? CONFIG.Token.movement.defaultSpeed) * (base.speedMultiplier ?? 1);
    if ( waypoint.terrain instanceof foundry.data.TerrainData ) speed /= Math.min(waypoint.terrain.difficulty, 10);
    if ( !(speed > 0) || !Number.isFinite(speed) ) return null;
    lengths.push(linearDuration(from, waypoint, speed));
    from = waypoint;
  }
  if ( !lengths.length ) return null;
  // Continuation of a movement still in progress: no new standing start. Further segments to come: no braking.
  const accel = !object.animationContexts?.has(object.movementAnimationName);
  const decel = movement.state !== "pending";
  return { steps: segmentPlan(lengths, RAMP, { accel, decel }), next: 0 };
}

/**
 * At `init`, after the system's (dnd5e sets its own at its `init`, dnd5e.mjs:278): the core freezes
 * these objects before `setup` (client/game.mjs:812, `#initializeMovementActions`).
 *
 * Wraps the default animation options of each movement action. The core asks for them
 * once per segment, in path order (client/canvas/placeables/token.mjs:2124): the segment's duration
 * and easing are added there. The options given explicitly by the caller keep priority.
 */
export function installMotion() {
  const original = {};
  for ( const [action, config] of Object.entries(CONFIG.Token.movement.actions) ) {
    // No function yet: the one the core would set (client/game.mjs:825), on the declared multiplier.
    const { speedMultiplier = 1 } = config;
    const base = config.getAnimationOptions ?? (() => ({ speedMultiplier }));
    if ( typeof base !== "function" ) continue;
    original[action] = base;
    config.getAnimationOptions = function(document, ...rest) {
      const options = base.call(this, document, ...rest);
      try {
        if ( !setting("smoothMovement") || (options?.duration !== undefined) || !canvas.ready ) return options;
        const movement = document?.movement;
        if ( !movement?.passed?.waypoints?.length || (movement.state === "planned") ) return options;
        let plan = plans.get(movement);
        if ( plan === undefined ) {
          plan = buildPlan(document, movement, original);
          plans.set(movement, plan);
        }
        const step = plan?.steps[plan.next++];
        if ( !step ) return options;
        return { ...options, duration: step.duration, easing: step.easing };
      } catch(err) {
        console.error("darsh-dnd-ui | smooth movement", err);
        return options;
      }
    };
  }
}

/* -------------------------------------------- */
/*  Camera                                      */
/* -------------------------------------------- */

/** Camera response time (s): it starts and brakes gently. */
const CAMERA_SMOOTH_TIME = 0.45;
/** Maximum camera speed, in squares per second: far from the token, it takes the time it needs. */
const CAMERA_MAX_CELLS_PER_SECOND = 9;
/** Gap (world px) between the view and the last set position beyond which the player is considered to have moved the view. */
const CAMERA_USER_PAN = 2;

/** The follow in progress: only one at a time, reused when the token moves again (speed is kept, no jolt). */
let follow = null;

function stopFollow() {
  if ( !follow ) return;
  canvas.app?.ticker?.remove(follow.tick);
  follow = null;
}

/** The arrival of a movement: the last point still to be covered (an engine walk goes square by square), otherwise its destination. */
function goalOf(document, movement) {
  const last = movement.pending?.waypoints?.at(-1) ?? movement.destination;
  return document.getCenterPoint(last);
}

/**
 * At each frame. Two modes:
 * - `follow`: the view joins the DISPLAYED centre of the token (its animated position, not its destination), through a damped spring with
 *   a capped speed (core/camera.mjs);
 * - `hold`: the view is closer to the arrival than the token — it waits (braking if it was moving), the token comes
 *   towards it; as soon as the token is at least as close to the arrival as the view, the view follows it (moves forward with it, never back).
 * The follow stops when it is over, when the player moves the view themselves, or when the token disappears.
 */
function followTick() {
  const f = follow;
  if ( !f ) return;
  const object = f.document.object;
  if ( !canvas.ready || !object || object.destroyed || (f.document.parent !== canvas.scene) ) return stopFollow();
  const pivot = canvas.stage.pivot;
  if ( Math.hypot(pivot.x - f.position.x, pivot.y - f.position.y) > CAMERA_USER_PAN ) return stopFollow();
  const moving = (f.document.movement?.state === "pending") || (performance.now() - f.lastMove < 400);
  const center = object.center;
  // The token has caught up with the view (or stopped): the view follows it.
  if ( (f.mode === "hold") && (!moving || !viewAhead(f.position, center, f.goal)) ) f.mode = "follow";
  const target = (f.mode === "hold") ? f.position : center;
  const dt = Math.min(canvas.app.ticker.deltaMS / 1000, 0.1);
  const maxSpeed = canvas.grid.size * CAMERA_MAX_CELLS_PER_SECOND;
  const step = smoothDamp2D(f.position, target, f.velocity, CAMERA_SMOOTH_TIME, maxSpeed, dt);
  f.velocity = step.velocity;
  if ( Math.hypot(step.position.x - f.position.x, step.position.y - f.position.y) > 0.01 ) {
    canvas.pan({ x: step.position.x, y: step.position.y });
    // `pan` rounds and clamps the view: start again from what it actually set.
    f.position = { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y };
  }
  if ( (f.mode === "follow") && !moving && settled(f.position, center, f.velocity, { distance: 2 }) ) stopFollow();
}

/**
 * Follows the moving token (see `followTick`).
 * Player: their own tokens, whoever moves them. GM: the token they control and
 * move themselves.
 * @param {TokenDocument} document
 * @param {object} movement   The movement (`moveToken` hook).
 * @param {User} user         Who started it.
 */
export function followToken(document, movement, user) {
  if ( !setting("cameraFollow") || !canvas.ready || (document.parent !== canvas.scene) ) return;
  const object = document.object;
  if ( !object?.visible ) return;
  const mine = game.user.isGM ? (object.controlled && (user?.id === game.user.id)) : document.isOwner;
  if ( !mine ) return;
  if ( game.user.isGM && (canvas.tokens.controlled.length > 1) ) return;
  const pivot = { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y };
  const goal = goalOf(document, movement);
  if ( follow && (follow.document === document) ) {
    follow.lastMove = performance.now();
    follow.position = pivot;
    // New arrival (another click): choose again, from where the view and the token are now.
    if ( (goal.x !== follow.goal.x) || (goal.y !== follow.goal.y) ) {
      follow.goal = goal;
      follow.mode = viewAhead(pivot, object.center, goal) ? "hold" : "follow";
    }
    return;
  }
  stopFollow();
  follow = { document, goal, mode: viewAhead(pivot, object.center, goal) ? "hold" : "follow",
    position: pivot, velocity: { x: 0, y: 0 }, lastMove: performance.now(), tick: followTick };
  canvas.app.ticker.add(followTick);
}

/**
 * On the client that starts the movement: the core itself recentres the view, with a fast pan, on a controlled token
 * that moves off screen (client/canvas/placeables/token.mjs:4027-4030, `panCanvas`). When our camera follows that token,
 * this recentring is cut with the provided option (`pan: false`, passed on to the other clients with the update).
 * @param {TokenDocument} document
 * @param {object} changes
 * @param {object} options    Update options (modifiable here).
 */
export function quietCorePan(document, changes, options) {
  if ( !setting("cameraFollow") || !["x", "y"].some(k => k in changes) ) return;
  if ( options.pan !== undefined ) return;
  const object = document.object;
  if ( !object?.controlled ) return;
  if ( game.user.isGM && (canvas.tokens.controlled.length > 1) ) return;
  options.pan = false;
}

/** Stop following (scene change, scene redrawn). */
export function stopCameraFollow() {
  stopFollow();
}
