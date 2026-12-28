/**
 * Layout step A3a (journal §95, request #47): the « Disposition de l'interface » mode, pure part. The mode edits a draft of each
 * component's size (the existing `scale*` settings) and resting opacity (A2's `fade*` settings); nothing is written before
 * "Save", and "Cancel" throws the draft away. Pure: no Foundry global.
 */
import { FADE_CHOICES, FADE_INHERIT } from "./scale.mjs";

/** The three components, their size setting and their opacity setting. */
export const LAYOUT_PARTS = Object.freeze([
  { part: "bar", scaleKey: "scaleBar", fadeKey: "fadeBar" },
  { part: "party", scaleKey: "scaleParty", fadeKey: "fadeParty" },
  { part: "frieze", scaleKey: "scaleFrieze", fadeKey: "fadeFrieze" }
]);

/** Same range as the `scale*` settings (settings.mjs; a test keeps both equal). */
export const SCALE_RANGE = Object.freeze({ min: 50, max: 150, step: 5 });

/** Every setting the mode may write. */
export const LAYOUT_KEYS = Object.freeze(LAYOUT_PARTS.flatMap(p => [p.scaleKey, p.fadeKey]));

/**
 * A draft of the settings the mode edits, from their current values (unknown keys are left out).
 * @param {Record<string, unknown>} values
 * @returns {Record<string, number|string>}
 */
export function draftFrom(values) {
  const draft = {};
  for ( const { scaleKey, fadeKey } of LAYOUT_PARTS ) {
    draft[scaleKey] = clampScale(values?.[scaleKey]);
    draft[fadeKey] = FADE_CHOICES.includes(String(values?.[fadeKey])) ? String(values[fadeKey]) : FADE_INHERIT;
  }
  return draft;
}

/** A size in the settings' range, on its step; 100 when unreadable. */
export function clampScale(percent) {
  const p = Number(percent);
  if ( !Number.isFinite(p) ) return 100;
  const stepped = Math.round(p / SCALE_RANGE.step) * SCALE_RANGE.step;
  return Math.min(SCALE_RANGE.max, Math.max(SCALE_RANGE.min, stepped));
}

/** One step up (+1) or down (-1) in size. */
export function stepScale(percent, direction) {
  return clampScale(clampScale(percent) + (Math.sign(direction) * SCALE_RANGE.step));
}

/**
 * Layout step A3b: the size a resize handle gives. The component's displayed size at the start of the drag grows by the drag
 * distance on each side it grows from (2 for a centred component: the Bar and the Strip across, the Party up and down), and the
 * setting follows in the same proportion, so the factor of "Adapter à la fenêtre" cancels out. Same steps and bounds as − / +.
 * @param {number} startPercent   The setting at the start of the drag.
 * @param {number} startSize      The displayed width (Bar, Strip) or height (Party) at the start, in pixels.
 * @param {number} delta          The pointer's distance from its start along that axis, in pixels (right or down: larger).
 * @param {number} [sides=2]      How many sides the component grows from.
 * @returns {number}
 */
export function scaleFromDrag(startPercent, startSize, delta, sides = 2) {
  const size = Number(startSize);
  if ( !(size > 0) || !Number.isFinite(Number(delta)) ) return clampScale(startPercent);
  return clampScale((clampScale(startPercent) * (size + (sides * Number(delta)))) / size);
}

/**
 * One step up or down in resting opacity. From "inherit", the step starts at the general setting's value.
 * @param {string} value             A choice of FADE_CHOICES.
 * @param {number} direction         +1 or -1.
 * @param {number} generalPercent    The general `fadeOpacity` setting (10 to 100).
 * @returns {string}                 A percentage choice (never "inherit").
 */
export function stepFade(value, direction, generalPercent) {
  const numbers = FADE_CHOICES.filter(c => c !== FADE_INHERIT).map(Number);
  const start = value === FADE_INHERIT ? Number(generalPercent) : Number(value);
  const base = Number.isFinite(start) ? start : 100;
  const target = base + (Math.sign(direction) * 5);
  const nearest = numbers.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  return String(nearest);
}

/**
 * What "Save" writes: the keys whose draft value differs from the value at the opening of the mode.
 * @returns {Array<[string, number|string]>}
 */
export function layoutChanges(initial, draft) {
  return LAYOUT_KEYS.filter(k => String(initial?.[k]) !== String(draft?.[k])).map(k => [k, draft[k]]);
}

/** #47: how many sample entries a stand-in holds (portraits for the Party, combatants for the Strip). */
export const SAMPLE_COUNT = 5;

/**
 * #47: the components the layout mode shows as stand-ins: switched on by their settings, yet not drawn (no combat, no party
 * member, no character). One switched off by a setting gets none: the user chose not to see it, and a place stored for it
 * would suggest it will appear.
 * @param {Record<string, {enabled: boolean, drawn: boolean}>} state   By part (`bar`, `party`, `frieze`).
 * @returns {string[]}
 */
export function standInParts(state) {
  return LAYOUT_PARTS.map(p => p.part).filter(part => !!state?.[part]?.enabled && !state[part].drawn);
}
