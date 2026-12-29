/**
 * Where an actor's Bar layout lives (SPEC §5.6, "layout per form").
 *
 * A transformed actor (Wild Shape, polymorph) is a **new actor at each transformation**,
 * which copies the flags of the original actor (dnd5e 6, documents/actor/actor.mjs:2846-3106: `flags: o.flags`,
 * `flags.dnd5e.originalActor`, `isPolymorphed`). Its layout is therefore stored **on the original actor**,
 * under a key specific to the form (`flags["darsh-dnd-ui"].forms.<key>`): it is found again at the next
 * transformation into the same form, and the druid keeps their own. The layout copied onto the transformed actor
 * (the druid's) is ignored.
 */
import { formKey } from "../core/layout.mjs";
import { MODULE_ID } from "../shared.mjs";
import { isRevertForm, isBasicAction } from "./engine.mjs";

/**
 * @returns {{host: Actor, key: string|null, form: string|null}}
 *   host: the actor that carries the layout; key: the form key (null: ordinary actor).
 */
export function layoutHost(actor) {
  if ( !actor?.isPolymorphed ) return { host: actor, key: null, form: null };
  const original = game.actors.get(actor.getFlag("dnd5e", "originalActor"));
  if ( !original ) return { host: actor, key: null, form: null };
  // New objects (new ids) at each transformation, seen in game — the key changed from one time to the next:
  // the "Reprendre sa forme" action and the engine's basic actions (Dash, Dodge…), and the "Temporary
  // Class" that dnd5e creates for an NPC form. Classes describe the character, not the form.
  // Outside the fingerprint: it only keeps the objects that came from the source creature (ids kept).
  const posted = i => isRevertForm(i) || isBasicAction(i)
    || ["class", "subclass"].includes(i.type);
  const ids = actor.items.filter(i => !posted(i)).map(i => i.id);
  const key = formKey(ids, original.items.map(i => i.id));
  return key ? { host: original, key, form: actor.name } : { host: actor, key: null, form: null };
}

export function readLayout({ host, key }) {
  return key ? host?.getFlag(MODULE_ID, `forms.${key}`) : host?.getFlag(MODULE_ID, "layout");
}

/** Has the token this actor belongs to been deleted (a summon dismissed)? Never for an actor of the world. */
export function isGone(actor) {
  const token = actor?.token;
  return !!token && !token.parent?.tokens.has(token.id);
}

export function writeLayout({ host, key }, layout) {
  return key ? host.setFlag(MODULE_ID, `forms.${key}`, layout) : host.setFlag(MODULE_ID, "layout", layout);
}
