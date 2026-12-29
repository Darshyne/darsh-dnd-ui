/**
 * Token images that are videos (2026-11-13, journal §64): a token texture can be a `.webm` (DAS · Animations 0.15.0
 * puts an animated JB2A asset on summons; a GM can set one themselves). An `<img>` tag does not read a video: it
 * shows up broken. Pure: the list of extensions comes from the core (`CONST.VIDEO_FILE_EXTENSIONS`, common/constants.mjs:1654), passed
 * by the adapter.
 */

/**
 * Does the path designate a video? Same rule as the core (`VideoHelper.hasVideoExtension`,
 * client/helpers/media/video-helper.mjs:100): the extension, followed or not by a `?…` query, case-insensitive.
 * @param {string} src
 * @param {string[]} extensions   e.g. ["m4v", "mp4", "ogv", "webm"]
 */
export function isVideoSrc(src, extensions) {
  if ( !src || (typeof src !== "string") || !extensions?.length ) return false;
  const path = src.split(/[?#]/)[0].toLowerCase();
  return extensions.some(ext => path.endsWith(`.${String(ext).toLowerCase()}`));
}

/**
 * What an `<img>` tag must show for `src`: the image itself; for a video, its thumbnail (first frame, already
 * computed) if it exists, otherwise the fallback image (the actor's portrait), otherwise nothing.
 * @param {object} args
 * @param {string} args.src
 * @param {string[]} args.extensions
 * @param {string|null} [args.thumb]      thumbnail already computed for this video
 * @param {string|null} [args.fallback]   still fallback image
 * @returns {{ src: string|null, video: boolean }}  `video`: the thumbnail will have to be computed (if `thumb` was missing)
 */
export function stillFor({ src, extensions, thumb = null, fallback = null }) {
  if ( !isVideoSrc(src, extensions) ) return { src: src || fallback || null, video: false };
  if ( thumb ) return { src: thumb, video: false };
  const still = isVideoSrc(fallback, extensions) ? null : (fallback || null);
  return { src: still, video: true };
}
