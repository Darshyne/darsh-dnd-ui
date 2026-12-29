/**
 * §62 (issue #9): the Bar tab remembered per character, on this client. Pure: the memory is an object
 * `{ [character key]: tab }` kept in the hidden client setting `barTabs`.
 */
import { TABS } from "./layout.mjs";

/** All the Bar's tabs: the default view, the generated tabs, Custom. */
export const BAR_TABS = Object.freeze(["default", ...TABS, "custom"]);

/**
 * The tab to show when the Bar switches to this character.
 * @param {object} memory     The `barTabs` setting.
 * @param {string|null} key   The character's key (id of the actor carrying the layout).
 * @param {boolean} enabled   The setting "Se souvenir de l'onglet choisi".
 * @returns {{tab: string, stale: boolean}}  stale: the remembered value is no longer a tab (to be forgotten).
 */
export function rememberedTab(memory, key, enabled) {
  if ( !enabled || !key ) return { tab: "default", stale: false };
  const saved = memory?.[key];
  if ( saved === undefined || saved === null ) return { tab: "default", stale: false };
  if ( !BAR_TABS.includes(saved) ) return { tab: "default", stale: true };
  return { tab: saved, stale: false };
}

/**
 * The memory after a tab choice. The default view is not written (it is the absence of a choice): the key is removed.
 * @returns {object}  A new object; the memory received is not modified.
 */
export function rememberTab(memory, key, tab) {
  const next = { ...(memory ?? {}) };
  if ( !key ) return next;
  if ( (tab === "default") || !BAR_TABS.includes(tab) ) delete next[key];
  else next[key] = tab;
  return next;
}
