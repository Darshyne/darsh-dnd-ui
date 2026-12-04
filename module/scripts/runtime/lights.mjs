import { lightCommands, TOKEN_MENU_HOOK } from "../adapter/engine.mjs";
import { activeTokenEffects, mayManageEffects, openTokenEffects } from "../apps/token-effects.mjs";
import { openLightProfiles } from "../apps/light-profiles.mjs";
import { loc, log } from "../shared.mjs";
import { route } from "./router.mjs";

const LUMIERE = "dnd5e-lumiere";
const lumiere = () => game.modules.get(LUMIERE)?.api?.lights;
const gauges = new Map();
const actionKeys = { on: "On", off: "Off", groundOn: "On", groundOff: "Off", groundAim: "AimGround",
  lower: "Lower", raise: "Raise", drop: "Drop", pickUp: "PickUp" };
const lightMenus = [
  { title: "Title", icon: "fa-fire", actions: ["on", "off", "groundOn", "groundOff"] },
  { title: "AimGround", icon: "fa-crosshairs", actions: ["groundAim"] },
  { title: "Hood", icon: "fa-circle-half-stroke", actions: ["lower", "raise"] },
  { title: "DropGround", icon: "fa-arrow-down", actions: ["drop"] },
  { title: "PickUpGround", icon: "fa-hand", actions: ["pickUp"] }
];

function actionsFor(token, target) {
  const commands = lightCommands();
  const actions = lumiere()?.groundActions(token, target) ?? [];
  if ( !mayManageEffects(target?.actor, target) || !commands ) return actions;
  for ( const item of target.actor.items ) {
    for ( const action of commands.actions(item) ) {
      actions.push({ action, name: item.name, run: () => commands.execute(item, action, { token: target }) });
    }
  }
  return actions;
}

async function chooseLight(actions, title) {
  if ( actions.length === 1 ) return actions[0].run();
  if ( !actions.length ) return;
  const index = await foundry.applications.api.DialogV2.wait({
    classes: ["ddu-light-actions"], window: { title }, content: "",
    buttons: actions.map(({ action, name }, index) => ({
      action: String(index), label: loc(`Lights.${actionKeys[action]}`, { name })
    })), rejectClose: false
  });
  if ( index != null ) return actions[index]?.run();
}

function addTokenActions(entries, { token, target }) {
  if ( mayManageEffects(target?.actor, target) && activeTokenEffects(target.actor).length ) {
    entries.push({ icon: "fa-solid fa-list", label: loc("TokenEffects.Title"), run: () => openTokenEffects(target.actor, target) });
  }
  const available = actionsFor(token, target);
  for ( const menu of lightMenus ) {
    const filter = ({ action }) => menu.actions.includes(action);
    if ( !available.some(filter) ) continue;
    const label = loc(`Lights.${menu.title}`);
    entries.push({ icon: `fa-solid ${menu.icon}`, label,
      run: () => chooseLight(actionsFor(token, target).filter(filter), label) });
  }
}

function removeGauge(token) {
  const graphic = gauges.get(token);
  if ( graphic && !graphic.destroyed ) graphic.destroy();
  gauges.delete(token);
}

function refreshGauges() {
  if ( !canvas.ready ) return;
  const api = lumiere();
  const enabled = api && game.settings.get(LUMIERE, "fuelGauge");
  for ( const token of canvas.tokens.placeables ) {
    const fuels = enabled && token.visible && (game.user.isGM || !token.document.hidden)
      ? api.fuels(token).filter(fuel => Number.isFinite(fuel.left) && fuel.full > 0) : [];
    if ( !fuels.length ) { removeGauge(token); continue; }
    let graphic = gauges.get(token);
    if ( !graphic || graphic.destroyed ) {
      graphic = token.addChild(new PIXI.Graphics());
      graphic.eventMode = "none";
      gauges.set(token, graphic);
    }
    const width = Math.max(12, Math.min(66, token.w * 0.6));
    graphic.position.set((token.w - width) / 2, token.h + 4);
    graphic.clear();
    fuels.forEach(({ left, full }, i) => {
      const value = Math.min(1, Math.max(0, left / full));
      graphic.beginFill(0x161310, 0.9).drawRoundedRect(0, i * 7, width, 5, 2).endFill();
      if ( value > 0 ) graphic.beginFill(value <= 0.1 ? 0xf57841 : 0xffc971)
        .drawRoundedRect(1, i * 7 + 1, (width - 2) * value, 3, 1).endFill();
    });
  }
}

export function lightSettingsTools() {
  if ( !game.user.isGM || !lumiere() ) return [];
  return [{ id: "profiles", icon: "fa-solid fa-sliders", name: "DDU.LightProfiles.Title",
    hint: "DDU.LightProfiles.Hint", button: "DDU.LightProfiles.Manage",
    open: () => openLightProfiles(lumiere()).catch(error => log.error(error)) }];
}

export function registerLightUi() {
  route(TOKEN_MENU_HOOK, "light and effect commands", addTokenActions);
  const refresh = foundry.utils.debounce(refreshGauges, 30);
  for ( const hook of ["canvasReady", "lightingRefresh"] ) route(hook, "fuel gauges", refresh);
  for ( const hook of ["createSetting", "updateSetting", "deleteSetting"] ) {
    route(hook, "fuel gauge setting", doc => { if ( doc.key === `${LUMIERE}.fuelGauge` ) refresh(); });
  }
  route("updateUser", "fuel gauge preference", user => { if ( user.isSelf ) refresh(); });
  route("updateWorldTime", "fuel gauges", refreshGauges);
  route("destroyToken", "fuel gauge", removeGauge);
  route("canvasTearDown", "fuel gauges", () => { for ( const token of gauges.keys() ) removeGauge(token); });
}
