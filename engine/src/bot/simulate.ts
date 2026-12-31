/**
 * "What would the board look like if I did this?"
 *
 * The engine makes this simple: `GameState` is one plain
 * `structuredClone`-able tree, `Game.fromSnapshot` rebuilds a working `Game`
 * from one, and `dispatch` is the only writer — so a candidate move can be
 * played out against a throwaway copy with no risk to the real game and no
 * per-card special-casing. Not free: a rollout to the end of the turn measured 20 ms on a
 * near-empty board and 60-160 ms mid-game (the bot audit, 2026-11-10;
 * `npm run bot:anatomy`).
 *
 * Two things here are load-bearing and easy to get wrong:
 *
 * 1. **Every seat in the simulation gets a non-searching stand-in.**
 *    `Game.tick()` invokes `controllers[holder].act()`, so a simulation that
 *    inherited the searching bot's own controller would recurse forever. The
 *    stand-ins also do the useful work of passing priority, which is what
 *    drains the stack. Which stand-in is the `RolloutPolicy`.
 *
 * 2. **The horizon has to be past the stack.** Dispatching `cast-spell`
 *    leaves the spell *on the stack* with nothing resolved, so scoring there
 *    reads every spell as "one fewer card in hand" and the bot never casts
 *    anything. See `docs/plans/smarter-bots.md`.
 */

import { eventsSince } from "../this-way.js";
import { Game } from "../game.js";
import type { Action, LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { invalidateComputedCache, keepComputedValues } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import type { ControllerView, PlayerController } from "../controller.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { interruptWith } from "../work-meter.js";
import { candidateActions } from "./candidates.js";
import { killerAmong, loadedWith } from "./mana-outlets.js";
import { losesByNextUpkeep } from "./next-upkeep.js";
import { resolveToPriority } from "./untap-plans.js";

/**
 * How far past the candidate action to run before scoring.
 *
 * - `"stack"` — until the stack is empty, i.e. the action and everything it
 *   put on the stack has resolved. Cheap, and enough to see what a spell did.
 * - `"turn"` — until the turn number changes. Puts every candidate, including
 *   `pass-priority`, on a common footing so they can be compared directly
 *   instead of against a "better than doing nothing" threshold. 2-3x dearer.
 * - `"round"` — on through every opponent's turn until ours begins again, so
 *   what they do with the board a candidate leaves them (an attack, a burn
 *   spell, our Fog in answer) is inside it. Experimental and far dearer —
 *   the lookahead benchmarks (`benchmarks.ts`) are what it's measured on —
 *   and meaningful only under the `"playing"` policy, the one where the other
 *   seats cast and attack on their own turns.
 * - `"next-turn"` — `"round"`, then our next turn played out too: a setup
 *   whose payoff is next turn's (a tapped land, a second Bolt, a commander
 *   left in the graveyard for a reanimation spell).
 */
/**
 * `state` as a simulation starts from it: without its event log, which is
 * roughly half the bytes of a mid-game state (the copy goes from ~0.46 ms to
 * ~0.27) and which nothing a rollout scores reads. One thing in play does
 * read it: a resolution under way finds what it has done "this way" there
 * (`this-way.ts`, every event from `resolutionSince` on, or from
 * `repeatSince` for a `repeat`'s earlier passes). So a state inside a
 * resolution keeps that tail, a handful of events: with none of it, a "you
 * may" asked mid-resolution was searched over lines played wrong (Tainted
 * Pact turned down stopped digging; Spoils of the Vault lost no life).
 */
export function withoutLog(state: GameState): GameState {
  const since = state.repeatSince ?? state.resolutionSince;
  return { ...state, eventLog: since === undefined ? [] : [...eventsSince(state, since)] };
}

export type Horizon = "stack" | "turn" | "round" | "next-turn";

/** Whether a horizon runs past the end of the current turn. */
export const isDeepHorizon = (horizon: Horizon): boolean => horizon === "round" || horizon === "next-turn";

/**
 * **The deadline inside a rollout** (the bot audit's S2, 2026-11-10). A
 * search reads its clock between simulations, so one rollout started in time
 * ran its whole length past the deadline: 2.7-3.6 s on boards of 35-72
 * permanents against a budget of one. `withRolloutDeadline` sets the deadline
 * of the decision being made; every rollout's stop test (`untilDeadline`)
 * reads it between ticks and throws `ABORTED`, which `rollout` turns into the
 * `null` every caller already takes for a simulation that fell over, with
 * `rolloutAborted()` saying which of the two it was.
 *
 * Module state rather than a parameter on every function here: a rollout's
 * stand-ins run rollouts of their own (`DecisionRolloutController`), built
 * with no clock, and those inherit the outer decision's deadline this way
 * without being told. The engine is synchronous, so one decision is under
 * way at a time. With no deadline set (count budgets: the gate, the benches)
 * nothing here is read and a rollout is exactly what it was.
 */
let deadline: { readonly until: number; readonly now: () => number } | null = null;
let aborted = false;
const ABORTED = Symbol("rollout aborted");

/** Run `decide` with every rollout inside it stopped once `now()` reaches
 * `until`. Nested calls keep the outer deadline. */
export function withRolloutDeadline<T>(until: number, now: () => number, decide: () => T): T {
  if (deadline !== null || until === Infinity) return decide();
  deadline = { until, now };
  try {
    return decide();
  } finally {
    deadline = null;
  }
}

/** Whether the simulation that last returned was stopped by the deadline
 * (its `null` is "ran out of time", not "the engine refused it"). */
export const rolloutAborted = (): boolean => aborted;

/** A rollout's stop test, with the deadline in front of it. */
export function untilDeadline(test: (s: GameState) => boolean): (s: GameState) => boolean {
  const limit = deadline;
  if (limit === null) return test;
  return (s) => {
    if (limit.now() >= limit.until) throw ABORTED;
    return test(s);
  };
}

/** One simulation: `null` when the engine refused something in it, or when
 * the deadline stopped it (`rolloutAborted`). */
export function rollout<T>(run: () => T | null): T | null {
  const kept = keepComputedValues(true);
  // Inside a step too, for the one that would outlast the decision by itself.
  const limit = deadline;
  const before = interruptWith(
    limit === null
      ? null
      : () => {
          if (limit.now() >= limit.until) throw ABORTED;
        },
  );
  try {
    const result = run();
    aborted = false;
    return result;
  } catch (error) {
    aborted = error === ABORTED;
    return null;
  } finally {
    interruptWith(before);
    // A simulation plays a copy of the state whose objects have the same ids,
    // and a caller may be inside a computed-cache region over the real one
    // (`listCandidates`): what the copy's last reads left there would answer
    // for the real state. Its lands tapped for a ping, the held wipe then
    // read as not castable anyway for the next candidate, and the ping spent
    // its mana (`spendsHeldMana`; found by the `outs` probe, 2026-12-13).
    invalidateComputedCache();
    keepComputedValues(kept);
  }
}

/**
 * The test that ends a rollout at `horizon`, for `me`, from `startingTurn`,
 * with its step ceiling: `MAX_STEPS` within a turn, and as many again for
 * every player turn a deep horizon may cross. The returned test keeps state
 * (it counts steps, and for `"next-turn"` remembers our turn starting), so
 * each rollout makes its own.
 */
function horizonTest(
  horizon: Horizon,
  state: GameState,
  me: PlayerId,
  startingTurn: number,
): (s: GameState) => boolean {
  const players = state.turnOrder.length;
  const ceiling = isDeepHorizon(horizon) ? MAX_STEPS * (2 * players + 1) : MAX_STEPS;
  let steps = 0;
  let ourTurn: number | null = null;
  const activeIsMe = (s: GameState): boolean => s.turnOrder[s.turn.activePlayerIndex] === me;
  return untilDeadline((s) => {
    steps += 1;
    if (steps > ceiling) return true;
    switch (horizon) {
      // "stack" also waits out any decision the resolution left open: an
      // overloaded Cyclonic Rift has resolved with the stack empty while its
      // bounced commanders still sit on the battlefield, waiting on their
      // owners' 903.9a answers.
      case "stack":
        return s.zones.shared.stack.length === 0 && s.awaiting === null;
      case "turn":
        return s.turn.number !== startingTurn;
      case "round":
        return s.players[me]?.hasLost === true || (s.turn.number !== startingTurn && activeIsMe(s));
      case "next-turn":
        if (s.players[me]?.hasLost === true) return true;
        if (ourTurn === null && s.turn.number !== startingTurn && activeIsMe(s)) ourTurn = s.turn.number;
        return ourTurn !== null && s.turn.number !== ourTurn;
    }
  });
}

/**
 * How the stand-in seats play a priority rollout out.
 *
 * - `"passive"` — `AutomaticController` everywhere: pass, never attack, never
 *   block. Cheapest, but no rollout ever contains combat, so casting a
 *   creature before combat looks the same as after it, and a decision on an
 *   opponent's turn never sees their attack coming.
 * - `"combat"` — `CombatRolloutController` everywhere: still pass at every
 *   priority window, but attack and block as v1 does.
 * - `"defensive"` — v1's blocks everywhere, but only opponents attack; our
 *   own seat never does. v1 swings with everything, which is a poor stand-in
 *   for the bot's own, far more careful attacks.
 * - `"playing"` — every seat plays its whole turn as v1 does (what the retired
 *   v3 planned with, and what `bot:audit --rollout` prices a card by),
 *   casting and activating rather than only fighting combat. The three above
 *   all pass at every priority window for *every* seat including our own, so a
 *   candidate is scored as "I do this, and then nobody does anything else all
 *   turn" — mana is never spent, cards in hand are inert, and nothing can be
 *   valued for what it enables. Measured: eight untapped Forests and two
 *   creatures in hand, rolled to end of turn, leaves an empty board under all
 *   three, and a board with both creatures under this one, for 1.7x the cost
 *   (1.26ms to 2.18ms). See `docs/plans/bot-v3-search.md`.
 * - `"acting"` — `"combat"` for everyone else, but our own seat plays the
 *   rest of the turn as v1: the mana a candidate spends now is then weighed
 *   against the spells v1 would have cast with it later in the turn, which
 *   every other policy's rollouts never cast. Passing is scored with those
 *   later spells too, so it can tie with casting one now — the search breaks
 *   such ties toward acting (`EvalBotController`), or the bot would put its
 *   plays off.
 * - `"acting-lightly"` — `"acting"` with our seat a {@link LightActingController}.
 */
export type RolloutPolicy = "passive" | "combat" | "defensive" | "playing" | "acting" | "acting-lightly";

/**
 * How far past the candidate action a `simulateTurns` rollout runs, counted in
 * *player turns* rather than rounds.
 *
 * `players + 1` is the meaningful default: far enough to come back round to
 * ourselves, so a play, every opponent's answer, and our own follow-up all sit
 * inside the horizon. At two players that is three turns.
 */
export interface Depth {
  readonly turns: number;
}

/** A hard ceiling on one rollout, so a pathological line can't stall a room. */
const MAX_STEPS = 400;

/**
 * Play `action` against a copy of `state` and return the resulting state, or
 * `null` if the engine refused it.
 *
 * A refusal is expected, not exceptional: `legalActions` enumerates a *shape*
 * ("cast this, here are the legal targets"), and a specific concrete filling
 * of that shape can still be illegal. The caller just skips the candidate.
 */
export function simulateAction(
  state: GameState,
  registry: CardRegistry,
  action: Action,
  horizon: Horizon,
  policy: RolloutPolicy = "passive",
  self?: PlayerController,
): GameState | null {
  return simulateRepeated(state, registry, action, horizon, policy, self, 1)?.state ?? null;
}

/**
 * `simulateAction` for a cast, without what casting it triggers for the
 * caster: the triggered abilities of theirs that the cast put on the stack
 * (Y'shtola's "whenever you cast a noncreature spell", a pitched card's
 * "when this is exiled") are taken off again before anyone acts, and the
 * rollout goes on from there. What it answers is whether the spell is worth
 * casting for what it does. `null` when the cast triggered nothing of the
 * caster's (the plain rollout is already that line), when it left a
 * question open, or when the engine refused it.
 *
 * The abilities are dropped from a throwaway copy's stack by hand, which no
 * rule does: it is a what-if for the search, never a state a game reaches.
 */
export function simulateWithoutOwnTriggers(
  state: GameState,
  registry: CardRegistry,
  action: Action,
  horizon: Horizon,
  policy: RolloutPolicy = "passive",
  self?: PlayerController,
): GameState | null {
  const startingTurn = state.turn.number;
  const before = new Set(state.zones.shared.stack);
  return rollout(() => {
    const sim = Game.fromSnapshot(
      withoutLog(state),
      { registry, controllers: rolloutControllers(state, registry, action.player, policy, self) },
    );
    sim.dispatch(action);
    if (sim.state.awaiting !== null) return null;
    const triggered = sim.state.zones.shared.stack.filter((id) => {
      const object = sim.state.objects[id];
      return (
        !before.has(id) &&
        object !== undefined &&
        object.kind === "ability" &&
        object.abilityKind === "triggered" &&
        object.controller === action.player
      );
    });
    if (triggered.length === 0) return null;
    const gone = new Set(triggered);
    sim.state.zones.shared.stack = sim.state.zones.shared.stack.filter((id) => !gone.has(id));
    for (const id of triggered) delete sim.state.objects[id];
    invalidateComputedCache();
    sim.advanceUntil(horizonTest(horizon, state, action.player, startingTurn));
    return sim.state;
  });
}

/** The most activations one batch simulates — a bound on a free, untapped
 * ability that could otherwise be activated forever. */
export const MAX_BATCH = 20;

/**
 * `simulateAction` for an activated ability dispatched up to `repeat` times
 * in a row before anyone else acts — "give my Dragons +1/+0" six times with
 * twelve spare mana, as one candidate. Activating hands priority straight
 * back to the activator (rule 117.3c), so a batch is the next activation
 * dispatched again for as long as there is one: by default the same action
 * while the engine still offers it (`canRepeat`), or whatever `next` says —
 * the same ability re-aimed, when the target the last one took is gone.
 * `times` is how many went on the stack; `null`, with nothing played out,
 * when that's fewer than `least`.
 */
export function simulateRepeated(
  state: GameState,
  registry: CardRegistry,
  action: Action,
  horizon: Horizon,
  policy: RolloutPolicy,
  self: PlayerController | undefined,
  repeat: number,
  next: (game: Game, previous: Action) => Action | null = (game, previous) =>
    canRepeat(game, previous) ? previous : null,
  least = 1,
): { readonly state: GameState; readonly times: number } | null {
  const seed: GameState = withoutLog(state);
  const startingTurn = state.turn.number;

  return rollout(() => {
    const sim = Game.fromSnapshot(seed, {
      registry,
      controllers: rolloutControllers(state, registry, action.player, policy, self),
    });
    sim.dispatch(action);
    let times = 1;
    let previous = action;
    while (times < Math.min(repeat, MAX_BATCH)) {
      const following = next(sim, previous);
      if (following === null) break;
      sim.dispatch(following);
      previous = following;
      times += 1;
    }
    if (times < least) return null;
    sim.advanceUntil(horizonTest(horizon, state, action.player, startingTurn));
    return { state: sim.state, times };
  });
}

/**
 * `simulateAction` for an untap plan (`untap-plans.ts`): `prefix` (tap a
 * land for mana, untap it) dispatched, everyone passing until it has
 * resolved and we hold priority again with the mana still in the pool, then
 * `finish` (the cast the extra mana pays for, aimed on that board), then the
 * usual rollout to `horizon`. `null` if any step is refused or the plan
 * doesn't get back to us.
 */
export function simulatePlan(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  prefix: readonly Action[],
  finish: (game: Game) => Action | null,
  horizon: Horizon,
  policy: RolloutPolicy,
  self: PlayerController | undefined,
): GameState | null {
  const startingTurn = state.turn.number;
  return rollout(() => {
    const sim = Game.fromSnapshot(
      withoutLog(state),
      { registry, controllers: rolloutControllers(state, registry, me, policy, self) },
    );
    for (const action of prefix) sim.dispatch(action);
    if (!resolveToPriority(sim, me)) return null;
    const last = finish(sim);
    if (last === null) return null;
    sim.dispatch(last);
    sim.advanceUntil(horizonTest(horizon, state, me, startingTurn));
    return sim.state;
  });
}

/**
 * Play `action` against a copy of `state` until it has resolved and `me` has
 * priority again in the same step with an empty stack — the board a follow-up
 * would be played on — and return that copy, or `null` if it never gets back
 * there (the step ends, the engine refuses the action, the game ends). Every
 * seat passes while it resolves, and what's asked on the way is answered as
 * the `"combat"` policy's stand-ins answer it (v1), our own seat's too unless
 * `self` says otherwise. A land, which doesn't use the stack, is back at once.
 */
export function simulateSettled(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  action: Action,
  self?: PlayerController,
): Game | null {
  const { number, step } = state.turn;
  return rollout(() => {
    const sim = Game.fromSnapshot(
      withoutLog(state),
      { registry, controllers: rolloutControllers(state, registry, me, "combat", self) },
    );
    sim.dispatch(action);
    let steps = 0;
    let back = false;
    sim.advanceUntil(untilDeadline((s) => {
      if (s.result.over || s.turn.number !== number || s.turn.step !== step) return true;
      // A trigger the action set off (landfall from a land, which never uses
      // the stack) waits in `pendingTriggers` until the next tick puts it on
      // the stack: not back until that has resolved too.
      if (
        s.zones.shared.stack.length === 0 &&
        s.pendingTriggers.length === 0 &&
        s.awaiting === null &&
        s.priority.holder === me
      ) {
        back = true;
        return true;
      }
      steps += 1;
      return steps > MAX_STEPS;
    }));
    return back ? sim : null;
  });
}

/** How an action ends once it has resolved with everything it set off
 * ({@link resolvingEnd}). */
export type ResolvingEnd = "settled" | "lost" | "loop" | "unknown";

/** The most engine steps in one round of a cycle {@link resolvingEnd} looks
 * for, and how many rounds alike in a row are one. */
const CYCLE_STEPS = 40;
const CYCLE_ROUNDS = 4;

/**
 * How `action`, played against a copy of `state`, ends once it has resolved
 * with everything it set off and everything that was on the stack under it:
 *
 * - `"lost"`: `me` is out of the game by then. A Jodah, the Unifier deck's
 *   legends each drew a card from Reki, from Shanid and from Jhoira, twice
 *   under Annie Joins Up, with a dozen such triggers of the casts before
 *   waiting on the stack: a count read off the cards came up short.
 * - `"loop"`: it never does resolve. The stack, what is on top of it, who
 *   holds priority and what is asked come round again and again, with no
 *   "you may" of anyone's among them to stop at: a loop of mandatory actions,
 *   which is a draw (rule 104.4b). Ghostly Dancers cast with Secret Arcade
 *   unlocked makes a Spirit that is an enchantment that makes a Spirit; the
 *   engine calls it after a thousand resolutions, which took a bot game 290
 *   seconds. A run of triggers that only empties the stack isn't one: the
 *   stack is shorter each time.
 * - `"settled"`: the stack empty and `me` with priority again, the step
 *   over, or the game.
 * - `"unknown"`: the engine refused the action, or it was still going after
 *   `MAX_STEPS` with no cycle found.
 *
 * Played as {@link simulateSettled} plays it, every seat a stand-in, but with
 * no deadline of the search's own: it is asked when that has run out, of a
 * cast about to be made unscored.
 */
export function resolvingEnd(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  action: Action,
  self?: PlayerController,
): ResolvingEnd {
  const { number, step } = state.turn;
  const held = deadline;
  deadline = null;
  try {
    const end = rollout((): ResolvingEnd => {
      const sim = Game.fromSnapshot(
        withoutLog(state),
        { registry, controllers: rolloutControllers(state, registry, me, "combat", self) },
      );
      sim.dispatch(action);
      // Each step as the cycle check reads it: what is on top of the stack,
      // who holds priority and what is asked; with it, whether a "you may"
      // was asked, how deep the stack is and the opponents' life between them.
      const seen: string[] = [];
      const optional: boolean[] = [];
      const depth: number[] = [];
      const theirLife: number[] = [];
      let looped = false;
      sim.advanceUntil((s) => {
        if (s.result.over || s.players[me]?.hasLost === true || s.turn.number !== number || s.turn.step !== step) return true;
        const stack = s.zones.shared.stack;
        if (stack.length === 0 && s.pendingTriggers.length === 0 && s.awaiting === null && s.priority.holder === me) return true;
        const top = s.objects[stack[stack.length - 1]];
        const asked = s.awaiting;
        seen.push(
          `${top === undefined ? "" : `${top.cardName}#${top.kind === "card" ? "" : (top.abilityIndex ?? "")}`}:${s.priority.holder ?? ""}:${asked === null ? "" : `${asked.kind}@${asked.player}`}`,
        );
        optional.push(
          asked !== null && (asked.kind === "cast-now" || (asked.kind === "choose-modes" && (asked.minModes === 0 || asked.orNone === true))),
        );
        depth.push(stack.length);
        theirLife.push(s.turnOrder.reduce((sum, p) => (p === me || s.players[p].hasLost ? sum : sum + Math.max(0, s.players[p].life)), 0));
        looped = stack.length > 0 && cycles(seen, optional, depth, theirLife);
        return looped || seen.length > MAX_STEPS;
      });
      if (sim.state.players[me]?.hasLost === true) return "lost";
      if (looped) return "loop";
      return seen.length > MAX_STEPS ? "unknown" : "settled";
    });
    return end ?? "unknown";
  } finally {
    deadline = held;
  }
}

/**
 * Whether the steps in `seen` end in `CYCLE_ROUNDS` rounds alike, of at most
 * `CYCLE_STEPS` each, that nothing in them ends: no "you may" asked in the
 * last (`optional`), the stack no shorter from round to round (`depth`: a
 * run of triggers that empties it is shorter each time, and one that makes
 * three more for each it resolves is longer), and the opponents no nearer
 * dead (`theirLife`: Sanguine Bond and Exquisite Blood go round until they
 * are). One step over and over is a wait, not a round.
 */
function cycles(
  seen: readonly string[],
  optional: readonly boolean[],
  depth: readonly number[],
  theirLife: readonly number[],
): boolean {
  const n = seen.length;
  for (let period = 2; period <= CYCLE_STEPS && period * CYCLE_ROUNDS <= n; period += 1) {
    let alike = true;
    for (let i = 1; alike && i <= period * (CYCLE_ROUNDS - 1); i += 1) alike = seen[n - i] === seen[n - i - period];
    if (!alike) continue;
    if (optional.slice(n - period).some(Boolean)) return false;
    for (let round = 0; round < CYCLE_ROUNDS - 1; round += 1) {
      const at = n - 1 - round * period;
      if (depth[at] < depth[at - period] || theirLife[at] < theirLife[at - period]) return false;
    }
    return true;
  }
  return false;
}

/** Whether `action`, an activation just dispatched, can be dispatched again
 * right now: its player still holds priority with nothing to answer, and the
 * engine still offers that ability. */
export function canRepeat(game: Game, action: Action): boolean {
  if (action.type !== "activate-ability") return false;
  const state = game.state;
  if (state.awaiting !== null || state.priority.holder !== action.player) return false;
  return game
    .legalActivationsOf(action.player, action.source)
    .some(
      (l) =>
        l.kind === "activate-ability" &&
        l.source === action.source &&
        l.abilityIndex === action.abilityIndex,
    );
}

/**
 * The stand-in for every seat in a *combat* simulation: v1's answer to
 * anything the engine is waiting on — above all, how to block — and a pass at
 * every priority window but one: a damage ability it controls that kills a
 * creature the active player has just put down is used (`standingKill`). The priority search's stand-ins never block
 * (`AutomaticController`), which would make every attack look free. Never a
 * searching bot, or the simulation would recurse.
 *
 * It takes any trade, where v1 wants the attacker worth 2 more: the bots
 * seated in live rooms are v2, whose block search trades and double-blocks
 * freely — counting the damage a block stops, it traded a Colossal Dreadmaw
 * for a Craw Wurm — and predicted with v1's blocks a Centaur Courser sent at
 * a Hill Giant read as 3 unblocked damage (reported from a live game,
 * 2026-10-10: "bots keep sending attackers in when they will die").
 */
export class CombatRolloutController extends HeuristicBotController {
  protected override readonly tradeMargin: number = -Infinity;
  protected override readonly looksPastChoices: boolean = false;

  act(view: ControllerView): Action {
    if (view.state.awaiting !== null) return super.act(view);
    // Two things aren't passed over: an ability on the table that kills what
    // the active player has just put down (`standingKill`), and cards only
    // playable this turn.
    return this.standingKill(view) ?? this.playsWhatEnds(view) ?? { type: "pass-priority", player: this.playerId };
  }

  /**
   * A card exiled with leave to play it **this turn** (Jeska's Will, the card
   * a connecting Laelia turns up), played as v1 would with the mana that is
   * left, in the seat's own main phase; `null` with none. Everything else in
   * a rollout keeps: a card in hand is still there at the end of the turn and
   * the evaluation counts it. These are gone, so a rollout that passed on them
   * priced the spell that exiled them as a card for nothing, and v2 never
   * cast one (the census of 2026-12-16). Which cards they are is the deal's
   * guess, as a draw's are (`EvalBotController.overDeals` weighs several).
   */
  private playsWhatEnds(view: ControllerView): Action | null {
    const state = view.state;
    const me = this.playerId;
    if (state.zones.shared.stack.length > 0 || state.turnOrder[state.turn.activePlayerIndex] !== me) return null;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return null;
    const ending = (id: ObjectId): boolean => {
      const permission = state.objects[id]?.playPermission;
      return permission?.player === me && permission.expiry === "end-of-turn";
    };
    if (!state.zones.shared.exile.some(ending)) return null;
    const offers = view.legalActions().filter((o) => (o.kind === "play-land" || o.kind === "cast-spell") && ending(o.card));
    if (offers.length === 0) return null;
    const played = this.propose({ ...view, legalActions: () => offers });
    return (played.type === "play-land" || played.type === "cast-spell") && ending(played.card) ? played : null;
  }
}

const COMBAT_STEPS: ReadonlySet<string> = new Set([
  "declare-attackers",
  "declare-blockers",
  "combat-damage",
]);

/** Whether a combat {@link simulateCombat} plays is still under way: a state
 * it returns with one under way was cut off at the step ceiling. */
export const combatUnderWay = (s: GameState): boolean => s.zones.shared.stack.length > 0 || COMBAT_STEPS.has(s.turn.step);

/**
 * Play a `declare-attackers` or `declare-blockers` action against a copy of
 * `state` through the end of combat — blocks and damage included, every seat
 * answering as v1 would — and return the state after it, or `null` if the
 * engine refused the declaration.
 *
 * `seatFor` seats someone else at a player: the defenders as they would
 * really block, where v1's blocks are too kind a prediction to act on
 * (`EvalBotController`'s wide attack).
 *
 * `throughLaterCombats`: on through every combat phase this turn already
 * owes (`combatsStillOwed`), each played as this one is, so the end of the
 * attacks is the end of the last of them — a block that kills an attacker
 * keeps it out of Aurelia, the Warleader's second combat as well (kept game
 * 3HGAB, 2026-11-30: Paradise Druid chumped Mirri, a first striker, rather
 * than kill Tana, which then attacked again).
 */
export function simulateCombat(
  state: GameState,
  registry: CardRegistry,
  action: Action,
  seatFor?: (player: PlayerId) => PlayerController | undefined,
  throughLaterCombats = false,
): GameState | null {
  const seed: GameState = withoutLog(state);
  const controllers: Record<PlayerId, PlayerController> = {};
  for (const player of state.turnOrder) {
    controllers[player] = seatFor?.(player) ?? new CombatRolloutController(player, registry);
  }
  const startingTurn = state.turn.number;
  return rollout(() => {
    const sim = Game.fromSnapshot(seed, { registry, controllers });
    sim.dispatch(action);
    let steps = 0;
    const ceiling = throughLaterCombats ? MAX_STEPS * 2 : MAX_STEPS;
    sim.advanceUntil(untilDeadline((s) => {
      steps += 1;
      if (steps > ceiling || s.turn.number !== startingTurn) return true;
      if (combatUnderWay(s)) return false;
      // A later combat's own beginning, and the main phase before it.
      if (throughLaterCombats && (s.turn.step === "begin-combat" || combatsStillOwed(s))) return false;
      return true;
    }));
    return sim.state;
  });
}

/** The board a `declare-attackers` action comes to as blockers are declared:
 * the attackers tapped and everything the attack set off resolved, every seat
 * answering as v1 would, or our own as `self` does. `null` as
 * {@link simulateCombat}'s. */
export function boardAtBlocks(state: GameState, registry: CardRegistry, action: Action, self?: PlayerController): GameState | null {
  const controllers: Record<PlayerId, PlayerController> = {};
  for (const player of state.turnOrder) controllers[player] = new CombatRolloutController(player, registry);
  if (self !== undefined) controllers[self.playerId] = self;
  return rollout(() => {
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers });
    sim.dispatch(action);
    let steps = 0;
    sim.advanceUntil(untilDeadline((s) => (steps += 1) > MAX_STEPS || s.result.over || s.turn.step !== "declare-attackers"));
    return sim.state;
  });
}

/** Whether this turn still owes a combat phase after the one under way: an
 * additional combat after a main phase (`extraCombats`) or straight after
 * this one (`phasesAfterThisCombat` — Aurelia, the Warleader). */
export function combatsStillOwed(state: GameState): boolean {
  return state.extraCombats > 0 || (state.phasesAfterThisCombat ?? []).some((phase) => phase.kind === "combat");
}

/**
 * Play `state` on from where it stands until `me`'s next turn begins — the
 * rest of this turn and every opponent's — with `seatFor`'s controller at
 * each seat, and return the state there (or where `me` lost, or the game
 * ended). The swing back, simulated: `EvalBotController` seats the
 * opponents whose boards have it dead as attacking it with everything, and
 * itself as answering with what it holds (`survivesSwing`).
 *
 * `through`, when given, are the only players whose turns matter to the
 * caller (the ones it seats as attacking): the simulation stops as the turn
 * after the last of theirs begins, rather than playing the turns of players
 * who only pass on to ours.
 */
export function simulateSwingBack(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  seatFor: (player: PlayerId) => PlayerController,
  through?: ReadonlySet<PlayerId>,
): GameState | null {
  const seed: GameState = withoutLog(state);
  const controllers: Record<PlayerId, PlayerController> = {};
  for (const player of state.turnOrder) controllers[player] = seatFor(player);
  const startingTurn = state.turn.number;
  const ceiling = MAX_STEPS * (state.turnOrder.length + 1);
  // Whose turns are still to come among `through`, and the turn under way:
  // a player's turn is over when the turn number moves on from it.
  const pending = through === undefined ? null : new Set(through);
  let turn = state.turn.number;
  let active = state.turnOrder[state.turn.activePlayerIndex];
  const played = (s: GameState): boolean => {
    if (pending === null || s.turn.number === turn) return false;
    if (active !== undefined) pending.delete(active);
    turn = s.turn.number;
    active = s.turnOrder[s.turn.activePlayerIndex];
    return pending.size === 0;
  };
  return rollout(() => {
    const sim = Game.fromSnapshot(seed, { registry, controllers });
    let steps = 0;
    sim.advanceUntil(untilDeadline((s) => {
      steps += 1;
      return (
        steps > ceiling ||
        s.result.over ||
        s.players[me]?.hasLost === true ||
        (s.turn.number !== startingTurn && s.turnOrder[s.turn.activePlayerIndex] === me) ||
        played(s)
      );
    }));
    return sim.state;
  });
}

/** Holds back from attacking; otherwise v1's answers, like its parent. */
export class DefendingRolloutController extends CombatRolloutController {
  declareAttackers(): readonly [] {
    return [];
  }
}

/**
 * Plain v1, playing its whole turn — the stand-in of a `"playing"` rollout.
 *
 * It exists as a named class rather than using `HeuristicBotController`
 * directly so the policy table reads uniformly, and so there is one place to
 * hang the warning: this is the only stand-in that *acts*, and therefore the
 * only one whose own mistakes end up inside the measurement. Three turns of v1
 * making mediocre decisions can drown the thing being measured, which is
 * exactly what killed v2's sibling-pair labels. Averaging over sampled worlds
 * is the mitigation; if it isn't enough, a better rollout policy is the fix,
 * not more samples.
 */
export class PlayingRolloutController extends HeuristicBotController {
  protected override readonly looksPastChoices: boolean = false;
}

/** {@link PlayingRolloutController} with more mana than it could spend: an
 * ability it would use is used until the mana runs out. */
export class SpendingRolloutController extends PlayingRolloutController {
  protected override readonly activationsATurn: number = 30;
}

/** The spell or the ability a move or an offer is of, by the object. */
function moveOf(move: Action | LegalAction): string {
  const { card, source, abilityIndex } = move as { card?: ObjectId; source?: ObjectId; abilityIndex?: number };
  return `${card ?? source ?? ""}#${abilityIndex ?? "cast"}`;
}

/** The life at or below which {@link LightActingController} looks at what a
 * play leaves of it. */
const LIFE_WATCHED = 10;

/** The library size from which {@link EndlessManaController} looks at what a
 * move leaves of it, and the fewest cards it stops at. */
const LIBRARY_WATCHED = 40;
const LIBRARY_LEFT = 25;

/** {@link SpendingRolloutController} with the mana of a loop, which there is
 * always more of (`ComboLine.mana`): a point of damage at a time for a whole
 * table's life. */
export class EndlessManaController extends PlayingRolloutController {
  protected override readonly activationsATurn: number = 150;

  private readonly cards: CardRegistry;
  /** What isn't to be asked for again: what would take the last cards of our
   * library, and what {@link leave} says. */
  private readonly left = new Set<string>();

  constructor(player: PlayerId, registry: CardRegistry) {
    super(player, registry);
    this.cards = registry;
  }

  /** Digging stops short of the end of our library: Thrasios, Triton Hero
   * drew forty-eight cards and the game was lost on the next. */
  protected override propose(view: ControllerView): Action {
    const { state } = view;
    const library = (s: GameState): number => s.zones.perPlayer[this.playerId]?.library.length ?? 0;
    const load = state.awaiting === null ? this.toLoad(view) : null;
    if (load !== null) return load;
    for (;;) {
      const asked = this.left.size === 0 ? view : { ...view, legalActions: () => view.legalActions().filter((offer) => !this.left.has(moveOf(offer))) };
      const action = super.propose(asked);
      if (state.awaiting !== null || action.type === "pass-priority") return action;
      // An X, which takes all the mana there is, whatever the library.
      if (library(state) > LIBRARY_WATCHED && (action as { readonly xValue?: number }).xValue === undefined) return action;
      const after = simulateAction(state, this.cards, action, "stack");
      if (after === null) return action;
      // To the last of it for the card that wins, and else not so far that
      // what we have out draws the rest.
      const least = killerAmong(state, this.cards, state.zones.perPlayer[this.playerId]?.library ?? []) === undefined ? LIBRARY_LEFT : 1;
      if (after.players[this.playerId]?.hasLost !== true && (library(after) >= library(state) || library(after) >= least)) return action;
      this.leave(action);
    }
  }

  /**
   * What we have out that is loaded for mana and fired a counter at a time
   * (`loadedWith`: Walking Ballista), short of one for each life the others
   * have: loaded. v1 fires what is there, the last with it: the Ballista was
   * gone, and so the mana worth nothing (2026-12-31).
   */
  private toLoad(view: ControllerView): Action | null {
    const { state } = view;
    const me = this.playerId;
    const life = state.turnOrder.reduce((sum, p) => (p === me || state.players[p]?.hasLost === true ? sum : sum + Math.max(0, state.players[p]?.life ?? 0)), 0);
    for (const offer of view.legalActions()) {
      if (offer.kind !== "activate-ability" || this.left.has(moveOf(offer)) || !this.cards.has(offer.cardName)) continue;
      const counter = loadedWith(this.cards.get(offer.cardName), offer.abilityIndex);
      if (counter !== null && (state.objects[offer.source]?.counters[counter] ?? 0) < life) return candidateActions(offer, me)[0] ?? null;
    }
    return null;
  }

  /** `action`'s spell or ability is not to be had. */
  leave(action: Action): void {
    this.left.add(moveOf(action));
  }

  /** What it would do in `view`, with nothing counted as done. */
  next(view: ControllerView): Action {
    return this.propose(view);
  }

  /** `action` is played on `turn`. */
  did(turn: number, action: Action): void {
    if (action.type === "activate-ability") this.noteActivation(turn, action.source, action.abilityIndex);
  }
}

/**
 * {@link PlayingRolloutController} without the thinking that the rest of our
 * turn, played out to price a card found (`rankFinds`), doesn't turn on:
 *
 * - **Nothing is cast over a stack but in answer to an opponent's spell.** It
 *   waits for the stack to resolve and is cast then. v1 reads every action
 *   there is each time a trigger is about to resolve, and passes nine times
 *   in ten: on a board of landfall payoffs that was 39 s of a turn's 160
 *   (2026-12-15).
 * - **A land is picked without a look at what it casts** (`looksPastLands`):
 *   by the mana, the tapped entry and the colours the hand wants. The look is
 *   several copies of the game for every land on offer, 240 ms a pick there,
 *   41 s of the 160; the land we really play is the search's, not this one.
 *
 * And one look more: **with little life left, nothing is played that loses us
 * the game by itself** (`propose`). It is the whole bot of the games that
 * measure cards and commanders, where v2's search isn't there to see it.
 */
export class LightActingController extends PlayingRolloutController {
  protected override readonly looksPastLands: boolean = false;

  private readonly cards: CardRegistry;

  constructor(player: PlayerId, registry: CardRegistry) {
    super(player, registry);
    this.cards = registry;
  }

  /**
   * What v1 would do, but for what kills us as it resolves or at our next
   * upkeep: Reanimate for an eight-drop at 6 life, the last life paid under
   * K'rrik, Son of Yawgmoth for Peer into the Abyss, a Kambal's 2 for one
   * more artifact, The One Ring tapped for the counter it dies of. In 8,000
   * games of the most played commanders' decks one seat in 65 died with a
   * card of its own the last to touch its life (2026-12-31).
   */
  protected override propose(view: ControllerView): Action {
    const { state } = view;
    const me = this.playerId;
    if (state.awaiting !== null || (state.players[me]?.life ?? 0) > LIFE_WATCHED) return super.propose(view);
    const refused = new Set<string>();
    for (;;) {
      const asked = refused.size === 0 ? view : { ...view, legalActions: () => view.legalActions().filter((offer) => !refused.has(moveOf(offer))) };
      const action = super.propose(asked);
      if (action.type !== "cast-spell" && action.type !== "activate-ability") return action;
      if (!this.losesUsTheGame(state, action)) return action;
      refused.add(moveOf(action));
    }
  }

  private losesUsTheGame(state: GameState, action: Action): boolean {
    const me = this.playerId;
    const after = simulateAction(state, this.cards, action, "stack");
    if (after === null) return false;
    if (after.result.over) return after.result.winner !== me;
    return after.players[me]?.hasLost === true || (losesByNextUpkeep(after, this.cards, me) && !losesByNextUpkeep(state, this.cards, me));
  }

  act(view: ControllerView): Action {
    const { state } = view;
    if (state.awaiting === null) {
      const top = state.zones.shared.stack.at(-1);
      const object = top === undefined ? undefined : state.objects[top];
      if (object !== undefined && (object.kind !== "card" || object.controller === this.playerId)) {
        return { type: "pass-priority", player: this.playerId };
      }
    }
    return super.act(view);
  }
}

/**
 * Play `action` against a copy of `state` and run `depth.turns` player turns of
 * `policy` past it, returning the resulting state — the rollout `bot:audit`
 * prices a card with (and the one the retired v3 planned over).
 *
 * The caller is expected to hand in an already-determinized `state` (see
 * `determinize.ts`) and to reuse the same sampled worlds across every candidate
 * at one decision.
 */
export function simulateTurns(
  state: GameState,
  registry: CardRegistry,
  action: Action,
  depth: Depth,
  policy: RolloutPolicy = "playing",
  self?: PlayerController,
): GameState | null {
  const seed: GameState = withoutLog(state);
  const until = state.turn.number + Math.max(1, depth.turns);
  return rollout(() => {
    const sim = Game.fromSnapshot(seed, {
      registry,
      controllers: rolloutControllers(state, registry, action.player, policy, self),
    });
    sim.dispatch(action);
    let steps = 0;
    sim.advanceUntil(untilDeadline((s) => {
      steps += 1;
      // A deeper rollout runs many more ticks than a one-turn one, so the step
      // ceiling scales with the depth rather than staying at `MAX_STEPS` and
      // silently truncating every rollout at the same place.
      return steps > MAX_STEPS * depth.turns || s.turn.number >= until;
    }));
    return sim.state;
  });
}

function rolloutControllers(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  policy: RolloutPolicy,
  self: PlayerController | undefined,
): Record<PlayerId, PlayerController> | undefined {
  // `fromSnapshot` fills any seat left out with an AutomaticController.
  if (policy === "passive") return self === undefined ? undefined : { [me]: self };
  const controllers: Record<PlayerId, PlayerController> = {};
  for (const player of state.turnOrder) {
    controllers[player] =
      policy === "playing" || (policy === "acting" && player === me)
        ? new PlayingRolloutController(player, registry)
        : policy === "acting-lightly" && player === me
        ? new LightActingController(player, registry)
        : policy === "defensive" && player === me
          ? new DefendingRolloutController(player, registry)
          : new CombatRolloutController(player, registry);
  }
  if (self !== undefined) controllers[me] = self;
  return controllers;
}
