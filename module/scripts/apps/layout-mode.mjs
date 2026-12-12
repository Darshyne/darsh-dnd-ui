/**
 * Layout step A3a (journal §95, request #47): the « Disposition de l'interface » mode. A banner (Save / Cancel) and a frame over
 * the Bar, the Party and the Strip, each with − / + for its size and its resting opacity. While the mode is on, the three
 * components are `inert` (no click, drag, focus or key reaches their content) and show their resting opacity; every change is
 * a preview on the CSS variables only. "Save" writes the changed settings (their own onChange redraws); "Cancel" redraws from
 * the unchanged settings. Escape is never listened to. The mode closes without saving when the character's turn starts.
 * The three components are main-page UI outside any window: they are found in the global document by their stable classes.
 */
import { MODULE_ID, loc, setting } from "../shared.mjs";
import { FADE_INHERIT, componentFade, scaleFor } from "../core/scale.mjs";
import { LAYOUT_PARTS, draftFrom, layoutChanges, scaleFromDrag, stepFade, stepScale } from "../core/layout-mode.mjs";

const BODY_CLASS = "ddu-layout-mode";
const LABELS = { bar: "Layout.Bar", party: "Layout.Party", frieze: "Layout.Frieze" };

/** The mode, one at a time. */
export class LayoutMode {
  /** @type {LayoutMode|null} */
  static current = null;

  /** True while the mode is on (the Bar's keys check it). */
  static get active() { return !!LayoutMode.current; }

  /**
   * Opens the mode, or keeps the open one.
   * @param {object} hooks
   * @param {() => void} hooks.redraw   Redraws size and opacity from the settings (cancel, close).
   * @param {() => void} hooks.place    Places the Party again after a size change (it centres on its height).
   */
  static open(hooks) {
    LayoutMode.current ??= new LayoutMode(hooks);
    return LayoutMode.current;
  }

  constructor({ redraw, place }) {
    LayoutMode.current = this;    // before the first watch and frame pass, which check it
    this.redraw = redraw;
    this.place = place;
    this.initial = draftFrom(Object.fromEntries(LAYOUT_PARTS.flatMap(p => [[p.scaleKey, setting(p.scaleKey)], [p.fadeKey, setting(p.fadeKey)]])));
    this.draft = { ...this.initial };
    this.turn = this.#component("bar")?.classList.contains("ddu-bar--turn") ?? false;
    this.#build();
    document.body.classList.add(BODY_CLASS);
    this.#watch();
    this.watcher = setInterval(() => this.#watch(), 250);    // a timer, not a frame: it also runs in a hidden tab
    this.#tick();
  }

  /** The element of a component, if drawn. */
  #component(part) {
    return document.querySelector(`.ddu-${part}`);
  }

  #build() {
    this.root = document.createElement("div");
    this.root.id = "ddu-layout-mode";
    const button = (action, part, label, icon) => `<button type="button" data-action="${action}" data-part="${part}" `
      + `aria-label="${loc(label)}" data-tooltip="${loc(label)}"><i class="fa-solid ${icon}"></i></button>`;
    const frames = LAYOUT_PARTS.map(({ part }) => `
      <div class="ddu-layout__frame" data-part="${part}">
        <span class="ddu-layout__name">${loc(LABELS[part])}</span>
        <span class="ddu-layout__row">${loc("Layout.Size")} ${button("size", part, "Layout.Smaller", "fa-minus")}
          <output data-value="size"></output>${button("size+", part, "Layout.Larger", "fa-plus")}</span>
        <span class="ddu-layout__row">${loc("Layout.Opacity")} ${button("fade", part, "Layout.Fainter", "fa-minus")}
          <output data-value="fade"></output>${button("fade+", part, "Layout.Stronger", "fa-plus")}
          ${button("inherit", part, "Layout.Inherit", "fa-rotate-left")}</span>
        <span class="ddu-layout__handle" data-part="${part}" data-tooltip="${loc("Layout.Handle")}"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></span>
      </div>`).join("");
    this.root.innerHTML = `
      <div class="ddu-layout__banner" role="toolbar">
        <strong>${loc("Layout.Title")}</strong><span>${loc("Layout.Hint")}</span>
        <button type="button" data-action="save"><i class="fa-solid fa-check"></i> ${loc("Layout.Save")}</button>
        <button type="button" data-action="cancel"><i class="fa-solid fa-xmark"></i> ${loc("Layout.Cancel")}</button>
      </div>${frames}`;
    this.root.addEventListener("click", event => this.#onClick(event));
    for ( const handle of this.root.querySelectorAll(".ddu-layout__handle") ) {
      handle.addEventListener("pointerdown", event => this.#drag(event, handle.dataset.part));
    }
    document.body.append(this.root);
    for ( const { part } of LAYOUT_PARTS ) this.#preview(part);
  }

  #onClick(event) {
    const target = event.target.closest("button[data-action]");
    if ( !target ) return;
    const { action, part } = target.dataset;
    if ( action === "save" ) return this.save();
    if ( action === "cancel" ) return this.cancel();
    const keys = LAYOUT_PARTS.find(p => p.part === part);
    if ( !keys ) return;
    const up = action.endsWith("+") ? 1 : -1;
    if ( action.startsWith("size") ) this.draft[keys.scaleKey] = stepScale(this.draft[keys.scaleKey], up);
    else if ( action.startsWith("fade") ) this.draft[keys.fadeKey] = stepFade(this.draft[keys.fadeKey], up, setting("fadeOpacity"));
    else if ( action === "inherit" ) this.draft[keys.fadeKey] = FADE_INHERIT;
    this.#preview(part);
  }

  /**
   * Layout step A3b: a resize handle dragged (mouse, pen or finger). The Party follows the vertical distance, the Bar and the Strip
   * the horizontal one; the size goes through `scaleFromDrag` (same steps and bounds as − / +) into the draft, previewed only.
   * The move and end listeners live on the window for the drag alone (a fast pointer leaves the small handle).
   */
  #drag(event, part) {
    const { scaleKey } = LAYOUT_PARTS.find(p => p.part === part);
    const rect = this.#component(part)?.getBoundingClientRect();
    if ( !rect || (event.button !== 0) ) return;
    event.preventDefault();
    const vertical = part === "party";
    const at = e => (vertical ? e.clientY : e.clientX);
    const start = { percent: this.draft[scaleKey], size: vertical ? rect.height : rect.width, at: at(event) };
    const move = e => {
      const next = scaleFromDrag(start.percent, start.size, at(e) - start.at);
      if ( next === this.draft[scaleKey] ) return;
      this.draft[scaleKey] = next;
      this.#preview(part);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  /** Shows the draft of one component: its scale and resting opacity variables, and the values in its frame. */
  #preview(part) {
    const { scaleKey, fadeKey } = LAYOUT_PARTS.find(p => p.part === part);
    const element = this.#component(part);
    const size = { auto: setting("scaleAuto"), width: window.innerWidth, height: window.innerHeight };
    element?.style.setProperty("--ddu-scale", String(scaleFor({ ...size, percent: this.draft[scaleKey] })));
    if ( part === "party" ) this.place();
    const own = componentFade(this.draft[fadeKey]);
    if ( own === null ) document.documentElement.style.removeProperty(`--ddu-fade-opacity-${part}`);
    else document.documentElement.style.setProperty(`--ddu-fade-opacity-${part}`, String(own));
    const frame = this.root.querySelector(`.ddu-layout__frame[data-part="${part}"]`);
    frame.querySelector('[data-value="size"]').textContent = `${this.draft[scaleKey]} %`;
    frame.querySelector('[data-value="fade"]').textContent = this.draft[fadeKey] === FADE_INHERIT
      ? loc("Settings.FadeInherit") : `${this.draft[fadeKey]} %`;
  }

  /** Keeps the three components inert (a re-rendered one too), and closes without saving when the character's turn starts. */
  #watch() {
    if ( LayoutMode.current !== this ) return;
    for ( const { part } of LAYOUT_PARTS ) {
      const element = this.#component(part);
      if ( element && !element.inert ) element.inert = true;
    }
    const turn = this.#component("bar")?.classList.contains("ddu-bar--turn") ?? false;
    if ( turn && !this.turn ) {
      ui.notifications.info(loc("Layout.TurnClosed"));
      this.cancel();
      return;
    }
    this.turn = turn;
  }

  /** Each frame follows its component, every frame drawn (size changes, renders, scene changes). */
  #tick() {
    if ( LayoutMode.current !== this ) return;
    for ( const { part } of LAYOUT_PARTS ) {
      const element = this.#component(part);
      const frame = this.root.querySelector(`.ddu-layout__frame[data-part="${part}"]`);
      const rect = element?.getBoundingClientRect();
      const shown = !!rect && (rect.width > 0) && (rect.height > 0);
      frame.hidden = !shown;
      if ( shown ) Object.assign(frame.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    }
    requestAnimationFrame(() => this.#tick());
  }

  /** Writes the changed settings, then closes. */
  async save() {
    const changes = layoutChanges(this.initial, this.draft);
    this.#close();
    for ( const [key, value] of changes ) await game.settings.set(MODULE_ID, key, value);
    this.redraw();
  }

  /** Closes without writing anything: size and opacity redrawn from the settings, unchanged. */
  cancel() {
    this.#close();
    this.redraw();
  }

  #close() {
    LayoutMode.current = null;
    clearInterval(this.watcher);
    document.body.classList.remove(BODY_CLASS);
    for ( const { part } of LAYOUT_PARTS ) {
      const element = this.#component(part);
      if ( element ) element.inert = false;
    }
    this.root.remove();
  }
}
