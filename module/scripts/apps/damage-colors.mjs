/**
 * Damage-type colors for the table (“Damage Colors” tool in Combat UI settings, GM only): one row per
 * dnd5e type with the button as shown in the drawer; preview updates immediately, Save keeps it for everyone, Reset Palette
 * resets everything. Closing without saving restores the active colors.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { damageColorOf, damageTypes, paintDamageColors, saveDamageColors } from "../adapter/damage-colors.mjs";
import { damageTypeButton } from "./damage-type-picker.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

export class DamageColorsEditor extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ddu-damage-colors",
    classes: ["ddu-theme-editor", "ddu-damage-colors"],
    window: { title: "DDU.DamageColors.Title", resizable: true, icon: "fa-solid fa-droplet" },
    position: { width: 440, height: 640 }
  };

  /** The active colors (all keys). */
  #colors = null;
  #saved = false;

  async _renderHTML() {
    this.#colors ??= Object.fromEntries(damageTypes().map(({ type }) => [type, damageColorOf(type)]));
    const rows = damageTypes().map(({ type, label }) => `<div class="ddu-theme__row ddu-damage-colors__row" data-type="${esc(type)}">
        <label>${esc(label)}</label>
        <input type="color" value="${esc(this.#colors[type])}" aria-label="${esc(label)}">
        <span class="ddu-damage-colors__preview">${damageTypeButton(type, { pick: false, color: this.#colors[type] })}</span>
        <button type="button" data-action="resetColor" data-tooltip="${esc(loc("DamageColors.ResetColor"))}"><i class="fa-solid fa-rotate-left"></i></button>
      </div>`).join("");
    const root = document.createElement("div");
    root.className = "ddu-theme";
    root.innerHTML = `<p class="hint">${esc(loc("DamageColors.Hint"))}</p>
      <div class="ddu-theme__list">${rows}</div>
      <footer class="ddu-theme__actions">
        <button type="button" data-action="save"><i class="fa-solid fa-floppy-disk"></i> ${esc(loc("DamageColors.Save"))}</button>
        <button type="button" data-action="defaults"><i class="fa-solid fa-rotate-left"></i> ${esc(loc("DamageColors.Defaults"))}</button>
      </footer>`;
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    const el = this.element;
    paintDamageColors(this.#colors);
    for ( const row of el.querySelectorAll(".ddu-damage-colors__row") ) {
      const type = row.dataset.type;
      row.querySelector("input[type=color]").addEventListener("input", ev => {
        this.#colors[type] = ev.currentTarget.value;
        this.#paintRow(row);
      });
      row.querySelector("[data-action=resetColor]").addEventListener("click", () => {
        this.#colors[type] = damageColorOf(type, {});
        row.querySelector("input[type=color]").value = this.#colors[type];
        this.#paintRow(row);
      });
    }
    el.querySelector("[data-action=save]")?.addEventListener("click", () => this.#save().catch(err => {
      ui.notifications.error(err.message);
      console.error(`${MODULE_ID} | damage colors`, err);
    }));
    el.querySelector("[data-action=defaults]")?.addEventListener("click", () => {
      this.#colors = Object.fromEntries(damageTypes().map(({ type }) => [type, damageColorOf(type, {})]));
      this.render();
    });
  }

  /** A row preview: the drawer button in the active color and the page's CSS variable. */
  #paintRow(row) {
    const type = row.dataset.type;
    const color = this.#colors[type];
    row.querySelector(".ddu-damage-colors__preview").innerHTML = damageTypeButton(type, { pick: false, color });
    document.documentElement.style.setProperty(`--ddu-damage-${type}`, color);
  }

  async #save() {
    await saveDamageColors(this.#colors);
    this.#saved = true;
    ui.notifications.info(loc("DamageColors.Saved"));
    this.close();
  }

  async _onClose(options) {
    if ( !this.#saved ) paintDamageColors();
    return super._onClose?.(options);
  }
}
