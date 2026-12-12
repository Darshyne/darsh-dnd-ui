/**
 * Layout steps A4–A5 (#47), moved out of apps/layout-mode.mjs (no behaviour change) to make room for magnets that slide along their
 * edge: placing each component at its stored position, inside the allowed zone of this window.
 */
import { POSITION_PARTS, allowedZone, boxOffset, clampCentre, fromFraction } from "../core/layout-position.mjs";

const FREE = "ddu-free";

/** Puts each component at its free position, kept inside the allowed zone; one without gets Foundry's own flow back. */
export function placeComponents(positions) {
  const view = { width: window.innerWidth, height: window.innerHeight };
  const zone = currentZone();
  for ( const part of POSITION_PARTS ) {
    const element = document.querySelector(`.ddu-${part}`);
    if ( !element ) continue;
    const style = element.style;
    if ( !positions?.[part] ) {
      element.classList.remove(FREE);
      style.removeProperty("--ddu-free-left");
      style.removeProperty("--ddu-free-top");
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

/** The allowed zone of this window: between the scene controls and the sidebar (core/layout-position.mjs). */
export function currentZone() {
  const rectOf = id => document.getElementById(id)?.getBoundingClientRect();
  return allowedZone({ width: window.innerWidth, height: window.innerHeight, controlsRight: rectOf("scene-controls")?.right,
    sidebarLeft: rectOf("sidebar")?.left });
}
