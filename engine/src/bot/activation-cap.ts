/**
 * A backstop on how often v2 activates one ability of one permanent in a turn.
 *
 * An ability with no real cost can be activated for ever, and a bot that never
 * passes priority hangs the game it's in. `EvalBotController` refuses a tie
 * with passing, but a free activation can also measure *better* than passing
 * each time: real decks at a late board had it move Lightning Greaves' equip
 * {0} between General Kreat and Grenzo, Havoc Raiser, for as long as the game
 * ran (`docs/plans/strong-bot-decks.md`). v1 has its own limit
 * (`MAX_ACTIVATIONS_PER_TURN`), which its picks count, not v2's.
 *
 * Not a strategy: it only ends a repetition nothing else ends. A paid ability
 * stops when its cost runs out, so its limit is far above any honest turn (an
 * outlet sacrificing a board of tokens), there for a loop that pays for itself.
 *
 * A loop that makes creatures is ended sooner, once there are enough of them
 * ({@link creaturesToSpare}): forty doublings are never played out.
 */

import type { AbilityCost } from "../abilities.js";
import type { CardRegistry } from "../cards.js";
import { computeCharacteristics } from "../characteristics.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { permanentCount, type GameState } from "../state.js";
import { aimedPerFiring, drainPerFiring } from "./features.js";

export const MAX_FREE_ACTIVATIONS_PER_TURN = 4;
export const MAX_PAID_ACTIVATIONS_PER_TURN = 40;

/**
 * Whether paying `cost` gives up nothing: no mana beyond {0}, no tap, and none
 * of the other costs. Any field this doesn't know counts as a cost, so a new
 * kind of cost is limited as a paid one.
 */
export function isFreeCost(cost: AbilityCost): boolean {
  return Object.entries(cost).every(([field, value]) => {
    if (field === "mana") return value === null || value === "{0}";
    return value === undefined || value === false;
  });
}

export class ActivationCap {
  private turn = -1;
  private readonly counts = new Map<string, number>();

  private roll(turn: number): void {
    if (turn === this.turn) return;
    this.turn = turn;
    this.counts.clear();
  }

  /** Whether this ability may be activated again on `turn`. */
  allows(turn: number, source: ObjectId, abilityIndex: number, free: boolean): boolean {
    this.roll(turn);
    const limit = free ? MAX_FREE_ACTIVATIONS_PER_TURN : MAX_PAID_ACTIVATIONS_PER_TURN;
    return (this.counts.get(`${source}:${abilityIndex}`) ?? 0) < limit;
  }

  /** How often this ability has been activated on `turn`. */
  used(turn: number, source: ObjectId, abilityIndex: number): number {
    this.roll(turn);
    return this.counts.get(`${source}:${abilityIndex}`) ?? 0;
  }

  note(turn: number, source: ObjectId, abilityIndex: number): void {
    this.roll(turn);
    const key = `${source}:${abilityIndex}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
  }
}

/** How many times over our creatures kill the table before one more round of
 * making them is one too many: for an ability already used this turn, and for
 * one that hasn't been (Marvin, Murderous Mimic has Krenko's too, so each
 * of the loop's doublings can be some permanent's first). */
const SPARE_TO_REPEAT = 2;
const SPARE_TO_BEGIN = 4;

/**
 * Whether `me` has creatures to spare, and so nothing to gain from an ability
 * that makes more: enough that attacking with them all would kill every
 * opponent {@link SPARE_TO_REPEAT} times over ({@link SPARE_TO_BEGIN} for its
 * first use in a turn), with each creature those players have blocking, and
 * stopping one of the biggest.
 *
 * What a loop that makes creatures needs to be told, since the search finds
 * each round a little better than stopping. Krenko, Mob Boss, untapped by
 * Staff of Domination on Mana Echoes' mana, had 476 Goblins against three
 * players on 40 life and went on doubling them, each new Goblin a trigger and
 * a round of priority: one turn wasn't over in 24 minutes (`bot:judge`,
 * 2026-12-21). Whether they can attack this turn isn't asked: more of them
 * wouldn't either.
 *
 * Never with something in play that hurts opponents as each creature enters
 * (Purphoros, God of the Forge; Warstorm Surge): there the next Goblins are
 * the kill.
 */
export function creaturesToSpare(state: GameState, registry: CardRegistry, me: PlayerId, repeat: boolean): boolean {
  let life = 0;
  for (const player of state.turnOrder) {
    const seat = state.players[player];
    if (player !== me && !seat.hasLost) life += Math.max(0, seat.life);
  }
  let blockers = 0;
  const ours: { readonly power: number; readonly count: number }[] = [];
  for (const id of state.zones.shared.battlefield) {
    const { types, power } = computeCharacteristics(state, registry, id);
    if (!types.includes("creature")) continue;
    const count = permanentCount(state, [id]);
    if (state.objects[id].controller !== me) blockers += count;
    else ours.push({ power: Math.max(0, power ?? 0), count });
  }
  ours.sort((a, b) => b.power - a.power);
  let through = 0;
  for (const { power, count } of ours) {
    const stopped = Math.min(blockers, count);
    blockers -= stopped;
    through += power * (count - stopped);
  }
  if (through < life * (repeat ? SPARE_TO_REPEAT : SPARE_TO_BEGIN)) return false;
  return !state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object.controller !== me || !registry.has(object.cardName)) return false;
    return registry
      .get(object.cardName)
      .triggered.some(
        ({ trigger, effect, targets }) =>
          trigger.on === "enters-battlefield" &&
          trigger.who !== "self" &&
          drainPerFiring(effect, false) + drainPerFiring(effect, true) + aimedPerFiring(effect, targets) > 0,
      );
  });
}
