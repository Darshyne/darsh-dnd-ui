import { loc } from "../shared.mjs";

const esc = value => foundry.utils.escapeHTML(String(value ?? ""));
const label = key => loc(`LightProfiles.${key}`);
const fresh = { units: "ft", bright: 20, dim: 40, angle: 360, color: "#ffb56b", animation: { type: "torch", speed: 2, intensity: 2 } };
const option = (value, name, selected) => `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(name)}</option>`;

function profileFields(id, profile) {
  const number = (key, value, min=0, max="") =>
    `<label>${label(key)} <input type="number" name="${key}" min="${min}" max="${max}" step="any" value="${esc(value)}"></label>`;
  const text = (key, value, type="text") =>
    `<label>${label(key)} <input type="${type}" name="${key}" value="${esc(value)}" ${key === "Identifier" ? "required" : ""}></label>`;
  const multiplier = { second: 1, minute: 60, hour: 3600 };
  const duration = profile.burn ? profile.burn.value * multiplier[profile.burn.units] / 60 : "";
  const animations = Object.entries(CONFIG.Canvas.lightAnimations).map(([key, data]) =>
    option(key, game.i18n.localize(data.label), profile.animation?.type ?? ""));
  return `<div class="ddu-profile-fields">
    ${text("Identifier", id)}
    <label>${label("Units")} <select name="Units">${["ft", "m"].map(unit => option(unit, unit, profile.units)).join("")}</select></label>
    ${number("Bright", profile.bright)}${number("Dim", profile.dim)}
    ${number("Angle", profile.angle ?? 360, 1, 360)}${text("Color", profile.color ?? "", "text")}
    <label>${label("Animation")} <select name="Animation">${option("", label("NoAnimation"), "")}${animations.join("")}</select></label>
    ${number("Speed", profile.animation?.speed ?? 2, 0, 10)}${number("Intensity", profile.animation?.intensity ?? 2, 1, 10)}
    ${number("Duration", duration)}${text("Fuel", profile.fuel)}
    <label>${label("Hood")} <input type="checkbox" name="Hood"${profile.hooded ? " checked" : ""}></label>
    ${number("HoodBright", profile.hooded?.bright ?? 0)}${number("HoodDim", profile.hooded?.dim ?? 5)}
  </div>`;
}

function parseProfile(form) {
  const value = key => String(form.get(key) ?? "").trim();
  const number = key => Number(value(key));
  const profile = { units: value("Units"), bright: number("Bright"), dim: number("Dim"), angle: number("Angle") };
  if ( value("Color") ) profile.color = value("Color");
  if ( value("Animation") ) profile.animation = { type: value("Animation"), speed: number("Speed"), intensity: number("Intensity") };
  if ( number("Duration") > 0 ) profile.burn = { value: number("Duration"), units: "minute" };
  if ( value("Fuel") ) profile.fuel = value("Fuel");
  if ( form.has("Hood") ) profile.hooded = { bright: number("HoodBright"), dim: number("HoodDim") };
  return { id: value("Identifier"), profile };
}

export async function openLightProfiles(api) {
  if ( !api || !game.user.isGM ) return;
  const profiles = api.listProfiles();
  const selected = await foundry.applications.api.DialogV2.wait({
    window: { title: label("Title") },
    content: `<label>${label("Profile")} <select name="profile">${option("", label("New"), "")}
      ${profiles.map(({ id }) => option(id, id)).join("")}</select></label>`,
    buttons: [{ action: "edit", label: label("Open"), default: true,
      callback: (_event, button) => new FormData(button.form).get("profile") }],
    rejectClose: false
  });
  if ( selected == null ) return;
  const entry = profiles.find(row => row.id === selected);
  const buttons = [{ action: "save", label: game.i18n.localize("Save"), default: true,
    callback: (_event, button) => ({ form: new FormData(button.form) }) }];
  if ( entry?.custom ) buttons.push({ action: "reset", label: label("Reset"), callback: () => ({ reset: true }) });
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: label("Title") }, content: profileFields(entry?.id ?? "", entry?.profile ?? fresh),
    buttons, rejectClose: false
  });
  if ( !result ) return;
  try {
    if ( result.reset ) await api.setProfile(entry.id, null);
    else {
      const { id, profile } = parseProfile(result.form);
      await api.setProfile(id, profile);
    }
    ui.notifications.info(label("Saved"));
  } catch ( error ) { ui.notifications.error(error.message); }
}
