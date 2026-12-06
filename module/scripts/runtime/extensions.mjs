/**
 * The public extension API, `game.modules.get("darsh-dnd-ui").api.ext` (core/extensions.mjs, docs/EXTENSION-API.md): the API object
 * around this client's registry, and the redraw of a component when what is registered for it changes.
 */
import { createExtApi } from "../core/extensions.mjs";
import { registry } from "../adapter/extensions.mjs";
import { resolveRef } from "../adapter/items.mjs";
import { Portrait } from "../apps/portrait.mjs";
import { getBar } from "./bar.mjs";
import { getParty } from "./party.mjs";
import { getFrieze } from "./frieze.mjs";

/** Redraw a component (all of them without a name). Before `ready` there is nothing to redraw: the first draw reads the registry. */
function refresh(component = null) {
  if ( !component || (component === "bar") ) getBar()?.scheduleRender();
  if ( !component || (component === "party") ) getParty()?.scheduleRender();
  if ( !component || (component === "frieze") ) getFrieze()?.scheduleRender();
  if ( !component || (component === "portrait") ) Portrait.refreshFor(null, { flash: false });
}

/** @returns {object} the frozen `api.ext` */
export function registerExtensions() {
  registry.onChange(component => refresh(component));
  return createExtApi(registry, {
    refresh,
    resolve: ref => {
      const actor = getBar()?.actor ?? null;
      return actor ? resolveRef(actor, ref) : null;
    },
    use: (ref, { slot = null, event = null } = {}) => getBar()?.use(ref, { slot, event }) ?? false,
    choose: options => getBar()?.choose(options) ?? null,
    current: () => {
      const bar = getBar();
      const visible = !!bar?.actor && !bar.element.hidden;
      return { actor: bar?.actor ?? null, tab: visible ? (bar.shownTab ?? bar.tab) : null, visible };
    }
  });
}
