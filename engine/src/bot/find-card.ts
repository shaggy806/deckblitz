/**
 * Which card to find: each card a search could put into our hand, played out
 * on the board as our next turn finds it.
 *
 * `hand-worth.ts` prices a card in hand by its text, a creature by its body
 * and nearly everything else as an average card, and a search's answers were
 * tried dearest first, a dozen of them. So Demonic Tutor found the biggest
 * creature in the library, whatever the board asked for: not the wipe at a
 * table of Dragons, not Rhystic Study, not the fog that lives through the
 * swing (read off the code on 2026-12-16, after the card census).
 *
 * What a card is worth finding for is what it does, and the engine says what
 * that is. The search is resolved once, on a copy; every card it offers is put
 * in our hand there; and each one our lands could cast on our next turn is
 * cast, as the search of a priority window would aim it, and the board it
 * leaves is scored. The best is found:
 *
 * - **now or next turn.** One the mana left could cast this turn counts in
 *   full, one that waits for our next untap {@link WAITS} of it, and one our
 *   lands can't cast even then is played with the mana given to it and loses
 *   as much again for each land it is short.
 * - **What saves us first.** Dead on the board to the swing back, a card
 *   castable now that leaves us alive comes before any that doesn't
 *   (`safe`, the caller's own reading).
 * - **A card that wins this turn** comes before all of them, found by playing
 *   the turn out with it, as `dig-win.ts` does.
 *
 * The library's order plays no part: the seat knows its own deck, and a card
 * still in it is one it may look for. The copies are what-ifs: permanents
 * untapped and cards moved by hand, as no rule does, never a state a game
 * reaches.
 */

import { isManaAbility } from "../abilities.js";
import type { Action, LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { Game } from "../game.js";
import { landsToFind } from "../land-colors.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { candidateActions } from "./candidates.js";
import { PlayingRolloutController, simulateAction, withoutLog } from "./simulate.js";

/** The most cards one search plays out, the dearest first. */
const CARDS_TRIED = 40;
/** The ways each card is cast that are tried: its best-aimed filling under
 * each offer the engine makes for it (a face, a kicker, a mode). */
const WAYS_TRIED = 3;
/** The most cards played to the end of the turn for a win. */
const WINS_TRIED = 8;
/** What waiting for our next turn leaves of a card's worth. */
const WAITS = 0.75;
/** The most X a card is cast for with mana it was given: the lands it waits
 * for, not the mana of a late game. */
const GIVEN_X = 2;
/** The most lands short a card is counted: past it, it loses no more. */
const SHORT_MOST = 5;
/** What a land is worth beyond the land it is to a seat with none to play and
 * this many or fewer out: a mana every turn from now on, where the evaluation
 * counts a land once. A land measured as worth half again a 3/3 in win chance
 * (`docs/plans/bot-card-census.md`, "What things are worth"). */
const SHORT_OF_LAND = 5;
const SHORT_LAND_WORTH = 5;
/** Over any board's worth: a card that keeps us alive where the rest don't. */
const SAVES_US = 1e4;

const COLORS = ["W", "U", "B", "R", "G"] as const;

export interface FindCardHooks {
  /** A state, scored for us. */
  value(state: GameState): number;
  /** `offer` with its targets ranked and cut down as a search tries them. */
  aim(state: GameState, offer: LegalAction): LegalAction;
  /** Whether the board has us dead to the swing back. */
  dead(state: GameState): boolean;
  /** No time for another simulation. */
  spent(): boolean;
  timed<T>(simulate: () => T): T;
}

/** `state` with `hand` added to our hand: as it stands, as our next turn
 * would find it (our permanents untapped, our main phase, a land to play), or
 * that with two mana of each colour besides, for a card our lands can't cast
 * yet. Everyone else's board stays as it is. */
function onOurTurn(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  hand: readonly ObjectId[],
  when: "now" | "next" | "later",
): GameState {
  const game = Game.fromSnapshot(withoutLog(state), { registry });
  const copy = game.state;
  const zones = copy.zones.perPlayer[me];
  const moving = new Set(hand);
  for (const id of hand) {
    const owner = copy.objects[id];
    if (owner === undefined || owner.zone === "hand") continue;
    owner.zone = "hand";
    zones.hand.push(id);
  }
  zones.library = zones.library.filter((id) => !moving.has(id));
  zones.graveyard = zones.graveyard.filter((id) => !moving.has(id));
  if (when !== "now") {
    for (const id of copy.zones.shared.battlefield) {
      const object = copy.objects[id];
      if (object === undefined || object.controller !== me) continue;
      object.tapped = false;
      object.summoningSick = false;
    }
    copy.turn.activePlayerIndex = copy.turnOrder.indexOf(me);
    copy.turn.step = "precombat-main";
    copy.priority = { active: true, holder: me, passed: [] };
    // A turn of its own, so this turn's land drop and once-a-turn uses, which
    // are read off the turn's number, aren't next turn's.
    copy.turn.number += copy.turnOrder.length;
    copy.players[me].manaPool = when === "next" ? [] : COLORS.flatMap((type) => [{ type }, { type }]);
  }
  invalidateComputedCache();
  return copy;
}

/** `state` with `land`, a card of our hand, played: the drop our next turn
 * makes whatever we find. Itself where the engine wouldn't play it. */
function withLandPlayed(state: GameState, registry: CardRegistry, me: PlayerId, land: ObjectId): GameState {
  const turn = onOurTurn(state, registry, me, [], "next");
  return simulateAction(turn, registry, { type: "play-land", player: me, card: land }, "stack", "combat") ?? state;
}

/** The casts and land drops `state` offers for each of `cards`, as actions. */
function waysToPlay(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  cards: ReadonlySet<ObjectId>,
  hooks: FindCardHooks,
  mostX = Infinity,
): Map<ObjectId, Action[]> {
  const ways = new Map<ObjectId, Action[]>();
  for (const offer of Game.fromSnapshot(state, { registry }).legalActions(me)) {
    if ((offer.kind !== "cast-spell" && offer.kind !== "play-land") || !cards.has(offer.card)) continue;
    const known = ways.get(offer.card) ?? [];
    if (known.length >= WAYS_TRIED) continue;
    const first = candidateActions(hooks.aim(state, offer), me)[0];
    if (first === undefined) continue;
    const capped = first.type === "cast-spell" && (first.xValue ?? 0) > mostX ? { ...first, xValue: mostX } : first;
    ways.set(offer.card, [...known, capped]);
  }
  return ways;
}

/**
 * `cards` of ours (a library search's offer, a graveyard's), ranked by what
 * having each in hand would do for us, best first, from `state`: a board with
 * nothing on the stack and nothing asked, the search already resolved and none
 * of them in hand. One of each name. `null` when the engine wouldn't play the
 * position out.
 */
export function rankFinds(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  cards: readonly ObjectId[],
  hooks: FindCardHooks,
): { readonly id: ObjectId; readonly worth: number }[] | null {
  if (state.result.over || state.awaiting !== null || state.zones.shared.stack.length > 0) return null;
  const cost = (id: ObjectId): number => {
    const name = state.objects[id]?.cardName;
    return name !== undefined && registry.has(name) ? manaValue(parseManaCost(registry.get(name).manaCost)) : 0;
  };
  const named = new Set<string>();
  const each = cards
    .filter((id) => {
      const name = state.objects[id]?.cardName;
      if (name === undefined || named.has(name)) return false;
      named.add(name);
      return true;
    })
    .sort((a, b) => cost(b) - cost(a));
  const all = new Set(each);
  const isLand = (id: ObjectId): boolean => {
    const name = state.objects[id]?.cardName;
    return name !== undefined && registry.has(name) && registry.get(name).types.includes("land");
  };
  const ourMain =
    state.turnOrder[state.turn.activePlayerIndex] === me &&
    (state.turn.step === "precombat-main" || state.turn.step === "postcombat-main");
  try {
    // A land in hand is our next drop whatever we find: what else we find is
    // cast with it, and another land waits a turn behind it. Unplayed, the
    // board read as having its land drop to fill, and a Demonic Tutor with a
    // Forest in hand found a second one over Hill Giant.
    const landsHeld = state.zones.perPlayer[me].hand.filter(isLand);
    const land = landsHeld.length === 0 ? undefined : landsToFind(state, registry, me, landsHeld)[0];
    const ahead = land === undefined ? state : withLandPlayed(state, registry, me, land);
    const base = hooks.value(onOurTurn(ahead, registry, me, [], "next"));
    const now = ourMain ? waysToPlay(onOurTurn(state, registry, me, each, "now"), registry, me, all, hooks) : new Map<ObjectId, Action[]>();
    const next = waysToPlay(onOurTurn(ahead, registry, me, each, "next"), registry, me, all, hooks);
    const rest = new Set(each.filter((id) => !now.has(id) && !next.has(id)));
    const later =
      rest.size === 0 ? new Map<ObjectId, Action[]>() : waysToPlay(onOurTurn(ahead, registry, me, [...rest], "later"), registry, me, rest, hooks, GIVEN_X);
    const sources = ahead.zones.shared.battlefield.filter((id) => {
      const object = ahead.objects[id];
      return object?.controller === me && registry.has(object.cardName) && registry.get(object.cardName).activated.some(isManaAbility);
    }).length;

    // A card that wins the turn, the dearest first.
    for (const id of each.filter((card) => now.has(card)).slice(0, WINS_TRIED)) {
      if (hooks.spent()) break;
      const way = now.get(id)![0]!;
      const held = onOurTurn(state, registry, me, [id], "now");
      const end = hooks.timed(() =>
        simulateAction(held, registry, way, "turn", "acting", new PlayingRolloutController(me, registry)),
      );
      if (end?.result.over === true && end.result.winner === me) return [{ id, worth: Infinity }];
    }

    const landsOut = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me && isLand(id)).length;
    const short = landsOut <= SHORT_OF_LAND && land === undefined;
    const dead = ourMain && hooks.dead(state);
    const ranked: { id: ObjectId; worth: number }[] = [];
    let tried = 0;
    for (const id of each) {
      const secondLand = land !== undefined && isLand(id);
      const soon = now.has(id) && !secondLand;
      const ways = now.get(id) ?? next.get(id) ?? later.get(id);
      if (ways === undefined || tried >= CARDS_TRIED || hooks.spent()) {
        // Nothing to do with it, or no time to see: less than anything that
        // does something.
        ranked.push({ id, worth: -1 });
        continue;
      }
      tried += 1;
      const lacking = secondLand ? 1 : soon || next.has(id) ? 0 : Math.min(SHORT_MOST, Math.max(1, cost(id) - sources));
      const held = onOurTurn(ahead, registry, me, [id], lacking > 0 ? "later" : "next");
      let best = -Infinity;
      for (const way of ways) {
        if (hooks.spent()) break;
        const after = hooks.timed(() => simulateAction(held, registry, way, "stack", "combat"));
        if (after !== null && after.players[me]?.hasLost !== true) best = Math.max(best, hooks.value(after) - base);
      }
      if (short && isLand(id)) best += SHORT_LAND_WORTH;
      let worth = best <= 0 ? best : best * (soon ? 1 : WAITS ** (1 + lacking));
      if (dead && soon && !hooks.spent()) {
        const here = onOurTurn(state, registry, me, [id], "now");
        const after = hooks.timed(() => simulateAction(here, registry, ways[0]!, "stack", "combat"));
        if (after !== null && !hooks.dead(after)) worth += SAVES_US;
      }
      ranked.push({ id, worth: worth === -Infinity ? -1 : worth });
    }
    return ranked.sort((a, b) => b.worth - a.worth);
  } catch {
    // A what-if the engine wouldn't take: the caller's own search answers.
    return null;
  }
}
