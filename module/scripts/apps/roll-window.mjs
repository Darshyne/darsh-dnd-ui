/**
 * §54 (issue #6): the BG3-style roll window, when the GM asks for a roll (engine, its SPEC §242). Full screen, darkened:
 * the GM's label, the skill and the check, the medallion (DC — "?" when hidden —, one or two d20s to click, the roll mode),
 * one tile per bonus (ability, proficiency, sheet bonus, dice of an effect such as Guidance, GM modifier), one tile
 * per possible help (Guidance, Bardic Inspiration, Help: a click asks the helper for it, through the engine — only one of each kind),
 * the total bonus ("+7~10"), force Advantage or Disadvantage, Cancel.
 *
 * The roll mode: that of the GM's request, of Help and of the system (sheet, conditions, feats, spells: `prompt.mode`, read by the engine as
 * dnd5e will read it) — unless the player forces Advantage or Disadvantage (`prompt.roll({ mode })`).
 *
 * The roll is dnd5e's, made by the engine. With Dice So Nice, its dice roll as usual (full screen, its configuration) while
 * the medallion's d20 spins; when Dice So Nice has given its result, the d20 stops on the number rolled, then each bonus adds up
 * (as in BG3: the tile lights up, the number grows), then the final total, then the verdict (Success / Failure banner, when the DC is
 * visible). Without Dice So Nice, only the medallion's d20 spins. Each player only sees the Dice So Nice dice of their own roll
 * (runtime/roll-window.mjs).
 *
 * Skinning: everything goes through `--ddu-roll-*` variables; if the frame images are placed in `assets/roll/` (template in
 * `docs/gabarit-cadre-jet.md`), the window takes them (`data-skin` attribute on the root), otherwise it draws itself in CSS.
 */
import { loc } from "../shared.mjs";
import { bonusRange, rangeText, diceShown, effectiveMode } from "../core/roll-window.mjs";
import { rollBreakdown, rollMode } from "../adapter/engine.mjs";
import { stillSrc } from "../adapter/media.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const ASSETS = "modules/darsh-dnd-ui/assets/roll";
/** The frame images, one per slot (WebP, double resolution); `d20`: the face of the medallion's d20. */
export const SKIN_SLOTS = Object.freeze(["medallion", "tile", "tile-active", "banner", "button", "d20"]);
const ABILITY_ICONS = { str: "fa-hand-fist", dex: "fa-feather", con: "fa-heart-pulse", int: "fa-brain", wis: "fa-eye", cha: "fa-masks-theater" };
const KIND_ICONS = { proficiency: "fa-medal", bonus: "fa-plus", dice: "fa-dice", exhaustion: "fa-face-tired", request: "fa-crown",
  inspiration: "fa-music" };
const AID_LABELS = { guidance: "Roll.Aid.Guidance", inspiration: "Roll.Aid.Inspiration", help: "Roll.Aid.Help" };
const RESULT_MS = 8000;   // the result stays displayed (the Close button, or a click, closes sooner)
const STEP_MS = 380;   // one tile adding to the total
const SPIN_MS = 900;   // without Dice So Nice: the d20 spins at least this long
const DSN_MAX_MS = 12000;   // Dice So Nice is never waited for any longer
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The images present, looked up once per session (one HEAD request per slot). */
let skins = null;
function findSkins() {
  skins ??= Promise.all(SKIN_SLOTS.map(slot => fetch(`${ASSETS}/${slot}.webp`, { method: "HEAD" })
    .then(r => (r.ok ? slot : null), () => null))).then(found => new Set(found.filter(Boolean)));
  return skins;
}

/** Will Dice So Nice show this roll in 3D on this machine? */
const dice3dShown = () => !!(game.dice3d?.box && (game.dice3d.isEnabled?.() ?? true));

/** A d20 seen from the front: hexagon, central triangle linked to the neighbouring vertices; the value in the centre (`counting`: it carries the tally). */
function d20Svg(value, state="", counting=false) {
  const hex = "50,4 90,27 90,73 50,96 10,73 10,27";
  const tri = "50,24 78,68 22,68";
  const edges = [[50, 24, 50, 4], [50, 24, 10, 27], [50, 24, 90, 27], [22, 68, 10, 27], [22, 68, 10, 73], [22, 68, 50, 96],
    [78, 68, 90, 27], [78, 68, 90, 73], [78, 68, 50, 96]].map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join("");
  return `<svg class="ddu-roll__d20 ${state}" viewBox="0 0 100 100" aria-hidden="true">
    <polygon class="face" points="${hex}"/><g class="edges">${edges}</g><polygon class="inner" points="${tri}"/>
    <text x="50" y="58"${counting ? ` class="ddu-roll__count"` : ""}>${esc(value)}</text></svg>`;
}

/** The same, as an image (theme's `d20` slot): the die face, the value written on top. */
function d20Image(value, state="", counting=false) {
  return `<span class="ddu-roll__d20 ddu-roll__d20--image ${state}"><img src="${ASSETS}/d20.webp" alt="" draggable="false">
    <span${counting ? ` class="ddu-roll__count"` : ""}>${esc(value)}</span></span>`;
}

/** The windows open on this machine (runtime/roll-window.mjs refreshes them when an effect changes on their character). */
export const OPEN_WINDOWS = new Set();

export class RollWindow {
  /** @param {object} prompt  What the engine provides (its runtime/group-roll.mjs). */
  constructor(prompt) {
    this.prompt = prompt;
    this.actor = prompt.actor;
    this.request = prompt.request;
    this.tiles = prompt.breakdown ?? [];
    /** The state of each help: `pending`, `granted`, `refused`. */
    this.aidState = new Map();
    this.helped = false;   // Help granted: Advantage
    this.forced = null;    // "advantage" | "disadvantage": forced by the player
    this.phase = "ready";   // ready → rolling → result
    this.result = null;
    this.skins = new Set();
    this.element = null;
  }

  /** Opens the window; the promise resolves when it closes (roll made or cancelled). */
  run() {
    const { promise, resolve } = Promise.withResolvers();
    this.resolve = resolve;
    OPEN_WINDOWS.add(this);
    this.prompt.signal?.addEventListener("abort", () => this.close(), { once: true });
    findSkins().then(found => {
      this.skins = found;
      if ( !this.element ) return;
      this.element.dataset.skin = [...found].join(" ");
      if ( (this.phase === "ready") && found.has("d20") ) this.render();
    });
    this.render();
    if ( this.prompt.deadline ) this.timer = setInterval(() => this.#tick(), 1000);
    return promise;
  }

  /** The roll mode and where it comes from (core/roll-window.mjs `effectiveMode`). */
  get mode() {
    return effectiveMode({ request: this.request, system: this.prompt.mode ?? {}, helped: this.helped, forced: this.forced });
  }

  /** Title and subtitle in the BG3 manner: the skill, then "Test de Dextérité". */
  #titles() {
    const { type, key } = this.request;
    const abilities = CONFIG.DND5E.abilities ?? {};
    // §61: the initiative asked for when a combat starts (engine §397) — "Initiative", then its ability check.
    if ( type === "initiative" ) {
      const initKey = this.actor.system.attributes?.init?.ability || CONFIG.DND5E.defaultAbilities?.initiative || "dex";
      const ability = game.i18n.localize(abilities[initKey]?.label ?? initKey);
      return [game.i18n.localize("DND5E.Initiative"), loc("Roll.CheckOf", { ability })];
    }
    const abilityKey = (type === "check" || type === "save") ? key
      : (this.request.ability ?? (type === "skill" ? this.actor.system.skills?.[key]?.ability : this.actor.system.tools?.[key]?.ability)
        ?? CONFIG.DND5E.skills?.[key]?.ability ?? "int");
    const ability = game.i18n.localize(abilities[abilityKey]?.label ?? abilityKey);
    if ( type === "skill" ) return [game.i18n.localize(CONFIG.DND5E.skills?.[key]?.label ?? key), loc("Roll.CheckOf", { ability })];
    if ( type === "tool" ) {
      const tool = globalThis.dnd5e?.documents?.Trait?.keyLabel?.(key, { trait: "tool" }) ?? key;
      return [tool, loc("Roll.CheckOf", { ability })];
    }
    return [ability, loc(type === "save" ? "Roll.Save" : "Roll.Check")];
  }

  #tileHtml(tile, index) {
    const icon = tile.kind === "ability" ? (ABILITY_ICONS[tile.key] ?? "fa-dice-d20") : KIND_ICONS[tile.kind] ?? "fa-plus";
    const label = tile.kind === "request" ? loc("Roll.GMModifier") : tile.kind === "proficiency" ? loc("Roll.Proficiency", { name: tile.label })
      : tile.kind === "inspiration" ? loc("Roll.Inspired", { name: tile.label }) : tile.label;
    // A die held in reserve (Bardic Inspiration already received): it is only added after a failure, if the player wants it.
    const reserve = tile.reserve ? ` data-tooltip="${esc(loc("Roll.ReserveHint"))}"` : "";
    const art = tile.img ? `<img src="${esc(tile.img)}" alt="" draggable="false">` : `<i class="fa-solid ${icon}"></i>`;
    const used = tile.reserve && this.reserveUsed ? " applied" : "";   // the reserve die has been used: its tile stays lit
    return `<div class="ddu-roll__tile ddu-frame--roll-tile${tile.reserve ? " reserve" : ""}${used}" data-kind="${esc(tile.kind)}" data-tile="${index}"${reserve}>
      <b class="value">${esc(tile.value)}</b><span class="art">${art}</span><span class="label">${esc(label)}</span>
      ${tile.reserve ? `<small class="ddu-roll__reserve">${esc(loc("Roll.Reserve"))}</small>` : ""}</div>`;
  }

  /** Is a help of this kind already asked for or granted? Only one of each kind per roll. */
  #kindTaken(kind) {
    return [...this.aidState].some(([i, st]) => (this.prompt.aids[i]?.kind === kind) && (st !== "refused"));
  }

  #aidHtml(aid, index) {
    const own = this.aidState.get(index) ?? "";
    const status = own || (this.#kindTaken(aid.kind) ? "taken" : "");
    const value = aid.kind === "help" ? "" : aid.kind === "inspiration" ? `+${aid.formula ?? "d6"}` : "+1d4";
    const label = loc(AID_LABELS[aid.kind], { name: aid.helper.name });
    // Video token (§64): still image (thumbnail, otherwise the helper's portrait); once the thumbnail arrives, the window redraws.
    const art = stillSrc(aid.token?.texture?.src ?? aid.helper.img, aid.helper.img, () => { if ( this.element ) this.render(); });
    const tip = status ? loc(`Roll.AidState.${status}`) : loc(`Roll.AidHint.${aid.kind}`);
    const advantage = aid.kind === "help" ? `<i class="fa-solid fa-angles-up adv"></i>` : "";
    return `<button type="button" class="ddu-roll__tile ddu-roll__aid ddu-frame--roll-tile" data-aid="${index}" data-status="${status}"
      data-tooltip="${esc(tip)}" ${status || (this.phase !== "ready") ? "disabled" : ""}>
      <b class="value">${esc(value)}${advantage}</b><span class="art"><img src="${esc(art)}" alt="" draggable="false"></span>
      <span class="label">${esc(label)}</span></button>`;
  }

  /** The mode in the medallion: green arrow up (Advantage) or red arrow down (Disadvantage), and where it comes from. */
  #modeHtml() {
    const { mode, sources } = this.mode;
    if ( mode === "normal" ) return "";
    const from = sources[mode].map(s => loc(`Roll.Source.${s}`)).join(", ");
    const icon = mode === "advantage" ? "fa-arrow-up" : "fa-arrow-down";
    return `<p class="ddu-roll__mode ${mode === "advantage" ? "adv" : "dis"}" data-tooltip="${esc(from)}">
      <i class="fa-solid ${icon}"></i> ${esc(loc(mode === "advantage" ? "Roll.Advantage" : "Roll.Disadvantage"))}
      <small>${esc(from)}</small></p>`;
  }

  /** Force Advantage or Disadvantage (a second click hands control back to the GM and the system). */
  #forceHtml() {
    if ( this.phase !== "ready" ) return "";
    const button = (mode, icon) => `<button type="button" class="ddu-roll__force ${mode}${this.forced === mode ? " on" : ""}" data-force="${mode}"
      data-tooltip="${esc(loc(`Roll.ForceHint.${mode}`))}"><i class="fa-solid ${icon}"></i> ${esc(loc(`Roll.Force.${mode}`))}</button>`;
    return `<div class="ddu-roll__forces">${button("advantage", "fa-arrow-up")}${button("disadvantage", "fa-arrow-down")}</div>`;
  }

  #diceHtml() {
    const { mode } = this.mode;
    const count = diceShown({ advantage: mode === "advantage", disadvantage: mode === "disadvantage" });
    const draw = this.skins.has("d20") ? d20Image : d20Svg;
    if ( this.phase !== "result" ) return Array.from({ length: count }, () => draw(20)).join("");
    const values = this.result?.d20s?.length ? this.result.d20s : [this.result?.kept ?? 20];
    const keptIndex = Math.max(0, values.indexOf(this.result?.kept));
    return values.map((v, i) => {
      const state = (values.length === 1) ? "kept" : (i === keptIndex ? "kept" : "dropped");
      const counting = i === keptIndex;
      return draw(counting ? (this.result?.shown ?? v) : v, state, counting);
    }).join("");
  }

  render() {
    const r = this.request;
    const [title, subtitle] = this.#titles();
    const pending = [...this.aidState.values()].includes("pending");
    // Bardic Inspiration does not enter into it: its die is rolled after the check, if failed (engine, runtime/roll-bonus.mjs).
    const range = rangeText(bonusRange(this.tiles.filter(t => !t.reserve).map(t => t.value)));
    const dc = r.hideDc && (r.dc === null) ? "?" : r.dc;
    // Without DC, the space remains: the dice do not move within the frame (the medallion template provides for it).
    const dcBlock = (dc === null) || (dc === undefined) ? `<div class="ddu-roll__dc"></div>`
      : `<div class="ddu-roll__dc"><small>${esc(loc("Roll.DC"))}</small><b>${esc(dc)}</b></div>`;
    let banner = `<button type="button" class="ddu-roll__banner" data-act="roll" ${pending ? "disabled" : ""}>${esc(loc(pending ? "Roll.Waiting" : "Roll.Click"))}</button>`;
    if ( this.phase === "rolling" ) banner = `<p class="ddu-roll__banner">${esc(loc("Roll.Rolling"))}</p>`;
    let ribbon = "";
    if ( this.phase === "result" ) {
      banner = `<p class="ddu-roll__banner ddu-roll__result"></p>`;   // the space remains; the Success / Failure banner goes there
      const outcome = this.result?.success === true ? "success" : this.result?.success === false ? "failure" : "";
      if ( outcome && this.result?.final ) {
        ribbon = `<p class="ddu-roll__ribbon ${outcome}">${esc(loc(outcome === "success" ? "Roll.Success" : "Roll.Failure"))}</p>`;
      }
    }
    const left = this.prompt.deadline ? Math.max(0, Math.ceil((this.prompt.deadline - Date.now()) / 1000)) : null;
    const html = `
      <div class="ddu-roll__stage">
        ${r.label ? `<p class="ddu-roll__label">${esc(r.label)}</p>` : ""}
        <h2 class="ddu-roll__title">${esc(title)}</h2>
        <p class="ddu-roll__subtitle">${esc(subtitle)} · ${esc(this.actor.name)}</p>
        <div class="ddu-roll__medallion ddu-frame--roll-medallion">
          ${dcBlock}
          <div class="ddu-roll__dice ${this.phase}" data-act="roll">${this.#diceHtml()}</div>
          ${banner}
          ${this.#modeHtml()}
          ${ribbon}
        </div>
        <div class="ddu-roll__tiles">${this.tiles.map((t, i) => this.#tileHtml(t, i)).join("")}${this.prompt.aids.map((a, i) => this.#aidHtml(a, i)).join("")}</div>
        <p class="ddu-roll__total">${esc(loc("Roll.Total"))} <b>${esc(range)}</b></p>
        ${this.#forceHtml()}
        ${left !== null && this.phase === "ready" ? `<p class="ddu-roll__clock"><i class="fa-regular fa-hourglass-half"></i> ${left}</p>` : ""}
        ${this.phase === "ready" ? `<button type="button" class="ddu-roll__cancel" data-act="cancel">${esc(loc("Roll.Cancel"))}</button>` : ""}
        ${(this.phase === "result") && this.result?.final ? `<button type="button" class="ddu-roll__cancel" data-act="cancel">${esc(loc("Roll.Close"))}</button>` : ""}
      </div>`;
    if ( !this.element ) {
      this.element = document.createElement("div");
      this.element.className = "ddu-roll";
      // The rank of a window that opens (ApplicationV2._maxZ, client/applications/api/application.mjs:131): above what is
      // already open, below what will open — the Bardic Inspiration choice after a failure stayed hidden underneath (seen by the user).
      const Api = foundry.applications.api.ApplicationV2;
      if ( Number.isFinite(Api._maxZ) ) this.element.style.zIndex = String(++Api._maxZ);
      this.element.addEventListener("click", event => this.#onClick(event));
      document.body.append(this.element);
    }
    this.element.dataset.phase = this.phase;
    this.element.innerHTML = html;
    // On a small screen, the window shrinks to fit in height (seen in 1440 × 900: the title and Cancel stuck out).
    const stage = this.element.querySelector(".ddu-roll__stage");
    const fit = Math.min(1, (window.innerHeight * 0.92) / (stage?.offsetHeight || 1));
    if ( stage && (fit < 1) ) stage.style.transform = `scale(${fit.toFixed(3)})`;
  }

  #tick() {
    const clock = this.element?.querySelector(".ddu-roll__clock");
    if ( !clock || !this.prompt.deadline ) return;
    clock.lastChild.textContent = ` ${Math.max(0, Math.ceil((this.prompt.deadline - Date.now()) / 1000))}`;
  }

  #onClick(event) {
    const act = event.target.closest("[data-act]")?.dataset.act;
    const aid = event.target.closest("[data-aid]");
    const force = event.target.closest("[data-force]");
    if ( aid && !aid.disabled ) return this.#askAid(Number(aid.dataset.aid));
    if ( force && (this.phase === "ready") ) {
      this.forced = (this.forced === force.dataset.force) ? null : force.dataset.force;
      return this.render();
    }
    if ( act === "cancel" ) return this.close();
    if ( (act === "roll") && (this.phase === "ready") && ![...this.aidState.values()].includes("pending") ) return this.#roll();
    if ( this.phase === "result" ) return this.close();
  }

  async #askAid(index) {
    const aid = this.prompt.aids[index];
    if ( !aid || this.aidState.has(index) || this.#kindTaken(aid.kind) ) return;
    this.aidState.set(index, "pending");
    this.render();
    let granted = false;
    try { granted = await this.prompt.askAid(aid); }
    catch ( err ) { console.error(err); }
    this.aidState.set(index, granted ? "granted" : "refused");
    if ( granted && (aid.kind === "help") ) this.helped = true;
    // Granted Guidance adds its 1d4 to the sheet: the tiles are read again.
    if ( granted && (aid.kind === "guidance") ) this.tiles = rollBreakdown(this.actor, this.request) ?? this.tiles;
    if ( this.element ) this.render();
  }

  /**
   * Dice So Nice throws full screen, above everything: in its "below the interface" setting, its canvas would go under the window —
   * it is raised just above for the duration of the roll. Returns the function that puts it back.
   */
  #liftDice() {
    const canvas = game.dice3d?.canvas;
    const ours = Number(this.element?.style.zIndex) || 0;
    if ( !canvas || ((Number(getComputedStyle(canvas).zIndex) || 0) > ours) ) return () => {};
    const before = canvas.style.zIndex;
    canvas.style.zIndex = String(ours + 1);
    return () => { canvas.style.zIndex = before; };
  }

  async #roll() {
    this.phase = "rolling";
    this.render();
    const started = Date.now();
    const dsn = dice3dShown();
    const lower = dsn ? this.#liftDice() : () => {};
    let message = null;
    // `deferBonus`: the after-roll dice (Bardic Inspiration…) wait until the player has seen their result (`afterRoll`, below).
    try { message = await this.prompt.roll({ advantage: this.helped, mode: this.forced, deferBonus: true }); }
    catch ( err ) { console.error(err); }
    if ( !(message instanceof ChatMessage) || !this.element ) {
      lower();
      return this.close();
    }
    // The medallion's d20 spins as long as Dice So Nice rolls (otherwise for a moment), then stops on the number rolled.
    if ( dsn ) {
      const wait = game.dice3d.waitFor3DAnimationByMessageID?.(message.id) ?? Promise.resolve();
      await Promise.race([wait.catch(() => null), sleep(DSN_MAX_MS)]);
    }
    else await sleep(Math.max(0, SPIN_MS - (Date.now() - started)));
    lower();
    if ( !this.element ) return;
    const roll = message.rolls?.[0];
    const d20 = roll?.dice?.[0];
    const results = (d20?.results ?? []).filter(x => !x.rerolled);
    const d20s = results.map(x => x.result);
    const dc = this.request.dc;
    const kept = d20?.total ?? null;
    this.result = { total: roll?.total ?? null, d20s, kept, shown: kept ?? roll?.total ?? "", final: false,
      success: (dc === null || dc === undefined || !roll) ? null : (roll.total >= dc) };
    this.phase = "result";
    this.render();
    await sleep(350);
    await this.#countUp(roll);
    if ( !this.element ) return;
    await this.#afterRoll();
    if ( !this.element ) return;
    this.result.shown = this.result.total;
    this.result.final = true;
    this.render();
    await sleep(RESULT_MS);
    this.close();
  }

  /**
   * As in BG3: each tile lights up in turn and adds to the d20's number — a fixed bonus by its value, a die (Guidance) by
   * what it gave in the roll. The total shown at the end is dnd5e's.
   */
  async #countUp(roll) {
    const extraDice = (roll?.dice ?? []).slice(1).map(d => d.total);
    let shown = Number(this.result.kept ?? 0);
    for ( const [i, tile] of this.tiles.entries() ) {
      if ( !this.element ) return;
      if ( tile.reserve ) continue;   // after the roll, if failed (#afterRoll)
      const value = String(tile.value);
      const sign = value.startsWith("-") ? -1 : 1;
      let add = 0;
      if ( /^[+-]?\d+$/.test(value) ) add = Number(value);
      else if ( /d\d/i.test(value) ) add = sign * Number(extraDice.shift() ?? 0);
      if ( !add ) continue;
      shown += add;
      this.result.shown = shown;
      this.element.querySelector(`[data-tile="${i}"]`)?.classList.add("applied");
      const count = this.element.querySelector(".ddu-roll__count");
      if ( count ) {
        count.textContent = String(shown);
        count.classList.remove("bump");
        void count.getBoundingClientRect();   // restarts the animation
        count.classList.add("bump");
      }
      await sleep(STEP_MS);
    }
  }

  /**
   * After the tally: the engine offers the after-roll dice (Bardic Inspiration on a failure, feature die) — the question opens
   * above the window; accepted, the die adds to the d20's number (its tile lights up) and the verdict follows the new total.
   */
  async #afterRoll() {
    const extra = await this.prompt.afterRoll?.().catch(err => { console.error(err); return null; });
    if ( !extra?.added || !this.element ) return;
    const dc = this.request.dc;
    let shown = Number(this.result.shown) || 0;
    for ( const part of extra.parts ?? [] ) {
      shown += Number(part.value) || 0;
      this.result.shown = shown;
      if ( part.kind === "inspiration" ) {
        this.reserveUsed = true;
        this.element.querySelector('[data-kind="inspiration"]')?.classList.add("applied");
      }
      const count = this.element.querySelector(".ddu-roll__count");
      if ( count ) {
        count.textContent = String(shown);
        count.classList.remove("bump");
        void count.getBoundingClientRect();
        count.classList.add("bump");
      }
      await sleep(STEP_MS);
    }
    this.result.total = (Number(this.result.total) || 0) + extra.added;
    if ( (dc !== null) && (dc !== undefined) ) this.result.success = this.result.total >= dc;
  }

  /**
   * An effect has changed on the character (a Guidance cast from a sheet, a condition applied by the GM): the tiles and the system's mode
   * are read again, as long as the roll has not gone off.
   */
  refreshFromActor() {
    if ( !this.element || (this.phase !== "ready") ) return;
    this.tiles = rollBreakdown(this.actor, this.request) ?? this.tiles;
    const mode = rollMode(this.actor, this.request);
    if ( mode ) this.prompt.mode = mode;
    this.render();
  }

  close() {
    if ( !this.element ) return;
    OPEN_WINDOWS.delete(this);
    clearInterval(this.timer);
    this.element.classList.add("closing");
    const el = this.element;
    this.element = null;
    setTimeout(() => el.remove(), 250);
    this.resolve?.();
  }
}
