/**
 * dnd5e 6 reading of an actor for the portraits. Fields checked in the vendored dnd5e 6 source
 * (Foundry dnd5e-automation/references/dnd5e-6/src):
 * - HP: system.attributes.hp.{value, effectiveMax, temp, bloodied} (canvas/token.mjs:188,
 *   data/actor/character.mjs:60 — `bloodied` = threshold in %, not persisted);
 * - death saves: system.attributes.death.{success, failure}
 *   (data/actor/templates/attributes.mjs:664).
 */
import { readHealth } from "../core/health.mjs";

/** Normalised health of an actor (null if it has no HP: vehicle without HP, group…). */
export function healthOf(actor) {
  const hp = actor?.system?.attributes?.hp;
  if ( !hp ) return null;
  return readHealth({ value: hp.value, max: hp.effectiveMax ?? hp.max, temp: hp.temp, bloodied: hp.bloodied });
}

/** Death saves, only for a character at 0 HP and not dead. */
export function deathSavesOf(actor) {
  if ( actor?.type !== "character" ) return null;
  if ( (actor.system.attributes.hp?.value ?? 1) > 0 || isDead(actor) ) return null;
  const death = actor.system.attributes.death ?? {};
  return { success: death.success ?? 0, failure: death.failure ?? 0 };
}

export function isDead(actor) {
  return !!actor?.statuses?.has(CONFIG.specialStatusEffects.DEFEATED ?? "dead");
}

/**
 * Effects whose icon shows, with the core's rule for token icons
 * (canvas/placeables/token.mjs:1869-1871): `showIcon` ALWAYS, or CONDITIONAL and temporary.
 * ⚠️ V14: `Actor#temporaryEffects` is no longer enough — a condition without duration (Poisoned, Prone) is no longer
 * "temporary" (`ActiveEffect#isTemporary` = duration or `expiry`, documents/active-effect.mjs:225).
 */
export function iconEffectsOf(actor) {
  const SHOW = CONST.ACTIVE_EFFECT_SHOW_ICON;
  return (actor?.appliedEffects ?? []).filter(e => e.img
    && ((e.showIcon === SHOW.ALWAYS) || ((e.showIcon === SHOW.CONDITIONAL) && e.isTemporary)));
}

/**
 * A wildcard path (`token_cultist*.png`): not an image, a family of images. The server resolves it with `minimatch` on the file
 * name (dist/files/local.mjs, `getFiles` with `wildcard`). The `?` of a web address (`…/alara.Token.webp?1769616851745`,
 * The Forge, Tokenizer) is a parameter, not a pattern: it does not count.
 */
function isWildcard(src) {
  if ( !src ) return false;
  const path = /^https?:\/\//i.test(src) ? src.split("?")[0] : src;
  return /[*?]/.test(path);
}

/**
 * §66 (issue #12): image of the token actually placed. A prototype with a random image (`randomImg`, wildcard path) only keeps the
 * pattern; the drawn image only exists on the placed token (`Actor#getTokenDocument`, client/documents/actor.mjs:342-349). Order: the
 * given token, that of an unlinked actor (`Actor#token`, actor.mjs:177), then — random prototype only — a token of the actor on the
 * displayed scene, the controlled one first. Never a pattern: null, and the caller takes the actor's image.
 */
function tokenImageOf(actor, token) {
  const proto = actor?.prototypeToken;
  const protoSrc = proto?.texture?.src ?? "";
  let placed = token ?? actor?.token ?? null;
  // `randomImg` checked on a path without a pattern (a Tokenizer PC): the prototype image stays good, only the placed token is preferred.
  if ( !placed && actor && (proto?.randomImg || isWildcard(protoSrc)) ) {
    placed = canvas.tokens?.controlled.find(t => t.actor === actor)?.document
      ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  }
  const src = placed?.texture?.src || protoSrc;
  return (src && !isWildcard(src)) ? src : null;
}

/** Portrait image: the actor's (character art) or the token's, according to the setting. */
export function portraitImage(actor, token, prefer = "actor") {
  const tokenImg = tokenImageOf(actor, token);
  const actorImg = actor?.img;
  const isDefault = !actorImg || actorImg === CONST.DEFAULT_TOKEN || actorImg.includes("mystery-man");
  if ( prefer === "token" ) return tokenImg || actorImg;
  return isDefault ? (tokenImg || actorImg) : actorImg;
}

/** HP display policy for this client: exact if they can see the sheet, otherwise the world's. */
export function healthPolicyFor(actor, worldPolicy) {
  if ( game.user.isGM ) return "exact";
  if ( actor?.testUserPermission(game.user, "OBSERVER") ) return "exact";
  return worldPolicy;
}

/** Side colour from the token's disposition ("secret" seen as hostile by players). */
export function sideOf(token) {
  const D = CONST.TOKEN_DISPOSITIONS;
  switch ( token?.disposition ) {
    case D.FRIENDLY: return "friendly";
    case D.NEUTRAL: return "neutral";
    case D.SECRET: return game.user.isGM ? "secret" : "hostile";
    case D.HOSTILE: return "hostile";
    default: return "friendly";
  }
}

/**
 * §58 (issue #8): sound played for the whole table after an HP adjustment from the Bar. Foundry core sounds
 * (public/sounds/), like those of the engine (its core/action-feedback.mjs): a hit, a clear note for healing, a duller
 * one for temporary HP.
 */
const HP_SOUNDS = {
  damage: "sounds/combat/epic-turn-1hit.ogg",
  heal: "sounds/doors/magic/unlock.ogg",
  temp: "sounds/doors/magic/lock.ogg"
};

/**
 * §58 (issue #8): damage, healing or temporary HP, by hand, through the dnd5e API — never by writing the HP. A number passed to
 * `applyDamage` is applied raw (`options.ignore ??= true`: neither resistance nor immunity, documents/actor/actor.mjs:790-793);
 * temporary HP go first, healing stops at the maximum (actor.mjs:798); `dnd5e.preApplyDamage` passes (actor.mjs:818),
 * where the engine reads 0 HP, death and death save failures. Temporary HP: `applyTempHP` only keeps the highest
 * (actor.mjs:1061). The floating number on the token is drawn by dnd5e on each client (`onUpdateHP`,
 * data/actor/templates/attributes.mjs:698); the sound is broadcast here. The actor's owner only.
 * @returns {Promise<boolean>} true if the HP changed.
 */
export async function adjustHP(actor, { kind, value }={}) {
  const hp = actor?.system?.attributes?.hp;
  if ( !hp || !actor.isOwner || !(value > 0) ) return false;
  const before = [hp.value, hp.temp];
  if ( kind === "damage" ) await actor.applyDamage(value);
  else if ( kind === "heal" ) await actor.applyDamage(-value);
  else if ( kind === "temp" ) await actor.applyTempHP(value);
  else return false;
  const after = actor.system.attributes.hp;
  const changed = (after.value !== before[0]) || (after.temp !== before[1]);
  if ( changed ) foundry.audio.AudioHelper.play({ src: HP_SOUNDS[kind], volume: 0.8, loop: false }, true)?.catch?.(() => {});
  return changed;
}
