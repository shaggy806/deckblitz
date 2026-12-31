/**
 * A searching bot: at each priority window, enumerate the concrete actions
 * available, play each one out against a throwaway copy of the game, score
 * the result, and take the best — and, in its own main phase, plan the rest
 * of the turn from the best of them (`planLines`, `turn-plan.ts`; the
 * default since 2026-10-18), so it is no longer one move deep there.
 *
 * It extends {@link HeuristicBotController} rather than replacing it. Decisions
 * the engine waits on mid-resolution — a trigger's targets, modes, "you may",
 * sacrifices, discards, tutors, scry — are searched the same way as priority
 * moves (`decisions.ts`), with v1's answer as the candidate to beat; the few
 * that aren't searched (mulligans, combat damage order) keep it outright.
 *
 * Combat is searched separately, because one-ply is blind to it: attacks are
 * declared *before* blocks, so the state right after "declare attackers" shows
 * only tapped creatures. Attacks are built one pair at a time, each candidate
 * simulated through blocks and damage (`simulateCombat`), and never
 * enumerated — a ten-creature board against three opponents has about a
 * million attack declarations. Blocks mostly have few enough to list, and are
 * (`block-order.ts`). Two checks frame every attack (see
 * `combat-math.ts`): swing with everything when that's lethal through the
 * best blocks, and never leave too little home to survive the crackback.
 *
 * See `docs/plans/smarter-bots.md` for the measurements and for why the
 * evaluation's feature list is shaped the way it is.
 */

import { isEquipAbility, isManaAbility } from "../abilities.js";
import type { ActivatedAbility } from "../abilities.js";
import { echoedChoices } from "../actions.js";
import type { Action, AttackerDeclaration, BlockerDeclaration, ChosenTargets, LegalAction, TapCostOffer } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import { taxOn, withRequiredAttackers } from "../combat/attacking.js";
import { isCardFlow } from "../card-flow.js";
import { actionTexts } from "../cast-text.js";
import { defaultRegistry } from "../cards/default-registry.js";
import { HeuristicBotController, StandInController, asksToBuyAnother, compareReach, isCastPayoff, isLandfallPermanent, namesBasicLandType, payoffFirst, paysOffFor } from "../controller.js";
import type { ByHandPlay, ControllerView, PlayerController } from "../controller.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { activePlayerOf, permanentCount, printedCardName, rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import { journalTotal } from "../journal.js";
import { manaValue, parseManaCost, poolSize, takePoolUnit } from "../mana.js";
import type { ManaUnit } from "../mana.js";
import { delayedDeadlineToPay } from "./delayed-deadline.js";
import { assignedCombatDamage, computeCharacteristics, hasManaAbility, invalidateComputedCache, lethalDamageLeft, playerProtectedFrom, withComputedCache } from "../characteristics.js";
import { defendingPlayerOf, mustAttack, whyCannotAttack } from "../combat/eligibility.js";
import { Game } from "../game.js";
import { withHiddenCards } from "./determinize.js";
import { asksHowMany, withCountsBetween } from "./how-many.js";
import { withoutRunawayCopies } from "./runaway-copies.js";
import { DEALS, DEALS_MOST, leftToChance, meanOf } from "./uncertain.js";
import { withPlanarFace } from "../planechase.js";
import type { PlanarFace } from "../random-results.js";
import { knownEnds, observe, seatMemory } from "./seat-memory.js";
import { COMMANDER_DAMAGE_LETHAL, hiddenCardsInSight } from "../view.js";
import { phaseOfStep } from "../turn.js";
import { polarityBias, withOwnPlan } from "../deck-bias.js";
import { withOwnCombos } from "./combo-worth.js";
import { withLandsInPlay } from "./lands-back.js";
import type { ComboPiece } from "./combo-worth.js";
import type { DeckBias } from "../deck-bias.js";
import { readDeckPlan } from "./deck-plan.js";
import { readingPays } from "./payoff-reading.js";
import { landsThatCast, newColorsFirst } from "../land-colors.js";
import { onlyUntilEndOfTurn } from "../effect-worth.js";
import { goadersOf } from "../goad.js";
import { lentOut } from "../handed-round.js";
import {
  amountSign,
  lentOutRef,
  modalPolarities,
  offerDamage,
  offerPolarities,
  onlyCopies,
  offerTapSlots,
  lifeGainWorth,
  manaPerTurn,
  pendingTargetPolarities,
  withoutIdleCounters,
  pendingTargetStopsLifeGain,
  rankTargets,
  sideOf,
  specSide,
  tapGrantAura,
  tapGrantValue,
  tapSlotValue,
  targetValue, slotStrengths } from "../target-polarity.js";
import { ActivationCap, creaturesToSpare, isFreeCost } from "./activation-cap.js";
import { candidateActions, castAt } from "./candidates.js";
import { copiesATarget, copiesOfEach, copyExceptions, legendWouldGo } from "./copy-targets.js";
import { chooseTogether } from "./enter-together.js";
import { aimPremium } from "./aim.js";
import { withDivisions } from "./divisions.js";
import { findUntapPlans } from "./untap-plans.js";
import { collapseTwins } from "./twins.js";
import { landsOut, textOf } from "./permanents.js";
import { sweepsOf } from "./wipes.js";
import type { TargetRef } from "../target.js";
import type { Polarity } from "../target-polarity.js";
import { decisionCandidates } from "./decisions.js";
import {
  ATTACK_TO_COME,
  canBlock,
  combatCreatures,
  crackback,
  crackbackLethal,
  hitsFor,
  killsAlone,
  opponentsLethalAlone,
  noncombatReach,
  swingFrom,
  opponentsOutlived,
  asAttacker,
  attackKills,
} from "./combat-math.js";
import type { CombatCreature } from "./combat-math.js";
import { blocksBySums, blocksWorth, everyBlock } from "./block-order.js";
import type { BlockBoard } from "./block-order.js";
import { exilesForLater } from "./exiled-for-later.js";
import { attackMakesMana } from "./attack-mana.js";
import { endsWithReturns, gainsByTurnsEnd, paysAfterCombat } from "./back-at-end-step.js";
import type { TurnEnds } from "./back-at-end-step.js";
import { goneAtEndStep } from "./gone-at-end-step.js";
import { grownAttackers, pendingGrowth } from "./growth-aim.js";
import {
  DEFAULT_WEIGHTS,
  aimedOutcome,
  evaluateState,
  normalizeWeights,
  opponentsByScore,
  outcomeOf,
  scoreOutcome,
  wonThisTurn,
} from "./evaluate.js";
import type { EvalOutcome } from "./evaluate.js";
import { aimedAt, aimedByLine, isTrade, tradedByLine } from "./interaction.js";
import type { Aimed } from "./interaction.js";
import {
  answersAPermanent,
  commanderDamageCost,
  drawsPerFiring,
  decidesTheGame,
  earnsOnEveryTurn, engineScore,
  isAnswer,
  isRemoval,
  libraryTopOf,
  LIFE_DANGER_AT,
  coversEveryAttacker,
  lifeCost,
  openManaSources,
  playerFeatures,
  staysToWork,
  threatRise,
  withHandReadForKeeps,
  withLibraryTop,
  withTrackRecordEvidence,
  worthKeeping,
  readAsOf,
  theyWinFirst,
  thresholdsOf,
  tokensPerFiring,
} from "./features.js";
import type { LibraryTop } from "./features.js";
import { mostWorthKeepingFirst, tutorOf } from "./hand-worth.js";
import type { EvalWeights } from "./evaluate.js";
import {
  CombatRolloutController,
  DefendingRolloutController,
  EndlessManaController,
  combatUnderWay,
  isDeepHorizon,
  MAX_BATCH,
  resolvingEnd,
  rolloutAborted,
  simulateAction,
  boardAtBlocks,
  simulateCombat,
  simulatePlan,
  simulateRepeated,
  simulateSettled,
  simulateSwingBack,
  simulateWithoutOwnTriggers,
  withRolloutDeadline,
  withoutLog,
} from "./simulate.js";
import type { Horizon, RolloutPolicy } from "./simulate.js";
import { loopSignature } from "../shortcuts.js";
import { CastingAttackController, paidWhileAttacking } from "./attack-casts.js";
import { diggerAmong, killerAmong } from "./mana-outlets.js";
import { RISK_MAX, digOf, namedDigIn, nameToDigFor, namesWithinRisk, offeredByDig, pressesOn } from "./dig.js";
import { winningName, winningOffer, winsByDigging } from "./dig-win.js";
import { rankFinds } from "./find-card.js";
import { aimedAtPlayer, finish, handToFinishWith, turnPlayedOut, usualEnd } from "./finishing.js";
import { PumpingController, pumpsReach } from "./pumps.js";
import { losesAtExtraTurnEnd, winsInExtraTurn } from "./extra-turn-win.js";
import { makesManaByCounters } from "./live-mana.js";
import { bouncesALand } from "./mulligan.js";
import { losesToNextDraw, standsBeforeTheDraw } from "./next-upkeep.js";
import { doublersOnLand, opensTapAbility, untapsNothing } from "./opens.js";
import { sellsOursForALand } from "./own-for-a-land.js";
import type { EffectSpec } from "../effects.js";
import {
  COMBO_SEARCH_LIMITS,
  assembledThreats,
  comboKey,
  comboPieces,
  combosAmong,
  deckCombos,
  isDecisive,
  manaIsWorth,
  manaWith,
  oneShort,
  ownedCardNames,
  pieceNames,
  piecesInReach,
  plentyOfMana,
  readyCombos,
  searchCombos,
} from "./combo-lines.js";
import { SPELLBOOK_COMBOS } from "./combos.generated.js";
import type { ComboLine, ComboStep, ComboTable, SpellbookCombo } from "./combo-lines.js";
import { manaPayableNow, openForWard, withEnoughX } from "./enough-x.js";
import { aimsAtTheirStack } from "./asks-answer.js";
import { NOT_PAID, bodyWorth, entranceRow, paidFor } from "./entrance-table.js";
import { givesUpX, relevantXsOn } from "./relevant-x.js";
import { attackStoppers, killInReach, killsByAttack, opensAttack, shortOfKill } from "./open-kill.js";
import { offerMana } from "../ward-price.js";
import { isNameableAs } from "../card-names.js";
import {
  boardKey,
  nextTurnValue,
  passLine,
  planTurn,
  replayLine,
  restOfTurnGain,
  replayAndMore,
  restOfTurnValue,
  sameKnownEnd,
  unknownCards,
  withOurAttackSeat,
} from "./turn-plan.js";
import type { PlanStep, PlannedLine, ScoredFirst, TurnPlanHooks, TurnPlanLimits } from "./turn-plan.js";

export interface EvalBotOptions {
  readonly weights?: EvalWeights;
  /** `"turn"` by default. A deep horizon (`"round"`, `"next-turn"`) is an
   * experiment measured on the lookahead benchmarks, not something a room
   * seats. */
  readonly horizon?: Horizon;
  /** How the other seats (and our own, after the candidate move) play a
   * priority rollout out. See `RolloutPolicy`. `"combat"` by default, and
   * `"playing"` under a deep horizon, the one policy whose opponents cast
   * and attack on their own turns. */
  readonly rollout?: RolloutPolicy;
  /**
   * Plan our own turn (`turn-plan.ts`): lines of
   * moves across both main phases, the opponents only blocking. `"turn"` by
   * default (since 2026-10-18: lookahead benchmarks 7 to 9 of 17, every gate
   * scenario, no cost a decision; head to head with the bot before it, level,
   * 24.9% [21.3, 28.5] over 546 four-player games); `"next-turn"` also plays our next turn on from the best line
   * of each of the best few first moves, an experiment; `"off"` plays the
   * one-move search alone (the follow-up search it used to fall back on was
   * deleted 2026-11-10, unreachable since the plan became the default).
   */
  readonly plan?: "turn" | "next-turn" | "off";
  /**
   * Play a combo Commander Spellbook lists to the win once its pieces are
   * assembled (`combo-lines.ts`): on by default. The search for the line
   * runs at most once a turn for each set of combos ready, before the
   * window's own search.
   */
  readonly comboLines?: boolean;
  /**
   * Commander Spellbook's combos for any deck (`ComboTable`), or how to get
   * them once a room host has loaded them: the bot plays the combos of its
   * own deck, whatever deck it is — one a player imported and handed the
   * seat of to a bot. Absent, or while the getter has nothing, it knows the
   * bots' own decks' combos (`combos.generated.ts`).
   */
  readonly comboTable?: ComboTable | (() => ComboTable | null);
  /** Whether a window like one already searched and passed on this turn
   * passes without a search (`EvalBotController.passMemo`); on by default
   * (checked over 12 four-player games at count budgets, 2026-11-10: 355
   * hits, the search agreeing at every one). `"check"`
   * searches anyway and counts the memo's hits and misses
   * (`passMemoChecks`), a measurement. */
  readonly passMemo?: "on" | "off" | "check";
  /** Simulations one plan may spend (`TurnPlanLimits.simulations`); 48 by
   * default, and as many again for each next-turn look. */
  readonly planSimulations?: number;
  /**
   * What the bot's simulations know of the cards the seat can't see.
   * `"hidden"`, the default: the libraries' order and the other players'
   * hands dealt afresh each turn, but for what the seat knows or remembers
   * (`withHiddenCards`, `seat-memory.ts`), which is all a player knows.
   * `"real"`: the game's own state and random numbers, as every decision
   * read them until 2026-11-17 — for measuring what the knowledge was worth.
   */
  readonly libraryOrder?: "hidden" | "real";
  /** With `libraryOrder: "hidden"`, `"real"` leaves the other players' hands
   * as they are: only how the libraries lie is hidden (2026-11-17's first
   * step, kept to measure the second against). */
  readonly opponentHands?: "hidden" | "real";
  /**
   * Ceiling on simulations per decision. The action space is small in
   * practice (median 2 concrete actions per window, 99th percentile around 9),
   * but a wide four-player board has been measured at 211 — this bounds the
   * worst case rather than letting it grow with the board. Attack and block
   * declarations get the same budget each.
   */
  readonly maxSimulations?: number;
  /**
   * Who makes our own attack in the rollouts of our own turn — a priority
   * rollout before attackers are declared, and the turn plan's step through
   * combat and its passing out: `"v1"` (the default, v1's attack) or
   * `"v2-full"`, the whole attack search (`RealAttacksController`). That is
   * for a second opinion (`bot:second --think deep`): it was judged no better
   * and costs far more (`docs/plans/bot-next-steps.md`, 1c).
   */
  readonly rolloutAttacks?: "v1" | "v2-full";
  /**
   * Score our own turn's priority moves with the swing back in them: where
   * a move's rollout (or a planned line's passing out) ends, as the next
   * player's turn begins, the opponents' turns are played on from that board
   * to our next turn, attacking and blocking as v1, and what they change is
   * added to the move's score (`EvalBotController.swingBack`). On unless
   * `false` (2026-11-27, `docs/plans/bot-next-steps.md` 1c): without it an
   * attack a line sets up, or a board it clears, is scored with none of what
   * it opens us to.
   */
  readonly rolloutSwingBack?: boolean;
  /**
   * The turn plan also moves ahead a payoff the deck reading names
   * (`readingPays`, `payoff-reading.ts`): a permanent its line casts after a
   * card that, cast or entering, causes what the permanent triggers on (the
   * token a creature's enters ability makes, the creature an enters ability
   * has sacrificed), or that sets it off by being cast or entering
   * (`paysOffFor`). The moved line replaces the plan's only when it scores
   * no worse, and one the plan never casts is put in only when that scores
   * better (`planLines`). On unless `false` (2026-12-21; judged clean and
   * left off a week before, `docs/plans/deck-knowledge-survey.md`, step 2).
   */
  readonly payoffReading?: boolean;
  /**
   * An attack pays for the blockers it taps while the swing back already
   * threatens. Where holding everything home reads lethal by the cautious or
   * the scaled crackback but not by the plain one, the plain check is what
   * sorts attacks (`attackersSearched`), and it called a 1-power attack by
   * the only flyer safe at 15 life in front of 30 power: the flyer was tapped
   * through two opponents' swings, 7 and 7 (`docs/bot-misplays.md`,
   * 2026-12-14). With this on, such an attack's score loses the price
   * (`lifeCost`) of the damage the cautious crackback lets through beyond
   * what it does with everything home. **Off by default** until judged
   * (`docs/plans/deck-knowledge-survey.md`, step 3).
   */
  readonly dangerHold?: boolean;
  /**
   * With two opponents left, how many points ahead of the other one has to be
   * for an attack that would kill the other to be looked for at them instead
   * (`atTheLeader`): `LEADER_FIRST` by default, and `Infinity` never.
   */
  readonly leaderFirst?: number;
  /** Whether our attack counts what the mana left open can add to it once
   * blocks are declared (`pumps.ts`): `true` by default. A seat of a rollout
   * that then makes no pump counts none. */
  readonly countsPumps?: boolean;
  /**
   * An instant's removal waits for its moment (`waitsForItsMoment`,
   * `docs/plans/removal-policy-review.md`). 68% of the bots' instant removal
   * was cast in the caster's own main phase with nothing on the stack. With
   * this on, such a cast at a creature that isn't an engine is scored as any
   * play is, and where it is the best one it is kept instead, with its mana
   * (`instantHeld`), for the creature to attack us, for something done with
   * the creature, or for the end of the turn before ours. **On by default**
   * since 2026-12-19: a seat with it won 25.0% of 192 games against three
   * without (48 tables, even is 25%), and over 100 games instants cast in
   * the caster's own main phase went from 68% to 63%, kills of a creature
   * attacking the caster from 2 to 8. `false` plays as before.
   */
  readonly instantsWait?: boolean;
  /**
   * A creature with flash waits for the end of the turn before ours
   * (`flashCreatureWaits`), kept in hand with its mana as an instant's removal
   * is. On by default since 2026-12-22; `false` casts it as any creature.
   */
  readonly flashWaits?: boolean;
  /** A mass bounce at instant speed waits for the same window, or for an attack
   * worth stopping (`bounceWaits`). On by default since 2026-12-22. */
  readonly massBounceWaits?: boolean;
  /**
   * Wall-clock ceiling on one decision, in milliseconds. **Off by default**,
   * and that default is deliberate.
   *
   * Counting simulations does not bound time, because a simulation's cost
   * grows with the board: on a four-player board of 200+ permanents a single
   * end-of-turn rollout costs ~400ms, so ten candidates is 4s and the
   * 200-simulation ceiling is over a minute. Measured worst cases were 2s at
   * two players and 14s at four, against a room's 350ms think pause.
   *
   * A clock fixes that, at the cost of the engine's determinism guarantee —
   * same seed plus same controllers no longer replays identically, because a
   * busier machine searches less. So it stays off for tests, the fuzzer and
   * the benches, which need reproducibility, and `Room.addBot` turns it on for
   * live play, where a bounded response matters more than a reproducible one.
   *
   * When it expires the search returns the best candidate found *so far*, and
   * candidates are ordered so that "so far" is worth something: passing and
   * v1's own choice are scored first. A rollout still running at the deadline
   * is stopped there (`withRolloutDeadline`), and a priority search stopped
   * with no candidate scored plays v1's cast, unscored, or passes
   * (`unscoredCast`); a board where one rollout doesn't fit is then answered
   * that way for the rest of the turn without simulating at all (`tooSlow`).
   */
  readonly timeBudgetMs?: number;
  /**
   * Under a clock (`timeBudgetMs`), what this seat's decisions may take
   * between them in one turn: its own, and each opponent's. A decision gets a
   * third of what's left, never more than `timeBudgetMs`, nor less than
   * `LEAST_ALLOWED_MS` — so the first few of a turn are searched as ever, and
   * a turn of two hundred decisions ends all the same. One with no end doesn't,
   * so a seat that has taken its own turn's allowance `TURN_IS_UP` times over
   * starts nothing more and goes on to attack (`turnIsUp`). Unlimited when
   * omitted.
   */
  readonly turnBudgetMs?: { readonly own: number; readonly others: number };
  /**
   * The clock `timeBudgetMs` is read on, in milliseconds; `Date.now` when
   * omitted. `workClock` (`work-meter.ts`) counts the engine's work instead,
   * so that a game on a clock replays move for move. For tests and scenarios:
   * one that jumps during the first simulation is a board whose single
   * rollout outlasts the budget, through the same path a live room's slow
   * board takes (`maxSimulations: 1` stops on the count instead, a different
   * branch).
   */
  readonly now?: () => number;
  /**
   * Told every candidate a priority window or a decision simulates, with the
   * state its rollout ended in (`null` when the engine refused it), in the
   * order they were scored; the first of any tie is the one played, and a
   * window answered without a simulation reports nothing. For measurement: a
   * priority window's rollouts never read the weights, so `bot:fit-scenarios`
   * can replay its choice under any vector from these states alone. A
   * decision's rollouts can (a further decision inside one is searched with
   * them), and combat declarations aren't reported at all: that search is
   * steered by the weights as it goes. `scoredAs` is given when the answer
   * wasn't scored as `after` plainly reads: an interaction, on the opponent
   * it hit (`aimedOutcome`).
   */
  readonly trace?: (action: Action, after: GameState | null, scoredAs?: EvalOutcome) => void;
  /**
   * Told the score each move, line or answer is compared by in the end,
   * `null` for one refused: `trace`'s board read with what its evaluation
   * leaves out, the opponents' turns after it (`swingBack`), what the move
   * gives up and a guard's verdict (`UNSAFE`, `ESCAPES`, `OPEN_ANSWER`). For
   * reading a bot's game: by the board alone a log had moves losing to what
   * they had beaten, seventeen points at a time (2026-12-22).
   */
  readonly onScore?: (action: Action, score: number | null) => void;
}

/**
 * What a search may still spend: simulations, and time.
 *
 * `until` is a `Date.now()` stamp rather than `performance.now()` — this module
 * is bundled into the client as well as run in the server, and millisecond
 * resolution is ample for a budget measured in hundreds of them.
 *
 * `simulations` and `ms` are what it has spent so far, every simulation
 * counted whether or not it came out of `left` (the passing baseline and v1's
 * attack are scored outside the count, so that count-bounded searches replay
 * exactly as they always have). `simulations` and `longest` feed the
 * predictive stop in {@link outOfTime}.
 */
interface SearchBudget {
  left: number;
  readonly until: number;
  /** The clock `until` is a stamp on (`EvalBotOptions.now`). */
  readonly now: () => number;
  /** Simulations the clock lets start whatever they're predicted to cost —
   * the search's baselines ({@link outOfTime}). */
  readonly baselines: number;
  simulations: number;
  ms: number;
  /** The longest single simulation so far, in milliseconds. */
  longest: number;
  /** The latest simulation's length, with what was charged on to it
   * ({@link timedOn}). */
  last: number;
  /** {@link spent} said stop at least once: something was left unscored. */
  cut: boolean;
  /** The deadline stopped the search's *first* simulation in flight: one
   * rollout doesn't fit this board's budget (`EvalBotController.tooSlow`). */
  stalled: boolean;
}

const newBudget = (left: number, until: number, baselines = 2, now: () => number = Date.now): SearchBudget => ({
  left,
  until,
  now,
  baselines,
  simulations: 0,
  ms: 0,
  longest: 0,
  last: 0,
  cut: false,
  stalled: false,
});

/**
 * Whether the search must stop: out of simulations, or out of time for
 * another *whole* one.
 *
 * The time test predicts rather than reacts. Checking only that the deadline
 * hasn't passed lets a simulation start a millisecond before it and run its
 * full length after — on a wide four-player board that is hundreds of
 * milliseconds, and it put 7% of priority searches, 15% of attack and block
 * declarations and 10% of other decisions over the room's 300ms budget (the
 * worst at 640ms). Stopping once the running mean no longer fits keeps the
 * overshoot to the variance of one simulation instead of its whole length.
 *
 * Predicted from the longest simulation so far, not the mean: a search mixes
 * full rollouts with crackback checks a fraction of their length
 * (`tapsIntoCrackback`, resolving one spell), so the mean undersold the next
 * rollout, and on wide boards a 300ms one started 120ms before the deadline
 * (16 four-player games at the live 1s, 2026-10-18). A search cut a
 * simulation early this way only ever loses its last candidate.
 *
 * **Except for its baselines.** A priority search scores two first — passing
 * and v1's move, as an attack declaration scores v1's swing and the empty
 * attack — so that a search cut short has v1's play weighed against doing
 * nothing. Predicted from one expensive baseline, the second never ran:
 * measured, 79 windows in 24 four-player games passed where v1 would have
 * acted in 65 of them. So the prediction waits for both, and only the
 * deadline itself can stop the second. A search with one baseline — v1's
 * land, blocks or answer, the rest compared with it — waits for that one only.
 */
const spent = (budget: SearchBudget): boolean => {
  const stop = budget.left <= 0 || outOfTime(budget);
  if (stop) budget.cut = true;
  return stop;
};

/** {@link spent}'s clock alone: past the deadline, or predicted not to fit
 * another simulation before it. Never true without a clock, so a check on it
 * leaves count-bounded searches exactly as they were. */
const outOfTime = (budget: SearchBudget): boolean => {
  if (budget.until === Infinity) return false;
  const now = budget.now();
  if (now >= budget.until) return true;
  if (budget.simulations < budget.baselines) return false;
  return now + budget.longest >= budget.until;
};

/** What each activation past the first costs a batch's score: a tenth of a
 * card. Small beside what a batch is for — six firebreathing activations for
 * six damage are worth three — and enough that one which only ties a single
 * activation loses to it. */
const BATCH_STEP_COST = 0.1;

/** A creature a cost could tap, as `withTapChoices` chooses between them. */
interface TapChoice {
  readonly id: ObjectId;
  readonly power: number;
  readonly size: number;
  /** It can't attack any more this turn. */
  readonly spent: boolean;
}

/** The share of the swing back a creature tapped for a cost is charged for
 * (`blocksGivenUp`): opponents have each other to attack as well. With every
 * creature tapped, 12 of the 26 damage on the table came at the user's seat
 * in the round that followed (kept game 352VY-1, 2026-12-15). */
const SWUNG_AT_US = 0.5;

/** The most boards a decision plays the attacks out on for that, at 20 to 40
 * ms each, and what a tap past them is taken to cost (`openedUp`). */
const OPENED_MOST = 12;
const UNSHOWN = 1e3;

/** Whether `effect` makes something a copy of something else, anywhere in
 * its tree ("becomes a copy of that card until end of turn"). */
function makesACopy(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(makesACopy);
  if ((effect as { readonly kind?: unknown }).kind === "become-copy") return true;
  return Object.values(effect).some((value) => value !== null && typeof value === "object" && makesACopy(value));
}

/**
 * Whether every target a planned step chose is still among `offer`'s options.
 * A plan is made in rollouts, and a rollout's choices aren't the real game's:
 * Goblin Engineer's search put one artifact in the graveyard there and
 * another here, and the plan's step, replayed, aimed at the card still in the
 * library — which the engine refused, ending the game (2026-11-09). Ours is
 * in `boardKey` since, but nobody else's is, so the board check doesn't catch
 * a target there.
 */
function targetsStillOffered(step: Action, offer: LegalAction): boolean {
  const chosen = "targets" in step && Array.isArray(step.targets) ? (step.targets as ChosenTargets) : [];
  if (chosen.length === 0) return true;
  const options = "targetOptions" in offer ? offer.targetOptions.flat() : [];
  const open = new Set(options.map((t) => JSON.stringify(t)));
  return chosen.every((t) => t === null || open.has(JSON.stringify(t)));
}

/** Run one simulation, charging its time to `budget`. */
function timed<T>(budget: SearchBudget, simulate: () => T): T {
  const started = budget.now();
  try {
    return simulate();
  } finally {
    const ms = budget.now() - started;
    if (budget.simulations === 0 && budget.until !== Infinity && rolloutAborted()) budget.stalled = true;
    budget.simulations += 1;
    budget.ms += ms;
    budget.last = ms;
    if (ms > budget.longest) budget.longest = ms;
  }
}

/** Run a simulation that is the rest of the one before it (a rollout's
 * swing back, `EvalBotController.swingBack`): its time is charged to
 * `budget` as more of that one, so the two are one simulation to the count
 * the clock's baselines wait for and one length to its prediction. */
function timedOn<T>(budget: SearchBudget, simulate: () => T): T {
  const started = budget.now();
  try {
    return simulate();
  } finally {
    const ms = budget.now() - started;
    budget.ms += ms;
    budget.last += ms;
    if (budget.last > budget.longest) budget.longest = budget.last;
  }
}

/**
 * What the most recent decision cost — diagnostics only, never read by the
 * bot itself. It is how a test can tell that a window was answered without a
 * simulation (this suite may not spy on module functions), and what a
 * behaviour measurement reads instead of patching the class.
 */
export interface DecisionAudit {
  readonly kind: "priority" | "decision" | "attackers" | "blockers";
  readonly simulations: number;
  readonly ms: number;
  /** Which path answered: `"search"`, or the shortcut taken instead of one
   * (`"batch replay"`, `"held pass"`, `"still held"`, `"plan resolving"`, `"no candidates"`, `"payoff first"`, `"dig for the win"`,
   * `"reducer first"`, `"landfall first"`, `"fetch"`, `"only land"`, `"land search"`,
   * `"v1's answer"`; under a clock `"v1's cast"` and `"no time"`, an expired
   * search's unscored answer — `unscoredCast`). A capture records it (`server/src/capture.ts`), so a
   * decision the saved position can't reproduce says which branch it took. */
  readonly via: string;
  /** The wall-clock budget ran out before the search finished. */
  readonly expired: boolean;
  /** The search stopped with something left unscored — out of simulations,
   * past the deadline, or predicted not to fit another simulation before it
   * (which `expired` misses). */
  readonly cut: boolean;
}

/** How far ahead of passing, in evaluation points, the board a combo line
 * that doesn't win this turn must leave to be played: two or three
 * creatures' worth, so a loop that comes out a wash (Staff of Domination's
 * mana with nothing to spend it on) isn't. */
const COMBO_VALUE_MARGIN = 10;

/** The fewest times round a combo line's cycle goes before the bot takes it
 * as a shortcut rather than playing every step (`comboShortcut`). */
const SHORTCUT_AT = 3;

/** The most answers to an opponent's assembled combo tried on a copy in one
 * window (`answerAssembled`). */
const MAX_THREAT_TRIES = 8;

/** Whether the card a combo line's step casts is where the line had it: a
 * line goes on over a hand that drew other cards, but not with one of those;
 * nor with one picked from cards the search dealt us and the library has
 * elsewhere (Kinnan, Bonder Prodigy's five). */
function stillHeld(state: GameState, me: PlayerId, action: Action): boolean {
  if (action.type === "choose-from-zone") {
    const { awaiting } = state;
    return awaiting?.kind === "choose-from-zone" && action.chosen.every((id) => awaiting.eligible.includes(id));
  }
  if (action.type !== "cast-spell") return true;
  const zone = state.objects[action.card]?.zone;
  return zone !== undefined && zone !== "library" && (zone !== "hand" || state.zones.perPlayer[me].hand.includes(action.card));
}

/** The moves a search for such a line may simulate (`COMBO_SEARCH_LIMITS`'s
 * `nodes`), after the search for a win found none. */
const COMBO_VALUE_NODES = 300;

/** How many of a clocked decision's budgets (`timeBudgetMs`, counted from
 * the ask) the combo searches may spend a turn, the win's and the value's and
 * every board's together: past one, the window's own search
 * plays its baselines. More than one budget because a win can need it —
 * Heliod and Walking Ballista on a board of 64 permanents took 150 nodes,
 * 5.6 s — and not more because a search that finds nothing ran to 13.5 s
 * (bot:lag, 2026-11-29; the user chose 3 s). Off the clock only the nodes
 * count. */
const COMBO_CLOCK_BUDGETS = 3;

/** The most times a turn a combo line is searched for, each on another board. */
const COMBO_ASKS = 3;

/** The most combos a tutor asks whether they would make mana, and how much
 * better off that mana leaves us for its piece to be the card to find. */
const MANA_COMBOS_TRIED = 4;
const MANA_PIECE_MARGIN = 20;

/** How far ahead of passing a play is made before a combo's tutor, and what a
 * decision may have come of that is never put off for one: a kill found, or a
 * line already under way. */
const TUTOR_FIRST = 30;
const BEFORE_A_TUTOR: ReadonlySet<string> = new Set([
  "finishing",
  "kept for the attack",
  "mana kept for the attack",
  "pumps for the kill",
  "turn plan replay",
  "plan resolving",
  "turn kept",
]);

/** The most steps a tutor is played out for to see what it leaves us with,
 * and the least life it may leave that it takes some of. */
const TUTOR_STEPS = 16;
const LIFE_TO_FIND = 5;

/** `offer` with none of `pieces`, a combo's cards by name, to be sacrificed
 * for it; `null` where only they could be. */
function sparing(state: GameState, offer: LegalAction, pieces: ReadonlySet<string>): LegalAction | null {
  const given = (offer as { readonly sacrifice?: { readonly choices: readonly ObjectId[] } }).sacrifice;
  if (given === undefined) return offer;
  const choices = given.choices.filter((id) => !pieces.has(state.objects[id]?.cardName ?? ""));
  return choices.length === 0 && given.choices.length > 0 ? null : ({ ...offer, sacrifice: { ...given, choices } } as LegalAction);
}

/** Whether `offer` has us search our library (`search-library`, a transmute
 * with it). */
function searchesLibrary(registry: CardRegistry, offer: LegalAction): boolean {
  if (offer.kind !== "cast-spell" && offer.kind !== "activate-ability") return false;
  if (!registry.has(offer.cardName)) return false;
  const def = registry.get(offer.cardName);
  if (offer.kind === "activate-ability") return JSON.stringify(def.activated[offer.abilityIndex]?.effect ?? null).includes('"search-library"');
  return JSON.stringify([def.effect, def.triggered.filter((ability) => (ability.trigger as { who?: unknown }).who === "self").map((ability) => ability.effect)]).includes('"search-library"');
}

/** The most times a turn a loop is gone round for its mana alone, and the
 * moves looked at for the way round again. */
const MANA_LOOPS_A_TURN = 12;
/** What one time round alone counts for of those, where the engine has no
 * repeat to offer: Pitiless Plunderer's loop comes back to where it was only
 * once every land is tapped. */
const ONE_ROUND = 0.25;
const LOOP_AGAIN_NODES = 250;

/** The most things a turn bought with that mana: the others at the table
 * watch each one resolve. */
const MOST_BOUGHT = 80;

/** A loop gone round for its mana: on which `turn`, how many `times`, and who
 * spends it (`spendLoopMana`), `null` once nothing is left worth paying for,
 * with the phase that was in. Its `combo`, the combo's cards by name
 * (`pieces`), what the loop itself casts and activates (`moves`:
 * {@link loopMove}) and the kinds of mana it `made`. */
interface ManaLoops {
  readonly turn: number;
  times: number;
  bought: number;
  spender: EndlessManaController | null;
  spentIn: string | null;
  readonly combo: SpellbookCombo | null;
  readonly pieces: ReadonlySet<string>;
  readonly moves: ReadonlySet<string>;
  readonly made: readonly ManaUnit[];
  /** The abilities that weren't the same again (`sameAgain`). */
  readonly asked: Set<string>;
  /** The time the spending has taken. */
  ms: number;
}
const NO_MANA_LOOP = (turn: number): ManaLoops => ({ turn, times: 0, bought: 0, spender: null, spentIn: null, combo: null, pieces: new Set(), moves: new Set(), made: [], asked: new Set(), ms: 0 });

/** The mana kept floating for the loop to begin again with: Rings of
 * Brighthearth's goes round on five. */
const LOOP_STARTS_WITH = 10;

/** What a move of a loop, or an offer of one, is by the cards' names: the spell
 * it casts, or the ability it activates; `null` for any other. */
function loopMove(state: GameState, move: Action | LegalAction): string | null {
  const { card, source, abilityIndex } = move as { readonly card?: ObjectId; readonly source?: ObjectId; readonly abilityIndex?: number };
  const id = card ?? source;
  const name = id === undefined ? undefined : state.objects[id]?.cardName;
  return name === undefined ? null : `${name}#${abilityIndex ?? "cast"}`;
}

/** The most cards a choice made while that mana is spent is put to v1 with:
 * more is a search of the library, worth the search's own look. */
const SMALL_CHOICE = 12;

/** The most times an ability is counted on to be activated again as it was
 * (`sameAgain`), and the most moves of ours one time takes to resolve. */
const MAX_SAME_AGAIN = 200;
const STEPS_TO_RESOLVE = 12;

/** How many decisions' time a turn's spending of a loop's mana may take. */
const SPENDING_BUDGETS = 20;

/** The least a decision may take once its turn's allowance is all but gone
 * (`EvalBotOptions.turnBudgetMs`): v1's answer and passing, weighed, on any
 * board but the widest. */
const LEAST_ALLOWED_MS = 50;

/** How many times over a seat may take its own turn's allowance before it
 * starts nothing more in it (`EvalBotController.turnIsUp`). */
const TURN_IS_UP = 2;

/** What a move plays, for `comboDraws`: the card cast or the ability. */
const drawKey = (action: Action): string =>
  action.type === "cast-spell"
    ? `cast:${action.card}`
    : action.type === "activate-ability"
      ? `ability:${action.source}:${action.abilityIndex}`
      : action.type;

/** `drawKey` for an offer. */
const legalDrawKey = (legal: LegalAction): string =>
  legal.kind === "cast-spell"
    ? `cast:${legal.card}`
    : legal.kind === "activate-ability"
      ? `ability:${legal.source}:${legal.abilityIndex}`
      : legal.kind;

const audit = (kind: DecisionAudit["kind"], budget: SearchBudget | null, via = "search"): DecisionAudit => ({
  kind,
  simulations: budget?.simulations ?? 0,
  ms: budget?.ms ?? 0,
  via,
  expired: budget !== null && budget.until !== Infinity && budget.now() >= budget.until,
  cut: budget?.cut ?? false,
});

/** Structural equality, for spotting v1's chosen action among the enumerated
 * candidates. An `Action` is a plain JSON-able record whose keys are built in
 * a fixed order by `candidateActions`, so comparing serialisations is exact
 * here and far simpler than a per-variant comparison. */
const sameAction = (a: Action, b: Action): boolean => JSON.stringify(a) === JSON.stringify(b);

const DEFAULT_MAX_SIMULATIONS = 200;

/** The wall-clock budget a live room gives each bot decision
 * (`timeBudgetMs`), in milliseconds: the one figure `server/src/room.ts`
 * seats bots with and the measuring scripts default to (`bot:behaviour`,
 * `bot:timings`), so a measurement "at the live budget" can't drift from it. */
export const LIVE_BOT_BUDGET_MS = 1000;

/** How far past our life the swing back may read and still be doubted
 * (`nearlyDeadGuard`): a quarter of our life, and at least this many. */
const NEARLY_DEAD = { share: 0.25, points: 3 } as const;

type DeclareAttackersLegal = Extract<LegalAction, { kind: "declare-attackers" }>;

/** What a priority decision on our own turn must not spend
 * (`crackbackGuard`): blockers the crackback needs home, read with or
 * without `crackbackGrowth` (`grown`), or, dead on the board whatever stays
 * home, the out it holds in hand (`outs`). */
interface TapGuard {
  readonly grown: boolean;
  /** `crackbackLethal`'s reading: `false` when even nothing tapped reads
   * lethal cautiously, so every tap would. */
  readonly cautious: boolean;
  readonly outs?: true;
  /** Dead on the board (`nearlyDeadGuard`): the damage that gets through as
   * it stands, which no play may add to. */
  readonly through?: number;
  /** Dead on the board to the opponents' swings added up, and not to each of
   * them alone: the ones whose swing alone kills as it stands
   * (`opponentsLethalAlone`). No play may add to them. */
  readonly alone?: readonly PlayerId[];
  /** With `outs`: the opponents whose boards alone have us dead, who swing
   * with everything in every swing back this decision plays, and what the
   * board is worth to us after theirs when we pass and answer with the out
   * (`evaluateState`). A play is held to that end (`OUT_KEPT_MARGIN`). */
  readonly swingers?: readonly PlayerId[];
  readonly passEnd?: number;
}

/** How far below the pass's swing back a play's may end, dead on the board
 * with an out in hand, before it reads as having spent the out
 * (`tapsIntoCrackback`): about a small creature. Living through the swing
 * was the whole test, and at 10 life in front of four 6/4s Fall from Favor
 * on one of them passed it on chump blocks, three creatures gone, where
 * Aetherize held sent all four home (the tooling precons, 2026-11-16; the
 * `outs` probe's board). */
const OUT_KEPT_MARGIN = 2;
type DeclareBlockersLegal = Extract<LegalAction, { kind: "declare-blockers" }>;

/** An attack that would leave us dead to the crackback scores below every safe
 * one, while still ordering the unsafe ones among themselves. */
export const UNSAFE = -1e8;

/** The most creatures a crew is chosen from by trying every set of them
 * (`crewPick`): four thousand sets. */
const CREW_CHOICES = 12;

/** Menace blocker pairs tried per attacker — pairs are quadratic in the
 * blockers, and the first few cover what matters. */
const MAX_MENACE_PAIRS = 6;

/** Double blocks tried per attacker, for the same reason — see
 * `declareBlockers`. */
const MAX_GANG_PAIRS = 6;

/** Whether every player `action` targets is `player` (no player targets
 * counts) — a cantrip aimed at its caster. */
function aimedOnlyAt(action: Action, player: PlayerId): boolean {
  const targets = action.type === "cast-spell" ? (action.targets ?? []) : [];
  return targets.every((t) => t === null || t.kind !== "player" || t.player === player);
}

/**
 * Moves simulated per round of a combat climb. A combat simulation is far
 * dearer than a priority one — it runs blocks, damage and every trigger on
 * what is often the widest board of the game — and a four-player block with
 * 19 attackers and 5 blockers took 4s simulating every pair. Moves are ranked
 * by cheap arithmetic first and only the most promising are simulated.
 */
const MOVES_PER_ROUND = 8;
/** Of those, the most kept for a first block on an attacker with none
 * (`declareBlockers`), and what puts them ahead of the rest. */
const FRESH_BLOCKS = 4;
const TRIED_FIRST = 1e3;

/** The most ways to block a board may have for all of them to be added up
 * and the likeliest played out (`block-order.ts`), and how many of those are,
 * beside v1's: on 427 kept boards the best of sixteen came 0.01 points short
 * of the best there was, of twelve 0.03 and of eight 0.23. */
const EVERY_BLOCK = 256;
const BLOCKS_TRIED = 15;

/** Simulations each defender's own block search gets where a wide attack is
 * checked against it (`declareAttackersSearched`): enough for its climb from
 * v1's blocks on a board of a dozen attackers. */
const REAL_BLOCK_SIMULATIONS = 24;
/** The steps of our own turn before our attack is declared. */
const OUR_ATTACK_TO_COME: ReadonlySet<string> = new Set(["untap", "upkeep", "draw", "precombat-main", "begin-combat"]);
/** The attack search our own seat makes in a rollout
 * (`RealAttacksController`). */
const REAL_ATTACK_SIMULATIONS = 12;

/** How many fillings (targets, modes) of each spell our own seat tries as an
 * answer in a simulated swing back (`AnsweringSeat`), in the order the
 * candidates come: the ones aimed best first. */
const ANSWER_FILLINGS = 3;

/** How far below its predicted score an attack may come out against the real
 * blocks and still be declared unasked (`declareAttackersSearched`): the
 * evaluation's points, about a fifth of a card. */
const REAL_BLOCK_SLACK = 1;

/** What those the attack left home must add against the real blocks to join
 * it: about a card. The real blocks are a guess too, and what stays home is
 * worth more than its count: at WAMFR turn 48, for the user's four attackers at
 * the leader, a fifth was two points better by the score, and played on over 31
 * deals 51 ± 7 points of win chance worse (2026-12-28). */
const WORTH_JOINING = 5;

/** When the real blocks beat the prediction, how many "the same attack
 * without this attacker" are tried beside no attack: the attackers the
 * estimate likes least. Each is a block search per defender. */
const REAL_BLOCK_VARIANTS = 4;

/** What an attack scores, in points of life, for each opponent past the first
 * it sends attackers at (the user, 2026-10-07: "Bot should attempt to spread out attackers").
 * Small: it decides a near tie — two open opponents, or commander damage
 * tipping it by a fraction (capture HB5MR t20) — and loses to a real
 * difference, damage that puts a player in danger or a blow at the leader. */
const SPREAD_BONUS = 1;

/** How many points ahead one of the two opponents left has to be for the kill
 * on the other to wait (`atTheLeader`), by the score of each as we see it.
 * Played on to the end over the same deals, v2 in every seat (2026-12-23), the
 * best attack at the leader won 16 ± 5 points of win chance more than the kill
 * at 42 of them in kept games with 20 or more between the two, and 10 ± 4 at 89
 * in fresh games with 30 or more, no less where we were far ahead ourselves.
 * With less than 20 the kill is right (8 ± 7, 20 kills). 30 for an evening,
 * and 20 by the user's word, whose capture WAMFR turn 48 lies between them. An
 * attack at the one behind that doesn't kill them stays: at 44, going at the
 * leader instead was 4.5 ± 3.0 worse. */
const LEADER_FIRST = 20;

/** The least the attack at the leader has to be worth over none, in points,
 * for that kill to wait: some three damage, and no bare trade. Tifa Lockhart,
 * who would have killed the one, went at the other to be traded for its
 * blocker (63DN3-1 turn 19, 2026-12-31). */
const LEADER_HIT = 1.5;

/** How much worse the turn an answer leaves us has to be than the one without
 * it for the answer to go unmade (`keepsTheTurn`): two lines planned apart
 * differ by a point or two for nothing. */
const TURN_KEPT_MARGIN = 3;

/** How much of the damage of an attack at the leader may be sent at the weaker
 * of the two instead, where it kills them (`finishedBeside`). Taking all of it
 * is the kill that waits. */
const FINISH_SHARE = 0.25;

/** The life and the library an exploit for cards is taken above, unsearched
 * (`exploitsForCards`): the payoffs cost up to 2 life and draw two. */
const EXPLOIT_LIFE = 10;
const EXPLOIT_LIBRARY = 15;

/** The most a card's trigger is aimed at its own kind in a turn
 * (`notItselfForever`). */
const SELF_AIMED_MOST = 8;

/** The creatures a trigger that makes one bigger is tried on
 * (`byTheirBlocks`). */
const MOST_GROWN = 5;

/** The time, in milliseconds, for asking whether a cast nothing had the time
 * to score taps what the swing back needs home (`unsearched`). */
const UNSCORED_ASKED_MS = 200;

/** How far under passing an equip that is due may score and still be made
 * (`isEquipDue`): what an Equipment gives is often nothing the evaluation can
 * price, a point or so for its mana. */
const EQUIP_DUE_WITHIN = 2;

/** And how far under it any other play that is due may be (`lastPassFallback`):
 * the card a suspend puts where the evaluation doesn't look is three points.
 * Past this it costs the turn something: the mana of what we go on to cast
 * after a pass, or of an answer kept in hand. */
const DUE_WITHIN = 8;

/** How many creatures nothing can block are tried in an attack that scores no
 * better for them (`attackClimbed`). */
const FREE_HITS_TRIED = 8;

/** `state` with the creatures `attackers` sends tapped, those of a token stack
 * it leaves at home still untapped. */
function sentAway(state: GameState, attackers: readonly AttackerDeclaration[]): GameState {
  const objects = { ...state.objects };
  for (const { attacker, count } of attackers) {
    const object = objects[attacker];
    if (object === undefined) continue;
    const left = count === undefined ? 0 : (object.stackCount ?? 1) - count;
    objects[attacker] = left > 0 ? { ...object, stackCount: left } : { ...object, tapped: true };
  }
  return { ...state, objects };
}

/** Whether a creature has a {T} ability of its own, which attacking uses up. */
function tapsForMore(state: GameState, registry: CardRegistry, id: ObjectId): boolean {
  const object = state.objects[id];
  return object !== undefined && (textOf(registry, object)?.activated.some((a) => a.cost.tap === true) ?? false);
}

/** What each life an attack takes is worth beside what the evaluation has for
 * it, with no swing back to fear (`declareAttackers`). */
const CHIP_DAMAGE = 0.15;

/** The share of a decision's time a dig still in hand may take to look for a
 * win (`digForTheWin`): the search of everything else comes after it. */
const DIG_SHARE = 0.25;

/** The share of each of our creatures an attack loses that the players left
 * out of the combat gain on us, at a table of `players` still in the game:
 * none head to head, half at three, two-thirds at four — the opponents
 * outside the fight, over all of them. */
export function bystanderShare(players: number): number {
  return players <= 2 ? 0 : (players - 2) / (players - 1);
}

/** Two scores this close are a tie: the same end state reached by a
 * different order of floating-point sums. */
export const TIE = 1e-9;
/** How much better the board our turn leaves must be to choose between moves
 * the opponents' turns make alike: a point of loyalty. */
const BETTER_BEFORE = 0.5;

/** The most sacrifices tried for one offer whose effect reads the sacrifice
 * (`withSacrificeChoices`): each is a simulation. */
const MAX_SACRIFICE_CHOICES = 5;

/** How many of the planner's best lines are checked against the crackback
 * (`lineSafe`) before the one-move answer stands: each check is a simulation
 * a step, paid only where a tap could be lethal. */
const PLAN_SAFE_LINES = 6;

/** The most abilities of a permanent a planned line casts that are tried for
 * a draw (`toADraw`). */
const DRAW_TRIES = 8;

/** The most orders of a line tried with its draw put ahead (`drawFirst`):
 * most are refused at the first step or two. */
const DRAW_ORDERS = 7;

/** Choices of none, one or two of the numbers below `n`, never all of them:
 * the smallest first, and of one size the latest numbers first. With three
 * numbers that is every choice there is, and with more it is past
 * `DRAW_ORDERS` already. */
function fewestFirst(n: number): readonly (readonly number[])[] {
  const latest = Array.from({ length: n }, (_, i) => n - 1 - i);
  const pairs = latest.flatMap((j) => latest.filter((i) => i < j).map((i) => [i, j]));
  return [[], ...latest.map((i) => [i]), ...pairs].filter((few) => few.length < n);
}

/** The lines of a turn planned from the land on that `beforeTheLand` tries
 * again with the land after their moves. */
const LAND_TRIES = 6;

/** A payoff and the line it leads (`payoffLed`, `payoffAhead`). */
interface PayoffLine {
  readonly offer: Action;
  readonly line: PlannedLine;
}
/** The most moves at a creature of ours tried with our own shroud taken off it
 * (`pastOurShroud`), the dearest cards first: a replayed line each. */
const SHROUD_TRIES = 4;
/** Whether one of `action`'s targets is `id`. */
const aimsAt = (action: Extract<Action, { type: "cast-spell" | "activate-ability" }>, id: ObjectId): boolean =>
  (action.targets ?? []).some((target) => target?.kind === "object" && target.object === id);
/** The better of two such lines, the first at a tie. */
const betterLed = (a: PayoffLine | null, b: PayoffLine | null): PayoffLine | null =>
  a === null || (b !== null && b.line.value > a.line.value + TIE) ? b : a;

/** Under `payoffReading`, how many casts are put behind a payoff and the best
 * move it pays for (`payoffAhead`). */
const PAYOFF_FED_MOST = 3;
/** Under `payoffReading`, how many payoffs outside the planned line are each
 * tried ahead of the card that feeds them: a replayed line or two apiece. */
const PAYOFF_READING_TRIES = 3;
/** And in how many other ways the card it pays for is tried where the mana
 * the payoff leaves isn't enough (`payoffAhead`). */
const PAYOFF_OTHER_WAYS = 3;

/** What a creature is worth to the evaluation, roughly: its creature, power
 * and toughness terms. Only used to rank moves, never to choose one. The
 * `power` term counts combat damage (`features.ts`), so this does too: under
 * Felothar the Steadfast a 0/5 wall is worth its 5. */
const creatureValue = (c: CombatCreature, w: EvalWeights): number =>
  w.creatures + w.power * Math.max(0, c.damage) + w.toughness * Math.max(0, c.toughness);

/** Up to this many attackers able to hit one opponent, `alphaStrike` tries
 * every subset for the cheapest kill (2^10 lethality checks); past it, a
 * greedy pick. */
const EXACT_KILL_POOL = 10;

/** Every order of `items` — few: the opponents at one table. */
function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) =>
    permutations(items.filter((_, j) => j !== i)).map((rest) => [item, ...rest]),
  );
}

/**
 * Greedy local search: from `start`, repeatedly simulate the most promising
 * neighbours (by `estimate`) and move to the best one that beats where we are,
 * until none does or `budget` simulations are spent. Returns the best
 * declaration found and its score.
 */
function hillClimb<T>(
  start: readonly T[],
  neighbours: (current: readonly T[]) => { next: T[]; estimate: number }[],
  score: (declaration: readonly T[]) => number | null,
  budget: SearchBudget,
): [T[], number] {
  let current = [...start];
  budget.left -= 1;
  let currentScore = timed(budget, () => score(current)) ?? -Infinity;
  while (!spent(budget)) {
    const ranked = neighbours(current)
      .sort((a, b) => b.estimate - a.estimate)
      .slice(0, MOVES_PER_ROUND);
    let step: T[] | null = null;
    let stepScore = currentScore;
    for (const { next } of ranked) {
      if (spent(budget)) break;
      budget.left -= 1;
      const value = timed(budget, () => score(next));
      if (value !== null && value > stepScore) {
        step = next;
        stepScore = value;
      }
    }
    if (step === null) break;
    current = step;
    currentScore = stepScore;
  }
  return [current, currentScore];
}

/**
 * Rollouts one top-level decision may spend, and — separately — what every one
 * of those rollouts may spend on decisions *inside* it. Both are small because
 * they multiply: Windreader Sphinx ("whenever a creature with flying attacks,
 * you may draw a card") on a board of flyers raised a "you may" per attacker,
 * each rollout contained the rest of them, and with a 200-rollout budget and
 * 16 per nested decision one of those answers took 11.5s. Two nested rollouts
 * is exactly enough to accept or decline a "you may", the case the nesting is
 * for; Flameblast Dragon (a target, then "you may pay {X}{R}") still took
 * 4.9s on a four-player board at 16 and 4.
 */
const DECISION_ROLLOUTS = 12;
const NESTED_DECISION_ROLLOUTS = 2;

/**
 * How much better paying has to score than v1's "decline, the mana is a
 * spell's" (`payingCostsASpell`) for the search to pay anyway
 * (`EvalBotController.decide`), for each mana of the spells declining keeps
 * castable (`manaDeclinedFor`): a point and a half, about what a spell on
 * the battlefield scores over one in hand (a Rumbling Baloth, 5.2 for four).
 * The rollouts pass our own seat, so they never see those spells and price
 * the payment as free; what they do see is what declining costs. Under the
 * margin v1's answer stands (Smothering Tithe's Treasure for an opponent,
 * half a point); over it, declining costs more than the spells' delay (a 4/4
 * sacrificed to its echo for a two-drop, 12 against 3).
 *
 * By the mana and not a flat margin: at three points whatever the spell, a
 * bot at 13 life paid Mana Vault's {4} to be spared its 1 damage (which the
 * opponents' boards made 4 points) and had its nine-mana commander left in
 * the command zone (a strong-deck game judged against the old answer,
 * 2026-11-15).
 */
const KEPT_PER_MANA = 1.5;

/**
 * What putting `chosen` onto the battlefield from our own hand for free
 * saves (Selvala's Stampede's free votes, Elvish Piper): the mana each card
 * would cost to cast, at `KEPT_PER_MANA` a mana. The rollouts end before
 * that mana would be spent, so to them a card left in hand cost nothing to
 * cast later: Wastes and two Craw Wurms put down outscored three Wurms,
 * 85.8 to 85.0, a seventh land read as worth more than six mana (2026-12-20).
 * Cards from anywhere but our hand are left to the evaluation.
 */
function freePutPremium(state: GameState, cards: CardRegistry, me: PlayerId, chosen: readonly ObjectId[]): number {
  let mana = 0;
  for (const id of chosen) {
    const object = state.objects[id];
    if (object === undefined || object.zone !== "hand" || object.owner !== me) continue;
    const name = printedCardName(object);
    const cost = cards.has(name) ? cards.get(name).manaCost : null;
    if (cost !== null && cost !== undefined) mana += manaValue(parseManaCost(cost));
  }
  return KEPT_PER_MANA * mana;
}

/** `TurnPlanLimits` for a plan (`planLines`): moves in a line, lines kept at
 * each depth, and simulations by default (`EvalBotOptions.planSimulations`). */
const PLAN_DEPTH = 5;
const PLAN_BEAM = 3;
const DEFAULT_PLAN_SIMULATIONS = 48;

/** Under `plan: "next-turn"`, the first moves whose best lines are played on
 * through our next turn: the best few. A margin on this turn's score was
 * tried first and was wrong: Bolting the face of a player at 6 scored 15
 * under Bolting his Grizzly Bears (they still threaten us at 3), and the
 * second Bolt next turn made it the win. */
const PLAN_REFINE_LINES = 3;

/** The most casts a plan starts a line with for what they enable
 * (`EvalBotController.enablers`). */
const MOST_ENABLERS = 2;

/** The most cards still in hand tried on the mana of a rock put ahead of a
 * line (`rocksFirst`), best first. */
const ROCK_FEEDS = 4;

/** The most plays tried for a kill they open (`killOpened`), the likeliest
 * first; how many of one card's or ability's targets; the share of a
 * decision's time they may take; and the simulations the rest of the turn
 * after a found one is planned with (`withTheRest`). */
const KILL_OPENERS = 16;
const KILL_TARGETS = 3;
const KILL_SHARE = 0.35;
const KILL_REST = 24;
/** How much of the damage an attack is short of a kill by one play has to add
 * for it to be tried after another (`killOpened`), and the most others tried. */
const KILL_MOST_OF_IT = 0.4;
const KILL_BEFORE = 16;

/** Whether `def` is an artifact that gives back its cost in mana the turn it
 * is cast: untapped as it enters, and no creature, which would wait a turn. */
function paysForItself(def: CardDefinition): boolean {
  if (!def.types.includes("artifact") || def.types.includes("creature") || def.manaCost === null) return false;
  if (def.static.some((s) => s.replacement?.event === "enters-battlefield" && s.replacement.tapped === true)) return false;
  const made = manaPerTurn(def);
  return made > 0 && made >= manaValue(parseManaCost(def.manaCost)) && !makesManaByCounters(def);
}

/** Whether a plan step is `action`. */
function sameStep(step: PlanStep | undefined, action: Action): boolean {
  if (step === undefined) return false;
  if (step === "combat") return action.type === "pass-priority";
  return JSON.stringify(step) === JSON.stringify(action);
}

/**
 * The decisions a rollout searches when it meets them (`DecisionRolloutController`):
 * a "you may" — a modal choice, which is how the engine asks one — and a "you
 * may cast", the yes-or-no answers the nesting is for. Anything else inside a
 * rollout (a trigger's target, a card from a zone, a sacrifice) takes v1's
 * answer, as every priority rollout's decisions do. Searched, they were the
 * dearer half of decision search: a Mayhem Devil ping inside each of a ping's
 * rollouts was searched again, and nested decisions took 23% of one
 * four-player game's bot time against the top-level ones' 19% (2026-10-14).
 */
const NESTED_DECISION_KINDS: ReadonlySet<string> = new Set(["choose-modes", "cast-now"]);

/** How much better leaving a commander in the graveyard must score than the
 * command zone (`commanderToGraveyard`): a whole point, against the 0.05 a
 * graveyard card is worth. */
const COMMANDER_STAYS_MARGIN = 1;

/**
 * `ids` in the order a decision's candidates are drawn from, most valuable
 * first: as given (by mana value) but for a discard from our own hand, which
 * is tried from the cards least worth keeping (`hand-worth.ts`'s
 * `mostWorthKeepingFirst`, the hand read as `withHandReadForKeeps` has the
 * search read it).
 */
/**
 * Whether `me` is asked a plain "you may add mana": one mode, take it or
 * not, no cost of any kind, nothing on declining, and the mode nothing but
 * mana for `me` — no pain, no rider, no follow-up.
 */
function freeManaOffered(state: GameState, me: PlayerId): boolean {
  const asked = state.awaiting;
  if (asked?.kind !== "choose-modes" || asked.player !== me || (asked.modesController ?? asked.player) !== me) return false;
  if (asked.minModes !== 0 || asked.maxModes !== 1 || asked.modes.length !== 1 || asked.guess !== undefined) return false;
  if (asked.cost !== undefined || asked.costLife !== undefined || asked.costEnergy !== undefined) return false;
  if (asked.onDecline !== undefined || asked.modes[0].cost !== undefined) return false;
  const effect = asked.modes[0].effect;
  return (
    effect.kind === "add-mana" &&
    effect.painToController === undefined &&
    effect.also === undefined &&
    effect.first === undefined
  );
}

/** A triggered ability on the stack as `holdPass`'s "the same trigger again"
 * compares it — its source, which ability, its controller and targets — or
 * `null` for anything else (a spell, an activation, a gone object). */
/** Whether a sweep of `effect`'s destroys every creature: a `destroy-all`
 * whose filter is creatures with nothing narrower. */
function destroysAllCreatures(effect: EffectSpec | null | undefined): boolean {
  return sweepsOf(effect).some(
    (sweep) =>
      sweep.kind === "destroy-all" &&
      sweep.controlledByTarget === undefined &&
      sweep.filter.type === "creature" &&
      Object.keys(sweep.filter).length === 1,
  );
}

function triggerShape(state: GameState, id: ObjectId | undefined): string | null {
  const object = id === undefined ? undefined : state.objects[id];
  if (object === undefined || object.kind !== "ability" || object.abilityKind !== "triggered") return null;
  return JSON.stringify([object.sourceObjectId, object.cardName, object.abilityIndex, object.controller, object.targets]);
}

/** Our own side of the table, for `holdPass`: our player record (life,
 * counters, the size of its mana pool), our hand, and each permanent we control with its
 * tapped state, damage, counters and stack size. */
function ourSide(state: GameState, me: PlayerId): string {
  const permanents = state.zones.shared.battlefield.flatMap((id) => {
    const o = state.objects[id];
    return o === undefined || o.controller !== me ? [] : [[id, o.tapped, o.damageMarked, o.counters, o.stackCount ?? 1]];
  });
  // The pool by its size: it only changes by mana added or spent, and a
  // combo's pool runs to hundreds of thousands of units.
  const player = state.players[me];
  return JSON.stringify([{ ...player, manaPool: poolSize(player?.manaPool ?? []) }, state.zones.perPlayer[me]?.hand ?? [], permanents]);
}

function keepFirst(
  state: GameState,
  cards: CardRegistry,
  weights: EvalWeights,
  me: PlayerId,
  ids: ObjectId[],
): ObjectId[] {
  // Our own things to exile from several zones (`exile-from-zones`): the
  // permanents first, the card asking first of them (Lich's Mastery), then
  // the hand as a discard reads it, the graveyard last — so the candidates,
  // tried least valuable first, give up the graveyard, then the hand.
  if (state.awaiting?.kind === "choose-from-zone" && state.awaiting.acrossZones === true) {
    const zone = (id: ObjectId): string | undefined => state.objects[id]?.zone;
    const source = state.decisionSource?.object;
    const hand = ids.filter((id) => zone(id) === "hand");
    return [
      ...ids.filter((id) => id === source),
      ...ids.filter((id) => zone(id) === "battlefield" && id !== source),
      ...(hand.length > 0 ? keepFirstInHand(state, cards, weights, me, hand) : []),
      ...ids.filter((id) => zone(id) !== "battlefield" && zone(id) !== "hand"),
    ];
  }
  if (state.awaiting?.kind !== "discard") return ids;
  return keepFirstInHand(state, cards, weights, me, ids);
}

/** `ids`, cards in our hand, the ones most worth keeping first — see
 * `keepFirst`. */
function keepFirstInHand(
  state: GameState,
  cards: CardRegistry,
  weights: EvalWeights,
  me: PlayerId,
  ids: ObjectId[],
): ObjectId[] {
  const hand = new Set(state.zones.perPlayer[me]?.hand ?? []);
  if (!ids.every((id) => hand.has(id))) return ids;
  const lands = landsOut(state, cards, me);
  const opponents = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost).length;
  const ordered = mostWorthKeepingFirst(state, cards, me, ids, lands, weights.landCap, (def) =>
    worthKeeping(cards, def, opponents),
  );
  // Under a threat that ends us (`answersToKeep`), the answers first.
  const keep = answersToKeep(state, cards, weights, me, ids);
  if (keep.size === 0) return ordered;
  return [...ordered.filter((id) => keep.has(id)), ...ordered.filter((id) => !keep.has(id))];
}

/**
 * The cards of `ids` (our hand) to keep through a discard because they answer
 * what ends us next turn: removal and answers (`isRemoval`, `isAnswer`,
 * `answersAPermanent`), while we're dead to the swing back or an opponent's
 * commander is one hit from 21 commander damage on us; otherwise none.
 *
 * The evaluation reads such a card as interaction beside the hand's
 * creatures, so a discard to hand size threw it away: Dromoka's bot drew 20
 * off Shamanic Revelation and discarded 18, Beast Within among them, with
 * Queen Marchesa at 18 commander damage; equipped with Sword of Hearth and
 * Home (protection from its colours) she killed it next turn at 47 life
 * (kept game S9HYT-1, turn 25, 2026-12-07). The commander's half is there
 * because the crackback read her as blocked: the Sword went on her the
 * next turn, and an Equipment moved, an evasion granted or a blocker
 * removed is all one hit needs.
 */
function answersToKeep(
  state: GameState,
  cards: CardRegistry,
  weights: EvalWeights,
  me: PlayerId,
  ids: readonly ObjectId[],
): Set<ObjectId> {
  const answers = ids.filter((id) => {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !cards.has(name)) return false;
    const def = cards.get(name);
    return isRemoval(def) || isAnswer(def) || answersAPermanent(def);
  });
  if (answers.length === 0) return new Set();
  const taken = state.players[me]?.commanderDamageTaken ?? {};
  const commanderOneHitAway = state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object === undefined || !object.isCommander || object.controller === me) return false;
    const hit = hitsFor(state, cards, id);
    return hit > 0 && (taken[id] ?? 0) + hit >= COMMANDER_DAMAGE_LETHAL;
  });
  if (!commanderOneHitAway && !crackbackLethal(state, cards, me, weights)) return new Set();
  return new Set(answers);
}

/** A discard of our own hand's candidates cut to those that keep every card
 * {@link answersToKeep} names, when any do; otherwise as they were. */
function keepingAnswers(state: GameState, cards: CardRegistry, weights: EvalWeights, me: PlayerId, candidates: readonly Action[]): readonly Action[] {
  const asked = state.awaiting;
  if (asked?.kind !== "discard" || asked.player !== me) return candidates;
  const hand = state.zones.perPlayer[me]?.hand ?? [];
  const keep = answersToKeep(state, cards, weights, me, hand);
  if (keep.size === 0) return candidates;
  const keeping = candidates.filter((a) => a.type !== "discard" || !a.cards.some((id) => keep.has(id)));
  return keeping.length > 0 ? keeping : candidates;
}

/**
 * The best answer to the decision pending in `view`, by playing each candidate
 * out to `horizon` and scoring it. Ties keep `inherited` — v1's answer — so a
 * search only ever changes an answer it can see is better.
 *
 * `selfFor` plays our own seat in each rollout (a fresh one per candidate, so
 * every candidate gets the same nested budget). At the top level it's a
 * {@link DecisionRolloutController}, so a decision that leads straight into
 * another is judged by what we'd really answer next: a trigger's target is
 * worth nothing if the "you may" after it is declined, which is exactly what
 * v1 would do.
 *
 * `keptBy` is how much better than `inherited` another answer has to score
 * to replace it: 0 for a search, and a margin where v1's answer rests on
 * something the rollouts can't see (`KEPT_PER_MANA`, `EvalBotController.decide`).
 */
/** `legal` without the players who have protection from `me` as defenders
 * (`playerProtectedFrom`): nothing `me` controls can damage them. A
 * planeswalker of theirs is still one. */
function reachableDefenders(state: GameState, me: PlayerId, legal: DeclareAttackersLegal): DeclareAttackersLegal {
  const shut = (d: PlayerId | ObjectId): boolean =>
    state.players[d as PlayerId] !== undefined && playerProtectedFrom(state, d as PlayerId, me);
  if (!legal.defenders.some(shut)) return legal;
  return {
    ...legal,
    defenders: legal.defenders.filter((d) => !shut(d)),
    defendersFor: Object.fromEntries(
      Object.entries(legal.defendersFor).map(([attacker, options]) => [attacker, options.filter((d) => !shut(d))]),
    ) as DeclareAttackersLegal["defendersFor"],
  };
}

/** What an answer that leaves us dead to the swing back scores below every
 * answer that doesn't (`bestDecision`). Half a lost game, and so still above
 * one: exposed next turn beats dead this turn. (An attack's `UNSAFE` is a
 * hundred lost games, among declarations none of which loses on the spot.) */
export const OPEN_ANSWER = -5e5;

/** What a priority candidate that takes us out of a board we are dead on
 * scores above every one that doesn't (`EvalBotController.score`): half a
 * won game, so below a win and above any position. */
export const ESCAPES = 5e5;

/** Whether `me`, still in a game still going, is dead to the opponents'
 * swing back on `state` as it shows: the crackback with its weights and
 * margin, without `crackbackGrowth` (`EvalBotController.crackbackLethal`,
 * ungrown, for a caller that is no controller). Not in a turn of our own:
 * a rollout that has come round to it has played the opponents' attacks,
 * and what they could do after our turn is that turn's to answer. */
function openToCrackback(state: GameState, cards: CardRegistry, me: PlayerId, weights: EvalWeights): boolean {
  if (state.result.over || state.players[me]?.hasLost !== false) return false;
  if (state.turnOrder[state.turn.activePlayerIndex] === me) return false;
  return crackbackLethal(state, cards, me, weights);
}

/** The riot word `action` answers, where the pending decision is our riot
 * question — for `DecisionRolloutController.riotWord`. */
function riotWordOf(state: GameState, action: Action): string | undefined {
  const asked = state.awaiting;
  return asked?.kind === "choose-creature-type" && asked.riot === true && action.type === "choose-creature-type"
    ? action.creatureType
    : undefined;
}

/** Playouts a free "up to N" card choice gets on top of `DECISION_ROLLOUTS`,
 * spent growing the best single card it found one card at a time
 * ({@link growGain}). */
const GAIN_STEPS = 3;

/** The most permanents put in together that are chosen as a set
 * (`setsToEnter`), and the playouts such a choice is given: each card alone,
 * then the sets. Past four, what the sets differ by is little, and the best
 * single cards are grown as any free "up to N" is. */
const SET_MOST = 4;
const SET_PLAYOUTS = 80;

/**
 * The cards of a free "up to N onto the battlefield" worth choosing as a set
 * (Defense of the Heart), one of each name: `null` where the old way does, for
 * a choice of lands, of few cards or of many at once.
 */
function setsToEnter(view: ControllerView, cards: CardRegistry, legal: LegalAction | undefined, me: PlayerId): readonly ObjectId[] | null {
  if (!freeGain(legal, me) || legal.destination !== "battlefield" || legal.max > SET_MOST) return null;
  const named = new Map<string, ObjectId>();
  let spells = 0;
  for (const id of legal.eligible) {
    const name = view.state.objects[id]?.cardName;
    if (name === undefined || named.has(name) || entranceRow(cards, name) === undefined) continue;
    named.set(name, id);
    if (!cards.get(name).types.includes("land")) spells += 1;
  }
  return spells >= 3 && named.size > legal.max ? [...named.values()] : null;
}

/**
 * Whether a pending choice of cards only gains us something, so that taking
 * more of them is the usual answer: up to two or more of our own cards onto
 * our battlefield or into our hand, given up by nobody and paying for
 * nothing (Defense of the Heart's "up to two creature cards"). The
 * candidates `decisions/choose-from-zone.ts` lists run smallest first, and
 * past the single cards a 22-card search had room for only pairs holding the
 * one top-ranked card: the best single beat v1's pair, and a pair with it
 * was never tried (a live report, 2026-12-10, `docs/bot-misplays.md`).
 */
function freeGain(legal: LegalAction | undefined, me: PlayerId): legal is Extract<LegalAction, { kind: "choose-from-zone" }> {
  return (
    legal !== undefined &&
    legal.kind === "choose-from-zone" &&
    legal.max > 1 &&
    legal.eligible.length > 1 &&
    (legal.destination === "battlefield" || legal.destination === "hand") &&
    (legal.forPlayer === undefined || legal.forPlayer === me) &&
    legal.together === undefined &&
    legal.forCostOf === undefined &&
    legal.givesUp !== true &&
    legal.revealForChoice !== true &&
    legal.behold !== true &&
    legal.openingHand !== true &&
    legal.split !== true
  );
}

/** The most playouts a choice of one among many gets (`optionsOfOne`): the
 * answers a decision lists at most, choosing none and v1's own. */
const ONE_OF_MOST = 34;

/** What any copy of the card `id` has in common, where one would do as well
 * as another: a card in a library, a hand or a graveyard. `null` for anything
 * else. */
function anyCopyOf(state: GameState, id: ObjectId): string | null {
  const object = state.objects[id];
  if (object === undefined || (object.zone !== "library" && object.zone !== "hand" && object.zone !== "graveyard")) return null;
  return Object.keys(object.counters).length === 0 ? `${object.owner}:${object.zone}:${object.cardName}` : null;
}

/**
 * How many playouts a choice of one card or permanent needs for each to be
 * tried, copies of one card counted once; 0 for any other choice. Which one
 * is the whole question, and a dozen tried of a list dearest first left the
 * cheap ones out: Zur the Enchanter's search never came to All That Glitters,
 * the best of 15 to 22 by 5 to 52 points in eight of the kept games'
 * (2026-12-22). A choice of several has more answers than any count covers,
 * and its order is what serves it.
 */
function optionsOfOne(state: GameState, legal: LegalAction | undefined): number {
  if (legal === undefined || (legal.kind !== "choose-from-zone" && legal.kind !== "choose-permanents") || legal.max !== 1) return 0;
  return Math.min(ONE_OF_MOST, new Set(legal.eligible.map((id) => anyCopyOf(state, id) ?? id)).size + 2);
}

/**
 * `answers` without finding nothing, where `legal` searches our own library
 * for lands to put onto our battlefield: a land there is never worse than none.
 * One lucky draw in a rollout said it was, and Evolving Wilds was sacrificed
 * with twelve basics in the library for nothing (a person's turn played by the
 * bot, E8TXS-1 turn 32, 2026-12-21).
 */
function withALandFound(
  state: GameState,
  cards: CardRegistry,
  me: PlayerId,
  legal: LegalAction | undefined,
  answers: readonly Action[],
): readonly Action[] {
  if (legal?.kind !== "choose-from-zone" || legal.destination !== "battlefield" || legal.eligible.length === 0) return answers;
  if (legal.forPlayer !== undefined && legal.forPlayer !== me) return answers;
  const ours = legal.eligible.every((id) => {
    const card = state.objects[id];
    return card?.zone === "library" && card.owner === me && cards.has(card.cardName) && cards.get(card.cardName).types.includes("land");
  });
  return ours ? answers.filter((a) => a.type !== "choose-from-zone" || a.chosen.length > 0) : answers;
}

function bestDecision(
  view: ControllerView,
  inherited: Action,
  cards: CardRegistry,
  weights: EvalWeights,
  horizon: Horizon,
  rollout: RolloutPolicy,
  budget: SearchBudget,
  selfFor?: (action: Action) => PlayerController,
  trace?: EvalBotOptions["trace"],
  keptBy = 0,
  /** Another measure of an answer, in place of the rollout to `horizon`;
   * `undefined` leaves that answer to the rollout
   * (`EvalBotController.byTheTurnItLeaves`). */
  scoreBy?: (action: Action) => number | null | undefined,
  /** Filled with the answers scored as leaving us dead to the swing back
   * (`OPEN_ANSWER`), for the replay (`EvalBotController.lastOpenAnswers`). */
  opened?: Action[],
  /** The answers to play out for a decision whose module lists none (a
   * "you may cast": `HeuristicBotController.castNowAnswers`). */
  answers?: () => readonly Action[],
  onScore?: EvalBotOptions["onScore"],
  /** Answers that begin the death of a player this turn, each with the board
   * the rest of the turn spent on it leaves (`EvalBotController.finishers`). */
  finishers?: () => readonly { readonly action: Action; readonly after: GameState }[],
): Action {
  const me = view.player;
  if (inherited.player !== me || budget.left <= 1 || spent(budget)) return inherited;
  // A guess about a card we can't see: playing both answers out would read
  // the card itself. v1's answer is made from what we could know.
  if (view.state.awaiting?.kind === "choose-modes" && view.state.awaiting.guess !== undefined) return inherited;
  // Which of our creatures a blight's -1/-1 counters go on is a cost, and
  // v1 puts it where it costs least (`choosePermanents`). Searched, Soul
  // Immolation for eleven went on It That Betrays, 11/11, over a 4/2: both
  // lines ended two opponents, and the rollout's attack left one creature
  // more behind the bigger loss, 9 points. The Cursed Mirror that copied the
  // 11/11 and won came after, where no rollout looks (a person's turn played
  // by the bot, NHUCG-1 turn 37, again on 2026-12-20).
  if (view.state.awaiting?.kind === "choose-permanents" && view.state.awaiting.blight !== undefined) return inherited;
  const legal = view.legalActions().find((l) => l.kind !== "pass-priority");
  const listed =
    legal === undefined
      ? null
      : decisionCandidates(
          withComputedCache(() => aimOffer(view.state, cards, me, legal)),
          me,
          (ids) => keepFirst(view.state, cards, weights, me, byManaValue(view.state, cards, ids, me)),
          (id) => view.state.objects[id]?.controller,
          // Poison and rad counters are both bad to have (rad mills and
          // drains its player, rule 728.1): proliferate them only onto opponents.
          (player) => (view.state.players[player]?.counters.poison ?? 0) + (view.state.players[player]?.counters.rad ?? 0),
        );
  // A trigger's divided amount (Dragonlord Atarka's 5): each choice of two
  // targets or more with the shares worth trying, not the even split an
  // answer without a `division` is given.
  const divided =
    listed === null || legal === undefined
      ? (answers?.() ?? listed)
      : withComputedCache(() =>
          withCountsBetween(view.state, cards, me, withDivisions(view.state, cards, legal, listed), (ids) =>
            [...byManaValue(view.state, cards, ids, me)].reverse(),
          ),
        );
  // A discard keeps the answers to what ends us (`keepingAnswers`).
  const real = divided === null ? null : withALandFound(view.state, cards, me, legal, divided);
  const answersKept = real === null ? null : withComputedCache(() => keepingAnswers(view.state, cards, weights, me, real));
  // Nor a copy that would bury the game (`runaway-copies.ts`).
  const may = view.state.awaiting?.kind === "choose-permanents" ? new Set(withoutRunawayCopies(view.state, cards, me, view.state.awaiting.eligible)) : null;
  // Counters of ours moved "onto other creatures" (Forgotten Ancient) stay on
  // our side: six went to the leader's flier, which no rollout that ends with
  // our turn holds against it (a hunt game, p03 turn 33, 2026-12-24).
  const asked = view.state.awaiting;
  const staysOurs =
    asked?.kind === "choose-permanents" && asked.then.kind === "move-counters" && asked.then.counter === "+1/+1" && asked.then.from === "source"
      ? (id: ObjectId): boolean => view.state.objects[id]?.controller === me
      : null;
  const candidates =
    answersKept === null || (may === null && staysOurs === null)
      ? answersKept
      : answersKept.filter(
          (a) => a.type !== "choose-permanents" || a.permanents.every((id) => may?.has(id) !== false && staysOurs?.(id) !== false),
        );
  if (candidates === null || candidates.length === 0) return inherited;

  const score = (action: Action, shuffle = 0): number | null => {
    const value = played(action, shuffle);
    onScore?.(action, value);
    return value;
  };
  const played = (action: Action, shuffle: number): number | null => {
    budget.left -= 1;
    const other = scoreBy?.(action);
    if (other !== undefined) return other;
    // Another shuffle of what is shuffled after this, for a choice judged over
    // several (`chooseTogether`).
    const { rngState, dealtBy } = view.state;
    const state =
      shuffle === 0
        ? view.state
        : {
            ...view.state,
            rngState: (rngState + shuffle * 0x9e3779b9) >>> 0,
            ...(dealtBy === undefined ? {} : { dealtBy: `${dealtBy}:shuffle ${shuffle}` }),
          };
    const after = timed(budget, () =>
      simulateAction(state, cards, action, horizon, rollout, selfFor?.(action)),
    );
    trace?.(action, after);
    return after === null ? null : valued(action, after);
  };
  const valued = (action: Action, after: GameState): number => {
    // An answer is checked against the swing back as an attack or a tap is:
    // one that leaves us dead to the crackback on the board it ends on
    // scores below every answer that doesn't (`OPEN_ANSWER`). A creature
    // that enters unable to block, the blocker sacrificed, the removal aimed
    // past the attacker that kills us: a rollout that ends with our own turn
    // saw none of it. Where every answer leaves us dead it sorts nothing.
    const value = evaluateState(after, cards, me, weights);
    // An answer that kills us outright is no better than one that leaves us
    // dead to the swing back: without this it outranked them all, a lost
    // game's evaluation sitting far above `OPEN_ANSWER` (a random-deck game,
    // 2026-12-14: Kaervek the Merciless's seat at 8 life, dead to an Ulamog's
    // attack whatever it aimed at, aimed Kaervek's 7 damage at itself).
    if (after.players[me]?.hasLost === true) return OPEN_ANSWER + value;
    if (!openToCrackback(after, cards, me, weights)) return value;
    opened?.push(action);
    return OPEN_ANSWER + value;
  };
  // Where the answer is a removal's targets, what its aim is worth past the
  // evaluation (`aimPremium`): every candidate here is the same removal.
  // A free put from our hand, the mana it saves (`freePutPremium`).
  const aim = (action: Action): number =>
    legal !== undefined && legal.kind === "choose-targets" && action.type === "choose-targets"
      ? aimPremium(view.state, cards, weights, me, legal.cardName, action.targets)
      : legal !== undefined && legal.kind === "choose-from-zone" && legal.destination === "battlefield" && action.type === "choose-from-zone"
        ? freePutPremium(view.state, cards, me, action.chosen)
        : 0;
  // v1's discard throws away an answer a candidate keeps: not the baseline.
  const kept =
    candidates !== divided && inherited.type === "discard"
      ? answersToKeep(view.state, cards, weights, me, view.state.zones.perPlayer[me]?.hand ?? [])
      : null;
  const throwsAnswer = kept !== null && inherited.type === "discard" && inherited.cards.some((id) => kept.has(id));
  let best = throwsAnswer ? candidates[0] : inherited;
  const inheritedScore = throwsAnswer ? null : score(inherited);
  let bestScore = inheritedScore === null ? -Infinity : inheritedScore + keptBy + aim(inherited);
  const seen = new Set([JSON.stringify(inherited)]);
  // A free "up to N" keeps `GAIN_STEPS` playouts back to grow its best
  // single card (`decide` gave it them on top of the usual count).
  const gain = freeGain(legal, me);
  const reserve = gain ? GAIN_STEPS : 0;
  /** Each single card's score, for `growGain`. */
  const singles: { id: ObjectId; value: number }[] = [];
  /** Every answer's score, by its JSON. */
  const scoredValues = new Map<string, number>();
  /** The best answer wins the game this turn: it stands, as it was played out. */
  const won = (): boolean => wonThisTurn(bestScore, view.state.turn.number);
  // Permanents put in together are chosen for what they do together.
  const sets = setsToEnter(view, cards, legal, me);
  if (sets !== null && !won()) {
    const chosenOf = (members: readonly TargetRef[]): Action => ({
      type: "choose-from-zone",
      player: me,
      chosen: members.flatMap((m) => (m.kind === "object" ? [m.object] : [])),
    });
    const row = (ref: TargetRef) => {
      const name = ref.kind === "object" ? view.state.objects[ref.object]?.cardName : undefined;
      return name === undefined ? undefined : entranceRow(cards, name);
    };
    const play = (members: readonly TargetRef[]): number | null => (spent(budget) ? null : score(chosenOf(members)));
    const nothing = play([]);
    const options = sets.map((object): TargetRef => ({ kind: "object", object }));
    const mine = inherited.type === "choose-from-zone" ? inherited.chosen.map((object): TargetRef => ({ kind: "object", object })) : [];
    let wonIt = false;
    const found = chooseTogether(
      {
        options,
        most: Math.min(legal !== undefined && "max" in legal ? (legal.max as number) : 1, options.length),
        copies: () => 1,
        onlyOne: () => false,
        likely: (ref) => {
          const read = row(ref);
          return read === undefined ? 0 : bodyWorth(read);
        },
        alone: (ref) => {
          const value = play([ref]);
          return value === null || nothing === null ? null : value - nothing;
        },
        paid: (there, entering) => {
          const [a, b] = [row(there), row(entering)];
          return a === undefined || b === undefined ? NOT_PAID : paidFor(a, b, false);
        },
        play: (members) => {
          const value = play(members);
          if (value !== null && wonThisTurn(value, view.state.turn.number)) wonIt = true;
          return value;
        },
        done: () => wonIt || budget.left <= 0 || spent(budget),
        again: (members, shuffle) => (spent(budget) ? null : score(chosenOf(members), shuffle)),
      },
      { members: mine, score: bestScore },
    );
    return found.members.length > 0 ? chosenOf(found.members) : inherited;
  }
  // A kill the rest of the turn makes, begun with this answer: worth the board
  // it ends on, whatever the answer comes to by itself.
  for (const { action, after } of won() ? [] : (finishers?.() ?? [])) {
    const value = valued(action, after);
    trace?.(action, after);
    onScore?.(action, value);
    if (value > bestScore) [best, bestScore] = [action, value];
  }
  // A second copy of a card is the same answer, where one card is chosen.
  const tried = new Set<string>();
  const oneCard = (action: Action): string | null =>
    legal?.kind === "choose-from-zone" && legal.max === 1 && action.type === "choose-from-zone" && action.chosen.length === 1
      ? anyCopyOf(view.state, action.chosen[0]!)
      : null;
  const inheritedCard = oneCard(inherited);
  if (inheritedCard !== null) tried.add(inheritedCard);
  for (const candidate of candidates) {
    if (won() || spent(budget) || budget.left <= reserve) break;
    const key = JSON.stringify(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    const card = oneCard(candidate);
    if (card !== null && tried.has(card)) continue;
    if (card !== null) tried.add(card);
    const scored = score(candidate);
    const value = scored === null ? null : scored + aim(candidate);
    if (value !== null) scoredValues.set(key, value);
    if (value !== null && candidate.type === "choose-from-zone" && candidate.chosen.length === 1) {
      singles.push({ id: candidate.chosen[0]!, value });
    }
    if (value !== null && value > bestScore) {
      best = candidate;
      bestScore = value;
    }
  }
  if (won()) return best;
  if (gain && singles.length > 1) {
    // Greedy: the best single, then that with each of the next best two
    // singles, the better pair, and so on up to `max`. Kept only where it
    // beats everything scored above.
    const ranked = [...singles].sort((a, b) => b.value - a.value);
    let chosen = [ranked[0]!.id];
    while (chosen.length < legal.max && !spent(budget)) {
      let step: { action: Action; value: number; chosen: ObjectId[] } | null = null;
      for (const { id } of ranked.filter((s) => !chosen.includes(s.id)).slice(0, 2)) {
        if (spent(budget)) break;
        const next = [...chosen, id];
        const action: Action = { type: "choose-from-zone", player: me, chosen: next };
        const key = JSON.stringify(action);
        if (seen.has(key)) continue;
        seen.add(key);
        const value = score(action);
        if (value !== null && (step === null || value > step.value)) step = { action, value, chosen: next };
      }
      if (step === null) break;
      if (step.value > bestScore) {
        best = step.action;
        bestScore = step.value;
      }
      chosen = step.chosen;
    }
  }
  // Out of playouts (or clock) with fewer cards than the choice allows: the
  // rest are the next best ones unplayed, for nothing (the user, 2026-12-10).
  // First the singles scored, best first, but none that scored below taking
  // nothing (a card that hurts its own side); then v1's own picks.
  if (gain && best.type === "choose-from-zone" && best.chosen.length < legal.max) {
    const none = candidates.find((c) => c.type === "choose-from-zone" && c.chosen.length === 0);
    const noneValue = none === undefined ? undefined : singlesFloor(none);
    const filled = [...best.chosen];
    const add = (id: ObjectId): void => {
      if (filled.length < legal.max && !filled.includes(id) && legal.eligible.includes(id)) filled.push(id);
    };
    for (const s of [...singles].sort((a, b) => b.value - a.value)) {
      if (noneValue === undefined || s.value >= noneValue) add(s.id);
    }
    const scoredIds = new Set(singles.map((s) => s.id));
    if (inherited.type === "choose-from-zone") for (const id of inherited.chosen) if (!scoredIds.has(id)) add(id);
    if (filled.length > best.chosen.length) best = { type: "choose-from-zone", player: me, chosen: filled };
  }
  return best;

  /** What taking nothing scored, if it was played out. */
  function singlesFloor(action: Action): number | undefined {
    return scoredValues.get(JSON.stringify(action));
  }
}

/** What a card a round of engine adds to a target's rank, on
 * `targetValue`'s scale (a vanilla 3/3 for three is 9, a 4/4 for five 12):
 * an Archivist (4.5 by its stats) then ranks above a 3/3 and below a 4/4.
 * The search, not this, chooses between them; this only has to put an engine
 * among the combinations it plays out. */
const RANK_ENGINE = 6;
/** And what the game turning on it (`decidesTheGame`) adds: past any body. */
const RANK_DECIDES = 60;

/**
 * How v2 prices a target when ranking an offer: {@link targetValue}'s stats,
 * plus how much of an engine a permanent is (`engineScore`: its printed draw
 * and token rates and its track record). By stats alone an Archivist that has
 * drawn three cards ranked below a vanilla Grizzly Bears, and on a wide board
 * fell outside the combinations the search ever plays out. So did Platinum
 * Angel behind eight bigger creatures, all that kept her player in the game.
 */
function rankValue(state: GameState, cards: CardRegistry, ref: TargetRef): number {
  const stats = targetValue(state, cards, ref);
  if (ref.kind !== "object") return stats;
  return stats + RANK_ENGINE * engineScore(state, cards, ref.object) + RANK_DECIDES * decidesTheGame(state, cards, ref.object);
}

/** How much of an engine (`engineScore`: cards, and tokens at half, a round)
 * a creature has to be for an instant's removal to go at it before it attacks
 * us or the end of the turn before ours comes (`waitsForItsMoment`): a card a
 * round. What it keeps doing is lost to its controller from the turn it dies;
 * a body does nothing until it attacks. */
const ENGINE_KILLED_NOW = 1;

/** How much more a removal that can wait has to do in answer to what is on the
 * stack than it would afterwards to be cast now (`doesMoreNow`): a card. */
const MORE_NOW = 2;

/** How much better than passing a play has to be, where passing loses the game,
 * to be a way out (`nowOrNever`): more than any board is worth, and less than
 * what a lost seat is marked down by (`outcomeOf`'s `doomed`). */
const WAY_OUT = 2000;

/** How much less than a creature with flash that waits another card for its
 * mana may be worth and still be cast now in its place: half a card, for being
 * out through the opponents' turns. */
const FLASH_GIVES_WAY = 1;

/** What a land that enters tapped costs the turn it comes later in, when this
 * one had nothing for its mana: about a mana. */
const TAPPED_LATER = 1;

/**
 * Whether `ref` is a permanent an instant's removal shouldn't wait for: an
 * engine ({@link ENGINE_KILLED_NOW}) that earns on every player's turn
 * (Sheoldred, the Apocalypse), or any as its controller's turn comes round,
 * the last moment before it earns again. Till then it is kept, for something
 * worse may come down first: in the kept games people cast one instant at a
 * creature in seven chances in their own main phase, and later in the round one in
 * four, where the bots went at an engine at once, in their own (2026-12-31,
 * `docs/plans/card-strength.md`, "What people aim at").
 */
function isEngineNow(state: GameState, cards: CardRegistry, ref: TargetRef): boolean {
  if (ref.kind !== "object" || engineScore(state, cards, ref.object) < ENGINE_KILLED_NOW) return false;
  const object = state.objects[ref.object]!;
  return activePlayerOf(state) === object.controller || (cards.has(object.cardName) && earnsOnEveryTurn(cards.get(object.cardName)));
}

/** Whether `ref`, a creature, takes `me` out of the game with one hit: its
 * combat damage is our life or more, or it is a commander that far from 21
 * damage to us. An instant doesn't wait for such a creature to attack: one protection
 * spell before the attack and there is nothing left to aim at (the gate's
 * "kills the commander one hit from lethal commander damage"). */
function endsUsInOneHit(state: GameState, cards: CardRegistry, me: PlayerId, ref: TargetRef): boolean {
  if (ref.kind !== "object") return false;
  const object = state.objects[ref.object];
  const player = state.players[me];
  if (object === undefined || player === undefined) return false;
  const hit = assignedCombatDamage(state, cards, ref.object);
  if (hit <= 0) return false;
  if (hit >= player.life) return true;
  return object.isCommander === true && (player.commanderDamageTaken[ref.object] ?? 0) + hit >= COMMANDER_DAMAGE_LETHAL;
}

/**
 * `legal` with each target slot's options in the order worth simulating:
 * the side the slot's effect belongs on first, most valuable first
 * (`target-polarity.ts`), then the rest, least valuable first.
 *
 * Candidates are capped — `MAX_TARGET_COMBOS` (8) combinations of a spell or
 * ability, a dozen rollouts for a decision — and `legalTargets` lists the
 * players in turn order, then the battlefield oldest-first. So on a wide
 * four-player board the eight combinations v2 simulated for "destroy target
 * permanent" were the eight oldest permanents, lands from turn one, and the
 * threat worth destroying was never considered: measured, 27% of targeted
 * offers had more combinations than the cap, and 1,266 of those had an
 * opponent's target beyond it. Ranking first makes the cap cut the least
 * likely targets instead.
 *
 * Wrong-side options go last rather than away: Brash Taunter fighting its
 * own creature is a real play, and only the search can tell. A slot the
 * polarity can't read keeps the offer's order.
 */
export function aimOffer(
  state: GameState,
  cards: CardRegistry,
  me: PlayerId,
  legal: LegalAction,
): LegalAction {
  // A delve spell a player pays {X} to stop (Logic Knot) at no more X than
  // that player could pay: the candidates are cast at the offer's largest.
  return aimTargets(state, cards, me, legal.kind === "cast-spell" ? withEnoughX(state, cards, legal) : legal);
}

function aimTargets(state: GameState, cards: CardRegistry, me: PlayerId, legal: LegalAction): LegalAction {
  // Each slot's side as this deck reads it (`deck-bias.ts`).
  const bias = polarityBias(state, me);
  // Ranked, then twins cut to as many as there are slots (`bot/twins.ts`):
  // seven identical Scute Swarms are one option, not seven simulations.
  // A commander by the damage it has already dealt us, on top: the one
  // three points from our 21 comes before a bigger creature that isn't. A
  // modal spell's slots are tried at their first target alone, and by
  // stats and engine a token maker outranked the Slicer that then killed us
  // (a kept live game, 2026-11-22).
  const clock = (ref: TargetRef): number =>
    ref.kind === "object" ? (state.players[me]?.commanderDamageTaken[ref.object] ?? 0) : 0;
  const value = (s: GameState, registry: CardRegistry, ref: TargetRef): number => rankValue(s, registry, ref) + clock(ref);
  // What is left to pay an opponent's ward with (`ward-price.ts`).
  const spent = legal.kind === "cast-spell" || legal.kind === "activate-ability" ? offerMana(cards, legal) : 0;
  const open = (): number => openForWard(state, cards, me, spent);
  const aim = (options: readonly TargetRef[], polarity: Polarity | undefined, slots: number, damage?: number) =>
    collapseTwins(state, rankTargets(state, cards, me, options, polarity ?? "either", value, damage, open), slots);
  if (legal.kind === "choose-targets") {
    const offered = withoutIdleCounters(state, cards, legal.options);
    const polarities = pendingTargetPolarities(state, cards, bias);
    // A trigger that stops the players it damages from gaining life
    // (Screaming Nemesis): a player is worth more the more life they gain.
    if (pendingTargetStopsLifeGain(state, cards)) {
      const stopped = (s: GameState, registry: CardRegistry, ref: TargetRef): number =>
        value(s, registry, ref) + (ref.kind === "player" && ref.player !== me ? lifeGainWorth(s, registry, ref.player) : 0);
      return {
        ...legal,
        options: offered.map((options, i) =>
          collapseTwins(state, rankTargets(state, cards, me, options, polarities?.[i] ?? "either", stopped, undefined, open), legal.options.length),
        ),
      };
    }
    return {
      ...legal,
      options: offered.map((options, i) => aim(options, polarities?.[i], legal.options.length)),
    };
  }
  if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") return legal;
  if (legal.kind === "cast-spell" && legal.castModal !== undefined) {
    // A targeted modal spell's modes carry targets of their own.
    const modal = legal.castModal;
    const byMode = modalPolarities(cards, legal, bias);
    const slots = modal.modes.reduce((n, mode) => n + mode.targetOptions.length, 0);
    return {
      ...legal,
      castModal: {
        ...modal,
        modes: modal.modes.map((mode, m) => ({
          ...mode,
          targetOptions: mode.targetOptions.map((options, i) => aim(options, byMode?.[m]?.[i], slots)),
        })),
      },
    };
  }
  if (legal.targetOptions.length === 0) return legal;
  const polarities = offerPolarities(cards, legal, bias);
  // What each slot's damage comes to, so what it kills is tried first.
  const damages = offerDamage(cards, legal, state, me);
  // An Aura that gives only a {T} ability: the search scores every creature
  // of ours alike (its rollouts attack with each the same way), so the order
  // is the answer, and it goes least worth first (`tapGrantValue`).
  if (legal.kind === "cast-spell" && tapGrantAura(state, cards, legal.card)) {
    const tapValue = tapGrantValue(value);
    return {
      ...legal,
      targetOptions: legal.targetOptions.map((options, i) =>
        collapseTwins(state, rankTargets(state, cards, me, options, polarities?.[i] ?? "help", tapValue), legal.targetOptions.length),
      ),
    };
  }
  // A tap or a "doesn't untap" goes, failing an opponent's, on a permanent
  // of ours that never taps (`tapSlotValue`).
  const tapSlots = offerTapSlots(cards, legal);
  const tapValue = tapSlotValue(value);
  return {
    ...legal,
    targetOptions: legal.targetOptions.map((options, i) =>
      tapSlots.has(i)
        ? collapseTwins(state, rankTargets(state, cards, me, options, polarities?.[i] ?? "either", tapValue, undefined, open), legal.targetOptions.length)
        : aim(options, polarities?.[i], legal.targetOptions.length, damages[i]),
    ),
  };
}

/** Highest mana value first — the order a capped tutor or discard search
 * tries cards in, so the cap cuts the least likely picks. A choice among
 * lands alone (all mana value 0) puts a colour we can't make yet first
 * (`land-colors.ts`), as v1 does. */
function byManaValue(
  state: GameState,
  cards: CardRegistry,
  ids: readonly ObjectId[],
  me: PlayerId,
): ObjectId[] {
  const ranked = newColorsFirst(state, cards, me, ids);
  const mv = (id: ObjectId): number => {
    const name = state.objects[id]?.cardName;
    return name !== undefined && cards.has(name)
      ? manaValue(parseManaCost(cards.get(name).manaCost))
      : 0;
  };
  return ranked.sort((a, b) => mv(b) - mv(a));
}

/**
 * Our own seat inside a decision's rollout: passes priority, fights combat
 * the way the rollout policy says, and searches a further "you may" one level
 * deep (`NESTED_DECISION_KINDS`) — with plain v1 answers beneath that, so it
 * can't recurse — out of one small budget for the whole rollout.
 */
class DecisionRolloutController extends CombatRolloutController {
  private readonly cards: CardRegistry;
  private readonly weights: EvalWeights;
  private readonly horizon: Horizon;
  private readonly rollout: RolloutPolicy;
  private readonly budget: SearchBudget = newBudget(NESTED_DECISION_ROLLOUTS, Infinity);
  /**
   * The riot answer ("+1/+1 counter" or "Haste") whose rollout this is: every
   * riot asked of our seat later in it gets the same answer. Creatures that
   * enter together are one attack, so each one's riot is judged as the answer
   * for all of them: haste on four Dragons put a second seat out where one
   * hasty Dragon, judged alone beside three counters, added nothing (a live
   * report, 2026-12-10, `docs/bot-misplays.md`).
   */
  private readonly riotWord: string | undefined;

  constructor(
    playerId: PlayerId,
    cards: CardRegistry,
    weights: EvalWeights,
    horizon: Horizon,
    rollout: RolloutPolicy,
    riotWord?: string,
  ) {
    super(playerId, cards);
    this.cards = cards;
    this.weights = weights;
    this.horizon = horizon;
    this.rollout = rollout;
    this.riotWord = riotWord;
  }

  act(view: ControllerView): Action {
    const asked = view.state.awaiting;
    if (
      this.riotWord !== undefined &&
      asked?.kind === "choose-creature-type" &&
      asked.riot === true &&
      asked.player === this.playerId &&
      asked.options.includes(this.riotWord)
    ) {
      return { type: "choose-creature-type", player: this.playerId, creatureType: this.riotWord };
    }
    const inherited = super.act(view);
    if (view.state.awaiting === null || !NESTED_DECISION_KINDS.has(view.state.awaiting.kind)) return inherited;
    return bestDecision(
      view,
      inherited,
      this.cards,
      this.weights,
      this.horizon,
      this.rollout,
      this.budget,
    );
  }

  declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    return this.rollout === "combat" || this.rollout === "acting" || this.rollout === "playing"
      ? super.declareAttackers(view)
      : [];
  }

  declareBlockers(view: ControllerView): readonly BlockerDeclaration[] {
    return this.rollout === "passive" ? [] : super.declareBlockers(view);
  }
}

/**
 * Our own seat inside a priority rollout on an opponent's turn, before blocks
 * are declared: v1's answers, as the rollout's stand-in gives, but our blocks
 * by v2's own block search (`REAL_BLOCK_SIMULATIONS`). v1 chumps only to stay
 * alive, so under it creatures left home often block nothing, and whatever a
 * candidate taps or sacrifices of them costs nothing in the rollout: at 15
 * life in front of 16 power, four of five lifelink Soldiers went to Nullmage
 * Shepherd for a Talisman (a watched game, 2026-11-15). Every candidate of
 * the decision, the pass included, is rolled out with the same seat, so what
 * differs between them is the blocks each leaves us able to make.
 * `docs/plans/bot-next-steps.md`, step 1b.
 */
class RealBlocksController extends CombatRolloutController {
  private readonly cards: CardRegistry;
  private readonly weights: EvalWeights;

  constructor(playerId: PlayerId, cards: CardRegistry, weights: EvalWeights) {
    super(playerId, cards);
    this.cards = cards;
    this.weights = weights;
  }

  declareBlockers(view: ControllerView): readonly BlockerDeclaration[] {
    return new EvalBotController(this.playerId, this.cards, {
      weights: this.weights,
      maxSimulations: REAL_BLOCK_SIMULATIONS,
      plan: "off",
    }).declareBlockers(view);
  }
}

/**
 * Our own seat in a rollout of our own turn under `rolloutAttacks: "v2-full"`:
 * v1's answers, but our attack by v2's own attack search
 * (`REAL_ATTACK_SIMULATIONS`), its answer checked against the defenders' own
 * blocks and the swing back (1a), as a real attack is. The attacking mirror of
 * {@link RealBlocksController}.
 */
class RealAttacksController extends CombatRolloutController {
  private readonly cards: CardRegistry;
  private readonly weights: EvalWeights;
  private readonly memo: Map<string, readonly AttackerDeclaration[]>;

  /** `memo` is shared by every rollout of one decision: most of its
   * candidates come to the same combat (`combatBoardKey`), and one attack
   * search each is the cost of this seat. */
  constructor(playerId: PlayerId, cards: CardRegistry, weights: EvalWeights, memo: Map<string, readonly AttackerDeclaration[]>) {
    super(playerId, cards);
    this.cards = cards;
    this.weights = weights;
    this.memo = memo;
  }

  declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const key = combatBoardKey(view.state, this.cards);
    const known = this.memo.get(key);
    if (known !== undefined) return known;
    const attack = new EvalBotController(this.playerId, this.cards, {
      weights: this.weights,
      maxSimulations: REAL_ATTACK_SIMULATIONS,
      plan: "off",
      // This seat makes none once blocks are declared.
      countsPumps: false,
    }).declareAttackers(view);
    this.memo.set(key, attack);
    return attack;
  }
}

/** Our own seat in a turn passed on to its attack with the mana kept for what
 * makes it bigger (`pumpedAttack`): the attack v2 would declare, and where
 * that counts on pumps, those. */
class PumpedAttackController extends PumpingController {
  private readonly registryOf: CardRegistry;
  private readonly weights: EvalWeights;

  constructor(playerId: PlayerId, cards: CardRegistry, weights: EvalWeights) {
    super(playerId, cards, "declare-blockers", []);
    this.registryOf = cards;
    this.weights = weights;
  }

  override declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const seat = new EvalBotController(this.playerId, this.registryOf, {
      weights: this.weights,
      maxSimulations: REAL_ATTACK_SIMULATIONS,
      plan: "off",
    });
    const attack = seat.declareAttackers(view);
    this.victims = seat.countedOnPumpsFor(view.state);
    return attack;
  }
}

/** {@link RealAttacksController}, noting whether a creature with anything on it
 * until end of turn attacked (`pumpsForNoAttack`). */
class AskedAttacksController extends RealAttacksController {
  sentHelped = false;

  constructor(playerId: PlayerId, cards: CardRegistry, weights: EvalWeights) {
    super(playerId, cards, weights, new Map());
  }

  override declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const sent = super.declareAttackers(view);
    if (sent.some((d) => view.state.objects[d.attacker]?.modifiers.some((m) => m.untilEndOfTurn) === true)) this.sentHelped = true;
    return sent;
  }
}

/** Keywords no use to a creature but in a fight: what may ride a pump that is
 * only for the attack to come (`onlyHelpsAttack`). Not haste, which lets a
 * creature tap for something, nor indestructible, which outlives a wipe. */
const ATTACK_KEYWORDS: ReadonlySet<string> = new Set([
  "trample",
  "lifelink",
  "deathtouch",
  "first-strike",
  "double-strike",
  "flying",
  "menace",
  "vigilance",
  "fear",
  "intimidate",
  "shadow",
]);

/** Whether `effect` raises power or toughness until end of turn, by any amount,
 * and does nothing else but give keywords for the same fight. */
function onlyHelpsAttack(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "sequence") {
    const rides = (part: EffectSpec): boolean =>
      (part.kind === "grant-keyword" || part.kind === "grant-keyword-all") &&
      part.duration === "end-of-turn" &&
      ATTACK_KEYWORDS.has(part.keyword);
    return effect.effects.some(onlyHelpsAttack) && effect.effects.every((part) => onlyHelpsAttack(part) || rides(part));
  }
  if ((effect.kind !== "modify-pt" && effect.kind !== "modify-pt-all") || effect.duration !== "end-of-turn") return false;
  const [power, toughness] = [amountSign(effect.power), amountSign(effect.toughness)];
  return power >= 0 && toughness >= 0 && power + toughness > 0;
}


/** What an attack declaration is decided on: each player's life, poison and
 * commander damage taken, and every creature as combat reads it (power,
 * toughness, damage, keywords, tapped, able to attack and block). Two boards
 * with the same key get the same attack from `RealAttacksController`. */
function combatBoardKey(state: GameState, cards: CardRegistry): string {
  return withComputedCache(() =>
    JSON.stringify(
      state.turnOrder.map((player) => {
        const p = state.players[player];
        const creatures = combatCreatures(state, cards, player, false, player === state.turnOrder[state.turn.activePlayerIndex]).map((c) => [
          c.id,
          state.objects[c.id]?.tapped === true,
          state.objects[c.id]?.stackCount ?? 1,
          c.power,
          c.toughness,
          state.objects[c.id]?.damageMarked ?? 0,
          c.damage,
          [...c.keywords].sort().join(" "),
          c.canAttack,
          c.canBlock,
        ]);
        return [p?.life, p?.counters.poison ?? 0, p?.commanderDamageTaken, p?.hasLost === true, creatures];
      }),
    ),
  );
}

/**
 * The board a swing back is played from (`EvalBotController.swingBack`), as
 * much of it as decides what the opponents' turns do to it with every seat
 * passing and fighting combat as v1: the combat board (`combatBoardKey`),
 * and every permanent that isn't a land, by controller, name and counters.
 * Not hands, libraries, graveyards, lands or mana: nobody casts in a swing
 * back, so two lines that differ only there are swung back at alike, and
 * one simulation answers for both.
 */
function swingBoardKey(state: GameState, cards: CardRegistry): string {
  return withComputedCache(() => {
    const permanents: string[] = [];
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined) continue;
      if (computeCharacteristics(state, cards, id).types.includes("land")) continue;
      permanents.push(`${object.controller}:${object.cardName}:${JSON.stringify(object.counters ?? null)}`);
    }
    return `${combatBoardKey(state, cards)}|${permanents.sort().join(";")}`;
  });
}

/**
 * The opponents whose creatures the evaluation counts in full against `me`
 * on `state` (`features.ts`' `threat`): the only opponent left, or one who
 * attacked us within the last round (`PlayerState.lastAttackedBy`). They are
 * who attacks us in a swing back (`EvalBotController.swingBack`).
 */
function aimedAtUs(state: GameState, me: PlayerId): Set<PlayerId> {
  const living = state.turnOrder.filter((p) => state.players[p]?.hasLost !== true);
  const opponents = living.filter((p) => p !== me);
  if (opponents.length <= 1) return new Set(opponents);
  const record = state.players[me]?.lastAttackedBy ?? {};
  return new Set(
    opponents.filter((p) => {
      const last = record[p];
      return last !== undefined && state.turn.number - last < living.length;
    }),
  );
}

/**
 * An opponent aimed at us in a swing back (`aimedAtUs`): v1's rollout
 * stand-in, attacking as v1 does with `target` and its planeswalkers the
 * only defenders there are — what is safe to send at us comes, the rest
 * stays home.
 */
class AimedSwingController extends CombatRolloutController {
  private readonly target: PlayerId;

  constructor(playerId: PlayerId, cards: CardRegistry, target: PlayerId) {
    super(playerId, cards);
    this.target = target;
  }

  declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const ours = (defender: PlayerId | ObjectId): boolean => defendingPlayerOf(view.state, defender) === this.target;
    const narrowed: ControllerView = {
      ...view,
      legalActions: () =>
        view.legalActions().map((offer) =>
          offer.kind !== "declare-attackers"
            ? offer
            : {
                ...offer,
                defenders: offer.defenders.filter(ours),
                defendersFor: Object.fromEntries(
                  Object.entries(offer.defendersFor).map(([attacker, defenders]) => [attacker, defenders.filter(ours)]),
                ),
              },
        ),
    };
    return super.declareAttackers(narrowed);
  }
}

/**
 * Our own seat in an opponent's turn played out with an instant wipe kept for
 * it (`EvalBotController.answerWorth`): v1's rollout stand-in, but the wipe is
 * cast once their attackers are declared at us, at the attacking player where
 * it takes a target.
 */
class AnsweringController extends CombatRolloutController {
  private readonly pool: CardRegistry;
  private readonly answer: Action;
  private cast = false;

  constructor(playerId: PlayerId, cards: CardRegistry, answer: Action) {
    super(playerId, cards);
    this.pool = cards;
    this.answer = answer;
  }

  act(view: ControllerView): Action {
    const state = view.state;
    const held = this.answer;
    const attacker = activePlayerOf(state);
    if (
      this.cast ||
      held.type !== "cast-spell" ||
      attacker === this.playerId ||
      state.awaiting !== null ||
      state.turn.step !== "declare-attackers" ||
      state.zones.shared.stack.length > 0
    ) {
      return super.act(view);
    }
    const atUs = state.zones.shared.battlefield.some((id) => {
      const at = state.objects[id]?.attacking;
      return at != null && (at === this.playerId || state.objects[at as ObjectId]?.controller === this.playerId);
    });
    const offer = !atUs
      ? undefined
      : view
          .legalActions()
          .find((o) => o.kind === "cast-spell" && o.card === held.card && (o.overload === true) === (held.overload === true));
    if (offer === undefined) return super.act(view);
    const casts = candidateActions(aimOffer(state, this.pool, this.playerId, offer), this.playerId);
    const at = casts.find(
      (a) => a.type === "cast-spell" && (a.targets ?? []).some((t) => t?.kind === "player" && t.player === attacker),
    );
    this.cast = true;
    return at ?? casts[0] ?? super.act(view);
  }
}

/**
 * Our own seat with a wipe held for after this turn's combat
 * (`EvalBotController.heldWipe`): v1's rollout stand-in, but the wipe is cast
 * as the second main phase begins, where it still can be.
 */
class HeldWipeController extends CombatRolloutController {
  private readonly pool: CardRegistry;
  private readonly wipe: Action;
  /** Whether the wipe was cast. */
  made = false;

  constructor(playerId: PlayerId, cards: CardRegistry, wipe: Action) {
    super(playerId, cards);
    this.pool = cards;
    this.wipe = wipe;
  }

  /** The wipe as it can be made now: as it was chosen, or another way where
   * what it was to be paid with is gone since (an artifact Organic Extinction
   * would have tapped); `null` when it can't. */
  private wipeNow(view: ControllerView): Action | null {
    const { wipe } = this;
    const legal = (action: Action): boolean => view.legalActionsAfter?.(action) != null;
    if (legal(wipe)) return wipe;
    const offer = view
      .legalActions()
      .find((o) =>
        wipe.type === "cast-spell"
          ? o.kind === "cast-spell" && o.card === wipe.card && (o.overload === true) === (wipe.overload === true)
          : wipe.type === "activate-ability" &&
            o.kind === "activate-ability" &&
            o.source === wipe.source &&
            o.abilityIndex === wipe.abilityIndex,
      );
    if (offer === undefined) return null;
    const chosen = (action: Action): string => ("modes" in action ? JSON.stringify(action.modes) : "");
    const ways = candidateActions(aimOffer(view.state, this.pool, this.playerId, offer), this.playerId);
    return ways.filter((way) => chosen(way) === chosen(wipe)).find(legal) ?? null;
  }

  act(view: ControllerView): Action {
    const { awaiting, turn, zones } = view.state;
    if (
      !this.made &&
      awaiting === null &&
      turn.step === "postcombat-main" &&
      zones.shared.stack.length === 0 &&
      activePlayerOf(view.state) === this.playerId
    ) {
      const wipe = this.wipeNow(view);
      if (wipe !== null) {
        this.made = true;
        return wipe;
      }
    }
    return super.act(view);
  }
}

/** `state` with `ids` tapped, for what a board would be with them spent: one
 * of a stack's tokens leaves the rest of the stack home. */
function withTapped(state: GameState, cards: CardRegistry, ids: readonly ObjectId[]): GameState {
  const copy = Game.fromSnapshot(withoutLog(state), { registry: cards }).state;
  for (const id of ids) {
    const object = copy.objects[id];
    if (object === undefined) continue;
    if ((object.stackCount ?? 1) > 1) object.stackCount = (object.stackCount ?? 1) - 1;
    else object.tapped = true;
  }
  invalidateComputedCache();
  return copy;
}

/** What a line we don't live through the swing back of loses
 * (`EvalBotController.swingBack`): the evaluation's price of being out of
 * the game, flat, so lines that all die are still told apart by what each
 * was worth as our turn ended. */
const SWING_DEAD = 1e4;

/** Two swing backs this close in what they change are taken as the same one
 * (`EvalBotController.swingBack`): a twentieth of a card. */
const SWING_SAME = 0.05;

/**
 * An opponent in the swing back (`survivesSwing`): v1's rollout stand-in,
 * attacking `target` with everything that can. The worst case the crackback
 * arithmetic counts, played out.
 */
class SwingAtController extends CombatRolloutController {
  private readonly target: PlayerId;

  constructor(playerId: PlayerId, cards: CardRegistry, target: PlayerId) {
    super(playerId, cards);
    this.target = target;
  }

  declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const legal = view.legalActions().find((o): o is DeclareAttackersLegal => o.kind === "declare-attackers");
    if (legal === undefined) return [];
    return legal.eligible
      .filter((attacker) => (legal.defendersFor[attacker] ?? []).includes(this.target))
      .map((attacker) => ({ attacker, defender: this.target }));
  }
}

/**
 * Our own seat in the swing back: v1's rollout stand-in that does nothing
 * more with its own turn (what the candidate left is what it has) and, once
 * attackers are declared at it, casts the spell in its hand that leaves it
 * alive at the end of that turn, if one does — each castable spell tried in
 * its first few fillings (`ANSWER_FILLINGS`), one combat rollout each, the
 * best board among the ones it lives through.
 *
 * Not a whole v2 on the opponents' turns: that searched every window of
 * them, each candidate a rollout with a block search inside, and one turn of
 * the scenario this is for took 21 seconds.
 */
class AnsweringSeat extends DefendingRolloutController {
  private readonly cards: CardRegistry;
  private readonly weights: EvalWeights;

  constructor(playerId: PlayerId, cards: CardRegistry, weights: EvalWeights) {
    super(playerId, cards);
    this.cards = cards;
    this.weights = weights;
  }

  act(view: ControllerView): Action {
    const s = view.state;
    const me = this.playerId;
    if (
      s.awaiting === null &&
      s.priority.holder === me &&
      s.turn.step === "declare-attackers" &&
      s.turnOrder[s.turn.activePlayerIndex] !== me &&
      s.zones.shared.stack.length === 0
    ) {
      const answer = this.answer(view);
      if (answer !== null) return answer;
    }
    return super.act(view);
  }

  private answer(view: ControllerView): Action | null {
    const s = view.state;
    const me = this.playerId;
    const attacked = s.zones.shared.battlefield.some((id) => {
      const target = s.objects[id]?.attacking ?? null;
      return target !== null && defendingPlayerOf(s, target) === me;
    });
    if (!attacked) return null;
    let best: { readonly action: Action; readonly value: number } | null = null;
    for (const legal of view.legalActions()) {
      if (legal.kind !== "cast-spell") continue;
      for (const action of candidateActions(aimOffer(s, this.cards, me, legal), me).slice(0, ANSWER_FILLINGS)) {
        const after = simulateAction(s, this.cards, action, "turn", "combat");
        if (after === null || after.players[me]?.hasLost === true) continue;
        const value = evaluateState(after, this.cards, me, this.weights);
        if (best === null || value > best.value) best = { action, value };
      }
    }
    return best?.action ?? null;
  }
}

/** The steps of our own turn in which a main phase is still to come, or is
 * here: where an answer can be priced by the turn planned after it. */
const PLANNABLE_STEPS: ReadonlySet<string> = new Set(["upkeep", "draw", "precombat-main", "postcombat-main"]);

/** The steps of a turn before its blocks are declared. */
const BEFORE_BLOCKS: ReadonlySet<string> = new Set([
  "untap",
  "upkeep",
  "draw",
  "precombat-main",
  "begin-combat",
  "declare-attackers",
]);

/** The casts and activations a bot has a player it controls make in one turn,
 * at most: each must leave the board better for the bot than the one before
 * (`EvalStandIn.play`), so they end by themselves, and this bounds an ability
 * that could be paid for ever. */
const STAND_IN_PLAYS = 20;

/** How many fillings of one cast or activation (its targets, best first for
 * the bot) a stand-in tries. */
const STAND_IN_FILLINGS = 4;

/**
 * A searching bot making another player's decisions (rule 723, Mindslaver),
 * for the bot's good and from its seat's evaluation:
 *
 * - each decision the player is told to make gets the answer that leaves the
 *   board best for the bot, read one step ahead. Which is the worst for the
 *   player, near enough;
 * - at each of the player's priority windows on an empty stack, the cast or
 *   activation of theirs that leaves the board best for the bot once it has
 *   resolved, where one beats passing (`play`): their removal at their own
 *   best creature, their burn at their own face, a pump on the bot's. Until
 *   2026-11-17 it passed every window, and a bot's Mindslaver turn was legal
 *   and wasted;
 * - their combat stays `StandInController`'s: no attack, and no block the
 *   rules don't require. Sending their creatures at another opponent, or into
 *   the bot's blockers, would need the attack search run from the bot's seat
 *   on another player's creatures, which nothing here does yet.
 *
 * All of it on the view the bot's seat may plan on (`fair`,
 * `EvalBotController.fairView`): the controlled player's hand, which a
 * controller sees, and no library's order.
 */
class EvalStandIn extends StandInController {
  private readonly forPlayer: PlayerId;
  private readonly cards: CardRegistry;
  private readonly weights: EvalWeights;
  private readonly fair: (view: ControllerView) => ControllerView;
  private readonly plays: { turn: number; made: number };

  constructor(
    player: PlayerId,
    forPlayer: PlayerId,
    cards: CardRegistry,
    weights: EvalWeights,
    fair: (view: ControllerView) => ControllerView,
    plays: { turn: number; made: number },
  ) {
    super(player);
    this.forPlayer = forPlayer;
    this.cards = cards;
    this.weights = weights;
    this.fair = fair;
    this.plays = plays;
  }

  act(real: ControllerView): Action {
    const view = this.fair(real);
    if (view.state.awaiting !== null && view.viewAfter !== undefined) {
      let best: Action | null = null;
      let bestScore = -Infinity;
      for (const candidate of view.legalActions().flatMap((o) => decisionCandidates(o, view.player) ?? [])) {
        const after = view.viewAfter(candidate);
        if (after === null) continue;
        const score = evaluateState(after.state, this.cards, this.forPlayer, this.weights);
        if (score > bestScore) {
          best = candidate;
          bestScore = score;
        }
      }
      if (best !== null) return best;
    }
    if (view.state.awaiting === null) {
      const play = this.play(view);
      if (play !== null) return play;
    }
    return super.act(real);
  }

  /**
   * The cast or activation of the controlled player's that leaves the board
   * best for the bot, or `null` when none beats passing. Each offer's targets
   * are aimed from the bot's seat (`aimOffer`: harm at anyone but the bot,
   * the dearest first, which is the player's own as soon as theirs is the
   * dearest; help at the bot's), each filling is played to the end of its
   * resolution with every seat passing, and the board it leaves is scored as
   * the bot scores its own (`evaluateState`, from the bot's seat). Passing is
   * the board as it stands, so a spell that only helps its caster stays in
   * their hand, and a turn's plays end once nothing more improves on it.
   *
   * Not a mana ability (mana empties with the step, and tapping their lands
   * for nothing is worth nothing a later window can't still take), and not a
   * land: a land drop is theirs to keep.
   */
  private play(view: ControllerView): Action | null {
    const state = view.state;
    const them = this.playerId;
    if (state.zones.shared.stack.length > 0 || state.priority.holder !== them) return null;
    if (this.plays.turn !== state.turn.number) {
      this.plays.turn = state.turn.number;
      this.plays.made = 0;
    }
    if (this.plays.made >= STAND_IN_PLAYS) return null;
    let best: Action | null = null;
    let bestScore = evaluateState(state, this.cards, this.forPlayer, this.weights);
    for (const legal of view.legalActions()) {
      if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") continue;
      if (legal.kind === "activate-ability" && legal.manaAbility === true) continue;
      const aimed = withComputedCache(() => aimOffer(state, this.cards, this.forPlayer, legal));
      for (const action of candidateActions(aimed, them, relevantXsOn(state, this.cards, them)).slice(0, STAND_IN_FILLINGS)) {
        const after = simulateAction(state, this.cards, action, "stack", "passive");
        if (after === null) continue;
        const score = evaluateState(after, this.cards, this.forPlayer, this.weights);
        if (score > bestScore) {
          best = action;
          bestScore = score;
        }
      }
    }
    if (best !== null) this.plays.made += 1;
    return best;
  }
}

export class EvalBotController extends HeuristicBotController {
  private readonly cards: CardRegistry;
  readonly weights: EvalWeights;
  private readonly horizon: Horizon;
  private readonly rollout: RolloutPolicy;
  /** The rollout this priority decision is scored with: `rollout`, or
   * `"acting"` while we have a cast payoff (`castPayoff`). */
  private decisionRollout: RolloutPolicy;
  /** This priority decision's `crackbackGuard`: null when nothing a cast or
   * activation taps or sacrifices could make the crackback lethal. */
  private tapGuard: TapGuard | null = null;
  /** Whether, in this priority decision on our own turn, the board as it
   * stands has us dead to one opponent's swing back alone (`score`'s
   * `ESCAPES`). Read once a decision, when the first candidate is scored. */
  private deadAsItStands: boolean | null = null;
  /** This decision's swing backs, by the board each started from
   * (`survivesSwing`): a decision asks the same board more than once.
   * Emptied as each decision's guard is read (`crackbackGuard`). */
  private swings = new WeakMap<GameState, GameState | null>();
  /** A play held for after combat this turn (`holdsWipeForCombat`, or a
   * planned line's moves after combat, the first and `then` the rest): our
   * combat steps keep its mana (`spendsHeldMana`). */
  private heldPlay: { readonly turn: number; readonly action: Action; readonly then?: readonly Action[]; readonly worth: number } | null = null;
  /** An instant whose removal was the best play of a window that wasn't its
   * moment (`waitsForItsMoment`): kept where it is, and for the rest of the
   * turn it was kept on nothing spends the mana it needs
   * (`spendsInstantMana`). `stint` tells the card from itself once it has been
   * cast (rule 400.7): it may be played from exile or the graveyard too.
   * `worth`, as in `heldPlay`, is how much more than passing it was, or than
   * the turn without it (`sparesHeldMana`). */
  private instantHeld: { readonly turn: number; readonly action: Action; readonly stint: number; readonly worth: number } | null = null;
  /** Whether `instantHeld` was on offer on a board, read once a board. */
  private instantOffered = new WeakMap<GameState, boolean>();
  /** An instant wipe in hand for the attack it answers (`keepAnswerMana`), and
   * the board this decision's pass ends our turn on with it still castable:
   * what spends its mana is scored less what it is worth there
   * (`answerPrice`). */
  private answerKept: { readonly action: Action; end: GameState | null } | null = null;
  /** What a kept answer was worth on a board (`answerWorth`), this turn's:
   * the windows of a turn ask about much the same board. */
  private answerWorths: { readonly turn: number; readonly by: Map<string, number> } = { turn: -1, by: new Map() };
  /** What each board this seat scored was marked down for having spent a kept
   * answer's mana (`answerPrice`), for `scenario-fit.ts`' replay. */
  readonly answerPrices = new WeakMap<GameState, number>();
  private readonly maxSimulations: number;
  private readonly rolloutAttacks: "v1" | "v2-full";
  /** The current decision's rollout attacks by combat board (`RealAttacksController`). */
  private attackMemo = new Map<string, readonly AttackerDeclaration[]>();
  private readonly rolloutSwingBack: boolean;
  private readonly payoffReading: boolean;
  private readonly dangerHold: boolean;
  private readonly leaderFirst: number;
  private readonly countsPumps: boolean;
  /** The moves the last priority search scored whose rollout put out a player
   * the pass's didn't. */
  private readonly killsNow = new Set<Action>();
  /** The last move scored, less what the opponents' turns did to it
   * (`swingBack`), and the same for the pass. */
  private beforeSwing = 0;
  private passBefore = Infinity;
  private readonly flashWaits: boolean;
  private readonly massBounceWaits: boolean;
  /** Under `rolloutSwingBack`, the turn this priority search is made in when
   * it is our own: a rollout that ends as the next turn begins has its swing
   * back added (`swingBack`). `null` for every other decision. */
  private swingTurn: number | null = null;
  /** This decision's swing backs by the board each was played from
   * (`swingBoardKey`): what the opponents' turns changed in the evaluation,
   * `-SWING_DEAD` where we didn't live through them. */
  private readonly swingBacks = new Map<string, number>();
  /** What `openedUp` has played this decision: each board's attacks by the
   * opponents `swingBack` leaves out. */
  private readonly openedBacks = new Map<string, number>();
  /** What this decision's pass had added for its swing back. */
  private passSwing = 0;
  /** The opponents who attack us in this decision's swing backs
   * (`swingBack`, `aimedAtUs`). */
  private swingAimed: ReadonlySet<PlayerId> = new Set();
  private readonly timeBudgetMs: number;
  private readonly turnBudgetMs: { readonly own: number; readonly others: number };
  /** What this turn's decisions have taken so far (`turnBudgetMs`). */
  private taken: { readonly turn: number; ms: number } = { turn: -1, ms: 0 };
  /** What the decision under way may take (`onClock`). */
  private allowed = Infinity;
  /** Under a clock, how far over passing each move scored when last searched
   * this turn, by its JSON: the order the next search tries them in. */
  private margins: { readonly turn: number; readonly by: Map<string, number> } = { turn: -1, by: new Map() };
  private readonly now: () => number;
  /** When the decision under way was asked, under a clock (`onClock`). */
  private askedAt: number | null = null;
  private readonly trace: EvalBotOptions["trace"];
  private readonly onScore: EvalBotOptions["onScore"];
  /** The stack this bot last passed on, and on which turn — see
   * `holdPass`. */
  /**
   * **The same tap ability again** (`activateAgain`): a searched activation
   * whose whole cost is {T}, the step it was chosen in and the stack it was
   * chosen on. If the permanent untaps while that activation still waits, or
   * while that stack is still resolving under whatever came since, and the
   * ability is offered again in the same step, it is activated again
   * unsearched: the search chose tapping it over everything else in this
   * run of the stack, and the next time costs no more than the first.
   * Krenko, untapped by Thornbite Staff's trigger for each of Rionya's
   * copies of Etali dying to the legend rule, was searched at every untap,
   * 22-36 seconds each on fifty goblins and more (seed 100, 2026-11-28).
   * The activation caps (`mayActivate`) still hold.
   */
  private activated: {
    readonly turn: number;
    readonly step: string;
    readonly stack: readonly ObjectId[];
    readonly action: Extract<Action, { type: "activate-ability" }>;
  } | null = null;
  private passedOn: {
    readonly turn: number;
    readonly stack: readonly ObjectId[];
    /** The top of that stack as `sameTriggerAgain` compares it, and our own
     * side of the table as it stood (`ourSide`). */
    readonly top: string | null;
    readonly side: string;
  } | null = null;
  /**
   * The last empty-stack window, outside our own main phases, whose whole
   * search passed: its `passMemoKey` — the candidates and everything in the
   * state but the step and who holds priority. A later window of the same
   * turn with the same key passes without a search or v1's `act` (the bot
   * audit's S3, 2026-11-10: a seat holding an instant searched every step of
   * every turn, and acted at 1.1% of an opponent's empty-stack windows). The
   * key holds the turn's number, so it never outlives the turn. What depends
   * on the step still runs first, in `listCandidates`: a held fetch or
   * creature released changes the candidates, and a cantrip that came due is
   * played on a hit.
   */
  private passMemo: string | null = null;
  private readonly passMemoMode: "on" | "off" | "check";
  /** Under `passMemo: "check"`: the memo's hits, the simulations a skip
   * would have saved, and each hit the search answered differently. */
  readonly passMemoChecks: { hits: number; saved: number; wrong: string[] } = { hits: 0, saved: 0, wrong: [] };
  /** The stack a searched action (not a pass) was chosen on — see
   * `holdPass`. */
  private actedOn: { readonly turn: number; readonly stack: readonly ObjectId[] } | null = null;
  /** A batch of activations under way — see `act` and `continueBatch`. */
  private batch: {
    readonly action: Action;
    /** Each activation at a target none before it took — see
     * `nextInBatch`. */
    readonly spread: boolean;
    readonly remaining: number;
    readonly turn: number;
    /** The stack's size before the first activation. */
    readonly base: number;
    /** The stack's size once our last activation went on it — or, while
     * the batch resolves, the last time we passed. */
    readonly stack: number;
  } | null = null;
  /** An untap plan under way (`untap-plans.ts`): its first mana tap was played,
   * and `continuePlan` plays the other `taps`, the untap, passes while it resolves, then casts
   * `cast` — or drops the plan the moment anything else happens. */
  private plan: {
    readonly taps: Action[];
    readonly untap: Action;
    readonly cast: ObjectId;
    readonly turn: number;
    readonly step: string;
    stage: "untap" | "resolve";
  } | null = null;
  /** See {@link DecisionAudit}. Written, never read. */
  lastDecision: DecisionAudit | null = null;
  /** When the last priority search's move won by what it lets us do next
   * (`planLines`): the move, the line's next step and the line's value. `null`
   * when no line beat the moves scored alone. Written, never read. */
  lastFollowUp: { readonly action: Action; readonly score: number; readonly then: Action } | null = null;
  private readonly planMode: "turn" | "next-turn" | null;
  private readonly comboLines: boolean;
  private readonly comboTable: (() => ComboTable | null) | null;
  /** This seat's deck's combos, taken out of `comboTable` once it's there. */
  private deckCombos: readonly SpellbookCombo[] | null = null;
  /** The combo line being played (`combo-lines.ts`), and its next step. */
  private comboLine: {
    readonly turn: number;
    readonly steps: readonly ComboStep[];
    next: number;
    /** The players out of the game as it began. */
    readonly out: number;
    /** The line's cycle, to take as a shortcut (`ComboLine.cycle`): `marked`
     * once its start is marked, `proposed` once the repeats are proposed. */
    readonly cycle?: { readonly start: number; readonly length: number; readonly times: number; marked: boolean; proposed: boolean };
    /** It is a loop gone round for its mana (`takeLine`). */
    readonly mana?: boolean;
  } | null = null;
  /** The line last played to its end: its turn, and the players out before
   * it. */
  private comboPlayed: { readonly turn: number; readonly out: number } | null = null;
  /** The boards a line was searched for on this turn, with the combos that
   * were ready there, and the time those searches took. */
  private comboAsked: { turn: number; boards: string[]; ms: number } = { turn: -1, boards: [], ms: 0 };
  /** The loop gone round this turn for its mana alone (`ComboLine.mana`). */
  private manaLoops: ManaLoops = NO_MANA_LOOP(-1);
  /** The moves that search found only draw the game this turn (a loop no
   * one can stop, which never wins: `ComboSearch.drawing`), by what they
   * play: left out of the candidates. */
  private comboDraws: { readonly turn: number; readonly keys: ReadonlySet<string> } | null = null;
  private readonly planSimulations: number;
  private readonly libraryOrder: "hidden" | "real";
  private readonly opponentHands: "hidden" | "real";
  /** What this seat has seen of the hidden cards (`seat-memory.ts`), taken
   * in at every decision the real game asks it (`fairView`). */
  private readonly memory = seatMemory();
  /** How many answers the real game refused on a copy, so v1 answered
   * (`act`): each one is a place the dealt state and the table disagreed
   * that nothing caught earlier. Written, never read; zero is the aim. */
  refusedAnswers = 0;
  /**
   * The rest of the line the last plan chose (`planLines`), replayed window
   * by window (`continueTurnPlan`) while each step's board is the one it was
   * planned on. `covered`: the line ends closed to the crackback, so a step
   * that leaves us open with more to come is played all the same. `hurried`:
   * the rest of the line, where the clock ran out as it was made.
   */
  private turnPlan: {
    readonly turn: number;
    steps: PlanStep[];
    boards: string[];
    readonly covered: boolean;
    readonly hurried: PlannedLine | null;
  } | null = null;
  /** The rest of a line made as the clock ran out, for this decision's search
   * of its next step to beat (`continueTurnPlan`, `planLines`). */
  private carried: PlannedLine | null = null;
  /** How often each ability has been activated this turn (`activation-cap.ts`). */
  readonly activationCap = new ActivationCap();
  /** The turn on which one rollout didn't fit the clock (`noteCost`), or -1. */
  private tooSlow = -1;
  /** What the last priority search played in place of passing, when the
   * search's best was to pass (a due play — `isSacrificeForCardsDue`, `isSuspendDue`), so a replay
   * of its scores can do the same (`scenario-fit.ts`). Written, never read. */
  lastPassFallback: Action | null = null;
  /** The wipes the last priority search held for after combat
   * (`holdsWipeForCombat`): scored like any candidate, but one that scores
   * best is played as a pass. For `scenario-fit.ts`'s replay. */
  lastHeldForCombat: readonly Action[] = [];
  /** Whether the last priority search broke a tie with passing toward
   * acting (the `"acting"` rollout), for `scenario-fit.ts`'s replay. */
  lastTiesAct = false;
  /** The candidates that tied with passing but weren't worth acting on alone
   * (`scoreAlone`), so the tie stayed with passing — for the replay. */
  lastRefusedTies: Action[] = [];
  /** The counterspells the last priority search scored and then left out,
   * worth casting only for what the cast triggers (`castForItsTriggers`):
   * for the replay, which would otherwise pick them by their score. */
  lastHeldForTriggers: Action[] = [];
  /** The instants' removal the last priority search listed before its
   * moment (`waitsForItsMoment`): scored like any candidate, but where one
   * scores best the window goes to the best of the others, and then also
   * the candidates that would have spent the kept instant's mana
   * (`spendsInstantMana`). For the replay. */
  lastWaiting: readonly Action[] = [];
  /** The payoff the last turn plan moved to the front of its line
   * (`planLines`), the move that line began with, and whether the two orders
   * ended the same but for cards the seat can't know (`sameKnownEnd`) — for
   * the replay, which otherwise plays the first of the best. */
  lastPayoffAhead: { readonly action: Action; readonly over: Action; readonly same: boolean } | null = null;
  /** The candidates the last priority search ranked unsafe for the
   * crackback (`tapsIntoCrackback`), for the replay. */
  lastUnsafe: Action[] = [];

  /** The moves this decision played out and didn't live through: never the
   * answer of a search that ran out of time (`unscoredCast`). Doppelgang was
   * cast for four Consecrated Sphinxes a moment after they had drawn the bot
   * to death under a Sheoldred (2026-12-16). */
  private lastFatal = new Set<Action>();
  /** v1's answer to the last decision searched, where another had to beat it
   * by a margin (`KEPT_PER_MANA`), and that margin — for the replay. */
  lastKept: { readonly action: Action; readonly by: number } | null = null;
  /** The same of the last land search: a land that enters tapped, first on a
   * turn with nothing for its mana, and what an untapped one had to beat it by
   * ({@link TAPPED_LATER}). For the replay. */
  lastLandKept: { readonly action: Action; readonly by: number } | null = null;
  /** The answers to the last decision searched that left us dead to the
   * swing back (`OPEN_ANSWER`), for the replay. */
  lastOpenAnswers: Action[] = [];
  /**
   * Where the last priority search's rollout of each candidate ended, when
   * that rollout is the one a plan scores a line by — our seat passing to
   * the end of the turn (`score`) — so the plan takes its one-step lines
   * from here and rolls none of them out again (`planTurn`'s `scored`; the
   * bot audit's S4).
   */
  private lastEnds = new Map<Action, ScoredFirst>();
  /** How this decision's pass came out, and its pass scored alone
   * (`scoreAlone`): what an interaction's outcome is read against
   * (`valueAimed`). `null` until that pass is scored. */
  private passOutcome: EvalOutcome | null = null;
  private passAloneOutcome: EvalOutcome | null = null;
  /** Whether this decision's pass ends the turn dead to the crackback while
   * a tap could matter (`tapGuard`): then that is the rollout's doing (the
   * attack v1 makes for our seat in it), and a batch that ends the same way
   * isn't blamed for it. */
  private passEndsOpen = false;

  constructor(
    playerId: PlayerId,
    registry: CardRegistry = defaultRegistry(),
    options: EvalBotOptions = {},
  ) {
    super(playerId, registry);
    this.cards = registry;
    // Every vector the bot ever runs on goes through this, so the land-drop
    // invariant holds for hand-written vectors and fitted ones alike rather
    // than depending on each of them to get it right.
    this.weights = normalizeWeights(options.weights ?? DEFAULT_WEIGHTS);
    this.horizon = options.horizon ?? "turn";
    this.rollout = options.rollout ?? (isDeepHorizon(this.horizon) ? "playing" : "combat");
    this.decisionRollout = this.rollout;
    const plan = options.plan ?? "turn";
    this.planMode = plan === "off" ? null : plan;
    this.comboLines = options.comboLines ?? true;
    const table = options.comboTable;
    this.comboTable = table === undefined ? null : typeof table === "function" ? table : () => table;
    this.planSimulations = options.planSimulations ?? DEFAULT_PLAN_SIMULATIONS;
    this.libraryOrder = options.libraryOrder ?? "hidden";
    this.opponentHands = options.opponentHands ?? "hidden";
    this.maxSimulations = options.maxSimulations ?? DEFAULT_MAX_SIMULATIONS;
    this.rolloutAttacks = options.rolloutAttacks ?? "v1";
    this.rolloutSwingBack = options.rolloutSwingBack ?? true;
    this.payoffReading = options.payoffReading ?? true;
    this.dangerHold = options.dangerHold ?? false;
    this.leaderFirst = options.leaderFirst ?? LEADER_FIRST;
    this.countsPumps = options.countsPumps ?? true;
    this.instantsWait = options.instantsWait ?? true;
    this.flashWaits = options.flashWaits ?? true;
    this.massBounceWaits = options.massBounceWaits ?? true;
    this.timeBudgetMs = options.timeBudgetMs ?? Infinity;
    this.allowed = this.timeBudgetMs;
    this.turnBudgetMs = options.turnBudgetMs ?? { own: Infinity, others: Infinity };
    this.now = options.now ?? Date.now;
    this.trace = options.trace;
    this.onScore = options.onScore;
    this.passMemoMode = options.passMemo ?? "on";
  }

  /** Whether this window is one `passMemo` covers: an empty stack, nothing
   * to answer, outside our own main phases, and not the last window before
   * our turn, where the end-of-turn rules release what they held. */
  private passMemoWindow(state: GameState): boolean {
    if (this.passMemoMode === "off" || state.awaiting !== null || state.zones.shared.stack.length > 0) return false;
    const step = state.turn.step;
    const ours = state.turnOrder[state.turn.activePlayerIndex] === this.playerId;
    if (ours && (step === "precombat-main" || step === "postcombat-main")) return false;
    return !this.isEndOfTurnBeforeOurs(state);
  }

  /** The casts and activations this bot has had each player it controls make,
   * and in which turn (`STAND_IN_PLAYS`). */
  private readonly standInPlays = new Map<PlayerId, { turn: number; made: number }>();

  /** Another player's decisions (rule 723) are answered for this bot's good,
   * on what this seat may know (`fairView`: that player's hand, which it
   * sees, and no library's order). */
  standIn(player: PlayerId): PlayerController {
    let plays = this.standInPlays.get(player);
    if (plays === undefined) this.standInPlays.set(player, (plays = { turn: -1, made: 0 }));
    return new EvalStandIn(player, this.playerId, this.cards, this.weights, (view) => this.fairView(view), plays);
  }

  /** Every decision reads a permanent's track record off the real board in
   * front of it, never off a position its own search only simulated — see
   * `withTrackRecordEvidence`. */
  act(real: ControllerView): Action {
    const view = this.fairView(real);
    const memo = new Map<string, readonly AttackerDeclaration[]>();
    const seat =
      this.rolloutAttacks === "v1" ? null : () => new RealAttacksController(this.playerId, this.cards, this.weights, memo);
    this.attackMemo = memo;
    // A swing back is its own decision's (`swingBack`): the priority search
    // says when one is wanted.
    this.swingTurn = null;
    this.swingBacks.clear();
    const action = withOwnPlan(view.state, this.playerId, this.planOfDeck(view.state), () =>
      withOwnCombos(this.playerId, this.combosReady(view.state), () =>
        withOurAttackSeat(seat, () =>
          withLibraryTop(this.libraryTopAt(view), () =>
            withLandsInPlay(view.state, this.cards, this.playerId, () => this.answer(view)),
          ),
        ),
      ),
    );
    // The answer was reached on cards dealt for the seat (`fairView`), and
    // is played at the real table: tried there first on a copy, so nothing
    // the two disagree on is ever thrown mid-game. Refused, the plan goes
    // and v1 answers, from what the real game offers.
    if (view === real || action.type === "pass-priority" || real.legalActionsAfter === undefined) return action;
    if (real.legalActionsAfter(action) !== null) return action;
    this.turnPlan = null;
    this.refusedAnswers += 1;
    const instead = super.act(view);
    if (real.legalActionsAfter(instead) !== null || real.state.awaiting !== null) return instead;
    return { type: "pass-priority", player: this.playerId };
  }

  /** What this seat's own deck is trying to do (`readDeckPlan`), read once a
   * game: the cards a player owns don't change. */
  private deckPlan: DeckBias | null | undefined = undefined;

  private planOfDeck(state: GameState): DeckBias | null {
    if (this.deckPlan === undefined) {
      const commanders = Object.values(state.objects).flatMap((o) => (o.isCommander && o.owner === this.playerId ? [o.cardName] : []));
      this.deckPlan = readDeckPlan(this.cards, ownedCardNames(state, this.playerId), commanders);
    }
    return this.deckPlan;
  }

  /**
   * The `libraryTop` feature's context for a decision in `view` (`fairView`'s,
   * where the cards the seat can place lie where they are): the run of our
   * library's top it knows. `null` when the bot reads the real library order,
   * or holds no library.
   */
  private libraryTopAt(view: ControllerView): LibraryTop | null {
    if (this.libraryOrder === "real") return null;
    const me = this.playerId;
    const library = view.state.zones.perPlayer[me]?.library;
    if (library === undefined || library.length === 0) return null;
    const sight = hiddenCardsInSight(view.state, this.cards, me);
    const { top } = knownEnds(library, this.memory.placed[me], sight.tops[me] ?? null);
    return libraryTopOf(view.state, this.cards, me, library.slice(0, top));
  }

  /** How often this turn a trigger of one card, or a copy of one spell, was
   * aimed at another of its own kind, by name (`notItselfForever`). */
  private selfAimed: { turn: number; readonly by: Map<string, number> } = { turn: -1, by: new Map() };

  /**
   * `action`, unless it aims a card's trigger at its own kind once more than
   * {@link SELF_AIMED_MOST} times this turn: then at the best of anything else
   * it may. Esper Terra, copied without being legendary, makes a copy of target
   * enchantment as she enters, and the best enchantment was Esper Terra: each
   * copy asked again, 1,800 times, until the game was called a draw (a bench
   * game, 2026-12-16). A player takes a few and stops. With nothing else to
   * aim at the loop is the rules' to end (104.4b).
   *
   * On the stack its own kind is any spell or ability that only copies
   * (`onlyCopies`), for a copy of one: Flare of Duplication's copies aimed at
   * the Flare they came from (2026-12-21). v1 doesn't, so it takes a search
   * that likes what each copy sets off (Archmage Emeritus). Past the cap the
   * copy's targets are left as they are (rule 707.10c).
   */
  private notItselfForever(view: ControllerView, action: Extract<Action, { type: "choose-targets" }>): Action {
    const state = view.state;
    const legal = view.legalActions().find((l) => l.kind === "choose-targets");
    if (legal?.kind !== "choose-targets") return action;
    const copy = state.pendingCopyTargets?.copy;
    const copier = copy !== undefined && onlyCopies(state, this.cards, copy);
    const own = (ref: TargetRef | null | undefined): boolean => {
      const object = ref?.kind === "object" ? state.objects[ref.object] : undefined;
      if (object === undefined) return false;
      if (object.zone === "stack") return rulesTextName(object) === legal.cardName || (copier && onlyCopies(state, this.cards, object.id));
      return object.zone === "battlefield" && rulesTextName(object) === legal.cardName;
    };
    if (!action.targets.some(own)) return action;
    if (this.selfAimed.turn !== state.turn.number) this.selfAimed = { turn: state.turn.number, by: new Map() };
    const times = (this.selfAimed.by.get(legal.cardName) ?? 0) + 1;
    this.selfAimed.by.set(legal.cardName, times);
    if (times <= SELF_AIMED_MOST) return action;
    const taken = new Set(action.targets.flatMap((t) => (t?.kind === "object" ? [t.object] : [])));
    const current = state.awaiting?.kind === "choose-targets" ? state.awaiting.current : undefined;
    const targets = action.targets.map((ref, slot) => {
      if (!own(ref) || ref?.kind !== "object") return ref;
      const zone = state.objects[ref.object]?.zone;
      const elsewhere = (t: TargetRef): boolean => !own(t) && (t.kind !== "object" || state.objects[t.object]?.zone === zone);
      // A copy keeps what its original is aimed at while that is still there:
      // it lies further down the stack, so the round ends.
      const kept = current?.[slot];
      if (kept !== undefined && elsewhere(kept)) return kept;
      const others = (legal.options[slot] ?? []).flatMap((t) => (t.kind === "object" && elsewhere(t) && !taken.has(t.object) ? [t.object] : []));
      const best = byManaValue(state, this.cards, others, this.playerId)[0];
      return best === undefined ? (kept ?? ref) : ({ kind: "object", object: best } as const);
    });
    return { ...action, targets };
  }

  /** `act`'s answer, on the view the seat may plan on. */
  private answer(view: ControllerView): Action {
    const { turn, awaiting, priority, zones } = view.state;
    const ours = priority.holder === this.playerId && activePlayerOf(view.state) === this.playerId;
    if (ours && awaiting === null && zones.shared.stack.length === 0 && turn.step.endsWith("main") && this.comboLines) {
      // A copy: the game goes on writing in the zones this one shares with it.
      const some = (this.combosOfDeck(view.state) ?? []).some((combo) => !isDecisive(combo));
      this.quiet = some ? Game.fromSnapshot(withoutLog(view.state), { registry: this.cards }).state : null;
    }
    // A combo line goes first, and off the decision's clock: its search is
    // bounded by its own count of moves and, on the clock, its own time
    // (`COMBO_CLOCK_BUDGETS`), and charged to the decision's it left
    // the window's own search no time when it found nothing (and aborted
    // its own simulations).
    const severalFound = awaiting?.kind === "choose-from-zone" && awaiting.max > 1;
    const fromCombo = this.comboStep(view) ?? (severalFound ? null : this.comboTutor(view)) ?? this.answerAssembled(view);
    // Not a step that pays life into an opponent's ping in answer
    // (`paysLifeIntoPing`): Aetherflux Reservoir with Bloodthirsty Conqueror
    // is a combo, and its first 50 life is gone before anything comes back.
    // A loop's mark is judged by the step it is put down for.
    const step = fromCombo?.type === "mark-loop" ? (this.comboLine?.steps[this.comboLine.next]?.action ?? fromCombo) : fromCombo;
    if (fromCombo !== null && step !== null && !this.paysLifeIntoPing(view.state, step)) {
      this.lastDecision = audit(view.state.awaiting === null ? "priority" : "decision", null, "combo line");
      return this.acted(view, fromCombo);
    }
    const spending = this.now();
    const bought = this.spendLoopMana(view);
    this.manaLoops.ms += this.now() - spending;
    if (bought !== null) {
      this.lastDecision = audit(view.state.awaiting === null ? "priority" : "decision", null, "loop's mana");
      return this.acted(view, bought);
    }
    const toFinish = this.finishOn(view);
    if (toFinish !== null) {
      this.lastDecision = audit(view.state.awaiting === null ? "priority" : "decision", null, "finishing");
      return this.acted(view, toFinish);
    }
    // On the way to the attack the hand is kept for; planned anew at each
    // window of the main phase.
    if (ours && turn.step === "precombat-main") this.attackCasts = null;
    if (this.attackCasts?.turn === turn.number && ours && awaiting === null && turn.step === "begin-combat" && zones.shared.stack.length === 0) {
      this.lastDecision = audit("priority", null, "kept for the attack");
      return { type: "pass-priority", player: this.playerId };
    }
    const pump = this.pumpOn(view);
    if (pump !== null) {
      this.lastDecision = audit("priority", null, "pumps for the kill");
      return this.acted(view, pump);
    }
    if (this.turnIsUp(view.state)) {
      this.lastDecision = audit("priority", null, "turn is up");
      return { type: "pass-priority", player: this.playerId };
    }
    this.ahead = 0;
    const searched = this.onClock(view.state, () =>
      this.keepsTheTurn(view, this.deferToPlan(view, withTrackRecordEvidence(view.state, () => this.actSearched(view)))),
    );
    const action = this.keepPieces(view, severalFound ? this.withPiece(view, searched) : this.orTutor(view, searched));
    if (action.type === "choose-targets") return this.notItselfForever(view, action);
    if (action.type !== "activate-ability") return action;
    // The search leaves out what the cap has reached; v1's pick and a turn
    // plan's step come by other roads.
    const offer = view
      .legalActions()
      .find((a) => a.kind === "activate-ability" && a.source === action.source && a.abilityIndex === action.abilityIndex);
    const text = offer?.kind === "activate-ability" ? offer.text : undefined;
    if (!this.mayActivate(view.state, action.source, action.abilityIndex, text)) {
      return { type: "pass-priority", player: this.playerId };
    }
    this.activationCap.note(view.state.turn.number, action.source, action.abilityIndex);
    // v1's own count too (`MAX_ACTIVATIONS_PER_TURN`): of what is played, not
    // of what v1 proposed and the search turned down.
    this.noteActivation(view.state.turn.number, action.source, action.abilityIndex);
    return action;
  }

  /**
   * `view` with nothing in it the seat can't know of the cards it can't see
   * (`withHiddenCards`): the state every search of this decision reads and
   * copies, and the looks ahead a view offers, taken from that state too.
   * What is legal now is the real game's (where an unseen card lies changes
   * none of it; a card the seat can see or the decision names is left where
   * it is). The seat's memory takes in the real game first (`observe`). The
   * view itself under `libraryOrder: "real"`.
   */
  private fairView(view: ControllerView): ControllerView {
    if (this.libraryOrder === "real") return view;
    observe(this.memory, view.state, this.cards, this.playerId);
    const state = withHiddenCards(view.state, this.cards, this.playerId, {
      memory: this.memory,
      hands: this.opponentHands,
    });
    const registry = this.cards;
    const player = view.player;
    const after = (action: Action | readonly Action[], keepEvents: boolean): Game => {
      const copy = Game.fromSnapshot(keepEvents ? state : withoutLog(state), { registry });
      for (const each of Array.isArray(action) ? action : [action]) copy.dispatch(each as Action);
      return copy;
    };
    const tried = <T>(look: () => T): T | null => {
      try {
        return look();
      } catch {
        // A refusal means "nothing learned", as the game's own looks say.
        return null;
      }
    };
    return {
      ...view,
      state,
      ...(view.legalActionsAfter === undefined
        ? {}
        : { legalActionsAfter: (action) => tried(() => after(action, false).legalActions(player)) }),
      ...(view.viewAfter === undefined
        ? {}
        : { viewAfter: (action) => tried(() => after(action, false).controllerView(player)) }),
      ...(view.continueAfter === undefined
        ? {}
        : { continueAfter: (action) => tried(() => after(action, true).controllerView(player)) }),
    };
  }

  /** Whether activating `action` again replaces what the last activation
   * did instead of adding to it: its effect makes something a copy
   * (`makesACopy`), and only the last copy to resolve stands. */
  private replacesItself(state: GameState, action: Action): boolean {
    if (action.type !== "activate-ability") return false;
    return makesACopy(textOf(this.cards, state.objects[action.source])?.activated[action.abilityIndex]?.effect);
  }

  /**
   * Whether `activationCap` still allows this ability this turn. One that
   * makes creatures isn't used once we have creatures to spare
   * (`creaturesToSpare`), sooner for a second use in the turn than a first.
   * `text` is the ability's as it's offered, for one the permanent has gained.
   */
  private mayActivate(state: GameState, source: ObjectId, abilityIndex: number, text: string | undefined): boolean {
    const ability = this.activatedOn(state, source, abilityIndex, text);
    const turn = state.turn.number;
    if (!this.activationCap.allows(turn, source, abilityIndex, ability !== undefined && isFreeCost(ability.cost))) return false;
    if (ability === undefined || tokensPerFiring(this.cards, ability.effect, ability.targets) === 0) return true;
    return !creaturesToSpare(state, this.cards, this.playerId, this.activationCap.used(turn, source, abilityIndex) > 0);
  }

  /** The activated ability at `abilityIndex` of `source`: printed on it, or
   * gained from another permanent (Marvin, Murderous Mimic has Krenko's) and
   * so found by its `text` on the one that has it printed. */
  private activatedOn(state: GameState, source: ObjectId, abilityIndex: number, text: string | undefined): ActivatedAbility | undefined {
    const printedOn = (id: ObjectId): readonly ActivatedAbility[] => textOf(this.cards, state.objects[id])?.activated ?? [];
    const printed = printedOn(source)[abilityIndex];
    if (printed !== undefined || text === undefined) return printed;
    for (const id of state.zones.shared.battlefield) {
      const its = printedOn(id).find((a) => a.text === text);
      if (its !== undefined) return its;
    }
    return undefined;
  }

  /**
   * Runs one decision with its clock (`timeBudgetMs`) started as it's asked:
   * every search it makes (`budget`) shares the one deadline, counted from
   * here — an attack declaration reached through `act` included — and not
   * from whenever the search itself begins. A priority search starts after
   * v1's own pick (`super.act`), its baseline, and v1 looking at each land
   * on offer took up to 1.9s on a wide board with Ramunap Excavator's 26 —
   * after which the land search spent its whole second as well, 3s in all
   * (2026-10-18). Counted from the ask, that search is out of time already
   * and plays v1's land.
   */
  private onClock<T>(state: GameState, decide: () => T): T {
    if (this.timeBudgetMs === Infinity || this.askedAt !== null) return decide();
    const turn = state.turn.number;
    if (this.taken.turn !== turn) this.taken = { turn, ms: 0 };
    const { own, others } = this.turnBudgetMs;
    const left = (activePlayerOf(state) === this.playerId ? own : others) - this.taken.ms;
    this.allowed = Math.min(this.timeBudgetMs, Math.max(LEAST_ALLOWED_MS, left / 3));
    const askedAt = this.now();
    this.askedAt = askedAt;
    try {
      // The same deadline inside every rollout the decision runs.
      return withRolloutDeadline(askedAt + this.allowed, this.now, decide);
    } finally {
      this.askedAt = null;
      this.taken.ms += this.now() - askedAt;
    }
  }

  /**
   * Whether this turn of ours has gone on long enough (`turnBudgetMs`): its
   * allowance taken `TURN_IS_UP` times over, as only a loop does. Ashling's
   * seat evoked Greenwarden of Murasa, took the card back with its token's
   * trigger and cast it again, 432 times by the end of twenty minutes
   * (2026-12-15): each was worth a little more than stopping, and none was
   * given the time to see that the attack had long since won. Passing is the
   * way to that attack. An opponent's spell or ability on top of the stack is
   * still answered, and a combo line already found is played out before this
   * is asked.
   */
  private turnIsUp(state: GameState): boolean {
    if (this.turnBudgetMs.own === Infinity || state.awaiting !== null) return false;
    if (this.taken.turn !== state.turn.number || this.taken.ms < this.turnBudgetMs.own * TURN_IS_UP) return false;
    if (activePlayerOf(state) !== this.playerId) return false;
    const top = state.zones.shared.stack.at(-1);
    return top === undefined || state.objects[top]?.controller === this.playerId;
  }

  /**
   * The next step of a combo line (`combo-lines.ts`): the line being played,
   * while each step's board is the one it was found on (`comboKey`) — an
   * opponent's answer that changes it ends the line, and the search takes
   * over — or a new line, searched for at our main phase's priority with
   * nothing on the stack once a combo Spellbook lists is assembled, once a
   * turn for each set of combos ready and again, up to {@link COMBO_ASKS}
   * times, as our permanents change.
   */
  private comboStep(view: ControllerView): Action | null {
    if (!this.comboLines) return null;
    const state = view.state;
    const me = this.playerId;
    const line = this.comboLine;
    if (line !== null) {
      const shortcut = this.comboShortcut(view, line);
      if (shortcut !== null) return shortcut;
      const step = line.steps[line.next];
      if (line.turn === state.turn.number && step !== undefined && step.key === comboKey(state, me) && stillHeld(state, me, step.action)) {
        line.next += 1;
        // A loop that makes mana lists its first time round alone: the others
        // are the shortcut still to be proposed.
        if (line.next >= line.steps.length && (line.cycle === undefined || line.cycle.proposed)) {
          this.comboLine = null;
          this.comboPlayed = { turn: state.turn.number, out: line.out };
        }
        return step.action;
      }
      this.comboLine = null;
    }
    if (state.awaiting !== null || state.zones.shared.stack.length > 0 || state.priority.holder !== me) return null;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me) return null;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return null;
    if (this.manaLoops.turn !== state.turn.number) this.manaLoops = NO_MANA_LOOP(state.turn.number);
    // The mana of a loop is spent before anything is searched for again.
    if (this.manaLoops.spender !== null) return null;
    // A line played to its end that put an opponent out with others left: the
    // same loop is there to put out the next, so it is looked for again. Not
    // one whose copies have yet to attack.
    const out = state.turnOrder.filter((p) => state.players[p]?.hasLost === true).length;
    if (this.comboPlayed !== null) {
      if (this.comboPlayed.turn === state.turn.number && out > this.comboPlayed.out) this.comboAsked = { turn: -1, boards: [], ms: 0 };
      this.comboPlayed = null;
    }
    const ready = readyCombos(state, me, this.combosOfDeck(state));
    if (ready.length === 0) {
      this.tutorAt = state;
      return null;
    }
    // Spent in this phase with nothing left worth paying for: only a combo
    // that wins, now that more of the library is in hand.
    const looped = this.manaLoops.times;
    if (this.manaLoops.spentIn === state.turn.step && !ready.some(isDecisive)) return null;
    // Once a turn for the combos ready, and again as the board they would be
    // played on changes: Molten Duplication had nothing to copy until the
    // turn's first creature was down.
    const asked = [
      state.turn.number,
      ...ready.map((c) => c.cards.map((card) => card.name).join("+")),
      state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me && !state.objects[id]?.isToken).length,
      looped,
    ].join();
    if (this.comboAsked.turn !== state.turn.number) this.comboAsked = { turn: state.turn.number, boards: [], ms: 0 };
    const asks = this.comboAsked;
    const left = this.allowed * (COMBO_CLOCK_BUDGETS + looped) - asks.ms;
    if (asks.boards.includes(asked) || asks.boards.length >= COMBO_ASKS + looped || (this.timeBudgetMs !== Infinity && left <= 0)) {
      if (looped === 0) this.tutorAt = state;
      return null;
    }
    asks.boards.push(asked);
    // A win first, with the whole budget. Failing that, if some loop closed,
    // one played for the board it leaves when that's well ahead of passing
    // (infinite Goblins without haste, infinite mana), on a smaller budget of
    // its own.
    // On the clock, both stop at `COMBO_CLOCK_BUDGETS` of it (bot:lag,
    // 2026-11-29: 600 nodes on a wide board ran 2.7-13.5 s of a 1 s decision),
    // what the turn's earlier asks took counted.
    const began = this.now();
    const until = this.timeBudgetMs === Infinity ? Infinity : (this.askedAt ?? began) + left;
    const clock = until === Infinity ? {} : { expired: () => this.now() >= until };
    const searched = searchCombos(state, this.cards, me, ready, {
      ...COMBO_SEARCH_LIMITS,
      ...clock,
      value: (end) => evaluateState(end, this.cards, me, this.weights),
      margin: COMBO_VALUE_MARGIN,
      valueNodes: COMBO_VALUE_NODES,
    });
    asks.ms += this.now() - began;
    this.comboDraws =
      searched.drawing.length > 0 ? { turn: state.turn.number, keys: new Set(searched.drawing.map(drawKey)) } : null;
    const found = searched.line;
    if (found === null || found.steps.length === 0) {
      if (looped === 0) this.tutorAt = state;
      return null;
    }
    if (found.mana === true) {
      const pieces = new Set(found.combo.cards.flatMap((card) => pieceNames(card.name)));
      const moves = new Set(found.steps.slice(found.cycle?.start ?? 0).flatMap(({ action }) => loopMove(state, action) ?? []));
      this.manaLoops = { turn: state.turn.number, times: looped, bought: this.manaLoops.bought, spender: new EndlessManaController(me, this.cards), spentIn: null, combo: found.combo, pieces, moves, made: found.made ?? [], asked: new Set(), ms: this.manaLoops.ms };
    }
    this.takeLine(state, found);
    return this.comboStep(view);
  }

  /** `found` is the line to play from `state`. */
  private takeLine(state: GameState, found: ComboLine): void {
    const cycle = found.cycle !== undefined && found.cycle.times >= SHORTCUT_AT ? { ...found.cycle, marked: false, proposed: false } : undefined;
    if (found.mana === true) this.manaLoops.times += ONE_ROUND;
    const out = state.turnOrder.filter((p) => state.players[p]?.hasLost === true).length;
    this.comboLine = { turn: state.turn.number, steps: found.steps, next: 0, out, mana: found.mana === true, ...(cycle !== undefined ? { cycle } : {}) };
  }

  /**
   * The mana of a loop gone round for it (`ComboLine.mana`), spent by v1's
   * rules, one thing after another until none is left worth paying for. The
   * search has a second for each choice, which with twenty cards in hand and
   * a hundred mana floating is no time at all: with Kinnan, Bonder Prodigy,
   * Basalt Monolith and Thrasios, Triton Hero it drew Walking Ballista and
   * twenty cards more, passed with 89 mana and discarded them (2026-12-31).
   * A search of the library is still its own, and what an opponent puts on
   * the stack.
   */
  private spendLoopMana(view: ControllerView): Action | null {
    const { state } = view;
    const me = this.playerId;
    const { turn, spender } = this.manaLoops;
    if (spender === null || turn !== state.turn.number || activePlayerOf(state) !== me) return null;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return null;
    const { awaiting } = state;
    if (awaiting !== null) {
      if (awaiting.player !== me) return null;
      if (awaiting.kind === "choose-from-zone" && awaiting.max === 1 && awaiting.eligible.length > SMALL_CHOICE) return null;
      return spender.act(view);
    }
    if (state.priority.holder !== me) return null;
    // What we have bought resolves before the next is: activated over a stack
    // of our own, Urza, Lord High Artificer took the last of the mana, thirty
    // times, and the Basalt Monolith that made it.
    const { stack } = state.zones.shared;
    if (stack.some((id) => state.objects[id]?.controller !== me)) return null;
    if (stack.length > 0) return { type: "pass-priority", player: me };
    const enough = this.manaLoops.bought >= MOST_BOUGHT || (this.timeBudgetMs !== Infinity && this.manaLoops.ms > this.allowed * SPENDING_BUDGETS);
    const action: Action | "more" = enough ? { type: "pass-priority", player: me } : this.nextBought(spender, state, view);
    if (action === "more") {
      const { line } = searchCombos(state, this.cards, me, [this.manaLoops.combo!], { ...COMBO_SEARCH_LIMITS, nodes: LOOP_AGAIN_NODES, wanted: true });
      // No way round again (a piece of it gone): what floats is all there is.
      if (line === null || (line.mana !== true && !line.wins)) {
        this.manaLoops.times = MANA_LOOPS_A_TURN;
        return this.spendLoopMana(view);
      }
      // Nor is there more to buy where what we bought has it win by itself.
      if (line.mana !== true) this.manaLoops.spender = null;
      this.takeLine(state, line);
      return this.comboStep(view);
    }
    if (action.type === "pass-priority") {
      // Nothing left to buy, and what still floats goes with the phase: the
      // search, asked what to do with it, dug on through the library.
      this.manaLoops.spender = null;
      this.manaLoops.spentIn = state.turn.step;
      return action;
    }
    if (action.type === "activate-ability") {
      this.comboLine = this.sameAgain(state, action);
      if (this.comboLine !== null) return this.comboStep(view);
    }
    spender.did(turn, action);
    this.manaLoops.bought += 1;
    return action;
  }

  /**
   * What `spender` does next in `state` (`view`: at the real table), with as
   * much mana as it likes; `"more"` where that is more than floats, and for
   * an X, which takes what there is, where there isn't plenty.
   */
  private nextBought(spender: EndlessManaController, state: GameState, view: ControllerView): Action | "more" {
    if (this.manaLoops.times >= MANA_LOOPS_A_TURN) return spender.next(view);
    const plenty = plentyOfMana(state, this.cards, this.playerId);
    const floating = poolSize(state.players[this.playerId].manaPool);
    const enough = floating >= plenty;
    const here = this.shownToSpend(state, 0);
    for (;;) {
      const wanted = spender.next(this.shownToSpend(state, plenty));
      if (wanted.type === "pass-priority") return wanted;
      // Round again while the lands that begin it are untapped.
      if (floating < LOOP_STARTS_WITH) return "more";
      const takesAll = (wanted as { readonly xValue?: number }).xValue !== undefined;
      if (takesAll && enough) {
        // What our lands could add to it stays with them: the payment takes
        // what floats first, down to what the loop begins again with.
        const lands = state.zones.shared.battlefield.filter((id) => {
          const object = state.objects[id];
          return object?.controller === this.playerId && !object.tapped && hasManaAbility(state, this.cards, object);
        }).length;
        const most = spender.next(here);
        const { xValue, division } = most as { readonly xValue?: number; readonly division?: unknown };
        return xValue !== undefined && division === undefined && xValue > 2 * lands ? ({ ...most, xValue: xValue - lands } as Action) : most;
      }
      if (!takesAll && here.legalActionsAfter?.(wanted) != null) return wanted;
      if (!enough) return "more";
      // Not for want of this mana: a colour the loop doesn't make.
      spender.leave(wanted);
    }
  }

  /**
   * `state` as the spender of a loop's mana is shown it, with `more` of that
   * mana floating: without what the loop's next time round takes. The
   * {@link LOOP_STARTS_WITH} aren't there, its own sources of mana are tapped
   * and its own moves not on offer. An X spell for all there was tapped
   * Basalt Monolith and every land with it, and that was the end of the mana.
   */
  private shownToSpend(state: GameState, more: number): ControllerView {
    const me = this.playerId;
    const pool = [...state.players[me].manaPool];
    for (let keep = Math.min(LOOP_STARTS_WITH, poolSize(pool)); keep > 0; keep -= 1) takePoolUnit(pool, pool.length - 1);
    if (more > 0) pool.push(...this.manaLoops.made.map((unit) => ({ ...unit, count: more })));
    const objects = { ...state.objects };
    for (const id of state.zones.shared.battlefield) {
      const object = objects[id];
      if (object === undefined || object.controller !== me || object.tapped || !this.manaLoops.pieces.has(object.cardName)) continue;
      if (hasManaAbility(state, this.cards, object)) objects[id] = { ...object, tapped: true };
    }
    const kept = { ...withoutLog(state), objects, players: { ...state.players, [me]: { ...state.players[me], manaPool: pool } } };
    const shown = Game.fromSnapshot(kept, { registry: this.cards }).controllerView(me);
    // But for what a piece untaps itself for to be used again: Staff of
    // Domination draws a card each time.
    const isLoops = (offer: LegalAction): boolean => {
      const move = loopMove(state, offer);
      if (move === null || !this.manaLoops.moves.has(move)) return false;
      return offer.kind !== "activate-ability" || objects[offer.source] !== state.objects[offer.source] || !this.untapsItself(offer);
    };
    // Nor does a piece of it pay for anything: Reshape sacrificed Rings of
    // Brighthearth, and there was no way round again.
    const spare = (offer: LegalAction): readonly LegalAction[] => {
      const left = sparing(state, offer, this.manaLoops.pieces);
      return left === null ? [] : [left];
    };
    return { ...shown, legalActions: () => shown.legalActions().filter((offer) => !isLoops(offer)).flatMap(spare) };
  }

  /** Whether `offer` is an ability that untaps its own source. */
  private untapsItself(offer: Extract<LegalAction, { kind: "activate-ability" }>): boolean {
    const effect = this.cards.has(offer.cardName) ? this.cards.get(offer.cardName).activated[offer.abilityIndex]?.effect : undefined;
    return effect?.kind === "untap" && effect.target === "source";
  }

  /**
   * `action` as a line that repeats it, where it is what we would go on
   * doing and leaves everything a loop is known by as it was (Walking
   * Ballista's counters, a point at a time): to be taken as one shortcut,
   * what it asks on the way answered the same each time (Rings of
   * Brighthearth's "pay {2} to copy that"). `null` where it isn't done
   * {@link SHORTCUT_AT} times over.
   */
  private sameAgain(state: GameState, action: Extract<Action, { type: "activate-ability" }>): EvalBotController["comboLine"] {
    const me = this.playerId;
    const ability = `${action.source}#${action.abilityIndex}`;
    if (this.manaLoops.asked.has(ability)) return null;
    const same = JSON.stringify(action);
    const signature = loopSignature(state, me);
    const spender = new EndlessManaController(me, this.cards);
    const steps: ComboStep[] = [];
    let at: GameState | null = state;
    let times = 0;
    let short = false;
    while (times < MAX_SAME_AGAIN) {
      const round: ComboStep[] = times === 0 ? steps : [];
      at = this.playedOnce(at, action, spender, round);
      if (at === null || loopSignature(at, me) !== signature || round.length !== steps.length) break;
      times += 1;
      const next = this.nextBought(spender, at, Game.fromSnapshot(at, { registry: this.cards }).controllerView(me));
      short = next === "more";
      if (JSON.stringify(next) !== same) break;
    }
    if (times < SHORTCUT_AT) {
      // Nor will it be, on this board or the next, but where only the mana
      // for it ran out: not looked at again.
      if (!short) this.manaLoops.asked.add(ability);
      return null;
    }
    const out = state.turnOrder.filter((p) => state.players[p]?.hasLost === true).length;
    const cycle = { start: 0, length: steps.length, times, marked: false, proposed: false };
    return { turn: state.turn.number, steps, next: 0, out, cycle };
  }

  /** `action` on a copy of `state` until it has resolved and we have priority
   * with nothing on the stack, everyone else passing: that state, our moves on
   * the way in `steps`; `null` where it doesn't come to that. */
  private playedOnce(state: GameState, action: Action, spender: EndlessManaController, steps: ComboStep[]): GameState | null {
    const me = this.playerId;
    const sim = Game.fromSnapshot(withoutLog(state), { registry: this.cards });
    const play = (move: Action): void => {
      steps.push({ action: move, key: comboKey(sim.state, me), what: "" });
      sim.dispatch(move);
    };
    try {
      play(action);
      for (let i = 0; i < STEPS_TO_RESOLVE; i += 1) {
        sim.advanceUntil((s) => s.result.over || s.awaiting !== null || s.priority.holder === me);
        const { result, awaiting, zones } = sim.state;
        if (result.over || (awaiting !== null && awaiting.player !== me)) return null;
        if (awaiting === null && zones.shared.stack.length === 0 && sim.state.pendingTriggers.length === 0) return sim.state;
        play(awaiting === null ? { type: "pass-priority", player: me } : spender.next(sim.controllerView(me)));
      }
    } catch {
      // The engine refused a step of it.
    }
    return null;
  }

  /**
   * A combo line's cycle taken as a shortcut (rule 732.2a,
   * `docs/plans/loop-shortcuts.md`): the loop marked as its first time round
   * begins, and once that is played and the engine offers the repeat, the
   * other times round proposed at once — the line then picks up after them.
   * Nothing (`null`) where the line plays its next step itself: before the
   * cycle, inside its first time round, or where the engine doesn't offer
   * the repeat (the position it came back to isn't the marked one).
   */
  private comboShortcut(view: ControllerView, line: NonNullable<EvalBotController["comboLine"]>): Action | null {
    const cycle = line.cycle;
    if (cycle === undefined || cycle.proposed || line.turn !== view.state.turn.number) return null;
    const me = this.playerId;
    if (!cycle.marked && line.next === cycle.start) {
      if (view.state.awaiting !== null || view.state.priority.holder !== me) return null;
      cycle.marked = true;
      return { type: "mark-loop", player: me };
    }
    if (cycle.marked && line.next === cycle.start + cycle.length) {
      cycle.proposed = true;
      if (!view.legalActions().some((offer) => offer.kind === "propose-shortcut")) return null;
      line.next = cycle.start + cycle.length * cycle.times;
      if (line.mana === true) this.manaLoops.times += 1 - ONE_ROUND;
      return { type: "propose-shortcut", player: me, times: cycle.times - 1 };
    }
    return null;
  }

  /**
   * A search of our library for a card, answered with the one piece a
   * decisive combo of our deck waits on (`oneShort`), when the search offers
   * it and it goes somewhere the combo can use it from. The decision's own
   * search scores a card in hand at a flat rate and can't see the combo.
   */
  private comboTutor(view: ControllerView): Action | null {
    if (!this.comboLines) return null;
    const state = view.state;
    const awaiting = state.awaiting;
    const me = this.playerId;
    if (awaiting === null || awaiting.kind !== "choose-from-zone" || awaiting.player !== me) return null;
    if (awaiting.min > 1 || awaiting.max < 1) return null;
    const fromLibrary = awaiting.eligible.filter((id) => state.objects[id]?.zone === "library" && state.objects[id]?.owner === me);
    if (fromLibrary.length === 0) return null;
    const where =
      awaiting.destination === "hand" || awaiting.destination === "library-top"
        ? "H"
        : awaiting.destination === "battlefield"
          ? "B"
          : awaiting.destination === "graveyard"
            ? "G"
            : null;
    if (where === null) return null;
    // With a loop's mana what is left to find is the card that wins with it,
    // and short of that one that goes through the library for it: Kinnan,
    // Bonder Prodigy's five cards at a time are for Thrasios, Triton Hero, and
    // the bot took the biggest creature.
    if (where !== "G" && this.manaLoops.turn === state.turn.number && this.manaLoops.times > 0) {
      const out = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me);
      const held = [...(state.zones.perPlayer[me]?.hand ?? []), ...out];
      const killer = where === "H" && killerAmong(state, this.cards, held) === undefined ? killerAmong(state, this.cards, fromLibrary) : undefined;
      const digger = killer === undefined ? diggerAmong(state, this.cards, fromLibrary) : undefined;
      const found = killer ?? digger;
      if (found !== undefined) return { type: "choose-from-zone", player: me, chosen: [found] };
    }
    for (const { combo, missing } of oneShort(state, me, this.combosOfDeck(state))) {
      const piece = combo.cards.find((c) => c.name === missing);
      // A card put on top of the library is drawn next: as good as in hand.
      if (piece === undefined || !(piece.zones.includes(where) || (where === "H" && piece.zones.includes("B")))) continue;
      const names = pieceNames(missing);
      const found = fromLibrary.find((id) => names.includes(state.objects[id]!.cardName));
      if (found !== undefined) return { type: "choose-from-zone", player: me, chosen: [found] };
    }
    const found = where === "G" ? null : this.pieceForMana(state, fromLibrary);
    return found === null ? null : { type: "choose-from-zone", player: me, chosen: [found] };
  }

  /**
   * `action`, several cards found at once, with the one a combo waits on
   * (`comboTutor`) first among them: on top of the others, and in place of the
   * last where no more may be taken. It was the only Goblin that Goblin
   * Recruiter found, of any number (JGD5S-1 turn 15).
   */
  private withPiece(view: ControllerView, action: Action): Action {
    const { awaiting } = view.state;
    if (action.type !== "choose-from-zone" || awaiting?.kind !== "choose-from-zone") return action;
    const piece = this.comboTutor(view);
    if (piece?.type !== "choose-from-zone") return action;
    const others = action.chosen.filter((id) => !piece.chosen.includes(id));
    const both: Action = { ...action, chosen: [...piece.chosen, ...others].slice(0, awaiting.max) };
    return view.viewAfter?.(both) == null ? action : both;
  }

  /** The main phase board with no combo to play, where a tutor for one may be
   * cast (`orTutor`). */
  private tutorAt: GameState | null = null;
  /** How far ahead of passing the last priority search's pick was. */
  private ahead = 0;

  /**
   * The tutor for a combo's last piece (`tutorForCombo`) for `action`, what we
   * would do in a main phase with nothing on the stack: after the land, and
   * not for a play worth more, a kill, or the way out of a board we are dead
   * on. It went ahead of the search the evening it was written, and Maelstrom
   * of the Spirit Dragon found Ancient Gold Dragon where casting The Ur-Dragon
   * was all that kept its seat alive (F52JG-1 turn 39).
   */
  private orTutor(view: ControllerView, action: Action): Action {
    if (this.tutorAt !== view.state || action.type === "play-land" || this.ahead > TUTOR_FIRST) return action;
    if (BEFORE_A_TUTOR.has(this.lastDecision?.via ?? "")) return action;
    const tutor = this.tutorForCombo(view);
    if (tutor === null || this.paysLifeIntoPing(view.state, tutor)) return action;
    // A source of mana that leaves enough for it goes first: Talisman of
    // Hierarchy (XWMY8-1 turn 44).
    const rock = action.type === "cast-spell" && textOf(this.cards, view.state.objects[action.card])?.activated.some(isManaAbility) === true;
    const stillThere = (offer: LegalAction): boolean =>
      offer.kind === "cast-spell"
        ? tutor.type === "cast-spell" && offer.card === tutor.card
        : offer.kind === "activate-ability" && tutor.type === "activate-ability" && offer.source === tutor.source && offer.abilityIndex === tutor.abilityIndex;
    if (rock && this.onceResolved(view, action)?.some(stillThere) === true) return action;
    this.lastDecision = audit("priority", null, "combo tutor");
    // What the search would have gone on to do was with this mana.
    this.turnPlan = null;
    this.batch = null;
    return this.acted(view, tutor);
  }

  /** The boards a tutor for a combo's last piece was looked for on this turn. */
  private tutored: { turn: number; readonly boards: Set<string> } = { turn: -1, boards: new Set() };

  /**
   * The cast or activation of ours that finds the one piece a combo waits on
   * (`completes`), where the combo wins by itself or its mana would
   * (`pieceForMana`), and its cards not yet out can be cast by our next turn.
   * The search rates a tutor by a card in hand, whichever it is: with Basalt
   * Monolith and Urza, Lord High Artificer out it spent the mana on two cards
   * off the top, and Reshape stayed in hand (2026-12-31). No piece of the
   * combo pays for it: Diabolic Intent sacrificed Warren Soultrader to find
   * Gravecrawler for it.
   */
  private tutorForCombo(view: ControllerView): Action | null {
    const { state } = view;
    const me = this.playerId;
    const own = state.zones.perPlayer[me];
    if (own === undefined) return null;
    if (this.tutored.turn !== state.turn.number) this.tutored = { turn: state.turn.number, boards: new Set() };
    const board = [own.hand.length, state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === me).length].join();
    if (this.tutored.boards.has(board) || this.tutored.boards.size >= COMBO_ASKS) return null;
    this.tutored.boards.add(board);
    const tutors = view.legalActions().filter((offer) => searchesLibrary(this.cards, offer));
    if (tutors.length === 0) return null;
    // What goes on top of the library stays there only while no fetch land of
    // ours is still to be cracked, and an instant for it has its moment
    // (`isTopTutorDue`): Enlightened Tutor found Heliod, Sun-Crowned and
    // Flooded Strand shuffled him away (E5MJM-1 turn 16).
    const onTop = (action: Action): boolean =>
      !tutors.some((offer) => offer.kind === "activate-ability" && (action.type !== "activate-ability" || offer.source !== action.source)) &&
      !(action.type === "cast-spell" && textOf(this.cards, state.objects[action.card])?.types.includes("instant") === true);
    const mana = manaPayableNow(state, this.cards, me);
    const tried = new Set<ObjectId>();
    for (const { combo, missing } of oneShort(state, me, this.combosOfDeck(state), () => true)) {
      const names = pieceNames(missing);
      const piece = own.library.find((id) => names.includes(state.objects[id]?.cardName ?? ""));
      if (piece === undefined || tried.has(piece)) continue;
      const toCast = combo.cards.reduce((sum, card) => {
        const out = state.zones.shared.battlefield.some((id) => state.objects[id]?.controller === me && pieceNames(card.name).includes(state.objects[id]!.cardName));
        const name = pieceNames(card.name).find((it) => this.cards.has(it));
        return out || name === undefined ? sum : sum + manaValue(parseManaCost(this.cards.get(name).manaCost));
      }, 0);
      if (toCast > mana + 1) continue;
      if (tried.size >= MANA_COMBOS_TRIED) return null;
      tried.add(piece);
      // An X no larger than the piece asks for: the rest of the mana casts it.
      const least = names.find((it) => this.cards.has(it));
      const x = least === undefined ? 0 : manaValue(parseManaCost(this.cards.get(least).manaCost));
      const pieces = new Set(combo.cards.flatMap((card) => pieceNames(card.name)));
      const tutor = tutors
        .flatMap((given) => {
          const offer = sparing(state, given, pieces);
          const action = offer === null ? undefined : candidateActions(offer, me)[0];
          if (offer === null || action === undefined) return [];
          const { xValue } = action as { readonly xValue?: number };
          return this.withSacrificeChoices(state, offer, xValue !== undefined && xValue > x ? [{ ...action, xValue: x } as Action, action] : [action]);
        })
        .find((action) => this.completes(state, action, piece, combo, onTop(action) ? missing : null));
      if (tutor === undefined) continue;
      if (isDecisive(combo) || this.pieceForMana(state, [piece]) !== null) return tutor;
    }
    return null;
  }

  /**
   * Whether `action`, played out with everyone else passing and `piece` taken
   * from what it finds, leaves `combo` with nothing missing (or, given what is
   * `missing`, that the next card we draw) and us with the life to use it.
   * More than a question the piece is among the answers to: Entomb puts it in
   * the graveyard, Doomsday exiles the rest of the library, and Grim Tutor on
   * 3 life found it and lost.
   */
  private completes(state: GameState, action: Action, piece: ObjectId, combo: SpellbookCombo, missing: string | null): boolean {
    const me = this.playerId;
    const v1 = new HeuristicBotController(me, this.cards);
    const sim = Game.fromSnapshot(withoutLog(state), { registry: this.cards });
    let found = false;
    try {
      sim.dispatch(action);
      for (let steps = 0; steps < TUTOR_STEPS; steps += 1) {
        sim.advanceUntil((s) => s.result.over || s.players[me]?.hasLost === true || s.awaiting !== null || s.priority.holder === me);
        const { awaiting, zones, result, players } = sim.state;
        if (result.over || players[me]?.hasLost === true || (awaiting !== null && awaiting.player !== me)) return false;
        if (awaiting === null) {
          if (zones.shared.stack.length === 0) break;
          sim.dispatch({ type: "pass-priority", player: me });
          continue;
        }
        const asked: boolean = !found && awaiting.kind === "choose-from-zone" && awaiting.min <= 1 && awaiting.max >= 1 && awaiting.eligible.includes(piece);
        found ||= asked;
        sim.dispatch(asked ? { type: "choose-from-zone", player: me, chosen: [piece] } : v1.act(sim.controllerView(me)));
      }
    } catch {
      return false; // The engine refused a step of it: nothing learned.
    }
    const { players, zones } = sim.state;
    const [was, left] = [state.players[me]?.life ?? 0, players[me]?.life ?? 0];
    if (!found || (left < was && left < LIFE_TO_FIND)) return false;
    if (readyCombos(sim.state, me, [combo]).length > 0) return true;
    return missing !== null && zones.perPlayer[me]?.library[0] === piece && oneShort(sim.state, me, [combo], () => true).some((short) => short.missing === missing);
  }

  /** Our last main phase with nothing on the stack: the board a question
   * asked in the middle of a resolution is thought about on. */
  private quiet: GameState | null = null;

  /**
   * The one of `cards`, of our library, that a combo of our deck waits on to
   * make mana without end (`manaWith`), where there is something here to
   * spend it on (`manaIsWorth`): with Basalt Monolith and Urza, Lord High
   * Artificer out, Reshape is for Rings of Brighthearth. It was Phyrexian
   * Metamorph, and the game was lost three turns later (2026-12-31). Thought
   * out on the last quiet board of ours, of what is still so on `now`'s.
   */
  private pieceForMana(now: GameState, cards: readonly ObjectId[]): ObjectId | null {
    const state = this.quiet;
    const me = this.playerId;
    if (state === null || state.players[me]?.hasLost === true) return null;
    const value = (end: GameState): number => evaluateState(end, this.cards, me, this.weights);
    const began = this.now();
    const clock = this.timeBudgetMs === Infinity ? undefined : (): boolean => this.now() - began >= this.allowed;
    if (this.manaPieces.turn !== state.turn.number) this.manaPieces = { turn: state.turn.number, asked: new Map() };
    const { asked } = this.manaPieces;
    const still = new Set(oneShort(now, me, this.combosOfDeck(state), (it) => !isDecisive(it)).map(({ combo }) => combo));
    for (const { combo, missing } of oneShort(state, me, this.combosOfDeck(state), (it) => !isDecisive(it))) {
      if (!still.has(combo)) continue;
      const names = pieceNames(missing);
      const found = cards.find((id) => names.includes(state.objects[id]?.cardName ?? ""));
      if (found === undefined) continue;
      const key = combo.cards.map((card) => card.name).join("+");
      let good = asked.get(key);
      if (good === undefined) {
        if (asked.size >= MANA_COMBOS_TRIED || clock?.() === true) return null;
        const made = manaWith(state, this.cards, me, combo, found, clock);
        good = made !== null && manaIsWorth(state, this.cards, me, made, value, MANA_PIECE_MARGIN, clock);
        asked.set(key, good);
      }
      if (good) return found;
    }
    return null;
  }

  /** The combos asked this turn whether a piece more of them makes mana worth
   * having (`pieceForMana`), by their cards. */
  private manaPieces: { turn: number; readonly asked: Map<string, boolean> } = { turn: -1, asked: new Map() };

  /**
   * A discard or a sacrifice of ours that would give up a piece of a
   * decisive combo ready or one short (`piecesInReach`): the piece is
   * swapped for a card that isn't one, from the rest of the hand or what the
   * sacrifice may take, where there is such a card. The evaluation prices a
   * card by its cost and can't see what it completes.
   */
  private keepPieces(view: ControllerView, action: Action): Action {
    if (!this.comboLines || action.player !== this.playerId) return action;
    if (action.type !== "discard" && action.type !== "sacrifice") return action;
    const state = view.state;
    const pieces = piecesInReach(state, this.playerId, this.combosOfDeck(state));
    if (pieces.size === 0) return action;
    const isPiece = (id: ObjectId): boolean => pieces.has(state.objects[id]?.cardName ?? "");
    const chosen = action.type === "discard" ? action.cards : action.permanents;
    if (!chosen.some(isPiece)) return action;
    // What could go instead: the rest of the hand for a discard, the rest of
    // what the sacrifice may take (an edict, an exploit) for a sacrifice.
    const awaiting = state.awaiting;
    const pool =
      action.type === "discard"
        ? (state.zones.perPlayer[this.playerId]?.hand ?? [])
        : awaiting?.kind === "sacrifice"
          ? awaiting.eligible
          : [];
    const spare = pool.filter((id) => !chosen.includes(id) && !isPiece(id));
    const swapped = chosen.map((id) => (isPiece(id) && spare.length > 0 ? spare.shift()! : id));
    return action.type === "discard" ? { ...action, cards: swapped } : { ...action, permanents: swapped };
  }

  /** The opponents' assembled decisive combos, last read (`assembledThreats`):
   * kept while their battlefields are the same. */
  private threatsRead: { readonly key: string; readonly pieces: readonly ObjectId[] } | null = null;
  /** The board an answer to a threat was last looked for on. */
  private threatAsked: string | null = null;

  /**
   * An opponent with every piece of a decisive combo on the battlefield wins
   * at their next priority: a spell or ability of ours that, aimed at one of
   * those pieces, takes it off the battlefield or out of their hands — tried
   * on a copy, the stack resolved — is played now. The window's own search
   * rolls out a turn in which the opponent never goes off.
   */
  private answerAssembled(view: ControllerView): Action | null {
    if (!this.comboLines) return null;
    const state = view.state;
    const me = this.playerId;
    if (state.awaiting !== null || state.priority.holder !== me) return null;
    const pieces = this.threats(state);
    if (pieces.length === 0) return null;
    const asked = comboKey(state, me);
    if (this.threatAsked === asked) return null;
    this.threatAsked = asked;
    let tries = 0;
    for (const legal of view.legalActions()) {
      if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") continue;
      if (legal.kind === "activate-ability" && this.isManaOnlyAbility(legal)) continue;
      const polarities = offerPolarities(this.cards, legal, polarityBias(state, me));
      if (polarities === null) continue;
      const base = candidateActions(legal, me)[0];
      if (base === undefined || (base.type !== "cast-spell" && base.type !== "activate-ability")) continue;
      for (const [slot, options] of legal.targetOptions.entries()) {
        if (polarities[slot] !== "harm" && polarities[slot] !== "take") continue;
        for (const option of options) {
          if (option.kind !== "object" || !pieces.includes(option.object)) continue;
          if (tries >= MAX_THREAT_TRIES) return null;
          tries += 1;
          const targets = [...(base.targets ?? legal.targetOptions.map(() => null))];
          targets[slot] = option;
          const action = { ...base, targets } as Action;
          const after = simulateSettled(state, this.cards, me, action);
          const piece = after?.state.objects[option.object];
          const owner = state.objects[option.object]?.controller;
          if (after !== null && (piece === undefined || piece.zone !== "battlefield" || piece.controller !== owner)) return action;
        }
      }
    }
    return null;
  }

  /** `assembledThreats`, read again only when an opponent's battlefield
   * changes. */
  private threats(state: GameState): readonly ObjectId[] {
    const me = this.playerId;
    const key = state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller !== me).join(",");
    if (this.threatsRead?.key === key) return this.threatsRead.pieces;
    const table = this.comboTable?.() ?? null;
    const pieces = assembledThreats(state, me, (names) =>
      table !== null ? deckCombos(table, names) : combosAmong(SPELLBOOK_COMBOS, names),
    );
    this.threatsRead = { key, pieces };
    return pieces;
  }

  /** The pieces of each decisive combo we have every piece of, for the
   * evaluation to count (`combo-worth.ts`). */
  private combosReady(state: GameState): readonly (readonly ComboPiece[])[] {
    if (!this.comboLines) return [];
    return readyCombos(state, this.playerId, this.combosOfDeck(state)).filter(isDecisive).map(comboPieces);
  }

  /** The combos this seat's deck holds: out of the room's whole table once
   * it has one (`comboTable`), else the bots' own decks' table. */
  private combosOfDeck(state: GameState): readonly SpellbookCombo[] | undefined {
    if (this.deckCombos !== null) return this.deckCombos;
    const table = this.comboTable?.() ?? null;
    if (table === null) return undefined;
    this.deckCombos = deckCombos(table, ownedCardNames(state, this.playerId));
    return this.deckCombos;
  }

  /**
   * Passes instead of `action` when it's a move the turn plan has for later
   * (`turnPlan`), searched in a window the plan has no step for — one of our
   * combat steps, between a step through combat and what comes after it.
   * Act of Treason's plan sacrifices the stolen Craw Wurm in the second main
   * phase, after it has attacked; the beginning of combat's search, seeing
   * the Wurm go home at the end of the turn, sacrificed it there.
   */
  private deferToPlan(view: ControllerView, action: Action): Action {
    const plan = this.turnPlan;
    const state = view.state;
    if (plan === null || state.turn.number !== plan.turn || state.awaiting !== null) return action;
    if (state.turn.step === "precombat-main" || state.turn.step === "postcombat-main") return action;
    const key = (a: Action): string | null =>
      a.type === "cast-spell" || a.type === "play-land"
        ? `${a.type}:${a.card}`
        : a.type === "activate-ability"
          ? `ability:${a.source}:${a.abilityIndex}`
          : null;
    const mine = key(action);
    if (mine === null || !plan.steps.some((step) => step !== "combat" && key(step) === mine)) return action;
    return { type: "pass-priority", player: this.playerId };
  }

  /**
   * Passes instead of `action`, an answer paid for with this turn's own mana,
   * where the turn it leaves us is worse by {@link TURN_KEPT_MARGIN} than the
   * one we have without it (`restOfTurnValue`).
   *
   * A rollout passes our own seat, so the spell the mana would have cast is in
   * none of them. Three mana regenerated a commander from a Beast Within in
   * our upkeep, and the Ruinous Ultimatum in hand couldn't be cast: 73 ± 9
   * points of win chance (a hunt game, a06 turn 28, 2026-12-24). Asked only
   * where a card in hand is castable with the mana and not without it.
   */
  private keepsTheTurn(view: ControllerView, action: Action): Action {
    const state = view.state;
    const me = this.playerId;
    if (action.type !== "cast-spell" && action.type !== "activate-ability") return action;
    if (this.planMode === null || this.horizon !== "turn" || state.awaiting !== null) return action;
    if (state.zones.shared.stack.length === 0 || activePlayerOf(state) !== me || !PLANNABLE_STEPS.has(state.turn.step)) return action;
    if (this.lastDecision?.via !== "search") return action;
    const offer = view
      .legalActions()
      .find((l) =>
        action.type === "cast-spell"
          ? l.kind === "cast-spell" && l.card === action.card
          : l.kind === "activate-ability" && l.source === action.source && l.abilityIndex === action.abilityIndex,
      );
    const paid = offer?.kind === "cast-spell" || offer?.kind === "activate-ability" ? offerMana(this.cards, offer) : 0;
    if (paid === 0) return action;
    const used = action.type === "cast-spell" ? action.card : action.source;
    // A land still to play is a mana more.
    const open = openManaSources(state, this.cards, me) + 1;
    const lost = (state.zones.perPlayer[me]?.hand ?? []).some((id) => {
      if (id === used) return false;
      const value = this.manaValueOf(state.objects[id]?.cardName ?? "");
      return value > open - paid && value <= open;
    });
    if (!lost) return action;
    const leaves = this.turnLeftBy(state);
    const budget = this.budget();
    const kept = leaves({ type: "pass-priority", player: me }, budget);
    const spentOn = kept === null || kept === undefined ? null : leaves(action, budget);
    if (kept === null || kept === undefined || spentOn === null || spentOn === undefined) return action;
    if (!(kept > spentOn + TURN_KEPT_MARGIN)) return action;
    this.lastDecision = audit("priority", budget, "turn kept");
    return { type: "pass-priority", player: me };
  }

  private actSearched(view: ControllerView): Action {
    this.lastDecision = null;
    this.lastFollowUp = null;
    this.lastPassFallback = null;
    this.lastHeldForCombat = [];
    this.carried = null;
    const fromTurnPlan = this.continueTurnPlan(view);
    if (fromTurnPlan !== null) {
      this.lastDecision = audit("priority", null, "turn plan replay");
      return this.acted(view, fromTurnPlan);
    }
    if (this.planResolving(view.state)) {
      this.lastDecision = audit("priority", null, "plan resolving");
      this.rememberPass(view);
      return { type: "pass-priority", player: this.playerId };
    }
    const fromPlan = this.continuePlan(view);
    if (fromPlan !== null) {
      this.lastDecision = audit("priority", null, "plan replay");
      return fromPlan;
    }
    const fromBatch = this.continueBatch(view);
    const continued = fromBatch ?? this.holdPass(view);
    this.passedOn = null;
    this.actedOn = null;
    if (continued !== null) {
      this.lastDecision = audit("priority", null, fromBatch !== null ? "batch replay" : "held pass");
      if (continued.type === "pass-priority") this.rememberPass(view);
      return continued;
    }
    const again = this.activateAgain(view);
    if (again !== null) {
      this.lastDecision = audit("priority", null, "activated again");
      return this.settle(view, again);
    }
    // **A window already searched, and passed on** (`passMemo`): the same
    // candidates on the same board at a later step of the turn.
    const early = this.passMemoWindow(view.state) ? this.listCandidates(view) : null;
    const memoKey = early !== null && early.candidates.length > 0 ? passMemoKey(view.state, early) : null;
    if (early !== null && memoKey !== null && this.passMemo === memoKey) {
      const answer = early.cantrip ?? ({ type: "pass-priority", player: this.playerId } as const);
      if (this.passMemoMode === "on") {
        this.lastUnsafe = [];
        this.lastFatal = new Set();
        this.lastRefusedTies = [];
        this.lastHeldForTriggers = [];
        this.lastPayoffAhead = null;
        this.lastPassFallback = early.cantrip;
        this.lastDecision = audit("priority", null, "pass memo");
        return this.settle(view, answer);
      }
      // `"check"`: search anyway, and count whether the memo was right.
      const searched = this.searchWindow(view, early, memoKey);
      this.passMemoChecks.hits += 1;
      this.passMemoChecks.saved += (this.lastDecision as DecisionAudit | null)?.simulations ?? 0;
      if (!sameAction(searched, answer)) {
        this.passMemoChecks.wrong.push(
          `turn ${view.state.turn.number} ${view.state.turn.step}: searched ${describeMove(view.state, searched)}`,
        );
      }
      return searched;
    }
    return this.searchWindow(view, early, memoKey);
  }

  /**
   * A priority window's search: `actSearched` once no replay, held pass or
   * memo has answered. `early` is the window's candidates when they were
   * listed for the memo, and `memoKey` what a pass is remembered under.
   */
  private searchWindow(
    view: ControllerView,
    early: ReturnType<EvalBotController["listCandidates"]> | null,
    memoKey: string | null,
  ): Action {
    const inherited = super.propose(view);
    // `super.propose` has already routed anything the engine is waiting on
    // through `answerAwaited`, which calls back into this class's own
    // `declareAttackers`/`declareBlockers`. The rest are searched here.
    if (view.state.awaiting !== null) return this.decide(view, inherited);

    // **A delayed harm paid off at its last window** (`delayed-deadline.ts`):
    // it lands past what the search plays out.
    const deadline = delayedDeadlineToPay(view.state, this.playerId, view.legalActions());
    if (deadline !== null) {
      this.lastDecision = audit("priority", null, "delayed deadline paid");
      return deadline;
    }

    // **Mana a card in hand makes** (`handManaLine`: Simian Spirit Guide, with
    // a free rock cast first). The candidates leave mana abilities out and
    // the payer never reaches into a hand, so no search could find the spell
    // it pays for. The line's steps are played as v1 lays them out, and the
    // spell itself as soon as its mana is there: searched, a pass could win
    // with the card already exiled.
    const goal = this.handManaGoal;
    let owed: Action | null = null;
    if (goal !== null && goal.turn === view.state.turn.number) {
      if (inherited.type === "cast-spell" && inherited.card === goal.card) {
        this.handManaGoal = null;
        this.lastDecision = audit("priority", null, "hand mana");
        return inherited;
      }
      // Where v1 would do something else first, the search says what, and only
      // where it would pass is the spell cast for its mana.
      owed = this.castForByHand(view, goal.card);
    } else {
      this.handManaGoal = null;
    }
    const handMana = this.handManaLine(view);
    if (handMana !== null) {
      this.lastDecision = audit("priority", null, "hand mana");
      return handMana;
    }
    // **A dig for the card that wins this turn** (`dig-win.ts`): cast now,
    // whatever the library is down to. The search would cast it as a tutor
    // only where `dig.ts` has a safe name to price it by.
    const forTheWin = this.digForTheWin(view);
    if (forTheWin !== null) {
      this.lastDecision = audit("priority", null, "dig for the win");
      return forTheWin;
    }
    // **An extra turn we lose at the end of that wins first** (Final
    // Fortune, `extra-turn-win.ts`): cast now. The search sees no further
    // than this turn, so to it the card is only a card and mana spent.
    const extraTurn = this.extraTurnForTheWin(view);
    if (extraTurn !== null) {
      this.lastDecision = audit("priority", null, "extra turn for the win");
      return extraTurn;
    }

    const player = this.playerId;
    const pass: Action = { type: "pass-priority", player };
    this.tapGuard = null;
    this.deadAsItStands = null;
    this.lastUnsafe = [];
    this.lastFatal = new Set();
    this.lastEnds = new Map();
    this.killsNow.clear();
    this.passBefore = Infinity;
    this.passOutcome = null;
    this.passSwing = 0;
    this.passEndsOpen = false;
    this.passAloneOutcome = null;
    this.lastRefusedTies = [];
    this.lastHeldForTriggers = [];
    this.lastPayoffAhead = null;
    // A cast payoff in play or about to be (Shiko and Narset's Flurry, a
    // prowess creature, Young Pyromancer): the rollouts play the rest of our
    // turn (`"acting"`), or a cheap first spell is never worth the second
    // spell it sets up — they'd pass our seat and never cast that one. Set
    // before anything is scored: the pass baseline and the land search were
    // scored under the previous decision's policy, and the batches under the
    // bot's own, so with a payoff out a candidate was compared with a pass
    // rolled out differently (a diagnosis, 2026-10-07).
    this.decisionRollout =
      this.rollout !== "acting" && castPayoff(view, this.cards, this.playerId) ? "acting" : this.rollout;

    const listed = early ?? this.listCandidates(view);
    const { candidates, mustKill, heldForCombat, waiting } = listed;
    // An instant wipe kept for the attack it answers (`answersTheirAttack`):
    // its mana kept as an instant's held back is (`instantHeld`).
    this.keepAnswerMana(view);
    // What isn't to be played now though it is listed: a wipe held for
    // combat, an instant's removal before its moment.
    const notNow: ReadonlySet<Action> = waiting.size === 0 ? heldForCombat : new Set([...heldForCombat, ...waiting]);
    this.lastWaiting = [...waiting];
    // The same move paid around a creature of ours its payment would tap
    // (`paidAround`), listed after it, so the usual payment keeps every tie.
    const payable = this.creaturesThatPay(view);
    if (payable.length > 0) {
      const payments = new Map<string, readonly ObjectId[]>();
      for (const action of [...candidates]) {
        if (notNow.has(action) || mustKill.has(action)) continue;
        const around = this.paidAround(view, action, payable, payments);
        if (around !== null) candidates.splice(candidates.indexOf(action) + 1, 0, around);
      }
    }
    let cantrip = listed.cantrip;

    // **Nothing to choose between, nothing to simulate.** Passing used to be
    // rolled out to the end of the turn *before* the candidates were listed,
    // so a window whose only other options were mana abilities — most of the
    // windows in a game, since every seat gets priority at every step — paid a
    // full rollout to learn nothing. Measured over 40 four-player games: 71k
    // of 91k windows, a third of all the bot's CPU, and in a live room all of
    // it on the server's one thread.
    if (candidates.length === 0) {
      this.lastDecision = audit("priority", null, "no candidates");
      return pass;
    }
    // What this turn's search kept back for the end of the turn before ours
    // still waits (`stillHeld`): the same pass, unsearched.
    if (this.stillHeld(view, waiting)) {
      this.lastDecision = audit("priority", null, "still held");
      return pass;
    }
    // Whether a cast or activation could leave us dead to the crackback by
    // what it taps or sacrifices (`crackbackGuard`), read once per decision,
    // and only for one with something to choose: it is asked in every
    // player's turn, and most windows there have nothing.
    this.tapGuard = this.crackbackGuard(view.state);
    this.openedBacks.clear();
    // Under `rolloutSwingBack`, on our own turn, every move of this search
    // is scored with the swing back at the board it leaves (`swingBack`).
    this.swingTurn =
      this.rolloutSwingBack &&
      this.horizon === "turn" &&
      view.state.turnOrder[view.state.turn.activePlayerIndex] === this.playerId
        ? view.state.turn.number
        : null;
    if (this.swingTurn !== null) {
      // With nobody aimed at us, or no creature among those who are, no
      // swing back has an attack in it: none is played, and the search is
      // the one made without the option.
      this.swingAimed = aimedAtUs(view.state, this.playerId);
      const aimed = this.swingAimed;
      const armed =
        aimed.size > 0 &&
        withComputedCache(() =>
          view.state.zones.shared.battlefield.some((id) => {
            const object = view.state.objects[id];
            return (
              object !== undefined &&
              aimed.has(object.controller) &&
              computeCharacteristics(view.state, this.cards, id).types.includes("creature")
            );
          }),
        );
      if (!armed) this.swingTurn = null;
    }

    // **A land drop is not weighed against passing.** Playing a land costs
    // nothing but the card, doesn't use the turn, and leaves another priority
    // window to spend afterwards, so declining one is never right — and the
    // evaluation gets it wrong far too easily, because `hand` prices a land in
    // hand like any other card (see `normalizeWeights`). v1 has always played
    // a land first; the search must not be a way to lose that.
    //
    // *Which* land is a real decision, though, so several are still searched
    // against each other — just never against doing nothing. A land drop
    // carrying a `face` is excluded: that's an MDFC, where taking the land
    // side means giving up a spell, which is exactly the trade the search is
    // for.
    // A cast payoff goes before the turn's other spells, so it sees them —
    // Shiko from the command zone first, the Bolt after her copied
    // (`payoffFirst`). The search, even rolling our turn out, found "something
    // now, Shiko later" and lost the Flurry.
    //
    // It used to be played here, before any search, and so could not be
    // overruled: Beast Whisperer went first with Opt castable behind it, and
    // Murder's mana went with it under a Shivan Dragon that then killed us
    // (the bot audit's Q7, 2026-11-10). Now it is the first candidate
    // scored (`preferred`, below), which wins every tie.
    const payoff = payoffFirst(view, this.cards, candidates, (offer) => this.onceResolved(view, offer));
    // A cost reducer before what it reduces (Urza's Incubator, then Miirym)
    // is the turn planner's to find: v1's `reducerFirst` is not asked here
    // (the bot audit's Q1, retired 2026-11-10). So is Mosswort Bridge's free
    // card before the spell that would tap the land (capture AN5SU t22, which
    // gates).
    const lands = candidates.filter((a) => a.type === "play-land" && a.face === undefined);
    const fetches = candidates.filter(
      (a) =>
        a.type === "activate-ability" &&
        (this.isFreeFetch(view.state, a.source, a.abilityIndex) ||
          this.isCreatureFetchDue(view.state, a.source, a.abilityIndex) ||
          this.isManaLandFetchDue(view.state, a.source, a.abilityIndex)),
    );
    // A landfall permanent this window would cast goes before the land drop,
    // so the land triggers it — the same mana either way (`isLandfallPermanent`).
    // And before a fetch, for the land it finds: a fetch costs no mana, so the
    // payoff is as castable after it as before (a live misplay, 2026-10-07:
    // Kresh cracked five fetches, then cast Omnath, Locus of Rage).
    //
    // Not played here either (Q7: Jaddi Offshoot took the Forest Murder
    // needed): with one to cast, the land drop and the fetch wait for the
    // search, which scores it first, the land beside it.
    //
    // However it comes (`bringsLandfall`): Conduit of Worlds cast Avenger of
    // Zendikar from the graveyard after the Forest, and twelve Plants went
    // without a counter (36GX2-1 turn 44, 2026-12-28).
    const landfall = lands.length > 0 || fetches.length > 0 ? candidates.find((a) => this.bringsLandfall(view.state, a)) : undefined;
    // A land that takes one back waits for the search the same way, and after
    // it if it passed (`bounceLandWaits`).
    const landLater = landfall !== undefined || this.bounceLandWaits(view.state, lands, candidates);
    // **Nor is cracking a fetch** (`isFreeFetch`): it makes no mana, so
    // holding it gains nothing, and the evaluation scores a land traded for a
    // tapped land as a wash and passed. Which land to find is still searched,
    // as the decision the search raises. After a land drop, which comes first.
    // A creature that fetches by sacrificing itself (Sakura-Tribe Elder) joins
    // them at the end of the turn before ours (`isCreatureFetchDue`): the
    // evaluation kept the 0/2 over the land and never ramped.
    // The land rules, as one answer: asked here unless a landfall permanent
    // waits for the search, and after that search if it passed — a land
    // drop is never weighed against passing, whichever way it got there
    // (seen in `bot:diff`, 2026-11-10: a play held for combat turned the
    // answer to a pass, and two lands stayed in hand beside Hedron Crab).
    const landRule = (): Action | null => {
    const fetch = lands.length === 0 ? fetches[0] : undefined;
    if (fetch !== undefined) {
      this.lastDecision = audit("priority", null, "fetch");
      return fetch;
    }
    // Load-bearing (the bot audit's Q1, tried off 2026-11-10): searched
    // against the turn's spells, a land was played after them or not at
    // all. Scenario: "plays its only land before the turn's spell".
    if (lands.length === 1) {
      this.lastDecision = audit("priority", null, "only land");
      return lands[0];
    }
    if (lands.length > 1) {
      // v1's pick goes first, so it wins every tie: the rollouts pass our own
      // seat for the rest of the turn, so a land that lets us cast a spell now
      // scores no better than one that doesn't, and every basic ties. v1
      // weighs exactly that (`bestLand`). For the same reason a land that
      // casts fewer of our spells this turn isn't searched against one that
      // casts more: a shock land paid for a turn-one Birds of Paradise scored
      // as 2 life for nothing and lost to a Mountain (reported from a live
      // game, 2026-10-07).
      // And a land that casts two of this turn's spells together beats one
      // that casts either alone (`LandReach`; a live misplay, 2026-10-10: a
      // Mountain over the Forest that cast Sakura-Tribe Elder beside Temur
      // Battlecrier).
      //
      // One look and one search for the lands alike (`landDropKey`): two
      // Forests in hand reach the same spells and score the same, and each look
      // is several board clones and a simulation one spell deep, run outside the
      // search budget — with a few basics in hand, most of a land decision's
      // time (~380 ms on the live box, 2026-10-13; `docs/plans/scaling-rooms.md`).
      // Not alike by name alone: a Forest in exile to be played this turn or
      // never was dropped for the one in hand (2026-12-23).
      const nameOf = (land: Action): string =>
        land.type === "play-land" ? (view.state.objects[land.card]?.cardName ?? land.card) : "";
      // The game's first land, where it should be one that enters tapped.
      const offers = view.legalActions().filter((l): l is Extract<LegalAction, { kind: "play-land" }> => l.kind === "play-land" && l.face === undefined);
      const opening = new Set(this.tappedLandsFirst(view, offers).map((l) => l.card));
      const choices = opening.size === 0 ? lands : lands.filter((l) => l.type === "play-land" && opening.has(l.card));
      const reach = choices.map((land) => ({ land, reach: this.castableAfterPlay(view, land) }));
      const most = reach.reduce((a, b) => (compareReach(b.reach, a.reach) > 0 ? b : a)).reach;
      const reaching = reach.filter((r) => compareReach(r.reach, most) === 0).map((r) => r.land);
      // Nor is a land that gives no mana searched against one that does
      // (`landMakesMana`): a land is a land to the evaluation, so Dark
      // Depths outscored a Forest on turn one, and the seat had one mana on
      // turn two (a random-deck game, 2026-12-11). It waits for the turn it
      // is the only land.
      const giving = reaching.filter((l) => this.landMakesMana(nameOf(l)));
      const fits = giving.length > 0 ? giving : reaching;
      const seen = new Set<string>();
      const order = [
        ...fits.filter((l) => sameLand(l, inherited)),
        ...fits.filter((l) => !sameLand(l, inherited)),
      ].filter((l) => {
        const key = l.type === "play-land" ? this.landDropKey(view.state, l) : "";
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      // v1's land, first, is the one baseline: the rest are compared with it.
      const landBudget = this.budget(this.maxSimulations, 1);
      let bestLand = order[0];
      let bestLandScore = -Infinity;
      // Lands are compared with each other alone, and with every seat
      // passing the opponents' turns go the same whichever was played: no
      // swing back is added (`swingBack`).
      const swingTurn = this.swingTurn;
      this.swingTurn = null;
      // One that enters tapped, or finds a land that does (Fabled Passage),
      // first where the turn has nothing for its mana (`bestLand`), keeps its
      // place against an untapped one that is only a little better held up: it
      // is a mana short whenever it does come.
      const tapped = (land: Action): boolean =>
        land.type === "play-land" &&
        (this.entersTapped(view.state, land.card, nameOf(land)) ||
          this.fetchesTapped(nameOf(land)) ||
          (most.castable === 0 && this.asksLifeToEnter(nameOf(land))));
      for (const land of order) {
        if (spent(landBudget)) break;
        landBudget.left -= 1;
        const score = this.scoreLandDrop(view, land, landBudget);
        // By more than rounding (`TIE`): a fetch cracked in its rollout moves a
        // card from library to graveyard at the same weight, and the sum came
        // out a few parts in 10^15 under an untapped land's.
        const margin = bestLand === order[0] && tapped(bestLand) && !tapped(land) ? TAPPED_LATER : TIE;
        if (score !== null && score > bestLandScore + (bestLandScore === -Infinity ? 0 : margin)) {
          bestLandScore = score;
          bestLand = land;
        }
      }
      this.swingTurn = swingTurn;
      this.lastLandKept = order[0] !== undefined && tapped(order[0]) ? { action: order[0], by: TAPPED_LATER } : null;
      this.lastDecision = audit("priority", landBudget, "land search");
      return bestLand;
    }
    return null;
    };
    if (!landLater) {
      const land = landRule();
      if (land !== null) {
        const before = this.beforeTheLand(view, land);
        return before === null ? land : this.settle(view, before);
      }
    }

    // Passing is a candidate like any other, rolled out to the same horizon.
    // Scoring against "is this better than the current state" instead would
    // make the bot inactive-by-default and turn the zero point into an extra
    // implicit weight — a land drop sits almost exactly on it.
    const budget = this.budget();
    let best: Action = pass;
    // **No time to score anything** (the bot audit's S1): v1's cast,
    // unscored, or a pass (`unscoredCast`), then what a pass falls to anyway
    // — the land a landfall permanent was waiting on, a due cantrip.
    const unsearched = (): Action => {
      const due = this.heldNowDue(view.state, candidates, notNow);
      const picked = due ?? this.unscoredCast(view, inherited, candidates, mustKill, notNow);
      // v1 doesn't ask what its payment taps, so it is asked here, on time of
      // its own. Sink into Stupor, marked unsafe in each window of a turn's
      // combat, was cast in the next when the time ran out, two Gods tapped
      // for it before an army of Elves (`bot:own-scores` game 3178,
      // 2026-12-30). Only of a payment with a creature in it: a cast of thirty
      // spells one after another (The First Sliver's cascades) didn't resolve
      // in that time either, was unsafe for it with only lands to pay, and the
      // seat passed on the turn it had won (A8LDA-1 turn 23, 2026-12-31).
      const asked = { ...budget, until: budget.now() + UNSCORED_ASKED_MS };
      const risks = picked !== null && due === null && (this.tapGuard?.outs === true || this.paysWithACreature(view.state, picked));
      const cast = risks && this.tapsIntoCrackback(view.state, picked, asked) ? null : picked;
      if (cast === null && landLater) {
        const land = landRule();
        if (land !== null) return land;
      }
      this.lastPassFallback = cast === null ? cantrip : null;
      this.lastDecision = audit("priority", budget, cast !== null ? "v1's cast" : "no time");
      this.noteCost(view.state, budget);
      return this.settle(view, cast ?? cantrip ?? pass);
    };
    // A rollout already didn't fit this turn: none is started.
    if (this.tooSlow === view.state.turn.number && budget.until !== Infinity) return unsearched();
    // Passing is always legal at a priority window, so a `null` here means the
    // simulation itself fell over, or the deadline stopped it; treat it as "no
    // baseline" rather than letting it veto every alternative.
    budget.left -= 1;
    let bestScore = this.score(view, pass, budget) ?? -Infinity;
    // Or passed with nothing more cast than the attack asks for, where that
    // kills somebody the rest of our turn as v1 plays it doesn't.
    const straight = this.straightToCombat(view, pass, bestScore, budget);
    if (straight !== null) bestScore = straight;
    const passScore = bestScore;
    // **A player finished with what we hold** (`castToFinish`), looked for
    // before the moves are scored: on a crowded board they take all the time.
    const toFinish = wonThisTurn(passScore, view.state.turn.number) ? null : this.castToFinish(view, passScore, budget);
    // Or by the attack, with the mana open put into what makes it bigger.
    const pumped = wonThisTurn(passScore, view.state.turn.number)
      ? null
      : this.pumpedAttack(view, Math.max(passScore, toFinish?.score ?? -Infinity), budget);
    const passToPump = ({ pumps: [first, ...then], score }: NonNullable<typeof pumped>): Action => {
      this.turnPlan = null;
      this.heldPlay = { turn: view.state.turn.number, action: first!, then, worth: Infinity };
      this.onScore?.(pass, score);
      this.lastDecision = audit("priority", budget, "mana kept for the attack");
      this.noteCost(view.state, budget);
      return this.settle(view, pass);
    };
    if (pumped !== null && wonThisTurn(pumped.score, view.state.turn.number)) return passToPump(pumped);
    // Or on to an attack that pays for what is cast in it (`attack-casts.ts`).
    const inAttack = wonThisTurn(passScore, view.state.turn.number)
      ? null
      : this.castInAttack(view, Math.max(passScore, toFinish?.score ?? -Infinity, pumped?.score ?? -Infinity), budget);
    // **The play that opens a kill** is looked for ahead of the rest
    // (`killOpened`), while there is time for it and mana for the attack.
    const kill = wonThisTurn(passScore, view.state.turn.number) ? null : this.killOpened(view.state, candidates, heldForCombat, budget);
    if (kill !== null && kill.value > bestScore) {
      best = kill.action;
      bestScore = kill.value;
      // A kill is the moment for what was waiting for one.
      waiting.delete(best);
    }

    // v1's own pick goes first, because under a wall-clock budget the search
    // may not reach the end of this list — and what it has scored by then is
    // what it plays. Enumeration order is an accident of `legalActions`, so
    // without this an early cutoff would leave the bot choosing between
    // passing and whichever card happened to be enumerated first. Scoring v1's
    // choice first makes the floor "v1's move, or passing, whichever actually
    // measured better" — once it *has* been scored. When the clock stops the
    // search before that (the pass baseline alone took the budget, or was
    // stopped in flight), nothing was measured, and `unsearched` answers.
    // Under the clock the list may not be scored to its end, so the plays a
    // cutoff costs most go ahead of the rest, in their own order. An
    // overloaded spell comes before every single-target filling (Vandalblast
    // went at one artifact, its overload never scored: kept game XTP2N-7
    // t23); it still follows v1's pick, moved up next.
    // Before any of these, by how each did over passing when last scored this
    // turn, a move not seen before level with passing: the windows of a turn
    // ask about much the same moves.
    if (this.margins.turn !== view.state.turn.number) this.margins = { turn: view.state.turn.number, by: new Map() };
    const margins = this.margins.by;
    if (budget.until !== Infinity && margins.size > 0) {
      const last = new Map(candidates.map((a) => [a, margins.get(JSON.stringify(a)) ?? 0]));
      candidates.sort((a, b) => (last.get(b) ?? 0) - (last.get(a) ?? 0));
    }
    const overloaded = candidates.filter((a) => a.type === "cast-spell" && a.overload === true);
    if (overloaded.length > 0) {
      const rest = candidates.filter((a) => !overloaded.includes(a));
      candidates.splice(0, candidates.length, ...overloaded, ...rest);
    }
    const inheritedFirst = candidates.findIndex((a) => sameAction(a, inherited));
    if (inheritedFirst > 0) {
      const [preferred] = candidates.splice(inheritedFirst, 1);
      candidates.unshift(preferred);
    }
    // Dead to the crackback, the creatures that could block it go ahead even
    // of v1's pick: two rollouts fitted, Pass and v1's Clever Concealment on
    // a Profane Memento, and Derevi passed with two blockers in hand (kept
    // game RNTCX-3 t30).
    const castsCreature = (a: Action): boolean => {
      if (a.type !== "cast-spell") return false;
      const name = view.state.objects[a.card]?.cardName;
      return name !== undefined && this.cards.has(name) && this.cards.get(name).types.includes("creature");
    };
    if (candidates.some((a, i) => i > 0 && castsCreature(a)) && this.crackbackLethal(view.state, false, undefined, undefined, false)) {
      const blockers = candidates.filter(castsCreature);
      const rest = candidates.filter((a) => !castsCreature(a));
      candidates.splice(0, candidates.length, ...blockers, ...rest);
    }
    // Ahead of that, the payoff or the landfall permanent to cast before
    // the turn's other plays (above): scored first, it wins every tie.
    const first = payoff ?? landfall;
    const firstAt = first === undefined || first === null ? -1 : candidates.indexOf(first);
    if (firstAt > 0) candidates.unshift(...candidates.splice(firstAt, 1));

    // Under the `"acting"` rollout, passing is scored with the spells our own
    // seat casts later in the turn, so it ties with casting the first of them
    // now; the tie goes to acting — to passing, the bot would put every play
    // off until the last window of its turn. But an action that does nothing
    // ties with passing too, the rollout after the pass doing the same
    // nothing, so each is also scored as if nobody acted after it
    // (`scoreAlone`). A spell mustn't lose half a card on its own: a
    // Magmaquake at X=0 throws one away (2.05 under, capture KEYZZ t6), where
    // Opt before Shiko's copied Bolt is a card for a card (0.05 under, which
    // card it draws) and the chain shows only in the rollouts. An activation must be better on its own, as nothing
    // limits a free one: Lightning Greaves' equip {0} moved from creature to
    // creature for ever (capture WAMFR t54). Against each other, candidates
    // still need to be strictly better.
    // A deep horizon's rollouts play our seat through the opponents' turns
    // (`DeepRolloutController`), so an instant passed on now is cast there
    // and ties with casting it now: the same tie, the same break.
    const tiesAct =
      this.decisionRollout === "acting" || this.decisionRollout === "acting-lightly" || isDeepHorizon(this.horizon);
    this.lastTiesAct = tiesAct;
    let passAlone: number | null | undefined;
    // **A win this turn ends the search** (`wonThisTurn`): the first move
    // found that wins, or passing where our own seat does nothing more in the
    // rollouts. Where it plays on (`tiesAct`), passing wins by what it does
    // later, so the search still looks for the first of those moves.
    const won = (): boolean =>
      wonThisTurn(bestScore, view.state.turn.number) && (best.type !== "pass-priority" || !tiesAct || straight !== null);
    // Each move's own score, for the turn plan's first moves (`planLines`).
    const scored = new Map<Action, number>();
    // What the best move's board was worth before the swing back.
    let bestBefore = this.passBefore;
    // The payoff with the casts that set it off, looked at once passing and the
    // payoff alone are scored: on a crowded board the single moves take all
    // the time, and the planner that would find the line gets none.
    let led: PayoffLine | null | undefined;
    let ahead: PayoffLine | null | undefined;
    for (const action of candidates) {
      if (won() || spent(budget)) break;
      if (led === undefined && scored.size > 1) {
        led = payoff !== null && this.planMode !== null ? this.payoffLed(view.state, payoff, candidates, budget) : null;
      }
      // And the payoffs for the best play so far, once half the time is gone:
      // asked again with the lines it is one of (`planLines`), where a crowded
      // board has none left. Call the Coppercoats' eight Soldiers were cast
      // ahead of Weftstalker Ardent, which made them a win (kept game P966V-1
      // turn 29, 2026-12-28).
      if (
        ahead === undefined &&
        this.planMode !== null &&
        best.type === "cast-spell" &&
        budget.until !== Infinity &&
        budget.now() > budget.until - this.allowed / 2
      ) {
        const casts = candidates.filter((a) => a.type === "cast-spell" && !mustKill.has(a) && !notNow.has(a) && !this.lastUnsafe.includes(a));
        ahead = this.payoffAhead(view.state, best, casts, scored, this.planHooks(budget), budget);
      }
      // Not what spends the mana of an instant kept back this turn. What waits
      // for the end of the turn before ours keeps its own only from what scores
      // below it, once it is the best play again: Captain N'ghathrod waited
      // behind a held Overcharged Amalgam that no longer was (a decision diff,
      // 2026-12-22).
      // On another player's turn the same goes for all of it: a removal kept
      // for the attack keeps its mana while it is the best play there is.
      if (
        activePlayerOf(view.state) === player &&
        view.state.zones.shared.stack.length === 0 &&
        !this.heldForTheRound(view.state) &&
        this.spendsInstantMana(view.state, action)
      ) {
        continue;
      }
      budget.left -= 1;
      const victim = mustKill.get(action);
      const score = this.score(view, action, budget, victim, bestScore);
      if (score === null) continue;
      // A counterspell that only beats passing for what casting it triggers
      // (`castForItsTriggers`): held, as the trigger is there for a later cast.
      if (this.castForItsTriggers(view, action, budget, passScore)) {
        this.lastHeldForTriggers.push(action);
        continue;
      }
      scored.set(action, score);
      // **The same after the opponents' turns, better before them.** Where
      // the swing back ends every line alike, a planeswalker killed at ten
      // loyalty as at four, the board our own turn leaves tells them apart:
      // Gideon's +1 tied with passing and was never made (tied passes in
      // random-deck games, 2026-12-17). Only a play that costs no card, and only
      // after combat, where passing is the last word of the turn.
      if (
        action.type === "activate-ability" &&
        view.state.turn.step === "postcombat-main" &&
        (best.type === "pass-priority" || best.type === "activate-ability") &&
        Math.abs(score - bestScore) <= TIE &&
        this.beforeSwing > bestBefore + BETTER_BEFORE &&
        !this.lastUnsafe.includes(action) &&
        !heldForCombat.has(action)
      ) {
        bestScore = score;
        best = action;
        bestBefore = this.beforeSwing;
        continue;
      }
      const tiesPass = best.type === "pass-priority" && Math.abs(score - bestScore) <= TIE;
      if (tiesPass) {
        if (!tiesAct) continue;
        passAlone ??= this.scoreAlone(view, pass, budget);
        const alone = this.scoreAlone(view, action, budget);
        if (alone === null || passAlone === null) continue;
        if (action.type === "cast-spell" ? alone < passAlone - this.weights.hand / 2 : alone <= passAlone + TIE) {
          this.lastRefusedTies.push(action);
          continue;
        }
      } else if (!(score > bestScore)) continue;
      bestScore = score;
      best = action;
      bestBefore = this.beforeSwing;
    }
    // A copy spell's targets, chosen on what copies of them do (`copyTargets`)
    // rather than on what they would be worth to destroy.
    const copied = won() ? null : this.copyTargets(view, candidates, scored, passScore, budget, (score) => wonThisTurn(score, view.state.turn.number));
    if (copied !== null && copied.score > bestScore) {
      best = copied.action;
      bestScore = copied.score;
      candidates.push(best);
      scored.set(best, bestScore);
    }
    if (budget.until !== Infinity && passScore !== -Infinity) {
      for (const [action, score] of scored) margins.set(JSON.stringify(action), score - passScore);
    }
    /** The player finished with what we hold, or killed by the attack, that was
     * found before the moves were scored, where it beats the best of them. */
    const finisher = (): Action | null => {
      if (inAttack !== null && !won() && inAttack.score > bestScore + TIE) {
        this.turnPlan = null;
        this.attackCasts = { turn: view.state.turn.number, attack: inAttack.attack, board: combatBoardKey(view.state, this.cards) };
        this.onScore?.(pass, inAttack.score);
        this.lastDecision = audit("priority", budget, "kept for the attack");
        this.noteCost(view.state, budget);
        return this.settle(view, pass);
      }
      if (pumped !== null && !won() && pumped.score > bestScore + TIE) return passToPump(pumped);
      if (toFinish === null || won() || !(toFinish.score > bestScore + TIE)) return null;
      const { action, casts, victim } = toFinish;
      this.finishing = { turn: view.state.turn.number, victim };
      this.turnPlan = null;
      const [first, ...then] = casts;
      if (action.type === "pass-priority" && first !== undefined) this.heldPlay = { turn: view.state.turn.number, action: first, then, worth: Infinity };
      this.onScore?.(action, toFinish.score);
      this.lastDecision = audit("priority", budget, "finishing");
      this.noteCost(view.state, budget);
      return this.settle(view, action);
    };
    if (scored.size === 0 && !won() && outOfTime(budget)) {
      // What was found before them stands: a player finished, a kill opened,
      // or a pass that wins, which where our seat plays on in the rollouts
      // doesn't end the search. With its own Explosion about to resolve for
      // the game, a seat out of time cast v1's Sublime Epiphany over it, which
      // countered it, and was out four turns on; another, dead if it passed,
      // passed on the kill it had just found (`bot:own-scores` games 4042 and
      // 4157, 2026-12-30).
      const found = finisher();
      if (found !== null) return found;
      if (best.type === "pass-priority" && !wonThisTurn(passScore, view.state.turn.number)) return unsearched();
      this.lastDecision = audit("priority", budget);
      this.noteCost(view.state, budget);
      return this.settle(view, best);
    }

    // **Batches.** An ability that can be activated again at once — a pump,
    // firebreathing, "{R}: Dragons you control get +1/+0" — is also tried as
    // many times in a row as the mana allows, as one candidate: twelve mana
    // for +6/+0 is weighed as a whole, where one activation at a time asks
    // twelve times whether two mana for +1/+0 is worth a search (Lathliss on a
    // pile of Treasures: a dozen activations, each a full search, one game
    // past a bench's time limit). Scored after every single move, so under a
    // clock they're the first thing dropped.
    // One batch per ability, from its best-ranked candidate — two for a
    // targeted one: every activation at the same target (a ping at a
    // two-toughness creature, a pump on one attacker) and each at a new one
    // (Scavenging Ooze eating a graveyard), for the simulation to choose
    // between.
    let batch: { readonly times: number; readonly spread: boolean } | null = null;
    // Not an ability that makes something a copy (`replacesItself`): the
    // last copy to resolve is the only one that stands. And each activation
    // past the first costs the batch `BATCH_STEP_COST`: the evaluation counts
    // spare Treasures and untapped mana for nothing, so twenty activations
    // scored the same as one and whichever came out ahead by an accident of
    // the rollout was played. Jodah's bot activated Scion of the Ur-Dragon
    // 19 times at once, for 16 Dragons in its graveyard and one copy
    // (reported from a live game, 2026-11-14).
    // A targeted ability gets a second batch from its first candidate aimed
    // at a permanent, where its first is aimed at a player: one ping kills
    // no 2/4, so the ranking put a player on 40 first, and five pings went
    // at him with the four that kill Seedborn Muse never tried (a probe,
    // 2026-12-11).
    const batched = new Set<string>();
    const atObject = (a: Action): boolean =>
      a.type === "activate-ability" && (a.targets ?? []).some((t) => t !== null && t !== undefined && t.kind === "object");
    for (const action of candidates) {
      if (action.type !== "activate-ability" || mustKill.has(action)) continue;
      const base = `${action.source}:${action.abilityIndex}`;
      const key = batched.has(base) && atObject(action) && !batched.has(`${base}:object`) ? `${base}:object` : base;
      if (batched.has(key)) continue;
      batched.add(key);
      if (atObject(action)) batched.add(`${base}:object`);
      if (this.replacesItself(view.state, action)) continue;
      // Not an activation the search just marked unsafe (`lastUnsafe`): what
      // one of them taps into the crackback, several tap further. A batch is
      // scored by the plain evaluation, which has no such term, so Nullmage
      // Shepherd activated twice was taken where each activation alone had
      // been refused (a watched game, 2026-11-15) — as the planner's lines
      // once were.
      if (this.lastUnsafe.includes(action)) continue;
      // Nor one that taps creatures for its cost: what their blocks were
      // worth is charged to each activation as it is made (`blocksGivenUp`).
      if (this.tapsOthers(view.state, action).length > 0) continue;
      // Nor a crew or a saddle: once is all there is to it (`crewOrSaddle`).
      if (action.type === "activate-ability" && this.crewOrSaddle(view.state, action.source, action.abilityIndex) !== null) continue;
      const targeted = (action.targets ?? []).some((t) => t !== null);
      for (const spread of targeted ? [false, true] : [false]) {
        if (won() || spent(budget)) break;
        budget.left -= 1;
        const result = timed(budget, () =>
          simulateRepeated(
            view.state,
            this.cards,
            action,
            this.horizon,
            this.decisionRollout,
            this.selfInPriorityRollouts(view.state),
            MAX_BATCH,
            (game, previous) =>
              this.nextInBatch(
                game.state,
                // Only this ability's offers: the whole list plans a mana
                // payment for every ability on the board, per activation.
                previous.type === "activate-ability"
                  ? game.legalActivationsOf(this.playerId, previous.source)
                  : [],
                previous,
                spread,
              ),
            // One activation alone was scored above: not played out again.
            2,
          ),
        );
        if (result === null) continue;
        // Not one we don't live through, even where passing reads as lost
        // too: among lines all scored as lost, the order means nothing.
        if (result.state.players[this.playerId]?.hasLost === true) continue;
        // Nor one whose activations together leave us dead to the crackback
        // where one alone didn't: read on the board the batch ends the turn
        // on, only while a tap could matter (`tapGuard`), and not when
        // passing ends the turn just as open (`passEndsOpen`: Lathliss's
        // pump before combat was dropped for the attack the rollout made).
        if (this.tapGuard !== null && !this.passEndsOpen && this.leavesOpen(result.state, this.tapGuard)) {
          continue;
        }
        const swing = this.swingBack(result.state, budget);
        if (swing === null) continue;
        const score =
          evaluateState(result.state, this.cards, this.playerId, this.weights) + swing - this.answerPrice(result.state, budget);
        this.onScore?.(action, score);
        // The cost decides whether the batch is taken, and isn't kept in the
        // score: the turn plan's lines are compared with it after this, and
        // one a step cost had lowered lost to "activate once, then again".
        if (score - BATCH_STEP_COST * (result.times - 1) <= bestScore) continue;
        bestScore = score;
        best = action;
        batch = { times: result.times, spread };
      }
    }
    // **Untap plans** (`untap-plans.ts`): tap a land for mana, untap it with
    // an ability (Kiora's −1), let that resolve, cast what the extra mana
    // pays for — a line one action deep never sees, since the untap alone
    // reads as loyalty spent for nothing. Scored whole, after every single
    // move and batch, so under a clock they're the first thing dropped.
    let plan: { readonly taps: Action[]; readonly untap: Action; readonly cast: ObjectId } | null = null;
    for (const p of won() ? [] : findUntapPlans(view.state, this.cards, player, view.legalActions())) {
      if (won() || spent(budget)) break;
      budget.left -= 1;
      // The plan's spell, and the board it is cast from.
      const last: { board?: GameState; cast?: Action } = {};
      const after = timed(budget, () =>
        simulatePlan(
          view.state,
          this.cards,
          player,
          [...p.taps, p.untap],
          (game) => {
            const offer = game.legalActions(player).find((l) => l.kind === "cast-spell" && l.card === p.cast.card);
            const cast =
              offer === undefined ? null : (candidateActions(aimOffer(game.state, this.cards, player, offer), player)[0] ?? null);
            if (cast !== null && this.tapGuard !== null) Object.assign(last, { board: game.snapshot(), cast });
            return cast;
          },
          this.horizon,
          this.decisionRollout,
          this.selfInPriorityRollouts(view.state),
        ),
      );
      if (after === null) continue;
      // Not one we don't live through, as of a batch.
      if (after.players[player]?.hasLost === true) continue;
      const swing = this.swingBack(after, budget);
      if (swing === null) continue;
      const score = evaluateState(after, this.cards, player, this.weights) + swing - this.answerPrice(after, budget);
      if (score <= bestScore) continue;
      // Nor one whose spell taps what the swing back needs home, asked on the
      // board it is cast from as every cast is: Dramatic Reversal's mana can be
      // mana creatures tapped twice, and those our only blockers.
      const { board, cast } = last;
      if (!after.result.over && board !== undefined && cast !== undefined && this.tapsIntoCrackback(board, cast, budget)) continue;
      bestScore = score;
      best = p.taps[0];
      batch = null;
      plan = { taps: p.taps.slice(1), untap: p.untap, cast: p.cast.card };
    }
    // **The turn plan**: a move is also worth what it lets us do next this
    // turn (`planLines`) — the cost reducer before what it reduces, the
    // ramp before what it pays for. Last of all, so under a clock it spends
    // only the time every single move, batch and untap plan has left.
    const followed =
      this.planMode !== null
        ? this.planLines(view, candidates, scored, mustKill, notNow, best, bestScore, budget, payoff, betterLed(led ?? null, ahead ?? null))
        : null;
    if (followed !== null) {
      best = followed.action;
      bestScore = followed.score;
      batch = null;
      plan = null;
    }
    const finished = finisher();
    if (finished !== null) return finished;
    // The removal chosen, aimed again among its own targets (`reaimed`): not
    // a batch's or an untap plan's first activation, which stand as scored.
    if (batch === null && plan === null) best = this.reaimed(view.state, best, scored);
    // **A pump for an attack we won't make** (`pumpsForNoAttack`): the next best
    // of what was scored instead, asked the same.
    const unused = new Set<Action>();
    while (plan === null && this.pumpsForNoAttack(view, best, batch?.times ?? 1, budget)) {
      unused.add(best);
      this.turnPlan = null;
      batch = null;
      best = pass;
      bestScore = passScore;
      for (const [action, score] of scored) {
        if (action.type === "pass-priority" || unused.has(action) || notNow.has(action) || mustKill.has(action)) continue;
        if (this.lastUnsafe.includes(action)) continue;
        const tiesPass = best === pass && Math.abs(score - bestScore) <= TIE;
        if (tiesPass ? !tiesAct || this.lastRefusedTies.includes(action) : !(score > bestScore)) continue;
        best = action;
        bestScore = score;
      }
    }
    // **An instant that can wait** (`instantsWait`): the best play is a
    // removal whose moment this window isn't. It stays in hand, and the
    // window goes to the best of what leaves its mana alone, or to a pass.
    if (
      batch === null &&
      plan === null &&
      waiting.has(best) &&
      !this.nowOrNever(view.state, best, bestScore, passScore, budget) &&
      !this.doesMoreNow(view, best, bestScore, passScore, budget)
    ) {
      const kept = atLeastX(best, bestScore, scored, waiting);
      this.instantHeld = { turn: view.state.turn.number, action: kept, stint: stintOf(view.state, kept), worth: bestScore - passScore };
      this.instantOffered = new WeakMap();
      // What the kept instant's mana rules out, for the replay.
      const ruledOut: Action[] = [];
      let other: Action = pass;
      let otherScore = passScore;
      for (const [action, score] of scored) {
        if (action.type === "pass-priority" || notNow.has(action) || mustKill.has(action)) continue;
        if (this.lastUnsafe.includes(action)) continue;
        if (action.type === "cast-spell" && kept.type === "cast-spell" && action.card === kept.card) continue;
        // As the search takes them: better than what stands, or tied with a
        // pass where a tie goes to acting and this one wasn't turned down
        // alone (`lastRefusedTies`): a cast payoff scored first, whose line
        // v1 plays on to the same end as the pass's.
        const tiesPass = other === pass && Math.abs(score - otherScore) <= TIE;
        if (tiesPass ? !tiesAct || this.lastRefusedTies.includes(action) : !(score > otherScore)) continue;
        // With something on the stack that asks for an answer, or aimed at it,
        // it may be that answer, which has no later: refused only where it
        // gains less than half as much.
        const answers =
          (this.stackAsksForAnswer(view.state) || aimedAtTheStack(view.state, action)) && score - passScore >= (bestScore - passScore) / 2;
        if (!answers && this.spendsInstantMana(view.state, action)) {
          ruledOut.push(action);
          continue;
        }
        other = action;
        otherScore = score;
      }
      // Another card for the same mana, as good as the creature with flash:
      // cast now it is out through the opponents' turns, and the creature is
      // as good at the end of a later one. Stunt Double was held over Vizier of
      // Many Faces, the same clone for the same mana (a game read by eye,
      // 2026-12-22).
      if (this.heldCreature(view.state)) {
        const asGood = ruledOut
          .filter((action) => action.type === "cast-spell")
          .reduce<Action | null>((top, a) => (top === null || scored.get(a)! > scored.get(top)! ? a : top), null);
        const instead = asGood !== null && scored.get(asGood)! > Math.max(otherScore, bestScore - FLASH_GIVES_WAY) ? asGood : null;
        // Nor is it kept at the price of a card: with its mana set aside we
        // would be over our hand size at cleanup (`keepingDiscards`).
        if (instead !== null || (kept.type === "cast-spell" && this.keepingDiscards(view.state, kept.card))) {
          other = instead ?? kept;
          otherScore = instead === null ? bestScore : scored.get(instead)!;
          ruledOut.length = 0;
          this.instantHeld = null;
        }
      }
      best = other;
      bestScore = otherScore;
      this.lastWaiting = [...waiting, ...ruledOut];
    }
    // What was cast all the same, now being its moment, didn't wait.
    this.lastWaiting = this.lastWaiting.filter((action) => action !== best);
    if (plan !== null && best.type === "activate-ability") {
      this.plan = {
        ...plan,
        turn: view.state.turn.number,
        step: view.state.turn.step,
        stage: "untap",
      };
    }
    if (batch !== null && best.type === "activate-ability") {
      const base = view.state.zones.shared.stack.length;
      this.batch = {
        action: best,
        spread: batch.spread,
        remaining: batch.times - 1,
        turn: view.state.turn.number,
        base,
        stack: base + 1,
      };
    }
    // A sacrifice for cards or a suspend scores a wash against passing — see
    // `isSacrificeForCardsDue` and `isSuspendDue`.
    // A held wipe that scored best waits for the second main phase, and
    // nothing else spends its mana now (not even a cantrip). A play that
    // taps a vigilance creature that could attack first (Faeburrow Elder's
    // mana) is the turn planner's: its lines pass to combat and play after
    // (the rule that held it here, `holdsTapForCombat`, was retired
    // 2026-11-10, the bot audit's Q1).
    // Nor one that clears the way for an attack that kills a player no pass
    // does (`killsNow`), whatever attacker of ours it takes with it.
    for (const action of this.killsNow) heldForCombat.delete(action);
    this.lastHeldForCombat = [...heldForCombat];
    if (heldForCombat.has(best)) {
      this.heldPlay = { turn: view.state.turn.number, action: atLeastX(best, bestScore, scored, heldForCombat), worth: bestScore - passScore };
    }
    if (heldForCombat.has(best)) {
      best = pass;
      cantrip = null;
    }
    // A "dies" payoff before the wipe that feeds it (Colfenor's Urn, then
    // Citywide Bust) is a line the turn planner finds: v1's
    // `payoffBeforeWipe` is not asked here (the bot audit's Q1, retired
    // 2026-11-10).
    // One that takes a land back waits on through combat: a pass can stand for
    // what we go on to cast after it. Boros Garrison took one of the four
    // lands Mardu Heart-Piercer was to be cast with after the attack.
    if (best.type === "pass-priority" && landLater && (landfall !== undefined || view.state.turn.step !== "precombat-main")) {
      const land = landRule();
      if (land !== null) return land;
    }
    // A whole search that passed is remembered for the turn (`passMemo`):
    // not one the count or the clock cut, nor a pass that stands for a play
    // held for combat.
    if (memoKey !== null) {
      const whole = !budget.cut && (budget.until === Infinity || budget.now() < budget.until);
      this.passMemo = best.type === "pass-priority" && whole && heldForCombat.size === 0 ? memoKey : null;
    }
    // What is due is played where passing was all there was to do. Not ahead of
    // a line that passes to combat and casts after it, whose mana it takes:
    // Basilisk Collar went on Norin the Wary as he left to pay for Ephara
    // (P966V-1 turn 13). Nor an equip the search put well below passing: the
    // two creatures The Wind Crystal had just given flying were tapped for one,
    // and nobody attacked (H3FH7-1 turn 15, 2026-12-28). Nor anything where
    // passing on to combat wins the game: {7} went on Ultima Weapon, and none
    // was left for Propaganda's two (745Q7-1 turn 26). Nor anything else well
    // below passing, or with the mana of an instant just held back: Greater
    // Gargadon was suspended with one of the six lands Sweet-Gum Recluse was
    // to be cast with after combat (`bot:own-scores`, 2026-12-30), and a
    // Murder kept for their turn went uncast for Ancestral Vision.
    if (cantrip !== null) {
      const under = passScore - (scored.get(cantrip) ?? passScore);
      // Held back in this window, or on this turn of ours: on another
      // player's, what it was held for earlier may have come and gone.
      const keeping = activePlayerOf(view.state) === player || (this.instantHeld !== null && waiting.has(this.instantHeld.action));
      const poor =
        under > (this.equips(view.state, cantrip) ? EQUIP_DUE_WITHIN : DUE_WITHIN) ||
        (keeping && this.spendsInstantMana(view.state, cantrip));
      if (followed !== null || poor || wonThisTurn(passScore, view.state.turn.number)) cantrip = null;
    }
    if (best.type === "pass-priority" && owed !== null && !wonThisTurn(passScore, view.state.turn.number)) cantrip = owed;
    this.lastPassFallback = cantrip;
    if (best.type === "pass-priority" && cantrip !== null) best = cantrip;
    this.activated =
      best.type === "activate-ability" && view.state.awaiting === null && this.tapOnly(view.state, best)
        ? { turn: view.state.turn.number, step: view.state.turn.step, stack: [...view.state.zones.shared.stack], action: best }
        : null;
    this.lastDecision = audit("priority", budget);
    this.ahead = bestScore - passScore;
    this.noteCost(view.state, budget);
    return this.settle(view, best);
  }

  /** Whether `action` casts Path to Exile or its like at a permanent of ours
   * for the land (`sellsOursForALand`). */
  private sellsOurs(state: GameState, action: Action): boolean {
    const target = action.type === "cast-spell" ? action.targets?.[0] : undefined;
    if (action.type !== "cast-spell" || target === null || target === undefined || Array.isArray(target)) return false;
    const aimed = target as TargetRef;
    const name = state.objects[action.card]?.cardName;
    return aimed.kind === "object" && name !== undefined && sellsOursForALand(state, this.cards, this.playerId, name, aimed.object);
  }

  /** Whether `action` is an equip. */
  private equips(state: GameState, action: Action): boolean {
    if (action.type !== "activate-ability") return false;
    const ability = textOf(this.cards, state.objects[action.source])?.activated[action.abilityIndex];
    return ability !== undefined && isEquipAbility(ability);
  }

  /** A priority search's answer on its way out: a pass remembered
   * (`rememberPass`), a play noted for the window after it (`actedOn`). */
  private settle(view: ControllerView, best: Action): Action {
    if (best.type === "pass-priority") this.rememberPass(view);
    else if (this.batch === null && view.state.awaiting === null) {
      this.actedOn = { turn: view.state.turn.number, stack: [...view.state.zones.shared.stack] };
    }
    return best;
  }

  /**
   * `legal` without the modes that could only be aimed at the wrong side of the
   * table (`aimableModes`), where enough are left: "choose one or more" is
   * tried with every mode it can take, with each alone and with a few pairs,
   * and never with all but one. Casualties of War took our own enchantment
   * where nobody else had any, and Sublime Epiphany countered the Explosion of
   * ours it was cast over (`bot:own-scores` game 4042, 2026-12-30).
   */
  private usableModesOf(state: GameState, legal: LegalAction): LegalAction {
    if (legal.kind !== "cast-spell" || legal.castModal === undefined || legal.castModal.repeatModes === true) return legal;
    const { castModal } = legal;
    const usable = new Set(this.aimableModes(state, legal));
    if (usable.size === 0 || usable.size < castModal.minModes) return legal;
    return {
      ...legal,
      castModal: {
        ...castModal,
        modes: castModal.modes.map((mode, i) => (usable.has(i) ? mode : { ...mode, targetOptions: mode.targetOptions.map(() => []) })),
      },
    };
  }

  /**
   * What a priority search plays when its clock stopped it with no candidate
   * scored: v1's pick (`inherited`) if that is a cast the search would have
   * weighed — still among `candidates`, so past every hold and filter of
   * `listCandidates`, and not one kept only on a condition a rollout has to
   * show (`mustKill`) or held for after combat. `null` is "pass".
   *
   * It used to pass, whatever v1 wanted: with the clock made to expire during
   * the first rollout, 180 of 180 windows passed where v1 cast in 64 (the bot
   * audit's S1, 2026-11-10). A cast only, never v1's activation: searched in
   * full, v2 passes at 20 of 22 windows where v1 wants to activate and acts
   * at 19 of 24 where it wants to cast.
   *
   * Matched by offer — the card, how it's cast and which face — and not by
   * the whole action: v1 and the search aim the same spell differently, and
   * the search's own filling (its best-ranked, listed first) is the one that
   * passed its filters.
   *
   * **Never a cast that only a rollout could have shown to do something**
   * (a live game, 2026-11-21, on a board too big for one rollout): a spell
   * with targets to choose and none chosen, an X spell at too small an X
   * (`xTooSmall`; the candidates try an X paid in life across its range, the
   * least first, so Fire Covenant went out for X=1 at no target), or one
   * that would run our library out (`runsLibraryOut`: v1 holds it since, and
   * this asks again for the search's own filling).
   */
  private unscoredCast(
    view: ControllerView,
    inherited: Action,
    candidates: readonly Action[],
    mustKill: ReadonlyMap<Action, PlayerId>,
    heldForCombat: ReadonlySet<Action>,
  ): Action | null {
    if (inherited.type !== "cast-spell") return null;
    const sameOffer = (a: Action): boolean =>
      a.type === "cast-spell" &&
      a.card === inherited.card &&
      a.face === inherited.face &&
      JSON.stringify(a.via) === JSON.stringify(inherited.via);
    const offered = candidates.filter(
      (a) => sameOffer(a) && !mustKill.has(a) && !heldForCombat.has(a) && !this.lastFatal.has(a),
    );
    const cast = offered.find((a) => sameAction(a, inherited)) ?? offered[0] ?? null;
    if (cast === null || cast.type !== "cast-spell") return cast;
    const legal = view.legalActions().find(
      (l) =>
        l.kind === "cast-spell" &&
        l.card === cast.card &&
        l.face === cast.face &&
        JSON.stringify(l.via) === JSON.stringify(cast.via),
    );
    if (legal === undefined || legal.kind !== "cast-spell") return cast;
    const aimed = (cast.targets ?? []).flat().some((target) => target !== null && target !== undefined);
    if (legal.targetOptions.length > 0 && legal.castModal === undefined && !aimed) return null;
    if (this.xTooSmall(view.state, legal, cast) || this.runsLibraryOut(view.state, legal) || this.drawsTooDear(view.state, legal)) return null;
    // Nor one that, played out on the stack as it stands, loses us the game
    // or never ends (`castEndsBadly`).
    if (this.castEndsBadly(view.state, cast)) return null;
    // A counter at a spell it can't counter (`countersNothing`): the live
    // misplay this check was written for was made here, out of time.
    if (this.countersNothing(view.state, legal, cast)) return null;
    if (this.paysWithTheKill(view.state, cast)) return null;
    return cast;
  }

  /**
   * Whether paying for `cast` in our first main phase taps the attackers of a
   * kill the board has (`killsByAttack`): the attack goes first then, and the
   * cast after it. Jodah, Reki, Yoshimaru and Kellan paid for two spells with
   * bob dead to them (a hunt game, a03 turn 24, 2026-12-24: 33 ± 13 points of
   * win chance over 24 deals, and 17 ± 17 over 12 more as this plays it).
   * Asked only where there was no time for a search: one sees the attack in
   * its rollouts, and at the 16 kept positions where a player tapped a kill
   * away it mostly cast and killed all the same.
   */
  protected paysWithTheKill(state: GameState, cast: Action): boolean {
    const me = this.playerId;
    if (state.turn.step !== "precombat-main" || activePlayerOf(state) !== me) return false;
    const kills = killsByAttack(state, this.cards, me);
    if (kills.length === 0) return false;
    const paid = Game.fromSnapshot(withoutLog(state), { registry: this.cards, controllers: {} });
    paid.dispatch(cast);
    const left = killsByAttack(paid.state, this.cards, me);
    return kills.some((player) => !left.includes(player));
  }

  /**
   * Whether `action`, a cast or a free cast about to be taken unscored with
   * the clock spent, ends badly once the stack has resolved: played out on a
   * copy (`resolvingEnd`), one simulation where there would have been none.
   *
   * - We are out of the game. What v1 reads off the cards (`runsLibraryOut`)
   *   was short by a trigger doubler and a dozen draws waiting under the
   *   cast: a Jodah, the Unifier deck drew its sixty cards in one main phase
   *   and lost with lethal on the board.
   * - It never ends: a loop of mandatory actions, which is a draw (rule
   *   104.4b). A Marina Vendrell deck, well ahead, cast Ghostly Dancers with
   *   Secret Arcade unlocked, and the game was a draw a thousand Spirits and
   *   290 seconds later.
   *
   * Both in one game of EDHREC's Bracket 1 averages, 2026-12-19.
   */
  private castEndsBadly(state: GameState, action: Action): boolean {
    const end = resolvingEnd(state, this.cards, this.playerId, action);
    return end === "lost" || end === "loop";
  }

  /** `actions`, the fillings listed for an offer: for a spell that copies each
   * of a group of targets, the fullest alone, as `copyTargets` chooses them. */
  private oneStartForCopies(legal: LegalAction, actions: readonly Action[]): readonly Action[] {
    if (legal.kind !== "cast-spell" || actions.length < 2 || legal.targetSpecs.length !== 1) return actions;
    const [spec] = legal.targetSpecs;
    if (typeof spec !== "object" || spec.kind !== "any-number" || !this.cards.has(legal.cardName)) return actions;
    if (!copiesATarget(this.cards.get(legal.cardName))) return actions;
    const size = (a: Action): number => (a.type === "cast-spell" ? (a.targets?.length ?? 0) : 0);
    return [actions.reduce((most, a) => (size(a) > size(most) ? a : most))];
  }

  /** Whether the copy search reads the synergy table (`entrance-table.ts`):
   * turned off only to measure what it is worth. */
  private readonly copyTable: boolean = true;

  /**
   * The best-scored cast that copies what it targets, at the targets a search
   * of their own finds (`chooseTogether`): each permanent's copy played out
   * alone, then the sets they make. `null` with no such cast worth more than
   * passing, or one whose targets are more than the one slot copied.
   */
  private copyTargets(
    view: ControllerView,
    candidates: readonly Action[],
    scored: ReadonlyMap<Action, number>,
    passScore: number,
    budget: SearchBudget,
    wins: (score: number) => boolean,
  ): { readonly action: Action; readonly score: number } | null {
    const me = this.playerId;
    const state = view.state;
    // The best-scored such cast, or none where the targets the ranking gave it
    // are no better than passing or not lived through (four Consecrated
    // Sphinxes drawing into a Sheoldred): it is those targets that are wrong.
    let start: {
      readonly legal: Extract<LegalAction, { kind: "cast-spell" }>;
      readonly members: readonly TargetRef[];
      readonly score: number;
      readonly fatal?: readonly TargetRef[];
    } | null = null;
    for (const action of candidates) {
      if (action.type !== "cast-spell") continue;
      const name = state.objects[action.card]?.cardName;
      if (name === undefined || !this.cards.has(name) || !copiesATarget(this.cards.get(name))) continue;
      const played = scored.get(action);
      const score = played !== undefined && played > passScore ? played : undefined;
      if (start !== null && (score ?? passScore) <= start.score) continue;
      const same = JSON.stringify(action);
      const legal = view
        .legalActions()
        .find(
          (l): l is Extract<LegalAction, { kind: "cast-spell" }> =>
            l.kind === "cast-spell" && l.card === action.card && JSON.stringify(castAt(l, me, action.targets ?? [])) === same,
        );
      if (legal === undefined || legal.targetSpecs.length !== 1) continue;
      const named = (action.targets ?? []).filter((t): t is TargetRef => t !== null);
      const fatal = this.lastFatal.has(action) ? { fatal: named } : {};
      start = { legal, members: score === undefined ? [] : named, score: score ?? passScore, ...fatal };
    }
    if (start === null) return null;
    const { legal } = start;
    const spec = legal.targetSpecs[0];
    const group = typeof spec === "object" && spec.kind === "any-number";
    const aimed = withComputedCache(() => aimOffer(state, this.cards, me, legal));
    const options = aimed.kind === "cast-spell" ? (aimed.targetOptions[0] ?? []) : [];
    if (options.length < 2) return null;
    let most = 1;
    while (group && most < options.length && castAt(legal, me, options.slice(0, most + 1)) !== null) most += 1;
    const effect = this.cards.get(legal.cardName).effect;
    const row = (ref: TargetRef) => {
      const object = ref.kind === "object" ? state.objects[ref.object] : undefined;
      return object === undefined ? undefined : entranceRow(this.cards, printedCardName(object));
    };
    let wonIt = false;
    // The board with the spell spent on nothing: what one copy is measured over.
    let nothing: number | undefined;
    const found = chooseTogether(
      {
        options,
        most,
        copies: (n) => copiesOfEach(effect, n),
        onlyOne: (ref) => ref.kind === "object" && legendWouldGo(state, this.cards, me, ref.object, copyExceptions(effect)),
        // Its worth as a target, less what a commander's is raised by: a copy
        // isn't one. And its entering, where that does something.
        likely: (ref) => {
          const commander = ref.kind === "object" && state.objects[ref.object]?.isCommander === true;
          return rankValue(state, this.cards, ref) - (commander ? 5 : 0) + (row(ref)?.objects[0]?.entersAbility === true ? 3 : 0);
        },
        alone: (ref) => {
          const cast = castAt(legal, me, [ref]);
          if (cast === null || spent(budget)) return null;
          budget.left -= 1;
          nothing ??= evaluateState(state, this.cards, me, this.weights) - this.weights.hand;
          const after = timed(budget, () => simulateAction(state, this.cards, cast, "stack", "passive"));
          return after === null || after.players[me]?.hasLost === true ? null : evaluateState(after, this.cards, me, this.weights) - nothing;
        },
        paid: (there, entering) => {
          const [a, b] = [row(there), row(entering)];
          return a === undefined || b === undefined || !this.copyTable ? NOT_PAID : paidFor(a, b, true);
        },
        play: (members) => {
          const cast = castAt(legal, me, members);
          if (cast === null || spent(budget)) return null;
          budget.left -= 1;
          const score = this.score(view, cast, budget);
          if (score !== null && wins(score)) wonIt = true;
          return score;
        },
        done: () => wonIt || spent(budget),
        ...(start.fatal !== undefined ? { fatal: start.fatal } : {}),
      },
      { members: start.members, score: start.score },
    );
    const action = castAt(legal, me, found.members);
    return action === null || found.score <= start.score ? null : { action, score: found.score };
  }

  /**
   * Remembers, for the rest of the turn, that one rollout doesn't fit the
   * clock on this board (`tooSlow`): the search's first simulation was
   * stopped by the deadline, or some simulation alone outlasted the whole
   * budget. Every later window this turn would spend its budget the same way
   * to learn nothing — 1-3.6 s each, measured — so it is answered at once
   * (`unsearched`, `decide`). A new turn tries again: the board may have
   * shrunk, or the turn be a cheaper one to play out.
   */
  private noteCost(state: GameState, budget: SearchBudget): void {
    if (budget.until === Infinity) return;
    if (budget.stalled || budget.longest > this.allowed) this.tooSlow = state.turn.number;
  }

  /**
   * The moves a priority window searches: every legal action but the ones a
   * hold or a filter says aren't worth a simulation now, each concrete
   * filling of its targets and sacrifices (`aimOffer`, `withSacrificeChoices`).
   * Read on the real board for the window itself, and on a rollout's board
   * after one of them has resolved for the turn plan (`planHooks`).
   */
  private listCandidates(view: ControllerView): {
    readonly candidates: Action[];
    /** Candidates that help an opponent's attacker with something lasting:
     * kept only if the defending player dies (`opponentPump`). */
    readonly mustKill: Map<Action, PlayerId>;
    /** A play due now that the evaluation scores a wash — a sacrifice for
     * cards (`isSacrificeForCardsDue`), a suspend (`isSuspendDue`), a tutor
     * to the top of the library (`isTopTutorDue`) — played if the search
     * would pass. Named for the cantrips it used to hold, which
     * `hand-worth.ts` prices now. */
    readonly cantrip: Action | null;
    /** Wipes held for after combat: chosen, they mean "pass to combat". */
    readonly heldForCombat: Set<Action>;
    /** An instant's removal whose moment this window isn't
     * (`waitsForItsMoment`): chosen, it is kept in hand with its mana. */
    readonly waiting: Set<Action>;
  } {
    const player = this.playerId;
    const candidates: Action[] = [];
    const mustKill = new Map<Action, PlayerId>();
    let cantrip: Action | null = null;
    const heldForCombat = new Set<Action>();
    const waiting = new Set<Action>();
    // A read-only region: ranking targets folds every option's
    // characteristics, and nothing changes the state until the simulations
    // after, which run outside it.
    withComputedCache(() => {
      for (const legal of view.legalActions()) {
        // Mana abilities are never worth a simulation: casting auto-pays, so
        // tapping for mana on its own gains nothing the evaluation could see,
        // and on a wide board they're nearly every candidate there is — 27 of
        // 30 on one 38-permanent board, which made a single decision a 2s search.
        if (legal.kind === "activate-ability" && this.isManaOnlyAbility(legal)) continue;
        if (legal.kind === "activate-ability" && !this.mayActivate(view.state, legal.source, legal.abilityIndex, legal.text)) continue;
        // An {X} ability affordable only at X = 0, whose effect is all X
        // (`inertAtZeroX`): Necropolis Fiend's -0/-0.
        if (legal.kind === "activate-ability" && this.inertAtZeroX(legal)) continue;
        // A move the combo search found only draws the game (`comboDraws`):
        // the rollout stops on the loop's board before the draw comes.
        if (this.comboDraws !== null && this.comboDraws.turn === view.state.turn.number && this.comboDraws.keys.has(legalDrawKey(legal))) continue;
        // A copy of the next instant or sorcery with none to cast (Adaptive
        // Training Post's counters) is left to the search: spent for nothing
        // it scores no better than passing, which keeps every tie (v1's
        // `holdsForNextSpell` is not asked here; its scenario gates).
        // An until-end-of-turn pump where it can't matter (`wastedNow`): the
        // rollout plays our own seat passively, so mana it would have cast
        // spells with looks free to spend, and v2 pumped away its upkeep.
        if (this.wastedNow(view.state, legal)) continue;
        // A creature that counters a spell as it enters, with no opponent's
        // spell to counter (`holdsForASpell`): the body alone outscores the
        // card in hand, so the search would cast it and waste the counter.
        if (this.holdsForASpell(view.state, legal)) continue;
        // Our commander's lesser face, where its deck is for the other
        // (`holdsForOtherFace`): what it is in the way of is turns away.
        if (this.holdsForOtherFace(view.state, legal)) continue;
        // Our commander, cast before, into an opponent's pinger that kills it
        // (`holdsCommanderFromPinger`): the shot comes on their turn, past the
        // rollouts' end.
        if (this.holdsCommanderFromPinger(view.state, legal)) continue;
        // A board wipe that would take our own would-be attackers, before
        // combat (`holdsWipeForCombat`): cast after the attack instead. It
        // stays a candidate, so that if it's the best play the bot passes to
        // combat with its mana intact — left out, something cheaper spent the
        // mana and the wipe was never affordable after combat (the Sultai
        // autopsy: Blood Money in hand 61 turn starts, never cast).
        const heldWipe = this.holdsWipeForCombat(view.state, legal);
        const heldNinja = this.holdsNinjaForCombat(view.state, legal);
        // Mana our own main phase could cast a spell with, spent in our upkeep
        // (`holdsManaForMain`): the rollouts never show that spell.
        if (this.holdsManaForMain(view.state, legal)) continue;
        // A life cost that would be our last life (`lifeCostWouldKill`).
        if (this.lifeCostWouldKill(view.state, legal)) continue;
        // A Clone with nothing worth copying yet (`holdsCloneForMore`), and a
        // tutor to the top of the library before the end of the turn before
        // ours (`holdsTopTutor`): what waiting gains is nothing a rollout shows.
        if (this.holdsCloneForMore(view.state, legal)) continue;
        // A land cycled while the deck is still short of lands
        // (`cyclesNeededLand`): what it costs is a land drop the rollout
        // doesn't see.
        if (this.cyclesNeededLand(view.state, legal)) continue;
        if (this.holdsTopTutor(view.state, legal)) continue;
        // A sorcery-speed spell lent flash, with the stack still to resolve in
        // our own main phase (`waitsForTheStack`).
        if (this.waitsForTheStack(view.state, legal)) continue;
        // Mass land destruction with nothing out to win the game it leaves
        // (`holdsLandWipe`): three opponents' lands for ours scores well, and
        // who is ahead once nobody can cast anything no rollout shows.
        if (this.holdsLandWipe(view.state, legal)) continue;
        // Teferi's Protection with nothing to save the board from
        // (`holdsOwnPhaseOut`): the rollout shows an attack it turns away,
        // and cast before one is declared that attack only goes elsewhere.
        if (this.holdsOwnPhaseOut(view.state, legal)) continue;
        // An extra turn we lose at the end of (Final Fortune) only when that
        // turn wins (`extra-turn-win.ts`): past the search's horizon, the loss
        // tied with passing when both read as dead to the swing back.
        if (this.losesTheExtraTurn(view.state, legal)) continue;
        // A land that taps for mana and fetches (Bountiful Landscape) waits
        // for the end of the turn before ours (`holdsManaLandFetch`).
        if (this.holdsManaLandFetch(view.state, legal)) continue;
        // So does a creature's (Sakura-Tribe Elder), outside a combat or a
        // spell to answer (`holdsCreatureFetch`): sooner only gives up blocks.
        if (this.holdsCreatureFetch(view.state, legal)) continue;
        // A station no tap this turn can finish waits for our attack
        // (`holdsStationForCombat`).
        if (this.holdsStationForCombat(view.state, legal)) continue;
        // And a tutor to the top of the library at the one window it is
        // held for (`isTopTutorDue`): cast, it scores as a card lost, the
        // card it found lying where the evaluation doesn't look.
        const ourTop = view.state.zones.perPlayer[player]?.library[0];
        const due =
          this.isSacrificeForCardsDue(view.state, legal) ||
          this.isSuspendDue(legal) ||
          this.isFreeLootDue(view.state, legal) ||
          this.isFreeEquipmentDue(view.state, legal) ||
          this.isTopTutorDue(
            view.state,
            legal,
            ourTop !== undefined && this.memory.placed[player]?.has(ourTop) === true ? ourTop : undefined,
          );
        // Paid with any number of creatures (Plumb the Forbidden): what is
        // due is the spare ones, which v1's own cast counts.
        if (due && cantrip === null && legal.kind === "cast-spell" && givesUpX(this.cards, legal) !== undefined) {
          cantrip = this.toCastSpell(view.state, legal);
        }
        // A divided amount's candidates each carry their shares (`withDivisions`).
        const listed = candidateActions(this.usableModesOf(view.state, aimOffer(view.state, this.cards, player, legal)), player, relevantXsOn(view.state, this.cards, player));
        const aimed = withDivisions(view.state, this.cards, legal, this.oneStartForCopies(legal, listed));
        for (const action of this.withTapChoices(view.state, legal, this.withSacrificeChoices(view.state, legal, aimed))) {
          // A draw aimed at a player is a cantrip aimed at us (Compulsive
          // Research's "target player draws three").
          // Onto the creature it is already on (rule 701.3b: nothing happens).
          if (this.equipsWhereItIs(view.state, action)) continue;
          // Nor off an attacker onto a smaller creature (`movesEquipmentDown`).
          if (this.movesEquipmentDown(view.state, action)) continue;
          // Nor an untap of what isn't tapped (`untapsNothing`).
          if (
            action.type === "activate-ability" &&
            untapsNothing(view.state, this.cards, this.playerId, action, this.activatedOn(view.state, action.source, action.abilityIndex, undefined))
          ) {
            continue;
          }
          // Nor a crew of a Vehicle that is a creature already (`crewsForNothing`).
          if (action.type === "activate-ability" && this.crewsForNothing(view.state, action.source, action.abilityIndex)) continue;
          if (due && cantrip === null && aimedOnlyAt(action, player)) cantrip = action;
          // An equip of loose Equipment (`isEquipDue`), onto the creature
          // ranked first, if the search would pass.
          if (cantrip === null && this.isEquipDue(view.state, legal)) cantrip = action;
          // Not our own creature sold for a land, a removal spell with it
          // (`own-for-a-land.ts`).
          if (this.sellsOurs(view.state, action)) continue;
          // Beast Within and kin wait for the target's controller's turn
          // (`holdsCompensationFor`), when their token can't attack. With
          // something on the stack to answer, it is weighed as an instant's
          // removal that waits is (`doesMoreNow`); and so it is where that
          // turn comes before ours, against what the player whose turn it is
          // has to hit (`compensatesLater`).
          const compensates = this.holdsCompensationFor(view.state, action);
          if (compensates && !this.stackAsksForAnswer(view.state) && !this.compensatesLater(view.state, action)) continue;
          if (compensates) waiting.add(action);
          // A reanimation spell at a card not worth it yet (`takesTooLittle`):
          // nothing in a rollout dies and comes back, so the better target
          // it would have had is something only this rule knows of.
          if (this.takesTooLittle(view.state, legal, action)) continue;
          // And removal at a creature not worth the card (`removesTooLittle`),
          // priced as the search ranks targets, so an engine counts. (At twice
          // that for an afternoon, 2026-12-19, so that a card a round cleared
          // the higher floor on any body: of the 18 casts in 100 games that
          // cleared it only for that, three were at a two-mana commander on
          // the caster's second turn, and every one was followed within two
          // rounds by something far bigger with no removal left.)
          // Unless it is a blocker in the way of an attack that ends its
          // controller this turn (`clearsTheWayToKill`): kept only if it does.
          let cleared: PlayerId | null = null;
          if (this.removesTooLittle(view.state, legal, action, rankValue)) {
            cleared = this.clearsTheWayToKill(view.state, action);
            if (cleared === null) continue;
          }
          // A wipe of every player's creatures while what it takes from the
          // opponents is no danger to us yet (`holdsWipeForMore`): kept for
          // when they have put more into the board, unless it ends the game
          // as it resolves or clears the way to a kill this turn
          // (`wipeClearsTheWay`), kept then only if the kill comes.
          const x = action.type === "cast-spell" ? action.xValue : undefined;
          if (cleared === null && this.holdsWipeForMore(view.state, legal, x) && !this.winsAsItResolves(view.state, action)) {
            cleared = this.wipeClearsTheWay(view.state, legal, x);
            if (cleared === null) continue;
          }
          // An instant's removal whose moment hasn't come (`waitsForItsMoment`):
          // scored as any candidate is, and kept in hand with its mana if it
          // is the best of them. One that clears the way to a kill is cast,
          // if the kill comes.
          if (
            cleared === null &&
            this.waitsForItsMoment(
              view.state,
              legal,
              action,
              (s, cards, ref) => isEngineNow(s, cards, ref) || endsUsInOneHit(s, cards, player, ref),
            )
          ) {
            cleared = this.clearsTheWayToKill(view.state, action);
            if (cleared === null) waiting.add(action);
          }
          // An instant wipe that answers the attack to come
          // (`answersTheirAttack`): its moment is their turn, so it waits as
          // an instant's removal does, kept with its mana if it is the best
          // play. Cast in our own main phase, an overloaded Cyclonic Rift
          // sent back Bob's four Craw Wurms for him to cast again in his
          // turn (`bot:probe -- wipe-timing`). One that clears the way to a
          // kill this turn is cast, if the kill comes.
          if (cleared === null && !waiting.has(action) && this.answersTheirAttack(view.state, legal)) {
            cleared = this.wipeClearsTheWay(view.state, legal, x);
            if (cleared === null) waiting.add(action);
          }
          // A creature with flash before the end of the turn before ours
          // (`flashCreatureWaits`), the same way.
          if (this.flashWaits && cleared === null && this.flashCreatureWaits(view.state, legal)) waiting.add(action);
          // And a mass bounce (`bounceWaits`), but for one that clears the way
          // to a kill.
          if (this.massBounceWaits && cleared === null && !waiting.has(action) && this.bounceWaits(view.state, legal)) {
            cleared = this.wipeClearsTheWay(view.state, legal, x);
            if (cleared === null) waiting.add(action);
          }
          // A ritual before our main phase with nothing to spend it on.
          if (this.wastesRitual(view.state, action)) continue;
          // An X spell at too small an X (`xTooSmall`).
          if (this.xTooSmall(view.state, legal, action)) continue;
          // A counter at a spell that can't be countered (`countersNothing`).
          if (this.countersNothing(view.state, legal, action)) continue;
          const verdict = this.opponentPump(view.state, legal, action);
          if (verdict === "drop") continue;
          if (verdict !== "ok") mustKill.set(action, verdict.kills);
          // The last loyalty of a planeswalker that is there to stay
          // (`spendsLastLoyalty`): only for a player it kills.
          const last = this.spendsLastLoyalty(view.state, legal, action);
          if (last === "drop") continue;
          if (last !== "ok" && !mustKill.has(action)) mustKill.set(action, last.kills);
          // Mana a play held for after combat needs, spent on a combat trick:
          // kept only if it kills the player it's aimed at this combat.
          const spends = this.spendsHeldMana(view.state, action);
          if (spends === "drop") continue;
          if (spends !== "ok" && !mustKill.has(action)) mustKill.set(action, spends.kills);
          if (cleared !== null && !mustKill.has(action)) mustKill.set(action, cleared);
          // Not a wipe that ends the game as it resolves (`winsAsItResolves`):
          // held, it tied with passing to combat and casting it after, and
          // the combat between spent its mana.
          const holds =
            heldWipe &&
            (action.type !== "cast-spell" || action.xValue === undefined || this.holdsWipeForCombat(view.state, legal, action.xValue));
          if (holds && !this.winsAsItResolves(view.state, action)) heldForCombat.add(action);
          // Nor a Ninja this combat can bring in for less (`holdsNinjaForCombat`).
          else if (heldNinja) heldForCombat.add(action);
          candidates.push(action);
        }
      }
    });
    // An overload that waits (`bounceWaits`) is its card: it isn't spent on one
    // permanent for less in the meantime, unless something on the stack asks.
    // Not a cleaved spell, which has a target, and may have another whose
    // moment it is: Lantern Flare at the Dragon attacking us.
    for (const held of waiting) {
      if (held.type !== "cast-spell" || held.overload !== true || (held.targets ?? []).length > 0 || this.stackAsksForAnswer(view.state)) continue;
      for (const a of [...candidates]) {
        if (a !== held && a.type === "cast-spell" && a.card === held.card && !mustKill.has(a)) candidates.splice(candidates.indexOf(a), 1);
      }
    }
    // Removal at what taxes or forbids our attack, for the kill it may be
    // (`clearsForAttack`), whatever held it or listed other targets first.
    for (const { action, victim } of this.clearsForAttack(view)) {
      const listed = candidates.find((a) => sameAction(a, action));
      if (listed !== undefined && !waiting.has(listed)) continue;
      waiting.delete(listed ?? action);
      mustKill.set(listed ?? action, victim);
      if (listed === undefined) candidates.push(action);
    }
    return { candidates, mustKill, cantrip, heldForCombat, waiting };
  }

  /**
   * Our removal aimed at each permanent that taxes, caps or forbids our attack
   * (`attackStoppers`) while our creatures have the power for a kill: tried
   * only for the kill (`mustKill`), so nothing holds it back. Beast Within
   * waits for its target's own turn, and with a lethal board behind a Ghostly
   * Prison it was never a move at all.
   */
  private clearsForAttack(view: ControllerView): { readonly action: Action; readonly victim: PlayerId }[] {
    const state = view.state;
    const me = this.playerId;
    if (activePlayerOf(state) !== me || state.turn.step !== "precombat-main" || state.zones.shared.stack.length > 0) return [];
    const stoppers = new Set(attackStoppers(state, this.cards, me));
    if (stoppers.size === 0 || !killInReach(state, this.cards, me)) return [];
    return view.legalActions().flatMap((offer) => {
      if ((offer.kind !== "cast-spell" && offer.kind !== "activate-ability") || offer.targetOptions.length !== 1) return [];
      const at = offer.targetOptions[0]!.filter((ref) => ref.kind === "object" && stoppers.has(ref.object));
      return candidateActions({ ...offer, targetOptions: [at] }, me).flatMap((action) => {
        const target = action.type === "cast-spell" || action.type === "activate-ability" ? action.targets?.[0] : undefined;
        if (target?.kind !== "object" || !stoppers.has(target.object) || opensAttack(state, this.cards, action) === null) return [];
        return [{ action, victim: state.objects[target.object].controller }];
      });
    });
  }

  /**
   * The rest of an untap plan the search chose (see `act`): the untap, aimed
   * at the land just tapped for mana; a pass while it resolves; then the
   * cast, aimed on the board as it is. `null`, dropping the plan, once
   * anything else has happened — a decision, another step, the untap or the
   * spell no longer on offer.
   */
  private continuePlan(view: ControllerView): Action | null {
    const plan = this.plan;
    if (plan === null) return null;
    const state = view.state;
    const player = this.playerId;
    if (state.awaiting !== null || state.turn.number !== plan.turn || state.turn.step !== plan.step) {
      this.plan = null;
      return null;
    }
    if (plan.stage === "untap") {
      const next = plan.taps.shift();
      const untap = next ?? plan.untap;
      const offered = view
        .legalActions()
        .some((l) =>
          untap.type === "activate-ability"
            ? l.kind === "activate-ability" && l.source === untap.source && l.abilityIndex === untap.abilityIndex
            : untap.type === "cast-spell" && l.kind === "cast-spell" && l.card === untap.card,
        );
      if (offered && next !== undefined) return next;
      if (!offered) {
        this.plan = null;
        return null;
      }
      plan.stage = "resolve";
      return untap;
    }
    // The untap is on the stack: everyone passes until it resolves, the mana
    // staying in the pool (rule 106.4).
    if (state.zones.shared.stack.length > 0) return { type: "pass-priority", player };
    this.plan = null;
    const offer = view.legalActions().find((l) => l.kind === "cast-spell" && l.card === plan.cast);
    if (offer === undefined) return null;
    return candidateActions(aimOffer(state, this.cards, player, offer), player)[0] ?? null;
  }

  /**
   * `action`, recorded as the searched actions are (`actedOn`): a spell of
   * ours one of `act`'s shortcuts casts — a payoff, a reducer, a landfall
   * permanent — is passed on while it resolves (`holdPass`), as a searched
   * cast is. Without it the window after was searched afresh, and an
   * instant there was cast in response to our own Archmage Emeritus or
   * Guttersnipe, missing its trigger (live misplays, 2026-10-06 and -08).
   */
  private acted(view: ControllerView, action: Action): Action {
    if (view.state.awaiting === null) {
      this.actedOn = { turn: view.state.turn.number, stack: [...view.state.zones.shared.stack] };
    }
    return action;
  }

  /**
   * `actions` again, once per sacrifice the search should weigh, when the
   * offer's effect reads what was sacrificed (`{ toughnessOf: "sacrificed" }`
   * and kin: Felothar's draw and discard, Fling's damage). A candidate names
   * one sacrifice, the last eligible (`candidates.ts`), so the search never
   * saw another: Felothar fed Seedborn Muse (draw 4, discard 2) with Tree of
   * Redemption (draw 13) beside it (a live misplay, 2026-10-06). Up to
   * `MAX_SACRIFICE_CHOICES` choices told apart by name and P/T — identical
   * tokens are one — largest power plus toughness first, the default kept;
   * an effect that doesn't read the sacrifice keeps one candidate, paying
   * with the cheapest thing it can (`cheapestPermanents`).
   */
  /**
   * `best`, or the same cast or activation at other targets where its aim
   * is worth more there (`aimPremium`: an opponent's commander, its token
   * makers). Only among the fillings of that one spell or ability that the
   * search scored, each by its own score and its premium: which removal to
   * fire, and whether to, were decided without it.
   */
  private reaimed(state: GameState, best: Action, scored: ReadonlyMap<Action, number>): Action {
    const w = this.weights;
    if (w.opposingCommander === 0 && w.opposingTokenEngines === 0) return best;
    if (best.type !== "cast-spell" && best.type !== "activate-ability") return best;
    const base = scored.get(best);
    if (base === undefined) return best;
    const sourceOf = (a: Action): string | undefined =>
      a.type === "cast-spell" ? state.objects[a.card]?.cardName : a.type === "activate-ability" ? state.objects[a.source]?.cardName : undefined;
    const targetsOf = (a: Action) => (a.type === "cast-spell" || a.type === "activate-ability" ? a.targets : undefined);
    /** The move with its targets and their shares left out: equal for two
     * fillings of one spell or ability. */
    const shape = (a: Action): string => JSON.stringify({ ...a, targets: undefined, division: undefined });
    const mine = shape(best);
    const premium = (a: Action): number => aimPremium(state, this.cards, w, this.playerId, sourceOf(a), targetsOf(a));
    let top = best;
    let topValue = base + premium(best);
    for (const [action, score] of scored) {
      if (action === best || action.type !== best.type || shape(action) !== mine) continue;
      const value = score + premium(action);
      if (value > topValue) [top, topValue] = [action, value];
    }
    return top;
  }

  /**
   * `actions` with the creature a cost taps named, where there is a choice of
   * it ("Tap another untapped creature you control"). Left out, the engine
   * takes the ones that came this turn and then the oldest, whatever they can
   * do: nothing said which blocker a station ability was paid with, and
   * nothing could be charged for it (`blocksGivenUp`).
   *
   * One answer, not one a creature: tried for each kind, a Spacecraft's
   * stations took the search's simulations from the turn's other plays
   * (`bot:judge --kind priority`, 2026-12-16). A station is paid as
   * {@link stationPick} says; any other cost with the creature least worth
   * having untapped: one that can't attack any more this turn, then the least
   * valuable. A crew's creatures, a spell's, and a cost of any number or of a
   * shared type keep the engine's pick.
   */
  private withTapChoices(state: GameState, legal: LegalAction, actions: readonly Action[]): Action[] {
    if (legal.kind !== "activate-ability") return [...actions];
    const offer = legal.tapCost;
    // A crew's or a saddle's creatures (`crewPick`).
    if (offer !== undefined && offer.totalPower !== undefined) {
      const crew = this.crewPick(state, offer);
      return crew === null ? [...actions] : actions.map((action) => (action.type === "activate-ability" ? { ...action, tap: crew } : action));
    }
    if (
      offer === undefined ||
      offer.totalPower !== undefined ||
      offer.anyNumber === true ||
      offer.creatureTypes !== undefined ||
      offer.copies !== undefined ||
      offer.count < 1 ||
      offer.choices.length <= offer.count
    ) {
      return [...actions];
    }
    const choices = this.tapChoices(state, offer.choices);
    const station = textOf(this.cards, state.objects[legal.source])?.activated[legal.abilityIndex]?.station === true;
    const picked = station
      ? [this.stationPick(state, legal.source, choices)]
      : [...choices].sort((a, b) => Number(b.spent) - Number(a.spent) || a.size - b.size).slice(0, offer.count);
    const tap = picked.flatMap((choice) => (choice === undefined ? [] : [choice.id]));
    if (tap.length !== offer.count) return [...actions];
    return actions.map((action) => (action.type === "activate-ability" ? { ...action, tap } : action));
  }

  /**
   * The creatures to crew or saddle with (rule 702.122a: any number, their
   * power adding up to the Vehicle's number): the set that gives up the
   * least. A tapped creature blocks nothing until we next untap, whoever's
   * turn it is, and on our own turn one that could still attack gives that up
   * as well; a creature is counted by its size. Unnamed, the engine takes the
   * ones that came this turn and then the oldest: in the attacker's first
   * main phase a seat crewed Avengers Quinjet with the Skullport Merchant and
   * the 3/3 token that had come the turn before, its two best blockers and 4
   * power for a crew of 3, with a 1/1 and a 2/3 beside them, and died by a
   * point (a random-deck hunt, 2026-12-19, pod `random:173`-`176` turn 38).
   * Every set is tried up to `CREW_CHOICES` creatures; past that, and for a
   * token stack, the engine's.
   */
  private crewPick(state: GameState, offer: TapCostOffer): ObjectId[] | null {
    const needed = offer.totalPower ?? 0;
    if (needed <= 0 || offer.copies !== undefined) return null;
    const ours = state.turnOrder[state.turn.activePlayerIndex] === this.playerId;
    const able = this.tapChoices(state, offer.choices)
      .map((choice) => ({ id: choice.id, power: offer.power?.[choice.id] ?? 0, cost: choice.size * (ours && !choice.spent ? 2 : 1) }))
      .filter((choice) => choice.power > 0);
    if (able.length === 0 || able.length > CREW_CHOICES) return null;
    let best: { readonly ids: ObjectId[]; readonly cost: number } | null = null;
    for (let mask = 1; mask < 1 << able.length; mask += 1) {
      let power = 0;
      let cost = 0;
      for (let i = 0; i < able.length; i += 1) {
        if ((mask & (1 << i)) === 0) continue;
        power += able[i].power;
        cost += able[i].cost;
      }
      if (power < needed || (best !== null && cost >= best.cost)) continue;
      best = { ids: able.filter((_, i) => (mask & (1 << i)) !== 0).map((choice) => choice.id), cost };
    }
    return best?.ids ?? null;
  }

  /** Each creature a cost could tap, as choosing between them reads it;
   * `spent` is one that can't attack this turn any more. */
  private tapChoices(state: GameState, ids: readonly ObjectId[]): TapChoice[] {
    const attacked = state.turnOrder[state.turn.activePlayerIndex] !== this.playerId || state.turn.step === "postcombat-main";
    return withComputedCache(() =>
      ids.map((id) => {
        const c = computeCharacteristics(state, this.cards, id);
        const spent =
          attacked ||
          state.objects[id]?.summoningSick === true ||
          c.restrictions.has("cant-attack") ||
          (c.keywords.has("defender") && !c.canAttackAsThoughNoDefender);
        return { id, power: Math.max(0, c.power), size: c.power + c.toughness, spent };
      }),
    );
  }

  /**
   * The creature to station `source` with: the one that turns its next station
   * symbol on by itself, wasting the least; else the most power of those that
   * aren't the best blocker, which stays home to the last (the one opponents
   * don't attack into: `blocksGivenUp`).
   */
  private stationPick(state: GameState, source: ObjectId, choices: readonly TapChoice[]): TapChoice | undefined {
    const able = choices.filter((choice) => choice.power > 0);
    const short = this.chargeShort(state, source);
    const lights = able.filter((choice) => choice.power >= short).sort((a, b) => a.power - b.power || Number(b.spent) - Number(a.spent));
    if (lights[0] !== undefined) return lights[0];
    const best = [...able].sort((a, b) => b.size - a.size)[0];
    return able
      .filter((choice) => choice !== best || able.length === 1)
      .sort((a, b) => Number(b.spent) - Number(a.spent) || b.power - a.power)[0];
  }

  /** How many charge counters `source`, a station card, is short of its next
   * station symbol; `Infinity` with every one on. */
  private chargeShort(state: GameState, source: ObjectId): number {
    const object = state.objects[source];
    const def = textOf(this.cards, object);
    if (object === undefined || def === undefined) return Infinity;
    const charge = object.counters.charge ?? 0;
    const next = thresholdsOf(def).find((n) => n > charge);
    return next === undefined ? Infinity : next - charge;
  }

  /**
   * Whether stationing with a creature that could still attack waits for the
   * second main phase: before our attack, with the next station symbol out of
   * reach of every creature we could tap this turn. The counters are as good
   * after combat, where the creatures that stayed home can make them; tapped
   * first, four 4/4s that had nobody to stop them made counters
   * (`bot:judge --kind priority`, 2026-12-16).
   */
  private holdsStationForCombat(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "activate-ability" || legal.tapCost === undefined) return false;
    if (state.turn.step !== "precombat-main" || state.turnOrder[state.turn.activePlayerIndex] !== this.playerId) return false;
    if (textOf(this.cards, state.objects[legal.source])?.activated[legal.abilityIndex]?.station !== true) return false;
    const choices = this.tapChoices(state, legal.tapCost.choices);
    const picked = choices.length === 1 ? choices[0] : this.stationPick(state, legal.source, choices);
    if (picked === undefined || picked.spent) return false;
    const copies = legal.tapCost.copies;
    const reach = choices.reduce((sum, choice) => sum + choice.power * (copies?.[choice.id] ?? 1), 0);
    return reach < this.chargeShort(state, legal.source);
  }

  private withSacrificeChoices(state: GameState, legal: LegalAction, actions: readonly Action[]): Action[] {
    if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") return [...actions];
    const choices = legal.sacrifice?.choices ?? [];
    if (choices.length < 2) return [...actions];
    if (!JSON.stringify(this.offerEffect(legal) ?? null).includes('"sacrificed"')) {
      // Paid with the cheapest, as v1 pays (`cheapestPermanents`: least
      // valuable first, a tapped land before an untapped one). A candidate
      // named the last eligible, which could be the commander: Viscera Seer's
      // scry 1 paid with Zurgo Stormrender while Twilight Drover and the Seer
      // itself sat beside it (capture AN5SU t13). Cheapest of all is one we
      // control but don't own, going back at the end of the turn anyway:
      // Act of Treason's Craw Wurm, not the Seer.
      const borrowed = choices.find((id) => (state.objects[id]?.owner ?? this.playerId) !== this.playerId);
      // Not the ability's own source or a permanent that watches the
      // sacrifice while something plain is there (`cheapestFodder`); and
      // where that isn't the cheapest of all, the cheapest is a second
      // candidate, for the search to tell apart.
      const source = legal.kind === "activate-ability" ? legal.source : undefined;
      const fodder = borrowed ?? this.cheapestFodder(state, choices, source);
      const cheapest = borrowed ?? this.cheapestPermanents(state, choices, 1)[0];
      return actions.flatMap((action) =>
        (action.type === "cast-spell" || action.type === "activate-ability") && action.sacrifice !== undefined
          ? fodder === cheapest
            ? [{ ...action, sacrifice: fodder }]
            : [{ ...action, sacrifice: fodder }, { ...action, sacrifice: cheapest }]
          : [action],
      );
    }
    const seen = new Set<string>();
    const distinct = withComputedCache(() =>
      choices.map((id) => {
        const c = computeCharacteristics(state, this.cards, id);
        return { id, key: `${state.objects[id]?.cardName}:${c.power}/${c.toughness}`, size: c.power + c.toughness };
      }),
    )
      .filter((choice) => (seen.has(choice.key) ? false : (seen.add(choice.key), true)))
      .sort((a, b) => b.size - a.size)
      .map((choice) => choice.id);
    const out: Action[] = [];
    for (const action of actions) {
      if (action.type !== "cast-spell" && action.type !== "activate-ability") {
        out.push(action);
        continue;
      }
      const picks =
        action.sacrifice === undefined ? distinct : [action.sacrifice, ...distinct.filter((id) => id !== action.sacrifice)];
      for (const sacrifice of picks.slice(0, MAX_SACRIFICE_CHOICES)) out.push({ ...action, sacrifice });
    }
    return out;
  }

  /** After passing with something on the stack, what that stack was — see
   * `holdPass`. */
  private rememberPass(view: ControllerView): void {
    const stack = view.state.zones.shared.stack;
    this.passedOn =
      stack.length > 0 && view.state.awaiting === null
        ? {
            turn: view.state.turn.number,
            stack: [...stack],
            top: triggerShape(view.state, stack[stack.length - 1]),
            side: ourSide(view.state, this.playerId),
          }
        : null;
  }

  /**
   * Pass again, without a search, when all that has happened since this bot
   * last passed is that the stack it passed on has been resolving: the stack
   * now is the bottom of that one, with nothing added. Passing was scored as
   * everyone passing until that stack resolved, so the answer is already
   * made — the same "resolve all" as a batch's own (`continueBatch`), for a
   * bot watching someone else's. Without it, nine stacked pumps meant nine
   * more searches for every seat at the table, several seconds each on a big
   * board. Anything new on the stack — a response, a trigger — or a decision
   * or a new turn is searched as usual.
   */
  private activateAgain(view: ControllerView): Action | null {
    const state = view.state;
    const last = this.activated;
    if (last === null || state.awaiting !== null) return null;
    if (state.turn.number !== last.turn || state.turn.step !== last.step) return null;
    const { source, abilityIndex } = last.action;
    const stack = state.zones.shared.stack;
    // Its last activation still waiting, or the stack it was chosen on still
    // resolving beneath (its bottom object still there): the window is the
    // one the search chose in, with the ability offered once more.
    const chain = last.stack.length > 0 && stack.length > 0 && stack[0] === last.stack[0];
    const waiting = chain || stack.some((id) => {
      const o = state.objects[id];
      return (
        o?.kind === "ability" &&
        o.abilityKind === "activated" &&
        o.sourceObjectId === source &&
        o.abilityIndex === abilityIndex &&
        o.controller === this.playerId
      );
    });
    if (!waiting) return null;
    const offered = view
      .legalActions()
      .some((l) => l.kind === "activate-ability" && l.source === source && l.abilityIndex === abilityIndex);
    return offered ? last.action : null;
  }

  /** Whether `action` activates an ability whose whole cost is {T} — nothing
   * paid, sacrificed or chosen — with no targets, modes or X. */
  private tapOnly(state: GameState, action: Extract<Action, { type: "activate-ability" }>): boolean {
    if ((action.targets ?? []).some((t) => t !== null && t !== undefined)) return false;
    if (action.modes !== undefined || action.sacrifice !== undefined || action.costOption !== undefined) return false;
    if (action.costCard !== undefined || action.tap !== undefined || action.xValue !== undefined) return false;
    if (action.waterbend !== undefined || action.phyrexianLife !== undefined || action.division !== undefined) return false;
    const source = state.objects[action.source];
    if (source === undefined || !this.cards.has(rulesTextName(source))) return false;
    const ability = this.cards.get(rulesTextName(source)).activated[action.abilityIndex];
    if (ability === undefined || (ability.targets ?? []).length > 0) return false;
    return Object.entries(ability.cost).every(([key, value]) =>
      key === "tap" ? value === true : key === "mana" ? value === null || value === undefined || value === "" : value === undefined,
    );
  }

  private holdPass(view: ControllerView): Action | null {
    const state = view.state;
    const stack = state.zones.shared.stack;
    // Just after a searched action: the stack it was chosen on plus the one
    // spell or ability it put there, ours. The action was scored as that and
    // then everyone passing until it resolved, so this window is already
    // decided — a cast used to cost a second full search here, before its
    // caster passed on its own spell.
    const acted = this.actedOn;
    if (
      acted !== null &&
      state.awaiting === null &&
      state.turn.number === acted.turn &&
      stack.length === acted.stack.length + 1 &&
      acted.stack.every((id, i) => stack[i] === id) &&
      state.objects[stack[stack.length - 1]]?.controller === this.playerId &&
      // Unless it's our own wipe taking a creature of ours: the cast was
      // scored with nothing done in answer to it, and something may save
      // the creature (Yahenni sacrificing into its indestructibility).
      !this.ownWipeOnStack(state)
    ) {
      return { type: "pass-priority", player: this.playerId };
    }
    const held = this.passedOn;
    if (held === null) return null;
    if (state.awaiting !== null || state.turn.number !== held.turn || stack.length === 0) return null;
    if (stack.length < held.stack.length && stack.every((id, i) => held.stack[i] === id)) {
      return { type: "pass-priority", player: this.playerId };
    }
    // **The same trigger again.** The stack we passed on, its top resolved
    // and the same triggered ability put there in its place (or, for a
    // token stack's trigger, the one object standing for each token's,
    // resolved once and still there for the next) — the same
    // source's same ability, controlled by the same player, with the same
    // targets — and nothing of ours changed meanwhile: not our life, hand,
    // mana or permanents. The answer was pass, and nothing it was weighed on
    // that is ours to act with has moved. Without it, Krenko's goblins
    // entering one at a time under Mana Echoes had a seat holding two
    // instants search each of a thousand triggers, three seconds apiece on
    // that board (seed 100, 2026-11-28). The rest of the board may have
    // grown; a seat that had nothing to answer the first of a run with has
    // the same nothing for the next.
    if (
      held.top !== null &&
      stack.length === held.stack.length &&
      stack.every((id, i) => i === stack.length - 1 || held.stack[i] === id) &&
      triggerShape(state, stack[stack.length - 1]) === held.top &&
      ourSide(state, this.playerId) === held.side
    ) {
      return { type: "pass-priority", player: this.playerId };
    }
    return null;
  }

  /**
   * The rest of a batch the search chose (see `act`), without searching
   * again: the next activation, and once they're all on the stack, a pass at
   * every window while they resolve — "resolve all" — since the candidate
   * that won was scored as exactly that, the batch activated and then
   * passed through. Searching those windows again cost a full search each
   * on a big board: nine pumps resolving one at a time were nine more.
   *
   * `null`, dropping the batch, once anything but the batch has happened
   * since: another object on the stack (an opponent's response, a trigger),
   * a decision, a new turn, the ability no longer on offer, or the batch
   * resolved.
   */
  private continueBatch(view: ControllerView): Action | null {
    const batch = this.batch;
    this.batch = null;
    if (batch === null || batch.action.type !== "activate-ability") return null;
    const state = view.state;
    if (state.awaiting !== null || state.turn.number !== batch.turn) return null;
    const action = batch.action;
    const stack = state.zones.shared.stack;
    if (batch.remaining <= 0) {
      // Resolving: pass while everything above where the batch began is
      // still one of its own activations.
      const above = stack.slice(batch.base);
      const onlyOurs =
        above.length > 0 &&
        above.every((id) => {
          const object = state.objects[id];
          return (
            object?.kind === "ability" &&
            object.abilityKind === "activated" &&
            object.controller === this.playerId &&
            object.sourceObjectId === action.source &&
            object.abilityIndex === action.abilityIndex
          );
        });
      if (!onlyOurs || stack.length > batch.stack) return null;
      this.batch = { ...batch, stack: stack.length };
      return { type: "pass-priority", player: this.playerId };
    }
    if (stack.length !== batch.stack) return null;
    const following = this.nextInBatch(state, view.legalActions(), action, batch.spread);
    if (following === null) return null;
    this.batch = {
      ...batch,
      action: following,
      remaining: batch.remaining - 1,
      stack: batch.stack + 1,
    };
    return following;
  }

  /**
   * The next activation of a batch. Unspread, `previous` again while its
   * targets are still legal. Spread, the same ability aimed at the best
   * target that none of the batch's activations already on the stack has
   * taken (the ranking the search uses) — Scavenging Ooze eating one
   * graveyard card after another, each its own full search before; a target
   * stays legal until the activation aimed at it resolves, so repeating the
   * action would only fizzle. `null` once the ability isn't offered, nothing
   * is left to aim at, or the best of it is on the wrong side of the table
   * (the Ooze with only our own graveyard left).
   */
  /**
   * Whether the damage this ability's activations already on the stack deal
   * to `previous`'s one creature target is lethal to it (rule 120.6,
   * `lethalDamageLeft`; any of it from a deathtouch source, 702.2c): each
   * one's share by its `division`, or the ability's printed damage.
   */
  private lethalAlreadyStacked(state: GameState, previous: Extract<Action, { type: "activate-ability" }>): boolean {
    const refs = (previous.targets ?? []).filter((t) => t !== null && t !== undefined);
    if (refs.length !== 1 || refs[0].kind !== "object") return false;
    const target = refs[0].object;
    const creature = state.objects[target];
    if (creature === undefined || creature.zone !== "battlefield") return false;
    const chars = computeCharacteristics(state, this.cards, target);
    if (!chars.types.includes("creature")) return false;
    const source = state.objects[previous.source];
    if (source === undefined || !this.cards.has(rulesTextName(source))) return false;
    const ability = this.cards.get(rulesTextName(source)).activated[previous.abilityIndex];
    if (ability === undefined) return false;
    const effect = ability.effect as { kind?: string; amount?: unknown } | null;
    const printed =
      effect?.kind === "damage" && typeof effect.amount === "number"
        ? effect.amount
        : effect?.kind === "damage-divided" && typeof ability.divided?.total === "number"
          ? ability.divided.total
          : null;
    if (printed === null) return false;
    let pending = 0;
    for (const id of state.zones.shared.stack) {
      const object = state.objects[id];
      if (object?.kind !== "ability" || object.sourceObjectId !== previous.source || object.abilityIndex !== previous.abilityIndex) continue;
      const slot = (object.targets ?? []).findIndex((t) => t?.kind === "object" && t.object === target);
      if (slot < 0) continue;
      pending += object.division?.[slot] ?? printed;
    }
    if (pending === 0) return false;
    const deathtouch = computeCharacteristics(state, this.cards, previous.source).keywords.has("deathtouch");
    return deathtouch || pending >= lethalDamageLeft(chars, creature.damageMarked ?? 0);
  }

  private nextInBatch(
    state: GameState,
    legal: readonly LegalAction[],
    previous: Action,
    spread: boolean,
  ): Action | null {
    if (previous.type !== "activate-ability") return null;
    if (state.awaiting !== null || state.priority.holder !== this.playerId) return null;
    const offer = legal.find(
      (l): l is Extract<LegalAction, { kind: "activate-ability" }> =>
        l.kind === "activate-ability" &&
        l.source === previous.source &&
        l.abilityIndex === previous.abilityIndex,
    );
    if (offer === undefined) return null;
    // Never the activation that pays our last life (`lifeCostWouldKill`): a
    // batch of Necropotence stops while we're still alive.
    if (this.lifeCostWouldKill(state, offer)) return null;
    const targeted = (previous.targets ?? []).some((t) => t !== null);
    if (!spread || !targeted) {
      const stillLegal = (previous.targets ?? []).every(
        (target, i) =>
          target === null ||
          (offer.targetOptions[i] ?? []).some(
            (option) => JSON.stringify(option) === JSON.stringify(target),
          ),
      );
      // A target stays legal until the first activation aimed at it
      // resolves, so "while legal" stacked every activation the mana paid
      // for: five Skarrgan Hellkite pings at a 5/7 Dragonlord Dromoka, the
      // first fizzling under the four that killed it (bot:flags, 2026-11-26).
      // Not once the damage already on the stack at it is lethal.
      if (stillLegal && this.lethalAlreadyStacked(state, previous)) return null;
      return stillLegal ? previous : null;
    }
    // What this ability's activations on the stack are already aimed at.
    const taken = new Set<string>();
    for (const id of state.zones.shared.stack) {
      const object = state.objects[id];
      if (
        object?.kind !== "ability" ||
        object.sourceObjectId !== previous.source ||
        object.abilityIndex !== previous.abilityIndex
      ) {
        continue;
      }
      for (const target of object.targets ?? []) {
        if (target !== undefined) taken.add(JSON.stringify(target));
      }
    }
    const fresh = {
      ...offer,
      targetOptions: offer.targetOptions.map((options) =>
        options.filter((option) => !taken.has(JSON.stringify(option))),
      ),
    };
    if (fresh.targetOptions.some((options, i) => options.length === 0 && offer.targetOptions[i].length > 0)) {
      return null;
    }
    const polarities = offerPolarities(this.cards, offer, polarityBias(state, this.playerId));
    const aimed = withComputedCache(() => aimOffer(state, this.cards, this.playerId, fresh));
    const [following] = candidateActions(aimed, this.playerId, relevantXsOn(state, this.cards, this.playerId));
    if (following === undefined || following.type !== "activate-ability") return null;
    const wrongSide = (following.targets ?? []).some((target, i) => {
      const polarity = polarities?.[i];
      if (target === null || (polarity !== "harm" && polarity !== "help")) return false;
      if (specSide(offer.targetSpecs[i]) !== "any") return false;
      if (polarity === "help" && lentOutRef(state, this.cards, target, this.playerId)) return false;
      return sideOf(state, target, this.playerId) !== (polarity === "harm" ? "opponent" : "own");
    });
    return wrongSide ? null : following;
  }

  /** A fresh budget for one search, on the clock of the decision it serves
   * (`onClock`), with `baselines` simulations started whatever they cost. */
  private budget(left: number = this.maxSimulations, baselines = 2): SearchBudget {
    return newBudget(
      left,
      this.timeBudgetMs === Infinity ? Infinity : (this.askedAt ?? this.now()) + this.allowed,
      baselines,
      this.now,
    );
  }

  /**
   * Answer a pending decision: every candidate answer played out like a
   * priority move, v1's (`inherited`) the one to beat.
   */
  private decide(view: ControllerView, inherited: Action): Action {
    // Tainted Pact's offer where a card wins the turn (`dig-win.ts`): the
    // card taken, or every other turned down until it comes.
    // Another card for its mana value in life (Ad Nauseam): where to stop is
    // v1's rule (`paysForAnother`). Searched, each card read as worth its
    // life up to a hand of thirty, most of them discarded a turn later. So is
    // one more exiled toward Dance with Calamity's thirteen (`pressesOn`).
    const repeat = view.state.awaiting;
    if (repeat?.kind === "choose-modes" && (asksToBuyAnother(repeat) || pressesOn(view.state, this.cards, this.playerId) !== null)) {
      this.lastDecision = audit("decision", null, "cards for life");
      return inherited;
    }
    const dug = offeredByDig(view.state, this.cards, this.playerId);
    if (dug !== null) {
      const dig = `${view.state.turn.number}:${dug.source}`;
      const sought = this.digSeeks?.dig === dig ? this.digSeeks.sought : undefined;
      const forTheWin = winningOffer(view.state, this.cards, this.playerId, dug, sought);
      this.digSeeks = { dig, sought: forTheWin.sought };
      if (forTheWin.answer !== null) {
        this.lastDecision = audit("decision", null, "dig for the win");
        return { type: "choose-modes", player: this.playerId, modes: forTheWin.answer === "take" ? [0] : [] };
      }
      // No win in it: the dig's own rule (`dig.ts`'s `takesOffered`, v1's
      // answer), unsearched. It was the answer all along, by a tie: while
      // simulations dropped the event log neither line did anything (the
      // card taken "this way" wasn't found, and the dig turned down stopped),
      // so v1's stood. With the lines played right (`withoutLog`) the search
      // took a Lightning Bolt in hand over digging on to a Shivan Dragon: a
      // card in hand now against one the rollout has yet to be offered.
      this.lastDecision = audit("decision", null, "the dig's rule");
      return inherited;
    }
    // "You may add mana", for nothing and with nothing on declining (Mana
    // Echoes): taken, unsearched. Unspent mana empties at the step's end and
    // costs nothing (rule 106.4; there is no mana burn), so no answer can be
    // worse for having it. Searched, each one played out the rest of the
    // stack: Krenko's fifty goblins entering under Mana Echoes asked it 169
    // times, three seconds each — eight minutes of a bench turn (seed 100,
    // 2026-11-28).
    if (freeManaOffered(view.state, this.playerId)) {
      this.lastDecision = audit("decision", null, "free mana");
      return { type: "choose-modes", player: this.playerId, modes: [0] };
    }
    // An exploit whose payoff finds any card (Sidisi, Undead Vizier), with a
    // token or a one-drop to give: taken, unsearched. The card found is a card
    // in hand to the evaluation, worth at most `QUALITY_MAX` of an average
    // one, so a 1/1 kept outscored a tutor to a Grave Titan castable next
    // turn (a probe, 2026-12-11). Two cards for a spare body likewise: with a
    // token to give, Fell Stinger's were taken by a hair and Vulturous Aven's,
    // the same two, turned down by one (2026-12-21).
    if (this.exploitsForCards(view.state)) {
      this.lastDecision = audit("decision", null, "exploit for cards");
      return { type: "choose-modes", player: this.playerId, modes: [0] };
    }
    // A card exiled for its source to use later (hideaway, Isochron Scepter)
    // is v1's call too (`exiled-for-later.ts`): nothing here counts what it
    // will be, so every pick scores the same, and from our hand it is a card
    // lost: the Scepter was cast and nothing put under it.
    if (exilesForLater(view.state, this.cards) !== null) {
      this.lastDecision = audit("decision", null, "v1's answer");
      return inherited;
    }
    // Life paid as a permanent of ours enters is v1's call (`lifeToSpend`):
    // Phyrexian Processor's tokens are made on later turns, past every
    // rollout, so each payment read as life for nothing and it was paid 0
    // (`bot:probe -- numbers`).
    // So is a number kept as one enters (`numberToKeep`): a rollout's few
    // spells and attacks are too few to tell Sanctum Prelate's numbers apart.
    if (
      view.state.awaiting?.kind === "choose-number" &&
      (view.state.awaiting.payLifeAsEntering === true || view.state.awaiting.numberAsEntering === true)
    ) {
      this.lastDecision = audit("decision", null, "v1's answer");
      return inherited;
    }
    // So is the basic land type a land of ours is (Multiversal Passage, Thran
    // Portal), for the reason a shock land's life below is: as the type our
    // hand wants it is worth 2 life to have untapped, for a spell the rollout
    // never casts, so every other type read as 2 life better.
    if (view.state.awaiting?.kind === "choose-creature-type" && namesBasicLandType(view.state.awaiting.options)) {
      this.lastDecision = audit("decision", null, "v1's answer");
      return inherited;
    }
    // A shock land's 2 life is v1's call (`payLifeForUntapped`): it pays only
    // for a spell the untapped land casts this turn, and the rollouts pass our
    // own seat for the rest of the turn, so they never see that spell and
    // price paying as 2 life for nothing — as with a land drop. Except where
    // the turn can be planned from each answer (`byTheTurnItLeaves`), which
    // does see the spell — unless only mana left to the player finishes it
    // (Gemstone Mine's counters, `paidForByHand`): the plan's moves are the
    // payer's casts, so that spell is in neither plan and paying read as 2
    // life for nothing again.
    const byTurn = this.byTheTurnItLeaves(view);
    if (
      view.state.awaiting?.kind === "pay-life-for-untapped" &&
      (byTurn === undefined || this.paidForByHand === view.state)
    ) {
      this.lastDecision = audit("decision", null, "v1's answer");
      return inherited;
    }
    // Declining an optional mana payment to keep a spell castable this turn
    // (`payingCostsASpell` — Smothering Tithe's {2} at the draw step) is
    // v1's too, for the same reason: the rollouts never cast that spell, so
    // paying looks free and the search took it every time. But v1 declines
    // whenever a spell is lost, whatever declining costs, and what declining
    // costs the rollouts do see: so the search still runs, and v1's answer
    // stands unless paying beats it by `KEPT_PER_MANA` for each mana of the
    // spells it was declined for. Kept outright, it let a 4/4 go to its echo
    // so as to cast a Grizzly Bears.
    //
    // Where the turn's plan can be made from each answer (`byTheTurnItLeaves`:
    // our own turn, an optional payment, before combat), the plan is the
    // price and no margin is needed: the spell declining keeps is in the
    // plan made without the payment, and missing from the one made with it.
    const keptBy =
      byTurn === undefined && view.state.awaiting?.kind === "choose-modes"
        ? KEPT_PER_MANA * this.manaDeclinedFor(view.state)
        : 0;
    this.lastKept = keptBy > 0 ? { action: inherited, by: keptBy } : null;
    this.lastOpenAnswers = [];
    if (view.state.awaiting?.kind === "commander-replacement" && this.horizon === "next-turn") {
      return this.commanderToGraveyard(view, inherited);
    }
    // A rollout already didn't fit this turn (`noteCost`): v1's answer, which
    // is what the search would come back with after spending its budget.
    if (this.tooSlow === view.state.turn.number && this.timeBudgetMs !== Infinity) {
      // A free cast that loses us the game or never ends is turned down where
      // it may be (`castEndsBadly`).
      if (inherited.type === "cast-now" && inherited.cast !== null && this.castEndsBadly(view.state, inherited)) {
        const offer = view.legalActions().find((l) => l.kind === "cast-now");
        if (offer?.kind === "cast-now" && offer.mustCast !== true) {
          this.lastDecision = audit("decision", null, "v1's answer");
          return { type: "cast-now", player: this.playerId, cast: null };
        }
      }
      this.lastDecision ??= audit("decision", null, "v1's answer");
      return inherited;
    }
    const found = this.cardToFind(view) ?? this.landToFind(view, inherited);
    if (found !== null) return found;
    // A payment turned down already this turn, asked again with the same hand
    // and the same mana (`paymentAsked`): declining changed neither.
    const payment = this.paymentAsked(view.state);
    if (payment !== null && payment === this.declinedPayment) {
      this.lastDecision = audit("decision", null, "asked again");
      return { type: "choose-modes", player: this.playerId, modes: [] };
    }
    // One baseline: v1's answer, which every other is compared with.
    // A free "up to N" card choice gets `GAIN_STEPS` more, to try the best
    // single card with others (`bestDecision`).
    const choice = view.legalActions().find((l) => l.kind !== "pass-priority");
    const gainSteps = !freeGain(choice, this.playerId)
      ? 0
      : setsToEnter(view, this.cards, choice, this.playerId) !== null
        ? SET_PLAYOUTS
        : GAIN_STEPS;
    const rollouts = Math.max(DECISION_ROLLOUTS, optionsOfOne(view.state, choice));
    const budget = this.budget(Math.min(rollouts, this.maxSimulations) + gainSteps, 1);
    // A free "you may cast" is judged by what the spell does as the stack
    // resolves, not through the other players' turns: the cast costs nothing
    // to weigh against later, and one playout of each answer through those
    // turns differed by more than the spell did. Narset declined a suspended
    // Ancestral Vision's three cards because Bob's playout after the cast
    // happened to end a creature up (kept game YHMMB, 2026-11-28,
    // `docs/bot-misplays.md`). What the search was added for still shows by
    // then: a Deflecting Swat aimed at its own discover, a cascaded wipe of
    // our own board.
    const asked = view.state.awaiting;
    const horizon: Horizon = asked?.kind === "cast-now" && asked.ask.free ? "stack" : this.horizon;
    let finishers: ReturnType<EvalBotController["finishers"]> = [];
    const scores = new Map<string, number>();
    const search = (): Action =>
      bestDecision(
        view,
        inherited,
        this.cards,
        this.weights,
        horizon,
        this.rollout,
        budget,
        // Riot's answer is played out as the answer to every riot asked
        // after it in the playout (`DecisionRolloutController.riotWord`).
        (action) => this.selfInRollouts(riotWordOf(view.state, action)),
        this.trace,
        keptBy,
        byTurn !== undefined ? (action) => byTurn(action, budget) : (this.byTheirBlocks(view, budget) ?? this.byHalfSpent(view)),
        this.lastOpenAnswers,
        () => this.castNowCandidates(view),
        (action, score) => {
          if (score !== null) scores.set(JSON.stringify(action), score);
          this.onScore?.(action, score);
        },
        () => (finishers = this.finishers(view.state, inherited, budget)),
      );
    // Which card to discard: every answer keeps as many, so the hand is read
    // for which are worth keeping (`withHandReadForKeeps`) — an engine above
    // a fifth land, where the evaluation at large has them the other way. And
    // which to leave on top, for the same: a card for a card.
    const keeping = view.state.awaiting?.kind === "discard" || view.state.awaiting?.kind === "scry";
    const answer = this.sparesHeldMana(view.state, keeping ? withHandReadForKeeps(search) : search(), scores);
    // The answer that begins a kill, taken for the kill: the turn is spent on it.
    const begun = finishers.find(({ action }) => action === answer);
    if (begun !== undefined) this.finishing = { turn: view.state.turn.number, victim: begun.victim };
    if (payment !== null) this.declinedPayment = answer.type === "choose-modes" && answer.modes.length === 0 ? payment : null;
    // A combat declaration reaches here too, already searched — and recorded —
    // by its own method on the way through `super.act`; `bestDecision` has no
    // candidates for it, so that record is the one worth keeping.
    this.lastDecision ??= audit("decision", budget);
    this.noteCost(view.state, budget);
    return answer;
  }

  /**
   * `answer`, or no to a "you may pay" that gains less than what it takes the
   * mana of is worth: the play held for after combat (`heldPlay`) or for its
   * moment (`instantHeld`). A play that spends that mana is refused
   * (`spendsHeldMana`, `spendsInstantMana`), and a trigger's question was not:
   * The Thing attacked, and {R}{G}{W}{U} went on its counters, four points,
   * out of the five lands Raise the Palisade was held for, sixty
   * (`bot:own-scores` game 3162, 2026-12-30). `scores` are this question's
   * answers'.
   */
  private sparesHeldMana(state: GameState, answer: Action, scores: ReadonlyMap<string, number>): Action {
    if (state.awaiting?.kind !== "choose-modes" || answer.type !== "choose-modes" || answer.modes.length === 0) return answer;
    const no: Action = { type: "choose-modes", player: this.playerId, modes: [] };
    const declined = scores.get(JSON.stringify(no));
    if (declined === undefined) return answer;
    const gain = (scores.get(JSON.stringify(answer)) ?? declined) - declined;
    const dearer = [this.heldPlay, this.instantHeld].flatMap((held) =>
      held !== null && held.turn === state.turn.number && held.worth > gain ? [held] : [],
    );
    if (dearer.length === 0) return answer;
    const [kept, paid] = [no, answer].map((action) => simulateAction(state, this.cards, action, "stack", "passive"));
    if (kept === null || kept === undefined || paid === null || paid === undefined) return answer;
    const onOffer = (board: GameState, held: (typeof dearer)[number]): number => playsOnOffer(board, this.cards, this.playerId, held);
    return dearer.some((held) => onOffer(paid, held) < onOffer(kept, held)) ? no : answer;
  }

  /** The opponents the rest of a turn was already found not to kill, each with
   * how much we had to do it with (`finishers`): our permanents and our hand,
   * less their permanents, a blocker gone being as good as an attacker more.
   * Asked again only with more: a turn of sacrifices under Mayhem Devil has a
   * hundred triggers to aim, and less to do it with at each. */
  private unfinished = new Map<PlayerId, { readonly turn: number; readonly means: number }>();
  /** The opponent this turn is being spent on killing (`finishers`,
   * `castToFinish`). */
  private finishing: { readonly turn: number; readonly victim: PlayerId } | null = null;
  /** The boards a player was already found not to be finished on with what we
   * hold (`castToFinish`). */
  private notFinished = new Map<PlayerId, string>();

  /** Whether we have a main phase's priority with nothing on the stack. */
  private atOurMainPhase(state: GameState): boolean {
    return (
      state.awaiting === null &&
      state.zones.shared.stack.length === 0 &&
      activePlayerOf(state) === this.playerId &&
      state.priority.holder === this.playerId &&
      (state.turn.step === "precombat-main" || state.turn.step === "postcombat-main")
    );
  }

  /**
   * The answer to a question on the way to a kill this turn has begun
   * (`finishers`, `castToFinish`): a trigger's target, the attack, what to put
   * in. Played out from the board as it now stands, against the blocks the
   * player would make, and given while it still ends with them dead; the
   * search answers otherwise. What we cast on the way is the search's, but for
   * the cards the kill is made of (`handToFinishWith`).
   */
  private finishOn(view: ControllerView): Action | null {
    const { state } = view;
    const me = this.playerId;
    const begun = this.finishing;
    if (begun === null) return null;
    if (begun.turn !== state.turn.number || state.players[begun.victim]?.hasLost !== false) {
      this.finishing = null;
      return null;
    }
    const hand = handToFinishWith(state, this.cards, me);
    if (state.awaiting === null && (hand.size === 0 || !this.atOurMainPhase(state))) return null;
    const defends = this.realBlocks;
    return this.onClock(state, () => {
      const line = finish(state, this.cards, me, begun.victim, { defends, hand });
      const answer = line?.answer ?? null;
      if (line === null || answer === null || answer.player !== me) return null;
      if (state.awaiting === null) {
        // Dead without another card cast: the mana is the search's to spend.
        if (line.casts.length === 0) return null;
        // Kept through the attack that goes first.
        const [action, ...then] = line.casts;
        if (answer.type === "pass-priority") this.heldPlay = { turn: state.turn.number, action: action!, then, worth: Infinity };
        return answer;
      }
      if (view.legalActionsAfter !== undefined && view.legalActionsAfter(answer) === null) return null;
      if (answer.type !== "declare-attackers") return answer;
      // The attack is where one kill can be two: the search's own is asked as
      // well, and stands if the turn ends better for it.
      const searched: Action = { type: "declare-attackers", player: me, attackers: this.declareAttackers(view) };
      const usual = usualEnd(state, this.cards, me, { first: searched, defends });
      const value = (end: GameState): number => evaluateState(end, this.cards, me, this.weights);
      return usual !== null && value(usual) >= value(line.after) ? searched : answer;
    });
  }

  /**
   * An opponent this turn can be spent on killing with cards we hold, a
   * trigger of ours aimed at them for each (`handToFinishWith`), where that is
   * better than passing, `best`: the first move of it, a card cast, or a pass
   * where the attack goes first and the cards after it. Several, the best.
   *
   * No other look-ahead sees it: a rollout casts one card and its triggers go
   * at creatures, and a planned line's do too. Two artifacts under Thor were
   * the last five life of a player whom Blasphemous Act was cast to kill,
   * five creatures of ours with him (CHU9L-1 turn 32, 2026-12-28). Weighed as
   * a spell aimed at that player is (`outcomeAimed`), as the wipe was.
   */
  private castToFinish(
    view: ControllerView,
    best: number,
    budget: SearchBudget,
  ): { readonly action: Action; readonly casts: readonly Action[]; readonly victim: PlayerId; readonly score: number } | null {
    const { state } = view;
    const me = this.playerId;
    if (this.horizon !== "turn" || !this.atOurMainPhase(state)) return null;
    const hand = handToFinishWith(state, this.cards, me);
    if (hand.size === 0) return null;
    const passed = this.passOutcome?.players;
    let found: { readonly action: Action; readonly casts: readonly Action[]; readonly victim: PlayerId; readonly score: number } | null = null;
    for (const victim of state.turnOrder) {
      if (victim === me || state.players[victim].hasLost || outOfTime(budget)) continue;
      // Dead already with nothing more cast.
      if (passed !== undefined && !passed.includes(victim)) continue;
      const board = `${state.turn.number}|${state.turn.step}|${state.players[victim].life}|${[...hand].join()}|${manaPayableNow(state, this.cards, me)}`;
      if (this.notFinished.get(victim) === board) continue;
      const line = timed(budget, () => finish(state, this.cards, me, victim, { hand }));
      if (line === null || line.casts.length === 0) {
        if (!rolloutAborted()) this.notFinished.set(victim, board);
        continue;
      }
      // Held to the blocks they would make, and to another deal of our library.
      const dealt = withHiddenCards(state, this.cards, me, { memory: this.memory, ownLibraryDeal: 1 });
      const again = timed(budget, () => finish(dealt, this.cards, me, victim, { hand, defends: this.realBlocks }));
      if (again === null || again.answer === null || again.casts.length === 0) continue;
      if (this.tapGuard !== null && !this.passEndsOpen && !again.after.result.over && this.leavesOpen(again.after, this.tapGuard)) continue;
      const swing = this.swingBack(again.after, budget);
      if (swing === null) continue;
      const score = scoreOutcome(this.outcomeAimed(again.after, [victim], this.passOutcome), this.weights) + swing - this.answerPrice(again.after, budget);
      if (score > Math.max(best, found?.score ?? -Infinity) + TIE) found = { action: again.answer, casts: again.casts, victim, score };
    }
    return found;
  }

  /** The blocks an opponent would make, where a kill turns on them. */
  private readonly realBlocks = (player: PlayerId): PlayerController => new RealBlocksController(player, this.cards, this.weights);

  /**
   * On our own turn, with a trigger of ours to aim that could deal a player
   * damage: the opponents who are dead by the end of the turn if it, every
   * such trigger after it and the attack all go at them
   * (`bot/finishing.ts`), each with this trigger at them for an answer. One
   * at a time a trigger is worth more at a creature it kills, and so was
   * every one of six that between them were 38 damage at a player on 29.
   */
  private finishers(
    state: GameState,
    usual: Action,
    budget: SearchBudget,
  ): { readonly action: Action; readonly after: GameState; readonly victim: PlayerId }[] {
    const me = this.playerId;
    const asked = state.awaiting;
    if (asked?.kind !== "choose-targets" || asked.player !== me || usual.type !== "choose-targets" || this.horizon !== "turn") return [];
    if (asked.current !== undefined || asked.divide !== undefined || activePlayerOf(state) !== me) return [];
    const turn = state.turn.number;
    const permanentsOf = (player: PlayerId): number =>
      permanentCount(state, state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === player));
    const ours = permanentsOf(me) + state.zones.perPlayer[me].hand.length;
    const hand = handToFinishWith(state, this.cards, me);
    let anyway: GameState | null | undefined;
    return state.turnOrder.flatMap((victim) => {
      if (victim === me || state.players[victim].hasLost || outOfTime(budget)) return [];
      const means = ours - permanentsOf(victim);
      const before = this.unfinished.get(victim);
      if (before !== undefined && before.turn === turn && before.means >= means) return [];
      const targets = aimedAtPlayer(state, this.cards, usual.targets, asked.options, victim);
      if (targets === null) return [];
      const action: Action = { ...usual, targets };
      // Found against v1's blocks, then held to the ones they would make and
      // to another deal of our library: a kill the draws of one deal make (The
      // Ur-Dragon's three cards and one of them put in) isn't there to begin.
      // Nor is one who dies whatever this trigger does anybody to spend it on.
      const found = timed(budget, () => finish(state, this.cards, me, victim, { first: action, hand }));
      if (found !== null && !outOfTime(budget)) {
        if (anyway === undefined) anyway = timed(budget, () => usualEnd(state, this.cards, me, { first: usual }));
        if (anyway?.players[victim]?.hasLost === true) return [];
        const dealt = withHiddenCards(state, this.cards, me, { memory: this.memory, ownLibraryDeal: 1 });
        // Nor where the rest of it is enough without this one: Thor's three
        // for Herald's Horn went at a player the attack was the end of anyway
        // (CHU9L-1 turn 32).
        const elsewhere = !usual.targets.some((t) => t?.kind === "player" && t.player === victim);
        if (elsewhere && timed(budget, () => finish(dealt, this.cards, me, victim, { first: usual, defends: this.realBlocks, hand })) !== null) return [];
        const again = timed(budget, () => finish(dealt, this.cards, me, victim, { first: action, defends: this.realBlocks, hand }));
        if (again !== null) return [{ action, after: again.after, victim }];
      }
      if (!rolloutAborted()) this.unfinished.set(victim, { turn, means });
      return [];
    });
  }

  /**
   * A land put onto our battlefield in our own main phase that casts a spell
   * this turn (`landsThatCast`): v1's pick, which is the best of those, stands
   * unsearched. The rollouts pass our seat, so to them the spell is never cast
   * and the land with the most colours, tapped, always comes out ahead. A land
   * alone: with X at 51, Finale of Devastation's +51/+51 on six creatures and
   * Craterhoof Behemoth in the library, a creature that taps for mana was
   * "the land that casts" (C25MJ-1 turn 26).
   */
  private landToFind(view: ControllerView, inherited: Action): Action | null {
    const state = view.state;
    const asked = state.awaiting;
    const me = this.playerId;
    if (asked?.kind !== "choose-from-zone" || asked.player !== me || inherited.type !== "choose-from-zone") return null;
    if (asked.destination !== "battlefield" || asked.enterTapped === true || asked.max !== 1 || inherited.chosen.length !== 1) return null;
    if (activePlayerOf(state) !== me || (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main")) return null;
    const found = state.objects[inherited.chosen[0]!]?.cardName;
    if (found === undefined || !this.cards.has(found) || !this.cards.get(found).types.includes("land")) return null;
    if (landsThatCast(state, this.cards, me, asked.eligible)?.has(inherited.chosen[0]!) !== true) return null;
    this.lastDecision = audit("decision", null, "land that casts");
    return inherited;
  }

  /**
   * A search of our library that puts cards into our hand or on top of the
   * library, answered by playing out each card it offers (`rankFinds`).
   * `null` for any other decision, one where the cards are all lands (which
   * land is `land-colors.ts`'s), or a look the engine wouldn't play out: the
   * decision's own search answers those.
   */
  private cardToFind(view: ControllerView): Action | null {
    const state = view.state;
    const asked = state.awaiting;
    const me = this.playerId;
    if (asked?.kind !== "choose-from-zone" || asked.player !== me || this.horizon !== "turn") return null;
    if (asked.destination !== "hand" && asked.destination !== "library-top") return null;
    if (asked.forPlayer !== undefined || asked.searchExileChoice !== undefined || asked.together !== undefined) return null;
    if (asked.max < 1 || asked.eligible.length < 2) return null;
    const object = (id: ObjectId) => state.objects[id];
    if (!asked.eligible.every((id) => object(id)?.zone === "library" && object(id)?.owner === me)) return null;
    const isLand = (id: ObjectId): boolean => {
      const name = object(id)?.cardName;
      return name !== undefined && this.cards.has(name) && this.cards.get(name).types.includes("land");
    };
    if (asked.eligible.every(isLand)) return null;
    const budget = this.budget(this.maxSimulations, 1);
    // The rest of the resolution, with nothing found: the board the card
    // would be played on.
    const first = asked.eligible[0]!;
    const resolved = timed(budget, () =>
      simulateAction(state, this.cards, { type: "choose-from-zone", player: me, chosen: [first] }, "stack", "combat"),
    );
    if (resolved === null) return null;
    const zones = resolved.zones.perPlayer[me];
    const without: GameState = {
      ...resolved,
      zones: {
        ...resolved.zones,
        perPlayer: { ...resolved.zones.perPlayer, [me]: { ...zones, hand: zones.hand.filter((id) => id !== first) } },
      },
    };
    const ranked = rankFinds(without, this.cards, me, asked.eligible, {
      value: (after) => evaluateState(after, this.cards, me, this.weights),
      aim: (board, offer) => aimOffer(board, this.cards, me, offer),
      dead: (board) => this.crackbackLethal(board, false, undefined, undefined, false),
      spent: () => outOfTime(budget),
      timed: (simulate) => timed(budget, simulate),
    });
    this.lastDecision = audit("decision", budget, "card to find");
    if (ranked === null || ranked.length === 0 || ranked[0]!.worth <= 0) return null;
    const chosen = ranked.slice(0, asked.max).map((r) => r.id);
    return { type: "choose-from-zone", player: me, chosen };
  }

  /**
   * **Mana priced by the turn it leaves** (`docs/plans/bot-next-steps.md`,
   * step 2). For a choice of modes asked in our own turn, before or in a
   * main phase — an optional payment (Mana Vault's {4} in the upkeep, an
   * echo, "you may pay {2}" as a spell of ours resolves), and since
   * 2026-11-25 any other (Fatespinner's step or phase to skip) — a measure of
   * each answer: the answer resolved, then the best turn the planner finds
   * from the board it leaves (`restOfTurnValue`), or the turn played out
   * where the answer leaves it no main phase. `undefined` where it doesn't
   * apply, and for an answer it can't follow (the rollout scores that one).
   *
   * A rollout passes our own seat, so mana an answer spends is never missed:
   * paying always looked free. v1's look ahead was the stand-in (it declines
   * when a castable spell is lost), with a margin per mana on the search
   * (`KEPT_PER_MANA`). But v1 uses less mana than v2 does, and the margin is
   * a guess at what the spell is worth; the planner is the bot's own account
   * of what it does with the mana.
   */
  /**
   * A "you may cast"'s answers to play out (the decision lists none of its
   * own — `decisions/cast-now.ts`): each card cast as v1 builds the cast,
   * each land played, and declining. Before this v2 took v1's answer, which
   * casts whatever it can: a discovered Deflecting Swat aimed at the discover
   * itself (2026-11-26), a cascaded wipe of its own board.
   */
  private castNowCandidates(view: ControllerView): Action[] {
    const offer = view.legalActions().find((l): l is Extract<LegalAction, { kind: "cast-now" }> => l.kind === "cast-now");
    if (offer === undefined) return [];
    // Only an instant or sorcery is searched. A free permanent is cast, as v1
    // casts it: searched, the first cut declined Titania, Overlord of the
    // Hauntwoods and Topiary Stomper (bot:diff, 2026-11-26) on two shallow
    // playouts each, and a Monstrous Vortex chain of 27 casts took 3 s a cast.
    const permanent = (name: string): boolean =>
      this.cards.has(name) && this.cards.get(name).types.some((t) => t !== "instant" && t !== "sorcery");
    if (offer.casts.length > 0 && offer.casts.every((c) => permanent(c.cardName))) return [];
    return this.castNowAnswers(view, offer).map((cast) => ({ type: "cast-now", player: this.playerId, cast }));
  }

  /**
   * Whether we are asked an exploit (a "may" sacrifice marked `exploit`) that
   * is worth a creature we can spare, other than the source: its "when this
   * exploits a creature" puts a card of our choice from the library into our
   * hand, for fodder (`isFodder`); or it is card flow with the creature
   * counted as a card given up (`isCardFlow`), as a sacrifice for cards is
   * (`isSacrificeForCardsDue`), for a body nothing hangs on
   * (`isSpareFodder`). Not the second with life or library short: the search
   * weighs those.
   */
  private exploitsForCards(state: GameState): boolean {
    const asked = state.awaiting;
    if (asked?.kind !== "choose-modes" || asked.player !== this.playerId || asked.modes.length !== 1) return false;
    if (asked.guess !== undefined || asked.cost !== undefined || asked.costLife !== undefined || asked.onDecline !== undefined) return false;
    const effect = asked.modes[0].effect;
    if (effect.kind !== "sacrifice" || effect.exploit !== true) return false;
    const ability = state.objects[asked.source];
    const host = ability?.sourceObjectId != null ? state.objects[ability.sourceObjectId] : ability;
    if (host === undefined || !this.cards.has(rulesTextName(host))) return false;
    const findsToHand = (spec: EffectSpec): boolean =>
      spec.kind === "may"
        ? findsToHand(spec.effect)
        : spec.kind === "search-library" && spec.destination === "hand" && Object.keys(spec.filter).length === 0;
    const payoffs = (this.cards.get(rulesTextName(host)).triggered ?? []).flatMap((t) =>
      t.trigger.on === "exploits" && t.effect !== null ? [t.effect] : [],
    );
    const tutors = payoffs.some(findsToHand);
    const toSpare =
      (state.players[this.playerId]?.life ?? 0) > EXPLOIT_LIFE &&
      (state.zones.perPlayer[this.playerId]?.library.length ?? 0) > EXPLOIT_LIBRARY;
    const draws = toSpare && payoffs.some((payoff) => isCardFlow(payoff, this.cards, 1));
    if (!tutors && !draws) return false;
    return state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      return (
        id !== host.id &&
        object?.controller === this.playerId &&
        computeCharacteristics(state, this.cards, id).types.includes("creature") &&
        (tutors ? this.isFodder(state, id) : this.isSpareFodder(state, id))
      );
    });
  }

  /** The payment last turned down by a search, as `paymentAsked` names it. */
  private declinedPayment: string | null = null;

  /**
   * An optional mana payment being asked of us, named by everything its answer
   * turns on: the turn and step, the card asking and what it asks, our hand
   * and the mana we could make. `null` for any other question. Oloro's seat
   * was asked Well of Lost Dreams' "pay {X}?" fourteen times in one draw step,
   * and searching each left no time for its attack: a 55/55 flier stayed home
   * from a player at 28 (read by eye, 2026-12-22).
   */
  private paymentAsked(state: GameState): string | null {
    const asked = state.awaiting;
    const me = this.playerId;
    if (asked?.kind !== "choose-modes" || asked.player !== me || asked.guess !== undefined) return null;
    if (asked.minModes !== 0 || asked.cost === undefined || asked.costLife !== undefined || asked.ward !== undefined) return null;
    const object = state.objects[asked.source];
    const host = object?.sourceObjectId != null ? (state.objects[object.sourceObjectId] ?? object) : object;
    if (host === undefined) return null;
    return JSON.stringify([
      state.turn.number,
      state.turn.step,
      host.cardName,
      asked.cost,
      asked.maxX ?? null,
      asked.modes.map((mode) => mode.text),
      state.zones.perPlayer[me]?.hand ?? [],
      manaPayableNow(state, this.cards, me),
    ]);
  }

  /**
   * How an answer to "how many?" is scored in our own main phase
   * (`how-many.ts`): halfway between the board as the answer leaves it and the
   * end of a turn in which we do nothing more. The cards God-Eternal Bontu
   * draws for lands given up are not planned with, being guesses
   * (`unknownCards`), so over a hand of seven they were all discarded and none
   * were drawn; a player lands and casts some of them (2026-12-16). `undefined`
   * for any other question.
   */
  private byHalfSpent(view: ControllerView): ((action: Action) => number | null | undefined) | undefined {
    const state = view.state;
    const me = this.playerId;
    if (!asksHowMany(state) || state.turnOrder[state.turn.activePlayerIndex] !== me) return undefined;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return undefined;
    return (action) => {
      const ends = (["stack", this.horizon] as const).map((horizon) =>
        simulateAction(state, this.cards, action, horizon, this.rollout, this.selfInRollouts()),
      );
      let sum = 0;
      for (const end of ends) {
        if (end === null) return null;
        // Lost, or left dead to the swing back: the search's own reading.
        if (end.players[me]?.hasLost === true || openToCrackback(end, this.cards, me, this.weights)) return undefined;
        sum += evaluateState(end, this.cards, me, this.weights);
        this.trace?.(action, end);
      }
      return sum / ends.length;
    };
  }

  /**
   * How the target of a trigger that makes a creature bigger for the turn is
   * scored, before blocks in our own turn (`growth-aim.ts`): the turn played out
   * against the blocks the opponents would make (`realBlocks`), where the
   * rollouts' defenders block only to stay alive and let a big creature on the
   * ground through. Our own creatures alone, one of each name, as many as
   * `MOST_GROWN`, those nobody can block first: a defenders' block search each.
   * `undefined` for any other question, or with none of ours to attack bigger.
   */
  private byTheirBlocks(view: ControllerView, budget: SearchBudget): ((action: Action) => number | null) | undefined {
    const state = view.state;
    const me = this.playerId;
    const asked = state.awaiting;
    if (asked?.kind !== "choose-targets" || asked.player !== me || asked.options.length !== 1 || this.horizon !== "turn") return undefined;
    const growth = pendingGrowth(state, this.cards);
    if (growth === null) return undefined;
    const names = new Set<string>();
    const worth = new Set<ObjectId>();
    for (const { id } of grownAttackers(state, this.cards, me, asked.options[0]!, growth)) {
      const name = state.objects[id]?.cardName ?? id;
      if (names.has(name) || worth.size >= MOST_GROWN) continue;
      names.add(name);
      worth.add(id);
    }
    if (worth.size === 0) return undefined;
    return (action) => {
      const target = action.type === "choose-targets" ? action.targets[0] : undefined;
      if (target === null || target === undefined || Array.isArray(target)) return null;
      if ((target as TargetRef).kind !== "object" || !worth.has((target as { readonly object: ObjectId }).object)) return null;
      const end = timed(budget, () => usualEnd(state, this.cards, me, { first: action, defends: this.realBlocks }));
      if (end === null) return null;
      const value = evaluateState(end, this.cards, me, this.weights);
      return end.players[me]?.hasLost === true || openToCrackback(end, this.cards, me, this.weights) ? OPEN_ANSWER + value : value;
    };
  }

  private byTheTurnItLeaves(
    view: ControllerView,
  ): ((action: Action, budget: SearchBudget) => number | null | undefined) | undefined {
    const state = view.state;
    const me = this.playerId;
    const asked = state.awaiting;
    if (this.planMode === null || this.horizon !== "turn") return undefined;
    // Any choice of modes, not only a payment: the rollout is as blind to
    // what an answer takes from the rest of our turn as to the mana it
    // spends (Fatespinner's "main phase", skipped for nothing, 2026-11-25).
    const modes = asked?.kind === "choose-modes" && asked.guess === undefined;
    if (!modes && asked?.kind !== "pay-life-for-untapped") return undefined;
    // Not a ward's price on our own spell (rule 702.21a): the cast was scored
    // with the ward paid and with what the spell takes from the player it
    // hits counted in full, and a line here is valued plainly, where the
    // permanent's death is one opponent's loss among three. Disenchant went
    // at a Cosmic Cube (ward {2}) with the mana for both, and at the prompt
    // the two mana were kept for a Sky Diamond: the spell was countered and
    // the card thrown away (the kept game KVAYQ, turn 38). Having cast it,
    // the question is the spell against its price, which the search below
    // asks, and v1 pays.
    if (asked?.kind === "choose-modes" && asked.ward !== undefined) return undefined;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me || !PLANNABLE_STEPS.has(state.turn.step)) return undefined;
    return this.turnLeftBy(state);
  }

  /** The spell a by-hand line's mana was made for, as v1 would cast it, once it
   * can be. */
  private castForByHand(view: ControllerView, card: ObjectId): Action | null {
    if (view.state.zones.shared.stack.length > 0) return null;
    const offer = view.legalActions().find((o): o is Extract<LegalAction, { kind: "cast-spell" }> => o.kind === "cast-spell" && o.card === card);
    return offer === undefined ? null : this.toCastSpell(view.state, offer);
  }

  /**
   * **Where by-hand mana would pay for one of several spells, the one whose
   * turn is worth the most** (`turnLeftBy`), each cast as v1 would aim it. The
   * first listed got it, and a hand is listed before the command zone: Jeweled
   * Amulet's stored mana paid for Chaos Warp on a Fellwar Stone on turn two
   * with Slicer, Hired Muscle there to cast, 12 points of win chance worse
   * (kept game PGPXN-1 turn 7, 2026-12-28).
   */
  protected override pickByHand(view: ControllerView, plays: Iterable<ByHandPlay>): ByHandPlay | null {
    const ways = new Map<ObjectId, ByHandPlay>();
    for (const play of plays) if (!ways.has(play.cast.card)) ways.set(play.cast.card, play);
    let best: ByHandPlay | null = null;
    if (ways.size < 2 || view.viewAfter === undefined) return ways.values().next().value ?? null;
    let bestValue = -Infinity;
    const budget = this.budget();
    for (const play of ways.values()) {
      best ??= play;
      if (spent(budget)) break;
      budget.left -= 1;
      const after = view.viewAfter(play.steps);
      if (after === null) continue;
      const value = this.turnLeftBy(after.state)(this.toCastSpell(after.state, play.cast), budget);
      if (value === null || value === undefined || value <= bestValue + TIE) continue;
      best = play;
      bestValue = value;
    }
    return best;
  }

  /** What our turn is worth after an action, once it and the stack over it
   * have resolved: the best line planned from there (`restOfTurnValue`).
   * `null` out of time, `undefined` where it can't be told. */
  private turnLeftBy(state: GameState): (action: Action, budget: SearchBudget) => number | null | undefined {
    const me = this.playerId;
    const unknown = unknownCards(state, this.cards, me, this.memory.placed[me]);
    const hooks = this.planHooks();
    // The hooks read the last priority decision's pass for an interaction's
    // score; these lines are valued plainly.
    this.passOutcome = null;
    return (action, budget) => {
      // Our seat answers what the answer goes on to ask (a search's lands,
      // a target) as v1, not as the passive stand-in, which takes nothing
      // from an "up to two": Springbloom Druid's land sacrificed to find
      // none read as a loss, and was declined (2026-11-25).
      const resolved = timed(budget, () =>
        simulateAction(state, this.cards, action, "stack", "passive", this.selfInRollouts()),
      );
      if (resolved === null) return rolloutAborted() ? null : undefined;
      const limits = {
        ...this.planLimits(),
        clock: { out: () => outOfTime(budget), timed: <T>(simulate: () => T): T => timed(budget, simulate) },
      };
      const value = restOfTurnValue(resolved, this.cards, me, hooks, limits, unknown);
      return value === null ? (rolloutAborted() ? null : undefined) : value;
    };
  }

  /**
   * Rule 903.9a under the `"next-turn"` horizon: leave a commander in the
   * graveyard (or exile) when playing our next turn out shows it back —
   * Zombify, Living Death — by more than `COMMANDER_STAYS_MARGIN`. Not
   * searched otherwise (`decisions/commander-replacement.ts` says why: with
   * no command-zone term, a graveyard card's 0.05 wins every time), and the
   * margin is that trap's guard here: a commander left in the graveyard for
   * nothing scores a hair better, never a whole point.
   */
  private commanderToGraveyard(view: ControllerView, inherited: Action): Action {
    const budget = this.budget(2);
    const me = this.playerId;
    const score = (toCommandZone: boolean): number | null => {
      budget.left -= 1;
      const action: Action = { type: "commander-replacement", player: me, toCommandZone };
      const after = timed(budget, () =>
        simulateAction(view.state, this.cards, action, this.horizon, this.rollout, this.selfInPriorityRollouts(view.state)),
      );
      return after === null ? null : evaluateState(after, this.cards, me, this.weights);
    };
    const commandZone = score(true);
    const stays = score(false);
    this.lastDecision = audit("decision", budget);
    if (stays === null || (commandZone !== null && stays <= commandZone + COMMANDER_STAYS_MARGIN)) {
      return inherited;
    }
    return { type: "commander-replacement", player: me, toCommandZone: false };
  }

  /**
   * Our own seat in a priority rollout: under a deep horizon a
   * {@link DeepRolloutController}, which answers opponents' turns with a
   * small search of its own; otherwise the policy's stand-in, blocking for
   * real (`RealBlocksController`) where an attack on us is still to be blocked
   * this turn.
   */
  private selfInPriorityRollouts(state: GameState): PlayerController | undefined {
    if (isDeepHorizon(this.horizon) && this.rollout === "playing") {
      return new DeepRolloutController(this.playerId, this.cards, this.weights, state.turn.number);
    }
    const wipe = state.turn.step === "precombat-main" || state.turn.step === "postcombat-main" ? null : this.heldWipe(state);
    if (wipe !== null) return new HeldWipeController(this.playerId, this.cards, wipe);
    if (this.blocksToCome(state)) return new RealBlocksController(this.playerId, this.cards, this.weights);
    return this.rolloutAttacks !== "v1" && this.attackToCome(state)
      ? new RealAttacksController(this.playerId, this.cards, this.weights, this.attackMemo)
      : undefined;
  }

  /**
   * **The swing back** (`rolloutSwingBack`). What the opponents' turns do
   * with the board our turn ends on, as a number to add to a move's score:
   * `end` — where a rollout of this search's stopped, the next player's turn
   * beginning — is played on to our next turn, every seat passing at
   * priority and attacking and blocking as v1, and the answer is the
   * evaluation there less the evaluation at `end`. 0 for an `end` that isn't
   * one (the game over, another turn, a decision that isn't our own turn's
   * priority search); `null` when the clock stopped it.
   *
   * **A correction, not another horizon.** As first built (2026-11-27) the
   * rollouts themselves ran to our next turn, and three things went wrong.
   * Everything that reads a rollout's end as the board our turn ends on (the
   * tap guard's `passEndsOpen`, the way out, an interaction's score against
   * the pass) read a board three turns later. Every line paid for its own
   * opponents' turns. And where v1's attacks killed us whatever we did,
   * "a move we don't live through never beats passing" (`score`) dropped
   * every cast and the bot passed: Ureni of the Unwritten and Scion of
   * Calamity each left in hand for a turn, 223 and 685 points played on (the
   * kept seed 4 of Edgar Markov, Giada, Ureni and Pantlaza, turns 27 and 32).
   *
   * **Who attacks whom is the evaluation's own reading** (`swingAimed`), not
   * v1's. v1 sends every attacker at the player lowest on life, ties to the
   * first seat, and taken as fact at a table of four that made a line's
   * worth turn on whom it steered the table at: Explosion went at a
   * player's face so that the rollout's attackers chased the life total, a
   * Vow of Duty went on a creature that had never attacked us, and Swords to
   * Plowshares went at a two-mana commander on turn three for the two damage
   * the seat order sent our way. So: an opponent the evaluation counts in
   * full against us (`threat`: the only one left, or one who attacked us
   * within the last round) attacks us as v1 would with nobody else to
   * attack; every other opponent holds, and what its creatures might do
   * stays the split estimate `threat` makes of it. Both ends are read as of
   * `end` (`readAsOf`), so a simulated attack isn't read back as a record.
   *
   * **One per board.** Nobody casts in a swing back, so what it does depends
   * on the permanents and the life totals alone (`swingBoardKey`), and the
   * lines of one decision mostly end on a few boards: a land, a ramp spell
   * and a card drawn leave the pass's, and a plan's orders of the same casts
   * leave one. Each board is played once (`swingBacks`).
   *
   * **Dead in it is a flat `SWING_DEAD`, and only where passing lives.** A
   * move that dies in the swing back where doing nothing doesn't has walked
   * into it, and loses to every move that lives (flat, since past our own
   * death the evaluation says nothing about the line). **Where passing dies
   * too, no swing back is added this decision** (`score`): every aimed
   * opponent sending all it safely can is the worst case, not a forecast,
   * and the way out of a board that has us dead is `escapes`' to find, by
   * its stricter reading (dead to one opponent alone). Taken as certain, it
   * dropped every cast that died with the pass (above), and then made the
   * one line that lived the answer whatever it cost: Dragonlord Atarka over
   * Ureni of the Unwritten, 108 points played on, in a round where neither
   * opponent attacked at all (the same game's turn 27, judged again).
   */
  private swingBack(end: GameState | null, budget?: SearchBudget): number | null {
    const me = this.playerId;
    if (this.swingTurn === null || end === null || end.result.over) return 0;
    if (end.turn.number !== this.swingTurn + 1) return 0;
    // An extra turn of ours begins here: the opponents' turns come after it,
    // and are taken to do what they do to the board a pass leaves.
    if (end.turnOrder[end.turn.activePlayerIndex] === me) return end.turn.isExtra ? this.passSwing : 0;
    if (end.players[me]?.hasLost === true) return 0;
    const key = swingBoardKey(end, this.cards);
    const known = this.swingBacks.get(key);
    if (known !== undefined) return known;
    const aimed = this.swingAimed;
    // Played as far as the last of them has had its turn: the turns after
    // it, of players who hold, are the same on every line.
    const play = (): GameState | null =>
      simulateSwingBack(
        end,
        this.cards,
        me,
        (player) =>
          player === me
            ? new CombatRolloutController(player, this.cards)
            : aimed.has(player)
              ? new AimedSwingController(player, this.cards, me)
              : new DefendingRolloutController(player, this.cards),
        aimed,
      );
    const after = budget === undefined ? play() : timedOn(budget, play);
    // Stopped by the deadline: not scored. Refused by the engine: no swing
    // back to add, as a rollout the engine refuses is no candidate.
    if (after === null && rolloutAborted() && budget !== undefined && budget.until !== Infinity) return null;
    const lost = after !== null && (after.players[me]?.hasLost === true || (after.result.over && after.result.winner !== me));
    // Both boards are read as of `end` (`readAsOf`: its round, its record of
    // who attacks whom): the difference is what the opponents' turns did.
    let change =
      after === null
        ? 0
        : lost
          ? -SWING_DEAD
          : readAsOf(end, () => evaluateState(after, this.cards, me, this.weights)) -
            evaluateState(end, this.cards, me, this.weights);
    // The same swing back from two boards comes to a hair's difference (the
    // evaluation isn't a sum of independent parts), and a hair would decide
    // between moves the turn's own rollouts score exactly alike: an equip
    // moved for nothing no longer tied with passing. Within `SWING_SAME` of
    // one already played this decision, it is that one.
    for (const seen of this.swingBacks.values()) {
      if (Math.abs(seen - change) < SWING_SAME) {
        change = seen;
        break;
      }
    }
    this.swingBacks.set(key, change);
    return change;
  }

  /** Our own turn, before attackers are declared, with a creature of ours
   * able to attack: an attack a rollout would make for us. */
  private attackToCome(state: GameState): boolean {
    if (state.turnOrder[state.turn.activePlayerIndex] !== this.playerId) return false;
    if (!OUR_ATTACK_TO_COME.has(state.turn.step)) return false;
    return combatCreatures(state, this.cards, this.playerId, true, true).length > 0;
  }

  /**
   * Whether this turn may still ask us to block: an opponent's turn, before
   * blocks, under the `"combat"` rollout (the one whose stand-ins fight),
   * with a creature of ours able to block and either attackers already
   * declared at us or a creature of theirs able to attack.
   */
  private blocksToCome(state: GameState): boolean {
    if (this.decisionRollout !== "combat") return false;
    const me = this.playerId;
    const active = state.turnOrder[state.turn.activePlayerIndex];
    if (active === undefined || active === me || !BEFORE_BLOCKS.has(state.turn.step)) return false;
    if (!combatCreatures(state, this.cards, me, true).some((c) => c.canBlock)) return false;
    if (state.turn.step === "declare-attackers") {
      return state.zones.shared.battlefield.some((id) => {
        const target = state.objects[id]?.attacking ?? null;
        return target !== null && defendingPlayerOf(state, target) === me;
      });
    }
    return combatCreatures(state, this.cards, active, false).some((c) => c.canAttack);
  }

  private selfInRollouts(riotWord?: string): DecisionRolloutController {
    return new DecisionRolloutController(
      this.playerId,
      this.cards,
      this.weights,
      this.horizon,
      this.rollout,
      riotWord,
    );
  }

  // --- combat -------------------------------------------------------------

  /**
   * The wipe held for after this turn's combat, `null` with none: until it is
   * cast every score of ours counts it (`HeldWipeController`,
   * `afterTheWipe`).
   *
   * Nothing between the choice to wait and the second main phase knew it was
   * coming. The creatures it would take stayed home for fear of the ones it
   * would take with them: Scarlet Witch, whose attack finds two cards, beside
   * Blasphemous Act (BWGSE-1 turn 25). And Path to Exile went at Dragonlord
   * Dromoka on the way to Sunscour (CD82Z-2 turn 37), Snapback at Kangee, Sky
   * Warden (E8TXS-1 turn 26): kept games, 2026-12-28, 6, 46 and 23 points of
   * win chance.
   */
  private heldWipe(state: GameState): Action | null {
    const held = this.heldPlay;
    if (held === null || held.turn !== state.turn.number) return null;
    if (state.turnOrder[state.turn.activePlayerIndex] !== this.playerId) return null;
    const { action } = held;
    const effects =
      action.type === "cast-spell"
        ? actionTexts(state, this.cards, action).map((text) => text.effect)
        : action.type === "activate-ability"
          ? [textOf(this.cards, state.objects[action.source])?.activated[action.abilityIndex]?.effect ?? null]
          : [];
    return effects.some((effect) => effect !== null && effect !== undefined && sweepsOf(effect).length > 0) ? action : null;
  }

  /** `board`, the end of a combat of ours, as our turn ends once the wipe held
   * for after it is cast; `board` itself with none held, or none castable
   * there. */
  private afterTheWipe(board: GameState): GameState {
    const wipe = board.result.over ? null : this.heldWipe(board);
    if (wipe === null) return board;
    const seat = new HeldWipeController(this.playerId, this.cards, wipe);
    const end = simulateAction(board, this.cards, { type: "pass-priority", player: this.playerId }, "turn", "combat", seat);
    return end !== null && seat.made ? end : board;
  }

  declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const kept = this.attackCasts?.turn === view.state.turn.number ? this.attackCasts.attack : null;
    const planned = this.attackCasts?.board;
    this.attackCasts = null;
    if (kept !== null && planned === combatBoardKey(view.state, this.cards)) {
      const legal = view.legalActions().find((offer): offer is DeclareAttackersLegal => offer.kind === "declare-attackers");
      if (legal !== undefined && kept.every((d) => legal.eligible.includes(d.attacker) && (legal.defendersFor[d.attacker] ?? []).includes(d.defender))) {
        this.lastDecision = audit("attackers", null, "kept for the attack");
        return withRequiredAttackers(kept, legal);
      }
    }
    return this.onClock(view.state, () => withTrackRecordEvidence(view.state, () => this.declareAttackersSearched(view)));
  }

  /**
   * The attack the search chose, unless the swing back played out says it
   * costs us a turn the arithmetic had written off.
   *
   * The block arithmetic is greedy and knows only creatures, so it can read
   * a board as dead to one opponent's swing (`deadAnyway`, and so "race")
   * that real blocks, or a spell in hand, live through. Where that is so with
   * everything home (`survivesSwing`, the tap guard's own question), the
   * chosen attack is played out the same way, and one that doesn't live is
   * dropped for the least attack the rules allow. Keen Engineering, on 20
   * life in front of Giada's Angels: the arithmetic had it dead, its tap
   * guard's simulation had it alive on 3 with every creature blocking, and
   * the attack declaration, told only "dead anyway", sent two of them at a
   * third player. It died by 8 (the tooling precons, 2026-11-16).
   *
   * Only against an opponent who has us dead alone on paper: dead to the sum
   * of the table is `diesSooner`'s, where the played-out swing (the others
   * at v1's attacks) would call nearly every board safe.
   */
  private declareAttackersSearched(asked: ControllerView): readonly AttackerDeclaration[] {
    const view = this.keepingHeldMana(asked);
    const state = view.state;
    const me = this.playerId;
    const legal = view.legalActions().find((o): o is DeclareAttackersLegal => o.kind === "declare-attackers");
    if (legal === undefined || legal.eligible.length === 0 || legal.defenders.length === 0) return this.attackersSearched(view);
    this.swings = new WeakMap();
    const declared = (attackers: readonly AttackerDeclaration[]): GameState | null => {
      const victims = attackers.length === 0 ? [] : this.countedOnPumpsFor(state);
      const board = simulateCombat(
        state,
        this.cards,
        { type: "declare-attackers", player: me, attackers: withRequiredAttackers(attackers, legal) },
        victims.length === 0 ? undefined : this.pumpingSeat(victims),
      );
      return board === null ? null : this.afterTheWipe(board);
    };
    const held = declared([]);
    const livesHeld =
      held !== null &&
      !held.result.over &&
      this.crackbackLethal(held, false, undefined, undefined, false) &&
      opponentsLethalAlone(held, this.cards, me).length > 0 &&
      this.survivesSwing(held) === true;
    const chosen = this.attackersSearched(view);
    if (!livesHeld || chosen.length === 0) return chosen;
    const after = declared(chosen);
    // An attack that ends the game, or that the swing back played out from
    // still lives through (an out in hand answers it either way), stands.
    if (after === null || after.result.over || this.survivesSwing(after) === true) return chosen;
    this.lastDecision = audit("attackers", null, "held for the swing");
    return [];
  }

  /**
   * `view` without the attackers whose mana the play held for after combat
   * this turn needs (`heldPlay`): a creature sent to attack is tapped, and
   * its mana is gone from the second main phase. As few as pay for the play
   * stay home, the weakest first; not one with vigilance, nor one that must
   * attack. Our combat steps have kept that mana from every ability since
   * 2026-10-07 (`spendsHeldMana`), but the attack itself took it: Kindred
   * Judgment, 15 points the best play of its turn and waiting for the attack
   * of the creatures it would destroy, needed Avacyn's Pilgrim's mana, the
   * Pilgrim attacked for one, and the wipe was never castable (kept game
   * E95ZQ-1 turn 18, judged 2026-12-22).
   */
  private keepingHeldMana(view: ControllerView): ControllerView {
    const held = this.heldPlay;
    const state = view.state;
    const me = this.playerId;
    if (held === null || held.turn !== state.turn.number) return view;
    const legal = view.legalActions().find((o): o is DeclareAttackersLegal => o.kind === "declare-attackers");
    if (legal === undefined) return view;
    const sources = withComputedCache(() =>
      legal.eligible
        .flatMap((id) => {
          const object = state.objects[id];
          if (object === undefined || legal.mustAttack.includes(id) || !hasManaAbility(state, this.cards, object)) return [];
          const c = computeCharacteristics(state, this.cards, id);
          return c.keywords.has("vigilance") ? [] : [{ id, power: Math.max(0, c.power) }];
        })
        .sort((a, b) => a.power - b.power)
        .map(({ id }) => id),
    );
    if (sources.length === 0) return view;
    const left = (attacking: readonly ObjectId[]): number =>
      playsOnOffer(attacking.length === 0 ? state : withTapped(state, this.cards, attacking), this.cards, me, held);
    const all = left([]);
    const castable = (attacking: readonly ObjectId[]): boolean => left(attacking) >= all;
    if (all === 0 || castable(sources)) return view;
    const home = new Set<ObjectId>();
    for (const id of sources) {
      home.add(id);
      if (castable(sources.filter((s) => !home.has(s)))) break;
    }
    // One kept before the source that mattered was found may go after all.
    for (const id of [...home].reverse()) {
      if (home.size > 1 && castable(sources.filter((s) => s === id || !home.has(s)))) home.delete(id);
    }
    const stays = (id: ObjectId): boolean => home.has(id);
    return {
      ...view,
      legalActions: () =>
        view.legalActions().map((offer) =>
          offer.kind !== "declare-attackers"
            ? offer
            : {
                ...offer,
                eligible: offer.eligible.filter((id) => !stays(id)),
                defendersFor: Object.fromEntries(Object.entries(offer.defendersFor).filter(([id]) => !stays(id as ObjectId))),
              },
        ),
    };
  }

  /**
   * What each attacker whose own attack trigger is left to chance (Ureni of
   * the Unwritten's look at eight cards) is short of the mean by on this turn's
   * deal: it alone attacking, over {@link DEALS} deals of our library. Every
   * candidate it is in is scored with that added, so the attacks are still
   * compared on one deal, at one simulation each. Asked of few creatures, and
   * of none while the clock is short.
   */
  private attackLuck(state: GameState, legal: DeclareAttackersLegal, budget: SearchBudget): ReadonlyMap<ObjectId, number> {
    const luck = new Map<ObjectId, number>();
    if (this.libraryOrder === "real") return luck;
    const me = this.playerId;
    for (const id of legal.eligible) {
      const object = state.objects[id];
      const name = object === undefined ? undefined : rulesTextName(object);
      if (name === undefined || !this.cards.has(name)) continue;
      const chance = (this.cards.get(name).triggered ?? []).some(
        (t) => t.trigger.on === "attacks" && t.trigger.who === "self" && leftToChance(t.effect),
      );
      if (!chance) continue;
      const defender = legal.defenders[0]!;
      const action: Action = {
        type: "declare-attackers",
        player: me,
        attackers: withRequiredAttackers([{ attacker: id, defender }], legal),
      };
      const values: number[] = [];
      for (let deal = 0; deal < DEALS && !outOfTime(budget); deal += 1) {
        const dealt = deal === 0 ? state : withHiddenCards(state, this.cards, me, { memory: this.memory, ownLibraryDeal: deal });
        const after = timed(budget, () => simulateCombat(dealt, this.cards, action));
        // Refused, or the game decided by it: the search's to weigh, not this.
        if (after === null || after.result.over || after.players[me]?.hasLost === true) break;
        values.push(evaluateState(after, this.cards, me, this.weights));
      }
      if (values.length > 1) luck.set(id, meanOf(values).mean - values[0]!);
    }
    return luck;
  }

  /** Whether this search counts {@link CHIP_DAMAGE}. */
  private chipping = false;

  /**
   * The attack searched for, and where that is nobody, with an opponent open
   * (no creature of theirs to block), searched once more with the damage worth
   * something in itself ({@link CHIP_DAMAGE}). Only then: counted in every
   * search it spent the climb's budget before attackers were spread out.
   */
  private attackersSearched(view: ControllerView): readonly AttackerDeclaration[] {
    const found = this.atTheLeader(view, this.attackClimbed(view));
    if (found.length > 0) return found;
    const state = view.state;
    const open = withComputedCache(() =>
      state.turnOrder.some(
        (p) =>
          p !== this.playerId &&
          !state.players[p].hasLost &&
          !state.zones.shared.battlefield.some((id) => {
            const object = state.objects[id];
            return object?.controller === p && !object.tapped && computeCharacteristics(state, this.cards, id).types.includes("creature");
          }),
      ),
    );
    if (!open) return found;
    this.chipping = true;
    try {
      return this.attackClimbed(view);
    } finally {
      this.chipping = false;
    }
  }

  /**
   * `usual`, the attack found, unless it kills the weaker of two opponents
   * left while the other is well ahead of them (`leaderFirst` points): then
   * the attack searched for at that one alone, where there is a good one.
   *
   * A player that close to death is no less so next turn, and until then has
   * the leader to share with us; the turn is worth more against the one who
   * can still win. The evaluation has it the other way round: the kill that
   * leaves one opponent counts for fifty points and half their board whatever
   * the other one has (`LEAVES_ONE`), and `alphaStrike` takes a kill before
   * any other attack is looked at. Where the attack at the leader can spare
   * what kills the weaker one, it does both ({@link finishedBeside}).
   */
  private atTheLeader(view: ControllerView, usual: readonly AttackerDeclaration[]): readonly AttackerDeclaration[] {
    if (this.leaderFirst === Infinity || usual.length === 0) return usual;
    const state = view.state;
    const me = this.playerId;
    const [first, second, ...others] = opponentsByScore(state, this.cards, me, this.weights);
    if (first === undefined || second === undefined || others.length > 0) return usual;
    if (first.score - second.score < this.leaderFirst) return usual;
    // A battle is its protector's to defend (rule 310.9d): one of the leader's
    // that the weaker one protects isn't the leader to attack, and one of ours
    // that the leader protects is flipped on the way.
    const atThem = (defender: PlayerId | ObjectId): boolean => defendingPlayerOf(state, defender) === first.player;
    const power = ({ attacker, count }: AttackerDeclaration): number =>
      Math.max(0, assignedCombatDamage(state, this.cards, attacker)) * (count ?? state.objects[attacker]?.stackCount ?? 1);
    const sent = withComputedCache(() => usual.reduce((sum, d) => sum + (atThem(d.defender) ? power(d) : -power(d)), 0));
    if (sent >= 0) return usual;
    const legal = view.legalActions().find((o): o is DeclareAttackersLegal => o.kind === "declare-attackers");
    if (legal === undefined) return usual;
    const after = simulateCombat(state, this.cards, {
      type: "declare-attackers",
      player: me,
      attackers: withRequiredAttackers(usual, legal),
    });
    // Not one that wins the game.
    if (after === null || after.result.over || after.players[second.player]?.hasLost !== true) return usual;
    const found = this.attackClimbed({
      ...view,
      legalActions: () =>
        view.legalActions().map((offer) =>
          offer.kind !== "declare-attackers"
            ? offer
            : {
                ...offer,
                defenders: offer.defenders.filter(atThem),
                // One that must attack and may not go at the leader (goaded
                // by them) goes where it can.
                defendersFor: Object.fromEntries(
                  Object.entries(offer.defendersFor).map(([id, defenders]) => {
                    const at = defenders.filter(atThem);
                    return [id, at.length === 0 && offer.mustAttack.includes(id as ObjectId) ? defenders : at];
                  }),
                ),
              },
        ),
    });
    if (!found.some((d) => atThem(d.defender))) return usual;
    // As an attack is scored: what we lose in it is the other one's gain too.
    const leaves = (attackers: readonly AttackerDeclaration[]): number => {
      const end = simulateCombat(state, this.cards, { type: "declare-attackers", player: me, attackers: withRequiredAttackers(attackers, legal) });
      if (end === null) return -Infinity;
      const ours = combatCreatures(end, this.cards, me, false).reduce((sum, c) => sum + creatureValue(c, this.weights), 0);
      return evaluateState(end, this.cards, me, this.weights) + bystanderShare(3) * ours;
    };
    if (leaves(found) < leaves([]) + LEADER_HIT) return usual;
    return this.finishedBeside(state, legal, found, second.player) ?? found;
  }

  /**
   * `attack`, the one at the leader, with the kill on `weaker` made beside it:
   * by creatures it leaves home, then by its own weakest, up to
   * {@link FINISH_SHARE} of its damage. `null` where that doesn't kill them
   * however they block, or leaves us dead to a swing `attack` lives through.
   * Without it K'rrik's 62 power all went at a player on 32, and the one on 4
   * with no creature lived (2026-12-24, `docs/bot-misplays.md`).
   */
  private finishedBeside(
    state: GameState,
    legal: DeclareAttackersLegal,
    attack: readonly AttackerDeclaration[],
    weaker: PlayerId,
  ): readonly AttackerDeclaration[] | null {
    const me = this.playerId;
    const sizeOf = (id: ObjectId): number => state.objects[id]?.stackCount ?? 1;
    const sent = new Map<ObjectId, number>();
    for (const d of attack) sent.set(d.attacker, (sent.get(d.attacker) ?? 0) + (d.count ?? sizeOf(d.attacker)));
    // A token of a stack each; the first of each stack are those that go.
    const seen = new Map<ObjectId, number>();
    const mine = combatCreatures(state, this.cards, me, false, false, true)
      .filter((c) => c.damage > 0 && legal.eligible.includes(c.id))
      .map((c) => {
        const nth = seen.get(c.id) ?? 0;
        seen.set(c.id, nth + 1);
        return { c: { ...c }, goes: nth < (sent.get(c.id) ?? 0) };
      });
    const spendable = FINISH_SHARE * mine.reduce((sum, { c, goes }) => sum + (goes ? c.damage : 0), 0);
    const able = mine.filter(({ c }) => (legal.defendersFor[c.id] ?? []).includes(weaker));
    const blockers = combatCreatures(state, this.cards, weaker, true, false, true);
    const kills = (units: typeof able): boolean =>
      attackKills(state, this.cards, weaker, units.map(({ c }) => c), blockers);
    const taken = (units: typeof able): number => units.reduce((sum, { c, goes }) => sum + (goes ? c.damage : 0), 0);
    const weakest = (a: (typeof able)[number], z: (typeof able)[number]): number => a.c.damage - z.c.damage;
    const home = able.filter(({ goes }) => !goes).sort(weakest);
    const theirs = able.filter(({ goes }) => goes).sort(weakest);
    // The board an attack leaves: played out, or, on a board so wide that the
    // two searches before this took the decision's time, as it stands with
    // those that attack tapped. The kill is the arithmetic's either way.
    const after = (attackers: AttackerDeclaration[], dead?: PlayerId): GameState | null => {
      const sent = withRequiredAttackers(attackers, legal);
      const played = simulateCombat(state, this.cards, { type: "declare-attackers", player: me, attackers: sent });
      if (played !== null || !rolloutAborted()) return played;
      const objects = { ...state.objects };
      for (const { attacker } of sent) {
        if (computeCharacteristics(state, this.cards, attacker).keywords.has("vigilance")) continue;
        objects[attacker] = { ...objects[attacker], tapped: true };
      }
      const players = dead === undefined ? state.players : { ...state.players, [dead]: { ...state.players[dead], hasLost: true } };
      return { ...state, objects, players };
    };
    let best: { readonly declared: AttackerDeclaration[]; readonly value: number } | null = null;
    let safe: boolean | undefined;
    // Each creature at home first in turn, as which one goes says who is left
    // to block: Phyrexian Delver could be spared where Primeval Herald couldn't.
    const kinds = home.filter(({ c }, i) => home.findIndex((u) => u.c.id === c.id) === i).slice(0, 8);
    const orders = kinds.length < 2 ? [[...home, ...theirs]] : kinds.map((first) => [first, ...home.filter((u) => u !== first), ...theirs]);
    const tried = new Set<string>();
    for (const order of orders) {
      const chosen: typeof able = [];
      for (const unit of order) {
        if (kills(chosen)) break;
        chosen.push(unit);
      }
      if (!kills(chosen)) return null;
      // Without each it can spare: the leader's first, then the biggest.
      for (const unit of [...chosen].sort((a, z) => Number(z.goes) - Number(a.goes) || z.c.damage - a.c.damage)) {
        const without = chosen.filter((u) => u !== unit);
        if (without.length > 0 && kills(without)) chosen.splice(chosen.indexOf(unit), 1);
      }
      const key = chosen.map(({ c }) => c.id).sort().join();
      if (taken(chosen) > spendable || tried.has(key)) continue;
      tried.add(key);
      const moved = new Map<ObjectId, number>();
      const at = new Map<ObjectId, number>();
      for (const { c, goes } of chosen) {
        at.set(c.id, (at.get(c.id) ?? 0) + 1);
        if (goes) moved.set(c.id, (moved.get(c.id) ?? 0) + 1);
      }
      const some = (attacker: ObjectId, defender: PlayerId | ObjectId, count: number): AttackerDeclaration =>
        count >= sizeOf(attacker) ? { attacker, defender } : { attacker, defender, count };
      const declared: AttackerDeclaration[] = [];
      for (const d of attack) {
        const count = d.count ?? sizeOf(d.attacker);
        const less = Math.min(count, moved.get(d.attacker) ?? 0);
        moved.set(d.attacker, (moved.get(d.attacker) ?? 0) - less);
        if (count > less) declared.push(less === 0 ? d : some(d.attacker, d.defender, count - less));
      }
      for (const [id, count] of at) declared.push(some(id, weaker, count));
      const board = after(declared, weaker);
      if (board === null || board.players[weaker]?.hasLost !== true || board.players[me]?.hasLost === true) continue;
      if (!board.result.over && this.crackbackLethal(board)) {
        if (safe === undefined) {
          const plain = after([...attack]);
          safe = plain !== null && !this.crackbackLethal(plain);
        }
        if (safe) continue;
      }
      const value = evaluateState(board, this.cards, me, this.weights);
      if (best === null || value > best.value) best = { declared, value };
    }
    return best?.declared ?? null;
  }

  private attackClimbed(view: ControllerView): readonly AttackerDeclaration[] {
    const offered = view
      .legalActions()
      .find((o): o is DeclareAttackersLegal => o.kind === "declare-attackers");
    // A player with protection from us (rule 702.16k) is no defender to
    // weigh: all of it is prevented, which the block arithmetic doesn't read
    // (`reachableDefenders`). v1's attack, the fallback, leaves them out too.
    const legal = offered === undefined ? undefined : reachableDefenders(view.state, this.playerId, offered);
    const fallback = super.declareAttackers(view);
    if (legal === undefined || legal.eligible.length === 0 || legal.defenders.length === 0) {
      return fallback;
    }
    const state = view.state;
    const me = this.playerId;
    const w = this.weights;
    // One budget for the whole declaration — the alpha check, v1's swing and
    // the climb — so the deadline covers everything the declaration simulates,
    // not just the climb. Only the climb draws on its simulation count, as it
    // always has.
    const budget = this.budget();

    // **Holding back, as far as the rules let us.** Creatures that must attack
    // (goaded, "attacks each combat if able") are in every declaration, so
    // the board to measure the others against is the one their attack leaves,
    // not the one with everything home. Read on the board as it stood, a
    // seat can look safe holding back when the least attack it may make
    // already isn't, and then every declaration scores as unsafe and the
    // safety check sorts nothing. Doom Prevails, on 8 life: its goaded 5/5
    // died attacking, and with it went the flying its tokens blocked with
    // (found watching the tooling precons, 2026-11-16; `onLastPoints` below
    // is the rest of that game).
    const forced = withRequiredAttackers([], legal);
    const wiped = this.heldWipe(state) !== null;
    const fought =
      forced.length === 0 && !wiped
        ? state
        : (timed(budget, () => simulateCombat(state, this.cards, { type: "declare-attackers", player: me, attackers: forced })) ??
          state);
    // With a wipe to come, what each attack leaves is what the wipe leaves.
    const held = wiped && fought !== state ? this.afterTheWipe(fought) : fought;

    // If the crackback kills us even when we hold everything back, holding
    // back buys nothing: drop the constraint and race. Read on the board as
    // it shows, without `crackbackGrowth`: scaled, a merely threatening board
    // would read as lost and turn the caution into an all-in race.
    const deadAnyway = this.crackbackLethal(held, false, undefined, undefined, false);
    // Dead to the table is not dead to each player at it (`diesSooner`): the
    // opponents it lives through with everything home still have their turns
    // to play before the one whose swing kills it. Racing is for when the
    // next swing kills it either way.
    const spared = deadAnyway ? this.outlives(held) : [];
    // The opponents who have it dead alone. With some who don't, there is a
    // swing it lives through and an attack can still cost it that.
    const killers = deadAnyway ? opponentsLethalAlone(held, this.cards, me) : [];
    const toAct = held.turnOrder.filter((p) => p !== me && !held.players[p].hasLost).length;
    const somethingToLose = spared.length > 0 || killers.length < toAct;
    const others = held.turnOrder.filter((p) => p !== me && !held.players[p].hasLost);
    const diesSooner = (after: GameState): boolean =>
      somethingToLose &&
      this.diesSooner(
        after,
        spared,
        killers,
        // An attack that takes a player out is held to the opponents before
        // the killer alone: the table it leaves is another table. Judged
        // (2026-11-16), the kill on a player at 3 life that the wider
        // reading forbade was the better line.
        others.some((p) => after.players[p]?.hasLost === true),
      );
    // `crackbackGrowth` only sorts attacks while holding back passes it. When
    // even no attack reads as unsafe scaled up (but not plainly — that's
    // `deadAnyway`), every candidate would score `UNSAFE`, ranked by board
    // value alone, and the climb could take a swing the plain check calls
    // lethal: measured, 25 such swings in 119 four-player games, 19 of them
    // deaths. Then the plain check sorts them, as it did before the scaling.
    // So too the cautious reading (`crackback`'s chumps counted once, kill
    // shots at the life the earlier swings leave): `deadAnyway` reads the
    // other, and where only the cautious one calls holding back lethal, it
    // would call every attack lethal too.
    const cautious = !this.crackbackLethal(held, false);
    const grown = !this.crackbackLethal(held, true, undefined, undefined, cautious);
    // **Dead by the reserve is not dead.** `deadAnyway` keeps `crackbackMargin`
    // life back, which is right for calling a board safe and wrong for
    // calling it lost: on 8 life with 6.5 coming through, a bot is on its
    // last points, not out. Then holding back still buys a turn, and the one
    // attack to refuse is the one that leaves it dead to the last point. The
    // same game as `held`'s: read as dead anyway, the bot raced, and each
    // race it could pick left it dead outright.
    const onLastPoints = deadAnyway && !this.crackbackLethal(held, false, undefined, 0, false);
    // **No race for nothing.** Dead to one opponent's whole swing whatever
    // stays home, an attack is free only if that reading is right, and it
    // is the cautious one: every creature they have, all at us. An attack
    // that kills nobody and lets more of that swing through pays for the
    // times they split it. On 47 life in front of 29 Zombies, a seat sent
    // its three creatures at a third player for no kill; the Zombies split
    // between two players, 48 came at it, and two blockers were the game (a
    // kept live game, FU89K-1 turn 33, 2026-11-22).
    const swingOf = (board: GameState, killer: PlayerId): number => {
      const through = swingFrom(board, this.cards, me, killer);
      return through.damage - (through.gained ?? 0);
    };
    const heldSwings = new Map<PlayerId, number>();
    // Only where they have someone else to send it at: in a duel the whole
    // swing comes, and holding back buys nothing.
    const racesForNothing = (after: GameState): boolean =>
      killers.length > 0 &&
      others.length > 1 &&
      !others.some((p) => after.players[p]?.hasLost === true) &&
      killers.some((killer) => {
        let before = heldSwings.get(killer);
        if (before === undefined) {
          before = swingOf(held, killer);
          heldSwings.set(killer, before);
        }
        return swingOf(after, killer) > before;
      });
    const loses = (after: GameState): boolean =>
      (onLastPoints && this.crackbackLethal(after, false, undefined, 0, false)) || diesSooner(after) || racesForNothing(after);

    const strike = (triggered?: ReadonlyMap<PlayerId, GameState>, pumps = false) =>
      this.alphaStrike(state, legal, deadAnyway, grown, cautious, budget, somethingToLose || onLastPoints ? loses : undefined, triggered, pumps);
    let alpha = strike();
    // With what the attack itself sets off, where something of ours does.
    if (alpha?.all !== true && this.attackSetsOff(state)) {
      const more = strike(this.attackedBoards(state, legal, others));
      if (more !== null && (alpha === null || more.kills > alpha.kills)) alpha = more;
    }
    // And with the mana left open put into what makes our attackers bigger,
    // once they are blocked (`pumps.ts`).
    this.pumping = null;
    if (alpha?.all !== true && this.countsPumps) {
      const sent = combatCreatures(state, this.cards, me, false, true, true).filter((c) => legal.eligible.includes(c.id));
      if (pumpsReach(state, this.cards, me, sent, others)) {
        const more = strike(this.attackedBoards(state, legal, others, true), true);
        if (more !== null && (alpha === null || more.kills > alpha.kills)) {
          alpha = more;
          this.pumping = { turn: state.turn.number, victims: more.killed };
        }
      }
    }
    if (alpha !== null && alpha.all) {
      this.lastDecision = audit("attackers", budget);
      return alpha.declaration;
    }

    // **What we keep home kills what must attack.** A creature of theirs that
    // "attacks each combat if able" (or is goaded) comes at someone next turn
    // whatever stands there: an untapped creature of ours that blocks it,
    // kills it and lives is that creature's worth, for nothing. An attack is
    // scored at the end of its combat, where the creature tapped for it shows
    // only as damage dealt, so a Rumbling Baloth swung past a lone Bloodrock
    // Cyclops every turn, four damage for three, where one turn at home
    // killed it (a probe, 2026-12-11, `scripts/probes/attacks.mjs`). Counted
    // on the board each declaration leaves: the creature's value by the
    // chance it is sent at us (one opponent of its controller in however
    // many), each blocker once. Not one only we goaded, which goes elsewhere.
    const ambush = (after: GameState): number => {
      const home = combatCreatures(after, this.cards, me, true).filter((c) => c.canBlock);
      if (home.length === 0) return 0;
      const used = new Set<ObjectId>();
      let total = 0;
      for (const p of others) {
        if (after.players[p]?.hasLost === true) continue;
        const defenders = after.turnOrder.filter((q) => q !== p && after.players[q]?.hasLost !== true).length;
        if (defenders === 0) continue;
        for (const a of combatCreatures(after, this.cards, p, false)) {
          if (!a.canAttack || a.keywords.has("indestructible") || a.keywords.has("deathtouch")) continue;
          if (!mustAttack(after, this.cards, a.id)) continue;
          const goaders = goadersOf(after, this.cards, a.id);
          if (defenders > 1 && goaders.length > 0 && goaders.every((g) => g === me)) continue;
          const blocker = home.find(
            (b) => !used.has(b.id) && canBlock(b, a) && a.damage < b.lethal && (b.damage >= a.lethal || b.keywords.has("deathtouch")),
          );
          if (blocker === undefined) continue;
          used.add(blocker.id);
          total += creatureValue(a, w) / defenders;
        }
      }
      return total;
    };

    // `dangerHold`: what the cautious crackback gets through on the board an
    // attack leaves beyond what it does with everything home, priced as life
    // lost. Only where holding back is already read as lethal by a reading
    // the plain check can't sort by, and not for an attack that takes a
    // player out (another table).
    const cautiousThrough = (board: GameState): number => {
      const through = crackback(board, this.cards, me, w.crackbackParanoia, undefined, { weight: w.crackbackKillShot, margin: w.crackbackMargin }, true);
      return through.damage - (through.gained ?? 0);
    };
    const inDanger = this.dangerHold && !deadAnyway && (!cautious || !grown);
    let heldThrough: number | undefined;
    const letThrough = (after: GameState): number => {
      if (!inDanger || others.some((p) => after.players[p]?.hasLost === true)) return 0;
      heldThrough ??= cautiousThrough(held);
      const more = cautiousThrough(after) - heldThrough;
      const life = after.players[me]?.life ?? 0;
      return more <= 0 ? 0 : lifeCost(life, Math.min(more, Math.max(0, life)), w);
    };

    const luck = this.attackLuck(state, legal, budget);
    // Damage that costs nothing, while no swing back threatens us: the
    // evaluation averages every opponent but the strongest, so four damage to
    // one of them came to less than the half point an untapped creature is
    // worth, and Fire Lord Azula stayed home beside a player with no creatures
    // (20 points played on, 2026-12-16).
    const chips = (after: GameState): number =>
      CHIP_DAMAGE *
      others.reduce((sum, p) => sum + Math.max(0, (state.players[p]?.life ?? 0) - Math.max(0, after.players[p]?.life ?? 0)), 0);

    // **Mana an attack makes is spent in the second main phase.** A
    // declaration is scored as its combat ends, where the Treasures a hit
    // made are tokens at half a point each and the spell they would cast is
    // still in hand. Old Gnawbone's seven, from a player with nothing to
    // block a flier, cast Encroaching Dragonstorm for 13 points more than
    // the tokens read as, and the attack went at the player whose Nyx Weaver
    // stopped it (the kept game 6BMJM, 2026-12-19). Where a combat leaves us
    // more open mana than no attack does, with a card in hand to cast, it is
    // credited with what the turn planned from its board adds over passing
    // (`restOfTurnGain`), less the same with nothing sent. One plan for each
    // amount of mana made, shared by the declarations that make it.
    //
    // Only against the defenders' own blocks (`seatFor`), where the attack
    // picked is set beside one that sends a stoppable attacker at a player
    // who can't block it (below). In the climb's own scores, against v1's
    // blocks, the credit was a windfall to chase: v1 lets a hit through that
    // the real seat chumps for what it pays, and a seat split four attackers
    // that were a kill so that Old Gnawbone's eight would cast Dragonlord
    // Atarka; the Gnawbone was blocked, 61 points worse (`bot:judge`).
    const spellInHand = state.zones.perPlayer[me].hand.some((id) => {
      const name = state.objects[id]?.cardName;
      return name !== undefined && this.cards.has(name) && !this.cards.get(name).types.includes("land");
    });
    const manaHome =
      this.planMode === null || !spellInHand ? null : openManaSources(state, this.cards, me);
    const mainGains = new Map<string, number>();
    const mainGain = (board: GameState): number => {
      const key = `${openManaSources(board, this.cards, me)}|${board.zones.perPlayer[me].hand.join(",")}`;
      let gain = mainGains.get(key);
      if (gain === undefined) {
        const hooks = this.planHooks(budget);
        // Valued plainly, as an answer's lines are (`byTheTurnItLeaves`).
        this.passOutcome = null;
        const limits = {
          ...this.planLimits(),
          clock: { out: () => outOfTime(budget), timed: <T>(simulate: () => T): T => timed(budget, simulate) },
        };
        // Never with a card that was in our library as the attack is declared.
        const unknown = unknownCards(state, this.cards, me, this.memory.placed[me]);
        gain = restOfTurnGain(board, this.cards, me, hooks, limits, unknown) ?? 0;
        mainGains.set(key, gain);
      }
      return gain;
    };
    let homeGain: number | undefined;
    const secondMain = (after: GameState): number => {
      if (manaHome === null || openManaSources(after, this.cards, me) <= manaHome) return 0;
      if (homeGain === undefined) {
        const home = timed(budget, () =>
          simulateCombat(state, this.cards, { type: "declare-attackers", player: me, attackers: forced }),
        );
        homeGain = home === null ? 0 : mainGain(home);
      }
      return Math.max(0, mainGain(after) - homeGain);
    };

    // Nor is what an attack is paid for once its combat is over.
    const paidLater = paysAfterCombat(state, this.cards, me);
    const later = (after: GameState): number =>
      paidLater ? gainsByTurnsEnd(after, this.cards, (board) => evaluateState(board, this.cards, me, w)) : 0;

    /** The boards attacks came to against the defenders' own blocks. */
    const realEnds = new Map<readonly AttackerDeclaration[], GameState>();

    // A creature that must attack is in every declaration the engine takes,
    // so a candidate is scored with it (at its first defender, where `ask`
    // puts it) unless the candidate already sends it somewhere.
    // `seatFor` seats the defenders (`simulateCombat`): left out, v1's blocks.
    const score = (
      attackers: readonly AttackerDeclaration[],
      seatFor?: (player: PlayerId) => PlayerController | undefined,
    ): number | null => {
      const fought = simulateCombat(
        state,
        this.cards,
        { type: "declare-attackers", player: me, attackers: withRequiredAttackers(attackers, legal) },
        seatFor,
      );
      if (fought === null) return null;
      if (seatFor !== undefined) realEnds.set(attackers, fought);
      const after = wiped ? this.afterTheWipe(fought) : fought;
      const players = new Set(attackers.map((d) => defendingPlayer(d.defender)));
      // What the end step brings back is on no board yet as the combat ends
      // (`endsWithReturns`): Norin the Wary, whom any attack sends away.
      const ends = after === fought ? endsWithReturns(after, this.cards, me) : null;
      let value =
        evaluateState(after, this.cards, me, w) +
        (ends === null ? 0 : evaluateState(ends.back, this.cards, me, w) - evaluateState(ends.gone, this.cards, me, w)) +
        SPREAD_BONUS * w.life * Math.max(0, players.size - 1) +
        (after.result.over ? 0 : ambush(after) + attackers.reduce((sum, d) => sum + (luck.get(d.attacker) ?? 0), 0));
      if (after.result.over) return value;
      // Not on from a wipe held for after combat, which plays the turn out.
      if (ends === null && after === fought) value += later(after);
      if (seatFor !== undefined && after === fought) value += secondMain(after);
      if (this.chipping && !deadAnyway && !inDanger) value += chips(after);
      if (deadAnyway) return loses(after) ? UNSAFE + value : value;
      const lethal = (board: GameState): boolean => this.crackbackLethal(board, grown, undefined, undefined, cautious);
      const open = lethal(after) && (ends === null || lethal(ends.back));
      return lessBystanders(after, open ? UNSAFE + value : value, ends) - letThrough(after);
    };

    // What the players left out of the combat gain on us for each creature it
    // costs us: `bystanderShare` of its value, over what the evaluation
    // already counts. A 1-for-1 with the leading opponent otherwise scored
    // +1.5 at four players — the leader is subtracted in full, so their loss
    // paid for ours — and the bots traded into every block (reported from a
    // live game, 2026-10-10: "in a 4 player format you and the opponent you
    // are trading with are just falling behind the other two players"). Only
    // here, not in the evaluation: removal leans on the leader counting in
    // full. Counted as the value of our creatures before less after — not by
    // id, since combat splits the tokens it sends off a stack as new objects
    // (`combatCreatures` lists a stack once per token).
    const share = bystanderShare(state.turnOrder.filter((p) => !state.players[p].hasLost).length);
    // One the end step takes either way (`goneAtEndStep`) is no loss.
    const creaturesWorth = (s: GameState): number =>
      combatCreatures(s, this.cards, me, false).reduce((sum, c) => {
        const object = s.objects[c.id];
        return object !== undefined && goneAtEndStep(s, this.cards, object) ? sum : sum + creatureValue(c, w);
      }, 0);
    const worthBefore = share === 0 ? 0 : creaturesWorth(state);
    // Nor what we give up for something ourselves, which `value` has the good
    // of: Sephiroth's attack was worth two 1/1 tokens sacrificed for four
    // cards, counted as two trades lost, and he stayed home from a player with
    // no creatures (2026-12-31).
    const worthOf = share === 0 ? new Map<string, number>() : new Map(combatCreatures(state, this.cards, me, false).map((c) => [state.objects[c.id]?.cardName ?? "", creatureValue(c, w)]));
    const givenUp = (after: GameState): number =>
      after.eventLog.reduce((sum, event) => {
        if (event.type !== "permanent-sacrificed" || event.player !== me) return sum;
        // A token is no object any more.
        const gone = state.objects[event.object] ?? after.objects[event.object];
        return sum + (worthOf.get(gone?.cardName ?? "") ?? 0);
      }, 0);
    const lessBystanders = (after: GameState, value: number, ends: TurnEnds | null): number => {
      if (share === 0) return value;
      const back = ends === null ? 0 : creaturesWorth(ends.back) - creaturesWorth(ends.gone);
      return value - share * Math.max(0, worthBefore - creaturesWorth(after) - back - givenUp(after));
    };

    // As they attack (`asAttacker`): with what their own attack triggers add.
    const mine = new Map(combatCreatures(state, this.cards, me, false, false, true).map((c) => [c.id, asAttacker(c)]));
    const blockersOf = new Map<PlayerId, CombatCreature[]>();
    const defendingPlayer = (defender: PlayerId | ObjectId): PlayerId => defendingPlayerOf(state, defender);
    const blockersFor = (player: PlayerId): CombatCreature[] => {
      let list = blockersOf.get(player);
      if (list === undefined) {
        list = combatCreatures(state, this.cards, player, true, false, true);
        blockersOf.set(player, list);
      }
      return list;
    };

    // Cheap arithmetic to decide which moves are worth a simulation: the
    // damage it would deal, less the attacker if something there can block
    // and kill it. Damage to a player is priced at their life, with the
    // evaluation's bend below `LIFE_DANGER_AT`; to a planeswalker, flat.
    const estimate = (d: AttackerDeclaration): number => {
      const attacker = mine.get(d.attacker);
      if (attacker === undefined) return -Infinity;
      const blockers = blockersFor(defendingPlayer(d.defender)).filter((b) => canBlock(b, attacker));
      const dies = blockers.some((b) => killsAlone(b, attacker));
      const player = state.players[d.defender as PlayerId];
      const unblocked =
        blockers.length > 0
          ? 0
          : player !== undefined
            ? lifeCost(player.life, attacker.damage, w)
            : attacker.damage * w.life;
      return unblocked + attacker.damage - (dies ? creatureValue(attacker, w) : 0);
    };

    // v1's swing is scored first, for the reason v1's move is at a priority
    // window: under a deadline, what has been scored is what can be played,
    // and it is the one alternative worth having in hand. It is compared with
    // the climb's result at the end, which catches attacks that only work
    // together; it costs nothing from the climb's simulation count.
    const fallbackScore = fallback.length > 0 ? timed(budget, () => score(fallback)) : null;

    // A token stack is sent in parts: one token more, the fewest that finish
    // off a planeswalker, or all it has left. Sent whole, thirteen stacked
    // 1/1s went at a five-loyalty planeswalker, eight more than it took, with
    // none kept home (reported from a live game, 2026-10-05).
    const stackSize = (id: ObjectId): number => state.objects[id]?.stackCount ?? 1;
    const sentOf = (current: readonly AttackerDeclaration[], id: ObjectId): number =>
      current.filter((d) => d.attacker === id).reduce((n, d) => n + (d.count ?? stackSize(id)), 0);
    const withMore = (
      current: readonly AttackerDeclaration[],
      attacker: ObjectId,
      defender: PlayerId | ObjectId,
      more: number,
    ): AttackerDeclaration[] => {
      const size = stackSize(attacker);
      const existing = current.find((d) => d.attacker === attacker && d.defender === defender);
      const count = (existing === undefined ? 0 : (existing.count ?? size)) + more;
      return [
        ...current.filter((d) => d !== existing),
        count >= size ? { attacker, defender } : { attacker, defender, count },
      ];
    };
    // Tokens of `attacker` it takes to finish off `defender`, a planeswalker
    // or a battle, counting the damage already sent at it; Infinity at a
    // player.
    const toFinish = (current: readonly AttackerDeclaration[], attacker: ObjectId, defender: PlayerId | ObjectId): number => {
      if (state.players[defender as PlayerId] !== undefined) return Infinity;
      const counters = this.defenderValue(state, defender);
      const sent = current
        .filter((d) => d.defender === defender)
        .reduce((n, d) => n + (mine.get(d.attacker)?.damage ?? 0) * (d.count ?? stackSize(d.attacker)), 0);
      return Math.max(1, Math.ceil((counters - sent) / (mine.get(attacker)?.damage ?? 1)));
    };

    // An attacker already sent, sent at another opponent instead: the climb
    // only ever added attackers, so once every one was aimed at one player a
    // spread between two could never be reached.
    const reaims = (current: readonly AttackerDeclaration[]) =>
      current.flatMap((d) =>
        (legal.defendersFor[d.attacker] ?? [])
          .filter((other) => defendingPlayer(other) !== defendingPlayer(d.defender))
          .map((other) => ({
            next: current.map((x) => (x === d ? { ...d, defender: other } : x)),
            estimate: estimate({ attacker: d.attacker, defender: other }),
          })),
      );

    const keptForTheDraw = standsBeforeTheDraw(state, this.cards, me);
    // One more attacker, or part of a stack, at each defender it may attack.
    const additions = (current: readonly AttackerDeclaration[]) =>
      legal.eligible
        // Not what stands between an empty library and our next draw
        // (`standsBeforeTheDraw`).
        .filter((id) => (mine.get(id)?.damage ?? 0) > 0 && !keptForTheDraw.has(id))
        .flatMap((attacker) => {
          const left = stackSize(attacker) - sentOf(current, attacker);
          if (left <= 0) return [];
          return (legal.defendersFor[attacker] ?? []).flatMap((defender) => {
            const each = estimate({ attacker, defender });
            const finish = toFinish(current, attacker, defender);
            // Smallest first: `hillClimb` keeps the first of equal scores,
            // and a token that adds nothing is better kept home.
            const parts = new Set([1, ...(finish < left ? [finish] : []), left]);
            return [...parts].map((more) => ({
              next: withMore(current, attacker, defender, more),
              estimate: each * Math.min(more, finish),
            }));
          });
        });
    // **A kill, and what's left.** A kill is the attackers it needs and a
    // margin where the player could answer it (`alphaStrike`), and each
    // attacker left over is added only where the simulated result is better for it, the
    // crackback check in every score: at another player it can hurt, or not
    // at all. They were all piled onto the player being killed. Under Smoke,
    // a Zombie deck sent two more creatures at a player with no creature and
    // no untapped land, whom a borrowed Slicer killed alone, and with one
    // untap a turn had nothing home for the same Slicer two turns running (a
    // kept live game, D75RS-3 turn 21, 2026-11-22).
    if (alpha !== null) {
      const [withTheRest] = hillClimb<AttackerDeclaration>(alpha.declaration, additions, score, budget);
      this.lastDecision = audit("attackers", budget);
      return withTheRest;
    }
    // Built one attacker (or part of a stack) at a time, keeping each only if
    // it improves the simulated result, or re-aimed.
    const [built, builtScore] = hillClimb<AttackerDeclaration>(
      [],
      (current) => [...reaims(current), ...additions(current)],
      score,
      budget,
    );
    // **The wide attack.** The climb above adds one attacker at a time, and
    // an attacker that is good only in company never gets in: one 3/3 sent
    // at four untapped blockers is blocked and killed, ten of them have six
    // go through. Token Triumph's bot, with seven 3/3 lifelink Soldiers, a
    // 4/4 commander and two more creatures against four untapped blockers
    // and an opponent on 30, attacked with the commander alone, turn after
    // turn (watched in a bot game, 2026-11-14; rebuilt, that attack ends the
    // turn at 63.5 by this evaluation and everything attacking at 98.2, the
    // opponent on 7). So everything is tried too, each attacker at the
    // defender its estimate likes best, and climbed down from: the attackers
    // that do worst are dropped one at a time while that scores better. The
    // crackback check is in every score, as it is in the climb's.
    //
    // It is taken only if it still beats the built attack against the
    // defenders' own block search (`REAL_BLOCK_SIMULATIONS` each): every
    // score here is against v1's blocks, and the more creatures an attack
    // sends, the more that prediction can be wrong about. World Shaper's bot
    // sent Braids and an Insect token in beside Multani, which v1's blocks
    // let through; v2 double-blocked Braids and ate the token, and the round
    // ended 26 points worse than Multani alone (a judged two-player game,
    // 2026-11-15).
    const wide: AttackerDeclaration[] = legal.eligible
      .filter((id) => (mine.get(id)?.damage ?? 0) > 0)
      .flatMap((attacker) => {
        const defenders = legal.defendersFor[attacker] ?? [];
        if (defenders.length === 0) return [];
        const defender = defenders.reduce((best, d) =>
          estimate({ attacker, defender: d }) > estimate({ attacker, defender: best }) ? d : best,
        );
        return [{ attacker, defender }];
      });
    // An attack scored against the defenders' own block search, once each.
    // Their blocks only (`RealBlocksController`): a whole v2 seated there
    // also casts and activates in the combat it is given, which an attack
    // then pays for and no attack doesn't. And our own seat deciding what
    // the attack asks of it (`selfInRollouts`: an exert, a trigger's target),
    // as it will: with v1 answering those, Glorybringer's exert went
    // elsewhere, a 2/5 flyer blocked it for nothing, and the attack was
    // called off that the real table let through for 4 (a judged game,
    // 2026-11-15: three attacks worse of eleven changed, one of ten with
    // this).
    const defenders = (player: PlayerId): PlayerController | undefined =>
      player === me ? this.selfInRollouts() : new RealBlocksController(player, this.cards, w);
    const realScores = new Map<readonly AttackerDeclaration[], number | null>();
    const real = (attackers: readonly AttackerDeclaration[]): number | null => {
      let value = realScores.get(attackers);
      if (value === undefined) {
        budget.left -= 1;
        value = timed(budget, () => score(attackers, defenders));
        realScores.set(attackers, value);
      }
      return value;
    };
    let [chosen, chosenScore] = [built, builtScore];
    if (wide.length > built.length + 1 && !spent(budget)) {
      const [swing, swingScore] = hillClimb<AttackerDeclaration>(
        wide,
        (current) => current.map((d) => ({ next: current.filter((x) => x !== d), estimate: -estimate(d) })),
        score,
        budget,
      );
      if (swingScore > chosenScore) {
        const realSwing = real(swing);
        const realBuilt = realSwing === null ? null : real(built);
        if (realSwing !== null && realBuilt !== null && realSwing > realBuilt) [chosen, chosenScore] = [swing, swingScore];
      }
    }
    // The deadline stopped the declaration's first simulation in flight, so
    // nothing was scored and the climb never left its start: v1's swing, as
    // every other search falls to v1's answer — not no attack at all, which
    // is what an unscored climb returns.
    if (budget.stalled) {
      this.lastDecision = audit("attackers", budget);
      return fallback;
    }
    let [picked, pickedScore] =
      fallbackScore !== null && fallbackScore > chosenScore ? [fallback, fallbackScore] : [chosen, chosenScore];
    // **A hit that makes mana goes where nothing can block it.** An attacker
    // of the attack picked that something at its defender can block is tried
    // at each player with nothing to block it, where that makes mana we have
    // a card for: both scored against the defenders' own block search, with
    // the second main phase planned from the mana (`secondMain`). Old
    // Gnawbone left the strongest player, whose spider would block it, for
    // the one with a single Goblin on the ground.
    if (manaHome !== null && picked.length > 0 && Number.isFinite(pickedScore) && !spent(budget)) {
      const stoppable = [...picked].sort((x, y) => estimate(x) - estimate(y)).slice(0, REAL_BLOCK_VARIANTS);
      let realBest: number | null | undefined;
      for (const d of stoppable) {
        const attacker = mine.get(d.attacker);
        if (attacker === undefined || !picked.includes(d)) continue;
        if (!blockersFor(defendingPlayer(d.defender)).some((b) => canBlock(b, attacker))) continue;
        for (const to of legal.defendersFor[d.attacker] ?? []) {
          if (to === d.defender || state.players[to as PlayerId] === undefined) continue;
          if (blockersFor(to as PlayerId).some((b) => canBlock(b, attacker))) continue;
          const variant = picked.map((x) => (x === d ? { ...x, defender: to } : x));
          const predicted = timed(budget, () =>
            simulateCombat(state, this.cards, {
              type: "declare-attackers",
              player: me,
              attackers: withRequiredAttackers(variant, legal),
            }),
          );
          if (predicted === null || openManaSources(predicted, this.cards, me) <= manaHome) continue;
          if (realBest === undefined) realBest = real(picked);
          const value = real(variant);
          if (realBest !== null && value !== null && value > realBest) {
            [picked, pickedScore, realBest] = [variant, value, value];
            break;
          }
        }
      }
    }
    // **Checked against the real blocks.** Every score above is against v1's
    // blocks, which are a narrow policy (a kill it survives, a trade up, a
    // gang block that pays, chumps to stay alive); v2's own defenders block
    // differently, and an attacker sent into a block v1 never makes is a
    // creature thrown away (Mentor of the Meek beside Emmara, double-blocked:
    // a watched game, 2026-11-14). So the attack picked is scored once more
    // with each defender seated as its own block search. If that holds up to
    // what was predicted, it is declared. If it doesn't, the same attack with
    // each attacker left out, and no attack, are scored the same way, and the
    // best of them is declared. Only where a defender has something to block
    // with; `docs/plans/bot-next-steps.md`, step 1a.
    //
    // **And the same attack at each other player** (2026-12-22): what stops
    // it is the blocks of the player it was sent at. Y'shtola went at a
    // player with nine creatures to block with, whom v1's blocks let 15
    // through to, and lost to one chump of them, beside a player with none
    // untapped; a lifelinker carrying a sword stayed home for the double
    // block one player had, beside another who had no good one. Then whoever
    // was left home may join, on what v1's blocks say, if the attack is still
    // the better for it against the real ones. (XTP2N-7 turn 22, URAJ2-2 turn
    // 19: people's turns judged blind.)
    //
    // **And with those left home** (2026-12-28). The climb adds nobody once the
    // blocks it imagines give it what it wants: four attackers read as the game,
    // Black Widow stayed home as she added nothing to it, and the real blocks
    // left the player on 16 (CHU9L-1 turn 38). So each of them at a player
    // already attacked, and all of them at once, before anyone is taken out.
    // They were the better attack at 12 of 103 kept turns that left somebody
    // able at home. Only for what a card is worth (`WORTH_JOINING`).
    const blockable = picked.some((d) => blockersFor(defendingPlayer(d.defender)).length > 0);
    if (picked.length > 0 && blockable && Number.isFinite(pickedScore)) {
      const realPicked = real(picked);
      if (realPicked !== null && realPicked < pickedScore - REAL_BLOCK_SLACK) {
        let bestReal = realPicked;
        const first = picked;
        const weakest = [...first].sort((x, y) => estimate(x) - estimate(y)).slice(0, REAL_BLOCK_VARIANTS);
        const without = weakest.map((d) => first.filter((x) => x !== d));
        // The same attack without those it was the death of, asked about first:
        // "nothing" is, and with the time gone after that Wilhelt's four 6/6s
        // stayed home from a Hill Giant and a Bears each (2026-12-31).
        const met = realEnds.get(first);
        const lived = met === undefined ? first : first.filter((d) => met.objects[d.attacker]?.zone === "battlefield");
        const survivors = lived.length > 0 && lived.length < first.length ? [[...lived]] : [];
        const allowed = (d: AttackerDeclaration, to: PlayerId): boolean =>
          d.defender !== to && (legal.defendersFor[d.attacker] ?? []).includes(to);
        const elsewhere = others.flatMap((to) => {
          const open = weakest.filter((d) => {
            const attacker = mine.get(d.attacker);
            return attacker !== undefined && allowed(d, to) && !blockersFor(to).some((b) => canBlock(b, attacker));
          });
          return [
            ...(first.some((d) => allowed(d, to)) ? [first.map((d) => (allowed(d, to) ? { ...d, defender: to } : d))] : []),
            ...(first.length > 1 ? open.map((d) => first.map((x) => (x === d ? { ...x, defender: to } : x))) : []),
          ];
        });
        // Those left home, each at the one it likes best of those attacked.
        const attacked = [...new Set(first.map((d) => d.defender))];
        const home = legal.eligible.flatMap((attacker) => {
          const left = stackSize(attacker) - sentOf(first, attacker);
          if (left <= 0 || (mine.get(attacker)?.damage ?? 0) <= 0 || keptForTheDraw.has(attacker)) return [];
          const able = attacked
            .filter((to) => (legal.defendersFor[attacker] ?? []).includes(to))
            .map((defender) => ({ attacker, defender, left, likes: estimate({ attacker, defender }) }));
          return able.length === 0 ? [] : [able.reduce((a, b) => (b.likes > a.likes ? b : a))];
        });
        const joinedBy = (more: typeof home): AttackerDeclaration[] =>
          more.reduce((sum, { attacker, defender, left }) => withMore(sum, attacker, defender, left), [...first]);
        // One whose own {T} it would use up (Llanowar Elves) only for the win.
        const idle = home.filter(({ attacker }) => mine.get(attacker)?.keywords.has("vigilance") === true || !tapsForMore(state, this.cards, attacker));
        const everyone = idle.length < home.length ? joinedBy(home) : null;
        const withMoreOfUs = [
          ...(everyone === null ? [] : [everyone]),
          ...(idle.length > 1 ? [joinedBy(idle)] : []),
          ...[...idle].sort((x, y) => y.likes - x.likes).slice(0, REAL_BLOCK_VARIANTS).map((one) => joinedBy([one])),
        ];
        let joined: { readonly attack: AttackerDeclaration[]; readonly value: number } | null = null;
        for (const variant of [[], ...survivors, ...withMoreOfUs, ...without, ...elsewhere]) {
          const value = real(variant);
          if (value === null) continue;
          if (!withMoreOfUs.includes(variant)) {
            if (value > bestReal) [picked, bestReal] = [variant, value];
          } else if (value > (joined?.value ?? -Infinity) && (variant !== everyone || wonThisTurn(value, state.turn.number))) {
            joined = { attack: variant, value };
          }
        }
        if (joined !== null && joined.value > bestReal + WORTH_JOINING) [picked, bestReal] = [joined.attack, joined.value];
        if (elsewhere.includes(picked as AttackerDeclaration[]) && !spent(budget)) {
          const [joined] = hillClimb<AttackerDeclaration>(picked, additions, score, budget);
          const value = joined.length > picked.length ? real(joined) : null;
          if (value !== null && value > bestReal) [picked, bestReal] = [joined, value];
        }
      }
    }
    // **A tie goes to the attack.** In a duel a point of damage is worth just
    // what a creature that could hold off an attack is (`life`,
    // `untappedCreatures`), and that counts each of ours whatever they have to
    // attack with. So a one-power flier stayed home beside three more blockers
    // than their one creature called for: a Ledger Shredder and four Faeries
    // on six turns of 301 (kept games, 2026-12-28). Each creature nothing
    // there can block joins where the attack scores no worse with it and those
    // left at home are one more than enough (`coversEveryAttacker`), the swing
    // back in every score. Not on the last of our life, where a blocker is
    // worth more than the count says, nor one whose own {T} ability it would
    // use up. Where the opponent has nothing at all to block with and nobody
    // goes, the search asked next counts every point (`attackersSearched`).
    // With more opponents a point of damage at one of them is worth less, and
    // there is no such tie.
    const duel = others.length === 1 && !(picked.length === 0 && blockersFor(others[0]!).length === 0);
    if (duel && !deadAnyway && !inDanger && (state.players[me]?.life ?? 0) > LIFE_DANGER_AT) {
      const free = legal.eligible.flatMap((attacker) => {
        const creature = mine.get(attacker);
        if (creature === undefined || creature.damage <= 0 || keptForTheDraw.has(attacker)) return [];
        if (sentOf(picked, attacker) >= stackSize(attacker)) return [];
        if (!creature.keywords.has("vigilance") && tapsForMore(state, this.cards, attacker)) return [];
        return (legal.defendersFor[attacker] ?? [])
          .filter((to) => state.players[to as PlayerId] !== undefined && !blockersFor(to as PlayerId).some((b) => canBlock(b, creature)))
          .map((defender) => ({ attacker, defender }));
      });
      let level = free.length === 0 || spent(budget) ? null : timed(budget, () => score(picked));
      for (const { attacker, defender } of free.slice(0, FREE_HITS_TRIED)) {
        if (level === null || spent(budget)) break;
        const left = stackSize(attacker) - sentOf(picked, attacker);
        if (left <= 0) continue;
        const joined = withMore(picked, attacker, defender, left);
        const tapped = joined.filter((d) => mine.get(d.attacker)?.keywords.has("vigilance") !== true);
        if (!coversEveryAttacker(sentAway(state, tapped), this.cards, me)) continue;
        const value = timed(budget, () => score(joined));
        if (value !== null && value >= level - TIE) [picked, level] = [joined, value];
      }
    }
    this.lastDecision = audit("attackers", budget);
    return picked;
  }

  declareBlockers(view: ControllerView): readonly BlockerDeclaration[] {
    return this.onClock(view.state, () => withTrackRecordEvidence(view.state, () => this.declareBlockersSearched(view)));
  }

  private declareBlockersSearched(view: ControllerView): readonly BlockerDeclaration[] {
    const legal = view
      .legalActions()
      .find((o): o is DeclareBlockersLegal => o.kind === "declare-blockers");
    const fallback = super.declareBlockers(view);
    if (legal === undefined || legal.eligible.length === 0) return fallback;
    const state = view.state;
    const me = this.playerId;
    const w = this.weights;

    // To the end of combat — or, under a deep horizon, on to it: a trade
    // that looks even when the combat ends can cost the attack that wins
    // next turn.
    // The declarations scored that left us out of the game (`wideBlock`).
    const diedWith = new WeakSet<readonly BlockerDeclaration[]>();
    const score = (blocks: readonly BlockerDeclaration[]): number | null => {
      const action: Action = { type: "declare-blockers", player: me, blocks };
      const after = isDeepHorizon(this.horizon)
        ? simulateAction(state, this.cards, action, this.horizon, this.rollout, this.selfInPriorityRollouts(view.state))
        : simulateCombat(state, this.cards, action, undefined, true);
      if (after === null) return null;
      if (after.players[me]?.hasLost === true) diedWith.add(blocks);
      return evaluateState(after, this.cards, me, w);
    };

    const creatures = new Map<ObjectId, CombatCreature>();
    for (const player of state.turnOrder) {
      for (const c of combatCreatures(state, this.cards, player, false, false, true)) creatures.set(c.id, c);
    }
    // No damage destroys an indestructible creature (rule 702.12b).
    const lasts = (c: CombatCreature): boolean => c.keywords.has("indestructible");

    // Everything attacking us, our planeswalkers or a battle we protect (rule
    // 310.9d), as if unblocked — what a block's stopped damage comes off the
    // end of.
    const hitsUs = (id: ObjectId): boolean => {
      const target = state.objects[id]?.attacking ?? null;
      return target !== null && defendingPlayerOf(state, target) === me;
    };
    let incoming = 0;
    for (const c of creatures.values()) {
      if (hitsUs(c.id)) incoming += c.damage * (c.keywords.has("double-strike") ? 2 : 1);
    }
    const life = state.players[me].life;
    // What taking `damage` of it costs the evaluation: the life, and what the
    // boards that could come at us next make of the life left (`threatRise`).
    const pressing = playerFeatures(state, this.cards, me, true, w.landCap).threat;
    const taking = (damage: number): number => lifeCost(life, damage, w) + w.threat * threatRise(life, damage, pressing);

    // Cheap arithmetic to decide which moves are worth a simulation: the damage
    // a block stops, plus the attacker if the blockers kill it, less each
    // blocker the attacker kills. Stopped damage is priced as the last of
    // what's coming in, with the evaluation's bend below `LIFE_DANGER_AT`, so
    // at 8 life a block that keeps us out of single digits ranks high.
    const estimate = (move: readonly BlockerDeclaration[]): number => {
      const attacker = creatures.get(move[0].attacker);
      const blockers = move.map((b) => creatures.get(b.blocker));
      if (attacker === undefined || blockers.some((b) => b === undefined)) return -Infinity;
      const damage = attacker.damage * (attacker.keywords.has("double-strike") ? 2 : 1);
      // A trampler is held back only by what's lethal to the blockers.
      const holds = blockers.reduce((sum, b) => sum + (b?.lethal ?? 0), 0) * (attacker.times ?? 1);
      const stopped = attacker.keywords.has("trample") ? Math.min(damage, holds) : damage;
      const power = blockers.reduce((sum, b) => sum + (b?.damage ?? 0), 0);
      let value = taking(incoming) - taking(Math.max(0, incoming - stopped));
      if (!lasts(attacker) && (power >= attacker.lethal || blockers.some((b) => b?.keywords.has("deathtouch")))) {
        value += creatureValue(attacker, w);
      }
      // The attacker's damage kills what it can of the blockers, the most
      // valuable first, as its controller would assign it — a 4/4 double
      // blocked by two 3/3s kills one of them, not both.
      let left = damage;
      const deathtouch = attacker.keywords.has("deathtouch");
      const byValue = blockers
        .filter((b): b is CombatCreature => b !== undefined && !lasts(b))
        .sort((x, y) => creatureValue(y, w) - creatureValue(x, w));
      for (const b of byValue) {
        const needs = deathtouch ? 1 : b.lethal;
        if (left < needs) continue;
        left -= needs;
        value -= creatureValue(b, w);
      }
      return value;
    };

    // A move adds one blocker — or, against menace, two at once, since one
    // alone is illegal — or takes one block back, so a climb that starts from
    // v1's blocks can undo a chump it didn't need.
    // A compacted token stack is one entry standing for `copies` blockers
    // (rule 509.1a: each token blocks on its own), so it stays free until
    // every token is declared, and each block names one of them. Counted as
    // one blocker, a stack of ten Soldiers blocked one attacker of seventeen.
    const tokensOf = new Map(legal.eligible.map((e) => [e.blocker, e.copies ?? 1]));
    const one = (blocker: ObjectId, attacker: ObjectId): BlockerDeclaration =>
      (tokensOf.get(blocker) ?? 1) > 1 ? { blocker, attacker, count: 1 } : { blocker, attacker };
    // **Creatures alike in everything a combat reads are one choice.** Five
    // Rat tokens attacking are five attackers and one decision, and a round
    // simulates only its likeliest eight moves: with a Scute Swarm able to
    // trade for each Rat, all eight were that trade, each a point of Bastion
    // of Remembrance's drain for the point of damage it stopped, and the
    // chump on the 2/2 beside them, 43 points better than no block, was never
    // tried: 9 life to 1 with 31 creatures untapped, and dead to the next
    // drain (an EDHREC Bracket 1 average deck, 2026-12-19). A creature with
    // anything attached is like no other.
    const attached = new Set<ObjectId>();
    for (const id of state.zones.shared.battlefield) {
      const on = state.objects[id]?.attachedTo ?? null;
      if (on !== null) attached.add(on);
    }
    const alikeMemo = new Map<ObjectId, string>();
    const alike = (id: ObjectId): string => {
      let known = alikeMemo.get(id);
      if (known === undefined) {
        const object = state.objects[id];
        const c = creatures.get(id);
        known =
          object === undefined || c === undefined || attached.has(id)
            ? id
            : [
                object.controller,
                printedCardName(object),
                rulesTextName(object),
                object.isToken ? "token" : "card",
                c.isCommander ? "commander" : "",
                c.power,
                c.toughness,
                c.damage,
                c.lethal,
                [...c.keywords].sort().join(","),
                JSON.stringify(object.counters),
                String(object.attacking ?? ""),
              ].join("|");
        alikeMemo.set(id, known);
      }
      return known;
    };
    // A declaration with every creature named by what it is alike to: two
    // that read the same are the same blocks. An attacking stack's tokens
    // each take the blocks that name them (`attackerMember`), or one each.
    const shapeOf = (blocks: readonly BlockerDeclaration[]): string => {
      const groups = new Map<string, Map<string, number>>();
      const lone: string[] = [];
      for (const b of blocks) {
        const count = b.count ?? tokensOf.get(b.blocker) ?? 1;
        if (b.attackerMember === undefined && (legal.attackerTokens?.[b.attacker] ?? 1) > 1) {
          lone.push(`${alike(b.attacker)}<${alike(b.blocker)}*${count}`);
          continue;
        }
        const key = `${b.attacker}#${b.attackerMember ?? ""}`;
        const on = groups.get(key) ?? new Map<string, number>();
        on.set(alike(b.blocker), (on.get(alike(b.blocker)) ?? 0) + count);
        groups.set(key, on);
      }
      const shapes = [...groups].map(([key, on]) => {
        const attacker = key.slice(0, key.indexOf("#")) as ObjectId;
        const blockers = [...on].map(([blocker, count]) => `${blocker}*${count}`).sort();
        return `${alike(attacker)}<${blockers.join("+")}`;
      });
      return [...shapes, ...lone].sort().join(";");
    };
    const neighbours = (current: readonly BlockerDeclaration[]) => {
      const out: { next: BlockerDeclaration[]; estimate: number }[] = [];
      const declared = new Map<ObjectId, number>();
      for (const b of current) {
        declared.set(b.blocker, (declared.get(b.blocker) ?? 0) + (b.count ?? tokensOf.get(b.blocker) ?? 1));
      }
      const free = legal.eligible.filter((e) => (declared.get(e.blocker) ?? 0) < (e.copies ?? 1));
      // "Can't be blocked by more than one creature": one blocker, never a
      // second (Challenger Troll).
      const single = new Set(legal.singleBlockerAttackers ?? []);
      const blockedNow = new Set(current.map((b) => b.attacker));
      // Kept by what the attacker is alike to: five Rat tokens are one
      // attacker to try a first block on, not the four tried.
      const fresh = new Map<string, { next: BlockerDeclaration[]; estimate: number }>();
      for (const entry of free) {
        for (const attacker of entry.canBlock) {
          if (legal.menaceAttackers.includes(attacker)) continue;
          if (single.has(attacker) && blockedNow.has(attacker)) continue;
          // One token of a stack per move (see v1's `declareBlockers`).
          const move = [one(entry.blocker, attacker)];
          const found = { next: [...current, ...move], estimate: estimate(move) };
          out.push(found);
          if (!blockedNow.has(attacker) && found.estimate > (fresh.get(alike(attacker))?.estimate ?? -Infinity)) {
            fresh.set(alike(attacker), found);
          }
        }
      }
      // The best block on each attacker nobody blocks yet is tried whatever
      // ranks above it: what it is worth is mostly the damage it stops, which
      // the arithmetic prices as the last of what comes in and the simulation
      // by what is left to live on. Ranked by the arithmetic alone, eleven
      // ways of piling more blockers onto a 6/5 were tried and a 6/6 flier
      // went unblocked, 14 life to 8 (`bot:judge --kind blocks`, 2026-12-16).
      for (const found of [...fresh.values()].sort((a, b) => b.estimate - a.estimate).slice(0, FRESH_BLOCKS)) {
        found.estimate += TRIED_FIRST;
      }
      for (const attacker of legal.menaceAttackers) {
        // A pair is too few for "except by three or more" (Pathrazer).
        if (single.has(attacker) || legal.minBlockers?.[attacker] !== undefined) continue;
        const able = free.filter((e) => e.canBlock.includes(attacker));
        let pairs = 0;
        for (let i = 0; i < able.length && pairs < MAX_MENACE_PAIRS; i += 1) {
          for (let j = i + 1; j < able.length && pairs < MAX_MENACE_PAIRS; j += 1) {
            const move = [one(able[i].blocker, attacker), one(able[j].blocker, attacker)];
            out.push({ next: [...current, ...move], estimate: estimate(move) });
            pairs += 1;
          }
        }
      }
      // Two blockers onto one attacker that neither kills alone: added one at
      // a time, the first is just a creature lost, so the climb never got to
      // the second (two 3/3s let a 4/4 through rather than trade one for it).
      const blocked = new Set(current.map((b) => b.attacker));
      const attackersHere = new Set(free.flatMap((e) => e.canBlock));
      for (const attacker of attackersHere) {
        if (blocked.has(attacker) || legal.menaceAttackers.includes(attacker) || single.has(attacker)) continue;
        const target = creatures.get(attacker);
        if (target === undefined) continue;
        const able = free.filter((e) => {
          const b = creatures.get(e.blocker);
          return e.canBlock.includes(attacker) && b !== undefined && !killsAlone(b, target);
        });
        let pairs = 0;
        for (let i = 0; i < able.length && pairs < MAX_GANG_PAIRS; i += 1) {
          for (let j = i + 1; j < able.length && pairs < MAX_GANG_PAIRS; j += 1) {
            const x = creatures.get(able[i].blocker);
            const y = creatures.get(able[j].blocker);
            if (x === undefined || y === undefined || x.damage + y.damage < target.lethal) continue;
            const move = [one(able[i].blocker, attacker), one(able[j].blocker, attacker)];
            out.push({ next: [...current, ...move], estimate: estimate(move) });
            pairs += 1;
          }
        }
        // And three where no two are enough: three Guardian Lions (1/6) let
        // a 5/3 through with one block where all three kill it and live (a
        // probe, 2026-12-11).
        if (pairs > 0) continue;
        let triples = 0;
        for (let i = 0; i < able.length && triples < MAX_GANG_PAIRS; i += 1) {
          for (let j = i + 1; j < able.length && triples < MAX_GANG_PAIRS; j += 1) {
            for (let k = j + 1; k < able.length && triples < MAX_GANG_PAIRS; k += 1) {
              const x = creatures.get(able[i].blocker);
              const y = creatures.get(able[j].blocker);
              const z = creatures.get(able[k].blocker);
              if (x === undefined || y === undefined || z === undefined || x.damage + y.damage + z.damage < target.lethal) continue;
              const move = [one(able[i].blocker, attacker), one(able[j].blocker, attacker), one(able[k].blocker, attacker)];
              out.push({ next: [...current, ...move], estimate: estimate(move) });
              triples += 1;
            }
          }
        }
      }
      // A block that doesn't kill its attacker, topped up to one that does:
      // one more blocker, or two. The climb starts from v1's blocks, and
      // with one Guardian Lions already on the 5/3 no pair or triple was
      // tried for it, an attacker already blocked (the probe above).
      for (const attacker of blocked) {
        if (single.has(attacker)) continue;
        const target = creatures.get(attacker);
        if (target === undefined) continue;
        const on = current.filter((b) => b.attacker === attacker);
        const dealt = on.reduce((sum, b) => sum + (creatures.get(b.blocker)?.damage ?? 0), 0);
        if (dealt >= target.lethal) continue;
        const able = free.filter((e) => e.canBlock.includes(attacker) && !on.some((b) => b.blocker === e.blocker));
        let added = 0;
        for (let i = 0; i < able.length && added < MAX_GANG_PAIRS; i += 1) {
          const x = creatures.get(able[i].blocker)?.damage ?? 0;
          if (dealt + x >= target.lethal) {
            const move = [one(able[i].blocker, attacker)];
            out.push({ next: [...current, ...move], estimate: estimate(move) });
            added += 1;
            continue;
          }
          for (let j = i + 1; j < able.length && added < MAX_GANG_PAIRS; j += 1) {
            const y = creatures.get(able[j].blocker)?.damage ?? 0;
            if (dealt + x + y < target.lethal) continue;
            const move = [one(able[i].blocker, attacker), one(able[j].blocker, attacker)];
            out.push({ next: [...current, ...move], estimate: estimate(move) });
            added += 1;
          }
        }
      }
      for (const attacker of new Set(current.map((b) => b.attacker))) {
        const move = current.filter((b) => b.attacker === attacker);
        out.push({
          next: current.filter((b) => b.attacker !== attacker),
          estimate: -estimate(move),
        });
      }
      // **One blocker traded for another, or sent to another attacker.** A
      // step of its own, since through no block at all it goes by way of the
      // damage taken: v1 put a Vein Ripper about to die on a Combat Celebrant,
      // no block scored worse than losing it, and the Darksteel Angel beside
      // it, 14 points better, was never asked (the user's Liliana game,
      // 352VY-1 turn 30, 2026-12-15). Only of a block that names one creature;
      // a stack's tokens are alike.
      for (const was of current) {
        if ((tokensOf.get(was.blocker) ?? 1) > 1) continue;
        const beside = current.filter((b) => b !== was && b.attacker === was.attacker);
        const now = estimate([was, ...beside]);
        const others = current.filter((b) => b !== was);
        // And one of several taken off the attacker they share, the rest
        // staying: a double block could only be called off whole.
        if (beside.length > 0) out.push({ next: others, estimate: estimate(beside) - now });
        for (const entry of free) {
          if (entry.blocker === was.blocker || !entry.canBlock.includes(was.attacker)) continue;
          const instead = one(entry.blocker, was.attacker);
          out.push({ next: [...others, instead], estimate: estimate([instead, ...beside]) - now });
        }
        if (legal.menaceAttackers.includes(was.attacker)) continue;
        for (const attacker of legal.eligible.find((e) => e.blocker === was.blocker)?.canBlock ?? []) {
          if (attacker === was.attacker || single.has(attacker)) continue;
          const there = others.filter((b) => b.attacker === attacker);
          if (there.length === 0 && legal.menaceAttackers.includes(attacker)) continue;
          const moved = one(was.blocker, attacker);
          const joined = estimate([moved, ...there]) - (there.length > 0 ? estimate(there) : 0);
          out.push({ next: [...others, moved], estimate: joined + (beside.length > 0 ? estimate(beside) : 0) - now });
        }
      }
      // One move for each shape (`shapeOf`), the likeliest of those alike.
      const distinct = new Map<string, { next: BlockerDeclaration[]; estimate: number }>();
      for (const move of out) {
        const shape = shapeOf(move.next);
        const kept = distinct.get(shape);
        if (kept === undefined || move.estimate > kept.estimate) distinct.set(shape, move);
      }
      return [...distinct.values()];
    };

    const budget = this.budget(this.maxSimulations, 1);
    // **Every way to block, where there are few of them.** Added up first
    // (`blocksWorth`), and the likeliest dozen or so played out after v1's,
    // which is the search's one baseline.
    const taken = state.players[me].commanderDamageTaken;
    const board: BlockBoard = {
      creatures,
      isToken: (id) => state.objects[id]?.isToken === true,
      lasts,
      bodyWorth: (c) => creatureValue(c, w),
      incoming,
      taking,
      commanderCost: (attacker, damage) =>
        creatures.get(attacker)?.isCommander === true ? commanderDamageCost(taken, attacker, damage, w) : 0,
    };
    const every = everyBlock(legal, one, shapeOf, EVERY_BLOCK);
    if (every !== null) {
      const first = shapeOf(fallback);
      const ranked = every
        .filter(({ shape }) => shape !== first)
        .map(({ blocks }) => ({ blocks, worth: blocksWorth(board, blocks) }))
        .sort((a, b) => b.worth - a.worth)
        .slice(0, BLOCKS_TRIED);
      budget.left -= 1;
      let found: readonly BlockerDeclaration[] = fallback;
      let foundScore = timed(budget, () => score(fallback)) ?? -Infinity;
      for (const { blocks } of ranked) {
        if (spent(budget)) break;
        budget.left -= 1;
        const value = timed(budget, () => score(blocks));
        if (value !== null && value > foundScore + TIE) [found, foundScore] = [blocks, value];
      }
      this.lastDecision = audit("blockers", budget);
      return found;
    }

    // Past that, built a step at a time, from the best of a few places to
    // start: v1's blocks, the baseline, which already chump when facing lethal
    // (a position a one-blocker-at-a-time climb from nothing can't get out of
    // when no single chump is enough by itself), and those the sums alone
    // build from v1's, from none and from the widest (`blocksBySums`).
    let from: readonly BlockerDeclaration[] = fallback;
    budget.left -= 1;
    let fromScore = timed(budget, () => score(fallback)) ?? -Infinity;
    const begun = new Set([shapeOf(fallback)]);
    for (const start of [fallback, [], this.wideBlock(legal, creatures, w)]) {
      if (spent(budget)) break;
      const blocks = blocksBySums(board, legal, one, alike, start);
      const shape = shapeOf(blocks);
      if (begun.has(shape)) continue;
      begun.add(shape);
      budget.left -= 1;
      const value = timed(budget, () => score(blocks));
      if (value !== null && value > fromScore + TIE) [from, fromScore] = [blocks, value];
    }
    let [built, builtScore] = hillClimb(from, neighbours, score, budget);
    // The climb ends where no one step helps, so v1's own blocks are climbed
    // from too.
    if (from !== fallback && !spent(budget)) {
      const [other, otherScore] = hillClimb(fallback, neighbours, score, budget);
      if (otherScore > builtScore + TIE) [built, builtScore] = [other, otherScore];
    }
    // The wide block, when the blocks built one at a time still lose the
    // game: every attacker a blocker can take, taken. One block more leaves
    // us just as dead until enough are made, so the climb never gets there —
    // seventeen 2/2s into ten 1/1 lifelink Soldiers at 12 life needs eight
    // of them blocking, each gaining a life, before any of it shows (a
    // watched game, 2026-11-15). The same shape as the wide attack.
    //
    // Tried whenever it is a different declaration, not only a longer one:
    // five blockers each on a 1/1 Warrior they kill, and a 17/17 Yahenni
    // through for the game at 16 life, is as many blocks as the wide one
    // makes, on the wrong attackers. Taking a block off is just as dead and
    // putting it on Yahenni is a second step, so the climb never moved one
    // (found by `bot:losses`, 2026-11-15).
    let best = built;
    if (diedWith.has(built) && !budget.stalled) {
      const wide = this.wideBlock(legal, creatures, w);
      const same =
        wide.length === built.length &&
        wide.every((b) => built.some((x) => x.blocker === b.blocker && x.attacker === b.attacker && x.count === b.count));
      if (wide.length > 0 && !same) {
        // Scored even with the count spent: it is the one start that may live.
        budget.left = Math.max(budget.left, 1);
        const [swung, swungScore] = hillClimb(wide, neighbours, score, budget);
        if (swungScore > builtScore && !diedWith.has(swung)) best = swung;
      }
    }
    this.lastDecision = audit("blockers", budget);
    return best;
  }

  /**
   * Every attacker blocked that can be, the ones dealing the most first, each
   * by the least valuable creature able to block it, one token of a stack at
   * a time. Menace attackers and declarations with rules of their own (a cap
   * on blockers, a tax, blockers that need company, all-or-none) are left to
   * the climb: the engine refuses a declaration that breaks one, and a
   * refused start scores nothing.
   */
  private wideBlock(
    legal: DeclareBlockersLegal,
    creatures: ReadonlyMap<ObjectId, CombatCreature>,
    w: EvalWeights,
  ): BlockerDeclaration[] {
    if (legal.blockMost !== undefined || legal.blockTax !== undefined || legal.blockCompany !== undefined) return [];
    const left = new Map(legal.eligible.map((e) => [e.blocker, e.copies ?? 1]));
    const skipped = new Set<ObjectId>([...legal.menaceAttackers, ...(legal.blockedByAll ?? [])]);
    const worth = (id: ObjectId): number => {
      const c = creatures.get(id);
      return c === undefined ? Infinity : creatureValue(c, w);
    };
    const attackers = [...new Set(legal.eligible.flatMap((e) => e.canBlock))]
      .filter((a) => !skipped.has(a) && (creatures.get(a)?.damage ?? 0) > 0)
      .sort((x, y) => (creatures.get(y)?.damage ?? 0) - (creatures.get(x)?.damage ?? 0));
    const blocks: BlockerDeclaration[] = [];
    for (const attacker of attackers) {
      const able = legal.eligible
        .filter((e) => (left.get(e.blocker) ?? 0) > 0 && e.canBlock.includes(attacker))
        .sort((x, y) => worth(x.blocker) - worth(y.blocker))[0];
      if (able === undefined) continue;
      left.set(able.blocker, (left.get(able.blocker) ?? 0) - 1);
      blocks.push((able.copies ?? 1) > 1 ? { blocker: able.blocker, attacker, count: 1 } : { blocker: able.blocker, attacker });
    }
    // What's left goes onto the tramplers, the one dealing the most first:
    // a trampler's damage past its blockers is what their toughness doesn't
    // soak (rule 702.19c), so each more blocker is life kept. One chump on
    // a 22/10 trampler at 12 life let 21 through; all five blockers, 11
    // toughness, kept us on 1 (kept game 4FW2C-1, turn 29, 2026-12-07).
    const tramplers = attackers.filter((a) => creatures.get(a)?.keywords.has("trample") === true);
    for (const entry of legal.eligible) {
      let copies = left.get(entry.blocker) ?? 0;
      const attacker = tramplers.find((a) => entry.canBlock.includes(a));
      if (attacker === undefined || legal.singleBlockerAttackers?.includes(attacker) === true) continue;
      while (copies > 0) {
        copies -= 1;
        blocks.push((entry.copies ?? 1) > 1 ? { blocker: entry.blocker, attacker, count: 1 } : { blocker: entry.blocker, attacker });
      }
      left.set(entry.blocker, 0);
    }
    return blocks;
  }

  /**
   * Attack for the kill when some opponent is dead through their best
   * blocks — as many opponents as the attackers can kill at once. Each order
   * of the killable opponents is tried (at most six, at four players), each
   * taking the fewest attackers its kill needs from what the ones before it
   * left: sending everything at the first opponent in reach killed one player
   * when the same creatures, split, killed two. Killing one player doesn't
   * end a multiplayer game, so a plan still has to leave us alive to the
   * crackback of whoever survives it; the most kills that does is played,
   * with a margin against a trick at each player being killed who could
   * still answer (`marginFor`: enough more attackers that the kill survives
   * losing its biggest), unless keeping them home is what survives. `all`
   * says whether the plan kills everyone, and then everything goes.
   */
  private alphaStrike(
    state: GameState,
    legal: DeclareAttackersLegal,
    deadAnyway: boolean,
    grown: boolean,
    cautious: boolean,
    budget: SearchBudget,
    /** Dead whatever stays home, but not to every opponent, or not to the
     * last point of life: whether the board after an attack is dead to one
     * it lived through before, or dead outright where holding back wasn't
     * (the attack decision's `loses`). Left out, a kill is taken as it comes. */
    diesSooner?: (after: GameState) => boolean,
    /** For each opponent, the board everything we have attacking them comes to
     * once its triggers have resolved ({@link attackedBoards}): the attackers'
     * numbers, their blockers and their life are read there, and a plan is
     * held to the board it makes itself. */
    triggered?: ReadonlyMap<PlayerId, GameState>,
    /** Those boards count the open mana put into our pumps (`pumps.ts`), and
     * so does each plan played out. */
    pumps = false,
  ): { readonly declaration: AttackerDeclaration[]; readonly all: boolean; readonly kills: number; readonly killed: readonly PlayerId[] } | null {
    const me = this.playerId;
    // Every token of a compacted stack is its own attacker here, cloned so
    // the sets below tell the copies apart (`combatCreatures` lists one
    // object once per token): deduped by id, a stack of ten 1/1s was one
    // 1/1, and the Mardu autopsy saw ten tokens sent at a player on 40 while
    // the one on 8 had nothing to block with.
    const mine = combatCreatures(state, this.cards, me, false, false, true)
      .filter((c) => c.damage > 0 && legal.eligible.includes(c.id))
      .map((c) => ({ ...c }));
    const stackSize = (id: ObjectId): number => state.objects[id]?.stackCount ?? 1;
    // Units sent at defenders, as declarations: one entry per stack and
    // defender, with a `count` unless it's every token of the stack.
    const declare = (units: readonly { readonly c: CombatCreature; readonly defender: PlayerId }[]): AttackerDeclaration[] => {
      const groups = new Map<string, { attacker: ObjectId; defender: PlayerId; count: number }>();
      for (const { c, defender } of units) {
        const key = `${c.id}>${defender}`;
        const group = groups.get(key) ?? { attacker: c.id, defender, count: 0 };
        group.count += 1;
        groups.set(key, group);
      }
      return [...groups.values()].map(({ attacker, defender, count }) =>
        count >= stackSize(attacker) ? { attacker, defender } : { attacker, defender, count },
      );
    };
    const living = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost);
    const blockersOf = new Map(
      living.map((p) => [p, combatCreatures(state, this.cards, p, true, false, true)] as const),
    );
    const boardOf = (defender: PlayerId): GameState => triggered?.get(defender) ?? state;
    if (triggered !== undefined) {
      for (const [p, board] of triggered) blockersOf.set(p, combatCreatures(board, this.cards, p, true, false, true));
    }
    // Each attacker as it is on that board, its own trigger's power in it.
    const grownAt = new Map(
      [...(triggered ?? [])].map(([p, board]) => [p, new Map(combatCreatures(board, this.cards, me, false, false, true).map((c) => [c.id, c]))] as const),
    );
    const asSent = (c: CombatCreature, defender: PlayerId): CombatCreature => {
      const there = grownAt.get(defender)?.get(c.id);
      return there === undefined ? c : { ...there, attackBonus: 0 };
    };
    const kills = (defender: PlayerId, attackers: readonly CombatCreature[], blockers: readonly CombatCreature[]): boolean =>
      attackKills(boardOf(defender), this.cards, defender, attackers.map((c) => asSent(c, defender)), blockers);
    const canAttack = (c: CombatCreature, defender: PlayerId): boolean =>
      (legal.defendersFor[c.id] ?? []).includes(defender);
    // The mana an attack tax asks for them (rule 508.1h: Ghostly Prison), and
    // what we have for it: counted without, a player at 9 behind a Propaganda
    // was dead to six creatures with the mana for two of them, and two went.
    const taxed = (c: CombatCreature, defender: PlayerId): number => taxOn(legal, c.id, defender);
    const taxOf = (attackers: readonly CombatCreature[], defender: PlayerId): number =>
      attackers.reduce((sum, c) => sum + taxed(c, defender), 0);
    const purse = legal.attackTax?.budget ?? 0;
    // The attackers of `pool` that kill `defender` through their best blocks
    // spending the least damage, so as much as possible is left for the next
    // opponent: 3+3 on one opponent at 5 leaves 2+2 short of the other, where
    // 3+2 and 3+2 kill both. With `exact`, every subset of a small pool is
    // tried; otherwise it takes the biggest first until it's lethal, then
    // drops each one, smallest first, that it stays lethal without. `null`
    // when all of them don't, or all that `mana` pays the tax for: those that
    // nothing there can block first, where it doesn't pay for everyone.
    const killWith = (
      defender: PlayerId,
      pool: readonly CombatCreature[],
      mana: number,
      exact = false,
    ): CombatCreature[] | null => {
      const blockers = blockersOf.get(defender) ?? [];
      const lethal = (attackers: readonly CombatCreature[]): boolean => kills(defender, attackers, blockers);
      const able = pool.filter((c) => canAttack(c, defender)).sort((a, b) => b.damage - a.damage);
      // As many as a cap seats (Silent Arbiter, Crawlspace).
      const caps = legal.company?.caps;
      const seats = Math.min(caps?.most ?? Infinity, caps?.perDefender?.[defender] ?? Infinity);
      const short = taxOf(able, defender) > mana || able.length > seats;
      if ((exact || short) && able.length <= EXACT_KILL_POOL) {
        let best: { readonly set: CombatCreature[]; readonly damage: number } | null = null;
        for (let mask = 1; mask < 1 << able.length; mask += 1) {
          const set = able.filter((_, i) => (mask & (1 << i)) !== 0);
          const damage = set.reduce((sum, c) => sum + c.damage, 0);
          if (
            best !== null &&
            (damage > best.damage || (damage === best.damage && set.length >= best.set.length))
          ) {
            continue;
          }
          if (short && (set.length > seats || taxOf(set, defender) > mana)) continue;
          if (lethal(set)) best = { set, damage };
        }
        return best?.set ?? null;
      }
      if (short) {
        const open = new Set(able.filter((c) => !blockers.some((b) => canBlock(b, c))));
        able.sort((a, b) => Number(open.has(b)) - Number(open.has(a)) || b.damage - a.damage);
      }
      const chosen: CombatCreature[] = [];
      let left = mana;
      for (const c of able) {
        if (chosen.length >= seats) break;
        if (taxed(c, defender) > left) continue;
        left -= taxed(c, defender);
        chosen.push(c);
        if (lethal(chosen)) break;
      }
      if (chosen.length === 0 || !lethal(chosen)) return null;
      for (let i = chosen.length - 1; i >= 0; i -= 1) {
        const without = chosen.filter((_, j) => j !== i);
        if (without.length > 0 && lethal(without)) chosen.splice(i, 1);
      }
      return chosen;
    };

    const killable = living.filter(
      (p) => legal.defenders.includes(p) && killWith(p, mine, purse) !== null,
    );
    // What stands between an empty library and our next draw is no margin,
    // and an attack that loses it is refused (`allowed`).
    const keptForTheDraw = standsBeforeTheDraw(state, this.cards, me);
    const lostToTheDraw = losesToNextDraw(state, this.cards, me);
    // The fewest of `spare`, biggest first, that added to `kill` leave
    // `defender` dead even with the kill's hardest hitter taken out of it;
    // none when no number of them does, or none that `mana` pays the tax for.
    const marginFor = (
      defender: PlayerId,
      kill: readonly CombatCreature[],
      spare: readonly CombatCreature[],
      mana: number,
    ): CombatCreature[] => {
      const blockers = blockersOf.get(defender) ?? [];
      const hits = (c: CombatCreature): number => c.damage * (c.keywords.has("double-strike") ? 2 : 1);
      const survivesATrick = (attackers: readonly CombatCreature[]): boolean => {
        if (attackers.length < 2) return false;
        const biggest = attackers.reduce((a, c) => (hits(c) > hits(a) ? c : a));
        return kills(defender, attackers.filter((c) => c !== biggest), blockers);
      };
      const added: CombatCreature[] = [];
      let left = mana;
      for (const c of [...spare].sort((a, c2) => hits(c2) - hits(a))) {
        if (survivesATrick([...kill, ...added])) break;
        if (taxed(c, defender) > left) continue;
        left -= taxed(c, defender);
        added.push(c);
      }
      if (!survivesATrick([...kill, ...added])) return [];
      for (let i = added.length - 1; i >= 0; i -= 1) {
        const without = added.filter((_, j) => j !== i);
        if (survivesATrick([...kill, ...without])) added.splice(i, 1);
      }
      return added;
    };
    // Whether `p` could still stop a kill the arithmetic calls lethal: a
    // creature of theirs able to block, or mana open with a card in hand to
    // spend it on. With neither (tapped out, or an empty hand, and nothing
    // to block with) there is no trick to keep a margin against.
    const canAnswer = (p: PlayerId): boolean => {
      if ((blockersOf.get(p) ?? []).some((b) => b.canBlock)) return true;
      if ((state.zones.perPlayer[p]?.hand.length ?? 0) === 0) return false;
      return state.zones.shared.battlefield.some((id) => {
        const object = state.objects[id];
        if (object === undefined || object.controller !== p || object.tapped) return false;
        if (computeCharacteristics(state, this.cards, id).types.includes("land")) return true;
        const name = rulesTextName(object);
        return this.cards.has(name) && this.cards.get(name).activated.some((a) => a.effect?.kind === "add-mana");
      });
    };
    if (killable.length === 0) return null;
    // The subset search only matters when more than one kill could fit: the
    // attackers' damage covers the life of every opponent they could kill
    // alone. Short of that, no split kills two, and the greedy pick stands.
    const totalDamage = mine.reduce(
      (sum, c) => sum + c.damage * (c.keywords.has("double-strike") ? 2 : 1),
      0,
    );
    const killableLife = killable.reduce((sum, p) => sum + state.players[p].life, 0);
    const exact = killable.length > 1 && totalDamage >= killableLife;

    interface Plan {
      readonly kills: number;
      readonly used: number;
      readonly declaration: AttackerDeclaration[];
      readonly killed: readonly PlayerId[];
      /** The players it kills, sorted: two plans with the same `who` differ
       * only in what is piled on. */
      readonly who: string;
    }
    const plans: Plan[] = [];
    const seen = new Set<string>();
    const add = (declaration: AttackerDeclaration[], killed: readonly PlayerId[], used: number): void => {
      const key = declaration
        .map((d) => `${d.attacker}>${d.defender}x${d.count ?? "all"}`)
        .sort()
        .join(",");
      if (seen.has(key)) return;
      seen.add(key);
      plans.push({ kills: killed.length, used, declaration, killed, who: [...killed].sort().join(",") });
    };
    for (const order of permutations(killable)) {
      let pool = [...mine];
      const killed: PlayerId[] = [];
      const units: { c: CombatCreature; defender: PlayerId }[] = [];
      let mana = purse;
      for (const defender of order) {
        const set = killWith(defender, pool, mana, exact);
        if (set === null) continue;
        killed.push(defender);
        for (const c of set) units.push({ c, defender });
        mana -= taxOf(set, defender);
        pool = pool.filter((c) => !set.includes(c));
      }
      // **A margin, not everything.** A plan that ends the game takes every
      // attacker along: nothing is left to keep them home for. Short of
      // that, a player being killed who could still do something about it
      // (`canAnswer`) gets the fewest more attackers that make the kill
      // survive losing its biggest one: a removal spell, a fog on one
      // creature, a blocker the arithmetic missed. Where no number of them
      // does (a kill by one commander's damage), or the player can't answer,
      // the kill is what it needs. The attackers left over are the
      // declaration's to weigh one at a time (`attackersSearched`). Every
      // one of them used to go: 25 Elf tokens beside the one attacker that
      // killed a player on 3 (the user, 2026-11-22: an excess swing, not a
      // ridiculous one).
      const margined = [...units];
      if (killed.length === living.length) {
        for (const c of pool) {
          const target = killed.find((p) => canAttack(c, p) && taxed(c, p) <= mana);
          if (target === undefined) continue;
          mana -= taxed(c, target);
          margined.push({ c, defender: target });
        }
      } else {
        const spare = new Set(pool);
        for (const defender of killed) {
          if (!canAnswer(defender)) continue;
          const extra = marginFor(
            defender,
            units.filter((u) => u.defender === defender).map((u) => u.c),
            // Not what an empty library's next draw waits behind.
            [...spare].filter((c) => canAttack(c, defender) && !keptForTheDraw.has(c.id)),
            mana,
          );
          mana -= taxOf(extra, defender);
          for (const c of extra) {
            spare.delete(c);
            margined.push({ c, defender });
          }
        }
      }
      add(declare(margined), killed, units.length);
      add(declare(units), killed, units.length);
    }
    // Most kills first; among equals, the fewest attackers the kills need,
    // then the piled-on plan before the lean one (the order they were added).
    const ranked = plans
      .map((plan, index) => ({ plan, index }))
      .sort((a, b) => b.plan.kills - a.plan.kills || a.plan.used - b.plan.used || a.index - b.index)
      .map(({ plan }) => plan);

    const played = (plan: Plan): GameState | null =>
      timed(budget, () =>
        simulateCombat(
          state,
          this.cards,
          { type: "declare-attackers", player: me, attackers: withRequiredAttackers(plan.declaration, legal) },
          pumps ? this.pumpingSeat(plan.killed) : undefined,
        ),
      );
    // Whether a plan may be declared, and the board it leaves if it was
    // played out to find that out.
    const allowed = (plan: Plan): { readonly ok: boolean; readonly after: GameState | null } => {
      if (triggered !== undefined && !this.killsAtBlocks(state, legal, plan.declaration, plan.killed, pumps)) return { ok: false, after: null };
      const after = played(plan);
      // A kill someone lives through once the engine has played it out is
      // none: the arithmetic knows nothing of what is prevented a point at a
      // time (Urza's Armor), or of a trigger that takes an attacker away.
      if (after !== null && !combatUnderWay(after) && plan.killed.some((p) => !after.players[p].hasLost)) return { ok: false, after };
      if (plan.kills === living.length || (deadAnyway && diesSooner === undefined)) return { ok: true, after };
      // The attack lost what stood between an empty library and our next
      // draw (`losesToNextDraw`: Eruth, Tormented Prophet sent in as the
      // margin on a kill the Plants beside it made alone).
      // Not a seat that was lost to it before the attack: it takes its kills.
      if (after !== null && !lostToTheDraw && losesToNextDraw(after, this.cards, me)) return { ok: false, after };
      // Dead anyway: a kill that doesn't cost it a turn of life it had.
      if (deadAnyway) return { ok: after !== null && diesSooner?.(after) !== true, after };
      return { ok: after !== null && !this.crackbackLethal(after, grown, undefined, undefined, cautious), after };
    };
    for (const [i, plan] of ranked.entries()) {
      const first = allowed(plan);
      if (!first.ok) continue;
      // **Which player the kill takes.** The plans come in turn order, so
      // with one kill to make and two players it could take, the first
      // seated was the one killed: Ghalta, a 24/24 trampler, went at a seat
      // with no board and three lands in hand while the leader (64 life,
      // seven cards, tapped out, its creatures just destroyed) stood as open
      // to the same 24 commander damage, untapped, killed Ghalta and won (a
      // kept live game, 2026-11-22). Among the plans with as many kills that
      // take other players, the board each leaves is scored, and the best
      // of them declared; a plan that kills the same players is this one
      // with attackers piled on, which the order has settled.
      const rivals =
        plan.kills === living.length
          ? []
          : ranked.slice(i + 1).filter((other) => other.kills === plan.kills && other.who !== plan.who);
      if (rivals.length === 0) return { declaration: plan.declaration, all: plan.kills === living.length, kills: plan.kills, killed: plan.killed };
      const worth = (after: GameState | null): number =>
        after === null ? -Infinity : evaluateState(after, this.cards, me, this.weights);
      let best = plan;
      let bestWorth = worth(first.after ?? played(plan));
      const tried = new Set([plan.who]);
      for (const rival of rivals) {
        if (tried.has(rival.who)) continue;
        const verdict = allowed(rival);
        if (!verdict.ok) continue;
        tried.add(rival.who);
        const value = worth(verdict.after ?? played(rival));
        if (value > bestWorth + TIE) {
          best = rival;
          bestWorth = value;
        }
      }
      return { declaration: best.declaration, all: false, kills: best.kills, killed: best.killed };
    }
    return null;
  }

  /** The seats of a combat of ours played out with the open mana put into our
   * pumps at `victims` once blocks are declared. */
  private pumpingSeat(victims: readonly PlayerId[]): (player: PlayerId) => PlayerController | undefined {
    return (player) =>
      player === this.playerId ? new PumpingController(this.playerId, this.cards, "declare-blockers", victims) : undefined;
  }

  /** The opponents this turn's attack was declared to kill with the mana left
   * open put into our pumps (`pumps.ts`), and nobody it kills without. */
  private pumping: { readonly turn: number; readonly victims: readonly PlayerId[] } | null = null;

  /** Those opponents, of the attack just declared on `state`. */
  countedOnPumpsFor(state: GameState): readonly PlayerId[] {
    return this.pumping?.turn === state.turn.number ? this.pumping.victims : [];
  }

  /**
   * The next pump of a kill our attack was declared for, blocks now being
   * known: the turn played out from here, while it still ends with them dead,
   * and none once it does without. The search looks at one activation at a
   * time and at all of them last of all.
   */
  private pumpOn(view: ControllerView): Action | null {
    const { state } = view;
    const me = this.playerId;
    const victims = this.countedOnPumpsFor(state).filter((p) => state.players[p]?.hasLost === false);
    if (victims.length === 0 || state.turn.step !== "declare-blockers") return null;
    if (state.awaiting !== null || state.zones.shared.stack.length > 0 || state.priority.holder !== me) return null;
    return this.onClock(state, () => {
      const die = (seat: PlayerController): number => {
        const after = turnPlayedOut(state, this.cards, me, seat);
        return after === null ? 0 : victims.filter((p) => after.players[p].hasLost).length;
      };
      const seat = new PumpingController(me, this.cards, "declare-blockers", victims);
      return die(seat) > die(new CombatRolloutController(me, this.cards)) ? (seat.made[0] ?? null) : null;
    });
  }

  /**
   * An opponent our attack kills with the mana now open put into our pumps
   * once blocks are declared, whom it doesn't kill without: passed on to, the
   * mana kept (`heldPlay`), where that is better than `best`. Cast first,
   * anything else is that mana gone.
   */
  private pumpedAttack(
    view: ControllerView,
    best: number,
    budget: SearchBudget,
  ): { readonly pumps: readonly Action[]; readonly score: number } | null {
    const { state } = view;
    const me = this.playerId;
    if (!this.countsPumps || this.horizon !== "turn" || state.turn.step !== "precombat-main" || !this.atOurMainPhase(state)) return null;
    const ready = combatCreatures(state, this.cards, me, true, true, true).filter(
      (c) => c.canAttack && (state.objects[c.id]?.summoningSick !== true || c.keywords.has("haste")),
    );
    const others = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost);
    if (ready.length === 0 || outOfTime(budget) || !pumpsReach(state, this.cards, me, ready, others)) return null;
    const seat = new PumpedAttackController(me, this.cards, this.weights);
    budget.left -= 1;
    const after = timed(budget, () => simulateAction(state, this.cards, { type: "pass-priority", player: me }, "turn", "combat", seat));
    if (after === null || seat.made.length === 0) return null;
    const passed = this.passOutcome?.players;
    const killed = seat.victims.filter((p) => after.players[p].hasLost && (passed === undefined || passed.includes(p)));
    if (killed.length === 0) return null;
    if (this.tapGuard !== null && !this.passEndsOpen && !after.result.over && this.leavesOpen(after, this.tapGuard)) return null;
    const swing = this.swingBack(after, budget);
    if (swing === null) return null;
    const score = scoreOutcome(this.outcomeAimed(after, killed, this.passOutcome), this.weights) + swing - this.answerPrice(after, budget);
    return score > best + TIE ? { pumps: seat.made, score } : null;
  }

  /**
   * The turn passed on to an attack that pays for what is cast in it (Fire
   * Lord Azula: `attack-casts.ts`), where that is better than `best`: the
   * attack, at whichever opponent it comes to most against.
   */
  private castInAttack(
    view: ControllerView,
    best: number,
    budget: SearchBudget,
  ): { readonly attack: readonly AttackerDeclaration[]; readonly score: number } | null {
    const { state } = view;
    const me = this.playerId;
    if (this.horizon !== "turn" || state.turn.step !== "precombat-main" || !this.atOurMainPhase(state)) return null;
    const payer = paidWhileAttacking(state, this.cards, me)[0];
    if (payer === undefined) return null;
    const usual = new RealAttacksController(me, this.cards, this.weights, new Map());
    let found: { readonly attack: readonly AttackerDeclaration[]; readonly score: number } | null = null;
    for (const defender of state.turnOrder) {
      if (defender === me || state.players[defender].hasLost || outOfTime(budget)) continue;
      if (whyCannotAttack(state, this.cards, me, payer, defender) !== null) continue;
      const seat = new CastingAttackController(me, this.cards, payer, defender, (asked) => usual.declareAttackers(asked));
      budget.left -= 1;
      const after = timed(budget, () => simulateAction(state, this.cards, { type: "pass-priority", player: me }, "turn", "combat", seat));
      if (after === null || seat.made.length === 0 || after.players[me]?.hasLost === true) continue;
      if (this.tapGuard !== null && !this.passEndsOpen && !after.result.over && this.leavesOpen(after, this.tapGuard)) continue;
      const swing = this.swingBack(after, budget);
      if (swing === null) continue;
      const score = scoreOutcome(outcomeOf(after, this.cards, me, this.weights.landCap), this.weights) + swing - this.answerPrice(after, budget);
      if (score > Math.max(best, found?.score ?? -Infinity) + TIE) found = { attack: seat.attack, score };
    }
    return found;
  }

  /** The attack this turn's spells are kept for (`castInAttack`), while the
   * `board` is the one it was planned on. */
  private attackCasts: { readonly turn: number; readonly attack: readonly AttackerDeclaration[]; readonly board: string } | null = null;

  /** Whether anything we control triggers on an attack: what
   * {@link attackedBoards} is worth its playouts for. */
  private attackSetsOff(state: GameState): boolean {
    return state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      if (object?.controller !== this.playerId) return false;
      const name = rulesTextName(object);
      return this.cards.has(name) && this.cards.get(name).triggered.some((t) => /^attack/.test(t.trigger.on));
    });
  }

  /**
   * For each of `opponents`, the board all we can send at them comes to as
   * they declare blocks. The arithmetic of a kill read the board before the
   * attack: Sonic's counter on every haste creature was two players dead and
   * one attacked, and an Equipment that taps their one blocker as its creature
   * attacks a player left on 13 (hunt games p02 turn 24, p05 turn 40, 2026-12-24).
   */
  private attackedBoards(
    state: GameState,
    legal: DeclareAttackersLegal,
    opponents: readonly PlayerId[],
    /** With the open mana put into our pumps at them as well (`pumps.ts`). */
    pumps = false,
  ): ReadonlyMap<PlayerId, GameState> {
    const boards = new Map<PlayerId, GameState>();
    for (const p of opponents) {
      const attackers = legal.eligible
        .filter((id) => (legal.defendersFor[id] ?? []).includes(p))
        .map((attacker): AttackerDeclaration => ({ attacker, defender: p }));
      if (attackers.length === 0) continue;
      const action: Action = { type: "declare-attackers", player: this.playerId, attackers: withRequiredAttackers(attackers, legal) };
      const seat = pumps ? new PumpingController(this.playerId, this.cards, "declare-attackers", [p]) : undefined;
      const board = boardAtBlocks(state, this.cards, action, seat);
      if (board !== null && board.players[this.playerId]?.hasLost !== true && board.players[p]?.hasLost !== true) boards.set(p, board);
    }
    return boards;
  }

  /** Whether `declaration`, its triggers resolved, kills each of `killed`
   * however they block (or has already). */
  private killsAtBlocks(
    state: GameState,
    legal: DeclareAttackersLegal,
    declaration: AttackerDeclaration[],
    killed: readonly PlayerId[],
    pumps: boolean,
  ): boolean {
    const board = boardAtBlocks(
      state,
      this.cards,
      { type: "declare-attackers", player: this.playerId, attackers: withRequiredAttackers(declaration, legal) },
      pumps ? new PumpingController(this.playerId, this.cards, "declare-attackers", killed) : undefined,
    );
    if (board === null) return false;
    const mine = combatCreatures(board, this.cards, this.playerId, false, false, true).map((c) => ({ ...c, attackBonus: 0 }));
    return killed.every(
      (p) =>
        board.players[p]?.hasLost === true ||
        attackKills(
          board,
          this.cards,
          p,
          mine.filter((c) => board.objects[c.id]?.attacking === p),
          combatCreatures(board, this.cards, p, true, false, true),
        ),
    );
  }

  /** The opponents we live through before we untap, in the order they act
   * (`opponentsOutlived`), on the board as it shows: the crackback's weights
   * and margin, without `crackbackGrowth`, as `deadAnyway` is read. */
  private outlives(state: GameState): PlayerId[] {
    return opponentsOutlived(
      state,
      this.cards,
      this.playerId,
      this.weights.crackbackParanoia,
      undefined,
      { weight: this.weights.crackbackKillShot, margin: this.weights.crackbackMargin },
      -this.weights.crackbackMargin,
      false,
    );
  }

  /** Whether `step` is an activation whose life payment (`payLife`) leaves
   * us within an opponent's ping in answer (`noncombatReach`): the life is
   * gone as the ability goes on the stack, and whatever it brings back
   * comes only when it resolves. Asked of a planned step, which no search
   * scores as it is played. */
  private paysLifeIntoPing(state: GameState, step: Action): boolean {
    if (step.type !== "activate-ability") return false;
    const source = state.objects[step.source];
    if (source === undefined) return false;
    const name = rulesTextName(source);
    const ability = this.cards.has(name) ? this.cards.get(name).activated?.[step.abilityIndex] : undefined;
    const paid = ability?.cost.payLife;
    if (typeof paid !== "number" || paid <= 0) return false;
    const left = (state.players[this.playerId]?.life ?? 0) - paid;
    return state.turnOrder.some(
      (p) => p !== this.playerId && state.players[p]?.hasLost === false && noncombatReach(state, this.cards, p) >= left,
    );
  }

  /** Would every opponent swinging at us before we untap again be lethal,
   * keeping `crackbackMargin` life in reserve — and, when `grown`, with the
   * damage through scaled up by `crackbackGrowth`? With `lost`, as though
   * those blockers (or all of them) weren't home. `reserve` is the life
   * kept back: 0 asks whether it is dead to the last point. `cautious`
   * (`crackback`'s) is the reading for calling a board safe; `false` for
   * calling it lost. */
  private crackbackLethal(
    state: GameState,
    grown = true,
    lost?: ReadonlySet<ObjectId> | "all",
    reserve: number = this.weights.crackbackMargin,
    cautious = true,
  ): boolean {
    return crackbackLethal(state, this.cards, this.playerId, this.weights, { grown, lost, reserve, cautious });
  }

  /** `null` when the engine refused this concrete filling of a legal shape. */
  /**
   * Whether `action` may help an opponent's creature, by the rule the user
   * set (2026-09-27): helping an opponent's creature is only worth it while
   * it attacks someone else — never one at home, never one attacking us —
   * and then when the help ends at end of turn, or the creature is goaded by
   * us (it can't turn on us), or, for anything lasting (a +1/+1 counter, an
   * Aura), when it kills the player being attacked. `ok`, `drop`, or the
   * player whose death the candidate is kept for.
   */
  private opponentPump(
    state: GameState,
    legal: LegalAction,
    action: Action,
  ): "ok" | "drop" | { readonly kills: PlayerId } {
    if (legal.kind !== "cast-spell" && legal.kind !== "activate-ability") return "ok";
    if (legal.kind === "cast-spell" && legal.castModal !== undefined) return "ok";
    if (action.type !== "cast-spell" && action.type !== "activate-ability") return "ok";
    const polarities = offerPolarities(this.cards, legal, polarityBias(state, this.playerId));
    if (polarities === null) return "ok";
    // A spell that then destroys every creature (Fated Clash: "target
    // creature an opponent controls gains indestructible … Then destroy all
    // creatures"): the help is the one creature of theirs the wipe spares,
    // the price of the wipe, and the rollout scores that. Dropped by the
    // rule, the card could never be cast; a bot held it in hand all game
    // while the board that beat it grew (kept games R5UWA-13, 4FW2C-1 and
    // RRFT7-3, 2026-12-06/07).
    if (destroysAllCreatures(this.offerEffect(legal))) return "ok";
    const me = this.playerId;
    let kills: PlayerId | null = null;
    for (const [i, target] of (action.targets ?? []).entries()) {
      if (polarities[i] !== "help" || target === null || target.kind !== "object") continue;
      const object = state.objects[target.object];
      if (object === undefined || object.zone !== "battlefield" || object.controller === me) continue;
      if (!computeCharacteristics(state, this.cards, target.object).types.includes("creature")) continue;
      // Ours, and only held by them for now (`lentOut`: a Slicer handed over
      // for the turn): no opponent's creature, at home or attacking someone
      // else, and what lasts on it lasts for us. Read by its controller,
      // "regenerate Slicer" was dropped before it was scored, and Welding
      // Jar stayed out while the holder's Terror of the Peaks, and another's
      // Supreme Verdict, destroyed it (kept games CMZMH-1 and YPHL5-1,
      // 2026-11-27). One attacking us keeps the rule: a pump still hits us.
      const lent = lentOut(this.cards, object, me);
      const attacking = object.attacking;
      if (attacking === null) {
        if (lent) continue;
        return "drop";
      }
      const defender = defendingPlayerOf(state, attacking);
      if (defender === me || state.players[defender] === undefined) return "drop";
      if (lent) continue;
      if (goadersOf(state, this.cards, target.object).includes(me)) continue;
      if (onlyUntilEndOfTurn(this.offerEffect(legal))) continue;
      kills = defender;
    }
    return kills === null ? "ok" : { kills };
  }

  /**
   * Whether `action` takes the **last loyalty counter** off a planeswalker
   * that is there to stay (`staysToWork`: nothing adds loyalty to it, and it
   * does something while it lives): `drop`, or kept for the death of the
   * opponent it is aimed at. Jeska, Thrice Reborn came down on 1 loyalty and
   * went at once on −1 for a Birds of Paradise and 2 damage (a friend's
   * report, kept game BKSBJ-1 turn 9, 2026-11-27): the board counts her as
   * her counters and her mana value, and nothing for the 0 that triples
   * Slicer's damage every turn after. A planeswalker with a plus ability, or
   * with nothing but its minus, is the search's to spend as before.
   */
  private spendsLastLoyalty(
    state: GameState,
    legal: LegalAction,
    action: Action,
  ): "ok" | "drop" | { readonly kills: PlayerId } {
    if (legal.kind !== "activate-ability" || action.type !== "activate-ability" || legal.loyalty === undefined) return "ok";
    const source = state.objects[legal.source];
    if (source === undefined) return "ok";
    const spent = legal.loyalty === "-x" ? (action.xValue ?? 0) : -legal.loyalty;
    if (spent <= 0 || spent < (source.counters.loyalty ?? 0)) return "ok";
    const name = rulesTextName(source);
    if (!this.cards.has(name) || !staysToWork(this.cards.get(name))) return "ok";
    // Of the opponents it is aimed at, the one nearest dead.
    let nearest: PlayerId | null = null;
    for (const target of action.targets ?? []) {
      if (target === null || target.kind !== "player" || target.player === this.playerId) continue;
      const life = state.players[target.player]?.life ?? Infinity;
      if (nearest === null || life < (state.players[nearest]?.life ?? Infinity)) nearest = target.player;
    }
    return nearest === null ? "drop" : { kills: nearest };
  }

  /**
   * A land drop's score, and for a fetch this bot cracks at once
   * (`crackedOnPlay`) the land drop *and* the crack, as one plan: the
   * rollouts pass our seat, so scored alone the fetch was never cracked in
   * them — a land making no mana, its search's land never entering, a
   * landfall payoff's second trigger never seen (the user, 2026-10-08:
   * Evolving Wilds lost to a tapped Jungle Hollow's life with Rampaging
   * Baloths out).
   */
  private scoreLandDrop(view: ControllerView, land: Action, budget: SearchBudget): number | null {
    if (land.type !== "play-land") return this.score(view, land, budget);
    const offer = view
      .legalActions()
      .find((l): l is Extract<LegalAction, { kind: "play-land" }> => l.kind === "play-land" && l.card === land.card);
    if (offer === undefined || !this.crackedOnPlay(view, offer)) return this.score(view, land, budget);
    const player = this.playerId;
    const after = timed(budget, () =>
      simulatePlan(
        view.state,
        this.cards,
        player,
        [land],
        (game) => {
          const crack = game
            .legalActions(player)
            .find((l) => l.kind === "activate-ability" && l.source === land.card);
          return crack === undefined
            ? null
            : (candidateActions(aimOffer(game.state, this.cards, player, crack), player)[0] ?? null);
        },
        this.horizon,
        this.decisionRollout,
        this.selfInPriorityRollouts(view.state),
      ),
    );
    if (after === null) return this.score(view, land, budget);
    // Recorded as `score` records a rollout, so `bot:fit-scenarios`'
    // replay scores the land drop by the board the crack reached.
    this.trace?.(land, after);
    const value = evaluateState(after, this.cards, player, this.weights);
    this.onScore?.(land, value);
    return value;
  }

  /**
   * The player a removal spell held for a better target (`removesTooLittle`)
   * may still be cast at: the controller of the creature it is aimed at, on
   * our own turn before the attack, when our creatures ready to attack have
   * the power to end that player. The spell stays a candidate that counts
   * only if they are dead by the end of its rollout (`mustKill`), so a
   * blocker in the way of the kill is still removed and nothing else is.
   */
  private clearsTheWayToKill(state: GameState, action: Action): PlayerId | null {
    if (action.type !== "cast-spell" || activePlayerOf(state) !== this.playerId) return null;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "begin-combat") return null;
    let victim: PlayerId | null = null;
    for (const target of action.targets ?? []) {
      if (target === null || target === undefined || target.kind !== "object") continue;
      const object = state.objects[target.object];
      if (object === undefined || object.zone !== "battlefield" || object.controller === this.playerId) continue;
      victim = object.controller;
      break;
    }
    if (victim === null) return null;
    let power = 0;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.controller !== this.playerId || object.tapped) continue;
      const c = computeCharacteristics(state, this.cards, id);
      if (!c.types.includes("creature")) continue;
      if (object.summoningSick === true && !c.keywords.has("haste")) continue;
      power += hitsFor(state, this.cards, id);
    }
    return power >= (state.players[victim]?.life ?? Infinity) ? victim : null;
  }

  /**
   * `moves` with one cast kept of each kind: casts of cards of one name at
   * permanents that are alike (card, what it is a copy of, controller, tapped,
   * damage, counters, what is attached) are one move to a plan, which has a fixed count of
   * simulations. Three Murders at three Serra Angels were nine first moves,
   * and the line that casts all three was never reached. The one kept is the
   * first, or with `prefer` the first that has a score there.
   */
  private oneOfEachCast(state: GameState, moves: readonly Action[], prefer?: ReadonlyMap<Action, number>): Action[] {
    const alike = (ref: TargetRef | null | undefined): string => {
      if (ref === null || ref === undefined) return "-";
      if (ref.kind !== "object") return `p:${ref.player}`;
      const o = state.objects[ref.object];
      if (o === undefined || o.zone !== "battlefield") return `o:${ref.object}`;
      const attached = state.zones.shared.battlefield.filter((id) => state.objects[id]?.attachedTo === ref.object).length;
      return `${o.cardName}|${rulesTextName(o)}|${o.controller}|${o.tapped}|${o.damageMarked}|${JSON.stringify(o.counters)}|${attached}|${o.summoningSick === true}`;
    };
    const kept = new Map<string, Action>();
    const out: Action[] = [];
    for (const move of moves) {
      if (move.type !== "cast-spell") {
        out.push(move);
        continue;
      }
      const { card, targets, ...rest } = move;
      const key = JSON.stringify({ ...rest, name: state.objects[card]?.cardName ?? card, at: (targets ?? []).map(alike) });
      const had = kept.get(key);
      if (had === undefined) {
        kept.set(key, move);
        out.push(move);
      } else if (prefer !== undefined && !prefer.has(had) && prefer.has(move)) {
        out[out.indexOf(had)] = move;
        kept.set(key, move);
      }
    }
    return out;
  }

  /** Moves kept only if the player named dies (`listCandidates`' `mustKill`),
   * as the turn plan met them: a line with one in it must end that player. */
  private killOrNothing = new WeakMap<Action, PlayerId>();

  /** Where the last move `score` played out ended, or `null` if its rollout
   * fell over: what `castForItsTriggers` reads a kill off. */
  private lastAfter: GameState | null = null;

  /**
   * Whether `action` casts a spell that only makes mana (Dark Ritual) in our
   * upkeep or draw step, where it is gone before anything but an instant can be
   * cast with it, and makes nothing castable that wasn't. The rollout passes
   * our whole turn, so it has a card over seven to discard at the end, and the
   * ritual gone now looked like a better card saved (Sauron's bot, 2026-12-16).
   */
  private wastesRitual(state: GameState, action: Action): boolean {
    if (action.type !== "cast-spell") return false;
    const me = this.playerId;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me) return false;
    if (state.turn.step !== "upkeep" && state.turn.step !== "draw") return false;
    const name = state.objects[action.card]?.cardName;
    if (name === undefined || !this.cards.has(name)) return false;
    const def = this.cards.get(name);
    if (def.effect?.kind !== "add-mana" || (def.triggered ?? []).length > 0) return false;
    const after = simulateSettled(state, this.cards, me, action);
    if (after === null) return true;
    const key = (l: LegalAction): string | null =>
      l.kind === "cast-spell" ? `c${l.card}` : l.kind === "activate-ability" ? `a${l.source}:${l.abilityIndex}` : null;
    const before = new Set(Game.fromSnapshot(state, { registry: this.cards }).controllerView(me).legalActions().map(key));
    return !after.controllerView(me).legalActions().some((l) => key(l) !== null && !before.has(key(l)));
  }

  /** Whether `action` casts removal at a permanent of our own: Vivi's bot
   * cast Pongify on its own Storm-Kiln Artist for what casting it triggered,
   * every opponent's creature being held as too small for it
   * (`removesTooLittle`; 2026-12-16). Read as `castForItsTriggers` reads a
   * counterspell: worth it only for what it does. */
  private removesOurOwn(state: GameState, action: Action): boolean {
    if (action.type !== "cast-spell") return false;
    const name = state.objects[action.card]?.cardName;
    if (name === undefined || !this.cards.has(name)) return false;
    const def = this.cards.get(name);
    if (!def.types.includes("instant") && !def.types.includes("sorcery")) return false;
    const slots = slotStrengths(def.effect, def.targets?.length ?? 0, undefined, def.targets);
    return (action.targets ?? []).some(
      (t, i) =>
        t !== null &&
        t?.kind === "object" &&
        state.objects[t.object]?.zone === "battlefield" &&
        state.objects[t.object]?.controller === this.playerId &&
        slots[i]?.polarity === "harm" && slots[i]?.weight === 2,
    );
  }

  /**
   * Whether `action`, a counterspell just scored, beats passing only for
   * what casting it triggers for us: with those triggers taken off the stack
   * (`simulateWithoutOwnTriggers`) the same cast scores no better than the
   * pass. With Y'shtola, Night's Blessed out, Force of Will with a card
   * pitched, Fierce Guardianship and Rewind went at a Cultivate and a
   * Harmonize that the same board without her let by: her trigger's 2 at
   * each opponent outscored the card and the reserve (`answers`). The
   * trigger is no reason to counter this spell, since any later cast brings
   * it too, at a spell worth the card; no rollout shows that later cast (a
   * player's report, 2026-11-25: counters fired "as soon as she draws them").
   *
   * One more rollout, and only for a counterspell (`isAnswer`) cast while a
   * permanent of ours has a "whenever you cast" trigger. Not held when the
   * triggers end an opponent the bare cast leaves alive: that is a reason.
   */
  private castForItsTriggers(view: ControllerView, action: Action, budget: SearchBudget, passScore: number): boolean {
    if (action.type !== "cast-spell" || passScore === -Infinity) return false;
    const state = view.state;
    const card = state.objects[action.card];
    if (card === undefined || !this.cards.has(card.cardName) || (!isAnswer(this.cards.get(card.cardName)) && !this.removesOurOwn(state, action))) return false;
    const me = this.playerId;
    const payoff = state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      return object !== undefined && object.controller === me && isCastPayoff(this.cards, rulesTextName(object));
    });
    if (!payoff) return false;
    const real = this.lastAfter;
    if (spent(budget)) return false;
    budget.left -= 1;
    const bare = timed(budget, () =>
      simulateWithoutOwnTriggers(state, this.cards, action, this.horizon, this.decisionRollout, this.selfInPriorityRollouts(state)),
    );
    if (bare === null) return false;
    const dead = (after: GameState): number =>
      state.turnOrder.filter((p) => p !== me && after.players[p]?.hasLost === true).length;
    if (real !== null && dead(real) > dead(bare)) return false;
    const outcome = this.outcomeAimed(bare, aimedAt(state, this.cards, me, action), this.passOutcome, isTrade(state, this.cards, action));
    const swing = this.swingBack(bare, budget);
    if (swing === null) return false;
    return scoreOutcome(outcome, this.weights) + swing <= passScore + TIE;
  }

  /**
   * Whether `action`, a play kept for a better window (`waiting`), has none to
   * be kept for: made now it wins the game, or passing loses it where it
   * doesn't. Passing loses it where an opponent wins before our next turn as
   * the board stands (`theyWinFirst`: asked of the end of the turn before ours,
   * a turn of our own was still to come, and the Rift was better kept for that
   * end step), or where we are dead in the rollout. That may be an attack in
   * another player's turn, the one window still to come: a rollout more, with
   * the play kept for it (`AnsweringController`), says whether it is in time.
   *
   * Carol was on 98 life with an overloaded Cyclonic Rift in hand when Angel of
   * Destiny attacked her, which puts her out as the turn ends. The attack was
   * for 2, no reason for a mass bounce to stop waiting (`bounceWaits`), and at
   * every window of the turn the search read 126 for the Rift, the game lost
   * for a pass, and passed (full bots with the strongest cards, 2026-12-30;
   * some thirty turns in 376 games, a win on the spot passed over in three).
   */
  private nowOrNever(state: GameState, action: Action, score: number, passScore: number, budget: SearchBudget): boolean {
    if (wonThisTurn(score, state.turn.number)) return !wonThisTurn(passScore, state.turn.number);
    if (score < passScore + WAY_OUT) return false;
    if (theyWinFirst(state, this.cards, this.playerId)) return true;
    const lost = (outcome: EvalOutcome): boolean => outcome.mine === null && (outcome.decided ?? -1) < 0;
    if (this.passOutcome === null || !lost(this.passOutcome)) return false;
    if (activePlayerOf(state) === this.playerId || !ATTACK_TO_COME.has(state.turn.step) || spent(budget)) return true;
    budget.left -= 1;
    const pass: Action = { type: "pass-priority", player: this.playerId };
    const kept = timed(budget, () =>
      simulateAction(state, this.cards, pass, this.horizon, this.decisionRollout, new AnsweringController(this.playerId, this.cards, action)),
    );
    return kept === null || lost(outcomeOf(kept, this.cards, this.playerId, this.weights.landCap));
  }

  /**
   * Whether `action`, a removal that can wait for its moment
   * (`waitsForItsMoment`, `holdsCompensationFor`), does more now than it would
   * once what is on the stack has resolved: something there is aimed at us or
   * takes from us, and the cast answers it. Animar's seat sat on Beast Within
   * while Feed the Swarm took its Hullbreaker Horror, whose trigger from the
   * cast returns the spell: 131 points behind where casting it left them, 259
   * where passing did (a game read by eye, 2026-12-22).
   *
   * One more rollout, of the same cast made once the stack is done with, at our
   * next window in the step; passing's own score where there is none.
   */
  private doesMoreNow(view: ControllerView, action: Action, score: number, passScore: number, budget: SearchBudget): boolean {
    if (action.type !== "cast-spell" || !this.stackAsksForAnswer(view.state)) return false;
    if (spent(budget)) return false;
    budget.left -= 1;
    const player = this.playerId;
    // Our next window with the stack empty, in this step still: on another
    // player's turn it comes round after theirs.
    const settled = timed(budget, () => simulateSettled(view.state, this.cards, player, { type: "pass-priority", player }));
    const castable = settled?.legalActions(player).some((l) => l.kind === "cast-spell" && l.card === action.card) === true;
    const after =
      settled === null || !castable
        ? null
        : timed(budget, () =>
            simulateAction(settled.state, this.cards, action, this.horizon, this.decisionRollout, this.selfInPriorityRollouts(settled.state)),
          );
    let later = passScore;
    if (after !== null) {
      const swing = this.swingBack(after, budget);
      if (swing !== null) {
        later = Math.max(later, evaluateState(after, this.cards, player, this.weights) + swing - this.answerPrice(after, budget));
      }
    }
    return score > later + MORE_NOW;
  }

  private score(
    view: ControllerView,
    action: Action,
    budget: SearchBudget,
    /** Kept only if this player has lost by the end of the rollout. */
    mustKill?: PlayerId,
    /** The best score so far: an uncertain move near it is looked at longer. */
    rival?: number,
  ): number | null {
    const value = this.scoreMove(view, action, budget, mustKill, rival);
    this.onScore?.(action, value);
    return value;
  }

  /**
   * What passing on to combat is worth with nothing cast first, where the
   * rollouts play the rest of our turn (`"acting"`) and the board already kills
   * somebody by attacking (`killsByAttack`): `null` where that is worth no more
   * than passing as they play it.
   *
   * v1 casts the hand before it attacks, and the attack tax's mana went with
   * it: The Wind Crystal had just made the attack that wins, and passing, 120
   * points in the rollouts, lost to casting Adelbert Steiner with the two for
   * Propaganda (kept game 745Q7-1 turn 24, 2026-12-28).
   */
  private straightToCombat(view: ControllerView, pass: Action, acting: number, budget: SearchBudget): number | null {
    const state = view.state;
    if (this.decisionRollout !== "acting" || wonThisTurn(acting, state.turn.number) || outOfTime(budget)) return null;
    if (state.turnOrder[state.turn.activePlayerIndex] !== this.playerId || !OUR_ATTACK_TO_COME.has(state.turn.step)) return null;
    if (state.zones.shared.stack.length > 0 || killsByAttack(state, this.cards, this.playerId).length === 0) return null;
    const { passOutcome, passSwing, passBefore, passEndsOpen, lastAfter } = this;
    this.decisionRollout = "combat";
    budget.left -= 1;
    const value = this.score(view, pass, budget);
    this.decisionRollout = "acting";
    // Its end is no line of the plan's, which plays our turn on.
    this.lastEnds.delete(pass);
    if (value !== null && value > acting + TIE) return value;
    Object.assign(this, { passOutcome, passSwing, passBefore, passEndsOpen, lastAfter });
    return null;
  }

  /** What {@link score} says of a move, before anyone is told. */
  private scoreMove(
    view: ControllerView,
    action: Action,
    budget: SearchBudget,
    mustKill: PlayerId | undefined,
    rival: number | undefined,
  ): number | null {
    const rollout = (state: GameState): GameState | null =>
      timed(budget, () =>
        simulateAction(state, this.cards, action, this.horizon, this.decisionRollout, this.selfInPriorityRollouts(state)),
      );
    const weighed =
      action.type === "roll-planar-die"
        ? this.overPlanarFaces(view, budget, rollout)
        : this.leftToChance(view.state, action)
          ? this.overDeals(view, action, budget, rollout, rival)
          : null;
    const after = weighed === null ? rollout(view.state) : weighed.after;
    // What the deal `after` came from is short of the mean by.
    const luck = weighed?.luck ?? 0;
    this.lastAfter = after;
    if (after === null) {
      this.trace?.(action, after);
      return null;
    }
    // A move we don't live through never beats passing. Where the rollout
    // has us dead whatever we do (an opponent's attack next turn), every
    // line scores as lost and their order means nothing: a life payment came
    // out a hair ahead of passing, three times, to 0 life (watched in a bot
    // game, 2026-11-14: Necropotence at 3). The attack is a prediction; the
    // life paid isn't.
    if (action.type !== "pass-priority" && after.players[this.playerId]?.hasLost === true) {
      this.lastFatal.add(action);
      this.trace?.(action, after);
      return null;
    }
    // Kept only for a kill it didn't make: no candidate under any weights,
    // and told so. Reported with its board, the last loyalty of a
    // planeswalker (`spendsLastLoyalty`) read to `bot:fit-scenarios` as a
    // move the search had scored above the pass it took.
    if (mustKill !== undefined && after.players[mustKill]?.hasLost !== true) {
      this.trace?.(action, null);
      return null;
    }
    const outcome = this.outcomeAimed(
      after,
      action.type === "pass-priority" ? null : aimedAt(view.state, this.cards, this.playerId, action),
      this.passOutcome,
      isTrade(view.state, this.cards, action),
    );
    if (action.type === "pass-priority") {
      if (this.answerKept !== null) this.answerKept.end = after;
      this.passOutcome = outcome;
      this.passEndsOpen = this.tapGuard !== null && this.leavesOpen(after, this.tapGuard);
    }
    // The last of them dead is the game won, which counts nobody out.
    const wins = after.result.over && after.result.winner === this.playerId;
    if (
      action.type !== "pass-priority" &&
      (wins ? !((this.passOutcome?.decided ?? 0) > 0) : (outcome.eliminated ?? 0) > (this.passOutcome?.eliminated ?? Infinity))
    ) {
      this.killsNow.add(action);
    }
    this.trace?.(action, after, outcome.hit === undefined ? undefined : outcome);
    // The opponents' turns from the board this leaves, under
    // `rolloutSwingBack` (`swingBack`); stopped by the clock, it's unscored.
    let swing = this.swingBack(after, budget);
    if (swing === null) return null;
    // Dead in it even passing (the pass is the first move scored): the swing
    // back decides nothing this decision (`swingBack`).
    if (action.type === "pass-priority" && swing === -SWING_DEAD) {
      this.swingTurn = null;
      swing = 0;
    }
    if (action.type === "pass-priority") this.passSwing = swing;
    this.beforeSwing = scoreOutcome(outcome, this.weights) + luck;
    if (action.type === "pass-priority") this.passBefore = this.beforeSwing;
    const value =
      scoreOutcome(outcome, this.weights) +
      luck +
      swing -
      this.blocksGivenUp(view.state, this.tapsOthers(view.state, action), budget) -
      this.answerPrice(after, budget);
    // The plan's own rollout of this move — it resolved, then our seat
    // passing through v1's combat to the end of the turn — and so its
    // one-step line (`lastEnds`). Not a kill that had to land, which no plan
    // starts from.
    // Nor a roll of the planar die, whose end here is only one of its faces'.
    if (this.plansAsScored() && mustKill === undefined && action.type !== "roll-planar-die") {
      this.lastEnds.set(action, { end: after, value });
    }
    // So is a life payment into an opponent's ping in answer: the rollout's
    // opponents hold other cards, and the one that holds the spell to set it
    // off answers before what the payment buys can resolve.
    if (this.tapsIntoCrackback(view.state, action, budget) || this.paysLifeIntoPing(view.state, action)) {
      this.lastUnsafe.push(action);
      return UNSAFE + value;
    }
    // **The way out.** Dead as the board stands to one opponent's swing back,
    // whatever stays home, a move whose turn ends with us no longer dead to
    // the crackback comes before every move that leaves us dead: the removal
    // aimed at the creature that kills us, the blocker, the attack tax. The
    // evaluation prices a kill by what the permanent is worth, and at 18
    // commander damage from a Slicer it held, Clan Defiance went at another
    // player's commander, worth more as a card, where Slicer's next 3 were
    // the game (a kept live game, D75RS-9 turn 15, 2026-11-22).
    if (this.escapes(view.state, after)) return ESCAPES + value;
    return value;
  }

  /**
   * Whether what `action` does is left to chance (`uncertain.ts`): in its
   * effect or, for a spell, in what it triggers as it's cast or enters; as it
   * attacks too for a creature with haste. The order of our own library is the
   * one thing here the seat can't know. Not under `libraryOrder: "real"`.
   */
  private leftToChance(state: GameState, action: Action): boolean {
    if (this.libraryOrder === "real") return false;
    if (action.type === "activate-ability") {
      return leftToChance(textOf(this.cards, state.objects[action.source])?.activated[action.abilityIndex]?.effect);
    }
    if (action.type !== "cast-spell") return false;
    const name = state.objects[action.card]?.cardName;
    if (name === undefined || !this.cards.has(name)) return false;
    const def = this.cards.get(name);
    const now = (on: string): boolean =>
      on === "enters-battlefield" || on === "this-cast" || on === "cast" || (on === "attacks" && def.keywords.includes("haste"));
    return (
      leftToChance(def.effect) ||
      leftToChance(def.castModal) ||
      (def.triggered ?? []).some((t) => now(t.trigger.on) && leftToChance(t.effect))
    );
  }

  /**
   * The rollout of `action` over {@link DEALS} deals of our own library
   * (`withHiddenCards`' `ownLibraryDeal`: the turn's own deal first, every
   * other zone as it is; dice and coins fall differently in each), and as many
   * as {@link DEALS_MOST} while the mean stands within two errors of `rival`:
   * the end nearest the mean, and what it is short of it by (`luck`). Once the
   * median of five (a live game, 2026-11-25: Jace, Multiverse Architect's −3
   * read as a disaster whenever the turn's deal put Dack Fayden, Helping Hand
   * first), which is as deaf to how good a hit is. `after` is `null` as the
   * first deal's rollout is (the clock).
   */
  private overDeals(
    view: ControllerView,
    action: Action,
    budget: SearchBudget,
    rollout: (state: GameState) => GameState | null,
    rival?: number,
  ): { readonly after: GameState | null; readonly luck: number } {
    const me = this.playerId;
    const aimed = aimedAt(view.state, this.cards, me, action);
    const traded = isTrade(view.state, this.cards, action);
    const ends: GameState[] = [];
    const values: number[] = [];
    const read = () => meanOf(values, (i) => ends[i]!.result.over);
    // A dig for a named card (Demonic Consultation) is cast on odds of its own
    // (`dig.ts`), its miss among them: as it usually comes out.
    const card = action.type === "cast-spell" ? view.state.objects[action.card]?.cardName : undefined;
    const dig = card !== undefined && this.cards.has(card) && digOf(this.cards.get(card).effect) !== null;
    for (let deal = 0; deal < DEALS_MOST; deal += 1) {
      if (deal >= DEALS) {
        if (rival === undefined || dig) break;
        const so = read();
        if (Math.abs(so.mean + this.passSwing - rival) > 2 * so.error) break;
      }
      if (deal > 0) {
        if (spent(budget)) break;
        budget.left -= 1;
      }
      const state =
        deal === 0 ? view.state : withHiddenCards(view.state, this.cards, me, { memory: this.memory, ownLibraryDeal: deal });
      const after = rollout(state);
      if (after === null) {
        if (deal === 0) return { after: null, luck: 0 };
        break;
      }
      ends.push(after);
      values.push(
        after.players[me]?.hasLost === true
          ? -Infinity
          : scoreOutcome(this.outcomeAimed(after, aimed, this.passOutcome, traded), this.weights),
      );
    }
    const { nearest, middle, luck } = read();
    if (dig) return { after: ends[middle]!, luck: 0 };
    return { after: ends[nearest]!, luck };
  }

  /**
   * The rollout of a roll of the planar die, each way it can fall (rule
   * 901.3a), weighed as the die is: a blank on four faces of its six, chaos
   * on one, and on the last a planeswalk, to the plane on top of each of two
   * shuffles, since nobody knows which it is. One rollout in the turn's deal
   * showed the bot one face, and it rolled only where that face was chaos.
   * `after` and `luck` as `overDeals`' are.
   */
  private overPlanarFaces(
    view: ControllerView,
    budget: SearchBudget,
    rollout: (state: GameState) => GameState | null,
  ): { readonly after: GameState | null; readonly luck: number } {
    const me = this.playerId;
    const shuffled = withHiddenCards(view.state, this.cards, me, { memory: this.memory, ownLibraryDeal: 1 });
    const falls: readonly (readonly [state: GameState, face: PlanarFace, twelfths: number])[] = [
      [view.state, "blank", 8],
      [view.state, "chaos", 2],
      [view.state, "planeswalker", 1],
      [{ ...view.state, planechase: shuffled.planechase }, "planeswalker", 1],
    ];
    const ends: GameState[] = [];
    const values: number[] = [];
    for (const [index, [state, face, twelfths]] of falls.entries()) {
      if (index > 0) {
        if (spent(budget)) break;
        budget.left -= 1;
      }
      const after = rollout(withPlanarFace(state, face));
      if (after === null) {
        if (index === 0) return { after: null, luck: 0 };
        break;
      }
      const value =
        after.players[me]?.hasLost === true
          ? -Infinity
          : scoreOutcome(this.outcomeAimed(after, null, this.passOutcome), this.weights);
      for (let n = 0; n < twelfths; n += 1) {
        ends.push(after);
        values.push(value);
      }
    }
    const { nearest, luck } = meanOf(values, (i) => ends[i]!.result.over);
    return { after: ends[nearest]!, luck };
  }

  /** Whether `after`, the board a candidate's turn ends on, is the way out
   * of a board that has us dead (`score`): our own turn, dead as it stands
   * to some opponent alone with everything home, and not dead to the
   * crackback after. */
  private escapes(state: GameState, after: GameState): boolean {
    const me = this.playerId;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me) return false;
    this.deadAsItStands ??=
      this.crackbackLethal(state, false, undefined, undefined, false) && opponentsLethalAlone(state, this.cards, me, undefined, -this.weights.crackbackMargin).length > 0;
    if (!this.deadAsItStands) return false;
    return !after.result.over && after.players[me]?.hasLost === false && !this.crackbackLethal(after, false, undefined, undefined, false);
  }

  /**
   * A priority candidate scored as if nobody acted after it (the `"passive"`
   * rollout): what it's worth on its own. Under the `"acting"` rollout an
   * action that does nothing ties with passing, the rollout after the pass
   * doing the same nothing; scored alone, passing keeps what the action would
   * have spent (a card, a mana's worth of tapped land), so a pointless action
   * loses and one that does something still wins.
   */
  private scoreAlone(view: ControllerView, action: Action, budget: SearchBudget): number | null {
    budget.left -= 1;
    const after = timed(budget, () => simulateAction(view.state, this.cards, action, this.horizon, "passive"));
    if (after === null) return null;
    const outcome = this.outcomeAimed(
      after,
      action.type === "pass-priority" ? null : aimedAt(view.state, this.cards, this.playerId, action),
      this.passAloneOutcome,
      isTrade(view.state, this.cards, action),
    );
    if (action.type === "pass-priority") this.passAloneOutcome = outcome;
    return scoreOutcome(outcome, this.weights);
  }

  /**
   * How `after` reads for us, marked as an interaction's outcome when what
   * led to it was `aimed` at an opponent (`interaction.ts`): a counterspell,
   * removal or a wipe is scored on the player it hit, against how they stood
   * in `passed`, this decision's pass (the bot audit's Q4; `scoreOutcome`).
   */
  private outcomeAimed(after: GameState, aimed: Aimed, passed: EvalOutcome | null, traded = false): EvalOutcome {
    const outcome = outcomeOf(after, this.cards, this.playerId, this.weights.landCap);
    return aimed === null || passed === null ? outcome : aimedOutcome(outcome, passed, aimed, traded);
  }

  /**
   * `action`, a cast or an activation, marked to leave untapped the creatures
   * of ours its payment would tap (`keepUntapped`), where another payment
   * does: a second candidate for the search to weigh beside the first. The
   * payer taps what it likes, and a creature's mana first where only some
   * spells may spend it: a Helga, Skittish Seer seat's Sunblast Angel was
   * paid with Helga, 8/10, whom the Angel then destroyed as a tapped creature,
   * three times in the kept games' turns replayed (2026-12-20), with six
   * lands beside her; and a creature tapped for mana is one that doesn't
   * attack or block. Only creatures with 2 power or 3 toughness: a Llanowar
   * Elves is tapped as before, and most casts get no second candidate.
   * `null` where nothing such is tapped, or the payment needs it.
   *
   * `payable` are those creatures (`creaturesThatPay`), and `payments` what
   * each move seen so far taps of them: the same card's other targets are
   * paid for alike, so the engine is asked once for each cast and not for
   * every target. Asked of all of them, and with no creature that taps for
   * mana out, it took a ninth of all the thinking on the kept games' turns,
   * half of a decision with 112 candidates (2026-12-22).
   */
  private paidAround(
    view: ControllerView,
    action: Action,
    payable: readonly ObjectId[],
    payments: Map<string, readonly ObjectId[]>,
  ): Action | null {
    if (action.type !== "cast-spell" && action.type !== "activate-ability") return null;
    if (action.keepUntapped !== undefined || view.viewAfter === undefined) return null;
    const key = JSON.stringify({ ...action, targets: undefined, division: undefined });
    let tapped = payments.get(key);
    if (tapped === undefined) {
      const usual = view.viewAfter(action);
      tapped =
        usual === null
          ? []
          : payable.filter((id) => usual.state.objects[id]?.zone === "battlefield" && usual.state.objects[id]?.tapped === true);
      payments.set(key, tapped);
    }
    if (tapped.length === 0) return null;
    const around = { ...action, keepUntapped: tapped };
    const other = view.viewAfter(around);
    if (other === null) return null;
    return tapped.some((id) => other.state.objects[id]?.tapped !== true) ? around : null;
  }

  /** Our untapped creatures worth keeping untapped (`paidAround`) that a
   * payment could tap: those with a mana ability, granted ones too. */
  private creaturesThatPay(view: ControllerView): ObjectId[] {
    const state = view.state;
    if (view.viewAfter === undefined) return [];
    return withComputedCache(() =>
      state.zones.shared.battlefield.filter((id) => {
        const object = state.objects[id];
        if (object === undefined || object.controller !== this.playerId || object.tapped) return false;
        const c = computeCharacteristics(state, this.cards, id);
        if (!c.types.includes("creature") || ((c.power ?? 0) < 2 && (c.toughness ?? 0) < 3)) return false;
        return hasManaAbility(state, this.cards, object);
      }),
    );
  }

  /** Whether `action` casts a landfall permanent of ours (`isLandfallPermanent`). */
  private castsLandfall(state: GameState, action: Action): boolean {
    return action.type === "cast-spell" && action.face === undefined && isLandfallPermanent(this.cards, state.objects[action.card]?.cardName ?? "");
  }

  /** Whether `after` has a landfall permanent of ours that `before` hasn't. */
  private landfallArrived(before: GameState, after: GameState): boolean {
    const there = new Set(before.zones.shared.battlefield);
    return after.zones.shared.battlefield.some((id) => {
      const object = after.objects[id];
      return object?.controller === this.playerId && !there.has(id) && isLandfallPermanent(this.cards, rulesTextName(object));
    });
  }

  /**
   * Whether `action` puts a landfall permanent onto the battlefield for us,
   * for the land drop to wait for: casts one, or is aimed at a card that is
   * one (Conduit of Worlds and Avenger of Zendikar in our graveyard, a
   * Reanimate) and played out has it arrive, the mana for it there without the
   * land. One found by a search isn't known before it is made.
   */
  private bringsLandfall(state: GameState, action: Action): boolean {
    if (this.castsLandfall(state, action)) return true;
    if (action.type !== "cast-spell" && action.type !== "activate-ability") return false;
    const aimed = (action.targets ?? []).some((target) => {
      const card = target?.kind === "object" ? state.objects[target.object] : undefined;
      return card !== undefined && card.zone !== "battlefield" && card.zone !== "stack" && isLandfallPermanent(this.cards, card.cardName);
    });
    if (!aimed) return false;
    const after = simulateSettled(state, this.cards, this.playerId, action);
    return after !== null && this.landfallArrived(state, after.state);
  }

  /** The hooks `turn-plan.ts` plans with: the moves the search would list on
   * a board, and the evaluation. */
  private planHooks(budget?: SearchBudget): TurnPlanHooks {
    // A line's end is scored with the swing back at its board, as a single
    // move's is (`swingBack`; `budget` is charged for it): stopped by the
    // clock, the line is worth nothing.
    const swung = (end: GameState, value: number): number => {
      const swing = this.swingBack(end, budget);
      return swing === null ? -Infinity : value + swing - this.answerPrice(end, budget);
    };
    const attacks = new Map<string, readonly AttackerDeclaration[]>();
    return {
      attackThatPays: (state) =>
        attackMakesMana(state, this.cards, this.playerId)
          ? new RealAttacksController(this.playerId, this.cards, this.weights, attacks)
          : null,
      moves: (board) => {
        const listed = this.listCandidates(board);
        // A move kept only if a player dies (`mustKill`) is a move of a line
        // that kills them (`killOrNothing`, held to it in `planLines`).
        for (const [move, victim] of listed.mustKill) this.killOrNothing.set(move, victim);
        return this.oneOfEachCast(
          board.state,
          listed.candidates.filter(
            // Nor a roll of the planar die: where a line goes from there is
            // chance.
            (a) =>
              a.type !== "pass-priority" && a.type !== "roll-planar-die" && !listed.heldForCombat.has(a) && !listed.waiting.has(a),
          ),
        );
      },
      // A line with an interaction in it is scored as the one-move search
      // scores that move, against the same pass.
      value: (state, line) =>
        swung(
          state,
          line === undefined || this.passOutcome === null
            ? evaluateState(state, this.cards, this.playerId, this.weights)
            : scoreOutcome(
                this.outcomeAimed(
                  state,
                  aimedByLine(this.cards, this.playerId, line.steps, line.before),
                  this.passOutcome,
                  tradedByLine(this.cards, this.playerId, line.steps, line.before),
                ),
                this.weights,
              ),
        ) - (line === undefined ? 0 : this.lineGivesUp(line.steps, line.before, budget)),
      // A move left to chance, as the one-move search weighs it
      // (`overDeals`): the turn's deal and four more. Cast Jace, then his
      // −3, was a line on the turn's deal alone, and the plan played the +1.
      redeals: (state, move) =>
        this.leftToChance(state, move)
          ? Array.from({ length: DEALS - 1 }, (_, i) =>
              withHiddenCards(state, this.cards, this.playerId, { memory: this.memory, ownLibraryDeal: i + 1 }),
            )
          : null,
      opens: (state, move) =>
        move.type === "activate-ability" &&
        opensTapAbility(state, this.cards, this.playerId, move, this.activatedOn(state, move.source, move.abilityIndex, undefined)),
      // One that makes mana this turn, where there is one: for the turn's plan
      // that is all it is (which land is best is `bestLand`'s).
      land: (view, unknown) => {
        const lands = view.legalActions().flatMap((l) => (l.kind === "play-land" && !unknown.has(l.card) ? [l] : []));
        const ready = lands.find((l) => this.landMakesMana(l.cardName) && !this.entersTapped(view.state, l.card, l.cardName));
        const land = ready ?? lands[0];
        return land === undefined ? null : this.toPlayLand(land);
      },
      mayAttack: (state) => {
        const me = this.playerId;
        const opponents = state.turnOrder.filter((p) => p !== me && !state.players[p].hasLost);
        return withComputedCache(() =>
          state.zones.shared.battlefield.some((id) => {
            const object = state.objects[id];
            if (object === undefined || object.controller !== me || object.tapped) return false;
            if (!computeCharacteristics(state, this.cards, id).types.includes("creature")) return false;
            return opponents.some((p) => whyCannotAttack(state, this.cards, me, id, p) === null);
          }),
        );
      },
    };
  }

  /** Whether each move of `line` that was listed only for a player it could
   * kill (`killOrNothing`) comes to that. */
  private killsAsListed(line: PlannedLine): boolean {
    return line.steps.every((step) => {
      const victim = step === "combat" ? undefined : this.killOrNothing.get(step);
      return victim === undefined || line.end.players[victim]?.hasLost === true;
    });
  }

  /**
   * Whether the only lands we can play return one as they enter (Rakdos
   * Carnarium) and a spell may be cast first: the land comes in tapped, so it
   * pays for nothing this turn, and with none of ours tapped yet it takes back
   * one that would have. Laid first, two Swamps and a Signet were a mana short
   * of Mayhem Devil (a hunt game, b04 turn 12, 2026-12-24); 26 of the 30 in 617
   * kept games were laid before a land was tapped.
   */
  private bounceLandWaits(state: GameState, lands: readonly Action[], candidates: readonly Action[]): boolean {
    if (lands.length === 0) return false;
    const bounces = lands.every((a) => {
      const name = a.type === "play-land" ? state.objects[a.card]?.cardName : undefined;
      return name !== undefined && this.cards.has(name) && bouncesALand(this.cards.get(name));
    });
    if (!bounces || !candidates.some((a) => a.type === "cast-spell")) return false;
    const ours = state.zones.shared.battlefield
      .map((id) => state.objects[id])
      .filter((o) => o?.controller === this.playerId && this.cards.has(o.cardName) && this.cards.get(o.cardName).types.includes("land"));
    return ours.length > 0 && ours.every((o) => !o.tapped);
  }

  /**
   * What to do before `land` where a permanent of ours doubles something as a
   * land enters (`doublersOnLand`: Tifa Lockhart's power): the turn is planned
   * from the land on, and its best lines tried again with the land after
   * their moves, as late before combat as they can still be paid for. `null`
   * where the land may as well go first.
   *
   * The land is otherwise played before any move is weighed (`landRule`), so
   * with Tifa out already Wrecking Ball Arm's 7 power was put on her after
   * the Forest had doubled 1 (THSZZ-1 turn 17, 2026-12-22). Of those
   * permanents alone: every land waiting for the search was worse as often
   * as better, and the same asked of any landfall permanent only worse. And a
   * pump spell first, where that kills (`pumpBeforeTheLand`).
   */
  private beforeTheLand(view: ControllerView, land: Action): Action | null {
    const state = view.state;
    const me = this.playerId;
    if (land.type !== "play-land" || this.planMode === null || state.zones.shared.stack.length > 0) return null;
    // As for any plan (`planLines`): an instant kept back keeps its mana.
    if (this.instantHeld !== null && this.instantHeld.turn === state.turn.number) return null;
    const doublers = doublersOnLand(state, this.cards, me);
    if (doublers.length === 0) return null;
    const budget = this.budget();
    const hooks = this.planHooks(budget);
    // These lines are valued plainly: there is no pass yet to hold an
    // interaction against.
    this.passOutcome = null;
    const limits: TurnPlanLimits = {
      ...this.planLimits(),
      clock: { out: () => outOfTime(budget), timed: (simulate) => timed(budget, simulate) },
    };
    const unknown = unknownCards(state, this.cards, me, this.memory.placed[me]);
    const played = timed(budget, () => simulateSettled(state, this.cards, me, land));
    if (played === null || played.state.result.over) return null;
    const firsts = hooks.moves(played.controllerView(me)).filter((a) => {
      const id = a.type === "cast-spell" ? a.card : a.type === "activate-ability" ? a.source : undefined;
      return id === undefined || !unknown.has(id);
    });
    // What the turn comes to with the land first, whatever else is done in it,
    // nothing included.
    let least: number | null = null;
    let best: PlannedLine | null = null;
    let usual: GameState | null = null;
    let tried = 0;
    const seen = new Set<string>();
    for (const planned of firsts.length === 0 ? [] : planTurn(played.state, this.cards, me, firsts, hooks, limits, unknown)) {
      if (!this.killsAsListed(planned)) continue;
      const { steps, value, end } = planned;
      usual ??= end;
      // The best of them leaves us dead to the swing back: which way out there
      // is, if any, is for the whole search and the attack's own to find, and
      // they start from the land. B5YUH-2 turn 16 returned a land for a kicked
      // Chocobo Kick, 4 points the better of two losing turns, where Tifa grown
      // by two Forests killed the player it was dying to.
      if (least === null && openToCrackback(end, this.cards, me, this.weights)) break;
      least ??= Math.max(value, timed(budget, () => passLine(played.state, this.cards, me, hooks))?.value ?? -Infinity);
      const fight = steps.indexOf("combat");
      const before = fight < 0 ? steps.length : fight;
      if (before === 0) continue;
      // The same moves in another order, or with something after combat.
      const key = JSON.stringify(steps.slice(0, before).map((step) => JSON.stringify(step)).sort());
      if (seen.has(key)) continue;
      seen.add(key);
      if (tried >= LAND_TRIES || outOfTime(budget)) break;
      tried += 1;
      for (let at = before; at > 0 && !outOfTime(budget); at -= 1) {
        const order = [...steps.slice(0, at), land, ...steps.slice(at)];
        const line = timed(budget, () => replayLine(state, this.cards, me, order, hooks));
        if (line === null || !this.killsAsListed(line)) continue;
        if (line.value > (best?.value ?? least) + TIE && this.lineSafe(line, budget)) best = line;
        break;
      }
    }
    const pumped = this.pumpBeforeTheLand(view, land, doublers, best?.steps ?? null, best?.end ?? usual, hooks, budget);
    const [first, ...rest] = (pumped ?? best)?.steps ?? [];
    if (first === undefined || first === "combat") return null;
    // A kill is played out as it was found: the pump is the last thing before
    // the land.
    if (pumped !== null) this.turnPlan = { turn: state.turn.number, steps: [...rest], boards: pumped.boards.slice(1), covered: true, hurried: null };
    this.lastDecision = audit("priority", budget, "before the land");
    return first;
  }

  /**
   * The turn's line with a pump spell on one of `doublers` just before `land`,
   * where that kills a player the turn leaves alive without it (`usual`, how it
   * ends); `null` for none.
   *
   * A pump waits for blocks (`listCandidates` leaves it out of our own main
   * phase), but one made before the land is doubled with the rest. Tifa
   * Lockhart at 8 with Buster Sword, a Forest and Invigorate in hand was the
   * game at 37 life; the Forest went first and 25 were left (kept game H6UYP-1
   * turn 9, 2026-12-28).
   */
  private pumpBeforeTheLand(
    view: ControllerView,
    land: Action,
    doublers: readonly ObjectId[],
    steps: readonly PlanStep[] | null,
    usual: GameState | null,
    hooks: TurnPlanHooks,
    budget: SearchBudget,
  ): PlannedLine | null {
    const state = view.state;
    const me = this.playerId;
    const pumps = view.legalActions().flatMap((offer) => {
      if (offer.kind !== "cast-spell") return [];
      return candidateActions(aimOffer(state, this.cards, me, offer), me).filter(
        (cast) =>
          cast.type === "cast-spell" &&
          actionTexts(state, this.cards, cast).every((text) => onlyHelpsAttack(text.effect)) &&
          ((cast.targets ?? []).length === 0 ||
            (cast.targets ?? []).some((target) => target?.kind === "object" && doublers.includes(target.object))),
      );
    });
    if (pumps.length === 0) return null;
    const fallen = (end: GameState): number => end.turnOrder.filter((p) => p !== me && end.players[p].hasLost).length;
    const passed = usual ?? timed(budget, () => replayLine(state, this.cards, me, [land], hooks))?.end;
    if (passed === undefined || passed.result.over) return null;
    let best: PlannedLine | null = null;
    // Into the best line there is, then with nothing else cast.
    for (const base of steps === null ? [[land]] : [steps, [land]]) {
      const at = base.indexOf(land);
      if (at < 0) continue;
      for (const pump of pumps.slice(0, LAND_TRIES)) {
        if (outOfTime(budget)) return best;
        const line = timed(budget, () => replayLine(state, this.cards, me, [...base.slice(0, at), pump, ...base.slice(at)], hooks));
        if (line === null || fallen(line.end) <= fallen(passed) || !this.lineSafe(line, budget)) continue;
        if (best === null || line.value > best.value + TIE) best = line;
      }
      if (best !== null) break;
    }
    return best;
  }

  /**
   * Whether this decision's one-move rollouts are the plan's: to the end of
   * the turn, under the `"combat"` policy, our seat answered by its
   * stand-in. Under `"acting"` they play our turn on, and a line passed out
   * is on another scale (about half differ, by up to 60 points: the bot
   * audit's S4), so there the plan scores its own first moves and is
   * compared with its own line for the one-move answer (`planLines`).
   */
  private plansAsScored(): boolean {
    return this.horizon === "turn" && this.decisionRollout === "combat";
  }

  private planLimits(): TurnPlanLimits {
    return { depth: PLAN_DEPTH, beam: PLAN_BEAM, simulations: this.planSimulations };
  }

  /**
   * What a move lets us do next, as a whole plan (`plan`): the best line for our turn
   * (`planTurn`), its first step played if the line beats `bestScore`, the
   * one-move search's best, and the rest kept for `continueTurnPlan`. Under
   * `"next-turn"` the best line for each of the best `PLAN_REFINE_LINES`
   * first moves — and the one-move answer, as a line of its own — are each
   * played on through our next turn (`nextTurnValue`), and that decides
   * between them.
   *
   * Asked only where a plan could differ from the one-move search: in our
   * own main phase with nothing on the stack, when some first move, once
   * resolved, leaves another to make. `null` when the one-move answer
   * stands.
   */
  private planLines(
    view: ControllerView,
    candidates: readonly Action[],
    scored: ReadonlyMap<Action, number>,
    mustKill: ReadonlyMap<Action, PlayerId>,
    heldForCombat: ReadonlySet<Action>,
    best: Action,
    bestScore: number,
    budget: SearchBudget,
    payoff: Action | null = null,
    led: PayoffLine | null = null,
  ): { readonly action: Action; readonly score: number } | null {
    this.lastFollowUp = null;
    const state = view.state;
    const me = this.playerId;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me) return null;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return null;
    if (state.zones.shared.stack.length > 0 || state.awaiting !== null) return null;
    // An instant kept back this turn has its mana kept too (`instantHeld`):
    // a line's moves aren't asked what they leave of it, so no line is made.
    if (this.instantHeld !== null && this.instantHeld.turn === state.turn.number) return null;
    // A window the plan has a step for was replayed (`continueTurnPlan`)
    // before any search; one searched here plans afresh.
    this.turnPlan = null;
    // Not a move the one-move search just marked unsafe (`lastUnsafe`): a
    // line is valued by the plain evaluation, which has no such term, so the
    // planner returned the stationing the search had refused (the bot
    // audit's Q6, 2026-11-10).
    // A move kept only if a player dies (`mustKill`) starts a line too,
    // scored or not: alone it leaves a blocker, and two Murders at two
    // Angels with twelve power waiting were each dropped for that, the kill
    // never looked for (`bot:probe -- clear-the-way`, failing from the
    // removal holds of 2026-12-19 to 2026-12-20). The line is held to the
    // kill below.
    for (const [move, victim] of mustKill) this.killOrNothing.set(move, victim);
    const firsts = this.oneOfEachCast(
      state,
      candidates.filter(
        (a) =>
          a.type !== "pass-priority" &&
          scored.has(a) &&
          !mustKill.has(a) &&
          !heldForCombat.has(a) &&
          !this.lastUnsafe.includes(a),
      ),
      scored,
    );
    // Beside them, not among them (`planTurn`'s `extras`).
    const killFirsts = this.oneOfEachCast(
      state,
      candidates.filter((a) => mustKill.has(a) && !heldForCombat.has(a) && !this.lastUnsafe.includes(a)),
    );
    if (firsts.length === 0 && killFirsts.length === 0) return null;
    // A move that wins this turn needs no plan. Where the rollouts play our
    // turn on, it wins by what v1 does after it, and a line that wins by its
    // own moves is still worth finding: those can be followed.
    const wins = wonThisTurn(bestScore, state.turn.number);
    if (wins && this.plansAsScored()) return null;
    const hooks = this.planHooks(budget);
    // Under a clock, the plan has what the one-move search left of it, on
    // the search's own predictive stop: past the deadline it scores nothing,
    // and the one-move answer stands.
    const limits = {
      ...this.planLimits(),
      clock: { out: () => outOfTime(budget), timed: <T>(simulate: () => T): T => timed(budget, simulate) },
    };
    const unknown = unknownCards(state, this.cards, me, this.memory.placed[me]);
    const asScored = this.plansAsScored();
    // Before the lines, which on a crowded board spend all the time there is.
    const ahead = wins ? null : this.payoffAhead(state, best, firsts, scored, hooks, budget);
    let lead = wins ? null : ahead !== null && (led === null || ahead.line.value > led.line.value + TIE) ? ahead : led;
    const { carried } = this;
    const [next] = carried?.steps ?? [];
    if (!wins && carried !== null && next !== undefined && next !== "combat") {
      const line = { ...carried, value: hooks.value(carried.end, carried) };
      if (lead === null || line.value > lead.line.value + TIE) lead = { offer: next, line };
    }
    const counted = wins ? null : this.countedLast(state, firsts, hooks, budget);
    if (counted !== null && (lead === null || counted.line.value > lead.line.value + TIE)) lead = counted;
    if (!wins) lead = betterLed(lead, this.pastOurShroud(state, candidates, firsts, scored, hooks, budget));
    const planned = planTurn(
      state,
      this.cards,
      me,
      firsts,
      hooks,
      limits,
      unknown,
      this.planMode === "turn",
      asScored ? this.lastEnds : undefined,
      asScored || best.type === "pass-priority" ? undefined : best,
      this.enablers(state, firsts),
      killFirsts,
    );
    // A line with a kill-or-nothing move in it is a line that kills.
    const lines = planned.filter((line) => this.killsAsListed(line));
    // Each line traced as an answer for its first move, so
    // `scenario-fit.ts`' replay weighs what the plan weighed.
    for (const line of lines) {
      const step = line.steps[0];
      if (step === undefined) continue;
      const first: Action = step === "combat" ? { type: "pass-priority", player: me } : step;
      this.trace?.(first, line.end);
      this.onScore?.(first, line.value);
    }
    const chains = lines.some((line) => line.steps.length > 1);
    /** How much more than the turn without it the line chosen is worth. */
    let over = 0;
    let chosen = lines[0];
    if (chosen === undefined) return null;
    // The best line for each of the best few first moves, twins (two Bolts
    // at the same target) counted once.
    const firstKey = (line: PlannedLine): string => {
      const step = line.steps[0];
      if (step === undefined || step === "combat") return "combat";
      const id = step.type === "cast-spell" || step.type === "play-land" ? step.card : undefined;
      return JSON.stringify({ ...step, card: id === undefined ? undefined : state.objects[id]?.cardName });
    };
    const close: PlannedLine[] = [];
    const firstsSeen = new Set<string>();
    for (const line of lines) {
      if (close.length >= PLAN_REFINE_LINES) break;
      const key = firstKey(line);
      if (firstsSeen.has(key)) continue;
      firstsSeen.add(key);
      close.push(line);
    }
    // The one-move answer as a line: its first step, then the turn passed —
    // or, for passing, the turn passed with no step at all.
    const alone =
      best.type === "pass-priority"
        ? undefined
        : lines.find((line) => line.steps.length === 1 && sameStep(line.steps[0], best));
    // Where a plan can't differ from the one-move search, nothing more is
    // spent: no line chains, so each is one move it already weighed — unless,
    // under "next-turn", our next turn might tell the first moves apart:
    // there are two, it isn't already won, and some line leaves a card in
    // hand for it (a second Bolt to come). Or unless the search read its
    // moves with v1 playing our turn on after each (`"acting"`, a hand with a
    // cast payoff): there a line of one move is another reading of it, the
    // turn passed. Vindicate on Gwaihir with the Hero kept home was 14 better
    // than the answer, and read 15 worse for v1's attack after it (68SG2-1
    // turn 15, the clock having stopped the plan at its first moves).
    const leavesACard = close.some((line) => (line.end.zones.perPlayer[me]?.hand.length ?? 0) > 0);
    const nextTurn =
      this.planMode === "next-turn" && close.length > 1 && leavesACard && !chosen.end.result.over;
    const single = !chains && !nextTurn && lead === null;
    if (single && (asScored || wins || !(chosen.value > bestScore + TIE))) return null;
    if (nextTurn) {
      // The one-move answer is weighed first and keeps every tie: a line
      // replaces it only by playing our next turn strictly better.
      const baseline = alone ?? passLine(state, this.cards, me, hooks);
      const order = baseline === null ? close : [baseline, ...close.filter((line) => line !== baseline)];
      let top = -Infinity;
      for (const line of order) {
        const later = nextTurnValue(line, this.cards, me, hooks, limits, unknown);
        // Stopped by the deadline: the one-move answer stands.
        if (later === null) return null;
        // Our next turn is scored plainly; what an interaction in this line
        // took from the player it hit is still this line's.
        const value = later + (hooks.value(line.end, line) - hooks.value(line.end));
        if (value > top + (line === order[0] ? 0 : TIE)) {
          top = value;
          chosen = line;
        }
      }
      if (chosen.steps.length === 0 || !this.lineSafe(chosen, budget)) return null;
    } else {
      // What a line must beat: the one-move answer, on the lines' own scale.
      // That is its score when the search rolled it out as a line is
      // (`plansAsScored`). When it didn't (`"acting"` plays our turn on
      // after the move, so a line passed out was held to a bar it mostly
      // couldn't reach, and now and then cleared one it shouldn't have: the
      // bot audit's S4), it's the plan's own line for that move, or for
      // passing. An answer that isn't one plain move (a batch, an untap
      // plan, a land with its crack) has no such line and keeps its score,
      // as does one no line may begin with (a wipe held for combat).
      let bar = bestScore;
      if (single) {
        // The answer's own better reading: the line's for its move, or with
        // everything v1 does after it. Against the line's alone, Abstract
        // Performance replaced a turn of four spells (E2PZB-1 turn 24).
        bar = Math.max(bestScore, alone?.value ?? -Infinity);
      } else if (wins) {
        // Only another win replaces one.
        bar = bestScore - 0.5;
      } else if (!asScored && best.type !== "pass-priority" && scored.get(best) === bestScore) {
        bar = alone?.value ?? bestScore;
      } else if (!asScored && best.type === "pass-priority") {
        if (outOfTime(budget)) return null;
        const passed = timed(budget, () => passLine(state, this.cards, me, hooks));
        if (passed === null) return null;
        bar = passed.value;
      }
      // The best line that beats it and taps nothing into the crackback
      // along the way (`lineSafe`).
      const found = lines.find((line, i) => {
        if (!(line.value > bar + TIE)) return true;
        return i < PLAN_SAFE_LINES && this.lineSafe(line, budget);
      });
      const safe = found !== undefined && found.value > bar + TIE ? found : undefined;
      if (safe === undefined) {
        // The one move stands, unless a payoff goes ahead of it (below):
        // Molten Gatekeeper alone finished an opponent, no line beat that, and
        // Warleader's Call was cast last (VDC63-1 turn 31).
        // And not one worth its score for what is to follow it, as a kill in
        // two plays is (`killOpened`): read as that move and nothing more, a
        // Secret Rendezvous that ended Alice with the equip after it had a
        // Managorger Hydra put ahead, and its mana gone (`bot:kills` on
        // `bot:own-scores` game 3114 turn 26, 2026-12-30).
        const itself = alone !== undefined && (scored.get(best) === bestScore || alone.value >= bestScore - TIE) ? alone : undefined;
        const stands = itself ?? (lead !== null && lead.line.value > bar + TIE ? lead.line : undefined);
        if (wins || stands === undefined || !this.payoffReading) return null;
        chosen = stands;
      } else {
        chosen = safe;
        over = chosen.value - bar;
      }
    }
    if (lead !== null && lead.line !== chosen && lead.line.value > chosen.value + TIE) {
      this.trace?.(lead.offer, lead.line.end);
      this.lastPayoffAhead = { action: lead.offer, over: best, same: false };
      chosen = lead.line;
    }
    // **The payoff first, when that costs nothing.** A payoff the line casts
    // after its first move (`payoffFirst`'s: Garruk's Uprising behind the
    // Dragon it would see enter) is moved to the front and the line played
    // again; it replaces the line when it scores no worse. The planner
    // itself seldom tries that order: its lines start from the best few
    // first moves (`PLAN_BEAM`), and a payoff alone is an enchantment that
    // does nothing yet. And when it does, the two orders can tie (the
    // Uprising's own enters-draw sees the Dragon cast before it, on an
    // empty board: a card either way), and the tie went to the creature —
    // which the draw then depends on staying alive (a live misplay,
    // 2026-11-17). The one-move search has always given the payoff its
    // ties (`preferred`, above).
    const payoffAt =
      payoff?.type === "cast-spell"
        ? chosen.steps.findIndex((step) => step !== "combat" && step.type === "cast-spell" && step.card === payoff.card)
        : -1;
    if (payoff !== null && payoffAt > 0 && !outOfTime(budget)) {
      const steps = [payoff, ...chosen.steps.slice(0, payoffAt), ...chosen.steps.slice(payoffAt + 1)];
      const moved = timed(budget, () => replayLine(state, this.cards, me, steps, hooks));
      // "No worse" is also an end that differs only in which cards of our
      // library went where (`sameKnownEnd`): the two orders draw and exile
      // in a different order, the rollouts know the library's and the seat
      // doesn't, and a land drawn where the other order drew a spell is 0.4
      // either way — which sent the Dragon first again on the live game's
      // own library.
      const same = moved !== null && sameKnownEnd(moved.end, chosen.end, me);
      const over = chosen.steps[0];
      if (
        moved !== null &&
        over !== undefined &&
        over !== "combat" &&
        (same || moved.value >= chosen.value - TIE) &&
        this.lineSafe(moved, budget)
      ) {
        this.trace?.(payoff, moved.end);
        this.lastPayoffAhead = { action: payoff, over, same };
        chosen = moved;
      }
    }
    // **And any payoff the deck reading names** (`payoffReading`,
    // `readingPays`): a permanent the line casts after a card that, cast or
    // entering, causes what it triggers on, is moved to just ahead of that
    // card and the line played again, kept on the same "no worse". The
    // Rabbit a Hare Apparent makes under Caretaker's Talent and the creature
    // Merciless Executioner has sacrificed under Morbid Opportunist are
    // neither a spell cast nor the card entering, so `payoffFirst` names
    // neither (the EDHREC average-deck survey, 2026-12-14). Asked of the
    // line's own casts, not of the hand: a hand holds payoffs the line
    // never casts.
    if (this.payoffReading) {
      const castOf = (step: PlanStep | undefined): string | undefined =>
        step !== undefined && step !== "combat" && step.type === "cast-spell" && step.face === undefined
          ? state.objects[step.card]?.cardName
          : undefined;
      // Or one the cast itself sets off (`paysOffFor`): Warleader's Call for
      // Molten Gatekeeper and Suture Priest entering, 22 damage to each
      // opponent for 18 behind them (VDC63-1 turn 31, 2026-12-21).
      const pays = (payoffName: string, step: PlanStep | undefined): boolean =>
        castOf(step) !== undefined && step !== undefined && step !== "combat" && this.setsOff(state, payoffName, step);
      let movedAhead = false;
      for (let at = 1; at < chosen.steps.length && !outOfTime(budget); at += 1) {
        const step = chosen.steps[at];
        const name = castOf(step);
        if (step === undefined || step === "combat" || name === undefined) continue;
        const behind = chosen.steps.findIndex((earlier, i) => i < at && pays(name, earlier));
        if (behind < 0) continue;
        const steps = [...chosen.steps.slice(0, behind), step, ...chosen.steps.slice(behind, at), ...chosen.steps.slice(at + 1)];
        const moved = timed(budget, () => replayLine(state, this.cards, me, steps, hooks));
        const over = chosen.steps[behind];
        if (moved === null || over === undefined || over === "combat") continue;
        const same = sameKnownEnd(moved.end, chosen.end, me);
        if ((same || moved.value >= chosen.value - TIE) && this.lineSafe(moved, budget)) {
          this.trace?.(step, moved.end);
          this.lastPayoffAhead = { action: step, over, same };
          chosen = moved;
          movedAhead = true;
          break;
        }
      }
      // A payoff the line never casts, castable now, for a card the line
      // does cast: the line with the payoff put in just ahead of that card
      // (and, where the mana no longer reaches the rest, the line cut off
      // after that card). Another line, not another order of this one, so it
      // must score better, not merely no worse. Sephiroth's plan was
      // Merciless Executioner, then The Meathook Massacre, with Morbid
      // Opportunist in hand: the planner's beam starts from the best few
      // first moves, and the Opportunist alone is a 1/3.
      if (!movedAhead) {
        const inLine = new Set(chosen.steps.flatMap((s) => (s !== "combat" && s.type === "cast-spell" ? [s.card] : [])));
        let tried = 0;
        let better: { readonly line: PlannedLine; readonly offer: Action; readonly over: Action } | null = null;
        for (const offer of candidates) {
          if (tried >= PAYOFF_READING_TRIES || outOfTime(budget)) break;
          const name = castOf(offer);
          if (offer.type !== "cast-spell" || name === undefined || inLine.has(offer.card)) continue;
          const behind = chosen.steps.findIndex((earlier) => pays(name, earlier));
          const over = chosen.steps[behind];
          if (over === undefined || over === "combat") continue;
          tried += 1;
          // With the rest of the line; or, where the mana no longer reaches
          // it, with those of the rest that set the payoff off too; or alone.
          const head = [...chosen.steps.slice(0, behind), offer, over];
          const rest = chosen.steps.slice(behind + 1);
          const fed = rest.filter((step) => pays(name, step));
          const tails = [rest, ...(fed.length > 0 && fed.length < rest.length ? [fed] : []), ...(rest.length > 0 ? [[]] : [])];
          let line: PlannedLine | null = null;
          for (const tail of tails) {
            line = timed(budget, () => replayLine(state, this.cards, me, [...head, ...tail], hooks));
            if (line !== null || outOfTime(budget)) break;
          }
          if (line === null || !(line.value > (better?.line.value ?? chosen.value) + TIE)) continue;
          if (this.lineSafe(line, budget)) better = { line, offer, over };
        }
        if (better !== null) {
          this.trace?.(better.offer, better.line.end);
          this.lastPayoffAhead = { action: better.offer, over: better.over, same: false };
          chosen = better.line;
        }
      }
    }
    // **A landfall permanent ahead of the lands, when that costs nothing.**
    // One the line casts after a land drop or a fetch is moved to just before
    // the first of them, on the same "no worse" as a payoff: the line may stop
    // short of the land it would see next, so the two orders can tie. The
    // simulations ran out on Windswept Heath, then Nissa, Resurgent Animist,
    // before any line had cast her and cracked the Heath too, and she saw one
    // land of two (YUBYH-1 turn 15, 2026-12-28). Where the land pays for her,
    // the engine refuses the other order and the line stands.
    if (this.lastPayoffAhead === null && !outOfTime(budget)) {
      const landAt = chosen.steps.findIndex((step, i) => {
        const board = chosen.before[i];
        if (step === "combat" || board === undefined) return false;
        return step.type === "play-land" || (step.type === "activate-ability" && this.isFreeFetch(board, step.source, step.abilityIndex));
      });
      const boardsAfter = [...chosen.before.slice(1), ...(chosen.last === undefined ? [] : [chosen.last])];
      const castAt = chosen.steps.findIndex((step, i) => {
        const [before, after] = [chosen.before[i], boardsAfter[i]];
        if (i <= landAt || step === "combat" || before === undefined) return false;
        return this.castsLandfall(before, step) || (after !== undefined && this.landfallArrived(before, after));
      });
      const step = chosen.steps[castAt];
      const over = chosen.steps[landAt];
      if (step !== undefined && step !== "combat" && over !== undefined && over !== "combat") {
        const steps = [
          ...chosen.steps.slice(0, landAt),
          step,
          ...chosen.steps.slice(landAt, castAt),
          ...chosen.steps.slice(castAt + 1),
        ];
        const moved = timed(budget, () => replayLine(state, this.cards, me, steps, hooks));
        if (moved !== null) {
          const same = sameKnownEnd(moved.end, chosen.end, me);
          if ((same || moved.value >= chosen.value - TIE) && this.lineSafe(moved, budget)) {
            this.trace?.(step, moved.end);
            this.lastPayoffAhead = { action: step, over, same };
            chosen = moved;
          }
        }
      }
    }
    // **The draw first, when that costs nothing.** What a draw turns up is a
    // land still to play or a better use for the mana, and the line that
    // draws before the rest of it can use it; but a plan never knows what it
    // draws, so the two orders score the same and the bigger play went first.
    // Not ahead of combat, nor of a payoff just put in front.
    if (this.lastPayoffAhead === null && !outOfTime(budget)) {
      const passed = candidates.find((a) => a.type === "pass-priority");
      const over = passed === undefined ? -Infinity : (scored.get(passed) ?? -Infinity);
      const worth = firsts.filter((a) => (scored.get(a) ?? -Infinity) > over);
      chosen = this.rocksFirst(state, chosen, worth, scored, hooks, budget);
      chosen = this.drawFirst(state, this.toADraw(state, chosen, hooks, unknown, budget), hooks, budget);
    }
    const [first, ...rest] = chosen.steps;
    if (first === undefined) return null;
    if (sameStep(first, best) && rest.length === 0) return null;
    // Attacking first and finishing them after counts on blocks v1 makes for
    // them. A play whose own turn ends with a player dead, the blockers gone
    // before combat, isn't given up for a plan that kills no more: Earthquake
    // for two before two Craw Wurms at 14 life was put off until after an
    // attack the bot then didn't make, three Bears being home to block it (a
    // probe, 2026-12-17).
    const dead = (board: GameState): number => board.turnOrder.filter((p) => p !== me && board.players[p]?.hasLost === true).length;
    if (first === "combat" && this.killsNow.has(best) && dead(chosen.end) <= (this.passOutcome?.eliminated ?? 0) + 1) return null;
    const covered = rest.length > 1 && this.tapGuard !== null && this.endsCovered(chosen, this.tapGuard);
    const boards = chosen.boards.slice(1);
    const hurried = outOfTime(budget) ? { ...chosen, steps: rest, boards, before: chosen.before.slice(1) } : null;
    this.turnPlan = { turn: state.turn.number, steps: [...rest], boards: [...boards], covered, hurried };
    // A line that passes to combat to make a move after it holds that move's
    // mana through combat, as a wipe held for combat does (`heldPlay`), and
    // that of the moves after it: Weftstalker Ardent's {R} was kept, and
    // Subtlety took what Witty Roastmaster was to be cast with (P966V-1 turn
    // 17, 2026-12-28).
    const [after, ...then] = rest.flatMap((step) => (step === "combat" ? [] : [step]));
    if (first === "combat" && after !== undefined) {
      this.heldPlay = { turn: state.turn.number, action: after, then, worth: over };
    }
    const action: Action = first === "combat" ? { type: "pass-priority", player: me } : first;
    if (after !== undefined) this.lastFollowUp = { action, score: chosen.value, then: after };
    return { action, score: Math.max(chosen.value, bestScore) };
  }

  /** Whether `step` casts something whose effect counts what is out: Gray
   * Merchant of Asphodel's devotion. */
  private countsTheBoard(state: GameState, step: Action): boolean {
    const def = this.castDefinition(state, step);
    if (def === null) return false;
    const enters = def.triggered.filter((t) => t.trigger.on === "enters-battlefield" && t.trigger.who === "self").map((t) => t.effect);
    return /"(devotionTo|countOf)"/.test(JSON.stringify([def.effect, ...enters]));
  }

  /** Whether `step` casts a permanent that counts nothing itself. */
  private raisesTheCount(state: GameState, step: Action): boolean {
    const def = this.castDefinition(state, step);
    return def !== null && !def.types.includes("instant") && !def.types.includes("sorcery") && !this.countsTheBoard(state, step);
  }

  private castDefinition(state: GameState, step: Action): CardDefinition | null {
    if (step.type !== "cast-spell" || step.face !== undefined) return null;
    const name = state.objects[step.card]?.cardName;
    return name !== undefined && this.cards.has(name) ? this.cards.get(name) : null;
  }

  /**
   * A cast that counts what we have out, behind up to three permanents we
   * could cast first; the best such line, or `null`.
   *
   * The planner's beam ranks first moves by the turn passed after them, so the
   * drain that is there now led, and three free Zombies that would have made
   * it nine and not four came behind it: 46 ± 10 points of win chance over
   * twelve deals (a hunt game, a11 turn 30, 2026-12-24). Asked before the
   * planner's lines, as `payoffAhead` is: they take what time there is.
   */
  private countedLast(state: GameState, firsts: readonly Action[], hooks: TurnPlanHooks, budget: SearchBudget): PayoffLine | null {
    if (!this.payoffReading) return null;
    const counter = firsts.find((a) => this.countsTheBoard(state, a));
    if (counter === undefined) return null;
    const cards = new Set<ObjectId>();
    const others = firsts.filter((a) => {
      if (a.type !== "cast-spell" || !this.raisesTheCount(state, a) || cards.has(a.card)) return false;
      cards.add(a.card);
      return true;
    });
    if (others.length === 0) return null;
    const first = others.slice(0, 3);
    let best: PayoffLine | null = null;
    for (const ahead of [first, ...(first.length > 1 ? first.map((one) => [one]) : [])]) {
      if (outOfTime(budget)) break;
      const line = timed(budget, () => replayLine(state, this.cards, this.playerId, [...ahead, counter], hooks));
      if (line === null || line.value <= (best?.line.value ?? -Infinity) + TIE || !this.lineSafe(line, budget)) continue;
      best = { offer: ahead[0]!, line };
      // All of them fit: fewer count less.
      if (ahead === first) break;
    }
    return best;
  }

  /** Whether `action` moves an Equipment that gives shroud (Lightning Greaves)
   * off a creature of ours, for nothing. Whispersilk Cloak's {2} there and {2}
   * back was no better than leaving it (0.7 ± 5.1 points of win chance,
   * URAJ2-2 turn 28). */
  private takesOurShroudOff(state: GameState, action: Action): action is Extract<Action, { type: "activate-ability" }> {
    if (action.type !== "activate-ability" || !this.equips(state, action) || this.equipsWhereItIs(state, action)) return false;
    const source = state.objects[action.source];
    if (source === undefined || source.attachedTo === null || state.objects[source.attachedTo]?.controller !== this.playerId) return false;
    const def = this.cards.get(rulesTextName(source));
    const ability = def.activated[action.abilityIndex];
    return (
      ability !== undefined &&
      isFreeCost(ability.cost) &&
      def.static.some((s) => s.affects?.scope === "attached" && s.grantKeywords?.includes("shroud") === true)
    );
  }

  /**
   * A move at a creature of ours that only our own Equipment's shroud keeps it
   * from (rule 702.18a; Lightning Greaves), as one line: the Equipment onto
   * another creature, the move, the Equipment back, and one move more where
   * the mana reaches it. The best such line, or `null`.
   *
   * The Equipment moved away does nothing alone, and the planner's lines start
   * from the best few first moves, so with other plays to make none began with
   * it: with the Greaves on Cloud, Midgar Mercenary, Buster Sword went on
   * Foundry Inspector, 10.6 ± 2.3 points of win chance worse than on Cloud
   * (JNAZY-1 turn 11, 2026-12-28).
   */
  private pastOurShroud(
    state: GameState,
    candidates: readonly Action[],
    firsts: readonly Action[],
    scored: ReadonlyMap<Action, number>,
    hooks: TurnPlanHooks,
    budget: SearchBudget,
  ): PayoffLine | null {
    const me = this.playerId;
    const looked = new Set<ObjectId>();
    let best: PayoffLine | null = null;
    for (const off of candidates) {
      // Where it waits meanwhile makes no difference: the first creature will do.
      if (!this.takesOurShroudOff(state, off) || looked.has(off.source) || outOfTime(budget)) continue;
      looked.add(off.source);
      const wearer = state.objects[off.source]!.attachedTo!;
      const back: Action = { ...off, targets: [{ kind: "object", object: wearer }] };
      const moved = timed(budget, () => simulateSettled(state, this.cards, me, off));
      if (moved === null) continue;
      const cost = (a: Action): number =>
        this.manaValueOf(state.objects[a.type === "cast-spell" ? a.card : a.type === "activate-ability" ? a.source : wearer]?.cardName ?? "");
      const plays = hooks
        .moves(Game.fromSnapshot(moved.state, { registry: this.cards }).controllerView(me))
        .filter((a) => (a.type === "cast-spell" || (a.type === "activate-ability" && a.source !== off.source)) && aimsAt(a, wearer))
        .sort((a, b) => cost(b) - cost(a))
        .slice(0, SHROUD_TRIES);
      let line: PlannedLine | null = null;
      let play: Action | undefined;
      for (const made of plays) {
        if (outOfTime(budget)) break;
        const tried = timed(budget, () => replayLine(state, this.cards, me, [off, made, back], hooks));
        if (tried === null || (line !== null && tried.value <= line.value + TIE)) continue;
        line = tried;
        play = made;
      }
      if (line === null || play === undefined) continue;
      const used = new Set([off.source, play.type === "cast-spell" ? play.card : play.type === "activate-ability" ? play.source : wearer]);
      const other = firsts
        .filter((a) => (a.type === "cast-spell" ? !used.has(a.card) : a.type === "activate-ability" && !used.has(a.source)))
        .sort((a, b) => (scored.get(b) ?? -Infinity) - (scored.get(a) ?? -Infinity))[0];
      if (other !== undefined && !outOfTime(budget)) {
        const three = line;
        const longer = timed(budget, () => replayLine(state, this.cards, me, [...three.steps, other], hooks));
        if (longer !== null && longer.value > line.value + TIE) line = longer;
      }
      if ((best === null || line.value > best.line.value + TIE) && this.lineSafe(line, budget)) best = { offer: off, line };
    }
    return best;
  }

  /** How many cards we have drawn this turn, on `board`. */
  private drawnOn(board: GameState): number {
    return journalTotal(board, "card-drawn", this.playerId, "count");
  }

  /** The first step of `line` that draws us cards, by its text or as the line
   * was played out (a creature killed under Skullclamp), or its step through
   * combat where that comes first; -1 for none. */
  private drawStep(state: GameState, line: PlannedLine): number {
    const boards = line.last === undefined ? line.before : [...line.before, line.last];
    return line.steps.findIndex((step, i) => {
      if (step === "combat" || this.drawsCards(state, step)) return true;
      const [before, after] = [boards[i], boards[i + 1]];
      return before !== undefined && after !== undefined && this.drawnOn(after) > this.drawnOn(before);
    });
  }

  /**
   * `line` with one step more, where a permanent it casts has an ability that
   * draws at once and the line is the better for it. The planner's count of
   * simulations runs out among the second moves, so the line that won cast
   * Skullclamp behind Locke and never got as far as putting it on a 1/1 for
   * two cards: there was no draw to bring forward, and the three mana Locke
   * took were what the wipe in hand needed (88ZKL-3 turn 23, 2026-12-22).
   */
  private toADraw(
    state: GameState,
    line: PlannedLine,
    hooks: TurnPlanHooks,
    unknown: ReadonlySet<ObjectId>,
    budget: SearchBudget,
  ): PlannedLine {
    const me = this.playerId;
    const last = line.last;
    if (last === undefined || line.steps.includes("combat") || this.drawStep(state, line) >= 0) return line;
    const cast = new Set(line.steps.flatMap((step) => (step !== "combat" && step.type === "cast-spell" ? [step.card] : [])));
    if (cast.size === 0) return line;
    const moves = hooks
      .moves(Game.fromSnapshot(last, { registry: this.cards }).controllerView(me))
      .filter((a) => a.type === "activate-ability" && cast.has(a.source) && !unknown.has(a.source));
    let best = line;
    for (const move of moves.slice(0, DRAW_TRIES)) {
      if (outOfTime(budget)) break;
      const made = timed(budget, () => simulateSettled(last, this.cards, me, move));
      if (made === null || this.drawnOn(made.state) <= this.drawnOn(last)) continue;
      const longer = timed(budget, () => replayLine(state, this.cards, me, [...line.steps, move], hooks));
      if (longer !== null && longer.value > best.value + TIE && this.lineSafe(longer, budget)) {
        best = { ...longer, last: made.state };
      }
    }
    return best;
  }

  /** `line` with its first draw moved to the front, and with it the fewest of
   * the steps before it that it can't be made without (Skullclamp cast, then
   * put on a creature it kills), where the line comes out no worse. */
  private drawFirst(state: GameState, line: PlannedLine, hooks: TurnPlanHooks, budget: SearchBudget): PlannedLine {
    const at = this.drawStep(state, line);
    const draw = line.steps[at];
    if (at <= 0 || draw === undefined || draw === "combat") return line;
    for (const needed of fewestFirst(at).slice(0, DRAW_ORDERS)) {
      if (outOfTime(budget)) break;
      const steps = [
        ...line.steps.filter((_, i) => needed.includes(i)),
        draw,
        ...line.steps.filter((_, i) => i !== at && !needed.includes(i)),
      ];
      const moved = timed(budget, () => replayLine(state, this.cards, this.playerId, steps, hooks));
      // Refused: a step left behind is one it needs.
      if (moved === null) continue;
      if (!sameKnownEnd(moved.end, line.end, this.playerId) && moved.value < line.value - TIE) continue;
      if (!this.lineSafe(moved, budget)) continue;
      const first = steps[0];
      if (first !== undefined && first !== "combat") this.trace?.(first, moved.end);
      return moved;
    }
    return line;
  }

  /**
   * `line` with an artifact that gives back its own mana (`paysForItself`)
   * cast ahead of it, and behind it the best of what is left in hand that its
   * mana then casts, where that comes out better. The planner starts a line
   * with each (`enablers`), but on a big hand its simulations run out before
   * that line has a second move: Kenrith's seat turned eight lands into two
   * four-drops with Sol Ring and Esper Sentinel in a hand of twelve, and
   * discarded the Sol Ring at cleanup (a game read by eye, 2026-12-22).
   * `moves` are the ones worth making by themselves.
   */
  private rocksFirst(
    state: GameState,
    line: PlannedLine,
    moves: readonly Action[],
    scored: ReadonlyMap<Action, number>,
    hooks: TurnPlanHooks,
    budget: SearchBudget,
  ): PlannedLine {
    const nameOf = (id: ObjectId): string => state.objects[id]?.cardName ?? "";
    const casts = moves.flatMap((a) => (a.type === "cast-spell" && a.face === undefined ? [a] : []));
    const rocks = casts.filter((a) => this.cards.has(nameOf(a.card)) && paysForItself(this.cards.get(nameOf(a.card))));
    let best = line;
    for (const rock of rocks.slice(0, MOST_ENABLERS)) {
      if (outOfTime(budget) || sameStep(best.steps[0], rock)) break;
      const rest = best.steps.filter((step) => step === "combat" || step.type !== "cast-spell" || step.card !== rock.card);
      const used = new Set(rest.flatMap((step) => (step !== "combat" && step.type === "cast-spell" ? [step.card] : [])));
      const more = casts
        .filter((a) => a.card !== rock.card && !used.has(a.card))
        .sort((a, b) => scored.get(b)! - scored.get(a)!)
        .slice(0, ROCK_FEEDS);
      const longer = timed(budget, () => replayAndMore(state, this.cards, this.playerId, [rock, ...rest], more, hooks));
      if (longer === null || !(longer.value > best.value + TIE) || !this.lineSafe(longer, budget)) continue;
      this.trace?.(rock, longer.end);
      best = longer;
    }
    return best;
  }

  /** Whether `step` draws us cards as it resolves or enters: a Divination, a
   * Mulldrifter, a Mind Stone cracked. */
  private drawsCards(state: GameState, step: Action): boolean {
    if (step.type === "activate-ability") {
      return drawsPerFiring(textOf(this.cards, state.objects[step.source])?.activated[step.abilityIndex]?.effect) > 0;
    }
    const name = step.type === "cast-spell" ? state.objects[step.card]?.cardName : undefined;
    if (name === undefined || !this.cards.has(name)) return false;
    const def = this.cards.get(name);
    if (def.types.includes("instant") || def.types.includes("sorcery")) return drawsPerFiring(def.effect) > 0;
    return def.triggered.some((ability) => {
      const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown };
      const once = trigger.on === "this-cast" || (trigger.on === "enters-battlefield" && trigger.who === "self");
      return once && drawsPerFiring(ability.effect) > 0;
    });
  }

  /**
   * Of `firsts`, the casts whose worth is in what comes after them, which the
   * plan starts a line with whatever they score alone (at most
   * `MOST_ENABLERS`): an artifact that makes at least the mana it cost this
   * turn (Sol Ring, Mana Vault), and a search of our library for a card to
   * hold, with mana left to use it. Each is a small thing on the board or a
   * card for a card, so neither was among the best few first moves, and the
   * turn it would have made was never tried: Mana Vault stayed in hand on a
   * turn five mana was spent, and Demonic Tutor for five turns on four lands
   * (a watched game, 2026-12-16).
   */
  private enablers(state: GameState, firsts: readonly Action[]): Action[] {
    const seen = new Set<string>();
    return firsts
      .filter((action) => {
        if (action.type !== "cast-spell") return false;
        const name = state.objects[action.card]?.cardName;
        if (name === undefined || seen.has(name) || !this.cards.has(name)) return false;
        const def = this.cards.get(name);
        const enables = paysForItself(def) || tutorOf(def.effect) !== null;
        if (enables) seen.add(name);
        return enables;
      })
      .slice(0, MOST_ENABLERS);
  }


  /** Whether casting `cast` pays off a `payoffName` of ours already out: what
   * it is, cast or entering (`paysOffFor`), or what its entering causes
   * (`readingPays`). */
  private setsOff(state: GameState, payoffName: string, cast: Action): boolean {
    if (cast.type !== "cast-spell") return false;
    const name = state.objects[cast.card]?.cardName;
    if (name === undefined || name === payoffName) return false;
    return (
      paysOffFor(state, this.cards, payoffName, this.playerId)?.(cast.card) === true || readingPays(this.cards, payoffName, name)
    );
  }

  /** `payoff` cast first, then the dearest of the casts that set it off, as
   * far as the mana goes; `null` when none can follow, or that leaves us open
   * to the crackback. */
  private payoffLed(state: GameState, payoff: Action, candidates: readonly Action[], budget: SearchBudget): PayoffLine | null {
    if (!this.payoffReading || payoff.type !== "cast-spell" || outOfTime(budget)) return null;
    if (state.zones.shared.stack.length > 0 || state.awaiting !== null) return null;
    const name = state.objects[payoff.card]?.cardName;
    if (name === undefined) return null;
    const fed = new Map<ObjectId, Extract<Action, { type: "cast-spell" }>>();
    for (const a of candidates) {
      if (a.type !== "cast-spell" || a.face !== undefined || a.card === payoff.card || fed.has(a.card)) continue;
      if (this.setsOff(state, name, a)) fed.set(a.card, a);
    }
    const valueOf = (a: Extract<Action, { type: "cast-spell" }>): number => this.manaValueOf(state.objects[a.card]?.cardName ?? "");
    const more = [...fed.values()].sort((a, b) => valueOf(b) - valueOf(a)).slice(0, PAYOFF_FED_MOST);
    const line = timed(budget, () => replayAndMore(state, this.cards, this.playerId, [payoff], more, this.planHooks(budget)));
    return line !== null && line.steps.length > 1 && this.lineSafe(line, budget) ? { offer: payoff, line } : null;
  }

  /**
   * The best move with a payoff for it cast first, then the other casts that
   * set the payoff off as far as the mana goes; `null` with no payoff to cast,
   * or none that leaves us safe. Up to {@link PAYOFF_READING_TRIES} payoffs.
   * Where the payoff leaves too little mana for it, the same card another way
   * (`scored`, the best first): Call the Coppercoats at two players behind
   * Weftstalker Ardent, not at three.
   *
   * Asked before the planner's own lines, which start from the best few first
   * moves, and a payoff alone does nothing yet: Molten Gatekeeper finished an
   * opponent by itself, so every line began with it, the time ran out, and
   * Warleader's Call went last behind the two creatures it would have seen
   * enter (a person's turn played by the bot, VDC63-1 turn 31, 2026-12-21).
   */
  private payoffAhead(
    state: GameState,
    best: Action,
    firsts: readonly Action[],
    scored: ReadonlyMap<Action, number>,
    hooks: TurnPlanHooks,
    budget: SearchBudget,
  ): PayoffLine | null {
    if (!this.payoffReading || best.type !== "cast-spell" || best.face !== undefined) return null;
    const otherWays = firsts
      .filter((a) => a.type === "cast-spell" && a.card === best.card && a.face === undefined && a !== best)
      .sort((a, b) => (scored.get(b) ?? -Infinity) - (scored.get(a) ?? -Infinity))
      .slice(0, PAYOFF_OTHER_WAYS);
    const casts = firsts.flatMap((a) => (a.type === "cast-spell" && a.face === undefined && a.card !== best.card ? [a] : []));
    const valueOf = (a: Extract<Action, { type: "cast-spell" }>): number => this.manaValueOf(state.objects[a.card]?.cardName ?? "");
    let found: PayoffLine | null = null;
    let tried = 0;
    for (const offer of casts) {
      if (tried >= PAYOFF_READING_TRIES || outOfTime(budget)) break;
      const name = state.objects[offer.card]?.cardName;
      if (name === undefined || !this.setsOff(state, name, best)) continue;
      tried += 1;
      const more = casts
        .filter((a) => a.card !== offer.card && this.setsOff(state, name, a))
        .sort((a, b) => valueOf(b) - valueOf(a))
        .slice(0, PAYOFF_FED_MOST);
      let line: PlannedLine | null = null;
      for (const cast of [best, ...otherWays]) {
        if (line !== null || outOfTime(budget)) break;
        line = timed(budget, () => replayAndMore(state, this.cards, this.playerId, [offer, cast], more, hooks));
      }
      if (line === null || (found !== null && line.value <= found.line.value + TIE)) continue;
      if (this.lineSafe(line, budget)) found = { offer, line };
    }
    return found;
  }

  /**
   * The one play after which our attack, as the board then stands and with
   * the mana then open, kills a player it doesn't kill now (`open-kill.ts`):
   * the best such play by the turn it makes, and what the mana it leaves does
   * then (`withTheRest`). `null` for none, or where nobody is in reach.
   *
   * Asked before the ordinary moves are scored. They are each a whole
   * rollout, on a board with a kill on it the most expensive there are, and
   * under `"acting"` v1 casts the rest of the hand before it attacks, which is
   * the attack tax's mana gone: Rogue's Passage on a 50/48 Cloud, Midgar
   * Mercenary was the game twice over and was never scored (the kept game
   * 745Q7-1 turn 28).
   */
  private killOpened(
    state: GameState,
    candidates: readonly Action[],
    heldForCombat: ReadonlySet<Action>,
    budget: SearchBudget,
  ): { readonly action: Action; readonly value: number } | null {
    const me = this.playerId;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me || state.turn.step !== "precombat-main") return null;
    if (state.zones.shared.stack.length > 0 || state.awaiting !== null || !killInReach(state, this.cards, me)) return null;
    const dying = new Set(killsByAttack(state, this.cards, me));
    const stoppers = new Set(attackStoppers(state, this.cards, me));
    const atStopper = (action: Action): boolean =>
      (action.type === "cast-spell" || action.type === "activate-ability") &&
      (action.targets ?? []).some((target) => target?.kind === "object" && stoppers.has(target.object));
    // A few of each card's or ability's targets: thirty fights and equips of
    // one board left no turn for the Overrun behind them.
    const tries = new Map<string, number>();
    const openers = candidates
      .flatMap((action) => {
        const rank = heldForCombat.has(action) ? null : opensAttack(state, this.cards, action);
        return rank === null ? [] : [{ action, rank: atStopper(action) ? -1 : rank }];
      })
      .filter(({ action, rank }) => {
        const of = action.type === "activate-ability" ? `${action.source}:${action.abilityIndex}` : action.type === "cast-spell" ? action.card : "";
        const tried = tries.get(of) ?? 0;
        tries.set(of, tried + 1);
        return rank < 0 || tried < KILL_TARGETS;
      })
      .sort((a, b) => a.rank - b.rank)
      .slice(0, KILL_OPENERS);
    const from = this.now();
    const more = (): boolean =>
      !outOfTime(budget) && (this.timeBudgetMs === Infinity || this.now() - from < this.allowed * KILL_SHARE);
    const hooks = this.planHooks(budget);
    let best: { readonly action: Action; readonly value: number; readonly board?: GameState } | null = null;
    const won = (): boolean => best !== null && wonThisTurn(best.value, state.turn.number);
    /** Where `step` leaves the board, and the line it ends kept if a player
     * who wasn't dying is dead by the end of it. */
    const tryStep = (steps: readonly Action[], board: GameState): GameState | null => {
      const step = steps[steps.length - 1]!;
      const [first] = steps;
      budget.left -= 1;
      const made = timed(budget, () => simulateSettled(board, this.cards, me, step));
      if (made === null) {
        // Priority never came back: the play may have ended the game.
        const ended = timed(budget, () => simulateAction(board, this.cards, step, "stack", "combat"));
        if (ended?.result.over === true && ended.result.winner === me) {
          best = { action: first!, value: evaluateState(ended, this.cards, me, this.weights) };
          this.trace?.(first!, ended);
          this.onScore?.(first!, best.value);
        }
        return null;
      }
      const dies = (p: PlayerId, on: GameState): boolean =>
        p !== me && !dying.has(p) && !state.players[p].hasLost && on.players[p].hasLost;
      const opens =
        state.turnOrder.some((p) => dies(p, made.state)) || killsByAttack(made.state, this.cards, me).some((p) => !dying.has(p));
      if (!opens) return made.state;
      const line = timed(budget, () => replayLine(state, this.cards, me, steps, hooks));
      if (line === null || (best !== null && line.value <= best.value)) return made.state;
      if (!state.turnOrder.some((p) => dies(p, line.end)) || !this.lineSafe(line, budget)) return made.state;
      this.trace?.(first!, line.end);
      this.onScore?.(first!, line.value);
      best = { action: first!, value: line.value, board: made.state };
      return made.state;
    };
    const cast: { readonly action: Extract<Action, { type: "cast-spell" }>; readonly board: GameState }[] = [];
    const alone = new Map<Action, GameState>();
    for (const { action } of openers) {
      if (!more() || won()) break;
      const board = tryStep([action], state);
      if (board !== null) alone.set(action, board);
      if (board !== null && action.type === "cast-spell" && board.objects[action.card]?.zone === "battlefield") cast.push({ action, board });
    }
    // Nothing alone: what a permanent just cast can do at once (an Equipment
    // equipped, a creature's own ability).
    for (const { action, board } of best === null ? cast.slice(0, KILL_TARGETS + 1) : []) {
      const its = Game.fromSnapshot(board, { registry: this.cards })
        .legalActions(me)
        .filter((offer) => offer.kind === "activate-ability" && offer.source === action.card && offer.manaAbility !== true);
      const seconds = its
        .flatMap((offer) => candidateActions(aimOffer(board, this.cards, me, offer), me))
        .filter((second) => opensAttack(board, this.cards, second) !== null)
        .slice(0, KILL_TARGETS);
      for (const second of seconds) {
        if (!more() || won()) break;
        tryStep([action, second], board);
      }
    }
    // Nor that: two plays, one of which does most of it alone. That one is
    // tried again after each of the others: Haze of Rage, half of what was
    // missing, copied for the Grapeshot before it; Captain Jean-Luc Picard ten
    // of twelve, and two from Kilo (`bot:kills` on `bot:own-scores` games 3247
    // and 3253, wins missed, the first of them the game, 2026-12-30).
    const most = best === null && more() ? this.nearestToAKill(state, alone) : null;
    if (most !== null) {
      const others = [...alone.keys(), ...candidates.filter((a) => !alone.has(a) && !heldForCombat.has(a))].filter(
        (a) => (a.type === "cast-spell" && !(most.type === "cast-spell" && a.card === most.card)) || (a.type === "activate-ability" && a !== most),
      );
      for (const other of others.slice(0, KILL_BEFORE)) {
        if (!more() || won()) break;
        let board = alone.get(other) ?? null;
        if (board === null) {
          budget.left -= 1;
          board = timed(budget, () => simulateSettled(state, this.cards, me, other))?.state ?? null;
        }
        const then = board === null ? null : this.stillToMake(board, most);
        if (board !== null && then !== null) tryStep([other, then], board);
      }
    }
    return this.withTheRest(state, best, hooks, budget);
  }

  /** Of plays each made `alone`, the one that does the most of what our attack
   * is short of a kill by, if that is {@link KILL_MOST_OF_IT} of it. */
  private nearestToAKill(state: GameState, alone: ReadonlyMap<Action, GameState>): Action | null {
    const before = shortOfKill(state, this.cards, this.playerId);
    let best: { readonly action: Action; readonly share: number } | null = null;
    for (const [action, board] of alone) {
      for (const [player, short] of shortOfKill(board, this.cards, this.playerId)) {
        const from = before.get(player) ?? state.players[player].life;
        const share = from <= 0 ? 0 : (from - short) / from;
        if (share >= KILL_MOST_OF_IT && (best === null || share > best.share)) best = { action, share };
      }
    }
    return best?.action ?? null;
  }

  /** `play` as it can still be made on `board`: at the X there is mana for. */
  private stillToMake(board: GameState, play: Action): Action | null {
    if ((play.type !== "cast-spell" && play.type !== "activate-ability") || play.xValue === undefined) return play;
    const offer = Game.fromSnapshot(board, { registry: this.cards })
      .legalActions(this.playerId)
      .find((o) => stillOffers(o, { ...play, xValue: 0 }));
    const most = offer?.kind === "cast-spell" || offer?.kind === "activate-ability" ? offer.xCost?.maxX : undefined;
    return most === undefined || most === 0 ? null : { ...play, xValue: Math.min(play.xValue, most) };
  }

  /**
   * A found kill worth the turn it leaves, the mana left over spent: the
   * better of its own line passed out and the best the planner finds from the
   * board it makes. Passed out, it stood against turns that spend everything:
   * with fifteen mana White Sun's Zenith for twelve was taken over Overrun,
   * which kills a player and leaves ten of it for a Zenith of seven (the kept
   * game 8G96K-3 turn 37: the seat won 1 of 6 deals its own way, and all six
   * with Overrun first, 2026-12-22).
   */
  private withTheRest(
    state: GameState,
    kill: { readonly action: Action; readonly value: number; readonly board?: GameState } | null,
    hooks: TurnPlanHooks,
    budget: SearchBudget,
  ): { readonly action: Action; readonly value: number } | null {
    if (kill?.board === undefined || outOfTime(budget) || wonThisTurn(kill.value, state.turn.number)) return kill;
    const limits = {
      ...this.planLimits(),
      simulations: Math.min(this.planSimulations, KILL_REST),
      clock: { out: () => outOfTime(budget), timed: <T>(simulate: () => T): T => timed(budget, simulate) },
    };
    const unknown = unknownCards(state, this.cards, this.playerId, this.memory.placed[this.playerId]);
    const rest = restOfTurnValue(kill.board, this.cards, this.playerId, hooks, limits, unknown);
    if (rest === null || rest <= kill.value) return kill;
    this.onScore?.(kill.action, rest);
    return { action: kill.action, value: rest };
  }

  /**
   * Whether no step of a planned line leaves us dead to the crackback where
   * we weren't before it (`tapsIntoCrackback`, on the board the step is
   * played on): the one-move search's check, for every step of a line, which
   * is valued by the plain evaluation. Free while no tap could matter
   * (`tapGuard`). A step after a planned attack that already left us open
   * isn't blamed for it: the attack declaration holds back what it must.
   *
   * Nor is a line that wins the game this turn asked: nobody is left to swing
   * back. Warleader's Call, Molten Gatekeeper and Suture Priest beside
   * Purphoros finished all three opponents, and was refused for what it left
   * untapped, three casts in the wrong order played instead (a person's turn
   * played by the bot, VDC63-1 turn 31, 2026-12-21).
   */
  private lineSafe(line: PlannedLine, budget: SearchBudget): boolean {
    const guard = this.tapGuard;
    if (guard === null) return true;
    if (line.end.result.over && line.end.result.winner === this.playerId) return true;
    return line.steps.every((step, i) => {
      const state = line.before[i];
      if (step === "combat" || state === undefined) return true;
      // With an out in hand the board reads lethal at every step, so each is
      // asked outright whether it keeps the out.
      // Nearly dead it does too: each step may add nothing to what gets through.
      if (guard.outs === true || guard.through !== undefined || guard.alone !== undefined) {
        return !this.tapsIntoCrackback(state, step, budget);
      }
      if (this.crackbackLethal(state, guard.grown, undefined, undefined, guard.cautious) || !this.tapsIntoCrackback(state, step, budget)) return true;
      // Nobody attacks in between: what a later step puts right was never
      // open (three creatures sacrificed for the one whose ability makes
      // six).
      return i < line.steps.length - 1 && this.endsCovered(line, guard);
    });
  }

  /** Whether the board `line` ends on is closed to the crackback, read for a
   * plain guard alone (not one that plays to an out, or a board dead whatever
   * stays home). */
  private endsCovered(line: PlannedLine, guard: TapGuard): boolean {
    return (
      guard.outs !== true &&
      guard.through === undefined &&
      guard.alone === undefined &&
      !line.end.result.over &&
      !this.leavesOpen(line.end, guard)
    );
  }

  /**
   * The next step of the plan `planLines` chose, if this window is the one it
   * planned for: our own turn, nothing on the stack, nothing asked, the board
   * the step was planned on (`boardKey`), and the move still on offer.
   * Anything else drops the plan, and the window is searched as usual.
   */
  private continueTurnPlan(view: ControllerView): Action | null {
    const plan = this.turnPlan;
    if (plan === null) return null;
    const state = view.state;
    const me = this.playerId;
    if (state.turn.number !== plan.turn || state.turnOrder[state.turn.activePlayerIndex] !== me) {
      this.turnPlan = null;
      return null;
    }
    // Our own spell resolving, or a decision it raised: not a window the plan
    // has a step for, and not a reason to drop it.
    if (state.awaiting !== null || state.zones.shared.stack.length > 0) return null;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return null;
    const step = plan.steps[0];
    const board = plan.boards[0];
    if (step === undefined || board !== boardKey(state, me)) {
      this.turnPlan = null;
      return null;
    }
    // A cast that counts the board, planned before the permanents that raise
    // the count could be cast (free under Rooftop Storm, the plan's own first
    // step): the window is searched again (`countedLast`).
    if (
      step !== "combat" &&
      this.countsTheBoard(state, step) &&
      view.legalActions().some((l) => l.kind === "cast-spell" && this.raisesTheCount(state, { type: "cast-spell", player: me, card: l.card, targets: [] }))
    ) {
      this.turnPlan = null;
      return null;
    }
    // One made as the clock ran out is only the best so far: its next step is
    // searched again, with the rest of the line to beat. Weftstalker Ardent
    // went first, found at half time, and the four casts planned after it were
    // made without a look at Ojer Axonil, Deepest Might, which won the game
    // (MXAKN-1 turn 30, 2026-12-28).
    if (plan.hurried !== null && step !== "combat") {
      this.carried = plan.hurried;
      this.turnPlan = null;
      return null;
    }
    plan.steps.shift();
    plan.boards.shift();
    if (step === "combat") {
      if (state.turn.step === "precombat-main") return { type: "pass-priority", player: me };
      this.turnPlan = null;
      return null;
    }
    const offered = view.legalActions().some(
      (l) =>
        (step.type === "cast-spell" || step.type === "play-land"
          ? l.kind === step.type && l.card === step.card
          : step.type === "activate-ability"
            ? l.kind === "activate-ability" && l.source === step.source && l.abilityIndex === step.abilityIndex
            : false) && targetsStillOffered(step, l),
    );
    if (!offered) {
      this.turnPlan = null;
      return null;
    }
    // The line was played out over cards dealt for the plan (`fairView`): a
    // step after a mill or a draw may name a card the game put somewhere
    // else (a Treasure Cruise delving the Putrefy the plan's own mill turned
    // up, `bot:ab` seed 18, 2026-11-17: thrown at the table). The offer above
    // says the spell can be cast, not that this way of casting it can: the
    // step is tried on a copy, and a refusal drops the plan.
    if (view.legalActionsAfter !== undefined && view.legalActionsAfter(step) === null) {
      this.turnPlan = null;
      return null;
    }
    // The step was checked when the line was chosen (`lineSafe`), on the
    // board the plan foresaw; this is the board it is played on, read as a
    // fresh decision would read it. Unsafe now, the plan is dropped and the
    // window searched.
    this.tapGuard = this.crackbackGuard(state);
    const plain =
      this.tapGuard !== null && this.tapGuard.outs !== true && this.tapGuard.through === undefined && this.tapGuard.alone === undefined;
    const settledLater = plan.covered && plain && plan.steps.length > 0;
    if (this.tapGuard !== null && !settledLater && this.tapsIntoCrackback(state, step, this.budget())) {
      this.turnPlan = null;
      return null;
    }
    // Nor may a step's life payment leave us dead to the crackback where we
    // weren't (a watched game, 2026-11-29: a plan made before combat paid
    // Aetherflux Reservoir's 50 life after it, down to 2 against Y'shtola's
    // ping, which the search asked then had passed on three times).
    if (this.paysLifeIntoPing(state, step)) {
      this.turnPlan = null;
      return null;
    }
    if (this.pumpsForNoAttack(view, step, 1, this.budget())) {
      this.turnPlan = null;
      return null;
    }
    return step;
  }

  /**
   * Whether `action`, made `times` times before our combat, only makes
   * creatures bigger for the turn (`onlyHelpsAttack`) and none it helps would
   * then attack: our own attack search is asked on the board it leaves.
   *
   * The rollouts attack as v1 does, with whatever connects and no thought for
   * the swing back, so The Wandering Minstrel's {3}{W}{U}{B}{R}{G} "+X/+X" read
   * as a player killed, 85 points; the attack step saw 33 power coming back
   * and stayed home, two turns running, all its mana spent (a watched game,
   * 2026-12-23). An instant-speed pump by fixed numbers waits for blocks
   * instead (`wastedNow`); held so, these would never be counted by the
   * attack they are for.
   */
  private pumpsForNoAttack(view: ControllerView, action: Action, times: number, budget: SearchBudget): boolean {
    const state = view.state;
    const me = this.playerId;
    if (action.type !== "activate-ability" && action.type !== "cast-spell") return false;
    if (state.turn.step !== "precombat-main" || state.turnOrder[state.turn.activePlayerIndex] !== me) return false;
    if (state.awaiting !== null || state.zones.shared.stack.length > 0) return false;
    // The offer it is of, not another way to cast the card or another mode of
    // the ability: Statue, read as its other half, Status's pump, was left in hand.
    const offer = view.legalActions().find((l) =>
      action.type === "cast-spell"
        ? l.kind === "cast-spell" &&
          l.card === action.card &&
          l.face === action.face &&
          l.kicked === action.kicked &&
          l.overload === action.overload
        : l.kind === "activate-ability" &&
          l.source === action.source &&
          l.abilityIndex === action.abilityIndex &&
          JSON.stringify(l.modes) === JSON.stringify(action.modes),
    );
    if (offer === undefined || !onlyHelpsAttack(this.offerEffect(offer))) return false;
    const seat = new AskedAttacksController(me, this.cards, this.weights);
    const after = timed(budget, () => simulateRepeated(state, this.cards, action, "turn", this.rollout, seat, times));
    return after !== null && !seat.sentHelped;
  }

  /**
   * Whether this window is a step of the turn plan resolving with more of
   * the plan to come: our own main phase, nothing asked, and a stack of
   * nothing but our own spells and abilities — the step and whatever it
   * triggered. The line was scored with each step resolved before the next
   * (`simulateSettled`), so the window is passed, not searched: a search
   * here can't see the plan, and spends its mana.
   *
   * `holdPass` already passes on a searched cast alone on the stack. A cast
   * trigger beside it made the window a searched one: Aligned Heart, moved
   * ahead of Caldera Pyremaw as the payoff (`planLines`), went on the stack
   * under a cast trigger, and the search there cast Abrade in response and
   * cracked five Lander tokens — no mana for the Dragon the plan still held
   * (the bench decks' seed 2, turn 30, read off `bot:diff`, 2026-11-17).
   * The Dragon first had hidden it: the dear spell was paid for before any
   * window opened.
   *
   * An opponent's spell or ability on the stack is a new question, searched
   * as ever, and so is our own wipe taking a creature of ours (`holdPass`'s
   * exception). The plan's last step is searched as before: nothing is left
   * to protect.
   */
  private planResolving(state: GameState): boolean {
    const plan = this.turnPlan;
    const me = this.playerId;
    if (plan === null || plan.steps.length === 0 || state.turn.number !== plan.turn) return false;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me || state.awaiting !== null) return false;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return false;
    const stack = state.zones.shared.stack;
    return (
      stack.length > 0 &&
      stack.every((id) => state.objects[id]?.controller === me) &&
      !this.ownWipeOnStack(state)
    );
  }

  /** Whether paying for `action` taps or gives up a creature of ours that
   * could stay home. */
  private paysWithACreature(state: GameState, action: Action): boolean {
    const home = (s: GameState): number =>
      combatCreatures(s, this.cards, this.playerId, false).filter((c) => s.objects[c.id]?.tapped !== true).length;
    const paid = Game.fromSnapshot(withoutLog(state), { registry: this.cards, controllers: {} });
    paid.dispatch(action);
    return home(paid.state) < home(state);
  }

  /**
   * Whether a priority candidate's own resolution — what it taps or
   * sacrifices to pay for itself, a mana creature its payment taps, a
   * creature it convokes with or stations — leaves us dead to the crackback
   * where we weren't, read on the board right after it resolves (horizon
   * `"stack"`, everyone passing). A tapped creature is a blocker gone until
   * our next untap step, just as an attacker is, and the attack declaration
   * has always held back what the crackback needs (`declareAttackers`); a
   * main-phase tap never did (the user, 2026-10-07: World Shaper stationed
   * Hearthhull with practically every creature it had and couldn't block).
   * The rollouts end with our turn, so they never see the swing back.
   */
  private tapsIntoCrackback(state: GameState, action: Action, budget: SearchBudget): boolean {
    const guard = this.tapGuard;
    if (guard === null || (action.type !== "cast-spell" && action.type !== "activate-ability")) return false;
    const resolved = timed(budget, () => simulateAction(state, this.cards, action, "stack", "passive"));
    // Stopped by the deadline, it wasn't shown safe: unsafe (it read as safe).
    if (resolved === null) return budget.until !== Infinity && rolloutAborted();
    if (resolved.result.over) return false;
    if (this.tapsBeforeTheAttack(state, action, resolved)) return true;
    if (guard.outs === true) {
      // Dead on the board with an out in hand: unsafe is spending what the
      // out needs, read by playing the swing back from the board it leaves.
      // And so is living through it at a cost the out, held, wouldn't have
      // paid: the same opponents swing, and the board after is held to the
      // pass's (`OUT_KEPT_MARGIN`).
      const end = timed(budget, () => this.swingEnd(resolved, guard.swingers));
      if (end === null) return budget.until !== Infinity && rolloutAborted();
      if (end.players[this.playerId]?.hasLost === true) return true;
      // Not the out itself, cast now: an instant from hand after which the
      // board no longer has us dead. Sooner or later is the search's to
      // weigh (Stroke of Midnight at an Alexios we hold for the turn, which
      // the pass's swing back sends round the table first).
      if (
        action.type === "cast-spell" &&
        this.isAnswerCard(state, action.card) &&
        !this.crackbackLethal(resolved, false, undefined, undefined, false)
      ) {
        return false;
      }
      // Nor a play whose own swing back still answered from hand: the out
      // wasn't spent, and what the play was for may lie past this swing (a
      // Bolt at the face with a second in hand for the blocker, the
      // `turn-plan` benchmark's two-turn kill).
      if (this.answersHeld(end) < this.answersHeld(resolved)) return false;
      // Only where some opponent alone has us dead to the last point of
      // life: the guard's own reading keeps a margin, and at 3 life in front
      // of a Grizzly Bears nobody is swinging for the kill (the `turn-plan`
      // benchmark: a Bolt at the face now and one next turn wins).
      return (
        ((guard.swingers ?? []).length > 0 &&
          guard.passEnd !== undefined &&
          evaluateState(end, this.cards, this.playerId, this.weights) < guard.passEnd - OUT_KEPT_MARGIN) ||
        (guard.through !== undefined && this.leavesOpen(resolved, guard))
      );
    }
    if (!this.leavesOpen(resolved, guard)) return false;
    // Open as it resolves, but what the turn's end brings back or makes is
    // home before anyone swings: Norin the Wary is exiled by every spell cast
    // and returns at the end step, and read while he was away no spell was
    // safe. A bot asked at that table passed with six lands and twelve cards,
    // and discarded four (a live game, B793A-1 turn 25, 2026-12-17).
    //
    // Not while another player's attack is still to be declared: the end of
    // that turn is past the attack, which a turn played with everyone passing
    // never makes, so the board it is open to read safe. Iron Spider's seat,
    // on 26 with two blockers in front of 28 power, tapped the Spider for
    // counters in that player's upkeep and died by a point (a random-deck
    // hunt, 2026-12-19, pod `random:165`-`168` turn 41).
    if (state.turnOrder[state.turn.activePlayerIndex] !== this.playerId && ATTACK_TO_COME.has(state.turn.step)) return true;
    const ended = timed(budget, () => simulateAction(state, this.cards, action, "turn", "passive"));
    return ended === null || ended.result.over || this.leavesOpen(ended, guard);
  }

  /**
   * Whether `action` is an activation made in another player's turn, before
   * that player's attack is declared, that lets more of the attack through
   * than passing does: it taps a creature that would have blocked, for
   * something the attack isn't changed by. Made once the attack is declared
   * it is the same play, knowing where the attack went and how big it came;
   * made before, it is counted against a board the attacker still has a main
   * phase to add to. Asked only under a guard (`crackbackGuard`), so only
   * where some tap could matter.
   *
   * Birgi's seat, on 12 with six blockers in front of sixteen small
   * attackers, tapped Sif's Spearmaster in the attacker's upkeep for 1
   * damage at that player: 8 through by the count then, safe by four. The
   * attacker made a token, cast a creature and brought a 6/6 back, and 12
   * came through five blocks (a random-deck hunt, 2026-12-19, pod
   * `random:209`-`212` turn 74).
   *
   * Not one aimed at something on the stack, an answer with no later. One
   * that takes an attacker out of the swing (a tap, a kill) or makes a
   * blocker lets no more through, and is the search's to weigh. And passing
   * is read with the stack resolved, as the activation is: a creature the
   * stack is about to take blocks nothing either way.
   */
  private tapsBeforeTheAttack(state: GameState, action: Action, resolved: GameState): boolean {
    if (action.type !== "activate-ability") return false;
    if (state.turnOrder[state.turn.activePlayerIndex] === this.playerId || !ATTACK_TO_COME.has(state.turn.step)) return false;
    const answers = (action.targets ?? []).some((ref) => ref?.kind === "object" && state.objects[ref.object]?.zone === "stack");
    if (answers) return false;
    const passed =
      state.zones.shared.stack.length === 0
        ? state
        : simulateAction(state, this.cards, { type: "pass-priority", player: this.playerId }, "stack", "passive");
    if (passed === null || passed.result.over) return false;
    return this.plainThrough(resolved) > this.plainThrough(passed) + 0.5;
  }

  /**
   * The creatures of ours `action` taps for its cost beside its own source:
   * the one a station ability taps (rule 702.184a), "tap an untapped creature
   * you control", "tap three untapped Zombies you control". Not a crew's or a
   * saddle's (`totalPower`), which are tapped for an attack.
   */
  private tapsOthers(state: GameState, action: Action): readonly ObjectId[] {
    if (action.type !== "activate-ability") return [];
    const cost = textOf(this.cards, state.objects[action.source])?.activated[action.abilityIndex]?.cost.tapOthers;
    if (cost === undefined || cost.totalPower !== undefined) return [];
    const ready = (id: ObjectId): boolean => {
      const object = state.objects[id];
      return (
        object !== undefined &&
        object.controller === this.playerId &&
        !object.tapped &&
        id !== action.source &&
        computeCharacteristics(state, this.cards, id).types.includes("creature")
      );
    };
    // Left out of the action where there was no choice to make: then it is
    // every creature that could pay.
    if (action.tap !== undefined) return action.tap.filter(ready);
    const all = state.zones.shared.battlefield.filter(ready);
    return all.length === cost.count ? all : [];
  }

  /**
   * What is given up with `tapped`, the creatures a cost taps
   * ({@link tapsOthers}): what their blocks, and the attacks that stay home
   * from them, would have kept off us before we untap. A share of it
   * ({@link SWUNG_AT_US}), since opponents have each other to attack.
   *
   * `tapsIntoCrackback` refuses a tap that leaves us dead and says nothing of
   * any other, and the evaluation's half a point for an untapped creature is
   * the same whatever it would have stopped. So the bot playing the user's
   * seat tapped a 4/5, a 4/4 and a 2/2 to station Susur Secundi two counters
   * short of its threshold, and took 12 with nothing left to block (kept game
   * 352VY-1 turn 25, 2026-12-15). Charged by the creature: on that board the
   * 4/4 and the 2/2 cost nothing while the 4/5 is home, and the three
   * together 18 life.
   *
   * The block arithmetic (`crackback`) is only for when the attacks can't be
   * played out ({@link openedUp}): there a 0/1 that can chump stops as much
   * as a 4/5 nobody attacks into, and the big ones read as free to tap.
   */
  private blocksGivenUp(state: GameState, tapped: readonly ObjectId[], budget?: SearchBudget): number {
    if (tapped.length === 0) return 0;
    const played = this.openedUp(state, tapped, budget);
    if (played !== null) return SWUNG_AT_US * Math.max(0, played);
    const w = this.weights;
    const through = (lost?: ReadonlySet<ObjectId>): number => {
      const swing = crackback(state, this.cards, this.playerId, w.crackbackParanoia, lost, undefined, false);
      return swing.damage - (swing.gained ?? 0);
    };
    const more = through(new Set(tapped)) - through();
    const life = state.players[this.playerId]?.life ?? 0;
    return more <= 0 ? 0 : lifeCost(life, Math.min(life, more * SWUNG_AT_US), w);
  }

  /**
   * {@link blocksGivenUp} for a planned line: every creature its steps tap
   * for a cost, charged together on the board the first of them is made from.
   * Together is what they come to one at a time, the second on the board the
   * first has left, and one board's attacks serve every line from it: charged
   * step by step, a turn with a Planet to station took five times as long.
   */
  private lineGivesUp(steps: readonly PlanStep[], before: readonly GameState[], budget?: SearchBudget): number {
    let from: GameState | undefined;
    const tapped: ObjectId[] = [];
    steps.forEach((step, i) => {
      const board = before[i];
      if (step === "combat" || board === undefined) return;
      const paid = this.tapsOthers(board, step);
      if (paid.length === 0) return;
      from ??= board;
      tapped.push(...paid);
    });
    return from === undefined ? 0 : this.blocksGivenUp(from, tapped, budget);
  }

  /**
   * How much worse the opponents' turns leave us with `tapped` tapped than
   * with them home, from `state` on our own turn: no attack of ours, then each
   * opponent attacking us with what it safely can (`AimedSwingController`),
   * as `swingBack` plays the ones aimed at us. Those are left to it: it has
   * counted them, on the board the move leaves. `null` where it isn't played:
   * another player's turn, no time for it, or dead whoever is home.
   *
   * Each board once a decision, and {@link OPENED_MOST} of them: past that a
   * line wasn't shown to be safe, and isn't (`UNSHOWN`). The lines short of
   * it were, and the turn is searched again after each step.
   */
  private openedUp(state: GameState, tapped: readonly ObjectId[], budget?: SearchBudget): number | null {
    const me = this.playerId;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me || state.result.over) return null;
    if (budget !== undefined && outOfTime(budget)) return null;
    const counted = this.swingTurn === null ? null : this.swingAimed;
    const coming = new Set(
      state.turnOrder.filter(
        (p) =>
          p !== me &&
          state.players[p]?.hasLost === false &&
          counted?.has(p) !== true &&
          combatCreatures(state, this.cards, p, false, true).some((c) => c.canAttack),
      ),
    );
    if (coming.size === 0) return 0;
    const play = <T>(simulate: () => T): T => (budget === undefined ? simulate() : timedOn(budget, simulate));
    const change = (gone: readonly ObjectId[]): number | null => {
      const board = gone.length === 0 ? state : withTapped(state, this.cards, gone);
      const key = `${[...coming].join(",")}|${swingBoardKey(board, this.cards)}`;
      const known = this.openedBacks.get(key);
      if (known !== undefined) return known;
      if (this.openedBacks.size >= OPENED_MOST) return -UNSHOWN;
      const after = play(() =>
        simulateSwingBack(
          board,
          this.cards,
          me,
          (player) =>
            coming.has(player) ? new AimedSwingController(player, this.cards, me) : new DefendingRolloutController(player, this.cards),
          coming,
        ),
      );
      if (after === null) return null;
      const lost = after.players[me]?.hasLost === true || (after.result.over && after.result.winner !== me);
      const worse = lost
        ? -SWING_DEAD
        : readAsOf(board, () => evaluateState(after, this.cards, me, this.weights)) -
          evaluateState(board, this.cards, me, this.weights);
      this.openedBacks.set(key, worse);
      return worse;
    };
    const home = change([]);
    if (home === null || home <= -UNSHOWN) return home === null || home <= -SWING_DEAD ? null : UNSHOWN;
    const open = change(tapped);
    return open === null ? null : home - open;
  }

  /**
   * Dead to the table is not dead to each player at it. `spared` are the
   * opponents we lived through with our creatures home, who act before the
   * one whose swing kills us; this is whether, on `state`, one of them still
   * in the game now has us dead. An attack that makes it so dies a turn or
   * two sooner than it had to, with other people's turns unplayed:
   * Sultai Arisen, dead on paper to twelve Zombies two turns on, tapped out
   * for a kill and died next turn to a board its creatures would have held
   * (`bot:losses`, 2026-11-15).
   *
   * And "dead to the table" is a sum: three opponents' swings, the later
   * ones at a weight, with life kept in reserve. `killers` are the opponents
   * who had us dead alone, each by its own creatures and to the last point
   * of life (`opponentsLethalAlone`); an attack after which another one
   * does dies to a single swing it would have lived through. Sultai Arisen
   * again, on 26: dead by one point to three boards added up, to none of
   * them alone, it sent its 6/6 and the one board that then swung at it
   * dealt 27 (`bot:losses`, 2026-11-16).
   *
   * `tookOut`: the attack eliminated a player. That is not held to the
   * second reading while two opponents are left, who have each other to
   * swing at. **With one left it is**: that player has nobody else to
   * attack, so a kill that leaves us dead to them alone wins the kill and
   * loses the game. Doom Prevails, on 8 with one creature goaded, sent
   * everything to finish the third player and died to the fourth's 11 power
   * with no blocker; with the rest home it was on 2 after the same swing
   * (watching the tooling precons, 2026-11-16).
   */
  private diesSooner(state: GameState, spared: readonly PlayerId[], killers: readonly PlayerId[], tookOut: boolean): boolean {
    const me = this.playerId;
    const left = state.turnOrder.filter((p) => p !== me && state.players[p]?.hasLost !== true).length;
    if ((!tookOut || left === 1) && opponentsLethalAlone(state, this.cards, me).some((p) => !killers.includes(p))) {
      return true;
    }
    const still = spared.filter((p) => state.players[p]?.hasLost !== true);
    if (still.length === 0) return false;
    const now = this.outlives(state);
    return still.some((p) => !now.includes(p));
  }

  /**
   * Whether `action` ends the game in our favour as it resolves: played out
   * to an empty stack with nobody answering, the game is over and ours. A
   * board wipe that takes our attackers is held for after combat
   * (`holdsWipeForCombat`) — but not Deadly Tempest with the last opponent
   * on 14 life and fifteen creatures, where there is no combat to wait for
   * (a kept live game, 2026-11-22: held, and never cast).
   */
  private winsAsItResolves(state: GameState, action: Action): boolean {
    const resolved = simulateAction(state, this.cards, action, "stack", "passive");
    return resolved !== null && resolved.result.over && resolved.result.winner === this.playerId;
  }

  /** The turn and hand `digForTheWin` last played out: asked again with
   * the same hand that turn, the answer is taken to be the same. */
  private digWinAsked: string | null = null;

  /** The last {@link losesTheExtraTurn} playout: its position and answer. */
  private extraTurnAsked: { readonly key: string; readonly holds: boolean } | null = null;

  /**
   * Whether `legal` casts a spell giving us an extra turn we lose at the end
   * of (Final Fortune) that the turn doesn't win (`extra-turn-win.ts`), so
   * it's held. A cleaved Alchemist's Gambit loses nothing, and a cast that
   * needs targets isn't played out here (none in the pool does).
   */
  /** The cast of an extra turn we lose at the end of whose playout wins the
   * game first (`extra-turn-win.ts`), or `null`; with the stack empty. */
  private extraTurnForTheWin(view: ControllerView): Action | null {
    const state = view.state;
    if (state.zones.shared.stack.length > 0) return null;
    for (const legal of view.legalActions()) {
      if (legal.kind !== "cast-spell") continue;
      const name = state.objects[legal.card]?.cardName;
      if (name === undefined || !this.cards.has(name) || !losesAtExtraTurnEnd(this.cards.get(name))) continue;
      if (!this.losesTheExtraTurn(state, legal) && legal.overloadKeyword !== "cleave" && legal.targetSpecs.length === 0) {
        return { type: "cast-spell", player: this.playerId, card: legal.card, targets: [] };
      }
    }
    return null;
  }

  private losesTheExtraTurn(state: GameState, legal: LegalAction): boolean {
    if (legal.kind !== "cast-spell" || legal.overloadKeyword === "cleave" || legal.targetSpecs.length > 0) return false;
    const name = state.objects[legal.card]?.cardName;
    if (name === undefined || !this.cards.has(name) || !losesAtExtraTurnEnd(this.cards.get(name))) return false;
    const me = this.playerId;
    const key = [
      state.turn.number,
      state.turn.step,
      legal.card,
      state.zones.shared.stack.length,
      state.zones.shared.battlefield.length,
      ...state.turnOrder.map((p) => state.players[p]?.life ?? 0),
    ].join(":");
    if (this.extraTurnAsked?.key === key) return this.extraTurnAsked.holds;
    const cast: Action = { type: "cast-spell", player: me, card: legal.card, targets: [] };
    const holds = !winsInExtraTurn(state, this.cards, me, cast);
    this.extraTurnAsked = { key, holds };
    return holds;
  }
  /** The Tainted Pact resolving (its turn and source) and the card its
   * earlier offers found to dig on for (`winningOffer`'s `sought`). */
  private digSeeks: { readonly dig: string; readonly sought: string | null } | null = null;

  /**
   * The cast of a dig in our hand (Demonic Consultation, Spoils of the
   * Vault, Tainted Pact) that finds a card which wins the game this turn
   * (`dig-win.ts`),
   * or `null`. In our own main phase with the stack empty, where what it
   * finds can be cast whatever it is; the name is chosen again as the dig
   * resolves (`chooseCardName`), by the same playout.
   */
  private digForTheWin(view: ControllerView): Action | null {
    const state = view.state;
    const me = this.playerId;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me || state.zones.shared.stack.length > 0) return null;
    if (state.turn.step !== "precombat-main" && state.turn.step !== "postcombat-main") return null;
    const hand = state.zones.perPlayer[me].hand;
    const asked = `${state.turn.number}:${hand.join(",")}`;
    if (this.digWinAsked === asked) return null;
    this.digWinAsked = asked;
    const from = this.now();
    const more = (): boolean => this.timeBudgetMs === Infinity || this.now() - from < this.allowed * DIG_SHARE;
    for (const card of hand) {
      const name = state.objects[card]?.cardName;
      if (name === undefined || !this.cards.has(name)) continue;
      const def = this.cards.get(name);
      const dig = digOf(def.effect);
      if (dig === null || def.targets.length > 0 || def.additionalCost !== null) continue;
      if (!view.legalActions().some((legal) => legal.kind === "cast-spell" && legal.card === card)) continue;
      const cast: Action = { type: "cast-spell", player: me, card, targets: [] };
      const cost = manaValue(parseManaCost(def.manaCost));
      if (dig.kind === "until-taken") {
        if (winsByDigging(state, this.cards, me, cast, cost, more)) return cast;
        continue;
      }
      const usual = nameToDigFor(state, me, dig, this.wantedInHand(state))?.name ?? null;
      if (winningName(state, this.cards, me, dig, () => cast, usual, cost, more) !== null) return cast;
    }
    return null;
  }

  /**
   * The name a dig of ours chooses: the card that wins the game this turn
   * when there is one it finds more often than not (`dig-win.ts`), whatever
   * the dig leaves of the library; otherwise v1's, the tutor's pick among
   * the safe names (`dig.ts`).
   */
  chooseCardName(
    view: ControllerView,
    source: ObjectId,
    options: readonly string[],
    suggested: readonly string[],
  ): string {
    const usual = super.chooseCardName(view, source, options, suggested);
    const awaiting = view.state.awaiting;
    const me = this.playerId;
    if (awaiting?.kind !== "choose-card-name" || awaiting.player !== me || awaiting.options !== undefined) return usual;
    const dig = namedDigIn(awaiting.then);
    if (dig?.kind !== "named") return usual;
    const winner = winningName(
      view.state,
      this.cards,
      me,
      dig,
      (name) => ({ type: "choose-card-name", player: me, name }),
      usual,
    );
    if (winner !== null && isNameableAs(this.cards, winner, awaiting.filter)) return winner;
    // The one piece a decisive combo of our deck waits on (`oneShort`), where
    // the dig is as safe for it as for the tutor's own pick (`RISK_MAX`).
    if (this.comboLines) {
      const safe = new Set(namesWithinRisk(view.state, me, dig, RISK_MAX).map((named) => named.name));
      for (const { missing } of oneShort(view.state, me, this.combosOfDeck(view.state))) {
        // A split card is there by its whole name, and called by a half's (rule 709.4a).
        const names = pieceNames(missing);
        const called = names.some((name) => safe.has(name)) ? names.find((name) => isNameableAs(this.cards, name, awaiting.filter)) : undefined;
        if (called !== undefined) return called;
      }
    }
    return usual;
  }

  /**
   * Prices the mana of an instant wipe that answers the attack to come
   * (`answersTheirAttack`): what would spend it is scored less what the wipe
   * is worth kept (`answerPrice`). The rollouts never cast an instant in
   * another player's turn, so to them the wipe was worth nothing kept, and
   * Serra Angel was cast over Settle the Wreckage at Bob's four Craw Wurms
   * (`bot:probe -- wipe-timing`).
   *
   * A price since 2026-12-22. For two days nothing that spent its mana was
   * scored at all, nor any plan for the turn, whatever it was worth: with
   * Aetherize or Cloud's Limit Break in hand, seats of the kept games passed
   * whole turns with six to nine mana, by up to 51 points of the bot's own
   * scoring behind what the person did. In eleven such turns judged blind the
   * person's was the better in six, the bot's in four.
   */
  private keepAnswerMana(view: ControllerView): void {
    const state = view.state;
    this.answerKept = null;
    const offer = view.legalActions().find((o) => this.answersTheirAttack(state, o));
    if (offer === undefined) return;
    const action = candidateActions(aimOffer(state, this.cards, this.playerId, offer), this.playerId)[0];
    if (action !== undefined) this.answerKept = { action, end: null };
  }

  /**
   * What `after`, the board a line of ours ends the turn on, gives up by
   * having spent the mana of the wipe kept for the opponents' attack
   * (`keepAnswerMana`): the wipe's worth (`answerWorth`) on the board passing
   * leaves, or nothing while it can still be cast. Out of time to say, it is
   * the price of a wipe that saves the game.
   */
  private answerPrice(after: GameState, budget?: SearchBudget): number {
    const kept = this.answerKept;
    if (kept === null || kept.end === null || after === kept.end || after.result.over) return 0;
    const me = this.playerId;
    if (heldOnOffer(after, this.cards, me, atAnyX(kept.action))) return 0;
    const end = kept.end;
    if (this.answerWorths.turn !== end.turn.number) this.answerWorths = { turn: end.turn.number, by: new Map() };
    const key = `${kept.action.type === "cast-spell" ? kept.action.card : ""}|${swingBoardKey(end, this.cards)}`;
    let worth = this.answerWorths.by.get(key);
    if (worth === undefined) {
      const found = this.answerWorth(end, kept.action, budget);
      if (found !== null) this.answerWorths.by.set(key, found);
      worth = found ?? SWING_DEAD;
    }
    this.answerPrices.set(after, worth);
    return worth;
  }

  /**
   * What the instant wipe `held` is worth kept for the opponents' turns from
   * `end`, where our turn ends with it castable: the two opponents with the
   * most power each played out attacking us, as v1 attacks a table of us
   * alone, once with the wipe cast at their attackers and once without; what
   * the evaluation makes of the difference, by the chance that they attack us
   * and not another player (one in however many they could; certain where they
   * are aimed at us already, `aimedAtUs`), and the better of the two.
   * `null` when the clock stopped it.
   */
  private answerWorth(end: GameState, held: Action, budget?: SearchBudget): number | null {
    const me = this.playerId;
    if (!heldOnOffer(end, this.cards, me, atAnyX(held))) return 0;
    const living = end.turnOrder.filter((p) => end.players[p]?.hasLost !== true);
    const power = new Map<PlayerId, number>();
    withComputedCache(() => {
      for (const id of end.zones.shared.battlefield) {
        const object = end.objects[id];
        if (object === undefined || object.controller === me) continue;
        power.set(object.controller, (power.get(object.controller) ?? 0) + hitsFor(end, this.cards, id));
      }
    });
    const aimed = aimedAtUs(end, me);
    const attackers = living
      .filter((p) => p !== me && (power.get(p) ?? 0) > 0)
      .sort((a, b) => (power.get(b) ?? 0) - (power.get(a) ?? 0))
      .slice(0, 2);
    let worth = 0;
    for (const attacker of attackers) {
      const played = (ours: PlayerController): GameState | null => {
        const play = (): GameState | null =>
          simulateSwingBack(
            end,
            this.cards,
            me,
            (player) =>
              player === me
                ? ours
                : player === attacker
                  ? new AimedSwingController(player, this.cards, me)
                  : new DefendingRolloutController(player, this.cards),
            new Set([attacker]),
          );
        return budget === undefined ? play() : timedOn(budget, play);
      };
      const without = played(new CombatRolloutController(me, this.cards));
      const answered = without === null ? null : played(new AnsweringController(me, this.cards, held));
      if (without === null || answered === null) {
        if (rolloutAborted()) return null;
        continue;
      }
      const worthOf = (board: GameState): number =>
        board.players[me]?.hasLost === true || (board.result.over && board.result.winner !== me)
          ? -SWING_DEAD
          : readAsOf(end, () => evaluateState(board, this.cards, me, this.weights));
      const chance = aimed.has(attacker) ? 1 : 1 / Math.max(1, living.length - 1);
      worth = Math.max(worth, (worthOf(answered) - worthOf(without)) * chance);
    }
    return worth;
  }

  /**
   * Whether `action`, on the turn an instant was kept back on
   * (`instantHeld`), spends the mana that instant needs: played out to an
   * empty stack, the instant is no longer on offer (`heldOnOffer`, asked of
   * the engine, colours and all). On the other players' turns as on ours,
   * since that is where its moment is: a cantrip in the first upkeep left
   * Hullbreaker Horror uncast. A removal's mana was kept on our own turn alone
   * until 2026-12-30: the two an Infernal Grasp was held with, 37 points over
   * passing, went on giving up our own 5/5 for a third of a point. An answer
   * to what is on the stack is for the caller to let by.
   */
  private spendsInstantMana(state: GameState, action: Action): boolean {
    const held = this.instantHeld;
    const me = this.playerId;
    if (held === null || held.turn !== state.turn.number || held.action.type !== "cast-spell") return false;
    if (action.type === "pass-priority" || action.type === "play-land") return false;
    if (action.type === "cast-spell" && action.card === held.action.card) return false;
    if (stintOf(state, held.action) !== held.stint) return false;
    let offered = this.instantOffered.get(state);
    if (offered === undefined) {
      offered = heldOnOffer(state, this.cards, me, held.action);
      this.instantOffered.set(state, offered);
    }
    if (!offered) return false;
    const resolved = simulateAction(state, this.cards, action, "stack", "passive");
    // Out of time to see: what is held is worth the more of the two.
    if (resolved === null) return rolloutAborted();
    return !heldOnOffer(resolved, this.cards, me, held.action);
  }

  /** Whether what is kept back this turn is a creature with flash
   * (`flashCreatureWaits`), not an instant. */
  private heldCreature(state: GameState): boolean {
    const held = this.instantHeld?.action;
    const name = held?.type === "cast-spell" ? (state.objects[held.card]?.cardName ?? "") : "";
    return this.cards.has(name) && this.cards.get(name).types.includes("creature");
  }

  /**
   * Whether this window's answer is the pass that kept something back earlier
   * in another player's turn (`heldForTheRound`): it waits still (`waiting`),
   * nothing attacks us, and nothing on the stack asks for an answer or can be
   * aimed at. Searched again at every window, a held Cyclonic Rift had used up
   * the seat's time for the turn when the attack came that it was held for (a
   * game played again from turn 40, 2026-12-22).
   */
  private stillHeld(view: ControllerView, waiting: ReadonlySet<Action>): boolean {
    const state = view.state;
    const me = this.playerId;
    const held = this.instantHeld;
    if (held === null || held.turn !== state.turn.number || held.action.type !== "cast-spell") return false;
    if (activePlayerOf(state) === me || !this.heldForTheRound(state)) return false;
    const card = held.action.card;
    if (![...waiting].some((a) => a.type === "cast-spell" && a.card === card)) return false;
    const attacked = state.zones.shared.battlefield.some((id) => {
      const at = state.objects[id]?.attacking;
      return at !== null && at !== undefined && (at === me || state.objects[at as ObjectId]?.controller === me);
    });
    if (attacked || this.stackAsksForAnswer(state)) return false;
    return state.zones.shared.stack.length === 0 || !view.legalActions().some((offer) => aimsAtTheirStack(state, offer, me));
  }

  /** What this turn's search kept back as the best play, in the window it was
   * kept for, with no time left to score it: cast. */
  private heldNowDue(state: GameState, candidates: readonly Action[], notNow: ReadonlySet<Action>): Action | null {
    const held = this.instantHeld;
    if (held === null || held.turn !== state.turn.number || !this.heldForTheRound(state)) return null;
    return candidates.find((a) => sameAction(a, held.action) && !notNow.has(a)) ?? null;
  }

  /** Whether what is kept back waits for the end of the turn before ours: such
   * a creature, or a mass bounce (`bounceWaits`). */
  private heldForTheRound(state: GameState): boolean {
    const held = this.instantHeld?.action;
    if (held?.type !== "cast-spell") return false;
    if (held.overload === true || this.heldCreature(state)) return true;
    return actionTexts(state, this.cards, held).some(({ effect }) => sweepsOf(effect).length > 0);
  }

  /**
   * Whether `action`, in one of our own combat steps, spends mana what is held
   * for after combat this turn needs (`heldPlay`): played out to an empty
   * stack, fewer of those plays are still on offer in our second main phase
   * (asked of the engine on that board, the pool emptied as the step ends). A
   * combat pump spent the wipe's mana and the wipe never came (from
   * capture 9M59N t17, 2026-10-07). `"drop"` it, or keep it only if it kills
   * the attacked player with the least life; `"ok"` otherwise.
   */
  private spendsHeldMana(state: GameState, action: Action): "ok" | "drop" | { readonly kills: PlayerId } {
    const held = this.heldPlay;
    const me = this.playerId;
    if (held === null || held.turn !== state.turn.number) return "ok";
    if (state.turnOrder[state.turn.activePlayerIndex] !== me) return "ok";
    if (phaseOfStep(state.turn.step) !== "combat") return "ok";
    // Cycled in the damage step for its -2/-2, two points, Decree of Pain was
    // the wipe held for after combat, twenty (`bot:own-scores` game 3096,
    // 2026-12-30: a cycle was no cast nor activation).
    if (action.type === "pass-priority" || action.type === "play-land") return "ok";
    if ([held.action, ...(held.then ?? [])].some((play) => sameAction(action, play))) return "ok";
    // A held Ninja brought in by its ability (`holdsNinjaForCombat`).
    if (action.type === "activate-ability" && held.action.type === "cast-spell" && action.source === held.action.card) return "ok";
    const offered = (board: GameState): number => playsOnOffer(board, this.cards, me, held);
    // Under a stack (a trigger of ours from this combat), the held play is
    // read on the board that stack leaves: a sorcery is never on offer over
    // one, which read as "not castable anyway" and let Stensia Bloodhall
    // spend a held Deadly Tempest's mana under Kardur's three triggers (a
    // kept live game, 2026-11-22).
    const settled =
      state.zones.shared.stack.length === 0
        ? state
        : simulateAction(state, this.cards, { type: "pass-priority", player: me }, "stack", "passive");
    const before = settled === null ? 0 : offered(settled);
    if (before === 0) return "ok";
    const resolved = simulateAction(state, this.cards, action, "stack", "passive");
    if (resolved === null || offered(resolved) >= before) return "ok";
    const attacked = [
      ...new Set(
        state.zones.shared.battlefield
          .map((id) => state.objects[id]?.attacking)
          .filter((d): d is PlayerId => d != null && state.players[d as PlayerId] !== undefined),
      ),
    ];
    if (attacked.length === 0) return "drop";
    const weakest = attacked.reduce((a, b) => (state.players[b].life < state.players[a].life ? b : a));
    return { kills: weakest };
  }

  /**
   * Read once per priority decision: whether anything we tap or sacrifice
   * this turn could leave us dead to the crackback. Only on our own turn
   * (what we tap then stays tapped through every opponent's turn), and as
   * the attack declaration reads it: not when we're dead to it already,
   * holding everything (then holding back buys nothing), with the plain
   * check standing in for the scaled one when the scaled one fails even now
   * (`grown`), and not when even nothing left home isn't lethal — then no
   * tap can matter, and no candidate pays for the extra simulation.
   */
  private crackbackGuard(state: GameState): TapGuard | null {
    // A decision's swing backs are its own: the game's state is one object
    // changed in place, so a board remembered across decisions is whatever
    // the game has since become (a turn-34 answer was read back on turn 37,
    // and the bot held its mana for an out it no longer had).
    this.swings = new WeakMap();
    // In another player's turn too: the players still to attack before we
    // untap are who the crackback counts there (`crackback`). Grave Danger's
    // bot, on 30 life, blocked Mardu Surge's tokens with its last three
    // untapped Zombies and then tapped them to Cryptbreaker for a card; the
    // next player sacrificed a 12/12 to Jarad and swung 20 power into no
    // blockers (found by `bot:losses`, 2026-11-15). The guard was our own
    // turn's alone.
    const ours = state.turnOrder[state.turn.activePlayerIndex] === this.playerId;
    if (this.crackbackLethal(state, false, undefined, undefined, false)) {
      // Dead on the board whatever stays home: holding creatures back buys
      // nothing, but an answer in hand may (`survivesSwing`). If passing
      // lives through the swing back, that is the out, and what a candidate
      // spends is checked against it. Our own turn only: the swing back is
      // played from a turn of ours.
      if (!ours || !this.holdsAnAnswer(state)) return this.nearlyDeadGuard(state) ?? this.deadTogetherGuard(state);
      const end = this.swingEnd(state);
      if (end === null || end.players[this.playerId]?.hasLost === true) {
        return this.nearlyDeadGuard(state) ?? this.deadTogetherGuard(state);
      }
      return {
        // An instant in hand is counted an out whatever it does: the blockers
        // are kept too, where `nearlyDeadGuard` holds them.
        ...this.nearlyDeadGuard(state),
        grown: false,
        cautious: false,
        outs: true,
        swingers: opponentsLethalAlone(state, this.cards, this.playerId),
        passEnd: evaluateState(end, this.cards, this.playerId, this.weights),
      };
    }
    const cautious = !this.crackbackLethal(state, false);
    const grown = !this.crackbackLethal(state, true, undefined, undefined, cautious);
    if (!this.crackbackLethal(state, grown, "all", undefined, cautious)) return null;
    return { grown, cautious };
  }

  /**
   * The guard of a board that reads dead whatever stays home: none where it
   * is dead by a lot, since holding back then buys nothing.
   *
   * **But that reading keeps `crackbackMargin` life in reserve**, which is
   * right for calling a board safe and wrong for calling it lost. A board
   * dead only by the reserve is alive to the last point, and what keeps it
   * so is the creatures at home: there nothing may add to what gets through.
   * Iron Spider's seat on 26 had two blockers in front of 31 power, 24
   * through: read dead by the reserve, so unguarded, it tapped the Spider
   * for counters before the attack and took 27 (a random-deck hunt,
   * 2026-12-19, pod `random:165`-`168` turn 41).
   */
  private nearlyDeadGuard(state: GameState): TapGuard | null {
    const through = this.plainThrough(state);
    // And a board dead by a little (`NEARLY_DEAD`: three points, or a quarter
    // of our life): the count is a point or two out as often as not, and
    // there two chump blocks are the game. A seat on 9 in front of nine
    // attackers, 10 through with its commander just cast, paid for a second
    // equip and a ramp spell with Apprentice Wizard and Hydro-Channeler and
    // died where the two blocked it lived (a random-deck hunt, 2026-12-20,
    // pod `random:333`-`336` turn 50). Past that band nothing is guarded, as
    // before: a board dead by a lot is free to try anything.
    const life = state.players[this.playerId]?.life ?? 0;
    const close = through - life <= Math.max(NEARLY_DEAD.points, life * NEARLY_DEAD.share);
    return close || !this.crackbackLethal(state, false, undefined, 0, false)
      ? { grown: false, cautious: false, through }
      : null;
  }

  /**
   * The guard of a board dead whatever stays home to the opponents' swings
   * added up, where some one of them still to act doesn't kill alone and
   * would with nothing home. Three boards that kill only together rarely all
   * swing at one player (`opponentsLethalAlone`, as an attack is held to it
   * by `diesSooner`); a tap after which one of them kills alone gives that
   * player the game for a trifle. Bello's seat tapped two of five blockers
   * for Big Score and Hedron Archive this way, and Captain N'ghathrod's two
   * for a few milled cards, dead by one (`docs/bot-misplays.md`, 2026-12-14
   * and 2026-12-15; the probe board `taps`). `null` where every one of them
   * kills alone already, or none could.
   */
  private deadTogetherGuard(state: GameState): TapGuard | null {
    const alone = opponentsLethalAlone(state, this.cards, this.playerId);
    const bare = opponentsLethalAlone(state, this.cards, this.playerId, "all");
    return bare.some((p) => !alone.includes(p)) ? { grown: false, cautious: false, alone } : null;
  }

  /** The plain crackback's damage, less the life our blocks gain. */
  private plainThrough(state: GameState): number {
    const w = this.weights;
    const through = crackback(state, this.cards, this.playerId, w.crackbackParanoia, undefined, { weight: w.crackbackKillShot, margin: w.crackbackMargin }, false);
    return through.damage - (through.gained ?? 0);
  }

  /** Whether `state`, left by a play or a batch of them, is open to the
   * crackback as the guard reads it. */
  private leavesOpen(state: GameState, guard: TapGuard): boolean {
    if (guard.through !== undefined) return this.plainThrough(state) > guard.through + 0.5;
    const alone = guard.alone;
    if (alone !== undefined) return opponentsLethalAlone(state, this.cards, this.playerId).some((p) => !alone.includes(p));
    return this.crackbackLethal(state, guard.grown, undefined, undefined, guard.cautious);
  }

  /** A card in our hand that can be cast in an opponent's turn: an instant,
   * or one with flash. The cheap test before a swing back is simulated. */
  private holdsAnAnswer(state: GameState): boolean {
    return (state.zones.perPlayer[this.playerId]?.hand ?? []).some((id) => this.isAnswerCard(state, id));
  }

  /** How many of {@link holdsAnAnswer}'s cards are in our hand on `state`. */
  private answersHeld(state: GameState): number {
    return (state.zones.perPlayer[this.playerId]?.hand ?? []).filter((id) => this.isAnswerCard(state, id)).length;
  }

  /** {@link holdsAnAnswer}'s test of one card: an instant, or one with flash. */
  private isAnswerCard(state: GameState, id: ObjectId): boolean {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !this.cards.has(name)) return false;
    const def = this.cards.get(name);
    return def.types.includes("instant") || def.keywords.includes("flash");
  }

  /**
   * **Playing to its outs** (`docs/plans/bot-next-steps.md`, step 5). Whether
   * we are alive when our next turn begins, from `state` as it stands: the
   * opponents whose creatures alone have us dead each attack us with
   * everything (`SwingAtController`), the others play v1's combat, and our
   * own seat answers with what it holds and the mana it has left
   * (`AnsweringSeat`). `null` when the simulation was refused or stopped.
   *
   * The block arithmetic knows only creatures, so a bot dead on the board
   * raced and tapped out: at 10 life in front of ten 6/4s, with Aetherize in
   * hand and ten lands, it cast three creatures that couldn't save it and
   * died with one land open (found by `bot:outs`, 2026-11-15, after the user
   * asked whether the bots play to their outs). With the mana open it casts
   * Aetherize as the attackers are declared and lives.
   */
  private survivesSwing(state: GameState): boolean | null {
    const after = this.swingEnd(state);
    return after === null ? null : after.players[this.playerId]?.hasLost !== true;
  }

  /** {@link survivesSwing}'s simulation: the state as our next turn begins
   * (or where we lost), once per state a decision. `swingers` are the
   * opponents to seat as attacking with everything, where that isn't to be
   * read from `state` itself (`opponentsLethalAlone`, as the guard reads it):
   * a play that makes one of them short of lethal is compared with the pass
   * under the same attack. */
  private swingEnd(state: GameState, swingers?: readonly PlayerId[]): GameState | null {
    if (this.swings.has(state)) return this.swings.get(state) ?? null;
    const me = this.playerId;
    const swinging = swingers ?? opponentsLethalAlone(state, this.cards, me);
    const seatFor = (player: PlayerId): PlayerController => {
      if (player === me) return new AnsweringSeat(me, this.cards, this.weights);
      return swinging.includes(player) ? new SwingAtController(player, this.cards, me) : new CombatRolloutController(player, this.cards);
    };
    const after = simulateSwingBack(state, this.cards, me, seatFor);
    this.swings.set(state, after);
    return after;
  }
}

/** Whether `action` is aimed at something on the stack. */
const aimedAtTheStack = (state: GameState, action: Action): boolean =>
  (action.type === "cast-spell" || action.type === "activate-ability") &&
  (action.targets ?? []).some((target) => target?.kind === "object" && state.zones.shared.stack.includes(target.object));

/** Which stay in its zone the card `action` casts is on (rule 400.7), -1 for
 * no card. */
const stintOf = (state: GameState, action: Action): number =>
  action.type === "cast-spell" ? (state.objects[action.card]?.zoneChangeCount ?? 0) : -1;

/** `best`, at the least X that scored as well among `kept`: what is put off is
 * kept the mana it needs, and a tie goes to the largest X, listed first. */
function atLeastX(best: Action, bestScore: number, scored: ReadonlyMap<Action, number>, kept: ReadonlySet<Action>): Action {
  if (best.type !== "cast-spell" || best.xValue === undefined) return best;
  let least = { action: best as Action, x: best.xValue };
  for (const [action, score] of scored) {
    if (action.type !== "cast-spell" || action.card !== best.card || action.xValue === undefined || !kept.has(action)) continue;
    if (action.xValue < least.x && score >= bestScore - TIE) least = { action, x: action.xValue };
  }
  return least.action;
}

/** What tells one way to cast a card from another where it is paid for
 * otherwise, of `echoedChoices`' list. */
const WAYS = [
  "via", "face", "kicked", "kickCount", "keywordCosts", "emergeCost", "evoke", "prototype", "overload", "free", "altCost", "altCostIndex", "costOption", "splice",
] as const;

/**
 * Whether `legal` still offers `play` as it was to be made: the same card
 * cast the same way, and at no less an X. The plain Cyclonic Rift isn't the
 * overloaded one, for far less mana (Air Elemental was cast over a kept one:
 * a gate scenario, 2026-12-20), nor Magmaquake at X=1 the one for five that
 * a Hill Giant was cast over (`bot:own-scores`, 2026-12-30).
 */
function stillOffers(legal: LegalAction, play: Action): boolean {
  if (play.type === "cast-spell") {
    if (legal.kind !== "cast-spell" || legal.card !== play.card) return false;
    const way = echoedChoices(legal);
    if (WAYS.some((key) => JSON.stringify(way[key]) !== JSON.stringify(play[key]))) return false;
  } else if (play.type === "activate-ability") {
    if (legal.kind !== "activate-ability" || legal.source !== play.source || legal.abilityIndex !== play.abilityIndex) return false;
  } else {
    return false;
  }
  return play.xValue === undefined || legal.xCost === undefined || legal.xCost.maxX >= play.xValue;
}

/** `held`, whatever X there is mana for (`stillOffers`): a wipe kept to answer
 * an attack to come was given the largest, and chosen at none
 * (`keepAnswerMana`). */
const atAnyX = (held: Action): Action => (held.type === "cast-spell" && held.xValue !== undefined ? { ...held, xValue: 0 } : held);

/**
 * Whether `held` — a cast or activation put off until our second main phase
 * — would be on offer there, with `board` as it is: the board read as our
 * second main phase with nothing on the stack and our pool emptied (mana
 * empties as each step ends), and asked of the engine, so its payment
 * planner says whether the mana left still pays for it, colours and all.
 */
function heldOnOffer(board: GameState, cards: CardRegistry, me: PlayerId, held: Action): boolean {
  return playsOnOffer(board, cards, me, { action: held }) === 1;
}

/** How many of the plays held for our second main phase, each made on the
 * board those before it leave, would be on offer there ({@link heldOnOffer}). */
function playsOnOffer(
  board: GameState,
  cards: CardRegistry,
  me: PlayerId,
  held: { readonly action: Action; readonly then?: readonly Action[] },
): number {
  const offers = (game: Game, play: Action): boolean => game.legalActions(me).some((legal) => stillOffers(legal, play));
  // Another board than the caller may hold a cache region over (`rollout`).
  invalidateComputedCache();
  try {
    const game = Game.fromSnapshot(
      {
        ...board,
        eventLog: [],
        awaiting: null,
        turn: { ...board.turn, step: "postcombat-main" },
        priority: { ...board.priority, holder: me },
        players: { ...board.players, [me]: { ...board.players[me], manaPool: [] } },
      },
      { registry: cards },
    );
    if (!offers(game, held.action)) return 0;
    let count = 1;
    let at = game;
    let last = held.action;
    for (const play of held.then ?? []) {
      const next = simulateSettled(at.state, cards, me, last);
      if (next === null || !offers(next, play)) break;
      count += 1;
      at = next;
      last = play;
    }
    return count;
  } catch {
    return 0;
  } finally {
    invalidateComputedCache();
  }
}

/**
 * Whether, on `player`'s own turn, they have a payoff for casting spells with
 * a spell castable now that it would see — a "whenever you cast"
 * trigger (Shiko and Narset's Flurry, prowess, Young Pyromancer) — on the
 * battlefield, on the stack about to be, or in hand or the command zone and
 * castable now: Shiko cast from the command zone is the turn's first spell
 * herself, so the next one is the second. On the stack too, or a window
 * searched with Guttersnipe there rolled our seat out passive, the Bolt in
 * hand never cast after it, and casting it in response won (a live misplay,
 * 2026-10-08).
 */
function castPayoff(view: ControllerView, cards: CardRegistry, player: PlayerId): boolean {
  const state = view.state;
  // Our own turn only: "play out the rest of our turn" is not what a rollout
  // from an opponent's turn is for, and it costs about twice a passive one
  // (the bot audit's S5, 2026-11-10: on from turn one for a third of seats).
  if (state.turnOrder[state.turn.activePlayerIndex] !== player) return false;
  const own = state.zones.perPlayer[player];
  const inPlay = [
    ...state.zones.shared.battlefield.filter((id) => state.objects[id]?.controller === player),
    ...state.zones.shared.stack.filter(
      (id) => state.objects[id]?.kind === "card" && state.objects[id]?.controller === player,
    ),
  ];
  const held = [...own.hand, ...state.zones.shared.command.filter((id) => state.objects[id]?.owner === player)];
  /** The filters of `id`'s "whenever you cast" triggers (`undefined`: any spell). */
  const filtersOf = (id: ObjectId): readonly (CardFilter | undefined)[] =>
    (textOf(cards, state.objects[id])?.triggered ?? []).flatMap((ability) => {
      const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown; readonly filter?: CardFilter };
      return trigger.on === "cast-spell" && trigger.who === "you" ? [trigger.filter] : [];
    });
  if (![...inPlay, ...held].some((id) => filtersOf(id).length > 0)) return false;
  // The spells castable now: a payoff with nothing to pay off (a commander
  // with such a trigger and an empty hand, a hand of lands) changes nothing
  // a passive rollout doesn't show.
  const castable = new Set<ObjectId>();
  for (const legal of view.legalActions()) if (legal.kind === "cast-spell") castable.add(legal.card);
  if (castable.size === 0) return false;
  const seenBy = (payoff: ObjectId): boolean =>
    filtersOf(payoff).some((filter) =>
      [...castable].some(
        (card) => card !== payoff && (filter === undefined || matchesFilter(state, cards, card, filter, { you: player })),
      ),
    );
  return inPlay.some(seenBy) || held.some((id) => castable.has(id) && seenBy(id));
}

/**
 * What `EvalBotController.passMemo` remembers a passed window under: its
 * candidates and due cantrip, and the whole state but the event log and its
 * counter, the step and who holds priority. The whole state, not a list of what a rollout
 * reads: combat declared, tapped state, damage, counters, life, every zone,
 * effects that last the turn and the journal are all in it, and so is
 * anything added later. A few milliseconds on a big board, against a search.
 */
function passMemoKey(
  state: GameState,
  listed: { readonly candidates: readonly Action[]; readonly cantrip: Action | null; readonly waiting: ReadonlySet<Action> },
): string {
  return JSON.stringify([
    listed.candidates,
    listed.cantrip,
    // The candidates an instant's wait keeps back here: the same cast is one
    // to make at the end of the turn before ours (`waitsForItsMoment`), where
    // a pass remembered from an earlier step must not stand.
    listed.candidates.map((action) => listed.waiting.has(action)),
    {
      ...state,
      eventLog: undefined,
      // Counts every event, a pass of priority among them.
      eventSeq: undefined,
      priority: undefined,
      // The step, and the turn's counts of the phases begun, which say no
      // more than the step does.
      turn: { ...state.turn, step: undefined, mainPhases: undefined, combatPhases: undefined, endSteps: undefined },
    },
  ]);
}

/** A move in a few words, for a diagnostic line. */
function describeMove(state: GameState, action: Action): string {
  if (action.type === "cast-spell") return `cast ${state.objects[action.card]?.cardName}`;
  if (action.type === "activate-ability") return `activate ${state.objects[action.source]?.cardName} #${action.abilityIndex}`;
  return action.type;
}

/** Whether a land-drop candidate is the one `inherited` plays. */
function sameLand(candidate: Action, inherited: Action): boolean {
  return (
    candidate.type === "play-land" &&
    inherited.type === "play-land" &&
    candidate.card === inherited.card &&
    candidate.face === inherited.face
  );
}

/** Simulations the nested search may spend on one window of an opponent's
 * turn inside a deep rollout (`DeepRolloutController`). */
const DEEP_RESPONSE_SIMULATIONS = 8;

/**
 * Our own seat inside a deep-horizon rollout (`"round"`, `"next-turn"`).
 *
 * On an opponent's turn, a small v2 search — the end of the turn its horizon,
 * a few simulations a window, no follow-ups — so the line a candidate leaves
 * open is played with the answers we'd really give: the Fog kept up for
 * their attack, the Counterspell for their Lava Axe, the block. v1 is no
 * stand-in there: it holds neither.
 *
 * For the rest of the turn the candidate is played in, on our own turn, it
 * passes, attacking and blocking as v1 (the `"combat"` policy's stand-in),
 * so a candidate is scored as "this, and nothing more this turn" — as every
 * rollout to the end of the turn scores it. Anything that plays that turn on
 * undoes what the candidate meant: with v1 there, the Fog we passed to keep
 * was cast at our own beginning of combat, and with the small search there,
 * the Courser we passed on was cast in our second main phase, so passing
 * rolled out the same as tapping out. Each real window of it is searched
 * again anyway. Our next turn (`"next-turn"`) the small search plays: it's
 * where the second Bolt and the reanimation spell are cast.
 *
 * It can't recurse, the search's own horizon being the turn, and a window
 * where we have nothing to cast costs it nothing.
 */
export class DeepRolloutController extends CombatRolloutController {
  private readonly responder: EvalBotController;
  /** The turn the candidate is played in. */
  private readonly turn: number;

  constructor(playerId: PlayerId, registry: CardRegistry, weights: EvalWeights, turn: number) {
    super(playerId, registry);
    this.turn = turn;
    this.responder = new EvalBotController(playerId, registry, {
      weights,
      maxSimulations: DEEP_RESPONSE_SIMULATIONS,
      plan: "off",
      // Inside a rollout: no combo search of its own (`combo-lines.ts`).
      comboLines: false,
    });
  }

  override act(view: ControllerView): Action {
    return view.state.turn.number === this.turn ? super.act(view) : this.responder.act(view);
  }
}
