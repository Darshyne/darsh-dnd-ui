/**
 * Bar slots: back to the short tooltip once Alt is released (Combat UI §80, calliban's report, 2026-12-01).
 * A slot hovered with Alt held swaps its `data-tooltip-html` for the full one and keeps the short one in
 * `data-short-tooltip` (apps/bar-tooltips.mjs `showFull`). Releasing Alt must put the short one back on EVERY slot visited, not
 * only on the one under the mouse. A slot muted while a drawer is open (apps/bar-popups.mjs `#muteTooltips`) keeps its tooltip
 * in `data-ddu-muted` (JSON): the short one goes there, so the drawer's closing does not bring the full one back.
 * Pure: works on `dataset`-like objects (camelCase keys), no DOM.
 */

/**
 * Put the short tooltip back on each slot that holds a full one.
 * @param {Iterable<object>} datasets   The slots' `dataset` objects.
 * @returns {object[]}                  The datasets that changed.
 */
export function restoreShortTooltips(datasets) {
  const changed = [];
  for ( const data of datasets ) {
    const short = data?.shortTooltip;
    if ( short === undefined ) continue;
    if ( data.dduMuted !== undefined ) {
      let saved;
      try { saved = JSON.parse(data.dduMuted); } catch { continue; }
      if ( !("tooltipHtml" in saved) || (saved.tooltipHtml === short) ) continue;
      saved.tooltipHtml = short;
      data.dduMuted = JSON.stringify(saved);
      changed.push(data);
      continue;
    }
    if ( data.tooltipHtml === short ) continue;
    data.tooltipHtml = short;
    changed.push(data);
  }
  return changed;
}
