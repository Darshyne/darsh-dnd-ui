/**
 * Layout step A7a (journal §100, #47): a layout in a JSON file, played without a file dialog on the bench's GM client.
 *  1. Export: the download caught at the Blob and the link Foundry's helper makes, for one click; the file holds the format, the version and the draft's layout only.
 *  2. Import of a given object (the mode's `load`): loaded into the draft (previewed), nothing written; its name, which carries
 *     markup, shown as text in the notification, nothing injected in the page.
 *  3. Refused files (another format, an unknown version): the draft unchanged.
 *  4. « Annuler »: nothing written, the preview back.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "<this file>"` (on the bench: `npm run banc:passe -- "<this file>"`).
 */
const UI_ID = "darsh-dnd-ui";

const PRELUDE = `
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const KEYS = ["scaleBar", "fadeBar", "scaleParty", "fadeParty", "scaleFrieze", "fadeFrieze", "layoutPositions", "partyPosition"];
  const root = () => document.getElementById("ddu-layout-mode");
  const open = async () => { game.keybindings.actions.get("${UI_ID}.layoutMode").onDown({}); await pause(300); };
  const click = async (action, p) => {
    root()?.querySelector(\`button[data-action="\${action}"]\${p ? \`[data-part="\${p}"]\` : ""}\`)?.click();
    await pause(400);
  };
  const storage = game.settings.storage.get("client");
  const snapshot = () => JSON.stringify([KEYS.map(k => storage.getItem("${UI_ID}." + k)),
    game.settings.settings.has("${UI_ID}.layoutTable") ? game.settings.get("${UI_ID}", "layoutTable") : null]);
  const drawn = () => document.querySelector(".ddu-party")?.style.getPropertyValue("--ddu-scale") ?? null;
  const mode = async () => (await import("/modules/${UI_ID}/scripts/apps/layout-mode.mjs")).LayoutMode.current;
`;

export default {
  name: "Combat UI layout A7a: a layout in a JSON file — export, import of a given object, refused files, nothing written (Combat UI §100)",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `${PRELUDE}\n${code}`, args, waitMs: 30000 }))?.result;
    ctx.restore(() => script(`if ( root() ) await click("cancel"); return true;`));

    // 1. Export.
    const s1 = await script(`
      if ( !document.querySelector(".ddu-party") ) return { noParty: true };
      const before = snapshot(), shown = drawn();
      await open(); await click("size+", "party");
      // foundry.utils is a module namespace (read-only): the download is caught where Foundry's helper ends, the Blob and the link.
      // Foundry's helper dispatches a click on a link outside the page (client/utils/helpers.mjs:143): the link is caught when made.
      const blobUrl = URL.createObjectURL, make = document.createElement; let blob = null, name = null;
      URL.createObjectURL = b => { blob = b; return blobUrl.call(URL, b); };
      document.createElement = function(tag, ...rest) {
        const element = make.call(document, tag, ...rest);
        if ( String(tag).toLowerCase() === "a" ) element.addEventListener("click", e => { name = element.download; e.preventDefault(); });
        return element;
      };
      try { await click("export"); await pause(300); }
      finally { URL.createObjectURL = blobUrl; document.createElement = make; }
      const file = blob ? { data: await blob.text(), type: blob.type, name } : null;
      const m = await mode();
      return { before, shown, file, draft: m?.draft?.scaleParty ?? null };`);
    if ( s1?.noParty ) { ctx.log("no Party drawn on this client: not applicable"); return; }
    ctx.log(`1. ${JSON.stringify(s1)}`);
    const data = (() => { try { return JSON.parse(s1?.file?.data); } catch { return null; } })();
    if ( !ctx.expect(data, "1. « Exporter »: a JSON file handed to Foundry's download") ) return;
    ctx.expect(data.format === "darsh-dnd-ui-layout" && data.version === 1 && s1.file.name === `${UI_ID}-layout.json`,
      "1. the file names its format and version");
    ctx.expect(data.name === "", "1. no name in the file: nothing of this client or this world");
    const keys = Object.keys(data.layout ?? {});
    ctx.expect(data.layout.scaleParty === s1.draft && keys.every(k => ["scaleBar", "fadeBar", "scaleParty", "fadeParty", "scaleFrieze",
      "fadeFrieze", "layoutPositions", "partyPosition"].includes(k)) && Object.keys(data).sort().join() === "format,layout,name,version",
      `1. it holds the draft's layout only (${keys.join(", ")}), never the theme`);

    // 2. Import of a given object.
    const s2 = await script(`
      const m = await mode(); const shown = drawn();
      const read = m.load({ format: "darsh-dnd-ui-layout", version: 1, name: "<img src=x onerror=window.__dduXss=1>",
        layout: { scaleParty: 140, fadeParty: "60", theme: "dark", scaleBar: "abc" } });
      await pause(500);
      const notes = [...document.querySelectorAll("#notifications li, #notifications .notification")].map(n => n.textContent).join(" | ");
      return { read, draft: { scaleParty: m.draft.scaleParty, fadeParty: m.draft.fadeParty }, shown, now: drawn(), notes,
        injected: !!document.querySelector("#notifications img") || (window.__dduXss === 1), written: snapshot() };`);
    ctx.log(`2. ${JSON.stringify(s2)}`);
    ctx.expect(s2?.draft?.scaleParty === 140 && s2.draft.fadeParty === "60" && s2.now !== s2.shown,
      "2. imported into the draft and previewed (Party 140 %, opacity 60 %)");
    ctx.expect(s2?.written === s1.before, "2. nothing written before « Enregistrer »");
    ctx.expect(s2?.read?.rejected?.join() === "theme,scaleBar", `2. unknown and invalid values left out and named (${s2?.read?.rejected})`);
    ctx.expect(!s2?.injected && s2?.notes?.includes("<img"), "2. the name with markup shown as text, nothing injected in the page");

    // 3. Refused files.
    const s3 = await script(`
      const m = await mode(); const draft = JSON.stringify(m.draft);
      const a = m.load({ format: "darsh-dnd-ui-theme", version: 1, colors: {} });
      const b = m.load({ format: "darsh-dnd-ui-layout", version: 2, layout: { scaleParty: 50 } });
      return { a, b, same: draft === JSON.stringify(m.draft) };`);
    ctx.log(`3. ${JSON.stringify(s3)}`);
    ctx.expect(s3 && (s3.a === null) && (s3.b === null) && s3.same, "3. another format and an unknown version refused: the draft unchanged");

    // 4. « Annuler ».
    const s4 = await script(`await click("cancel"); await pause(300); return { written: snapshot(), now: drawn(), on: !!root() };`);
    ctx.log(`4. ${JSON.stringify(s4)}`);
    ctx.expect(s4 && !s4.on && (s4.written === s1.before) && (s4.now === s1.shown), "4. « Annuler »: nothing written, the preview back");
  }
};
