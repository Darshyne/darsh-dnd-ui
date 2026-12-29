/**
 * Thumbnails of video tokens (see core/media.mjs). A video never goes into an `<img>` tag: a still image is put there,
 * the first frame of the video computed once by the core — like its own combat tracker
 * (`CombatTracker#_getCombatantThumbnail`, client/applications/sidebar/tabs/combat-tracker.mjs:148) — through
 * `game.video.createThumbnail` (client/helpers/media/video-helper.mjs:190), which keeps it in `game.video.thumbs`.
 * No `<video>` tag: twenty combatants would make twenty video decoders for 60 px cards.
 */
import { stillFor, isVideoSrc } from "../core/media.mjs";

const SIZE = 200;
/** @type {Map<string, Promise<string|null>>} thumbnails being computed, only once per video */
const pending = new Map();

function extensions() {
  return Object.keys(CONST.VIDEO_FILE_EXTENSIONS ?? {});
}

export function isVideo(src) {
  return isVideoSrc(src, extensions());
}

function cachedThumb(src) {
  return game.video?.thumbs?.get(src) ?? null;
}

/** Computes (once) the thumbnail of a video; null if the core cannot (no canvas, missing file). */
export function thumbnailOf(src) {
  const done = cachedThumb(src);
  if ( done ) return Promise.resolve(done);
  if ( !pending.has(src) ) {
    pending.set(src, Promise.resolve()
      .then(() => game.video.createThumbnail(src, { width: SIZE, height: SIZE }))
      .catch(err => { console.warn(`darsh-dnd-ui | thumbnail failed for ${src}`, err); return null; })
      .finally(() => pending.delete(src)));
  }
  return pending.get(src);
}

/**
 * Still source right away (for an HTML template): the image, the already computed thumbnail or the fallback image. Starts the computation of
 * the thumbnail if it is missing; `onReady(thumb)` is called when it arrives.
 * @param {string} src
 * @param {string|null} fallback
 * @param {(thumb: string) => void} [onReady]
 */
export function stillSrc(src, fallback = null, onReady = null) {
  const r = stillFor({ src, extensions: extensions(), thumb: isVideo(src) ? cachedThumb(src) : null, fallback });
  if ( r.video ) thumbnailOf(src).then(t => { if ( t ) onReady?.(t); });
  return r.src ?? "";
}

/**
 * Sets the still image of `src` in an `<img>` tag; for a video, the fallback image first, then the thumbnail as soon as it is
 * ready — if the tag is still waiting for this video (`data-video`).
 * @param {HTMLImageElement} img
 * @param {string} src
 * @param {string|null} fallback
 */
export function setStill(img, src, fallback = null) {
  if ( isVideo(src) ) img.dataset.video = src;
  else delete img.dataset.video;
  const still = stillSrc(src, fallback, thumb => {
    if ( img.dataset.video === src ) img.src = thumb;
  });
  if ( img.getAttribute("src") !== still ) {
    if ( still ) img.src = still;
    else img.removeAttribute("src");
  }
}
