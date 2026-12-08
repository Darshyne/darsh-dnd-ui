/**
 * The extension API version 1 on the Bar (docs/EXTENSION-API.md, journal §86), played with the example module
 * `docs/examples/das-ui-extension-example/`: its script is read from this repository and run in the GM page as its `setup` hook
 * would run it (the module is not installed on the bench). On the « Arène de test », Sylaene's Bar (her token controlled by the GM).
 * What is held is what the API promises to other modules: the public selectors, the objects passed to the callbacks and the order
 * the callbacks are called in — the net of the split of apps/bar.mjs (wave D, 2026-12-08).
 *  1. The example registers its tab, action, button, cell decorator and use handler.
 *  2. Default view: the « Spells » tab after the built-in ones, the example's button beside the portrait, lit.
 *  3. The tab: zones side by side with their titles, cells that are no place of the layout (no `data-container`, not draggable),
 *     the registered action as a cell with its icon; `ext.bar.current()`, `ext.bar.resolve()` and `pages()` agree with what is drawn.
 *  4. A click on the action runs its `use`; a click on the button runs its `onClick` and the Bar redraws (lit, then not).
 *  5. Use handlers run by `order` then registration, the first that answers true takes the click and the Bar uses nothing;
 *     the `use` object has the documented fields. Decorators add up in the same order (classes, badge, tooltip line, last colour).
 *  6. `ext.bar.choose`: the Bar's own drawer, resolved by a click on an option, or to null when closed without a choice; the
 *     example's Shift + click on a spell with several slot levels opens it (when Sylaene has such a spell).
 *  7. Logged, not judged: a fingerprint (SHA-1) of what the Bar draws — weapons, filters, grid, tabs, row controls, end circle,
 *     and the rest, HP and slot level drawers — to compare two passes of the same world on two versions of the code.
 * Restored: everything registered here, the tab shown, the token's control.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
import { readFileSync } from "node:fs";

const UI_ID = "darsh-dnd-ui";
const EX_ID = "das-ui-extension-example";
const BENCH = "das-bench";
const TAB = `ext:${EX_ID}.spells`;
const SOURCE = new URL("../../docs/examples/das-ui-extension-example/scripts/example.mjs", import.meta.url);

/** Helpers of the page scripts. */
const PRELUDE = `
  const ui5 = game.modules.get("${UI_ID}");
  const ext = ui5.api.ext;
  const bar = ui5.api.bar;
  const el = bar.element;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const click = (target, init={}) => target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  const outside = () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  const sha = async text => [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text ?? "")))]
    .map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
  const showTab = async tab => { click(el.querySelector('.ddu-tab[data-tab="' + tab + '"]')); await pause(150); };
`;

export default {
  name: "Combat UI Bar: the extension API v1 with the example module — tab, action, button, decorators, use handlers, choice drawer (Combat UI §86)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    const active = (await ctx.call("run-script", { code: `return game.modules.get("${UI_ID}")?.api?.ext?.version ?? null;` }))?.result;
    if ( active !== 1 ) { ctx.log(`Combat UI extension API version 1 not there (${active}): not applicable`); return; }
    const druid = await ctx.token("Sylaene");

    ctx.restore(() => script(`
      for ( const ids of Object.values(ext.list()) ) for ( const id of ids ) {
        if ( id.startsWith("${EX_ID}.") || id.startsWith("${BENCH}.") ) ext.unregister(id);
      }
      delete window.__dasBench;
      if ( bar.actor && el.querySelector('.ddu-tab[data-tab="default"]') ) await showTab("default");
      canvas.tokens.releaseAll();
      return true;`));

    // 1. The example's script, as its `setup` hook would run it.
    const listed = await script(`
      new Function("Hooks", args.source)({ once: (_hook, fn) => fn() });
      return ext.list();`, { source: readFileSync(SOURCE, "utf8") });
    ctx.log(`1. registered: ${JSON.stringify(listed)}`);
    for ( const [kind, name] of [["bar.tab", "spells"], ["bar.action", "ping"], ["bar.button", "toggle-quantity"], ["bar.decorator", "quantity"], ["bar.useHandler", "level-choice"]] ) {
      ctx.expect(listed?.[kind]?.includes(`${EX_ID}.${name}`), `1. the example registered its ${kind} « ${name} »`);
    }

    // Sylaene's Bar: control her token, wait for it to be drawn, on the default tab.
    const ready = await script(`
      canvas.tokens.releaseAll();
      canvas.tokens.get(args.id)?.control({ releaseOthers: true });
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) {
        if ( (bar.actor?.id === canvas.tokens.get(args.id)?.actor?.id) && el.querySelector(".ddu-cell[data-ref]") ) break;
      }
      if ( bar.actor?.id !== canvas.tokens.get(args.id)?.actor?.id ) return null;
      await showTab("default");
      return { cells: el.querySelectorAll(".ddu-cell[data-ref]").length, canEdit: bar.canEdit, collapsed: el.classList.contains("ddu-bar--collapsed") };`, { id: druid.id });
    ctx.expect(!!ready?.cells && !ready.collapsed, `Sylaene's Bar is shown (${JSON.stringify(ready)})`);
    if ( !ready?.cells ) return;

    // 2. Default view.
    let r = await script(`
      const tabs = [...el.querySelectorAll(".ddu-bar__tabs .ddu-tab")];
      const tab = el.querySelector('.ddu-tab[data-tab="${TAB}"]');
      const button = el.querySelector('#ddu-bar .ddu-bar__ext--portrait .ddu-ext-button[data-ext-id="${EX_ID}.toggle-quantity"]');
      return {
        order: tabs.map(t => t.dataset.tab),
        tab: tab ? { ext: tab.classList.contains("ddu-tab--ext"), active: tab.classList.contains("ddu-tab--active"), icon: !!tab.querySelector("i.fa-wand-sparkles"), text: tab.textContent.trim(), action: tab.dataset.action } : null,
        button: button ? { on: button.classList.contains("ddu-on"), icon: !!button.querySelector("i.fa-hashtag"), action: button.dataset.action, hidden: button.parentElement.hidden } : null,
        current: (({ actor, tab, visible }) => ({ actor: actor?.id ?? null, tab, visible }))(ext.bar.current())
      };`);
    ctx.log(`2. default view: ${JSON.stringify(r)}`);
    ctx.expect(r?.order?.join() === ["default", "common", "class", "items", "passives", "custom", TAB].join(), `2. the « Spells » tab comes after the built-in ones (${r?.order})`);
    ctx.expect(r?.tab?.ext && !r.tab.active && r.tab.icon && (r.tab.text === "Spells") && (r.tab.action === "tab"), `2. the tab button: .ddu-tab--ext, its icon and label (${JSON.stringify(r?.tab)})`);
    ctx.expect(r?.button?.on && r.button.icon && !r.button.hidden && (r.button.action === "extButton"), `2. the example's button beside the portrait, lit (${JSON.stringify(r?.button)})`);
    ctx.expect(r?.current?.visible && (r.current.tab === "default"), `2. ext.bar.current() says the default tab (${JSON.stringify(r?.current)})`);

    // 3. The tab.
    r = await script(`
      await showTab("${TAB}");
      const grid = el.querySelector(".ddu-bar__grid");
      const zones = [...grid.querySelectorAll(".ddu-bar__zone")];
      const cells = [...grid.querySelectorAll(".ddu-cell[data-ref]")];
      const action = grid.querySelector('.ddu-cell[data-ref="Ext.${EX_ID}.ping"]');
      const spell = cells.find(c => c.dataset.ref.startsWith("Item."));
      const resolved = spell ? ext.bar.resolve(spell.dataset.ref) : null;
      const page = bar.pages().find(p => p.tab === "${TAB}");
      return {
        gridExt: grid.classList.contains("ddu-bar__grid--ext"),
        zones: zones.map(z => ({ id: z.dataset.extZone, label: z.querySelector(".ddu-bar__zonelabel")?.textContent ?? null, cells: z.querySelectorAll(".ddu-cell[data-ref]").length })),
        gaps: grid.querySelectorAll(".ddu-bar__zonegap").length,
        separators: grid.querySelectorAll(".ddu-bar__separator").length,
        cells: cells.length,
        inLayout: grid.querySelectorAll(".ddu-cell[data-container]").length,
        draggable: grid.querySelectorAll('.ddu-cell[draggable="true"]').length,
        noZone: cells.filter(c => c.dataset.extZone === undefined).length,
        action: action ? { ext: action.classList.contains("ddu-cell--ext"), icon: !!action.querySelector("i.ddu-cell__icon.fa-location-crosshairs"), zone: action.dataset.extZone } : null,
        resolved: resolved ? { type: resolved.item?.type ?? null, mine: resolved.item?.parent?.id === bar.actor.id } : null,
        tabActive: el.querySelector('.ddu-tab[data-tab="${TAB}"]').classList.contains("ddu-tab--active"),
        current: ext.bar.current().tab,
        page: page ? { label: page.label, cells: page.cells.length, refs: page.cells.map(c => c.ref).join() === cells.map(c => c.dataset.ref).join() } : null
      };`);
    ctx.log(`3. the tab: ${JSON.stringify(r)}`);
    ctx.expect(r?.gridExt && r.tabActive && (r.current === TAB), `3. the tab is shown: .ddu-bar__grid--ext, its button active, ext.bar.current() says it (${r?.current})`);
    ctx.expect((r?.zones?.length >= 2) && r.zones.every(z => z.id && z.label) && (r.zones.at(-1).id === "tools") && (r.gaps === r.zones.length - 1),
      `3. its zones side by side, each with its title, « tools » last (${JSON.stringify(r?.zones)}, ${r?.gaps} gaps)`);
    ctx.expect((r?.cells > 1) && (r.inLayout === 0) && (r.draggable === 0) && (r.noZone === 0) && (r.separators === 0),
      `3. ${r?.cells} cells, none a place of the layout: no data-container (${r?.inLayout}), not draggable (${r?.draggable}), no red bar (${r?.separators})`);
    ctx.expect(r?.action?.ext && r.action.icon && (r.action.zone === "tools"), `3. the registered action is a cell with its icon (${JSON.stringify(r?.action)})`);
    ctx.expect((r?.resolved?.type === "spell") && r.resolved.mine, `3. ext.bar.resolve() gives a spell cell's item (${JSON.stringify(r?.resolved)})`);
    ctx.expect((r?.page?.label === "Spells") && r.page.refs, `3. pages() lists the tab with the same cells, in order (${JSON.stringify(r?.page)})`);

    // 4. The action's click, the button's click.
    r = await script(`
      let pings = 0;
      canvas.ping = () => { pings++; };
      try {
        click(el.querySelector('.ddu-cell[data-ref="Ext.${EX_ID}.ping"]'));
        await pause(200);
      } finally { delete canvas.ping; }
      const lit = () => el.querySelector('.ddu-ext-button[data-ext-id="${EX_ID}.toggle-quantity"]')?.classList.contains("ddu-on");
      const states = [lit()];
      for ( let i = 0; i < 2; i++ ) {
        click(el.querySelector('.ddu-ext-button[data-ext-id="${EX_ID}.toggle-quantity"]'));
        await pause(300);
        states.push(lit());
      }
      return { pings, states, tab: ext.bar.current().tab };`);
    ctx.log(`4. clicks: ${JSON.stringify(r)}`);
    ctx.expect(r?.pings === 1, `4. a click on the action cell runs its use() once (${r?.pings})`);
    ctx.expect(r?.states?.join() === "true,false,true", `4. the button's onClick runs and the Bar redraws: lit, not lit, lit (${r?.states})`);
    ctx.expect(r?.tab === TAB, `4. the tab stays shown through the redraws (${r?.tab})`);

    // 5. Order of the callbacks, shape of what they receive.
    r = await script(`
      const calls = window.__dasBench = [];
      let useKeys = null;
      let cellKeys = null;
      // Registered in the wrong order on purpose: « order » decides.
      ext.bar.registerUseHandler("${BENCH}.second", () => { calls.push("second"); return true; }, { order: 20 });
      ext.bar.registerUseHandler("${BENCH}.third", () => { calls.push("third"); return true; }, { order: 30 });
      ext.bar.registerUseHandler("${BENCH}.first", use => { calls.push("first"); useKeys = Object.keys(use).sort(); return false; }, { order: 10 });
      ext.bar.registerDecorator("${BENCH}.deco-b", () => ({ classes: ["das-bench-b"], color: "#445566" }), { order: 2 });
      ext.bar.registerDecorator("${BENCH}.deco-a", cell => {
        cellKeys ??= Object.keys(cell).sort();
        return { classes: ["das-bench-a"], color: "#112233", badges: [{ text: "A", corner: "tr" }], tooltip: ["das bench line"] };
      }, { order: 1 });
      await pause(300);
      const spell = [...el.querySelectorAll(".ddu-cell[data-ref]")].find(c => c.dataset.ref.startsWith("Item."));
      const badge = spell.querySelector(".ddu-ext-badge");
      const drawn = {
        classes: spell.className.includes("das-bench-a das-bench-b"),
        color: spell.style.getPropertyValue("--ddu-ext-color").trim(),
        badge: badge ? { corner: badge.classList.contains("ddu-ext-badge--tr"), text: badge.textContent } : null,
        tooltip: (spell.dataset.tooltipHtml ?? "").includes("das bench line"),
        decorated: el.querySelectorAll(".ddu-cell.das-bench-a[data-ref]").length === el.querySelectorAll(".ddu-cell[data-ref]").length
      };
      const messages = game.messages.size;
      click(spell);
      await pause(600);
      const used = { calls: [...calls], popup: !!el.querySelector(".ddu-bar__popup"), messages: game.messages.size - messages, zone: spell.dataset.extZone };
      for ( const id of ["first", "second", "third", "deco-a", "deco-b"] ) ext.unregister("${BENCH}." + id);
      await pause(300);
      return { drawn, used, useKeys, cellKeys, left: el.querySelectorAll(".das-bench-a, .das-bench-b").length };`);
    ctx.log(`5. callbacks: ${JSON.stringify(r)}`);
    ctx.expect(r?.used?.calls?.join() === "first,second", `5. use handlers run by order, the first that answers true takes the click (${r?.used?.calls})`);
    ctx.expect((r?.used?.messages === 0) && !r.used.popup, `5. the click taken, the Bar uses nothing: no card (${r?.used?.messages}), no drawer`);
    const USE_KEYS = ["activity", "actor", "container", "cost", "disabled", "event", "item", "kind", "name", "quantity", "ref", "spellLevel", "tab", "upcast", "uses"];
    ctx.expect(r?.useKeys?.join() === USE_KEYS.join(), `5. the use object has the documented fields (${r?.useKeys})`);
    ctx.expect(r?.cellKeys?.join() === USE_KEYS.filter(k => !["event", "upcast"].includes(k)).join(), `5. the cell object of a decorator has the documented fields (${r?.cellKeys})`);
    ctx.expect(r?.drawn?.classes && (r.drawn.color === "#445566") && r.drawn.badge?.corner && (r.drawn.badge.text === "A") && r.drawn.tooltip && r.drawn.decorated,
      `5. decorators add up in order: classes, last colour, badge in its corner, tooltip line, on every cell (${JSON.stringify(r?.drawn)})`);
    ctx.expect(r?.left === 0, `5. unregistered: the decorations are gone (${r?.left})`);

    // 6. The choice drawer.
    r = await script(`
      const messages = game.messages.size;
      const muted = () => el.querySelectorAll("[data-ddu-muted]").length;
      const options = [{ id: "one", label: "One" }, { id: "two", label: "Two", disabled: true },
        { id: "three", label: "Three", icon: "fa-solid fa-fire", color: "#e25822", hint: "A hint" }];
      let first = ext.bar.choose({ title: "Bench choice", options });
      await pause(150);
      const pop = el.querySelector(".ddu-bar__popup.ddu-bar__choice");
      const buttons = pop ? [...pop.querySelectorAll('button[data-action="extChoice"]')] : [];
      const drawer = pop ? {
        title: pop.querySelector(".ddu-bar__choicetitle")?.textContent ?? null,
        ids: buttons.map(b => b.dataset.choice), disabled: buttons.map(b => b.disabled),
        colored: buttons[2]?.classList.contains("ddu-ext-colored") && (buttons[2].style.getPropertyValue("--ddu-ext-color").trim() === "#e25822"),
        icon: !!buttons[2]?.querySelector("i.fa-fire"), muted: muted()
      } : null;
      if ( buttons[2] ) click(buttons[2]);
      first = await Promise.race([first, pause(2000).then(() => "timeout")]);
      const afterPick = { popup: !!el.querySelector(".ddu-bar__popup"), muted: muted() };
      let second = ext.bar.choose({ title: "Bench choice", options });
      await pause(150);
      outside();
      second = await Promise.race([second, pause(2000).then(() => "timeout")]);
      const none = await ext.bar.choose({ title: "Bench choice", options: [] });
      // The example's use handler: Shift + click on a spell with several slot levels.
      const upcast = el.querySelector(".ddu-cell.ddu-cell--upcast[data-ref]");
      let example = null;
      if ( upcast ) {
        click(upcast, { shiftKey: true });
        await pause(400);
        const p = el.querySelector(".ddu-bar__popup.ddu-bar__choice");
        example = { open: !!p, title: p?.querySelector(".ddu-bar__choicetitle")?.textContent ?? null, options: p?.querySelectorAll('button[data-action="extChoice"]').length ?? 0 };
        outside();
        await pause(300);
        example.closed = !el.querySelector(".ddu-bar__popup");
      }
      return { drawer, first, afterPick, second, none, example, messages: game.messages.size - messages };`);
    ctx.log(`6. choice drawer: ${JSON.stringify(r)}`);
    ctx.expect((r?.drawer?.title === "Bench choice") && (r.drawer.ids.join() === "one,two,three") && (r.drawer.disabled.join() === "false,true,false") && r.drawer.colored && r.drawer.icon,
      `6. ext.bar.choose opens the Bar's drawer on the options: title, ids, disabled, colour, icon (${JSON.stringify(r?.drawer)})`);
    ctx.expect(r?.drawer?.muted > 0, `6. while the drawer is open the Bar's tooltips are muted (${r?.drawer?.muted})`);
    ctx.expect((r?.first === "three") && !r.afterPick.popup && (r.afterPick.muted === 0), `6. a click on an option resolves to its id and closes the drawer (${r?.first}, ${JSON.stringify(r?.afterPick)})`);
    ctx.expect((r?.second === null) && (r.none === null), `6. closed without a choice, or without option: null (${r?.second}, ${r?.none})`);
    if ( r?.example ) {
      ctx.expect(r.example.open && r.example.title?.includes("which level?") && (r.example.options >= 2) && r.example.closed,
        `6. the example's Shift + click asks the slot level in the Bar's drawer (${JSON.stringify(r.example)})`);
    } else ctx.log("6. no spell with several slot levels on Sylaene: the example's Shift + click is not played");
    ctx.expect(r?.messages === 0, `6. nothing was cast (${r?.messages})`);

    // 7. Fingerprints of what the Bar draws (logged: compare two passes).
    r = await script(`
      const out = {};
      const part = async (name, selector) => { out[name] = await sha(el.querySelector(selector)?.outerHTML ?? null); };
      const popup = async name => { out[name] = el.querySelector(".ddu-bar__popup") ? await sha(el.querySelector(".ddu-bar__popup").outerHTML) : null; };
      out.extGrid = await sha(el.querySelector(".ddu-bar__grid").outerHTML);
      const level = el.querySelector(".ddu-cell.ddu-cell--upcast[data-ref]");
      if ( level ) { click(level); await pause(200); await popup("levelsDrawer"); outside(); await pause(150); }
      await showTab("default");
      for ( const [name, selector] of [["weapons", ".ddu-bar__weapons"], ["filters", ".ddu-bar__filters"], ["effects", ".ddu-bar__effects"],
        ["grid", ".ddu-bar__grid"], ["tabs", ".ddu-bar__tabs"], ["rows", ".ddu-bar__rows"], ["end", ".ddu-bar__end"], ["extPortrait", ".ddu-bar__ext--portrait"]] ) await part(name, selector);
      // What the weapons block shows, in clear: its fingerprint depends on what the earlier scenarios of a pass left in her hands.
      const box = el.querySelector(".ddu-bar__weapons");
      const weapons = box ? { box: [box.className, box.getAttribute("style")].filter(Boolean).join(" · "),
        slots: [...box.querySelectorAll(".ddu-weapon")].map(w => [w.dataset.weaponSet + "." + w.dataset.weaponHand, w.dataset.tooltip,
          w.className.replace(/ddu-weapon(--)?/g, "").trim(), w.querySelector("img")?.getAttribute("src")?.split("/").pop() ?? "",
          w.querySelector(".ddu-ammo__qty")?.textContent ?? ""].filter(Boolean).join(" ")),
        nonLethal: box.querySelector(".ddu-nonlethal")?.className ?? null, html: box.outerHTML.length } : null;
      const rest = el.querySelector('[data-action="rest"]:not([disabled])');
      if ( rest ) { click(rest); await pause(150); await popup("restDrawer"); outside(); await pause(150); }
      el.querySelector(".ddu-bar__portrait").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      await pause(150);
      const hp = el.querySelector(".ddu-bar__popup.ddu-bar__hppop");
      out.hpDrawer = hp ? await sha(hp.outerHTML) : null;
      const hpButtons = hp ? [...hp.querySelectorAll('button[data-action="hpApply"]')].map(b => b.dataset.kind) : [];
      hp?.querySelector("input")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      await pause(150);
      return { out, weapons, hpButtons, closed: !el.querySelector(".ddu-bar__popup"), muted: el.querySelectorAll("[data-ddu-muted]").length };`);
    ctx.log(`7. fingerprints: ${JSON.stringify(r?.out)}`);
    ctx.log(`7. weapons block: ${JSON.stringify(r?.weapons)}`);
    ctx.expect(r?.hpButtons?.join() === "damage,heal,temp", `7. a right-click on the portrait opens the HP drawer: damage, heal, temporary (${r?.hpButtons})`);
    ctx.expect(r?.closed && (r.muted === 0), `7. Escape closes it, the tooltips are back (${r?.closed}, ${r?.muted})`);
  }
};
