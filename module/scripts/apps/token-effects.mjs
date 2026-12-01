import { lightCommands } from "../adapter/engine.mjs";
import { loc, log } from "../shared.mjs";

const esc = value => foundry.utils.escapeHTML(String(value ?? ""));

export function mayManageEffects(actor, token) {
  return actor?.isOwner && (game.user.isGM || !token?.hidden);
}

export function activeTokenEffects(actor) {
  return [...(actor?.allApplicableEffects() ?? [])].filter(effect =>
    effect.active && (effect.isTemporary || effect.statuses?.size || actor.concentration?.effects?.has(effect)));
}

export function openTokenEffects(actor, token) {
  if ( !mayManageEffects(actor, token) ) return;
  const effects = activeTokenEffects(actor);
  const lights = lightCommands()?.list(actor) ?? [];
  const rows = effects.map((effect, index) => {
    const key = actor.concentration?.effects?.has(effect) ? "Concentration"
      : lights.some(light => light.effect === effect.uuid) ? "Off" : "Remove";
    return `<li><button type="button" class="ddu-effect-row" data-effect="${index}" aria-expanded="false">
      <img src="${esc(effect.img)}" alt=""><span>${esc(effect.name)}</span><i class="fa-solid fa-ellipsis"></i></button>
      <button type="button" data-remove="${index}" hidden>${esc(loc(`TokenEffects.${key}`))}</button></li>`;
  });
  return foundry.applications.api.DialogV2.wait({
    classes: ["ddu-token-effects"],
    window: { title: `${loc("TokenEffects.Title")} · ${token?.name ?? actor.name}` },
    content: rows.length ? `<ul class="ddu-effect-list">${rows.join("")}</ul>` : `<p>${esc(loc("TokenEffects.Empty"))}</p>`,
    buttons: [{ action: "close", label: game.i18n.localize("Close"), default: true }],
    rejectClose: false,
    render: (_event, dialog) => {
      const menu = dialog.element.querySelector(".ddu-effect-list");
      if ( !menu ) return;
      const reveal = row => {
        const action = row.nextElementSibling;
        const expanded = action.hidden;
        action.hidden = !expanded;
        row.setAttribute("aria-expanded", String(expanded));
        if ( expanded ) action.focus();
      };
      menu.addEventListener("contextmenu", event => {
        const row = event.target.closest("[data-effect]");
        if ( !row ) return;
        event.preventDefault();
        event.stopPropagation();
        reveal(row);
      });
      menu.addEventListener("click", async event => {
        const row = event.target.closest("[data-effect]");
        if ( row ) return reveal(row);
        const button = event.target.closest("[data-remove]");
        const effect = effects[button?.dataset.remove];
        if ( !button || !effect || !mayManageEffects(actor, token) || !activeTokenEffects(actor).includes(effect) ) return;
        button.disabled = true;
        try {
          if ( await lightCommands()?.removeEffect(token, effect, actor) ) button.closest("li").remove();
        } catch ( error ) { log.error(error); }
        finally { button.disabled = false; }
      });
    }
  });
}
