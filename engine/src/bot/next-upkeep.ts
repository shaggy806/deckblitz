/**
 * A loss waiting at our next upkeep, and what it costs to see it off.
 *
 * Pact of Negation counters a spell for nothing and says "at the beginning of
 * your next upkeep, pay {3}{U}{U}. If you don't, you lose the game." A
 * rollout ends as the next turn begins, so the bill lay past everything the
 * search looks at and the card read as free: on turn four a Kinnan deck on
 * one land countered a Red Elemental Blast with it and lost the game to its
 * own upkeep (an EDHREC average deck, 2026-12-16; it won none of the night's
 * games). The card is the 373rd most played, Summoner's Pact and Slaughter
 * Pact in the first six thousand, and the same shape is Demonic Pact with
 * three modes used, Archfiend of the Dross down to its last oil counter, and
 * Glorious End, which loses at the next end step whatever is paid.
 *
 * **Whether we lose is played out, not read** ({@link losesByNextUpkeep}): the
 * board as it stands, put at the end of the turn before ours, untapped and
 * taken through our upkeep by the engine, every seat passing and v1 answering
 * what is asked. So a Sol Ring pays two, a Mana Vault that stays tapped none,
 * and two Pacts ask for both bills. A seat that loses there counts as out of
 * the game in the evaluation (`outcomeOf`), which is what makes a land drop
 * that pays the bill, or a sacrifice of the Archfiend, the best play on the
 * board.
 *
 * Only a seat with something that says "you lose the game", or whose own
 * permanents will take all the life it has left, pays for the playout
 * ({@link couldLose}): a walk over each card's abilities, and over the
 * delayed triggers on each board. The life was added 2026-12-21: a seat on 5
 * life tapped The One Ring for its fifth burden counter, and one on 1 life
 * cast Phyrexian Arena.
 *
 * A bill that will be paid still takes that mana out of our next turn
 * (`upkeep-bill.ts`'s `owedNextUpkeep`, the `owedMana` feature).
 */

import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import { HeuristicBotController } from "../controller.js";
import type { PlayerController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { holdsOurLoss, lifeOwedAtUpkeep, waitsForOurs } from "./upkeep-bill.js";

/** The most ticks an upkeep is followed for. */
const MAX_STEPS = 400;

const upkeepLossByDef = new WeakMap<CardDefinition, boolean>();

/** Whether a permanent of `def` has an ability of its controller's own upkeep
 * that can lose them the game. */
function losesAtUpkeep(def: CardDefinition): boolean {
  let known = upkeepLossByDef.get(def);
  if (known === undefined) {
    known = def.triggered.some((ability) => {
      const trigger = ability.trigger as { readonly on?: unknown; readonly step?: unknown };
      return trigger.on === "step-begins" && trigger.step === "upkeep" && holdsOurLoss(ability.effect);
    });
    upkeepLossByDef.set(def, known);
  }
  return known;
}

/** Whether anything on this board could lose `me` the game at their next
 * upkeep: nearly always no, and all most boards pay to know it. */
function couldLose(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  if (state.delayedTriggers.some((delayed) => waitsForOurs(delayed, me, "upkeep"))) return true;
  let life = state.players[me].life;
  return state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object?.controller !== me || !registry.has(object.cardName)) return false;
    const def = registry.get(object.cardName);
    if (losesAtUpkeep(def)) return true;
    const owed = lifeOwedAtUpkeep(def, object);
    life -= owed;
    return owed > 0 && life <= 0;
  });
}

/** A seat that passes every window and answers what it is asked as v1 does. */
function passing(player: PlayerId, registry: CardRegistry): PlayerController {
  const seat = new HeuristicBotController(player, registry);
  const act = seat.act.bind(seat);
  seat.act = (view) => (view.state.awaiting !== null ? act(view) : { type: "pass-priority", player });
  return seat;
}

/** An upkeep being played out: one asked about inside it plays none. */
let playing = false;

/**
 * Whether `me` loses the game by the end of their next upkeep as the board
 * stands, or at their next end step by something already set to happen there.
 * `false` where the board can't be asked (something is being decided, or the
 * engine wouldn't play it).
 */
export function losesByNextUpkeep(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  if (playing || state.result.over || state.players[me]?.hasLost !== false) return false;
  // "You lose the game" with nothing to pay and no "unless" to take.
  if (state.delayedTriggers.some((d) => waitsForOurs(d, me, "end") && d.effect.kind === "lose-game")) return true;
  if (state.awaiting !== null || !couldLose(state, registry, me)) return false;
  playing = true;
  try {
    const controllers: Record<PlayerId, PlayerController> = {};
    for (const player of state.turnOrder) controllers[player] = passing(player, registry);
    const game = Game.fromSnapshot({ ...state, eventLog: [], extraTurns: [] }, { registry, controllers });
    const copy = game.state;
    const seats = copy.turnOrder.length;
    copy.turn.activePlayerIndex = (copy.turnOrder.indexOf(me) + seats - 1) % seats;
    copy.turn.step = "cleanup";
    copy.priority = { active: false, holder: null, passed: [] };
    const number = copy.turn.number;
    let steps = 0;
    game.advanceUntil((s) => {
      steps += 1;
      if (steps > MAX_STEPS || s.result.over || s.players[me]?.hasLost === true) return true;
      if (s.turn.number === number || ["untap", "upkeep", "draw"].includes(s.turn.step)) return false;
      // Through what the main phase opens with (Black Market Connections).
      return s.turn.step !== "precombat-main" || (s.awaiting === null && s.zones.shared.stack.length === 0 && s.priority.holder === me);
    });
    return game.state.players[me]?.hasLost === true || (game.state.result.over && game.state.result.winner !== me);
  } catch {
    return false;
  } finally {
    playing = false;
  }
}

/** A `would-draw` replacement, as far as {@link sparesTheDraw} reads one. */
interface DrawReplacement {
  readonly event?: unknown;
  readonly who?: unknown;
  readonly instead?: unknown;
  readonly instruction?: { readonly atLeast: number };
  readonly byCyclingOf?: unknown;
  readonly whileHandAtMost?: number;
  readonly exceptFirstInDrawStep?: boolean;
}

/**
 * Whether a permanent of `def` keeps a player from drawing from an empty
 * library: its controller (`own`) or an opponent of theirs, holding `hand`
 * cards. It skips their draw step (Necropotence), stops them drawing at all
 * (Maralen of the Mornsong, on anyone's board), or replaces the draw with
 * something that isn't one (Eruth, Tormented Prophet's exile; Laboratory
 * Maniac's win). Not "draw two cards instead", which still draws, nor one
 * that leaves the draw step's own card alone (Chains of Mephistopheles).
 */
function sparesTheDraw(def: CardDefinition, own: boolean, hand: number): boolean {
  // "You", "opponents" and "each player", in each field's own words.
  const reaches = (who: unknown): boolean =>
    who === "each-player" || who === "any-player" || (own ? who === "you" : who === "opponents" || who === "opponent");
  return def.static.some((ability) => {
    const skips = ability.skipsSteps;
    if (skips !== undefined && skips !== null && reaches(skips.who) && skips.steps.includes("draw")) return true;
    if ((ability.prohibits ?? []).some((p) => p.act === "draw" && p.perTurn === 0 && reaches(p.who))) return true;
    const replacement = ability.replacement as DrawReplacement | undefined | null;
    if (replacement === undefined || replacement === null || replacement.event !== "would-draw" || !reaches(replacement.who)) return false;
    if (replacement.exceptFirstInDrawStep === true || replacement.byCyclingOf !== undefined) return false;
    if ((replacement.instruction?.atLeast ?? 1) > 1) return false;
    if (typeof replacement.whileHandAtMost === "number" && hand > replacement.whileHandAtMost) return false;
    const instead = replacement.instead;
    if (instead === "win-game") return true;
    // Its controller draws in the player's place (Notion Thief).
    if (instead === "you-draw") return !own;
    if (instead === null || typeof instead !== "object" || !("effect" in instead)) return false;
    return !JSON.stringify(instead.effect).includes('"kind":"draw"');
  });
}

/**
 * Whether `me` loses to their next draw as the board stands: their library is
 * empty (rule 104.3c) and nothing of theirs skips or replaces the draw. Read,
 * not played out, so it costs a library's length on every other board.
 *
 * A Flubs, the Fool deck sat on an empty library for five turns behind Eruth,
 * Tormented Prophet, whose exile replaces each draw, with two opponents dead
 * and lethal on the third a turn away. It sent Eruth into eleven blockers
 * beside the Plants that made the kill, Eruth died, and it lost to its next
 * draw step (an EDHREC Bracket 1 average deck, 2026-12-19). An empty library
 * was priced as fifteen cards short (`libraryDanger`), and a rollout ends
 * before the draw.
 *
 * A seat that loses there counts as out of the game in the evaluation
 * (`outcomeOf`), as one that loses at its upkeep does.
 */
export function losesToNextDraw(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  if (state.result.over || state.players[me]?.hasLost !== false) return false;
  if (!drawsFromNothing(state, registry, me)) return false;
  // With every opponent as badly off, the order of the turns decides who is
  // left: Etali, Primal Conqueror exiling four libraries of nothing but lands
  // leaves the next player to draw the first one out. Left to the rest of the
  // evaluation.
  const others = state.turnOrder.filter((p) => p !== me && state.players[p]?.hasLost === false);
  return others.length === 0 || others.some((p) => !drawsFromNothing(state, registry, p));
}

/** Whether `player`'s library is empty with nothing on the battlefield to
 * skip or replace their draw. A permanent whose controller has left the game
 * does nothing (rule 800.4a). */
function drawsFromNothing(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  const zones = state.zones.perPlayer[player];
  if (zones === undefined || zones.library.length > 0) return false;
  return !state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object === undefined || state.players[object.controller]?.hasLost !== false) return false;
    const name = rulesTextName(object);
    return registry.has(name) && sparesTheDraw(registry.get(name), object.controller === player, zones.hand.length);
  });
}

/**
 * The permanents of `me` that stand between an empty library and their next
 * draw ({@link losesToNextDraw}'s `sparesTheDraw`), none while the library has
 * a card: what an attack keeps home unless it ends the game. A simulated
 * combat can't be trusted to show the loss: a player the attack kills blocks
 * as they please, and the played-out one left Eruth alone where the real one
 * put a 5/5 in front of her.
 */
export function standsBeforeTheDraw(state: GameState, registry: CardRegistry, me: PlayerId): ReadonlySet<ObjectId> {
  const found = new Set<ObjectId>();
  const zones = state.zones.perPlayer[me];
  if (zones === undefined || zones.library.length > 0) return found;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me) continue;
    const name = rulesTextName(object);
    if (registry.has(name) && sparesTheDraw(registry.get(name), true, zones.hand.length)) found.add(id);
  }
  return found;
}
