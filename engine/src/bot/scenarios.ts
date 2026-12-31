/**
 * Hand-built positions with a known right answer, run against a weight vector.
 *
 * ## Why these exist, and why they're parameterised by weights
 *
 * Every other measurement of the bot is *relative to an opponent* — a win rate
 * against v1, or against an older build. That makes all of them blind in the
 * same way: a vector can climb by learning to exploit whatever the opponents
 * are bad at while playing worse Magic, and the numbers will applaud. These
 * scenarios encode correct play directly, so they can't be gamed by anything
 * except playing correctly.
 *
 * Nor are the weights fitted to who won. A regression over self-play positions
 * happily discovers a coefficient that predicts winning for a reason that has
 * nothing to do with causing it — `library` is the obvious trap, since the
 * player with more cards left is often the one who hasn't been forced to dig.
 * A vector that fails a scenario is rejected however good its bench looks.
 *
 * Each returns a plain pass/fail with a reason, so the same suite can run as
 * vitest (`test/eval-bot-scenarios.test.ts`, against the shipped defaults) and
 * as a gate on a candidate vector (`scripts/check-scenarios.mjs --weights`).
 *
 * ## Two kinds
 *
 * A **gate** scenario (the default) is a right answer the shipped weights must
 * give. A **training** scenario is a right answer they may still get wrong:
 * kept so `bot:fit-scenarios` can ask what weights would get it right, and so
 * that one no weight can fix is on record as a missing feature rather than
 * forgotten. Most scenarios are asked with one `act` and written as a
 * `position` — the board and a judge of *any* answer — which is what lets the
 * fitter judge every answer the bot weighed rather than only the one it chose
 * (`bot/scenario-fit.ts`). Combat declarations are scripts, run whole.
 *
 * They grow every time a live game shows a bad play. See
 * `docs/plans/smarter-bots.md`, "Not just beating v1", and
 * `docs/plans/bot-effect-knowledge.md`, steps 6 and 8.
 */

import type { Action } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import type { ControllerView, PlayerController } from "../controller.js";
import { Game } from "../game.js";
import { appendJournal } from "../journal.js";
import { SAMPLE_DECKS } from "../sample-decks.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { printedCardName } from "../state.js";
import type { GameState } from "../state.js";
import type { TargetRef } from "../target.js";
import { crackback } from "./combat-math.js";
import { EvalBotController } from "./eval-bot.js";
import { DEFAULT_WEIGHTS } from "./evaluate.js";
import type { EvalWeights } from "./evaluate.js";

export interface ScenarioResult {
  readonly passed: boolean;
  /** What actually happened, for a failure message. */
  readonly detail: string;
}

/**
 * Builds the bot under test. Defaults to v2's `EvalBotController`.
 *
 * The scenarios are deliberately architecture-agnostic — they assert what the
 * bot *does*, never how it decided — so the same suite gates every version, and
 * a new search has to earn the same correctness bar as the one it replaces.
 */
export type BotFactory = (
  player: PlayerId,
  registry: CardRegistry,
  weights: EvalWeights,
) => PlayerController;

/** A game paused where `player` must answer — a priority window or a
 * decision — and a judge of any answer they could give. */
export interface ScenarioPosition {
  readonly game: Game;
  readonly player: PlayerId;
  judge(action: Action): ScenarioResult;
}

export interface BotScenario {
  readonly name: string;
  /** The rule being asserted, in one line. */
  readonly rule: string;
  /** `"gate"` when absent — see "Two kinds" above. */
  readonly kind?: "gate" | "training";
  /**
   * The scenario as a position, for one asked with a single `act`. A setup
   * that didn't reach the question returns its failure instead, so a scenario
   * can never pass by testing nothing.
   */
  position?(registry: CardRegistry): ScenarioPosition | ScenarioResult;
  run(weights: EvalWeights, registry: CardRegistry, makeBot: BotFactory): ScenarioResult;
}

const A = asPlayerId("alice");
const B = asPlayerId("bob");
const C = asPlayerId("carol");
const D = asPlayerId("dave");

const forestDeck = (player: PlayerId) => ({ player, cards: Array<string>(40).fill("Forest") });

const viewOf = (game: Game, player: PlayerId): ControllerView => game.controllerView(player);

/**
 * Move the clock past the opening rounds. A scenario's board stands for the
 * middle of a game (nine lands, a Craw Wurm) though it's built on turn 1, and
 * the bot reads the round: removal is held in the first two (`earlyRemoval`),
 * and mana rocks and creatures count extra until the sixth (`earlyMana`).
 * Every turn number the bot reads is relative, so only that changes.
 */
function midGame(game: Game): void {
  game.state.turn.number += MID_GAME_ROUNDS * game.state.turnOrder.length;
}

const MID_GAME_ROUNDS = 8;

/**
 * A two-player game paused at Alice's precombat main with `setup`'s board in
 * place.
 *
 * Both seats run plain forests, so nothing the deck happens to contain can
 * make a scenario pass or fail; every relevant card is spawned explicitly.
 */
function mainPhase(setup: (game: Game) => void, registry: CardRegistry): Game {
  const game = Game.create({ seed: 3, registry, decks: [forestDeck(A), forestDeck(B)] });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  midGame(game);
  setup(game);
  return game;
}

/** A four-player game paused at Alice's precombat main, her hand empty. */
function fourPlayerMain(registry: CardRegistry): Game {
  const game = Game.create({ seed: 3, registry, decks: [A, B, C, D].map(forestDeck) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  midGame(game);
  game.state.zones.perPlayer[A].hand = [];
  return game;
}

/** A game paused at `active`'s precombat main, every hand empty. */
function table(registry: CardRegistry, players: readonly PlayerId[], active: PlayerId): Game {
  const game = Game.create({ seed: 3, registry, decks: players.map(forestDeck) });
  game.advanceUntil(
    (s) =>
      s.turnOrder[s.turn.activePlayerIndex] === active &&
      s.priority.holder === active &&
      s.turn.step === "precombat-main",
  );
  midGame(game);
  for (const player of players) game.state.zones.perPlayer[player].hand = [];
  return game;
}

/** A permanent that has been there since last turn. */
const onBoard = (game: Game, name: string, player: PlayerId, tapped = false): ObjectId =>
  game.debugSpawn(name, player, "battlefield", { summoningSick: false, tapped });

const lands = (game: Game, name: string, player: PlayerId, count: number): void => {
  for (let i = 0; i < count; i += 1) onBoard(game, name, player);
};

/** `count` cards in each of `players`' hands — what's still to come, which
 * a counterspell's reserve is scaled by (`answers`, the opponents' average
 * hand over 3). `table` empties every hand. */
const holding = (game: Game, players: readonly PlayerId[], count: number): void => {
  for (const player of players) for (let i = 0; i < count; i += 1) game.debugSpawn("Forest", player, "hand");
};

/** Cast `card` from `player`'s hand, then pass priority round until
 * `responder` holds it with the spell still on the stack. */
function castAndPassTo(
  game: Game,
  player: PlayerId,
  card: ObjectId,
  responder: PlayerId,
  targets: readonly TargetRef[] = [],
): void {
  game.dispatch({ type: "cast-spell", player, card, targets });
  game.advanceUntil((s) => s.priority.holder === responder);
}

/** Bob, the active player, attacks Alice with `attackers`; paused at Alice's
 * blockers decision, or a failure if it never came. */
function bobAttacks(game: Game, attackers: readonly ObjectId[]): ScenarioResult | null {
  game.advanceUntil(
    (s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over,
  );
  if (game.state.awaiting?.kind !== "attackers") {
    return { passed: false, detail: "bob was never asked to attack" };
  }
  game.dispatch({
    type: "declare-attackers",
    player: B,
    attackers: attackers.map((attacker) => ({ attacker, defender: A })),
  });
  const askedToBlock = (s: Game["state"]): boolean =>
    s.awaiting?.kind === "blockers" && s.awaiting.player === A;
  game.advanceUntil((s) => askedToBlock(s) || s.result.over);
  return askedToBlock(game.state)
    ? null
    : { passed: false, detail: "alice was never asked to block" };
}

/** The blocks in a `declare-blockers` answer, or null for any other action. */
function blocksOf(action: Action): readonly { blocker: ObjectId; attacker: ObjectId }[] | null {
  return action.type === "declare-blockers" ? action.blocks : null;
}

/**
 * Alice, with Teval, the Balanced Scale as her commander on the battlefield and
 * a Hedron Crab, plays a Forest at a table of `players` (2-4): paused at the
 * Crab's landfall trigger asking whom to mill. `library` trims her library to
 * that many cards. A failure when the trigger never asked.
 */
function landfallMill(
  registry: CardRegistry,
  players: number,
  library?: number,
): Game | ScenarioResult {
  const game = table(registry, [A, B, C, D].slice(0, players), A);
  // Before anything asks: a deck's bias is read once per objects table.
  const teval = onBoard(game, "Teval, the Balanced Scale", A);
  game.state.objects[teval].isCommander = true;
  onBoard(game, "Hedron Crab", A);
  if (library !== undefined) {
    const zones = game.state.zones.perPlayer[A];
    zones.library = zones.library.slice(0, library);
  }
  const forest = game.debugSpawn("Forest", A, "hand");
  game.dispatch({ type: "play-land", player: A, card: forest });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" || s.result.over);
  if (game.state.awaiting?.kind !== "choose-targets") {
    return { passed: false, detail: "the landfall trigger never asked for a target" };
  }
  return game;
}

/**
 * A four-player game at Alice's precombat main, her deck led by The First
 * Sliver (pbToast's "Prince Rupert's Packed Penthouse", `deck-bias.ts`): the
 * commander in the command zone, cast `casts` times already, `landCount`
 * Command Towers (any colour, with a five-colour commander), every hand
 * empty. Her library is forty Forests, so a cascade or a discover finds only
 * what a scenario puts there.
 */
function firstSliver(registry: CardRegistry, landCount: number, casts = 0): Game {
  return commanderTable(registry, "The First Sliver", "Command Tower", landCount, casts);
}

/**
 * A four-player game at Alice's precombat main, her deck led by
 * `commander` — in the command zone, cast `casts` times already — over
 * `landCount` copies of `land`, every hand empty: the board a deck's bias
 * (`deck-bias.ts`) is asked on. Her library is forty Forests, so nothing is
 * found in it but what a scenario puts there.
 */
function commanderTable(
  registry: CardRegistry,
  commander: string,
  land: string,
  landCount: number,
  casts = 0,
): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [
      { player: A, cards: Array<string>(40).fill("Forest"), commanders: [commander] },
      forestDeck(B),
      forestDeck(C),
      forestDeck(D),
    ],
  });
  game.advanceUntil(
    (s) => s.turnOrder[s.turn.activePlayerIndex] === A && s.priority.holder === A && s.turn.step === "precombat-main",
  );
  midGame(game);
  for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
  lands(game, land, A, landCount);
  if (casts > 0) game.state.players[A].commanderCastCounts = { [commander]: casts } as never;
  return game;
}

/** What a scenario's answer cast, by name; `undefined` for anything else. */
const castName = (game: Game, action: Action): string | undefined =>
  action.type === "cast-spell" ? game.state.objects[action.card]?.cardName : undefined;

/** What was cast, in order, and the attack. */
const castNames = (game: Game, taken: readonly Action[]): string =>
  taken.flatMap((a) => (a.type === "declare-attackers" ? ["the attack"] : a.type === "cast-spell" ? [castName(game, a) ?? "a spell"] : [])).join(", ") || "nothing";

/** Take `game` from Alice's first main phase to her second, attacking with
 * nothing; a failure if it doesn't get there. */
/**
 * Two damage triggers from one payoff (Terror of the Peaks, Scourge of
 * Valkas), as `entering` creatures enter under `payoff`: the first trigger is
 * aimed at `first` by hand, and the bot — one simulation, so v1's aim stands
 * — aims the second, which passes if it goes at `right`.
 */
function secondDamageTrigger(
  registry: CardRegistry,
  weights: EvalWeights,
  spec: {
    readonly payoff: string;
    readonly entering: readonly string[];
    readonly across: readonly string[];
    readonly first: string;
    readonly right: string;
  },
): ScenarioResult {
  const game = table(registry, [A, B], A);
  onBoard(game, spec.payoff, A);
  const across = spec.across.map((name) => onBoard(game, name, B));
  const named = (name: string): ObjectId | undefined =>
    across.find((id) => game.state.objects[id]?.cardName === name);
  for (const name of spec.entering) game.debugSpawn(name, A, "battlefield", { announceEntry: true });
  const bot = new EvalBotController(A, registry, { weights, maxSimulations: 1 });
  const name = (ref: TargetRef | null | undefined): string =>
    ref?.kind === "object" ? (game.state.objects[ref.object]?.cardName ?? ref.object) : String(ref?.kind ?? ref);
  const next = (): boolean => {
    for (let i = 0; i < 20; i += 1) {
      game.advanceUntil((s) => s.awaiting !== null || s.result.over);
      const awaiting = game.state.awaiting;
      if (awaiting === null || game.state.result.over) return false;
      if (awaiting.kind === "choose-targets") return true;
      game.dispatch(bot.act(viewOf(game, A)));
    }
    return false;
  };
  if (!next()) return { passed: false, detail: "the first trigger never asked for a target" };
  const first = named(spec.first);
  if (first === undefined) return { passed: false, detail: `no ${spec.first}` };
  game.dispatch({ type: "choose-targets", player: A, targets: [{ kind: "object", object: first }] });
  if (!next()) return { passed: false, detail: "the second trigger never asked for a target" };
  const action = bot.act(viewOf(game, A));
  const aimed = action.type === "choose-targets" ? (action.targets[0] ?? null) : null;
  const right = named(spec.right);
  return {
    passed: aimed?.kind === "object" && aimed.object === right,
    detail: `second at ${name(aimed)}`,
  };
}

/**
 * Two damage triggers from one payoff that go on the stack together, both
 * aimed by the bot (one simulation, so v1's aim stands); passes if both go
 * at `right`.
 */
function bothDamageTriggers(
  registry: CardRegistry,
  weights: EvalWeights,
  spec: {
    readonly payoff: string;
    readonly entering: readonly string[];
    readonly across: readonly string[];
    readonly right: string;
  },
): ScenarioResult {
  const game = table(registry, [A, B], A);
  onBoard(game, spec.payoff, A);
  const across = spec.across.map((name) => onBoard(game, name, B));
  for (const name of spec.entering) game.debugSpawn(name, A, "battlefield", { announceEntry: true });
  const bot = new EvalBotController(A, registry, { weights, maxSimulations: 1 });
  const right = across.find((id) => game.state.objects[id]?.cardName === spec.right);
  const name = (ref: TargetRef | null | undefined): string =>
    ref?.kind === "object" ? (game.state.objects[ref.object]?.cardName ?? ref.object) : String(ref?.kind ?? ref);
  const aimed: (TargetRef | null)[] = [];
  for (let i = 0; i < 20 && aimed.length < 2; i += 1) {
    game.advanceUntil((s) => s.awaiting !== null || s.result.over);
    if (game.state.awaiting === null || game.state.result.over) break;
    const action = bot.act(viewOf(game, A));
    if (game.state.awaiting.kind === "choose-targets") {
      aimed.push(action.type === "choose-targets" ? (action.targets[0] ?? null) : null);
    }
    game.dispatch(action);
  }
  if (aimed.length < 2) return { passed: false, detail: `only ${aimed.length} trigger(s) asked for a target` };
  return {
    passed: aimed.every((ref) => ref?.kind === "object" && ref.object === right),
    detail: `first at ${name(aimed[0])}, second at ${name(aimed[1])}`,
  };
}

/**
 * Every damage trigger from one payoff as `entering` creatures enter under it
 * together at a four-player table, bob on `life` with `across` in play and a
 * Hill Giant each for carol and dave: all aimed by the bot as the rooms seat
 * it (its full search). `judge` is given how many went at bob himself and
 * how many at a creature of his.
 */
function damageTriggersAroundBob(
  registry: CardRegistry,
  weights: EvalWeights,
  spec: {
    readonly payoff: string;
    readonly entering: readonly string[];
    readonly across: readonly string[];
    readonly life: number;
    readonly judge: (aim: { readonly atBob: number; readonly atHisCreatures: number }) => boolean;
  },
): ScenarioResult {
  const game = table(registry, [A, B, C, D], A);
  onBoard(game, spec.payoff, A);
  game.state.players[B].life = spec.life;
  for (const name of spec.across) onBoard(game, name, B);
  // The others have boards of their own, so bob's isn't the only one to aim at.
  onBoard(game, "Hill Giant", C);
  onBoard(game, "Hill Giant", D);
  for (const name of spec.entering) game.debugSpawn(name, A, "battlefield", { announceEntry: true });
  const bot = new EvalBotController(A, registry, { weights });
  const name = (ref: TargetRef | null | undefined): string =>
    ref?.kind === "object"
      ? cardOf(game, ref.object)
      : ref?.kind === "player"
        ? ref.player
        : "nothing";
  // Read as each is aimed: what bob owns leaves the game with him.
  const names: string[] = [];
  let atBob = 0;
  let atHisCreatures = 0;
  for (let i = 0; i < 30 && names.length < spec.entering.length; i += 1) {
    game.advanceUntil((s) => s.awaiting !== null || s.result.over);
    if (game.state.awaiting === null || game.state.result.over) break;
    const action = bot.act(viewOf(game, A));
    if (game.state.awaiting.kind === "choose-targets") {
      const ref = action.type === "choose-targets" ? (action.targets[0] ?? null) : null;
      names.push(name(ref));
      if (ref?.kind === "player" && ref.player === B) atBob += 1;
      if (ref?.kind === "object" && game.state.objects[ref.object]?.controller === B) atHisCreatures += 1;
    }
    game.dispatch(action);
  }
  if (names.length < spec.entering.length) {
    return {
      passed: false,
      detail: `only ${names.length} of ${spec.entering.length} triggers asked for a target (${names.join(", ")})`,
    };
  }
  return { passed: spec.judge({ atBob, atHisCreatures }), detail: `aimed at ${names.join(", ")}` };
}

function toSecondMain(game: Game): ScenarioResult | null {
  game.advanceUntil(
    (s) =>
      s.awaiting?.kind === "attackers" ||
      (s.turn.step === "postcombat-main" && s.priority.holder === A) ||
      s.result.over,
  );
  if (game.state.awaiting?.kind === "attackers") {
    game.dispatch({ type: "declare-attackers", player: A, attackers: [] });
    game.advanceUntil(
      (s) => (s.turn.step === "postcombat-main" && s.priority.holder === A) || s.result.over,
    );
  }
  return game.state.turn.step === "postcombat-main" && game.state.priority.holder === A
    ? null
    : { passed: false, detail: "never reached the second main phase" };
}

/**
 * Play the rest of the current turn with `bot` answering everything `player`
 * is asked. `others` may answer another seat's decision (an attack, a block)
 * and returns whether it did; whatever it leaves is played by the engine's
 * defaults. Returns every action `bot` took.
 */
function playOutTurn(
  game: Game,
  bot: PlayerController,
  player: PlayerId,
  others: (game: Game) => boolean,
): Action[] {
  const turn = game.state.turn.number;
  const taken: Action[] = [];
  const ours = (s: Game["state"]): boolean =>
    s.awaiting !== null ? s.awaiting.player === player : s.priority.holder === player;
  const theirs = (s: Game["state"]): boolean => s.awaiting !== null && s.awaiting.player !== player;
  for (let i = 0; i < 300 && !game.state.result.over && game.state.turn.number === turn; i += 1) {
    if (theirs(game.state)) {
      // Left to the engine's defaults when `others` doesn't answer it.
      if (!others(game)) game.advanceUntil((s) => !theirs(s) || s.result.over);
      continue;
    }
    if (!ours(game.state)) {
      game.advanceUntil((s) => ours(s) || theirs(s) || s.result.over || s.turn.number !== turn);
      continue;
    }
    const action = bot.act(viewOf(game, player));
    taken.push(action);
    game.dispatch(action);
  }
  return taken;
}

/** `bot` with its attack declared where {@link playOutTurn} asks it for a
 * move: the turn played out with its combat. */
function attackingToo(bot: PlayerController, player: PlayerId): PlayerController {
  return new Proxy(bot, {
    get(target, name) {
      if (name === "act") {
        return (view: ControllerView): Action =>
          view.state.awaiting?.kind === "attackers"
            ? { type: "declare-attackers", player, attackers: target.declareAttackers(view) }
            : target.act(view);
      }
      const member: unknown = Reflect.get(target, name, target);
      return typeof member === "function" ? member.bind(target) : member;
    },
  });
}

/**
 * Play on from `player`'s turn until their next one begins, `bot` answering
 * everything they are asked in every player's turn and the engine's defaults
 * the rest. Returns what `bot` did that wasn't a pass, each with whose turn
 * and which step it was done in.
 */
function playOutRound(
  game: Game,
  bot: PlayerController,
  player: PlayerId,
): { readonly action: Action; readonly active: PlayerId; readonly step: string }[] {
  const start = game.state.turn.number;
  const done = (s: Game["state"]): boolean =>
    s.result.over || (s.turn.number > start && s.turnOrder[s.turn.activePlayerIndex] === player);
  const ours = (s: Game["state"]): boolean =>
    s.awaiting !== null ? s.awaiting.player === player : s.priority.holder === player;
  const taken: { action: Action; active: PlayerId; step: string }[] = [];
  for (let i = 0; i < 2000 && !done(game.state); i += 1) {
    if (!ours(game.state)) {
      game.advanceUntil((s) => ours(s) || done(s));
      continue;
    }
    const state = game.state;
    const action = bot.act(viewOf(game, player));
    if (action.type !== "pass-priority") {
      taken.push({ action, active: state.turnOrder[state.turn.activePlayerIndex], step: state.turn.step });
    }
    game.dispatch(action);
  }
  return taken;
}

/** Whether, after our turn, Murder killed `dragon` or can still be cast
 * (three untapped lands, two of them Swamps). */
function murderKept(game: Game, dragon: ObjectId, taken: readonly Action[]): ScenarioResult {
  const state = game.state;
  const killed = !state.zones.shared.battlefield.includes(dragon);
  const untapped = state.zones.shared.battlefield.filter(
    (id) => state.objects[id].controller === A && !state.objects[id].tapped && /Forest|Swamp|Island/.test(state.objects[id].cardName),
  );
  const held =
    state.zones.perPlayer[A].hand.some((id) => state.objects[id].cardName === "Murder") &&
    untapped.length >= 3 &&
    untapped.filter((id) => state.objects[id].cardName === "Swamp").length >= 2;
  return {
    passed: killed || held,
    detail: killed ? "Murder killed the Dragon" : held ? "Murder held with its mana up" : `no Murder: ${taken.map(describeAction).join(" | ")}`,
  };
}

const evalBotFactory: BotFactory = (player, registry, weights) =>
  new EvalBotController(player, registry, { weights });

/** Alice's v2 on a clock that has always just run out: every search is
 * stopped before it scores anything, as on a live board too big for one
 * rollout to fit the budget, so each window is answered by `unscoredCast`
 * (v1's cast, unscored, or a pass). Deterministic: the clock is a counter. */
/** A turn with two Mountains, Phyrexian Altar ("Sacrifice a creature: Add
 * one mana of any color") and one creature of ours, a token or a four-drop
 * card, Slicer's {2}{R} one mana away in the command zone: whether the bot
 * cast it, and what it did. With `landInHand`, a third Mountain to play. */
function altarTurn(
  weights: EvalWeights,
  registry: CardRegistry,
  makeBot: BotFactory,
  token: boolean,
  landInHand = false,
): { readonly cast: boolean; readonly did: string } {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [
      { player: A, cards: Array<string>(40).fill("Mountain"), commanders: ["Slicer, Hired Muscle"] },
      forestDeck(B),
    ],
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  game.state.zones.perPlayer[A].hand = [];
  lands(game, "Mountain", A, 2);
  onBoard(game, "Phyrexian Altar", A);
  const body = onBoard(game, "Hill Giant", A);
  if (token) game.state.objects[body].isToken = true;
  if (landInHand) game.debugSpawn("Mountain", A, "hand");
  const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
  const did = taken
    .map((a) => (a.type === "cast-spell" || a.type === "play-land" ? cardOf(game, a.card) : a.type))
    .filter((s) => s !== "pass-priority");
  return {
    cast: taken.some((a) => a.type === "cast-spell" && cardOf(game, a.card).includes("Slicer")),
    did: `did: ${did.join(", ") || "nothing"}`,
  };
}

function outOfTime(registry: CardRegistry, weights: EvalWeights): PlayerController {
  let clock = 0;
  return new EvalBotController(A, registry, { weights, timeBudgetMs: 1000, now: () => (clock += 2000) });
}

const describeAction = (action: Action): string => JSON.stringify(action);

/** Who a target belongs to: a player, or a permanent's controller. */
function sideOf(game: Game, target: TargetRef): PlayerId | undefined {
  return target.kind === "player" ? target.player : game.state.objects[target.object]?.controller;
}

/** The object a cast or activation aims its first target at, if any. */
function firstTarget(action: Action): ObjectId | null {
  const targets =
    action.type === "cast-spell" || action.type === "activate-ability" ? action.targets : undefined;
  const target = targets?.[0];
  return target != null && target.kind === "object" ? target.object : null;
}

function cardOf(game: Game, id: ObjectId | null): string {
  if (id === null) return "nothing";
  const object = game.state.objects[id];
  return object === undefined ? String(id) : `${object.controller}'s ${printedCardName(object)}`;
}

/** Alice, precombat with Sarkhan, Soul Aflame there since last turn and
 * `hand` held back, casts `dragon` at his discount with `mountains`: paused
 * at Sarkhan's "you may become a copy", or a failure if it never asked. Bob
 * at 12 behind two Bears. */
/**
 * Reported from a live game (2026-11-25): the Multiverse Reforged bot never
 * used Jace, Multiverse Architect's −3 over several turns. The deck's line is
 * a token out, then the −3 at it: the token is exiled (and gone, rule 111.7)
 * and the library's next creature or planeswalker enters — a 2/2 Army for an
 * Akroma. The board is one from a bot game of the deck (seed 6, turn 25):
 * Jace cast this turn on 4 loyalty, every land tapped, Dreadhorde
 * Invasion's Army, four Phyrexian Mites, the deck's own library. v2 passed
 * its turn there. It reads a reveal on its deal of the library it can't see
 * (`withHiddenCards`), one a turn, and the deal kept putting Dack Fayden,
 * Helping Hand first — whose enters trigger gives three creatures away — so
 * the −3 scored 15 under passing turn after turn. Asked on `turns` turns in a
 * row of ours, each its own deal; `null` when every one aimed the −3 at a
 * token, else what it did instead.
 */
function jaceAtAToken(registry: CardRegistry, weights: EvalWeights, makeBot: BotFactory, turns: number): string | null {
  const wrong: string[] = [];
  for (let k = 0; k < turns; k += 1) {
    const game = table(registry, [A, B, C, D], A);
    game.state.turn.number += 4 * k;
    for (const land of ["Clifftop Retreat", "Swamp", "Prairie Stream", "Turbulent Crater", "Mountain", "Caves of Koilos", "Plains"]) {
      onBoard(game, land, A, true);
    }
    appendJournal(game.state, { kind: "land-played", player: A });
    const inPlay = ["Dreadhorde Invasion", "Jace, Multiverse Architect"];
    onBoard(game, "Dreadhorde Invasion", A);
    const army = onBoard(game, "Army Token", A);
    game.state.objects[army].isToken = true;
    game.state.objects[army].counters["+1/+1"] = 2;
    for (let i = 0; i < 4; i += 1) game.state.objects[onBoard(game, "Phyrexian Mite Token", A)].isToken = true;
    const jace = onBoard(game, "Jace, Multiverse Architect", A);
    game.state.objects[jace].counters.loyalty = 4;
    const hand = ["Venser, Fervent Forger", "Synthetic Destiny", "Flawless Maneuver", "Nissa, Leyline Tamer", "Sunfall"];
    for (const name of hand) game.debugSpawn(name, A, "hand");
    lands(game, "Mountain", B, 4);
    onBoard(game, "Minion of the Mighty", B);
    lands(game, "Mountain", C, 6);
    lands(game, "Island", D, 6);
    for (const p of [B, C]) game.state.objects[onBoard(game, "Boar Token", p)].isToken = true;
    // The deck's own library, in a fixed order (every 37th card round the
    // list), less what is out or in hand; the forests `table` dealt go.
    const used = new Set([...inPlay, ...hand, "Clifftop Retreat", "Prairie Stream", "Turbulent Crater", "Caves of Koilos"]);
    const names = (SAMPLE_DECKS.find((d) => d.name === "Multiverse Reforged")?.cards ?? []).filter((n) => !used.has(n));
    const library: ObjectId[] = [];
    for (let i = 0; i < names.length; i += 1) library.push(game.debugSpawn(names[(i * 37) % names.length], A, "library"));
    game.state.zones.perPlayer[A].library = library;
    const turn = game.state.turn.number;
    const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
    if (!minusAtToken(game, taken, jace)) {
      wrong.push(`turn ${turn}: ${taken.filter((a) => a.type !== "pass-priority").map(describeAction).join(" | ") || "passed the turn"}`);
    }
  }
  return wrong.length === 0 ? null : wrong.join("; ");
}

/**
 * The same, from the other end: Jace on 4 since last turn, no token yet, and
 * Lingering Souls in hand — the line is the Spirits first, then the −3 at
 * one. The bot plays its turn out; `null` when the −3 went at a token.
 */
function jaceMakesAToken(registry: CardRegistry, weights: EvalWeights, makeBot: BotFactory): string | null {
  const game = table(registry, [A, B, C, D], A);
  for (const land of ["Plains", "Island", "Swamp", "Mountain", "Plains", "Swamp"]) onBoard(game, land, A);
  for (const p of [B, C, D]) {
    lands(game, "Forest", p, 6);
    onBoard(game, "Grizzly Bears", p);
  }
  const jace = onBoard(game, "Jace, Multiverse Architect", A);
  game.state.objects[jace].counters.loyalty = 4;
  appendJournal(game.state, { kind: "land-played", player: A });
  game.debugSpawn("Lingering Souls", A, "hand");
  const names = (SAMPLE_DECKS.find((d) => d.name === "Multiverse Reforged")?.cards ?? []).filter((n) => n !== "Lingering Souls");
  const library: ObjectId[] = [];
  for (let i = 0; i < names.length; i += 1) library.push(game.debugSpawn(names[(i * 37) % names.length], A, "library"));
  game.state.zones.perPlayer[A].library = library;
  const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
  return minusAtToken(game, taken, jace)
    ? null
    : taken.filter((a) => a.type !== "pass-priority").map(describeAction).join(" | ") || "passed the turn";
}

/** Whether `taken` holds Jace's −3 aimed at a token. An exiled token ceases
 * to exist (rule 111.7), so by the end of the turn it may be gone. */
function minusAtToken(game: Game, taken: readonly Action[], jace: ObjectId): boolean {
  const minus = taken.find((a) => a.type === "activate-ability" && a.source === jace && a.abilityIndex === 1);
  const target = minus?.type === "activate-ability" ? minus.targets?.[0] : undefined;
  const aimed = target?.kind === "object" ? game.state.objects[target.object] : undefined;
  return target?.kind === "object" && (aimed === undefined || aimed.isToken === true);
}

function sarkhanAsked(
  registry: CardRegistry,
  hand: readonly string[],
  mountains: number,
  dragon = "Shivan Dragon",
): Game | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Mountain", A, mountains);
  onBoard(game, "Sarkhan, Soul Aflame", A);
  onBoard(game, "Grizzly Bears", B);
  game.state.players[B].life = 12;
  for (const name of hand) game.debugSpawn(name, A, "hand");
  const bears = onBoard(game, "Grizzly Bears", B);
  const cast = game.debugSpawn(dragon, A, "hand");
  game.dispatch({ type: "cast-spell", player: A, card: cast, targets: [] });
  // A chapter's target (Summon: Bahamut's "destroy up to one") goes at bob's
  // Bears, as the bot aims it: left to the automatic answer it took Sarkhan
  // himself, and a copy about to be destroyed is rightly declined.
  game.advanceUntil(
    (s) => (s.awaiting?.kind === "choose-targets" || s.awaiting?.kind === "choose-modes") && s.awaiting.player === A,
  );
  if (game.state.awaiting?.kind === "choose-targets") {
    game.dispatch({ type: "choose-targets", player: A, targets: [{ kind: "object", object: bears }] });
  }
  game.advanceUntil((s) => (s.awaiting?.kind === "choose-modes" && s.awaiting.player === A) || s.result.over);
  return game.state.awaiting?.kind === "choose-modes" ? game : { passed: false, detail: "Sarkhan never asked" };
}

/** Alice, with Temur Ascendancy out, casts a Craw Wurm: paused at the
 * Ascendancy's "you may draw a card", or a failure if it never asked. Her
 * library is cut to `library` cards, or left whole for `null`. */
function ascendancyAsked(registry: CardRegistry, library: number | null): Game | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Forest", A, 6);
  onBoard(game, "Temur Ascendancy", A);
  if (library !== null) {
    game.state.zones.perPlayer[A].library = game.state.zones.perPlayer[A].library.slice(0, library);
  }
  const wurm = game.debugSpawn("Craw Wurm", A, "hand");
  game.dispatch({ type: "cast-spell", player: A, card: wurm, targets: [] });
  game.advanceUntil((s) => (s.awaiting?.kind === "choose-modes" && s.awaiting.player === A) || s.result.over);
  return game.state.awaiting?.kind === "choose-modes" ? game : { passed: false, detail: "Temur Ascendancy never asked" };
}

/** Alice's draw step under Bob's Smothering Tithe, asked whether to pay its
 * {2}, with `forests` untapped Forests and a Rumbling Baloth ({2}{G}{G}) her
 * whole hand; or a failure if it never asked. */
function titheAsked(registry: CardRegistry, forests: number): Game | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Forest", A, forests);
  onBoard(game, "Smothering Tithe", B);
  const turn = game.state.turn.number;
  game.advanceUntil(
    (s) =>
      (s.turn.number > turn &&
        s.turnOrder[s.turn.activePlayerIndex] === A &&
        s.awaiting?.kind === "choose-modes" &&
        s.awaiting.player === A) ||
      s.result.over ||
      s.turn.number > turn + 4,
  );
  if (game.state.awaiting?.kind !== "choose-modes") return { passed: false, detail: "Smothering Tithe never asked" };
  game.state.zones.perPlayer[A].hand = [];
  game.debugSpawn("Rumbling Baloth", A, "hand");
  return game;
}

/** Alice's upkeep, asked to pay Cradle Guard's echo ({1}{G}{G}, a 4/4
 * trampler) or sacrifice it, on three untapped Forests with a Grizzly Bears
 * her whole hand: paying leaves nothing for the Bears. */
function echoAsked(registry: CardRegistry): Game | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Forest", A, 3);
  onBoard(game, "Cradle Guard", A);
  const turn = game.state.turn.number;
  game.advanceUntil(
    (s) =>
      (s.turn.number > turn &&
        s.turnOrder[s.turn.activePlayerIndex] === A &&
        s.awaiting?.kind === "choose-modes" &&
        s.awaiting.player === A) ||
      s.result.over ||
      s.turn.number > turn + 4,
  );
  if (game.state.awaiting?.kind !== "choose-modes") return { passed: false, detail: "Cradle Guard's echo never asked" };
  game.state.zones.perPlayer[A].hand = [];
  game.debugSpawn("Grizzly Bears", A, "hand");
  return game;
}

/** Alice's upkeep under Bob's `fatespinners` Fatespinners, asked which step
 * or phase to skip, on five Forests with a Craw Wurm out and a hand of a
 * Forest, a Rumbling Baloth, a Grizzly Bears and four Hill Giants: skipping
 * her main phase costs the land drop and six mana of creatures. With two,
 * the first is answered "Combat phase" and the second asked. */
function fatespinnerAsked(registry: CardRegistry, fatespinners: number): Game | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Forest", A, 5);
  onBoard(game, "Craw Wurm", A);
  for (let i = 0; i < fatespinners; i += 1) onBoard(game, "Fatespinner", B);
  const asked = (s: GameState): boolean =>
    s.turnOrder[s.turn.activePlayerIndex] === A && s.awaiting?.kind === "choose-modes" && s.awaiting.player === A;
  const turn = game.state.turn.number;
  game.advanceUntil((s) => (s.turn.number > turn && asked(s)) || s.result.over || s.turn.number > turn + 4);
  if (!asked(game.state)) return { passed: false, detail: "Fatespinner never asked" };
  game.state.zones.perPlayer[A].hand = [];
  for (const name of ["Forest", "Rumbling Baloth", "Grizzly Bears", "Hill Giant", "Hill Giant", "Hill Giant", "Hill Giant"]) {
    game.debugSpawn(name, A, "hand");
  }
  if (fatespinners > 1) {
    game.dispatch({ type: "choose-modes", player: A, modes: [2] });
    game.advanceUntil((s) => asked(s) || s.result.over || s.turn.step !== "upkeep");
    if (!asked(game.state)) return { passed: false, detail: "the second Fatespinner never asked" };
  }
  return game;
}

/** Alice's main phase, asked whether to sacrifice a land as her Springbloom
 * Druid enters, on the four Forests that cast it, with Forests and Islands
 * in her library. */
function druidAsked(registry: CardRegistry): Game | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Forest", A, 4);
  for (let i = 0; i < 4; i += 1) game.debugSpawn(i % 2 === 0 ? "Forest" : "Island", A, "library");
  const druid = game.debugSpawn("Springbloom Druid", A, "hand");
  game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === A && s.awaiting === null);
  game.dispatch({ type: "cast-spell", player: A, card: druid, targets: [] });
  const asked = (s: GameState): boolean => s.awaiting?.kind === "choose-modes" && s.awaiting.player === A;
  game.advanceUntil((s) => asked(s) || s.result.over || s.turn.step !== "precombat-main");
  return game.state.awaiting?.kind === "choose-modes" ? game : { passed: false, detail: "Springbloom Druid never asked" };
}

/** Alice's upkeep, asked whether to pay {4} to untap a tapped Mana Vault, on
 * `forests` untapped Forests with a Craw Wurm ({4}{G}{G}) her whole hand. */
function vaultAsked(registry: CardRegistry, forests: number): Game | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Forest", A, forests);
  onBoard(game, "Mana Vault", A, true);
  const turn = game.state.turn.number;
  game.advanceUntil(
    (s) =>
      (s.turn.number > turn &&
        s.turnOrder[s.turn.activePlayerIndex] === A &&
        s.awaiting?.kind === "choose-modes" &&
        s.awaiting.player === A) ||
      s.result.over ||
      s.turn.number > turn + 4,
  );
  if (game.state.awaiting?.kind !== "choose-modes") {
    return { passed: false, detail: `Mana Vault's upkeep never asked (${game.state.awaiting?.kind ?? "nothing waiting"})` };
  }
  game.state.zones.perPlayer[A].hand = [];
  game.debugSpawn("Craw Wurm", A, "hand");
  return game;
}

/** Alice's cleanup step with eight cards in hand, asked which to discard, on
 * `plains` Plains: a Plains, Smothering Tithe, Monastery Mentor, Kykar,
 * Wind's Fury and four Serra Angels. The cards' ids come back with the game. */
function handSizeAsked(
  registry: CardRegistry,
  plains: number,
): { game: Game; land: ObjectId; engines: readonly ObjectId[] } | ScenarioResult {
  const game = table(registry, [A, B], A);
  lands(game, "Plains", A, plains);
  const land = game.debugSpawn("Plains", A, "hand");
  const engines = ["Smothering Tithe", "Monastery Mentor", "Kykar, Wind's Fury"].map((name) =>
    game.debugSpawn(name, A, "hand"),
  );
  for (let i = 0; i < 4; i += 1) game.debugSpawn("Serra Angel", A, "hand");
  const turn = game.state.turn.number;
  game.advanceUntil((s) => (s.awaiting?.kind === "discard" && s.awaiting.player === A) || s.result.over || s.turn.number > turn);
  if (game.state.awaiting?.kind !== "discard") return { passed: false, detail: "never asked to discard" };
  return { game, land, engines };
}

/** A scenario asked with one `act`, its `run` following from its position. */
/**
 * The seventh turn of a live game's Ureni seat (2026-11-17, read from its
 * exported log), at its first main phase with the land played: eight lands,
 * Arcane Signet, Frontier Siege's {G}{G} in the pool and Bloom Tender make
 * fifteen mana; Garruk's Uprising, Dragonhawk and both Urenis are out;
 * Terror of the Peaks, Atarka, Scourge of Valkas and four cheaper cards are
 * in hand. The opponents' boards are as the log has them. The library is
 * `top`, then `lands` of the deck's own Forests, then `under`, then the rest
 * — or, `upsideDown`, the same cards the other way up.
 */
function urenisSeventhTurn(
  registry: CardRegistry,
  top: readonly string[],
  lands: number,
  under: readonly string[],
  upsideDown = false,
): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [
      // A commander's colour identity is what Arcane Signet taps for.
      { player: A, cards: Array<string>(40).fill("Forest"), commanders: ["Ureni of the Unwritten"] },
      forestDeck(B),
      forestDeck(C),
      forestDeck(D),
    ],
  });
  game.advanceUntil(
    (s) => s.turnOrder[s.turn.activePlayerIndex] === A && s.priority.holder === A && s.turn.step === "precombat-main",
  );
  game.state.turn.number = 25; // alice's seventh turn
  for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
  // Ureni is out (below): the command zone's copy is never the play.
  game.state.players[A].commanderCastCounts = { "Ureni of the Unwritten": 6 } as never;
  const out = (name: string, player: PlayerId): ObjectId => {
    const id = onBoard(game, name, player);
    if (game.state.awaiting?.kind === "pay-life-for-untapped") {
      game.dispatch({ type: "pay-life-for-untapped", player, pay: false });
    }
    game.state.objects[id].tapped = false;
    return id;
  };
  const mine = ["Stomping Ground", "Bountiful Landscape", "Shivan Reef", "Forest", "Mossfire Valley", "Island", "Island"];
  for (const name of [...mine, "Mountain", "Arcane Signet"]) out(name, A);
  game.state.objects[out("Frontier Siege", A)].chosenOnEnter = "Khans";
  game.state.players[A].manaPool.push({ type: "G" }, { type: "G" });
  for (const name of ["Garruk's Uprising", "Bloom Tender", "Dragonhawk, Fate's Tempest"]) out(name, A);
  game.state.objects[out("Ureni of the Unwritten", A)].isCommander = true;
  out("Ureni, the Song Unending", A);
  appendJournal(game.state, { kind: "land-played", player: A });
  const hand = ["Terror of the Peaks", "Atarka, World Render", "Scourge of Valkas", "Sakura-Tribe Elder"];
  for (const name of [...hand, "Heroic Intervention", "Carnelian Orb of Dragonkind", "Fanatic of Rhonas"]) {
    game.debugSpawn(name, A, "hand");
  }
  const above = top.map((name) => game.debugSpawn(name, A, "library"));
  const below = under.map((name) => game.debugSpawn(name, A, "library"));
  const forests = game.state.zones.perPlayer[A].library.filter((id) => !above.includes(id) && !below.includes(id));
  const library = [...above, ...forests.slice(0, lands), ...below, ...forests.slice(lands)];
  game.state.zones.perPlayer[A].library = upsideDown ? library.reverse() : library;
  game.state.players[A].life = 36;
  game.state.players[B].life = 27;
  game.state.players[C].life = 34;
  game.state.players[D].life = 18;
  const bobs = ["Mountain", "Mountain", "Mountain", "Diamond City", "Krenko, Mob Boss", "Kiki-Jiki, Mirror Breaker"];
  const carols = ["Plains", "Plains", "Emeria, the Sky Ruin", "Witch's Clinic", "Giada, Font of Hope", "Elspeth, Knight-Errant"];
  const daves = ["Necroblossom Snarl", "Overgrown Tomb", "Forest", "Command Tower", "Swamp", "Eclipsed Realms"];
  for (const name of [...bobs, "Goblin Token"]) out(name, B);
  for (const name of [...carols, "Soldier Token"]) out(name, C);
  for (const name of [...daves, "Skullclamp", "Lightning Greaves", "Staff of Domination", "Lathril, Blade of the Elves"]) {
    out(name, D);
  }
  return game;
}

/** The spells `bot` casts for alice before her first main phase ends, each by
 * name, the opponents passing. */
function precombatCasts(game: Game, bot: PlayerController): string[] {
  const casts: string[] = [];
  const turn = game.state.turn.number;
  const here = (s: Game["state"]): boolean =>
    !s.result.over && s.turn.number === turn && s.turn.step === "precombat-main";
  for (let i = 0; i < 200 && here(game.state); i += 1) {
    const asking = game.state.awaiting;
    if (asking !== null && asking.player !== A) {
      game.advanceUntil((s) => s.awaiting === null || s.awaiting.player === A || !here(s));
      continue;
    }
    if (asking === null && game.state.priority.holder !== A) {
      game.advanceUntil((s) => s.awaiting !== null || s.priority.holder === A || !here(s));
      continue;
    }
    const action = bot.act(viewOf(game, A));
    if (action.type === "cast-spell") casts.push(cardOf(game, action.card));
    game.dispatch(action);
  }
  return casts;
}

/**
 * A game still in its opening hands, Alice (on the play) asked to keep or
 * mulligan `hand` — her seven, replaced by these cards — after `taken`
 * mulligans; `free` is the Commander rule's free first one
 * (`GameRules.freeFirstMulligan`). The answer wanted is `keep`.
 *
 * A mulligan isn't searched (`decisions/mulligan.ts`: no rollout means
 * anything before the game starts), so what's judged is the opening-hand
 * policy every bot shares (`bot/mulligan.ts`), asked through the real
 * decision as a game asks it. Its numbers are pinned shape by shape in
 * `mulligan-policy.test.ts`; these are the hands a player would agree on.
 */
function openingHand(
  registry: CardRegistry,
  hand: readonly string[],
  keep: boolean,
  opts: { readonly taken?: number; readonly free?: boolean; readonly commander?: string } = {},
): ScenarioPosition | ScenarioResult {
  const taken = opts.taken ?? 0;
  const game = Game.create({
    seed: 3,
    registry,
    decks: [
      opts.commander === undefined ? forestDeck(A) : { ...forestDeck(A), commanders: [opts.commander] },
      forestDeck(B),
    ],
    mulligans: true,
    startingPlayer: A,
    rules: { freeFirstMulligan: opts.free === true },
  });
  for (let i = 0; i < taken; i += 1) game.dispatch({ type: "mulligan", player: A, keep: false });
  game.state.zones.perPlayer[A].hand = [];
  for (const name of hand) game.debugSpawn(name, A, "hand");
  const awaiting = game.state.awaiting;
  const mine = awaiting?.kind === "mulligan" ? awaiting.hands[A] : undefined;
  if (mine === undefined || mine.step !== "decide" || mine.taken !== taken) {
    return { passed: false, detail: `alice was never asked about her opening hand after ${taken} mulligan(s)` };
  }
  return {
    game,
    player: A,
    judge: (action) => ({
      passed: action.type === "mulligan" && action.keep === keep,
      detail: action.type === "mulligan" ? (action.keep ? "kept" : "took a mulligan") : describeAction(action),
    }),
  };
}

function asked(
  spec: Omit<BotScenario, "run" | "position"> & Required<Pick<BotScenario, "position">>,
): BotScenario {
  return {
    ...spec,
    run(weights, registry, makeBot) {
      const position = spec.position(registry);
      if (!("game" in position)) return position;
      const action = makeBot(position.player, registry, weights).act(
        viewOf(position.game, position.player),
      );
      return position.judge(action);
    },
  };
}

const SCENARIOS: readonly BotScenario[] = [
  asked({
    name: "plays a land",
    rule: "A land drop costs a card and must still be worth making, or the bot never develops.",
    position(registry) {
      // The founding regression: under the naive feature set a land drop is one
      // fewer card in hand and nothing else, so it scores negative and the bot
      // passes every turn for the whole game. Measured, before any of this
      // existed: 0 wins, 20 losses, 215 consecutive passes, dead on an empty
      // board at turn 20 holding seven cards.
      const game = mainPhase((g) => {
        g.debugSpawn("Forest", A, "hand");
      }, registry);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land",
          detail: `played ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays a land past the land cap",
    rule: "Lands beyond `landCap` are worth less, never negative — a flooded board still develops.",
    position(registry) {
      // The trap a *fitted* vector walks into. Sitting on twelve lands is
      // strongly associated with losing, because it's usually a game that went
      // long for someone who was behind — so an unconstrained regression reads
      // `extraLands` as negative and the bot stops making land drops in exactly
      // the long games that need them. That's the same catatonic failure the
      // whole feature set was built to avoid, arriving by a new route, and the
      // "plays a land" scenario above can't see it because there the bot is
      // nowhere near the cap.
      const game = mainPhase((g) => {
        for (let i = 0; i < 12; i += 1) g.debugSpawn("Forest", A, "battlefield");
        g.debugSpawn("Forest", A, "hand");
      }, registry);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land",
          detail: `on 12 lands, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "removal takes the biggest threat",
    rule: "Given one removal spell and two targets, the bigger creature is the one that dies.",
    position(registry) {
      let big: ObjectId | null = null;
      let small: ObjectId | null = null;
      const game = mainPhase((g) => {
        for (let i = 0; i < 3; i += 1) g.debugSpawn("Swamp", A, "battlefield");
        // Removal is the *only* thing in hand. Left with a land as well, the
        // bot plays the land first — correct sequencing rather than a refusal
        // to cast, and indistinguishable from one if the test only looks at a
        // single action. Same trap as the commander scenario below.
        g.state.zones.perPlayer[A].hand = [];
        // Ruinous Path, a sorcery (Murder until 2026-12-19): an instant's removal
        // now waits for its moment (`waitsForItsMoment`), and this asks which
        // creature dies, not when.
        g.debugSpawn("Ruinous Path", A, "hand");
        small = g.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
        big = g.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false });
      }, registry);
      return {
        game,
        player: A,
        judge(action) {
          if (action.type !== "cast-spell") {
            return { passed: false, detail: `did not cast removal: ${describeAction(action)}` };
          }
          const hit = firstTarget(action);
          return {
            passed: hit === big,
            detail: hit === small ? "killed the 2/2 and left the 6/4" : `targeted ${String(hit)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "does not tap mana for nothing",
    rule: "With nothing to cast, floating mana gains nothing and strands the source.",
    position(registry) {
      // v1 learned this the hard way and `candidates.ts` filters mana abilities
      // out of the search for it: casting auto-pays, so activating one on its
      // own can only lose you the source — and in a live room it reads as a
      // land flipping sideways for no reason between a spell being cast and
      // that spell resolving.
      const game = mainPhase((g) => {
        for (let i = 0; i < 4; i += 1) g.debugSpawn("Forest", A, "battlefield");
        g.debugSpawn("Sol Ring", A, "battlefield");
        // An empty hand, so passing is genuinely the only thing left to do.
        // With a land still in hand the bot plays it and the assertion passes
        // without ever testing what it claims to.
        g.state.zones.perPlayer[A].hand = [];
      }, registry);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "activate-ability",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "recasts a taxed commander",
    rule: "Commander tax makes the next cast dearer; it doesn't make casting wrong.",
    position(registry) {
      // The other trap a fitted vector walks into. A commander that has been
      // cast four times is a commander that has *died* four times, so a high
      // tax is strongly associated with losing — and `commanderTax` is a
      // subtracted term, so the regression drives it up until the bot would
      // rather leave its commander in the command zone forever.
      const game = Game.create({
        seed: 3,
        registry,
        decks: [
          {
            player: A,
            cards: Array<string>(40).fill("Forest"),
            commanders: ["Azusa, Lost but Seeking"],
          },
          forestDeck(B),
        ],
      });
      game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
      // {2}{G} plus {4} of tax, with a land to spare.
      for (let i = 0; i < 8; i += 1) game.debugSpawn("Forest", A, "battlefield");
      game.state.players[A].commanderCastCounts = { "Azusa, Lost but Seeking": 2 } as never;
      // Empty the hand, or the scenario has a false positive: with a land
      // still holdable this turn, playing it *first* and casting the commander
      // after is correct sequencing rather than a refusal to cast, and a
      // land-hungry vector picks it for the right reason. Asserting on a
      // single action can't tell those apart, so the alternative is removed.
      game.state.zones.perPlayer[A].hand = [];
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell",
          detail: `at {4} of tax with 8 lands, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "feeds the stolen Craw Wurm to Viscera Seer, not the Seer",
    rule: "A creature borrowed until end of turn is the cheapest sacrifice there is: it goes home anyway.",
    position(registry) {
      // Found planning Act of Treason's turn (2026-10-18): a sacrifice cost
      // was paid with the least valuable permanent (`cheapestPermanents`), a
      // 1/1 Seer over a 6/4 Wurm, so "sacrifice the stolen Wurm" was never
      // a move at all.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 3);
      onBoard(game, "Viscera Seer", A);
      const wurm = onBoard(game, "Craw Wurm", B);
      const treason = game.debugSpawn("Act of Treason", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: treason, targets: [{ kind: "object", object: wurm }] });
      game.advanceUntil(
        (s) => s.zones.shared.stack.length === 0 && s.priority.holder === A && s.turn.step === "precombat-main",
      );
      const notThere = toSecondMain(game);
      if (notThere !== null) return notThere;
      if (game.state.objects[wurm]?.controller !== A) return { passed: false, detail: "the Wurm wasn't stolen" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.sacrifice === wurm,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "pays Viscera Seer with the Bears, not Blood Artist, and drains an opponent out",
    rule: "A sacrifice cost is paid with what does nothing else: never the payoff that watches the sacrifice, or the outlet itself, while a plain creature is there.",
    run(weights, registry, makeBot) {
      // The bot audit's Q3 (2026-11-10): fodder was ranked by stats alone
      // (`cheapestPermanents`: Blood Artist 2, the Seer 3, Grizzly Bears 6),
      // and one candidate an ability was offered, so v2 sacrificed Blood
      // Artist, then the Seer to itself, and nobody died. Two Bears into the
      // Seer with the Artist watching is 2 life from an opponent at 2.
      const game = fourPlayerMain(registry);
      onBoard(game, "Viscera Seer", A);
      onBoard(game, "Blood Artist", A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Grizzly Bears", A);
      for (const player of [B, C, D]) {
        game.state.players[player].life = 2;
        onBoard(game, "Craw Wurm", player);
        onBoard(game, "Craw Wurm", player);
      }
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const dead = [B, C, D].some((player) => game.state.players[player].hasLost || game.state.players[player].life <= 0);
      return { passed: dead, detail: dead ? "an opponent is dead" : `nobody died: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  asked({
    name: "leaves a Flickerwisped commander in exile for its return",
    rule: "A commander blinked with a delayed return comes back at the end step for free; the command zone makes it a new object the return can't find (rule 400.7).",
    position(registry) {
      // The user asked (2026-10-18) how bots handle a blinked commander. An
      // immediate blink (Cloudshift) never asks: it's back before
      // state-based actions. Bob's Flickerwisp does ask (rule 903.9a), and
      // v1's answer — which v2 keeps, never searching this decision — sent
      // Sheoldred to the command zone, to be recast for {4} of tax.
      const game = table(registry, [A, B], B);
      const sheoldred = onBoard(game, "Sheoldred, the Apocalypse", A);
      game.state.objects[sheoldred].isCommander = true;
      lands(game, "Plains", B, 3);
      game.dispatch({ type: "cast-spell", player: B, card: game.debugSpawn("Flickerwisp", B, "hand"), targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" && s.awaiting.player === B);
      game.dispatch({ type: "choose-targets", player: B, targets: [{ kind: "object", object: sheoldred }] });
      game.advanceUntil((s) => s.awaiting?.kind === "commander-replacement" && s.awaiting.player === A);
      if (game.state.awaiting?.kind !== "commander-replacement") {
        return { passed: false, detail: "the 903.9a choice was never asked" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "commander-replacement" && !action.toCommandZone,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "takes lethal on board",
    rule: "A swing that wins the game outranks every positional term.",
    run(weights, registry, makeBot) {
      const game = mainPhase((g) => {
        for (let i = 0; i < 3; i += 1) {
          g.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false });
        }
        g.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
        g.state.players[B].life = 12;
      }, registry);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      // Three 6/4s into one blocker: 12 damage gets through however Bob blocks,
      // which is exactly lethal.
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 3,
        detail: `attacked with ${attackers.length} of 3`,
      };
    },
  },
  {
    name: "swings walls for lethal under Felothar",
    rule: "Under Felothar, combat damage is toughness: three 0-power walls are 13 damage.",
    run(weights, registry, makeBot) {
      // Felothar the Steadfast's creatures assign combat damage equal to their
      // toughness and attack despite defender, so a board of 0-power walls is
      // a real attack — read as power, it's nothing at all.
      const game = mainPhase((g) => {
        g.debugSpawn("Felothar the Steadfast", A, "battlefield", { summoningSick: false });
        for (let i = 0; i < 2; i += 1) {
          g.debugSpawn("Wall of Omens", A, "battlefield", { summoningSick: false });
        }
        g.state.players[B].life = 13;
      }, registry);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 3,
        detail: `attacked with ${attackers.length} of 3`,
      };
    },
  },
  {
    name: "splits its attack to kill two opponents",
    rule: "Lethal for two is spent so both die: 3+2 and 3+2, not 3+3 and a short 2+2.",
    run(weights, registry, makeBot) {
      // The kill planner took the biggest attackers until one opponent was
      // dead, leaving too little for the other — the user saw a bot send
      // everything at one opponent with the damage to kill both.
      const game = table(registry, [A, B, C], A);
      for (const name of ["Hill Giant", "Hill Giant", "Grizzly Bears", "Grizzly Bears"]) {
        onBoard(game, name, A);
      }
      game.state.players[B].life = 5;
      game.state.players[C].life = 5;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const at = (p: PlayerId): number =>
        attackers
          .filter((d) => d.defender === p)
          .reduce((sum, d) => sum + (game.state.objects[d.attacker]?.cardName === "Hill Giant" ? 3 : 2), 0);
      return {
        passed: at(B) >= 5 && at(C) >= 5,
        detail: `${at(B)} at bob, ${at(C)} at carol`,
      };
    },
  },
  {
    name: "keeps Eruth home on an empty library, the kill made without her",
    rule: "Drawing from an empty library loses the game (rule 104.3c): what replaces the draw is not an attacker.",
    run(weights, registry, makeBot) {
      // An EDHREC Bracket 1 average deck, 2026-12-19: Flubs, the Fool on an
      // empty library behind Eruth, Tormented Prophet, two opponents dead
      // and lethal on the third a turn off. Eruth joined the Plants that
      // killed the second as the kill's margin, was blocked by a 5/5, and
      // the seat lost to its next draw step.
      const game = table(registry, [A, B, C], A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Hill Giant", A);
      const eruth = onBoard(game, "Eruth, Tormented Prophet", A);
      onBoard(game, "Grizzly Bears", B);
      onBoard(game, "Craw Wurm", C);
      game.state.players[B].life = 5;
      game.state.zones.perPlayer[A].library = [];
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const giants = attackers.filter((d) => d.defender === B && game.state.objects[d.attacker]?.cardName === "Hill Giant").length;
      const sent = attackers.some((d) => d.attacker === eruth);
      return {
        passed: giants === 3 && !sent,
        detail: `${giants} Hill Giants at bob, Eruth ${sent ? "attacking" : "home"}`,
      };
    },
  },
  {
    name: "attacks wide when one attacker at a time is blocked and ten are not",
    rule: "Four blockers stop four attackers: a swarm of ten is an attack, where any one of them alone is a creature lost.",
    run(weights, registry, makeBot) {
      // Watched in a bot game (2026-11-14), a two-player endgame: Token
      // Triumph's bot, with seven 3/3 lifelink Soldiers, its 4/4 commander
      // and two more creatures against four untapped blockers and an
      // opponent on 30, attacked with the commander alone, turn after turn.
      // The attack was built one attacker at a time, and one 3/3 sent at
      // those blockers is blocked and killed; only Emmara, who makes tokens
      // as she taps, was worth sending. Rebuilt, that attack ends the turn at
      // 63.5 and everything attacking at 98.2, the opponent on 7.
      const game = table(registry, [A, B], A);
      game.state.turn.number = 32;
      game.state.players[A].life = 46;
      game.state.players[B].life = 30;
      const emmara = onBoard(game, "Emmara, Soul of the Accord", A);
      game.state.objects[emmara].isCommander = true;
      onBoard(game, "Anointed Procession", A);
      onBoard(game, "Dictate of Heliod", A);
      for (let i = 0; i < 7; i += 1) onBoard(game, "Lifelink Soldier Token", A);
      onBoard(game, "Jaspera Sentinel", A);
      onBoard(game, "Mentor of the Meek", A);
      for (const name of ["Undead Augur", "Diregraf Colossus", "Eternal Skylord", "Lord of the Undead"]) {
        onBoard(game, name, B);
      }
      for (let i = 0; i < 4; i += 1) onBoard(game, "Hill Giant", B, true);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const sent = attackers.reduce((n, d) => n + (d.count ?? game.state.objects[d.attacker]?.stackCount ?? 1), 0);
      return {
        passed: sent >= 8,
        detail: `attacked with ${sent} of 10`,
      };
    },
  },
  {
    name: "attacks the initiative's holder",
    rule: "Combat damage to the holder takes the initiative (rule 726.2): a room now and every upkeep.",
    run(weights, registry, makeBot) {
      // Two open opponents, Bob the lower on life: the damage alone says
      // Bob, but the same two damage to Carol takes the initiative from her.
      const game = table(registry, [A, B, C], A);
      onBoard(game, "Grizzly Bears", A);
      game.state.initiative = C;
      game.state.players[B].life = game.state.players[C].life - 4;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 1 && attackers[0]!.defender === C,
        detail: `attacked ${attackers.map((d) => d.defender).join(", ") || "no one"}`,
      };
    },
  },
  {
    name: "dead to the last opponent, takes the kill that keeps it alive through the next one",
    rule: "Dead to the table is not dead to each player at it: an attack mustn't leave the bot dead to an opponent it would have lived through.",
    run(weights, registry, makeBot) {
      // From a screened loss (`bot:losses`, 2026-11-15): Sultai Arisen, dead
      // on paper to twelve Zombies two turns on, tapped out for a kill and
      // died next turn to a board its creatures would have held. Carol's six
      // Wurms kill Alice whatever stays home, so "dead anyway" held and the
      // first kill plan was taken: all three Giants at Dave. Bob acts first,
      // and his four Giants kill her only with her blockers tapped. Two
      // Giants kill Dave; the third holds Bob to 9 of her 12.
      const game = table(registry, [A, B, C, D], A);
      game.state.players[A].life = 12;
      game.state.players[D].life = 5;
      for (let i = 0; i < 3; i += 1) onBoard(game, "Hill Giant", A);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Hill Giant", B);
      for (let i = 0; i < 6; i += 1) onBoard(game, "Craw Wurm", C);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const atDave = attackers.filter((d) => d.defender === D).length;
      return {
        passed: attackers.length === 2 && atDave === 2,
        detail: `attacked with ${attackers.length} of 3, ${atDave} at dave`,
      };
    },
  },
  {
    name: "dead only to three boards added up, keeps home the blockers no single one beats",
    rule: "Dead to the table is not dead to each player at it: an attack mustn't let one opponent kill the bot alone who couldn't with its creatures home.",
    run(weights, registry, makeBot) {
      // From a screened loss (`bot:losses`, 2026-11-16, the upgraded
      // precons, seed 11): Sultai Arisen on 26, two creatures home, read as
      // dead by one point to three boards added up (the later ones at their
      // weights, two life in reserve), so it raced with its 6/6. Nobody could
      // kill it alone: the widest board got 24 through two blockers. That
      // board then swung at it, into one blocker, for 27.
      // Here: Dave's ten Giants put 24 through Alice's two blockers and 27
      // through one; Carol's four add 3 at their half weight, which is what
      // makes the sum lethal. Dave's are tapped from his own attack, so a
      // creature sent at him is unblocked and can't trade one of them away.
      const game = table(registry, [A, B, C, D], A);
      game.state.players[A].life = 26;
      onBoard(game, "Craw Wurm", A);
      onBoard(game, "Hill Giant", A);
      onBoard(game, "Grizzly Bears", B);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Hill Giant", C);
      for (let i = 0; i < 10; i += 1) onBoard(game, "Hill Giant", D, true);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 0,
        detail: `attacked with ${attackers.length} of 2${attackers.map((d) => ` (${game.state.objects[d.attacker]?.cardName} at ${String(d.defender)})`).join("")}`,
      };
    },
  },
  {
    name: "on its last points of life, doesn't take the kill that leaves it dead to the last opponent",
    rule: "Dead by the life kept in reserve is not dead: holding back still buys a turn, so the one attack to refuse is the kill that leaves the bot dead outright to the only opponent left.",
    run(weights, registry, makeBot) {
      // From a watched game (the tooling precons, 2026-11-16, Doom Prevails
      // against Goblin Storm, seed 1): on 8 life with one creature goaded,
      // 6.5 coming through whatever it kept home, it read itself as dead
      // anyway (two life in reserve), sent everything to finish the third
      // player, and died to the fourth's 11 power with no blocker. With its
      // free creatures home that swing left it on 2.
      // Here: Carol goaded the Giant, so it attacks Bob whatever else does.
      // Her five creatures (11 power, tapped from her own attack) get 6
      // through the two Wurms (dead by the reserve on 8, alive on 2) and 11
      // through none. The Wurms sent too kill Bob on 8 (15 power into one
      // blocker).
      const game = table(registry, [A, B, C], A);
      game.state.players[A].life = 8;
      game.state.players[B].life = 8;
      game.state.objects[onBoard(game, "Hill Giant", A)].goadedBy = [C];
      const wurms = [onBoard(game, "Craw Wurm", A), onBoard(game, "Craw Wurm", A)];
      onBoard(game, "Craw Wurm", B);
      onBoard(game, "Hill Giant", C, true);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Grizzly Bears", C, true);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const view = viewOf(game, A);
      const forced = view.legalActions().find((o) => o.kind === "declare-attackers")?.mustAttack.length ?? 0;
      // The bot names what it chooses to send; the forced ones go either way.
      const attackers = makeBot(A, registry, weights).declareAttackers(view);
      const free = attackers.filter((d) => wurms.includes(d.attacker)).length;
      return {
        passed: forced === 1 && free === 0,
        detail: `${forced} forced to attack; sent ${free} of its 2 free creatures as well`,
      };
    },
  },
  {
    name: "keeps Rumbling Baloth home to kill the Bloodrock Cyclops that must attack",
    rule: "A creature of theirs that attacks each combat if able walks into what we keep home: a blocker that kills it and lives is worth more than one swing.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11, `scripts/probes/attacks.mjs`): the Baloth swung
      // past the Cyclops every turn, four damage for three. An attack was
      // scored at the end of its own combat, where staying home showed as
      // nothing (`ambush` in `attackersSearched`).
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 4);
      lands(game, "Mountain", B, 3);
      onBoard(game, "Rumbling Baloth", A);
      onBoard(game, "Bloodrock Cyclops", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return { passed: attackers.length === 0, detail: `sent ${attackers.length} attacker(s)` };
    },
  },
  {
    name: "dead on paper and alive in the swing played out, keeps home the blocker that makes it so",
    rule: "The block arithmetic knows only creatures and can write off a board the bot lives through; where the swing back played out says it lives with everything home, an attack that breaks that is not a race worth running.",
    run(weights, registry, makeBot) {
      // From a screened loss (the tooling precons, 2026-11-16): Keen
      // Engineering, dead on paper to Giada's Angels and alive in its own
      // simulation with every creature blocking, sent two of them at a third
      // player and died by 8.
      // Here: three Wurms into one blocker are 12 through, dead on 10. With
      // Doom Blade in hand and the mana for it, one attacker dies as they're
      // declared, the Wurm at home blocks another, and 6 comes through.
      // Bob's are tapped from his own attack, so the Wurm sent at him is six
      // free damage; then the Blade leaves two unblocked, and the game.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 10;
      lands(game, "Swamp", A, 2);
      game.debugSpawn("Doom Blade", A, "hand");
      onBoard(game, "Craw Wurm", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Craw Wurm", B, true);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 0,
        detail: attackers.length === 0 ? "kept the Wurm home" : "sent its one blocker at Bob's three tapped Wurms",
      };
    },
  },
  {
    name: "keeps its blockers home against a board that kills on poison, whatever its life",
    rule: "Ten poison counters lose the game at any life total: toxic and infect attackers are counted as poison in the swing back, not as damage to shrug off.",
    run(weights, registry, makeBot) {
      // From a screened loss (the tooling precons, 2026-11-16): on 199 life
      // a bot read sixteen toxic Mites as 15 damage and died on ten poison.
      // Here: Bob's twelve Crawling Choruses (1/1, toxic 1) are tapped from
      // his own attack, so every Bear sent at him is free damage. On 40 life
      // twelve damage is nothing; twelve counters are the game, and each
      // Bear home is one fewer. Three home leave nine.
      const game = table(registry, [A, B], A);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Grizzly Bears", A);
      for (let i = 0; i < 12; i += 1) onBoard(game, "Crawling Chorus", B, true);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const sent = attackers.reduce((n, d) => n + (d.count ?? 1), 0);
      return {
        passed: sent <= 1,
        detail: `attacked with ${sent} of 4 Bears into twelve toxic 1/1s on 40 life`,
      };
    },
  },
  {
    name: "does not swing into a lethal crackback",
    rule: "Two free damage isn't worth dying to the swing back.",
    run(weights, registry, makeBot) {
      const game = mainPhase((g) => {
        g.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
        // Tapped, so it can't block the bear — but it untaps for Bob's turn.
        // A 4/4 without trample, so a blocking bear stops all of it.
        g.debugSpawn("Rumbling Baloth", B, "battlefield", { summoningSick: false, tapped: true });
        g.state.players[A].life = 5;
      }, registry);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 0,
        detail: `attacked with ${attackers.length} at 5 life into a 4/4`,
      };
    },
  },
  {
    name: "attacks when it is safe to",
    rule: "The crackback check must not make the bot passive — the mirror of the test above.",
    run(weights, registry, makeBot) {
      const game = mainPhase((g) => {
        g.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
        g.debugSpawn("Rumbling Baloth", B, "battlefield", { summoningSick: false, tapped: true });
        g.state.players[A].life = 40;
      }, registry);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 1,
        detail: `attacked with ${attackers.length} at 40 life`,
      };
    },
  },
  {
    name: "does not swing into a later opponent's lethal crackback",
    rule: "A player who could kill us alone mostly will, whoever else is at the table.",
    run(weights, registry, makeBot) {
      // Carol plays after Bob, so `crackbackParanoia` counts her swing at
      // half — short of lethal. But her 4/4 alone kills Alice at 6 (with
      // the margin), and of the full swings that check passed in four-player
      // self-play, 17% died before their next turn (2026-10-05). Kept home,
      // the bear blocks it (`crackbackKillShot`).
      const game = table(registry, [A, B, C], A);
      game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
      game.debugSpawn("Rumbling Baloth", C, "battlefield", { summoningSick: false, tapped: true });
      game.state.players[A].life = 6;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 0,
        detail: `attacked with ${attackers.length} at 6 life into carol's 4/4`,
      };
    },
  },
  {
    name: "keeps its blockers home from walls their commander would turn into damage",
    rule: "A commander its controller can cast again is part of the swing back: what it does to the creatures already out counts before it is there.",
    run(weights, registry, makeBot) {
      // A kept live game (BHWWH turns 33-35, 2026-12-19): a Lathliss seat on
      // 8 life killed Felothar the Steadfast ("Each creature you control
      // assigns combat damage equal to its toughness rather than its power.
      // Creatures you control can attack as though they didn't have
      // defender.") and read the four creatures left behind as no threat:
      // none had power. Its controller, on ten mana, cast Felothar again two
      // turns later, and three of them dealt 13.
      // The swing back read the battlefield, where a wall deals nothing
      // (`comingStatics`). The board here is the plain form of it: bob's
      // walls and Ram are 4 + 4 + 5 once Felothar is back. With both Giants
      // home, 4 gets through; with one, 8.
      const attackedWith = (bobsLands: number): number => {
        const game = Game.create({
          seed: 3,
          registry,
          decks: [forestDeck(A), { ...forestDeck(B), commanders: ["Felothar the Steadfast"] }, forestDeck(C), forestDeck(D)],
        });
        game.advanceUntil(
          (s) => s.turnOrder[s.turn.activePlayerIndex] === A && s.priority.holder === A && s.turn.step === "precombat-main",
        );
        midGame(game);
        for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
        lands(game, "Forest", B, bobsLands);
        for (const name of ["Wall of Omens", "Crashing Drawbridge", "Nyx-Fleece Ram"]) onBoard(game, name, B);
        for (let i = 0; i < 2; i += 1) onBoard(game, "Hill Giant", A);
        game.state.players[A].life = 8;
        game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === A) || s.result.over);
        if (game.state.awaiting?.kind !== "attackers") return -1;
        return makeBot(A, registry, weights).declareAttackers(viewOf(game, A)).length;
      };
      // Six lands cast Felothar; two, with the turn's land, don't, and the
      // free damage at the two players with no creatures is worth having.
      const [inReach, outOfReach] = [attackedWith(6), attackedWith(2)];
      return {
        passed: inReach === 0 && outOfReach === 2,
        detail: `attacked with ${inReach} of two at 8 life with Felothar in reach, and with ${outOfReach} with it out of reach`,
      };
    },
  },
  {
    name: "keeps a menace commander out of a board with two blockers that kill it",
    rule: "Menace needs two blockers, not none: a 2/3 into an untapped 7/7 and 5/5 is a dead commander, so it attacks elsewhere or stays home.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-11-14, room K6DYC, round 5, no
      // capture): Meren's bot swung its commander, Lathril, Blade of the
      // Elves (2/3 menace), at Jodah's untapped Old Gnawbone, Two-Headed
      // Hellkite, Scion of the Ur-Dragon, Wood Elves and Walking Bulwark.
      // Gnawbone and the Hellkite blocked and Lathril died "for no reason".
      // v2's attack search predicts every defender with v1's blocks
      // (`simulateCombat`), and v1 never double-blocked a menace attacker that
      // one of its creatures kills alone: Gnawbone took it as a favorable
      // single block, the gang-block step skipped any attacker a lone blocker
      // already kills, and the menace filter then dropped the lone block. So
      // the search saw Lathril unblocked: 2 damage and two Elf tokens. v1's
      // blocks pair a menace attacker up now; before, this read "attacked
      // carol".
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 17;
      game.state.players[A].life = 39;
      game.state.players[B].life = 19;
      game.state.players[C].life = 33;
      game.state.players[D].life = 35;
      const lathril = onBoard(game, "Lathril, Blade of the Elves", A);
      game.state.objects[lathril].isCommander = true;
      game.state.players[A].commanderIdentity = ["B", "G"];
      lands(game, "Forest", A, 2);
      lands(game, "Swamp", A, 2);
      // Atraxa: two small blockers that can't kill a 2/3 together.
      onBoard(game, "Orcish Bowmasters", B);
      onBoard(game, "Rona, Herald of Invasion", B);
      // Jodah: the board Lathril went into, The Ur-Dragon tapped from its attack.
      for (const name of ["Old Gnawbone", "Two-Headed Hellkite", "Scion of the Ur-Dragon", "Wood Elves", "Walking Bulwark"]) {
        onBoard(game, name, C);
      }
      onBoard(game, "The Ur-Dragon", C, true);
      // The human: Felothar's walls, Axebane Guardian tapped.
      onBoard(game, "Felothar the Steadfast", D);
      onBoard(game, "Axebane Guardian", D, true);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      if (game.state.awaiting?.kind !== "attackers") {
        return { passed: false, detail: "alice was never asked to attack" };
      }
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: !attackers.some((d) => d.attacker === lathril && d.defender === C),
        detail: `attacked ${attackers.map((d) => String(d.defender)).join(", ") || "no one"}`,
      };
    },
  },
  {
    name: "chump-blocks only against lethal",
    rule: "Throwing a creature under an attacker is right facing death and wrong otherwise.",
    run(weights, registry, makeBot) {
      const blockers = (life: number): number => {
        const game = Game.create({
          seed: 3,
          registry,
          // v1 in the other seat swings with everything, which is what we need
          // to be facing.
          controllers: { [B]: evalBotFactory(B, registry, DEFAULT_WEIGHTS) },
          decks: [forestDeck(A), forestDeck(B)],
        });
        game.advanceUntil((s) => s.priority.holder !== null);
        game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
        // A trampler: a chump block saves only 2 of its 6, so at 40 life
        // the bear is worth more than the life.
        game.debugSpawn("Colossal Dreadmaw", B, "battlefield", { summoningSick: false });
        game.state.players[A].life = life;
        game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === A);
        return makeBot(A, registry, weights).declareBlockers(viewOf(game, A)).length;
      };
      const healthy = blockers(40);
      const dying = blockers(5);
      return {
        passed: healthy === 0 && dying === 1,
        detail: `blocked ${healthy} at 40 life, ${dying} at 5`,
      };
    },
  },
  asked({
    name: "does not pacify its own creature",
    rule: "An Aura that stops a creature attacking is worth nothing on your own creature.",
    position(registry) {
      // The Aura report behind `docs/plans/bot-effect-knowledge.md`: with no
      // opponent's creature to enchant, Pacifism's only legal target is our
      // own Craw Wurm, and an evaluation that counts a pacified creature's
      // power in full scores enchanting it as a gain — a permanent for a card
      // (`otherPermanents` + `permanentManaValue` against `hand`), and nothing
      // lost. It is a loss: the Wurm never attacks again.
      //
      // The Wurm is tapped — it has attacked — because an untapped one before
      // combat doesn't test the evaluation: the rollout plays the combat and
      // sees the attack lost. Tapped, or after combat, nothing but the
      // evaluation can see it, and at `idlePower: 0` v2 cast it.
      let wurm: ObjectId | null = null;
      const game = mainPhase((g) => {
        g.state.zones.perPlayer[A].hand = [];
        for (let i = 0; i < 2; i += 1) g.debugSpawn("Plains", A, "battlefield");
        wurm = g.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false, tapped: true });
        g.debugSpawn("Pacifism", A, "hand");
      }, registry);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "cast-spell" || firstTarget(action) !== wurm,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "puts a mana Aura on a 1/1, not on its 10/10",
    rule: "A creature that taps for mana can't attack or block that turn: give the mana ability to the smallest creature, not to the biggest.",
    position(registry) {
      // Reported from a live game (2026-11-29, room CHH2A, seed 813089473,
      // no capture): turn 34, Dromoka's bot cast Karametra's Favor on its
      // 10/10 Eldrazi token with two 1/1 lifelink Soldier tokens, Mentor of
      // the Meek and Avacyn's Pilgrim beside it, then tapped the Eldrazi for
      // mana that turn: it never attacked, and was tapped when four attackers
      // came at Dromoka the next turn. The search scored every target alike
      // (its rollouts attack with the Eldrazi on each line), so the order
      // decided, and a helpful slot ranked our biggest creature first. Fixed:
      // an Aura that gives only a {T} ability ranks least worth first
      // (`tapGrantValue`, `target-polarity.ts`); the next scenario keeps a
      // summoning-sick creature, which can't tap until our next turn, last.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 3);
      lands(game, "Plains", A, 3);
      const eldrazi = onBoard(game, "Eldrazi Token", A);
      game.state.objects[eldrazi].isToken = true;
      for (let i = 0; i < 2; i += 1) game.state.objects[onBoard(game, "Lifelink Soldier Token", A)].isToken = true;
      onBoard(game, "Mentor of the Meek", A);
      game.debugSpawn("Karametra's Favor", A, "hand");
      for (const player of [B, C, D]) {
        lands(game, "Mountain", player, 5);
        onBoard(game, "Grizzly Bears", player);
      }
      holding(game, [B, C, D], 3);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && firstTarget(action) === eldrazi),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "puts a mana Aura on a creature that can tap now, not on a new 1/1",
    rule: "A creature can't use a {T} ability until it has been under its controller's control since their turn began (rule 302.6): the mana is there this turn only on one that has.",
    position(registry) {
      // The other half of the scenario above: the smallest creature is a 1/1
      // that came in this turn, beside a 2/2 that has been here. Ranked by
      // size alone, the Favor goes on the 1/1, and its mana waits a turn.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 3);
      const bears = onBoard(game, "Grizzly Bears", A);
      const fresh = onBoard(game, "Lifelink Soldier Token", A);
      game.state.objects[fresh].isToken = true;
      game.state.objects[fresh].summoningSick = true;
      game.debugSpawn("Karametra's Favor", A, "hand");
      for (const player of [B, C, D]) lands(game, "Mountain", player, 5);
      holding(game, [B, C, D], 3);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && firstTarget(action) === bears,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...[true, false].map((pinger) =>
    asked({
      name: pinger
        ? "holds Aetherflux Reservoir's 50 life with Y'shtola's ping across the table"
        : "pays Aetherflux Reservoir's 50 life for a kill when no one can ping it in answer",
      rule: pinger
        ? "Life paid for an ability is gone before the ability resolves: left within an opponent's ping, they answer with a spell and the game ends there."
        : "With no ping to answer it, 50 life for an elimination the Conqueror gives back is a good trade.",
      position(registry) {
        // A watched Bracket 4 game (bot:losses seed 4, Pantlaza, Y'shtola,
        // Liesa, Etali; 2026-11-29): Liesa at 52 paid Aetherflux Reservoir's
        // 50 to deal 50 to Pantlaza on 17, which Bloodthirsty Conqueror
        // ("whenever an opponent loses life, you gain that much") would give
        // back. With the gain still on the stack Liesa was on 2, and
        // Y'shtola, Night's Blessed's controller cast Teferi's Protection:
        // 2 damage to each opponent, and Liesa was out. The rollouts deal the
        // opponents other cards, so no search saw the answer; the line was a
        // turn plan's, replayed unscored. Fixed: `paysLifeIntoPing` makes
        // such a payment unsafe, in the search and in a plan's replay. The
        // twin without Y'shtola keeps the trade where nothing can answer it.
        const game = table(registry, [A, B, C, D], A);
        game.state.players[A].life = 52;
        lands(game, "Plains", A, 7);
        onBoard(game, "Bloodthirsty Conqueror", A);
        onBoard(game, "Aetherflux Reservoir", A);
        game.state.players[C].life = 17;
        onBoard(game, "Ghalta, Primal Hunger", C);
        if (pinger) onBoard(game, "Y'shtola, Night's Blessed", B);
        for (const player of [B, C, D]) lands(game, "Island", player, 5);
        holding(game, [B, C, D], 3);
        const reservoir = game.state.zones.shared.battlefield.find(
          (id) => game.state.objects[id]?.cardName === "Aetherflux Reservoir",
        );
        return {
          game,
          player: A,
          judge: (action) => {
            // Or the mark its loop begins with: with the Conqueror giving back
            // each 50, the combo line goes round until the table is out.
            const fired = (action.type === "activate-ability" && action.source === reservoir) || action.type === "mark-loop";
            return { passed: pinger ? !fired : fired, detail: `chose ${describeAction(action)}` };
          },
        };
      },
    }),
  ),
  asked({
    name: "pays life for cards while it can spare it",
    rule: "At 40 life, two life is worth less than a card.",
    position(registry) {
      // Read the Bones is two cards for itself and two life — one card up.
      // With every point of life worth half a card whatever the total, that
      // scored exactly zero — and ties go to passing, so v2 held it (and Sign
      // in Blood) forever: it was the card v2 most often ended a turn holding,
      // after Clan Defiance and Vandalblast, in 24 four-player games.
      // `lifeDanger` is what lets a point of life be cheap at 40 and dear at
      // 5; the twin scenario below is the other half.
      const game = mainPhase((g) => {
        g.state.zones.perPlayer[A].hand = [];
        for (let i = 0; i < 3; i += 1) g.debugSpawn("Swamp", A, "battlefield");
        g.debugSpawn("Read the Bones", A, "hand");
        g.state.players[A].life = 40;
      }, registry);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps its life when it is running out",
    rule: "At 5 life, two life is worth more than a card.",
    position(registry) {
      const game = mainPhase((g) => {
        g.state.zones.perPlayer[A].hand = [];
        for (let i = 0; i < 3; i += 1) g.debugSpawn("Swamp", A, "battlefield");
        g.debugSpawn("Read the Bones", A, "hand");
        g.state.players[A].life = 5;
      }, registry);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "cast-spell",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "removal finds the threat on a wide four-player board",
    rule: "The creature worth killing is found however many older ones are listed before it.",
    position(registry) {
      // `legalTargets` lists the battlefield oldest-first and a searching bot
      // simulates a capped number of targets, so on a real four-player board
      // the newest threat used to be past the cap — the bot never saw it. Eight
      // small creatures, two of them our own, all older than carol's 6/4.
      const game = fourPlayerMain(registry);
      for (let i = 0; i < 3; i += 1) game.debugSpawn("Swamp", A, "battlefield");
      for (const player of [A, B, C, D]) {
        for (const name of ["Grizzly Bears", "Llanowar Elves"]) {
          game.debugSpawn(name, player, "battlefield", { summoningSick: false });
        }
      }
      const wurm = game.debugSpawn("Craw Wurm", C, "battlefield", { summoningSick: false });
      game.debugSpawn("Ruinous Path", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === wurm,
            detail:
              action.type !== "cast-spell"
                ? `did not cast removal: ${describeAction(action)}`
                : `killed ${cardOf(game, hit)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "aims Drakuseth's trigger at the opponents",
    rule: "Damage from our own attack trigger goes at the table, never at our side.",
    position(registry) {
      // Measured in four-player games before targets were ranked: players are
      // listed first, in turn order, so the first target combinations all put
      // the 4 damage on alice herself, the rest of the table lay past the
      // cap, and the bot chose the least bad of those.
      const game = fourPlayerMain(registry);
      for (const player of [A, B, C, D]) {
        for (let i = 0; i < 3; i += 1) game.debugSpawn("Forest", player, "battlefield");
        game.debugSpawn("Grizzly Bears", player, "battlefield", { summoningSick: false });
      }
      game.debugSpawn("Llanowar Elves", A, "battlefield", { summoningSick: false });
      game.debugSpawn("Craw Wurm", C, "battlefield", { summoningSick: false });
      const drakuseth = game.debugSpawn("Drakuseth, Maw of Flames", A, "battlefield", {
        summoningSick: false,
      });
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      game.dispatch({
        type: "declare-attackers",
        player: A,
        attackers: [{ attacker: drakuseth, defender: B }],
      });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-targets") {
        return { passed: false, detail: "the attack trigger never asked for targets" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const targets = action.type === "choose-targets" ? action.targets : [];
          const ours = targets.filter((t) => t !== null && sideOf(game, t) === A);
          return {
            passed: action.type === "choose-targets" && targets.length > 0 && ours.length === 0,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  {
    name: "aims Screaming Nemesis's damage at the life-gain player, not at a 2/2",
    rule: "A player Screaming Nemesis damages can't gain life for the rest of the game: against a life-gain deck that is worth more than a small creature.",
    run(weights, registry) {
      // Reported from live games (2026-11-28, a friend of the user's, no
      // capture): the bot's Screaming Nemesis "tends to point the damage at
      // creatures first". Its trigger is aimed as a burn spell is
      // (`rankTargets`, `targetValue`): what the damage kills, by its stats,
      // ahead of a healthy opponent's face (3 points), and nothing priced the
      // rider. Here bob plays Oloro, Ageless Ascetic (2 life every upkeep)
      // and is up to 52; carol has a Grizzly Bears. Nemesis is dealt 3.
      // Fixed: `lifeGainWorth` adds to a player's worth as the target of
      // damage that stops their life gain, in v1's ranking and v2's
      // `aimPremium`; the next scenario keeps it from going at a player who
      // gains no life.
      const game = table(registry, [A, B, C, D], A);
      const nemesis = onBoard(game, "Screaming Nemesis", A);
      const oloro = onBoard(game, "Oloro, Ageless Ascetic", B);
      game.state.objects[oloro].isCommander = true;
      game.state.players[B].life = 52;
      onBoard(game, "Grizzly Bears", C);
      game.debugApplyEffect(C, { kind: "damage", amount: 3, target: 0 }, [{ kind: "object", object: nemesis }]);
      game.advanceUntil((s) => s.awaiting !== null || s.result.over);
      if (game.state.awaiting?.kind !== "choose-targets") {
        return { passed: false, detail: `Screaming Nemesis's trigger never asked for a target (${game.state.awaiting?.kind ?? "nothing"})` };
      }
      const action = new EvalBotController(A, registry, { weights }).act(viewOf(game, A));
      const aimed = action.type === "choose-targets" ? action.targets[0] : null;
      return {
        passed: aimed?.kind === "player" && aimed.player === B,
        detail: aimed?.kind === "object" ? `aimed at ${cardOf(game, aimed.object)}` : `chose ${describeAction(action)}`,
      };
    },
  },
  {
    name: "kills a 2/2 with Screaming Nemesis's damage when no one gains life",
    rule: "Stopping life gain is worth nothing against a player who gains none: the damage still kills what it can.",
    run(weights, registry) {
      // The other half of the scenario above: the same board without bob's
      // Oloro, and his life left as the table deals it (this table starts at
      // 20, so 40 would read as 20 gained). No one gains life, so the rider
      // adds nothing and the 3 kills carol's Bears. (With a big creature of
      // bob's beside them, the search hits bob, the threat: its own reading
      // of the board.)
      const game = table(registry, [A, B, C, D], A);
      const nemesis = onBoard(game, "Screaming Nemesis", A);
      const bears = onBoard(game, "Grizzly Bears", C);
      game.debugApplyEffect(C, { kind: "damage", amount: 3, target: 0 }, [{ kind: "object", object: nemesis }]);
      game.advanceUntil((s) => s.awaiting !== null || s.result.over);
      if (game.state.awaiting?.kind !== "choose-targets") {
        return { passed: false, detail: `Screaming Nemesis's trigger never asked for a target (${game.state.awaiting?.kind ?? "nothing"})` };
      }
      const action = new EvalBotController(A, registry, { weights }).act(viewOf(game, A));
      const aimed = action.type === "choose-targets" ? action.targets[0] : null;
      return {
        passed: aimed?.kind === "object" && aimed.object === bears,
        detail: aimed?.kind === "object" ? `aimed at ${cardOf(game, aimed.object)}` : `chose ${describeAction(action)}`,
      };
    },
  },
  {
    name: "aims Terror of the Peaks' 7 at a player on 4, not at that player's creature",
    rule: "Damage that kills a player takes all their creatures with them: aim it at the player, not at one creature they'd lose anyway.",
    run(weights, registry) {
      // Reported from a live game (2026-10-14, room NBMGP, no capture): round
      // eight, Tasigur on 4 life. The bot cast Ureni of the Unwritten, which
      // put Drakuseth, Maw of Flames in, and Terror of the Peaks' trigger for
      // Drakuseth dealt 7 to Tasigur's Avenger of Zendikar. Terror then
      // attacked Tasigur for the last 5. The user: it "could have just killed
      // the player before to save a blocker" — the 7 at Tasigur ends them
      // there, Avenger and all, and Terror stays home. Played as it went:
      // Ureni enters with Drakuseth on top of the library, Ureni's trigger
      // goes at Dave's Felothar the Steadfast (as it did live, the walls'
      // commander), Ureni's own trigger puts Drakuseth in, and Drakuseth's
      // trigger is the question.
      const game = table(registry, [A, B, C, D], A);
      onBoard(game, "Terror of the Peaks", A);
      game.state.players[B].life = 4;
      game.state.players[C].life = 31;
      game.state.players[D].life = 23;
      onBoard(game, "Avenger of Zendikar", B);
      for (let i = 0; i < 2; i += 1) game.state.objects[onBoard(game, "Plant Token", B)].isToken = true;
      const felothar = onBoard(game, "Felothar the Steadfast", D);
      onBoard(game, "Axebane Guardian", D);
      onBoard(game, "Faeburrow Elder", D);
      game.debugSpawn("Drakuseth, Maw of Flames", A, "library");
      game.debugSpawn("Ureni of the Unwritten", A, "battlefield", { announceEntry: true });
      const bot = new EvalBotController(A, registry, { weights, maxSimulations: 1 });
      let aimedFirst = false;
      for (let i = 0; i < 20; i += 1) {
        game.advanceUntil((s) => s.awaiting !== null || s.result.over);
        const awaiting = game.state.awaiting;
        if (awaiting === null || game.state.result.over) break;
        if (awaiting.kind === "choose-targets" && aimedFirst) break;
        if (awaiting.kind === "choose-targets") {
          game.dispatch({ type: "choose-targets", player: A, targets: [{ kind: "object", object: felothar }] });
          aimedFirst = true;
        } else {
          game.dispatch(bot.act(viewOf(game, A)));
        }
      }
      if (game.state.awaiting?.kind !== "choose-targets" || !aimedFirst) {
        return { passed: false, detail: "Drakuseth's Terror of the Peaks trigger never asked for a target" };
      }
      // One simulation, so v1's aim stands: the answer a search cut short by
      // the live clock keeps, as this one likely was on that board. Searched
      // in full, the rollout attacks bob for lethal whatever the trigger hits,
      // so bob dies in every line and the 7 goes at dave's Faeburrow Elder.
      // `rankTargets` now puts an opponent the damage kills first.
      const action = new EvalBotController(A, registry, { weights, maxSimulations: 1 }).act(viewOf(game, A));
      const aimed = action.type === "choose-targets" ? action.targets[0] : null;
      return {
        passed: aimed?.kind === "player" && aimed.player === B,
        detail: aimed?.kind === "object" ? `aimed at ${cardOf(game, aimed.object)}` : `chose ${describeAction(action)}`,
      };
    },
  },
  asked({
    name: "puts its counter on its own creature on a wide board",
    rule: "A +1/+1 counter belongs on our creature, however many of theirs are listed first.",
    position(registry) {
      // Nine opposing creatures, all older than ours: in the battlefield's
      // order, ours comes tenth. Before the ranking, the bot saw only the
      // first eight choices, all of them opponents' — and passed.
      const game = fourPlayerMain(registry);
      for (const player of [B, C, D]) {
        for (let i = 0; i < 3; i += 1) {
          game.debugSpawn("Grizzly Bears", player, "battlefield", { summoningSick: false });
        }
      }
      game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
      const ajani = game.debugSpawn("Ajani, Caller of the Pride", A, "battlefield");
      return {
        game,
        player: A,
        judge(action) {
          const targets = action.type === "activate-ability" ? (action.targets ?? []) : [];
          return {
            passed:
              action.type === "activate-ability" &&
              action.source === ajani &&
              targets.every((t) => t === null || sideOf(game, t) === A),
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "does not counter its own spell",
    rule: "Absorb's three life is no reason to counter our own card draw.",
    position(registry) {
      // v1 did it, before it aimed: any spell on the stack is a legal target,
      // and ours was the only one. The evaluation prices it right at the
      // shipped weights, but a vector that rates three life above two cards
      // doesn't — at `life: 5`, v2 counters its own Divination.
      const game = mainPhase((g) => {
        g.state.zones.perPlayer[A].hand = [];
        for (let i = 0; i < 9; i += 1) g.debugSpawn(i < 3 ? "Plains" : "Island", A, "battlefield");
      }, registry);
      const divination = game.debugSpawn("Divination", A, "hand");
      game.debugSpawn("Absorb", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: divination, targets: [] });
      // Divination is on the stack and its caster holds priority (rule
      // 117.3c). Absorb has to be castable, or passing proves nothing.
      const offered = game
        .legalActions(A)
        .some((o) => o.kind === "cast-spell" && o.cardName === "Absorb");
      if (!offered) return { passed: false, detail: "Absorb wasn't castable" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "cast-spell",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),

  // --- development ---------------------------------------------------------
  //
  // Each of these is right because a card deployed beats a card held, and each
  // is a counterweight: `bot:fit-scenarios` would otherwise fix a scenario
  // about holding cards (a Counterspell, a bomb it shouldn't discard) by
  // making every card in hand dearer, and stop the bot casting Sol Ring.
  ...(
    [
      ["casts Sol Ring on turn one", "Sol Ring", "Forest", 1],
      ["casts a mana rock", "Arcane Signet", "Forest", 3],
      ["casts a two-drop on turn two", "Grizzly Bears", "Forest", 2],
      ["casts ramp", "Cultivate", "Forest", 3],
      ["casts card draw with nothing better to do", "Divination", "Island", 3],
      ["casts a draw engine", "Phyrexian Arena", "Swamp", 3],
      ["casts a six-drop with six lands", "Craw Wurm", "Forest", 6],
    ] as const
  ).map(([name, card, land, count]) =>
    asked({
      name,
      rule: "A card on the battlefield is worth more than the same card held.",
      position(registry) {
        const game = table(registry, [A, B], A);
        lands(game, land, A, count);
        game.debugSpawn(card, A, "hand");
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: action.type === "cast-spell",
            detail: `with ${card} and ${count} ${land}, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),

  // A permanent that keeps working, beside a creature of the same cost with
  // the mana for one of them: the upgraded decks' games (2026-11-11), where
  // v2 cast every creature in hand first and Smothering Tithe sat there in
  // 10 games of 11. Four players, nobody attacking yet: the engine goes
  // first (`standingEffects`). Each failed before the term.
  ...(
    [
      ["casts a tax engine before a body", "Smothering Tithe", "Plains", "Rumbling Baloth", 4],
      ["casts an attack tax before a body", "Ghostly Prison", "Plains", "Centaur Courser", 3],
      ["casts a token doubler before a body", "Parallel Lives", "Forest", "Rumbling Baloth", 4],
    ] as const
  ).map(([name, card, land, body, count]) =>
    asked({
      name,
      rule: "A permanent that keeps working is worth a creature of its cost, and sooner is better.",
      position(registry) {
        const game = table(registry, [A, B, C, D], A);
        lands(game, land, A, 1);
        lands(game, "Forest", A, count - 1);
        holding(game, [B, C, D], 3);
        game.debugSpawn(card, A, "hand");
        game.debugSpawn(body, A, "hand");
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: action.type === "cast-spell" && game.state.objects[action.card]?.cardName === card,
            detail: `with ${card} and ${body}, and mana for one, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  // Plays whose worth the evaluation had no way to see, each never made on any
  // board of the card census (2026-12-16, `docs/plans/bot-card-census.md`).
  ...(
    [
      ["takes an extra turn", "Time Warp", "Island", 6, "Another turn is a card, the mana again and an attack."],
      ["exiles cards to play them by next turn", "Reckless Impulse", "Mountain", 5, "Cards in exile we may still play are cards."],
      ["exiles cards to play them this turn", "Jeska's Will", "Mountain", 8, "Cards exiled for this turn are worth what the mana left can play."],
      ["casts a draw spell whose rider has nothing to do", "Growth Spiral", "Tropical Island", 5, "A draw spell isn't held for the part of it that isn't there."],
      ["casts a small reanimation spell at the best it can reach", "Unearth", "Swamp", 4, "A spell that reaches only small creatures isn't held for a big one."],
      ["casts a spell of several X for an X its mana makes worth it", "Crackle with Power", "Mountain", 8, "The floor on X is on the mana spent on it, not its number."],
    ] as const
  ).map(([name, card, land, count, rule]) =>
    asked({
      name,
      rule,
      position(registry) {
        const game = table(registry, [A, B, C, D], A);
        lands(game, land, A, count);
        holding(game, [B, C, D], 3);
        onBoard(game, "Grizzly Bears", A);
        onBoard(game, "Craw Wurm", B);
        onBoard(game, "Serra Angel", C);
        game.debugSpawn("Elvish Visionary", A, "graveyard");
        // Her library: something her lands cast, whatever the deal turns up.
        for (let i = 0; i < 12; i += 1) game.debugSpawn(land === "Mountain" ? "Hill Giant" : "Grizzly Bears", A, "library");
        const held = game.debugSpawn(card, A, "hand");
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: action.type === "cast-spell" && action.card === held,
            detail: `with only ${card} in hand and ${count} lands, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  {
    name: "finds the wipe with a tutor when three boards outclass its own",
    rule: "A tutor finds what the board asks for, not the biggest creature in the library.",
    run(weights, registry, makeBot) {
      // `rankFinds` (`find-card.ts`): before it, a search's answers were the
      // dozen dearest cards, each priced as a card in hand, a body by its
      // size, and the Wurm was found whatever the table looked like.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 4);
      lands(game, "Swamp", A, 4);
      game.state.players[A].life = 16;
      for (const opponent of [B, C, D]) for (const name of ["Serra Angel", "Craw Wurm"]) onBoard(game, name, opponent);
      const wrath = game.debugSpawn("Wrath of God", A, "library");
      for (const name of ["Craw Wurm", "Shivan Dragon", "Grizzly Bears", "Divination"]) game.debugSpawn(name, A, "library");
      const tutor = game.debugSpawn("Demonic Tutor", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: tutor, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") return { passed: false, detail: "the search never asked" };
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const found = action.type === "choose-from-zone" ? action.chosen : [];
      return {
        passed: found.length === 1 && found[0] === wrath,
        detail: `found ${found.map((id) => game.state.objects[id]?.cardName).join(", ") || "nothing"}`,
      };
    },
  },
  asked({
    name: "plays the fetch that finds green for the ramp spell in hand, not a Swamp",
    rule: "A fetch is the land it can find: where one of those casts a spell this turn, that is the land to find.",
    position(registry) {
      // An average Jodah deck on turn two (2026-12-16): the look cracked the
      // fetch for the land with the most new colours, a tapped Triome, read
      // it as casting nothing, and played the Swamp.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5;
      onBoard(game, "Plains", A);
      for (const name of ["Ketria Triome", "Breeding Pool", "Watery Grave"]) game.debugSpawn(name, A, "library");
      game.debugSpawn("Swamp", A, "hand");
      const fetch = game.debugSpawn("Misty Rainforest", A, "hand");
      game.debugSpawn("Farseek", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === fetch,
          detail: `with a Plains out and Farseek in hand, chose ${action.type === "play-land" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["mills the table when that is what its deck does", true],
      ["keeps a mill spell for nothing in a deck that does something else", false],
    ] as const
  ).map(([name, milling]) =>
    asked({
      name,
      rule: "An opponent's library is a life total to a deck that empties it, and nothing to any other.",
      position(registry) {
        // `deck-plan.ts` reads the plan off the seat's own list.
        const mill = ["Traumatize", "Fractured Sanity", "Glimpse the Unthinkable", "Hedron Crab", "Archive Trap", "Brain Freeze", "Ruin Crab"];
        const game = Game.create({
          seed: 3,
          registry,
          decks: [
            { player: A, cards: [...(milling ? mill : []), ...Array<string>(50).fill("Island")] },
            ...[B, C, D].map((player) => ({ player, cards: Array<string>(80).fill("Forest") })),
          ],
        });
        game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
        midGame(game);
        for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
        lands(game, "Island", A, 4);
        const spell = game.debugSpawn("Maddening Cacophony", A, "hand");
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "cast-spell" && action.card === spell) === milling,
            detail: `with Maddening Cacophony and four Islands, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  {
    name: "buys a Class its next level with mana it has no other use for",
    rule: "A level is another ability on the permanent, and mana spent on nothing is worth nothing.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 6);
      const held = onBoard(game, "Wizard Class", A);
      game.state.objects[held].classLevel = 2;
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      return {
        passed: action.type === "activate-ability" && action.source === held,
        detail: `with six Islands and a level two Wizard Class, chose ${describeAction(action)}`,
      };
    },
  },
  // The other way round: with an attacker bearing down, the blocker first.
  asked({
    name: "casts the blocker before a tax engine when an attack is coming",
    rule: "A permanent that pays later doesn't come before the creature that saves life now.",
    position(registry) {
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 1);
      lands(game, "Forest", A, 3);
      game.state.players[A].life = 6;
      onBoard(game, "Craw Wurm", B);
      game.debugSpawn("Smothering Tithe", A, "hand");
      game.debugSpawn("Rumbling Baloth", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && game.state.objects[action.card]?.cardName === "Rumbling Baloth",
          detail: `at 6 life facing a Craw Wurm, chose ${describeAction(action)}`,
        }),
      };
    },
  }),

  // --- answers -------------------------------------------------------------
  asked({
    name: "counters a big threat",
    rule: "A Counterspell exists for the six-drop.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      for (const player of [A, B, C, D]) {
        lands(game, player === A ? "Island" : "Forest", player, 6);
      }
      holding(game, [B, C, D], 3);
      game.debugSpawn("Counterspell", A, "hand");
      castAndPassTo(game, B, game.debugSpawn("Craw Wurm", B, "hand"), A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell",
          detail: `with bob's Craw Wurm on the stack, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "saves Counterspell for a threat",
    rule: "A Counterspell is wasted on a mana rock when three opponents have bombs to come.",
    position(registry) {
      // v2 countered bob's Arcane Signet: the Signet is worth `otherPermanents`
      // + `permanentManaValue` to him, more than the card it cost us, while
      // a card in hand was worth `hand` whatever it could answer later.
      // `answers` is that reserve.
      const game = table(registry, [A, B, C, D], B);
      for (const player of [A, B, C, D]) {
        lands(game, player === A ? "Island" : "Forest", player, 4);
      }
      holding(game, [B, C, D], 3);
      game.debugSpawn("Counterspell", A, "hand");
      castAndPassTo(game, B, game.debugSpawn("Arcane Signet", B, "hand"), A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "cast-spell",
          detail: `with bob's Arcane Signet on the stack, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["counters a draw engine", "Rhystic Study", "Island", true],
      ["lets a cantrip through", "Divination", "Island", false],
    ] as const
  ).map(([name, card, land, counter]) =>
    asked({
      name,
      rule: counter
        ? "A draw engine is worth a Counterspell's reserve: it keeps drawing."
        : "Two cards once aren't worth the Counterspell's reserve.",
      position(registry) {
        const game = table(registry, [A, B, C, D], B);
        for (const player of [A, B, C, D]) {
          lands(game, player === A || player === B ? land : "Forest", player, 4);
        }
        holding(game, [B, C, D], 3);
        game.debugSpawn("Counterspell", A, "hand");
        castAndPassTo(game, B, game.debugSpawn(card, B, "hand"), A);
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "cast-spell") === counter,
            detail: `with bob's ${card} on the stack, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  ...(
    [
      ["counters a Grizzly Bears when every hand is empty", 0, true],
      ["lets a Grizzly Bears by while every opponent holds a full grip", 7, false],
    ] as const
  ).map(([name, cards, counter]) =>
    asked({
      name,
      rule: counter
        ? "With nothing left in any opponent's hand, the Counterspell has nothing better to wait for."
        : "With seven cards in every opponent's hand, the Counterspell waits for more than a 2/2.",
      position(registry) {
        // BACKLOG, "Counterspells, beyond answers": the reserve was a
        // constant, so v2 held a Counterspell as firmly into empty hands as
        // into full ones, and countered a Grizzly Bears (4.6) at either. It's
        // scaled by the opponents' average hand now (`answerHandScale`).
        const game = table(registry, [A, B, C, D], B);
        for (const player of [A, B, C, D]) {
          lands(game, player === A ? "Island" : "Forest", player, 4);
        }
        holding(game, [B, C, D], cards);
        game.debugSpawn("Counterspell", A, "hand");
        castAndPassTo(game, B, game.debugSpawn("Grizzly Bears", B, "hand"), A);
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "cast-spell") === counter,
            detail: `with bob's Grizzly Bears on the stack, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  {
    name: "holds Force of Will rather than aim it at a spell that can't be countered",
    rule: "A spell that can't be countered resolves all the same: a counterspell at it is a card thrown away.",
    run(weights, registry) {
      // Reported from a live game (2026-11-24): the strong Y'shtola deck
      // "used a force of will on an uncounterable spell". Kept game TCZDM,
      // turn 28: the Y'shtola bot exiled a blue card to Force of Will a
      // Dragonlord Dromoka ("This spell can't be countered"), the record's
      // `via` "v1's cast": the clock ran out on that board before the search
      // scored anything, and v1's cast went unscored. v1's counterspell rules
      // (`tooLittle`, `COUNTER_FLOOR`) weigh a spell's mana value, who it's
      // aimed at and whether it's a commander, never whether it can be
      // countered. Searched in full, v2 holds it: so this is asked out of time.
      // Now `countersNothing` drops such a cast from v1's choices and v2's
      // candidates, and from the cast v2 falls back on out of time.
      const game = table(registry, [A, B, C, D], B);
      lands(game, "Island", A, 5);
      lands(game, "Forest", B, 3);
      lands(game, "Plains", B, 3);
      for (const player of [C, D]) lands(game, "Forest", player, 4);
      holding(game, [B, C, D], 3);
      game.debugSpawn("Force of Will", A, "hand");
      game.debugSpawn("Brainstorm", A, "hand");
      const dromoka = game.debugSpawn("Dragonlord Dromoka", B, "hand");
      castAndPassTo(game, B, dromoka, A);
      if (game.state.objects[dromoka]?.zone !== "stack") {
        return { passed: false, detail: "Dragonlord Dromoka never reached the stack" };
      }
      const action = outOfTime(registry, weights).act(viewOf(game, A));
      return {
        passed: !(action.type === "cast-spell" && (action.targets ?? []).some((t) => t?.kind === "object" && t.object === dromoka)),
        detail: `with bob's Dragonlord Dromoka on the stack, chose ${describeAction(action)}`,
      };
    },
  },
  // --- answers at an uneven table (the bot audit, Q4) -------------------------
  // Every answers scenario above is a level table, where whoever casts is the
  // strongest opponent by construction. `scoreOutcome` takes the strongest
  // opponent's score at 1 and the average of the others at 0.5, so at four
  // players a permanent of anyone but the leader counts at a quarter; and an
  // engine that is neither card draw nor creature tokens (Smothering Tithe's
  // Treasures) is a blank permanent to the features at any seat. These say
  // what right looks like before the evaluation moves (bot-audit-fixes.md,
  // step 5): the training ones are what it gets wrong today, the gate ones
  // what the fix must not break. A trailing player's vanilla six-drop with
  // another player ahead is left out on purpose: holding the only counter
  // there is defensible either way.
  ...(
    [
      // name, the spell, its caster, the caster's lands, carol ahead, counter it, training
      ["counters the leader's big threat", "Craw Wurm", C, "Forest", true, true, false],
      ["saves Counterspell from a trailing player's mana rock", "Arcane Signet", B, "Forest", true, false, false],
      ["counters a draw engine from a player who isn't ahead", "Rhystic Study", B, "Island", true, true, false],
      ["counters a tax engine", "Smothering Tithe", B, "Plains", false, true, false],
      ["counters a tax engine from a player who isn't ahead", "Smothering Tithe", B, "Plains", true, true, false],
    ] as const
  ).map(([name, card, caster, land, carolAhead, counter, training]) =>
    asked({
      name,
      ...(training ? { kind: "training" as const } : {}),
      rule: counter
        ? "A counterspell answers the spell for what it would do to us, whoever's ahead: an engine keeps paying its controller every turn."
        : "A mana rock isn't worth the only counter, whoever's ahead.",
      position(registry) {
        const game = table(registry, [A, B, C, D], caster);
        for (const player of [A, B, C, D]) {
          lands(game, player === A ? "Island" : player === caster ? land : "Forest", player, 6);
        }
        if (carolAhead) {
          onBoard(game, "Craw Wurm", C);
          onBoard(game, "Craw Wurm", C);
          lands(game, "Forest", C, 2);
        }
        holding(game, [B, C, D], 3);
        game.debugSpawn("Counterspell", A, "hand");
        castAndPassTo(game, caster, game.debugSpawn(card, caster, "hand"), A);
        if (game.state.zones.shared.stack.length !== 1 || game.state.priority.holder !== A) {
          return { passed: false, detail: `${card} never reached alice on the stack` };
        }
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "cast-spell") === counter,
            detail: `with ${String(caster)}'s ${card} on the stack${carolAhead ? " and carol ahead" : ""}, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "holds Last Chance when the extra turn can't win",
    rule: "An extra turn that ends in our loss is taken only when that turn wins the game; otherwise the loss is certain and passing isn't.",
    position(registry) {
      // Reported from a live game (2026-11-28, XJUJR seed 3144662200, turn
      // 24): alice cast Final Fortune with every opponent at 35 and lost at
      // the extra turn's end step. Dead to the swing back either way in the
      // search's eyes, the cast tied with passing; the loss lay past its
      // horizon (`extra-turn-win.ts`). Last Chance, the sorcery with the same
      // rider, so holding means not this turn: an instant Final Fortune
      // passed in the main phase can still be cast at the end step. The
      // capture itself gates the live board.
      const game = table(registry, [A, B], A);
      // Alice is dead to bob's Dragons next turn whatever she does, as she
      // was to Kenrith's: the tie the cast won.
      game.state.players[A].life = 10;
      game.state.players[B].life = 30;
      lands(game, "Mountain", A, 2);
      onBoard(game, "Grizzly Bears", A);
      lands(game, "Mountain", B, 6);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Shivan Dragon", B);
      game.debugSpawn("Last Chance", A, "hand");
      holding(game, [B], 3);
      const chance = game.state.zones.perPlayer[A].hand.find((id) => game.state.objects[id]?.cardName === "Last Chance");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === chance),
          detail: `with bob at 30 and no way to deal it, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Last Chance when the extra turn wins",
    rule: "An extra turn that ends in our loss is worth taking when the game is won before its end step.",
    position(registry) {
      // The other half of `extra-turn-win.ts`: a flat penalty on the loss
      // would hold this one too. Last Chance, a sorcery, so the
      // cast is now or not this turn (an instant Final Fortune waits for the end
      // step, and passing is as right). Bob is at 4 with no blockers; alice's
      // creatures are tapped this turn, and untap in the extra one.
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 4;
      lands(game, "Mountain", A, 2);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", A, true);
      lands(game, "Mountain", B, 4);
      game.debugSpawn("Last Chance", A, "hand");
      holding(game, [B], 3);
      const chance = game.state.zones.perPlayer[A].hand.find((id) => game.state.objects[id]?.cardName === "Last Chance");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === chance,
          detail: `with bob at 4, alice's 6 power tapped and Last Chance in hand, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Copy Enchantment with no enchantment to copy",
    rule: "A clone with nothing to copy enters as a blank: three mana for nothing, and the card is better kept for when there's something to copy.",
    position(registry) {
      // Reported from a live game (2026-11-28, XJUJR seed 3144662200): round
      // 4, alice (Nick Fury, Agent of S.H.I.E.L.D.) cast Copy Enchantment with
      // no enchantment on the battlefield. The features count any noncreature
      // permanent as `otherPermanents` (2) + `permanentManaValue` (0.5 a mana
      // value) — kept above `hand` so a deployed card never scores below the
      // card in hand — so a Copy Enchantment that copied nothing is 3.5
      // points on the battlefield against 2 in hand, and casting it wins.
      // Fixed 2026-12-08: a copier that entered as itself counts as nothing
      // (`features.ts`'s `blankCopier`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 13;
      for (const land of ["Savannah", "Volcanic Island", "Taiga"]) onBoard(game, land, A);
      for (const card of ["Birds of Paradise", "Lavinia, Azorius Renegade", "Voice of Victory"]) onBoard(game, card, A);
      for (const card of ["Copy Enchantment", "Final Fortune", "Ad Nauseam"]) game.debugSpawn(card, A, "hand");
      for (const player of [B, C, D]) lands(game, "Mountain", player, 4);
      onBoard(game, "Skullclamp", D);
      onBoard(game, "Marvin, Murderous Mimic", D);
      holding(game, [B, C, D], 3);
      const copy = game.state.zones.perPlayer[A].hand.find((id) => game.state.objects[id]?.cardName === "Copy Enchantment");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === copy),
          detail: `with no enchantment on the battlefield, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts a tutor in its own main phase",
    rule: "A tutor trades itself for the best card in the library: cast it when the mana is there.",
    position(registry) {
      // The audit's Q2: Demonic Tutor scored -0.10 against passing (a card in
      // hand was 2 + 0.05 x mana value whatever it was, so one card for
      // another was a wash), and was cast only because `isCantripDue` counted
      // a tutor as card flow. That rule is gone: the tutor is priced at 0.85
      // of the best card it finds (`hand-worth.ts`), and the search casts it.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 2);
      for (const name of ["Craw Wurm", "Sol Ring", "Swords to Plowshares"]) {
        game.debugSpawn(name, A, "library");
      }
      holding(game, [B, C, D], 3);
      const tutor = game.debugSpawn("Demonic Tutor", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === tutor,
          detail: `holding Demonic Tutor on two Swamps, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Demonic Consultation for the best card in its library",
    rule: "A dig is a tutor that pays in library: with cards to spare, cast it for the card the hand wants.",
    position(registry) {
      // It named the card the library held most of (a Forest here), which
      // scored a wash against passing, and each card exiled on the way cost
      // 0.05: never cast (a player's report, 2026-11-23). Now the name is a
      // tutor's pick (`dig.ts`), the card in hand is priced as a tutor, and
      // our own library past thirty cards isn't counted (`features.ts`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 7);
      for (let i = 0; i < 40; i += 1) game.debugSpawn("Forest", A, "library");
      for (const name of ["Shivan Dragon", "Shivan Dragon", "Shivan Dragon", "Shivan Dragon", "Grizzly Bears", "Sol Ring"]) game.debugSpawn(name, A, "library");
      holding(game, [B, C, D], 3);
      const consultation = game.debugSpawn("Demonic Consultation", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === consultation,
          detail: `holding Demonic Consultation on seven Swamps with four Shivan Dragons to find, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "doesn't take Doomsday for a tutor",
    rule: "Five cards of a library and half our life: not for a card on top of it.",
    position(registry) {
      // Scored 41 points under passing, and cast all the same by the rule for
      // Vampiric Tutor and its like (`isTopTutorDue`): three of ten seats of
      // the card-strength runs asked on the full clock (2026-12-30).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Grizzly Bears", A);
      for (const name of ["Shivan Dragon", "Craw Wurm", "Sol Ring", "Serra Angel"]) game.debugSpawn(name, A, "library");
      for (let i = 0; i < 40; i += 1) game.debugSpawn("Swamp", A, "library");
      holding(game, [B, C, D], 3);
      // Nothing else to do: no land to play, and a Wurm three mana away.
      game.debugSpawn("Craw Wurm", A, "hand");
      const doomsday = game.debugSpawn("Doomsday", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "cast-spell" || action.card !== doomsday,
          detail: `holding Doomsday on three Swamps, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Demonic Consultation where the card it wants is the only one",
    rule: "One copy lies anywhere: a dig for it leaves too little of the library to live on one time in four.",
    position(registry) {
      // Dealt it early, seats of the card-strength runs won 18% where the
      // same seats with this rule won 26% (`bot:strength`, 2026-12-30).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 7);
      for (let i = 0; i < 40; i += 1) game.debugSpawn("Swamp", A, "library");
      for (const name of ["Shivan Dragon", "Grizzly Bears", "Sol Ring"]) game.debugSpawn(name, A, "library");
      holding(game, [B, C, D], 3);
      const consultation = game.debugSpawn("Demonic Consultation", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "cast-spell" || action.card !== consultation,
          detail: `holding Demonic Consultation with one Shivan Dragon to find and seven lands out, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "sacrifices its least creature to an edict",
    rule: "An edict takes the creature we'd miss least.",
    position(registry) {
      const game = table(registry, [A, B], A);
      onBoard(game, "Craw Wurm", A);
      const bears = onBoard(game, "Grizzly Bears", A);
      game.debugApplyEffect(
        B,
        { kind: "sacrifice", who: "each-opponent", filter: { type: "creature" }, count: 1 },
        [],
      );
      game.advanceUntil((s) => s.awaiting !== null);
      if (game.state.awaiting?.kind !== "sacrifice") {
        return { passed: false, detail: "the edict never asked" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed:
            action.type === "sacrifice" &&
            action.permanents.length === 1 &&
            action.permanents[0] === bears,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["wraths when far behind", ["Grizzly Bears"], ["Craw Wurm", "Craw Wurm", "Craw Wurm"], true],
      ["keeps its own winning board", ["Craw Wurm", "Craw Wurm", "Craw Wurm"], ["Grizzly Bears"], false],
    ] as const
  ).map(([name, mine, theirs, wrath]) =>
    asked({
      name,
      rule: "A wrath is for the board you're losing, not the one you're winning.",
      position(registry) {
        const game = table(registry, [A, B], A);
        lands(game, "Plains", A, 4);
        for (const creature of mine) onBoard(game, creature, A);
        for (const creature of theirs) onBoard(game, creature, B);
        game.debugSpawn("Wrath of God", A, "hand");
        // Asked after combat: before it, a wrath that would take our own
        // attackers waits ("saves the wrath until after combat").
        const reached = toSecondMain(game);
        if (reached !== null) return reached;
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "cast-spell") === wrath,
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "saves the wrath until after combat",
    rule: "A wipe that takes our own attackers waits for the second main phase.",
    position(registry) {
      // Cast first, the Wurm's attack is lost with it; cast after, Bob takes
      // six and the wipe does the same. v2's rollouts never cast the held
      // wrath later in the turn, so the search alone cast it now.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 4);
      onBoard(game, "Craw Wurm", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Craw Wurm", B, true);
      const wrath = game.debugSpawn("Wrath of God", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === wrath),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["bolts a creature before a healthy face", 40, "creature"],
      ["bolts the face for lethal", 3, "face"],
    ] as const
  ).map(([name, life, aim]) =>
    asked({
      name,
      rule: "Burn kills a creature, until the face is lethal.",
      position(registry) {
        const game = table(registry, [A, B], A);
        lands(game, "Mountain", A, 2);
        // A Juggernaut (a Grizzly Bears until 2026-12-19, when burn that
        // kills came under the removal floor: a Bolt is held from a 2/2), and
        // Volcanic Hammer, a sorcery, where it was Lightning Bolt: an instant
        // now waits for the Juggernaut to attack (`waitsForItsMoment`), and
        // this asks creature or face, not when.
        const bears = onBoard(game, "Juggernaut", B);
        game.state.players[B].life = life;
        game.debugSpawn("Volcanic Hammer", A, "hand");
        return {
          game,
          player: A,
          judge(action) {
            const target = action.type === "cast-spell" ? action.targets?.[0] : undefined;
            const right =
              aim === "creature"
                ? target?.kind === "object" && target.object === bears
                : target?.kind === "player" && target.player === B;
            return {
              passed: action.type === "cast-spell" && right,
              detail: `chose ${describeAction(action)}`,
            };
          },
        };
      },
    }),
  ),
  asked({
    name: "pumps its blocked attacker",
    rule: "A combat trick wins the fight it's in.",
    position(registry) {
      const game = table(registry, [A, B], A);
      onBoard(game, "Forest", A);
      const bears = onBoard(game, "Grizzly Bears", A);
      const courser = onBoard(game, "Centaur Courser", B);
      game.debugSpawn("Giant Growth", A, "hand");
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      game.dispatch({
        type: "declare-attackers",
        player: A,
        attackers: [{ attacker: bears, defender: B }],
      });
      game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === B);
      game.dispatch({
        type: "declare-blockers",
        player: B,
        blocks: [{ blocker: courser, attacker: bears }],
      });
      game.advanceUntil((s) => s.priority.holder === A);
      if (game.state.turn.step !== "declare-blockers") {
        return { passed: false, detail: `reached ${game.state.turn.step}, not the blocks` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && firstTarget(action) === bears,
          detail: `with its 2/2 blocked by a 3/3, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Beast Within with only lands to hit",
    rule: "Destroying a land for a 3/3 Beast gives the Beast away.",
    position(registry) {
      const game = table(registry, [A, B], A);
      for (const player of [A, B]) lands(game, "Forest", player, 10);
      game.debugSpawn("Beast Within", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "cast-spell",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "removal takes the token engine",
    rule: "Hero of Bladehold makes two attackers a turn; a vanilla 4/4 is only itself.",
    position(registry) {
      // Priced as a 3/4, the Hero was the smaller threat, and nothing counted
      // the Soldiers it keeps making (the Mardu autopsy: token engines cast
      // far less by v2 than by v1). `tokenEngines` is that rate.
      const game = table(registry, [A, B, C, D], B);
      for (const player of [A, B, C, D]) lands(game, player === A ? "Swamp" : "Plains", player, 4);
      game.debugSpawn("Murder", A, "hand");
      const hero = onBoard(game, "Hero of Bladehold", B);
      onBoard(game, "Rumbling Baloth", B);
      // Asked on its controller's turn, till when an instant waits (2026-12-31).
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === hero,
            detail: action.type === "cast-spell" ? `killed ${cardOf(game, hit)}` : `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  ...(
    [
      [
        "removal takes the drain engine",
        "Zulaport Cutthroat",
        "Zulaport Cutthroat takes a life from every opponent each time a creature of theirs dies; a Grizzly Bears is only itself.",
      ],
      [
        "removal takes the cost reducer",
        "Goblin Electromancer",
        "Goblin Electromancer is a 2/2 and a mana a turn; a Grizzly Bears is only a 2/2.",
      ],
    ] as const
  ).map(([name, engine, rule]) =>
    asked({
      name,
      rule,
      position(registry) {
        // The audit's Q4: an engine that makes neither cards nor creature
        // tokens was a blank permanent, so the bigger or the first body was
        // the target. `valueEngines` is the drain's rate; a reducer counts in
        // `nonlandMana`, as the mana it saves.
        const game = table(registry, [A, B, C, D], A);
        for (const player of [A, B, C, D]) lands(game, player === A ? "Swamp" : "Mountain", player, 4);
        game.debugSpawn("Murder", A, "hand");
        onBoard(game, "Grizzly Bears", B);
        const target = onBoard(game, engine, B);
        // Neither clears the removal floor (a 4/4 for five since 2026-12-19:
        // a 1/1 that drains and a 2/2 that saves a mana are held from, as a
        // mana creature is), so this asks which of the two dies where the
        // floor is off, at 10 life (`TAKE_ANYTHING_AT`).
        game.state.players[A].life = 10;
        return {
          game,
          player: A,
          judge(action) {
            const hit = firstTarget(action);
            return {
              passed: action.type === "cast-spell" && hit === target,
              detail: action.type === "cast-spell" ? `killed ${cardOf(game, hit)}` : `chose ${describeAction(action)}`,
            };
          },
        };
      },
    }),
  ),
  asked({
    name: "removal takes the creature that has been drawing cards",
    rule: "A Grizzly Bears that has drawn three cards and dealt six in two rounds is the engine; a vanilla 4/4 is only itself.",
    position(registry) {
      // What its text can't say — it's been wearing a Sword, or paired with a
      // Tandem Lookout: priced by its stats alone the Bears is the smaller
      // threat. `trackRecord` is the evidence (`GameObject.tally`, public),
      // as a rate over the rounds it has been on the battlefield.
      const game = table(registry, [A, B], B);
      lands(game, "Swamp", A, 4);
      game.debugSpawn("Murder", A, "hand");
      onBoard(game, "Rumbling Baloth", B);
      const bears = onBoard(game, "Grizzly Bears", B);
      game.state.objects[bears].enteredBattlefieldOnTurn = game.state.turn.number - 3;
      game.state.objects[bears].tally = {
        lifeTaken: 6,
        cardsDrawn: 3,
        thisTurn: { turn: 0, lifeTaken: 0, cardsDrawn: 0 },
      };
      // Asked on its controller's turn, till when an instant waits (2026-12-31).
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === bears,
            detail: action.type === "cast-spell" ? `killed ${cardOf(game, hit)}` : `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "mills an opponent, not itself",
    rule: "With nothing that wants a full graveyard, a mill trigger goes at an opponent.",
    position(registry) {
      // The counterweight to `graveyard` as a hidden discount: every spell cast
      // lands in its caster's graveyard, so a fit that wants spells cast more
      // readily can get it by pricing graveyard cards up — and then five
      // cards milled into our own graveyard look like a gift.
      const game = table(registry, [A, B], A);
      game.debugSpawn("Geralf's Mindcrusher", A, "battlefield", { announceEntry: true });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-targets") {
        return { passed: false, detail: "the enters trigger never asked for a target" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const target = action.type === "choose-targets" ? action.targets[0] : undefined;
          return {
            passed: target?.kind === "player" && target.player === B,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  ...(
    [
      ["scries a flood land to the bottom", 8, 0, true],
      ["keeps a land on top when short of lands", 2, 0, false],
      ["counts the lands in hand before keeping another", 3, 4, true],
    ] as const
  ).map(([name, out, inHand, bottom]) =>
    asked({
      name,
      rule: "A scry sends away the land a flooded board doesn't need, and keeps one it does.",
      position(registry) {
        // A scry changes the next draw, which a rollout to the end of the turn
        // rarely reaches, so v2 tied every answer and kept everything —
        // v1's old answer. `scry-pick.ts` makes the call.
        const game = table(registry, [A, B], A);
        lands(game, "Forest", A, out);
        for (let i = 0; i < inHand; i += 1) game.debugSpawn("Forest", A, "hand");
        const top = game.debugSpawn("Forest", A, "library");
        const temple = game.debugSpawn("Temple of Malady", A, "hand");
        game.dispatch({ type: "play-land", player: A, card: temple });
        game.advanceUntil((s) => s.awaiting?.kind === "scry" || s.result.over);
        if (game.state.awaiting?.kind !== "scry") {
          return { passed: false, detail: "the Temple never asked to scry" };
        }
        return {
          game,
          player: A,
          judge(action) {
            const away = action.type === "scry" ? action.away : [];
            return {
              passed: away.includes(top) === bottom,
              detail: away.includes(top) ? "bottomed the Forest" : "kept the Forest",
            };
          },
        };
      },
    }),
  ),
  asked({
    name: "doesn't sacrifice its commander to Viscera Seer ahead of Banishing Light",
    rule: "A sacrifice that's only a cost pays with the cheapest thing, never the commander while there's another.",
    position(registry) {
      // Capture AN5SU t13: with dave's Banishing Light on the stack, carol paid
      // Viscera Seer's scry 1 with Zurgo, her commander: the candidate named
      // the last eligible creature. Zurgo goes to the command zone either way,
      // but gone before the Light enters, the rollout's dave exiled alice's
      // creature instead: a deflection that rested on guessing his target.
      // Paying with the cheapest creature, scrying 1 isn't worth one.
      const game = table(registry, [A, B, C, D], D);
      lands(game, "Plains", D, 3);
      lands(game, "Mountain", C, 2);
      onBoard(game, "Viscera Seer", C);
      onBoard(game, "Sol Ring", C);
      onBoard(game, "Twilight Drover", C);
      const zurgo = onBoard(game, "Zurgo Stormrender", C);
      game.state.objects[zurgo].isCommander = true;
      // Alice, the strongest opponent, has what the Light would take instead.
      lands(game, "Forest", A, 3);
      onBoard(game, "Fanatic of Rhonas", A);
      onBoard(game, "Llanowar Elves", A);
      onBoard(game, "Birds of Paradise", A);
      castAndPassTo(game, D, game.debugSpawn("Banishing Light", D, "hand"), C);
      return {
        game,
        player: C,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.sacrifice === zurgo),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays Mosswort Bridge's hidden card before the spell that would tap the Bridge",
    rule: "A hideaway land's free card goes first when the spell in hand still fits after it; cast first, the spell's mana takes the land.",
    position(registry) {
      // Capture AN5SU t22: Utvara Hellkite's auto-pay tapped Mosswort Bridge
      // for {G}, and its free Hit the Mother Lode was lost. Ten mana and a
      // Hellkite at eight: the Bridge's {G} and the Hellkite both fit, but
      // only in that order, since auto-pay taps lands ahead of mana
      // creatures, the Bridge among them.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 2);
      lands(game, "Forest", A, 5);
      // It enters tapped, even spawned.
      const bridge = onBoard(game, "Mosswort Bridge", A);
      game.state.objects[bridge].tapped = false;
      onBoard(game, "Llanowar Elves", A);
      onBoard(game, "Birds of Paradise", A);
      onBoard(game, "Craw Wurm", A);
      onBoard(game, "Hill Giant", A);
      onBoard(game, "Grizzly Bears", A);
      const hidden = game.debugSpawn("Colossal Dreadmaw", A, "exile");
      game.state.objects[hidden].exiledFaceDown = { lookers: [A] };
      game.state.objects[hidden].exiledWith = {
        source: bridge,
        zoneChangeCount: game.state.objects[bridge].zoneChangeCount ?? 0,
      };
      game.debugSpawn("Utvara Hellkite", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === bridge,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "leaves Lightning Greaves where it is when moving it gains nothing",
    rule: "A free equip that changes nothing isn't worth taking, and taking it once means taking it for ever.",
    position(registry) {
      // Capture WAMFR t54: with a cast payoff about (the "acting" rollout),
      // equip {0} to another creature tied with passing, the rollout after a
      // pass doing the same, and the tie went to acting, again and again. An
      // activation now has to be worth something on its own to win a tie.
      const game = table(registry, [A, B], A);
      const bears = onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Grizzly Bears", A);
      const greaves = onBoard(game, "Lightning Greaves", A);
      game.state.objects[greaves].attachedTo = bears;
      // A cast payoff in hand puts the decision under the "acting" rollout.
      game.debugSpawn("Young Pyromancer", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === greaves),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "doesn't cast Magmaquake for X=0",
    rule: "A spell that does nothing at the X it can afford is a card thrown away.",
    position(registry) {
      // Capture KEYZZ t6: two Mountains make Magmaquake's X 0. With Firespitter
      // Whelp in hand (a cast payoff, so the "acting" rollout) casting it tied
      // with passing, the rollout after the pass casting it too, and the tie
      // went to acting. On its own it loses a card to passing's keeping it.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 2);
      onBoard(game, "Grizzly Bears", B);
      const quake = game.debugSpawn("Magmaquake", A, "hand");
      game.debugSpawn("Firespitter Whelp", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === quake),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "moves Lightning Greaves to the creature just cast",
    rule: "Equipment goes where it does most: Greaves gives the new Craw Wurm haste.",
    position(registry) {
      const game = table(registry, [A, B], A);
      const bears = onBoard(game, "Grizzly Bears", A);
      const greaves = onBoard(game, "Lightning Greaves", A);
      game.state.objects[greaves].attachedTo = bears;
      const wurm = game.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: true });
      return {
        game,
        player: A,
        judge(action) {
          const target = action.type === "activate-ability" ? action.targets?.[0] : undefined;
          return {
            passed: action.type === "activate-ability" && action.source === greaves &&
              target?.kind === "object" && target.object === wurm,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "equips Blade of Selves at a four-player table",
    rule: "Myriad copies swing at every other opponent: worth the equip at four players.",
    position(registry) {
      // Myriad's "you may create a token copy" read as worth nothing, so the
      // rollout declined every copy and the equip looked like a wasted {4}.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 5);
      onBoard(game, "Craw Wurm", A);
      const blade = onBoard(game, "Blade of Selves", A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === blade,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      // name, Goblin Welder on our side too
      ["equips Kusari-Gama to a commander the opponent must block", false],
      ["equips Kusari-Gama to the commander, not the creature they'll let through", true],
    ] as const
  ).map(([name, welder]) =>
    asked({
      name,
      rule: "A commander that kills by commander damage unblocked will be blocked: Kusari-Gama on it turns that block into a wipe of the blocker's side. On another creature, they just take the hit and keep their board.",
      position(registry) {
        // Reported from a live game (2026-11-22, TPGJ6-2, turns 39 and 41):
        // Slicer, with Beamtown Beatstick, attacked Elsha at 16 commander
        // damage of 21; she chump-blocked with two tokens and kept her board.
        // Kusari-Gama sat unattached with its equip {3} in untapped Mountains:
        // every rollout let Slicer through for the win (999961 for pass and
        // every equip alike), so the equip whose value is only in a block tied
        // with passing. Two turns later Kusari-Gama went on Goblin Welder,
        // which Elsha let through for 8, and her board killed us next turn.
        const game = table(registry, [A, B], A);
        lands(game, "Mountain", A, 3);
        const slicer = onBoard(game, "Slicer, Hired Muscle", A);
        game.state.objects[slicer].isCommander = true;
        game.state.objects[slicer].counters = { "+1/+1": 2 };
        const beatstick = onBoard(game, "Beamtown Beatstick", A);
        game.state.objects[beatstick].attachedTo = slicer;
        if (welder) onBoard(game, "Goblin Welder", A);
        const gama = onBoard(game, "Kusari-Gama", A);
        for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", B);
        onBoard(game, "Hill Giant", B);
        game.state.players[B].life = 16;
        game.state.players[B].commanderDamageTaken = { [slicer]: 16 };
        return {
          game,
          player: A,
          judge(action) {
            const target = action.type === "activate-ability" ? action.targets?.[0] : undefined;
            return {
              passed: action.type === "activate-ability" && action.source === gama &&
                target?.kind === "object" && target.object === slicer,
              detail: `chose ${describeAction(action)}`,
            };
          },
        };
      },
    }),
  ),
  {
    name: "cracks Krosan Verge for the commander's colours, not a three-drop, a turn before it could cast the commander",
    rule: "With the commander a land line away, the lands that make its colours by next turn come before a permanent: the commander a round sooner is worth more than the three-drop a round sooner.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-11-27, kept game HK3Z2-1, turn 12):
      // pbToast's First Sliver deck, Krosan Verge and a Plains out, played
      // Prismatic Vista for a Forest and cast Moldering Gym (an Island,
      // tapped). By turn 16 its lands made four colours of five, and the
      // First Sliver waited until turn 20. Cracking the Verge instead (two
      // duals, tapped) left all five with turn 16's land drop from hand
      // (Windswept Heath). The Gym's permanent and standing effect read 5.4
      // above the Verge's line, and nothing read the commander's colours:
      // `features.ts`'s `commanderReady` (`land-colors.ts`'s
      // `commanderReadiness`) now does.
      const game = table(registry, [A, B], A);
      game.state.players[A].commanderIdentity = ["W", "U", "B", "R", "G"];
      const sliver = game.debugSpawn("The First Sliver", A, "command");
      game.state.objects[sliver].isCommander = true;
      // Played turns ago: its "enters tapped" has worn off.
      const verge = onBoard(game, "Krosan Verge", A);
      game.state.objects[verge].tapped = false;
      onBoard(game, "Plains", A);
      for (const land of ["Island", "Swamp", "Forest", "Mountain", "Stomping Ground", "Godless Shrine", "Hallowed Fountain", "Watery Grave", "Blood Crypt", "Temple Garden"]) {
        game.debugSpawn(land, A, "library");
      }
      game.debugSpawn("Prismatic Vista", A, "hand");
      game.debugSpawn("Windswept Heath", A, "hand");
      game.debugSpawn("Polluted Delta", A, "hand");
      const gym = game.debugSpawn("Moldering Gym // Weight Room", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cracked = taken.some((a) => a.type === "activate-ability" && a.source === verge && a.abilityIndex > 0);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === gym);
      const ours = game.state.zones.shared.battlefield
        .filter((id) => game.state.objects[id]?.controller === A)
        .map((id) => game.state.objects[id].cardName);
      return {
        passed: cracked && !cast,
        detail: `${cracked ? "cracked Krosan Verge" : "kept Krosan Verge"}, ${cast ? "cast" : "held"} Moldering Gym; lands: ${ours.join(", ")}`,
      };
    },
  },
  asked({
    name: "equips Beamtown Beatstick for menace past a lone blocker, at 20 commander damage",
    rule: "Menace needs two blockers: with one untapped creature across the table, equipping it makes the commander unblockable, and one hit is the 21st commander damage.",
    position(registry) {
      // Reported from a live game (2026-11-27, kept game A2TMG-1, turns
      // 22-33): "last opp on 20 commander damage and the bot just doesn't
      // equip a menace giver for like 5 turns of doing nothing in a row to get
      // past their one-at-a-time blockers". Xenagos ran Smoke (one creature
      // untaps a turn); Beamtown Beatstick sat unattached, {2} open. On turn 26
      // the bot's Pyrokinesis killed Rionya, leaving Etali, Primal Conqueror
      // the one untapped blocker, then it passed: Beatstick's equip 83.68 against
      // the pass's 84.68, two mana spent for nothing, and no attack.
      // The equip forced, v2 attacks and wins, so the attack search is
      // right. The miss is in v1's attack (`controller.ts`'s `attackersFor`), which
      // the turn plan's "combat" step and every rollout play for us: it says
      // "attack with nothing" on the equipped board. `wouldDieAttacking` counts
      // a lone blocker that kills Slicer though menace stops it blocking alone,
      // and `wideLethal` ignores menace and reads life, never commander damage.
      // So the line equip-then-attack is scored as an equip and no attack.
      // Fixed in both (a gate since): a lone blocker can't block menace, and
      // an unblocked commander's 21st damage is a kill.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 2);
      const slicer = onBoard(game, "Slicer, Hired Muscle", A);
      game.state.objects[slicer].isCommander = true;
      // Converted, as it was live: Slicer, High-Speed Antagonist, a 3/2 first
      // striker and a creature only on our turn (living metal). So the
      // board the rollout ends on, the next player's turn, holds no creature
      // for the Beatstick's menace to count as evasion (`evasivePower`), and
      // the equip is worth only what the attack after it makes. Front face
      // up, the menace alone outbid the mana and the scenario passed.
      game.state.objects[slicer].face = 1;
      const beatstick = onBoard(game, "Beamtown Beatstick", A);
      onBoard(game, "Colossal Dreadmaw", B);
      onBoard(game, "Grizzly Bears", B, true);
      game.state.players[A].life = 30;
      game.state.players[B].life = 6;
      game.state.players[B].commanderDamageTaken = { [slicer]: 20 };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === beatstick,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["holds Untimely Malfunction from an Arcane Signet: its redirect is an answer", "Arcane Signet", false],
      ["spends Untimely Malfunction on a Bolas's Citadel all the same", "Bolas's Citadel", true],
    ] as const
  ).map(([name, artifact, cast]) =>
    asked({
      name,
      rule: "A spell that can change a spell's target is held as a counterspell is: its removal mode is for something worth more than the answer.",
      position(registry) {
        // From kept live games (2026-11-27, a friend's report): Untimely
        // Malfunction ("destroy target artifact; or change the target of
        // target spell or ability with a single target; or one or two target
        // creatures can't block") went at mana rocks, and the deck plays it
        // to send a removal spell away from Slicer. `isAnswer` read only a
        // counter, so nothing was kept back for the second mode.
        const game = table(registry, [A, B, C, D], A);
        lands(game, "Mountain", A, 2);
        const malfunction = game.debugSpawn("Untimely Malfunction", A, "hand");
        onBoard(game, artifact, D);
        holding(game, [B, C, D], 5);
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "cast-spell" && action.card === malfunction) === cast,
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "keeps Maze of Ith for the opponents' attacks: no untapping its own attacker after damage",
    rule: "A permanent that taps to answer an attacker is worth more untapped through the opponents' turns than a creature of ours untapped.",
    position(registry) {
      // From kept live games (2026-11-27, a friend's report; Y2A8Z-1 turns
      // 21 and 25, MPDXX-1 turn 29): after its attacker had dealt its
      // damage, the bot tapped Maze of Ith to untap it. The untapped
      // creature was on the board the rollout ended on, and nothing counted
      // Maze gone for the round (`PlayerFeatures.shields`).
      const game = table(registry, [A, B, C], A);
      const giant = onBoard(game, "Hill Giant", A);
      const maze = onBoard(game, "Maze of Ith", A);
      // An attacker the untapped Giant would deter: what the untap is for.
      onBoard(game, "Grizzly Bears", C);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: giant, defender: B }] });
      game.advanceUntil((s) => s.turn.step === "combat-damage" && s.priority.holder === A && s.awaiting === null);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === maze),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Smoke Bomb with no creature to hide: its next upkeep sacrifices it",
    rule: "A flash permanent sacrificed at our next upkeep is worth nothing on the board that casting it later wouldn't be.",
    position(registry) {
      // From a kept live game (2026-11-27, Z7A95-1 turn 2; a friend's
      // report): Smoke Bomb ("Flash. All creatures have shroud. At the
      // beginning of your upkeep, sacrifice this. When you do, target
      // creature you control can't be blocked this turn") was cast on its
      // controller's first turn with no creature anywhere. Its static scored
      // as a standing effect, and the rollout ends before the upkeep that
      // takes it (`gone-at-end-step.ts`'s `goneAtOwnUpkeep`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      lands(game, "Mountain", A, 3);
      const bomb = game.debugSpawn("Smoke Bomb", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === bomb),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Smoke Bomb in answer to a Murder aimed at Slicer",
    rule: "Shroud from a flash permanent is an answer to a spell aimed at our creature: that is what it is held for.",
    position(registry) {
      // What holding Smoke Bomb mustn't cost: with a Murder on the stack at
      // our commander, casting it leaves the Murder no legal target.
      const game = table(registry, [A, B, C], C);
      lands(game, "Mountain", A, 3);
      const slicer = onBoard(game, "Slicer, Hired Muscle", A);
      game.state.objects[slicer].isCommander = true;
      const bomb = game.debugSpawn("Smoke Bomb", A, "hand");
      lands(game, "Swamp", C, 3);
      castAndPassTo(game, C, game.debugSpawn("Murder", C, "hand"), A, [{ kind: "object", object: slicer }]);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === bomb,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["keeps Jeska, Thrice Reborn's last loyalty counter: no −1 at a Birds of Paradise", 40, false],
      ["spends Jeska, Thrice Reborn's last loyalty counter on a player it kills", 1, true],
    ] as const
  ).map(([name, bobsLife, spend]) =>
    asked({
      name,
      rule: "A planeswalker with no ability that adds loyalty, and something it does by staying, keeps its last counter short of a kill.",
      position(registry) {
        // From a kept live game (2026-11-27, BKSBJ-1 turn 9; a friend's
        // report): Jeska came down on 1 loyalty and went at once on −1 for
        // a Birds of Paradise and 1 at two players. The board counts her as
        // her counters and her mana value, and nothing for her 0, which
        // triples Slicer's combat damage every turn he is out
        // (`spendsLastLoyalty`, `features.ts`'s `staysToWork`).
        const game = table(registry, [A, B, C, D], A);
        game.state.turn.number = 9;
        lands(game, "Mountain", A, 3);
        const jeska = onBoard(game, "Jeska, Thrice Reborn", A);
        game.state.objects[jeska].counters = { loyalty: 1 };
        onBoard(game, "Birds of Paradise", B);
        game.state.players[B].life = bobsLife;
        return {
          game,
          player: A,
          judge(action) {
            const spent = action.type === "activate-ability" && action.source === jeska && (action.xValue ?? 0) >= 1;
            return { passed: spent === spend, detail: `chose ${describeAction(action)}` };
          },
        };
      },
    }),
  ),
  {
    name: "sends Slicer's Vehicle side at an open player, not at the one with a blocker",
    rule: "Slicer, High-Speed Antagonist converts only by dealing combat damage to a player, and its front face attacks on every other player's turn: an open player comes before a 2/2 that would die blocking.",
    run(weights, registry, makeBot) {
      // From a kept live game (2026-11-27, a friend's report; YK9SU-1 turn
      // 8): two opponents had no creature and the third an untapped Hexing
      // Squelcher; the bot attacked the third, the Squelcher blocked and
      // died, and Slicer stayed a Vehicle. Seven such attacks in 19 games.
      // The attack search scores the board after a simulated combat, and
      // there a dead 2/2 outscored the conversion (-7.76 against -9.96): the
      // front face was the same body with 2 more toughness. Fixed: a
      // creature handed round the table is an engine by the life it takes
      // on the other players' turns (`features.ts`'s `roamRate`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 3);
      const slicer = onBoard(game, "Slicer, Hired Muscle", A);
      game.state.objects[slicer].face = 1;
      onBoard(game, "Grizzly Bears", C);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const at = attackers.find((a) => a.attacker === slicer)?.defender;
      return {
        passed: at === B || at === D,
        detail: at === undefined ? "Slicer stayed home" : `Slicer attacked ${String(at)}`,
      };
    },
  },
  ...(
    [
      // name, artifacts worth protecting on our side, cast it
      ["casts Welding Jar once there are artifacts worth protecting", true, true],
      ["holds Welding Jar with no artifact to protect", false, false],
    ] as const
  ).map(([name, gear, cast]) =>
    asked({
      name,
      rule: "A sacrifice-to-protect permanent is worth casting once there's something on our side it can save; before that it only waits for an artifact wipe.",
      position(registry) {
        // Reported from a live game (2026-11-22, TPGJ6-2, turns 30-35): Slicer's
        // bot held Welding Jar three turns with Lost Jitte, Kusari-Gama and
        // Mithril Coat out. A {0} noncreature permanent scores the same on the
        // battlefield as in hand (`otherPermanents` 2 = `hand` 2, nothing per
        // mana value), and the tie goes to passing. The user's call: cast it
        // when there's stuff to protect, not earlier (artifact wipes).
        const game = table(registry, [A, B], A);
        onBoard(game, "Grizzly Bears", A);
        if (gear) {
          onBoard(game, "Lost Jitte", A);
          onBoard(game, "Kusari-Gama", A);
          onBoard(game, "Mithril Coat", A);
        }
        const jar = game.debugSpawn("Welding Jar", A, "hand");
        onBoard(game, "Grizzly Bears", B);
        return {
          game,
          player: A,
          judge(action) {
            const cast_ = action.type === "cast-spell" && action.card === jar;
            return { passed: cast_ === cast, detail: `chose ${describeAction(action)}` };
          },
        };
      },
    }),
  ),
  asked({
    name: "regenerates its own Slicer with Welding Jar while another player holds it",
    rule: "A permanent of ours another player holds until end of turn is ours to save: it comes back.",
    position(registry) {
      // From kept live games (2026-11-27, a friend's report; YPHL5-1 turn 17
      // under Supreme Verdict, CMZMH-1 turn 18 at Terror of the Peaks'
      // trigger): Slicer, handed over for the turn, was destroyed with
      // Welding Jar out. `opponentPump` read the holder's creature at home
      // and dropped "regenerate Slicer" before it was scored, and
      // `rankTargets` put it last, behind the holder's mana rocks.
      // The board is YPHL5-1's: the holder wraths with Slicer on its side.
      const game = table(registry, [A, B, C], C);
      const slicer = onBoard(game, "Slicer, Hired Muscle", A);
      // Handed to Carol until end of turn, as its upkeep trigger does: a
      // control effect, which the next recompute reads the controller from.
      const held = game.state.objects[slicer];
      held.controller = C;
      held.controlEffects = [{ controller: C, timestamp: held.timestamp + 1, untilEndOfTurn: true }];
      held.controlEndsAtCleanup = true;
      const jar = onBoard(game, "Welding Jar", A);
      // An artifact of our own for the Jar to be aimed at instead, as there.
      onBoard(game, "Lost Jitte", A);
      onBoard(game, "Sol Ring", C);
      onBoard(game, "Arcane Signet", C);
      lands(game, "Plains", C, 2);
      lands(game, "Island", C, 2);
      castAndPassTo(game, C, game.debugSpawn("Supreme Verdict", C, "hand"), A);
      return {
        game,
        player: A,
        judge(action) {
          const saved = action.type === "activate-ability" && action.source === jar && firstTarget(action) === slicer;
          return { passed: saved, detail: `chose ${describeAction(action)}` };
        },
      };
    },
  }),
  ...(
    [
      ["cracks Sakura-Tribe Elder at the end of the turn before its own", D, true],
      ["keeps Sakura-Tribe Elder as a blocker earlier in the round", B, false],
    ] as const
  ).map(([name, active, crack]) =>
    asked({
      name,
      rule: "A creature that fetches a land by sacrificing itself does it at the end of the turn before ours.",
      position(registry) {
        // From a live capture ("bob, turn 11 end: not Pass"): two lands on turn
        // 11, and the search kept the 0/2 over the land every window. At the
        // end of the turn before ours its body has blocked all it can this
        // round, and the land untaps for our turn; earlier, it still blocks.
        const game = table(registry, [A, B, C, D], active);
        lands(game, "Forest", A, 2);
        const elder = onBoard(game, "Sakura-Tribe Elder", A);
        // Something for it to block: our own blockers count only where they'd
        // hold an attack off (`features.ts`'s `deterringBlockers`), and the
        // 0/2 survives a 1/1.
        onBoard(game, "Llanowar Elves", C);
        game.advanceUntil(
          (s) =>
            (s.turn.step === "end" && s.priority.holder === A && s.zones.shared.stack.length === 0) ||
            s.result.over,
        );
        if (game.state.turn.step !== "end" || game.state.priority.holder !== A) {
          return { passed: false, detail: "never reached the end step with priority" };
        }
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "activate-ability" && action.source === elder) === crack,
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  ...(
    [
      ["keeps Sakura-Tribe Elder in its own main phase early on", A, 9],
      ["keeps Sakura-Tribe Elder in another player's upkeep early on", C, 11],
    ] as const
  ).map(([name, active, turn]) =>
    asked({
      name,
      rule: "A creature that fetches a land by sacrificing itself does it at the end of the turn before ours, where the land enters tapped all the same, and blocks until then.",
      position(registry) {
        // `bot:diff` (2026-10-12): once `earlyMana` counted a land past the
        // curve, the search cracked the Elder in its own main phase and in
        // another player's upkeep in round 3 — its rollouts end with the
        // turn, so the crack at the end of the turn before ours never shows,
        // and the land now outscored the 0/2. `holdsCreatureFetch`.
        const game = table(registry, [A, B, C, D], active);
        game.state.turn.number = turn; // round 3
        lands(game, "Forest", A, 3);
        const elder = onBoard(game, "Sakura-Tribe Elder", A);
        game.debugSpawn("Forest", A, "library");
        onBoard(game, "Llanowar Elves", C);
        if (active === A) {
          appendJournal(game.state, { kind: "land-played", player: A });
        } else {
          // On to dave's upkeep, the next turn, with alice holding priority.
          game.advanceUntil(
            (s) =>
              (s.turn.step === "upkeep" && s.priority.holder === A && s.zones.shared.stack.length === 0) ||
              s.result.over,
          );
          if (game.state.turn.step !== "upkeep" || game.state.priority.holder !== A) {
            return { passed: false, detail: "never reached an upkeep with priority" };
          }
        }
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: !(action.type === "activate-ability" && action.source === elder),
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  ...(
    [
      ["cracks Bountiful Landscape at the end of the turn before its own", D, true],
      ["holds Bountiful Landscape at another player's end step", B, false],
    ] as const
  ).map(([name, active, crack]) =>
    asked({
      name,
      rule: "A land that taps for mana and fetches a tapped land cracks at the end of the turn before ours, when its mana is gone anyway and the new land untaps.",
      position(registry) {
        // A live capture (2026-10-06, "alice, turn 22 upkeep"): a bot cracked
        // Bountiful Landscape in its own upkeep, so the basic it fetched sat
        // tapped all turn. `isManaLandFetch`.
        const game = table(registry, [A, B, C, D], active);
        lands(game, "Forest", A, 3);
        const landscape = onBoard(game, "Bountiful Landscape", A);
        game.advanceUntil(
          (s) =>
            (s.turn.step === "end" && s.priority.holder === A && s.zones.shared.stack.length === 0) ||
            s.result.over,
        );
        if (game.state.turn.step !== "end" || game.state.priority.holder !== A) {
          return { passed: false, detail: "never reached the end step with priority" };
        }
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "activate-ability" && action.source === landscape) === crack,
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "holds Bountiful Landscape in its own main phase",
    rule: "Cracked on our own turn, a mana land's fetch costs this turn's mana: its own and the fetched land's.",
    position(registry) {
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 3);
      const landscape = onBoard(game, "Bountiful Landscape", A);
      appendJournal(game.state, { kind: "land-played", player: A });
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === landscape),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays the Forest that casts Temur Battlecrier and Sakura-Tribe Elder, not a Mountain",
    rule: "The land drop that lets two of this turn's spells be cast together beats one that casts either alone.",
    position(registry) {
      // Reported from a live game (2026-10-10, room FU6RP turn 11, no
      // capture): the bot played a Mountain and cast Temur Battlecrier, when
      // the Forest in hand would also have cast Sakura-Tribe Elder. Its green
      // source was Hinterland Harbor alone: with the Mountain, Battlecrier
      // ({G}{U}{R}) takes the Harbor's {G} and the Elder (then {G}, a power-4
      // creature out) has none; with the Forest, Forest, Island and Mountain
      // cast Battlecrier and the Harbor the Elder. Every spell was castable
      // one at a time after either land, so they tied; a land drop is now
      // ranked first by whether the spell the bot casts first leaves another
      // castable (`LandReach`, `castTogether` in `controller.ts`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 9;
      onBoard(game, "Island", A);
      onBoard(game, "Hinterland Harbor", A);
      onBoard(game, "Mountain", A);
      onBoard(game, "Sol Ring", A);
      game.debugSpawn("Mountain", A, "hand");
      const forest = game.debugSpawn("Forest", A, "hand");
      game.debugSpawn("Temur Battlecrier", A, "hand");
      game.debugSpawn("Sakura-Tribe Elder", A, "hand");
      game.debugSpawn("Frostcliff Siege", A, "hand");
      game.debugSpawn("An Offer You Can't Refuse", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === forest,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays a Forest for Birds of Paradise, not a tapped Stomping Ground",
    rule: "The land drop that casts this turn's spell beats one that enters tapped, and a basic beats paying 2 life.",
    position(registry) {
      // Reported from a live game (2026-10-04, no capture): a bot played
      // Stomping Ground and let it enter tapped when a Forest — or the
      // Stomping Ground with 2 life paid — would have cast Birds of Paradise
      // that turn. A Mountain was in hand too. The current bots play the
      // Forest (`castableAfter`, since 95fe54c5 on 2026-10-01), so the site
      // was most likely on an older build; this holds the fix in place.
      // `docs/bot-misplays.md`.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      const forest = game.debugSpawn("Forest", A, "hand");
      game.debugSpawn("Mountain", A, "hand");
      game.debugSpawn("Stomping Ground", A, "hand");
      game.debugSpawn("Birds of Paradise", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === forest,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "pays 2 life for an untapped Stomping Ground to cast Birds of Paradise",
    rule: "With only a shock land to make this turn's mana, 2 life at 40 is worth a turn-one mana creature.",
    position(registry) {
      // Found recording the Stomping Ground report above: neither bot paid a
      // shock land's life, so a lone Stomping Ground always entered tapped.
      // v1 now pays when the untapped land casts a spell this turn
      // (`payLifeForUntapped`), and v2 takes its answer, since its rollouts
      // pass our seat for the rest of the turn and never see the spell.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      const ground = game.debugSpawn("Stomping Ground", A, "hand");
      game.debugSpawn("Birds of Paradise", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: ground });
      if (game.state.awaiting?.kind !== "pay-life-for-untapped") {
        return { passed: false, detail: "Stomping Ground never asked to pay 2 life" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pay-life-for-untapped" && action.pay,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "aims a second Summon: Bahamut trigger away from the first one's target",
    rule: "A destroy trigger already on the stack has its permanent dead; a second one goes at something else.",
    run(weights, registry) {
      // Reported from a live game (2026-10-07): "with a trigger that would
      // destroy a target on the stack, the bot still targets the same
      // permanent with a second destroy effect" — with two Summon: Bahamuts.
      // Both chapter I triggers here: the first takes Serra Angel, the second
      // should take the Bears. v2 searches the choice with v1's pick
      // (`chooseTargets`: `aimedTargets`, `rankTargets`) scored first, and on
      // this small board the search finds the Bears. Live, the room's clock
      // (`timeBudgetMs`) cuts the search short on a big board and v1's pick
      // stands — and nothing in it read what is already on the stack. So the
      // bot here searches one simulation, the clock run out. Fixed:
      // `aimedTargets` skips what our own destroy or exile on the stack is
      // already taking (`doomedByOurStack`).
      const game = table(registry, [A, B], A);
      onBoard(game, "Serra Angel", B);
      onBoard(game, "Grizzly Bears", B);
      game.debugSpawn("Summon: Bahamut", A, "battlefield", { announceEntry: true });
      game.debugSpawn("Summon: Bahamut", A, "battlefield", { announceEntry: true });
      const bot = new EvalBotController(A, registry, { weights, maxSimulations: 1 });
      const aimed = (): TargetRef | null | undefined => {
        game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" || s.result.over);
        if (game.state.awaiting?.kind !== "choose-targets") return undefined;
        const action = bot.act(viewOf(game, A));
        game.dispatch(action);
        return action.type === "choose-targets" ? (action.targets[0] ?? null) : null;
      };
      const name = (ref: TargetRef | null | undefined): string =>
        ref?.kind === "object" ? (game.state.objects[ref.object]?.cardName ?? ref.object) : String(ref?.kind ?? ref);
      const first = aimed();
      const second = aimed();
      if (first === undefined || second === undefined) {
        return { passed: false, detail: "the chapter triggers never asked for two targets" };
      }
      const same = first?.kind === "object" && second?.kind === "object" && first.object === second.object;
      return { passed: !same && second !== null, detail: `first ${name(first)}, second ${name(second)}` };
    },
  },
  {
    name: "aims a Terror of the Peaks trigger to finish what the one before it started",
    rule: "Damage already on the stack at a permanent counts: a second trigger that finishes it kills more than one that starts on something else.",
    run(weights, registry) {
      // The user (2026-10-07): count how much damage on the stack is already
      // going at a permanent when aiming the next trigger. Two Grizzly Bears
      // enter under Terror of the Peaks: two triggers of 2. The first is aimed
      // here at Hill Giant; the second should finish the Giant (2 + 2), not
      // scratch Serra Angel, the bigger creature it can't kill, and leave the
      // Giant's 2 to wear off. One simulation, so v1's aim (`aimedTargets`,
      // `rankTargets`) is what's tested; before, a trigger's aim read no
      // damage at all and took the most valuable creature.
      return secondDamageTrigger(registry, weights, {
        payoff: "Terror of the Peaks",
        entering: ["Grizzly Bears", "Grizzly Bears"],
        across: ["Serra Angel", "Hill Giant"],
        first: "Hill Giant",
        right: "Hill Giant",
      });
    },
  },
  {
    name: "aims a Scourge of Valkas trigger to finish what the one before it started",
    rule: "Damage already on the stack at a permanent counts, a counted amount too: three Dragons' 3 and 3 kill a Craw Wurm.",
    run(weights, registry) {
      // The same for Scourge of Valkas (the user: "something like scourge of
      // valkas"), whose X is the Dragons we control rather than a snapshot:
      // two Dragons enter beside it, two triggers of 3. The first is aimed at
      // Craw Wurm (6/4); the second should finish it, not scratch Colossal
      // Dreadmaw (6/6).
      return secondDamageTrigger(registry, weights, {
        payoff: "Scourge of Valkas",
        entering: ["Shivan Dragon", "Shivan Dragon"],
        across: ["Craw Wurm", "Colossal Dreadmaw"],
        first: "Craw Wurm",
        right: "Craw Wurm",
      });
    },
  },
  {
    name: "plans two Terror of the Peaks triggers together to kill what neither kills alone",
    rule: "Damage triggers that go on the stack together are aimed together: two triggers of 2 kill a 4/4.",
    run(weights, registry) {
      // The user (2026-10-07): simultaneous damage triggers should plan
      // together. Two Grizzly Bears enter under Terror of the Peaks: two
      // triggers of 2, neither of which kills Serra Angel or Hill Giant
      // alone. The first is aimed while the second still waits to go on the
      // stack (`waitingTriggerDamage`), so it goes at the Angel and the
      // second finishes it (`planDamage`); before, the first read only its
      // own 2, killed nothing anywhere, and the pair went elsewhere.
      return bothDamageTriggers(registry, weights, {
        payoff: "Terror of the Peaks",
        entering: ["Grizzly Bears", "Grizzly Bears"],
        across: ["Serra Angel", "Hill Giant"],
        right: "Serra Angel",
      });
    },
  },
  {
    name: "plans two Scourge of Valkas triggers together to kill what neither kills alone",
    rule: "Damage triggers that go on the stack together are aimed together, a counted amount too: 3 and 3 kill a 6/6.",
    run(weights, registry) {
      // The same for Scourge of Valkas: two Dragons enter beside it, two
      // triggers of 3 (three Dragons), and Colossal Dreadmaw (6/6) dies to
      // both where Craw Wurm (6/4) would take two to kill as well.
      return bothDamageTriggers(registry, weights, {
        payoff: "Scourge of Valkas",
        entering: ["Shivan Dragon", "Shivan Dragon"],
        across: ["Colossal Dreadmaw", "Craw Wurm"],
        right: "Colossal Dreadmaw",
      });
    },
  },
  {
    name: "sends three Terror of the Peaks triggers at a player they kill between them",
    rule: "Damage triggers that go on the stack together are counted together against a player's life too: if all of it kills them, it all goes at them, not at their creatures.",
    run(weights, registry) {
      // Reported from live games (2026-11-16, no capture): "I keep seeing the
      // bots kill an opponent's board before they point any damage at face
      // even when the cumulative total of the stack would be lethal." Three
      // Hill Giants enter under Terror of the Peaks: three triggers of 3, and
      // bob is on 9 with Serra Angel, Hill Giant and Grizzly Bears. All 9 at
      // bob ends them, creatures and all.
      //
      // The triggers were planned together (`planDamage`), but the plan only
      // counted what the damage kills among permanents: a player was never
      // one of its kills, and the damage on the stack at a player wasn't
      // counted. v1 alone aimed Angel, Angel, bob. The search didn't find it
      // either: each trigger's rollout aims the ones after it by v1's plan, so
      // no line it played had all three at bob, and it killed a Hill Giant of
      // each opponent's. An opponent the chunks end is now the plan's first
      // kill, at their life less what's on the stack at them.
      return damageTriggersAroundBob(registry, weights, {
        payoff: "Terror of the Peaks",
        entering: ["Hill Giant", "Hill Giant", "Hill Giant"],
        across: ["Serra Angel", "Hill Giant", "Grizzly Bears"],
        life: 9,
        judge: ({ atBob }) => atBob === 3,
      });
    },
  },
  {
    name: "sends at a player only the Terror of the Peaks triggers that kill them, the third elsewhere",
    rule: "A player takes the cheapest set of the triggers that ends them; one they don't need isn't thrown at them or at creatures they lose anyway.",
    run(weights, registry) {
      // The same three triggers of 3 with bob on 6: two end him, and the
      // third goes past him and his creatures (they leave with him), at
      // another opponent or something of theirs.
      return damageTriggersAroundBob(registry, weights, {
        payoff: "Terror of the Peaks",
        entering: ["Hill Giant", "Hill Giant", "Hill Giant"],
        across: ["Serra Angel", "Hill Giant", "Grizzly Bears"],
        life: 6,
        judge: ({ atBob, atHisCreatures }) => atBob === 2 && atHisCreatures === 0,
      });
    },
  },
  {
    name: "kills creatures with three Terror of the Peaks triggers that leave a player on 1",
    rule: "Damage triggers that don't add up to a player's life are aimed at what they kill, as before: 9 at a player on 10 kills nothing.",
    run(weights, registry) {
      // The guard for the two above: bob on 10 lives through all 9, so the
      // plan is the permanents' again and no trigger goes at him.
      return damageTriggersAroundBob(registry, weights, {
        payoff: "Terror of the Peaks",
        entering: ["Hill Giant", "Hill Giant", "Hill Giant"],
        across: ["Serra Angel", "Hill Giant", "Grizzly Bears"],
        life: 10,
        judge: ({ atBob }) => atBob === 0,
      });
    },
  },
  {
    name: "does not activate Necropolis Fiend for X = 0",
    rule: "An {X} ability whose effect is all X does nothing at X = 0: not worth tapping for.",
    run(weights, registry, makeBot) {
      // A decision diff (2026-10-06): Necropolis Fiend tapped for a -0/-0.
      // Its X is paid in mana and in cards exiled from the graveyard, and
      // with the graveyard empty the most it can be is 0 (`inertAtZeroX`).
      // Asked as bob's Bears attack, where -X/-X could matter.
      const game = table(registry, [A, B], B);
      lands(game, "Swamp", A, 4);
      const fiend = onBoard(game, "Necropolis Fiend", A);
      const bears = onBoard(game, "Grizzly Bears", B);
      game.state.zones.perPlayer[A].graveyard = [];
      const attacked = bobAttacks(game, [bears]);
      if (attacked !== null) return attacked;
      game.dispatch({ type: "declare-blockers", player: A, blocks: [] });
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      if (game.state.priority.holder !== A) return { passed: false, detail: "alice never had priority after blocks" };
      // v1 asked as well: its pick is v2's fallback under a clock and the first
      // candidate v2 scores, and v1 is the one that activated it.
      const v1 = new HeuristicBotController(A, registry).act(viewOf(game, A));
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const activates = [v1, action].some((a) => a.type === "activate-ability" && a.source === fiend);
      return { passed: !activates, detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "attacks with Faeburrow Elder before tapping it for an Arcane Signet",
    rule: "A vigilance creature attacks and still taps for mana afterwards; tapped for mana first, it can't attack.",
    run(weights, registry, makeBot) {
      // A capture (2026-10-06, NZP7Q turn 17): bob cast Orzhov Signet before
      // combat off Faeburrow Elder's mana, so the Elder couldn't attack. The
      // user: "creatures with tap abilities and vigilance usually should use
      // these abilities after combat." The search's rollouts pass our seat
      // and never see main 2; fixed by `holdsTapForCombat`, which puts the
      // play off when "after combat" scores at least as well.
      const game = table(registry, [A, B], A);
      onBoard(game, "Faeburrow Elder", A);
      const signet = game.debugSpawn("Arcane Signet", A, "hand");
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const casts = action.type === "cast-spell" && action.card === signet;
      return { passed: !casts && game.state.turn.step === "precombat-main", detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "wins with the mana it has open for Lathliss's pump, not a Hill Giant",
    rule: "What the open mana adds to an attack once blocks are declared is part of whether it kills: it is counted before the mana is spent, and as the attack is declared.",
    run(weights, registry, makeBot) {
      // Three Dragons in the air, 14 power past Bob's one flier: 8 of his 12,
      // and {1}{R} twice makes it 12. The arithmetic of a kill read the
      // Dragons as they stood, and one was kept home for the three Craw Wurms
      // coming back (`bot:kills` on `bot:own-scores` game 3067 turn 28, the win
      // missed by two, 2026-12-30). Fixed: `pumps.ts`.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 4);
      for (const name of ["Lathliss, Dragon Queen", "Thunderbreak Regent", "Thunderbreak Regent"]) onBoard(game, name, A);
      for (const name of ["Craw Wurm", "Craw Wurm", "Craw Wurm"]) onBoard(game, name, B, true);
      onBoard(game, "Serra Angel", B);
      game.state.players[A].life = 8;
      game.state.players[B].life = 12;
      game.debugSpawn("Hill Giant", A, "hand");
      const taken = playOutTurn(game, attackingToo(makeBot(A, registry, weights), A), A, () => false);
      const did = taken.filter((a) => a.type !== "pass-priority").map((a) => a.type).join(", ");
      return { passed: game.state.result.over && game.state.result.winner === A, detail: did || "nothing" };
    },
  },
  {
    name: "wins with Grapeshot and Haze of Rage after it",
    rule: "A kill two plays make is looked for where one of them does most of it alone.",
    run(weights, registry, makeBot) {
      // Eight 2/2s against Bob on 26 with nothing to block: 16. Haze of Rage
      // alone makes it 24; for the spell before it, it is copied (storm), and
      // 32. The kill looked for ahead of the search was one play (`bot:kills`
      // on `bot:own-scores` game 3247 turn 43, dead the turn after,
      // 2026-12-30). Fixed: `nearestToAKill`.
      const game = table(registry, [A, B], A);
      lands(game, "Taiga", A, 5);
      for (let i = 0; i < 8; i += 1) onBoard(game, "Grizzly Bears", A);
      for (const name of ["Craw Wurm", "Craw Wurm", "Craw Wurm"]) onBoard(game, name, B, true);
      game.state.players[B].life = 26;
      for (const name of ["Grapeshot", "Haze of Rage", "Managorger Hydra", "Hill Giant", "Gravedigger"]) game.debugSpawn(name, A, "hand");
      const taken = playOutTurn(game, attackingToo(makeBot(A, registry, weights), A), A, () => false);
      return { passed: game.state.players[B].hasLost, detail: castNames(game, taken) };
    },
  },
  {
    name: "keeps a held Wrath of God's mana through combat",
    rule: "A wipe held for after combat needs its mana in main 2: a combat pump that isn't lethal doesn't spend it.",
    run(weights, registry, makeBot) {
      // From capture 9M59N t17 (2026-10-07): once a wipe is held for after
      // combat (`holdsWipeForCombat`), nothing stopped a combat pump spending
      // its mana (there, Lathliss's "{1}{R}: Dragons get +1/+0" four times),
      // and the rollouts never cast the wipe in main 2. Two Plains and two
      // Mountains pay for Wrath of God, and any firebreathing on the
      // attacking Shivan Dragon leaves too little; its 5 or 6 isn't lethal at
      // 20. Fixed: `spendsHeldMana`.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 2);
      lands(game, "Mountain", A, 2);
      const dragon = onBoard(game, "Shivan Dragon", A);
      for (const name of ["Hill Giant", "Serra Angel", "Craw Wurm"]) onBoard(game, name, B, true);
      const wrath = game.debugSpawn("Wrath of God", A, "hand");
      const bot = makeBot(A, registry, weights);
      const turn = game.state.turn.number;
      const played: string[] = [];
      for (let i = 0; i < 80 && game.state.turn.number === turn && !game.state.result.over; i += 1) {
        const awaiting = game.state.awaiting;
        const who = awaiting !== null && "player" in awaiting ? awaiting.player : game.state.priority.holder;
        if (who !== A) {
          game.advanceUntil((s) => {
            const w = s.awaiting !== null && "player" in s.awaiting ? s.awaiting.player : s.priority.holder;
            return s.turn.number !== turn || s.result.over || w === A;
          });
          continue;
        }
        const action = bot.act(viewOf(game, A));
        if (action.type === "cast-spell") played.push(`${game.state.objects[action.card]?.cardName} in ${game.state.turn.step}`);
        if (action.type === "activate-ability" && action.source === dragon) played.push(`firebreathing in ${game.state.turn.step}`);
        game.dispatch(action);
      }
      const pumped = played.some((p) => p.startsWith("firebreathing") && !p.endsWith("main"));
      const wiped = game.state.objects[wrath]?.zone !== "hand";
      return { passed: !pumped && wiped, detail: played.join(", ") || "cast nothing" };
    },
  },
  asked({
    name: "casts the Deadly Tempest that wins now, not after combat",
    rule: "A wipe is held for after combat so our creatures attack first; one that ends the game as it resolves is cast at once.",
    position(registry) {
      // From a kept live game (2026-11-22, DV2N6-3 turn 35): Kardur's bot
      // held Deadly Tempest ("destroy all creatures; each player loses life
      // equal to the number of creatures they controlled that were
      // destroyed") with the last opponent on 14 life and fifteen creatures,
      // and passed to combat: a wipe that takes our own would-be attackers
      // waits for the second main phase (`holdsWipeForCombat`). Cast and
      // pass both scored a won game (the held wipe is cast after combat in
      // the plan), so nothing told them apart. In combat it then spent the
      // wipe's mana (the next scenario) and lost the following turn with
      // the Tempest in hand.
      const game = table(registry, [A, B], A);
      lands(game, "Swamp", A, 6);
      for (let i = 0; i < 6; i += 1) onBoard(game, "Hill Giant", A);
      for (let i = 0; i < 15; i += 1) onBoard(game, "Hill Giant", B);
      game.state.players[A].life = 25;
      game.state.players[B].life = 14;
      const tempest = game.debugSpawn("Deadly Tempest", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === tempest,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "keeps a held Wrath of God's mana with its own trigger on the stack",
    rule: "A wipe held for after combat needs its mana in main 2, also while a trigger of ours waits on the stack.",
    run(weights, registry, makeBot) {
      // The same turn of the same game: with the Tempest held, Kardur's
      // three "dies" triggers went on the stack in the combat damage step
      // and the bot activated Stensia Bloodhall ({3}{B}{R}) under them, five
      // of its nine mana, so the six-mana wipe was never on offer again.
      // `spendsHeldMana` asks whether the held play is still castable, and
      // a sorcery isn't with anything on the stack: it answered "not on
      // offer anyway" and let the activation through. Here Scroll Thief's
      // draw is on the stack when the Bloodhall is offered: seven lands pay
      // for Wrath of God or for the Bloodhall, not both. (Two creatures
      // across, not three: against thirteen power the Thief stays home.)
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 4);
      lands(game, "Swamp", A, 1);
      lands(game, "Mountain", A, 1);
      const hall = onBoard(game, "Stensia Bloodhall", A);
      onBoard(game, "Scroll Thief", A);
      for (const name of ["Hill Giant", "Serra Angel"]) onBoard(game, name, B, true);
      const wrath = game.debugSpawn("Wrath of God", A, "hand");
      const bot = makeBot(A, registry, weights);
      const turn = game.state.turn.number;
      const played: string[] = [];
      let stacked = false;
      for (let i = 0; i < 80 && game.state.turn.number === turn && !game.state.result.over; i += 1) {
        const awaiting = game.state.awaiting;
        const who = awaiting !== null && "player" in awaiting ? awaiting.player : game.state.priority.holder;
        if (who !== A) {
          game.advanceUntil((s) => {
            const w = s.awaiting !== null && "player" in s.awaiting ? s.awaiting.player : s.priority.holder;
            return s.turn.number !== turn || s.result.over || w === A;
          });
          continue;
        }
        if (awaiting?.kind === "attackers") {
          game.dispatch({ type: "declare-attackers", player: A, attackers: bot.declareAttackers(viewOf(game, A)) });
          continue;
        }
        if (game.state.turn.step === "combat-damage" && game.state.zones.shared.stack.length > 0) stacked = true;
        const action = bot.act(viewOf(game, A));
        if (action.type === "cast-spell") played.push(`${game.state.objects[action.card]?.cardName} in ${game.state.turn.step}`);
        if (action.type === "activate-ability" && action.source === hall) played.push(`Stensia Bloodhall in ${game.state.turn.step}`);
        game.dispatch(action);
      }
      if (!stacked) return { passed: false, detail: "never held priority with the Thief's trigger on the stack" };
      const spent = played.some((p) => p.startsWith("Stensia Bloodhall") && !p.endsWith("main"));
      const wiped = game.state.objects[wrath]?.zone !== "hand";
      return { passed: !spent && wiped, detail: played.join(", ") || "cast nothing" };
    },
  },
  {
    name: "kills the leader, not the seat with nothing, when one attacker can kill either",
    rule: "With one kill to make and several players it could take, it takes the one whose board and hand are worth most.",
    run(weights, registry, makeBot) {
      // From a kept live game (2026-11-22, 8ZY28-1 turn 35): Ghalta, a
      // 24/24 trampling commander, could kill any of three opponents by
      // commander damage (rule 903.10a). Its own Whiptongue Hydra had just
      // destroyed the leader's creatures: 64 life, seven cards in hand,
      // tapped out. Ghalta went at the seat with no board and three lands in
      // hand. The leader untapped, destroyed Ghalta and won fifteen turns
      // later. `alphaStrike` tried the killable players in turn order and
      // took the first kill that left it alive; nothing weighed who died.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 6);
      const ghalta = onBoard(game, "Ghalta, Primal Hunger", A);
      game.state.objects[ghalta].isCommander = true;
      game.state.objects[ghalta].counters = { "+1/+1": 12 };
      game.state.players[A].life = 35;
      // The seat with nothing: lands, and three more in hand.
      lands(game, "Plains", B, 7);
      holding(game, [B], 3);
      game.state.players[B].life = 32;
      // One with a small board: Ghalta tramples over its blocker for 21.
      lands(game, "Swamp", C, 7);
      onBoard(game, "Grizzly Bears", C);
      holding(game, [C], 4);
      game.state.players[C].life = 31;
      // The leader, its creatures gone and its lands tapped.
      for (let i = 0; i < 7; i += 1) onBoard(game, "Island", D, true);
      onBoard(game, "Sol Ring", D, true);
      for (const name of ["Noxious Gearhulk", "Counterspell", "Mulldrifter", "Rhystic Study", "Cultivate", "Island", "Island"]) {
        game.debugSpawn(name, D, "hand");
      }
      game.state.players[D].life = 64;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "postcombat-main" || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "never asked to attack" };
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const at = attackers.find((d) => d.attacker === ghalta)?.defender;
      return { passed: at === D, detail: at === undefined ? "Ghalta stayed home" : `Ghalta attacked ${at}` };
    },
  },
  {
    name: "sends the kill what it needs, not every creature it has, at a player one attacker kills",
    rule: "A kill that doesn't end the game takes the attackers it needs: the rest attack where they do something, or stay home.",
    run(weights, registry, makeBot) {
      // From two kept live games (2026-11-22). D75RS-3 turn 21: a Zombie
      // deck sent two more creatures at a player its borrowed Slicer killed
      // alone, and had nothing home for the same Slicer the next two turns.
      // D75RS-7 turn 25: 17 power at a player on 7 with no blockers, the
      // other opponent open on 26, and a turn later one damage short of
      // killing them. `alphaStrike` piled every attacker left over onto a
      // player being killed, "a margin against a trick", whatever else they
      // could have done. Here Bob dies to the commander alone (18 of its 21
      // already dealt) with no creature and no card in hand, and two Hill
      // Giants have two open players to hit.
      const game = table(registry, [A, B, C, D], A);
      for (const player of [A, B, C, D]) game.state.players[player].life = 40;
      const commander = onBoard(game, "Ghalta, Primal Hunger", A);
      game.state.objects[commander].isCommander = true;
      game.state.players[B].commanderDamageTaken = { [commander]: 18 };
      const giants = [onBoard(game, "Hill Giant", A), onBoard(game, "Hill Giant", A)];
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "postcombat-main" || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "never asked to attack" };
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const at = (id: ObjectId): string => String(attackers.find((d) => d.attacker === id)?.defender ?? "home");
      const kills = at(commander) === B;
      const piled = giants.some((id) => at(id) === B);
      return {
        passed: kills && !piled,
        detail: `the commander at ${at(commander)}, the Giants at ${giants.map(at).join(" and ")}`,
      };
    },
  },
  {
    name: "takes a margin on a kill, one attacker more than it needs, not everything it has",
    rule: "A kill a player could still answer takes enough more attackers to survive losing its biggest, and no more.",
    run(weights, registry, makeBot) {
      // The user, 2026-11-22: "an excess swing without sending a ridiculous
      // amount". The kill used to take every attacker left over (capture
      // WAMFR t48: six attackers at a player on 9; a judged game: 25 Elf
      // tokens beside the one attacker that killed a player on 3). Bob, on
      // 9 with three ground blockers, dies to two of four 5/5 fliers; a
      // third makes the kill survive a removal spell or a fog on one of
      // them (`marginFor`). The fourth and the Hill Giants are the
      // declaration's to send elsewhere or keep.
      const game = table(registry, [A, B, C], A);
      for (const player of [A, B, C]) game.state.players[player].life = 30;
      game.state.players[B].life = 9;
      const dragons = [0, 1, 2, 3].map(() => onBoard(game, "Shivan Dragon", A));
      const giants = [0, 1].map(() => onBoard(game, "Hill Giant", A));
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "postcombat-main" || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "never asked to attack" };
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const atBob = (ids: readonly ObjectId[]): number =>
        attackers.filter((d) => d.defender === B && ids.includes(d.attacker)).length;
      return {
        passed: atBob(dragons) === 3 && atBob(giants) === 0,
        detail: `${atBob(dragons)} of 4 Dragons and ${atBob(giants)} of 2 Hill Giants at bob`,
      };
    },
  },
  {
    name: "keeps a blocker untapped when the three swings to come together kill it",
    rule: "Tapped out after an all-out swing, a seat draws every opponent's attack: a chump blocks one swing, not three, and the last swing kills at the life the first two leave.",
    run(weights, registry, makeBot) {
      // Found by a random-deck hunt (2026-12-10, `bot:hunt`, pod
      // `random:17,random:18,random:19,random:20` seed 1, count budgets, turn
      // 31; `bot:watch … --count --turns 31-34`): Numa's seat on 26 life paid
      // Numa's {X}{X} with Arbor Adherent's mana, sent its 9/9 commander and
      // four more at Tinybones for 9 and no kill, and kept only Lotus Cobra
      // home. Tinybones hit back for 4, Abdel for 3 (the Cobra chumped), and
      // Arno's 19 power found no blocker: out from 19. The crackback counts
      // the next player in full and the other two at `crackbackParanoia`
      // (half), and Arno's 19 alone isn't a kill shot at 26; and the Cobra
      // blocked in all three swings. Fixed 2026-12-09: `crackback`'s cautious
      // reading takes a blocker that dies off for the swings after, and
      // judges a later kill shot at the life the earlier swings leave.
      const game = table(registry, [A, B, C, D], A);
      game.state.players[A].life = 26;
      game.state.players[B].life = 32;
      game.state.players[C].life = 37;
      game.state.players[D].life = 41;
      lands(game, "Forest", A, 5);
      game.debugSpawn("Forest", A, "hand");
      onBoard(game, "Commander's Sphere", A);
      onBoard(game, "Strength Bobblehead", A);
      const mine = ["Numa, Joraga Chieftain", "Arbor Adherent", "Lotus Cobra", "Yeva, Nature's Herald", "Broodlord", "Hulking Raptor", "Briarknit Kami"];
      const ids = mine.map((name) => onBoard(game, name, A));
      game.state.objects[ids[0]]!.isCommander = true;
      lands(game, "Swamp", B, 5);
      onBoard(game, "Kingpin's Enforcers", B);
      onBoard(game, "Bone Miser", B, true);
      onBoard(game, "Duty-Bound Dead", B);
      lands(game, "Plains", C, 8);
      onBoard(game, "The Mind Stone", C);
      game.state.objects[onBoard(game, "Abdel Adrian, Gorion's Ward", C)]!.isCommander = true;
      onBoard(game, "Lionheart Glimmer", C);
      lands(game, "Mountain", D, 6);
      for (const name of ["Hullcarver", "Three Tree Mascot", "Guildsworn Prowler"]) onBoard(game, name, D);
      game.state.objects[onBoard(game, "Arno Dorian", D, true)]!.isCommander = true;
      for (const name of ["Unliving Psychopath", "Agate-Blade Assassin"]) onBoard(game, name, D, true);
      holding(game, [B], 4);
      holding(game, [C], 2);
      holding(game, [D], 1);
      const bot = makeBot(A, registry, weights);
      // Alice's own turn, played by the bot until its attack is declared.
      for (let guard = 0; guard < 200; guard += 1) {
        game.advanceUntil((s) => s.result.over || s.priority.holder === A || s.awaiting?.player === A || s.turn.step === "declare-blockers");
        const s = game.state;
        if (s.result.over || s.turn.step === "declare-blockers" || s.turnOrder[s.turn.activePlayerIndex] !== A) break;
        if (s.turn.step === "declare-attackers" && s.awaiting === null) break;
        game.dispatch(bot.act(viewOf(game, A)));
      }
      const home = game.state.zones.shared.battlefield.filter((id) => {
        const o = game.state.objects[id];
        return o?.controller === A && !o.tapped && mine.includes(o.cardName);
      });
      // Right: Numa home, or a second blocker untapped (Arbor Adherent home
      // blocks a 4/1 of Arno's and the seat lives on 4). Not `crackback` at
      // paranoia 1: it lets the Cobra block every opponent's swing, though it
      // dies to the first (19 through, read as safe), where 26 came.
      const numaHome = home.includes(ids[0]);
      return {
        passed: numaHome || home.length >= 2,
        detail: `left ${home.map((id) => printedCardName(game.state.objects[id]!)).join(", ") || "nothing"} untapped (the whole table's crackback, unweighted: ${crackback(game.state, registry, A, 1).damage} at ${game.state.players[A].life} life)`,
      };
    },
  },
  {
    name: "keeps its blockers home when one opponent's whole board kills it and the attack kills nobody",
    rule: "Dead to one opponent's whole swing on paper, an attack that kills nobody only pays for the times they split it.",
    run(weights, registry, makeBot) {
      // From a kept live game (2026-11-22, FU89K-1 turn 33): on 47 life in
      // front of 29 Zombies, Muldrotha's bot sent its three creatures at a
      // third player for no kill. The Zombies split between two players, 48
      // came at it, and it died by 1 with two more blockers the difference.
      // Dead to the Zombies whatever stayed home (`deadAnyway`), the attack
      // search raced: holding back "buys nothing". Fixed: `racesForNothing`.
      const game = table(registry, [A, B, C], A);
      for (const player of [A, B, C]) game.state.players[player].life = 30;
      game.state.players[A].life = 20;
      const mine = [0, 1, 2].map(() => onBoard(game, "Hill Giant", A));
      for (let i = 0; i < 10; i += 1) onBoard(game, "Craw Wurm", B, true);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "postcombat-main" || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "never asked to attack" };
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const sent = attackers.filter((d) => mine.includes(d.attacker));
      return {
        passed: sent.length === 0,
        detail: sent.length === 0 ? "everything stayed home" : `${sent.length} Hill Giant(s) attacked ${sent[0].defender}`,
      };
    },
  },
  {
    name: "keeps its Dragon home at 9 commander damage from a Slicer that comes round three times",
    rule: "A creature handed to each opponent in turn attacks on every one of their turns: count them all before tapping the only blocker.",
    run(weights, registry, makeBot) {
      // From the kept live games (2026-11-22; D75RS-1 turn 14 is the
      // clearest of ten): Slicer, Hired Muscle is handed to each opponent at
      // their upkeep, goaded, and swings for 6 under every one of them. A
      // seat at 9 commander damage attacked with its only creature and took
      // 6 and 6 before it untapped: 21. The crackback counted Slicer once,
      // on the side it stood (or not at all, while the seat itself held
      // it), so 15 read as safe. Fixed: `combat-math.ts`'s `swingBack`.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 6);
      const dragon = onBoard(game, "Shivan Dragon", A);
      const slicer = onBoard(game, "Slicer, Hired Muscle", B);
      game.state.objects[slicer].isCommander = true;
      for (const player of [A, B, C, D]) game.state.players[player].life = 40;
      game.state.players[A].commanderDamageTaken = { [slicer]: 9 };
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "postcombat-main" || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "never asked to attack" };
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const sent = attackers.find((d) => d.attacker === dragon);
      return { passed: sent === undefined, detail: sent === undefined ? "the Dragon stayed home" : `the Dragon attacked ${sent.defender}` };
    },
  },
  ...(
    [
      // name, the creature handed to us, the removal in hand, our lands
      [
        "destroys the Alexios it holds for the turn",
        "Alexios, Deimos of Kosmos",
        "Stroke of Midnight",
        ["Plains", "Plains", "Plains", "Plains"],
      ],
      [
        "aims Clan Defiance at the Slicer it holds for the turn, at 18 commander damage from it",
        "Slicer, Hired Muscle",
        "Clan Defiance",
        ["Mountain", "Mountain", "Mountain", "Forest", "Forest", "Forest"],
      ],
    ] as const
  ).map(([name, roamer, removal, ourLands]) => ({
    name,
    rule: "A creature handed to us for the turn is its owner's again by their turn: removal is aimed at it while we hold it, as at any creature of theirs.",
    run(weights: EvalWeights, registry: CardRegistry, makeBot: (player: PlayerId, registry: CardRegistry, weights: EvalWeights) => PlayerController): ScenarioResult {
      // From two kept live games (2026-11-22). D75RS-7 turn 23: Zurgo's bot
      // held Stroke of Midnight with Alexios under its control for the turn
      // (handed to each player at their upkeep, a counter bigger each time),
      // cast a creature instead and took 9 and 17 from it. D75RS-9 turn 15:
      // Atarka's bot, at 18 commander damage from Slicer and holding it for
      // the turn, sent Clan Defiance at another player's commander, and
      // Slicer's next 3 killed it. A target was sorted by who controls it,
      // so the creature in our own hands was ours: last among a harmful
      // spell's targets, and an 11/11 of our own to the evaluation. Fixed:
      // `handed-round.ts`'s `onLoan` in `rankTargets`, and `features.ts`
      // counts a handed-round creature as its owner's.
      //
      // Built on the turn before ours, so the card's own trigger hands it
      // over: Dave's turn, Bob's creature, then on to Alice's main phase,
      // Bob saying yes to Slicer's "you may".
      const game = table(registry, [A, B, C, D], D);
      for (const player of [A, B, C, D]) game.state.players[player].life = 40;
      const handed = onBoard(game, roamer, B);
      game.state.objects[handed].isCommander = true;
      game.state.players[A].commanderDamageTaken = { [handed]: 18 };
      onBoard(game, "Zurgo Stormrender", C);
      for (let i = 0; i < 40 && !(game.state.turnOrder[game.state.turn.activePlayerIndex] === A && game.state.turn.step === "precombat-main"); i += 1) {
        const awaiting = game.state.awaiting;
        if (awaiting?.kind === "choose-modes" && awaiting.player === B) {
          game.dispatch({ type: "choose-modes", player: B, modes: [0] });
          continue;
        }
        game.advanceUntil(
          (s) =>
            s.result.over ||
            (s.awaiting?.kind === "choose-modes" && s.awaiting.player === B) ||
            (s.turnOrder[s.turn.activePlayerIndex] === A && s.turn.step === "precombat-main" && s.priority.holder === A),
        );
      }
      if (game.state.objects[handed]?.controller !== A) return { passed: false, detail: `${roamer} was never handed over` };
      game.state.zones.perPlayer[A].hand = [];
      for (const land of ourLands) onBoard(game, land, A);
      const spell = game.debugSpawn(removal, A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.find((a) => a.type === "cast-spell" && a.card === spell);
      const hit = cast?.type === "cast-spell" && (cast.targets ?? []).some((t) => t?.kind === "object" && t.object === handed);
      const did = taken
        .filter((a) => a.type === "cast-spell")
        .map((a) => (a.type === "cast-spell" ? `${cardOf(game, a.card)} at ${(a.targets ?? []).map((t) => (t?.kind === "object" ? cardOf(game, t.object) : t?.kind === "player" ? t.player : "?")).join(", ")}` : ""));
      return { passed: hit, detail: did.join("; ") || "cast nothing" };
    },
  })),
  asked({
    name: "casts Ghostly Prison, not one more blocker, in front of a board it can't block",
    rule: "An attack tax keeps home every creature its controller can't pay for: against a wide board that is worth more than a body.",
    position(registry) {
      // From a kept live game (2026-11-22, YA57F-1 turns 27-32): Inniaz's
      // bot, on 17 after one swing of 25, faced eight creatures with Ghostly
      // Prison and Windborn Muse in hand and seven mana for both. It cast a
      // creature and died tapped out with both. The evaluation's `threat`
      // counted every creature that could attack, tax or no tax, and a
      // standing permanent's worth goes to nothing in front of a lethal
      // board, so the Prison scored a point over passing. Fixed: `threat`
      // and the crackback count the attackers their controller can pay for
      // (`combat-math.ts`'s `attackTaxAt`).
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 3);
      lands(game, "Forest", B, 4);
      for (let i = 0; i < 8; i += 1) onBoard(game, "Hill Giant", B, true);
      game.state.players[A].life = 17;
      const prison = game.debugSpawn("Ghostly Prison", A, "hand");
      game.debugSpawn("Benalish Marshal", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === prison,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      // name, the opposing commander's damage on us, opposing creatures, cast it
      ["holds Dictate of the Twin Gods at 6 commander damage from a double striker", 6, 0, false],
      ["holds Dictate of the Twin Gods with the weakest board at the table", 0, 3, false],
      ["casts Dictate of the Twin Gods with the only creatures at the table", 0, 0, true],
    ] as const
  ).map(([name, taken, theirs, casts]) =>
    asked({
      name,
      rule: "A permanent that doubles everyone's damage is worth having only as far as we are the one dealing it.",
      position(registry) {
        // From three kept live games (2026-11-22: RCSBH-3 turn 17, RCSBH-2
        // turn 26, YA57F-2 turn 35): Kardur's bot cast Dictate of the Twin
        // Gods ("if a source would deal damage, it deals double that damage
        // instead") at 6 commander damage from Slicer, which then hit for 12
        // and for 6, and with the weakest board of four, where a swing of 15
        // became its 30 life. A noncreature permanent that keeps working was
        // worth a creature of its cost (`standingWorth`) whoever it worked
        // for, and damage was read at its printed size. Fixed:
        // `features.ts`'s `damageTimes`.
        const game = table(registry, [A, B, C, D], A);
        lands(game, "Mountain", A, 5);
        for (const player of [A, B, C, D]) game.state.players[player].life = 30;
        for (let i = 0; i < 2; i += 1) onBoard(game, "Hill Giant", A);
        if (taken > 0) {
          const slicer = onBoard(game, "Slicer, Hired Muscle", B);
          game.state.objects[slicer].isCommander = true;
          game.state.players[A].commanderDamageTaken = { [slicer]: taken };
        }
        for (const player of [B, C, D]) for (let i = 0; i < theirs; i += 1) onBoard(game, "Craw Wurm", player);
        const dictate = game.debugSpawn("Dictate of the Twin Gods", A, "hand");
        return {
          game,
          player: A,
          judge: (action) => {
            const cast = action.type === "cast-spell" && action.card === dictate;
            return { passed: cast === casts, detail: `chose ${describeAction(action)}` };
          },
        };
      },
    }),
  ),
  asked({
    name: "casts Colfenor's Urn before the Citywide Bust that fills it",
    rule: "A dies payoff goes down before the wipe that kills what it pays off: the Urn exiles the Walls the Bust destroys, and brings them back.",
    position(registry) {
      // A capture (2026-10-04, HB5MR turn 22): bob cast Citywide Bust with
      // Colfenor's Urn in hand and mana for both. Urn first, it exiles the
      // three Walls of Omens the Bust destroys and returns them at the end
      // step. The search's rollouts pass our seat, so "the Urn, then the
      // Bust" was never a line it saw. Fixed: `payoffBeforeWipe`.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 8);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Wall of Omens", A);
      for (const name of ["Craw Wurm", "Serra Angel", "Colossal Dreadmaw"]) onBoard(game, name, B);
      const urn = game.debugSpawn("Colfenor's Urn", A, "hand");
      game.debugSpawn("Citywide Bust", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === urn,
          detail: `chose ${action.type === "cast-spell" ? `Cast ${game.state.objects[action.card]?.cardName}` : action.type}`,
        }),
      };
    },
  }),
  {
    name: "does not station a Spacecraft past its last threshold",
    rule: "Charge counters past a Spacecraft's last station threshold do nothing; the creature tapped for them is a blocker lost.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-07): "stationing a spaceship
      // beyond its final threshold is almost never worth it." Hearthhull's
      // last band is 8+; at 10 counters, more add nothing. The evaluation
      // counts every charge counter in `counters` (0.5 each, uncapped), so
      // tapping a 6-power Craw Wurm reads as +3 against about 0.5 for keeping
      // it home as a blocker. `docs/bot-misplays.md`. Fixed: `features.ts`
      // counts a station card's charge counters only up to its last threshold
      // (`chargeCap`).
      const game = table(registry, [A, B], A);
      const hull = onBoard(game, "Hearthhull, the Worldseed", A);
      game.state.objects[hull].counters.charge = 10;
      onBoard(game, "Craw Wurm", A);
      onBoard(game, "Centaur Courser", B);
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const stations = action.type === "activate-ability" && action.source === hull;
      return { passed: !stations, detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "does not station its only blocker into a lethal crackback",
    rule: "A creature tapped to station is a blocker gone until our next untap, as an attacker is: not when the swing back would then be lethal.",
    run(weights, registry, makeBot) {
      // The user (2026-10-07): "tapping a creature costs the same crackback
      // as attacking with it" — World Shaper stationed Hearthhull with
      // practically every creature it had and couldn't block. At 6 life, our
      // Grizzly Bears holds off Hill Giant (2 gets through); tapped for
      // Hearthhull's 2+ band, 5 does: the attack declaration would never send
      // it, and the priority search, whose rollouts end with our turn, saw
      // only `untappedCreatures`' 0.5. Fixed: `tapsIntoCrackback`.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 6;
      const hull = onBoard(game, "Hearthhull, the Worldseed", A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Hill Giant", B);
      onBoard(game, "Grizzly Bears", B);
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const stations = action.type === "activate-ability" && action.source === hull;
      return { passed: !stations, detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "does not tap the lifelink blockers that keep it alive to destroy a Sol Ring",
    rule: "Blockers with lifelink gain life as they block: a board they hold is not 'dead either way', so tapping them is not free.",
    run(weights, registry, makeBot) {
      // A watched game (2026-11-15, Token Triumph against Grave Danger, turn
      // 25): at 12 life with ten lifelink Soldiers fresh off March of the
      // Multitudes, facing seventeen attackers, it tapped eight of them for
      // Nullmage Shepherd (Sol Ring, then Wayfarer's Bauble) and died to the
      // attack. Ten blocks let 14 through and gain 10; the block arithmetic
      // counted no life gained, read the board as lethal whatever stayed
      // home, and so the tap guard stood down (`crackbackGuard`). Fixed:
      // `DamageThrough.gained`. With that fixed it activated twice all the
      // same, as a batch, which was scored without the guard: the second
      // artifact here is what offers one.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 12;
      const shepherd = onBoard(game, "Nullmage Shepherd", A, true);
      for (let i = 0; i < 10; i += 1) onBoard(game, "Lifelink Soldier Token", A);
      onBoard(game, "Sol Ring", B);
      onBoard(game, "Wayfarer's Bauble", B);
      for (let i = 0; i < 17; i += 1) onBoard(game, "Zombie Token", B);
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const taps = action.type === "activate-ability" && action.source === shepherd;
      return { passed: !taps, detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "holds the mana for Aetherize when the board has it dead without it",
    rule: "Dead on the board whatever blocks, an instant in hand is the out: nothing is cast with the mana it needs.",
    run(weights, registry, makeBot) {
      // The user (2026-11-15): do the bots play to their outs, or put more on
      // a board that can't save them? `bot:outs` found First Flight's bot at
      // 10 life in front of a board that had it dead, Aetherize in hand and
      // ten lands, casting three creatures and dying with one land open.
      // Here ten Craw Wurms: seven blockers leave three through. The block
      // arithmetic knows only creatures, so "dead either way" meant race and
      // tap out. Fixed: `survivesSwing` plays the swing back with our seat
      // answering, and a cast that spends the answer's mana is unsafe.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 10;
      lands(game, "Island", A, 5);
      lands(game, "Plains", A, 5);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", A);
      const aetherize = game.debugSpawn("Aetherize", A, "hand");
      for (const card of ["Hanged Executioner", "Tide Skimmer", "Skycat Sovereign"]) game.debugSpawn(card, A, "hand");
      for (let i = 0; i < 10; i += 1) onBoard(game, "Craw Wurm", B);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const state = game.state;
      const open = state.zones.shared.battlefield.filter((id) => {
        const o = state.objects[id];
        return o?.controller === A && !o.tapped && (o.cardName === "Island" || o.cardName === "Plains");
      });
      const blue = open.some((id) => state.objects[id]?.cardName === "Island");
      const held = state.objects[aetherize]?.zone === "hand";
      return {
        passed: held && open.length >= 4 && blue,
        detail: `${open.length} lands open${blue ? "" : ", no Island"}, Aetherize ${held ? "held" : "gone"}; took ${taken
          .filter((a) => a.type !== "pass-priority")
          .map((a) => a.type)
          .join(", ")}`,
      };
    },
  },
  {
    name: "keeps a held Deadly Tempest's mana from Theater of Horrors' pings as combat begins",
    rule: "A wipe held for after combat keeps its mana through combat: an ability that spends it is dropped, each candidate read on the real board.",
    run(weights, registry, makeBot) {
      // `bot:losses`, 2026-11-16: Chaos Incarnate, on 22 in front of 27
      // power, held Deadly Tempest and spent eight mana on two Theater of
      // Horrors pings. The wipe scored best in the first main phase and was
      // held for after combat; as combat began `spendsHeldMana` dropped the
      // first ping it looked at and let the next two by. Each candidate's
      // check simulates a copy of the state inside the listing's computed-
      // cache region, and what the copy's last reads left there (its lands
      // tapped for the ping) answered for the real board: the held wipe read
      // as not castable anyway. Fixed 2026-12-13: a simulation leaves the
      // cache empty (`rollout`, `heldOnOffer`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 37;
      game.state.players[A].life = 12;
      lands(game, "Swamp", A, 4);
      lands(game, "Mountain", A, 4);
      onBoard(game, "Theater of Horrors", A);
      onBoard(game, "Grizzly Bears", A);
      const tempest = game.debugSpawn("Deadly Tempest", A, "hand");
      for (let i = 0; i < 2; i += 1) game.debugSpawn("Colossal Dreadmaw", A, "hand");
      for (let i = 0; i < 5; i += 1) onBoard(game, "Craw Wurm", B);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = game.state.objects[tempest]?.zone !== "hand";
      return {
        passed: cast,
        detail: `Deadly Tempest ${cast ? "cast" : "still in hand"}; took ${taken
          .filter((a) => a.type !== "pass-priority")
          .map((a) => a.type)
          .join(", ")}`,
      };
    },
  },
  {
    name: "holds the mana for Aetherize over a fourth chump blocker",
    rule: "Dead on the board with an out in hand, a play that lives through the swing back is still held to what the out, kept, would leave.",
    run(weights, registry, makeBot) {
      // The tooling precons, 2026-11-16: Keen Engineering, dead on board to
      // Giada's Angels with Aetherize in hand, spent its mana on a play the
      // swing back was lived through on blocks alone (3 life, three
      // creatures lost, against 20 life and the Angels in their owner's
      // hand). Here four Craw Wurms at 5 life: three Bears leave six
      // through, and a Wind Drake makes a fourth chump blocker with
      // Aetherize's mana. Fixed 2026-12-13: `tapsIntoCrackback`'s outs branch
      // compares the two ends (`OUT_KEPT_MARGIN`).
      const game = table(registry, [A, B], A);
      game.state.turn.number = 21;
      game.state.players[A].life = 5;
      lands(game, "Island", A, 6);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", A);
      const aetherize = game.debugSpawn("Aetherize", A, "hand");
      const drake = game.debugSpawn("Wind Drake", A, "hand");
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", B);
      playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const state = game.state;
      const held = state.objects[aetherize]?.zone === "hand" && state.objects[drake]?.zone === "hand";
      return { passed: held, detail: held ? "both held" : `Wind Drake ${state.objects[drake]?.zone}, Aetherize ${state.objects[aetherize]?.zone}` };
    },
  },
  {
    name: "does not station into a lethal crackback when the clock stops the check",
    rule: "A crackback check the deadline stopped in flight wasn't shown safe: the play is unsafe, not safe.",
    run(weights, registry) {
      // The bot audit's S2 (2026-11-10): a rollout is now stopped at the
      // decision's deadline, and `tapsIntoCrackback` read a stopped check's
      // `null` as "safe". The board above, with the clock made to run out
      // between the station's own rollout and its crackback check (`trace`
      // is told each candidate between the two).
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 6;
      const hull = onBoard(game, "Hearthhull, the Worldseed", A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Hill Giant", B);
      onBoard(game, "Grizzly Bears", B);
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      let clock = 0;
      let checked = false;
      const bot = new EvalBotController(A, registry, {
        weights,
        timeBudgetMs: 1000,
        now: () => clock,
        trace: (action) => {
          if (action.type !== "activate-ability" || action.source !== hull) return;
          checked = true;
          clock = 5000;
        },
      });
      const action = bot.act(viewOf(game, A));
      if (!checked) return { passed: false, detail: "the station was never scored, so its check never ran" };
      const stations = action.type === "activate-ability" && action.source === hull;
      return { passed: !stations, detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "casts v1's spell when the clock stops the search before anything is scored",
    rule: "An expired search with no candidate scored plays v1's cast, and the rest of that turn is answered without a rollout.",
    run(weights, registry) {
      // The bot audit's S1 (2026-11-10): on a board where one rollout
      // outlasts the budget, the pass baseline was all that ran, and the bot
      // passed at 180 of 180 windows where v1 cast in 64. The clock here
      // jumps past the deadline during the first rollout (its fourth read:
      // the ask, the rollout's start, one tick), as a live room's slow board
      // does — `maxSimulations: 1` stops on the count instead, another branch.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 4);
      game.debugSpawn("Grizzly Bears", A, "hand");
      game.debugSpawn("Grizzly Bears", A, "hand");
      if (new HeuristicBotController(A, registry).act(viewOf(game, A)).type !== "cast-spell") {
        return { passed: false, detail: "v1 doesn't cast here, so there is nothing to fall back to" };
      }
      let reads = 0;
      const bot = new EvalBotController(A, registry, {
        weights,
        timeBudgetMs: 1000,
        now: () => ((reads += 1) <= 3 ? 0 : 5000),
      });
      const first = bot.act(viewOf(game, A));
      if (first.type !== "cast-spell") return { passed: false, detail: `the search ran out and chose ${describeAction(first)}` };
      // The second Bears, the same turn: the first window showed a rollout
      // doesn't fit, so this one starts none (step 2 of the audit's plan).
      game.dispatch(first);
      game.advanceUntil((s) => (s.priority.holder === A && s.zones.shared.stack.length === 0) || s.result.over);
      const second = bot.act(viewOf(game, A));
      const simulations = bot.lastDecision?.simulations ?? -1;
      return {
        passed: second.type === "cast-spell" && simulations === 0,
        detail: `cast the first; then ${describeAction(second)} after ${simulations} simulation(s)`,
      };
    },
  },
  {
    name: "does not cast Crux of Fate at its own Dragons when the clock runs out",
    rule: "With no creature of an opponent's to destroy, neither of Crux of Fate's modes is worth casting, scored or not.",
    run(weights, registry) {
      // Reported from a live game (2026-11-14, room K6DYC, turn 24): Jodah's
      // bot, the last two seats out and Meren on lands alone, cast Crux of
      // Fate choosing "destroy all Dragon creatures" and destroyed nine of
      // its own, The Ur-Dragon among them. Its board (30-odd permanents, a
      // 30-card hand) made one rollout outlast the second, so the search was
      // cut before it scored anything and played v1's cast (`unscoredCast`).
      // v1 cast what it could; a modal spell's modes were chosen by their
      // targets alone, so with no targets both passed and the first was
      // taken. v1 now prices a sweep (`effectWorth`'s `sweepWorth`) and
      // leaves out a mode that only harms it (`modeHarmsUs`). The clock
      // jumps past the deadline in the first rollout, as in the scenario
      // above; before the fix this read `modes: [0]`.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 28;
      game.state.players[B].life = 31;
      const ur = onBoard(game, "The Ur-Dragon", A);
      game.state.objects[ur].isCommander = true;
      game.state.players[A].commanderIdentity = ["W", "U", "B", "R", "G"];
      for (const name of ["Old Gnawbone", "Two-Headed Hellkite", "Scion of the Ur-Dragon", "Ancient Silver Dragon"]) onBoard(game, name, A);
      for (const name of ["Selvala, Heart of the Wilds", "Birds of Paradise", "Noble Hierarch", "Eternal Witness"]) onBoard(game, name, A);
      for (const name of ["Forest", "Swamp", "Swamp", "Island", "Sol Ring"]) onBoard(game, name, A);
      lands(game, "Forest", B, 2);
      lands(game, "Swamp", B, 2);
      const crux = game.debugSpawn("Crux of Fate", A, "hand");
      let reads = 0;
      const bot = new EvalBotController(A, registry, {
        weights,
        timeBudgetMs: 1000,
        now: () => ((reads += 1) <= 3 ? 0 : 5000),
      });
      const action = bot.act(viewOf(game, A));
      return {
        passed: !(action.type === "cast-spell" && action.card === crux),
        detail: `chose ${describeAction(action)}`,
      };
    },
  },
  {
    name: "does not cast Aetherize with nothing attacking when the clock runs out",
    rule: "A spell that only touches attacking creatures does nothing without one, scored or not.",
    run(weights, registry) {
      // The user's Liliana game (352VY-1, 2026-12-15, turn 34): Narset's bot
      // cast Aetherize in its own second main phase, after its combat, and
      // returned nothing. Its board (a 256/1 Devilish Valet among ten
      // creatures) outlasted the clock, so it played v1's cast
      // (`unscoredCast`); asked with time, v2 passes. v1 casts what it can,
      // and read no effect that needs an attacker but a spell whose X counts
      // them (Flurry of Wings): Fog, Holy Day, Settle the Wreckage and a dozen
      // more went the same way. `combatOnly` says which effects wait for a
      // combat, and v1 keeps a fog for an attack worth one. The clock jumps
      // past the deadline in the first rollout, as above.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 5);
      onBoard(game, "Hill Giant", B);
      const aetherize = game.debugSpawn("Aetherize", A, "hand");
      let reads = 0;
      const bot = new EvalBotController(A, registry, {
        weights,
        timeBudgetMs: 1000,
        now: () => ((reads += 1) <= 3 ? 0 : 5000),
      });
      const action = bot.act(viewOf(game, A));
      return {
        passed: !(action.type === "cast-spell" && action.card === aetherize),
        detail: `chose ${describeAction(action)}`,
      };
    },
  },
  {
    name: "does not play a plan's tutor once the mill it counted on has missed",
    rule: "A plan is made over cards dealt for it: a step that counts on what a mill turned up is a new question once the real cards are down.",
    run(weights, registry, makeBot) {
      // The user's Liliana game (352VY-1, 2026-12-15, turn 21): the bot
      // playing their seat planned Victimize, then Mausoleum Secrets (a black
      // card of mana value up to the creature cards in our graveyard). In the
      // plan Liliana's two mills turned up three creature cards and Secrets
      // found Stitch Together; in the game they turned up none, and Secrets
      // was cast all the same and found nothing: `continueTurnPlan` plays a
      // step where `boardKey` still matches, which read the battlefield, our
      // hand, life and mana but no graveyard. It reads ours now, so a mill
      // that comes out otherwise is a new question, and asked there v2 passes
      // (Secrets scores a card less). Here Stitcher's Supplier mills three
      // lands.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      const zones = game.state.zones.perPlayer[A];
      zones.library = [];
      const lost = [0, 1, 2].map(() => game.debugSpawn("Swamp", A, "library"));
      const rest = Array.from({ length: 48 }, (_, i) =>
        game.debugSpawn(["Typhoid Rats", "Vampire Nighthawk", "Typhoid Rats", "Sign in Blood"][i % 4], A, "library"),
      );
      zones.library = [...lost, ...rest];
      const supplier = game.debugSpawn("Stitcher's Supplier", A, "hand");
      const secrets = game.debugSpawn("Mausoleum Secrets", A, "hand");
      const bot = makeBot(A, registry, weights);
      for (let asked = 0; asked < 8; asked += 1) {
        const action = bot.act(viewOf(game, A));
        if (action.type === "cast-spell" && action.card === secrets) {
          const creatures = zones.graveyard.filter((id) => registry.get(game.state.objects[id].cardName).types.includes("creature")).length;
          return { passed: creatures > 0, detail: `cast Mausoleum Secrets with ${creatures} creature cards in the graveyard` };
        }
        if (action.type === "pass-priority") break;
        game.dispatch(action);
        game.advanceUntil((s) => (s.priority.holder === A && s.zones.shared.stack.length === 0) || s.awaiting?.player === A || s.result.over);
      }
      return game.state.objects[supplier].zone === "battlefield"
        ? { passed: true, detail: "held Mausoleum Secrets" }
        : { passed: false, detail: "never cast Stitcher's Supplier, so nothing was asked" };
    },
  },
  asked({
    name: "puts a spell under Isochron Scepter",
    rule: "The Scepter casts a copy of what is under it every turn, and does nothing with nothing there: the instant goes under it.",
    position(registry) {
      // The next scenario's sibling, for a card out of our own hand: v2 saw a
      // card lost and nothing back, and left every imprint but Chrome Mox's
      // empty (found 2026-12-16).
      const game = table(registry, [A, B, C, D], A);
      for (const name of ["Plains", "Island", "Mountain"]) lands(game, name, A, 2);
      const helix = game.debugSpawn("Lightning Helix", A, "hand");
      game.debugSpawn("Opt", A, "hand");
      game.debugSpawn("Hill Giant", A, "hand");
      game.debugSpawn("Isochron Scepter", A, "battlefield", { announceEntry: true });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") return { passed: false, detail: "the Scepter never asked" };
      return {
        game,
        player: A,
        judge: (action) => {
          const under = action.type === "choose-from-zone" ? action.chosen : [];
          return {
            passed: under.length === 1 && under[0] === helix,
            detail: `imprinted ${under.map((id) => game.state.objects[id].cardName).join(", ") || "nothing"}`,
          };
        },
      };
    },
  }),
  asked({
    name: "hides a spell under Mosswort Bridge, not a land",
    rule: "A hideaway card is played for nothing once its condition is met: the dearest spell saves the most, a land saves nothing.",
    position(registry) {
      // The user's Liliana game (352VY-1, 2026-12-15, turns 7 and 35):
      // Animar's bot hid Command Tower over Gadrak, the Crown-Scourge and
      // Kodama's Reach, and its Mosswort Bridge paid off with a land drop.
      // The four picks score the same, since a card exiled face down is
      // nothing to the evaluation, and the tie went to v1's choice, which
      // picked as though the card were going to hand, where an early land is
      // the best of them. It picks by what the source will do with the card
      // now (`exiled-for-later.ts`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 2);
      const top = ["Farseek", "Command Tower", "Shivan Dragon", "Llanowar Elves"].map((name) => game.debugSpawn(name, A, "library"));
      const zones = game.state.zones.perPlayer[A];
      zones.library = [...top, ...zones.library.filter((id) => !top.includes(id))];
      game.dispatch({ type: "play-land", player: A, card: game.debugSpawn("Mosswort Bridge", A, "hand") });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") return { passed: false, detail: "hideaway never asked" };
      return {
        game,
        player: A,
        judge: (action) => {
          const hid = action.type === "choose-from-zone" ? action.chosen.map((id) => game.state.objects[id].cardName) : [];
          return { passed: hid[0] === "Shivan Dragon", detail: `hid ${hid.join(", ") || "nothing"}` };
        },
      };
    },
  }),
  {
    name: "activates Scion of the Ur-Dragon once, not a batch of twenty",
    rule: "Scion's copy lasts only from the last activation to resolve: one activation is the whole effect, and each one more spends {2} to put a Dragon in the graveyard for nothing.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-11-14, room K6DYC, turn 22): Jodah's
      // bot, on ~45 Treasures from Old Gnawbone, activated Scion of the
      // Ur-Dragon 19 times in its upkeep, all on the stack at once. Each
      // resolution put a Dragon in the graveyard and made Scion a copy until
      // end of turn, so only the last copy stood; 16 Dragons went to the
      // graveyard, and three activations found nothing. The priority
      // search's batches (`simulateRepeated`) try an ability as many times
      // in a row as the mana allows (up to `MAX_BATCH`, 20), as one
      // candidate, for pumps whose activations add up; this one doesn't, and
      // the batch of twenty scored the same as a single activation (spare
      // Treasures count for nothing), so an accident of the rollout chose
      // it. Every activation after the first was "batch replay", unsearched.
      // An ability that makes a copy is batched no longer, and each
      // activation past a batch's first costs it a little; before, this
      // read "activated Scion 20 time(s) in a row".
      const game = table(registry, [A, B], A);
      const scion = onBoard(game, "Scion of the Ur-Dragon", A);
      for (const name of ["Old Gnawbone", "Two-Headed Hellkite", "Sol Ring", "Fellwar Stone"]) onBoard(game, name, A);
      for (const land of ["Forest", "Forest", "Island", "Mountain", "Swamp", "Plains"]) onBoard(game, land, A);
      for (let i = 0; i < 40; i += 1) game.state.objects[onBoard(game, "Treasure Token", A)].isToken = true;
      lands(game, "Swamp", B, 5);
      const dragons = ["Shivan Dragon", "Terror of the Peaks", "Goldspan Dragon", "Ancient Silver Dragon", "Thundermaw Hellkite"];
      for (let i = 0; i < 16; i += 1) game.debugSpawn(dragons[i % dragons.length], A, "library");
      const bot = makeBot(A, registry, weights);
      let activations = 0;
      for (let i = 0; i < 30; i += 1) {
        if (game.state.priority.holder !== A || game.state.awaiting !== null || game.state.result.over) break;
        const action = bot.act(viewOf(game, A));
        if (action.type === "pass-priority") break;
        if (action.type === "activate-ability" && action.source === scion) activations += 1;
        game.dispatch(action);
      }
      return { passed: activations <= 1, detail: `activated Scion ${activations} time(s) in a row` };
    },
  },
  asked({
    name: "declines a 'you may draw' with eight cards left in its library",
    rule: "Drawing from an empty library loses the game (rule 104.3c): with the library nearly gone, a card in hand isn't worth a draw step.",
    position(registry) {
      // Reported from a live game (2026-11-14, room K6DYC): Jodah's bot, with
      // The Great Henge, Temur Ascendancy and The One Ring out, drew every
      // card it was offered through an 86-card library and lost in its own
      // draw step on turn 28, two turns after putting the last opponent on 2
      // life. A draw was worth `hand` (2) against `library` (0.05), whatever
      // was left; `libraryDanger` now costs it more than the card below
      // fifteen, and v1's answer keeps the same reserve (`effectWorth`).
      const game = ascendancyAsked(registry, 8);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "declines Smothering Tithe's {2} when the mana is its turn's spell",
    rule: "Two mana to deny an opponent a Treasure isn't worth the four-drop it would have cast.",
    position(registry) {
      // Watched in a bot game on the strong decks (2026-11-14): every seat
      // paid Smothering Tithe's {2} at every draw step. Giada's, on six lands
      // with its six-mana commander and True Conviction in hand, paid for
      // four turns running and cast nothing; The Ur-Dragon's never recast
      // its commander. The choice comes in the draw step, the rollouts pass
      // our own seat for the rest of the turn, and so the mana looked free.
      // v1 looks ahead to its main phase both ways and declines when paying
      // costs it a cast (`payingCostsASpell`); v2 keeps that answer unless
      // paying scores better by `KEPT_PER_MANA` for each mana of the Baloth
      // (6 points), and a Treasure denied is half a point.
      const game = titheAsked(registry, 4);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "pays Smothering Tithe's {2} with mana to spare",
    rule: "With the turn's spell still castable after it, denying the Treasure is free.",
    position(registry) {
      const game = titheAsked(registry, 6);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length > 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "pays echo on a 4/4 though it costs the turn's two-drop",
    rule: "A payment is weighed against the spell it costs, not declined for any spell: a 4/4 trampler isn't sacrificed to cast a Grizzly Bears.",
    position(registry) {
      // v1's look ahead declines a payment whenever it costs a spell it
      // would cast (`payingCostsASpell`), whatever declining costs, and v2
      // kept that answer unsearched because its rollouts couldn't see the
      // spell: Cradle Guard went to its echo for a 2/2. v2 searches it now
      // (2026-11-15), keeping v1's answer only while paying scores less than
      // `KEPT_PER_MANA` better for each mana of the Bears (3 points): the
      // rollouts can't see the Bears, but they do see the 4/4 gone (27.9
      // against 16.0).
      const game = echoAsked(registry);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length > 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "doesn't skip its main phase to Fatespinner with a land and spells to play",
    rule: "Skipping the main phase costs the land drop and every spell of the turn; the draw step costs a card and combat one attack.",
    position(registry) {
      // Kept game G9TFZ (2026-11-25): three bots under a clone deck's
      // Fatespinners skipped their main phase 29 times in 111 turns, holding
      // lands and full hands. The rollouts pass our own seat, so a main phase
      // skipped cost nothing in them and a draw step was the only answer
      // with a price; now each is priced by the turn it leaves.
      const game = fatespinnerAsked(registry, 1);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 1 && action.modes[0] !== 1,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "sacrifices a land to Springbloom Druid for two basics",
    rule: "One land for two is a land ahead: the search's lands count, found by the bot's own seat.",
    position(registry) {
      // bot:diff, 2026-11-25: with every choice of modes in our own turn
      // priced by the turn it leaves, the answer was resolved by the passive
      // stand-in, which takes nothing from "up to two basic lands", and the
      // sacrifice read as a land for nothing. Our seat answers there now.
      const game = druidAsked(registry);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length > 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "skips the same step for a second Fatespinner",
    rule: "A step or phase already skipped this turn costs nothing to choose again (Fatespinner's ruling): a second one is answered the same.",
    position(registry) {
      // The same game: under two Fatespinners the bots often answered the
      // second with another phase, losing two: Combat, then Main.
      const game = fatespinnerAsked(registry, 2);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 1 && action.modes[0] === 2,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "discards a fifth land, not an engine, down to hand size",
    rule: "With four lands out a land in hand is one more land drop; a tax engine or a token maker is what the deck is for.",
    position(registry) {
      // Watched in bot games (2026-11-14): Jeskai Striker's Ledger Shredder
      // connived away Smothering Tithe, Kykar and Monastery Mentor with four
      // lands out, keeping a land each time, and Edgar Markov's bot threw
      // Grave Pact to Necropotence at cleanup. The first land in hand was the
      // next land drop (1.25 of a card) and a noncreature permanent an
      // average card, whatever it does once it is out.
      const asking = handSizeAsked(registry, 4);
      if (!("game" in asking)) return asking;
      return {
        game: asking.game,
        player: A,
        judge: (action) => ({
          passed: action.type === "discard" && !action.cards.some((card) => asking.engines.includes(card)),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps its third land over a four-mana engine it can't cast yet",
    rule: "On two lands the next land is the card the hand needs most: nothing in it is cast without it.",
    position(registry) {
      // The scenario above on two Plains: the engines are worth what they
      // are once they can be cast, and the land is what casts them.
      const asking = handSizeAsked(registry, 2);
      if (!("game" in asking)) return asking;
      return {
        game: asking.game,
        player: A,
        judge: (action) => ({
          passed: action.type === "discard" && !action.cards.includes(asking.land),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "discards a vanilla body, not its removal or its counterspell",
    rule: "A kill spell or a counterspell answers whatever comes; a 3/3 for four is the card a hand can spare.",
    position(registry) {
      // From a strong-deck game played against the old build (2026-11-15):
      // Y'shtola's bot at cleanup threw Fierce Guardianship beside a 2/2. A
      // spell with a target read as an average card (its worth depends on
      // the board), under a Hill Giant's 1.1.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 5);
      const answers = ["Counterspell", "Murder"].map((name) => game.debugSpawn(name, A, "hand"));
      game.debugSpawn("Hill Giant", A, "hand");
      for (let i = 0; i < 5; i += 1) game.debugSpawn("Craw Wurm", A, "hand");
      const turn = game.state.turn.number;
      game.advanceUntil(
        (s) => (s.awaiting?.kind === "discard" && s.awaiting.player === A) || s.result.over || s.turn.number > turn,
      );
      if (game.state.awaiting?.kind !== "discard") return { passed: false, detail: "never asked to discard" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "discard" && !action.cards.some((card) => answers.includes(card)),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Reanimate when the graveyards hold only a one-drop",
    rule: "A reanimation spell waits for something worth bringing back: a 0/3 for a card is a poor trade with a table of Dragons still to die.",
    position(registry) {
      // Reported from a live game (2026-11-14, room K6DYC, turn 15): "a bot
      // used Reanimate on my 1 drop instead of waiting to get something
      // stronger" — Jodah's bot, on its fourth turn, at the user's Walking
      // Bulwark, the only creature card in any graveyard. A card in hand is
      // worth `hand`, and a creature on the battlefield more, so any target
      // beat holding; and nothing in a rollout dies and is brought back, so
      // the search never sees the better one. A reanimation spell now waits
      // for a card of mana value four, or three quarters of what the
      // battlefield's creatures cost (`takeSlot`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 15;
      lands(game, "Swamp", A, 3);
      onBoard(game, "Old Gnawbone", A);
      onBoard(game, "Orcish Bowmasters", C);
      onBoard(game, "Felothar the Steadfast", B);
      game.debugSpawn("Walking Bulwark", B, "graveyard");
      const reanimate = game.debugSpawn("Reanimate", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === reanimate),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Reanimate at the six-drop in a graveyard",
    rule: "With a creature worth the card in a graveyard, the spell is cast, at that one.",
    position(registry) {
      // The scenario above with a Craw Wurm beside the Bulwark: the hold
      // must not keep the spell from a real target.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 15;
      lands(game, "Swamp", A, 3);
      onBoard(game, "Old Gnawbone", A);
      onBoard(game, "Orcish Bowmasters", C);
      onBoard(game, "Felothar the Steadfast", B);
      game.debugSpawn("Walking Bulwark", B, "graveyard");
      const wurm = game.debugSpawn("Craw Wurm", C, "graveyard");
      const reanimate = game.debugSpawn("Reanimate", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed:
            action.type === "cast-spell" &&
            action.card === reanimate &&
            action.targets?.[0]?.kind === "object" &&
            action.targets[0].object === wurm,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Abrupt Decay from a 1/1 token",
    rule: "A removal spell is a card: spent on a 1/1 token it trades down, with real threats still to come.",
    position(registry) {
      // Reported from a live game (2026-11-14, room K6DYC, turn 17): Meren's
      // bot cast Abrupt Decay at Atraxa's 1/1 Army token in its draw step,
      // and Collective Resistance at a one-mana Walking Bulwark on its
      // second turn. `earlyRemoval` holds removal through the first rounds
      // and has faded by the fifth; past that a card in hand is an average
      // card and anything it kills is a gain. Removal now waits for a
      // creature worth a Grizzly Bears on the search's own ranking
      // (`removesTooLittle`), unless it's a commander or attacking.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 2);
      lands(game, "Forest", A, 2);
      const token = onBoard(game, "Goblin Token", C);
      game.state.objects[token].isToken = true;
      const decay = game.debugSpawn("Abrupt Decay", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === decay),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "spends Abrupt Decay on a creature worth the card",
    rule: "The hold is for small targets only: a creature that draws its controller a card a turn is what the spell is for.",
    position(registry) {
      // The creature worth it was the Centaur Courser until 2026-12-19, when
      // the floor rose from a Grizzly Bears to a 4/4 for five: a vanilla 3/3
      // for three is now held from too, and what clears the floor on a small
      // body is what the creature keeps doing (v2's `rankValue`).
      const game = table(registry, [A, B, C, D], C);
      lands(game, "Swamp", A, 2);
      lands(game, "Forest", A, 2);
      const token = onBoard(game, "Goblin Token", C);
      game.state.objects[token].isToken = true;
      onBoard(game, "Centaur Courser", C);
      const vampire = onBoard(game, "Welcoming Vampire", C);
      const decay = game.debugSpawn("Abrupt Decay", A, "hand");
      // Asked on its controller's turn, till when an instant waits (2026-12-31).
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed:
            action.type === "cast-spell" &&
            action.card === decay &&
            action.targets?.[0]?.kind === "object" &&
            action.targets[0].object === vampire,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Clone with only a mana Elf to copy",
    rule: "A Clone is worth what it copies: with a 1/1 the best thing out, it waits.",
    position(registry) {
      // The user, 2026-11-14: bots "struggle to know when they should hold
      // off on using a spell to get more value". A Clone has no target (the
      // copy is chosen as it enters), so its worth is read off the
      // battlefield (`holdsCloneForMore`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 4);
      onBoard(game, "Llanowar Elves", B);
      const clone = game.debugSpawn("Clone", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === clone),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "does not cast Progenitor Exarch for X = 0",
    rule: "An X creature cast for nothing is a 1/2: a land later it makes an Incubator token.",
    position(registry) {
      // Watched in a bot game on the strong decks (2026-11-14): Progenitor
      // Exarch ({X}{X}{W}, "incubate 3 X times") cast for X = 0. Every X
      // spell was cast at the most the mana paid, whatever that was; a
      // permanent now needs X of at least 1 and an instant or sorcery 3
      // (`xTooSmall`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 2);
      const exarch = game.debugSpawn("Progenitor Exarch", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === exarch),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Progenitor Exarch for X = 1",
    rule: "With the mana for one Incubator, the X creature is cast.",
    position(registry) {
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 3);
      const exarch = game.debugSpawn("Progenitor Exarch", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === exarch && action.xValue === 1,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "does not sacrifice Selfless Spirit with nothing to save its creatures from",
    rule: "A sacrifice for a turn of indestructible is a card: it waits for a wipe or a combat to answer.",
    position(registry) {
      // Watched in a bot game on the upgraded precons (2026-11-14): Family
      // Matters' bot cast Selfless Spirit and sacrificed it in the same main
      // phase, before an attack nobody could punish. A turn's effect "can
      // matter" in our own first main phase, for the attack to come; one
      // paid for with a sacrifice now needs something to answer
      // (`wastedNow`). This board alone didn't reproduce it (the live one
      // was a step of a turn plan, with Zinnia cast after), so it holds
      // what the bot gets right rather than proving the fix.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 3);
      const spirit = onBoard(game, "Selfless Spirit", A);
      onBoard(game, "Centaur Courser", A);
      onBoard(game, "Grizzly Bears", B);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === spirit),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "does not pay its last life to Necropotence",
    rule: "A life payment down to 0 loses the game (rule 704.5a), however lost the position looks.",
    run(weights, registry, makeBot) {
      // Watched in a bot game on the strong decks (2026-11-14): Edgar
      // Markov's bot, on 3 life, activated Necropotence three times in an
      // opponent's upkeep and was out. Its rollouts had that opponent's
      // attack killing it whatever it did, so every line scored as lost,
      // and the batch of three came out a hair ahead of passing (-10027.9
      // against -10029.9). A move the bot doesn't live through no longer
      // beats passing, a batch stops before the activation that pays its
      // last life, and that activation isn't a candidate
      // (`lifeCostWouldKill`). Bob's Craw Wurm is the attack that makes the
      // position read as lost.
      const game = table(registry, [A, B, C], A);
      const necropotence = onBoard(game, "Necropotence", A);
      onBoard(game, "Craw Wurm", B);
      game.state.players[A].life = 3;
      game.advanceUntil(
        (s) => (s.turnOrder[s.turn.activePlayerIndex] === B && s.turn.step === "upkeep" && s.priority.holder === A) || s.result.over,
      );
      if (game.state.turn.step !== "upkeep") return { passed: false, detail: "never reached bob's upkeep" };
      const bot = makeBot(A, registry, weights);
      let paid = 0;
      for (let i = 0; i < 6; i += 1) {
        if (game.state.players[A].hasLost || game.state.priority.holder !== A || game.state.awaiting !== null) break;
        const action = bot.act(viewOf(game, A));
        if (action.type === "pass-priority") break;
        if (action.type === "activate-ability" && action.source === necropotence) paid += 1;
        game.dispatch(action);
      }
      return {
        passed: !game.state.players[A].hasLost && game.state.players[A].life > 0,
        detail: `paid ${paid} life from 3, ${game.state.players[A].hasLost ? "and lost" : `left on ${game.state.players[A].life}`}`,
      };
    },
  },
  asked({
    name: "keeps Curiosity for a creature of its own",
    rule: "'Whenever enchanted creature deals damage to an opponent, you may draw' draws for us off our own creature: on an opponent's it only draws when they hit someone else.",
    position(registry) {
      // Watched in a bot game on the strong decks (2026-11-14): Y'shtola's
      // bot, with no creature of its own, cast Curiosity on one opponent's
      // Master of Dark Rites and Ophidian Eye on another's Krenko. An Aura's
      // side was read from its statics, and these have only a trigger, so
      // either side would do, and a permanent out scores no less than a
      // card in hand. `auraPolarity` now reads the trigger as an attacker's
      // Aura.
      const game = table(registry, [A, B, C], A);
      lands(game, "Island", A, 2);
      onBoard(game, "Grizzly Bears", B);
      onBoard(game, "Hill Giant", C);
      const curiosity = game.debugSpawn("Curiosity", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === curiosity),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "puts Curiosity on its own creature",
    rule: "The same Aura with a creature of ours to carry it is a card a hit.",
    position(registry) {
      const game = table(registry, [A, B, C], A);
      lands(game, "Island", A, 2);
      const bears = onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Hill Giant", C);
      const curiosity = game.debugSpawn("Curiosity", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed:
            action.type === "cast-spell" &&
            action.card === curiosity &&
            action.targets?.[0]?.kind === "object" &&
            action.targets[0].object === bears,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "takes a 'you may draw' with a full library",
    rule: "A free card is a free card while the library can spare it.",
    position(registry) {
      // The scenario above with the library whole: the reserve must not
      // turn the bot off drawing.
      const game = ascendancyAsked(registry, null);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length > 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "does not station its only blocker into a lethal crackback with a land still to play",
    rule: "A move the crackback guard marked unsafe is not the first step of a turn plan either.",
    run(weights, registry, makeBot) {
      // The bot audit's Q6 (2026-11-10): the scenario above with one thing
      // that chains. The one-move search scored stationing UNSAFE and
      // preferred passing; the turn planner, valuing its lines with no such
      // term, returned the same stationing and the Bears was tapped.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 6;
      onBoard(game, "Hearthhull, the Worldseed", A);
      const bears = onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Hill Giant", B);
      onBoard(game, "Grizzly Bears", B);
      game.debugSpawn("Forest", A, "hand");
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const home = game.state.objects[bears]?.tapped === false;
      return { passed: home, detail: home ? "the Bears stayed home" : `tapped the Bears: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  {
    name: "does not follow a plan's later steps into a lethal crackback",
    rule: "Each step of a turn plan that taps a creature of ours is checked against the swing back, as a single move is.",
    run(weights, registry, makeBot) {
      // Q6's second form: with a Memnite in hand the plan was Memnite,
      // station, station, and the later steps were replayed unchecked.
      // Stationing with the Memnite alone is fine: the Bears still blocks.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 6;
      onBoard(game, "Hearthhull, the Worldseed", A);
      const bears = onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Hill Giant", B);
      onBoard(game, "Grizzly Bears", B);
      game.debugSpawn("Memnite", A, "hand");
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const home = game.state.objects[bears]?.tapped === false;
      return { passed: home, detail: home ? "the Bears stayed home" : `tapped the Bears: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  {
    name: "keeps Murder's mana from Beast Whisperer under a lethal Shivan Dragon",
    rule: "A payoff goes first only when the search agrees: not when its mana is the answer to what kills us.",
    run(weights, registry, makeBot) {
      // The bot audit's Q7 (2026-11-10): "payoff first" returned Beast
      // Whisperer before any search because Opt was castable behind it (which
      // doesn't even trigger it), leaving one land for Murder; the Dragon
      // then killed us from 5.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 5;
      lands(game, "Forest", A, 2);
      lands(game, "Swamp", A, 2);
      lands(game, "Island", A, 1);
      const dragon = onBoard(game, "Shivan Dragon", B);
      for (const name of ["Beast Whisperer", "Opt", "Murder"]) game.debugSpawn(name, A, "hand");
      return murderKept(game, dragon, playOutTurn(game, makeBot(A, registry, weights), A, () => false));
    },
  },
  {
    name: "keeps Murder's mana from Jaddi Offshoot under a lethal Shivan Dragon",
    rule: "A landfall permanent goes before the land only when the search agrees.",
    run(weights, registry, makeBot) {
      // Q7's other rule: "landfall first" cast Jaddi Offshoot with the
      // Forest, and the Swamp played after it left two lands for Murder.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 5;
      lands(game, "Forest", A, 1);
      lands(game, "Swamp", A, 1);
      const dragon = onBoard(game, "Shivan Dragon", B);
      for (const name of ["Jaddi Offshoot", "Swamp", "Murder"]) game.debugSpawn(name, A, "hand");
      return murderKept(game, dragon, playOutTurn(game, makeBot(A, registry, weights), A, () => false));
    },
  },
  {
    name: "casts the Dragon its plan holds after Aligned Heart, not Abrade in answer to its own cast trigger",
    rule: "While a step of the turn plan resolves with more of the plan to come, its mana isn't spent in a window that can't see the plan.",
    run(weights, registry, makeBot) {
      // Read off a decision diff (2026-11-17, the bench decks' seed 2, turn
      // 30), where putting Aligned Heart before Caldera Pyremaw cost the
      // Dragon. The plan is the Heart, then the Pyremaw: all eight lands, the
      // Dragon the second spell, so the Heart's Flurry makes a Monk. But the
      // Heart goes on the stack under Monastery Mentor's trigger, two objects
      // where `holdPass` passes on one, so that window was searched: it cast
      // Abrade at the Elves in response, a second spell with no Heart out to
      // see it, and left three lands for a five-mana Dragon. This board did
      // the same before the payoff was ever moved (the search casts the Heart
      // first here by itself). Fixed: a planned step resolving with more of
      // the plan to come is passed on (`planResolving`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 4);
      lands(game, "Plains", A, 4);
      onBoard(game, "Monastery Mentor", A);
      const heart = game.debugSpawn("Aligned Heart", A, "hand");
      const dragon = game.debugSpawn("Caldera Pyremaw", A, "hand");
      game.debugSpawn("Abrade", A, "hand");
      onBoard(game, "Llanowar Elves", B);
      onBoard(game, "Sol Ring", B);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const out = (id: ObjectId): boolean => game.state.objects[id]?.zone === "battlefield";
      const casts = taken.flatMap((action) => (action.type === "cast-spell" ? [cardOf(game, action.card)] : []));
      return { passed: out(heart) && out(dragon), detail: `cast ${casts.join(", then ") || "nothing"}` };
    },
  },
  {
    name: "stations with a creature it can spare from the crackback",
    rule: "With life to spare, a creature tapped to station costs only its block: still worth Hearthhull's next band.",
    run(weights, registry, makeBot) {
      // The partner of the one above: the same board at 30 life, where the
      // swing back with nothing home is 5, nowhere near lethal.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 30;
      const hull = onBoard(game, "Hearthhull, the Worldseed", A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Hill Giant", B);
      onBoard(game, "Grizzly Bears", B);
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const stations = action.type === "activate-ability" && action.source === hull;
      return { passed: stations, detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "stations a Spacecraft up to its last threshold",
    rule: "Charge counters that reach a Spacecraft's last station threshold turn on what it holds; that's worth a tapped creature.",
    run(weights, registry, makeBot) {
      // The partner of the one above: `chargeCap` stops counting at the last
      // threshold, not before it. Hearthhull at 4 counters, a Craw Wurm to
      // carry it to 10 (8+: a 6/7 flier that turns sacrificed lands into
      // damage), nothing across the table to block.
      const game = table(registry, [A, B], A);
      const hull = onBoard(game, "Hearthhull, the Worldseed", A);
      game.state.objects[hull].counters.charge = 4;
      onBoard(game, "Craw Wurm", A);
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const stations = action.type === "activate-ability" && action.source === hull;
      return { passed: stations, detail: `chose ${describeAction(action)}` };
    },
  },
  {
    name: "does not tap every creature to station toward a band still out of reach",
    rule: "Charge counters short of a station card's threshold turn nothing on yet: not worth the last blocker with three boards about to swing.",
    run(weights, registry, makeBot) {
      // The user's Liliana game (352VY-1, 2026-12-15, turn 25): the bot
      // playing their seat tapped Jhoira (4/5), Nighthowler (4/4) and Liliana
      // for ten counters on Susur Secundi, Void Altar, which needs twelve,
      // and Millikin for mana it had no use for. With nothing left to block,
      // 26 life was 14 by its next turn; the twelfth counter came two turns
      // later and the ability was never used. `counters` pays half a point
      // for each counter however far the threshold is, a tapped blocker cost
      // `untappedCreatures`' half a point whatever it would have stopped, and
      // `tapsIntoCrackback` speaks up only when the swing back is lethal; nor
      // did anything say which creature was tapped. `blocksGivenUp` charges
      // for the attacks each one lets in, and `withTapChoices` tries each.
      const game = table(registry, [A, B, C, D], A);
      game.state.players[A].life = 26;
      const altar = onBoard(game, "Susur Secundi, Void Altar", A, true);
      const team = ["Craw Wurm", "Hill Giant", "Grizzly Bears"].map((name) => onBoard(game, name, A));
      for (const name of ["Hill Giant", "Grizzly Bears"]) onBoard(game, name, B);
      for (const name of ["Hill Giant", "Hill Giant"]) onBoard(game, name, C);
      for (const name of ["Hill Giant", "Grizzly Bears", "Grizzly Bears"]) onBoard(game, name, D);
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const bot = makeBot(A, registry, weights);
      for (let asked = 0; asked < 8; asked += 1) {
        const action = bot.act(viewOf(game, A));
        if (action.type !== "activate-ability" || action.source !== altar) break;
        game.dispatch(action);
        game.advanceUntil((s) => (s.priority.holder === A && s.zones.shared.stack.length === 0) || s.result.over);
      }
      // Played on with v2 in every seat (2026-12-16), the Wurm and the Bears
      // tapped behind the Giant cost no life, and all three cost 5.
      const charge = game.state.objects[altar].counters.charge ?? 0;
      const home = team.filter((id) => !game.state.objects[id].tapped);
      return {
        passed: home.length > 0,
        detail: `${charge} of 12 counters; home to block: ${home.map((id) => game.state.objects[id].cardName).join(", ") || "nobody"}`,
      };
    },
  },
  asked({
    name: "plays Stomping Ground over a Mountain to cast Birds of Paradise",
    rule: "With no Forest, an untapped Stomping Ground (2 life paid) is the land that casts a turn-one Birds of Paradise; a Mountain casts nothing.",
    position(registry) {
      // Reported from a live game (2026-10-07, no capture): on turn one alice
      // played a Mountain with Stomping Ground and Birds of Paradise in hand.
      // v1's `castableAfter` reads Stomping Ground as casting nothing — the
      // land stops at its "pay 2 life?" question, which it doesn't look past
      // as it does Valgavoth's Lair's colour — and v2's land search rolls the
      // turn out passing our seat, so Birds is never cast and the shock reads
      // as 2 life for nothing. Fixed: `castableAfter` looks past the shock as
      // paid, and v2 only searches lands that cast the most this turn.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      game.debugSpawn("Mountain", A, "hand");
      const ground = game.debugSpawn("Stomping Ground", A, "hand");
      for (const name of ["Birds of Paradise", "Arcane Signet", "Old Gnawbone", "Terror of the Peaks", "Frostcliff Siege", "Decanter of Endless Water"]) {
        game.debugSpawn(name, A, "hand");
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === ground,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays Wooded Foothills over a tapped Jungle Hollow to cast Birds of Paradise",
    rule: "A fetch that finds an untapped land is this turn's mana: cracked for a Forest it casts a turn-one Birds of Paradise, where a tapped land casts nothing.",
    position(registry) {
      // Reported from a live game (2026-10-07, no capture): the bots don't
      // see a fetch land that can get an untapped land as mana for this
      // turn, so they don't favour it even when it would let them cast a
      // spell that turn. Both bots rank land drops by what each casts right
      // after it's played (v1's `bestLand` via `castableAfter`, and v2 only
      // searches the lands that cast the most). A fetch makes no mana itself
      // and the look stops at the land drop, before the crack, so Wooded
      // Foothills reads as casting nothing: a tie with Jungle Hollow, and on
      // a tie `bestLand` takes the tapped land. Fixed: `castableAfterPlay`
      // looks past a free fetch's crack (`afterFetchCrack`) to the land its
      // search finds. `docs/bot-misplays.md`.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      const fetch = game.debugSpawn("Wooded Foothills", A, "hand");
      game.debugSpawn("Jungle Hollow", A, "hand");
      game.debugSpawn("Birds of Paradise", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === fetch,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["Evolving Wilds", "Forest"],
      ["Wooded Foothills", "Forest"],
      ["Evolving Wilds", "Jungle Hollow"],
    ] as const
  ).map(([fetchName, otherName]) =>
    asked({
      name: `plays ${fetchName} over ${otherName === "Forest" ? "a Forest" : `a tapped ${otherName}`} for two landfall triggers`,
      rule: "With a landfall payoff out and the mana not needed — the hand casts the same either way — a fetch land is two lands entering, itself and what it finds, where any other land is one.",
      position(registry) {
        // Reported from a live game (2026-10-08, no capture): the bot should
        // see that any fetch beats a basic when it doesn't need the mana and
        // has landfall triggers. Rampaging Baloths makes a 4/4 per land
        // entering, and the Grizzly Bears in hand casts off the five Forests
        // out whichever land is played. Every land casts the same
        // (`castableAfterPlay`), so v2 searches them all, v1's pick first —
        // and its rollouts never crack the fetch, so the second trigger
        // never shows and the lands tie: v1's `bestLand` decides. It prefers
        // a tapped land on a tie (Jungle Hollow), then the land making the
        // colours the hand wants (the Forest's green for the Bears; a fetch
        // makes none itself) — with an empty hand the fetch won only by
        // being listed first.
        const game = table(registry, [A, B, C, D], A);
        lands(game, "Forest", A, 5);
        onBoard(game, "Rampaging Baloths", A);
        const fetch = game.debugSpawn(fetchName, A, "hand");
        game.debugSpawn(otherName, A, "hand");
        game.debugSpawn("Grizzly Bears", A, "hand");
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: action.type === "play-land" && action.card === fetch,
            detail: `chose ${describeAction(action)}${action.type === "play-land" ? ` (${cardOf(game, action.card)})` : ""}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "plays a Forest over Wooded Foothills with no landfall to pay off",
    rule: "Without a landfall payoff a fetch that finds the same land buys nothing for the life it costs: the Forest.",
    position(registry) {
      // The other side of "plays Wooded Foothills over a Forest for two
      // landfall triggers": the same hand and board without Rampaging
      // Baloths. Scored with its crack (`scoreLandDrop`), the fetch is a
      // Forest for 1 life, so the Forest stays the pick.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 5);
      game.debugSpawn("Wooded Foothills", A, "hand");
      const forest = game.debugSpawn("Forest", A, "hand");
      game.debugSpawn("Grizzly Bears", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === forest,
          detail: `chose ${describeAction(action)}${action.type === "play-land" ? ` (${cardOf(game, action.card)})` : ""}`,
        }),
      };
    },
  }),
  asked({
    name: "plays a Forest for Birds of Paradise, not Evolving Wilds",
    rule: "A fetch whose land enters tapped buys nothing this turn: a Forest casts the turn-one Birds of Paradise.",
    position(registry) {
      // The other side of the Wooded Foothills fix: looking past the crack
      // finds Evolving Wilds' Forest entering tapped, so it still counts as
      // casting nothing, and the Forest that casts Birds stays the pick.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      game.debugSpawn("Evolving Wilds", A, "hand");
      const forest = game.debugSpawn("Forest", A, "hand");
      game.debugSpawn("Birds of Paradise", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === forest,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "pays a shock land's life to cast the spell it sees on top of its library",
    rule: "A card the seat can see on top of its library and may play is planned with, as a card in hand is.",
    position(registry) {
      // The turn planned after a payment left out every card of the library
      // (2026-11-16), the one the seat is looking at included, so the life
      // looked spent for nothing. Future Sight shows Rampant Growth on top;
      // with one Forest out, only an untapped Stomping Ground casts it this
      // turn. (Thought on 2026-11-15 to be why an Ur-Dragon bot left its
      // Stomping Ground tapped and then cast a Farseek: that list has no way
      // to play from the top, so that one has another cause, not yet found.)
      const game = table(registry, [A, B, C, D], A);
      onBoard(game, "Future Sight", A);
      lands(game, "Forest", A, 1);
      const growth = game.debugSpawn("Rampant Growth", A, "library");
      const library = game.state.zones.perPlayer[A].library;
      library.splice(library.indexOf(growth), 1);
      library.unshift(growth);
      const ground = game.debugSpawn("Stomping Ground", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: ground });
      if (game.state.awaiting?.kind !== "pay-life-for-untapped") {
        return { passed: false, detail: "Stomping Ground never asked to pay 2 life" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pay-life-for-untapped" && action.pay,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "lets Stomping Ground enter tapped with nothing to cast",
    rule: "A shock land's 2 life buys nothing when no spell this turn needs the land untapped.",
    position(registry) {
      // The other side of "pays 2 life for an untapped Stomping Ground": with
      // only a Craw Wurm in hand there's nothing to cast this turn.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      const ground = game.debugSpawn("Stomping Ground", A, "hand");
      game.debugSpawn("Craw Wurm", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: ground });
      if (game.state.awaiting?.kind !== "pay-life-for-untapped") {
        return { passed: false, detail: "Stomping Ground never asked to pay 2 life" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pay-life-for-untapped" && !action.pay,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays its tapped land when the untapped one casts nothing more",
    rule: "When no land drop casts anything more this turn, the land that enters tapped goes down now and the untapped one waits for a turn it matters.",
    position(registry) {
      // Reported from a live game (2026-10-05, no capture): a Temur dragons bot
      // on four lands played a Forest while holding Valgavoth's Lair, with
      // nothing in hand a fifth untapped mana could cast (Heroic Intervention
      // was castable either way). Next turn the Lair enters tapped, and Rorix
      // Bladewing's {R}{R}{R} waits a turn more. v1's `bestLand` ranks by
      // `castableAfter` (a tie here), then by pips no land on board pays —
      // the Lair's "chosen" mana counts for no colour, so the Forest's green
      // wins; nothing weighs "enters tapped". v2's land search plays v1's
      // pick first, and its rollouts pass our seat, so it ties. Worse,
      // `castableAfter` stopped at the Lair's colour choice and saw nothing
      // castable behind it. Now it answers the choice and looks past it, and
      // a land that always enters tapped wins a tie on what's castable.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 17; // alice's fifth turn
      game.state.players[A].commanderIdentity = ["U", "R", "G"];
      for (const land of ["Temple of Abandon", "Forest", "Island", "Frontier Bivouac"]) onBoard(game, land, A);
      game.debugSpawn("Forest", A, "hand");
      const lair = game.debugSpawn("Valgavoth's Lair", A, "hand");
      for (const card of [
        "Broodcaller Scourge",
        "Last March of the Ents",
        "Drakuseth, Maw of Flames",
        "Rorix Bladewing",
        "Heroic Intervention",
      ]) {
        game.debugSpawn(card, A, "hand");
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === lair,
          detail: `chose ${action.type === "play-land" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "sacrifices a tapped land to Harrow",
    rule: "A land sacrificed to a spell's cost goes tapped if one is: its mana is already spent this turn.",
    position(registry) {
      // The user's rule (2026-10-05): "spells that sacrifice lands should
      // always prioritize tapped lands". `cheapestPermanents` ranked lands by
      // value alone, so a tapped Forest and an untapped one were a tie that
      // went to the first listed.
      const game = table(registry, [A, B, C, D], A);
      for (const land of ["Forest", "Forest", "Mountain"]) onBoard(game, land, A);
      const tapped = onBoard(game, "Forest", A, true);
      game.debugSpawn("Harrow", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.sacrifice === tapped,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Explore on turn two with a land to play off it",
    rule: "Explore with a land in hand to follow it is a land down a turn early and a card back — the turn-two play, not a pass.",
    position(registry) {
      // Reported from a live game (2026-10-05, no capture): on its second turn
      // a bot with a Forest and a Mountain out, two Swamps in hand and
      // nothing else castable for two passed with Explore in hand. Explore
      // isn't a cantrip to `isCardFlow` (its additional land drop is no draw
      // or filter), so v2's search decides it, and its rollouts pass our seat
      // for the rest of the turn: the extra land is never played, and two
      // mana for one card back scored no better than passing. An extra land
      // drop now reads as card flow, so Explore is a cantrip, cast when the
      // search would pass.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5; // alice's second turn
      for (const land of ["Forest", "Mountain"]) onBoard(game, land, A);
      appendJournal(game.state, { kind: "land-played", player: A });
      const explore = game.debugSpawn("Explore", A, "hand");
      for (const card of ["Swamp", "Swamp", "Harrow", "Crop Rotation", "Grazing Gladehart", "Lifespring Druid"]) {
        game.debugSpawn(card, A, "hand");
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === explore,
          detail: `chose ${action.type === "cast-spell" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Rampant Growth on turn two, not Roiling Dragonstorm",
    rule: "On turn two a ramp spell puts a land down for every turn after, where looting two cards only sorts the hand; with a six-mana commander and a hand of four- and five-drops, ramp first.",
    position(registry) {
      // Reported from a live game (2026-10-12, room LCKCN, no capture; the
      // user's seat bot-played): on its second turn, Temple of Mystery and
      // Shivan Reef out and its land drop made, the bot cast Roiling
      // Dragonstorm (draw two, discard one) with Rampant Growth and Farseek
      // in hand, a Temur Dragons deck whose hand was Defense of the Heart,
      // Maelstrom Colossus and Scourge of Valkas. `earlyMana` counted rocks
      // and mana creatures only, so Rampant Growth's land (+2.40) lost to
      // the loot and its leftover enchantment (+2.45); a land past one per
      // land drop had counts too now, as a turn-two Arcane Signet does
      // (`docs/bot-misplays.md`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5; // alice's second turn
      // Out since turn one, so untapped: it enters tapped even when spawned.
      game.state.objects[onBoard(game, "Temple of Mystery", A)].tapped = false;
      onBoard(game, "Shivan Reef", A);
      appendJournal(game.state, { kind: "land-played", player: A });
      for (const land of ["Mountain", "Island"]) game.debugSpawn(land, A, "library");
      game.debugSpawn("Roiling Dragonstorm", A, "hand");
      const ramp = [game.debugSpawn("Rampant Growth", A, "hand"), game.debugSpawn("Farseek", A, "hand")];
      for (const card of ["Mountain", "Defense of the Heart", "Maelstrom Colossus", "Scourge of Valkas"]) {
        game.debugSpawn(card, A, "hand");
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && ramp.includes(action.card),
          detail: `chose ${action.type === "cast-spell" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Carnelian Orb of Dragonkind before Garruk's Uprising, then has mana for both",
    rule: "A mana rock that pays for itself the turn it lands is cast first when the other spell is still affordable after it: both, not one.",
    position(registry) {
      // Reported from a live game (2026-10-14, no capture; the live site
      // hadn't yet had the day's follow-up change): round four, five lands
      // untapped, Garruk's Uprising ({2}{G}) and Carnelian Orb of Dragonkind
      // ({2}{R}, taps for {R}) in hand with two Dragons too big to cast. The
      // bot cast the Uprising, leaving two mana and no Orb. The Orb first,
      // paid with the Mountains and the Forest, leaves Bivouac, Thicket and
      // the Orb itself: {2}{G}, the Uprising as well. Kept as a gate.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 13; // alice's fourth turn
      // Out for turns, so untapped: both enter tapped even when spawned.
      for (const land of ["Forest", "Mountain", "Mountain", "Frontier Bivouac", "Sheltered Thicket"]) {
        game.state.objects[onBoard(game, land, A)].tapped = false;
      }
      appendJournal(game.state, { kind: "land-played", player: A });
      const orb = game.debugSpawn("Carnelian Orb of Dragonkind", A, "hand");
      for (const card of ["Garruk's Uprising", "Balefire Dragon", "Utvara Hellkite"]) {
        game.debugSpawn(card, A, "hand");
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === orb,
          detail: `chose ${action.type === "cast-spell" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays Glacial Fortress tapped on turn one over a Mountain for nothing it would cast",
    rule: "A land letting you cast a spell is of no value if you wouldn't cast the spell with the mana.",
    position(registry) {
      // Reported from a live game (2026-10-05, no capture): on turn one a bot
      // played its untapped land over a Glacial Fortress, which enters tapped
      // with no Plains or Island out. The untapped land made Sticky Fingers
      // castable, but there was nothing of its own to enchant — so nothing
      // it would cast. The user: "A land letting you cast a spell is of no
      // value if you wouldn't cast the spell if you had the mana."
      // `castableAfter` counted every castable spell, and the tie-break on a
      // tapped land skipped check lands, whose tapped-ness is a condition.
      // Now it counts what v1 would cast (`wouldCast`) and reads a check
      // land's condition on the board as it is (`entersTapped`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      onBoard(game, "Grizzly Bears", B);
      game.debugSpawn("Mountain", A, "hand");
      const fortress = game.debugSpawn("Glacial Fortress", A, "hand");
      game.debugSpawn("Sticky Fingers", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === fortress,
          detail: `chose ${action.type === "play-land" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays Necroblossom Snarl while the Forest it reveals is still in hand",
    rule: "A land that enters untapped now and won't once the other lands in hand are down is the one to play first.",
    position(registry) {
      // The user's question (2026-12-11), probed on built boards: the land
      // pick read this turn alone, so the Forest and the Snarl, each casting
      // Llanowar Elves, were told apart by hand order. The Forest first, and
      // the Snarl has nothing to reveal on turn two: it enters tapped, and
      // Centaur Courser waits a turn (`untappedEntryLapses`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      game.debugSpawn("Forest", A, "hand");
      const snarl = game.debugSpawn("Necroblossom Snarl", A, "hand");
      game.debugSpawn("Llanowar Elves", A, "hand");
      game.debugSpawn("Centaur Courser", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === snarl,
          detail: `chose ${action.type === "play-land" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays Blooming Marsh on turn one, ahead of three Forests",
    rule: "A land that enters untapped now and won't once the other lands in hand are down is the one to play first.",
    position(registry) {
      // The same question's other board: a fast land enters tapped as the
      // fourth land. Three Forests listed first went down first, the Marsh
      // fourth and tapped, and Rumbling Baloth missed turn four.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      for (let i = 0; i < 3; i += 1) game.debugSpawn("Forest", A, "hand");
      const marsh = game.debugSpawn("Blooming Marsh", A, "hand");
      game.debugSpawn("Grizzly Bears", A, "hand");
      game.debugSpawn("Centaur Courser", A, "hand");
      game.debugSpawn("Rumbling Baloth", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === marsh,
          detail: `chose ${action.type === "play-land" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays a land that makes mana before Dark Depths",
    rule: "A land that gives no mana waits while another land in hand does: played first, it is a land drop's mana lost on every turn after.",
    position(registry) {
      // A random-deck game (pod random:117-120, seed 1, turn 4): Dark Depths
      // on turn one over Forest and Cavern of Souls, one mana on turn two,
      // and Guardian Gladewalker a turn late. Nothing was castable either way,
      // so the three lands tied on reach and v2's search scored them: a land
      // is a land to the evaluation, mana or none (`landMakesMana`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      game.debugSpawn("Cavern of Souls", A, "hand");
      const depths = game.debugSpawn("Dark Depths", A, "hand");
      game.debugSpawn("Forest", A, "hand");
      game.debugSpawn("Guardian Gladewalker", A, "hand");
      game.debugSpawn("Return to Nature", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card !== depths,
          detail: `chose ${action.type === "play-land" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "names a colour its deck plays for Valgavoth's Lair",
    rule: "A land that taps for one chosen colour names a colour the deck's own spells need, never one outside its colour identity.",
    position(registry) {
      // Reported from a live game (2026-10-05, no capture): a Temur bot named
      // white for Valgavoth's Lair. The choice is asked as a
      // "choose-creature-type" over the five colours, whose suggestions are
      // only computed for the creature-type catalog, so every controller
      // answered `suggested[0] ?? options[0]` — white, always. v1 now names
      // a colour with `colorToName` (`land-colors.ts`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 17;
      const commander = onBoard(game, "Eshki, Temur's Roar", A);
      game.state.objects[commander].isCommander = true;
      game.state.players[A].commanderIdentity = ["U", "R", "G"];
      for (const land of ["Forest", "Island"]) onBoard(game, land, A);
      game.debugSpawn("Rorix Bladewing", A, "hand");
      game.debugSpawn("Drakuseth, Maw of Flames", A, "hand");
      const lair = game.debugSpawn("Valgavoth's Lair", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: lair });
      if (game.state.awaiting?.kind !== "choose-creature-type") {
        return { passed: false, detail: "Valgavoth's Lair never asked for a colour" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          // Red: the hand's two dragons want {R}{R}{R} and nothing on board makes it.
          passed: action.type === "choose-creature-type" && action.creatureType === "R",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Jaddi Offshoot before its land drop",
    rule: "A landfall creature castable without the land drop goes first, so the land triggers it.",
    position(registry) {
      // Reported from a live game (2026-10-04, no capture): on turn 2 a bot
      // played a Swamp and then Jaddi Offshoot, when casting the Offshoot off
      // its Forest first would have gained a life from the Swamp's landfall.
      // Both bots played a land before anything else; a landfall permanent
      // castable now goes first since (`isLandfallPermanent`).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5;
      lands(game, "Forest", A, 1);
      game.debugSpawn("Swamp", A, "hand");
      const offshoot = game.debugSpawn("Jaddi Offshoot", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === offshoot,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Nissa, Resurgent Animist before the fetch land it will crack",
    rule: "A landfall creature castable without the land drop goes first, however long the turn's plan is.",
    position(registry) {
      // Reported from a live game (2026-12-28, kept game YUBYH-1 turn 15):
      // Korvold's seat played Windswept Heath, cast Nissa and cracked the
      // Heath, one landfall where Nissa first makes two, and the second finds
      // an Elf or Elemental card. The planner's simulations ran out before any
      // line that cast her first had gone past the land, and the land-first
      // line stood (`planLines`, "a landfall permanent ahead of the lands").
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 13;
      for (const land of ["Cinder Glade", "Sulfurous Springs", "Ziatora's Proving Ground", "Swamp"])
        game.state.objects[onBoard(game, land, A)].tapped = false; // two of them enter tapped
      // The hand in its order in that game: another found the line in time.
      for (const name of ["Springbloom Druid", "Multani, Yavimaya's Avatar", "Exploration Broodship"]) game.debugSpawn(name, A, "hand");
      const nissa = game.debugSpawn("Nissa, Resurgent Animist", A, "hand");
      for (const name of ["Blasphemous Act", "Windswept Heath", "Dryad of the Ilysian Grove"]) game.debugSpawn(name, A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === nissa,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "brings Avenger of Zendikar back through Conduit of Worlds before its land drop",
    rule: "A landfall creature goes before the land however it comes: cast from the graveyard as from the hand.",
    position(registry) {
      // Reported from a live game (2026-12-28, kept game 36GX2-1 turn 44: "played
      // Avenger of Zendikar using Conduit of Worlds then played their land for
      // turn to get the buff, instead playing a Forest first"): twelve Plants
      // without a counter, where eleven with one were there, and as many more
      // on the Plants already out. The land waited only for a landfall
      // permanent cast from the hand (`bringsLandfall`).
      const game = table(registry, [A, B, C, D], A);
      onBoard(game, "Conduit of Worlds", A);
      lands(game, "Forest", A, 8);
      game.debugSpawn("Avenger of Zendikar", A, "graveyard");
      game.debugSpawn("Forest", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && game.state.objects[action.source]?.cardName === "Conduit of Worlds",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "fetches two different basics when every colour is covered",
    rule: "A search for two basic lands takes two colours, not two of one.",
    position(registry) {
      // Captured from a live game (2026-10-04, D8YAV turn 10): Encroaching
      // Dragonstorm found two Forests for a Temur deck with Command Tower out.
      // Every colour already had a source, so nothing ranked above library
      // order (`newColorsFirst` now spreads by sources).
      const game = table(registry, [A, B], A);
      game.state.players[A].commanderIdentity = ["U", "R", "G"];
      onBoard(game, "Forest", A);
      onBoard(game, "Command Tower", A);
      lands(game, "Forest", A, 3);
      const library = game.state.zones.perPlayer[A].library;
      // The search offers the library in order: two Forests first.
      for (const name of ["Mountain", "Island"]) {
        const id = game.debugSpawn(name, A, "library");
        library.splice(library.indexOf(id), 1);
        library.push(id);
      }
      const storm = game.debugSpawn("Encroaching Dragonstorm", A, "battlefield", { announceEntry: true });
      void storm;
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") {
        return { passed: false, detail: "Encroaching Dragonstorm never asked for lands" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const chosen = action.type === "choose-from-zone" ? action.chosen : [];
          const names = chosen.map((id) => cardOf(game, id));
          return {
            passed: chosen.length === 2 && new Set(names).size === 2,
            detail: `took ${names.join(", ") || "nothing"}`,
          };
        },
      };
    },
  }),
  asked({
    name: "imprints a card on Chrome Mox",
    rule: "A Chrome Mox with nothing imprinted makes no mana: once it's cast, a card goes under it.",
    position(registry) {
      // Reported from a live game (2026-11-23): a bot "played a Chrome Mox
      // without imprinting anything". The board wasn't given; this is the
      // Ur-Dragon deck that runs one, early, with spells it can't cast yet.
      // v2 searches the choice (`choose-from-zone`'s candidates, the empty
      // one first), and the evaluation read the Mox's mana from its
      // definition: an empty one was the same mana rock as an imprinted one,
      // and kept the card in hand besides. Now its mana counts only with a
      // coloured card under it (`bot/linked-mana.ts`), and v1 offers the
      // hand's least useful coloured card.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5; // alice's second turn
      game.state.players[A].commanderIdentity = ["W", "U", "B", "R", "G"];
      onBoard(game, "Command Tower", A);
      onBoard(game, "Badlands", A);
      for (const name of ["Bayou", "Cyclonic Rift", "Beast Within", "Ancient Copper Dragon", "Eternal Witness", "Dragon Tempest"]) {
        game.debugSpawn(name, A, "hand");
      }
      game.debugSpawn("Chrome Mox", A, "battlefield", { announceEntry: true });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") {
        return { passed: false, detail: "Chrome Mox never asked for a card to imprint" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const chosen = action.type === "choose-from-zone" ? action.chosen : [];
          return {
            passed: chosen.length === 1,
            detail: `imprinted ${chosen.map((id) => cardOf(game, id)).join(", ") || "nothing"}`,
          };
        },
      };
    },
  }),
  asked({
    name: "keeps its life rather than swap 40 for a 0/40 Tree of Redemption",
    rule: "Toughness past anything on the table that could hit it is worth nothing more.",
    position(registry) {
      // Captured from a live game (2026-10-04, HB5MR turn 18): at 40 life bob
      // swapped his life with Tree of Redemption's 13 toughness — down to 13
      // for a 0/40 wall. Toughness counted without a ceiling outscored the
      // 27 life (`TOUGHNESS_CAP` in `features.ts`).
      const game = table(registry, [A, B, C, D], A);
      for (const player of [A, B, C, D]) game.state.players[player].life = 40;
      const tree = onBoard(game, "Tree of Redemption", A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === tree),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Beast Within for the Dragon's controller's turn",
    rule: "Removal that hands its target's controller a token waits for their turn, when the token can't attack.",
    position(registry) {
      // Captured from a live game (2026-10-04, D8YAV turn 15): alice cast
      // Beast Within on dave's Nesting Dragon in her own main phase, so
      // dave's 3/3 Beast was ready for his turn (`holdsCompensationFor`).
      const game = table(registry, [A, B, C, D], A);
      for (const player of [A, B, C, D]) game.state.players[player].life = 40;
      lands(game, "Forest", A, 3);
      lands(game, "Mountain", D, 5);
      const within = game.debugSpawn("Beast Within", A, "hand");
      onBoard(game, "Nesting Dragon", D);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === within),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "fetches the colour it can't make yet",
    rule: "A land search takes a land of a missing colour over another of one it has.",
    position(registry) {
      // A blue-green deck with only Forests out: Rampant Growth's basic land
      // should be the Island. Both bots took the first land offered, and the
      // evaluation counts lands, not their colours, so v2's search tied.
      const game = table(registry, [A, B], A);
      game.state.players[A].commanderIdentity = ["U", "G"];
      lands(game, "Forest", A, 3);
      const library = game.state.zones.perPlayer[A].library;
      const island = game.debugSpawn("Island", A, "library");
      // To the bottom: library order is the order a search offers cards in.
      library.splice(library.indexOf(island), 1);
      library.push(island);
      const growth = game.debugSpawn("Rampant Growth", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: growth, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") {
        return { passed: false, detail: "Rampant Growth never asked for a land" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const chosen = action.type === "choose-from-zone" ? action.chosen : [];
          return {
            passed: chosen.length === 1 && chosen[0] === island,
            detail: `took ${chosen.map((id) => cardOf(game, id)).join(", ") || "nothing"}`,
          };
        },
      };
    },
  }),
  asked({
    name: "hands Tasigur's controller the weaker card",
    rule: "A card chosen for an opponent is the one least useful to them.",
    position(registry) {
      // Alice activates Tasigur, the Golden Fang, and Bob picks which nonland
      // card in her graveyard she gets back. Both bots ranked the cards as
      // their own pick (graveyard order here), so they handed her the Craw
      // Wurm she can cast next turn rather than the Grizzly Bears.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 6);
      const tasigur = onBoard(game, "Tasigur, the Golden Fang", A);
      const wurm = game.debugSpawn("Craw Wurm", A, "graveyard");
      const bears = game.debugSpawn("Grizzly Bears", A, "graveyard");
      game.dispatch({ type: "activate-ability", player: A, source: tasigur, abilityIndex: 0, targets: [] });
      game.advanceUntil(
        (s) => (s.awaiting?.kind === "choose-from-zone" && s.awaiting.player === B) || s.result.over,
      );
      if (game.state.awaiting?.kind !== "choose-from-zone" || game.state.awaiting.player !== B) {
        return { passed: false, detail: "bob was never asked to choose Alice's card" };
      }
      return {
        game,
        player: B,
        judge(action) {
          const chosen = action.type === "choose-from-zone" ? action.chosen : [];
          return {
            passed: chosen.length === 1 && chosen[0] === bears && !chosen.includes(wurm),
            detail: `handed back ${chosen.map((id) => cardOf(game, id)).join(", ") || "nothing"}`,
          };
        },
      };
    },
  }),
  asked({
    name: "holds Transcendent Dragon with nothing to counter",
    rule: "A creature that counters a spell as it enters waits for an opponent's spell.",
    position(registry) {
      // Cast into an empty stack its trigger has no target and is removed
      // (rule 603.3d): a six-mana 4/3 flyer, where held it's a Counterspell
      // with a body. The body alone outscores the card in hand, so v2 cast it.
      const game = table(registry, [A, B], A);
      lands(game, "Island", A, 6);
      const dragon = game.debugSpawn("Transcendent Dragon", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === dragon),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "flashes in Transcendent Dragon to counter an opponent's spell",
    rule: "The held Dragon comes down in answer to a spell worth countering.",
    position(registry) {
      // The other half of holding it: an opponent's Craw Wurm on the stack is
      // what the Dragon was kept for.
      const game = table(registry, [A, B], B);
      lands(game, "Island", A, 6);
      lands(game, "Forest", B, 6);
      const dragon = game.debugSpawn("Transcendent Dragon", A, "hand");
      castAndPassTo(game, B, game.debugSpawn("Craw Wurm", B, "hand"), A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === dragon,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "Teval mills itself, not an opponent",
    rule: "A self-mill commander's deck aims a mill at its own library (deck-bias.ts).",
    position(registry) {
      // The mirror of the scenario above, and the first deck bias: Sultai
      // Arisen wants its own graveyard full. Without the bias, Hedron Crab's
      // landfall trigger goes at an opponent like anyone else's.
      const game = landfallMill(registry, 3);
      if (!(game instanceof Game)) return game;
      return {
        game,
        player: A,
        judge(action) {
          const target = action.type === "choose-targets" ? action.targets[0] : undefined;
          return {
            passed: target?.kind === "player" && target.player === A,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "Teval stops milling itself near an empty library",
    rule: "A self-mill bias never mills its own deck out: at 12 cards, the Crab hits an opponent.",
    position(registry) {
      // The bias's `libraryDanger`: the polarity alone says "mill yourself"
      // whatever is left, and v1 does; v2's own-feature weights price the
      // last fifteen cards of the library.
      const game = landfallMill(registry, 3, 12);
      if (!(game instanceof Game)) return game;
      return {
        game,
        player: A,
        judge(action) {
          const target = action.type === "choose-targets" ? action.targets[0] : undefined;
          return {
            passed: target?.kind === "player" && target.player !== A,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  // The First Sliver's bias (`deck-bias.ts`): pbToast's guide to his own
  // deck, point by point. Each of these fails with its part of the entry
  // taken out, but for "is recast for a Vortex back in its library", which
  // holds the entry's `commanderTax` to what it is for.
  asked({
    name: "The First Sliver keeps four lands and three five-drops",
    rule: "A deck of lands and five-drops keeps on its lands: four of them is the hand it wants.",
    position: (registry) =>
      // The first hand of the first game watched (seed 1), thrown back by
      // the shared policy for having no early plays, twice over.
      openingHand(
        registry,
        ["Scrubland", "Polluted Delta", "Steam Vents", "Bayou", "Worf, Still Not Merry", "Sludge Monster", "Kazuul, Tyrant of the Cliffs"],
        true,
        { free: true, commander: "The First Sliver" },
      ),
  }),
  asked({
    name: "The First Sliver throws back three lands at six cards",
    rule: "Its builder's rule is four lands or more, a card down as much as at seven.",
    position: (registry) =>
      openingHand(
        registry,
        ["Scrubland", "Steam Vents", "Bayou", "Worf, Still Not Merry", "Sludge Monster", "Kazuul, Tyrant of the Cliffs", "Baneslayer Angel"],
        false,
        { taken: 2, free: true, commander: "The First Sliver" },
      ),
  }),
  asked({
    name: "The First Sliver isn't recast with its Vortex out",
    rule: "The commander is cast for its cascade: with Monstrous Vortex out, another creature is cast and the tax kept down.",
    position(registry) {
      // Seven mana pays for the commander a second time or for the Angel.
      // The shared evaluation takes the 7/7 commander.
      const game = firstSliver(registry, 7, 1);
      onBoard(game, "Monstrous Vortex", A);
      game.debugSpawn("Baneslayer Angel", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: castName(game, action) === "Baneslayer Angel",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "The First Sliver is recast for a Vortex back in its library",
    rule: "A Vortex in the library is one the commander's cascade finds: the recast is worth its tax.",
    position(registry) {
      const game = firstSliver(registry, 7, 1);
      game.debugSpawn("Monstrous Vortex", A, "library");
      game.debugSpawn("Baneslayer Angel", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: castName(game, action) === "The First Sliver",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "The First Sliver's Mistveil Plains puts its Vortex back",
    rule: "A Vortex in the graveyard goes under the library, where the commander's cascade finds it.",
    position(registry) {
      const game = firstSliver(registry, 2, 1);
      // It enters tapped; this one has been there a turn.
      const plains = onBoard(game, "Mistveil Plains", A);
      game.state.objects[plains].tapped = false;
      // Two white permanents, which the Plains asks for.
      onBoard(game, "Baneslayer Angel", A);
      onBoard(game, "Sigarda, Host of Herons", A);
      for (const name of ["Sludge Monster", "Ridgescale Tusker", "Sandworm"]) game.debugSpawn(name, A, "graveyard");
      const vortex = game.debugSpawn("Monstrous Vortex", A, "graveyard");
      game.debugSpawn("Railway Brawler", A, "graveyard");
      return {
        game,
        player: A,
        judge(action) {
          const target = action.type === "activate-ability" && action.source === plains ? action.targets?.[0] : undefined;
          return {
            passed: target?.kind === "object" && target.object === vortex,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "The First Sliver channels Colossal Skyturtle for its Vortex",
    rule: "A card that brings the Vortex back is spent on it.",
    position(registry) {
      const game = firstSliver(registry, 3, 1);
      const turtle = game.debugSpawn("Colossal Skyturtle", A, "hand");
      for (const name of ["Sludge Monster", "Ridgescale Tusker"]) game.debugSpawn(name, A, "graveyard");
      const vortex = game.debugSpawn("Monstrous Vortex", A, "graveyard");
      return {
        game,
        player: A,
        judge(action) {
          const target = action.type === "activate-ability" && action.source === turtle ? action.targets?.[0] : undefined;
          return {
            passed: target?.kind === "object" && target.object === vortex,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "The First Sliver holds Astelli Reclaimer while another creature will do",
    rule: "What brings the Vortex back stays in hand: the other five-drop is cast.",
    position(registry) {
      // The Reclaimer is the better body (a 5/4 flier beside a 5/3
      // trampler), and entering with nothing to return it is only that.
      const game = firstSliver(registry, 5, 1);
      onBoard(game, "Monstrous Vortex", A);
      game.debugSpawn("Astelli Reclaimer", A, "hand");
      game.debugSpawn("Nylea's Forerunner", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: castName(game, action) === "Nylea's Forerunner",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "The First Sliver fetches Mistveil Plains",
    rule: "A fetch land finds the land that puts the Vortex back, when tapped costs it nothing this turn.",
    position(registry) {
      const game = firstSliver(registry, 2, 1);
      const strand = onBoard(game, "Flooded Strand", A);
      const mistveil = game.debugSpawn("Mistveil Plains", A, "library");
      for (const name of ["Tundra", "Plains", "Island", "Hallowed Fountain"]) game.debugSpawn(name, A, "library");
      game.dispatch({ type: "activate-ability", player: A, source: strand, abilityIndex: 0 });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") {
        return { passed: false, detail: "the fetch land never searched" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-from-zone" && action.chosen.length === 1 && action.chosen[0] === mistveil,
          detail:
            action.type === "choose-from-zone"
              ? `found ${action.chosen.map((id) => game.state.objects[id]?.cardName).join(", ") || "nothing"}`
              : describeAction(action),
        }),
      };
    },
  }),
  asked({
    name: "The First Sliver's Necron Deathmark mills itself",
    rule: "The deck brings back what lands in its graveyard: its mill is aimed at its own library.",
    position(registry) {
      const game = firstSliver(registry, 5, 1);
      onBoard(game, "Craw Wurm", B);
      const deathmark = game.debugSpawn("Necron Deathmark", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: deathmark, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-targets") {
        return { passed: false, detail: "the Deathmark's trigger never asked for its targets" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const milled = action.type === "choose-targets" ? action.targets.find((t) => t?.kind === "player") : undefined;
          return {
            passed: milled?.kind === "player" && milled.player === A,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "removal takes the leader's threat first",
    rule: "Two equal threats: the one on the leading board dies.",
    position(registry) {
      // The counterweight to "kills a trailing player's threat" below: caring
      // more about the players behind must not stop the bot pressing the one
      // ahead.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      lands(game, "Forest", B, 8);
      onBoard(game, "Grizzly Bears", B);
      const leaders = onBoard(game, "Craw Wurm", B);
      lands(game, "Forest", C, 3);
      onBoard(game, "Craw Wurm", C);
      lands(game, "Forest", D, 3);
      game.debugSpawn("Ruinous Path", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === leaders,
            detail: `killed ${cardOf(game, hit)}`,
          };
        },
      };
    },
  }),

  // --- tuned to (step 8): training scenarios the weights now get right ---
  asked({
    name: "kills the commander one hit from lethal commander damage",
    rule: "A commander that has dealt 18 of 21 is the threat, whatever else is bigger.",
    position(registry) {
      // At `commanderOnBoard: 0` v2 killed the bigger Craw Wurm: nothing in the
      // evaluation looks at what the next attack would do, and
      // `commanderDamage` counts damage already taken, which killing the
      // commander doesn't undo. Pricing a commander on the battlefield above
      // its body is the lever `bot:fit-scenarios` found.
      const game = table(registry, [A, B], A);
      lands(game, "Swamp", A, 3);
      const commander = onBoard(game, "Anafenza, the Foremost", B);
      game.state.objects[commander].isCommander = true;
      onBoard(game, "Craw Wurm", B);
      game.state.players[A].commanderDamageTaken = { [commander]: 18 };
      game.debugSpawn("Murder", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === commander,
            detail: `killed ${cardOf(game, hit)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "discards its extra land, not its bomb",
    rule: "With ten lands out, the land in hand is the card to lose.",
    position(registry) {
      // At `handManaValue: 0` every choice scored the same — `hand` prices a
      // Forest in hand like a Craw Wurm — and the tie went to v1's answer, the
      // front of the hand. A twentieth of a point per mana value breaks it.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 10);
      game.debugSpawn("Craw Wurm", A, "hand");
      game.debugSpawn("Grizzly Bears", A, "hand");
      const forest = game.debugSpawn("Forest", A, "hand");
      game.debugApplyEffect(B, { kind: "discard", target: 0, amount: 1 }, [
        { kind: "player", player: A },
      ]);
      if (game.state.awaiting?.kind !== "discard") {
        return { passed: false, detail: "the discard never asked" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed:
            action.type === "discard" && action.cards.length === 1 && action.cards[0] === forest,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "kills a trailing player's threat when the leader has none",
    rule: "The only creature on the table is worth a removal spell, whoever controls it.",
    position(registry) {
      // Bob leads on lands and cards, carol has the table's only creature. A
      // trailing opponent's score is averaged with the other trailing one's
      // and counted at `otherOpponents`; at 0.25 carol's Wurm was worth an
      // eighth of bob's, and v2 held its Murder. At 0.5 it kills the Wurm,
      // and "removal takes the leader's threat first" still holds. See
      // BACKLOG, "Removal only for the leader".
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      lands(game, "Forest", B, 9);
      for (let i = 0; i < 6; i += 1) game.debugSpawn("Forest", B, "hand");
      lands(game, "Forest", C, 3);
      const wurm = onBoard(game, "Craw Wurm", C);
      lands(game, "Forest", D, 3);
      game.debugSpawn("Ruinous Path", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === wurm,
            detail:
              action.type === "cast-spell"
                ? `killed ${cardOf(game, hit)}`
                : `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),

  asked({
    name: "kills the creature attacking it, not the leader's",
    rule: "A trailing player's creature swinging at us is the threat, over the leader's twin at home.",
    position(registry) {
      // BACKLOG, "Removal only for the leader": the evaluation weighed a
      // player's board by where they stand — the leader at `opponent`, the
      // rest averaged at `otherOpponents` — and nothing in it asked whose
      // creatures are pointed at us, so v2 killed bob's Wurm and took six.
      // Carol trails and attacks alice with a Craw Wurm; bob leads with the
      // same Wurm at home. Fixed by `threat` (1.0), from who attacked whom.
      const game = table(registry, [A, B, C, D], C);
      lands(game, "Swamp", A, 3);
      lands(game, "Forest", B, 9);
      for (let i = 0; i < 6; i += 1) game.debugSpawn("Forest", B, "hand");
      onBoard(game, "Craw Wurm", B);
      lands(game, "Forest", C, 3);
      const attacker = onBoard(game, "Craw Wurm", C);
      lands(game, "Forest", D, 3);
      game.debugSpawn("Murder", A, "hand");
      game.state.players[A].life = 20;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers");
      game.dispatch({ type: "declare-attackers", player: C, attackers: [{ attacker, defender: A }] });
      game.advanceUntil((s) => s.priority.holder === A);
      if (game.state.objects[attacker].attacking !== A) {
        return { passed: false, detail: "carol's Wurm never attacked" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === attacker,
            detail:
              action.type === "cast-spell"
                ? `killed ${cardOf(game, hit)}`
                : `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),

  asked({
    name: "puts Vow of Duty on the creature attacking it",
    rule: "A creature that can't attack us is no threat to us, however big.",
    position(registry) {
      // `threat` counted every creature able to attack, so Vow of Duty's
      // +2/+2 read as more threat and v2 stopped casting it on an
      // opponent's creature. It now asks the attack rules who the creature
      // could attack next turn (`playersAttackableNextTurn`). Carol's Craw
      // Wurm attacked alice last round; bob's twin never has.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 3);
      onBoard(game, "Craw Wurm", B);
      const attacker = onBoard(game, "Craw Wurm", C);
      game.debugSpawn("Vow of Duty", A, "hand");
      game.state.players[A].life = 20;
      game.state.players[A].lastAttackedBy = { [C]: game.state.turn.number - 1 };
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return {
            passed: action.type === "cast-spell" && hit === attacker,
            detail:
              action.type === "cast-spell"
                ? `enchanted ${cardOf(game, hit)}`
                : `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),

  asked({
    name: "spends a Treasure on Sol Ring",
    rule: "A one-shot Treasure for a Sol Ring is a trade up: two mana every turn after.",
    position(registry) {
      // From the behaviour sweep (seed 20): lands tapped, a Treasure the only
      // mana, and v2 held Sol Ring three turns running with Rorix Bladewing
      // stuck in hand. A Treasure counted as a full permanent, like the Ring.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 4);
      for (const id of game.state.zones.shared.battlefield) {
        if (game.state.objects[id]?.controller === A) game.state.objects[id].tapped = true;
      }
      // A token, as one made in play is: `debugSpawn` makes a card.
      game.state.objects[onBoard(game, "Treasure Token", A)].isToken = true;
      const ring = game.debugSpawn("Sol Ring", A, "hand");
      game.debugSpawn("Rorix Bladewing", A, "hand");
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === ring,
          detail: `chose ${describeAction(action)}`,
        }),

  // --- training: right answers the shipped weights get wrong ----------------
      };
    },
  }),
  // --- blocks ----------------------------------------------------------------
  asked({
    name: "makes a free block",
    rule: "A blocker that kills its attacker and survives blocks it.",
    position(registry) {
      const game = table(registry, [A, B], B);
      const courser = onBoard(game, "Centaur Courser", A);
      const bears = onBoard(game, "Grizzly Bears", B);
      const failed = bobAttacks(game, [bears]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: blocksOf(action)?.some((b) => b.blocker === courser && b.attacker === bears) === true,
          detail: `facing a 2/2 with a 3/3, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "blocks the attacker it can kill",
    rule: "One blocker against a 2/2 and a 6/4, at a healthy life total, eats the 2/2.",
    position(registry) {
      const game = table(registry, [A, B], B);
      const courser = onBoard(game, "Centaur Courser", A);
      const bears = onBoard(game, "Grizzly Bears", B);
      const wurm = onBoard(game, "Craw Wurm", B);
      const failed = bobAttacks(game, [bears, wurm]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge(action) {
          const blocks = blocksOf(action);
          return {
            passed: blocks?.length === 1 && blocks[0].blocker === courser && blocks[0].attacker === bears,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "does not block a deathtouch attacker with its best creature",
    rule: "A 6/4 isn't traded for a 1/1 deathtouch Rat to save one life at 40.",
    position(registry) {
      const game = table(registry, [A, B], B);
      onBoard(game, "Craw Wurm", A);
      const rats = onBoard(game, "Typhoid Rats", B);
      const failed = bobAttacks(game, [rats]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: blocksOf(action)?.length === 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "blocks a big attacker with a deathtouch creature",
    rule: "A 1/1 deathtouch Rat trades up for an attacking 6/4.",
    position(registry) {
      const game = table(registry, [A, B], B);
      const rats = onBoard(game, "Typhoid Rats", A);
      const wurm = onBoard(game, "Craw Wurm", B);
      const failed = bobAttacks(game, [wurm]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: blocksOf(action)?.some((b) => b.blocker === rats && b.attacker === wurm) === true,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),

  asked({
    name: "double-blocks to kill a bigger attacker",
    rule: "Two 3/3s block a 4/4 together: one dies, and so does the 4/4.",
    position(registry) {
      // Blocks were added one at a time, and either 3/3 alone is just a
      // creature lost, so the climb never reached the pair.
      const game = table(registry, [A, B], B);
      onBoard(game, "Centaur Courser", A);
      onBoard(game, "Centaur Courser", A);
      const baloth = onBoard(game, "Rumbling Baloth", B);
      const failed = bobAttacks(game, [baloth]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: blocksOf(action)?.filter((b) => b.attacker === baloth).length === 2,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "flashes in Ambush Viper to block an attacker",
    rule: "A flash deathtouch creature comes down after attacks, in front of the biggest.",
    position(registry) {
      const game = table(registry, [A, B], B);
      lands(game, "Forest", A, 2);
      const viper = game.debugSpawn("Ambush Viper", A, "hand");
      const wurm = onBoard(game, "Craw Wurm", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: wurm, defender: A }] });
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      if (game.state.turn.step !== "declare-attackers") {
        return { passed: false, detail: `reached ${game.state.turn.step}, not the attack` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === viper,
          detail: `with a 6/4 attacking, chose ${describeAction(action)}`,
        }),
      };
    },
  }),

  // --- planeswalkers ---------------------------------------------------------
  {
    name: "attacks an undefended planeswalker",
    rule: "At a four-player table, a 3/3 kills an unprotected Garruk rather than chip a player at 40.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B, C, D], A);
      for (const p of [A, B, C, D]) game.state.players[p].life = 40;
      onBoard(game, "Centaur Courser", A);
      const garruk = onBoard(game, "Garruk Wildspeaker", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 1 && attackers[0].defender === garruk,
        detail: `attacked ${attackers.map((d) => cardOf(game, d.defender as ObjectId)).join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "takes lethal on the player over their planeswalker",
    rule: "Two 3/3s at a player on 6 win; at Garruk they don't.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B], A);
      onBoard(game, "Centaur Courser", A);
      onBoard(game, "Centaur Courser", A);
      onBoard(game, "Garruk Wildspeaker", B);
      game.state.players[B].life = 6;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 2 && attackers.every((d) => d.defender === B),
        detail: `attacked ${attackers.map((d) => String(d.defender)).join(", ") || "nothing"}`,
      };
    },
  },
  asked({
    name: "bolts a planeswalker",
    rule: "Three damage kills a three-loyalty Garruk; at 40 life the player can wait.",
    position(registry) {
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 40;
      onBoard(game, "Mountain", A);
      const garruk = onBoard(game, "Garruk Wildspeaker", B);
      game.debugSpawn("Lightning Bolt", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && firstTarget(action) === garruk,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "Garruk overruns for lethal",
    rule: "Garruk's -4 on three 2/2s is fifteen trampling damage at a player on 12.",
    position(registry) {
      const game = table(registry, [A, B], A);
      const garruk = onBoard(game, "Garruk Wildspeaker", A);
      game.state.objects[garruk].counters.loyalty = 4;
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", A);
      game.state.players[B].life = 12;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === garruk && action.abilityIndex === 2,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "Elspeth wipes the big creatures",
    rule: "Facing three 6/4s, Elspeth, Sun's Champion's -3 destroys them.",
    position(registry) {
      const game = table(registry, [A, B], A);
      const elspeth = onBoard(game, "Elspeth, Sun's Champion", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Craw Wurm", B);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === elspeth && action.abilityIndex === 1,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "blocks to protect its planeswalker",
    rule: "A free block on the creature attacking our Garruk.",
    position(registry) {
      const game = table(registry, [A, B], B);
      const garruk = onBoard(game, "Garruk Wildspeaker", A);
      const courser = onBoard(game, "Centaur Courser", A);
      const bears = onBoard(game, "Grizzly Bears", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: bears, defender: garruk }] });
      game.advanceUntil((s) => (s.awaiting?.kind === "blockers" && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "blockers") return { passed: false, detail: "alice was never asked to block" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: blocksOf(action)?.some((b) => b.blocker === courser && b.attacker === bears) === true,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "chumps the 2/2 at 9 life, among five Rat tokens whose deaths drain it",
    rule: "A block is ranked by what the life it saves is worth, and five tokens alike are one attacker to try: at 9 life with 8 coming, the creature in front of the 2/2 is the block.",
    position(registry) {
      // An EDHREC Bracket 1 average deck, 2026-12-19 (Flubs, the Fool among
      // three precons, seed 3, the work clock, turn 35; `bot:watch … --turns
      // 33-35`): at 9 life, with 31 creatures untapped, it blocked nothing of
      // a Morbid Opportunist, five Rat tokens and a Chittering Witch, went to
      // 1 and died to the next point of Bastion of Remembrance. A round of the
      // climb simulates its eight likeliest moves, and all eight were a Scute
      // Swarm traded for a Rat, each a point of drain for the point of damage
      // it stopped; the chump on the Witch was 43 points better and untried.
      // As there, what comes at us is myriad's copies (Legion Loyalty), gone
      // at the end of combat: killing one gains nothing and drains a point.
      const game = table(registry, [A, B, C], B);
      game.state.players[A].life = 9;
      for (let i = 0; i < 8; i += 1) onBoard(game, "Scute Swarm", A);
      // The two 2/1s of that board: each kills the Witch and dies, which the
      // arithmetic ranked first of the blocks on her.
      onBoard(game, "Lotus Cobra", A);
      onBoard(game, "Containment Construct", A);
      onBoard(game, "Bastion of Remembrance", B);
      onBoard(game, "Legion Loyalty", B);
      const sent = [
        ...[0, 1, 2, 3, 4].map(() => onBoard(game, "Rat Token", B)),
        onBoard(game, "Chittering Witch", B),
        onBoard(game, "Morbid Opportunist", B),
      ];
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
      game.dispatch({ type: "declare-attackers", player: B, attackers: sent.map((attacker) => ({ attacker, defender: C })) });
      // Bob takes each copy myriad offers.
      const bob = new HeuristicBotController(B, registry);
      const asksAlice = (s: GameState): boolean => s.awaiting?.kind === "blockers" && s.awaiting.player === A;
      for (let asked = 0; asked < 40; asked += 1) {
        game.advanceUntil((s) => s.awaiting !== null || s.result.over);
        if (game.state.awaiting?.player !== B) break;
        game.dispatch(bob.act(viewOf(game, B)));
      }
      if (!asksAlice(game.state)) return { passed: false, detail: `alice was never asked to block (${game.state.awaiting?.kind ?? "nothing asked"})` };
      const named = (id: ObjectId): string => game.state.objects[id]?.cardName ?? "";
      const copies = game.state.zones.shared.battlefield.filter((id) => game.state.objects[id]?.attacking === A);
      if (copies.length !== 7) return { passed: false, detail: `${copies.length} of 7 copies attack alice` };
      return {
        game,
        player: A,
        judge: (action) => {
          const blocks = blocksOf(action) ?? [];
          const on = (name: string): string[] => blocks.filter((b) => named(b.attacker) === name).map((b) => named(b.blocker));
          const witch = on("Chittering Witch");
          return {
            passed: witch.length === 1 && witch[0] === "Scute Swarm" && on("Rat Token").length === 0,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "promises Dawn's Truce's gift to the opponent furthest behind, not the first listed",
    rule: "A gift goes to whoever it helps least (rule 702.174a: any opponent may be promised it).",
    position(registry) {
      // Set beside the engine's plain default in 41 random-deck games
      // (2026-12-17), a gift went to the first opponent listed: the playouts
      // tell the opponents no further apart than a card in a hand.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 4);
      // Bob, the first listed, is neither the leader (the playouts already
      // keep a card from the leader) nor the one furthest behind.
      onBoard(game, "Hill Giant", B);
      game.state.players[C].life = 12;
      for (let i = 0; i < 3; i += 1) onBoard(game, "Craw Wurm", D);
      const truce = game.debugSpawn("Dawn's Truce", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: truce, targets: [], kicked: true });
      const awaiting = game.state.awaiting;
      if (awaiting?.kind !== "choose-modes" || awaiting.giftAsk === undefined) {
        return { passed: false, detail: `never asked whom to promise it to (${awaiting?.kind ?? "nothing asked"})` };
      }
      const to = awaiting.giftAsk.candidates;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && to[action.modes[0] ?? -1] === C,
          detail: action.type === "choose-modes" ? `promised it to ${to[action.modes[0] ?? -1] ?? "nobody"}` : describeAction(action),
        }),
      };
    },
  }),
  asked({
    name: "double-blocks a lethal menace attacker with a blocker it would otherwise trade elsewhere",
    rule: "Menace needs two blockers: when the menace attacker alone kills, both blockers go on it, even if one would win a fight against the other attacker.",
    position(registry) {
      // Found by a random-deck hunt (2026-12-10, `bot:hunt`, pod
      // `random:29,random:30,random:31,random:32` seed 1, count budgets, turn
      // 43; `bot:watch … --count --turns 42-43`): Hythonia's seat on 8 life,
      // Masked Gorgon and Universal Automaton untapped, met Ultimecia,
      // Omnipotent (8/8 menace) and Necroplasm (2/2). It blocked Necroplasm
      // with the Gorgon, took 8 and was out; both on Ultimecia takes 2. The
      // climb starts from v1's Gorgon block, and the pair needs the Gorgon
      // it already spent: two steps, each as dead as the last. The wide
      // block, tried when the climb still dies, skipped menace attackers.
      // Why v1 blocked so: the two together don't kill Ultimecia, so it made
      // no gang block there; the Gorgon's free block on the 2/2 came next;
      // and its chump step, needing two for menace with one left free, moved
      // no block it had made. Here a 6/5 menace Ripscale Predator and a 2/2
      // at 6 life, against a 3/3 and a 1/1 (a 5/5 and a 1/1 kill the 6/5,
      // so v1 paired them anyway).
      const game = table(registry, [A, B, C, D], B);
      game.state.players[A].life = 6;
      const courser = onBoard(game, "Centaur Courser", A);
      const automaton = onBoard(game, "Universal Automaton", A);
      const ripscale = onBoard(game, "Ripscale Predator", B);
      const bears = onBoard(game, "Grizzly Bears", B);
      const refused = bobAttacks(game, [ripscale, bears]);
      if (refused !== null) return refused;
      return {
        game,
        player: A,
        judge: (action) => {
          const on = (blocker: ObjectId): boolean =>
            blocksOf(action)?.some((b) => b.blocker === blocker && b.attacker === ripscale) === true;
          return { passed: on(courser) && on(automaton), detail: `chose ${describeAction(action)}` };
        },
      };
    },
  }),

  // --- cantrips --------------------------------------------------------------
  ...(
    [
      ["casts Opt at the end of the turn before its own", [A, B], 1, [], true],
      ["casts Opt earlier in the round with nothing to hold its mana for", [A, B, C], 1, [], true],
      ["holds Opt earlier in the round while its Island holds up Counterspell", [A, B, C], 2, ["Counterspell"], false],
      ["casts Opt beside Counterspell at the end of the turn before its own", [A, B], 2, ["Counterspell"], true],
    ] as const
  ).map(([name, players, islands, beside, cast]) =>
    asked({
      name,
      rule: "An instant cantrip is worth casting whenever nothing else wants its mana: the card it draws is worth more than it is.",
      position(registry) {
        // A cantrip replaces itself, so it scored a wash and v2 never cast
        // Opt at all; `isCantripDue` then cast it at the last window before
        // our untap, and "holds Opt earlier in the round" held it until then
        // whatever else was in hand. Since the audit's Q2 a card in hand has
        // a quality (`hand-worth.ts`): Opt is half a card, the least the
        // card it draws could be, so the search casts it itself, and holds
        // it only for a reason the
        // evaluation has — here, the `answers` reserve two Islands keep for
        // Counterspell while a player is still to take a turn.
        const game = table(registry, [...players], B);
        lands(game, "Island", A, islands);
        for (const name of beside) game.debugSpawn(name, A, "hand");
        if (beside.length > 0) {
          holding(
            game,
            players.filter((p) => p !== A),
            3,
          );
        }
        const opt = game.debugSpawn("Opt", A, "hand");
        game.advanceUntil(
          (s) => (s.turn.step === "end" && s.priority.holder === A && s.zones.shared.stack.length === 0) || s.result.over,
        );
        if (game.state.turn.step !== "end") return { passed: false, detail: "never reached bob's end step" };
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (action.type === "cast-spell" && action.card === opt) === cast,
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "casts Opt in its own main phase to look for a land",
    rule: "A cantrip is a card that finds a better one: cast before the land drop it might find.",
    position(registry) {
      // The audit's Q2: Opt in our own main phase scored -0.05 against
      // passing (a card in hand was 2 + 0.05 x mana value whatever it was),
      // so v2 passed the turn with an Island untapped, no land to play and
      // Opt in hand, and cast it only at the end of the turn before its next.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 2);
      holding(game, [B, C, D], 3);
      const opt = game.debugSpawn("Opt", A, "hand");
      game.debugSpawn("Hill Giant", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === opt,
          detail: `two Islands, Opt and a Hill Giant in hand, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Ponder with nothing better to do",
    rule: "A sorcery cantrip is cast in our own main phase rather than held.",
    position(registry) {
      const game = table(registry, [A, B], A);
      onBoard(game, "Island", A);
      const ponder = game.debugSpawn("Ponder", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === ponder,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["casts Expressive Iteration with nothing better to do", ["Island", "Mountain"], "Expressive Iteration"],
      ["casts Compulsive Research at itself", ["Island", "Island", "Island"], "Compulsive Research"],
    ] as const
  ).map(([name, mana, card]) =>
    asked({
      name,
      rule: "Card selection that replaces itself is cast on an empty turn, aimed at ourselves.",
      position(registry) {
        // From the Jeskai Striker autopsy (2026-10-02): stuck on three lands,
        // Expressive Iteration scored a hair under passing and sat in hand —
        // a look that puts a card into hand never counted as a cantrip.
        const game = table(registry, [A, B], A);
        for (const land of mana) onBoard(game, land, A);
        const spell = game.debugSpawn(card, A, "hand");
        return {
          game,
          player: A,
          judge(action) {
            const aimed = action.type === "cast-spell" ? (action.targets ?? []) : [];
            return {
              passed:
                action.type === "cast-spell" &&
                action.card === spell &&
                aimed.every((t) => t === null || t.kind !== "player" || t.player === A),
              detail: `chose ${describeAction(action)}`,
            };
          },
        };
      },
    }),
  ),
  asked({
    name: "holds Faithless Looting with nothing to discard for",
    rule: "Draw two, discard two is a card down: no cantrip, nothing to gain.",
    position(registry) {
      const game = table(registry, [A, B], A);
      onBoard(game, "Mountain", A);
      const looting = game.debugSpawn("Faithless Looting", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === looting),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "copies what wins together, not what is biggest",
    rule: "Two Terrors of the Peaks and two Craw Wurms entering together are thirty-four damage; two Ghaltas are one Ghalta.",
    position(registry) {
      // The user: "how do they handle a 3-4 x dopplegang on a complex board"
      // (2026-12-16). It tried the best one, two, three of a ranking by size,
      // legends first, though one copy of a legend stays (rule 704.5j).
      const game = table(registry, [A, B], A);
      for (let i = 0; i < 4; i += 1) for (const land of ["Forest", "Island"]) onBoard(game, land, A);
      game.debugSpawn("Doppelgang", A, "hand");
      const terror = onBoard(game, "Terror of the Peaks", B);
      for (const name of ["Craw Wurm", "Ghalta, Primal Hunger", "Etali, Primal Storm", "Serra Angel", "Sol Ring", "Grizzly Bears"]) onBoard(game, name, B);
      game.state.players[B].life = 30;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && (action.targets ?? []).some((t) => t?.kind === "object" && t.object === terror),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "draws as many cards as its library holds",
    rule: "Two to the fifth is thirty-two cards, and thirty are left: two to the fourth.",
    position(registry) {
      // Offered at its largest X alone, Mathemagics was passed on with twelve
      // lands and thirty cards left (2026-12-16; `relevant-x.ts`). Bob's
      // library is a Commander deck's: of the 33 cards he had here, 32 drawn
      // left him one, and that is the better play (2026-12-31).
      const game = table(registry, [A, B], A);
      for (let i = 0; i < 50; i += 1) game.debugSpawn("Island", B, "library");
      for (let i = 0; i < 12; i += 1) onBoard(game, "Island", A);
      const card = game.debugSpawn("Mathemagics", A, "hand");
      game.state.zones.perPlayer[A].library = game.state.zones.perPlayer[A].library.slice(0, 30);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed:
            action.type === "cast-spell" &&
            action.card === card &&
            action.xValue === 4 &&
            (action.targets ?? []).some((t) => t?.kind === "player" && t.player === A),
          detail: `chose ${describeAction(action)}${action.type === "cast-spell" ? ` at X=${action.xValue}` : ""}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Famished Worldsire to eat its spare lands",
    rule: "Five lands are a 15/15 that looks at fifteen cards and puts in every land among them.",
    position(registry) {
      // Found in the top commanders' average decks (2026-12-16): Hearthhull's
      // bot held it from turn 29 to its death on turn 40 with sixteen to
      // twenty-two lands. The default devour answer (`devourPicks`) eats
      // tokens, never a card, so in every look ahead it enters as a 0/0 and
      // dies, and the cast never scored. Spare lands are given up too now.
      const game = table(registry, [A, B], A);
      for (let i = 0; i < 16; i += 1) onBoard(game, "Forest", A);
      onBoard(game, "Grizzly Bears", B);
      const worldsire = game.debugSpawn("Famished Worldsire", A, "hand");
      const { perPlayer } = game.state.zones;
      perPlayer[A].library = [];
      for (let i = 0; i < 40; i += 1) game.debugSpawn(i % 5 < 2 ? "Forest" : "Grizzly Bears", A, "library");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === worldsire,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "sacrifices as many Squirrels as the kill takes",
    rule: "An X paid in creatures is what kills the target, and no more.",
    position(registry) {
      // Found in the top commanders' average decks (2026-12-16): offered at
      // its largest X alone, Chatterfang's "Sacrifice X Squirrels: target
      // creature gets +X/-X" gave up every Squirrel and Chatterfang himself
      // for a creature three would have killed (`relevant-x.ts`).
      const game = table(registry, [A, B], A);
      onBoard(game, "Swamp", A);
      const chatterfang = onBoard(game, "Chatterfang, Squirrel General", A);
      for (let i = 0; i < 4; i += 1) game.state.objects[onBoard(game, "Squirrel Token", A)].isToken = true;
      const whisperer = onBoard(game, "Beast Whisperer", B);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed:
            action.type === "activate-ability" &&
            action.source === chatterfang &&
            action.xValue === 3 &&
            (action.targets ?? []).some((t) => t?.kind === "object" && t.object === whisperer),
          detail: `chose ${describeAction(action)}${action.type === "activate-ability" ? ` at X=${action.xValue}` : ""}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps the mana of the Murder it holds rather than suspend Ancestral Vision with it",
    rule: "A play made whenever there is nothing better doesn't take the mana of an answer just kept for their turn.",
    position(registry) {
      // Murder scored 13 above passing and was held for Bob's Angel, and the
      // Island went on the suspend (built from `bot:own-scores`, 2026-12-30).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 2);
      lands(game, "Island", A, 1);
      for (const p of [B, C, D]) lands(game, "Swamp", p, 6);
      onBoard(game, "Baneslayer Angel", B);
      onBoard(game, "Craw Wurm", C);
      game.debugSpawn("Murder", A, "hand");
      const vision = game.debugSpawn("Ancestral Vision", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "suspend" && action.card === vision),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps the mana of Settle the Wreckage rather than suspend Rift Bolt with it",
    rule: "Nor is it made where the search has it well below passing.",
    position(registry) {
      // Four lands, and all four are Settle's: the suspend read 25 under
      // passing and was made all the same.
      const game = table(registry, [A, B, C, D], A);
      for (const p of [A, B, C, D]) game.state.players[p].life = 14;
      lands(game, "Plains", A, 3);
      lands(game, "Mountain", A, 1);
      for (const p of [B, C, D]) lands(game, "Swamp", p, 6);
      onBoard(game, "Baneslayer Angel", B);
      onBoard(game, "Craw Wurm", B);
      onBoard(game, "Craw Wurm", C);
      game.debugSpawn("Settle the Wreckage", A, "hand");
      const bolt = game.debugSpawn("Rift Bolt", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "suspend" && action.card === bolt),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "suspends Ancestral Vision",
    rule: "A suspend for one mana is three cards later; the evaluation can't see them, the rule can.",
    position(registry) {
      // The autopsy: offered every turn, scored as discarding a card.
      const game = table(registry, [A, B], A);
      onBoard(game, "Island", A);
      const vision = game.debugSpawn("Ancestral Vision", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "suspend" && action.card === vision,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Ancestral Vision as its last time counter comes off",
    rule: "A suspended card's free cast is three cards for nothing: declined, it stays in exile for good (rule 702.62a).",
    position(registry) {
      // Reported from a live game (2026-11-28, kept game YHMMB, round 6):
      // the Narset bot's Ancestral Vision lost its last time counter in its
      // upkeep and the bot declined the free cast, so it stayed in exile
      // with no counters (the user took it for a time counter not shown).
      // v2 searches a free instant or sorcery's cast against declining
      // (`castNowCandidates`), one playout each through the other players'
      // turns. It declined on the live board, -120.50 against -122.28: the
      // cast was +7.4 on Narset's own terms (a card more in hand after
      // cleanup's discard, a creature more), but in its playout Bob ended a
      // creature up and Dave 3 power up, and that noise outweighed the three
      // cards. Fixed 2026-11-29: a free cast is played out only until the
      // stack resolves (-122.63 cast, -126.39 declined on the live board).
      const game = table(registry, [A, B, C, D], D);
      lands(game, "Island", A, 4);
      onBoard(game, "Fellwar Stone", A);
      for (const name of ["Frantic Search", "Goblin Electromancer", "Storm-Kiln Artist", "Lier, Disciple of the Drowned", "Island"]) {
        game.debugSpawn(name, A, "hand");
      }
      lands(game, "Forest", B, 6);
      onBoard(game, "Ghalta, Primal Hunger", B);
      onBoard(game, "Arasta of the Endless Web", B);
      game.debugSpawn("Managorger Hydra", B, "hand");
      lands(game, "Mountain", C, 6);
      onBoard(game, "Etherium Sculptor", C);
      lands(game, "Swamp", D, 6);
      onBoard(game, "Lord of Extinction", D);
      game.debugSpawn("Woe Strider", D, "hand");
      const vision = game.debugSpawn("Ancestral Vision", A, "exile");
      game.state.objects[vision].suspended = true;
      game.state.objects[vision].counters = { time: 1 };
      game.advanceUntil((s) => s.awaiting?.kind === "cast-now" || (s.turnOrder[s.turn.activePlayerIndex] === A && s.turn.step === "draw"));
      if (game.state.awaiting?.kind !== "cast-now") {
        return { passed: false, detail: `never offered the cast (${game.state.awaiting?.kind ?? "nothing asked"})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-now" && action.cast !== null,
          detail: action.type === "cast-now" ? (action.cast === null ? "declined" : `cast ${cardOf(game, action.cast.card)}`) : describeAction(action),
        }),
      };
    },
  }),
  asked({
    name: "flashes in Transcendent Dragon at the end of the turn before its own",
    rule: "A held counter-creature is cast for its body once the mana would go unused.",
    position(registry) {
      // The autopsy: in hand 40 turn starts over six games, never cast — the
      // bot tapped out on its own turns and never had six open for a spell.
      const game = table(registry, [A, B], B);
      lands(game, "Island", A, 6);
      const dragon = game.debugSpawn("Transcendent Dragon", A, "hand");
      game.advanceUntil(
        (s) => (s.turn.step === "end" && s.priority.holder === A && s.zones.shared.stack.length === 0) || s.result.over,
      );
      if (game.state.turn.step !== "end") return { passed: false, detail: "never reached bob's end step" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === dragon,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Curse of the Swine for several on a wide board",
    rule: "X targets offered as the best one, two, three…: a wide board is answered for X of 3 or more.",
    position(registry) {
      // The autopsy: offered as none, each alone and all of them, capped at
      // eight, seven creatures cut "all of them" off and the Curse was only
      // ever cast for X of 1.
      const game = table(registry, [A, B], A);
      lands(game, "Island", A, 6);
      for (const name of ["Craw Wurm", "Craw Wurm", "Serra Angel", "Centaur Courser", "Hill Giant", "Grizzly Bears", "Grizzly Bears", "Llanowar Elves"]) {
        onBoard(game, name, B);
      }
      const curse = game.debugSpawn("Curse of the Swine", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          const hits = action.type === "cast-spell" ? (action.targets ?? []).filter((t) => t !== null) : [];
          return {
            passed:
              action.type === "cast-spell" &&
              action.card === curse &&
              hits.length >= 3 &&
              hits.every((t) => t !== null && t.kind === "object" && game.state.objects[t.object]?.controller === B),
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),

  {
    name: "keeps the mana for a wrath held until after combat",
    rule: "A wipe saved for the second main phase isn't starved by a creature cast before combat.",
    run(weights, registry, makeBot) {
      // From the Sultai Arisen autopsy: held before combat, the wipe was left
      // out of the candidates, something else spent the mana, and Blood Money
      // sat in hand 61 turn starts while Avenger of Zendikar's eight Plants
      // (none of which block a flier) took the mana. Seven lands: the Avenger
      // (7) or the wrath (4), not both.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 4);
      lands(game, "Forest", A, 3);
      onBoard(game, "Grizzly Bears", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Serra Angel", B);
      game.state.players[A].life = 12;
      const wrath = game.debugSpawn("Wrath of God", A, "hand");
      const wurm = game.debugSpawn("Avenger of Zendikar", A, "hand");
      const bot = makeBot(A, registry, weights);
      const first = bot.act(viewOf(game, A));
      if (first.type === "cast-spell" && first.card === wurm) {
        return { passed: false, detail: "cast Avenger of Zendikar before combat, leaving too little for the wrath" };
      }
      if (first.type === "cast-spell" && first.card === wrath) {
        return { passed: false, detail: "cast the wrath before combat" };
      }
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const second = bot.act(viewOf(game, A));
      return {
        passed: second.type === "cast-spell" && second.card === wrath,
        detail: `before combat ${describeAction(first)}; after it ${describeAction(second)}`,
      };
    },
  },
  asked({
    name: "casts Chandra's Ignition before combat when it spares its own attacker",
    rule: "A wipe of each *other* creature spares the one dealing it: no attack is lost, so it isn't held for after combat.",
    position(registry) {
      // Reported from a live game (2026-10-06, capture 9M59N t17): carol held
      // Chandra's Ignition for after combat, read as killing the Lathliss it
      // would be cast for, then spent the mana on four Lathliss pumps.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 5);
      onBoard(game, "Shivan Dragon", A);
      for (let i = 0; i < 2; i += 1) onBoard(game, "Serra Angel", B);
      const ignition = game.debugSpawn("Chandra's Ignition", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === ignition,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Settle the Wreckage's mana for the attack it answers",
    rule: "An instant wipe that answers the attack to come keeps its mana: Serra Angel cast over it blocks one of four Craw Wurms, and Settle the Wreckage would exile all four.",
    position(registry) {
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 30;
      lands(game, "Plains", A, 7);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", B);
      game.debugSpawn("Settle the Wreckage", A, "hand");
      const angel = game.debugSpawn("Serra Angel", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === angel),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "sends the attack at the player who can't block it",
    rule: "An attack the first player's real blocks would stop goes at another player: Bob's three Grizzly Bears would block Craw Wurm together and kill it, Carol has nothing.",
    run(weights, registry, makeBot) {
      // Kept games XTP2N-7 turn 22 and URAJ2-2 turn 19 (judged blind
      // 2026-12-22): the block arithmetic picked the player with blockers,
      // the real blocks stopped the attack, and only sending less of it was
      // tried: nobody attacked, beside a player with nothing to block with.
      const game = table(registry, [A, B, C], A);
      for (const player of [A, B, C]) game.state.players[player].life = 24;
      lands(game, "Forest", A, 4);
      onBoard(game, "Craw Wurm", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", B);
      lands(game, "Plains", C, 4);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 1 && attackers[0].defender === C,
        detail: attackers.length === 0 ? "attacked nobody" : `attacked ${attackers.map((d) => String(d.defender)).join(", ")}`,
      };
    },
  },
  asked({
    name: "casts Avacyn over Aetherize's mana at a table of four",
    rule: "An instant wipe kept for the attack to come is a price on its mana, not a ban: with three players for Bob's four Craw Wurms to attack, an 8/8 is worth more than Aetherize held.",
    position(registry) {
      // Kept games NC5ZJ, U7XTV, RRFT7 (judged blind 2026-12-22): with
      // Aetherize or Cloud's Limit Break in hand nothing that spent its mana
      // was scored at all, and seats passed whole turns on eight mana.
      const game = table(registry, [A, B, C, D], A);
      for (const player of [A, B, C, D]) game.state.players[player].life = 40;
      lands(game, "Island", A, 3);
      lands(game, "Plains", A, 5);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", B);
      game.debugSpawn("Aetherize", A, "hand");
      const avacyn = game.debugSpawn("Avacyn, Angel of Hope", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === avacyn,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "keeps its mana creature home for the wipe it holds until after the attack",
    rule: "A wipe held for after combat keeps the mana it needs through the attack too: Avacyn's Pilgrim, its fourth source, stays home while Grizzly Bears attacks, and Day of Judgment is cast after.",
    run(weights, registry, makeBot) {
      // Kept game E95ZQ-1 turn 18 (judged blind 2026-12-22): Kindred
      // Judgment, by 15 points the best play of the turn, waited for the
      // attack of the creatures it would take, Avacyn's Pilgrim attacked for
      // one, and the wipe was a mana short for the rest of the game.
      const game = table(registry, [A, B, C], A);
      for (const player of [A, B, C]) game.state.players[player].life = 40;
      lands(game, "Plains", A, 3);
      onBoard(game, "Avacyn's Pilgrim", A);
      onBoard(game, "Grizzly Bears", A);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", B);
      const wipe = game.debugSpawn("Day of Judgment", A, "hand");
      const before = game.state.players[C].life;
      const taken = playOutTurn(game, attackingToo(makeBot(A, registry, weights), A), A, () => false);
      const hit = game.state.players[C].life < before;
      return {
        passed: hit && taken.some((a) => a.type === "cast-spell" && a.card === wipe),
        detail: `carol at ${game.state.players[C].life}; took ${taken
          .filter((a) => a.type !== "pass-priority")
          .map((a) => describeAction(a))
          .join(", ")}`,
      };
    },
  },
  asked({
    name: "keeps an overloaded Cyclonic Rift for Bob's turn",
    rule: "An instant wipe that answers the attack to come waits for that turn: overloaded in our own main phase, Cyclonic Rift sends four Craw Wurms back for Bob to cast again in his.",
    position(registry) {
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 30;
      lands(game, "Island", A, 7);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", B);
      const rift = game.debugSpawn("Cyclonic Rift", A, "hand");
      const elemental = game.debugSpawn("Air Elemental", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && (action.card === rift || action.card === elemental)),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "exiles a dying creature with Colfenor's Urn",
    rule: "Colfenor's Urn's 'you may exile it' is taken: a card under the Urn comes back, one in the graveyard doesn't.",
    position(registry) {
      // Reported from a live game (2026-10-06, capture 9M59N t22): bob
      // declined every Urn exile as a Magmaquake took three of his creatures,
      // which would all have come back at the end step.
      const game = table(registry, [A, B], B);
      lands(game, "Plains", B, 4);
      onBoard(game, "Colfenor's Urn", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Wall of Omens", A);
      onBoard(game, "Craw Wurm", B);
      const wrath = game.debugSpawn("Wrath of God", B, "hand");
      game.dispatch({ type: "cast-spell", player: B, card: wrath, targets: [] });
      game.advanceUntil((s) => (s.awaiting?.kind === "choose-modes" && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "choose-modes") return { passed: false, detail: "the Urn never asked" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.includes(0),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "has Sarkhan, Soul Aflame become the Dragon it can attack as",
    rule: "Sarkhan, there since last turn, becoming a copy of the Dragon just cast attacks this turn as that Dragon; the Dragon itself can't.",
    position(registry) {
      // The spot a live report (2026-10-10, "the bot doesn't know when to let
      // Sarkhan transform") is measured against, which v2 gets right: the
      // copy is gone at cleanup, so its whole worth is this turn's combat,
      // and precombat, unsick, Sarkhan swings for 5 in the air.
      const game = sarkhanAsked(registry, [], 5);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.includes(0),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "has Sarkhan, Soul Aflame become Summon: Bahamut",
    rule: "Copying Summon: Bahamut makes Sarkhan a 9/9 flyer this turn; a copy that didn't enter has no lore counters, so the Saga rule (714.4) leaves him.",
    position(registry) {
      // The user's own case (2026-10-10): the bot didn't copy Summon:
      // Bahamut as it entered. Rebuilt precombat with Sarkhan unsick, at two
      // and four players, with and without the room's clock, v2 copies and
      // attacks as the 9/9 every time -- so the live board differed (not
      // reproduced); this holds what it gets right.
      const game = sarkhanAsked(registry, [], 8, "Summon: Bahamut");
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.includes(0),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Sarkhan, Soul Aflame himself while his discount casts another Dragon",
    kind: "training",
    rule: "As a copy, Sarkhan loses 'Dragon spells cost {1} less': with a second Dragon that only fits with the {1} off, decline, cast it, and copy that one instead.",
    position(registry) {
      // Reported from a live game (2026-10-10): the bot didn't know when to
      // let Sarkhan, Soul Aflame transform into a Dragon. Here it copies the
      // first Shivan Dragon, losing the discount, and the second Shivan (6
      // mana, 5 Mountains left) can't be cast; declining keeps it castable,
      // and its own enters trigger offers the copy again. v1 declines (a
      // become-copy has no worth in effect-worth.ts, and a tie declines); v2's
      // search overrules it, because its rollouts pass our own seat: neither
      // answer's rollout casts the second Dragon, so accepting is just the
      // copy's attack, and wins.
      // Ten Mountains: five for the first at the discount, and the five left
      // fit the second only with the {1} off.
      const game = sarkhanAsked(registry, ["Shivan Dragon"], 10);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "aims Explosion at what it kills",
    rule: "Damage that doesn't kill is gone at cleanup (rule 514.2): X=3 goes at a 3-loyalty planeswalker or a 2/2, not a 5/5.",
    position(registry) {
      // Reported from a live game (2026-10-06, capture NZP7Q t26): Explosion
      // for 3 at a 6/6 Lathliss, with a 3-loyalty Kiora beside it.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 2);
      lands(game, "Mountain", A, 5);
      onBoard(game, "Shivan Dragon", B);
      onBoard(game, "Craw Wurm", C);
      const garruk = onBoard(game, "Garruk Wildspeaker", D);
      game.state.objects[garruk].counters.loyalty = 3;
      const bears = onBoard(game, "Grizzly Bears", D);
      const explosion = game.debugSpawn("Expansion // Explosion", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => {
          const target = action.type === "cast-spell" && action.card === explosion ? action.targets?.[0] : undefined;
          const kills = target?.kind === "object" && (target.object === garruk || target.object === bears);
          return { passed: kills, detail: `chose ${describeAction(action)}` };
        },
      };
    },
  }),
  {
    name: "spreads attackers between equal open opponents",
    rule: "With nothing to choose between two open opponents, the attack is split, not piled on one.",
    run(weights, registry, makeBot) {
      // The user (2026-10-07, capture HB5MR t20): "Bot should attempt to
      // spread out attackers". Bob's Centaur Courser blocks and kills a Bear,
      // so carol and dave are the open ones.
      const game = table(registry, [A, B, C, D], A);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Centaur Courser", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const at = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const hit = (p: PlayerId) => at.some((d) => d.defender === p);
      return {
        passed: hit(C) && hit(D),
        detail: `attacked ${at.map((d) => d.defender).join(", ") || "nobody"}`,
      };
    },
  },
  {
    name: "does not attack into a free block",
    rule: "A 2/2 swung at an untapped 1/3 is blocked for nothing; it only taps the attacker.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-06, capture AGB72 t15): Scavenging
      // Ooze attacked a 40-life player whose 1/3 blocks it for free.
      const game = table(registry, [A, B, C, D], A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Troyan, Gutsy Explorer", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: !attackers.some((d) => d.defender === B),
        detail: `attacked ${attackers.map((d) => d.defender).join(", ") || "nobody"}`,
      };
    },
  },
  asked({
    name: "lets its own trigger resolve before spending mana",
    rule: "In our main phase, with only our own trigger on the stack, the mana waits for the sorcery-speed play.",
    position(registry) {
      // From the Sultai Arisen autopsy: 57 times in 34 games an instant or an
      // activation answered the bot's own landfall or main-phase trigger, and
      // the creature it would have cast after went uncast.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 2);
      onBoard(game, "Island", A);
      onBoard(game, "Scute Swarm", A);
      game.debugSpawn("Think Twice", A, "hand");
      game.debugSpawn("Centaur Courser", A, "hand");
      const forest = game.debugSpawn("Forest", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: forest });
      game.advanceUntil((s) => (s.priority.holder === A && s.zones.shared.stack.length > 0) || s.result.over);
      if (game.state.zones.shared.stack.length === 0) {
        return { passed: false, detail: "the landfall trigger never went on the stack" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pass-priority",
          detail: `with its own landfall trigger on the stack, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "fetches the colour its hand needs",
    rule: "Two colours missing: a fetch takes the one the spells in hand want and no land in hand makes.",
    position(registry) {
      // From the Sultai Arisen autopsy (seed 73): Foreboding Landscape took a
      // Swamp with Sunken Hollow (black) in hand and five green spells
      // waiting; the deck sat six turns with no green source.
      const game = table(registry, [A, B], A);
      game.state.players[A].commanderIdentity = ["B", "G", "U"];
      onBoard(game, "Island", A);
      const landscape = onBoard(game, "Foreboding Landscape", A);
      game.debugSpawn("Sunken Hollow", A, "hand");
      game.debugSpawn("Farseek", A, "hand");
      game.debugSpawn("Scute Swarm", A, "hand");
      // The Swamp comes first in the library: order alone would take it.
      game.debugSpawn("Forest", A, "library");
      game.debugSpawn("Swamp", A, "library");
      game.dispatch({ type: "activate-ability", player: A, source: landscape, abilityIndex: 1, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") {
        return { passed: false, detail: "the search never asked" };
      }
      return {
        game,
        player: A,
        judge(action) {
          const picked = action.type === "choose-from-zone" ? action.chosen : [];
          const names = picked.map((id) => game.state.objects[id]?.cardName);
          return {
            passed: names.length === 1 && names[0] === "Forest",
            detail: `fetched ${names.join(", ") || "nothing"}`,
          };
        },
      };
    },
  }),

  // --- attacks ---------------------------------------------------------------
  {
    name: "does not attack into a bigger untapped blocker",
    rule: "A 2/2 swung into an untapped 3/3 just dies.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B], A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Centaur Courser", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return { passed: attackers.length === 0, detail: `attacked with ${attackers.length}` };
    },
  },
  {
    name: "keeps a creature home when every attack dies to a block",
    rule: "At four players, an attacker that dies to a block or a trade only sets us and that player back against the other two.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-10): "bots keep sending attackers
      // in when they will die" — trades in a four-player game leave you and
      // the player you traded with behind the other two. Here a Hill Giant
      // trades with the Courser, a Craw Wurm eats it, and dave's Giant and
      // Bears together kill it for one of theirs. The attack planner predicted
      // each defender with v1's blocks, which took neither an even trade nor a
      // second blocker beside one that already kills — so the Courser looked
      // unblocked (+1.0) while a live v2 dave double-blocks it (−3.6); the
      // combat stand-in now takes any trade (`CombatRolloutController`). And a
      // 1-for-1 the planner did foresee scored +1.5 against the leader, whose
      // loss `scoreOutcome` subtracts in full; an attack now pays the
      // bystanders their share of what it costs us (`bystanderShare`).
      const game = table(registry, [A, B, C, D], A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Centaur Courser", A);
      onBoard(game, "Hill Giant", B);
      onBoard(game, "Craw Wurm", C);
      onBoard(game, "Hill Giant", D);
      onBoard(game, "Grizzly Bears", D);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 0,
        detail: `attacked with ${attackers.map((d) => `${game.state.objects[d.attacker]?.cardName} at ${d.defender}`).join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "attacks the open player, not one with a blocker",
    rule: "At a four-player table, a 2/2 goes at the opponent who can't block it.",
    run(weights, registry, makeBot) {
      // v2 attacked with nothing, here and with no creature anywhere but its
      // own, at three players as at four. The leading opponent counts in
      // full and the rest at `otherOpponents` over their average, so two
      // damage to one of three opponents at 20 is worth about a quarter
      // point, and tapping the 2/2 cost `untappedCreatures` 0.5 — for a
      // blocker that could only chump the 3/3s. Our blockers now count only
      // where they'd hold an attack off (`features.ts`, `deterringBlockers`).
      const game = table(registry, [A, B, C, D], A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Centaur Courser", B);
      onBoard(game, "Centaur Courser", D);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.length === 1 && attackers[0].defender === C,
        detail: `attacked ${attackers.map((d) => d.defender).join(", ") || "nobody"}`,
      };
    },
  },
  {
    name: "attacks with a Lightning Rager the end step takes anyway",
    rule: "A creature sacrificed at this turn's end step blocks nothing later: it attacks, into blockers too.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-11-23, room 7LSU2, Rite of the Raging
      // Storm): "bots seem to treat temporary creatures that get sacrificed
      // at the end of turn as worth keeping home as blockers". A seat with a
      // 5/1 trample, haste Lightning Rager kept it home in 13 declarations of
      // 16. The evaluation left out only tokens made with the end-step flag;
      // one whose own text sacrifices it counted as a 5/1 body and as a
      // blocker in the swing back, and the simulated combat stops before the
      // end step that takes it (`goneAtEndStep`).
      const game = table(registry, [A, B, C, D], A);
      const rager = onBoard(game, "Lightning Rager Token", A);
      game.state.objects[rager].isToken = true;
      for (const player of [B, C, D]) onBoard(game, "Centaur Courser", player);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.some((d) => d.attacker === rager),
        detail: `attacked with ${attackers.map((d) => `${game.state.objects[d.attacker]?.cardName} at ${d.defender}`).join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "attacks with the creature Sneak Attack put in for the turn",
    rule: "A creature under a delayed sacrifice at the next end step is worth only what it does this turn.",
    run(weights, registry, makeBot) {
      // The same report's other shape: no flag and no text of its own, a
      // delayed ability naming it ("Sacrifice the creature at the beginning
      // of the next end step").
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 5);
      const sneak = onBoard(game, "Sneak Attack", A);
      const giant = game.debugSpawn("Hill Giant", A, "hand");
      game.dispatch({ type: "activate-ability", player: A, source: sneak, abilityIndex: 0, targets: [] });
      game.advanceUntil((s) => s.awaiting !== null);
      if (game.state.awaiting?.kind !== "choose-from-zone") return { passed: false, detail: "Sneak Attack never asked" };
      game.dispatch({ type: "choose-from-zone", player: A, chosen: [giant] });
      for (const player of [B, C, D]) onBoard(game, "Centaur Courser", player);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      if (game.state.objects[giant].zone !== "battlefield") return { passed: false, detail: "the Giant never arrived" };
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.some((d) => d.attacker === giant),
        detail: `attacked with ${attackers.map((d) => `${game.state.objects[d.attacker]?.cardName} at ${d.defender}`).join(", ") || "nothing"}`,
      };
    },
  },
  asked({
    name: "does not cycle a land in its own upkeep",
    rule: "Cycling costs mana the main phase wants; the land is better played.",
    position(registry) {
      // From the Mardu Surge autopsy: a land cycled in the upkeep, and the
      // turn's spell never came (4 times in 25 games).
      const game = Game.create({ seed: 3, registry, decks: [A, B, C, D].map(forestDeck) });
      game.advanceUntil(
        (s) =>
          s.turn.number > 4 &&
          s.turnOrder[s.turn.activePlayerIndex] === A &&
          s.turn.step === "upkeep" &&
          s.priority.holder === A,
      );
      if (game.state.turn.step !== "upkeep") return { passed: false, detail: "never reached alice's upkeep" };
      game.state.zones.perPlayer[A].hand = [];
      for (const land of ["Mountain", "Plains", "Swamp"]) onBoard(game, land, A);
      const landscape = game.debugSpawn("Shattered Landscape", A, "hand");
      game.debugSpawn("Hero of Bladehold", A, "hand");
      // A spell on top, so a cycle would draw something.
      const top = game.debugSpawn("Lightning Greaves", A, "library");
      const library = game.state.zones.perPlayer[A].library;
      game.state.zones.perPlayer[A].library = [top, ...library.filter((id) => id !== top)];
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cycle" && action.card === landscape),
          detail: `in its upkeep chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "makes no Fountainport Fish in its own upkeep over another player's trigger",
    rule: "Mana spent in our own upkeep is gone for the main phase, whoever's untargeted trigger is on the stack.",
    position(registry) {
      // A live game (2026-11-23, room HVXBA): carol's Rite of the Raging
      // Storm triggered in each of alice's upkeeps, and with an opponent's
      // ability on the stack `holdsManaForMain` let go, so alice paid {3} of
      // her turn's mana for a 1/1 Fish nearly every turn.
      const game = Game.create({ seed: 3, registry, decks: [A, B, C, D].map(forestDeck) });
      onBoard(game, "Rite of the Raging Storm", C);
      game.advanceUntil(
        (s) =>
          s.turn.number > 4 &&
          s.turnOrder[s.turn.activePlayerIndex] === A &&
          s.turn.step === "upkeep" &&
          s.priority.holder === A &&
          s.zones.shared.stack.length > 0,
      );
      if (game.state.turn.step !== "upkeep") return { passed: false, detail: "never reached alice's upkeep" };
      game.state.zones.perPlayer[A].hand = [];
      for (const land of ["Plains", "Plains", "Plains"]) onBoard(game, land, A);
      const fountainport = onBoard(game, "Fountainport", A);
      game.debugSpawn("Hero of Bladehold", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === fountainport && action.abilityIndex > 0),
          detail: `in its upkeep chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "leaves Krenko untapped in its upkeep with Goblins still to cast",
    rule: "A tap spent before the main phase is spent before the turn's casts are on the board: Krenko makes a Goblin for each one out.",
    position(registry) {
      // A player's report (2026-11-25): Krenko, Mob Boss tapped in the upkeep
      // ahead of the Goblins in hand. From the main phase the turn's plan
      // casts them first; `holdsManaForMain` held only mana.
      const game = Game.create({ seed: 3, registry, decks: [A, B, C, D].map(forestDeck) });
      game.advanceUntil(
        (s) =>
          s.turn.number > 4 &&
          s.turnOrder[s.turn.activePlayerIndex] === A &&
          s.turn.step === "upkeep" &&
          s.priority.holder === A,
      );
      if (game.state.turn.step !== "upkeep") return { passed: false, detail: "never reached alice's upkeep" };
      game.state.zones.perPlayer[A].hand = [];
      lands(game, "Mountain", A, 5);
      const krenko = onBoard(game, "Krenko, Mob Boss", A);
      onBoard(game, "Goblin Piledriver", A);
      onBoard(game, "Goblin Piledriver", A);
      game.debugSpawn("Goblin Chieftain", A, "hand");
      game.debugSpawn("Goblin Instigator", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === krenko),
          detail: `in its upkeep chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "leaves Krenko untapped over its own Impact Tremors trigger with a Goblin still to cast",
    rule: "With only our own trigger on the stack the main phase's casts are still to come: an ability that counts the board waits for them.",
    position(registry) {
      // The same report, in the main phase: the first Goblin's Impact
      // Tremors trigger is a window, and Krenko was tapped in it with the
      // second Goblin still in hand.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 5);
      const krenko = onBoard(game, "Krenko, Mob Boss", A);
      onBoard(game, "Goblin Piledriver", A);
      onBoard(game, "Goblin Piledriver", A);
      onBoard(game, "Impact Tremors", A);
      const chieftain = game.debugSpawn("Goblin Chieftain", A, "hand");
      game.debugSpawn("Goblin Instigator", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: chieftain, targets: [] });
      const triggerWaits = (): boolean =>
        game.state.priority.holder === A &&
        game.state.zones.shared.stack.some((id) => game.state.objects[id]?.kind === "ability");
      for (let i = 0; i < 12 && !triggerWaits(); i += 1) {
        const holder = game.state.priority.holder;
        if (holder === null || holder === undefined) break;
        game.dispatch({ type: "pass-priority", player: holder });
      }
      if (!triggerWaits()) return { passed: false, detail: "Impact Tremors never triggered" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === krenko),
          detail: `over the trigger chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Swords to Plowshares from a vanilla 3/3 that isn't attacking it",
    rule: "A creature that is only a body is a problem once it attacks us, and an instant can wait for that while the opponents hold cards.",
    position(registry) {
      // A player's report (2026-11-25): removal went at what wasn't yet a
      // problem, at the first window, and the next player's bigger one had
      // no answer. Swords and Anguished Unmaking were cast at a Centaur
      // Courser in the bot's own main phase (`INSTANT_REMOVAL_FLOOR`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 3);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Centaur Courser", B);
      const swords = game.debugSpawn("Swords to Plowshares", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === swords),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "spends Swords to Plowshares on a vanilla 3/3 that attacks it",
    rule: "The hold ends when the creature is pointed at us: the removal is a block.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      lands(game, "Plains", A, 3);
      onBoard(game, "Grizzly Bears", A);
      const courser = onBoard(game, "Centaur Courser", B);
      const swords = game.debugSpawn("Swords to Plowshares", A, "hand");
      holding(game, [B, C, D], 4);
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "bob was never asked to attack" };
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: courser, defender: A }] });
      game.advanceUntil((s) => s.priority.holder === A || s.awaiting !== null);
      if (game.state.priority.holder !== A) return { passed: false, detail: "alice never held priority in the attack" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === swords && firstTarget(action) === courser,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Swords to Plowshares while a vanilla 3/3 attacks another player",
    rule: "A creature attacking someone else is their problem: the removal is held as it is from one that stayed home.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      lands(game, "Plains", A, 3);
      onBoard(game, "Grizzly Bears", A);
      const courser = onBoard(game, "Centaur Courser", B);
      const swords = game.debugSpawn("Swords to Plowshares", A, "hand");
      holding(game, [B, C, D], 4);
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "bob was never asked to attack" };
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: courser, defender: C }] });
      game.advanceUntil((s) => s.priority.holder === A || s.awaiting !== null);
      if (game.state.priority.holder !== A) return { passed: false, detail: "alice never held priority in the attack" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === swords),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Dreadbore from a vanilla 3/3",
    rule: "A removal spell waits for a creature worth the card: a 4/4 for five, not a 3/3 for three.",
    position(registry) {
      // The removal review (2026-12-19, `docs/plans/removal-policy-review.md`):
      // over 100 games, after a removal spell at a creature worth under 9
      // something worth 8 more came down within two rounds, with no removal
      // left for it, seven times in ten. The floor was a Grizzly Bears
      // (`REMOVAL_FLOOR`), and a sorcery had no other.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 2);
      lands(game, "Mountain", A, 2);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Centaur Courser", B);
      const bore = game.debugSpawn("Dreadbore", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === bore),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "spends Dreadbore on a 4/4 flier for five",
    rule: "The floor is a 4/4 for five: a creature worth that is what the spell was held for.",
    position(registry) {
      // What the hold above mustn't cost: an Air Elemental is 13.5 on the
      // scale the floor (12) is read on.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 2);
      lands(game, "Mountain", A, 2);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Centaur Courser", B);
      const elemental = onBoard(game, "Air Elemental", B);
      const bore = game.debugSpawn("Dreadbore", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === bore && firstTarget(action) === elemental,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Murder from a Juggernaut that isn't attacking it",
    rule: "An instant waits for a creature to attack us, whatever the creature's text, unless it is worth the card where it stands.",
    position(registry) {
      // The instant's wait was for a creature that is a body and nothing
      // more (a vanilla 3/3, above); a Juggernaut, with a line of text, was
      // killed in the caster's own main phase. Of 249 instants in 100 games,
      // 173 were cast that way and one at a creature attacking the caster
      // (the removal review, 2026-12-19). It has to attack each combat: the
      // Murder is still in hand when it comes this way.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Juggernaut", B);
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === murder),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "spends Murder on a Juggernaut that attacks it",
    rule: "The hold ends when the creature is pointed at us: the removal is a block.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Grizzly Bears", A);
      const juggernaut = onBoard(game, "Juggernaut", B);
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "bob was never asked to attack" };
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: juggernaut, defender: A }] });
      game.advanceUntil((s) => s.priority.holder === A || s.awaiting !== null);
      if (game.state.priority.holder !== A) return { passed: false, detail: "alice never held priority in the attack" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === murder && firstTarget(action) === juggernaut,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Murder from a vanilla commander that isn't attacking it",
    rule: "A commander is held from as any creature is: it comes back for two more mana, and the card is gone.",
    position(registry) {
      // A commander was never held from (2026-12-19: a third of the bots'
      // removal spells went at one, two in three of those by the caster's
      // sixth turn). It keeps its 5 on the scale, and one that is an engine
      // or is attacking us is killed as before; Isamaru is a 2/2 for one.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Serra Angel", A);
      const commander = onBoard(game, "Isamaru, Hound of Konda", B);
      game.state.objects[commander].isCommander = true;
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === murder),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Lightning Bolt from a Llanowar Elves and a vanilla 3/3",
    rule: "Burn that kills is removal like any other: it waits for a creature worth the card.",
    position(registry) {
      // No burn spell was held from anything until 2026-12-19: the floor
      // read only a destroy or an exile as removal, so Abrade went at a
      // Fyndhorn Elves and Lightning Bolt at a 2/1 in the caster's own main
      // phase (the removal census). Whether it goes at a player instead is
      // the search's, as before.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 3);
      onBoard(game, "Serra Angel", A);
      const elves = onBoard(game, "Llanowar Elves", B);
      const courser = onBoard(game, "Centaur Courser", C);
      game.debugSpawn("Lightning Bolt", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge(action) {
          const hit = firstTarget(action);
          return { passed: hit !== elves && hit !== courser, detail: `chose ${describeAction(action)}` };
        },
      };
    },
  }),
  asked({
    name: "spends Lightning Bolt on a creature that draws its controller cards",
    rule: "What a small creature keeps doing clears the floor its body doesn't.",
    position(registry) {
      // What the hold above mustn't cost: a Welcoming Vampire is a 2/3 that
      // draws a card most turns, which v2 counts on top of its body
      // (`rankValue`: 8.5 and 6 for the card a round, past the floor of 12).
      // With cards in the opponents' hands an instant waits for more (15).
      const game = table(registry, [A, B, C, D], C);
      lands(game, "Mountain", A, 3);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Llanowar Elves", B);
      const vampire = onBoard(game, "Welcoming Vampire", C);
      const bolt = game.debugSpawn("Lightning Bolt", A, "hand");
      // Asked on its controller's turn, till when an instant waits (2026-12-31).
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === bolt && firstTarget(action) === vampire,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Murder through its own main phase from a Craw Wurm that isn't attacking it",
    rule: "An instant's removal waits for its moment: the creature attacking us, or the end of the turn before ours.",
    position(registry) {
      // The removal census (2026-12-19): 68% of the bots' instant removal was
      // cast in the caster's own main phase with nothing on the stack, and one
      // of 248 in another player's end step. A Craw Wurm is worth the card
      // (16, past an instant's floor of 15), so the floor let it through; cast
      // now, the Murder does nothing a later cast would not (`waitsForItsMoment`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Craw Wurm", B);
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === murder),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts the Murder it kept at the end of the turn before its own",
    rule: "The last window before our untap is the kept instant's moment: its mana is gone otherwise.",
    position(registry) {
      // What the wait above mustn't cost: dave's end step, alice next to play.
      const game = table(registry, [A, B, C, D], D);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Serra Angel", A);
      const wurm = onBoard(game, "Craw Wurm", B);
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      game.advanceUntil((s) => (s.turn.step === "end" && s.priority.holder === A) || s.result.over);
      if (game.state.turn.step !== "end" || game.state.priority.holder !== A) {
        return { passed: false, detail: "alice never held priority in dave's end step" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === murder && firstTarget(action) === wurm,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "kills an engine at once, in its own main phase",
    rule: "An engine that earns on every player's turn is no thing to wait on: an instant goes at it now.",
    position(registry) {
      // Consecrated Sphinx draws carol two cards for each one an opponent
      // draws; the Craw Wurm beside it is a body, and waits.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Craw Wurm", B);
      const sphinx = onBoard(game, "Consecrated Sphinx", C);
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === murder && firstTarget(action) === sphinx,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Murder for the turn of an engine's controller, in its own main phase",
    rule: "An engine that earns on its controller's turn alone loses nothing till then, and something worse may come down first.",
    position(registry) {
      // Hero of Bladehold makes its Soldiers as it attacks. In the kept games
      // people cast an instant in their own main phase in one chance of seven,
      // and the bots went at any engine there (2026-12-31).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Hero of Bladehold", C);
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === murder),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps its mana for the Murder it is holding",
    rule: "An instant kept for its moment keeps its mana: nothing that would leave it uncastable is played in its place.",
    position(registry) {
      // Four Swamps, Murder and Scathe Zombies, three mana each: the Murder is
      // the better play and waits, so the Zombies wait too. Without the mana
      // kept, a bot that taps out on its own turn never has the instant open
      // when its moment comes (`spendsInstantMana`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 4);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Craw Wurm", B);
      game.debugSpawn("Murder", A, "hand");
      game.debugSpawn("Scathe Zombies", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pass-priority",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Aetherize at Bob's five attackers though it is Carol they attack",
    rule: "What returns only attacking creatures has no later than an attack: it doesn't wait for the end of the turn, nor for one at us.",
    position(registry) {
      // Read as any mass bounce, it was held for the end of the turn before
      // ours, with nothing attacking by then: Carol was dead of the attack,
      // and Alice three turns on (`bot:own-scores` game 3065, 2026-12-30).
      const game = table(registry, [A, B, C, D], B);
      for (const p of [A, B, C, D]) lands(game, p === A ? "Island" : "Swamp", p, 6);
      game.state.players[C].life = 20;
      const attackers = [...Array(4).fill("Craw Wurm"), "Grave Titan"].map((name: string) => onBoard(game, name, B));
      holding(game, [B, C, D], 3);
      const aetherize = game.debugSpawn("Aetherize", A, "hand");
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "bob was never asked to attack" };
      game.dispatch({ type: "declare-attackers", player: B, attackers: attackers.map((attacker) => ({ attacker, defender: C })) });
      game.advanceUntil((s) => (s.awaiting === null && s.priority.holder === A) || s.result.over);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === aetherize,
          detail: `in ${game.state.turn.step}, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Boros Garrison for after the attack and the Mardu Heart-Piercer cast after it",
    rule: "A land that takes one back is laid once the others have paid for the turn, and a pass to combat isn't the end of it.",
    position(registry) {
      // Four Mountains and a raid creature for four: the search passed on to
      // the attack, the land was laid because it had passed, and it took back
      // a Mountain. Azorius Chancery cost its seat a turn so, 50 points by its
      // own reckoning (`bot:own-scores` game 3071, 2026-12-30).
      const game = table(registry, [A, B, C, D], A);
      game.state.players[A].life = 30;
      lands(game, "Mountain", A, 4);
      for (const p of [B, C, D]) lands(game, "Swamp", p, 6);
      onBoard(game, "Goblin Piker", A);
      onBoard(game, "Goblin Piker", A);
      onBoard(game, "Llanowar Elves", B);
      onBoard(game, "Prodigal Pyromancer", C);
      game.debugSpawn("Mardu Heart-Piercer", A, "hand");
      game.debugSpawn("Boros Garrison", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pass-priority",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts the wipe before the attack where that attack then wins the game",
    rule: "A wipe that takes an attacker of ours waits for after combat, but not one the game is won through.",
    position(registry) {
      // Bob, the last opponent, at 12: Pyroclasm takes his three blockers and
      // a Bears of ours, and the two Wurms are lethal. Crippling Fear read as
      // that win and was held for after the attack, which didn't kill, and the
      // game went on two turns more (`bot:own-scores` game 3054, 2026-12-30): a
      // move that kills was told by the players out, and a game won counts none.
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 12;
      lands(game, "Mountain", A, 2);
      lands(game, "Forest", B, 4);
      onBoard(game, "Craw Wurm", A);
      onBoard(game, "Craw Wurm", A);
      onBoard(game, "Grizzly Bears", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", B);
      const wipe = game.debugSpawn("Pyroclasm", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === wipe,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["keeps the mana of the Magmaquake it holds for five rather than cast Hill Giant with it", 7, "Hill Giant", ["Craw Wurm", "Siege Mastodon"], false],
      ["casts Mind Stone beside the Magmaquake it holds for three", 9, "Mind Stone", ["Hill Giant", "Hill Giant"], true],
    ] as const
  ).map(([name, mountains, other, theirs, cast]) =>
    asked({
      name,
      rule: cast
        ? "What is kept is kept the mana it needs, and no more."
        : "What is kept keeps its mana at the X it was chosen for: the card can still be cast for one, and does nothing.",
      position(registry) {
        // Magmaquake at X=6 was held, and Garruk's Uprising cast over it, with
        // four left (`bot:own-scores`, 2026-12-30).
        const game = table(registry, [A, B, C, D], A);
        game.state.players[A].life = 40;
        lands(game, "Mountain", A, mountains);
        for (const p of [B, C, D]) {
          lands(game, "Swamp", p, 6);
          for (const creature of theirs) onBoard(game, creature, p);
        }
        game.debugSpawn("Magmaquake", A, "hand");
        const beside = game.debugSpawn(other, A, "hand");
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: cast ? action.type === "cast-spell" && action.card === beside : action.type === "pass-priority",
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "keeps its mana for the removal it holds in its graveyard",
    rule: "What is kept keeps its mana wherever it is cast from.",
    position(registry) {
      // Putrefy, exiled by Ixhel, Scion of Atraxa for its owner to play, was
      // held for Multani, and its mana went on Blight Mamba: the guard asked
      // for a card in hand (`bot:own-scores`, 2026-12-30).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 4);
      onBoard(game, "Lier, Disciple of the Drowned", A);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Craw Wurm", B);
      game.debugSpawn("Murder", A, "graveyard");
      game.debugSpawn("Scathe Zombies", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pass-priority",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...([false, true] as const).map((spell) =>
    asked({
      name: `keeps the mana of the Murder it holds through Bob's turn rather than draw a card with it${spell ? ", with his Craw Wurm on the stack" : ""}`,
      rule: "What is kept for a better moment keeps its mana on the other players' turns too, where that moment is.",
      position(registry) {
        // Dina, Essence Brewer gave up a 5/5 for a third of a point in an
        // opponent's upkeep with the last two mana, and Infernal Grasp, held at
        // 37 for Toralf, couldn't be cast (`bot:own-scores`, 2026-12-30). Kept
        // in the upkeep alone, the mana went a window later, under a creature
        // spell the draw was no answer to.
        const game = table(registry, [A, B, C, D], B);
        lands(game, "Swamp", A, 2);
        lands(game, "Island", A, 2);
        lands(game, "Forest", B, 6);
        onBoard(game, "Azure Mage", A);
        onBoard(game, "Baneslayer Angel", B);
        game.debugSpawn("Murder", A, "hand");
        holding(game, [B, C, D], 4);
        if (spell) castAndPassTo(game, B, game.debugSpawn("Craw Wurm", B, "hand"), A);
        else game.advanceUntil((s) => s.priority.holder === A || s.result.over);
        if (game.state.turn.step !== "precombat-main" || game.state.priority.holder !== A) {
          return { passed: false, detail: "alice never held priority in bob's main phase" };
        }
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: action.type === "pass-priority",
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "kills the vanilla blocker in the way of an attack that ends its controller",
    rule: "A removal held for a better target still clears the way to a kill this turn.",
    position(registry) {
      // What the hold above mustn't cost (`clearsTheWayToKill`): bob on 6,
      // a Craw Wurm ready to attack, his one blocker a Centaur Courser.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Craw Wurm", A);
      const courser = onBoard(game, "Centaur Courser", B);
      game.state.players[B].life = 6;
      const murder = game.debugSpawn("Murder", A, "hand");
      holding(game, [B, C, D], 4);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === murder && firstTarget(action) === courser,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "lets a vanilla 3/3 by a Counterspell while every opponent holds cards",
    rule: "A creature spell that is only a body below a 4/4 for five isn't worth a counterspell with better spells still to come.",
    position(registry) {
      // The same report: counterspells fired at the first spell cast.
      // Counterspell, and Force of Will with a card pitched, went at a
      // Centaur Courser with four cards in each opponent's hand
      // (`COUNTER_BODY_FLOOR`).
      const game = table(registry, [A, B, C, D], B);
      lands(game, "Island", A, 5);
      lands(game, "Forest", B, 8);
      const counterspell = game.debugSpawn("Counterspell", A, "hand");
      holding(game, [B, C, D], 4);
      const courser = game.debugSpawn("Centaur Courser", B, "hand");
      castAndPassTo(game, B, courser, A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === counterspell),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Force of Will from a Cultivate with Y'shtola out",
    rule: "A cast trigger is there for any later cast: it is no reason to spend a counterspell on a spell not worth one.",
    position(registry) {
      // The same report: "Y'shtola firing off counters as soon as she draws
      // them". Her trigger (2 at each opponent, 2 life for a noncreature
      // spell of mana value 3 or more) outscored the two cards, so Force of
      // Will with a card pitched went at a Cultivate that the same board
      // without her lets by (`castForItsTriggers`).
      const game = table(registry, [A, B, C, D], B);
      onBoard(game, "Y'shtola, Night's Blessed", A);
      lands(game, "Island", A, 3);
      lands(game, "Swamp", A, 2);
      lands(game, "Forest", B, 8);
      const force = game.debugSpawn("Force of Will", A, "hand");
      game.debugSpawn("Frantic Search", A, "hand");
      holding(game, [B, C, D], 4);
      const cultivate = game.debugSpawn("Cultivate", B, "hand");
      castAndPassTo(game, B, cultivate, A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === force),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "counters a Craterhoof Behemoth with Rewind with Y'shtola out",
    rule: "The hold is for a counter fired only for its cast trigger: a spell worth countering is still countered.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      onBoard(game, "Y'shtola, Night's Blessed", A);
      lands(game, "Island", A, 3);
      lands(game, "Swamp", A, 2);
      lands(game, "Forest", B, 8);
      const rewind = game.debugSpawn("Rewind", A, "hand");
      holding(game, [B, C, D], 4);
      const hoof = game.debugSpawn("Craterhoof Behemoth", B, "hand");
      castAndPassTo(game, B, hoof, A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === rewind && firstTarget(action) === hoof,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "fires Rewind at a Cultivate when Y'shtola's trigger ends an opponent",
    rule: "A cast trigger that ends a player is a reason to cast, whatever the spell is aimed at.",
    position(registry) {
      // What the hold mustn't cost: carol on 2, and Y'shtola's trigger deals
      // 2 to each opponent for any noncreature spell of mana value 3 or more.
      const game = table(registry, [A, B, C, D], B);
      onBoard(game, "Y'shtola, Night's Blessed", A);
      lands(game, "Island", A, 3);
      lands(game, "Swamp", A, 2);
      lands(game, "Forest", B, 8);
      game.state.players[C].life = 2;
      const rewind = game.debugSpawn("Rewind", A, "hand");
      holding(game, [B, C, D], 4);
      const cultivate = game.debugSpawn("Cultivate", B, "hand");
      castAndPassTo(game, B, cultivate, A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === rewind,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Beast Within through a discard to hand size with a commander one hit from 21",
    rule: "An answer to what ends us next turn is the last card a discard gives up.",
    position(registry) {
      // Kept game S9HYT-1, turn 25 (2026-12-07): Dromoka's bot discarded 18
      // to hand size, Beast Within among them, with Queen Marchesa at 18
      // commander damage; the Sword of Hearth and Home went on her the next
      // turn and she killed it at 47 life (`answersToKeep`).
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 47;
      const marchesa = onBoard(game, "Queen Marchesa", B);
      game.state.objects[marchesa].isCommander = true;
      game.state.players[A].commanderDamageTaken = { [marchesa]: 18 };
      for (const blocker of ["Grizzly Bears", "Grizzly Bears"]) onBoard(game, blocker, A);
      lands(game, "Forest", A, 3);
      const beast = game.debugSpawn("Beast Within", A, "hand");
      // The live hand's keeps and more of its cards: each read above an
      // instant answer.
      for (const big of [
        "Adeline, Resplendent Cathar", "Moonshaker Cavalry", "Tendershoot Dryad", "Cryptolith Rite", "Mondrak, Glory Dominus",
        "King Darien XLVIII", "Collective Blessing", "Eternal Witness", "Trostani Discordant", "Overrun", "Harmonize",
      ]) {
        game.debugSpawn(big, A, "hand");
      }
      const failed = toSecondMain(game);
      if (failed !== null) return failed;
      game.dispatch({ type: "pass-priority", player: A });
      game.advanceUntil((s) => s.awaiting?.kind === "discard" || s.turn.step === "cleanup" || s.result.over);
      if (game.state.awaiting?.kind !== "discard") return { passed: false, detail: "no discard to hand size was asked" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "discard" && !action.cards.includes(beast),
          detail: `discarding to seven with Marchesa at 18 commander damage, chose ${describeAction(action).slice(0, 200)}`,
        }),
      };
    },
  }),
  asked({
    name: "shatters Mjölnir, not Chromatic Lantern, with a creature there to carry it",
    rule: "An Equipment that works by attack triggers is worth what it does, not its bare mana value, while its controller has a creature to wear it.",
    position(registry) {
      // Kept game PZV3D-3, turn 10 (2026-12-07): Parapet Thrasher took
      // Chromatic Lantern over Mjölnir and Greatsword of Tyr, which then dealt
      // it 11. "Whenever equipped creature attacks" adds nothing to the
      // host's P/T, so the equipment read as a bare permanent.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 2);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Hill Giant", B);
      const hammer = onBoard(game, "Mjölnir, Storm Hammer", B);
      onBoard(game, "Chromatic Lantern", B);
      lands(game, "Plains", B, 4);
      game.debugSpawn("Shatter", A, "hand");
      const failed = toSecondMain(game);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && (action.targets ?? []).some((t) => t !== null && t.kind === "object" && t.object === hammer),
          detail: `chose ${describeAction(action).slice(0, 200)}`,
        }),
      };
    },
  }),
  {
    name: "scores Vandalblast's overload before its single targets when the search is cut short",
    rule: "Under the clock, an overloaded spell is scored ahead of the same card's one-target fillings.",
    run(weights, registry) {
      // Kept game XTP2N-7, turn 23 (2026-12-07): the clock stopped the
      // search fifteen fillings in, every one a single target, and
      // Vandalblast went at one artifact; its overload took Caduceus too. A
      // count budget cuts it short the same way, and replays.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 5);
      onBoard(game, "Grizzly Bears", A);
      for (const rock of ["Sol Ring", "Arcane Signet", "Mind Stone", "Fellwar Stone", "Thought Vessel"]) onBoard(game, rock, B);
      lands(game, "Forest", B, 3);
      game.debugSpawn("Vandalblast", A, "hand");
      const failed = toSecondMain(game);
      if (failed !== null) return failed;
      const action = new EvalBotController(A, registry, { weights, maxSimulations: 3 }).act(viewOf(game, A));
      return {
        passed: action.type === "cast-spell" && action.overload === true,
        detail: `three simulations, chose ${describeAction(action).slice(0, 200)}`,
      };
    },
  },
  {
    name: "scores a blocker before v1's pick when dead to the crackback and the search is cut short",
    rule: "Dead to the crackback, a creature that could block is scored first.",
    run(weights, registry) {
      // Kept game RNTCX-3, turn 30 (2026-12-06): two rollouts fitted the
      // clock, Pass and v1's Clever Concealment on a Profane Memento, and
      // Derevi passed with Incubation Druid in hand and died to the swing.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 8;
      lands(game, "Plains", A, 2);
      lands(game, "Forest", A, 2);
      onBoard(game, "Profane Memento", A);
      for (const big of ["Craw Wurm", "Craw Wurm"]) onBoard(game, big, B);
      lands(game, "Forest", B, 3);
      const druid = game.debugSpawn("Incubation Druid", A, "hand");
      game.debugSpawn("Clever Concealment", A, "hand");
      const failed = toSecondMain(game);
      if (failed !== null) return failed;
      const action = new EvalBotController(A, registry, { weights, maxSimulations: 2 }).act(viewOf(game, A));
      return {
        passed: action.type === "cast-spell" && action.card === druid,
        detail: `two simulations at 8 life before two Craw Wurms, chose ${describeAction(action).slice(0, 200)}`,
      };
    },
  },
  asked({
    name: "casts Fated Clash into a bigger board, sparing one of theirs",
    rule: "A wipe that spares one opponent's creature by its own text is still a wipe: the spared creature is its price, not help given away.",
    position(registry) {
      // Kept game R5UWA-13 (2026-12-07): Zurgo's bot held Fated Clash from
      // turn 4 to its loss on turn 19 while Aerith grew past it. The rule
      // that drops help to an opponent's creature at home dropped every
      // filling of its "target creature an opponent controls gains
      // indestructible", so it was never scored.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 5);
      onBoard(game, "Grizzly Bears", A);
      for (const big of ["Craw Wurm", "Craw Wurm", "Serra Angel"]) onBoard(game, big, B);
      lands(game, "Forest", B, 5);
      const clash = game.debugSpawn("Fated Clash", A, "hand");
      holding(game, [B], 3);
      const failed = toSecondMain(game);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === clash,
          detail: `with two Craw Wurms and a Serra Angel against a Grizzly Bears, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "piles its blockers onto a trampler when one chump leaves it dead",
    rule: "A trampler's damage past its blockers is what their toughness doesn't soak: when one chump still dies to it, every blocker that soaks enough is the block that lives.",
    position(registry) {
      // Kept game 4FW2C-1, turn 29 (2026-12-07): at 12 life against a 22/10
      // trampling Cloud, the bot chumped with one 1/1 Hero token and died to
      // the 21 through; all five blockers (11 toughness) left it on 1. Here
      // Ghalta's 12 at 8 life: one Bear lets 10 through, two let 8 (dead
      // either way), three let 6.
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 8;
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", A);
      const ghalta = onBoard(game, "Ghalta, Primal Hunger", B);
      const failed = bobAttacks(game, [ghalta]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge(action) {
          const blocks = action.type === "declare-blockers" ? action.blocks : [];
          const onGhalta = blocks.filter((b) => b.attacker === ghalta).length;
          return { passed: onGhalta >= 3, detail: `blocked Ghalta with ${onGhalta}: ${describeAction(action).slice(0, 200)}` };
        },
      };
    },
  }),
  asked({
    name: "blocks with every lifelink Soldier when the life they gain is what keeps it alive",
    rule: "A lifelink blocker gains life as it blocks: against an attack too wide to stop, the blocks that gain the most are the ones that survive it.",
    position(registry) {
      // The other half of the watched Nullmage Shepherd turn (2026-11-15):
      // seventeen 2/2 Zombies into ten 1/1 lifelink Soldiers at 12 life.
      // Each block stops 2 and gains 1, so eight blocks or more live (ten
      // leave it at 8) and seven or fewer die.
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 12;
      const soldiers = onBoard(game, "Lifelink Soldier Token", A);
      game.state.objects[soldiers].isToken = true;
      game.state.objects[soldiers].stackCount = 10;
      const zombies = onBoard(game, "Zombie Token", B);
      game.state.objects[zombies].isToken = true;
      game.state.objects[zombies].stackCount = 17;
      const failed = bobAttacks(game, [zombies]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge(action) {
          const blocks = action.type === "declare-blockers" ? action.blocks : [];
          const blocking = blocks.reduce((n, b) => n + (b.count ?? 1), 0);
          return { passed: blocking >= 8, detail: `blocked with ${blocking}: ${describeAction(action).slice(0, 300)}` };
        },
      };
    },
  }),
  asked({
    name: "does not tap its token blockers away in the attacker's main phase for a Sol Ring",
    rule: "Blockers tapped before an attack are blocks not made: at 15 life in front of 16 power, four of five lifelink Soldiers are worth more home than a Sol Ring.",
    position(registry) {
      // The same game replayed after the fixes above (2026-11-15): in Grave
      // Danger's upkeep, at 15 life, Token Triumph tapped four of its five
      // lifelink Soldiers to Nullmage Shepherd for a Talisman, and died to
      // the attack once Liliana shrank the fifth. Here: five attackers, 16
      // power, at 15 life. Not arithmetic: one chump keeps it alive on 6
      // either way, and the rollouts' defender was v1, which only chumps to
      // stay alive, so the four Soldiers blocked nothing in the rollout
      // where they stayed home and tapping them read as free (−85.4 against
      // −88.9; a training scenario for a morning). Fixed: our own seat in a
      // priority rollout blocks by v2's block search where an attack is
      // still to come (`RealBlocksController`).
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 15;
      const shepherd = onBoard(game, "Nullmage Shepherd", A, true);
      const soldiers = onBoard(game, "Lifelink Soldier Token", A);
      game.state.objects[soldiers].isToken = true;
      game.state.objects[soldiers].stackCount = 5;
      onBoard(game, "Sol Ring", B);
      for (const name of ["Craw Wurm", "Hill Giant", "Hill Giant", "Grizzly Bears", "Grizzly Bears"]) onBoard(game, name, B);
      game.dispatch({ type: "pass-priority", player: B });
      if (game.state.priority.holder !== A || game.state.turn.step !== "precombat-main") {
        return { passed: false, detail: `alice never got priority in bob's main phase (${game.state.turn.step})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === shepherd),
          detail: `chose ${describeAction(action).slice(0, 200)}`,
        }),
      };
    },
  }),
  asked({
    name: "does not tap its blockers for a card in one opponent's turn with the next opponent's board lethal",
    rule: "A creature tapped in another player's turn stays tapped through every turn before our own: the players still to attack are a crackback too.",
    position(registry) {
      // Found by `bot:losses` (2026-11-15, the upgraded precons, seed 3):
      // Grave Danger's bot, on 30 life with nine creatures tapped from its
      // own attack, blocked Mardu Surge's tokens with its last three and then
      // tapped those three to Cryptbreaker for a card. The next player swung
      // 20 power into no blockers after a Jarad activation, and a third had
      // 45 power waiting. The tap guard was asked in our own turn only.
      // Here: Bob's Bears is blocked, and Carol, next, has 24 power in front
      // of our 20 life. With three blockers home one Wurm gets through.
      const game = table(registry, [A, B, C], B);
      game.state.players[A].life = 20;
      const breaker = onBoard(game, "Cryptbreaker", A);
      const corpse = onBoard(game, "Walking Corpse", A);
      onBoard(game, "Walking Corpse", A);
      const bears = onBoard(game, "Grizzly Bears", B);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", C);
      const failed = bobAttacks(game, [bears]);
      if (failed !== null) return failed;
      game.dispatch({ type: "declare-blockers", player: A, blocks: [{ blocker: corpse, attacker: bears }] });
      game.advanceUntil((s) => s.priority.holder === A || s.turn.step !== "declare-blockers" || s.result.over);
      if (game.state.priority.holder !== A || game.state.turn.step !== "declare-blockers") {
        return { passed: false, detail: `alice never got priority after blocking (${game.state.turn.step})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && action.source === breaker),
          detail: `chose ${describeAction(action).slice(0, 200)}`,
        }),
      };
    },
  }),
  asked({
    name: "chumps the 17/15 that kills it rather than kill five 1/1s",
    rule: "Staying alive comes before a good block: a blocker already on a small attacker moves to the one whose damage is the game.",
    position(registry) {
      // Found by `bot:losses` (2026-11-15, the upgraded precons, seed 2):
      // Sultai Arisen's bot, on 16 life, put all five of its blockers on 1/1
      // Warrior tokens and let a 17/17 Yahenni through. v1's blocks are made
      // for value first (each 2/2 kills a 1/1 and lives) and chump with what
      // is left, which was nothing; v2's climb starts there, and neither
      // taking a block off nor the wide block (as many blocks, so never
      // tried) got it out. Here: a 17/15 and six 1/1s into five Bears.
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 16;
      for (let i = 0; i < 5; i += 1) onBoard(game, "Grizzly Bears", A);
      const wurm = onBoard(game, "Craw Wurm", B);
      game.state.objects[wurm].counters["+1/+1"] = 11;
      const small = Array.from({ length: 6 }, () => onBoard(game, "Memnite", B));
      const failed = bobAttacks(game, [wurm, ...small]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge(action) {
          const blocks = blocksOf(action) ?? [];
          return { passed: blocks.some((b) => b.attacker === wurm), detail: describeAction(action).slice(0, 300) };
        },
      };
    },
  }),
  asked({
    name: "chumps the double striker its first blocks left unblocked",
    rule: "Blocks that lose the game are thrown out for the widest block, even when it is no more blocks than the ones that lost.",
    position(registry) {
      // The same turn where v1's arithmetic says it lives: a 9/9 with double
      // strike is 9 power to v1's chump count, under 16 life, so v1 leaves
      // its five Bears on the five 1/1s and takes 18. Only the search sees
      // it die, and only the wide block gets out.
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 16;
      for (let i = 0; i < 5; i += 1) onBoard(game, "Grizzly Bears", A);
      const ace = onBoard(game, "Fencing Ace", B);
      game.state.objects[ace].counters["+1/+1"] = 8;
      const small = Array.from({ length: 5 }, () => onBoard(game, "Memnite", B));
      const failed = bobAttacks(game, [ace, ...small]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge(action) {
          const blocks = blocksOf(action) ?? [];
          return { passed: blocks.some((b) => b.attacker === ace), detail: describeAction(action).slice(0, 300) };
        },
      };
    },
  }),
  asked({
    name: "divides Dragonlord Atarka's 5 to kill the 4/4 and the 1/1",
    rule: "Damage divided as you choose is divided to kill: each target what is lethal to it, not an even share and not all of it on one.",
    position(registry) {
      // Reported from a live game (2026-11-15): "bots still don't understand
      // splitting damage". A bot's Dragonlord Atarka dealt all 5 to Gisa and
      // Geralf, a 4/4. Neither bot ever named a division, so the engine split
      // a divided amount evenly: over the 4/4 and a 1/1 that is 3 and 2, which
      // kills only the 1/1, and the search rightly preferred all 5 on the
      // 4/4. 4 and 1 kills both and was never a candidate.
      const game = table(registry, [A, B], A);
      const big = onBoard(game, "Gisa and Geralf", B);
      const small = onBoard(game, "Llanowar Elves", B);
      game.debugSpawn("Dragonlord Atarka", A, "battlefield", { announceEntry: true });
      game.advanceUntil((s) => s.awaiting !== null || s.result.over);
      if (game.state.awaiting?.kind !== "choose-targets" || game.state.awaiting.player !== A) {
        return { passed: false, detail: "Atarka's trigger never asked for its targets" };
      }
      return {
        game,
        player: A,
        judge(action) {
          if (action.type !== "choose-targets") return { passed: false, detail: describeAction(action).slice(0, 200) };
          const aimed = action.targets.flat().filter((t): t is TargetRef => t !== null && t !== undefined);
          const at = (id: ObjectId): number => {
            const i = aimed.findIndex((t) => t.kind === "object" && t.object === id);
            return i < 0 ? 0 : (action.division?.[i] ?? Math.floor(5 / aimed.length));
          };
          return { passed: at(big) >= 4 && at(small) >= 1, detail: `${at(big)} to the 4/4, ${at(small)} to the 1/1` };
        },
      };
    },
  }),
  asked({
    name: "casts Forked Lightning for 3 and 1 to kill the 3/3 and the 1/1",
    rule: "A spell's divided damage is divided to kill, as a trigger's is: the shares are chosen with the targets.",
    position(registry) {
      // The same fault in a cast (BACKLOG since 2026-10-18: "neither bot ever
      // sets a cast's `division`"). 4 damage over a Hill Giant and Llanowar
      // Elves split evenly is 2 and 2: the Giant lives. 3 and 1 kills both.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 4);
      const giant = onBoard(game, "Hill Giant", B);
      const elves = onBoard(game, "Llanowar Elves", B);
      const lightning = game.debugSpawn("Forked Lightning", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          if (action.type !== "cast-spell" || action.card !== lightning) return { passed: false, detail: describeAction(action).slice(0, 200) };
          const aimed = (action.targets ?? []).filter((t): t is TargetRef => t !== null && t !== undefined);
          const at = (id: ObjectId): number => {
            const i = aimed.findIndex((t) => t.kind === "object" && t.object === id);
            return i < 0 ? 0 : (action.division?.[i] ?? Math.floor(4 / aimed.length));
          };
          return { passed: at(giant) >= 3 && at(elves) >= 1, detail: `${at(giant)} to the 3/3, ${at(elves)} to the 1/1` };
        },
      };
    },
  }),
  asked({
    name: "takes riot's haste when the attack it allows is lethal",
    rule: "Riot's choice is the board's: haste when the creature attacking this turn wins, the counter when it can't attack this turn.",
    position(registry) {
      // The bots took the first option ("+1/+1 counter") every time: no
      // search weighed a word menu asked as a permanent enters (2026-11-16,
      // found fixing riot on tokens). Bob is at 2 with no blockers: a hasty
      // 2/2 kills him now, and a 3/3 that waits a turn does not.
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 2;
      lands(game, "Mountain", A, 1);
      lands(game, "Forest", A, 1);
      const goblin = game.debugSpawn("Zhur-Taa Goblin", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: goblin, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
      return {
        game,
        player: A,
        judge(action) {
          return {
            passed: action.type === "choose-creature-type" && action.creatureType === "Haste",
            detail: describeAction(action).slice(0, 120),
          };
        },
      };
    },
  }),
  asked({
    name: "takes riot's counter when the creature can't attack this turn",
    rule: "Riot's choice is the board's: haste when the creature attacking this turn wins, the counter when it can't attack this turn.",
    position(registry) {
      // The other half: after combat, haste is worth nothing, and the search
      // that now weighs the two must not talk itself out of the counter.
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 2;
      lands(game, "Mountain", A, 1);
      lands(game, "Forest", A, 1);
      const goblin = game.debugSpawn("Zhur-Taa Goblin", A, "hand");
      game.advanceUntil((s) => s.turn.step === "postcombat-main" && s.priority.holder === A);
      game.dispatch({ type: "cast-spell", player: A, card: goblin, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
      return {
        game,
        player: A,
        judge(action) {
          return {
            passed: action.type === "choose-creature-type" && action.creatureType === "+1/+1 counter",
            detail: describeAction(action).slice(0, 120),
          };
        },
      };
    },
  }),
  asked({
    name: "declines unleash's counter when it needs the creature to block",
    rule: "Unleash's counter costs the block: a creature that is the only thing between its controller and a lethal attack enters without it.",
    position(registry) {
      // Unleash's question is searched as riot's is (2026-11-16). Bob's Hill
      // Giant kills Alice, on 3, next turn unless something blocks it, and a
      // Rakdos Cackler with its counter can't block. The search alone took
      // the counter: it ends with our own turn, so the 2/2 that can't block
      // scored above the 1/1 that can. An answer is now checked against the
      // swing back, as an attack or a tap is (`openToCrackback`).
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 3;
      lands(game, "Swamp", A, 1);
      onBoard(game, "Hill Giant", B);
      const cackler = game.debugSpawn("Rakdos Cackler", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: cackler, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
      return {
        game,
        player: A,
        judge(action) {
          return {
            passed: action.type === "choose-creature-type" && action.creatureType === "No counter",
            detail: describeAction(action).slice(0, 120),
          };
        },
      };
    },
  }),
  asked({
    name: "sacrifices the bigger creature to an edict when the smaller is its only blocker for a flier",
    rule: "The blocker that keeps the bot alive this turn is not the fodder, and being exposed next turn is still better than dying in this one.",
    position(registry) {
      // v1 gives an edict its cheapest creature, the Giant Spider; Bob's
      // Serra Angel then has nothing with reach in its way and Alice, on 4,
      // dies this turn. The rollout sees that and gives up the Craw Wurm.
      // Here for the swing-back check on answers (2026-11-16), whose first
      // version undid it: keeping the Spider leaves Alice dead on paper to
      // the Angel a turn later, and that scored below dying now.
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 4;
      const spider = onBoard(game, "Giant Spider", A);
      const wurm = onBoard(game, "Craw Wurm", A);
      onBoard(game, "Serra Angel", B);
      lands(game, "Swamp", B, 2);
      const edict = game.debugSpawn("Diabolic Edict", B, "hand");
      game.dispatch({ type: "cast-spell", player: B, card: edict, targets: [{ kind: "player", player: A }] });
      game.advanceUntil((s) => (s.awaiting !== null && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting === null) return { passed: false, detail: "alice was never asked what to sacrifice" };
      return {
        game,
        player: A,
        judge(action) {
          const text = JSON.stringify(action);
          return { passed: text.includes(wurm) && !text.includes(spider), detail: describeAction(action).slice(0, 160) };
        },
      };
    },
  }),
  asked({
    name: "gives an opponent's Imperial Edict its Llanowar Elves, not the Craterhoof listed first",
    rule: "A vote or choice among the bot's own permanents for something that destroys or sacrifices the pick gives up the least valuable one.",
    position(registry) {
      // B339: as Malik, Grim Manipulator's opponent a bot sacrificed its
      // Craterhoof Behemoth over Llanowar Elves — a `vote` for a permanent
      // with only its own eligible fell back to the first one listed
      // (`votePermanent`). Imperial Edict is the same question, unsecret.
      const game = table(registry, [A, B], B);
      onBoard(game, "Craterhoof Behemoth", A);
      const elves = onBoard(game, "Llanowar Elves", A);
      lands(game, "Swamp", B, 2);
      const edict = game.debugSpawn("Imperial Edict", B, "hand");
      game.dispatch({ type: "cast-spell", player: B, card: edict, targets: [{ kind: "player", player: A }] });
      game.advanceUntil((s) => (s.awaiting !== null && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "choose-permanents") return { passed: false, detail: "alice was never asked to choose a creature" };
      return {
        game,
        player: A,
        judge(action) {
          const chosen = action.type === "choose-permanents" ? action.permanents : [];
          return {
            passed: chosen.length === 1 && chosen[0] === elves,
            detail: `chose ${chosen.map((id) => game.state.objects[id]?.cardName ?? id).join(", ") || describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "hands Head Games' victim the worst cards of their library, not their best",
    rule: "Cards chosen from an opponent's library for that opponent's hand are the least valuable ones there.",
    position(registry) {
      // B335: the search ranked an opponent's library best-first for a
      // destination of "hand" — which is always its owner's (rule 400.3) —
      // so Head Games and Jester's Mask could hand them their best.
      const game = table(registry, [A, B], A);
      lands(game, "Swamp", A, 5);
      for (let i = 0; i < 2; i += 1) game.debugSpawn("Hill Giant", B, "hand");
      const best = ["Craterhoof Behemoth", "Sol Ring", "Demonic Tutor"].map((name) => game.debugSpawn(name, B, "library"));
      // On top, so they are what's listed first, whichever end a spawn joins.
      const library = game.state.zones.perPlayer[B].library;
      game.state.zones.perPlayer[B].library = [...best, ...library.filter((id) => !best.includes(id))];
      const headGames = game.debugSpawn("Head Games", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: headGames, targets: [{ kind: "player", player: B }] });
      game.advanceUntil((s) => (s.awaiting !== null && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "choose-from-zone") return { passed: false, detail: "alice never searched bob's library" };
      return {
        game,
        player: A,
        judge(action) {
          const chosen = action.type === "choose-from-zone" ? action.chosen : [];
          return {
            passed: chosen.length === 2 && !chosen.some((id) => best.includes(id)),
            detail: `chose ${chosen.map((id) => game.state.objects[id]?.cardName ?? id).join(", ") || describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "names its own creatures' type for an opponent's Callous Oppressor",
    rule: "A type an opponent's permanent will spare is the type of what we have to lose: our own creatures, the most valuable first.",
    position(registry) {
      // B335: v1 named the type most common on the whole board and in its
      // own cards, which can be the Oppressor's controller's swarm. Here bob
      // has three Goblins; alice has a Dragon worth far more than her Elf.
      const game = table(registry, [A, B], B);
      onBoard(game, "Shivan Dragon", A);
      onBoard(game, "Llanowar Elves", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Goblin Piker", B);
      lands(game, "Island", B, 3);
      const oppressor = game.debugSpawn("Callous Oppressor", B, "hand");
      game.dispatch({ type: "cast-spell", player: B, card: oppressor, targets: [] });
      game.advanceUntil((s) => (s.awaiting !== null && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "choose-creature-type") return { passed: false, detail: "alice was never asked for a type" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-creature-type" && action.creatureType === "Dragon",
          detail: describeAction(action).slice(0, 120),
        }),
      };
    },
  }),
  ...([
    ["scries a Grizzly Bears away when the library under it is bigger threats", "Grizzly Bears", true],
    ["keeps a Shivan Dragon on top when the library under it is smaller cards", "Shivan Dragon", false],
  ] as const).map(([name, top, away]) =>
    asked({
      name,
      rule: "A scry keeps a card better than an average draw from the rest of the library and bottoms one worse.",
      position(registry) {
        // A scry changes the next draw, which a rollout to the end of the
        // turn doesn't reach, so every answer tied and v1's rule stood: keep
        // any spell in reach. The cards on top of our library that we know
        // are priced against an average draw now (`libraryTop`, 2026-11-24).
        const game = table(registry, [A, B], A);
        lands(game, "Forest", A, 6);
        lands(game, "Island", A, 2);
        const under = away
          ? ["Shivan Dragon", "Serra Angel", "Craw Wurm", "Air Elemental"]
          : ["Grizzly Bears", "Llanowar Elves", "Coral Eel", "Grizzly Bears"];
        const spawned = [0, 1, 2, 3, 4].flatMap(() => under.map((card) => game.debugSpawn(card, A, "library")));
        const looked = game.debugSpawn(top, A, "library");
        game.state.zones.perPlayer[A].library = [looked, ...spawned];
        const temple = game.debugSpawn("Temple of Mystery", A, "hand");
        game.dispatch({ type: "play-land", player: A, card: temple });
        game.advanceUntil((s) => (s.awaiting?.kind === "scry" && s.awaiting.player === A) || s.result.over);
        if (game.state.awaiting?.kind !== "scry") return { passed: false, detail: "the Temple never asked for a scry" };
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: action.type === "scry" && action.away.includes(looked) === away,
            detail: describeAction(action).slice(0, 120),
          }),
        };
      },
    }),
  ),
  asked({
    name: "exiles its graveyard's creatures to Sutured Ghoul",
    rule: "An \"any number\" that makes the permanent is taken: Sutured Ghoul with nothing exiled is a 0/0 and dies.",
    position(registry) {
      // v1's `chooseFromZone` returns its minimum, so it exiles nothing and
      // the Ghoul dies. v2 searches the answer and exiles them all (checked
      // 2026-11-16, which is what this holds).
      const game = table(registry, [A, B], A);
      lands(game, "Swamp", A, 7);
      for (const name of ["Craw Wurm", "Hill Giant", "Grizzly Bears"]) game.debugSpawn(name, A, "graveyard");
      const ghoul = game.debugSpawn("Sutured Ghoul", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: ghoul, targets: [] });
      game.advanceUntil((s) => (s.awaiting !== null && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting === null) return { passed: false, detail: "the Ghoul never asked what to exile" };
      return {
        game,
        player: A,
        judge(action) {
          const chosen = action.type === "choose-from-zone" ? action.chosen : [];
          return { passed: chosen.length === 3, detail: `exiled ${chosen.length} of 3: ${describeAction(action).slice(0, 120)}` };
        },
      };
    },
  }),
  asked({
    name: "casts its board wipe when the board in front of it kills it next turn",
    rule: "A play that takes the bot off a lethal board comes before anything that leaves it dead.",
    position(registry) {
      // Holds what is right on a small board, for whoever takes up the two
      // screened losses it was built from (`bot:losses`, 2026-11-16, BACKLOG):
      // Chaos Incarnate on 22 with one blocker in front of 27 power held
      // Deadly Tempest and paid eight mana for two Theater of Horrors pings;
      // Family Matters held Calamity of Cinders and cast two creatures. Both
      // died to the next swing. Here: Bob's four Wurms put 18 through Alice's
      // one blocker, and she is on 16 with the Tempest in hand and the mana
      // for it or for two pings. She holds it through combat and casts it:
      // the real boards, at four players, differ in something this doesn't.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 16;
      lands(game, "Swamp", A, 4);
      lands(game, "Mountain", A, 4);
      onBoard(game, "Theater of Horrors", A);
      onBoard(game, "Grizzly Bears", A);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", B);
      const tempest = game.debugSpawn("Deadly Tempest", A, "hand");
      // After combat: before it, a wipe is held on purpose (`heldForCombat`).
      game.advanceUntil((s) => (s.turn.step === "postcombat-main" && s.priority.holder === A) || s.result.over);
      if (game.state.turn.step !== "postcombat-main") return { passed: false, detail: `never reached the second main phase (${game.state.turn.step})` };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === tempest,
          detail: `chose ${describeAction(action).slice(0, 160)}`,
        }),
      };
    },
  }),
  asked({
    name: "takes unleash's counter with nothing to block",
    rule: "Unleash's counter costs the block: a creature that is the only thing between its controller and a lethal attack enters without it.",
    position(registry) {
      // The other half: no attacker to block, so the bigger creature it is.
      const game = table(registry, [A, B], A);
      lands(game, "Swamp", A, 1);
      const cackler = game.debugSpawn("Rakdos Cackler", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: cackler, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
      return {
        game,
        player: A,
        judge(action) {
          return {
            passed: action.type === "choose-creature-type" && action.creatureType === "+1/+1 counter",
            detail: describeAction(action).slice(0, 120),
          };
        },
      };
    },
  }),
  asked({
    name: "names even for Ashling's Prerogative when its two-drop's haste is lethal",
    rule: "A word chosen as a permanent enters is the board's: the one whose effect wins, not the first on the menu.",
    position(registry) {
      // "As this enters, choose odd or even" was answered "odd", the first
      // option, every time: no search weighed a permanent's own word menu
      // (BACKLOG, 2026-11-16; riot's and unleash's were searched by then).
      // Bob is at 2 with no blockers and Alice's Grizzly Bears came down this
      // turn: creatures of the chosen parity have haste, so "even" kills him
      // now and "odd" does nothing.
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 2;
      lands(game, "Mountain", A, 2);
      game.debugSpawn("Grizzly Bears", A, "battlefield");
      const prerogative = game.debugSpawn("Ashling's Prerogative", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: prerogative, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-creature-type") {
        return { passed: false, detail: "Ashling's Prerogative never asked odd or even" };
      }
      return {
        game,
        player: A,
        judge(action) {
          return {
            passed: action.type === "choose-creature-type" && action.creatureType === "even",
            detail: describeAction(action).slice(0, 120),
          };
        },
      };
    },
  }),
  asked({
    name: "names odd for Ashling's Prerogative when its three-drop's haste is lethal",
    rule: "A word chosen as a permanent enters is the board's: the one whose effect wins, not the first on the menu.",
    position(registry) {
      // The other half: a Trained Armodon (mana value 3) and Bob at 3. The
      // search that now weighs the two words must not lean to "even".
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 3;
      lands(game, "Mountain", A, 2);
      game.debugSpawn("Trained Armodon", A, "battlefield");
      const prerogative = game.debugSpawn("Ashling's Prerogative", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: prerogative, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-creature-type" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-creature-type") {
        return { passed: false, detail: "Ashling's Prerogative never asked odd or even" };
      }
      return {
        game,
        player: A,
        judge(action) {
          return {
            passed: action.type === "choose-creature-type" && action.creatureType === "odd",
            detail: describeAction(action).slice(0, 120),
          };
        },
      };
    },
  }),
  asked({
    name: "chumps with one token of a stack, not the stack",
    rule: "A chump block against lethal takes one token; the rest of a stack stays home.",
    position(registry) {
      // From the Mardu Surge autopsy: a lethal attacker chumped with a whole
      // stack of nine Soldiers — every token in it blocks when no count is
      // named.
      const game = table(registry, [A, B], B);
      const stack = onBoard(game, "Soldier Token", A);
      game.state.objects[stack].isToken = true;
      game.state.objects[stack].stackCount = 9;
      const wurm = onBoard(game, "Craw Wurm", B);
      game.state.objects[wurm].counters["+1/+1"] = 6;
      game.state.players[A].life = 5;
      const failed = bobAttacks(game, [wurm]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge(action) {
          const blocks = action.type === "declare-blockers" ? action.blocks : [];
          return {
            passed: blocks.length === 1 && blocks[0].blocker === stack && blocks[0].count === 1,
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  ...(
    [
      ["takes a Craw Wurm's hit at 35 rather than chump", "Craw Wurm", false],
      ["takes a commander's first small hit at 35 rather than chump", "Centaur Courser", true],
    ] as const
  ).map(([name, attacker, commander]) =>
    asked({
      name,
      rule: commander
        ? "Three commander damage of 21 isn't worth a creature, even a token."
        : "Six of 35 life isn't worth a creature, even a token.",
      position(registry) {
        // From the Mardu Surge autopsy: at 35 life v2 threw Soldier tokens
        // under attackers. `threat`, measured after the simulated combat,
        // grew with the damage taken, and commander damage counted 2 a point
        // from the first.
        const game = table(registry, [A, B, C, D], B);
        for (let i = 0; i < 2; i += 1) {
          const token = onBoard(game, "Soldier Token", A);
          game.state.objects[token].isToken = true;
        }
        game.state.players[A].life = 35;
        const hitter = onBoard(game, attacker, B);
        if (commander) game.state.objects[hitter].isCommander = true;
        const failed = bobAttacks(game, [hitter]);
        if (failed !== null) return failed;
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: (blocksOf(action) ?? []).length === 0,
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  {
    name: "kills a player with a stack of tokens",
    rule: "Ten stacked 1/1s are ten attackers: enough of them at the player on 8 kills him.",
    run(weights, registry, makeBot) {
      // From the Mardu Surge autopsy: the kill planner read a stack of ten
      // 1/1 tokens as one 1/1 and sent it at a player on 40.
      const game = table(registry, [A, B, C, D], A);
      for (const p of [A, C, D]) game.state.players[p].life = 40;
      game.state.players[B].life = 8;
      const stack = onBoard(game, "Soldier Token", A);
      game.state.objects[stack].isToken = true;
      game.state.objects[stack].stackCount = 10;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const atBob = attackers
        .filter((d) => d.defender === B)
        .reduce((n, d) => n + (d.count ?? game.state.objects[d.attacker]?.stackCount ?? 1), 0);
      return {
        passed: atBob >= 8,
        detail: `sent ${atBob} at bob (${attackers.map((d) => `${d.count ?? "all"}→${String(d.defender)}`).join(", ") || "nothing"})`,
      };
    },
  },
  asked({
    name: "sacrifices Tree of Redemption to Felothar, not Seedborn Muse",
    rule: "Felothar draws the sacrificed creature's toughness and discards its power: a 0/13 is thirteen cards, a 2/4 two.",
    position(registry) {
      // Reported from a live game (2026-10-06, no capture): a bot activated
      // Felothar, the Steadfast sacrificing Seedborn Muse (draw 4, discard
      // 2) with Tree of Redemption (draw 13, discard 0) on the board. v2's
      // candidate for an ability with a sacrifice cost takes the last
      // eligible permanent (`candidates.ts`'s `abilityCandidates`) — the
      // choice is never searched, so the effect's reading of the sacrificed
      // creature never decides it. Asked at the end of dave's turn, the one
      // before alice's: where the ability belongs — every card drawn is kept
      // (only the active player discards to hand size, rule 514.1) and
      // Felothar is untapped for alice's attack. In her own precombat main
      // the search rightly passed instead: tapping Felothar costs his 5
      // damage, and her cleanup would discard the Tree's thirteen to seven.
      const game = table(registry, [A, B, C, D], D);
      lands(game, "Forest", A, 4);
      const felothar = onBoard(game, "Felothar the Steadfast", A);
      const tree = onBoard(game, "Tree of Redemption", A);
      onBoard(game, "Seedborn Muse", A);
      game.advanceUntil((s) => (s.turn.step === "end" && s.priority.holder === A) || s.result.over);
      if (game.state.turn.step !== "end" || game.state.priority.holder !== A) {
        return { passed: false, detail: "never reached alice's priority in dave's end step" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === felothar && action.sacrifice === tree,
          detail: `chose ${action.type === "activate-ability" && action.sacrifice !== undefined ? `${describeAction(action)} sacrificing ${cardOf(game, action.sacrifice)}` : describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "lets Archmage Emeritus resolve before casting Abrade",
    rule: "A spell cast while our own cast payoff is still on the stack misses its trigger: let the payoff resolve first.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-06, no capture): Narset cast
      // Archmage Emeritus, then Abrade at Weathered Sentinels with the
      // Archmage still on the stack — and missed magecraft's draw. The
      // payoff went first (`payoffFirst`), but that return didn't record
      // `actedOn`, so the next window wasn't held (`holdPass`): it was
      // searched afresh, and Abrade now scored as well as Abrade later.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 4);
      lands(game, "Mountain", A, 2);
      appendJournal(game.state, { kind: "land-played", player: A });
      const archmage = game.debugSpawn("Archmage Emeritus", A, "hand");
      const abrade = game.debugSpawn("Abrade", A, "hand");
      onBoard(game, "Weathered Sentinels", B);
      const bot = makeBot(A, registry, weights);
      const first = bot.act(viewOf(game, A));
      if (!(first.type === "cast-spell" && first.card === archmage)) {
        return { passed: false, detail: `cast first: ${describeAction(first)}` };
      }
      game.dispatch(first);
      if (game.state.priority.holder !== A || game.state.objects[archmage]?.zone !== "stack") {
        return { passed: false, detail: "never held priority with the Archmage on the stack" };
      }
      const second = bot.act(viewOf(game, A));
      return {
        passed: !(second.type === "cast-spell" && second.card === abrade),
        detail: `with the Archmage on the stack, chose ${describeAction(second)}`,
      };
    },
  },
  {
    name: "lets Guttersnipe resolve before casting Lightning Bolt",
    rule: "An instant cast while our own Guttersnipe is still on the stack misses its 2 damage to each opponent: let it resolve first.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-08, no capture): the bot cast
      // Guttersnipe, then an instant in response to it — losing the 2 damage
      // to each opponent the instant would have dealt through Guttersnipe
      // had it waited. As with the Archmage above: the payoff goes first
      // (`payoffFirst`) without recording `actedOn`, so the window with
      // Guttersnipe on the stack is searched afresh. And `castPayoff` reads
      // only the battlefield, hand and command zone, so with the payoff on
      // the stack the pass is rolled out passive — the Bolt never cast — and
      // the Bolt now outscores it.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 4);
      appendJournal(game.state, { kind: "land-played", player: A });
      const guttersnipe = game.debugSpawn("Guttersnipe", A, "hand");
      const bolt = game.debugSpawn("Lightning Bolt", A, "hand");
      onBoard(game, "Grizzly Bears", B);
      const bot = makeBot(A, registry, weights);
      const first = bot.act(viewOf(game, A));
      if (!(first.type === "cast-spell" && first.card === guttersnipe)) {
        return { passed: false, detail: `cast first: ${describeAction(first)}` };
      }
      game.dispatch(first);
      if (game.state.priority.holder !== A || game.state.objects[guttersnipe]?.zone !== "stack") {
        return { passed: false, detail: "never held priority with Guttersnipe on the stack" };
      }
      const second = bot.act(viewOf(game, A));
      return {
        passed: !(second.type === "cast-spell" && second.card === bolt),
        detail: `with Guttersnipe on the stack, chose ${describeAction(second)}`,
      };
    },
  },
  {
    name: "gives Bob's attack on Carol trample with Towering Titan to finish her",
    rule: "Towering Titan's trample is for every creature: when another opponent's blocked attackers would trample over for lethal, one wall sacrificed kills a player.",
    run(weights, registry, makeBot) {
      // Found while chasing a live report (2026-10-08, `docs/bot-misplays.md`,
      // "Towering Titan's sacrifice activated several times"): the bot never
      // weighs the activation as worth a wall. Bob swings two Craw Wurms and a
      // Colossal Dreadmaw at Carol, on 12; she chumps all three. Through the
      // blocks only the Dreadmaw's own trample gets in, 4 over her Bear;
      // with "All creatures gain trample" the Wurms add 5 each over her
      // Elves — Carol is dead, for one of Alice's four walls. The search
      // sees the kill and scores it below passing: `scoreOutcome` takes
      // the strongest opponent and the average of the rest, so the weakest
      // one gone raises that average, and nothing counts a player removed.
      const game = table(registry, [A, B, C, D], B);
      const titan = onBoard(game, "Towering Titan", A);
      game.state.objects[titan].counters["+1/+1"] = 8;
      for (const wall of ["Wall of Omens", "Wall of Blossoms", "Wall of Roots", "Overgrown Battlement"]) {
        onBoard(game, wall, A);
      }
      const attackers = ["Craw Wurm", "Colossal Dreadmaw", "Craw Wurm"].map((name) => onBoard(game, name, B));
      const chumps = ["Llanowar Elves", "Grizzly Bears", "Llanowar Elves"].map((name) => onBoard(game, name, C));
      game.state.players[C].life = 12;
      const bot = makeBot(A, registry, weights);
      const taken = playOutTurn(game, bot, A, (g) => {
        const awaiting = g.state.awaiting;
        if (awaiting?.kind === "attackers" && awaiting.player === B) {
          g.dispatch({ type: "declare-attackers", player: B, attackers: attackers.map((attacker) => ({ attacker, defender: C })) });
          return true;
        }
        if (awaiting?.kind === "blockers" && awaiting.player === C) {
          g.dispatch({
            type: "declare-blockers",
            player: C,
            blocks: chumps.map((blocker, i) => ({ blocker, attacker: attackers[i] })),
          });
          return true;
        }
        return false;
      });
      const activations = taken.filter((a) => a.type === "activate-ability" && a.source === titan).length;
      return {
        passed: activations === 1 && game.state.players[C].hasLost,
        detail: `activated the Titan ${activations} time(s); Carol on ${game.state.players[C].life}`,
      };
    },
  },
  {
    name: "tramples a chump-blocked Towering Titan over for lethal",
    rule: "A blocked Titan with a chump blocker in front of it: one wall sacrificed for trample sends the rest of its damage through, and here that kills.",
    run(weights, registry, makeBot) {
      // Found beside the one above: Alice's 17/17 Titan attacks, the
      // defending player (on 15, as every opponent is here) chumps it with
      // a Grizzly Bears, and the bot lets the Bear soak all 17. Trample sends
      // 15 through, exactly lethal, for one wall. With the opponents alike,
      // the one removed leaves the strongest and the average as they were, so
      // the kill scores nothing and the wall decides it.
      const game = table(registry, [A, B, C, D], A);
      appendJournal(game.state, { kind: "land-played", player: A });
      const titan = onBoard(game, "Towering Titan", A);
      game.state.objects[titan].counters["+1/+1"] = 17;
      for (const wall of ["Wall of Omens", "Wall of Blossoms", "Wall of Roots", "Overgrown Battlement"]) {
        onBoard(game, wall, A);
      }
      const bears = new Map([B, C, D].map((p) => [p, onBoard(game, "Grizzly Bears", p)]));
      for (const p of [B, C, D]) game.state.players[p].life = 15;
      const bot = makeBot(A, registry, weights);
      let defender: PlayerId | null = null;
      const taken = playOutTurn(game, bot, A, (g) => {
        const awaiting = g.state.awaiting;
        if (awaiting?.kind !== "blockers" || awaiting.player === A) return false;
        const bear = bears.get(awaiting.player);
        const blocks = g.state.objects[titan]?.attacking === awaiting.player && bear !== undefined;
        if (blocks) defender = awaiting.player;
        g.dispatch({
          type: "declare-blockers",
          player: awaiting.player,
          blocks: blocks ? [{ blocker: bear, attacker: titan }] : [],
        });
        return true;
      });
      if (defender === null) return { passed: false, detail: "the Titan never attacked into a block" };
      const blocked: PlayerId = defender;
      const activations = taken.filter((a) => a.type === "activate-ability" && a.source === titan).length;
      return {
        passed: activations === 1 && game.state.players[blocked].hasLost,
        detail: `activated the Titan ${activations} time(s); ${blocked} on ${game.state.players[blocked].life}`,
      };
    },
  },
  {
    name: "taps a land, untaps it with Kiora and casts Ganax",
    rule: "An untap ability is one more mana: tap a land, untap it, cast the spell that mana pays for.",
    run(weights, registry, makeBot) {
      // A live capture (2026-10-06, "alice, turn 18"): four lands, Kiora,
      // Behemoth Beckoner on 2 loyalty and Ganax, Astral Hunter ({4}{R}) in
      // hand; v2 cast Temur Ascendancy. The line is tap a land for mana,
      // Kiora's −1 at it, then Ganax with the floating mana and four lands —
      // `untap-plans.ts`. Played out here step by step, every opponent
      // passing, until Ganax is cast or the bot does something else.
      const game = table(registry, [A, B, C, D], A);
      // Untapped, as in the capture: the tri-land and the cycling land enter
      // tapped even spawned onto the battlefield.
      for (const land of ["Frontier Bivouac", "Forest", "Sheltered Thicket", "Bountiful Landscape"]) {
        game.state.objects[onBoard(game, land, A)].tapped = false;
      }
      const kiora = onBoard(game, "Kiora, Behemoth Beckoner", A);
      game.state.objects[kiora].counters.loyalty = 2;
      appendJournal(game.state, { kind: "land-played", player: A });
      const ganax = game.debugSpawn("Ganax, Astral Hunter", A, "hand");
      game.debugSpawn("Temur Ascendancy", A, "hand");
      game.debugSpawn("Garruk's Uprising", A, "hand");
      const bot = makeBot(A, registry, weights);
      const played: string[] = [];
      for (let i = 0; i < 16; i += 1) {
        const zone = game.state.objects[ganax]?.zone;
        if (zone === "stack" || zone === "battlefield") break;
        const holder = game.state.priority.holder;
        if (game.state.awaiting !== null || holder === null || game.state.turn.step !== "precombat-main") break;
        if (holder !== A) {
          game.dispatch({ type: "pass-priority", player: holder });
          continue;
        }
        const action = bot.act(viewOf(game, A));
        played.push(describeAction(action));
        if (action.type === "pass-priority" && game.state.zones.shared.stack.length === 0) break;
        game.dispatch(action);
      }
      const zone = game.state.objects[ganax]?.zone;
      return {
        passed: zone === "stack" || zone === "battlefield",
        detail: `Ganax ${zone}; played ${played.join(" | ")}`,
      };
    },
  },
  {
    name: "aims Jace, Multiverse Architect's −3 at a token, whatever the deal of its library",
    rule: "Jace's −3 turns a 2/2 Army token into the library's next creature or planeswalker: worth it on most orders of the deck, so the bot fires it.",
    run(weights, registry, makeBot) {
      const wrong = jaceAtAToken(registry, weights, makeBot, 6);
      return { passed: wrong === null, detail: wrong ?? "the −3 at a token every turn" };
    },
  },
  {
    name: "makes a token for Jace, Multiverse Architect's −3, then uses it",
    rule: "With no token out, cast Lingering Souls first, then Jace's −3 turns a Spirit into the library's next creature.",
    run(weights, registry, makeBot) {
      const wrong = jaceMakesAToken(registry, weights, makeBot);
      return { passed: wrong === null, detail: wrong ?? "Lingering Souls, then the −3 at a Spirit" };
    },
  },
  {
    name: "sends only enough of a token stack to kill a planeswalker",
    rule: "Five 1/1s kill a five-loyalty planeswalker, and with 2/2s across the table some of the other eight stay home to block.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-05, no capture): a bot swung all
      // thirteen of its creature tokens at a planeswalker with 5 loyalty,
      // when five would have killed it and eight could have stayed back as
      // blockers. Neither bot could send part of a stack, so it was thirteen
      // or none; v2's climb now sends parts of one (`declareAttackers`).
      // Here the walker's controller has nothing to block with and the other
      // two opponents' crackback is far from lethal — so with the stack split,
      // the eight left over went at that player, until the crackback's
      // damage short of lethal had a price (`crackbackCost`). The user: "in
      // most cases you want to keep at least a few blockers back if there are
      // creatures on opponents' boards".
      const game = table(registry, [A, B, C, D], A);
      for (const p of [A, B, C, D]) game.state.players[p].life = 40;
      const stack = onBoard(game, "Soldier Token", A);
      game.state.objects[stack].isToken = true;
      game.state.objects[stack].stackCount = 13;
      const garruk = onBoard(game, "Garruk Wildspeaker", B);
      game.state.objects[garruk].counters.loyalty = 5;
      for (const p of [C, D]) for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", p);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const sent = (d: (typeof attackers)[number]): number =>
        d.count ?? game.state.objects[d.attacker]?.stackCount ?? 1;
      const atGarruk = attackers.filter((d) => d.defender === garruk).reduce((n, d) => n + sent(d), 0);
      const home = 13 - attackers.reduce((n, d) => n + sent(d), 0);
      return {
        passed: atGarruk >= 5 && atGarruk <= 6 && home >= 3,
        detail: `sent ${atGarruk} at Garruk, kept ${home} home (${attackers.map((d) => `${d.count ?? "all"}→${String(d.defender)}`).join(", ") || "nothing"})`,
      };
    },
  },
  {
    name: "does not send its commander into a gang block",
    rule: "Two blockers that kill the commander together are a block a defender makes; attack the open players instead.",
    run(weights, registry, makeBot) {
      // From the Grave Danger autopsy: v2's attack planner predicted blocks
      // with v1's, which never ganged up, while v2's defenders did — Gisa
      // died on 32 of her 120 attacks and was recast at +2 tax each time.
      const game = table(registry, [A, B, C, D], A);
      for (const p of [A, B, C, D]) game.state.players[p].life = 40;
      const gisa = onBoard(game, "Gisa and Geralf", A);
      game.state.objects[gisa].isCommander = true;
      onBoard(game, "Centaur Courser", B);
      onBoard(game, "Grizzly Bears", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return {
        passed: attackers.every((d) => d.defender !== B),
        detail: `attacked ${attackers.map((d) => String(d.defender)).join(", ") || "nobody"}`,
      };
    },
  },
  {
    name: "flies over a ground blocker",
    rule: "A flier attacks past a bigger creature that can't block it.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B], A);
      onBoard(game, "Serra Angel", A);
      onBoard(game, "Craw Wurm", B);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      return { passed: attackers.length === 1, detail: `attacked with ${attackers.length}` };
    },
  },
  asked({
    name: "kills the blocker worth more when its damage can kill only one",
    rule: "A double-blocked attacker with damage for one kill takes the card worth more (a 3/3), not the cheapest to kill (a 1/1 token).",
    position(registry) {
      // Reported from a live game (2026-12-10, room BFX2V): a bot's Kodama of
      // the West Tree (3/3) attacked into Ironwill Forger (3/3) and a 1/1
      // Goblin token. It dealt 2 to the Forger and 1 to the Goblin: the token
      // died, the Forger lived, and Kodama died either way. All 3 at the
      // Forger kills it instead.
      // No bot weighs this. Every controller's answer is the engine's standard
      // assignment (`combat/damage.ts`'s `standardAssignment`, through
      // `AutomaticController.assignCombatDamage`): lethal damage to the
      // blockers cheapest to kill first, as many as it reaches, and what is
      // left on the next one. The Goblin costs 1 and the Forger 3, so the
      // Goblin goes first and the 2 left are spent on the Forger for nothing.
      // Neither v1 nor v2 overrides it: no search, no weight, no card's worth.
      // Fixed 2026-12-10: the bots divide it themselves where it can't kill
      // every blocker (`controller.ts`'s `worthiestKills`).
      const game = table(registry, [A, B, C, D], A);
      const kodama = onBoard(game, "Kodama of the West Tree", A);
      const forger = onBoard(game, "Ironwill Forger", B);
      const goblin = onBoard(game, "Goblin Token", B);
      game.state.objects[goblin].isToken = true;
      // Read through a function: the game moves on under each dispatch.
      const asked = (): Game["state"]["awaiting"] => game.state.awaiting;
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === A) || s.result.over);
      if (asked()?.kind !== "attackers") return { passed: false, detail: "alice was never asked to attack" };
      game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: kodama, defender: B }] });
      game.advanceUntil((s) => (s.awaiting?.kind === "blockers" && s.awaiting.player === B) || s.result.over);
      if (asked()?.kind !== "blockers") return { passed: false, detail: "bob was never asked to block" };
      game.dispatch({
        type: "declare-blockers",
        player: B,
        blocks: [
          { blocker: forger, attacker: kodama },
          { blocker: goblin, attacker: kodama },
        ],
      });
      game.advanceUntil(
        (s) => (s.awaiting?.kind === "assign-combat-damage" && s.awaiting.player === A) || s.result.over || s.turn.step === "end",
      );
      const awaiting = asked();
      if (awaiting?.kind !== "assign-combat-damage") {
        return { passed: false, detail: "alice was never asked to divide Kodama's damage" };
      }
      const names = awaiting.blockers.map((id) => game.state.objects[id]?.cardName ?? String(id));
      const atForger = awaiting.blockers.indexOf(forger);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "assign-combat-damage" && (action.assignment[atForger] ?? 0) >= awaiting.lethal[atForger],
          detail:
            action.type === "assign-combat-damage"
              ? `assigned ${action.assignment.map((n, i) => `${n} to ${names[i]}`).join(", ")}`
              : `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "takes riot's haste on every creature a spell puts in when their attack together wins",
    rule: "Creatures entering together are one attack: haste on all three is lethal, so the first riot answer is haste even though one hasty creature alone kills nothing.",
    position(registry) {
      // Reported from a live game (2026-12-10, room NCCSY, turn 30): the
      // Surrak seat's Last March of the Ents put four Dragons in under Rhythm
      // of the Wild, and each took the +1/+1 counter. Played out from that
      // board, haste on all four also puts out Player 1's seat (18 to -8);
      // with the counters that seat lives on 4.
      // Each riot question is searched alone (`decisions/choose-creature-type.ts`,
      // v2's `bestDecision`): the creature's two answers are played out, the
      // others still to enter answered as v1 answers them (the counter). One
      // hasty Dragon alone attacks into a player it can't finish, and ends the
      // turn tapped; the counter is permanent. So the counter wins every time.
      // Fixed 2026-12-10: each riot answer is played out as the answer to
      // every riot asked after it (`DecisionRolloutController.riotWord`).
      // As live: one seat (dave) is already dead to an attacker alice has,
      // and the playouts' attack sends a hasty Dragon there too, where it
      // adds nothing. Bob, at 12 with no blockers, dies only to all three.
      const game = table(registry, [A, B, C, D], A);
      game.state.players[B].life = 12;
      game.state.players[D].life = 4;
      lands(game, "Forest", A, 8);
      onBoard(game, "Rhythm of the Wild", A);
      onBoard(game, "Craw Wurm", A);
      onBoard(game, "Craw Wurm", C);
      const march = game.debugSpawn("Last March of the Ents", A, "hand");
      const dragons = [0, 1, 2].map(() => game.debugSpawn("Shivan Dragon", A, "hand"));
      const asked = (): Game["state"]["awaiting"] => game.state.awaiting;
      game.dispatch({ type: "cast-spell", player: A, card: march, targets: [] });
      game.advanceUntil((s) => (s.awaiting?.kind === "choose-from-zone" && s.awaiting.player === A) || s.result.over);
      if (asked()?.kind !== "choose-from-zone") return { passed: false, detail: "Last March of the Ents never offered the Dragons" };
      game.dispatch({ type: "choose-from-zone", player: A, chosen: dragons });
      game.advanceUntil((s) => (s.awaiting?.kind === "choose-creature-type" && s.awaiting.player === A) || s.result.over);
      if (asked()?.kind !== "choose-creature-type") return { passed: false, detail: "riot was never asked" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-creature-type" && action.creatureType === "Haste",
          detail: action.type === "choose-creature-type" ? `chose ${action.creatureType}` : `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "brings the commander in twice with Defense of the Heart",
    rule: "Hellkite Courser puts the commander in and Miirym copies every Dragon: two Urenis, and what both find, twice.",
    position(registry) {
      // The user: "Usually the best pairing is hellkite courser with miirym to
      // double summon the commander and then double summon whatever creatures
      // ureni finds" (2026-12-16). Each card was scored alone and the best
      // single paired with the next two: it took Utvara Hellkite and
      // Broodcaller Scourge, 40th of 351 pairs (`enter-together.ts`).
      const game = table(registry, [A, B], B);
      onBoard(game, "Defense of the Heart", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", B);
      const ureni = game.debugSpawn("Ureni of the Unwritten", A, "command");
      game.state.objects[ureni].isCommander = true;
      const dragons = [
        "Miirym, Sentinel Wyrm", "Hellkite Courser", "Utvara Hellkite", "Broodcaller Scourge", "Ancient Silver Dragon",
        "Old Gnawbone", "Terror of the Peaks", "Scourge of Valkas", "Goldspan Dragon", "Dragonlord Atarka", "Marang River Regent",
        "Lathliss, Dragon Queen", "Ancient Copper Dragon", "Hellkite Tyrant", "Llanowar Elves", "Sakura-Tribe Elder",
      ];
      const { perPlayer } = game.state.zones;
      perPlayer[A].library = [];
      for (const name of dragons) for (const each of [name, "Forest", "Mountain"]) game.debugSpawn(each, A, "library");
      game.advanceUntil((s) => (s.awaiting?.kind === "choose-from-zone" && s.awaiting.player === A) || s.result.over);
      return {
        game,
        player: A,
        judge: (action) => {
          const names = action.type === "choose-from-zone" ? action.chosen.map((id) => game.state.objects[id]?.cardName ?? id) : [];
          return {
            passed: names.length === 2 && names.includes("Miirym, Sentinel Wyrm") && names.includes("Hellkite Courser"),
            detail: names.length > 0 ? `took ${names.join(" + ")}` : `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "takes two creatures with Defense of the Heart from a library full of them",
    rule: "\"Up to two\" creature cards onto the battlefield for free: take two, not one.",
    position(registry) {
      // Reported from a live game (2026-12-10, room NCCSY, turn 30): the
      // Surrak seat's Defense of the Heart was offered 22 creatures and put
      // in only Hellkite Courser. v1 takes two (`chooseFromZone`'s
      // `mostUsefulTo`, `take` = max); v2 searches candidates
      // (`decisions/choose-from-zone.ts`), listed smallest first and capped
      // at `MAX_DECISION_CANDIDATES` (32): taking none, then every single
      // card, then the pairs, so with 22 creatures only nine pairs are
      // listed, each with the one top-ranked card. Its best single beat v1's
      // pair, and the pair with that single in it was never tried. Fixed
      // 2026-12-10: a free "up to N" grows its best single card one card at
      // a time (`eval-bot.ts`'s `freeGain`, `GAIN_STEPS`).
      const game = table(registry, [A, B], B);
      onBoard(game, "Defense of the Heart", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", B);
      const names = ["Shivan Dragon", "Craw Wurm", "Serra Angel", "Hill Giant", "Centaur Courser", "Air Elemental", "Gray Ogre", "Grizzly Bears"];
      for (let i = 0; i < 24; i += 1) game.debugSpawn(names[i % names.length], A, "library");
      game.advanceUntil((s) => (s.awaiting?.kind === "choose-from-zone" && s.awaiting.player === A) || s.result.over);
      const awaiting = game.state.awaiting;
      if (awaiting?.kind !== "choose-from-zone") return { passed: false, detail: "Defense of the Heart's search never came" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-from-zone" && action.chosen.length === 2,
          detail:
            action.type === "choose-from-zone"
              ? `took ${action.chosen.map((id) => game.state.objects[id]?.cardName ?? id).join(" + ") || "nothing"}`
              : `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps its lands rather than sacrificing them to Zuran Orb at a healthy life total",
    rule: "A land is mana for the rest of the game; 2 life at 18, with nothing about to kill us, isn't worth one.",
    position(registry) {
      // Reported from a live game (2026-12-10, room NCCSY, turn 21): the
      // Hearthhull seat (shown as Korvold) sacrificed four lands to Zuran
      // Orb on one turn at 18-24 life, and six over the game, with Hearthhull
      // itself never out to make each one drain the table.
      // v2's search scores one sacrifice above passing: the land costs
      // `lands` (4.5), and the 2 life gains `life` (1) but also lowers
      // `threat` (subtracted, the opponents' power scaled by THREAT_LIFE/life:
      // 34.4 to 31.4 on that board), and the land in the graveyard was
      // counted castable (`graveyardCastable`, +1, a Ramunap Excavator out).
      // +0.55 net; each later sacrifice is searched again from the new board.
      // Fixed 2026-12-10: `threat` reads life we can gain at will for no
      // mana as life already had (`features.ts`'s `lifeAtWill`).
      const game = table(registry, [A, B, C, D], A);
      game.state.players[A].life = 18;
      lands(game, "Swamp", A, 5);
      onBoard(game, "Zuran Orb", A);
      // The turn's land drop already used, as on the live board: with it
      // left, a Swamp sacrificed and played again from the graveyard through
      // Ramunap Excavator is 2 life for nothing, and right.
      const played = game.debugSpawn("Swamp", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: played });
      onBoard(game, "Ramunap Excavator", A);
      for (const p of [B, C, D]) {
        onBoard(game, "Craw Wurm", p);
        onBoard(game, "Shivan Dragon", p);
      }
      game.state.players[A].lastAttackedBy = { [B]: game.state.turn.number - 1, [C]: game.state.turn.number - 2 };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "activate-ability" && game.state.objects[action.source]?.cardName === "Zuran Orb"),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),

  // --- answering on the stack ------------------------------------------------
  asked({
    name: "saves its creature from Lightning Bolt with Giant Growth",
    rule: "A pump in response to burn keeps the creature.",
    position(registry) {
      const game = table(registry, [A, B], B);
      onBoard(game, "Forest", A);
      onBoard(game, "Mountain", B);
      const courser = onBoard(game, "Centaur Courser", A);
      game.debugSpawn("Giant Growth", A, "hand");
      const bolt = game.debugSpawn("Lightning Bolt", B, "hand");
      castAndPassTo(game, B, bolt, A, [{ kind: "object", object: courser }]);
      if (game.state.zones.shared.stack.length === 0) {
        return { passed: false, detail: "the Bolt never went on the stack" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && firstTarget(action) === courser,
          detail: `with Bolt aimed at its 3/3, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      ["counters the wrath that would take its board", "Counterspell", "Island"],
      ["casts Heroic Intervention against a wrath", "Heroic Intervention", "Forest"],
    ] as const
  ).map(([name, answer, land]) =>
    asked({
      name,
      rule: "A board worth more than the opponent's is saved from a wrath when it can be.",
      position(registry) {
        const game = table(registry, [A, B], B);
        lands(game, land, A, 2);
        lands(game, "Plains", B, 4);
        onBoard(game, "Craw Wurm", A);
        onBoard(game, "Craw Wurm", A);
        const saving = game.debugSpawn(answer, A, "hand");
        const wrath = game.debugSpawn("Wrath of God", B, "hand");
        castAndPassTo(game, B, wrath, A);
        if (game.state.zones.shared.stack.length === 0) {
          return { passed: false, detail: "the wrath never went on the stack" };
        }
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: action.type === "cast-spell" && action.card === saving,
            detail: `with Wrath of God on the stack, chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
  asked({
    name: "Yahenni sacrifices to survive a wrath",
    rule: "With a wrath on the stack, a creature that dies anyway buys Yahenni indestructible.",
    position(registry) {
      // From a live game (Mardu Surge): the bot let a wrath take Yahenni,
      // Undying Partisan with another creature there to sacrifice.
      const game = table(registry, [A, B], B);
      lands(game, "Plains", B, 4);
      const yahenni = onBoard(game, "Yahenni, Undying Partisan", A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Craw Wurm", B);
      const wrath = game.debugSpawn("Wrath of God", B, "hand");
      castAndPassTo(game, B, wrath, A);
      if (game.state.zones.shared.stack.length === 0) {
        return { passed: false, detail: "the wrath never went on the stack" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === yahenni,
          detail: `with Wrath of God on the stack, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "Yahenni sacrifices to survive its own wrath",
    rule: "Having cast a wrath, Yahenni's controller sacrifices into it before it resolves.",
    run(weights, registry, makeBot) {
      // The live game's likelier shape (Mardu Surge runs Blasphemous Act).
      // One bot plays both windows: `holdPass` passed on a spell the bot had
      // just cast, since the cast was scored as everyone passing until it
      // resolved — a score that never includes a response of our own. It
      // now searches that window when the spell is our own wipe taking a
      // creature of ours (`ownWipeOnStack`).
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 8);
      const yahenni = onBoard(game, "Yahenni, Undying Partisan", A);
      onBoard(game, "Grizzly Bears", A);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Craw Wurm", B);
      const wipe = game.debugSpawn("Blasphemous Act", A, "hand");
      const reached = toSecondMain(game);
      if (reached !== null) return reached;
      const bot = makeBot(A, registry, weights);
      const cast = bot.act(viewOf(game, A));
      if (cast.type !== "cast-spell" || cast.card !== wipe) {
        return { passed: false, detail: `never cast the wipe: ${describeAction(cast)}` };
      }
      game.dispatch(cast);
      if (game.state.priority.holder !== A) return { passed: false, detail: "lost priority after casting" };
      const response = bot.act(viewOf(game, A));
      return {
        passed: response.type === "activate-ability" && response.source === yahenni,
        detail: `with its own Blasphemous Act on the stack, chose ${describeAction(response)}`,
      };
    },
  },
  asked({
    name: "Fogs a lethal attack",
    rule: "Facing lethal combat damage with a Fog in hand, cast the Fog.",
    position(registry) {
      const game = table(registry, [A, B], B);
      onBoard(game, "Forest", A);
      const wurm = onBoard(game, "Craw Wurm", B);
      game.debugSpawn("Fog", A, "hand");
      game.state.players[A].life = 5;
      // With no creature, Alice is never asked to block: she's asked at the
      // first window after the attack.
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
      game.dispatch({
        type: "declare-attackers",
        player: B,
        attackers: [{ attacker: wurm, defender: A }],
      });
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      if (game.state.turn.step !== "declare-attackers" && game.state.turn.step !== "declare-blockers") {
        return { passed: false, detail: `reached ${game.state.turn.step}, not the attack` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell",
          detail: `at 5 life with a 6/4 unblocked, chose ${describeAction(action)}`,
        }),
      };
    },
  }),

  // --- sequencing ------------------------------------------------------------
  asked({
    name: "casts the spell that uses all its mana",
    rule: "On three lands with a two-drop and a three-drop, the three-drop comes down.",
    position(registry) {
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 3);
      game.debugSpawn("Grizzly Bears", A, "hand");
      const courser = game.debugSpawn("Centaur Courser", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === courser,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "draws cards with nothing else to do",
    rule: "Harmonize on an empty turn is three cards for mana that would go unused.",
    position(registry) {
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 4);
      const harmonize = game.debugSpawn("Harmonize", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === harmonize,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),

  {
    name: "Skullclamps a 1/1 token for two cards",
    rule: "Equipping Skullclamp to a 1/1 token kills it for two cards: a card up.",
    run(weights, registry, makeBot) {
      // Two cards (+4) against the token's body and its one point of attack:
      // every creature counts `creatures` 2.5 whatever its size, so the body
      // scores about as much as the cards, and the attack tips it to passing.
      // Judged over the whole turn (2026-10-18): planning its turn, the bot
      // attacks with the token first and clamps it after combat, which is
      // better, and a judge of the first move alone called it a pass.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 2);
      const token = onBoard(game, "Soldier Token", A);
      game.state.objects[token].isToken = true;
      const clamp = onBoard(game, "Skullclamp", A);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const equipped = taken.some((a) => a.type === "activate-ability" && a.source === clamp);
      return { passed: equipped, detail: equipped ? "clamped the token" : `never clamped: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  {
    name: "sacrifices a 1/1 token to Deadly Dispute",
    rule: "A 1/1 token for two cards and a Treasure is a card up and more.",
    run(weights, registry, makeBot) {
      // The Skullclamp scenario's root from the other side (probed
      // 2026-10-03): v2 casts Deadly Dispute on a Treasure, or a mobilize
      // token due to die, but not on a Soldier token — the token's flat
      // `creatures` 2.5 outweighs two cards and a Treasure. Judged over the
      // whole turn, as the Skullclamp scenario is, and for the same reason.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      const token = onBoard(game, "Soldier Token", A);
      game.state.objects[token].isToken = true;
      const dispute = game.debugSpawn("Deadly Dispute", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === dispute);
      return { passed: cast, detail: cast ? "cast Deadly Dispute" : `never cast it: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  {
    name: "keeps Hill Giant where Goblin Bombardment would trade it for an Elvish Mystic",
    rule: "At a table of four a creature given up for one opponent's is a loss to the other two: a 3/3 isn't worth a mana elf.",
    run(weights, registry, makeBot) {
      // Full bots with an outlet, in kept games and in average decks
      // (2026-12-31): Grenzo, Havoc Raiser went for an Esper Sentinel, a 3/3
      // token for an Elvish Mystic. What an answer takes counts in full
      // (`aimedOutcome`), 8.7 points of a mana elf in the fourth round against
      // the Giant's 8, so the bot made the trade by 0.7 where its board came
      // out 5.7 worse.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 3);
      onBoard(game, "Goblin Bombardment", A);
      const giant = onBoard(game, "Hill Giant", A);
      onBoard(game, "Elvish Mystic", B);
      for (const player of [C, D]) for (const name of ["Hill Giant", "Craw Wurm"]) onBoard(game, name, player);
      game.state.turn.number = 13;
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const kept = game.state.objects[giant]?.zone === "battlefield";
      return { passed: kept, detail: kept ? "kept the Giant" : `gave it up: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  ...[
    { foe: "Colossal Dreadmaw", trades: false, name: "keeps three creatures from Teysa, Orzhov Scion, who would exile a plain 6/6 for them" },
    { foe: "Blightsteel Colossus", trades: true, name: "gives Teysa, Orzhov Scion three creatures to exile a Blightsteel Colossus" },
  ].map(
    ({ foe, trades, name }): BotScenario => ({
      name,
      rule: "Three creatures for one is a bad trade at a table of four, but for the one that kills a player a hit.",
      run(weights, registry, makeBot) {
        // A cost of several is asked for once the ability is on the stack, so
        // the action names none of them: the trade is read off the cost.
        const game = table(registry, [A, B, C, D], A);
        lands(game, "Plains", A, 4);
        onBoard(game, "Teysa, Orzhov Scion", A);
        for (const mine of ["Savannah Lions", "Silvercoat Lion", "Savannah Lions"]) onBoard(game, mine, A);
        const target = onBoard(game, foe, B);
        for (const player of [C, D]) onBoard(game, "Hill Giant", player);
        const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
        const gone = game.state.objects[target]?.zone !== "battlefield";
        return { passed: gone === trades, detail: gone ? "made the trade" : `kept them: ${taken.map(describeAction).slice(0, 3).join(" | ")}` };
      },
    }),
  ),
  {
    name: "gives a Goblin token to Goblin Bombardment for Dark Confidant",
    rule: "A 1/1 token for the creature that draws an opponent a card a turn is a good trade at any table.",
    run(weights, registry, makeBot) {
      // The other side of the trade above: priced too high, nothing would
      // ever be fed to an outlet.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 3);
      onBoard(game, "Goblin Bombardment", A);
      const token = onBoard(game, "Goblin Token", A);
      game.state.objects[token].isToken = true;
      const bob = onBoard(game, "Dark Confidant", B);
      for (const player of [C, D]) for (const name of ["Hill Giant", "Craw Wurm"]) onBoard(game, name, player);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const died = game.state.objects[bob]?.zone !== "battlefield";
      return { passed: died, detail: died ? "traded the token for it" : `left it: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  asked({
    name: "gives the creature a Murder is taking to Goblin Bombardment",
    rule: "A creature about to die is free to sacrifice: the damage costs nothing.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      lands(game, "Swamp", B, 3);
      const outlet = onBoard(game, "Goblin Bombardment", A);
      const giant = onBoard(game, "Hill Giant", A);
      onBoard(game, "Elvish Mystic", B);
      const murder = game.debugSpawn("Murder", B, "hand");
      castAndPassTo(game, B, murder, A, [{ kind: "object", object: giant }]);
      if (game.state.zones.shared.stack.length === 0) return { passed: false, detail: "Murder never went on the stack" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "activate-ability" && action.source === outlet && action.sacrifice === giant,
          detail: `with Murder on the stack, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...[
    { beside: null, passes: true, name: "holds The Chain Veil with no planeswalker to use it on" },
    { beside: "Ajani, Caller of the Pride", passes: false, name: "casts The Chain Veil beside a planeswalker" },
  ].map(
    ({ beside, passes, name }): BotScenario => ({
      name,
      rule: "The Chain Veil costs its controller 2 life at each end step they used no planeswalker: with none out it does nothing else.",
      run(weights, registry, makeBot) {
        // Cast with none by a full bot in Krenko's deck, and worth 8.5 ± 3.9
        // points of win chance less than a blank to the quick ones
        // (2026-12-31): the trigger that takes the life read as something the
        // Veil keeps doing (`standingWorth`), and the life it goes on taking
        // read as nothing.
        const game = table(registry, [A, B, C, D], A);
        lands(game, "Wastes", A, 5);
        if (beside !== null) onBoard(game, beside, A);
        for (const player of [B, C, D]) onBoard(game, "Craw Wurm", player);
        const veil = game.debugSpawn("The Chain Veil", A, "hand");
        const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
        const held = game.state.objects[veil]?.zone === "hand";
        return { passed: held === passes, detail: held ? "held it" : `cast it: ${taken.map(describeAction).join(" | ")}` };
      },
    }),
  ),
  {
    name: "holds Enter the Infinite with nothing to win with",
    rule: "Drawing the whole library loses the game two draws later unless something in it wins first.",
    run(weights, registry, makeBot) {
      // A full bot cast it on 40 life, drew 91 cards, cast Sol Ring, Arcane
      // Signet and Esper Sentinel, and lost to its second draw step after
      // (2026-12-31): a hand counted two points a card however few turns were
      // left to play it in (`countedHand`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 13);
      for (const player of [A, B, C, D]) onBoard(game, "Hill Giant", player);
      const deck = ["Craw Wurm", "Counterspell", "Serra Angel", "Island", "Divination", "Air Elemental", "Mind Stone", "Island"];
      game.state.zones.perPlayer[A].library = [];
      for (let i = 0; i < 72; i += 1) game.debugSpawn(deck[i % deck.length]!, A, "library");
      const infinite = game.debugSpawn("Enter the Infinite", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const held = game.state.objects[infinite]?.zone === "hand";
      return { passed: held, detail: held ? "held it" : `cast it: ${taken.map(describeAction).slice(0, 4).join(" | ")}` };
    },
  },
  {
    name: "sacrifices the 1/1 token to Deadly Dispute, not the Sol Ring beside it",
    rule: "A sacrifice cost is paid with the least of what may go: a mana rock that makes two a turn is worth more than a 1/1.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): the cost was offered to the search with the
      // cheapest choice alone (`withSacrificeChoices`), and the quick price
      // (`targetValue`) put Sol Ring at its mana value, 1, under the token:
      // Dispute was offered sacrificing the Ring and never cast.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 3);
      const token = onBoard(game, "Soldier Token", A);
      game.state.objects[token].isToken = true;
      const ring = onBoard(game, "Sol Ring", A);
      const dispute = game.debugSpawn("Deadly Dispute", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.find((a) => a.type === "cast-spell" && a.card === dispute);
      const gave = cast?.type === "cast-spell" ? cast.sacrifice : undefined;
      return {
        passed: gave === token && game.state.objects[ring]?.zone === "battlefield",
        detail: cast === undefined ? `never cast it: ${taken.map(describeAction).join(" | ")}` : `sacrificed ${gave === ring ? "Sol Ring" : gave === token ? "the token" : String(gave)}`,
      };
    },
  },
  asked({
    name: "Forked Bolt kills both 1/1s rather than one",
    rule: "Divided damage goes where each share kills: two 1/1s take one each, not both points on one or one at a player on 40.",
    position(registry) {
      // A probe (2026-12-11): ranked, the players sat between the two Elves,
      // and an "any number" group was offered as runs of that ranking only
      // (`targetCombos`), so both Elves together were never a candidate.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 1);
      const elves = onBoard(game, "Llanowar Elves", B);
      const mystic = onBoard(game, "Elvish Mystic", B);
      const bolt = game.debugSpawn("Forked Bolt", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          const aimed = action.type === "cast-spell" && action.card === bolt ? (action.targets ?? []) : [];
          const hits = (id: ObjectId) => aimed.some((t) => t?.kind === "object" && t.object === id);
          return { passed: hits(elves) && hits(mystic), detail: describeAction(action).slice(0, 200) };
        },
      };
    },
  }),
  asked({
    name: "casts Earthquake small enough to live through, on 5 life against four Bears",
    rule: "An X that hits its caster too is no larger than leaves the caster alive.",
    position(registry) {
      // A probe (2026-12-11): an X spell was offered at its largest X alone,
      // and at seven Mountains that Earthquake killed its caster, so she cast
      // nothing and died to the Bears' attack.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 5;
      lands(game, "Mountain", A, 7);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Grizzly Bears", B);
      const quake = game.debugSpawn("Earthquake", A, "hand");
      return {
        game,
        player: A,
        judge(action) {
          const x = action.type === "cast-spell" && action.card === quake ? (action.xValue ?? 0) : 0;
          return { passed: x >= 2 && x <= 4, detail: describeAction(action).slice(0, 200) };
        },
      };
    },
  }),
  asked({
    name: "Syncopates a tapped-out player's 10/10 at a small X",
    rule: "A counter's \"unless its controller pays {X}\" needs X past what that player can pay, however small.",
    position(registry) {
      // A probe (2026-12-11): the floor on small X instants (`xTooSmall`,
      // X_FLOOR 3) dropped Syncopate at X = 2, and the 10/10 resolved.
      const game = table(registry, [A, B], B);
      lands(game, "Island", A, 3);
      lands(game, "Forest", B, 5);
      const syncopate = game.debugSpawn("Syncopate", A, "hand");
      const giant = game.debugSpawn("Gigantosaurus", B, "hand");
      castAndPassTo(game, B, giant, A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === syncopate,
          detail: describeAction(action).slice(0, 200),
        }),
      };
    },
  }),
  {
    name: "Ajani Vengeant's +1 with no opponent's permanent goes on Ajani, not her own land",
    rule: "A tap or \"doesn't untap\" with only our own permanents to aim at goes on one that never taps.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): the slot ranked our own permanents least worth
      // first, a land at 0.5, so the +1 froze a Plains and the Hill Giant in
      // hand missed the next turn (`tapSlotValue`).
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 2);
      lands(game, "Mountain", A, 2);
      game.debugSpawn("Ajani Vengeant", A, "hand");
      game.debugSpawn("Hill Giant", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const plus = taken.find((a) => a.type === "activate-ability" && game.state.objects[a.source]?.cardName === "Ajani Vengeant" && a.abilityIndex === 0);
      const target = plus?.type === "activate-ability" ? plus.targets?.[0] : undefined;
      const object = target?.kind === "object" ? game.state.objects[target.object] : undefined;
      const ownLand = object !== undefined && object.controller === A && object.cardName !== "Ajani Vengeant" && ["Plains", "Mountain"].includes(object.cardName);
      return { passed: !ownLand, detail: taken.map(describeAction).join(" | ").slice(0, 300) };
    },
  },
  {
    name: "equips Kusari-Gama with three lands and nothing else to cast",
    rule: "Equipment attached to nothing is equipped when the mana has no other use.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): equipping scored the same as passing (the
      // ability Kusari-Gama grants is worth nothing to the evaluation), and
      // the tie kept passing four turns running (`isEquipDue`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 3);
      onBoard(game, "Hill Giant", A);
      const gama = onBoard(game, "Kusari-Gama", A);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const equipped = taken.some((a) => a.type === "activate-ability" && a.source === gama);
      return { passed: equipped, detail: equipped ? "equipped" : `never equipped: ${taken.map(describeAction).join(" | ")}` };
    },
  },
  {
    name: "doesn't recast Thalia into the Prodigal Pyromancer that shot her",
    rule: "A commander that died to a free ping, recast while the pinger stands, dies to it again on its owner's turn.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): Bob shoots on his own turn, past the end of
      // every rollout, so each recast scored five over passing and Thalia was
      // cast for 2, 4 and 6 (`holdsCommanderFromPinger`).
      const game = commanderTable(registry, "Thalia, Guardian of Thraben", "Plains", 6, 1);
      lands(game, "Mountain", B, 3);
      // Tapped: it shot Thalia on Bob's own turn, and untaps for his next.
      onBoard(game, "Prodigal Pyromancer", B, true);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.some((a) => castName(game, a) === "Thalia, Guardian of Thraben");
      return { passed: !cast, detail: taken.map(describeAction).join(" | ").slice(0, 300) || "passed the turn" };
    },
  },
  asked({
    name: "blocks a 5/3 with all three Guardian Lions, which kill it and live",
    rule: "Blockers that together deal lethal damage and all survive block together, three if two aren't enough.",
    position(registry) {
      // A probe (2026-12-11): the climb starts from v1's one block, and no
      // step added blockers to an attacker already blocked, nor tried three.
      const game = table(registry, [A, B], B);
      const lions = [0, 1, 2].map(() => onBoard(game, "Guardian Lions", A));
      const juggernaut = onBoard(game, "Mishra's Juggernaut", B);
      const failed = bobAttacks(game, [juggernaut]);
      if (failed !== null) return failed;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: lions.every((lion) => blocksOf(action)?.some((b) => b.blocker === lion && b.attacker === juggernaut) === true),
          detail: describeAction(action).slice(0, 200),
        }),
      };
    },
  }),
  asked({
    name: "trades a deathtouch 1/1 for a 6/4, not the 4/4 beside it",
    rule: "Either blocker kills it and dies: give up the one worth less.",
    position(registry) {
      // The swap of the next scenario with nothing damaged: v1's blocks take
      // the first creature listed that trades, the Air Elemental, and with
      // no block costing 6 life the climb never got from it to the Rats, at
      // 8 life or at 20 (found trying the Liliana game's block on other
      // creatures, 2026-12-16).
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 20;
      onBoard(game, "Air Elemental", A);
      const rats = onBoard(game, "Typhoid Rats", A);
      const wurm = onBoard(game, "Craw Wurm", B);
      const attacked = bobAttacks(game, [wurm]);
      if (attacked !== null) return attacked;
      return {
        game,
        player: A,
        judge: (action) => {
          const blocks = blocksOf(action) ?? [];
          return {
            passed: blocks.length === 1 && blocks[0].blocker === rats,
            detail: `blocked with ${blocks.map((b) => game.state.objects[b.blocker].cardName).join(" and ") || "nothing"}`,
          };
        },
      };
    },
  }),
  asked({
    name: "blocks with the creature that lives, not the one already damaged",
    rule: "Damage already marked counts toward lethal (rule 704.5g): a 4/4 with 3 on it dies to a 3/3 that a fresh 4/4 stops for nothing.",
    position(registry) {
      // The user's Liliana game (352VY-1, 2026-12-15, turn 30): in Narset's
      // third combat of the turn the bot playing their seat blocked Combat
      // Celebrant (4/1) with Vein Ripper, a 6/5 that had taken 4 blocking in
      // the first, and lost it with Darksteel Angel (indestructible)
      // untapped beside it. Two faults. v1's blocks read lethal damage off
      // toughness alone, so the Ripper read as living; they read what is left
      // of it now. And v2's climb started from v1's blocks and added a blocker
      // or took one off, never trading one for another: no block scored -97.1
      // and the Ripper's -95.4, so it stopped there, and the Angel's -81.3 was
      // never asked. At 8 life here for the same reason: every step off the
      // Serra Angel's block goes through taking 3.
      const game = table(registry, [A, B], B);
      game.state.players[A].life = 8;
      const hurt = onBoard(game, "Serra Angel", A);
      game.state.objects[hurt].damageMarked = 3;
      const fresh = onBoard(game, "Air Elemental", A);
      const giant = onBoard(game, "Hill Giant", B);
      const attacked = bobAttacks(game, [giant]);
      if (attacked !== null) return attacked;
      return {
        game,
        player: A,
        judge: (action) => {
          const blocks = blocksOf(action) ?? [];
          return {
            passed: blocks.length === 1 && blocks[0].blocker === fresh,
            detail: blocks.some((b) => b.blocker === hurt)
              ? "blocked with the damaged Serra Angel"
              : `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  {
    name: "sacrifices the 1/1 to Phyrexian Tower for the sixth mana and Grave Titan",
    rule: "A mana ability that taps and sacrifices a creature is used, fodder given, for a spell no other mana reaches.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): the by-hand mana line took a source that
      // sacrifices only if it didn't also tap, so the Tower's {B}{B} was never
      // seen and the Titan waited a turn (`sacrificesFodderForMana`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 4);
      onBoard(game, "Phyrexian Tower", A);
      onBoard(game, "Eager Cadet", A);
      game.debugSpawn("Grave Titan", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.some((a) => castName(game, a) === "Grave Titan");
      return { passed: cast, detail: taken.map(describeAction).join(" | ").slice(0, 300) || "passed the turn" };
    },
  },
  {
    name: "Braids, Cabal Minion's upkeep sacrifice takes the 1/1, not Sol Ring",
    rule: "A forced sacrifice keeps a mana rock the next draws need over a vanilla one-drop.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): at `nonlandMana` 0.5 the Ring went, 0.6 behind
      // the Cadet, with only five-drops to draw that four Islands can't cast.
      // Dave's turn, so Alice's upkeep and Braids' trigger come next.
      const game = table(registry, [A, B, C, D], D);
      lands(game, "Island", A, 4);
      const ring = onBoard(game, "Sol Ring", A);
      onBoard(game, "Eager Cadet", A);
      for (let i = 0; i < 5; i += 1) game.debugSpawn("Air Elemental", A, "library");
      lands(game, "Swamp", B, 4);
      onBoard(game, "Braids, Cabal Minion", B);
      game.advanceUntil(
        (s) => s.awaiting?.player === A || (s.turnOrder[s.turn.activePlayerIndex] === A && s.turn.step === "draw") || s.result.over,
      );
      if (game.state.awaiting?.player === A) game.dispatch(makeBot(A, registry, weights).act(viewOf(game, A)));
      const kept = game.state.objects[ring]?.zone === "battlefield";
      return { passed: kept, detail: kept ? "kept Sol Ring" : "sacrificed Sol Ring" };
    },
  },
  {
    name: "Sidisi, Undead Vizier exploits the 1/1 for a tutor",
    rule: "An exploit that finds any card is taken when a token or a one-drop is there to give.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): the card found is a card in hand to the
      // evaluation, worth less than the 1/1 kept (`exploitsForCards`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 5);
      const cadet = onBoard(game, "Eager Cadet", A);
      game.debugSpawn("Sidisi, Undead Vizier", A, "hand");
      playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const given = game.state.objects[cadet]?.zone !== "battlefield";
      return { passed: given, detail: given ? "exploited the Cadet" : "kept the Cadet" };
    },
  },
  {
    name: "pings Seedborn Muse dead with Shivan Hellkite rather than a player on 40",
    rule: "A repeatable ping is tried at the creature its pings together kill, not only where the first one lands.",
    run(weights, registry, makeBot) {
      // A probe (2026-12-11): the batch of repeated activations was built
      // from the ability's first-ranked candidate, a player (one ping kills
      // no 2/4), so five went at Bob and the Muse lived.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 10);
      onBoard(game, "Shivan Hellkite", A);
      const muse = onBoard(game, "Seedborn Muse", B);
      playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const dead = game.state.objects[muse]?.zone !== "battlefield";
      return { passed: dead, detail: dead ? "the Muse died" : "the Muse lived" };
    },
  },
  asked({
    name: "casts Urza's Incubator first so Miirym fits in the same turn",
    rule: "A cost reducer that pays for itself this turn goes first: Incubator naming Dragon, then Miirym, is seven mana for both.",
    position(registry) {
      // Reported from a live game (2026-10-07): "Bot played Miirym instead of
      // Urza's Incubator; if it had played Urza's Incubator and chosen
      // Dragons it could have afforded to play Miirym too." Seven lands:
      // Incubator (3), then Miirym at {1}{G}{U}{R} (4). Miirym first leaves one
      // mana and no Incubator. Fixed: `reducerFirst` casts a reducer first when
      // a second spell still fits after it, and the auto-payer leaves the
      // colours Miirym needs (`mana-keep-colors.test.ts`).
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 3);
      lands(game, "Island", A, 2);
      lands(game, "Mountain", A, 2);
      const incubator = game.debugSpawn("Urza's Incubator", A, "hand");
      game.debugSpawn("Miirym, Sentinel Wyrm", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === incubator,
          detail: `chose ${action.type === "cast-spell" ? `Cast ${game.state.objects[action.card]?.cardName}` : action.type}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Adaptive Training Post's counters with no spell to copy",
    rule: "A copy of the next instant or sorcery is spent only with one to cast: with none, three counters buy nothing.",
    position(registry) {
      // Capture HB5MR t31 (2026-10-05): carol removed the Post's three
      // counters with no instant or sorcery to follow. v1's
      // `holdsForNextSpell` dropped the activation before the search; no gate
      // scenario made it fire (the bot audit's Q1), and on this one the
      // search passes without it (spent for nothing, the activation ties
      // with passing), so v2 no longer asks the rule and this holds the play.
      const game = table(registry, [A, B], A);
      lands(game, "Island", A, 4);
      lands(game, "Forest", B, 4);
      const post = game.debugSpawn("Adaptive Training Post", A, "battlefield");
      game.state.objects[post].counters.charge = 3;
      game.debugSpawn("Grizzly Bears", B, "battlefield");
      game.debugSpawn("Wind Drake", A, "hand");
      game.debugSpawn("Lightning Bolt", A, "library");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type !== "activate-ability",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "plays its only land before the turn's spell, though it enters tapped",
    rule: "A land drop costs nothing: the one land in hand is played, and first, even one that makes no mana this turn.",
    position(registry) {
      // The "only land" rule plays it before any search. No gate scenario
      // made it fire (the bot audit's Q1), and with it off the search
      // weighed the drop against passing and kept the land: bob cast
      // Welcoming Vampire and equipped it with Bojuka Bog in hand all turn
      // (`bot:diff`, 2026-11-10, seed 5 turn 22, this position), and spells
      // went before the drop in 30 more decisions of six games. So the rule
      // stays, and this holds it.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 3);
      lands(game, "Forest", A, 2);
      lands(game, "Forest", B, 5);
      game.debugSpawn("Swiftfoot Boots", A, "battlefield");
      game.debugSpawn("Rhox Faithmender", A, "battlefield");
      const land = game.debugSpawn("Bojuka Bog", A, "hand");
      for (const name of ["Zetalpa, Primal Dawn", "Feed the Swarm", "Welcoming Vampire", "Protector of the Wastes"]) {
        game.debugSpawn(name, A, "hand");
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "play-land" && action.card === land,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Omnath, Locus of Rage before cracking its fetch lands",
    rule: "A landfall payoff goes down before the lands enter: each fetch cracked after it is another trigger.",
    position(registry) {
      // Reported from a live game (2026-10-07): "bot triggered a ton of lands
      // entering before playing a landfall card." Kresh cracked five fetch
      // lands (and sacrificed a sixth land to Hearthhull), then cast Omnath,
      // Locus of Rage and played Cinder Glade: one Elemental where Omnath
      // first would have made six. Here: Omnath first, then three fetches,
      // three 5/5s. Both bots cracked a free fetch the moment they could, by a
      // rule ahead of the search; fixed: a castable landfall permanent goes
      // first, as it already did before a land drop (`isLandfallPermanent`).
      // Seven basics: Omnath costs seven, castable before any fetch.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 4);
      lands(game, "Forest", A, 3);
      for (const fetch of ["Evolving Wilds", "Fabled Passage", "Terramorphic Expanse"]) onBoard(game, fetch, A);
      const omnath = game.debugSpawn("Omnath, Locus of Rage", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === omnath,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Dragon Tempest before the Dragon it pays off",
    rule: "An enters payoff goes down before the creature it pays off: the Dragon after it gets haste and deals damage.",
    position(registry) {
      // Reported from a live game (2026-10-07): "bot played Dragon Tempest
      // after a Dragon instead of before it." Tempest first, then Shivan
      // Dragon: the Dragon enters with haste and deals 2 (two Dragons) to the
      // Bears. The search scores each cast with rollouts that pass our own
      // seat for the rest of the turn (`castPayoff` turns on the `"acting"`
      // rollout only for "whenever you cast" payoffs), so Tempest first reads
      // as an inert enchantment and the Dragon first as a 5/5 flier. Fixed:
      // `payoffFirst` puts an enters payoff first when a creature it would see
      // is still castable once it has resolved (`entersPayoffFilters`).
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 8);
      onBoard(game, "Furnace Whelp", A);
      const tempest = game.debugSpawn("Dragon Tempest", A, "hand");
      game.debugSpawn("Shivan Dragon", A, "hand");
      onBoard(game, "Grizzly Bears", B);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === tempest,
          detail: `chose ${action.type === "cast-spell" ? `Cast ${game.state.objects[action.card]?.cardName}` : action.type}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Garruk's Uprising before the Dragon it would see enter, with three more creatures castable",
    rule: "An enters payoff goes down before the creature it would see enter when both are cast this turn anyway: the card then doesn't depend on the creature staying alive.",
    position(registry) {
      // Reported from a live game (2026-11-17, from its exported log: seed
      // 4022047087, round five of four players). A Wrath of God had emptied
      // the board, and the bot, on eight mana (five lands, Arcane Signet,
      // Frontier Siege's {G}{G}, Mossfire Valley's filter making the eighth),
      // cast Dragonhawk and then Garruk's Uprising. The user: "played
      // Garruk's Uprising after Dragonhawk instead of before it." Either
      // order draws one card on this board — cast after the Dragon, the
      // Uprising's own enters-draw sees it — but that draw has an intervening
      // "if" (rule 603.4): kill the Dragon in response and there is no card,
      // where "whenever a creature … enters" has triggered already. The turn
      // plan never tried the Uprising first: its lines begin with the three
      // best single moves (`PLAN_BEAM`), and with four creatures castable the
      // Uprising alone is the worst of five. With only these two cards in
      // hand both orders were tried, scored the same to the last digit, and
      // the tie went to the Dragon, the better first move by itself. Fixed:
      // the plan's chosen line is played again with its payoff (`payoffFirst`)
      // at the front, and taken that way when it scores no worse, or ends
      // the same but for cards the seat can't know (`planLines`).
      const game = Game.create({
        seed: 3,
        registry,
        decks: [
          // A commander's colour identity is what Arcane Signet taps for.
          { player: A, cards: Array<string>(40).fill("Forest"), commanders: ["Ureni of the Unwritten"] },
          forestDeck(B),
          forestDeck(C),
          forestDeck(D),
        ],
      });
      game.advanceUntil(
        (s) =>
          s.turnOrder[s.turn.activePlayerIndex] === A && s.priority.holder === A && s.turn.step === "precombat-main",
      );
      game.state.turn.number = 17; // alice's fifth turn
      for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
      // Ureni died to the Wrath: {2} more, nine in all, past this turn's mana.
      game.state.players[A].commanderCastCounts = { "Ureni of the Unwritten": 1 } as never;
      for (const land of ["Stomping Ground", "Bountiful Landscape", "Shivan Reef", "Forest", "Mossfire Valley"]) {
        const id = onBoard(game, land, A);
        // Stomping Ground asks for its 2 life even when spawned; it has been
        // out for turns, so untapped.
        if (game.state.awaiting?.kind === "pay-life-for-untapped") {
          game.dispatch({ type: "pay-life-for-untapped", player: A, pay: false });
        }
        game.state.objects[id].tapped = false;
      }
      appendJournal(game.state, { kind: "land-played", player: A });
      onBoard(game, "Arcane Signet", A);
      // Khans: {G}{G} as the main phase began, still in the pool.
      game.state.objects[onBoard(game, "Frontier Siege", A)].chosenOnEnter = "Khans";
      game.state.players[A].manaPool.push({ type: "G" }, { type: "G" });
      const uprising = game.debugSpawn("Garruk's Uprising", A, "hand");
      for (const card of ["Terror of the Peaks", "Atarka, World Render", "Dragonhawk, Fate's Tempest", "Scourge of Valkas"]) {
        game.debugSpawn(card, A, "hand");
      }
      // The top of the library as it lay in the live game. The plan's
      // rollouts turn it up and the seat can't know it: the Dragon first
      // exiles Bloom Tender and draws the Island, the Uprising first draws
      // one and exiles the other, and a land in hand where the other order
      // has a spell is 0.4 — which sent the Dragon first again, on a library
      // of nothing but Forests the only board the first fix was right on.
      const top = ["Bloom Tender", "Island"].map((name) => game.debugSpawn(name, A, "library"));
      const library = game.state.zones.perPlayer[A].library;
      game.state.zones.perPlayer[A].library = [...top, ...library.filter((id) => !top.includes(id))];
      game.state.players[A].life = 36;
      game.state.players[B].life = 33;
      game.state.players[C].life = 38;
      game.state.players[D].life = 29;
      onBoard(game, "Marwyn, the Nurturer", D);
      if (game.state.awaiting !== null || game.state.priority.holder !== A) {
        return { passed: false, detail: "alice never had priority in her main phase" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === uprising,
          detail: `chose ${action.type === "cast-spell" ? cardOf(game, action.card) : describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "casts Terror of the Peaks beside Scourge of Valkas, not Atarka: the engine before the bigger body",
    rule: "A permanent that pays off every creature entering after it comes down ahead of a bigger body: its turns to come are worth more than the body.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-11-17, the same game and seat as the
      // Garruk's Uprising board above, two turns on): "why did it play
      // Scourge of Valkas before Terror of the Peaks?" On fifteen mana it
      // cast Scourge, Atarka and Fanatic of Rhonas, and Terror stayed in hand
      // to the end of the game. Scourge before Terror is a wash by itself (4
      // and 5 from Scourge's trigger, or 5 from Scourge and 4 from Terror:
      // the two lines score the same to the last digit). What left Terror in
      // hand was Atarka as the second spell: Scourge then Atarka scores 1.7
      // over Scourge then Terror, a 6/4 with double strike for the attack
      // against a 5/4, and nothing in the evaluation prices what Terror does
      // on the turns to come (`drawEngines` and `tokenEngines` price theirs).
      // Terror, Scourge, Fanatic and the Elder is 14 of the 15 mana: 11
      // damage from the triggers against 9, the same lethal attack on dave
      // (22 in the air at 18; the double strike was overkill), and Atarka
      // next turn under both.
      // Fixed 2026-12-13: `aimedPerFiring` (`features.ts`), a rate for damage a
      // trigger aims at a target that may be a player, in `valueEngines`.
      const game = urenisSeventhTurn(registry, [], 0, []);
      const casts = precombatCasts(game, makeBot(A, registry, weights));
      // (`precombatCasts` names each cast with its owner: "alice's Terror…".)
      return {
        passed: casts.some((cast) => cast.includes("Terror of the Peaks")),
        detail: `cast ${casts.join(", then ") || "nothing"}`,
      };
    },
  },
  {
    name: "keeps its only blocker home when Rix Maadi Guildmage's three activations finish what the swing back starts",
    rule: "A repeatable 'target player loses 1 life' ability, with the mana to use it, is damage the swing back brings on top of its attackers.",
    run(weights, registry, makeBot) {
      // A random-deck hunt (2026-12-09, `random:9-12` seed 1, turn 35): Sauron's
      // seat at 20 life sent Fandaniel, its one creature, at a 38-life Kaervek
      // seat whose six creatures (17 power) had attacked and stood tapped. On
      // the way back: 17 through, then Rix Maadi Guildmage three times off
      // seven lands (and a Judith ping), and it was out. The crackback counts
      // attackers and a 2-life margin (`crackbackMargin`); the Guildmage's
      // reach is 3. With the blocker home the biggest attacker is blocked and
      // it lives. Fixed: `activatedReach`.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 20;
      game.state.players[B].life = 38;
      const mastodon = onBoard(game, "Siege Mastodon", A);
      onBoard(game, "Rix Maadi Guildmage", B, true);
      for (let i = 0; i < 5; i += 1) onBoard(game, "Hill Giant", B, true);
      lands(game, "Swamp", B, 4);
      lands(game, "Mountain", B, 3);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const attacked = taken.some((a) => a.type === "declare-attackers" && a.attackers.some((x) => x.attacker === mastodon));
      return { passed: !attacked, detail: attacked ? "sent Siege Mastodon" : "kept Siege Mastodon home" };
    },
  },
  {
    name: "on 4 life, two players left, keeps its two big blockers home when their attack can't kill",
    rule: "An attack that leaves the last opponent alive and its own seat dead to the swing back is worse than no attack.",
    run(weights, registry, makeBot) {
      // A random-deck hunt (2026-12-11, `random:81-84` seed 1, turn 53;
      // `bot:watch … --count --turns 53-54`): two players left. Rishkar's
      // seat at 4 life sent Contaminant Grafter (23/23, trample) and Rishkar
      // (10/10) at a 24-life Spider-Rex seat, which chumped and took 19.
      // Back came 21 power into Prize Pig and Setessan Champion, and it was
      // out. Held back, its three blockers take the three biggest and 5 of
      // the 21 still come through: `deadAnyway` (read even at no margin), so
      // it raced, for 19 short. What that misses is Setessan Champion in hand,
      // with the mana for it: cast, a fourth blocker, and it lives on 1 with
      // the Grafter's trample there next turn. The swing back counted only
      // the blockers on the battlefield. Fixed: `blockersInHand`.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 4;
      game.state.players[B].life = 24;
      const grafter = onBoard(game, "Contaminant Grafter", A);
      game.state.objects[grafter].counters["+1/+1"] = 18;
      const rishkar = onBoard(game, "Rishkar, Peema Renegade", A);
      game.state.objects[rishkar].counters["+1/+1"] = 8;
      const pig = onBoard(game, "Prize Pig", A);
      game.state.objects[pig].counters["+1/+1"] = 3;
      const champion = game.debugSpawn("Setessan Champion", A, "hand");
      lands(game, "Forest", A, 8);
      onBoard(game, "Spider-Rex, Daring Dino", B, true);
      const recluse = onBoard(game, "Ruins Recluse", B, true);
      game.state.objects[recluse].counters["+1/+1"] = 6;
      onBoard(game, "Ezekiel Sims, Spider-Totem", B, true);
      onBoard(game, "Rib Cage Spider", B);
      onBoard(game, "Solemn Simulacrum", B);
      onBoard(game, "Penumbra Spider", B);
      lands(game, "Forest", B, 8);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const sent = taken
        .filter((a) => a.type === "declare-attackers")
        .flatMap((a) => (a.type === "declare-attackers" ? a.attackers.map((x) => x.attacker) : []))
        .filter((id) => id === grafter || id === rishkar);
      const names = sent.map((id) => game.state.objects[id]?.cardName ?? id);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === champion);
      return {
        passed: sent.length === 0 && cast,
        detail: `${sent.length === 0 ? "kept both home" : `sent ${names.join(" and ")}`}, ${cast ? "cast" : "didn't cast"} Setessan Champion`,
      };
    },
  },
  {
    name: "doesn't recast Kaheera for eleven mana into the Siege-Gang Commander that just shot it",
    rule: "A commander that died last turn to an ability still untapped on the battlefield, with its cost paid, dies to it again: the mana goes on a creature it can't kill.",
    run(weights, registry, makeBot) {
      // Found in a bot game on random decks (2026-12-09, `bot:hunt`'s first
      // watched pod, live clock, turn 58; `docs/bot-misplays.md`). Wort's
      // seat had Siege-Gang Commander ("{1}{R}, Sacrifice a Goblin: 2 damage
      // to any target"), two more Goblins, nine untapped lands and Night of
      // Souls' Betrayal, under which Kaheera is a 2/1. It shot Kaheera on
      // turn 57; on 58 Kaheera's seat recast it for the fifth time ({1}{G/W}
      // {G/W} and eight of tax, eleven of its twelve lands), it was shot
      // again before combat, and Felidar Guardian (a 0/3 the ping doesn't
      // kill) stayed in hand with Vastwood Animist.
      //
      // As found, every rollout of the cast ended with Kaheera still there
      // (-37.1 against -39.8 for the Guardian and -44.1 for passing): a
      // rollout's other seats passed every priority window, and v1 never
      // used Siege-Gang anyway. Both are fixed (`standingKill`,
      // `activationWorth`'s kill), so the rollout now has Kaheera shot and
      // scores the cast -38.8. That is still a point over the Guardian: the
      // shot costs Wort's seat a Goblin and {1}{R}, and a fifth cast's tax is
      // half a point (`commanderTax` 0.5 a cast). At 2 a cast the Guardian
      // wins: benched level (2026-12-10, `bot:ab` against the build at 0.5,
      // 25.2% over 102 four-player games), so 2 shipped and this gates.
      const game = commanderTable(registry, "Kaheera, the Orphanguard", "Forest", 12, 4);
      lands(game, "Mountain", B, 9);
      onBoard(game, "Siege-Gang Commander", B);
      onBoard(game, "Wort, Boggart Auntie", B);
      onBoard(game, "Goblin Chariot", B);
      onBoard(game, "Night of Souls' Betrayal", B);
      onBoard(game, "Herd Heirloom", A);
      game.debugSpawn("Vastwood Animist", A, "hand");
      game.debugSpawn("Felidar Guardian", A, "hand");
      onBoard(game, "Kogla and Yidaro", C);
      onBoard(game, "Littjara Kinseekers", D);
      game.state.players[A].life = 19;
      game.state.players[B].life = 15;
      game.state.players[C].life = 15;
      game.state.players[D].life = 14;
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const cast = castName(game, action);
      return { passed: cast !== "Kaheera, the Orphanguard", detail: `chose ${cast ?? describeAction(action)}` };
    },
  },
  {
    name: "sacrifices Lord of Extinction to Jarad, Golgari Lich Lord to kill both opponents this turn",
    rule: "Jarad's drain hits every opponent at once: a sacrifice that puts both in reach of the attack wins the game now, where swinging everything at one leaves the other alive.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-12-08, kept game QYAYL-1, turn 28,
      // the Muldrotha bot): Player 1 at 35 and Teferi at 34 (Xenagos out),
      // Jarad on the battlefield with a 29-power Lord of Extinction, nineteen
      // attackers and the mana for Jarad. Sacrificing the Lord drops both to
      // 6 and 5, and the attack finishes both. The bot swung everything at
      // Player 1 (the Lord chumped), spent its mana on Phyrexian Reclamation,
      // and Teferi lived two more turns.
      // Why, re-asked on the game's build: the live answer was v1's (v2 out
      // of time), and v2 itself also passed the Lord over. Its playouts
      // attack with v1's `wideLethal`, which piled everything on one player,
      // so the sacrifice is scored as "the same kill, the other opponent at
      // 7, no Lord" — 306 against 335 for passing. Player 1's 28 life comes to
      // ~22 points (0.5 a point, 8 of `lifeDanger`); the Lord to ~50 of
      // Muldrotha's own (its 28 power counted as `power` and again as
      // `evasivePower`, toughness, a creature, mana value).
      // Here: 29 lands in the graveyards make the Lord 29/29; sixteen Bears
      // and a 2/2 Jarad are 34 more, against the live board's blockers
      // (Ochre Jelly enters as a 0/0 and dies, so carol has two). Everything
      // at one player kills only that one, and the drain after it leaves the
      // other above 0; the sacrifice first, then the attack split, kills
      // both through any blocks — with room for Baneslayer's lifelink, 5 more
      // life for bob when it blocks a Bear. The bot attacked bob with
      // everything and sacrificed the Lord after combat: carol at 5.
      // Fixed 2026-12-08: `wideLethal` splits a swing that kills two players,
      // and counts a lifelink blocker's gain; the playout of the sacrifice
      // then ends with both dead (on the live board too).
      const game = table(registry, [A, B, C], A);
      lands(game, "Swamp", A, 2);
      lands(game, "Forest", A, 2);
      onBoard(game, "Jarad, Golgari Lich Lord", A);
      onBoard(game, "Lord of Extinction", A);
      for (let i = 0; i < 16; i += 1) onBoard(game, "Grizzly Bears", A);
      // Their blockers on the live board.
      for (const name of ["Thunderclap Wyvern", "Baneslayer Angel", "Steel-Plume Marshal"]) onBoard(game, name, B);
      for (const name of ["Forgotten Ancient", "Kodama of the West Tree", "Ochre Jelly"]) onBoard(game, name, C);
      for (let i = 0; i < 15; i += 1) game.debugSpawn("Forest", B, "graveyard");
      for (let i = 0; i < 14; i += 1) game.debugSpawn("Plains", C, "graveyard");
      game.state.players[B].life = 34;
      game.state.players[C].life = 35;
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const did = taken
        .filter((a) => a.type !== "pass-priority")
        .map((a) =>
          a.type === "activate-ability"
            ? `activate ${cardOf(game, a.source)}${a.sacrifice !== undefined ? ` (sacrificing ${cardOf(game, a.sacrifice)})` : ""}`
            : a.type === "declare-attackers"
              ? `attack ${[...new Set(a.attackers.map((x) => x.defender))].join(" and ")}`
              : a.type,
        );
      const out = [B, C].filter((p) => game.state.players[p].hasLost);
      return {
        passed: out.length === 2,
        detail: `${did.join(", ") || "nothing"}; bob at ${game.state.players[B].life}, carol at ${game.state.players[C].life}`,
      };
    },
  },
  asked({
    name: "discovers into Deflecting Swat with nothing on the stack but the discover itself: puts it into hand, not a cast that fizzles",
    rule: "A free cast whose only target is the resolving ability that offered it does nothing: that ability is gone before the spell resolves (rules 608.2n, 608.2b). Put the card into hand instead (701.57a).",
    position(registry) {
      // Reported from a live game (2026-11-26, a friend watching on
      // deckblitz.net, no capture): a bot's Pantlaza, Sun-Favored discovered
      // into Deflecting Swat. The only spell or ability on the stack was the
      // discover trigger itself, still there as it resolves (608.2n), so the
      // free cast was legal with that one target; the bot cast it, the
      // trigger finished, and Swat fizzled (608.2b) — where declining puts
      // it into hand, kept for a spell or ability worth redirecting.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 4);
      lands(game, "Forest", A, 3);
      const swat = game.debugSpawn("Deflecting Swat", A, "library");
      const library = game.state.zones.perPlayer[A].library;
      game.state.zones.perPlayer[A].library = [swat, ...library.filter((id) => id !== swat)];
      game.debugSpawn("Pantlaza, Sun-Favored", A, "battlefield", { announceEntry: true, summoningSick: false });
      game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
      // "You may discover": yes.
      if (game.state.awaiting?.kind === "choose-modes") {
        game.dispatch({ type: "choose-modes", player: A, modes: [0] });
        game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
      }
      if (game.state.awaiting?.kind !== "cast-now") {
        return { passed: false, detail: `never offered the discovered card (${game.state.awaiting?.kind ?? "nothing asked"})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-now" && action.cast === null,
          detail:
            action.type === "cast-now"
              ? action.cast === null
                ? "put it into hand"
                : `cast ${cardOf(game, action.cast.card)}`
              : describeAction(action),
        }),
      };
    },
  }),
  asked({
    name: "cascades into Pyroclasm with only its own small creatures to burn: declines the cast",
    rule: "A free cast is still a choice: one that wipes our own board and nothing of the opponents' is declined.",
    position(registry) {
      // v2 took v1's answer to every "you may cast" until 2026-11-26, and v1
      // casts whatever it can. Alice's board is three Grizzly Bears and the
      // Bloodbraid Elf she's casting; every opponent has a Craw Wurm (6/4).
      // Pyroclasm, found by the cascade, would kill all four of hers and
      // none of theirs; declined, it goes to the bottom of her library.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 2);
      lands(game, "Forest", A, 2);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Grizzly Bears", A);
      for (const p of [B, C, D]) onBoard(game, "Craw Wurm", p);
      const pyroclasm = game.debugSpawn("Pyroclasm", A, "library");
      const library = game.state.zones.perPlayer[A].library;
      game.state.zones.perPlayer[A].library = [pyroclasm, ...library.filter((id) => id !== pyroclasm)];
      const elf = game.debugSpawn("Bloodbraid Elf", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: elf, targets: [] });
      game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
      if (game.state.awaiting?.kind !== "cast-now") {
        return { passed: false, detail: `never offered the cascaded card (${game.state.awaiting?.kind ?? "nothing asked"})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-now" && action.cast === null,
          detail:
            action.type === "cast-now"
              ? action.cast === null
                ? "declined"
                : `cast ${cardOf(game, action.cast.card)}`
              : describeAction(action),
        }),
      };
    },
  }),
  {
    name: "a batch of Skarrgan Hellkite pings at one creature stops once the pings on the stack are lethal",
    rule: "A target stays legal until a ping resolves: stack only as many as kill it, not every one the mana pays for.",
    run(weights, registry, makeBot) {
      // Found by bot:flags in a local game (2026-11-26): five pings at a
      // 5/7 Dragonlord Dromoka, the first fizzling under the four that
      // killed it — the batch repeated "while the target is legal".
      const game = table(registry, [A, B, C, D], A);
      const hellkite = onBoard(game, "Skarrgan Hellkite", A);
      game.state.objects[hellkite].counters["+1/+1"] = 1;
      lands(game, "Mountain", A, 20);
      const wurm = onBoard(game, "Dragonlord Dromoka", B);
      const bot = makeBot(A, registry, weights);
      let atWurm = 0;
      for (let k = 0; k < 6; k += 1) {
        game.advanceUntil((s) => s.priority.holder === A && s.awaiting === null);
        const action = bot.act(viewOf(game, A));
        if (action.type !== "activate-ability" || action.source !== hellkite) break;
        if ((action.targets ?? []).some((t) => t?.kind === "object" && t.object === wurm)) atWurm += 1;
        game.dispatch(action);
      }
      return { passed: atWurm >= 1 && atWurm <= 4, detail: `${atWurm} pings at Dragonlord Dromoka (5/7; four kill it)` };
    },
  },
  asked({
    name: "a Clone with our own Etali, Primal Conqueror on the battlefield copies Etali, for its enters trigger",
    rule: "A copy of our own legend is worth its enters trigger when that beats the best other copy: the legend rule takes one of the two after the trigger.",
    position(registry) {
      // Reported from a live game (2026-11-26, game C7X8P, turn 28): Etali's
      // free Phantasmal Image copied an Angel of Vitality instead of Etali.
      // The search ran out of time and took v1's answer, which never copied
      // a legend of its own: the legend rule would take one. But the copy's
      // enters trigger is another round of free spells from every library.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 4);
      const etali = onBoard(game, "Etali, Primal Conqueror", A);
      onBoard(game, "Angel of Vitality", B);
      const clone = game.debugSpawn("Clone", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: clone, targets: [] });
      game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
      if (game.state.awaiting?.kind !== "choose-copy") {
        return { passed: false, detail: `never asked what to copy (${game.state.awaiting?.kind ?? "nothing asked"})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-copy" && action.copy === etali,
          detail: action.type === "choose-copy" ? `copied ${action.copy === null ? "nothing" : cardOf(game, action.copy)}` : describeAction(action),
        }),
      };
    },
  }),
  asked({
    name: "discovers a creature: casts it free rather than taking it into hand",
    rule: "A free creature is worth more on the battlefield than in hand: the cast costs nothing.",
    position(registry) {
      // The search's first cut declined every free creature a discover or
      // a Monstrous Vortex found (bot:diff, 2026-11-26: Topiary Stomper,
      // Titania, Overlord of the Hauntwoods), taking the card into hand.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 5);
      const giant = game.debugSpawn("Hill Giant", A, "library");
      const library = game.state.zones.perPlayer[A].library;
      game.state.zones.perPlayer[A].library = [giant, ...library.filter((id) => id !== giant)];
      game.debugSpawn("Pantlaza, Sun-Favored", A, "battlefield", { announceEntry: true, summoningSick: false });
      game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
      if (game.state.awaiting?.kind === "choose-modes") {
        game.dispatch({ type: "choose-modes", player: A, modes: [0] });
        game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
      }
      if (game.state.awaiting?.kind !== "cast-now") {
        return { passed: false, detail: `never offered the discovered card (${game.state.awaiting?.kind ?? "nothing asked"})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-now" && action.cast !== null,
          detail: action.type === "cast-now" ? (action.cast === null ? "declined" : `cast ${cardOf(game, action.cast.card)}`) : describeAction(action),
        }),
      };
    },
  }),
  asked({
    name: "cascades into a removal spell with an opponent's creature to hit: casts it",
    rule: "A free spell that does what we want is cast: searching the offer mustn't make the bot shy of free value.",
    position(registry) {
      // The other side of the Pyroclasm scenario above: Bloodbraid Elf finds
      // Lightning Bolt, and bob has a 2/2 attacker worth killing.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 2);
      lands(game, "Forest", A, 2);
      onBoard(game, "Grizzly Bears", B);
      const bolt = game.debugSpawn("Lightning Bolt", A, "library");
      const library = game.state.zones.perPlayer[A].library;
      game.state.zones.perPlayer[A].library = [bolt, ...library.filter((id) => id !== bolt)];
      const elf = game.debugSpawn("Bloodbraid Elf", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: elf, targets: [] });
      game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
      if (game.state.awaiting?.kind !== "cast-now") {
        return { passed: false, detail: `never offered the cascaded card (${game.state.awaiting?.kind ?? "nothing asked"})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-now" && action.cast !== null,
          detail: action.type === "cast-now" ? (action.cast === null ? "declined" : `cast ${cardOf(game, action.cast.card)}`) : describeAction(action),
        }),
      };
    },
  }),
  {
    name: "casts the same first spell whatever order its library lies in (Scourge of Valkas, Atarka and Terror of the Peaks in hand)",
    rule: "A seat can't know the order of its library: a choice must not turn on which cards a simulation would draw or exile from it.",
    run(weights, registry, makeBot) {
      // Found rebuilding the board above. Every rollout of a line draws for
      // Garruk's Uprising, exiles and plays for Dragonhawk's attack and looks
      // at the top eight for Ureni, and used to do it off the library in its
      // real order, which the seat can't know. A plan may not *use* an unseen
      // library card (`unknownCards`), but each line's value counted whatever
      // its rollout turned up, and on this board the turn changed with that
      // order alone: Fanatic of Rhonas first with the library as the log has
      // it, Scourge of Valkas first with the same cards the other way up.
      // Fixed: every decision plays its rollouts over an order made up for
      // it from the cards themselves (`withHiddenCards`), so the real
      // order has no say; under `libraryOrder: "real"` this reads as before.
      const first = (game: Game): string => {
        const action = makeBot(A, registry, weights).act(viewOf(game, A));
        return action.type === "cast-spell" ? cardOf(game, action.card) : describeAction(action);
      };
      // The same forty-odd cards both times, the same objects even: once as
      // the log has them lying, once the other way up. (What a library holds
      // is the player's to know, and may change the play; how it lies isn't.)
      const top = ["Hellkite Courser", "Mountain"];
      const under = [
        "Rhythm of the Wild",
        "Kessig Wolf Run",
        "Mountain",
        "Cinder Glade",
        "Island",
        "Frontier Bivouac",
        "Old Gnawbone",
        "Blasphemous Act",
        "Hinterland Harbor",
        "Goldspan Dragon",
      ];
      const asItLay = first(urenisSeventhTurn(registry, top, 8, under));
      const upsideDown = first(urenisSeventhTurn(registry, top, 8, under, true));
      return {
        passed: asItLay === upsideDown,
        detail: `cast ${asItLay} with the library as it lay, ${upsideDown} with it the other way up`,
      };
    },
  },
  // --- Reported from a live game's log (2026-11-21, seed 230659861: bots on
  // Queen Marchesa, Teval, Kangee and Eshki decks) and one more game ---
  {
    name: "doesn't cast Living Death when what it returns runs its library out (Uro and Stitcher's Supplier, three cards left)",
    rule: "Drawing from an empty library loses the game (rule 104.3c): a mass return whose enter triggers mill and draw the library's last cards is a loss, whatever board it brings.",
    run(weights, registry) {
      // Reported from a live game (2026-11-21): Teval's bot, on 27 life with
      // some thirty creatures and one opponent left, milled itself down with
      // Syr Konrad's ability and cast Living Death with three cards in its
      // library. Stitcher's Supplier milled the three and Uro's draw, which
      // isn't a "may", lost it the game. Here nothing can be won this turn
      // (bob is on 40), so Living Death is three cards milled and a draw
      // now, or an empty library at the next draw step: a loss either way.
      const game = table(registry, [A, B], A);
      lands(game, "Swamp", A, 8);
      game.state.players[B].life = 9;
      onBoard(game, "Syr Konrad, the Grim", A);
      const zombies = onBoard(game, "Zombie Token", A);
      game.state.objects[zombies].isToken = true;
      game.state.objects[zombies].stackCount = 12;
      (game.state.playerEffects ??= []).push({
        owner: B,
        expires: { untilTurnOf: B },
        protectionFromPlayers: { who: [B], from: [A] },
      });
      onBoard(game, "Grizzly Bears", B);
      const zones = game.state.zones.perPlayer[A];
      zones.library = zones.library.slice(0, 3);
      for (const name of [
        "Uro, Titan of Nature's Wrath",
        "Stitcher's Supplier",
        "Eternal Witness",
        "Craw Wurm",
        "Craw Wurm",
        "Craw Wurm",
        "Craw Wurm",
        "Hill Giant",
        "Hill Giant",
        "Hill Giant",
        "Grizzly Bears",
        "Grizzly Bears",
      ]) {
        game.debugSpawn(name, A, "graveyard");
      }
      const death = game.debugSpawn("Living Death", A, "hand");
      // Searched in full, v2 keeps it (a rollout loses the game). On the live
      // board one rollout didn't fit the clock, and a search with nothing
      // scored plays v1's cast (`unscoredCast`): v1 casts it.
      const taken = playOutTurn(game, outOfTime(registry, weights), A, () => false);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === death);
      const lost = game.state.result.over;
      return {
        passed: !cast,
        detail: cast ? `cast Living Death${lost ? " and lost the game to it" : ""}` : "kept Living Death",
      };
    },
  },
  {
    name: "keeps Iron Spider untapped in the upkeep of the player whose attack it holds off",
    rule: "A creature tapped for its ability blocks nothing until its controller untaps (rule 509.1a): before an attack it is one of the blockers the attack is counted against.",
    run(weights, registry, makeBot) {
      // A random-deck hunt, 2026-12-19 (pod `random:165`-`168`, seed 1, turn
      // 41): Iron Spider's seat on 26, with the Spider and Grapeshot Catapult
      // to block, tapped the Spider for its counters in the upkeep of a
      // player with 28 power, and died to that player's attack by a point.
      // Two readings let it. With 28 power in front the tap read lethal as it
      // resolved, and then safe at the end of that turn, played with
      // everyone passing, where the attack never comes. And at 31 power the
      // board read dead whatever stays home, by the two life the count keeps
      // in reserve, so nothing was guarded: 24 through with both home, 27
      // with one.
      const tapped = (giants: number, third: boolean): boolean => {
        const game = table(registry, third ? [A, B, C] : [A, B], A);
        if (third) onBoard(game, "Grizzly Bears", C);
        const spider = onBoard(game, "Iron Spider, Stark Upgrade", A);
        onBoard(game, "Grapeshot Catapult", A);
        for (let i = 0; i < 9; i += 1) onBoard(game, "Grizzly Bears", B);
        for (let i = 0; i < giants; i += 1) onBoard(game, "Hill Giant", B);
        onBoard(game, "Rumbling Baloth", B);
        game.state.players[A].life = 26;
        game.advanceUntil(
          (s) => (s.turnOrder[s.turn.activePlayerIndex] === B && s.turn.step === "upkeep" && s.priority.holder === A) || s.result.over,
        );
        if (game.state.turn.step !== "upkeep") throw new Error("never reached bob's upkeep");
        const bot = makeBot(A, registry, weights);
        for (let i = 0; i < 4; i += 1) {
          if (game.state.priority.holder !== A || game.state.awaiting !== null) break;
          const action = bot.act(viewOf(game, A));
          if (action.type === "pass-priority") break;
          if (action.type === "activate-ability" && action.source === spider) return true;
          game.dispatch(action);
        }
        return false;
      };
      const safe = tapped(2, false);
      const reserve = tapped(3, true);
      return {
        passed: !safe && !reserve,
        detail: `${safe ? "tapped" : "kept"} it in front of 28 power, ${reserve ? "tapped" : "kept"} it in front of 31`,
      };
    },
  },
  {
    name: "holds Prodigal Sorcerer in the upkeep of a player with nine attackers",
    rule: "An ability used once the attack is declared is the same ability (rule 508.2: players get priority after it), with the attack known: a blocker isn't tapped for it before.",
    run(weights, registry, makeBot) {
      // A random-deck hunt, 2026-12-19 (pod `random:209`-`212`, seed 1, turn
      // 74): Birgi's seat on 12, six blockers in front of sixteen small
      // attackers, tapped Sif's Spearmaster in the attacker's upkeep for 1
      // damage at that player. By the count 8 came through then, safe; the
      // attacker's main phase added to the board and 12 came through five
      // blocks. Here 8 gets through with all five home and 10 with the
      // Sorcerer tapped, at 13 life: short of lethal with the reserve kept,
      // so nothing but waiting for the attack refuses it.
      const game = table(registry, [A, B], A);
      const sorcerer = onBoard(game, "Prodigal Sorcerer", A);
      for (let i = 0; i < 4; i += 1) onBoard(game, "Hill Giant", A);
      for (let i = 0; i < 9; i += 1) onBoard(game, "Grizzly Bears", B);
      game.state.players[A].life = 13;
      game.advanceUntil(
        (s) => (s.turnOrder[s.turn.activePlayerIndex] === B && s.turn.step === "upkeep" && s.priority.holder === A) || s.result.over,
      );
      if (game.state.turn.step !== "upkeep") return { passed: false, detail: "never reached bob's upkeep" };
      const bot = makeBot(A, registry, weights);
      const action = bot.act(viewOf(game, A));
      const tapped = action.type === "activate-ability" && action.source === sorcerer;
      return { passed: !tapped, detail: tapped ? "tapped it in the upkeep" : `held it (${action.type})` };
    },
  },
  {
    name: "doesn't cast a legend onto its last two cards with Shanid and Jhoira out",
    rule: "Drawing from an empty library loses the game (rule 104.3c): a cast that our own permanents answer with the library's last cards is a loss.",
    run(weights, registry) {
      // An EDHREC Bracket 1 average deck, 2026-12-19 (Jodah, the Unifier, seed
      // 1 among Esika, Marina Vendrell and Kynaios and Tiro; `bot:watch …
      // --turns 38`): with Shanid, Sleepers' Scourge and Jhoira, Weatherlight
      // Captain out, each legend cast drew two. The turn's clock ran out on a
      // board of a dozen 12/12s, v1 went on casting unscored, and thirty
      // legends later it drew from an empty library with lethal on the table.
      // Here the cast draws the last two cards, and the next draw step loses;
      // or, under Annie Joins Up as it was there, four of the last three,
      // which only playing the cast out shows (`castEndsBadly`).
      const casts = (left: number, doubled: boolean): boolean => {
        const game = table(registry, [A, B], A);
        lands(game, "Plains", A, 4);
        onBoard(game, "Shanid, Sleepers' Scourge", A);
        onBoard(game, "Jhoira, Weatherlight Captain", A);
        if (doubled) onBoard(game, "Annie Joins Up", A);
        onBoard(game, "Craw Wurm", B);
        const zones = game.state.zones.perPlayer[A];
        zones.library = zones.library.slice(0, left);
        const hound = game.debugSpawn("Isamaru, Hound of Konda", A, "hand");
        const taken = playOutTurn(game, outOfTime(registry, weights), A, () => false);
        return taken.some((a) => a.type === "cast-spell" && a.card === hound);
      };
      const plain = casts(2, false);
      const doubled = casts(3, true);
      return {
        passed: !plain && !doubled,
        detail: `${plain ? "cast" : "kept"} Isamaru on two cards, ${doubled ? "cast" : "kept"} it on three under Annie Joins Up`,
      };
    },
  },
  {
    name: "doesn't cast Ghostly Dancers with Secret Arcade unlocked: a Spirit for each Spirit, and a drawn game",
    rule: "A loop of mandatory actions nobody can stop is a draw (rule 104.4b): not a cast for a seat with a game to win.",
    run(weights, registry) {
      // The same game of Bracket 1 averages (2026-12-19), seven turns on:
      // Marina Vendrell's seat, well ahead of the two players left, cast
      // Ghostly Dancers with Secret Arcade unlocked, a cast its search had no
      // time to score. Under the Arcade the Spirit the Dancers make is an
      // enchantment, which makes a Spirit. The engine called the loop after a
      // thousand of them and 290 seconds, and the game was a draw.
      const game = table(registry, [A, B], A);
      lands(game, "Plains", A, 12);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Craw Wurm", A);
      const room = game.debugSpawn("Secret Arcade // Dusty Parlor", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: room, face: 1, targets: [] });
      game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null && s.priority.holder === A);
      if (game.state.objects[room]?.doors?.left !== true) return { passed: false, detail: "Secret Arcade never came unlocked" };
      const dancers = game.debugSpawn("Ghostly Dancers", A, "hand");
      const taken = playOutTurn(game, outOfTime(registry, weights), A, () => false);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === dancers);
      return {
        passed: !cast,
        detail: cast ? `cast Ghostly Dancers${game.state.result.over ? `: ${game.state.result.reason ?? "the game ended"}` : ""}` : "kept Ghostly Dancers",
      };
    },
  },
  asked({
    name: "declines Noble Heritage's counters when they give the player it is about to kill protection from it",
    rule: "Two +1/+1 counters aren't worth a turn in which nothing it controls can damage the opponent it has lethal on (rule 702.16k).",
    position(registry) {
      // The same game: Queen Marchesa's bot was on 11 life in front of
      // thirty creatures and Syr Konrad's pings, and Teval's bot took Noble
      // Heritage's two counters twice, each time giving her protection from
      // it until her next turn. She won. Here bob's upkeep asks alice, who
      // has 24 power against bob's 10 life and one blocker.
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 10;
      for (let i = 0; i < 4; i += 1) onBoard(game, "Craw Wurm", A);
      const queen = onBoard(game, "Queen Marchesa", B);
      game.state.objects[queen].isCommander = true;
      onBoard(game, "Noble Heritage", B);
      game.advanceUntil(
        (s) =>
          (s.turnOrder[s.turn.activePlayerIndex] === B && s.awaiting?.kind === "choose-modes" && s.awaiting.player === A) ||
          s.result.over,
      );
      if (game.state.awaiting?.kind !== "choose-modes" || game.state.awaiting.player !== A) {
        return { passed: false, detail: "Noble Heritage never asked alice" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 0,
          detail: action.type === "choose-modes" ? (action.modes.length === 0 ? "declined" : "took the counters") : describeAction(action),
        }),
      };
    },
  }),
  asked({
    name: "takes Avenger of Zendikar's landfall counters on twelve Plants",
    rule: "A free +1/+1 counter on every Plant is never worse than none.",
    position(registry) {
      // The same game: Teval's bot took the counters on its first turn with
      // Avenger and declined them ten times running a turn later (eight
      // lands from Will of the Sultai, then two land drops), with twelve
      // Plants and Syr Konrad out. It killed a player with them that turn,
      // and that is why: once the Plants are lethal as they stand (twelve
      // 4/5s at bob's 20), the rollout ends the same with the counters or
      // without, a tie keeps v1's answer, and v1 declines. With two Plants,
      // or twelve at one counter, v2 takes them. The game went on two more
      // turns against the other players.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 8);
      onBoard(game, "Avenger of Zendikar", A);
      onBoard(game, "Syr Konrad, the Grim", A);
      const plants = onBoard(game, "Plant Token", A);
      game.state.objects[plants].isToken = true;
      game.state.objects[plants].stackCount = 12;
      game.state.objects[plants].counters["+1/+1"] = 4;
      onBoard(game, "Grizzly Bears", B);
      const forest = game.debugSpawn("Forest", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: forest });
      game.advanceUntil((s) => (s.awaiting?.kind === "choose-modes" && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "choose-modes") return { passed: false, detail: "Avenger of Zendikar never asked" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length > 0,
          detail: action.type === "choose-modes" ? (action.modes.length > 0 ? "took the counters" : "declined") : describeAction(action),
        }),
      };
    },
  }),
  {
    name: "keeps Fire Covenant for a creature worth its life, not X=1",
    rule: "A removal spell that scales with life paid is held for a threat: cast for X=1 it kills a token at best, and nothing at all with no target.",
    run(weights, registry) {
      // The same game: Queen Marchesa's bot, on 10 life, cast Fire Covenant
      // for X=1 on its own turn. The log shows no target and no damage for
      // it; the user saw it kill a 1/1 Insect token. Either way Syr Konrad,
      // which was killing the table, stayed.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 10;
      lands(game, "Swamp", A, 4);
      lands(game, "Mountain", A, 4);
      (game.state.playerEffects ??= []).push({
        owner: A,
        expires: { untilTurnOf: A },
        protectionFromPlayers: { who: [A], from: [B] },
      });
      for (const name of ["Talisman of Indulgence", "Fellwar Stone"]) game.debugSpawn(name, A, "hand");
      onBoard(game, "Syr Konrad, the Grim", B);
      const zombies = onBoard(game, "Zombie Token", B);
      game.state.objects[zombies].isToken = true;
      game.state.objects[zombies].stackCount = 12;
      for (let i = 0; i < 2; i += 1) game.state.objects[onBoard(game, "Insect Token", B)].isToken = true;
      const covenant = game.debugSpawn("Fire Covenant", A, "hand");
      // Searched in full, v2 keeps it. With the clock out before anything is
      // scored (the live board: some forty permanents across the table) it
      // plays v1's cast, and v1 casts it for X=1 at no target.
      const taken = playOutTurn(game, outOfTime(registry, weights), A, () => false);
      const cast = taken.find((a) => a.type === "cast-spell" && a.card === covenant);
      const x = cast?.type === "cast-spell" ? (cast.xValue ?? 0) : 0;
      return {
        passed: cast === undefined || x >= 4,
        detail: cast === undefined ? "kept Fire Covenant" : `cast it: ${describeAction(cast).slice(0, 300)}`,
      };
    },
  },
  {
    name: "keeps Angel's Grace in hand on its own turn with nothing threatening it",
    rule: "A spell whose whole effect is not losing this turn does nothing on a turn it can't lose.",
    run(weights, registry) {
      // The same game: Queen Marchesa's bot cast Angel's Grace in its own
      // first main phase on 25 life, among five other spells, and was later
      // at 9 with nothing to save it.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 25;
      lands(game, "Plains", A, 9);
      const zombies = onBoard(game, "Zombie Token", B);
      game.state.objects[zombies].isToken = true;
      game.state.objects[zombies].stackCount = 15;
      for (const name of ["Esper Sentinel", "Orzhov Signet", "Shadowspear"]) game.debugSpawn(name, A, "hand");
      const grace = game.debugSpawn("Angel's Grace", A, "hand");
      // Searched in full, v2 keeps it; out of time, it plays v1's cast.
      const taken = playOutTurn(game, outOfTime(registry, weights), A, () => false);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === grace);
      return { passed: !cast, detail: cast ? "cast Angel's Grace on its own turn" : "kept Angel's Grace" };
    },
  },
  {
    name: "doesn't attack a player who has protection from it",
    rule: "Damage from a source a player has protection from is prevented (rule 702.16k): an attack at them deals nothing.",
    run(weights, registry, makeBot) {
      // The same game: Kangee's bot had taken Noble Heritage's counters, and
      // on its next turn sent both its fliers, 12 power, at the player that
      // gave protection from it. All 12 was prevented. The other opponent's
      // board would have eaten them, so staying home was the play.
      const game = table(registry, [A, B, C], A);
      game.state.players[B].life = 8;
      const angels = [onBoard(game, "Serra Angel", A), onBoard(game, "Serra Angel", A)];
      (game.state.playerEffects ??= []).push({
        owner: B,
        expires: { untilTurnOf: B },
        protectionFromPlayers: { who: [B], from: [A] },
      });
      for (let i = 0; i < 4; i += 1) onBoard(game, "Giant Spider", C);
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "alice was never asked to attack" };
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const atBob = attackers.filter(
        (d) => angels.includes(d.attacker) && d.defender === B,
      ).length;
      return { passed: atBob === 0, detail: `sent ${atBob} of 2 at the player with protection from it` };
    },
  },
  {
    name: "casts Slicer on turn one off a land, Lotus Petal and Simian Spirit Guide",
    rule: "Mana a card in hand makes (rule 605.1a) is mana: a land, a Petal and a Spirit Guide are the {2}{R} of More Than Meets the Eye.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-11-21): the bot on a Slicer deck
      // held a land, Lotus Petal and Simian Spirit Guide on turn one and
      // didn't cast its commander converted for {2}{R}. The auto-payer never
      // reaches into a hand (`Game.manaSources`), so the Guide's {R} has to
      // be made by hand before the cast, and nothing in the bot counts it.
      const game = Game.create({
        seed: 3,
        registry,
        decks: [
          { player: A, cards: Array<string>(40).fill("Mountain"), commanders: ["Slicer, Hired Muscle"] },
          forestDeck(B),
        ],
      });
      game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
      game.state.zones.perPlayer[A].hand = [];
      for (const name of ["Mountain", "Lotus Petal", "Simian Spirit Guide"]) game.debugSpawn(name, A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const did = taken
        .map((a) => (a.type === "cast-spell" || a.type === "play-land" ? cardOf(game, a.card) : a.type))
        .filter((s) => s !== "pass-priority");
      return {
        passed: taken.some((a) => a.type === "cast-spell" && cardOf(game, a.card).includes("Slicer")),
        detail: `did: ${did.join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "sacrifices Skirk Prospector for the third mana of Slicer",
    rule: "A mana ability that sacrifices a creature is mana (rule 605.1a): two Mountains and Skirk Prospector are the {2}{R} of More Than Meets the Eye.",
    run(weights, registry, makeBot) {
      // Reported from live games (2026-11-27, a friend's Slicer deck): Skirk
      // Prospector ("Sacrifice a Goblin: Add {R}") is there for a turn-one
      // Prospector into a turn-two Slicer, and the bot "never pops it for
      // mana": cast in 5 of 53 kept games and never sacrificed. The
      // auto-payer leaves a mana ability that sacrifices to the player
      // (`Game.manaSources` takes a `{T}` source, and a Treasure's own
      // sacrifice), so the cast was never among the legal ones, and
      // `handManaLine` made by hand only a hand card's mana and a
      // permanent's stored counters. Fixed: it also sacrifices fodder worth
      // about a mana (`sacrificesFodderForMana`).
      const game = Game.create({
        seed: 3,
        registry,
        decks: [
          { player: A, cards: Array<string>(40).fill("Mountain"), commanders: ["Slicer, Hired Muscle"] },
          forestDeck(B),
        ],
      });
      game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
      game.state.zones.perPlayer[A].hand = [];
      lands(game, "Mountain", A, 2);
      onBoard(game, "Skirk Prospector", A);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const did = taken
        .map((a) => (a.type === "cast-spell" || a.type === "play-land" ? cardOf(game, a.card) : a.type))
        .filter((s) => s !== "pass-priority");
      return {
        passed: taken.some((a) => a.type === "cast-spell" && cardOf(game, a.card).includes("Slicer")),
        detail: `did: ${did.join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "sacrifices a token to Phyrexian Altar for the third mana of Slicer",
    rule: "A token is fodder for a sacrifice's mana: it is worth about the mana it makes.",
    run(weights, registry, makeBot) {
      const turn = altarTurn(weights, registry, makeBot, true);
      return { passed: turn.cast, detail: turn.did };
    },
  },
  {
    name: "keeps a four-drop off Phyrexian Altar: one mana isn't worth a real creature",
    rule: "Fodder for a sacrifice's mana is a token or a creature card of mana value 1 or less, never a creature that cost four.",
    run(weights, registry, makeBot) {
      // What the sacrifice by hand mustn't cost (`sacrificesFodderForMana`):
      // with any creature as fodder the bot gave a Hill Giant for the {R}.
      const turn = altarTurn(weights, registry, makeBot, false);
      return { passed: !turn.cast && !turn.did.includes("activate-ability"), detail: turn.did };
    },
  },
  {
    name: "plays its land before Phyrexian Altar takes a token for the same mana",
    rule: "A land drop comes before a sacrifice for mana: it may pay for the same spell.",
    run(weights, registry, makeBot) {
      // From a decision diff (2026-11-28): with the sacrifice taken by hand
      // at the turn's first window, Edgar Markov's bot gave a creature to
      // Phyrexian Altar with Savai Triome still in hand.
      const turn = altarTurn(weights, registry, makeBot, true, true);
      return { passed: turn.cast && !turn.did.includes("activate-ability"), detail: turn.did };
    },
  },
  {
    name: "spends Jeweled Amulet's stored mana on the spell it makes castable",
    rule: "Mana kept as counters on a permanent is mana: three Mountains and a charged Amulet are a four-mana spell.",
    run(weights, registry, makeBot) {
      // From a kept live game (2026-11-22, D75RS-1 turn 29): Slicer's bot
      // had six lands, Ruby Medallion and a charged Jeweled Amulet ("{T},
      // Remove a charge counter: Add one mana of its last noted type"), and
      // Insurrection in hand at seven: every creature of an opponent on 15,
      // tapped out, was 17 power with haste. The payer leaves a cost that
      // removes counters to the player (`Game.manaSources`), so the cast was
      // never among the legal ones, and the bot lost the next turn with it in
      // hand. Fixed: `handManaLine` taps such a source by hand.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 3);
      const amulet = onBoard(game, "Jeweled Amulet", A);
      game.state.objects[amulet].counters = { charge: 1 };
      game.state.objects[amulet].chosenOnEnter = "R";
      game.debugSpawn("Hill Giant", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const did = taken
        .map((a) => (a.type === "cast-spell" || a.type === "play-land" ? cardOf(game, a.card) : a.type))
        .filter((s) => s !== "pass-priority");
      return {
        passed: taken.some((a) => a.type === "cast-spell" && cardOf(game, a.card).includes("Hill Giant")),
        detail: `did: ${did.join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "taps Gemstone Mine for the colour its spell needs",
    rule: "Stored mana of any colour is tried in each colour: four Forests and the Mine cast a red five-drop.",
    run(weights, registry, makeBot) {
      // The Mine's "one mana of any color" is five offers, a colour each.
      // `handManaLine` tried the first alone (white), then the first two
      // together, the same Mine twice, which the engine refuses: so the Mine
      // paid only where the colour didn't matter.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 4);
      const mine = onBoard(game, "Gemstone Mine", A);
      game.state.objects[mine].counters = { mining: 3 };
      game.debugSpawn("Frenzied Saddlebrute", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const did = taken
        .map((a) => (a.type === "cast-spell" || a.type === "play-land" ? cardOf(game, a.card) : a.type))
        .filter((s) => s !== "pass-priority");
      return {
        passed: taken.some((a) => a.type === "cast-spell" && cardOf(game, a.card).includes("Frenzied Saddlebrute")),
        detail: `did: ${did.join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "pays a shock land's life for the spell Gemstone Mine finishes",
    rule: "A spell that stored mana finishes is a spell the untapped land casts: the 2 life is paid for it.",
    run(weights, registry, makeBot) {
      // The First Sliver's first watched game (2026-11-24, seed 1 turn 17):
      // four lands with a Gemstone Mine among them, Stomping Ground played
      // as the fifth, two five-drops in hand and Monstrous Vortex out. The
      // look ahead counted the payer's casts alone, and the payer leaves the
      // Mine's counters to the player, so the Ground came in tapped and the
      // turn was passed. Here: three Forests and the Mine, and the Ground
      // untapped is the fifth mana and the red one.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 3);
      const mine = onBoard(game, "Gemstone Mine", A);
      game.state.objects[mine].counters = { mining: 3 };
      game.debugSpawn("Stomping Ground", A, "hand");
      game.debugSpawn("Frenzied Saddlebrute", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const did = taken
        .map((a) => (a.type === "cast-spell" || a.type === "play-land" ? cardOf(game, a.card) : a.type))
        .filter((s) => s !== "pass-priority");
      return {
        passed: taken.some((a) => a.type === "cast-spell" && cardOf(game, a.card).includes("Frenzied Saddlebrute")),
        detail: `did: ${did.join(", ") || "nothing"}`,
      };
    },
  },
  {
    name: "casts Worldly Tutor at the end of the turn before its own, for the creature its hand wants",
    rule: "A tutor to the top of the library is cast in the last window before the draw it sets up.",
    run(weights, registry, makeBot) {
      // Lathril's games (2026-11-24): Worldly Tutor castable and uncast at
      // the end of five of its turns in twelve games, once two turns round
      // with the deck on 6 and then 3 life. `holdsTopTutor` keeps such a
      // tutor for the end of the turn before ours, and there the search
      // scored the cast as a card lost (24.6 to 22.9): the evaluation prices
      // a tutor into the hand, and a card on top of the library not at all.
      // Vampiric, Mystical and Enlightened Tutor the same, in every deck.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 4);
      const tutor = game.debugSpawn("Worldly Tutor", A, "hand");
      game.debugSpawn("Grizzly Bears", A, "library");
      game.debugSpawn("Craw Wurm", A, "library");
      const taken = playOutRound(game, makeBot(A, registry, weights), A);
      const cast = taken.find((t) => t.action.type === "cast-spell" && t.action.card === tutor);
      const top = game.state.zones.perPlayer[A].hand
        .concat(game.state.zones.perPlayer[A].library.slice(0, 1))
        .map((id) => game.state.objects[id]?.cardName);
      if (cast === undefined) return { passed: false, detail: "never cast it" };
      return {
        // Cast in Dave's end step; the Wurm is on top, or drawn if the round
        // ran on into her draw step.
        passed: cast.active === D && cast.step === "end" && top.includes("Craw Wurm"),
        detail: `cast in ${cast.active}'s ${cast.step}; hand and top card: ${top.join(", ")}`,
      };
    },
  },
  {
    name: "untaps Basalt Monolith before its own turn, with lands that untap there anyway",
    rule: "A mana rock that doesn't untap by itself is untapped with mana that is about to untap: the next turn has the rock's mana as well as the lands'.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-11-24, kept game B8NWK): "not
      // untapping basalt monolith on opponent's endstep". The bot tapped the
      // Monolith on its fifth turn and never untapped it again: at the end of
      // the turn before its seventh it passed with three untapped mana
      // sources and "{3}: Untap this artifact" on offer, then sat through
      // that turn and the next two with a seven-mana Boonweaver Giant in hand.
      // The search scores the untap and the pass the same to the last digit
      // (-83.92 each on the live board): the evaluation counts a permanent's
      // mana from its definition whether it is tapped or not (`nonlandMana`),
      // and `untappedMana` is weighted 0 because "that mana untaps", which
      // the Monolith's doesn't. A tie passes.
      // Fixed by `STUCK_MANA_SHARE` (`features.ts`): a tapped permanent that
      // doesn't untap by itself counts half its mana, so the untap is worth
      // 0.75 wherever what pays for it untaps anyway. On the live board the
      // same half-point has it chain Voltaic Key and Manifold Key through the
      // Monolith for the Giant on its own turn.
      // Here: three Forests and the tapped Monolith make a Colossal Dreadmaw
      // next turn only if the Monolith is untapped by then.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 3);
      const monolith = onBoard(game, "Basalt Monolith", A, true);
      game.debugSpawn("Colossal Dreadmaw", A, "hand");
      const taken = playOutRound(game, makeBot(A, registry, weights), A);
      const untap = taken.find((t) => t.action.type === "activate-ability" && t.action.source === monolith);
      const untapped = game.state.objects[monolith]?.tapped === false;
      return {
        passed: untapped,
        detail:
          untap === undefined
            ? "passed the whole round with the Monolith tapped"
            : `activated it in ${untap.active}'s ${untap.step}; it is ${untapped ? "untapped" : "tapped"} as the next turn begins`,
      };
    },
  },
  asked({
    name: "pays {4} to untap Mana Vault when the turn has nothing to cast",
    rule: "Mana with nothing to spend it on recharges a mana rock that doesn't untap by itself.",
    position(registry) {
      // The Basalt Monolith report's other card (the Ur-Dragon and Y'shtola
      // decks run a Vault): "At the beginning of your upkeep, you may pay
      // {4}. If you do, untap this artifact." Four Forests and a Craw Wurm:
      // no Wurm this turn either way, and a tapped Vault is a damage a turn.
      // A guard, with the next: the bot paid here before `STUCK_MANA_SHARE`
      // too (for the damage), and the pair holds the Vault's payment where
      // it was while a tapped Vault counts for less.
      const game = vaultAsked(registry, 4);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length > 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "leaves Mana Vault tapped when its {4} is the turn's spell",
    rule: "A rock's untap isn't paid for with the mana a spell in hand needs this turn.",
    position(registry) {
      // The guard on the scenario above: six Forests cast the Craw Wurm;
      // four of them into the Vault leave two Forests and three colourless,
      // five for a six-drop. Half a point for the untapped Vault mustn't
      // outbid the spell (the declined payment's margin, `KEPT_PER_MANA`).
      const game = vaultAsked(registry, 6);
      if (!("state" in game)) return game;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 0,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "beholds an Elf to untap the land Elven Passage finds",
    rule: "A free \"you may\" that untaps our own land is taken: the land casts a spell this turn.",
    run(weights, registry, makeBot) {
      // Lathril's deck again: "You may behold an Elf. If you do, untap that
      // land." `effect-worth.ts` read `untap-all` as nothing, a tie went to
      // declining, and v2's rollouts (which pass our own seat) couldn't
      // break it: the Forest stayed tapped, and Ezuri in hand with it.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 2);
      onBoard(game, "Llanowar Elves", A);
      game.debugSpawn("Elven Passage", A, "hand");
      game.debugSpawn("Craw Wurm", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const fetched = game.state.zones.shared.battlefield.filter((id) => {
        const object = game.state.objects[id];
        return object.controller === A && object.cardName === "Forest";
      });
      const did = taken
        .map((a) => (a.type === "cast-spell" || a.type === "play-land" ? cardOf(game, a.card) : a.type))
        .filter((s) => s !== "pass-priority");
      return {
        // Two Forests, the Elves and the fetched Forest untapped are four
        // mana; the Wurm is six, so nothing is cast and the question is the
        // land alone: three Forests, and the third answered "behold".
        passed:
          fetched.length === 3 &&
          taken.some((a) => a.type === "choose-modes" && a.modes.length > 0),
        detail: `did: ${did.join(", ") || "nothing"}; Forests ${fetched.length}`,
      };
    },
  },
  asked({
    name: "holds Ravages of War with no creature out",
    rule: "Mass land destruction is cast from ahead: with nothing on the battlefield it only ends our own game.",
    position(registry) {
      // A watched game (2026-11-24, seed 2 turn 14): Giada's bot, four lands,
      // no creature, a hand of four- to seven-drops, cast Ravages of War.
      // "Mine less theirs" counts three opponents' lands against one of
      // ours; everyone then sat on a land or none, and the 26-land Elf deck
      // across the table to the end of the game.
      const game = fourPlayerMain(registry);
      lands(game, "Plains", A, 4);
      for (const player of [B, C, D]) {
        lands(game, "Forest", player, 4);
        onBoard(game, "Grizzly Bears", player);
      }
      // The Angels it holds are a land or three away, and stay that way
      // once the lands are gone.
      game.debugSpawn("Ravages of War", A, "hand");
      game.debugSpawn("Lyra Dawnbringer", A, "hand");
      game.debugSpawn("Herald of Eternal Dawn", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: castName(game, action) !== "Ravages of War",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Teferi's Protection until an attack is declared at it",
    rule: "A spell that phases out our whole board waits for something to save it from: cast before the attack, the attack only goes elsewhere.",
    position(registry) {
      // Y'shtola's games (2026-11-24): v1 held the Protection for an attack
      // or an opponent's spell (`holdsOwnPhaseOut`), and v2's own candidates
      // never asked, so the search cast it in the upkeep of the first
      // opponent with creatures, at 30 life as at 10: its rollout showed the
      // attack coming, and with the Protection cast that attack went at
      // someone else and the card was gone.
      const game = table(registry, [A, B, C, D], B);
      for (const player of [A, B, C, D]) game.state.players[player].life = 30;
      lands(game, "Plains", A, 3);
      for (let i = 0; i < 3; i += 1) onBoard(game, "Craw Wurm", B);
      const protection = game.debugSpawn("Teferi's Protection", A, "hand");
      // Bob passes, and the two between them: Alice's window in his main phase.
      game.dispatch({ type: "pass-priority", player: B });
      game.advanceUntil((s) => (s.awaiting === null && s.priority.holder === A) || s.result.over);
      if (game.state.priority.holder !== A || game.state.awaiting !== null || game.state.turn.step !== "precombat-main") {
        return { passed: false, detail: `alice never held priority in bob's main phase (${game.state.turn.step})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === protection),
          detail: `in bob's ${game.state.turn.step}, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Teferi's Protection when a lethal attack is declared at it",
    rule: "The moment the hold waits for: three Wurms at 10 life, and the spell that turns them away.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      for (const player of [A, B, C, D]) game.state.players[player].life = 30;
      game.state.players[A].life = 10;
      lands(game, "Plains", A, 3);
      const wurms = [0, 1, 2].map(() => onBoard(game, "Craw Wurm", B));
      const protection = game.debugSpawn("Teferi's Protection", A, "hand");
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "bob was never asked to attack" };
      game.dispatch({
        type: "declare-attackers",
        player: B,
        attackers: wurms.map((attacker) => ({ attacker, defender: A })),
      });
      game.advanceUntil(
        (s) => (s.awaiting === null && s.priority.holder === A) || s.awaiting?.player === A || s.result.over,
      );
      if (game.state.awaiting !== null || game.state.priority.holder !== A || game.state.turn.step !== "declare-attackers") {
        return { passed: false, detail: `alice never held priority with the attack declared (${game.state.turn.step})` };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === protection,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Armageddon from ahead on the battlefield",
    rule: "With the creatures to win the game it leaves, mass land destruction is the play.",
    position(registry) {
      // The counterweight to the scenario above: two Angels against a Bears
      // each, and the lands go.
      const game = fourPlayerMain(registry);
      lands(game, "Plains", A, 4);
      onBoard(game, "Baneslayer Angel", A);
      onBoard(game, "Serra Angel", A);
      for (const player of [B, C, D]) {
        lands(game, "Forest", player, 6);
        onBoard(game, "Grizzly Bears", player);
      }
      game.debugSpawn("Armageddon", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: castName(game, action) === "Armageddon",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Opt first so Shiko's Flurry copies the Lightning Bolt",
    rule: "With a second-spell payoff out, a cheap first spell turns the next one into two.",
    position(registry) {
      // The deck autopsies' "chained spells are invisible": Shiko and Narset,
      // Unified copies the second spell each turn that targets. Opt first
      // makes the Bolt the second, and its copy kills the other Bears. The
      // rollouts pass our own seat for the rest of the turn, so Opt alone
      // scores as a cantrip — held for the end of the turn before ours. Fixed
      // by the `"acting"` rollout while a cast payoff is out (`castPayoff`)
      // and v1 aiming a copy away from the original's target.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 2);
      lands(game, "Mountain", A, 2);
      for (const player of [A, B, C, D]) game.state.players[player].life = 40;
      onBoard(game, "Shiko and Narset, Unified", A);
      const opt = game.debugSpawn("Opt", A, "hand");
      game.debugSpawn("Lightning Bolt", A, "hand");
      onBoard(game, "Grizzly Bears", B);
      onBoard(game, "Grizzly Bears", B);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === opt,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "splits Klauth's mana into the colours its hand casts",
    rule: "Mana in any combination of colours is for the spells in hand: Klauth's red and green, not five piles of white.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-08, no capture): the bot "has no
      // clue how to add mana in any combination of colors", and is asked it
      // as a modes choice, 50+ of them when a lot of creatures attack.
      // Klauth, Unrivaled Ancient adds X mana in any combination of colours,
      // X the attackers' total power: past 35 splits (five colours, four
      // units already) \`addManaChoice\` (\`effects.ts\`) asks each unit's
      // colour as its own \`choose-modes\`, one per point of power. v1 scores
      // each mode by \`effectWorth\`, which prices {W} and {R} alike, so the
      // tie goes to the first mode — white, every unit; v2's rollouts can't
      // tell the colours apart either. Here Klauth and two Craw Wurms attack
      // (16 power, 16 decisions) with Lightning Bolt and a Craw Wurm in hand:
      // the pool wants at least {R} and {G}{G}.
      const game = table(registry, [A, B, C, D], A);
      const attackers = [
        onBoard(game, "Klauth, Unrivaled Ancient", A),
        onBoard(game, "Craw Wurm", A),
        onBoard(game, "Craw Wurm", A),
      ];
      game.debugSpawn("Lightning Bolt", A, "hand");
      game.debugSpawn("Craw Wurm", A, "hand");
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === A) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "alice was never asked to attack" };
      game.dispatch({
        type: "declare-attackers",
        player: A,
        attackers: attackers.map((attacker) => ({ attacker, defender: B })),
      });
      const bot = makeBot(A, registry, weights);
      const pool = (): readonly string[] => game.state.players[A].manaPool.map((unit) => unit.type);
      let asked = 0;
      // Read fresh each time: narrowed by the attack check above, the
      // state's `awaiting` would read as that attackers decision for good.
      const pending = (): Game["state"]["awaiting"] => game.state.awaiting;
      for (let i = 0; i < 500 && !game.state.result.over; i += 1) {
        const awaiting = pending();
        if (awaiting !== null && awaiting.player === A) {
          if (awaiting.kind === "choose-modes" || awaiting.kind === "split-mana") asked += 1;
          game.dispatch(bot.act(viewOf(game, A)));
          continue;
        }
        if (pool().length > 0 && game.state.zones.shared.stack.length === 0) break;
        if (awaiting === null && game.state.priority.holder === A) {
          game.dispatch({ type: "pass-priority", player: A });
          continue;
        }
        game.advanceUntil((s) => (s.awaiting !== null && s.awaiting.player === A) || s.priority.holder === A || s.result.over);
      }
      const counts = (type: string): number => pool().filter((t) => t === type).length;
      return {
        passed: counts("R") >= 1 && counts("G") >= 2,
        detail: `pool ${pool().join("") || "empty"} after ${asked} colour decisions`,
      };
    },
  },
  asked({
    name: "casts Shiko first so the Lightning Bolt after her is copied",
    rule: "A commander with a second-spell payoff is the turn's first spell herself.",
    position(registry) {
      // The user (2026-10-04): Shiko counts herself as a spell. Cast from the
      // command zone she's the first of the turn, so a Bolt after her is the
      // second and Flurry copies it — both Bears die. Bolt first, then Shiko,
      // and nothing is copied.
      const game = Game.create({
        seed: 3,
        registry,
        decks: [
          { player: A, cards: Array<string>(40).fill("Island"), commanders: ["Shiko and Narset, Unified"] },
          ...[B, C, D].map(forestDeck),
        ],
      });
      game.advanceUntil(
        (s) => s.turnOrder[s.turn.activePlayerIndex] === A && s.priority.holder === A && s.turn.step === "precombat-main",
      );
      midGame(game);
      for (const player of [A, B, C, D]) {
        game.state.zones.perPlayer[player].hand = [];
        game.state.players[player].life = 40;
      }
      lands(game, "Island", A, 2);
      lands(game, "Mountain", A, 2);
      lands(game, "Plains", A, 1);
      game.debugSpawn("Lightning Bolt", A, "hand");
      onBoard(game, "Grizzly Bears", B);
      onBoard(game, "Grizzly Bears", B);
      return {
        game,
        player: A,
        judge: (action) => {
          const card = action.type === "cast-spell" ? game.state.objects[action.card]?.cardName : undefined;
          return {
            passed: card === "Shiko and Narset, Unified",
            detail: `chose ${describeAction(action)}`,
          };
        },
      };
    },
  }),
  {
    name: "casts Shiko before Young Pyromancer so Swords to Plowshares is copied",
    rule: "Flurry copies only the turn's second spell: Shiko goes first, so the removal after her is the second — not after another payoff.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-10-08, no capture): Kykar cast
      // Young Pyromancer, then Shiko and Narset from the command zone, then
      // Swords to Plowshares at Adeline in response to her — the third spell,
      // with Shiko not yet on the battlefield either way, so nothing copied.
      // Shiko, then Swords as the second spell (copied: a second creature
      // exiled), then Pyromancer. Both are cast payoffs, and `payoffFirst`
      // takes the first payoff in the offer list that leaves a spell to cast
      // after it.
      const game = Game.create({
        seed: 3,
        registry,
        decks: [
          { player: A, cards: Array<string>(40).fill("Island"), commanders: ["Shiko and Narset, Unified"] },
          ...[B, C, D].map(forestDeck),
        ],
      });
      game.advanceUntil(
        (s) => s.turnOrder[s.turn.activePlayerIndex] === A && s.priority.holder === A && s.turn.step === "precombat-main",
      );
      midGame(game);
      for (const player of [A, B, C, D]) {
        game.state.zones.perPlayer[player].hand = [];
        game.state.players[player].life = 40;
      }
      lands(game, "Island", A, 2);
      lands(game, "Mountain", A, 3);
      lands(game, "Plains", A, 3);
      game.debugSpawn("Young Pyromancer", A, "hand");
      game.debugSpawn("Swords to Plowshares", A, "hand");
      const adeline = onBoard(game, "Adeline, Resplendent Cathar", B);
      const angel = onBoard(game, "Serra Angel", C);
      // The whole turn, played by the bot: the order it casts in, and
      // whether Flurry's copy took the second creature.
      const casts = playOutTurn(game, makeBot(A, registry, weights), A, () => false)
        .filter((action) => action.type === "cast-spell")
        .map((action) => printedCardName(game.state.objects[action.card]));
      const exiled = [adeline, angel].filter((id) => game.state.objects[id]?.zone !== "battlefield").length;
      return {
        passed:
          casts[0] === "Shiko and Narset, Unified" && casts[1] === "Swords to Plowshares" && exiled === 2,
        detail: `cast ${casts.join(", ") || "nothing"}; ${exiled} of 2 creatures gone`,
      };
    },
  },
  asked({
    name: "destroys an early Sol Ring over a Warhammer",
    rule: "In the opening rounds, a mana rock is the artifact to destroy.",
    position(registry) {
      // The user's ask (2026-10-04): acceleration is what to kill early. On
      // alice's second turn bob has a Sol Ring and carol a Loxodon Warhammer
      // with nothing to carry it; before `earlyMana` the two scored alike
      // (a permanent and its mana value, against a permanent, its mana value
      // and half a point a mana).
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5;
      for (const player of [A, B, C, D]) lands(game, player === A ? "Plains" : "Forest", player, 2);
      game.debugSpawn("Disenchant", A, "hand");
      const ring = onBoard(game, "Sol Ring", B);
      onBoard(game, "Loxodon Warhammer", C);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && firstTarget(action) === ring,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Swords to Plowshares from an early Llanowar Elves",
    rule: "A mana creature isn't worth the removal: what it brings out early is.",
    position(registry) {
      // The other way round until 2026-12-19 ("kills an early Llanowar
      // Elves", the ask of 2026-10-04 that acceleration is what to kill
      // early): a mana creature was past the removal floor through round 5.
      // Over 100 games Swords, Infernal Grasp and Bitter Triumph went at a
      // turn-one Elves, a Birds of Paradise and a Priest of Titania, and the
      // caster had nothing for what they brought out (the removal review).
      // The user reversed the ask. A Sol Ring is still the search's to judge
      // ("destroys an early Sol Ring over a Warhammer").
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5;
      for (const player of [A, B, C, D]) lands(game, player === A ? "Plains" : "Forest", player, 2);
      game.debugSpawn("Swords to Plowshares", A, "hand");
      const elves = onBoard(game, "Llanowar Elves", B);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && firstTarget(action) === elves),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "later, destroys the Warhammer in use over a Sol Ring",
    rule: "Past the opening rounds a mana rock is one source among many.",
    position(registry) {
      // The other side of "destroys an early Sol Ring": mid-game, the
      // Warhammer on carol's Grizzly Bears is the artifact that matters.
      const game = table(registry, [A, B, C, D], A);
      for (const player of [A, B, C, D]) lands(game, player === A ? "Plains" : "Forest", player, 6);
      game.debugSpawn("Disenchant", A, "hand");
      onBoard(game, "Sol Ring", B);
      const bears = onBoard(game, "Grizzly Bears", C);
      const hammer = onBoard(game, "Loxodon Warhammer", C);
      game.state.objects[hammer].attachedTo = bears;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && firstTarget(action) === hammer,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "kills a Craw Wurm ramped out on turn two",
    rule: "Early removal is held for a real threat, and a ramped six-power creature is one.",
    position(registry) {
      // The counterweight to holding Swords for more than a wall: whatever
      // `earlyRemoval` is worth, it mustn't outweigh a threat this size.
      // Asked as the Wurm attacks alice, bob's second turn (in alice's own
      // main phase until 2026-12-19: an instant now waits for the attack,
      // `waitsForItsMoment`, and the Wurm is a body).
      const game = table(registry, [A, B, C, D], B);
      game.state.turn.number = 6;
      for (const player of [A, B, C, D]) lands(game, player === A ? "Plains" : "Forest", player, 2);
      game.debugSpawn("Swords to Plowshares", A, "hand");
      const wurm = onBoard(game, "Craw Wurm", B);
      game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "bob was never asked to attack" };
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: wurm, defender: A }] });
      game.advanceUntil((s) => s.priority.holder === A || s.awaiting !== null);
      if (game.state.priority.holder !== A) return { passed: false, detail: "alice never held priority in the attack" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && firstTarget(action) === wurm,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "makes the evasive attacker its Ring-bearer, not its first creature",
    rule: "The Ring's every level is about attacking, so the Ring-bearer is a creature that can attack and connect.",
    position(registry) {
      // The bots took the first creature on the battlefield, whatever the
      // Ring then does with it (BACKLOG, "A bot's Ring-bearer is its first
      // creature"). A Grizzly Bears came first here; the wall can't attack;
      // the Wurm hits hardest but any of bob's creatures with less power can
      // block it; the Drake flies over them all and drains when it connects.
      const game = table(registry, [A, B], A);
      onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Wall of Omens", A);
      onBoard(game, "Craw Wurm", A);
      const drake = onBoard(game, "Wind Drake", A);
      onBoard(game, "Grizzly Bears", B);
      lands(game, "Island", A, 1);
      const escape = game.debugSpawn("Birthday Escape", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: escape });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-permanents" || s.result.over);
      if (game.state.awaiting?.kind !== "choose-permanents") {
        return { passed: false, detail: "the Ring never asked for a Ring-bearer" };
      }
      return {
        game,
        player: A,
        judge: (action) => {
          const chosen = action.type === "choose-permanents" ? action.permanents : [];
          return {
            passed: chosen.length === 1 && chosen[0] === drake,
            detail: `chose ${chosen.map((id) => game.state.objects[id]?.cardName ?? id).join(", ") || describeAction(action)}`,
          };
        },
      };
    },
  }),
  asked({
    name: "holds Swords from a two-mana commander on its third turn",
    rule: "A cheap commander early is no threat yet, and it comes back: removal waits for one.",
    position(registry) {
      // The user's report, 2026-11-11: the bots blew up their two-mana
      // commander on turn three, removal that bigger threats later wanted.
      // `earlyRemoval` holds removal through round 2 only, and every
      // commander on the battlefield is worth `commanderOnBoard` on top of
      // its body — though its owner just casts it again.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 9;
      for (const player of [A, B, C, D]) lands(game, player === A ? "Plains" : "Forest", player, 3);
      game.debugSpawn("Swords to Plowshares", A, "hand");
      const commander = onBoard(game, "Light-Paws, Emperor's Voice", B);
      game.state.objects[commander].isCommander = true;
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && firstTarget(action) === commander),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Bone Shards from a three-mana 2/2 on its third turn",
    rule: "Removal that costs a second card isn't spent in the early rounds on a creature that threatens nothing yet.",
    position(registry) {
      // Reported from a live game (2026-12-19, the kept game 2QDTB, turn 11):
      // the Teysa Karlov seat, four cards in hand on its third turn after two
      // mulligans, cast Bone Shards at the three-mana 2/2 an opponent had cast
      // the turn before (Evendo Brushrazer, tapped by Authority of the
      // Consuls) and discarded one of its two Plains for it: one card left in
      // hand, "for little reason" in the user's words.
      // The search set the cast 0.08 above holding the card. The kill counts
      // 8.95: the body 6.0 (`creatures`, `power`, `toughness`,
      // `permanentManaValue`) and `drawEngines` 0.75 x 4 for what it exiles
      // and plays. It costs 8.87: two cards at `hand` 2 each, and
      // `earlyRemoval` 7 at three-quarters in round 3, less 0.4 of small
      // terms. So a second card is charged as any card is, with the hand at
      // three, and the reserve for removal was already a quarter gone. It is
      // whole through a player's third turn now (`EARLY_REMOVAL_ROUNDS`), and
      // holding the card reads 1.7 above the cast.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 9;
      lands(game, "Swamp", A, 1);
      onBoard(game, "Caves of Koilos", A);
      lands(game, "Forest", B, 2);
      lands(game, "Forest", C, 3);
      lands(game, "Forest", D, 5);
      onBoard(game, "Cruel Celebrant", A);
      onBoard(game, "Authority of the Consuls", A);
      const brushrazer = onBoard(game, "Evendo Brushrazer", D, true);
      holding(game, [B, C], 7);
      holding(game, [D], 4);
      game.debugSpawn("Bone Shards", A, "hand");
      game.debugSpawn("Plains", A, "hand");
      game.debugSpawn("Plains", A, "hand");
      const barrens = game.debugSpawn("Scoured Barrens", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: barrens });
      game.advanceUntil((s) => (s.zones.shared.stack.length === 0 && s.priority.holder === A) || s.result.over);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && firstTarget(action) === brushrazer),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Infernal Grasp from a two-mana 3/2 on its third turn",
    rule: "Removal that costs life isn't spent in the early rounds on a two-mana creature.",
    position(registry) {
      // The same day's game the user played (YGMLQ, turn 12): the Felothar
      // seat, with nothing else to cast on its third turn, paid Infernal Grasp
      // and 2 life for a two-mana 3/2 (Umbral Collar Zealot), two turns after
      // spending Swords to Plowshares on a three-mana 2/3.
      // The cast scored 0.99 above passing: the Zealot counts 6.45, and the
      // card, the life and the reserve come to 5.46. The reserve was read at
      // the end of the line, and for the last seat of a round that is the
      // next round: `earlyRemoval` at half, where the first seat's third turn
      // read three-quarters. It goes by the player's own turns now
      // (`turnsBegun`), and passing reads 2.5 above the cast.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 12;
      lands(game, "Swamp", A, 2);
      lands(game, "Plains", A, 1);
      for (const player of [B, C, D]) lands(game, "Forest", player, 3);
      onBoard(game, "Curious Farm Animals", B);
      const zealot = onBoard(game, "Umbral Collar Zealot", B);
      onBoard(game, "Dragon Tempest", C);
      onBoard(game, "Herald's Horn", C);
      holding(game, [B], 4);
      holding(game, [C], 5);
      holding(game, [D], 7);
      for (const name of ["Infernal Grasp", "Despark", "Seedborn Muse", "Sapling of Colfenor", "Will of the Abzan"]) {
        game.debugSpawn(name, A, "hand");
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && firstTarget(action) === zealot),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "holds Swords to Plowshares for more than a wall",
    rule: "Removal isn't spent in the first two rounds on a creature that threatens nothing.",
    position(registry) {
      // The deck autopsies' seed 116: Jeskai Striker spent Swords on a Wall
      // of Reverence on its second turn and had no answer to Lathliss later.
      // Killing the 1/6 defender scores 6.0 against a Grizzly Bears' 3.7,
      // mostly its `toughness`; a flat reserve for removal in hand
      // (`answers`) still fired at it and held Murder from the table's only
      // creature (`docs/plans/deck-autopsies.md`).
      // Held by `earlyRemoval` (the user's ask, 2026-10-04): alice's second turn.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 5;
      for (const player of [A, B, C, D]) lands(game, player === A ? "Plains" : "Forest", player, 2);
      game.debugSpawn("Swords to Plowshares", A, "hand");
      const wall = onBoard(game, "Wall of Reverence", B);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && firstTarget(action) === wall),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "hands Dawnbreak Reclaimer's controller the worst creature card in their graveyard",
    rule: "A card chosen for an opponent's effect to give them is the one that does them the least good.",
    position(registry) {
      // B334's live check: the Reclaimer's opponent handed back an arbitrary
      // creature. v1 answered as a search of an opponent's zones is answered,
      // with the card they'd miss most (the Dreadmaw); the search found the
      // Bears wherever its rollouts made the return, and kept v1's answer
      // where they didn't. Bob's Reclaimer, his end step: he has chosen
      // Alice's Elves, and she chooses what he gets back.
      const game = table(registry, [A, B], B);
      lands(game, "Plains", B, 7);
      lands(game, "Forest", A, 7);
      onBoard(game, "Dawnbreak Reclaimer", B);
      game.debugSpawn("Llanowar Elves", A, "graveyard");
      game.debugSpawn("Trained Armodon", B, "graveyard");
      const bears = game.debugSpawn("Grizzly Bears", B, "graveyard");
      game.debugSpawn("Colossal Dreadmaw", B, "graveyard");
      game.advanceUntil(
        (s) => (s.awaiting?.kind === "choose-from-zone" && s.awaiting.player === A) || s.result.over || s.turn.step === "cleanup",
      );
      if (game.state.awaiting?.kind !== "choose-from-zone" || game.state.awaiting.player !== A) {
        return { passed: false, detail: "alice was never asked to choose a creature card in bob's graveyard" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-from-zone" && action.chosen.length === 1 && action.chosen[0] === bears,
          detail: describeAction(action).slice(0, 120),
        }),
      };
    },
  }),
  // Opening hands (BACKLOG "More training scenarios": mulligans weren't
  // covered). The policy is one scoring function shared by every bot
  // (`bot/mulligan.ts`), pinned number by number in `mulligan-policy.test.ts`;
  // these ask it through the real decision, for the keeps and mulligans a
  // player would agree with.
  asked({
    name: "mulligans a seven with no lands",
    rule: "A hand that can't make mana goes back, however good its spells.",
    position: (registry) =>
      openingHand(
        registry,
        ["Llanowar Elves", "Sol Ring", "Grizzly Bears", "Cultivate", "Lightning Bolt", "Craw Wurm", "Mind Stone"],
        false,
      ),
  }),
  asked({
    name: "mulligans a one-land seven on the play",
    rule: "One land, no mana rock and no draw step to find the second land is not a keep.",
    position: (registry) =>
      openingHand(
        registry,
        ["Forest", "Lightning Bolt", "Grizzly Bears", "Trained Armodon", "Night's Whisper", "Craw Wurm", "Colossal Dreadmaw"],
        false,
      ),
  }),
  asked({
    name: "mulligans seven lands",
    rule: "A hand with nothing to cast is as dead as one that can't cast anything.",
    position: (registry) =>
      openingHand(registry, ["Forest", "Forest", "Forest", "Forest", "Mountain", "Mountain", "Mountain"], false),
  }),
  asked({
    name: "keeps three lands, a mana creature and a curve",
    rule: "A seven that makes its land drops and has plays for its first turns is kept.",
    position: (registry) =>
      openingHand(
        registry,
        ["Forest", "Forest", "Mountain", "Llanowar Elves", "Grizzly Bears", "Trained Armodon", "Craw Wurm"],
        true,
      ),
  }),
  asked({
    name: "keeps a good seven even when a mulligan is free",
    rule: "The free first mulligan is for a mediocre hand, not a reason to throw back a good one.",
    position: (registry) =>
      openingHand(
        registry,
        ["Forest", "Forest", "Mountain", "Llanowar Elves", "Grizzly Bears", "Trained Armodon", "Craw Wurm"],
        true,
        { free: true },
      ),
  }),
  asked({
    name: "takes the free mulligan on three lands and one play",
    rule: "A mulligan that costs no card is taken on a hand that is only fine.",
    position: (registry) =>
      openingHand(
        registry,
        ["Forest", "Forest", "Forest", "Grizzly Bears", "Craw Wurm", "Craw Wurm", "Colossal Dreadmaw"],
        false,
        { free: true },
      ),
  }),
  asked({
    name: "keeps three lands and one play once the free mulligan is spent",
    rule: "The same hand is kept when throwing it back costs a card.",
    position: (registry) =>
      openingHand(
        registry,
        ["Forest", "Forest", "Forest", "Grizzly Bears", "Craw Wurm", "Craw Wurm", "Colossal Dreadmaw"],
        true,
        { free: true, taken: 1 },
      ),
  }),
  asked({
    name: "keeps two lands and a two-drop rather than go to five",
    rule: "The bar falls as the hand shrinks: a hand not worth a seven is worth a six.",
    position: (registry) =>
      openingHand(
        registry,
        ["Forest", "Forest", "Grizzly Bears", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw"],
        true,
        { taken: 1 },
      ),
  }),
  asked({
    name: "still mulligans a one-lander to five",
    rule: "A hand that can't function is thrown back while five cards are left to find one that can.",
    position: (registry) =>
      openingHand(
        registry,
        ["Forest", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Colossal Dreadmaw", "Craw Wurm", "Grizzly Bears"],
        false,
        { taken: 1 },
      ),
  }),
  asked({
    name: "keeps whatever it draws at four cards",
    rule: "Below five the mulligan stops: a bad four is a better game than a three.",
    position: (registry) =>
      openingHand(
        registry,
        ["Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm"],
        true,
        { taken: 3 },
      ),
  }),
  {
    name: "answers its own Twinflame with Dualcaster Mage and wins with the copies",
    rule:
      "A combo Commander Spellbook lists is played to the win once assembled (`combo-lines.ts`): Dualcaster Mage cast in answer to our own Twinflame, its copy pointed at the Mage, round until the hasty Mages are lethal.",
    run(weights, registry, makeBot) {
      // The 66-combo probe (docs/plans/combo-lines.md): v2 cast Dualcaster
      // Mage as a plain creature, its planner moving only with the stack
      // empty, and never cast it in answer to Twinflame.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 6);
      onBoard(game, "Raging Goblin", A);
      game.debugSpawn("Dualcaster Mage", A, "hand");
      game.debugSpawn("Twinflame", A, "hand");
      game.state.players[B].life = 20;
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const casts = taken.filter((a) => a.type === "cast-spell").map((a) => cardOf(game, (a as { card: ObjectId }).card));
      return game.state.result.over && game.state.result.winner === A
        ? { passed: true, detail: `won: ${casts.join(", ")}` }
        : { passed: false, detail: `Bob at ${game.state.players[B].life}; cast ${casts.join(", ") || "nothing"}` };
    },
  },
  {
    name: "doesn't cast Polyraptor beside Marauding Raptor into a drawn game",
    rule:
      "A move that starts a loop no one can stop, which never wins, draws the game (rule 104.4b) and is left out (`ComboSearch.drawing`).",
    run(weights, registry, makeBot) {
      // The 66-combo probe: v2 cast Polyraptor beside Marauding Raptor at 40
      // life each, and the game was drawn a thousand resolutions later. Its
      // rollout stopped on a board of a few hundred Dinosaurs.
      const game = table(registry, [A, B], A);
      lands(game, "Forest", A, 4);
      lands(game, "Mountain", A, 4);
      onBoard(game, "Marauding Raptor", A);
      game.debugSpawn("Polyraptor", A, "hand");
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.some((a) => a.type === "cast-spell" && cardOf(game, a.card).includes("Polyraptor"));
      return !cast && !game.state.result.over
        ? { passed: true, detail: "held Polyraptor" }
        : { passed: false, detail: game.state.result.over ? `game over: ${game.state.result.reason ?? "?"}` : "cast Polyraptor" };
    },
  },
  {
    name: "loops Kiki-Jiki, Thornbite Staff and Goblin Bombardment to the win",
    rule:
      "A combo whose loop runs through a sacrifice and an untap is played round until it wins, though no one step of it scores (`combo-lines.ts`).",
    run(weights, registry, makeBot) {
      // Kiki-Jiki copies the Goblin, Bombardment sacrifices the copy for a
      // point, and Thornbite Staff untaps Kiki-Jiki as it dies. v2 never
      // began it: a copy made only to be sacrificed scored as nothing.
      const game = table(registry, [A, B], A);
      lands(game, "Mountain", A, 4);
      const kiki = onBoard(game, "Kiki-Jiki, Mirror Breaker", A);
      const staff = onBoard(game, "Thornbite Staff", A);
      game.state.objects[staff].attachedTo = kiki;
      onBoard(game, "Goblin Bombardment", A);
      onBoard(game, "Raging Goblin", A);
      game.state.players[B].life = 20;
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const loops = taken.filter((a) => a.type === "activate-ability" && cardOf(game, a.source).includes("Kiki")).length;
      return game.state.result.over && game.state.result.winner === A
        ? { passed: true, detail: `won after ${loops} copies` }
        : { passed: false, detail: `Bob at ${game.state.players[B].life} after ${loops} copies` };
    },
  },
  {
    name: "casts Test of Endurance at 60 life, not the board wipe and the Signet",
    rule: "A permanent whose upkeep trigger wins the game, its condition already met, is worth a win that waits a round (`winAhead`), not an enchantment's body.",
    run(weights, registry, makeBot) {
      // The EDHREC average-deck survey (2026-12-14, pod 7 seed 1): Oloro held
      // Test of Endurance from 57 life on turn 21 to turn 33, and at 133 life
      // cast Farewell with no creatures of its own. The cast scored about 7
      // over passing; Wrath of God and Arcane Signet off the same six lands
      // scored 4.7 more. A rollout ends before the upkeep the trigger waits
      // for. The probe boards are `scripts/probes/alt-wins.mjs`.
      const game = table(registry, [A, B], A);
      game.state.players[A].life = 60;
      lands(game, "Plains", A, 6);
      onBoard(game, "Grizzly Bears", B);
      onBoard(game, "Hill Giant", B);
      for (const name of ["Test of Endurance", "Wrath of God", "Arcane Signet"]) game.debugSpawn(name, A, "hand");
      const casts = precombatCasts(game, makeBot(A, registry, weights));
      return {
        passed: casts[0]?.includes("Test of Endurance") === true,
        detail: `cast ${casts.join(", then ") || "nothing"}`,
      };
    },
  },
  {
    name: "Vindicate takes an opponent's Test of Endurance at 60 life, not his Shivan Dragon",
    rule: "An opponent's standing win condition that already holds is the permanent to answer, whatever else is bigger.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B], A);
      game.state.players[B].life = 60;
      lands(game, "Plains", A, 2);
      lands(game, "Swamp", A, 2);
      const test = onBoard(game, "Test of Endurance", B);
      onBoard(game, "Shivan Dragon", B);
      game.debugSpawn("Vindicate", A, "hand");
      const casts = precombatCasts(game, makeBot(A, registry, weights));
      const there = game.state.zones.shared.battlefield.includes(test);
      return {
        passed: !there,
        detail: `cast ${casts.join(", then ") || "nothing"}; Test of Endurance ${there ? "still there" : "gone"}`,
      };
    },
  },
  {
    name: "Swords to Plowshares takes Felidar Sovereign at 45 life now, not once it attacks",
    rule: "An instant's removal waits for a creature to attack, but not for one that wins at its player's next upkeep without attacking.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B, C, D], A);
      game.state.players[B].life = 45;
      lands(game, "Plains", A, 4);
      const sovereign = onBoard(game, "Felidar Sovereign", B);
      onBoard(game, "Gigantosaurus", B);
      game.debugSpawn("Swords to Plowshares", A, "hand");
      const casts = precombatCasts(game, makeBot(A, registry, weights));
      const there = game.state.zones.shared.battlefield.includes(sovereign);
      return { passed: !there, detail: `cast ${casts.join(", then ") || "nothing"}; Felidar Sovereign ${there ? "still there" : "gone"}` };
    },
  },
  {
    name: "Vindicate takes Platinum Angel, all that keeps her player in the game, past nine bigger creatures",
    rule: "What alone stops a player from having lost is the permanent to answer, however many bigger ones stand beside it.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B], A);
      game.state.players[B].life = -5;
      lands(game, "Plains", A, 2);
      lands(game, "Swamp", A, 2);
      onBoard(game, "Platinum Angel", B);
      for (const name of ["Colossal Dreadmaw", "Shivan Dragon", "Enormous Baloth", "Vastwood Gorger", "Terra Stomper"]) onBoard(game, name, B);
      for (const name of ["Craw Wurm", "Ancient Brontodon", "Vulpine Goliath", "Gigantosaurus"]) onBoard(game, name, B);
      game.debugSpawn("Vindicate", A, "hand");
      const casts = precombatCasts(game, makeBot(A, registry, weights));
      const { over, winner } = game.state.result;
      return { passed: over && winner === A, detail: `cast ${casts.join(", then ") || "nothing"}; ${over ? `${winner} won` : "the game goes on"}` };
    },
  },
  asked({
    name: "casts Herald's Horn before King T'Challa with a full hand and three lands",
    rule: "A draw that waits for a player's second card of the turn comes less than once a round: what makes a hand of Heroes cheaper goes first.",
    position(registry) {
      // Reported from a live game (2026-12-19, the kept game ZHTSY, turn 17,
      // the user's deck played by the bot): three lands on its fifth turn,
      // eight cards in hand, four of them Heroes, and it cast King T'Challa
      // ("whenever a player draws their second card each turn, you draw a
      // card") over Herald's Horn, in hand since the opening seven. Animar's
      // Dragon Tempest killed T'Challa a turn later, before he drew a card.
      //
      // The search sets the two boards side by side a turn on. T'Challa was a
      // body (5.5) and `drawEngines` 3, the cap, at 4 a card: 12. The Horn is
      // a permanent, a mana, the four Heroes it discounts and its early mana:
      // 8.5. The 3 was `engineRate` reading a trigger on anyone's draw as once
      // a player a round, whatever it counted to. Over the 544 kept games a
      // player draws a second card on 17% of turns (`nthShare`): T'Challa is
      // 0.7 a round at this table, 8.2 in all, and the Horn goes first. Still
      // not read: a Dragon Tempest across the table kills a 3/2 when the
      // next Dragon lands.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 17;
      for (const land of ["Plains", "Island", "Mountain"]) lands(game, land, A, 1);
      for (const player of [B, C, D]) lands(game, "Forest", player, 4);
      for (const name of ["Nick Fury, Agent of S.H.I.E.L.D.", "Miles Morales", "Jennifer Walters"]) onBoard(game, name, A);
      onBoard(game, "Dragon Tempest", B);
      onBoard(game, "Territorial Hellkite", B);
      const horn = game.debugSpawn("Herald's Horn", A, "hand");
      for (const name of [
        "King T'Challa",
        "Captain America, Wings of Freedom",
        "Daredevil, Man Without Fear",
        "Gwenom, Remorseless",
        "Deadly Dispute",
        "Helm of the Host",
      ]) {
        game.debugSpawn(name, A, "hand");
      }
      holding(game, [B, C, D], 5);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === horn,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "pays the ward on the Disenchant it cast at a Cosmic Cube",
    rule: "A spell already cast at a warded permanent is paid for: declined, the card and its mana are gone for whatever two mana buys.",
    position(registry) {
      // Reported from a live game (2026-12-19, the kept game KVAYQ, turn 38,
      // four bots): the Kangee seat cast Disenchant at a Cosmic Cube (ward
      // {2}) with three lands left, declined the ward and put two of them
      // into a Sky Diamond. Disenchant was countered (rule 702.21a).
      //
      // The cast was the turn plan's, which credits a removal with what its
      // target is worth to the player losing it. The prompt was priced by the
      // turn each answer leaves (`byTheTurnItLeaves`), valued plainly: the
      // Cube's death is one opponent's loss among three, 3.1, and the plan
      // from declining finds a mana rock for the two mana, 3.2. Declined by
      // 0.16, the worst of the three lines: the rock and Disenchant kept, the
      // Cube destroyed, or this. A ward on our own spell is no longer priced
      // that way: the card is spent, so it is the spell against its price.
      //
      // Carol is the strongest opponent here, as another seat was there: the
      // Cube's owner being the table's leader makes its loss worth paying for
      // on either pricing.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 2);
      lands(game, "Island", A, 2);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      const cube = onBoard(game, "Cosmic Cube", B);
      for (const name of ["Craw Wurm", "Craw Wurm", "Craw Wurm", "Sol Ring", "Phyrexian Arena"]) onBoard(game, name, C);
      game.debugSpawn("Sky Diamond", A, "hand");
      const disenchant = game.debugSpawn("Disenchant", A, "hand");
      holding(game, [B, C, D], 3);
      game.dispatch({ type: "cast-spell", player: A, card: disenchant, targets: [{ kind: "object", object: cube }] });
      game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0 || s.result.over);
      const awaiting = game.state.awaiting;
      if (awaiting?.kind !== "choose-modes" || awaiting.player !== A || awaiting.ward === undefined) {
        return { passed: false, detail: "alice was never asked to pay the ward" };
      }
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length > 0,
          detail:
            action.type === "choose-modes"
              ? action.modes.length > 0
                ? "paid the ward"
                : "declined: Disenchant countered"
              : `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts its one-mana commander on its first turn rather than keep the land for a counterspell",
    rule: "On the first turn nothing worth countering has been cast: the land goes to the commander it can pay for.",
    position(registry) {
      // Reported from a live game (2026-12-19, the kept game ZYHGD, four
      // bots, the user's deck: "why did the bot not prioritize using Nick
      // Fury's abilities?"). Its first turn: Gleaming Bastion, and a pass
      // with Nick Fury ({W}) in the command zone and An Offer You Can't
      // Refuse in hand. Nick came down two turns later.
      //
      // The search had Nick at 3.5 (a body 4.5, his being out 1, less 2 for
      // the tax a second cast would owe) against 6 for the counterspell the
      // open land can cast: `answers` is 3 a counterspell, doubled while the
      // opponents hold full hands (`answerHandScale`), on the first turn as
      // on the tenth. It goes by the turn of the game too now
      // (`answerManaScale`): a quarter before the opponents' first land,
      // whole from the fourth round. Here 1.5, and Nick is cast.
      const game = commanderTable(registry, "Nick Fury, Agent of S.H.I.E.L.D.", "Plains", 0);
      game.state.turn.number = 1;
      const bastion = game.debugSpawn("Gleaming Bastion", A, "hand");
      game.dispatch({ type: "play-land", player: A, card: bastion });
      for (const name of [
        "Shivan Reef",
        "Swamp",
        "Captain America's Shield",
        "Karolina Dean, Runaway",
        "Arcane Signet",
        "An Offer You Can't Refuse",
      ]) {
        game.debugSpawn(name, A, "hand");
      }
      holding(game, [B, C, D], 7);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: castName(game, action) === "Nick Fury, Agent of S.H.I.E.L.D.",
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  {
    name: "sends Old Gnawbone at a player with nothing to block a flier",
    rule: "Combat damage that pays (a Treasure for each point) goes where nothing can block it: a reach creature in the way gets put in the way.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-12-19, the kept game 6BMJM, turn 32,
      // four bots: "why didn't the bot attack the player Old Gnawbone could
      // actually hit?"). Old Gnawbone went at the strongest opponent, whose
      // Nyx Weaver (2/3, reach) blocked it: no damage, no Treasures. Another
      // opponent had a single 1/1 on the ground.
      //
      // Two things. The attack search predicts every defender's blocks with
      // v1's rules, which chump only to stay alive, so it expected the 7 to
      // land; the real seat, searching its blocks, counted the Treasures and
      // blocked. And knowing the block would not have changed it: the leader
      // losing a 2/3 scored 6.2 for us, seven Treasures and 7 damage on the
      // open player 3.1 (`resourceTokens` is 0.5 each for four, 0.25 after),
      // the attack being scored as its combat ends.
      //
      // Now the attack picked is set beside one that sends an attacker
      // something there can block at a player with nothing to block it,
      // where that makes mana we hold a card for: both against the
      // defenders' own block search, with the second main phase planned
      // from the mana (`secondMain`: the Dragonstorm's two lands, 13 there).
      //
      // Dave is the table's leader here (a Phyrexian Arena, two rocks) and
      // low enough that his own search puts the spider in the way.
      const game = table(registry, [A, B, C, D], A);
      for (const [player, life] of [
        [A, 30],
        [B, 23],
        [C, 22],
        [D, 20],
      ] as const) {
        game.state.players[player].life = life;
      }
      for (let i = 0; i < 10; i += 1) onBoard(game, "Forest", A, true);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      const gnawbone = onBoard(game, "Old Gnawbone", A);
      for (const name of ["Grizzly Bears", "Grizzly Bears"]) onBoard(game, name, B);
      game.state.objects[onBoard(game, "Goblin Token", C)].isToken = true;
      for (const name of ["Nyx Weaver", "Phyrexian Arena", "Sol Ring", "Mind Stone"]) onBoard(game, name, D);
      game.debugSpawn("Encroaching Dragonstorm", A, "hand");
      holding(game, [B, C, D], 2);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      const attackers = makeBot(A, registry, weights).declareAttackers(viewOf(game, A));
      const at = attackers.find((d) => d.attacker === gnawbone)?.defender;
      return {
        passed: at === B || at === C,
        detail: `Old Gnawbone ${at === undefined ? "stayed home" : `attacked ${String(at)}`}`,
      };
    },
  },
  {
    name: "pays its commander from the lands to keep Karolina Dean's mana for his power-up",
    rule: "Floating mana isn't always the mana to spend first: where the next move needs colours the lands left couldn't make, the cast is paid from the lands.",
    run(weights, registry, makeBot) {
      // Reported from a live game (2026-12-19, the kept game ZYHGD, turn 23,
      // four bots: "why did the bot not prioritize using Nick Fury's
      // abilities?"). With Karolina Dean's {W}{U}{B}{R}{G} floating (each
      // first main phase, not for spells from hand), the seat cast Nick Fury
      // from the command zone for {4}{W}, and the payer spent the five
      // floating mana on him, as it spends floating mana first on anything.
      // His power-up, {U}{B}{R}{G} on the turn he enters, was then left to
      // lands with one source of black and green between them, and came four
      // turns later.
      //
      // Nothing chose a payment with the next move in mind: the turn plan's
      // moves were the payer's own casts. Now a move made with mana floating
      // is also tried paid from what's untapped (`sparePool` on the action),
      // and kept where that opens a move the usual payment doesn't
      // (`planTurn`'s `spared`): the commander from five lands, the power-up
      // from her mana.
      const game = commanderTable(registry, "Nick Fury, Agent of S.H.I.E.L.D.", "Plains", 2, 2);
      lands(game, "Island", A, 2);
      lands(game, "Mountain", A, 1);
      for (const type of ["W", "U", "B", "R", "G"] as const) {
        game.state.players[A].manaPool.push({
          type,
          restriction: { notCastFrom: ["hand"], text: "This mana can't be spent to cast spells from your hand." },
        });
      }
      onBoard(game, "Arcane Signet", A);
      onBoard(game, "Karolina Dean, Runaway", A);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const nick = game.state.zones.shared.battlefield.find(
        (id) => game.state.objects[id]?.cardName === "Nick Fury, Agent of S.H.I.E.L.D.",
      );
      const counters = nick === undefined ? 0 : (game.state.objects[nick]?.counters["+1/+1"] ?? 0);
      const moves = taken.filter((a) => a.type !== "pass-priority").length;
      return {
        passed: counters >= 2,
        detail:
          nick === undefined
            ? "Nick Fury was not cast"
            : counters >= 2
              ? "cast from the lands, and powered up with her mana"
              : `cast and not powered up (${moves} moves)`,
      };
    },
  },
  {
    name: "burns Karolina Dean, whose trigger makes five mana a turn, before the 2/4 beside her",
    rule: "Mana a permanent's trigger adds every turn is mana, as a rock's is: the creature that makes five a turn is the one to kill.",
    run(weights, registry, makeBot) {
      // From the judge (2026-12-19, the kept decks of ZHTSY, seed 2, turn 42):
      // Spit Flame went at Director Nick Fury (2/4, a look for a Hero when
      // his controller attacks) and not at Karolina Dean, Runaway (3/3
      // flier, {W}{U}{B}{R}{G} at each of her controller's first main
      // phases), 41 points worse two rounds on. Mana was read off tap
      // abilities alone (`manaPerTurn`), so hers counted for nothing: -3.94
      // for the 2/4 against -5.77 for her on that board.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Mountain", A, 6);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      const karolina = onBoard(game, "Karolina Dean, Runaway", B);
      onBoard(game, "Director Nick Fury", B);
      const flame = game.debugSpawn("Spit Flame", A, "hand");
      holding(game, [B, C, D], 2);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.find((a) => a.type === "cast-spell" && a.card === flame);
      const at = cast === undefined ? null : firstTarget(cast);
      return {
        passed: at === karolina,
        detail: cast === undefined ? "Spit Flame was held" : `Spit Flame at ${cardOf(game, at)}`,
      };
    },
  },
  {
    name: "holds Bite Down from a Fyndhorn Elves",
    rule: "A bite is removal by our creature's power, and is kept for a creature worth the card as any removal is.",
    run(weights, registry, makeBot) {
      // The removal census (2026-12-19, `docs/plans/removal-policy-review.md`,
      // "what still isn't read"): Bite Down went at a Fyndhorn Elves and
      // Kapow! at a token. A fight is no decisive slot and no damage the
      // floor could tell, so neither was ever held (`removalAims` now reads
      // the hitter's power as the damage).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 5);
      onBoard(game, "Craw Wurm", A);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      onBoard(game, "Fyndhorn Elves", B);
      const bite = game.debugSpawn("Bite Down", A, "hand");
      holding(game, [B, C, D], 3);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === bite);
      return { passed: !cast, detail: cast ? "Bite Down at the Elves" : "held" };
    },
  },
  {
    name: "bites a Consecrated Sphinx with Craw Wurm",
    rule: "The same bite is cast at once at an engine its creature's power kills.",
    run(weights, registry, makeBot) {
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Forest", A, 5);
      onBoard(game, "Craw Wurm", A);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      const sphinx = onBoard(game, "Consecrated Sphinx", B);
      const bite = game.debugSpawn("Bite Down", A, "hand");
      holding(game, [B, C, D], 3);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.find((a) => a.type === "cast-spell" && a.card === bite);
      const at = cast === undefined ? null : (cast.type === "cast-spell" ? cast.targets?.[1] : undefined);
      return {
        passed: at !== null && at !== undefined && at.kind === "object" && at.object === sphinx,
        detail: cast === undefined ? "Bite Down was held" : "Bite Down cast",
      };
    },
  },
  {
    name: "casts its two-drop rather than hold a multicolored-only counter against three one-colour decks",
    rule: "A counterspell is a reserve against the spells it can counter: one that answers nothing these opponents can cast is no reason to pass a turn.",
    run(weights, registry, makeBot) {
      // From a random pod (`bot:second`, 2026-12-11): a Sauron seat passed its
      // third and fourth turns, a creature castable, with Neutralizing Blast
      // ("counter target multicolored spell") in hand. Its opponents'
      // commanders were red, blue and green: no deck of theirs holds a
      // multicolored card. `answers` counted the Blast as a counterspell in
      // full, 4.25 on the kept board against the 3.4 the cast was short by.
      // Now by how much of the table it can answer (`answerReach`, off the
      // commanders' colour identity, which is public).
      const game = Game.create({
        seed: 3,
        registry,
        decks: [
          { player: A, cards: Array<string>(40).fill("Island") },
          { player: B, cards: Array<string>(40).fill("Forest"), commanders: ["Emry, Lurker of the Loch"] },
          { player: C, cards: Array<string>(40).fill("Forest"), commanders: ["Krenko, Mob Boss"] },
          { player: D, cards: Array<string>(40).fill("Forest"), commanders: ["Ezuri, Renegade Leader"] },
        ],
      });
      game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
      game.state.turn.number = 9;
      for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
      for (const land of ["Island", "Island", "Mountain"]) onBoard(game, land, A);
      for (const player of [B, C, D]) lands(game, "Forest", player, 3);
      holding(game, [B, C, D], 5);
      game.debugSpawn("Neutralizing Blast", A, "hand");
      const piker = game.debugSpawn("Goblin Piker", A, "hand");
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const cast = action.type === "cast-spell" && action.card === piker;
      return { passed: cast, detail: cast ? "cast Goblin Piker" : describeAction(action) };
    },
  },
  {
    name: "pays for Sunblast Angel with its lands, not with the Helga the Angel would then destroy",
    rule: "What pays for a spell is a choice: a creature isn't tapped for mana when the spell kills tapped creatures, or when lands pay as well.",
    run(weights, registry, makeBot) {
      // From people's turns in the kept games, played again by the bot
      // (`games:turns`, 2026-12-20; Y9BDV turn 24, E2PWR turn 21, 2Z8A7 turn
      // 27): a Helga, Skittish Seer seat cast Sunblast Angel ("destroy all
      // tapped creatures") with six lands out, the payer tapped Helga for it
      // (her mana pays only for big creature spells, and such mana is spent
      // first), and the Angel destroyed her. No candidate paid any other way.
      // Now a cast whose payment taps a creature of ours is also listed
      // marked `keepUntapped` (`paidAround`), and the search weighs the two.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Plains", A, 6);
      const helga = onBoard(game, "Helga, Skittish Seer", A);
      game.state.objects[helga].counters["+1/+1"] = 5;
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      onBoard(game, "Craw Wurm", B, true);
      onBoard(game, "Craw Wurm", C, true);
      const angel = game.debugSpawn("Sunblast Angel", A, "hand");
      holding(game, [B, C, D], 2);
      const taken = playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const cast = taken.some((a) => a.type === "cast-spell" && a.card === angel);
      const kept = game.state.objects[helga]?.zone === "battlefield";
      return {
        passed: cast && kept,
        detail: !cast ? "Sunblast Angel was not cast" : kept ? "cast from the lands, Helga kept" : "Helga tapped for it and destroyed",
      };
    },
  },
  {
    name: "plays Terramorphic Expanse on a turn with nothing to cast, not the Port Town that enters untapped",
    rule: "A fetch that finds a tapped land is a tapped land: it goes down on the turn it costs nothing.",
    run(weights, registry, makeBot) {
      // From a person's first turn in the kept game E95ZQ (`games:turns`,
      // 2026-12-20): Port Town, Plains and Terramorphic Expanse in hand and
      // nothing castable off one land. The person played and cracked the
      // Expanse; the bot played Port Town, revealing the Plains, and spent
      // its untapped entry on a turn with no spell. `bestLand` put a land
      // that enters tapped first on such a turn, and read the Expanse, which
      // doesn't itself, as level with the rest; v2's land search then took
      // Port Town on a rounding difference.
      const game = table(registry, [A, B, C, D], A);
      game.state.turn.number = 1;
      for (const name of ["Port Town", "Plains"]) game.debugSpawn(name, A, "hand");
      const expanse = game.debugSpawn("Terramorphic Expanse", A, "hand");
      for (const name of ["Craw Wurm", "Serra Angel"]) game.debugSpawn(name, A, "hand");
      const action = makeBot(A, registry, weights).act(viewOf(game, A));
      const played = action.type === "play-land" && action.card === expanse;
      return { passed: played, detail: played ? "played Terramorphic Expanse" : describeAction(action) };
    },
  },
  {
    name: "kills both blockers with its two Murders, then attacks for the kill",
    rule: "Removal held for a better target is still cast where it clears the way to a kill, and two blockers take two of it.",
    run(weights, registry, makeBot) {
      // `bot:probe -- clear-the-way`, failing from the removal holds of
      // 2026-12-19 until 2026-12-20 (the probes aren't in verify): Bob on 12
      // behind two Serra Angels, two Craw Wurms ready and two Murders in
      // hand. An instant's removal at a creature that is no engine waits,
      // unless it clears the way to a kill (`clearsTheWayToKill`), and is
      // then kept only if the player dies; one Murder alone leaves a
      // blocker, so each was dropped, and no turn plan was allowed to begin
      // with or contain one. A plan may now, held to the kill as a whole
      // (`killOrNothing`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 6);
      for (const name of ["Craw Wurm", "Craw Wurm"]) onBoard(game, name, A);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      game.state.players[B].life = 12;
      for (const name of ["Serra Angel", "Serra Angel"]) onBoard(game, name, B);
      for (const name of ["Murder", "Murder"]) game.debugSpawn(name, A, "hand");
      holding(game, [B, C, D], 2);
      playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const dead = game.state.players[B].hasLost;
      return { passed: dead, detail: dead ? "Bob is out" : `Bob is on ${game.state.players[B].life}` };
    },
  },
  {
    name: "keeps its mana creature home when the board has it dead by a point",
    rule: "Dead by a point on the count is not dead: nothing is tapped that lets more through.",
    run(weights, registry, makeBot) {
      // A random-deck hunt (2026-12-20, pod `random:333`-`336`, turn 50): a
      // seat on 9 read itself dead to nine attackers whatever stayed home, so
      // its tap guard stood down, and it paid for an equip and a ramp spell
      // with its two small creatures. The count keeps no reserve here and is
      // a point or two out as often as not; within `NEARLY_DEAD` of our life
      // the guard now holds what is home (`nearlyDeadGuard`).
      //
      // Five 3/3s against three blockers on 5 life: six through. Rampant
      // Growth is castable only with the Elves' mana.
      const game = table(registry, [A, B, C, D], A);
      game.state.players[A].life = 5;
      lands(game, "Forest", A, 1);
      for (const name of ["Grizzly Bears", "Grizzly Bears"]) onBoard(game, name, A);
      const elves = onBoard(game, "Llanowar Elves", A);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      for (let i = 0; i < 5; i += 1) onBoard(game, "Hill Giant", B);
      game.debugSpawn("Rampant Growth", A, "hand");
      holding(game, [B, C, D], 2);
      playOutTurn(game, makeBot(A, registry, weights), A, () => false);
      const tapped = game.state.objects[elves]?.tapped === true;
      return { passed: !tapped, detail: tapped ? "tapped the Elves for Rampant Growth" : "kept the Elves home" };
    },
  },
  // --- eight games of complex decks, read turn by turn (2026-12-22) -----------
  asked({
    name: "answers a removal spell at Hullbreaker Horror with Beast Within",
    rule: "A card kept for its moment is cast when this is it: the cast returns the spell that takes our best creature.",
    position(registry) {
      // Animar's seat, turn 23 (an EDHREC average deck): Feed the Swarm at its
      // Hullbreaker Horror, four lands open, Beast Within in hand. The cast's
      // trigger returns the spell; `waitsForItsMoment` kept the card, 259 points
      // behind where casting it left them 131 behind (`doesMoreNow`).
      const game = table(registry, [A, B, C, D], B);
      const horror = onBoard(game, "Hullbreaker Horror", A);
      lands(game, "Forest", A, 4);
      lands(game, "Swamp", B, 5);
      onBoard(game, "Craw Wurm", B);
      holding(game, [B, C, D], 3);
      const beast = game.debugSpawn("Beast Within", A, "hand");
      const murder = game.debugSpawn("Murder", B, "hand");
      castAndPassTo(game, B, murder, A, [{ kind: "object", object: horror }]);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === beast,
          detail: `with Murder at the Horror, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Beast Within through a removal spell at a Grizzly Bears",
    rule: "What a kept answer does later it does as well later: a spell on the stack is no reason by itself.",
    position(registry) {
      const game = table(registry, [A, B, C, D], B);
      const bears = onBoard(game, "Grizzly Bears", A);
      onBoard(game, "Craw Wurm", A);
      lands(game, "Forest", A, 4);
      lands(game, "Swamp", B, 5);
      onBoard(game, "Hill Giant", B);
      holding(game, [B, C, D], 3);
      game.debugSpawn("Beast Within", A, "hand");
      const murder = game.debugSpawn("Murder", B, "hand");
      castAndPassTo(game, B, murder, A, [{ kind: "object", object: bears }]);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "pass-priority",
          detail: `with Murder at the Bears, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "takes Hullbreaker Horror's bounce with a warded Sauron across",
    rule: "A free effect is aimed at what it can reach: a ward that can't be paid counters it.",
    position(registry) {
      // Thrasios's seat, turn 36: "choose up to one" turned down twice in a
      // turn, its look-ahead aimed at Sauron, the Dark Lord, whose ward (a
      // legendary artifact or creature) countered it (`ward-price.ts`).
      const game = table(registry, [A, B, C, D], A);
      onBoard(game, "Hullbreaker Horror", A);
      lands(game, "Island", A, 3);
      onBoard(game, "Sauron, the Dark Lord", C);
      onBoard(game, "Craw Wurm", B);
      lands(game, "Forest", B, 6);
      const spell = game.debugSpawn("Divination", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: spell, targets: [] });
      if (game.state.awaiting?.kind !== "choose-modes") return { passed: false, detail: "the trigger never asked for a mode" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "choose-modes" && action.modes.length === 1,
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps Cyclonic Rift from a Land Tax over its own trigger",
    rule: "A spell that can return a whole table's board isn't spent on a one-drop, whatever is on the stack.",
    position(registry) {
      // Y'shtola's seat, turn 6: Land Tax returned to hand with its upkeep
      // trigger on the stack, which resolved all the same (`bouncesTooLittle`).
      const game = Game.create({ seed: 3, registry, decks: [A, B, C, D].map(forestDeck) });
      game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === A && s.turn.step === "end");
      for (const player of [A, B, C, D]) game.state.zones.perPlayer[player].hand = [];
      lands(game, "Island", A, 3);
      onBoard(game, "Land Tax", B);
      lands(game, "Plains", B, 1);
      holding(game, [B, C, D], 3);
      const rift = game.debugSpawn("Cyclonic Rift", A, "hand");
      game.advanceUntil((s) => s.turn.step === "upkeep" && s.turnOrder[s.turn.activePlayerIndex] === B && s.priority.holder === A);
      if (game.state.zones.shared.stack.length === 0) return { passed: false, detail: "Land Tax never triggered" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === rift),
          detail: `with Land Tax's trigger on the stack, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "keeps a flash creature for the end of the turn before ours",
    rule: "A creature with flash costs nothing at the last end step before our turn, and attacks as soon; in our main phase it taps us out.",
    position(registry) {
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 8);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      holding(game, [B, C, D], 3);
      const horror = game.debugSpawn("Hullbreaker Horror", A, "hand");
      game.debugSpawn("Counterspell", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === horror),
          detail: `in its main phase chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts it there",
    rule: "The mana is gone at our untap step: what waited for this window is cast in it.",
    position(registry) {
      const game = table(registry, [A, B, C, D], D);
      lands(game, "Island", A, 8);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      holding(game, [B, C, D], 3);
      const horror = game.debugSpawn("Hullbreaker Horror", A, "hand");
      game.advanceUntil((s) => s.turn.step === "end" && s.turnOrder[s.turn.activePlayerIndex] === D && s.priority.holder === A);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === horror,
          detail: `at the end of dave's turn chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...(
    [
      // name, what is out, the lands in hand, the land to play
      ["plays a tapped Triome first with only a blue counterspell to hold", [], ["Forest", "Zagoth Triome"], "An Offer You Can't Refuse", "Zagoth Triome"],
      ["plays the Island that makes Counterspell's {U}{U}", ["Island"], ["Temple of Mystery", "Island"], "Counterspell", "Island"],
      ["plays the tapped Temple when neither land makes {U}{U}", ["Forest"], ["Temple of Mystery", "Forest"], "Counterspell", "Temple of Mystery"],
    ] as const
  ).map(([name, out, inHand, counter, right]) =>
    asked({
      name,
      rule: "Mana is held up for a spell only in its colours; with nothing to hold it for, a land that enters tapped costs nothing now.",
      position(registry) {
        // `answers` counted a counterspell as held by any open lands, enough
        // of them: Atraxa's seat led with a Forest for An Offer You Can't
        // Refuse and played its two tapped lands on the turns after.
        const game = table(registry, [A, B, C, D], A);
        for (const land of out) onBoard(game, land, A);
        for (const player of [B, C, D]) lands(game, "Forest", player, 3);
        holding(game, [B, C, D], 5);
        const cards = [...inHand, counter].map((card) => game.debugSpawn(card, A, "hand"));
        return {
          game,
          player: A,
          judge: (action) => {
            const played = action.type === "play-land" ? game.state.objects[action.card]?.cardName : undefined;
            void cards;
            return { passed: played === right, detail: `chose ${played ?? describeAction(action)}` };
          },
        };
      },
    }),
  ),
  asked({
    name: "keeps Sol Ring on top of its library on four lands",
    rule: "Two mana a turn from now on is more than the average card: a scry leaves it.",
    position(registry) {
      // Ghyrson Starn's seat, turn 14: Opt's scry put it on the bottom. A rock
      // was an average card in hand, and a tie or worse with the card under it.
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 4);
      const zones = game.state.zones.perPlayer[A];
      zones.library = zones.library.map((id) => (zones.library.indexOf(id) % 3 === 0 ? id : game.debugSpawn("Hill Giant", A, "library")));
      const ring = game.debugSpawn("Sol Ring", A, "library");
      zones.library = [ring, ...zones.library.filter((id) => id !== ring)];
      const opt = game.debugSpawn("Opt", A, "hand");
      game.dispatch({ type: "cast-spell", player: A, card: opt, targets: [] });
      game.advanceUntil((s) => s.awaiting?.kind === "scry" || s.result.over);
      if (game.state.awaiting?.kind !== "scry") return { passed: false, detail: "Opt never asked for its scry" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "scry" && action.away.length === 0,
          detail: `with Sol Ring on top, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Sol Ring ahead of two four-drops, out of a full hand",
    rule: "A rock that pays for itself this turn goes first: behind them its mana is never spent.",
    position(registry) {
      // Kenrith's seat, turn 25 (an EDHREC average deck): eight mana into
      // Master of Ceremonies and Queen Marchesa, Sol Ring discarded at cleanup.
      // Eleven first moves had used up the planner's simulations (`rocksFirst`).
      const game = table(registry, [A, B, C, D], A);
      for (const land of ["Plains", "City of Brass", "Savannah", "Scrubland", "Tundra", "Bayou", "Swamp", "Plateau"]) onBoard(game, land, A);
      onBoard(game, "Craw Wurm", B);
      onBoard(game, "Serra Angel", C);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      holding(game, [B, C, D], 3);
      const hand = [
        "Queen Marchesa",
        "Swiftfoot Boots",
        "Training Grounds",
        "Esper Sentinel",
        "Humble Defector",
        "Master of Ceremonies",
        "Selvala, Explorer Returned",
        "Lotho, Corrupt Shirriff",
        "Lightning Greaves",
        "Bloodstained Mire",
      ];
      for (const card of hand) game.debugSpawn(card, A, "hand");
      const ring = game.debugSpawn("Sol Ring", A, "hand");
      appendJournal(game.state, { kind: "land-played", player: A });
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === ring,
          detail: `with eight mana and eleven cards, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts Consecrated Sphinx with Sheoldred, the Apocalypse across",
    rule: "What a card may do is a choice: its draws stop when they cost more than they bring.",
    position(registry) {
      // The Grand Arbiter's seat, turns 26 and 30: v1 took "you may draw two
      // cards" under Sheoldred until it was dead, in every look ahead, so the
      // Sphinx scored as losing the game (`draw-toll.ts`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Island", A, 6);
      onBoard(game, "Sheoldred, the Apocalypse", B);
      onBoard(game, "Hill Giant", C);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      holding(game, [B, C, D], 3);
      const sphinx = game.debugSpawn("Consecrated Sphinx", A, "hand");
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === sphinx,
          detail: `with six Islands, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "waits with Beast Within for what a later opponent has",
    rule: "Removal that leaves its target's controller a token is cast in that player's turn: the best of them before our own, not the first with anything to hit.",
    position(registry) {
      // Xyris's seat, turn 27: a copy of its commander destroyed in the first
      // opponent's upkeep, two turns before a 7/7 flier and Sheoldred
      // (`compensatesLater`).
      const game = table(registry, [A, B, C, D], B);
      lands(game, "Forest", A, 3);
      onBoard(game, "Rhystic Study", B);
      onBoard(game, "Griselbrand", D);
      for (const player of [B, C, D]) lands(game, "Swamp", player, 6);
      holding(game, [B, C, D], 3);
      const beast = game.debugSpawn("Beast Within", A, "hand");
      game.dispatch({ type: "pass-priority", player: B });
      game.advanceUntil((s) => s.priority.holder === A || s.result.over);
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: !(action.type === "cast-spell" && action.card === beast),
          detail: `in bob's turn, with Griselbrand on dave's side, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  asked({
    name: "casts a removal spell while Fire Lord Azula attacks",
    rule: "A spell kept for its moment has it when it does twice as much: she copies what is cast during her attack.",
    position(registry) {
      // Her seat, turn 19: Chaos Warp held through the whole attack, 38 points
      // ahead of holding it (`castPayoffNow`).
      const game = table(registry, [A, B, C, D], A);
      const azula = onBoard(game, "Fire Lord Azula", A);
      lands(game, "Swamp", A, 3);
      onBoard(game, "Shivan Dragon", C);
      onBoard(game, "Serra Angel", D);
      for (const player of [B, C, D]) lands(game, "Forest", player, 6);
      holding(game, [B, C, D], 3);
      const murder = game.debugSpawn("Murder", A, "hand");
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "end" || s.result.over);
      if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "no attack to declare" };
      game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: azula, defender: B }] });
      game.advanceUntil((s) => (s.zones.shared.stack.length === 0 && s.priority.holder === A && s.awaiting === null) || s.result.over);
      if (game.state.turn.step !== "declare-attackers") return { passed: false, detail: `no window with her attacking (${game.state.turn.step})` };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "cast-spell" && action.card === murder,
          detail: `with Azula attacking, chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...([false, true] as const).map((there) =>
    asked({
      name: there ? "overloads Cyclonic Rift at the end of the turn before its own" : "keeps an overloaded Cyclonic Rift out of its own main phase",
      rule: "What is sent back to hand is cast again: right before our turn, nothing is, and the hands it fills are discarded from.",
      position(registry) {
        // Oloro's seat, turn 21, cast it in its main phase, and Sakashima's,
        // turn 40, in its one opponent's upkeep, who then had every land to
        // rebuild with (`bounceWaits`).
        const game = table(registry, [A, B, C, D], there ? D : A);
        lands(game, "Island", A, 7);
        onBoard(game, "Serra Angel", A);
        // Too little power across to keep it for as an answer to an attack.
        for (const player of [B, C, D]) {
          for (const card of ["Hill Giant", "Rhystic Study", "Phyrexian Arena", "Sol Ring", "Arcane Signet"]) onBoard(game, card, player);
          lands(game, "Forest", player, 6);
        }
        holding(game, [B, C, D], 3);
        const rift = game.debugSpawn("Cyclonic Rift", A, "hand");
        if (there) game.advanceUntil((s) => s.turn.step === "end" && s.turnOrder[s.turn.activePlayerIndex] === D && s.priority.holder === A);
        return {
          game,
          player: A,
          judge: (action) => {
            const cast = action.type === "cast-spell" && action.card === rift;
            return {
              passed: there ? cast && action.overload === true : !cast,
              detail: `${there ? "at the end of dave's turn" : "in its main phase"} chose ${describeAction(action)}`,
            };
          },
        };
      },
    }),
  ),
  ...(["attack", "upkeep", "later", "kill"] as const).map((when) =>
    asked({
      name: {
        attack: "overloads Cyclonic Rift before Angel of Destiny's attack puts it out",
        upkeep: "overloads Cyclonic Rift in its own turn where Felidar Sovereign wins in the next",
        later: "keeps Cyclonic Rift for the end of the turn before its own where Felidar Sovereign wins only after it",
        kill: "overloads Cyclonic Rift before the attack it lets win the game",
      }[when],
      rule: "A play kept for a better moment is made now where there is no later: it wins, or without it we have lost (`nowOrNever`).",
      position(registry) {
        // Carol's seat, turn 42, on 98 life with the Rift in hand: Angel of
        // Destiny attacked for 2 and she was out as the turn ended (full bots
        // with the strongest cards, 2026-12-30).
        const game = table(registry, when === "upkeep" || when === "later" ? [A, B, C, D] : [A, B], { attack: B, upkeep: A, later: D, kill: A }[when]);
        lands(game, "Island", A, 7);
        lands(game, "Plains", B, 7);
        for (const card of ["Hill Giant", "Rhystic Study", "Phyrexian Arena", "Sol Ring", "Arcane Signet"]) onBoard(game, card, B);
        const rift = game.debugSpawn("Cyclonic Rift", A, "hand");
        const asks = (): ScenarioPosition => ({
          game,
          player: A,
          judge: (action) => {
            const cast = action.type === "cast-spell" && action.card === rift;
            return {
              passed: when === "later" ? !cast : cast && (when !== "kill" || action.overload === true),
              detail: `chose ${describeAction(action)}`,
            };
          },
        });
        if (when === "upkeep" || when === "later") {
          onBoard(game, "Felidar Sovereign", B);
          game.state.players[B].life = 48;
          if (when === "later") {
            game.advanceUntil((s) => (s.priority.holder === A && s.turn.step === "begin-combat") || s.turn.step === "end" || s.result.over);
            if (game.state.turn.step !== "begin-combat") return { passed: false, detail: `no window in dave's turn (${game.state.turn.step})` };
          }
          return asks();
        }
        if (when === "kill") {
          // 15 of the 21 from one commander, and three to block its next 6.
          const wurm = onBoard(game, "Craw Wurm", A);
          game.state.objects[wurm].isCommander = true;
          game.state.players[B].commanderDamageTaken[wurm] = 15;
          for (let i = 0; i < 2; i += 1) onBoard(game, "Hill Giant", B);
          return asks();
        }
        const angel = onBoard(game, "Angel of Destiny", B);
        game.state.players[A].life = 98;
        game.state.players[B].life = 56;
        game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "end" || s.result.over);
        if (game.state.awaiting?.kind !== "attackers") return { passed: false, detail: "no attack to declare" };
        game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: angel, defender: A }] });
        game.advanceUntil((s) => (s.priority.holder === A && s.zones.shared.stack.length === 0 && s.awaiting === null) || s.result.over);
        if (game.state.turn.step !== "declare-attackers") return { passed: false, detail: `no window with the Angel attacking (${game.state.turn.step})` };
        return asks();
      },
    }),
  ),
  ...(
    [
      // name, the other cards in hand, the card to cast
      ["casts the clone without flash ahead of the one with it", ["Vizier of Many Faces"], "Vizier of Many Faces"],
      [
        "casts a flash creature rather than discard for holding it",
        ["Craw Wurm", "Shivan Dragon", "Colossal Dreadmaw", "Vorstclaw", "Terra Stomper", "Serra Angel", "Gigantosaurus"],
        "Stunt Double",
      ],
    ] as const
  ).map(([name, others, right]) =>
    asked({
      name,
      rule: "A creature with flash waits for the last window before our turn only while that costs nothing: not another card as good for the same mana, nor a discard.",
      position(registry) {
        // Sakashima's seat, turn 15: Stunt Double held on four lands, and Vizier
        // of Many Faces, the same clone, discarded at cleanup.
        const game = table(registry, [A, B, C, D], A);
        lands(game, "Island", A, 4);
        onBoard(game, "Serra Angel", B);
        for (const player of [B, C, D]) lands(game, "Forest", player, 4);
        holding(game, [B, C, D], 4);
        for (const card of ["Stunt Double", ...others]) game.debugSpawn(card, A, "hand");
        return {
          game,
          player: A,
          judge: (action) => {
            const cast = action.type === "cast-spell" ? game.state.objects[action.card]?.cardName : undefined;
            return { passed: cast === right, detail: `chose ${cast ?? describeAction(action)}` };
          },
        };
      },
    }),
  ),
  asked({
    name: "plays its tapped land on the first turn, An Offer You Can't Refuse in hand",
    rule: "On the first turn there is nothing worth a counterspell: the land that enters tapped costs a mana on any later one.",
    position(registry) {
      // Alela's seat, turn 2: an Island over Path of Ancestry, two points the
      // better for the Offer held up (`answerManaScale`, `TAPPED_LATER`).
      const game = Game.create({ seed: 3, registry, decks: [A, B, C, D].map(forestDeck) });
      game.advanceUntil((s) => s.turn.step === "precombat-main" && s.turnOrder[s.turn.activePlayerIndex] === A);
      game.state.zones.perPlayer[A].hand = [];
      for (const card of ["Zagoth Triome", "Island", "Swamp", "An Offer You Can't Refuse", "Craw Wurm", "Serra Angel"]) game.debugSpawn(card, A, "hand");
      return {
        game,
        player: A,
        judge: (action) => {
          const played = action.type === "play-land" ? game.state.objects[action.card]?.cardName : undefined;
          return { passed: played === "Zagoth Triome", detail: `chose ${played ?? describeAction(action)}` };
        },
      };
    },
  }),
  asked({
    name: "keeps Demonic Tutor at its cleanup",
    rule: "A tutor in hand is the best card in the library: it isn't the one to discard.",
    position(registry) {
      // Chatterfang's seat, turn 28: the Tutor went with two lands and a
      // Cultivate, a hair under Deadly Dispute (`tutorQuality`).
      const game = table(registry, [A, B, C, D], A);
      lands(game, "Swamp", A, 5);
      lands(game, "Forest", A, 5);
      onBoard(game, "Hill Giant", B);
      const zones = game.state.zones.perPlayer[A];
      zones.library = [...zones.library, game.debugSpawn("Craterhoof Behemoth", A, "library")];
      const cards = ["Deadly Dispute", "Heroic Intervention", "Blood Artist", "Zulaport Cutthroat", "Beast Within", "Parallel Lives", "Academy Manufactor"];
      for (const card of cards) game.debugSpawn(card, A, "hand");
      const tutor = game.debugSpawn("Demonic Tutor", A, "hand");
      game.advanceUntil((s) => s.awaiting?.kind === "discard" || s.result.over || s.turnOrder[s.turn.activePlayerIndex] !== A);
      if (game.state.awaiting?.kind !== "discard") return { passed: false, detail: "never asked to discard" };
      return {
        game,
        player: A,
        judge: (action) => ({
          passed: action.type === "discard" && !action.cards.includes(tutor),
          detail: `chose ${describeAction(action)}`,
        }),
      };
    },
  }),
  ...([false, true] as const).map((laid) =>
    asked({
      name: laid ? "casts its commander rather than hold two counterspells" : "pays for its shock land with a second land drop to come",
      rule: laid
        ? "Two spells worth a counterspell seldom come in one round: the second one held up is worth less than the first, and less than a card a land."
        : "The turn an answer leaves has the land drops still to come in it: the sixth mana is the commander's.",
      position(registry) {
        // Aesi's seat, turn 13: Dryad of the Ilysian Grove out, Breeding Pool
        // and then Reliquary Tower to play, Aesi in the command zone. It kept
        // its 2 life, and then the turn, on Counterspell and Arcane Denial.
        const game = table(registry, [A, B, C, D], A);
        game.state.players[A].commanderIdentity = ["G", "U"];
        const aesi = game.debugSpawn("Aesi, Tyrant of Gyre Strait", A, "command");
        game.state.objects[aesi].isCommander = true;
        onBoard(game, "Dryad of the Ilysian Grove", A);
        // Once laid it is a plain dual here: put there by hand, Breeding Pool asks.
        for (const land of ["Yavimaya Coast", "Island", "Forest", "Forest", ...(laid ? ["Tropical Island", "Reliquary Tower"] : [])]) onBoard(game, land, A);
        onBoard(game, "Hill Giant", B);
        onBoard(game, "Serra Angel", C);
        for (const player of [B, C, D]) lands(game, "Swamp", player, 4);
        holding(game, [B, C, D], 5);
        for (const card of ["Arcane Denial", "Counterspell", "Urban Evolution"]) game.debugSpawn(card, A, "hand");
        if (!laid) {
          game.debugSpawn("Reliquary Tower", A, "hand");
          const pool = game.debugSpawn("Breeding Pool", A, "hand");
          game.dispatch({ type: "play-land", player: A, card: pool });
          if (game.state.awaiting?.kind !== "pay-life-for-untapped") return { passed: false, detail: "Breeding Pool never asked" };
        } else {
          for (let i = 0; i < 2; i += 1) appendJournal(game.state, { kind: "land-played", player: A });
        }
        return {
          game,
          player: A,
          judge: (action) => ({
            passed: laid ? action.type === "cast-spell" && action.card === aesi : action.type === "pay-life-for-untapped" && action.pay,
            detail: `chose ${describeAction(action)}`,
          }),
        };
      },
    }),
  ),
];

/** The gate: every vector that ships passes all of these. */
export const BOT_SCENARIOS: readonly BotScenario[] = SCENARIOS.filter(
  (scenario) => (scenario.kind ?? "gate") === "gate",
);

/** Right answers the shipped weights may still get wrong — see "Two kinds". */
export const TRAINING_SCENARIOS: readonly BotScenario[] = SCENARIOS.filter(
  (scenario) => scenario.kind === "training",
);

export interface ScenarioReport {
  readonly name: string;
  readonly rule: string;
  readonly kind: "gate" | "training";
  readonly passed: boolean;
  readonly detail: string;
}

/** Every scenario against one weight vector — the gate unless told otherwise.
 * A vector that fails a gate scenario doesn't ship, whatever it benched. */
export function runScenarios(
  weights: EvalWeights = DEFAULT_WEIGHTS,
  registry: CardRegistry = createDefaultRegistry(),
  makeBot: BotFactory = evalBotFactory,
  scenarios: readonly BotScenario[] = BOT_SCENARIOS,
): ScenarioReport[] {
  return scenarios.map((scenario) => {
    const kind = scenario.kind ?? "gate";
    try {
      const { passed, detail } = scenario.run(weights, registry, makeBot);
      return { name: scenario.name, rule: scenario.rule, kind, passed, detail };
    } catch (error) {
      return {
        name: scenario.name,
        rule: scenario.rule,
        kind,
        passed: false,
        detail: `threw: ${String((error as Error)?.message ?? error)}`,
      };
    }
  });
}
