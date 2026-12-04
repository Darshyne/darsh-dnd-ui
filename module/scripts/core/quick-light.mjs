import { heldHands, holdWeaponKey, placeWeapon, setWeapon } from "./layout.mjs";

/** Choisit une source et, à l'allumage, son jeu d'armes sans écraser d'emplacement. */
export function planQuickLight(layout, count, { firstInventory, firstLit, fromRef, twoHanded, hasFreeHand }) {
  const { active, sets, wield } = layout.weapons;
  const hands = heldHands(layout).map(fromRef).filter(Boolean);
  const burning = hands.find(source => source.state.lit) ?? firstLit();
  if ( burning ) return { source: burning, layout };
  const inHand = hands[0];
  if ( inHand ) return { source: inHand, layout };

  const order = [active, ...Array.from({ length: Math.max(count, sets.length) }, (_, set) => set).filter(set => set !== active)];
  for ( const set of order ) {
    const source = sets[set]?.map(fromRef).find(Boolean);
    if ( source ) return { source, layout: source.state.lit ? layout : holdWeaponKey(layout, set) };
  }

  const source = firstInventory();
  if ( !source ) return null;
  if ( source.state.lit ) return { source, layout };
  for ( const set of order ) {
    const [main, off] = sets[set] ?? [];
    if ( (main && off) || twoHanded(main) || (set === active && !wield && !hasFreeHand(source.item)) ) continue;
    const placed = placeWeapon(layout, set, main ? 1 : 0, source.ref, twoHanded);
    if ( placed.hand !== null ) return { source, layout: holdWeaponKey(placed.layout, set) };
  }
  return { source, layout, blocked: true };
}

/** Place une source allumée par la fiche ou le menu dans les mains du jeu actif. */
export function adoptLitLight(layout, ref, replaced, twoHanded, isLight=() => false) {
  const { active, sets, wield } = layout.weapons;
  const [main, off] = heldHands(layout);
  const hands = [main, off];
  const displaced = hands.findIndex(hand => hand && replaced.includes(hand.split(".")[1]));
  if ( wield ) return layout;
  const old = displaced >= 0 ? displaced : hands.findIndex(hand => hand && hand !== ref && isLight(hand));
  if ( old >= 0 ) {
    const previousSet = sets.findIndex((hands, set) => set !== active && hands.includes(ref));
    let next = setWeapon(layout, active, old, ref);
    if ( previousSet >= 0 ) {
      next = setWeapon(next, previousSet, sets[previousSet].indexOf(ref), hands[old]);
    }
    return next;
  }
  if ( hands.includes(ref) || (main && off) || twoHanded(main) ) return layout;
  return placeWeapon(layout, active, main ? 1 : 0, ref, twoHanded).layout;
}
