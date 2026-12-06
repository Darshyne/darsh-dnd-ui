/**
 * Éditeur partagé des onglets et zones d'un acteur. Le brouillon reste local à la fenêtre tant que le joueur ne l'enregistre.
 */
import { barEntries } from "../adapter/items.mjs";
import { layoutHost, readBarConfig, readLayout, writeBarConfig } from "../adapter/forms.mjs";
import { normalize } from "../core/layout.mjs";
import {
  BAR_CATEGORIES, BAR_COSTS, BAR_GROUPS, defaultBarConfig, normalizeBarConfig, normalizeLimit, spellPreset, zoneEntries
} from "../core/bar-config.mjs";
import { MODULE_ID, loc } from "../shared.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const clone = value => JSON.parse(JSON.stringify(value));

export class BarConfig extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ddu-bar-config",
    classes: ["ddu-bar-config", "das-themed"],
    window: { title: "DDU.BarConfig.Title", resizable: true, icon: "fa-solid fa-table-cells" },
    position: { width: 900, height: 720 }
  };

  constructor(actor=null, options={}) {
    super(options);
    this.actor = actor;
    this.host = actor ? layoutHost(actor) : null;
    this.collapsedZones = new Set();
    this.#load();
  }

  #load() {
    const raw = this.host ? readBarConfig(this.host) : null;
    this.base = raw ? clone(raw) : null;
    this.baseSignature = JSON.stringify(raw ?? null);
    this.draft = normalizeBarConfig(raw);
    this.barLayout = this.host ? normalize(readLayout(this.host)) : null;
    this.selectedTab ??= this.draft.tabs[0]?.id ?? "default";
  }

  get title() {
    return loc("BarConfig.Title", { name: this.actor?.name ?? "" });
  }

  #editable() {
    return !!this.host?.host && (game.user.isGM || this.host.host.isOwner);
  }

  #tabLabel(tab) {
    if ( tab.label?.startsWith("BarConfig.") ) return loc(tab.label);
    if ( tab.label ) return tab.label;
    if ( tab.id === "default" ) return loc("Bar.Tab.default");
    if ( ["common", "class", "items", "passives", "custom"].includes(tab.id) ) return loc(`Bar.Tab.${tab.id}`);
    return loc("BarConfig.NewTab");
  }

  #zonePreview(zone) {
    if ( zone.mode !== "auto" ) return loc("BarConfig.ManualPreview");
    const matches = zoneEntries(barEntries(this.actor, { withCosts: zone.costs.length > 0 }), zone);
    if ( !matches.length ) return loc("BarConfig.NoMatches");
    const names = matches.slice(0, 3).map(entry => entry.name).join(", ");
    const rest = matches.length > 3 ? ` ${loc("BarConfig.More", { n: matches.length - 3 })}` : "";
    return loc("BarConfig.Preview", { n: matches.length, names, rest });
  }

  #zoneCard(tab, zone, index) {
    const disabled = !this.#editable();
    const automatic = zone.mode === "auto";
    const zoneKey = `${tab.id}:${zone.id}`;
    const zoneName = ["common", "class", "items", "passives", "custom"].includes(zone.id)
      ? loc(`Bar.Tab.${zone.id}`) : loc("BarConfig.ZoneName");
    const data = `data-tab="${esc(tab.id)}" data-zone="${esc(zone.id)}"`;
    const checked = (field, values, value, label) => `<label class="ddu-bar-config__check">
      <input type="checkbox" data-part="${field}" data-tab="${esc(tab.id)}" data-zone="${esc(zone.id)}" value="${esc(value)}"
        ${values.includes(value) ? "checked" : ""} ${disabled ? "disabled" : ""}>${esc(label)}</label>`;
    const categories = BAR_CATEGORIES.map(value => checked("category", zone.categories, value, loc(`BarConfig.Category.${value}`))).join("");
    const levels = Array.from({ length: 10 }, (_, level) => checked("level", zone.levels, level, loc(level ? "Bar.SpellLevel" : "Bar.Cantrip", { level }))).join("");
    const costs = BAR_COSTS.map(value => checked("cost", zone.costs, value, loc(`Bar.Filter.${value}`))).join("");
    const groupOptions = BAR_GROUPS.map(value => `<option value="${value}" ${zone.group === value ? "selected" : ""}>${esc(loc(`BarConfig.Group.${value}`))}</option>`).join("");
    const collapsed = this.collapsedZones.has(zoneKey);
    const toggleLabel = esc(loc(collapsed ? "BarConfig.ExpandZone" : "BarConfig.CollapseZone"));
    const modeFields = `<label>${esc(loc("BarConfig.Mode"))}<select data-part="mode" ${data} ${disabled ? "disabled" : ""}>
            <option value="manual" ${!automatic ? "selected" : ""}>${esc(loc("BarConfig.Manual"))}</option>
            <option value="auto" ${automatic ? "selected" : ""}>${esc(loc("BarConfig.Automatic"))}</option>
          </select></label>
          <label>${esc(loc("BarConfig.ZoneWidth"))}<input type="number" min="1" max="24" step="1" data-part="columns"
            ${data} value="${zone.columns ?? ""}" placeholder="${esc(loc("BarConfig.DefaultWidth"))}" ${disabled ? "disabled" : ""}></label>`;
    const orderFields = `<label>${esc(loc("BarConfig.Grouping"))}<select data-part="group" ${data} ${disabled ? "disabled" : ""}>${groupOptions}</select></label>
          <label class="ddu-bar-config__check" data-tooltip="${esc(loc("BarConfig.SortHint"))}" title="${esc(loc("BarConfig.SortHint"))}">
            <input type="checkbox" data-part="sort" ${data} ${zone.sort ? "checked" : ""} ${disabled ? "disabled" : ""}>
            ${esc(loc("BarConfig.Sort"))}<i class="fa-solid fa-circle-info" aria-hidden="true"></i>
          </label>
          <label>${esc(loc("BarConfig.Limit"))}<input type="number" min="1" max="99" step="1" data-part="limit"
            ${data} value="${zone.limit ?? ""}" placeholder="${esc(loc("BarConfig.NoLimit"))}" ${disabled ? "disabled" : ""}></label>`;
    const filters = automatic ? `<fieldset><legend>${esc(loc("BarConfig.Categories"))}</legend>
          <div class="ddu-bar-config__checks ddu-bar-config__checks--categories">${categories}</div></fieldset>
        <fieldset><legend>${esc(loc("BarConfig.Costs"))}</legend><div class="ddu-bar-config__checks">${costs}</div></fieldset>
        ${zone.categories.includes("spells") ? `<fieldset><legend>${esc(loc("BarConfig.SpellLevels"))}</legend>
          <div class="ddu-bar-config__checks">${levels}</div></fieldset>` : ""}
        <div class="ddu-bar-config__zone-options">${orderFields}</div>` : "";
    return `<article class="ddu-bar-config__zone${collapsed ? " is-collapsed" : ""}" data-zone-card="${esc(zone.id)}" data-zone-key="${esc(zoneKey)}">
      <header class="ddu-bar-config__zone-header">
        <button type="button" class="ddu-bar-config__icon ddu-bar-config__toggle" data-action="toggleZone" ${data}
          aria-expanded="${collapsed ? "false" : "true"}" aria-label="${toggleLabel}" data-tooltip="${toggleLabel}">
          <i class="fa-solid fa-chevron-right ddu-bar-config__chevron" aria-hidden="true"></i></button>
        <input type="text" maxlength="40" value="${esc(zone.label ?? "")}" placeholder="${esc(zoneName)}"
          aria-label="${esc(loc("BarConfig.ZoneName"))}" data-part="zoneLabel" ${data} ${disabled ? "disabled" : ""}>
        <button type="button" class="ddu-bar-config__icon" data-action="zoneUp" ${data} ${index === 0 || disabled ? "disabled" : ""}
          aria-label="${esc(loc("BarConfig.MoveUp"))}" data-tooltip="${esc(loc("BarConfig.MoveUp"))}"><i class="fa-solid fa-arrow-up"></i></button>
        <button type="button" class="ddu-bar-config__icon" data-action="zoneDown" ${data} ${index === tab.zones.length - 1 || disabled ? "disabled" : ""}
          aria-label="${esc(loc("BarConfig.MoveDown"))}" data-tooltip="${esc(loc("BarConfig.MoveDown"))}"><i class="fa-solid fa-arrow-down"></i></button>
        <button type="button" class="ddu-bar-config__icon" data-action="removeZone" ${data} ${tab.zones.length < 2 || disabled ? "disabled" : ""}
          aria-label="${esc(loc("BarConfig.RemoveZone"))}" data-tooltip="${esc(loc("BarConfig.RemoveZone"))}"><i class="fa-solid fa-trash"></i></button>
      </header>
      ${collapsed ? "" : `<div class="ddu-bar-config__zone-body">
        <div class="ddu-bar-config__zone-options">${modeFields}${automatic ? "" : orderFields}</div>
        ${filters}
        <p class="ddu-bar-config__preview">${esc(this.#zonePreview(zone))}</p>
      </div>`}
    </article>`;
  }

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "ddu-bar-config__content";
    if ( !this.actor ) {
      const actors = [...(game.actors ?? [])].filter(actor => ["character", "npc"].includes(actor.type)
        && (game.user.isGM || actor.isOwner));
      root.innerHTML = `<p>${esc(loc("BarConfig.SelectActor"))}</p>
        <select data-part="actor"><option value="">${esc(loc("BarConfig.SelectActor"))}</option>
          ${actors.map(actor => `<option value="${esc(actor.id)}">${esc(actor.name)}</option>`).join("")}</select>`;
      return root;
    }

    const tab = this.draft.tabs.find(entry => entry.id === this.selectedTab) ?? this.draft.tabs[0];
    this.selectedTab = tab?.id ?? "default";
    const writable = this.#editable();
    const tabList = this.draft.tabs.map((entry, index) => `<div class="ddu-bar-config__tab-row${entry.id === tab?.id ? " is-active" : ""}${entry.enabled ? "" : " is-disabled"}">
      <button type="button" class="ddu-bar-config__tab-select" data-action="selectTab" data-tab="${esc(entry.id)}"
        aria-current="${entry.id === tab?.id ? "page" : "false"}">${esc(this.#tabLabel(entry))}</button>
      <button type="button" class="ddu-bar-config__icon" data-action="tabUp" data-tab="${esc(entry.id)}" ${index === 0 || !writable ? "disabled" : ""}
        aria-label="${esc(loc("BarConfig.MoveUp"))}" data-tooltip="${esc(loc("BarConfig.MoveUp"))}"><i class="fa-solid fa-arrow-up"></i></button>
      <button type="button" class="ddu-bar-config__icon" data-action="tabDown" data-tab="${esc(entry.id)}" ${index === this.draft.tabs.length - 1 || !writable ? "disabled" : ""}
        aria-label="${esc(loc("BarConfig.MoveDown"))}" data-tooltip="${esc(loc("BarConfig.MoveDown"))}"><i class="fa-solid fa-arrow-down"></i></button>
    </div>`).join("");
    const zones = (tab?.zones ?? []).map((entry, index) => this.#zoneCard(tab, entry, index)).join("");
    const checked = value => tab?.enabled === value ? "checked" : "";
    root.innerHTML = `<div class="ddu-bar-config__layout">
      <nav class="ddu-bar-config__sidebar" aria-label="${esc(loc("BarConfig.Tab"))}">
        <div class="ddu-bar-config__tab-list">${tabList}</div>
        <button type="button" data-action="spellPreset" ${writable ? "" : "disabled"}>${esc(loc("BarConfig.AddSpellsPreset"))}</button>
        <button type="button" data-action="addTab" ${writable ? "" : "disabled"}><i class="fa-solid fa-plus"></i> ${esc(loc("BarConfig.NewTab"))}</button>
      </nav>
      <section class="ddu-bar-config__main">
      <div class="ddu-bar-config__toolbar">
        <label>${esc(loc("BarConfig.TabName"))}<input type="text" maxlength="40" data-part="tabLabel"
          value="${esc(tab?.label?.startsWith("BarConfig.") ? this.#tabLabel(tab) : (tab?.label ?? ""))}"
          placeholder="${esc(this.#tabLabel(tab ?? {}))}" ${writable ? "" : "disabled"}></label>
        <label class="ddu-bar-config__check"><input type="checkbox" data-part="enabled" ${checked(true)} ${writable ? "" : "disabled"}>
          ${esc(loc("BarConfig.Enabled"))}</label>
        <button type="button" data-action="resetTab" ${!tab?.builtin || !writable ? "disabled" : ""}>${esc(loc("BarConfig.ResetTab"))}</button>
        <button type="button" data-action="removeTab" ${tab?.builtin || !writable ? "disabled" : ""}>${esc(loc("BarConfig.RemoveTab"))}</button>
      </div>
      <p class="hint">${esc(loc("BarConfig.Hint"))}</p>
      <section class="ddu-bar-config__zones">${zones}</section>
      <button type="button" data-action="addZone" ${writable ? "" : "disabled"}>${esc(loc("BarConfig.AddZone"))}</button>
      </section>
      </div>
      <footer class="ddu-bar-config__actions">
        <button type="button" data-action="save" ${writable ? "" : "disabled"}>${esc(loc("BarConfig.Save"))}</button>
        <button type="button" data-action="cancel">${esc(loc("BarConfig.Cancel"))}</button>
      </footer>`;
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    const el = this.element.querySelector(".ddu-bar-config__content");
    el.querySelector("[data-part=actor]")?.addEventListener("change", event => {
      this.actor = game.actors.get(event.currentTarget.value) ?? null;
      this.host = this.actor ? layoutHost(this.actor) : null;
      this.selectedTab = null;
      this.#load();
      this.render();
    });
    el.addEventListener("change", event => this.#change(event));
    el.addEventListener("click", event => this.#action(event).catch(error => {
      ui.notifications.error(error.message);
      console.error(`${MODULE_ID} | bar config`, error);
    }));
  }

  #change(event) {
    const target = event.target;
    const part = target.dataset.part;
    if ( !part || ["actor", "tab"].includes(part) ) return;
    const tab = this.draft.tabs.find(entry => entry.id === (target.dataset.tab ?? this.selectedTab));
    if ( !tab ) return;
    if ( part === "tabLabel" ) tab.label = target.value.slice(0, 40);
    else if ( part === "enabled" ) {
      if ( !target.checked && !this.draft.tabs.some(entry => entry.id !== tab.id && entry.enabled) ) {
        target.checked = true;
        return ui.notifications.warn(loc("BarConfig.LastTab"));
      }
      tab.enabled = target.checked;
    }
    else {
      const zone = tab.zones.find(entry => entry.id === target.dataset.zone);
      if ( !zone ) return;
      if ( part === "zoneLabel" ) zone.label = target.value.slice(0, 40);
      else if ( part === "mode" ) zone.mode = target.value;
      else if ( part === "group" ) zone.group = target.value;
      else if ( part === "sort" ) zone.sort = target.checked;
      else if ( part === "columns" ) zone.columns = target.value === "" ? null : Math.max(1, Math.min(24, Number(target.value) || 1));
    else if ( part === "limit" ) zone.limit = target.value === "" ? null : normalizeLimit(Math.trunc(Number(target.value)) || 1);
      else if ( ["category", "level", "cost"].includes(part) ) {
        const key = { category: "categories", level: "levels", cost: "costs" }[part];
        const value = part === "level" ? Number(target.value) : target.value;
        const next = new Set(zone[key]);
        if ( target.checked ) next.add(value);
        else next.delete(value);
        zone[key] = [...next].sort((a, b) => typeof a === "number" ? a - b : String(a).localeCompare(String(b)));
      }
    }
    this.render();
  }

  async #action(event) {
    const button = event.target.closest("[data-action]");
    if ( !button ) return;
    const action = button.dataset.action;
    const tab = this.draft.tabs.find(entry => entry.id === (button.dataset.tab ?? this.selectedTab));
    if ( action === "selectTab" && tab ) {
      this.selectedTab = tab.id;
      return this.render();
    }
    if ( action === "toggleZone" && tab ) {
      const key = `${tab.id}:${button.dataset.zone}`;
      if ( !this.collapsedZones.delete(key) ) this.collapsedZones.add(key);
      return this.render();
    }
    if ( action === "cancel" ) return this.close();
    if ( action === "save" ) return this.#save();
    if ( action === "addTab" ) {
      const id = this.#newId("tab");
      this.draft.tabs.push({ id, label: "", enabled: true, builtin: false, view: false,
        zones: [{ id: `${id}_zone`, cellKey: `zone_${id}`, mode: "manual", categories: [], levels: [], costs: [], sort: true, group: "none", columns: null }] });
      this.selectedTab = id;
      return this.render();
    }
    if ( action === "spellPreset" ) {
      const base = this.#newId("spells");
      const preset = spellPreset(base);
      preset.zones[0].id = `${base}_zone`;
      preset.zones[0].cellKey = `zone_${base}`;
      this.draft.tabs.push(preset);
      this.selectedTab = preset.id;
      return this.render();
    }
    if ( action === "resetTab" && tab?.builtin ) {
      const defaults = defaultBarConfig().tabs.find(entry => entry.id === tab.id);
      if ( !defaults ) return;
      const yes = await foundry.applications.api.DialogV2.confirm({
        classes: ["das-themed"], window: { title: loc("BarConfig.ResetTab") },
        content: `<p>${esc(loc("BarConfig.ResetTabConfirm", { name: this.#tabLabel(tab) }))}</p>`,
        rejectClose: false
      });
      if ( !yes ) return;
      const index = this.draft.tabs.indexOf(tab);
      this.draft.tabs[index] = clone(defaults);
      return this.render();
    }
    if ( action === "removeTab" && tab && !tab.builtin ) {
      const hasCells = tab.zones.some(zone => (this.barLayout?.cells?.[zone.cellKey] ?? []).some(Boolean)
        || (this.barLayout?.zoneOrder?.[zone.cellKey] ?? []).length > 0);
      const yes = await foundry.applications.api.DialogV2.confirm({
        classes: ["das-themed"], window: { title: loc("BarConfig.RemoveTab") },
        content: `<p>${esc(loc(hasCells ? "BarConfig.RemoveTabConfirmContent" : "BarConfig.RemoveTabConfirm", { name: this.#tabLabel(tab) }))}</p>`,
        rejectClose: false
      });
      if ( !yes ) return;
      this.draft.tabs = this.draft.tabs.filter(entry => entry.id !== tab.id);
      this.selectedTab = this.draft.tabs[0]?.id ?? "default";
      return this.render();
    }
    if ( action === "addZone" && tab ) {
      const id = this.#newId("zone");
      tab.zones.push({ id, cellKey: `zone_${id}`, mode: "manual", categories: [], levels: [], costs: [], sort: true, group: "none", columns: null });
      return this.render();
    }
    if ( action === "removeZone" && tab ) {
      const zone = tab.zones.find(entry => entry.id === button.dataset.zone);
      if ( !zone || tab.zones.length < 2 ) return;
      const hasCells = (this.barLayout?.cells?.[zone.cellKey] ?? []).some(Boolean)
        || (this.barLayout?.zoneOrder?.[zone.cellKey] ?? []).length > 0;
      const yes = await foundry.applications.api.DialogV2.confirm({
        classes: ["das-themed"], window: { title: loc("BarConfig.RemoveZone") },
        content: `<p>${esc(loc(hasCells ? "BarConfig.RemoveZoneConfirmContent" : "BarConfig.RemoveZoneConfirm"))}</p>`,
        rejectClose: false
      });
      if ( !yes ) return;
      tab.zones = tab.zones.filter(entry => entry.id !== zone.id);
      return this.render();
    }
    if ( action === "tabUp" || action === "tabDown" ) {
      const index = this.draft.tabs.indexOf(tab);
      const next = index + (action === "tabUp" ? -1 : 1);
      if ( (index < 0) || (next < 0) || (next >= this.draft.tabs.length) ) return;
      [this.draft.tabs[index], this.draft.tabs[next]] = [this.draft.tabs[next], this.draft.tabs[index]];
      return this.render();
    }
    if ( action === "zoneUp" || action === "zoneDown" ) {
      const index = tab.zones.findIndex(entry => entry.id === button.dataset.zone);
      const next = index + (action === "zoneUp" ? -1 : 1);
      if ( (index < 0) || (next < 0) || (next >= tab.zones.length) ) return;
      [tab.zones[index], tab.zones[next]] = [tab.zones[next], tab.zones[index]];
      return this.render();
    }
  }

  #newId(prefix) {
    let id;
    do { id = `${prefix}_${foundry.utils.randomID(12)}`; }
    while ( this.draft.tabs.some(tab => tab.id === id || tab.zones.some(zone => zone.id === id)) );
    return id;
  }

  async #save() {
    if ( !this.#editable() ) throw new Error(loc("BarConfig.ReadOnly"));
    if ( !this.draft.tabs.some(tab => tab.enabled) ) throw new Error(loc("BarConfig.LastTab"));
    const current = readBarConfig(this.host);
    if ( JSON.stringify(current ?? null) !== this.baseSignature ) throw new Error(loc("BarConfig.Changed"));
    const next = normalizeBarConfig(this.draft);
    await writeBarConfig(this.host, next);
    this.base = clone(next);
    this.baseSignature = JSON.stringify(next);
    this.draft = normalizeBarConfig(next);
    this.bar?.scheduleRender?.();
    ui.notifications.info(loc("BarConfig.Saved"));
  }
}
