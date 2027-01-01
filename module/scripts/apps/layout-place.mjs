/**
 * Layout steps A4–A5 (#47), moved out of apps/layout-mode.mjs (no behaviour change) to make room for magnets that slide along their
 * edge: placing each component at its stored position, inside the allowed zone of this window.
 */
import { POSITION_PARTS, allowedZone, alongFrom, boxOffset, clampCentre, fromFraction, middleOf, slideAxis, slideOffset, stripStart } from "../core/layout-position.mjs";

const FREE = "ddu-free";

/** Puts each component at its free position, kept inside the allowed zone; one without gets Foundry's own flow back. */
export function placeComponents(positions) {
  const view = { width: window.innerWidth, height: window.innerHeight };
  const zone = currentZone();
  for ( const part of POSITION_PARTS ) {
    const element = document.querySelector(`.ddu-${part}`);
    if ( !element ) continue;
    const style = element.style;
    style.removeProperty("--ddu-slide");
    if ( part === "frieze" ) fitStrip(element, positions?.frieze && (positions.frieze.along === undefined) ? zone : topZone(zone));
    if ( positions?.[part]?.along !== undefined ) {    // #47: glued to its edge, slid along it
      element.classList.remove(FREE);
      style.removeProperty("--ddu-free-left");
      style.removeProperty("--ddu-free-top");
      style.setProperty("--ddu-slide", `${slidePixels(element, part, positions[part].along, zone)}px`);
      continue;
    }
    if ( !positions?.[part] ) {
      element.classList.remove(FREE);
      style.removeProperty("--ddu-free-left");
      style.removeProperty("--ddu-free-top");
      if ( part === "frieze" ) style.setProperty("--ddu-slide", `${slidePixels(element, part, 0, zone)}px`);    // #55: centred in the zone
      continue;
    }
    // Put at 0, 0 first: the box shows its size out of the flow and where its containing block starts, and that block's scale
    // (Bar and Strip sit in Foundry's `#ui-middle`, transformed by the UI scale).
    element.classList.add(FREE);
    style.setProperty("--ddu-free-left", "0px");
    style.setProperty("--ddu-free-top", "0px");
    const r = element.getBoundingClientRect();
    if ( !r.width ) continue;
    const size = { width: r.width, height: r.height };
    const centre = clampCentre(fromFraction(positions[part], view), size, zone);
    const { left, top } = boxOffset(centre, size, { x: r.left, y: r.top }, element.offsetWidth ? r.width / element.offsetWidth : 1);
    style.setProperty("--ddu-free-left", `${left}px`);
    style.setProperty("--ddu-free-top", `${top}px`);
  }
}

/**
 * Issue #55: the Strip's maximum width, `--ddu-strip-room`: the width of its zone, in the Strip's own pixels (inside Foundry's
 * UI scale).
 */
function fitStrip(element, zone) {
  const { width } = element.getBoundingClientRect();
  if ( !width ) return;
  element.style.setProperty("--ddu-strip-room", `${Math.floor((zone.right - zone.left) / (width / element.offsetWidth))}px`);
}

/** The box of a component in Foundry's flow (no free position, no slide), on its slide's axis. */
function flowBox(element, part) {
  element.classList.remove(FREE);
  element.style.removeProperty("--ddu-slide");
  const r = element.getBoundingClientRect();
  return slideAxis(part) === "y" ? { start: r.top, end: r.bottom, scale: r.height / (element.offsetHeight || r.height || 1) }
    : { start: r.left, end: r.right, scale: r.width / (element.offsetWidth || r.width || 1) };
}

/** #55: the zone of the Strip glued to the top: the list of scenes is there too, and would hide the round number. */
function topZone(zone) {
  const scenes = [...document.querySelectorAll("#scene-navigation .scene, #scene-navigation-expand")].map(e => e.getBoundingClientRect().right);
  return { ...zone, left: Math.min(zone.right, Math.max(zone.left, ...scenes)) };
}

const axisOf = (zone, part) => (slideAxis(part) === "y" ? { start: zone.top, end: zone.bottom } : { start: zone.left, end: zone.right });

/** #47: the slide in the element's own pixels (`translate` is inside Foundry's UI scale, like a free position). */
function slidePixels(element, part, along, zone) {
  const box = flowBox(element, part);
  const offset = part === "frieze" ? stripStart(along, box.end - box.start, axisOf(topZone(zone), part)) - box.start
    : slideOffset(along, box, axisOf(zone, part));
  return offset / (box.scale || 1);
}

/** #47: the share `along` that puts a component's centre at `centre` (a drag inside its magnet's band). */
export function alongAt(part, centre) {
  const element = document.querySelector(`.ddu-${part}`);
  if ( !element ) return 0;
  if ( part === "frieze" ) {    // #55: the place of its centre
    const range = axisOf(topZone(currentZone()), part);
    return alongFrom(centre.x, middleOf(range), range);
  }
  const box = flowBox(element, part);
  return alongFrom(slideAxis(part) === "y" ? centre.y : centre.x, box, axisOf(currentZone(), part));
}

/** The allowed zone of this window: between the scene controls and the sidebar (core/layout-position.mjs). */
export function currentZone() {
  const rectOf = id => document.getElementById(id)?.getBoundingClientRect();
  return allowedZone({ width: window.innerWidth, height: window.innerHeight, controlsRight: rectOf("scene-controls")?.right,
    sidebarLeft: rectOf("sidebar")?.left });
}
