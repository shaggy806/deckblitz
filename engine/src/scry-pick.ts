/**
 * What a bot scries or surveils away — the card-quality call a scry is for.
 *
 * v1 used to keep everything on top (`AutomaticController`'s do-nothing
 * answer), and v2 almost always agreed, since its search can't tell: a scry
 * changes which card is drawn *next*, and a rollout to the end of the turn
 * rarely reaches that draw, so every answer scores the same and the tie goes
 * to v1's. So the call is made here, by rule, for v1 to answer with and v2 to
 * fall back on:
 *
 * - **A land** stays while the bot is short of lands — fewer than
 *   `LANDS_WANTED` among its battlefield, its hand and the lands already
 *   kept above it — or when it makes a colour the bot can't yet make
 *   (`land-colors.ts`), with the lands in hand counted as made. Past that it's a flood card, and goes.
 *   So does a spell with a land on its back (Sea Gate Restoration) while a
 *   land would, being the drop where the hand has no other.
 * - **A spell** stays unless it's far from castable: its mana value more
 *   than `TURNS_AWAY` lands beyond what the bot has (lands kept above it
 *   counted), two fewer if it needs a colour the bot can't make with no land
 *   coming for it — then it goes.
 * - **Surveil** also bins a card in reach from the graveyard
 *   (`from-graveyard.ts`: flashback, escape, an ability that works there).
 *
 * Cards are judged top first, each knowing what was kept above it, since the
 * draws come in that order. Kept cards stay in their order (the engine's
 * scry has no reordering). Pure over the state; no `bot/` import.
 */

import type { CardRegistry } from "./cards.js";
import { computeCharacteristics } from "./characteristics.js";
import { usableFromGraveyard } from "./from-graveyard.js";
import { landDropColors, missingColors } from "./land-colors.js";
import { COLORS, manaValue, parseManaCost } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import type { GameState } from "./state.js";
import { rulesTextName } from "./state.js";
import { isManaAbility } from "./abilities.js";

/** Lands a Commander deck wants before more of them are flood. */
const LANDS_WANTED = 7;
/** A spell more than this many mana beyond the bot's reach is a card it
 * won't cast for turns: scry it away. */
const TURNS_AWAY = 3;

/** The cards of `cards` (the top of `me`'s library, top first) to move away:
 * to the bottom for a scry, to the graveyard for a surveil. */
export function scryAway(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  cards: readonly ObjectId[],
  mode: "scry" | "surveil",
): ObjectId[] {
  const identity = state.players[me]?.commanderIdentity ?? [];

  let lands = 0;
  let manaRocks = 0;
  for (const id of state.zones.shared.battlefield) {
    if (state.objects[id]?.controller !== me) continue;
    const c = computeCharacteristics(state, registry, id);
    if (c.types.includes("land")) {
      lands += state.objects[id].stackCount ?? 1;
      continue;
    }
    const name = rulesTextName(state.objects[id]);
    // Only what it makes from here: a Spirit Guide's works from the hand.
    if (registry.has(name) && (registry.get(name).activated ?? []).some((a) => a.zone === undefined && isManaAbility(a))) manaRocks += 1;
  }
  // Lands in hand count as made: toward the lands wanted, and for the
  // colours they'll make once played.
  const missing = missingColors(state, registry, me);
  for (const id of state.zones.perPlayer[me]?.hand ?? []) {
    const name = state.objects[id]?.cardName;
    const colors = name === undefined || !registry.has(name) ? null : landDropColors(registry, registry.get(name), identity);
    if (colors === null) continue;
    lands += 1;
    for (const c of colors) missing.delete(c);
  }

  const away: ObjectId[] = [];
  for (const id of cards) {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) continue;
    const def = registry.get(name);
    const colors = landDropColors(registry, def, identity);
    if (colors !== null) {
      if (lands < LANDS_WANTED || [...colors].some((c) => missing.has(c))) {
        lands += 1;
        for (const c of colors) missing.delete(c);
        continue;
      }
      // Flood, but for a spell with the land on its back: that is still a spell.
      if (def.types.includes("land")) {
        away.push(id);
        continue;
      }
    }
    const cost = parseManaCost(def.manaCost);
    const reach = lands + manaRocks;
    // A colour we can't make with no land for it coming is two more turns
    // away: it waits for a fetch or a land draw first.
    const offColour = COLORS.some((c) => cost.colored[c] > 0 && missing.has(c));
    const far = manaValue(cost) > reach + TURNS_AWAY - (offColour ? 2 : 0);
    if (far || (mode === "surveil" && usableFromGraveyard(registry, registry.get(name)))) {
      away.push(id);
    }
  }
  return away;
}
