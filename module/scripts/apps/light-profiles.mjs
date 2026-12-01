import { loc } from "../shared.mjs";

const esc = value => foundry.utils.escapeHTML(String(value ?? ""));
const label = key => loc(`LightProfiles.${key}`);
const localize = key => game.i18n.localize(key);
const itemImg = "icons/svg/item-bag.svg";
const WINDOW_ID = "ddu-light-configuration";
const fresh = { units: "ft", bright: 20, dim: 40, angle: 360, color: "#ffb56b", animation: { type: "torch", speed: 2, intensity: 2 } };
const option = (value, name, selected) => `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(name)}</option>`;
const button = (action, text, icon) => `<button type="button" class="das-button ghost" data-light-action="${action}">
  <i class="fa-solid ${icon}" aria-hidden="true"></i> ${esc(label(text))}</button>`;
const minutesLabel = minutes => {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(Math.floor(minutes % 60)).padStart(2, "0")}`;
};

function tabs(rows, active = rows[0][0]) {
  const nav = rows.map(([id, title]) =>
    `<button type="button" class="das-settings__module${id === active ? " on" : ""}" role="tab"
      data-light-tab="${id}" aria-selected="${id === active}">${esc(label(title))}</button>`).join("");
  const panels = rows.map(([id, , content]) =>
    `<section role="tabpanel" data-light-panel="${id}"${id === active ? "" : " hidden"}>${content}</section>`).join("");
  return `<div class="ddu-light-editor-tabs" role="tablist">${nav}</div>${panels}`;
}

function bindTabs(root) {
  const tablist = root.querySelector("[role=tablist]");
  tablist?.addEventListener("click", event => {
    const tab = event.target.closest("[data-light-tab]");
    if ( !tab ) return;
    for ( const button of tablist.querySelectorAll("[data-light-tab]") ) {
      button.setAttribute("aria-selected", String(button === tab));
      button.classList.toggle("on", button === tab);
    }
    for ( const panel of root.querySelectorAll("[data-light-panel]") ) panel.hidden = panel.dataset.lightPanel !== tab.dataset.lightTab;
  });
}

function bindAction(root, action, callback) {
  root.querySelector(`[data-light-action="${action}"]`)?.addEventListener("click", callback);
}

function picture(item) {
  return `<img src="${esc(item?.img ?? itemImg)}" width="32" height="32" alt="">`;
}

function droppedItem(event) {
  const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  return data.type === "Item" && data.uuid ? fromUuid(data.uuid) : null;
}

function bindDrop(element, accept) {
  element.addEventListener("dragover", event => event.preventDefault());
  element.addEventListener("drop", async event => {
    event.preventDefault();
    event.stopPropagation();
    try {
      const item = await droppedItem(event);
      if ( item && element.isConnected ) accept(item);
    } catch ( error ) { ui.notifications.error(error.message); }
  });
}

async function pickCompendiumItem() {
  const browser = globalThis.dnd5e?.applications?.CompendiumBrowser;
  if ( browser?.selectOne ) {
    const uuid = await browser.selectOne({ filters: { locked: { documentClass: "Item" } } });
    return uuid ? fromUuid(uuid) : null;
  }
  ui.sidebar.changeTab("compendium", "primary");
  ui.notifications.info(label("DragFromCompendium"));
  return null;
}

const numberField = (key, value, min = 0, max = "", step = "any") =>
  `<label>${label(key)} <input type="number" name="${key}" min="${min}" max="${max}" step="${step}" value="${esc(value)}"></label>`;

const rangeField = (key, value, min, max, step, unit = "") =>
  `<label><span>${esc(label(key))}</span><span class="ddu-light-range">
    <input type="range" name="${key}" min="${min}" max="${max}" step="${step}" value="${esc(value)}" data-unit="${unit}">
    <output data-value-for="${key}"></output></span></label>`;

function appearanceOf(profile) {
  const color = profile.color ?? "#ffb56b";
  return profile.appearance ?? { bright: { color, alpha: profile.alpha ?? 0.5 }, dim: { color, alpha: profile.alpha ?? 0.5 } };
}

function appearanceFields(profile) {
  const style = appearanceOf(profile);
  const fields = ["Bright", "Dim"].map(key => {
    const { color, alpha } = style[key.toLowerCase()];
    return `<fieldset><legend>${esc(label(`${key}Appearance`))}</legend>
      <label>${label("Color")} <input type="color" name="${key}Color" value="${esc(color)}"></label>
      ${rangeField(`${key}Alpha`, alpha, 0, 1, 0.01, "%")}</fieldset>`;
  }).join("");
  return `<div class="ddu-light-appearance">
    <div class="ddu-light-preview" role="img" aria-label="${esc(label("Preview"))}"></div>
    <div class="ddu-profile-fields">${fields}</div></div>`;
}

function configFields(id, profile, item) {
  const duration = profile.burn ? profile.burn.value * { second: 1, minute: 60, hour: 3600 }[profile.burn.units] / 60 : "";
  const animation = profile.animation?.type ?? "";
  const animations = Object.entries(CONFIG.Canvas.lightAnimations).map(([key, data]) =>
    option(key, localize(data.label), animation));
  return `<div class="ddu-light-item" data-profile-item>
      <span data-item-label>${picture(item)} ${esc(item?.name ?? label("DropItem"))}</span>
      ${button("pick-profile-item", "Compendium", "fa-book-open")}
    </div>
    <div class="ddu-profile-fields">
      <label>${label("Identifier")} <input name="Identifier" required value="${esc(id)}"></label>
      <label>${label("Units")} <select name="Units">${["ft", "m"].map(unit => option(unit, unit, profile.units)).join("")}</select></label>
      ${numberField("Bright", profile.bright)}${numberField("Dim", profile.dim)}
      ${numberField("Angle", profile.angle ?? 360, 1, 360)}
      <label>${label("Animation")} <select name="Animation">${option("", label("NoAnimation"), animation)}${animations.join("")}</select></label>
      ${rangeField("Speed", profile.animation?.speed ?? 2, 0, 10, 1)}${rangeField("Intensity", profile.animation?.intensity ?? 2, 1, 10, 1)}
      ${numberField("Duration", duration)}
      <label>${label("Hood")} <input type="checkbox" name="Hood"${profile.hooded ? " checked" : ""}></label>
      ${numberField("HoodBright", profile.hooded?.bright ?? 0)}${numberField("HoodDim", profile.hooded?.dim ?? 5)}
    </div>`;
}

function fuelFields(groups, profile, iconFor) {
  const selected = profile.fuelGroups ?? (profile.fuel === "oil" ? ["oil"] : []);
  const boxes = groups.map(group => `<label><input type="checkbox" name="FuelGroup" value="${esc(group.id)}"
      ${selected.includes(group.id) ? "checked" : ""}> ${picture(iconFor(group.items[0]))}
      <span>${esc(group.name)} · ${minutesLabel(group.minutes)}</span></label>`);
  if ( !profile.fuelGroups && profile.fuel && profile.fuel !== "oil" ) {
    boxes.push(`<label><input type="checkbox" name="LegacyFuel" checked> ${esc(profile.fuel)}</label>`);
  }
  return `<div class="ddu-fuel-items">${boxes.join("")}</div>`;
}

function parseProfile(form, item, original) {
  const value = key => String(form.get(key) ?? "").trim();
  const number = key => Number(value(key));
  const bright = { color: value("BrightColor"), alpha: number("BrightAlpha") };
  const dim = { color: value("DimColor"), alpha: number("DimAlpha") };
  const profile = { units: value("Units"), bright: number("Bright"), dim: number("Dim"), angle: number("Angle"),
    color: bright.color, alpha: bright.alpha, appearance: { bright, dim } };
  if ( item ) profile.item = item;
  if ( value("Animation") ) profile.animation = { type: value("Animation"), speed: number("Speed"), intensity: number("Intensity") };
  if ( number("Duration") > 0 ) profile.burn = { value: number("Duration"), units: "minute" };
  const groups = form.getAll("FuelGroup");
  if ( groups.length || !form.has("LegacyFuel") ) profile.fuelGroups = groups;
  else if ( original.fuel ) profile.fuel = original.fuel;
  if ( form.has("Hood") ) profile.hooded = { bright: number("HoodBright"), dim: number("HoodDim") };
  return { id: value("Identifier"), profile };
}

function bindPreview(root) {
  const preview = root.querySelector(".ddu-light-preview");
  const input = key => root.querySelector(`[name=${key}]`).value;
  const render = () => {
    const bright = Number(input("Bright"));
    const dim = Math.max(bright, Number(input("Dim")));
    preview.style.setProperty("--profile-bright-radius", `${dim > 0 ? 90 * bright / dim : 0}%`);
    preview.style.setProperty("--profile-bright", `color-mix(in srgb, ${input("BrightColor")} ${100 * Number(input("BrightAlpha"))}%, transparent)`);
    preview.style.setProperty("--profile-dim", `color-mix(in srgb, ${input("DimColor")} ${100 * Number(input("DimAlpha"))}%, transparent)`);
    preview.style.setProperty("--profile-angle", `${Number(input("Angle"))}deg`);
  };
  root.addEventListener("input", render);
  render();
}

function profileName(entry) {
  const key = `LightProfiles.Source.${entry.id}`;
  return entry.profile.item?.name ?? (game.i18n.has(`DDU.${key}`) ? loc(key) : entry.id);
}

function restoreForm(form, saved) {
  if ( !saved ) return;
  for ( const input of form.elements ) {
    if ( !input.name ) continue;
    if ( input.type === "checkbox" ) input.checked = saved.getAll(input.name).includes(input.value);
    else if ( saved.has(input.name) ) input.value = saved.get(input.name);
  }
}

function updateRanges(form) {
  for ( const input of form.querySelectorAll("input[type=range]") ) {
    const output = form.querySelector(`[data-value-for="${input.name}"]`);
    output.value = input.dataset.unit === "%" ? `${Math.round(Number(input.value) * 100)}%` : input.value;
  }
}

function fuelEditor(group) {
  return `<div class="ddu-profile-fields">
    <label>${label("FuelName")} <input name="Name" required value="${esc(group?.name)}"></label>
    ${numberField("Duration", group?.minutes ?? 60, 1)}
    </div>
    <div class="ddu-light-item" data-fuel-drop><span>${esc(label("DropFuel"))}</span>
      ${button("pick-fuel", "Compendium", "fa-book-open")}</div>
    <ul class="ddu-light-list" data-fuel-items></ul>`;
}

async function standardItemIndex() {
  const pack = game.packs.get("dnd5e.equipment24");
  if ( !pack ) return new Map();
  try {
    const index = await pack.getIndex({ fields: ["system.identifier"] });
    return new Map(Array.from(index, entry => [entry.system?.identifier, entry]));
  } catch {
    return new Map();
  }
}

const { ApplicationV2 } = foundry.applications.api;

class LightConfiguration extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: WINDOW_ID,
    classes: ["das-screen", "das-themed", "das-settings", "ddu-light-manager"],
    window: { title: "DDU.LightProfiles.Title", icon: "fa-solid fa-lightbulb", resizable: true },
    position: { width: 900, height: 660 }
  };

  #api;
  #section = "sources";
  #selected = { sources: null, fuel: null };
  #drafts = { sources: new Map(), fuel: new Map() };
  #index;
  #standardItems = new Map();
  #current = null;

  constructor(api) {
    super();
    this.#api = api;
    this.#index = standardItemIndex();
  }

  #saveDraft() {
    const form = this.element?.querySelector(".ddu-light-edit-form");
    if ( form && this.#current ) {
      this.#current.form = new FormData(form);
      this.#current.tab = form.querySelector('[data-light-tab][aria-selected="true"]')?.dataset.lightTab;
    }
  }

  async _renderHTML() {
    const profiles = this.#api.listProfiles();
    const groups = this.#api.listFuelGroups();
    const sources = this.#section === "sources";
    const rows = sources ? profiles : groups;
    this.#standardItems = await this.#index;
    const iconFor = item => item?.img ? item : (this.#standardItems.get(item?.identifier) ?? item);
    let id = this.#selected[this.#section];
    if ( id !== "" && !rows.some(entry => entry.id === id) ) id = rows[0]?.id ?? "";
    this.#selected[this.#section] = id;
    const entry = rows.find(row => row.id === id);
    const drafts = this.#drafts[this.#section];
    if ( !drafts.has(id) ) {
      drafts.set(id, { item: entry?.profile?.item ?? null, items: [...(entry?.items ?? [])] });
    }
    const draft = drafts.get(id);
    this.#current = draft;
    const name = sources ? (entry ? profileName(entry) : label("New")) : (entry?.name ?? label("NewFuel"));
    const profile = entry?.profile ?? fresh;
    const list = rows.map(row => {
      const item = sources ? iconFor(row.profile.item ?? { identifier: row.id }) : iconFor(row.items[0]);
      const name = sources ? profileName(row) : row.name;
      return `<button type="button" class="das-settings__tab${row.id === id ? " on" : ""}" data-light-entry="${esc(row.id)}"
        aria-current="${row.id === id}">${picture(item)}<span>${esc(name)}</span>
        ${sources ? "" : `<small>${minutesLabel(row.minutes)}</small>`}</button>`;
    }).join("");

    const profileItem = draft.item ?? (entry ? { ...iconFor({ identifier: entry.id }), name } : null);
    const editor = sources ? tabs([
      ["appearance", "Appearance", appearanceFields(profile)],
      ["configuration", "Configuration", configFields(id, profile, profileItem)],
      ["accepted-fuel", "AcceptedFuel", fuelFields(groups, profile, iconFor)]
    ], draft.tab ?? (entry ? "appearance" : "configuration")) : fuelEditor(entry);

    const root = document.createElement("div");
    root.className = "das-settings__body ddu-light-layout";
    root.innerHTML = `
      <nav class="das-settings__modules" role="tablist">
        <button type="button" class="das-settings__module${sources ? " on" : ""}" role="tab" data-light-section="sources" aria-selected="${sources}">
          <i class="fa-solid fa-lightbulb" aria-hidden="true"></i> ${esc(label("Sources"))}</button>
        <button type="button" class="das-settings__module${sources ? "" : " on"}" role="tab" data-light-section="fuel" aria-selected="${!sources}">
          <i class="fa-solid fa-flask" aria-hidden="true"></i> ${esc(label("Fuels"))}</button>
      </nav>
      <div class="das-settings__main">
        <nav class="ddu-light-sidebar">${list}
          <button type="button" class="das-settings__tab ddu-light-new${id ? "" : " on"}" data-light-entry="" aria-current="${!id}">
            <i class="fa-solid fa-plus" aria-hidden="true"></i><span>${esc(label(sources ? "New" : "NewFuel"))}</span></button>
        </nav>
        <section class="das-settings__content ddu-light-editor">
          <h2>${picture(sources ? profileItem : iconFor(draft.items[0]))}<span>${esc(name)}</span></h2>
          <form id="${WINDOW_ID}-form" class="ddu-light-edit-form" novalidate>${editor}</form>
        </section>
      </div>
      <footer class="das-settings__footer">
        ${sources && entry?.custom ? button("reset-profile", "Reset", "fa-rotate-left") : ""}
        <span class="spacer"></span>
        <button type="button" class="das-button ghost" data-light-action="close">${esc(localize("Close"))}</button>
        <button type="submit" class="das-button" form="${WINDOW_ID}-form"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> ${esc(localize("Save"))}</button>
      </footer>`;
    restoreForm(root.querySelector("form"), draft.form);
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    const root = this.element;
    const draft = this.#current;
    const section = this.#section;
    const id = this.#selected[section];
    const form = root.querySelector(".ddu-light-edit-form");
    const go = (nextSection, nextId) => {
      if ( nextSection === this.#section && nextId === this.#selected[nextSection] ) return;
      this.#saveDraft();
      this.#section = nextSection;
      this.#selected[nextSection] = nextId;
      this.render();
    };
    for ( const button of root.querySelectorAll("[data-light-section]") ) button.addEventListener("click", () => {
      const next = button.dataset.lightSection;
      go(next, this.#selected[next]);
    });
    for ( const button of root.querySelectorAll("[data-light-entry]") ) {
      button.addEventListener("click", () => go(section, button.dataset.lightEntry));
    }

    bindAction(root, "close", () => this.close());
    bindAction(root, "reset-profile", async () => {
      try {
        await this.#api.setProfile(id, null);
        this.#drafts.sources.delete(id);
        await this.render();
      } catch ( error ) { ui.notifications.error(error.message); }
    });

    if ( section === "sources" ) {
      bindTabs(form);
      bindPreview(form);
      form.addEventListener("input", () => updateRanges(form));
      updateRanges(form);
      this.#bindSource(form, draft);
    } else this.#bindFuel(form, draft);

    form.addEventListener("submit", event => {
      event.preventDefault();
      void this.#persist(form, section, id, draft);
    });
  }

  #bindSource(form, draft) {
    const zone = form.querySelector("[data-profile-item]");
    const accept = document => {
      const item = this.#api.itemReference(document);
      if ( !item ) return;
      draft.item = item;
      if ( zone.isConnected ) {
        zone.querySelector("[data-item-label]").innerHTML = `${picture(item)} ${esc(item.name)}`;
        form.querySelector("[name=Identifier]").value = item.identifier;
      } else {
        draft.form ??= new FormData(form);
        draft.form.set("Identifier", item.identifier);
      }
    };
    bindDrop(zone, accept);
    bindAction(form, "pick-profile-item", () => pickCompendiumItem().then(accept).catch(error => ui.notifications.error(error.message)));
  }

  #bindFuel(form, draft) {
    const list = form.querySelector("[data-fuel-items]");
    const render = () => {
      list.innerHTML = draft.items.map((item, index) => `<li>${picture(item.img ? item : this.#standardItems.get(item.identifier))}<span>${esc(item.name)}</span>
        <button type="button" data-remove-fuel="${index}" aria-label="${esc(label("RemoveFuelItem"))}"><i class="fa-solid fa-trash"></i></button></li>`).join("");
    };
    const accept = document => {
      const item = this.#api.itemReference(document);
      if ( !item || draft.items.some(existing => existing.uuid ? existing.uuid === item.uuid : existing.identifier === item.identifier) ) return;
      draft.items.push(item);
      if ( list.isConnected ) render();
    };
    list.addEventListener("click", event => {
      const remove = event.target.closest("[data-remove-fuel]");
      if ( remove ) { draft.items.splice(Number(remove.dataset.removeFuel), 1); render(); }
    });
    bindDrop(form.querySelector("[data-fuel-drop]"), accept);
    bindAction(form, "pick-fuel", () => pickCompendiumItem().then(accept).catch(error => ui.notifications.error(error.message)));
    render();
  }

  async #persist(form, section, id, draft) {
    const invalid = form.querySelector("input:invalid, select:invalid");
    if ( invalid ) {
      const panel = invalid.closest("[data-light-panel]");
      if ( panel?.hidden ) form.querySelector(`[data-light-tab="${panel.dataset.lightPanel}"]`).click();
      invalid.reportValidity();
      return;
    }
    const submit = this.element.querySelector(`[form="${WINDOW_ID}-form"]`);
    submit.disabled = true;
    try {
      const data = new FormData(form);
      let savedId;
      if ( section === "sources" ) {
        const original = this.#api.listProfiles().find(entry => entry.id === id)?.profile ?? fresh;
        const { id: next, profile } = parseProfile(data, draft.item, original);
        savedId = await this.#api.setProfile(next, profile, id);
      } else {
        savedId = id || `fuel-${foundry.utils.randomID(12).toLowerCase()}`;
        await this.#api.setFuelGroup(savedId, {
          name: String(data.get("Name") ?? ""), minutes: Number(data.get("Duration")), items: draft.items
        });
      }
      this.#drafts[section].delete(id);
      this.#selected[section] = savedId;
      if ( form.isConnected ) await this.render();
      ui.notifications.info(label("Saved"));
    } catch ( error ) { ui.notifications.error(error.message); }
    finally { submit.disabled = false; }
  }
}

export async function openLightProfiles(api) {
  if ( !api || !game.user.isGM ) return;
  const existing = foundry.applications.instances.get(WINDOW_ID);
  if ( existing?.rendered ) return existing.bringToFront();
  return (existing ?? new LightConfiguration(api)).render({ force: true });
}
