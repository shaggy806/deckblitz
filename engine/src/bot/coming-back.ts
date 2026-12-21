/**
 * What an opponent's cards that everyone knows are in their hand will bring
 * once cast: above all a permanent just returned there.
 *
 * A line is scored before its owner's next turn, so a bounced permanent read
 * as one gone for good and a card in hand: Boomerang on a Gigantosaurus was
 * worth 16.9 where Murder was 18.8, and a bounced Mulldrifter, which draws
 * two more cards as it comes back, 7.2 where killing it was 9.2 (2026-12-21,
 * the other half of "a land returned to hand is priced as a card",
 * `docs/bot-gaps.md`). What it costs them is about a turn's mana, so the
 * permanent keeps about half of its worth here.
 *
 * Only as far as their mana goes: what two of their turns can't cast again
 * counts a quarter, so a whole board returned (Cyclonic Rift overloaded) is
 * still most of a wipe.
 */

import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { publiclyKnown } from "./seat-memory.js";

/** The turns of mana counted, and the share left for what they don't reach. */
const TURNS_TO_RECAST = 2;
const OUT_OF_REACH = 0.25;

const PERMANENT: ReadonlySet<string> = new Set(["creature", "artifact", "enchantment", "planeswalker", "battle"]);

/** What casting `def` again gives back, in evaluation points past the two a
 * card in hand is worth already. Fitted so a bounce comes to half of a kill
 * on vanilla bodies from a 2/2 to a 10/10. */
function worthAgain(def: CardDefinition, manaValue: number, manaMade: number): number {
  const body =
    def.types.includes("creature") && typeof def.power === "number" && typeof def.toughness === "number"
      ? 0.3 * (def.power + def.toughness) + 0.4 * manaValue
      : 0.9 * manaValue;
  // It enters again: what it did as it entered, it does twice.
  const enters = def.triggered.some(
    (t) => t.trigger.on === "enters-battlefield" && (t.trigger as { readonly who?: unknown }).who === "self",
  );
  return body + 3 * manaMade + (enters ? 1.5 : 0);
}

/** The worth of the permanents `player`, an opponent, is known to hold, for
 * the `mana` they have a turn. `made` is the mana a permanent makes a turn. */
export function comingBack(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  mana: number,
  manaValueOf: (name: string) => number,
  made: (def: CardDefinition) => number,
): number {
  const known: { readonly cost: number; readonly worth: number }[] = [];
  for (const id of state.zones.perPlayer[player].hand) {
    if (!publiclyKnown(state, id)) continue;
    const object = state.objects[id];
    if (object === undefined || !registry.has(object.cardName)) continue;
    const def = registry.get(object.cardName);
    if (!def.types.some((type) => PERMANENT.has(type)) || def.types.includes("land")) continue;
    const cost = manaValueOf(def.name);
    known.push({ cost, worth: worthAgain(def, cost, made(def)) });
  }
  let left = mana * TURNS_TO_RECAST;
  let total = 0;
  for (const { cost, worth } of known.sort((a, b) => b.worth - a.worth || a.cost - b.cost)) {
    const reached = cost <= left;
    if (reached) left -= cost;
    total += reached ? worth : worth * OUT_OF_REACH;
  }
  return total;
}
