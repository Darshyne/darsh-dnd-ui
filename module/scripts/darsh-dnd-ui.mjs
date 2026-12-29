/**
 * Darsh UI DnD5 — entry point. Read SPEC.md at the root of the repository.
 *
 * Layers (tests/layers.test.mjs): core/ (pure) ← adapter/ (dnd5e, engine) ← apps/ (components,
 * applications) ← runtime/ (hooks) ← this file. The interface reads the state and uses activities through
 * `activity.use()`; it decides no rule.
 */
import { MODULE_ID, log } from "./shared.mjs";
import { registerSettings, registerFriezeSettings, registerPartySettings, registerBarSettings,
  registerCanvasSettings } from "./settings.mjs";
import { refreshRulers } from "./apps/canvas.mjs";
import { registerBar, startBar, getBar, applyHotbarSetting } from "./runtime/bar.mjs";
import { applyScale, applyFade, startDisplay, migrateScale } from "./runtime/display.mjs";
import { registerKeys } from "./runtime/keys.mjs";
import { registerPortraits } from "./runtime/portraits.mjs";
import { registerFrieze, startFrieze, getFrieze } from "./runtime/frieze.mjs";
import { registerParty, startParty, getParty } from "./runtime/party.mjs";
import { registerCanvas, setupCanvas } from "./runtime/canvas.mjs";
import { route, listRoutes } from "./runtime/router.mjs";
import { engineActive, engineReason } from "./adapter/engine.mjs";
import { Portrait } from "./apps/portrait.mjs";
import { PortraitPreview } from "./apps/preview.mjs";
import { registerTheme, startTheme } from "./runtime/theme.mjs";
import { registerSettingsWindow } from "./runtime/settings-window.mjs";
import { registerRollWindow } from "./runtime/roll-window.mjs";
import { registerExtensions } from "./runtime/extensions.mjs";
import { registerCalendars, startCalendars, applyCalendars } from "./runtime/calendars.mjs";
import { ThemeEditor } from "./apps/theme-editor.mjs";
import { currentTheme } from "./adapter/theme.mjs";
import { layoutHost, readLayout } from "./adapter/forms.mjs";
import { normalize, heldHands } from "./core/layout.mjs";

let preview = null;

Hooks.once("init", () => {
  registerSettings(applyScale, applyFade, applyCalendars);
  registerFriezeSettings(() => getFrieze()?.scheduleRender());
  registerPartySettings(() => getParty()?.scheduleRender(), () => getParty()?.reattach());
  registerBarSettings(() => getBar()?.scheduleRender(), applyHotbarSetting);
  registerPortraits();
  registerFrieze();
  registerParty();
  registerBar();
  registerKeys(getBar);
  registerCanvasSettings(refreshRulers);
  registerCanvas();
  registerTheme();
  registerRollWindow();   // §54: the BG3-style roll window when the GM asks for a roll (engine ≥ 0.262.0)
  registerCalendars();   // layout step A1: calendars hidden in combat
  registerSettingsWindow();   // the DAS settings window (engine ≥ 0.241.0), declared at `setup`

  game.modules.get(MODULE_ID).api = {
    /** State seen by the module (the engine is read on demand: it sets its api at its own init). */
    get state() {
      return {
        engine: engineActive(), engineReason: engineReason(), frieze: !!getFrieze(), party: !!getParty(), bar: !!getBar()
      };
    },
    Portrait,
    get frieze() {
      return getFrieze();
    },
    get party() {
      return getParty();
    },
    get bar() {
      return getBar();
    },
    /** Opens the portrait preview of the controlled tokens. */
    preview() {
      preview ??= new PortraitPreview();
      return preview.render({ force: true });
    },
    routes: listRoutes,
    /**
     * §82: the item ids in the hands of the weapon set in hand (`[mainId, offId]`, null for an empty hand or what is not an item), read
     * from the actor's saved layout — or null when it has none. The engine reads it (its §592) to count a stack of two or more held in
     * both hands as two hands.
     * @param {Actor} actor
     */
    heldHands(actor) {
      const raw = actor ? readLayout(layoutHost(actor)) : null;
      if ( !raw ) return null;
      const id = r => ((typeof r === "string") && r.startsWith("Item.") && !r.includes(".Activity.") ? r.split(".")[1] : null);
      return heldHands(normalize(raw)).map(id);
    },
    /**
     * The public extension API (docs/EXTENSION-API.md, version `ext.version`): what another module registers to add to the Bar,
     * the Party column, the Initiative Strip and the portraits. Here from this module's `init`: register at `setup` or `ready`.
     */
    ext: registerExtensions(),
    /** Colour themes (SPEC §45): the editor, and the theme in force `{ id, colors }`. */
    theme: {
      open: () => new ThemeEditor().render({ force: true }),
      current: () => currentTheme()
    }
  };
  // For the MCP connector (`call-module-api`, "Outils de test" lock): check the themes without restarting the world.
  game.modules.get(MODULE_ID).api.mcp = {
    /** The theme in force and the computed colours of HUD elements present on screen. */
    themeProbe() {
      const root = getComputedStyle(document.documentElement);
      const vars = Object.fromEntries(["bg", "gold", "text", "grid", "well", "panel-top", "action"].map(k => [k, root.getPropertyValue(`--ddu-${k}`).trim()]));
      const look = (selector, props) => {
        const el = document.querySelector(selector);
        if ( !el ) return null;
        const cs = getComputedStyle(el);
        return Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)]));
      };
      return {
        theme: currentTheme(), vars,
        elements: {
          party: look(".ddu-party .ddu-portrait", ["border-top-color", "background-color"]),
          partyName: look(".ddu-party .ddu-portrait__name, .ddu-party__name", ["color"]),
          barGrid: look(".ddu-bar__grid", ["background-color"]),
          cell: look(".ddu-cell", ["background-color", "border-top-color"]),
          frieze: look(".ddu-frieze .ddu-portrait", ["border-top-color"])
        }
      };
    },
    /** Choose a theme: for oneself (`choice`) or for the table (`world`). Returns the old one. */
    async themeSet({ choice, world }={}) {
      const before = { choice: game.settings.get(MODULE_ID, "theme"), world: game.settings.get(MODULE_ID, "themeWorld") };
      if ( choice !== undefined ) await game.settings.set(MODULE_ID, "theme", choice);
      if ( world !== undefined ) await game.settings.set(MODULE_ID, "themeWorld", world);
      return before;
    },
    /**
     * The module CSS as it is on disk, added hot (the V14 core only aggregates module CSS when the world starts:
     * foundry-core-notes/v14-migration.md). For a test only; `remove: true` removes it.
     */
    async freshStyles({ remove=false }={}) {
      document.getElementById("ddu-fresh-css")?.remove();
      if ( remove ) return { removed: true };
      const text = await (await fetch(`modules/${MODULE_ID}/styles/darsh-dnd-ui.css?t=${Date.now()}`)).text();
      const style = document.createElement("style");
      style.id = "ddu-fresh-css";
      style.textContent = text;
      document.head.append(style);
      return { injected: text.length };
    },
    /**
     * §65: a click on a cell of the Bar of `tokenId` (taken in hand), as with the mouse (`bar.use`): `ref` = "Item.<id>" or
     * "Item.<id>.Activity.<id>", `targetIds` targeted first. Does not wait for what follows (windows, card) → `{ started }`.
     */
    async barUse({ tokenId, ref, slot=null, targetIds=null }) {
      const token = canvas.tokens.get(tokenId);
      if ( !token ) throw new Error(`token ${tokenId} not drawn`);
      if ( !token.controlled || (canvas.tokens.controlled.length !== 1) ) {
        token.control({ releaseOthers: true });
        await new Promise(resolve => setTimeout(resolve, 600));
      }
      if ( Array.isArray(targetIds) ) {   // the targets designated, as at the table before the click
        for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
        for ( const id of targetIds ) canvas.tokens.get(id)?.setTarget(true, { releaseOthers: false });
      }
      const bar = getBar();
      if ( !bar?.element || bar.element.hidden ) throw new Error("bar hidden");
      return { started: bar.use(ref, { slot }) };
    },
    /**
     * §52: the weapon sets of the Bar of `tokenId` (taken in hand), after an optional gesture played as with the mouse through
     * drag and drop events on the real elements: `drop: { itemId, set, hand, from: "sheet"|"grid" }` (from a sheet, or
     * from a grid cell), `remove: { set, hand }` (dragged out of the Bar), `cycle: ±1` (arrows). Returns the drawn
     * slots (large ones, small sets column), the layout and the equipped weapons.
     */
    async weapons({ tokenId, drop=null, remove=null, cycle=0, sets=null, config=null }) {
      const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
      // This client's `weaponSets` client setting (returned in `setsBefore` to be restored).
      const setsBefore = game.settings.get(MODULE_ID, "weaponSets");
      if ( (sets !== null) && (sets !== setsBefore) ) { await game.settings.set(MODULE_ID, "weaponSets", sets); await pause(300); }
      const token = canvas.tokens.get(tokenId);
      if ( !token ) throw new Error(`token ${tokenId} not drawn`);
      if ( !token.controlled || (canvas.tokens.controlled.length !== 1) ) { token.control({ releaseOthers: true }); await pause(400); }
      const bar = getBar();
      const el = bar?.element;
      if ( !el || el.hidden ) throw new Error("bar hidden");
      const slotEl = (set, hand) => el.querySelector(`.ddu-weapon--big[data-weapon-set="${set}"][data-weapon-hand="${hand}"]`)
        ?? el.querySelector(`.ddu-weapon[data-weapon-set="${set}"][data-weapon-hand="${hand}"]`);
      const fire = (target, type, dataTransfer, extra={}) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, ...extra }));
      if ( drop ) {
        const target = slotEl(drop.set, drop.hand);
        if ( !target ) throw new Error(`no slot ${drop.set}/${drop.hand} on screen`);
        const dt = new DataTransfer();
        if ( drop.from === "grid" ) {
          const cell = el.querySelector(`.ddu-cell[data-ref^="Item.${drop.itemId}"]`);
          if ( !cell ) throw new Error(`no grid cell for item ${drop.itemId}`);
          fire(cell, "dragstart", dt);
          fire(target, "dragover", dt);
          fire(target, "drop", dt);
          fire(cell, "dragend", dt);
        } else {
          dt.setData("text/plain", JSON.stringify({ type: "Item", uuid: token.actor.items.get(drop.itemId)?.uuid }));
          fire(target, "dragover", dt);
          fire(target, "drop", dt);
        }
      }
      if ( remove ) {
        const source = slotEl(remove.set, remove.hand);
        const dt = new DataTransfer();
        fire(source, "dragstart", dt);
        fire(source, "dragend", dt, { clientX: 1, clientY: 1 });
      }
      if ( cycle ) bar.cycleWeapons(cycle);
      // §52: the cog's window — `{ set, hand, itemId }` drags the item from the reserve onto the slot (itemId null: drags
      // the slot onto the reserve, which empties it), `{ hold: set }` takes a set.
      let window = null;
      if ( config ) {
        el.querySelector('[data-action="weaponConfig"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        await pause(800);
        const app = foundry.applications.instances.get("ddu-weapon-sets");
        if ( !app?.element ) throw new Error("weapon sets window not open");
        const root = app.element;
        if ( config.hold !== undefined ) root.querySelector(`button[data-action="hold"][data-set="${config.hold}"]`)?.click();
        else {
          const tile = root.querySelector(`.ddu-weapon-sets__slot[data-set="${config.set}"][data-hand="${config.hand}"]`);
          const source = config.itemId ? root.querySelector(`.ddu-weapon-sets__item[data-item="${config.itemId}"]`) : tile;
          const target = config.itemId ? tile : root.querySelector("[data-part=pool]");
          if ( !source || !target ) throw new Error(`window: no ${source ? "target" : "source"} for ${JSON.stringify(config)}`);
          const dt = new DataTransfer();
          fire(source, "dragstart", dt);
          fire(target, "dragover", dt);
          fire(target, "drop", dt);
          fire(source, "dragend", dt);
        }
        await pause(1500);
        const rows = [...root.querySelectorAll(".ddu-weapon-sets__row")];
        window = {
          rows: rows.map(r => [...r.querySelectorAll(".ddu-weapon-sets__slot")].map(t => ({ img: t.querySelector("img")?.getAttribute("src") ?? null,
            blocked: t.classList.contains("ddu-blocked"), locked: t.classList.contains("ddu-locked"), draggable: t.getAttribute("draggable") === "true" }))),
          // §76: the summoned set's row (locked), apart from the numbered ones: its index among the rows, and whether it can be cleared.
          summoned: rows.findIndex(r => r.classList.contains("ddu-weapon-sets__row--summoned")),
          summonedClear: !!root.querySelector(".ddu-weapon-sets__row--summoned [data-action=clear]"),
          held: rows.findIndex(r => r.classList.contains("ddu-active")),
          pool: root.querySelectorAll(".ddu-weapon-sets__item").length
        };
        await app.close();
      }
      if ( drop || remove || cycle ) await pause(1500);
      // §76: the summoned set's key is « summon », not a number.
      const key = v => ((v === undefined) ? null : (v === "summon") ? v : Number(v));
      const slot = s => s && { set: key(s.dataset.weaponSet), hand: Number(s.dataset.weaponHand), draggable: s.getAttribute("draggable") === "true",
        classes: [...s.classList].filter(c => c.startsWith("ddu-weapon--")), tip: s.dataset.tooltip, action: s.dataset.action ?? null };
      return {
        setsBefore, window,
        big: [...el.querySelectorAll(".ddu-weapons__active .ddu-weapon")].map(slot),
        column: Object.fromEntries(["next", "prev"].map(r => {
          const s = el.querySelector(`.ddu-weapons__set--${r}`);
          return [r, key(s?.dataset.weaponSet)];
        })),
        arrows: el.querySelectorAll(".ddu-weapons__arrow").length,
        weapons: bar.layout.weapons,
        equipped: token.actor.items.filter(i => i.type === "weapon").map(i => ({ id: i.id, name: i.name, equipped: !!i.system.equipped }))
      };
    }
  };
});

Hooks.once("setup", setupCanvas);

Hooks.once("ready", async () => {
  await migrateScale();
  startTheme();
  applyScale();   // the root first: the components draw at the right size
  applyFade();
  startFrieze();
  startParty();
  startBar();
  startDisplay();
  applyScale();   // then each component, at its own size
  applyHotbarSetting();
  startCalendars();
  route("controlToken", "preview", () => {
    if ( preview?.rendered ) preview.render();
  });
  log.info(`ready (combat engine ${engineActive() ? "active" : "missing or on standby"})`);
});
