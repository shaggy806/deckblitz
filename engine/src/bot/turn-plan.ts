/**
 * Planning our own turn: which moves, in which order, across both main phases
 * — and, for a close call, our next turn after it.
 *
 * v2 scores one move at a time, each rolled out with our seat passing, so a
 * line whose worth only shows several moves in — Dark Ritual, Dark Ritual,
 * Grave Titan; Act of Treason, the attack, then the sacrifice — scores its
 * first move as mana spent for nothing.
 * This looks as far as `depth`, by a beam search over our own moves, each
 * played until it has resolved and we have priority again
 * (`simulateSettled`), and a step through combat to our second main phase
 * (our attack as v1 makes it); every partial line is scored by passing out
 * the turn from there, as v2 scores a single move.
 *
 * **The opponents barely figure.** Within our turn they pass and block as v1
 * does; through their own turns, when the plan looks at our next one, they
 * pass and never attack. That keeps a line's worth about our own sequencing,
 * which is what this is for, and keeps it cheap: the retired deep horizons
 * spent their time playing the opponents' turns out.
 *
 * **It runs only where it could change the answer.** The caller asks it only
 * when some first move, once resolved, leaves another move to make (a
 * chain); a lone spell's best order is itself. A plan once made is replayed
 * window by window (`EvalBotController`'s `turnPlan`) while the board is the
 * one it was planned on, rather than searched again.
 *
 * It never plans with a card that was in our library
 * when it began: the rollout knows what a draw finds, and we don't. Two
 * exceptions: the top card where the seat can see it (`unknownCards`), known
 * as a card in hand is where it is playable from there, and a card one of the
 * line's own moves searched the library for (`FindingSeat`): what is in its
 * deck a player knows, and which of it a tutor finds is theirs to say. So a
 * line can be Demonic Tutor, the land it finds, and the spell that land casts.
 */

import { meanOf } from "./uncertain.js";
import type { Action } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import type { ControllerView, PlayerController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { ownLibraryTopSeen } from "../view.js";
import { poolSize } from "../mana.js";
import type { ManaUnit } from "../mana.js";
import { openManaSources } from "./features.js";
import { knownEnds } from "./seat-memory.js";
import {
  CombatRolloutController,
  DefendingRolloutController,
  EndlessManaController,
  SpendingRolloutController,
  rollout,
  rolloutAborted,
  simulateAction,
  simulateSettled,
  untilDeadline,
  withoutLog,
} from "./simulate.js";

/** A step of a plan: a move, or passing on to our second main phase through
 * combat. */
export type PlanStep = Action | "combat";

export interface PlannedLine {
  readonly steps: readonly PlanStep[];
  /** The board each step is played on (`boardKey`), in order: what a replay
   * checks before playing it. */
  readonly boards: readonly string[];
  /** The state each step is played on, in order: what a check of one step
   * (the crackback guard) reads. */
  readonly before: readonly GameState[];
  /** The line, then the turn passed out, scored. */
  readonly value: number;
  /** Where passing out the turn after it ended — the start of the next
   * player's turn — for a look at our next turn. */
  readonly end: GameState;
  /** The board its last step left, before the turn was passed out. */
  readonly last?: GameState;
}

export interface TurnPlanHooks {
  /** The moves the search would consider on `view`'s board: our priority, a
   * main phase, nothing on the stack. */
  moves(view: ControllerView): readonly Action[];
  /** A state, scored for us; `line`, when the state is where a line of
   * moves ended, is those moves and the board each was made from, so an
   * interaction among them is scored as one (`interaction.ts`). */
  value(state: GameState, line?: { readonly steps: readonly PlanStep[]; readonly before: readonly GameState[] }): number;
  /** Whether a creature of ours could attack this turn on `state`'s board:
   * without one, passing through combat changes nothing a move after it is
   * worth, and the step isn't tried. */
  mayAttack(state: GameState): boolean;
  /** For a move whose outcome is the order of our own library (a reveal
   * from it), `state` dealt again that many more ways: the move is resolved
   * on each and the line goes on from the one nearest the mean
   * (`EvalBotController.overDeals`' reading, here). `null` for any other
   * move. */
  redeals?(state: GameState, move: Action): readonly GameState[] | null;
  /** Whether `move` is worth nothing but what it opens: an untap of a tapped
   * permanent of ours with a {T} ability, or haste for one that has just come
   * (`EvalBotController.opensTapAbility`). */
  opens?(state: GameState, move: Action): boolean;
  /** Who makes our attack where it makes mana whatever is blocked
   * (`attackMakesMana`), `null` for any other board: a line that begins with
   * that attack is gone on from whatever it scores with nothing cast after it,
   * and the attack is the bot's own, v1's going at whom it would. */
  attackThatPays?(state: GameState): PlayerController | null;
  /** The land to lay on `view`'s board, a drop left and one in hand that isn't
   * `unknown`; `null` for none. Lands are laid before a turn's search, so no
   * line has them among its moves, and an answer priced by the turn it leaves
   * (`restOfTurnValue`) was a mana short: Aesi's seat, two land drops a turn,
   * kept 2 life over the sixth mana for its commander with the sixth land in
   * its hand (a game read by eye, 2026-12-22). */
  land?(view: ControllerView, unknown: ReadonlySet<ObjectId>): Action | null;
}

export interface TurnPlanLimits {
  /** Most moves in a line, a step through combat included. */
  readonly depth: number;
  /** Lines kept at each depth. */
  readonly beam: number;
  /** Most simulations — a move resolved, a step through combat, a turn
   * passed out — the whole plan may spend. */
  readonly simulations: number;
  /**
   * The clock of the decision the plan serves (`EvalBotOptions.timeBudgetMs`):
   * the plan stops with what it has scored so far once `out` says no other
   * simulation fits, and runs each one through `timed`, which charges it to
   * the decision's own tally (`EvalBotController.lastDecision`) and its
   * prediction. Absent, there's no clock, and a plan replays identically.
   */
  readonly clock?: PlanClock;
}

export interface PlanClock {
  out(): boolean;
  timed<T>(simulate: () => T): T;
}

/** The board a step is played on, as much of it as decides what the step
 * does: whose permanents and cards are where, life totals, our floating
 * mana. A replay that finds another board plans again. `withCards` false
 * leaves our hand and graveyard and exile out, for a line that goes on
 * whatever it draws or mills.
 *
 * Our graveyard, for what a line's own mill turns up: a plan is made over
 * cards dealt for it, and in one the mills put three creature cards there and
 * Mausoleum Secrets found a card; at the table they put none, and the step was
 * played all the same and found nothing (the user's Liliana game, 352VY-1
 * turn 21, 2026-12-15).
 *
 * Exile, for what we exile to play this turn (Jeska's Will, Light Up the
 * Stage): Lidless Gaze was cast for the four cards the plan dealt it, and with
 * four others there the plan went on to Monstrosity of the Lake, 87 points
 * under Dihada, Binder of Wills (`bot:own-scores`, 2026-12-30). */
export function boardKey(state: GameState, me: PlayerId, withCards = true): string {
  const battlefield = [...state.zones.shared.battlefield].sort().join(",");
  const mine = state.zones.perPlayer[me];
  const hand = withCards ? [mine?.hand ?? [], mine?.graveyard ?? [], state.zones.shared.exile].map((zone) => [...zone].sort().join(",")).join("/") : "";
  const life = state.turnOrder.map((p) => state.players[p]?.life ?? 0).join(",");
  const pool = poolSize(state.players[me]?.manaPool ?? []);
  return `${state.turn.number}|${state.turn.step}|${battlefield}|${hand}|${life}|${pool}`;
}

/**
 * The cards no planned line may use: our library as planning begins, since
 * the simulation knows its order and we don't — but for its top card when
 * the seat can see it (Future Sight, Oracle of Mul Daya, Glarb:
 * `ownLibraryTopSeen`). That one the seat knows, and a plan that left it out
 * priced a payment by a turn with no use for the mana while a spell it
 * could cast sat in plain sight (the gate's "pays a shock land's life to
 * cast the spell it sees on top of its library"; several of the bots' decks
 * carry such a permanent). The card under it stays unknown: the plan turns
 * it up, the seat hasn't yet. So do the cards the seat knows lie on top
 * because it put them there (`placed`, `SeatMemory.placed` for its own
 * library: a scry kept, a Brainstorm's two, a tutor's find): the run it can
 * name from the top (`knownEnds`) is its to plan with.
 */
export function unknownCards(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  placed?: ReadonlySet<ObjectId>,
): Set<ObjectId> {
  const library = state.zones.perPlayer[me]?.library ?? [];
  const unknown = new Set(library);
  const known = knownEnds(library, placed, ownLibraryTopSeen(state, registry, me)).top;
  for (let at = 0; at < known; at += 1) unknown.delete(library[at]);
  return unknown;
}

/** The ids of the cards a move uses, for the library check. */
const usedCard = (action: Action): ObjectId | undefined =>
  action.type === "cast-spell" || action.type === "play-land"
    ? action.card
    : action.type === "activate-ability"
      ? action.source
      : undefined;

/** Who makes our own attack in a plan's rollouts while a decision runs
 * (`withOurAttackSeat`): `null`, v1's. */
let ourAttackSeat: (() => PlayerController) | null = null;

/** Run `body` with `seat` making our own attack in every plan rollout it
 * runs (`EvalBotOptions.rolloutAttacks`); the one before is restored after. */
export function withOurAttackSeat<T>(seat: (() => PlayerController) | null, body: () => T): T {
  const before = ourAttackSeat;
  ourAttackSeat = seat;
  try {
    return body();
  } finally {
    ourAttackSeat = before;
  }
}

/** Our seat as a planned move resolves: v1's answers, with the cards it found
 * by searching our whole library written down. A look at the top few isn't
 * one: which cards those are is the deal's. */
class FindingSeat extends CombatRolloutController {
  readonly found: ObjectId[] = [];

  override act(view: ControllerView): Action {
    const action = super.act(view);
    const asked = view.state.awaiting;
    if (action.type === "choose-from-zone" && asked?.kind === "choose-from-zone" && asked.player === this.playerId) {
      const library = view.state.zones.perPlayer[this.playerId]?.library ?? [];
      if (library.length > 0 && asked.ids.length >= library.length) {
        for (const id of action.chosen) if (view.state.objects[id]?.zone === "library") this.found.push(id);
      }
    }
    return action;
  }
}

/** Every seat passing at priority and fighting combat as v1 — but for our
 * own, where `withOurAttackSeat` names one. */
function combatSeats(state: GameState, registry: CardRegistry, me?: PlayerId): Record<PlayerId, PlayerController> {
  const seats: Record<PlayerId, PlayerController> = {};
  for (const player of state.turnOrder) {
    seats[player] = player === me && ourAttackSeat !== null ? ourAttackSeat() : new CombatRolloutController(player, registry);
  }
  return seats;
}

const CEILING = 2_000;

/** The most steps of a turn spending a loop's mana that are played out to
 * judge it, and the fewest, whatever the clock says. */
const ENDLESS_CEILING = 500;
const ENDLESS_LEAST = 60;
/** The most times its mana floats again: an X spell takes all there is. */
const ENDLESS_REFILLS = 8;

/** From our first main phase, pass on through combat — our attack as v1's, or
 * as `seat` makes it — to our second, with priority back and nothing on the
 * stack; `null` if the turn ends first. */
function throughCombat(state: GameState, registry: CardRegistry, me: PlayerId, seat: PlayerController | null = null): Game | null {
  return rollout(() => {
    const seats = combatSeats(state, registry, me);
    if (seat !== null) seats[me] = seat;
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers: seats });
    const turn = state.turn.number;
    sim.dispatch({ type: "pass-priority", player: me });
    let steps = 0;
    sim.advanceUntil(
      untilDeadline(
        (s) =>
          (steps += 1) > CEILING ||
          s.turn.number !== turn ||
          (s.turn.step === "postcombat-main" &&
            s.priority.holder === me &&
            s.awaiting === null &&
            s.zones.shared.stack.length === 0),
      ),
    );
    return sim.state.turn.number === turn && sim.state.turn.step === "postcombat-main" && !sim.state.result.over
      ? sim
      : null;
  });
}

/** Pass the rest of the turn out — our attack as v1's, if it's still to come
 * — to the start of the next player's turn. (What the opponents' turns then
 * do to that board is the caller's to add, in `TurnPlanHooks.value`:
 * `EvalBotOptions.rolloutSwingBack`.) */
export function passOut(state: GameState, registry: CardRegistry, me: PlayerId): GameState | null {
  return rollout(() => {
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers: combatSeats(state, registry, me) });
    const turn = state.turn.number;
    sim.dispatch({ type: "pass-priority", player: me });
    let steps = 0;
    sim.advanceUntil(untilDeadline((s) => (steps += 1) > CEILING || s.turn.number !== turn));
    return sim.state;
  });
}

/** {@link passOut}, our seat spending what it has instead of passing: v1's
 * casts and activations, an ability as often as there is mana for it, and
 * then its attack. */
export function spendOut(state: GameState, registry: CardRegistry, me: PlayerId): GameState | null {
  return rollout(() => {
    const seats = { ...combatSeats(state, registry, me), [me]: new SpendingRolloutController(me, registry) };
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers: seats });
    const turn = state.turn.number;
    let steps = 0;
    sim.advanceUntil(untilDeadline((s) => (steps += 1) > CEILING || s.turn.number !== turn));
    return sim.state;
  });
}

/** {@link spendOut} with the mana of a loop, which there is always more of:
 * `plenty` of it floats, and does again whenever half of that is spent. What
 * it is worth to us is read off the board it has bought once `expired` or
 * {@link ENDLESS_CEILING} steps on, the turn over or not. A whole deck cast
 * in one turn was nine seconds' playing out (Isochron Scepter and Dramatic
 * Reversal, 2026-12-31), and what it is worth is plain long before. */
export function spendEndless(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  plenty: readonly ManaUnit[],
  expired?: () => boolean,
): GameState | null {
  return rollout(() => {
    const seats = { ...combatSeats(state, registry, me), [me]: new EndlessManaController(me, registry) };
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers: seats });
    const turn = state.turn.number;
    const low = (s: GameState): boolean =>
      s.priority.holder === me &&
      s.awaiting === null &&
      s.zones.shared.stack.length === 0 &&
      s.turn.step.endsWith("main") &&
      poolSize(s.players[me].manaPool) < poolSize(plenty) / 2;
    let steps = 0;
    for (let times = 0; times < ENDLESS_REFILLS; times += 1) {
      sim.state.players[me].manaPool = [...sim.state.players[me].manaPool, ...plenty];
      let spent = false;
      sim.advanceUntil(
        untilDeadline((s) => {
          if ((steps += 1) > ENDLESS_CEILING || s.turn.number !== turn || (steps > ENDLESS_LEAST && expired?.() === true)) return true;
          return (spent = low(s));
        }),
      );
      if (!spent) break;
    }
    return sim.state;
  });
}

/**
 * From where a turn of ours was passed out, on through the opponents' turns
 * — each passing, attacking no one — to our next first main phase, with
 * priority and nothing on the stack. `null` if the game ends or we never get
 * there.
 */
function toOurNextTurn(state: GameState, registry: CardRegistry, me: PlayerId): Game | null {
  return rollout(() => {
    const seats: Record<PlayerId, PlayerController> = {};
    for (const player of state.turnOrder) {
      seats[player] =
        player === me ? new CombatRolloutController(player, registry) : new DefendingRolloutController(player, registry);
    }
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers: seats });
    let steps = 0;
    const ours = (s: GameState): boolean =>
      s.turnOrder[s.turn.activePlayerIndex] === me &&
      s.turn.step === "precombat-main" &&
      s.priority.holder === me &&
      s.awaiting === null &&
      s.zones.shared.stack.length === 0;
    sim.advanceUntil(untilDeadline((s) => (steps += 1) > CEILING * state.turnOrder.length || ours(s)));
    return ours(sim.state) && !sim.state.result.over ? sim : null;
  });
}

interface Node {
  readonly game: Game;
  /** The moves on this node's board, once asked. */
  moves?: readonly Action[];
  readonly steps: readonly PlanStep[];
  readonly boards: readonly string[];
  readonly before: readonly GameState[];
  readonly combatDone: boolean;
  /** Library cards the line's own searches found (`FindingSeat`). */
  readonly found: ReadonlySet<ObjectId>;
  /** What the deals its moves came out on are short of the mean by. */
  readonly luck: number;
  /** Its moves are only those the last one opened (`openedBy`), so it isn't
   * taken through combat: that line starts from the node it was made from. */
  readonly only?: true;
}

const NOTHING: ReadonlySet<ObjectId> = new Set();

/** The most moves a plan resolves a second time paid the other way
 * (`planTurn`'s `spared`). */
const SPARED_TRIES = 4;

/** The most lands laid ahead of an answer's plan (`restOfTurnValue`). */
const MOST_DROPS = 3;

/** The most moves a level that are gone on from for what they open, outside
 * the beam (`TurnPlanHooks.opens`). */
const OPENERS = 2;

/** A first move the caller has already rolled out to the end of the turn
 * with our seat passing: where it ended, and that state's value. */
export interface ScoredFirst {
  readonly end: GameState;
  readonly value: number;
}

/**
 * The best lines for our turn from `state` (our priority, a main phase,
 * nothing on the stack), best first; `firsts` are the moves to start from,
 * as the caller listed them. Every line is at least one step long, so the
 * caller's own answer — a single move, or passing — is weighed beside them
 * by its own score.
 *
 * **A cut keeps what it paid for** (the bot audit's S4, 2026-11-10). Past
 * the first moves, a move is passed out and scored as soon as it has
 * resolved, the best line's moves before the next best's, so a plan the
 * simulations or the clock stop has every line it resolved; a level used to
 * resolve every move of every kept line before scoring any, and a cut level
 * scored none. And a kept line is one that can go on: a line with no step
 * left takes no place among the `beam`.
 *
 * **First moves the caller scored cost nothing** (`scored`): the one-move
 * search's rollout of a move, our seat passing to the end of the turn, is
 * the move resolved and then passed out, so its end is the one-step line's.
 * When every first move has one, they're resolved best first and only until
 * `beam` of them can go on; otherwise all of them, as before, since their
 * order isn't known until each is passed out.
 */
export function planTurn(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  firsts: readonly Action[],
  hooks: TurnPlanHooks,
  limits: TurnPlanLimits,
  /** Cards no line may use: what was in our library when planning began,
   * unseen (`unknownCards`). */
  unknown: ReadonlySet<ObjectId> = unknownCards(state, registry, me),
  /** Score nothing unless some first move, once resolved, leaves another
   * to make: then every line is one move the caller already weighed, and
   * finding that out costs only the moves resolved. Finished games are
   * still returned. */
  onlyIfChained = false,
  scored?: ReadonlyMap<Action, ScoredFirst>,
  /**
   * The caller's own answer, when it wasn't chosen by a line's measure (the
   * `"acting"` rollout): the first move whose line is kept among the `beam`
   * whatever passing out after it scored, so the lines it begins are weighed
   * beside the rest. Opt before Shiko's copied Bolt is worth nothing passed
   * out, and without this no line began with it.
   */
  lead?: Action,
  /** First moves kept the same way for what they pay for or find, which
   * passing out after them never shows: a rock that makes more mana than it
   * costs, a tutor. */
  enabling: readonly Action[] = [],
  /**
   * First moves the caller has no score for and that are never a line alone
   * (`EvalBotController`'s kill-or-nothing casts): each is resolved after the
   * scored ones, takes no place among the `beam`, and goes on to the next
   * level whatever it scored. Kept apart from `firsts` so those stay "all
   * scored": mixed in, every first move was resolved and passed out again,
   * and the count ran out before the best one's line (Archfiend of Despair
   * passed over for Serra's Emissary, the judge of 2026-12-20).
   */
  extras: readonly Action[] = [],
): PlannedLine[] {
  let left = limits.simulations;
  const clock = limits.clock;
  /** A line that wins the game: no other comes to more, so it ends the plan. */
  let won = false;
  const out = (): boolean => won || left <= 0 || (clock?.out() ?? false);
  // One simulation, counted against the plan's own ceiling and the clock's.
  const spend = <T>(simulate: () => T): T => {
    left -= 1;
    return clock === undefined ? simulate() : clock.timed(simulate);
  };
  const lines: PlannedLine[] = [];
  const keepLine = (line: PlannedLine): void => {
    lines.push(line);
    if (line.end.result.over && line.end.result.winner === me) won = true;
  };
  const done = (): PlannedLine[] => lines.sort((a, b) => b.value - a.value);
  const scoreLine = (node: Node): PlannedLine | null => {
    if (out()) return null;
    const end = spend(() => passOut(node.game.state, registry, me));
    if (end === null) return null;
    const line = { steps: node.steps, boards: node.boards, before: node.before, value: hooks.value(end, node) + node.luck, end, last: node.game.state };
    keepLine(line);
    return line;
  };
  const usable = (action: Action, found: ReadonlySet<ObjectId> = NOTHING): boolean => {
    const id = usedCard(action);
    return id === undefined || !unknown.has(id) || found.has(id);
  };
  const movesOf = (node: Node): readonly Action[] =>
    (node.moves ??= hooks.moves(node.game.controllerView(me)).filter((move) => usable(move, node.found)));
  /** `node` with `step` after it, on the board `game`. */
  const after = (
    node: Node,
    step: PlanStep,
    board: string,
    game: Game,
    combatDone = node.combatDone,
    found: readonly ObjectId[] = [],
    luck = 0,
  ): Node => ({
    luck: node.luck + luck,
    game,
    steps: [...node.steps, step],
    boards: [...node.boards, board],
    before: [...node.before, node.game.state],
    combatDone,
    found: found.length === 0 ? node.found : new Set([...node.found, ...found]),
  });
  /**
   * `move` resolved on `node`'s board: the line so far, or `null` when it
   * never comes back to us. A move that ends the game is a finished line,
   * scored as it ended — a win, never expanded or passed out.
   * `simulateSettled` answers `null` for it, priority never coming back, so
   * a `null` is asked once more how the move resolves.
   */
  const settle = (node: Node, move: Action, board: string, redeal = true): Node | null => {
    let seat = new FindingSeat(me, registry);
    const resolve = (from: GameState) =>
      spend(() => {
        seat = new FindingSeat(me, registry);
        const s = simulateSettled(from, registry, me, move, seat);
        return [s, s === null ? simulateAction(from, registry, move, "stack", "combat") : s.state] as const;
      });
    let [settled, ended] = resolve(node.game.state);
    const found = seat.found;
    let luck = 0;
    // Left to chance: resolved on each deal, and the one whose line passed out
    // comes nearest the mean goes on, with what it is short of it by.
    const deals =
      !redeal || settled === null || ended?.result.over === true ? null : (hooks.redeals?.(node.game.state, move) ?? null);
    if (settled !== null && deals !== null && deals.length > 0) {
      const tried: { readonly game: Game; readonly value: number }[] = [];
      for (const game of [settled, ...deals.map((deal) => (out() ? null : resolve(deal)[0]))]) {
        if (game === null || game.state.result.over || out()) continue;
        const end = spend(() => passOut(game.state, registry, me));
        if (end !== null) tried.push({ game, value: hooks.value(end) });
      }
      if (tried.length > 0) {
        const read = meanOf(tried.map((t) => t.value));
        luck = read.luck;
        settled = tried[read.nearest]!.game;
        ended = settled.state;
      }
    }
    if (ended?.result.over === true) {
      const line = after(node, move, board, node.game);
      keepLine({ steps: line.steps, boards: line.boards, before: line.before, value: hooks.value(ended, line), end: ended });
      return null;
    }
    return settled === null ? null : after(node, move, board, settled, node.combatDone, found, luck);
  };
  /**
   * Through combat, when something is still to do in the second main phase
   * and a creature of ours could attack first: a line that only passes is
   * the caller's own "pass", and with nothing to attack with, a move after
   * combat is the same move before it.
   */
  const combat = (node: Node, board: string, seat: PlayerController | null = null): Node | null => {
    if (node.combatDone || out() || !hooks.mayAttack(node.game.state)) return null;
    const fought = spend(() => throughCombat(node.game.state, registry, me, seat));
    if (fought === null) return null;
    const child = after(node, "combat", board, fought, true);
    return movesOf(child).length > 0 ? child : null;
  };
  /**
   * `move` paid the other way: with what's untapped, the mana we have
   * floating left where it is (`sparePool` on the action), for a move after
   * it that the usual payment can't then pay. The payer spends floating mana
   * first, which is nearly always right, and it is blind to what comes next:
   * with Karolina Dean's {W}{U}{B}{R}{G} floating, a commander was paid with
   * it, and the lands left had one source of black and green between them
   * for its {U}{B}{R}{G} power-up (kept game ZYHGD turn 23, 2026-12-19).
   * `null` unless that payment works and opens a move `paid`, the usual
   * payment's node, doesn't have. The node's moves are those alone, and it
   * is never passed out as a line of its own: it is weighed only by the
   * lines they begin, so the other payment is never made for nothing.
   *
   * Tried last and seldom: after a level's own moves are scored, at most
   * `SPARED_TRIES` times a plan, and on the turn's deal alone. Tried as each
   * move resolved, it spent the simulations the ordinary lines were owed: a
   * seat with a Sol Ring's spare {C} floating lost the line that powered Nick
   * Fury up and then equipped him, and equipped him alone (the judge,
   * 2026-12-20, 37 points worse).
   */
  let sparedTries = SPARED_TRIES;
  const mightSpare = (node: Node, move: Action): move is Extract<Action, { type: "cast-spell" | "activate-ability" }> =>
    sparedTries > 0 &&
    (move.type === "cast-spell" || move.type === "activate-ability") &&
    move.sparePool !== true &&
    poolSize(node.game.state.players[me].manaPool) > 0;
  const spared = (node: Node, move: Action, board: string, paid: Node): Node | null => {
    if (out() || !mightSpare(node, move) || !node.game.sparesPool(move)) return null;
    sparedTries -= 1;
    const child = settle(node, { ...move, sparePool: true }, board, false);
    if (child === null) return null;
    const usual = new Set(movesOf(paid).map((m) => JSON.stringify(m)));
    const opened = movesOf(child).filter((m) => !usual.has(JSON.stringify(m)));
    if (opened.length === 0) return null;
    child.moves = opened;
    return child;
  };
  /** Whether a line has a step left to try. */
  const goesOn = (node: Node): boolean =>
    movesOf(node).length > 0 || (!node.combatDone && hooks.mayAttack(node.game.state));
  /** The best `beam` of `children` that can go on, best first. */
  const keep = (children: { node: Node; value: number }[]): Node[] => {
    const kept: Node[] = [];
    for (const child of children.sort((a, b) => b.value - a.value)) {
      if (kept.length >= limits.beam) break;
      if (goesOn(child.node)) kept.push(child.node);
    }
    return kept;
  };

  if (limits.depth <= 0) return lines;
  const root: Node = {
    game: Game.fromSnapshot(state, { registry }),
    steps: [],
    boards: [],
    before: [],
    combatDone: state.turn.step !== "precombat-main",
    found: NOTHING,
    luck: 0,
  };
  const rootBoard = boardKey(state, me);

  // The first moves. One the caller scored is a line already; the rest are
  // lines once resolved and passed out.
  const starts = firsts.filter((move) => usable(move));
  const ahead = starts.filter((move) => enabling.includes(move));
  const given = (move: Action): ScoredFirst | undefined => scored?.get(move);
  const allGiven = starts.every((move) => given(move) !== undefined);
  for (const move of starts) {
    const first = given(move);
    if (first !== undefined) {
      lines.push({ steps: [move], boards: [rootBoard], before: [state], value: first.value, end: first.end });
    }
  }
  const byValue = allGiven
    ? [...starts].sort((a, b) => (given(b)?.value ?? 0) - (given(a)?.value ?? 0))
    : starts;
  const ordered = [...ahead, ...byValue.filter((move) => !ahead.includes(move))];
  const pending: Node[] = [];
  let open = 0;
  for (const move of ordered) {
    if (out() || (allGiven && open >= limits.beam)) break;
    // A game the caller's rollout ended is a finished line, already in.
    if (given(move)?.end.result.over === true) continue;
    const child = settle(root, move, rootBoard);
    if (child === null) continue;
    pending.push(child);
    if (allGiven && !ahead.includes(move) && goesOn(child)) open += 1;
  }
  const paying = root.combatDone ? null : (hooks.attackThatPays?.(state) ?? null);
  const fought = combat(root, rootBoard, paying);
  if (fought !== null) pending.push(fought);
  // A first move that could be paid the other way may chain where none does
  // as usually paid (`spared`, tried once the first moves are scored).
  const sparable = (n: Node): boolean => {
    const move = n.steps[0];
    return limits.depth > 1 && move !== undefined && move !== "combat" && mightSpare(root, move) && root.game.sparesPool(move);
  };
  if (onlyIfChained && !pending.some((n) => n.steps[0] === "combat" || movesOf(n).length > 0 || sparable(n))) {
    return done();
  }
  const children: { node: Node; value: number }[] = [];
  for (const child of pending) {
    const move = child.steps[0];
    const first = move === undefined || move === "combat" ? undefined : given(move);
    const value = first?.value ?? scoreLine(child)?.value;
    if (value !== undefined) children.push({ node: child, value });
  }
  // First moves paid the other way, for the move that opens (`spared`).
  const others: Node[] = [];
  for (const move of extras) {
    if (out() || limits.depth <= 1 || !usable(move)) continue;
    const child = settle(root, move, rootBoard);
    if (child !== null && goesOn(child)) others.push(child);
  }
  for (const child of pending) {
    const move = child.steps[0];
    if (limits.depth <= 1 || move === undefined || move === "combat") continue;
    const other = spared(root, move, rootBoard, child);
    if (other !== null) others.push(other);
  }
  /**
   * `child`, which `move` made of `node`, with only the moves `move` opened;
   * `null` for a move that is worth something by itself, or opened nothing.
   * The beam keeps the best few moves by what the turn comes to when nothing
   * follows them, and an untap then is one of a dozen ties: no line began
   * with Thousand-Year Elixir on Feldon of the Third Path, whose second
   * Duplicant was the turn (9VZLY-1 turn 32, 2026-12-22). Offered with the
   * casts the plan starts with whatever they score (`enablers`), the same
   * moves took the simulations the beam needed, and it came out worse.
   */
  const openedBy = (node: Node, move: Action, child: Node | null): Node | null => {
    if (child === null || hooks.opens?.(node.game.state, move) !== true) return null;
    const usual = new Set(movesOf(node).map((m) => JSON.stringify(m)));
    const opened = movesOf(child).filter((m) => !usual.has(JSON.stringify(m)));
    return opened.length === 0 ? null : { ...child, moves: opened, only: true };
  };
  let frontier = limits.depth > 1 ? keep(children) : [];
  const led = lead === undefined ? undefined : children.find((c) => c.node.steps[0] === lead)?.node;
  if (limits.depth > 1 && led !== undefined && !frontier.includes(led) && goesOn(led)) {
    frontier = [led, ...frontier.slice(0, Math.max(0, limits.beam - 1))];
  }
  if (limits.depth > 1) {
    for (const move of ahead) {
      const node = children.find((c) => c.node.steps[0] === move)?.node;
      if (node !== undefined && !frontier.includes(node) && goesOn(node)) frontier.push(node);
    }
    // And the attack that made mana, for what it pays for.
    if (
      paying !== null &&
      fought !== null &&
      !frontier.includes(fought) &&
      openManaSources(fought.game.state, registry, me) > openManaSources(state, registry, me) &&
      goesOn(fought)
    ) {
      frontier.push(fought);
    }
    // And a move paid the other way, whatever the beam: it is there only for
    // the move it opens.
    frontier.push(...others);
    // And first of all what a move is made for (`openedBy`).
    const openers: Node[] = [];
    for (const move of starts) {
      if (openers.length >= OPENERS || out()) break;
      if (hooks.opens?.(state, move) !== true) continue;
      const made = pending.find((n) => n.steps[0] === move) ?? settle(root, move, rootBoard);
      const child = openedBy(root, move, made);
      if (child !== null) openers.push(child);
    }
    frontier.unshift(...openers);
  }

  for (let depth = 1; depth < limits.depth && frontier.length > 0 && !out(); depth += 1) {
    const next: { node: Node; value: number }[] = [];
    const opening: Node[] = [];
    const openers: Node[] = [];
    const paidUsually: { readonly node: Node; readonly move: Action; readonly board: string; readonly child: Node }[] = [];
    const score = (child: Node | null): void => {
      const line = child === null ? null : scoreLine(child);
      if (child !== null && line !== null) next.push({ node: child, value: line.value });
    };
    for (const node of frontier) {
      const board = boardKey(node.game.state, me);
      for (const move of movesOf(node)) {
        if (out()) break;
        const child = settle(node, move, board);
        score(child);
        const opener = depth + 1 < limits.depth && openers.length < OPENERS ? openedBy(node, move, child) : null;
        if (opener !== null) openers.push(opener);
        if (child !== null && depth + 1 < limits.depth && mightSpare(node, move)) paidUsually.push({ node, move, board, child });
      }
      if (node.only !== true) score(combat(node, board));
    }
    for (const usual of paidUsually) {
      const other = spared(usual.node, usual.move, usual.board, usual.child);
      if (other !== null) opening.push(other);
    }
    frontier = depth + 1 < limits.depth ? [...openers, ...keep(next), ...opening] : [];
  }
  return done();
}

/**
 * `steps` played in order from `state` as `planTurn` plays a line — each move
 * resolved, `"combat"` passed through — then the turn passed out and scored:
 * the line those steps make. `null` when the engine refuses one of them
 * there, one never comes back to us, or the game ends on the way; a last step
 * that wins it is a finished line, as `planTurn` keeps one. For an order of a
 * line's moves `planTurn` never tried: its beam starts from the best few first
 * moves, and a payoff alone is seldom one of them
 * (`EvalBotController.planLines` moves it to the front).
 */
export function replayLine(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  steps: readonly PlanStep[],
  hooks: TurnPlanHooks,
): PlannedLine | null {
  let game = Game.fromSnapshot(state, { registry });
  const boards: string[] = [];
  const before: GameState[] = [];
  for (const step of steps) {
    boards.push(boardKey(game.state, me));
    before.push(game.state);
    const next =
      step === "combat"
        ? throughCombat(game.state, registry, me, hooks.attackThatPays?.(game.state) ?? null)
        : simulateSettled(game.state, registry, me, step);
    if (next === null || next.state.result.over) {
      if (step === "combat" || boards.length < steps.length) return null;
      const won = simulateAction(game.state, registry, step, "stack", "combat");
      if (won?.result.over !== true || won.result.winner !== me) return null;
      return { steps, boards, before, value: hooks.value(won, { steps, before }), end: won };
    }
    game = next;
  }
  const end = passOut(game.state, registry, me);
  return end === null ? null : { steps, boards, before, value: hooks.value(end, { steps, before }), end };
}

/**
 * {@link replayLine} with `more` after it, each move of it that can still be
 * made once those before it are: the mana runs out part way.
 */
export function replayAndMore(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  steps: readonly PlanStep[],
  more: readonly Action[],
  hooks: TurnPlanHooks,
): PlannedLine | null {
  let made = [...steps];
  let line = replayLine(state, registry, me, made, hooks);
  for (const step of more) {
    if (line === null) return null;
    const longer = replayLine(state, registry, me, [...made, step], hooks);
    if (longer === null) continue;
    made = [...made, step];
    line = longer;
  }
  return line;
}

/**
 * Whether two ends of the same turn differ only in what the seat can't know
 * as it plans: which cards of its library went where. Every player's life
 * and counters, every permanent (its controller, name, counters, how many a
 * stack stands for, and for ours whether it's tapped) and the size of every
 * hand, library and graveyard and of exile are the same.
 *
 * A plan's rollouts turn the library up in its real order, which the seat
 * doesn't know. Two orders of the same moves — a draw before an exile, or
 * after it — then end with different cards in hand and score a little apart
 * (a land for a spell: 0.4) for no reason the seat could act on.
 */
export function sameKnownEnd(a: GameState, b: GameState, me: PlayerId): boolean {
  if (a.result.over || b.result.over) return false;
  const permanents = (state: GameState): string =>
    state.zones.shared.battlefield
      .map((id) => {
        const o = state.objects[id];
        if (o === undefined) return "";
        const tapped = o.controller === me ? o.tapped : "";
        return `${o.controller}|${o.cardName}|${JSON.stringify(o.counters)}|${o.stackCount ?? 1}|${tapped}`;
      })
      .sort()
      .join(";");
  const players = (state: GameState): string =>
    state.turnOrder
      .map((p) => {
        const player = state.players[p];
        const zones = state.zones.perPlayer[p];
        const sizes = `${zones?.hand.length}|${zones?.library.length}|${zones?.graveyard.length}`;
        return `${player?.life}|${player?.hasLost}|${JSON.stringify(player?.counters)}|${sizes}`;
      })
      .join(";");
  return (
    a.zones.shared.exile.length === b.zones.shared.exile.length &&
    a.zones.shared.stack.length === b.zones.shared.stack.length &&
    players(a) === players(b) &&
    permanents(a) === permanents(b)
  );
}

/** Passing, as a line of no steps: the turn passed out from `state`. `null`
 * if the rollout fell over. */
export function passLine(state: GameState, registry: CardRegistry, me: PlayerId, hooks: TurnPlanHooks): PlannedLine | null {
  const end = passOut(state, registry, me);
  return end === null ? null : { steps: [], boards: [], before: [], value: hooks.value(end), end };
}

/**
 * What a line's turn is worth once our next turn is played on from it: the
 * opponents' turns passed through without attacks (`toOurNextTurn`), then
 * the best line for that turn by `planTurn`, never with a card we don't know
 * of yet. Falls back on the end of the turn itself when we never get there —
 * a won game, a lost one. `null` when the decision's deadline stopped one of
 * its rollouts (`rolloutAborted`): the turn's own end, or a turn half
 * planned, is another state's value and not this line's (the bot audit's S2).
 */
export function nextTurnValue(
  line: PlannedLine,
  registry: CardRegistry,
  me: PlayerId,
  hooks: TurnPlanHooks,
  limits: TurnPlanLimits,
  unknown: ReadonlySet<ObjectId>,
): number | null {
  if (line.end.result.over) return hooks.value(line.end);
  const next = toOurNextTurn(line.end, registry, me);
  if (next === null) return rolloutAborted() ? null : hooks.value(line.end);
  const view = next.controllerView(me);
  const firsts = hooks.moves(view).filter((a) => {
    const id = usedCard(a);
    return id === undefined || !unknown.has(id);
  });
  const passed = passOut(next.state, registry, me);
  if (passed === null && rolloutAborted()) return null;
  const idle = passed === null ? hooks.value(next.state) : hooks.value(passed);
  const best = planTurn(next.state, registry, me, firsts, hooks, limits, unknown)[0];
  if (limits.clock?.out() === true && rolloutAborted()) return null;
  return Math.max(idle, best?.value ?? -Infinity);
}

/**
 * From `state`, in our own turn, on to our next main-phase priority of the
 * same turn with nothing on the stack and nothing asked: the stack resolved,
 * the steps before the main phase passed through, v1 answering what comes up.
 * `{ ended }` where the turn ends first — every main phase left skipped
 * (Fatespinner's "main phase"), our attack played as v1's on the way, as
 * `passOut` plays it — with the state the next turn begins on, or the game's
 * end. `null` past the step ceiling or the deadline.
 */
function toOurMainPhase(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
): { readonly main: Game } | { readonly ended: GameState } | null {
  return rollout(() => {
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers: combatSeats(state, registry, me) });
    const turn = state.turn.number;
    let steps = 0;
    const ours = (s: GameState): boolean =>
      s.turn.number === turn &&
      (s.turn.step === "precombat-main" || s.turn.step === "postcombat-main") &&
      s.priority.holder === me &&
      s.awaiting === null &&
      s.zones.shared.stack.length === 0;
    sim.advanceUntil(untilDeadline((s) => (steps += 1) > CEILING || s.turn.number !== turn || ours(s)));
    if (sim.state.result.over || sim.state.turn.number !== turn) return { ended: sim.state };
    return ours(sim.state) ? { main: sim } : null;
  });
}

/**
 * What the rest of our turn is worth from `state`: an answer given in our own
 * turn, before or in a main phase, priced by the turn it leaves us. On to
 * our next main-phase priority (`toOurMainPhase`), then the better of passing
 * the turn out and the best line `planTurn` finds there, never with a card
 * that was in our library when the question was asked (`unknown`: the draw
 * step's card, when the question came in our upkeep).
 *
 * This is what a rollout that passes our seat can't say: mana an answer
 * spends is mana the turn's plan doesn't have, and here the plan is made
 * without it. Nor can it see a main phase an answer skips (Fatespinner's
 * choice: 2026-11-25, bots skipped their main phase 29 times in one game,
 * holding lands and a full hand, since passing our seat it cost nothing): an
 * answer that leaves no main phase this turn is priced by the turn played
 * out without one. `null` when the decision's deadline stopped it, or the
 * turn ran past the step ceiling (the caller's own rollout then stands for
 * the answer).
 */
export function restOfTurnValue(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  hooks: TurnPlanHooks,
  limits: TurnPlanLimits,
  unknown: ReadonlySet<ObjectId>,
): number | null {
  if (state.result.over) return hooks.value(state);
  const reached = toOurMainPhase(state, registry, me);
  if (reached === null) return null;
  if ("ended" in reached) return hooks.value(reached.ended);
  let main = reached.main;
  // The land drops still to come: no move of a plan lays one (`land`).
  for (let drops = 0; drops < MOST_DROPS; drops += 1) {
    const land = hooks.land?.(main.controllerView(me), unknown) ?? null;
    if (land === null) break;
    const board = main.state;
    const lay = (): Game | null => simulateSettled(board, registry, me, land);
    const landed = limits.clock === undefined ? lay() : limits.clock.timed(lay);
    if (landed === null) break;
    main = landed;
  }
  const firsts = hooks.moves(main.controllerView(me)).filter((a) => {
    const id = usedCard(a);
    return id === undefined || !unknown.has(id);
  });
  // The turn passed with nothing more done.
  const passed = passOut(main.state, registry, me);
  if (passed === null && rolloutAborted()) return null;
  const idle = passed === null ? hooks.value(main.state) : hooks.value(passed);
  // Won with nothing more done: there is no better turn to plan.
  if (passed?.result.over === true && passed.result.winner === me) return idle;
  const best = planTurn(main.state, registry, me, firsts, hooks, limits, unknown)[0];
  if (limits.clock?.out() === true && rolloutAborted()) return null;
  return Math.max(idle, best?.value ?? -Infinity);
}

/**
 * What the turn planned from `state` adds over passing it out: the best line
 * `planTurn` finds at our next main-phase priority, less the turn passed
 * with nothing more done. 0 where there is nothing to do or no line beats
 * passing, `null` as `restOfTurnValue`. For a board that isn't an answer's:
 * what the mana an attack made is worth in the second main phase
 * (`EvalBotController`'s attack search).
 */
export function restOfTurnGain(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  hooks: TurnPlanHooks,
  limits: TurnPlanLimits,
  unknown: ReadonlySet<ObjectId>,
): number | null {
  if (state.result.over) return 0;
  const reached = toOurMainPhase(state, registry, me);
  if (reached === null) return null;
  if ("ended" in reached) return 0;
  const main = reached.main;
  const moves = hooks.moves(main.controllerView(me)).filter((a) => {
    const id = usedCard(a);
    return id === undefined || !unknown.has(id);
  });
  if (moves.length === 0) return 0;
  const passed = passOut(main.state, registry, me);
  if (passed === null && rolloutAborted()) return null;
  const idle = passed === null ? hooks.value(main.state) : hooks.value(passed);
  const best = planTurn(main.state, registry, me, moves, hooks, limits, unknown)[0];
  if (limits.clock?.out() === true && rolloutAborted()) return null;
  return best === undefined || !Number.isFinite(idle) || !Number.isFinite(best.value) ? 0 : Math.max(0, best.value - idle);
}
