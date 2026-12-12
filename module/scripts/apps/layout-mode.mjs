/**
 * Layout step A3a (journal §95, request #47): the « Disposition de l'interface » mode. A banner (Save / Cancel) and a frame over
 * the Bar, the Party and the Strip, each with − / + for its size and its resting opacity. While the mode is on, the three
 * components are `inert` (no click, drag, focus or key reaches their content) and show their resting opacity; every change is
 * a preview on the CSS variables only. "Save" writes the changed settings (their own onChange redraws); "Cancel" redraws from
 * the unchanged settings. Escape is never listened to. The mode closes without saving when the character's turn starts.
 * The three components are main-page UI outside any window: they are found in the global document by their stable classes.
 * Layout step A4 (§97): each frame is dragged to move its component (free position), « Réinitialiser » gives it back its place.
 * #47 correction: an absent component is shown as a stand-in (apps/layout-standins.mjs); the banner opens at the centre of the
 * window, above the frames, and moves by its title.
 * A7b: named layouts kept per browser — a list in the banner loads one into the draft (the file import's path), « Enregistrer
 * sous » stores the draft under a name, rename and delete act on the one loaded.
 */
import { MODULE_ID, followsTable, loc, replayLayout, setFollowsTable, setting } from "../shared.mjs";
import { FADE_INHERIT, componentFade, scaleFor } from "../core/scale.mjs";
import { LAYOUT_KEYS, LAYOUT_PARTS, draftFrom, layoutChanges, scaleFromDrag, stepFade, stepScale } from "../core/layout-mode.mjs";
import { POSITION_PARTS, allowedZone, boxOffset, clampCentre, fromFraction, magnetAt, magnetZones, normalizePositions, partySave,
  partySideAfter, positionsChanged, toFraction } from "../core/layout-position.mjs";
import { TABLE_KEYS, matchesTable, normalizeLayout } from "../core/layout-table.mjs";
import { TABLE_ENTRY, askName, askSure, downloadLayout, makeTableLayout, namedLayouts, namedOptions, pickLayoutFile, readLayoutFile,
  tellLoaded } from "./layout-files.mjs";
import { cleanName, exportLayout } from "../core/layout-file.mjs";
import { NAMED_MAX, deleteNamed, renameNamed, storeNamed } from "../core/layout-named.mjs";
import { clearStandIns, isStandIn, syncStandIns } from "./layout-standins.mjs";

const BODY_CLASS = "ddu-layout-mode";
const LABELS = { bar: "Layout.Bar", party: "Layout.Party", frieze: "Layout.Frieze" };
const FREE = "ddu-free";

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
    this.initialPositions = normalizePositions(setting("layoutPositions"));
    this.positions = { ...this.initialPositions };
    this.partySide = setting("partyPosition");    // A5: the Party's side, set by its last gesture (core partySideAfter)
    this.turn = this.#component("bar")?.classList.contains("ddu-bar--turn") ?? false;
    this.named = "";    // A7b: the name of the layout last loaded (a named one, or a file's), proposed by « Enregistrer sous »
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
        <span class="ddu-layout__name">${loc(LABELS[part])} <span class="ddu-layout__sample">${loc("Layout.StandIn")}</span>
          ${button("reset", part, "Layout.Reset", "fa-arrows-to-dot")}</span>
        <span class="ddu-layout__row">${loc("Layout.Size")} ${button("size", part, "Layout.Smaller", "fa-minus")}
          <output data-value="size"></output>${button("size+", part, "Layout.Larger", "fa-plus")}</span>
        <span class="ddu-layout__row">${loc("Layout.Opacity")} ${button("fade", part, "Layout.Fainter", "fa-minus")}
          <output data-value="fade"></output>${button("fade+", part, "Layout.Stronger", "fa-plus")}
          ${button("inherit", part, "Layout.Inherit", "fa-rotate-left")}</span>
        <span class="ddu-layout__handle" data-part="${part}" data-tooltip="${loc("Layout.Handle")}"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></span>
      </div>`).join("");
    this.root.innerHTML = `
      <div class="ddu-layout__banner" role="toolbar">
        <div class="ddu-layout__head"><strong data-tooltip="${loc("Layout.Grip")}">${loc("Layout.Title")}</strong><span>${loc("Layout.Hint")}</span></div>
        <div class="ddu-layout__line"><select name="named" aria-label="${loc("Layout.Named")}" data-tooltip="${loc("Layout.Named")}">${namedOptions("")}</select>
        <button type="button" data-action="saveAs"><i class="fa-solid fa-floppy-disk"></i> ${loc("Layout.SaveAs")}</button>
        <button type="button" data-action="rename" data-tooltip="${loc("Layout.Rename")}" aria-label="${loc("Layout.Rename")}"><i class="fa-solid fa-pen"></i></button>
        <button type="button" data-action="delete" data-tooltip="${loc("Layout.Delete")}" aria-label="${loc("Layout.Delete")}"><i class="fa-solid fa-trash"></i></button></div>
        <div class="ddu-layout__line">${game.user.isGM ? `<button type="button" data-action="table"><i class="fa-solid fa-users"></i> ${loc("Layout.MakeTable")}</button>` : ""}
        <button type="button" data-action="export" data-tooltip="${loc("Layout.Export")}" aria-label="${loc("Layout.Export")}"><i class="fa-solid fa-file-export"></i></button>
        <button type="button" data-action="import" data-tooltip="${loc("Layout.Import")}" aria-label="${loc("Layout.Import")}"><i class="fa-solid fa-file-import"></i></button>
        <button type="button" data-action="save"><i class="fa-solid fa-check"></i> ${loc("Layout.Save")}</button>
        <button type="button" data-action="cancel"><i class="fa-solid fa-xmark"></i> ${loc("Layout.Cancel")}</button></div>
      </div>${frames}
      ${["top", "bottom", "left", "right"].map(edge => `<div class="ddu-layout__magnet" data-edge="${edge}" hidden></div>`).join("")}`;
    this.root.addEventListener("click", event => this.#onClick(event));
    this.root.addEventListener("change", event => { if ( event.target.name === "named" ) this.#choose(event.target.value); });
    for ( const handle of this.root.querySelectorAll(".ddu-layout__handle") ) {
      handle.addEventListener("pointerdown", event => this.#drag(event, handle.dataset.part));
    }
    for ( const frame of this.root.querySelectorAll(".ddu-layout__frame") ) {
      frame.addEventListener("pointerdown", event => {
        if ( !event.target.closest("button, .ddu-layout__handle") ) this.#move(event, frame.dataset.part);
      });
    }
    document.body.append(this.root);
    this.#grip(this.root.querySelector(".ddu-layout__banner"));
    for ( const { part } of LAYOUT_PARTS ) this.#preview(part);
  }

  /** #47: the banner, at the centre of the window when the mode opens, moves by its title (its place is not stored). */
  #grip(banner) {
    banner.querySelector("strong").addEventListener("pointerdown", event => {
      if ( event.button !== 0 ) return;
      event.preventDefault();
      const r = banner.getBoundingClientRect();
      const offset = { x: event.clientX - r.left, y: event.clientY - r.top };
      const within = (v, size, max) => Math.round(Math.min(Math.max(v, 0), Math.max(max - size, 0)));
      follow(e => Object.assign(banner.style, { transform: "none",
        left: `${within(e.clientX - offset.x, r.width, window.innerWidth)}px`, top: `${within(e.clientY - offset.y, r.height, window.innerHeight)}px` }));
    });
  }

  #onClick(event) {
    const target = event.target.closest("button[data-action]");
    if ( !target ) return;
    const { action, part } = target.dataset;
    if ( action === "save" ) return this.save();
    if ( action === "cancel" ) return this.cancel();
    if ( action === "table" ) return this.#makeTable();
    if ( action === "export" ) return this.#export();
    if ( action === "import" ) return this.#import();
    if ( action === "saveAs" ) return this.#saveAs();
    if ( action === "rename" ) return this.#rename();
    if ( action === "delete" ) return this.#delete();
    if ( action === "reset" ) return this.#reset(part);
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
    follow(e => {
      const next = scaleFromDrag(start.percent, start.size, at(e) - start.at);
      if ( next === this.draft[scaleKey] ) return;
      this.draft[scaleKey] = next;
      this.#preview(part);
    });
  }

  /**
   * Layout step A4: a frame dragged moves its component's centre by the pointer's distance (preview only); `applyPositions` keeps
   * it inside the allowed zone. The centre is stored as dragged; « Enregistrer » stores where the component really is.
   */
  #move(event, part) {
    const rect = this.#component(part)?.getBoundingClientRect();
    if ( !rect || (event.button !== 0) ) return;
    event.preventDefault();
    const start = { x: rect.left + (rect.width / 2), y: rect.top + (rect.height / 2), px: event.clientX, py: event.clientY };
    const view = { width: window.innerWidth, height: window.innerHeight };
    // A5: the component's own edges light up during the drag; the one under the pointer is « on ».
    const zones = magnetZones(part, currentZone());
    const magnets = [...this.root.querySelectorAll(".ddu-layout__magnet")];
    for ( const m of magnets ) {
      const z = zones.find(z => z.edge === m.dataset.edge);
      m.hidden = !z;
      if ( z ) Object.assign(m.style, { left: `${z.left}px`, top: `${z.top}px`, width: `${z.right - z.left}px`, height: `${z.bottom - z.top}px` });
    }
    let edge = null;
    follow(e => {
      this.positions[part] = toFraction({ x: start.x + e.clientX - start.px, y: start.y + e.clientY - start.py }, view);
      applyPositions(this.positions);
      edge = magnetAt({ x: e.clientX, y: e.clientY }, zones);
      for ( const m of magnets ) m.classList.toggle("ddu-layout__magnet--on", m.dataset.edge === edge);
    }, () => {
      for ( const m of magnets ) { m.hidden = true; m.classList.remove("ddu-layout__magnet--on"); }
      if ( part === "party" ) this.partySide = partySideAfter(setting("partyPosition"), edge);
      if ( edge ) this.#snap(part, edge, view);
    });
  }

  /**
   * A5: dropped on its edge, a component goes back to its place of today: Bar and Strip into Foundry's flow (no free position), the
   * Party to its side. On the side it already has, likewise; on the other side, it is held against that edge as a preview, and
   * « Enregistrer » writes the side setting `partyPosition` and lets the Party back into its own placement there.
   */
  #snap(part, edge, view) {
    if ( (part !== "party") || (edge === setting("partyPosition")) ) {
      delete this.positions[part];
      return applyPositions(this.positions);
    }
    const zone = currentZone();
    const width = this.#component(part)?.getBoundingClientRect().width ?? 0;
    this.positions[part] = toFraction({ x: edge === "right" ? zone.right - (width / 2) : zone.left + (width / 2), y: view.height / 2 }, view);
    applyPositions(this.positions);
  }

  /** A6: the module default of every layout setting. */
  #defaults() {
    return Object.fromEntries(TABLE_KEYS.map(k => [k, game.settings.settings.get(`${MODULE_ID}.${k}`)?.default]));
  }

  /** A6: the layout of the draft, as « Enregistrer » would leave it (a Party held on its other side goes to its own placement). */
  #values() {
    const positions = { ...this.positions };
    if ( !partySave(this.partySide, setting("partyPosition")).keepPosition ) delete positions.party;
    return { ...this.draft, layoutPositions: normalizePositions(positions), partyPosition: this.partySide };
  }

  /** A6: « Réinitialiser » gives a component the table's values (size, opacity, position; the Party its side), else the defaults. */
  #reset(part) {
    this.#apply(normalizeLayout(game.settings.get(MODULE_ID, "layoutTable")), part);
  }

  /** Puts a layout's values for one component into the draft (its missing values: the defaults). A6 reset, A7 import. */
  #apply(layout, part) {
    const table = { ...this.#defaults(), ...layout };
    const { scaleKey, fadeKey } = LAYOUT_PARTS.find(p => p.part === part);
    Object.assign(this.draft, { [scaleKey]: table[scaleKey], [fadeKey]: table[fadeKey] });
    this.#preview(part);
    const position = table.layoutPositions?.[part];
    if ( position ) this.positions[part] = position;
    else delete this.positions[part];
    if ( part === "party" ) {
      this.partySide = table.partyPosition;
      if ( !position && (table.partyPosition !== setting("partyPosition")) ) {
        return this.#snap(part, table.partyPosition, { width: window.innerWidth, height: window.innerHeight });
      }
    }
    applyPositions(this.positions);
  }

  /** A7: the draft saved as a layout file (apps/layout-files.mjs). */
  #export() {
    downloadLayout(this.#values(), this.named);    // A7b: the name of the layout loaded, if any
  }

  /** A7: a layout file chosen by the user, then loaded into the draft. */
  async #import() {
    const parsed = await pickLayoutFile();
    if ( parsed ) this.load(parsed);
  }

  /**
   * A7: a layout file's content (already parsed, untrusted) into the draft: nothing written before « Enregistrer ». A refused file
   * changes nothing. Returns what was loaded, or null.
   */
  load(data) {
    const read = readLayoutFile(data);
    if ( !read ) return null;
    for ( const { part } of LAYOUT_PARTS ) this.#apply(read.layout, part);
    this.named = read.name;
    tellLoaded(read);
    return read;
  }

  /** A7b: a named layout, or the table's, chosen in the list: loaded into the draft by the file import's path. */
  #choose(value) {
    const entry = (value === TABLE_ENTRY) ? { name: "", layout: normalizeLayout(game.settings.get(MODULE_ID, "layoutTable")) }
      : namedLayouts().find(e => e.name === value);
    if ( entry && this.load(exportLayout(entry.layout, entry.name || loc("Layout.TableEntry"))) ) this.named = entry.name;
  }

  /** A7b: the draft stored under a name (asked, the same name asks before replacing); nothing else is applied or written. */
  async #saveAs() {
    const name = await askName("Layout.SaveAs", this.named);
    if ( (name === null) || (name === undefined) ) return;
    let result;
    try { result = storeNamed(namedLayouts(), name, this.#values()); }
    catch ( error ) { return ui.notifications.warn(error.message === "full" ? loc("Layout.NamedFull", { max: NAMED_MAX }) : loc("Layout.NameRefused")); }
    if ( result.replaced && !(await askSure("DDU.Layout.ReplaceConfirm", result.name)) ) return;
    await game.settings.set(MODULE_ID, "layoutNamed", result.list);
    this.#named(result.name);
    ui.notifications.info("DDU.Layout.NamedSaved", { format: { name: result.name } });
  }

  /** A7b: the named layout loaded, renamed (asked). */
  async #rename() {
    if ( !namedLayouts().some(e => e.name === this.named) ) return ui.notifications.warn(loc("Layout.NamedNone"));
    const name = await askName("Layout.Rename", this.named);
    if ( (name === null) || (name === undefined) ) return;
    let list;
    try { list = renameNamed(namedLayouts(), this.named, name); }
    catch { return ui.notifications.warn(loc("Layout.NameRefused")); }
    await game.settings.set(MODULE_ID, "layoutNamed", list);
    this.#named(cleanName(name));    // the name renameNamed stored
  }

  /** A7b: the named layout loaded, deleted after a confirmation. */
  async #delete() {
    if ( !namedLayouts().some(e => e.name === this.named) ) return ui.notifications.warn(loc("Layout.NamedNone"));
    if ( !(await askSure("DDU.Layout.DeleteConfirm", this.named)) ) return;
    await game.settings.set(MODULE_ID, "layoutNamed", deleteNamed(namedLayouts(), this.named));
    this.#named("");
  }

  /** A7b: the list drawn again, the given name selected. */
  #named(name) {
    this.named = name;
    const select = this.root.querySelector('select[name="named"]');
    if ( select ) select.innerHTML = namedOptions(name);
  }

  /** A6: the GM makes the draft the table's layout (apps/layout-files.mjs). */
  #makeTable() {
    return makeTableLayout(this.#values());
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
    if ( syncStandIns(this.place).length ) applyPositions(this.positions);    // #47: an absent component, or one emptied again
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
      frame.classList.toggle("ddu-layout__frame--sample", shown && isStandIn(element));
      if ( shown ) Object.assign(frame.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
      if ( shown ) this.#inside(frame, rect);
    }
    requestAnimationFrame(() => this.#tick());
  }

  /** #47: a frame's controls open toward the inside of the window when they would run off its right or bottom edge. */
  #inside(frame, rect) {
    const rows = [...frame.querySelectorAll(":scope > .ddu-layout__name, :scope > .ddu-layout__row")];
    const width = Math.max(...rows.map(r => r.offsetWidth)) + 8;
    const height = rows.reduce((sum, r) => sum + r.offsetHeight + 8, 0);
    frame.classList.toggle("ddu-layout__frame--end", rect.left + width > window.innerWidth);
    frame.classList.toggle("ddu-layout__frame--up", rect.top + height > window.innerHeight);
  }

  /** Writes the changed settings, then closes. A moved component is stored where it really is (inside the allowed zone). */
  async save() {
    // A6: the table's layout exactly (after « Réinitialiser »): the client follows the table again, its own values cleared.
    if ( (this.partySide !== "hidden") && matchesTable(this.#values(), game.settings.get(MODULE_ID, "layoutTable"), this.#defaults()) ) {
      this.#close();
      if ( !followsTable() ) {
        for ( const key of TABLE_KEYS ) game.settings.storage.get("client").removeItem(`${MODULE_ID}.${key}`);
        setFollowsTable(true);
        replayLayout();
      }
      this.redraw();
      return applyPositions();
    }
    // A6: a client following the table takes a whole copy of its layout at its first change.
    const following = followsTable();
    if ( following ) setFollowsTable(false);    // the mode writes the whole copy itself, below
    const changes = following ? LAYOUT_KEYS.map(k => [k, this.draft[k]]) : layoutChanges(this.initial, this.draft);
    const view = { width: window.innerWidth, height: window.innerHeight };
    const positions = {};
    for ( const part of Object.keys(this.positions) ) {
      const r = this.#component(part)?.getBoundingClientRect();
      if ( r?.width ) positions[part] = toFraction({ x: r.left + (r.width / 2), y: r.top + (r.height / 2) }, view);
    }
    this.#close();
    for ( const [key, value] of changes ) await game.settings.set(MODULE_ID, key, value);
    const { side, keepPosition } = partySave(this.partySide, setting("partyPosition"));
    if ( !keepPosition ) delete positions.party;    // A5: the Party snapped to its other side goes back to its own placement there
    if ( following || positionsChanged(this.initialPositions, positions) ) await game.settings.set(MODULE_ID, "layoutPositions", normalizePositions(positions));
    if ( side || following ) await game.settings.set(MODULE_ID, "partyPosition", side ?? this.partySide);
    this.redraw();
    applyPositions();
  }

  /** Closes without writing anything: size, opacity and positions redrawn from the settings, unchanged. */
  cancel() {
    this.#close();
    this.redraw();
    applyPositions();
  }

  #close() {
    LayoutMode.current = null;
    clearInterval(this.watcher);
    document.body.classList.remove(BODY_CLASS);
    for ( const { part } of LAYOUT_PARTS ) {
      const element = this.#component(part);
      if ( element ) element.inert = false;
    }
    clearStandIns();
    this.root.remove();
  }
}

/** Follows a pointer drag: move and end listeners on the window for the drag alone (a fast pointer leaves the small target). */
function follow(onMove, onEnd) {
  const end = () => {
    onEnd?.();
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/**
 * Layout step A4: puts each component at its free position (the mode's draft while it is on, else the stored one), kept inside
 * the allowed zone; a component without one gets Foundry's own flow back (no class, no variable). Called on load, window resize,
 * sidebar folded or unfolded, scene controls drawn and a component's own size change (runtime/display.mjs).
 * @param {Record<string, {x: number, y: number}>} [positions]
 */
export function applyPositions(positions = LayoutMode.current?.positions ?? normalizePositions(setting("layoutPositions"))) {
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
function currentZone() {
  const rectOf = id => document.getElementById(id)?.getBoundingClientRect();
  return allowedZone({ width: window.innerWidth, height: window.innerHeight, controlsRight: rectOf("scene-controls")?.right,
    sidebarLeft: rectOf("sidebar")?.left });
}
