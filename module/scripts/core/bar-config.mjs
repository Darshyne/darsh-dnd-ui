/**
 * Configuration partagée des onglets et zones de la Barre. Les références et les gestes restent dans layout.mjs ;
 * ce fichier décrit la sélection, le regroupement et l'ordre de présentation.
 */
export const BAR_CATEGORIES = Object.freeze(["common", "weapons", "features", "passives", "items", "spells"]);
export const BAR_COSTS = Object.freeze(["action", "bonus", "reaction"]);
export const BAR_GROUPS = Object.freeze(["none", "category", "class", "level"]);

const copy = value => JSON.parse(JSON.stringify(value));
const safeId = value => (typeof value === "string") && /^[A-Za-z0-9_-]{1,48}$/.test(value);

function zone(id, cellKey, mode, categories, { sort=true, group="none", levels=[], costs=mode === "auto" ? [...BAR_COSTS] : [], limit=null }={}) {
  return { id, cellKey, label: "", mode, categories, levels, costs, sort, group, columns: null, limit };
}

function builtin(id, { enabled=true, zones=[], view=false }={}) {
  return { id, label: "", enabled, builtin: true, view, zones };
}

export function defaultBarConfig() {
  // Zones automatiques, comme la Barre d'origine : chaque onglet montre ce qui s'y range, sans case vide ; tous les coûts cochés.
  return {
    version: 1,
    tabs: [
      builtin("default", { view: true, zones: [
        zone("common", "common", "auto", ["common", "weapons"], { sort: false }),
        zone("class", "class", "auto", ["features", "spells"], { group: "class" }),
        zone("items", "items", "auto", ["items"], { limit: 4 })
      ] }),
      builtin("common", { zones: [zone("common", "tab_common", "auto", ["common", "weapons"], { sort: false })] }),
      builtin("class", { zones: [zone("class", "tab_class", "auto", ["features", "spells"], { group: "class" })] }),
      builtin("items", { zones: [zone("items", "tab_items", "auto", ["items"])] }),
      builtin("passives", { zones: [zone("passives", "tab_passives", "auto", ["passives"])] }),
      builtin("custom", { zones: [zone("custom", "custom", "manual", [], { sort: false })] })
    ]
  };
}

function normalizeZone(raw, fallbackId) {
  if ( !raw || typeof raw !== "object" ) return null;
  const id = safeId(raw.id) ? raw.id : fallbackId;
  const mode = ["legacy", "manual", "auto"].includes(raw.mode) ? raw.mode : "manual";
  const categories = Array.isArray(raw.categories) ? [...new Set(raw.categories.filter(x => BAR_CATEGORIES.includes(x)))] : [];
  const levels = Array.isArray(raw.levels) ? [...new Set(raw.levels.filter(x => Number.isInteger(x) && x >= 0 && x <= 9))].sort((a, b) => a - b) : [];
  const costs = Array.isArray(raw.costs) ? [...new Set(raw.costs.filter(x => BAR_COSTS.includes(x)))] : [];
  return {
    id,
    cellKey: safeId(raw.cellKey) ? raw.cellKey : `zone_${id}`,
    label: String(raw.label ?? "").slice(0, 40),
    mode,
    categories,
    levels,
    costs,
    sort: raw.sort !== false,
    group: BAR_GROUPS.includes(raw.group) ? raw.group : "none",
    columns: Number.isInteger(raw.columns) ? Math.max(1, Math.min(24, raw.columns)) : null,
    limit: normalizeLimit(raw.limit)
  };
}

/** Nombre maximal d'objets affichés dans une zone : entier de 1 à 99, ou null (sans limite). */
export function normalizeLimit(value) {
  return Number.isInteger(value) ? Math.max(1, Math.min(99, value)) : null;
}

/** Les références que la zone affiche, coupées à sa limite. */
export function limitedRefs(refs, zoneConfig) {
  const limit = normalizeLimit(zoneConfig?.limit);
  return limit ? refs.slice(0, limit) : refs;
}

/**
 * Complète les configurations plus anciennes sans toucher à leurs cases. Une disposition qui n'a pas encore
 * de configuration garde les conteneurs historiques ; seuls l'ordre de présentation et les séparateurs changent.
 */
export function normalizeBarConfig(raw) {
  const defaults = defaultBarConfig();
  if ( !raw || typeof raw !== "object" || !Array.isArray(raw.tabs) ) return defaults;
  const supplied = new Map(raw.tabs.filter(t => t && typeof t.id === "string").map(t => [t.id, t]));
  const tabs = defaults.tabs.map(base => {
    const saved = supplied.get(base.id);
    if ( !saved ) return copy(base);
    const zones = Array.isArray(saved.zones) ? saved.zones.map((candidate, index) => {
      const baseZone = base.zones.find(zone => zone.id === candidate?.id);
      const normalized = normalizeZone(candidate, baseZone?.id ?? `zone${index + 1}`);
      if ( normalized && baseZone ) {
        normalized.cellKey = baseZone.cellKey;
        // Configuration enregistrée avant la limite : la zone intégrée reprend la sienne par défaut.
        if ( !("limit" in candidate) ) normalized.limit = baseZone.limit;
      }
      return normalized;
    }).filter(Boolean) : copy(base.zones);
    if ( !zones.length ) zones.push(copy(base.zones[0]));
    const zoneIds = new Set();
    for ( const zone of zones ) {
      if ( zoneIds.has(zone.id) ) zone.id = `${zone.id}_${zoneIds.size + 1}`;
      zoneIds.add(zone.id);
    }
    return { ...base, label: String(saved.label ?? base.label).slice(0, 40), enabled: saved.enabled !== false, zones };
  });
  const tabIds = new Set(tabs.map(t => t.id));
  for ( const saved of raw.tabs ) {
    if ( !saved || !safeId(saved.id) || tabIds.has(saved.id) || saved.builtin ) continue;
    const zones = Array.isArray(saved.zones) ? saved.zones.map((z, i) => normalizeZone(z, `zone${i + 1}`)).filter(Boolean) : [];
    if ( !zones.length ) continue;
    const ids = new Set();
    for ( const z of zones ) {
      if ( ids.has(z.id) ) z.id = `${z.id}_${ids.size + 1}`;
      ids.add(z.id);
    }
    tabs.push({ id: saved.id, label: String(saved.label ?? "").slice(0, 40), enabled: saved.enabled !== false,
      builtin: false, view: false, zones });
    tabIds.add(saved.id);
  }
  const positions = new Map(raw.tabs.map((tab, index) => [tab?.id, index]));
  const defaultsOrder = new Map(defaults.tabs.map((tab, index) => [tab.id, index]));
  tabs.sort((a, b) => (positions.get(a.id) ?? (raw.tabs.length + (defaultsOrder.get(a.id) ?? tabs.length)))
    - (positions.get(b.id) ?? (raw.tabs.length + (defaultsOrder.get(b.id) ?? tabs.length))));
  if ( !tabs.some(tab => tab.enabled) && tabs[0] ) tabs[0].enabled = true;
  return { version: 1, tabs };
}

export function visibleTabs(config) {
  return normalizeBarConfig(config).tabs.filter(tab => tab.enabled);
}

export function tabById(config, id) {
  return normalizeBarConfig(config).tabs.find(tab => tab.id === id) ?? null;
}

/** Filtre de coût effectif : tous les coûts cochés (ou aucun) ne filtrent rien — une incantation d'une minute reste. */
export function costFilter(zoneConfig) {
  const costs = zoneConfig?.costs ?? [];
  return BAR_COSTS.every(cost => costs.includes(cost)) ? [] : costs;
}

export function zoneEntries(entries, zoneConfig) {
  if ( zoneConfig.mode !== "auto" ) return [];
  const costs = costFilter(zoneConfig);
  return entries.filter(entry => {
    if ( !zoneConfig.categories.includes(entry.category) ) return false;
    if ( entry.category === "spells" && zoneConfig.levels.length && !zoneConfig.levels.includes(entry.level) ) return false;
    if ( costs.length && !costs.includes(entry.cost) ) return false;
    return true;
  });
}

/** Une projection stable par identifiant, triée à l'affichage sans déplacer les références enregistrées. */
export function orderedRefs(refs, entries, sort, locale=undefined) {
  const unique = [...new Set(refs)];
  if ( !sort ) return unique;
  const byRef = new Map(entries.map(entry => [entry.ref, entry]));
  const compareNames = new Intl.Collator(locale, { sensitivity: "base", numeric: true }).compare;
  return unique.sort((left, right) => {
    const a = byRef.get(left);
    const b = byRef.get(right);
    if ( !a || !b ) return left.localeCompare(right);
    if ( a.category === "spells" && b.category === "spells" ) {
      return (a.level - b.level) || compareNames(a.name, b.name) || left.localeCompare(right);
    }
    if ( a.category === "spells" ) return 1;
    if ( b.category === "spells" ) return -1;
    return compareNames(a.name, b.name) || left.localeCompare(right);
  });
}

export function groupedRefs(refs, entries, group) {
  if ( group === "none" ) return [{ id: "all", refs }];
  const byRef = new Map(entries.map(entry => [entry.ref, entry]));
  const buckets = new Map();
  for ( const ref of refs ) {
    const entry = byRef.get(ref);
    let id;
    if ( group === "class" ) id = entry?.category === "spells" ? "spells" : "features";
    else if ( group === "level" ) id = entry?.category === "spells" ? `level-${entry.level}` : (entry?.category ?? "other");
    else id = entry?.category ?? "other";
    const list = buckets.get(id) ?? [];
    list.push(ref);
    buckets.set(id, list);
  }
  const groups = [...buckets];
  if ( group === "category" ) {
    const rank = new Map(BAR_CATEGORIES.map((category, index) => [category, index]));
    groups.sort(([a], [b]) => (rank.get(a) ?? BAR_CATEGORIES.length) - (rank.get(b) ?? BAR_CATEGORIES.length));
  }
  return groups.map(([id, refs]) => ({ id, refs }));
}

export function spellPreset(tabId="spells") {
  const id = safeId(tabId) ? tabId : "spells";
  return {
    id, label: "BarConfig.SpellsPreset", enabled: true, builtin: false, view: false,
    zones: [zone(`zone_${id}`, `zone_${id}`, "auto", ["spells"], { sort: true, group: "level",
      levels: [1, 2, 3, 4, 5, 6, 7, 8, 9] })]
  };
}
