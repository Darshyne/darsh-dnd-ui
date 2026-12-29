/**
 * Hook router: a single Foundry listener per hook, the features register on it in
 * the order of their registration. An error in one does not stop the following ones.
 */
import { log } from "../shared.mjs";

const routes = new Map();

/**
 * @param {string} hook     Name of the Foundry hook.
 * @param {string} name     Name of the feature (logs, inspection).
 * @param {Function} fn
 */
export function route(hook, name, fn) {
  let list = routes.get(hook);
  if ( !list ) {
    list = [];
    routes.set(hook, list);
    Hooks.on(hook, (...args) => {
      for ( const r of list ) {
        try { r.fn(...args); }
        catch(err) { log.error(`${hook} → ${r.name}`, err); }
      }
    });
  }
  list.push({ name, fn });
}

/** Who listens to what, in order. */
export function listRoutes() {
  return Object.fromEntries([...routes].map(([hook, list]) => [hook, list.map(r => r.name)]));
}
