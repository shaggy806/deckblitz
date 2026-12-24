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
 * - **What it does for the hand.** A mana source is worth, besides itself, the
 *   turns sooner it casts the best card in hand our lands can't.
 * - **The turn it is cast in.** The best few are scored again with that turn
 *   played to its end, our seat spending the mana left as v1 does: what haste
 *   or a commander lent for the turn does in combat, and what the card leaves
 *   for the hand. Judged on the 100 of 209 searches of the kept games it finds
 *   another card for, each played on over twelve deals: the seat stood 1.7 ±
 *   2.1 points of win chance better two of its turns on, and 2.4 ± 2.5 after
 *   four (2026-12-22).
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

import type { Action, LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { effectiveTypes, invalidateComputedCache } from "../characteristics.js";
import { Game } from "../game.js";
import { landFaces, landsToFind } from "../land-colors.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { manaPerTurn } from "../target-polarity.js";
import { candidateActions } from "./candidates.js";
import { manaPayableNow } from "./enough-x.js";
import { PlayingRolloutController, simulateAction, withoutLog } from "./simulate.js";

/** The most cards one search plays out, the dearest first after what makes
 * mana. */
const CARDS_TRIED = 40;
/** The ways each card is cast that are tried: its best-aimed filling under
 * each offer the engine makes for it (a face, a kicker, a mode). */
const WAYS_TRIED = 3;
/** The most cards played to the end of the turn for a win. */
const WINS_TRIED = 8;
/** The best finds played on to the end of the turn they are cast in. */
const PLAYED_ON = 6;
/** What waiting for our next turn leaves of a card's worth. */
const WAITS = 0.75;
/** The most X a card is cast for with mana it was given: the lands it waits
 * for, not the mana of a late game. */
const GIVEN_X = 2;
/** The most lands short a card is counted: past it, it loses no more. */
const SHORT_MOST = 5;
/** The land drops a turn brings once the lands in hand are played: about two
 * draws in five. */
const LAND_A_TURN = 0.45;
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
    // What each player has cast is kept apart from it, and a turn begins with
    // none: under our own Rule of Law the search itself was the turn's one
    // spell, so nothing could be cast on this board and every card read as
    // worth nothing (kept game Z7A95-1 turn 15).
    copy.spellsCastThisTurn = 0;
    for (const player of copy.turnOrder) {
      copy.players[player].spellsCastThisTurn = 0;
      copy.players[player].spellsCastThisTurnAs = [];
    }
    copy.players[me].manaPool = when === "next" ? [] : COLORS.flatMap((type) => [{ type }, { type }]);
  }
  invalidateComputedCache();
  return copy;
}

/** `state` with `land`, a card of our hand, played: the drop our next turn
 * makes whatever we find. Itself where the engine wouldn't play it. */
function withLandPlayed(state: GameState, registry: CardRegistry, me: PlayerId, land: ObjectId): GameState {
  const turn = onOurTurn(state, registry, me, [], "next");
  const def = registry.get(state.objects[land]!.cardName);
  // The side that is one, of a spell with a land on its back.
  const back = def.types.includes("land") ? {} : { face: def.faces!.indexOf(landFaces(registry, def)[0]!.name) };
  return simulateAction(turn, registry, { type: "play-land", player: me, card: land, ...back }, "stack", "combat") ?? state;
}

/** The casts and land drops `state` offers for each of `cards`, as actions: the
 * first {@link WAYS_TRIED} casts of a card, and as the land whatever they are. */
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
    if (known.length >= WAYS_TRIED && offer.kind !== "play-land") continue;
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
  /** A land drop from hand; `onlyLand`, and nothing else (`landFaces`). */
  const isLand = (id: ObjectId): boolean => {
    const name = state.objects[id]?.cardName;
    return name !== undefined && registry.has(name) && landFaces(registry, registry.get(name)).length > 0;
  };
  const onlyLand = (id: ObjectId): boolean => isLand(id) && registry.get(state.objects[id]!.cardName).types.includes("land");
  const ourMain =
    state.turnOrder[state.turn.activePlayerIndex] === me &&
    (state.turn.step === "precombat-main" || state.turn.step === "postcombat-main");
  try {
    // A land in hand is our next drop whatever we find: what else we find is
    // cast with it, and another land waits a turn behind it. Unplayed, the
    // board read as having its land drop to fill, and a Demonic Tutor with a
    // Forest in hand found a second one over Hill Giant. A spell with a land
    // on its back is that drop where no other is held.
    const landsHeld = state.zones.perPlayer[me].hand.filter(isLand);
    const alone = landsHeld.filter(onlyLand);
    const land = alone.length === 0 ? landsHeld[0] : landsToFind(state, registry, me, alone)[0];
    const ahead = land === undefined ? state : withLandPlayed(state, registry, me, land);
    const base = hooks.value(onOurTurn(ahead, registry, me, [], "next"));
    const now = ourMain ? waysToPlay(onOurTurn(state, registry, me, each, "now"), registry, me, all, hooks) : new Map<ObjectId, Action[]>();
    const next = waysToPlay(onOurTurn(ahead, registry, me, each, "next"), registry, me, all, hooks);
    const rest = new Set(each.filter((id) => !now.has(id) && !next.has(id)));
    const later =
      rest.size === 0 ? new Map<ObjectId, Action[]>() : waysToPlay(onOurTurn(ahead, registry, me, [...rest], "later"), registry, me, rest, hooks, GIVEN_X);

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

    const landsOut = state.zones.shared.battlefield.filter((id) => {
      const object = state.objects[id];
      return object?.controller === me && effectiveTypes(state, registry, object).includes("land");
    }).length;
    const short = landsOut <= SHORT_OF_LAND && land === undefined;
    const dead = ourMain && hooks.dead(state);
    // What makes mana goes ahead of the rest while there is little: only what
    // has been played out when the time or the count is up can be found, and
    // dearest first, the forty tried of a library's sixty names never came to
    // Sol Ring. It was there in 66 of the kept games' 198 searches and found
    // in none (2026-12-22).
    const makesMana = (id: ObjectId): boolean => {
      const name = state.objects[id]?.cardName;
      return isLand(id) ? land === undefined : name !== undefined && registry.has(name) && manaPerTurn(registry.get(name)) > 0;
    };
    /** The turns until the lands a card is short of are there. */
    const spare = Math.max(0, landsHeld.length - 1);
    const turnsFor = (lands: number): number => (lands <= spare ? Math.max(0, lands) : spare + (lands - spare) / LAND_A_TURN);
    // What a mana source does for the hand: the cards in it our lands can't
    // cast next turn, each by what it does once cast. Two lands and a hand of
    // five- and seven-drops found one more six-drop (kept game 34MXE-1 turn
    // 11).
    const nextBoard = onOurTurn(ahead, registry, me, [], "next");
    const mana = manaPayableNow(nextBoard, registry, me);
    const spells = new Set(state.zones.perPlayer[me].hand.filter((id) => !onlyLand(id) && cost(id) > mana));
    const outOfReach: { readonly cost: number; readonly worth: number }[] = [];
    if (spells.size > 0 && each.some((id) => makesMana(id))) {
      for (const id of waysToPlay(nextBoard, registry, me, spells, hooks).keys()) spells.delete(id);
      const given = onOurTurn(ahead, registry, me, [], "later");
      for (const [id, [way]] of spells.size === 0 ? [] : waysToPlay(given, registry, me, spells, hooks, GIVEN_X)) {
        if (way === undefined || hooks.spent()) break;
        const after = hooks.timed(() => simulateAction(given, registry, way, "stack", "combat"));
        const worth = after === null || after.players[me]?.hasLost === true ? 0 : hooks.value(after) - base;
        if (worth > 0) outOfReach.push({ cost: cost(id), worth });
      }
    }
    /** What the mana `id` makes adds to the hand, as the land drop or cast: the
     * card in it gaining most by the turns sooner it is cast. */
    const sooner = (id: ObjectId, drop: boolean): number => {
      const def = registry.get(state.objects[id]!.cardName);
      const made = drop ? 1 : manaPerTurn(def);
      if (outOfReach.length === 0 || made <= 0) return 0;
      const sick = def.types.includes("creature") && !def.keywords.includes("haste");
      const left = drop ? mana + 1 : mana - cost(id) + (sick ? 0 : made);
      return outOfReach.reduce((most, card) => {
        const turns = card.cost <= left ? 1 : Math.max(2, 1 + turnsFor(card.cost - mana - made));
        return Math.max(most, card.worth * (WAITS ** turns - WAITS ** (1 + turnsFor(card.cost - mana))));
      }, 0);
    };
    const wanted = (id: ObjectId): boolean =>
      makesMana(id) && (now.has(id) || next.has(id)) && (mana <= SHORT_OF_LAND || outOfReach.length > 0);
    const order = [...each.filter(wanted), ...each.filter((id) => !wanted(id))];
    const ranked: { id: ObjectId; worth: number }[] = [];
    const bestWay = new Map<ObjectId, { readonly held: GameState; readonly way: Action; readonly share: number }>();
    let tried = 0;
    for (const id of order) {
      if (![now, next, later].some((at) => at.has(id)) || (tried >= CARDS_TRIED && !wanted(id)) || hooks.spent()) {
        // Nothing to do with it, or no time to see: less than anything that
        // does something.
        ranked.push({ id, worth: -1 });
        continue;
      }
      if (!wanted(id)) tried += 1;
      let worth = -Infinity;
      // As the land drop and cast, each for itself: a spell with a land on its
      // back is the better of the two. With a land's worth on top of what it
      // destroyed, Fell the Profane was found over any other removal.
      for (const drop of [true, false]) {
        const byBoard = [now, next, later].map((at) => (at.get(id) ?? []).filter((way) => (way.type === "play-land") === drop));
        const ways = byBoard.find((some) => some.length > 0);
        if (ways === undefined) continue;
        const secondLand = drop && land !== undefined;
        const soon = ways === byBoard[0] && !secondLand;
        const lacking = secondLand ? 1 : ways !== byBoard[2] ? 0 : Math.min(SHORT_MOST, Math.max(1, cost(id) - mana));
        const held = onOurTurn(ahead, registry, me, [id], lacking > 0 ? "later" : "next");
        let best = -Infinity;
        let bestOf: Action | undefined;
        for (const way of ways) {
          if (hooks.spent()) break;
          const after = hooks.timed(() => simulateAction(held, registry, way, "stack", "combat"));
          const value = after === null || after.players[me]?.hasLost === true ? -Infinity : hooks.value(after) - base;
          if (value <= best) continue;
          best = value;
          bestOf = way;
        }
        if (short && drop) best += SHORT_LAND_WORTH;
        let gain = best <= 0 ? best : best * (soon ? 1 : WAITS ** (1 + lacking));
        if (lacking === 0 && best > -Infinity) gain += sooner(id, drop);
        if (dead && soon && !hooks.spent()) {
          const here = onOurTurn(state, registry, me, [id], "now");
          const after = hooks.timed(() => simulateAction(here, registry, ways[0]!, "stack", "combat"));
          if (after !== null && !hooks.dead(after)) gain += SAVES_US;
        }
        if (gain <= worth) continue;
        worth = gain;
        if (lacking === 0 && bestOf !== undefined) bestWay.set(id, { held, way: bestOf, share: soon ? 1 : WAITS });
        else bestWay.delete(id);
      }
      ranked.push({ id, worth: worth === -Infinity ? -1 : worth });
    }
    ranked.sort((a, b) => b.worth - a.worth);
    // The best of them again, the turn each is cast in played on to its end:
    // what a haste creature's attack does, or a commander lent for the turn,
    // and what the mana left does with the hand.
    const pass: Action = { type: "pass-priority", player: me };
    const idle = hooks.spent() ? null : hooks.timed(() => simulateAction(nextBoard, registry, pass, "turn", "acting-lightly"));
    if (idle !== null && !idle.result.over) {
      const from = hooks.value(idle);
      for (const find of ranked.slice(0, PLAYED_ON)) {
        const cast = bestWay.get(find.id);
        if (cast === undefined || find.worth >= SAVES_US || hooks.spent()) continue;
        const end = hooks.timed(() => simulateAction(cast.held, registry, cast.way, "turn", "acting-lightly"));
        if (end === null || end.players[me]?.hasLost === true) continue;
        find.worth = Math.max((hooks.value(end) - from) * cast.share, wanted(find.id) ? find.worth : -Infinity);
      }
      ranked.sort((a, b) => b.worth - a.worth);
    }
    return ranked;
  } catch {
    // A what-if the engine wouldn't take: the caller's own search answers.
    return null;
  }
}
