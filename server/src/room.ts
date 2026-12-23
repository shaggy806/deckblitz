/**
 * One in-progress game and the seats connected to it. Transport-agnostic —
 * a `Connection` is just "something we can push a `ServerMessage` to" — so
 * this is unit-testable without a real WebSocket.
 *
 * ## Frames, and why a bot doesn't get to play its whole turn at once
 *
 * Everything a room shows its clients travels as a **frame**: one numbered
 * `state` push carrying the board as it stands plus, implicitly, the events
 * that got it there since the previous frame. A client plays those events
 * out as animations, puts the resulting board on screen, and replies `ack`.
 *
 * That numbering exists because a bot used to take its entire turn inside a
 * single `settle()` call: land, spell, attack and pass all landed on the
 * client as one push, so the only picture of the board anybody ever saw was
 * the one *after* all of it, with the animations for how it got there
 * playing over a board that had already moved on. A land shown flying onto
 * the battlefield was already tapped for the spell that came after it.
 *
 * So `settle()` now stops at every bot decision instead of running through
 * it: it publishes a frame, waits for the acking seats to finish showing it
 * (`FRAME_ACK_TIMEOUT_MS` caps the wait, and a seat that has never acked
 * never gates anything, so no client can deadlock a room), and only then
 * lets the bot move. One bot action per frame, in lockstep with whatever is
 * on screen.
 *
 * `pacing: "immediate"` opts out of all of it — no bot delay, no gate, one
 * push at the end — which is what tests and scripts drive rooms with.
 */

import {
  EvalBotController,
  Game,
  LIVE_BOT_BUDGET_MS,
  actionPlayer,
  activePlayerOf,
  isSettled,
  paymentPreview,
  takeBackState,
  triggerOrderSetting,
  whyCannotTakeBack,
} from "engine/local";
import { answeringPlayer, askedPlayer, autoAnswerFor, decidingPlayer, forcedZoneChoice, playersControlledBy, stackCopyKey, standInFor, wouldAffectPlayer } from "engine/local";
import type { CaptureFactory, CaptureLog } from "./capture.js";
import { cardRegistry } from "./card-registry.js";
import { comboTable } from "./combo-table.js";
import { UNNAMED_DECK } from "./decks.js";
import { GameRecorder, concession as concede } from "./game-record.js";
import type { DealtConfig, GameRecordPart, GameRecordSink, RecordSoFar } from "./game-record.js";
import type {
  Action,
  AwaitingDecision,
  ControllerView,
  LegalAction,
  DecisionAudit,
  EvalBotOptions,
  GameConfig,
  GameState,
  ObjectId,
  PlayerController,
  PaymentPreview,
  PermanentPreferenceSetting,
  PlayerId,
  Step,
  TriggerOrderSetting,
} from "engine/local";
import { HostRole } from "./host.js";
import type {
  BotSpeed,
  BuilderInfo,
  PassSettings,
  RoomInput,
  SeatStatus,
  ServerMessage,
  TutorialInfo,
  WireDeck,
} from "protocol";

export interface Connection {
  readonly send: (message: ServerMessage) => void;
}

/**
 * How far a seat's auto-pass should carry: through the rest of the current
 * turn only ("Pass turn"), or all the way through an opponent's turn too,
 * stopping only once it's this seat's own turn again ("Auto-pass").
 * `afterTurn` is the turn number in effect when requested, so "my turn"
 * means a *later* turn than that — not an already-current one. `restarts`
 * is the game's restart count then (rule 727): a restart begins a new game at
 * turn 1, and ends every auto-pass armed in the old one.
 */
type AutoPassUntil =
  | { readonly kind: "rest-of-turn"; readonly turn: number; readonly restarts: number }
  | { readonly kind: "next-own-turn"; readonly afterTurn: number; readonly restarts: number };

interface Seat {
  readonly player: PlayerId;
  clientToken: string | null;
  connection: Connection | null;
  autoPassUntil: AutoPassUntil | null;
  /**
   * The event-log length at the moment {@link autoPassUntil} was armed — the
   * same trick {@link resolveAllFrom} uses, and for the same reason: "has
   * anything happened that I'd want to respond to?" is a scan of what has
   * been emitted since. `null` exactly when `autoPassUntil` is.
   */
  autoPassFrom: number | null;
  /**
   * Set while an armed auto-pass is paused because something real
   * interrupted it (see {@link interruptSince}): the event-log length at that
   * moment. While set, this seat's windows are its own again, so it can
   * respond. The auto-pass itself stays armed, and it resumes by itself at the
   * seat's first window *after* the pause where the stack is empty. That is
   * when whatever interrupted it has finished (the spell resolved, the
   * attack had its window). `null` whenever auto-pass is running or off.
   */
  autoPassPausedAt: number | null;
  /** The player's standing passing preferences (`PassSettings`), as their
   * device last sent them. */
  pass: PassSettings;
  /**
   * The `turn:step` whose stop this seat has already been held at, so a stop
   * holds only the first window of its step: once the player passes there,
   * the rest of the step passes as it would have. Also set to the step a
   * Pass turn or Auto-pass is armed in, so a stop on the step you're already
   * in doesn't hold the pass you just asked for.
   */
  stoppedAt: string | null;
  /**
   * The moment (`momentKey`: the step and the game's event count) this seat
   * was last held at for a combat it could change (`holdsForCombat`). Held
   * once for each: asked again at the same moment, the window passes as it
   * would have, and a Pass turn or Auto-pass armed there sets it too. After
   * anything has happened in the step it is another moment, held again.
   */
  combatHeldAt: string | null;
  /**
   * A one-shot "resolve all": pass this seat's priority until the stack has
   * drained. Unlike {@link autoPassUntil} it remembers nothing past the
   * stack it was armed for, and unlike `PassSettings.skipManaOnly` it isn't a
   * preference — it is a single request that disarms itself.
   *
   * Holds the event-log length at the moment it was armed, which is the
   * whole stopping rule: everything that counts as "something real happened"
   * is an event, so the check is a scan of what has been emitted since.
   */
  resolveAllFrom: number | null;
  /**
   * The seat's resolve-all was ended by a question of its own that is still
   * waiting: `from` is what {@link resolveAllFrom} held, `at` the event-log
   * length as the question was found (nothing is emitted while a decision is
   * pending, so a different length means that question has been answered).
   * An answer "to all" — the same for the identical triggers under this one
   * — brings the resolve-all back (`Room.resolveAllResumedBy`).
   */
  resolveAllAsked: { readonly from: number; readonly at: number } | null;
  /** The claimer's chosen name, or `null` to fall back to the seat's own
   * label ("Alice", "Bob", ...). */
  displayName: string | null;
  /** The highest frame this seat has reported finished showing. */
  ackedSeq: number;
  /** Whether this seat has *ever* acked. Only seats that have shown they
   * speak the ack half of the protocol are waited on, so a headless client,
   * an old build, or a test's fake connection can't wedge a room. */
  acksFrames: boolean;
}

/** How long the frame gate will wait on a seat that has acked before but has
 * gone quiet. Past this the game moves on without it rather than stalling for
 * everyone else. It has to stay above the longest frame a client will play —
 * the client caps one at 11 s whatever its viewer's animation speed
 * (`FRAME_CEILING_MS` in `client/src/game/animationSchedule.ts`) — or a
 * viewer who slowed their animations down gets a bot moving underneath them.
 * A backgrounded tab doesn't lean on this: it stops animating and acks each
 * frame straight away. */
const FRAME_ACK_TIMEOUT_MS = 12_000;
/** A floor on the gap between one bot action and the next, so a string of
 * moves with nothing animatable in them (passing priority round a table,
 * say) still reads as separate moves rather than one blur. */
const BOT_MIN_THINK_MS = 350;
/**
 * How long a bot may spend deciding one move.
 *
 * The v2 bot searches by simulating candidate moves, and a simulation's cost
 * grows with the board — on a wide four-player board a single rollout is
 * ~400ms, and worst-case decisions were measured at 2s (two players) and 14s
 * (four) before this existed. Its own `maxSimulations` ceiling counts
 * simulations, which bounds *work* and not *time*.
 *
 * A second (the user, 2026-10-18), up from 300 ms, a shade under
 * `BOT_MIN_THINK_MS` until then: room for the turn planning a seated bot
 * does (`plan: "turn"`, `bot/turn-plan.ts`) on boards where the one-move
 * search already took most of 300 ms. Most decisions still finish inside
 * the room's animation pause, which runs alongside the search; a wide board
 * can now take up to a second, holding up the other rooms on its thread as
 * long (`docs/plans/room-shards.md`). The search returns its best candidate
 * so far when the budget runs out, having scored passing and v1's own choice
 * first, and a plan past the deadline gives way to the one-move answer. A
 * rollout still running at the deadline is stopped there; a search stopped
 * before any candidate was scored plays v1's cast unscored, or passes; and
 * once one rollout hasn't fit, the rest of that turn is answered without one
 * (the bot audit's S1 and S2, 2026-11-10 — until then such a search passed,
 * whatever v1 wanted, a second or more late).
 */
const BOT_DECISION_BUDGET_MS = LIVE_BOT_BUDGET_MS;

/**
 * This thread's bot decisions since it started: the slowest, and how many
 * ran past the budget and past twice it. Beside the histogram below, which
 * `LoadMonitor` empties every ten seconds and reads a p99 from — over every
 * `act`, the trivial passes included, so one 3 s decision among a hundred
 * passes never showed (the bot audit's S8).
 */
export interface BotDecisionTotals {
  readonly maxMs: number;
  readonly overBudget: number;
  readonly overTwiceBudget: number;
  /** The budget they were measured against (`BOT_DECISION_BUDGET_MS`). */
  readonly budgetMs: number;
}

const decisionTotals = { maxMs: 0, overBudget: 0, overTwiceBudget: 0 };

export const botDecisionTotals = (): BotDecisionTotals => ({ ...decisionTotals, budgetMs: BOT_DECISION_BUDGET_MS });
/** Where each bot decision's time goes, in microseconds. */
export interface DecisionRecorder {
  record(micros: number): void;
}

/**
 * This thread's bot-decision recorder: what `/status` reads its decision p99
 * from (`LoadMonitor`), which shows how far the budget above overruns under
 * load. Node's `perf_hooks` histogram, plugged in by a Node host
 * (`bot-decisions.ts`); none in a browser, where nothing reads it. The room
 * code imports nothing Node-only, so it runs in a browser too
 * (`docs/plans/local-rooms.md`).
 */
let decisionRecorder: DecisionRecorder | null = null;

/** Record this thread's bot decisions to `recorder` (`null`: stop). */
export function recordBotDecisionsTo(recorder: DecisionRecorder | null): void {
  decisionRecorder = recorder;
}

/**
 * Where this thread's rooms hand each game's record when it ends
 * (`game-record.ts`), or `null`: none is kept. Set by the host, like the
 * decision recorder above: the browser's room worker posts a record to the
 * room server, and a server's own rooms write theirs to its store.
 */
let gameRecords: GameRecordSink | null = null;

/** Hand this thread's finished game records to `sink` (`null`: keep none). */
export function recordGamesTo(sink: GameRecordSink | null): void {
  gameRecords = sink;
}
/**
 * The host's bot speed, as a pause *after* every client has finished showing
 * a bot's move and before the next one. On top of the animation wait rather
 * than instead of it: a card play already holds the table for its whole
 * animation, but attacks, blocks and a land drop in a row went by faster than
 * a person could follow. `"fast"` is how rooms played before there was a
 * setting.
 */
const BOT_LINGER_MS: Readonly<Record<BotSpeed, number>> = {
  fast: 0,
  normal: 700,
  slow: 1_600,
};

const SETTLE_BUDGET = 10_000;

/** How many spells and abilities one auto-pass scan may play out on a copy
 * to see whether they'd affect the seat (`Room.affects`), each ~70 ms on a
 * crowded four-player board; past it, the scan pauses instead. */
const AFFECTS_PER_SCAN = 6;

/**
 * How long one `settle()` may run in `"realtime"` pacing before it gives the
 * event loop back and carries on from a timer (see `settleNow`).
 *
 * Every room shares the process's one thread, and a settle doesn't stop for
 * a bot's priority pass — no frame, no gate — so between one real move and
 * the next it can walk every bot through every empty step: 25-45 decisions
 * measured, some of them searched, then the next real move searched to its
 * budget. ~400 ms on a developer's PC, 1.2-1.7 s on the live box, during
 * which no other room moved and no message was read (2026-10-13 load test,
 * `docs/plans/scaling-rooms.md`). Handing back after 50 ms bounds a stall to
 * about one decision; it changes no frame and no decision.
 */
const SETTLE_SLICE_MS = 50;

/** A seat's passing preferences until its device sends its own. */
const NO_PASS_SETTINGS: PassSettings = {
  passToMain: false,
  passThroughCombat: false,
  skipManaOnly: false,
  skipAbilityOnly: false,
  stops: { mine: [], theirs: [] },
};

/** The steps a stop can be put on: every one a player gets priority in
 * (not untap, nor cleanup, which gives none unless something triggers). */
const STOPPABLE_STEPS: ReadonlySet<Step> = new Set<Step>([
  "upkeep",
  "draw",
  "precombat-main",
  "begin-combat",
  "declare-attackers",
  "declare-blockers",
  "combat-damage",
  "end-combat",
  "postcombat-main",
  "end",
]);

/** The steps of a combat phase (rule 506.1), for "pass through combat". */
const COMBAT_STEPS: ReadonlySet<Step> = new Set<Step>([
  "begin-combat",
  "declare-attackers",
  "declare-blockers",
  "combat-damage",
  "end-combat",
]);

/** One step of one turn, for `Seat.stoppedAt` — of the game as it is since
 * its last restart (rule 727: turn 1 again). */
const stepKey = (state: GameState): string => `${state.restarts ?? 0}:${state.turn.number}:${state.turn.step}`;

const MAX_DISPLAY_NAME_LENGTH = 20;
/** What a page is told when the seat it asks for by a token is another
 * device's now: taken over there (`Room.takeOverSeat`), or played there all
 * along (a table's copy, `RoomCopy.seat`). Shown to the player as it is. */
const SEAT_ELSEWHERE = "This seat is being played on another device now.";

/** Swappable so tests can run a room's bot pacing on a fake clock. */
/**
 * `player` concedes `game` (rule 104.3a), any decision they owe answered
 * first — by v1, which reads no clock, so every copy of a game gives the same
 * answers wherever the concession lands. The engine doesn't model another
 * player making a departed player's choice (800.4f–h). Returns whether they
 * conceded: not during the opening hands, not twice, not a game that is over,
 * and not while they still owe a decision past the limit.
 */
const concession = (game: Game, player: PlayerId): boolean => concede(game, player, cardRegistry());

/** The most offers one `pay-preview` request is answered for: a hand and a
 * permanent's menu fit, a flood doesn't. */
const MAX_PREVIEWS_ASKED = 40;

export interface RoomTimers {
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
}

const realTimers: RoomTimers = {
  setTimeout: (fn, ms) => {
    const handle = setTimeout(fn, ms);
    // A room idling on a bot's think timer shouldn't be what keeps the
    // process (or a test's event loop) alive.
    handle.unref?.();
    return handle;
  },
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * What a tutorial may say about the game in its room; a saved game waits for
 * its page to come back by `holds` too (`LocalRoomHost.restore`). Asked from
 * `settle()` and from a seat's requests, so like `onPublish` it may read the
 * game and the room but not start another settle.
 */
export interface RoomGuide {
  /** Nothing moves on while this is true: a card the player is reading.
   * `Room.resume` carries on once it isn't. */
  readonly holds: (room: Room) => boolean;
  /** What of `legal` the seat is offered. */
  readonly offers: (room: Room, player: PlayerId, legal: readonly LegalAction[]) => readonly LegalAction[];
  /** Why the seat can't do this now, or `null` if it can. */
  readonly refuses: (room: Room, player: PlayerId, request: Action | "pass-turn" | "auto-pass") => string | null;
}

/** One thing done to a room's game (`protocol`'s `RoomInput`, where the wire
 * carries it): every write a room makes to its game is one, through
 * `Room.act`. */
export type { RoomInput } from "protocol";

/**
 * What makes a room one copy of a game that other devices hold too
 * (`RoomOptions.copy`). A copy plays only the seats it answers for — its own
 * person's, and the bots' on the one copy that runs them — and waits for
 * everyone else's inputs to arrive (`Room.receive`); whatever it does to the
 * game itself it also sends out.
 *
 * A room without one answers for every seat and sends nothing: the server's
 * rooms and a solo game's, exactly as before.
 */
export interface RoomCopy {
  /**
   * Whether this copy makes `player`'s moves: the person's whose device this
   * is, a bot's if this is the copy running the bots. Asked afresh each
   * time, so who runs the bots can change; tell the room when it does
   * (`Room.answersChanged`). For a player whose decisions another makes
   * (rule 723) the room asks about the one deciding.
   */
  readonly answersFor: (player: PlayerId) => boolean;
  /**
   * An input this copy just made, for every other copy. Called in the order
   * they were made. May not call back into the room: deliveries wait until
   * the room has returned.
   *
   * `applied`: made **in turn** (an action of the one player the game waits
   * on), so it is in this copy's game already; if it loses its place in the
   * order, the copy has it to undo (`Room.replaceGame`). Not `applied`: made
   * **out of turn** — a concession, the setting the engine reads, an
   * opening-hand decision (asked of everyone at once) — where another copy's
   * input may come first, so this copy has *not* applied it: it applies it,
   * as every copy does, when it comes back in its place (`Room.receive`).
   * While one of its own is on its way a copy should answer for nobody
   * (`answersFor`): what it made next would be made on a game without it.
   *
   * `by`: a person's own action (`person`), or something the room did for a
   * seat (`room`: a bot's move, an auto-pass). After an undo the room makes
   * its own again by itself; a person's is theirs to make again, or the
   * copy's to put back where nothing they were asked has changed (`remake`).
   */
  readonly sent: (input: RoomInput, how: { readonly applied: boolean; readonly by: "person" | "room" }) => void;
  /** About to make an input in turn: the game as it stands is the one it is
   * made on, what an undo of it goes back to. */
  readonly making?: () => void;
  /**
   * A person's action arrived while this copy can't make it yet but soon
   * can: an input of its own made out of turn is on its way, and the action
   * belongs after it. If the copy keeps `again` to call once that has landed
   * it returns `true`, and the room does nothing now; `false`, and the action
   * goes ahead (or is refused) as usual.
   */
  readonly hold?: (again: () => void) => boolean;
  /**
   * Whether the room keeps its frames to itself for now: the copy is in the
   * middle of putting its game right (an undo: the game put back, then each
   * input again), and only where that ends is worth showing. The copy calls
   * `Room.answersChanged` when it is done, which publishes what was held.
   */
  readonly quiet?: () => boolean;
  /**
   * The game stands exactly as an input that came in through `receive` left
   * it: nothing of this copy's own has been made on top yet. Where a copy
   * can take a fingerprint of the game that every other copy can take too.
   * (After an input of its own made in turn, `sent` is that moment.)
   */
  readonly landed?: () => void;
  /** Whether this copy's device holds the table's host role (it runs the
   * bots, and may deal a rematch): what its own connections are told, there
   * being nobody else's here to compare with. */
  readonly isHost?: () => boolean;
  /** The seat whose device holds the table's host role, else null: the Host
   * badge on the seat board, on every copy (2026-12-11; marked only where
   * the copy's own connection sat before, so a page with no seat saw none). */
  readonly hostSeat?: () => PlayerId | null;
  /** Whether the device of `player`, a person at another device, is
   * connected to the table: the dot beside their name. */
  readonly online?: (player: PlayerId) => boolean;
  /** The seat this device plays at the table (`null`: it watches), which is
   * the only one a connection here may claim: everyone else's is played
   * where they are, and the table says who sits where. Without it, a page
   * back with the token of a seat since taken over on another device
   * (`Room.takeOverSeat`) would sit in its copy's seat again, every move it
   * made there refused. */
  readonly seat?: () => PlayerId | null;
}

export interface RoomOptions {
  /** See `RoomCopy`: this room is one device's copy of a game. */
  readonly copy?: RoomCopy;
  /** Where this room's published frames go. The transport layer turns each
   * into a `state` push per connected seat (see `room-service.ts`), and binds
   * it itself for any room it's handed — passing it here matters for a room
   * that publishes before its first message, which is every promoted one. */
  readonly onUpdate?: (room: Room) => void;
  /**
   * `"realtime"` (the default) paces bots against the clients' animations —
   * one bot action per frame, held until every acking seat has caught up.
   * `"immediate"` runs them to completion inside one `settle()` with a
   * single push at the end, which is what tests and scripts want.
   */
  readonly pacing?: "realtime" | "immediate";
  /** Show every object that goes on the stack in a frame of its own before
   * it resolves, in `"realtime"` pacing — see `stackArrivalUnshown`. On
   * unless turned off. */
  readonly showStackArrivals?: boolean;
  readonly timers?: RoomTimers;
  /** The waiting room's host role, carried across promotion. */
  readonly host?: HostRole;
  readonly botSpeed?: BotSpeed;
  /** The waiting room's host picked who goes first (`RoomSettings`), rather
   * than leaving it to the highroll — said on every frame so the client
   * doesn't announce a highroll nobody won. */
  readonly firstPlayerChosen?: boolean;
  /**
   * What `addBot` seats, overriding {@link DEFAULT_BOT}.
   *
   * For the pacing tests, which are about the frame/ack machinery and not
   * about how well anything plays: pinning the bot keeps them from breaking
   * every time a smarter one ships. That isn't hypothetical — the retired v3
   * planned a whole turn and would correctly decline to play a land on a deck
   * where no land could ever be spent, which is exactly the deck those tests
   * use.
   */
  readonly botController?: (player: PlayerId) => PlayerController;
  /** Keep the state before each bot decision, for saving one as a training
   * scenario: the room's `CaptureLog`, made by a Node host (`captureLogs` in
   * `capture.ts`, which writes files — so the room code never imports it). A
   * developer's server only — omitted, as on the public site, nothing is
   * kept. */
  readonly capture?: CaptureFactory;
  /**
   * A scenario builder's board while it's being built (`builder.ts`): nobody
   * acts — no bot moves, no auto-pass, no dispatch — and every seat is sent
   * no legal actions. Each `settle()` only publishes.
   */
  readonly frozen?: boolean;
  /** The frame number to count on from: a scenario builder rebuilds its room
   * on every edit, and a rematch deals a new room under the same code, and a
   * client drops a frame numbered no higher than the last it saw. */
  readonly startSeq?: number;
  /** How this room's game was dealt, so a rematch can deal another the same
   * way — see `GameRecipe`. Absent (a scenario builder's room, or one a
   * script built by hand) means the room can't be rematched. */
  readonly recipe?: GameRecipe;
  /**
   * How this room's game was dealt (the config `Game.create` took, less the
   * registry), or a saved game's record so far: the room then keeps a record
   * of the game (`game-record.ts`) where the host set somewhere for it to go
   * (`recordGamesTo`). Never in a copy, whose table keeps the order, nor a
   * frozen room.
   */
  readonly dealt?: DealtConfig | RecordSoFar;
  /** Which game this is under the room's code: 1 for the first, one more for
   * each rematch. Said on every frame, so a client knows a new game from a
   * later frame of the old one. */
  readonly gameNumber?: number;
  /**
   * Called just before each frame goes out, with the game as that frame
   * shows it — so whoever owns the room can update what rides on it. Every
   * `settle()` ends in a publish (or parks a bot move behind one), so this
   * sees every move. A tutorial checks its goals here (`tutorial-session.ts`)
   * and sets `room.tutorial`. It may read the game and the room's own
   * fields, never dispatch, settle or publish.
   */
  readonly onPublish?: (room: Room) => void;
  /**
   * Whether `player`'s priority window — the stack empty, nothing to do in
   * it but pass (or tap for mana) — waits for them instead of passing
   * itself. A tutorial's (`tutorial-session.ts`): a coach card that asks the
   * player to pass the turn needs a window to press Pass turn in, and with
   * nothing left to cast the room would otherwise pass straight through it
   * into the next turn. Asked from `settle()`, so like `onPublish` it may
   * read the game, never dispatch, settle or publish. An armed Pass turn or
   * Auto-pass still passes the window.
   */
  readonly holdsPriority?: (room: Room, player: PlayerId) => boolean;
  /** A tutorial's say over the game (`tutorial-session.ts`). See `RoomGuide`. */
  readonly guide?: RoomGuide;
  /** What each seat is called here, whatever its player claims it as. */
  readonly seatNames?: Readonly<Record<string, string>>;
  /** {@link SETTLE_SLICE_MS} by default. The fake-clock pacing tests set
   * `Infinity`, since a slice is real time and a yield resumes on their
   * hand-cranked clock; the slicing test sets 0, yielding after every pass. */
  readonly settleSliceMs?: number;
}

/**
 * What a rematch deals from: the finished `GameConfig` the waiting room
 * built (every seat's deck, the starting life, mulligans), and who the host
 * said goes first. The config's own seed and starting player are the first
 * game's; a rematch replaces both — a fresh shuffle and, left to the
 * highroll, a fresh highroll.
 */
export interface GameRecipe {
  readonly config: GameConfig;
  readonly firstPlayer: "random" | PlayerId;
  /** What each seat's deck is called, as the waiting room showed it
   * (`PendingRoom.deckNames`): the seats of a game under way are drawn with
   * their decks (`Room.seatStatuses`), and the config has no place for a
   * name, which nothing in a game reads. */
  readonly deckNames?: Readonly<Record<string, string>>;
}

/** A human seat's claim, as `Room.humanClaims` hands it to a room built to
 * replace this one. */
export interface SeatClaim {
  readonly player: PlayerId;
  readonly clientToken: string;
  readonly connection: Connection | null;
  readonly displayName: string | null;
}

/**
 * The bot a live room seats: **v2**, the one-ply searching bot
 * (`docs/plans/smarter-bots.md`).
 *
 * v3 was seated here briefly on the argument that it is a strict delta over
 * v2 — it replaces priority windows on its own turn with a planned turn and
 * falls back to v2 everywhere else, so it cannot be worse. Both halves of that
 * turned out to be wrong, and the order in which they were found is the
 * lesson:
 *
 * - "Falls back to v2" was false in a live room. `settle` asked each bot for
 *   its move twice, which ate v3's plan two entries at a time until it passed
 *   every turn for the rest of the game (see `botAction`). Fixed, but it took
 *   a player reporting that the bots never played a land.
 * - Once it was working, it lost. Benched at four players against the mixed
 *   pod, 400 games each on shipped weights: **v2 27.9% [23.7, 32.5], v3 21.9%
 *   [18.1, 26.2]**, against an even share of 25%. Six points, p ~ 0.05, and v3
 *   is the only one of the two below par. v2 is also about 35% cheaper per
 *   game.
 *
 * It later turned out that v3 cast at most one spell a turn (its plan walker
 * consumed the plan at the stack window after its first cast), and that fixed
 * it was still no better than v2, so it is retired. What replaced it is v2 on
 * an effect-aware base: `docs/plans/bot-effect-knowledge.md`.
 */
const DEFAULT_BOT = (player: PlayerId, trace?: EvalBotOptions["trace"]): PlayerController =>
  new EvalBotController(player, cardRegistry(), {
    timeBudgetMs: BOT_DECISION_BUDGET_MS,
    // The seat's own deck's combos, whatever deck it is (`combo-table.ts`).
    comboTable,
    ...(trace !== undefined ? { trace } : {}),
  });

/** A bot move parked until the clients have finished showing the frame it
 * will act on. */
interface FrameGate {
  readonly run: () => void;
  /** Whether the bot-speed pause follows once everyone has caught up — not
   * for a frame that only shows something arriving on the stack. */
  readonly linger: boolean;
  /** The `BOT_MIN_THINK_MS` floor has elapsed. */
  minElapsed: boolean;
  minHandle: unknown;
  timeoutHandle: unknown;
  /** The bot-speed pause, once everyone has caught up. */
  lingerHandle: unknown;
  /** The ack timeout fired while the bots were paused: the gate no longer
   * waits on acks, only on the pause. */
  timedOut: boolean;
}

export class Room {
  readonly id: string;
  /** The game, replaced only by `replaceGame`. */
  private current: Game;
  /** See `RoomOptions.copy`; `null` for a room that is the only one. */
  private readonly copy: RoomCopy | null;
  /** How many times `replaceGame` has put another state in place of the
   * game: a frame's reader that kept the old game's events (`room-service.ts`)
   * tells by it that they are no longer the log. */
  private replaced = 0;
  /** A frame was asked for while the copy kept them back (`RoomCopy.quiet`):
   * it goes out when the copy is done (`answersChanged`). */
  private unpublished = false;
  private readonly seats: Seat[];
  private readonly bots = new Map<PlayerId, PlayerController>();
  /** The seats in `bots` whose bot stands in for a person who wasn't there
   * as the game was dealt (`standInFor`), until they're back. */
  private readonly standIns = new Set<PlayerId>();
  /** The tokens seats were held by before another device took them over
   * (`takeOverSeat`), each with its seat: the device that comes back with
   * one is told where its seat went, not that a stranger claimed it. */
  private readonly takenFrom = new Map<string, PlayerId>();
  /** `affects`'s answers, by event index, object and player. */
  private readonly affectsSeen = new Map<string, boolean>();
  private lastActivityAt: number;
  /** Mutable so a transport can bind itself to a room it didn't build — see
   * `RoomOptions.onUpdate`. */
  onUpdate: (room: Room) => void;
  private readonly pacing: "realtime" | "immediate";
  private readonly timers: RoomTimers;
  private readonly makeBot: (player: PlayerId) => PlayerController;
  private seq = 0;
  /** How long the game's event log was when the last frame went out — so
   * `settle()` can tell a resolve-all's resolution apart from what the last
   * frame already showed. */
  private eventsAtPublish = 0;
  /** The stack as the last frame showed it — see `stackArrivalUnshown`. */
  private stackAtPublish: readonly ObjectId[] = [];
  /** Each ability the last frame showed on the stack, by its `stackCopyKey`
   * — read once it has resolved and left the state (`resolvedUnshown`). */
  private copyKeysAtPublish: ReadonlyMap<ObjectId, string | null> = new Map();
  /** The attacks and blocks the last frame showed — see `combatUnshown`. */
  private combatAtPublish: ReadonlySet<string> = new Set();
  private readonly showStackArrivals: boolean;
  private gate: FrameGate | null = null;
  /** A `settle()` that used up its slice and carries on from this timer —
   * see `settleNow`. */
  private resumeHandle: unknown = null;
  private readonly settleSliceMs: number;
  readonly host: HostRole;
  botSpeed: BotSpeed;
  /** See `RoomOptions.firstPlayerChosen`. */
  readonly firstPlayerChosen: boolean;
  /** The host has paused the bots: the frame gate stays shut, whatever the
   * clients say, until resumed — or for one move per `stepBots`. */
  botsPaused = false;
  private stepsAllowed = 0;
  /** Recent bot decisions, when this server captures them — see
   * `RoomOptions.capture`. */
  readonly captures: CaptureLog | null;
  /** What the deciding bot's search has scored so far this decision —
   * filled only with capture on (`makeBot`'s trace). */
  private searchTrace: { action: Action; after: GameState | null }[] = [];
  /** See `RoomOptions.frozen`. */
  readonly frozen: boolean;
  /** Why this game stopped, when the engine threw while advancing it — see
   * `settle`. `null` while it runs. */
  stopped: string | null = null;
  /** What a scenario builder adds to each `state` push (`builder.ts`), or
   * `null` in any other room. */
  builder: BuilderInfo | null = null;
  /** What a tutorial room adds to each `state` push (`tutorial-session.ts`),
   * or `null` in any other room. */
  tutorial: TutorialInfo | null = null;
  /** See `RoomOptions.onPublish`. */
  private readonly onPublish: ((room: Room) => void) | null;
  /** See `RoomOptions.holdsPriority`. */
  private readonly holdsPriority: ((room: Room, player: PlayerId) => boolean) | null;
  /** See `RoomOptions.guide`. */
  private readonly guide: RoomGuide | null;
  /** See `RoomOptions.seatNames`. */
  private readonly seatNames: Readonly<Record<string, string>>;
  /** See `RoomOptions.recipe`; `null` when this room can't be rematched. */
  readonly recipe: GameRecipe | null;
  /** What `deckOf` has worked out, by seat. */
  private readonly seatDecks = new Map<PlayerId, SeatStatus["deck"]>();
  /** See `RoomOptions.gameNumber`. */
  readonly gameNumber: number;
  /** This game's record as it is played (`RoomOptions.dealt`), or `null`. */
  private readonly recorder: GameRecorder | null;
  /** The audit of the bot decision being dispatched, for its record entry;
   * `undefined` while the move in hand isn't a bot's. */
  private botMove: DecisionAudit | null | undefined = undefined;
  private lastAudit: DecisionAudit | null = null;

  constructor(id: string, game: Game, options: RoomOptions = {}) {
    this.id = id;
    this.current = game;
    this.copy = options.copy ?? null;
    this.frozen = options.frozen === true;
    this.seq = options.startSeq ?? 0;
    this.recipe = options.recipe ?? null;
    this.gameNumber = options.gameNumber ?? 1;
    this.recorder =
      gameRecords !== null && options.dealt !== undefined && this.copy === null && !this.frozen
        ? new GameRecorder(options.dealt)
        : null;
    this.host = options.host ?? new HostRole(null);
    this.botSpeed = options.botSpeed ?? "normal";
    this.firstPlayerChosen = options.firstPlayerChosen === true;
    this.onUpdate = options.onUpdate ?? (() => {});
    this.onPublish = options.onPublish ?? null;
    this.holdsPriority = options.holdsPriority ?? null;
    this.guide = options.guide ?? null;
    this.seatNames = options.seatNames ?? {};
    this.pacing = options.pacing ?? "realtime";
    this.showStackArrivals = options.showStackArrivals ?? true;
    this.timers = options.timers ?? realTimers;
    this.settleSliceMs = options.settleSliceMs ?? SETTLE_SLICE_MS;
    this.captures = options.capture?.(id) ?? null;
    // With capture on, the default bots report every candidate they score,
    // kept with the decision (`CaptureLog.record`'s `search`).
    this.makeBot =
      options.botController ??
      (this.captures !== null
        ? (player) => DEFAULT_BOT(player, (action, after) => this.searchTrace.push({ action, after }))
        : DEFAULT_BOT);
    this.seats = game.state.turnOrder.map((player) => ({
      player,
      clientToken: null,
      connection: null,
      autoPassUntil: null,
      autoPassFrom: null,
      autoPassPausedAt: null,
      pass: NO_PASS_SETTINGS,
      stoppedAt: null,
      combatHeldAt: null,
      resolveAllFrom: null,
      resolveAllAsked: null,
      displayName: null,
      ackedSeq: 0,
      acksFrames: false,
    }));
    this.lastActivityAt = Date.now();
  }

  /** The frame number of the most recent push — `ServerMessage.state.seq`. */
  get frameSeq(): number {
    return this.seq;
  }

  /** The room's game. One `Game` for the room's life, unless `replaceGame`
   * has put another in its place: read it afresh, don't keep it. */
  get game(): Game {
    return this.current;
  }

  /** See `replaced`. */
  get replacements(): number {
    return this.replaced;
  }

  /** Whether this room makes `player`'s moves: always, unless it is a copy
   * (`RoomCopy.answersFor`). */
  private answers(player: PlayerId): boolean {
    return this.copy === null || this.copy.answersFor(player);
  }

  /** One input into the game: the only places a room writes to it. */
  private applyInput(input: RoomInput): void {
    this.gameChanged();
    // The take-back house rule: the game as it stands before the first thing
    // done in a turn is that turn's start. Here, so every copy keeps the same
    // one (each applies the same inputs to the same game). An input the
    // engine refuses changes nothing, the mark included: kept, it was one
    // copy's alone where that copy's own move was refused (2026-12-11).
    const marks = this.game.state.takeBacks;
    this.game.markTurnStart();
    try {
      this.applyTo(input);
    } catch (error) {
      this.game.restoreTurnStarts(marks);
      throw error;
    }
  }

  /** `applyInput`'s input itself, once the turn's start is marked. */
  private applyTo(input: RoomInput): void {
    switch (input.kind) {
      case "action":
        this.game.dispatch(input.action);
        return;
      case "concede":
        // The seat's bot, if it had handed itself to one, goes with it.
        if (concession(this.game, input.player)) this.bots.delete(input.player);
        return;
      case "orders-own-triggers":
        this.game.setOrdersOwnTriggers(input.player, input.on);
        return;
      case "permanent-preference":
        this.game.setPermanentPreference(input.player, input.object, input.setting);
        return;
      case "take-back":
        // Throws, with nothing changed, where the game doesn't take it.
        this.putGame(takeBackState(this.game.state, input.player, input.turn));
        return;
    }
  }

  /**
   * Does one thing to the game on this room's own account — a person's
   * action, a bot's move, a pass the room makes for a seat — and, in a copy,
   * sends it to the other copies. Throws what the engine throws, having sent
   * nothing: an input the engine refused never leaves.
   */
  private act(input: RoomInput, by: "person" | "room" = "room"): void {
    if (this.copy === null) {
      this.applyInput(input);
      // Only once the game took it: a refused input threw above.
      if (this.botMove !== undefined) this.recorder?.note(input, "bot", this.botMove);
      else this.recorder?.note(input, by);
      if (this.recorder !== null && gameRecords?.asItGoes !== undefined && this.recorder.unsent >= gameRecords.asItGoes) {
        this.handOverRecord("so-far");
      }
      return;
    }
    // Made out of turn: anything but an action, and an action while the
    // opening hands are being decided, which every player answers at once.
    // Another copy's input may land before it, so it isn't applied here: it
    // goes out, and comes back in its place like anyone's (`receive`).
    if (input.kind !== "action" || this.game.state.awaiting?.kind === "mulligan") {
      this.copy.sent(input, { applied: false, by });
      return;
    }
    this.copy.making?.();
    this.applyInput(input);
    // Every copy takes the game on to its next decision as soon as an input
    // is in (`receive` does the same), whatever its own pacing is doing. Left
    // to the settle loop, a copy with a bot's move parked behind a frame sat
    // on its own input unadvanced while the others moved on, and the next
    // input found a different game there (the copies fuzz, paced).
    this.game.advanceUntil(isSettled);
    this.gameChanged();
    this.copy.sent(input, { applied: true, by });
  }

  /**
   * An input another copy made (`RoomCopy`), in its place in the one order
   * every copy applies them in. Applied, the game taken on to its next
   * decision as every copy takes it, and then this copy's own turn to look:
   * the next move may be one it answers for.
   */
  receive(input: RoomInput): void {
    if (this.copy === null) throw new Error("only a copy of a room takes inputs from elsewhere");
    if (this.frozen || this.stopped !== null) return;
    const eventsBefore = this.game.events.length;
    const seqBefore = this.game.state.eventSeq;
    try {
      this.applyInput(input);
      this.game.advanceUntil(isSettled);
      this.gameChanged();
    } catch (error) {
      // An input made out of turn may find a game that no longer takes it (a
      // second opening-hand choice sent before the first landed). The engine
      // refusing it changes nothing, and refuses it the same on every copy:
      // it is dropped. Anything else is an engine error, as in `settle`.
      if (this.game.events.length !== eventsBefore || this.game.state.eventSeq !== seqBefore) {
        this.stop(error);
        return;
      }
    }
    this.copy.landed?.();
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /** What `RoomCopy.answersFor` says has changed (this copy runs the bots
   * now, or no longer does): a move it now answers for may be waiting. */
  answersChanged(): void {
    this.settle();
    // What `RoomCopy.quiet` held back, if settling had nothing new to show.
    if (this.unpublished && this.stopped === null) this.publish();
  }

  /** This game's record so far, for a saved game to carry across a reload
   * (`SavedLocalRoom.record`), or `null` where none is kept. */
  recordSoFar(): RecordSoFar | null {
    return this.recorder?.soFar() ?? null;
  }

  /** Hands over the record as it stands, the game still going: a host calls
   * it where it may be the last it hears of the game (a browser's page
   * leaving, a saved game seated again). Nothing if nothing is new. */
  handOverRecordSoFar(): void {
    this.handOverRecord(this.game.state.result.over ? "over" : "so-far");
  }

  /** What of the game's record the sink isn't known to hold, nothing sent
   * (`GameRecorder.tail`): for a host that must be able to send it without
   * this room (a browser's page, as its tab closes). `null` if there is none. */
  recordTail(): GameRecordPart | null {
    if (this.recorder === null || gameRecords === null) return null;
    return this.recorder.tail(this.game, this.recordAbout(gameRecords));
  }

  /** What a part says of this room's game besides its inputs. */
  private recordAbout(sink: GameRecordSink): Pick<GameRecordPart, "build" | "where" | "roomId" | "gameNumber" | "seats"> {
    return {
      build: sink.build,
      where: sink.where,
      roomId: this.id,
      gameNumber: this.gameNumber,
      seats: this.seatStatuses().map((s) => ({ player: s.player, name: s.displayName ?? null, bot: this.bots.has(s.player) })),
    };
  }

  /** Hands the game's record to the host's sink: as the game ends, as its
   * room goes with the game unfinished, or as it goes (`asItGoes`). Nothing
   * if the sink already has all of it. Never throws into the room. */
  private handOverRecord(reason: "over" | "left" | "so-far"): void {
    const recorder = this.recorder;
    if (recorder === null || gameRecords === null) return;
    try {
      const part = recorder.part(this.game, reason, this.recordAbout(gameRecords));
      if (part === null) return;
      const through = part.from + part.inputs.length;
      const answer = gameRecords.deliver(part);
      // A keeper that answers nothing took it all (a server's own store).
      if (answer === undefined) {
        recorder.acked(through, through);
        return;
      }
      // One that answers says how much of the game it holds: less than this
      // part began from, and the part goes again from there (`acked`).
      void answer.then(
        (have) => {
          if (recorder.acked(have, through)) this.handOverRecord(reason);
        },
        () => void recorder.acked(null, through),
      );
    } catch (error) {
      console.error(`room ${this.id}: couldn't hand over the game's record`, error);
    }
  }

  /** Whether this room is one copy of a game other devices hold too. */
  get isCopy(): boolean {
    return this.copy !== null;
  }

  /**
   * Makes a person's action again after it was undone (it lost its place in
   * the order: `replaceGame`), if it is still theirs to make and the game
   * still takes it. Returns whether it was made; if not, nothing happened,
   * and the person sees the game as it now stands. Doesn't settle: the copy
   * does, once it has put back what it means to.
   */
  remake(action: Action): boolean {
    if (this.copy === null || this.frozen || this.stopped !== null) return false;
    const state = this.game.state;
    const asked = state.awaiting !== null ? state.awaiting.player : state.priority.holder;
    const player = actionPlayer(action);
    if (asked !== player || !this.answers(answeringPlayer(state, player))) return false;
    if (this.game.canDispatch(action) !== null) return false;
    try {
      this.act({ kind: "action", action }, "person");
    } catch {
      return false;
    }
    return true;
  }

  /**
   * Puts `state` in place of this room's game and carries on from it. What a
   * copy does with a state it is sent — the host's, when it joins late or is
   * found to have drifted (`docs/plans/replicated-rooms.md`) — and how an
   * input of its own that lost its place in the order is undone.
   *
   * The seats, their connections and their settings stay. What was in flight
   * for the old game goes: a bot's move parked behind a frame (it was decided
   * on a board that may be gone), a resolve-all (it reads the log from a
   * place the new one may not have); an armed auto-pass stays armed and reads
   * on from no later than where the new log ends. A room an engine error had
   * stopped starts again: the state it is given is another copy's good one.
   * The frame this publishes says so through `replacements`, since whoever
   * kept the old game's events can't add these to them.
   */
  replaceGame(state: GameState): void {
    if (this.frozen) throw new Error("a board being built has no game to replace");
    this.putGame(state);
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /** `replaceGame` without carrying on: `state` is the room's game now, and
   * whoever put it there settles. A take-back's input too (`applyInput`). */
  private putGame(state: GameState): void {
    this.cancelResume();
    this.dropGate();
    this.current = Game.fromSnapshot(state, { registry: cardRegistry() });
    this.replaced += 1;
    this.gameChanged();
    this.stopped = null;
    this.affectsSeen.clear();
    const events = this.current.events.length;
    for (const seat of this.seats) {
      seat.resolveAllFrom = null;
      seat.resolveAllAsked = null;
      if (seat.autoPassFrom !== null) seat.autoPassFrom = Math.min(seat.autoPassFrom, events);
      if (seat.autoPassPausedAt !== null) seat.autoPassPausedAt = Math.min(seat.autoPassPausedAt, events);
    }
    // The new board is what the next frame shows: nothing on it is "unshown"
    // against the old one's.
    this.markShown();
  }

  /** Lets go of a move parked behind a frame, its timers with it. */
  private dropGate(): void {
    const gate = this.gate;
    this.gate = null;
    if (gate === null) return;
    for (const handle of [gate.minHandle, gate.timeoutHandle, gate.lingerHandle]) {
      if (handle !== null) this.timers.clearTimeout(handle);
    }
  }

  /** Settles a freshly-promoted room to the first thing anyone has to answer
   * and publishes that opening frame. */
  start(): void {
    this.settle();
  }

  /** Milliseconds since a seat was claimed or an action dispatched here —
   * used by `RoomManager` to reap abandoned rooms, which otherwise live in
   * memory for the life of the process with no expiry. */
  idleMs(): number {
    return Date.now() - this.lastActivityAt;
  }

  seatStatuses(): SeatStatus[] {
    // In a copy the other people's seats are held on their own devices: no
    // token or connection of theirs is here, so the copy says who is there.
    // One a stand-in bot plays is still a person's, away: reported as a
    // bot's own (before 2026-12-10), the seat board had nothing to tell it
    // from a bot, and nobody could be offered it (`takeOverSeat`).
    const elsewhere = (s: Seat): boolean =>
      this.copy !== null && s.clientToken === null && (!this.bots.has(s.player) || this.standIns.has(s.player));
    return this.seats.map((s) => ({
      player: s.player,
      claimed: s.clientToken !== null || elsewhere(s),
      online: elsewhere(s) ? this.copy?.online?.(s.player) !== false : s.connection !== null,
      // A seat nobody here has claimed still has its name (`seatNames`): a
      // person at another device, in a copy.
      displayName: s.displayName ?? this.seatNames[s.player] ?? null,
      isBot: this.bots.has(s.player),
      deck: this.deckOf(s.player),
      // The ready/start-game dance is behind us too — every seat that's
      // going to play is, definitionally, already in.
      ready: true,
      isHost:
        this.copy?.hostSeat !== undefined
          ? s.player === this.copy.hostSeat()
          : s.connection !== null &&
            (this.copy?.isHost !== undefined ? this.copy.isHost() : s.connection === this.hostConnection()),
      deckProblem: null,
    }));
  }

  /**
   * The deck `player` is playing, as the seat board draws it for a game
   * under way (the user, 2026-12-10: a page that opened a game's link saw
   * four blank boxes where the waiting room had shown every commander). Its
   * commanders as the game was dealt them, each in the printing its deck
   * brought: the game's own record, so a copy on a player's device, a game
   * put back from a snapshot and one built by hand all say the same, and a
   * player who has lost still has theirs. They are no secret: every
   * commander starts face up in the command zone (rule 903.6). The name is
   * the one this room was told (`GameRecipe.deckNames`). `null` for a seat
   * with neither. Worked out once: neither changes while a game is played.
   */
  private deckOf(player: PlayerId): SeatStatus["deck"] {
    const known = this.seatDecks.get(player);
    if (known !== undefined) return known;
    const { players, objects } = this.game.state;
    const dealt = players[player];
    // The game keeps no list where a board's cards were marked by hand
    // (`PlayerState.commanders` is absent): the mark on the card says.
    const commanders =
      dealt?.commanders ??
      [...new Set(Object.values(objects).flatMap((o) => (o.isCommander === true && o.owner === player ? [o.cardName] : [])))];
    const name = this.recipe?.deckNames?.[player];
    const deck: SeatStatus["deck"] =
      name === undefined && commanders.length === 0
        ? null
        : {
            name: name ?? UNNAMED_DECK,
            commanders: commanders.map((commander) => ({
              name: commander,
              printing: dealt?.printings[commander] ?? null,
            })),
          };
    this.seatDecks.set(player, deck);
    return deck;
  }

  private humanSeats(): Seat[] {
    // A player who handed their seat to a bot is still a person at the table.
    return this.seats.filter((s) => !this.bots.has(s.player) || s.clientToken !== null);
  }

  private hostConnection(): Connection | null {
    return this.host.current(this.humanSeats());
  }

  /** Whether `connection` may take a host-only action — see `HostRole`. */
  isHost(connection: Connection): boolean {
    // A copy's only connections are its own device's: the table says whether
    // that device is the host.
    if (this.copy?.isHost !== undefined) return this.seatOf(connection) !== null && this.copy.isHost();
    return this.host.allows(connection, this.humanSeats());
  }

  /** Binds `connection` as the host if it presents the room's host token. */
  bindHost(connection: Connection, hostToken: string | undefined): void {
    this.host.bind(connection, hostToken);
  }

  /** Takes effect from the next bot move; a move already waiting keeps the
   * pause it started with. */
  setBotSpeed(speed: BotSpeed): void {
    this.botSpeed = speed;
    this.lastActivityAt = Date.now();
  }

  /**
   * Pauses or resumes the bots, by holding the frame gate every bot move (and
   * every resolve-all resolution) already waits behind. A move parked when
   * the pause starts stays parked; resuming lets it through as soon as the
   * clients have caught up, as if nothing had happened.
   */
  setBotsPaused(paused: boolean): void {
    this.botsPaused = paused;
    this.stepsAllowed = 0;
    this.lastActivityAt = Date.now();
    if (!paused) this.tryOpenGate();
  }

  /** While paused, lets the one move waiting at the gate (or the next one to
   * arrive there) go, without waiting out the bot-speed pause. Does nothing
   * when the bots aren't paused. */
  stepBots(): void {
    if (!this.botsPaused) return;
    this.stepsAllowed = 1;
    this.lastActivityAt = Date.now();
    this.tryOpenGate();
  }

  /** Fills `player`'s seat with a searching bot instead of a human
   * connection — rejects a seat already claimed by a human or already
   * bot-controlled. Settles immediately afterward: the bot may already be
   * up to act (e.g. the mulligan phase, before any human has joined).
   * `deck` is accepted only for call-site symmetry with `PendingRoom.addBot`
   * (the seat-picker's deck choice) — an active `Room`'s decks are already
   * dealt, so it's ignored here. `displayName`, when given, is the bot's name
   * (the one `PendingRoom` gave it, carried over at promotion). */
  addBot(player: PlayerId, deck?: WireDeck, displayName?: string): void {
    void deck;
    const seat = this.seatFor(player);
    if (seat.clientToken !== null) throw new Error(`seat ${player} is already claimed`);
    if (this.bots.has(player)) throw new Error(`seat ${player} already has a bot`);
    if (displayName !== undefined) seat.displayName = displayName;
    this.bots.set(player, this.makeBot(player));
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /** A bot's deck can only be changed before the game exists (see
   * `PendingRoom.setBotDeck`) — once promoted, decks are baked into `game.state`. */
  setBotDeck(_player: PlayerId, _deck: WireDeck): void {
    throw new Error("the game has already started — decks can't change now");
  }

  private seatFor(player: PlayerId): Seat {
    const seat = this.seats.find((s) => s.player === player);
    if (seat === undefined) throw new Error(`no such seat: ${player}`);
    return seat;
  }

  /**
   * Binds `connection` to `player`. A seat already claimed by a *different*
   * token is rejected — even while that token's connection is currently
   * offline, so a dropped Wi-Fi connection never hands the seat to whichever
   * page asks next by itself: another device gets it only on its player's
   * own confirm ({@link takeOverSeat}). The same token reclaims it (e.g. a
   * page refresh, or
   * genuinely coming back online). `displayName` is optional and, when
   * omitted, leaves whatever name (if any) this seat already had alone —
   * a silent reconnect shouldn't blank out a name chosen earlier. `deck` and
   * `ready` are accepted only for call-site symmetry with
   * `PendingRoom.claimSeat` (the seat-picker's deck choice / ready toggle) —
   * an active `Room`'s decks and readiness are both behind us, so they're
   * ignored here.
   */
  claimSeat(
    player: PlayerId,
    clientToken: string,
    connection: Connection,
    displayName?: string,
    deck?: WireDeck,
    ready?: boolean,
  ): void {
    void deck;
    void ready;
    const seat = this.seatFor(player);
    // A copy's seats are played where their people are: only the one the
    // table gave this device is claimed here (`RoomCopy.seat`).
    const here = this.copy?.seat?.();
    if (here !== undefined && here !== player) throw new Error(SEAT_ELSEWHERE);
    // The device this seat was taken over from, back with the token it had.
    if (seat.clientToken !== clientToken && this.takenFrom.get(clientToken) === player) {
      throw new Error(SEAT_ELSEWHERE);
    }
    // A seat its player handed to a bot is still theirs to reconnect to.
    if (this.bots.has(player) && (seat.clientToken === null || seat.clientToken !== clientToken)) {
      throw new Error(`seat ${player} is played by a bot`);
    }
    if (seat.clientToken !== null && seat.clientToken !== clientToken) {
      throw new Error(`seat ${player} is already claimed`);
    }
    // One connection, one seat: any other it sat in is left as a dropped
    // player's is, held for its token. Sat in two, it was sent both seats'
    // views and only the first was let go when it closed.
    this.detach(connection, seat);
    seat.connection = connection;
    seat.clientToken = clientToken;
    // A fresh connection hasn't shown anything yet, so it starts out not
    // gating: it re-earns that with its first ack on the push this claim is
    // about to trigger.
    seat.acksFrames = false;
    seat.ackedSeq = this.seq;
    const trimmed = (this.seatNames[player] ?? displayName)?.trim();
    if (trimmed) {
      seat.displayName = trimmed.slice(0, MAX_DISPLAY_NAME_LENGTH);
    }
    this.lastActivityAt = Date.now();
    // Back to a seat a stand-in bot played while they were gone: theirs again.
    this.dropStandIn(player);
  }

  /**
   * Gives `player`'s seat to another device: a seat held for a person nobody
   * is connected to (a phone that died, a player back in another browser,
   * where the seat's token didn't come with them), asked for by whoever has
   * the room's link, on their own confirm (`claim-seat`'s `takeover`). The
   * user's call, 2026-12-10: until then a seat was only ever its token's,
   * and that player could do nothing but watch a bot play their seat.
   *
   * The seat is `clientToken`'s from here on. The device that held it, back
   * with the old token, is refused and told where its seat went
   * ({@link claimSeat}). Refused while a connection is in the seat, so nobody
   * at the table can be put out of theirs; and for a seat that was never a
   * person's: a bot's own, or one nobody has sat in, which a plain claim
   * takes.
   *
   * A stand-in bot stops playing the seat, as when its own player is back;
   * one its player handed to a bot stays the bot's until whoever holds it
   * now takes it back ({@link setBotTakeover}).
   */
  takeOverSeat(player: PlayerId, clientToken: string, connection: Connection): void {
    const seat = this.seatFor(player);
    if (seat.clientToken === null) throw new Error(`seat ${player} isn't a player's to take over`);
    // Asked twice (the answer to the first not yet in): the seat is this
    // connection's by this token already, and the claim below changes nothing.
    const again = seat.connection === connection && seat.clientToken === clientToken;
    if (seat.connection !== null && !again) {
      throw new Error("That seat's player is connected again, so it can't be taken over.");
    }
    // One token, one seat: a token is how a seat is found again.
    if (this.seats.some((other) => other !== seat && other.clientToken === clientToken)) {
      throw new Error("that token already holds a seat here");
    }
    if (seat.clientToken !== clientToken) {
      this.takenFrom.set(seat.clientToken, player);
      // The host's seat takes the host role along (`HostRole`).
      this.host.retoken(seat.clientToken, clientToken);
      // Back in a seat this token was itself put out of: its own again.
      this.takenFrom.delete(clientToken);
      seat.clientToken = clientToken;
    }
    this.claimSeat(player, clientToken, connection);
  }

  seatOf(connection: Connection): PlayerId | null {
    return this.seats.find((s) => s.connection === connection)?.player ?? null;
  }

  /** The seat `clientToken` holds here, connected to it or not. */
  seatOfToken(clientToken: string): PlayerId | null {
    return this.seats.find((s) => s.clientToken === clientToken)?.player ?? null;
  }

  /** Every seat a human has claimed, for re-seating them in a room built to
   * replace this one (a scenario builder's rebuild). */
  humanClaims(): SeatClaim[] {
    const out: SeatClaim[] = [];
    for (const s of this.seats) {
      if (s.clientToken === null) continue;
      out.push({ player: s.player, clientToken: s.clientToken, connection: s.connection, displayName: s.displayName });
    }
    return out;
  }

  /** The seats a bot plays that no human holds — a player who handed theirs
   * to a bot is in `humanClaims` instead — with each bot's name, for seating
   * the same bots in a rematch. */
  botSeats(): { readonly player: PlayerId; readonly displayName: string | null }[] {
    return this.seats
      .filter((s) => this.bots.has(s.player) && s.clientToken === null)
      .map((s) => ({ player: s.player, displayName: s.displayName }));
  }

  /** How many seats a bot is playing now — one a player handed over
   * included, one that has left the game not. What the room is weighed by
   * (`admission.ts`'s `roomWeight`). */
  botsPlaying(): number {
    let n = 0;
    for (const seat of this.bots.keys()) if (this.game.state.players[seat]?.hasLost !== true) n += 1;
    return n;
  }

  /**
   * Seats a stand-in bot for a person who isn't there as a game is dealt: a
   * rematch dealt with them gone (the user, 2026-12-10). Without it the game
   * waited on their opening hand until they came back, since nothing answers
   * a person's choices but their own device; their empty windows were all a
   * room passed for them. In a copy (a table) every copy seats it, and only
   * the one answering for the seat plays it, as for any bot. It leaves when
   * they're back ({@link dropStandIn}): a reclaimed seat here, their device
   * connected again at a table.
   */
  standInFor(player: PlayerId): void {
    if (this.bots.has(player) || this.game.state.players[player]?.hasLost === true) return;
    this.standIns.add(player);
    this.bots.set(player, this.makeBot(player));
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /** The person a stand-in bot played for is back: their seat is theirs to
   * play again. Nothing for a seat with no stand-in. */
  dropStandIn(player: PlayerId): void {
    if (!this.standIns.delete(player)) return;
    this.bots.delete(player);
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /** Whether a stand-in bot is playing `player`'s seat ({@link standInFor}). */
  hasStandIn(player: PlayerId): boolean {
    return this.standIns.has(player);
  }

  /** Holds `player`'s seat for `clientToken` with nobody connected to it: a
   * rematch carrying over a player who had dropped. Their token reclaims it on
   * reconnect (`claimSeat`), as after any other disconnect. */
  reserveSeat(player: PlayerId, clientToken: string, displayName: string | null): void {
    const seat = this.seatFor(player);
    if (seat.clientToken !== null || this.bots.has(player)) throw new Error(`seat ${player} is already taken`);
    seat.clientToken = clientToken;
    seat.displayName = displayName;
  }

  /**
   * Inherits what was set in `old`, the room this one replaces under the same
   * code: the bots' speed, whose seat another device took over
   * ({@link takeOverSeat}) and, while the page counts it as the same game
   * (`gameNumber`), how each person passes. Called once their claims are
   * across and before anything more is played.
   *
   * A page sends its passing settings as a game opens on it and as they
   * change. So it sends them for a rematch, without the stops, which are one
   * game's; but not for a lesson begun again or a table's copy dealt again,
   * and there they were lost until one was touched, the page showing them on.
   *
   * `sameGame`: this room goes on with the very game `old` held (a copy dealt
   * again) and doesn't begin one, so a seat its player had handed to a bot is
   * still the bot's, and bots the host had paused are still paused. An armed
   * auto-pass or resolve-all isn't inherited even then: each reads the log
   * from a place in the old room's.
   */
  inheritFrom(old: Room, sameGame = false): void {
    this.botSpeed = old.botSpeed;
    for (const [token, player] of old.takenFrom) this.takenFrom.set(token, player);
    if (old.gameNumber !== this.gameNumber) return;
    for (const seat of this.seats) {
      const was = seat.clientToken === null ? undefined : old.seats.find((s) => s.clientToken === seat.clientToken);
      if (was === undefined) continue;
      this.passBy(seat, was.pass);
      if (sameGame && old.bots.has(was.player) && !old.standIns.has(was.player)) {
        this.bots.set(seat.player, this.makeBot(seat.player));
      }
    }
    // Not on a device that no longer hosts: only a host can lift it.
    if (sameGame && this.copy?.isHost?.() !== false) this.botsPaused = old.botsPaused;
  }

  /**
   * Moves `connection` from its seat to `player`'s, leaving the old seat
   * unclaimed — a scenario builder's developer acting for every side in
   * turn. Refused for a seat a bot plays or someone else holds.
   */
  switchSeat(connection: Connection, player: PlayerId): void {
    const from = this.seats.find((s) => s.connection === connection);
    if (from === undefined) throw new Error("claim a seat before switching");
    const to = this.seatFor(player);
    if (to === from) return;
    if (this.bots.has(player)) throw new Error(`seat ${player} is played by a bot`);
    if (to.clientToken !== null && to.clientToken !== from.clientToken) {
      throw new Error(`seat ${player} is already claimed`);
    }
    to.clientToken = from.clientToken;
    to.connection = connection;
    to.displayName = from.displayName;
    to.acksFrames = false;
    to.ackedSeq = this.seq;
    from.clientToken = null;
    from.connection = null;
    from.acksFrames = false;
    from.autoPassUntil = null;
    from.autoPassFrom = null;
    from.autoPassPausedAt = null;
    from.resolveAllFrom = null;
    from.resolveAllAsked = null;
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /**
   * `connection`'s player takes the game back to the start of turn `turn`
   * (the take-back house rule, `RoomSettings.takeBacks`): one of their
   * take-backs spent, and the game put back for everyone. Refused, with nothing done,
   * where the engine says why not (`whyCannotTakeBack`).
   */
  takeBack(connection: Connection, turn: number): void {
    const seat = this.seatOf(connection);
    if (seat === null) throw new Error("claim a seat before taking a turn back");
    if (this.frozen || this.stopped !== null) throw new Error("the game isn't being played");
    const why = whyCannotTakeBack(this.game.state, seat, turn);
    if (why !== null) throw new Error(why);
    this.act({ kind: "take-back", player: seat, turn }, "person");
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /**
   * `connection`'s player concedes (rule 104.3a): they lose and leave the
   * game at once, and stay connected to watch the rest. A decision they owe
   * is answered first by a bot, as they might have answered it themselves
   * before conceding — the engine doesn't model another player making a
   * departed player's choice (800.4f–h). Not during the opening hands.
   */
  concede(connection: Connection): void {
    const seat = this.seatOf(connection);
    if (seat === null) throw new Error("claim a seat before conceding");
    // Tried on a copy of the game first, for the caller's sake: if it can't
    // be done now (the opening hands, a player already out, a decision still
    // owed past the limit), they are told and nothing has happened.
    const trial = Game.fromSnapshot(this.game.snapshot(), { registry: cardRegistry() });
    if (!concession(trial, seat)) throw new Error(trial.whyCannotConcede(seat) ?? `${seat} can't concede now`);
    this.act({ kind: "concede", player: seat }, "person");
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /**
   * Hands `connection`'s seat to a bot (`on`) or takes it back. The player
   * stays connected and keeps watching; while the bot plays, their own
   * actions are refused.
   */
  setBotTakeover(connection: Connection, on: boolean): void {
    const seat = this.seatOf(connection);
    if (seat === null) throw new Error("claim a seat first");
    if (this.game.state.players[seat]?.hasLost === true) throw new Error(`${seat} has left the game`);
    if (on) {
      if (!this.bots.has(seat)) this.bots.set(seat, this.makeBot(seat));
    } else {
      this.bots.delete(seat);
      this.standIns.delete(seat);
    }
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /** Whether a bot is playing `player`'s seat. */
  isBotSeat(player: PlayerId): boolean {
    return this.bots.has(player);
  }

  /** Dispatches `action` on behalf of whichever seat `connection` claimed. */
  dispatch(connection: Connection, action: Action): void {
    if (this.frozen) throw new Error("the board is being built — start play first");
    if (this.stopped !== null) throw new Error("this game has stopped after an engine error");
    const seat = this.seatOf(connection);
    if (seat === null) throw new Error("claim a seat before acting");
    // A copy that isn't playing this seat right now: another device's seat,
    // or its own while it catches up or waits for a choice of its own to
    // land. That last the copy can wait out (`RoomCopy.hold`): the action is
    // made when the choice has landed, and what it then throws goes to the
    // connection as any refusal does.
    if (!this.answers(seat)) {
      const held = this.copy?.hold?.(() => {
        try {
          this.dispatch(connection, action);
        } catch (error) {
          connection.send({ type: "error", message: error instanceof Error ? error.message : String(error) });
        }
      });
      if (held === true) return;
      throw new Error(`${seat} can't act from here just now: try again in a moment`);
    }
    if (this.bots.has(seat)) throw new Error("a bot is playing this seat — take it back first");
    // The seat that makes this player's decisions now: their own, or whoever
    // controls them or chooses for them (rule 723.5). A controlled seat's own
    // actions are refused; it may still concede, which is no action (723.6).
    if (answeringPlayer(this.game.state, actionPlayer(action)) !== seat) {
      throw new Error(
        `cannot dispatch an action for ${actionPlayer(action)} from ${seat}'s seat`,
      );
    }
    this.refuseIfGuided(seat, action);
    const resolveAllFrom = this.resolveAllResumedBy(seat, action);
    this.act({ kind: "action", action }, "person");
    if (resolveAllFrom !== null && this.game.state.zones.shared.stack.length > 0) {
      this.seatFor(seat).resolveAllFrom = resolveAllFrom;
    }
    this.lastActivityAt = Date.now();
    this.settle();
  }

  /**
   * Where `seat`'s resolve-all picks up again if `action` is the answer that
   * brings it back, or `null`. A question of the seat's own ends a
   * resolve-all (`autoAdvanceHumanSeat`): after an ordinary answer the window
   * is the seat's again. But "the same for all of them" (`choose-modes`'
   * `forAll`: "Yes to all 3" on the first of three identical triggers) says
   * the rest need nothing more, and the player had already asked for the
   * stack to resolve — the two shortcuts left the other triggers sitting on
   * the stack until Resolve stack was pressed again (the user, 2026-11-16).
   * It carries on from where it was armed, so everything since is still
   * scanned for a reason to stop, this answer's own effects included.
   */
  private resolveAllResumedBy(seat: PlayerId, action: Action): number | null {
    const state = this.seatFor(seat);
    const asked = state.resolveAllAsked;
    state.resolveAllAsked = null;
    if (asked === null || asked.at !== this.game.events.length) return null;
    return action.type === "choose-modes" && action.forAll === true ? asked.from : null;
  }

  private refuseIfGuided(seat: PlayerId, request: Action | "pass-turn" | "auto-pass"): void {
    const refused = this.guide?.refuses(this, seat, request) ?? null;
    if (refused !== null) throw new Error(refused);
  }

  /** Carries the game on after `RoomOptions.guide` has stopped holding it. */
  resume(): void {
    this.settle();
  }

  /**
   * "I've finished showing frame `seq`." Recorded per seat and used purely
   * to pace bots (see the class comment) — never to gate anything a human
   * does, and deliberately not counted as activity for idle reaping, since
   * it's automatic client traffic rather than someone playing.
   */
  ack(connection: Connection, seq: number): void {
    const seat = this.seats.find((s) => s.connection === connection);
    if (seat === undefined) return;
    seat.acksFrames = true;
    if (seq > seat.ackedSeq) seat.ackedSeq = seq;
    this.tryOpenGate();
  }

  /**
   * Marks `connection`'s seat to auto-pass its own priority windows for the
   * rest of the current turn (never another seat's), stopping early if this
   * seat is asked for a real decision — including the turn's own `end` step,
   * which is a real priority window like any other, not a special stop. If
   * something happens that they'd want to respond to (see
   * {@link interruptSince}), it pauses until the stack is clear again.
   */
  requestPassTurn(connection: Connection): void {
    const player = this.seatOf(connection);
    if (player === null) throw new Error("claim a seat before acting");
    this.refuseIfGuided(player, "pass-turn");
    const seat = this.seatFor(player);
    seat.autoPassUntil = { kind: "rest-of-turn", turn: this.game.state.turn.number, restarts: this.game.state.restarts ?? 0 };
    seat.autoPassFrom = this.game.events.length;
    seat.autoPassPausedAt = null;
    seat.stoppedAt = stepKey(this.game.state);
    seat.combatHeldAt = this.momentKey();
    this.settle();
  }

  /**
   * Toggles `connection`'s seat auto-passing its own priority windows clean
   * through an opponent's turn too, stopping only once it's this seat's own
   * turn again (or a real decision comes up), and pausing while something it
   * would want to respond to plays out. A second call while already armed,
   * paused or not, cancels it instead of re-arming it.
   */
  requestAutoPass(connection: Connection): void {
    const player = this.seatOf(connection);
    if (player === null) throw new Error("claim a seat before acting");
    const seat = this.seatFor(player);
    const cancelling = seat.autoPassUntil !== null;
    if (!cancelling) this.refuseIfGuided(player, "auto-pass");
    seat.autoPassUntil = cancelling
      ? null
      : { kind: "next-own-turn", afterTurn: this.game.state.turn.number, restarts: this.game.state.restarts ?? 0 };
    seat.autoPassFrom = cancelling ? null : this.game.events.length;
    seat.autoPassPausedAt = null;
    if (!cancelling) seat.stoppedAt = stepKey(this.game.state);
    if (!cancelling) seat.combatHeldAt = this.momentKey();
    this.settle();
  }

  /** Whether `player` has an auto-pass armed, paused or not. */
  isAutoPassing(player: PlayerId): boolean {
    return this.seatFor(player).autoPassUntil !== null;
  }

  /** Whether `player`'s armed auto-pass is paused while an interruption plays
   * out (see {@link Seat.autoPassPausedAt}). */
  isAutoPassPaused(player: PlayerId): boolean {
    return this.seatFor(player).autoPassPausedAt !== null;
  }

  /** Whether `player`'s seat skips its mana-only priority windows
   * (`PassSettings.skipManaOnly`). */
  isSkippingManaOnly(player: PlayerId): boolean {
    return this.seatFor(player).pass.skipManaOnly !== false;
  }

  /** `connection`'s seat's passing preferences (`PassSettings`), checked
   * field by field since they come straight off the wire. */
  setPassSettings(connection: Connection, settings: PassSettings): void {
    const player = this.seatOf(connection);
    if (player === null) throw new Error("claim a seat before acting");
    const steps = (list: unknown): Step[] =>
      Array.isArray(list) ? list.filter((s): s is Step => STOPPABLE_STEPS.has(s as Step)) : [];
    this.passBy(this.seatFor(player), {
      passToMain: settings?.passToMain === true,
      passThroughCombat: settings?.passThroughCombat === true,
      orderTriggers:
        settings?.orderTriggers === true ? true : settings?.orderTriggers === "when-it-matters" ? "when-it-matters" : false,
      skipManaOnly: settings?.skipManaOnly !== false,
      skipAbilityOnly: settings?.skipAbilityOnly !== false,
      stops: { mine: steps(settings?.stops?.mine), theirs: steps(settings?.stops?.theirs) },
    });
    this.settle();
  }

  /** `seat` passes by `pass` from here on. */
  private passBy(seat: Seat, pass: PassSettings): void {
    seat.pass = pass;
    // The engine asks; a bot standing in for the seat answers with the
    // engine's own order. The one setting here the game itself reads, so the
    // one that is an input: sent only when it changes anything.
    const on: TriggerOrderSetting = pass.orderTriggers ?? false;
    if (triggerOrderSetting(this.game.state, seat.player) !== on) {
      this.act({ kind: "orders-own-triggers", player: seat.player, on }, "person");
    }
  }

  /**
   * `connection`'s standing preference for `object`, a permanent its seat
   * controls (the right-click menu; the engine's `PermanentPreference`). A
   * setting the game reads, so an input like the trigger-order setting, made
   * at any time; one for an object it doesn't control does nothing.
   */
  setPermanentPreference(connection: Connection, object: ObjectId, setting: PermanentPreferenceSetting): void {
    const player = this.seatOf(connection);
    if (player === null) throw new Error("claim a seat before acting");
    if (this.frozen || this.stopped !== null) throw new Error("the game isn't being played");
    const clean: PermanentPreferenceSetting = {
      ...(typeof setting?.resolutionPriority === "number" && Number.isFinite(setting.resolutionPriority)
        ? { resolutionPriority: Math.max(0, Math.min(99, Math.floor(setting.resolutionPriority))) }
        : {}),
      ...(typeof setting?.protectFromAutoPay === "boolean" ? { protectFromAutoPay: setting.protectFromAutoPay } : {}),
    };
    this.act({ kind: "permanent-preference", player, object, setting: clean }, "person");
    this.settle();
  }

  /**
   * What paying for each of `legals` would use (the engine's
   * `paymentPreview`), for the client to show as one is hovered; `null` for
   * one that isn't among `connection`'s seat's offers now. Each is played on
   * a copy, so the game is untouched, and remembered until the game changes
   * (`previewMemo`): a hand swept twice, or asked for again by another tab of
   * the same seat, costs nothing the second time. At most
   * `MAX_PREVIEWS_ASKED` are answered; the rest are `null`.
   */
  paymentPreviewsFor(connection: Connection, legals: readonly LegalAction[]): (PaymentPreview | null)[] {
    const seat = this.seatOf(connection);
    if (seat === null || !Array.isArray(legals)) return [];
    const version = `${this.version}:${this.game.state.eventSeq}`;
    if (this.previewMemo.version !== version) this.previewMemo = { version, offers: new Map(), previews: new Map() };
    const memo = this.previewMemo;
    let offers = memo.offers.get(seat);
    if (offers === undefined) {
      offers = new Set(this.actionsFor(seat).map((offer) => JSON.stringify(offer)));
      memo.offers.set(seat, offers);
    }
    const asked = askedPlayer(this.game.state) ?? seat;
    return legals.map((legal, i) => {
      if (i >= MAX_PREVIEWS_ASKED) return null;
      const key = JSON.stringify(legal);
      if (!offers.has(key)) return null;
      const memoKey = `${seat}:${key}`;
      const known = memo.previews.get(memoKey);
      if (known !== undefined) return known;
      const preview = paymentPreview(this.game, asked, legal);
      memo.previews.set(memoKey, preview);
      return preview;
    });
  }

  /** Counted at every change to the game (`gameChanged`): what the payment
   * previews are remembered against. */
  private version = 0;
  private gameChanged(): void {
    this.version += 1;
  }
  /** The payment previews worked out since the game last changed, by seat and
   * offer, and each seat's offers as text to check a request against. */
  private previewMemo: {
    readonly version: string;
    readonly offers: Map<PlayerId, Set<string>>;
    readonly previews: Map<string, PaymentPreview | null>;
  } = { version: "", offers: new Map(), previews: new Map() };

  /** Whether this turn is `seat`'s to play: its own, or the active player's it
   * controls (rule 723.5), for the settings that read "my turn". */
  private playsActiveTurn(seat: Seat, state: GameState): boolean {
    return decidingPlayer(state, activePlayerOf(state)) === seat.player;
  }

  /** Whether `seat` should keep the window it's in for a stop it flagged —
   * the first window of a flagged step only (see `Seat.stoppedAt`). Marks the
   * step as held, so ask only where the answer is acted on. */
  private holdsForStop(seat: Seat, state: GameState): boolean {
    const own = this.playsActiveTurn(seat, state);
    const flagged = (own ? seat.pass.stops.mine : seat.pass.stops.theirs).includes(state.turn.step);
    const key = stepKey(state);
    if (!flagged || seat.stoppedAt === key) return false;
    seat.stoppedAt = key;
    return true;
  }

  /**
   * Whether `holder` keeps this window for the combat in it: blockers are
   * declared, nothing is on the stack, and something they could cast or
   * activate bears on the combat or on another player's board
   * (`Game.canChangeCombat`). Kept as a stop is, against auto-pass and the
   * preferences, once for each moment (`Seat.combatHeldAt`): a Pass turn
   * pressed there passes it, and a window that comes after something was done
   * in the step is held again. The user, 2026-12-19: the window passed with
   * Agent Phil Coulson's ability up, and an unblocked attacker dealt one
   * damage less than it could have.
   */
  private holdsForCombat(seat: Seat, state: GameState, holder: PlayerId): boolean {
    if (state.turn.step !== "declare-blockers" || state.zones.shared.stack.length > 0) return false;
    const moment = this.momentKey();
    if (seat.combatHeldAt === moment) return false;
    const attacked = state.zones.shared.battlefield.some((id) => {
      const object = state.objects[id];
      return object !== undefined && object.attacking !== null;
    });
    if (!attacked || !this.game.canChangeCombat(holder)) return false;
    seat.combatHeldAt = moment;
    return true;
  }

  /** This moment of the game, for `Seat.combatHeldAt`: its step, and how many
   * events it has had. */
  private momentKey(): string {
    return `${stepKey(this.game.state)}#${this.game.events.length}`;
  }

  /** Whether `seat`'s standing preferences pass this window: an empty stack,
   * and either its own upkeep or draw under "pass to main", or a combat step
   * under "pass through combat" — unless the holder is being attacked. Those
   * combat windows are the ones an instant or an ability is for, so they are
   * kept as `skipAbilityOnly` keeps them: in a kept game (CHH2A, 2026-11-29)
   * an attack paused the player's auto-pass, and "pass through combat" then
   * passed the window anyway, Ephemerate in hand with the mana for it. A
   * window with nothing to do in it still passes (`forcedPass`, the mana-only
   * skip), which `autoAdvanceHumanSeat` asks first. */
  private passesByPreference(seat: Seat, state: GameState): boolean {
    if (state.zones.shared.stack.length > 0) return false;
    const step = state.turn.step;
    if (seat.pass.passToMain && this.playsActiveTurn(seat, state) && (step === "upkeep" || step === "draw")) {
      return true;
    }
    const holder = state.priority.holder ?? seat.player;
    return seat.pass.passThroughCombat && COMBAT_STEPS.has(step) && !this.isBeingAttacked(state, holder);
  }

  /**
   * "Resolve all": pass `connection`'s seat's priority until the stack has
   * drained. A one-shot, so calling it again simply re-arms it.
   *
   * Arming it is all this does — the work happens in
   * {@link autoAdvanceHumanSeat}, which is already the one place that
   * decides whether a human seat's window passes itself. Doing it here
   * instead would mean a second loop that resolves the stack without the
   * frame gate, and bot moves would stop being paced.
   */
  requestResolveAll(connection: Connection): void {
    const player = this.seatOf(connection);
    if (player === null) throw new Error("claim a seat before acting");
    // Nothing on the stack: there is nothing to resolve, and arming would
    // silently pass this seat's next real window.
    if (this.game.state.zones.shared.stack.length === 0) return;
    this.seatFor(player).resolveAllFrom = this.game.events.length;
    this.settle();
  }

  /**
   * Why `seat`'s resolve-all should stop, or `null` to keep going: the shared
   * "anything real happened" scan, plus resolve-all's own successful ending —
   * the stack running out, which is what it was armed to wait for.
   */
  private resolveAllStop(seat: Seat, state: GameState): string | null {
    const from = seat.resolveAllFrom;
    if (from === null) return null;
    if (state.zones.shared.stack.length === 0) return "stack empty";
    return this.interruptSince(seat, state, from);
  }

  /** Whether an attacking creature is aimed at `player`, or at a
   * planeswalker or battle they control (rule 506.2's defending player). */
  private isBeingAttacked(state: GameState, player: PlayerId): boolean {
    return state.zones.shared.battlefield.some((id) => {
      const defender = state.objects[id]?.attacking ?? null;
      if (defender === null) return false;
      return defender === player || state.objects[defender as ObjectId]?.controller === player;
    });
  }

  /**
   * Why a seat's standing fast-forward should stop, or `null` to carry on.
   *
   * Everything that counts as "something real" is an event, so this is a scan
   * of what has been emitted since the fast-forward was armed. Deliberately
   * generous about stopping: the cost of stopping early is one extra click,
   * and the cost of not stopping is passing by something the player wanted to
   * respond to.
   *
   * Shared by the two features that pass a human seat's priority for it —
   * "resolve all" (a one-shot, which adds the stack emptying as its ending)
   * and auto-pass (which has its own turn-boundary ending). One rule, so the
   * two can't drift apart.
   */
  private interruptSince(seat: Seat, state: GameState, from: number): string | null {
    const events = this.game.events;
    const budget = { left: AFFECTS_PER_SCAN };
    for (let index = from; index < events.length; index += 1) {
      const event = events[index];
      // An opponent's spell or activation that would affect this seat or its
      // board when it resolves — targeted or not, a Wrath as much as a Bolt
      // (the user, 2026-11-11: "auto pass should be paused whenever a
      // spell/ability would affect you or your board"). A creature cast or a
      // tutor passes by. Their triggered abilities too (the user, the same
      // day): a drain, an edict on entering, a "each opponent discards".
      if (event.type === "spell-cast" && event.player !== seat.player) {
        if (this.affects(index, event.object, seat.player, budget)) return "an opponent's spell would affect you";
      }
      if (event.type === "ability-activated" && event.player !== seat.player && event.ability !== undefined) {
        if (this.affects(index, event.ability, seat.player, budget)) return "an opponent's ability would affect you";
      }
      if (event.type === "ability-triggered" && event.controller !== seat.player) {
        if (this.affects(index, event.object, seat.player, budget)) return "an opponent's trigger would affect you";
      }
      // Something of this seat's is being pointed at, by anyone but them.
      if (
        event.type === "object-targeted" &&
        event.by !== seat.player &&
        state.objects[event.object]?.owner === seat.player
      ) {
        return "something you control became a target";
      }
      // ...or has left the battlefield. `owner` rather than `controller`,
      // because `moveObject` has already reset control to the owner by the
      // time this event is read — which also means a permanent this seat had
      // *stolen* leaving doesn't stop it. Acceptable: the card wasn't theirs.
      if (
        event.type === "permanent-left-battlefield" &&
        state.objects[event.object]?.owner === seat.player
      ) {
        return "a permanent you own left the battlefield";
      }
      if (event.type === "player-lost") return "a player lost";
      // An attacker pointed at this seat, or at a planeswalker it controls.
      // Mostly redundant: being attacked normally raises a `declare-blockers`
      // decision for the defender, which stops a fast-forward on its own. It
      // matters for the defender who has *no* eligible blocker — they are
      // skipped and never asked (`promptNextBlockerDeclaration`), and they
      // are precisely the seat with the most reason to want a window before
      // damage. `controller`, not `owner`: the planeswalker being attacked is
      // still on the battlefield, so control is live and is what rule 506.2
      // means by the defending player.
      if (event.type === "attacker-declared") {
        const defender = event.defender;
        if (defender === seat.player) return "you are being attacked";
        if (state.objects[defender as ObjectId]?.controller === seat.player) {
          return "a planeswalker you control is being attacked";
        }
      }
    }
    return null;
  }

  /**
   * Whether the spell or ability an event at `index` put on the stack would
   * affect `player` (`wouldAffectPlayer`), asked once and remembered: the
   * scan above re-reads every event since it was armed at each window. Read
   * while the object is still on the stack — every player gets priority
   * before it resolves — and `false` once it has gone unasked. Past the
   * scan's `budget` of new questions (a Mesmeric Orb's thirty triggers, each
   * a copy of the game) the answer is "yes, pause": one click, where thirty
   * copies would hold the room up for seconds.
   */
  private affects(index: number, object: ObjectId, player: PlayerId, budget: { left: number }): boolean {
    const key = `${index}:${object}:${player}`;
    const known = this.affectsSeen.get(key);
    if (known !== undefined) return known;
    if (!this.game.state.zones.shared.stack.includes(object)) return false;
    if (budget.left <= 0) return true;
    budget.left -= 1;
    const verdict = wouldAffectPlayer(this.game.state, cardRegistry(), object, player) ?? false;
    this.affectsSeen.set(key, verdict);
    return verdict;
  }

  /**
   * The bot seat (if any) that still owes a decision for `awaiting` right
   * now. Mulligan is answered in parallel (`awaiting.hands`, not a single
   * `awaiting.player` pointer — every seat still in `hands` may act) so it's
   * checked seat-by-seat; every other `awaiting` kind has one decider.
   */
  private nextBotDecider(awaiting: AwaitingDecision): PlayerId | null {
    if (awaiting.kind === "mulligan") {
      const stillDeciding = Object.keys(awaiting.hands) as PlayerId[];
      return stillDeciding.find((p) => this.bots.has(p) && this.answers(p)) ?? null;
    }
    const answering = answeringPlayer(this.game.state, awaiting.player);
    return this.bots.has(answering) && this.answers(answering) ? answering : null;
  }

  /** The bot seat that owes the game its next action right now, if any —
   * whether that's a raised decision or simply holding priority. A bot
   * controlling another player answers for them; a bot controlled by a person
   * doesn't. */
  private currentBotActor(): PlayerId | null {
    const s = this.game.state;
    if (s.result.over) return null;
    if (s.awaiting !== null) return this.nextBotDecider(s.awaiting);
    const holder = s.priority.holder;
    if (holder === null) return null;
    const answering = answeringPlayer(s, holder);
    // In a copy, a bot's seat is played by the one copy that answers for it.
    return this.bots.has(answering) && this.answers(answering) ? answering : null;
  }

  /** What `seat` may do right now: the decision put to whichever player it's
   * answering for (rule 723.5), its own or another's, whose name the actions
   * carry. Nothing while someone else answers for it. */
  actionsFor(seat: PlayerId): readonly LegalAction[] {
    const asked = askedPlayer(this.game.state);
    const legal =
      asked === null
        ? this.game.offersFor(seat)
        : answeringPlayer(this.game.state, asked) === seat
          ? this.game.offersFor(asked)
          : [];
    return this.guide === null ? legal : this.guide.offers(this, seat, legal);
  }

  /**
   * What `seat`'s bot would do right now.
   *
   * **Asking costs something, and asking twice is a bug.** `act` is a
   * controller's decision entry point, not a pure function of the board:
   * v1 counts activations in it (and the retired v3 walked a turn plan
   * through it), advancing that state whether or not the caller uses the
   * answer. This used to be asked once to decide whether the move was worth
   * pacing and again when it was time to make it — which quietly consumed
   * v3's plan two entries at a time until it ran out and passed every turn
   * for the rest of the game, and double-counted v1's per-turn activation
   * cap. `settle` now asks once and carries the answer (see the `eventSeq`
   * check there).
   */
  private botAction(seat: PlayerId): Action {
    const bot = this.bots.get(seat);
    if (bot === undefined) throw new Error(`no bot on seat ${seat}`);
    // `Game`'s own controller view — the one the bot tools, benches and
    // scenarios decide with. A view built here had only `legalActions`, so
    // everything a bot works out by trying a move first (`legalActionsAfter`:
    // the land that casts a spell this turn, paying for a shock land, a cast
    // payoff first) did nothing in a real room: a captured Sol Ring stayed in
    // hand behind a tapped Woodland Cemetery (2026-10-04).
    // Another player's decision, if it's making theirs (rule 723.5): asked as
    // them, of what stands in for them, and captured for nobody.
    const askedPlayerNow = askedPlayer(this.game.state) ?? seat;
    const forAnother = askedPlayerNow !== seat;
    const view: ControllerView = this.game.controllerView(askedPlayerNow);
    // Captured only where there was a choice: a window where passing and
    // tapping for mana are all there is teaches nothing.
    const captured =
      this.captures !== null && !forAnother && !this.game.isDeadForMana(seat)
        ? this.captures.before(this.game.state)
        : null;
    this.searchTrace = [];
    const asked = performance.now();
    const action = forAnother ? standInFor(bot, askedPlayerNow).act(view) : bot.act(view);
    const took = performance.now() - asked;
    decisionRecorder?.record(Math.max(1, Math.round(took * 1000)));
    const audit = "lastDecision" in bot ? ((bot as { lastDecision: DecisionAudit | null }).lastDecision ?? null) : null;
    if (took > decisionTotals.maxMs) decisionTotals.maxMs = Math.round(took);
    if (took > BOT_DECISION_BUDGET_MS) {
      decisionTotals.overBudget += 1;
      if (took > 2 * BOT_DECISION_BUDGET_MS) decisionTotals.overTwiceBudget += 1;
      // One line a slow decision, with what says why: the board's size and
      // which search it was.
      const { turn, zones } = this.game.state;
      console.warn(
        `[bot] slow decision: ${Math.round(took)} ms (budget ${BOT_DECISION_BUDGET_MS}), seat ${seat}, ` +
          `turn ${turn.number} ${turn.step}, ${zones.shared.battlefield.length} permanents, ` +
          `${zones.shared.stack.length} on the stack; ` +
          (audit === null
            ? "no search recorded"
            : `${audit.kind} via ${audit.via}, ${audit.simulations} simulation(s) in ${Math.round(audit.ms)} ms` +
              `${audit.expired ? ", expired" : ""}${audit.cut ? ", cut" : ""}`),
      );
    }
    if (captured !== null) {
      this.captures?.record(seat, captured, action, { audit, trace: this.searchTrace });
    }
    this.searchTrace = [];
    this.lastAudit = audit;
    return action;
  }

  /** Synthesizes and dispatches `seat`'s bot decision in-process — no
   * `Connection` involved, unlike a human seat's `dispatch`. */
  private dispatchForBot(seat: PlayerId): void {
    this.dispatchBotMove(seat, this.botAction(seat));
  }

  /**
   * Dispatches a move `seat`'s bot decided. One the engine refuses — the
   * legal-action list and the action's own check disagreeing, as over a
   * convoke payment on deckblitz.net, 2026-11-10 — is logged and replaced by
   * a plain answer (passing priority, or the stand-in's answer to a
   * decision), so the game carries on. A refusal changes nothing, so it's
   * told from an engine error by the event log standing where it was; a
   * throw after the game moved, or from the fallback too, goes on to
   * `settle`'s catch (or the gate's), which stops this room alone.
   */
  private dispatchBotMove(seat: PlayerId, move: Action): void {
    const eventsBefore = this.game.events.length;
    const seqBefore = this.game.state.eventSeq;
    this.botMove = this.lastAudit;
    this.lastAudit = null;
    try {
      this.act({ kind: "action", action: move });
    } catch (error) {
      if (this.game.events.length !== eventsBefore || this.game.state.eventSeq !== seqBefore) throw error;
      const { turn } = this.game.state;
      console.error(
        `room ${this.id}: the engine refused a bot's move (seat ${seat}, turn ${turn.number} ${turn.step}): ` +
          `${error instanceof Error ? error.message : String(error)}; the move: ${JSON.stringify(move)}`,
      );
      const fallback = this.fallbackMove(seat);
      // The same move again would only be refused again.
      if (JSON.stringify(fallback) === JSON.stringify(move)) throw error;
      // The stand-in's answer, not the search's.
      this.botMove = null;
      this.act({ kind: "action", action: fallback });
    } finally {
      this.botMove = undefined;
    }
    this.lastActivityAt = Date.now();
  }

  /** What stands in for a bot's move the engine refused: the stand-in's
   * answer to a pending decision, else passing priority. */
  private fallbackMove(seat: PlayerId): Action {
    const state = this.game.state;
    const asked = askedPlayer(state) ?? seat;
    if (state.awaiting === null) return { type: "pass-priority", player: state.priority.holder ?? asked };
    const bot = this.bots.get(seat);
    if (bot === undefined) throw new Error(`no bot on seat ${seat}`);
    return standInFor(bot, asked).act(this.game.controllerView(asked));
  }

  /** Has `seat`'s auto-pass condition been reached? Clears it if so. */
  private clearAutoPassIfDone(seat: Seat, state: GameState): boolean {
    const until = seat.autoPassUntil;
    if (until === null) return false;
    const isMyTurnNow = this.playsActiveTurn(seat, state);
    const done =
      // The game restarted (rule 727): what was asked of the old one is over.
      until.restarts !== (state.restarts ?? 0) ||
      (until.kind === "rest-of-turn"
        ? // That turn only: the next may be another this seat plays (rule 723).
          !isMyTurnNow || state.turn.number !== until.turn
        : isMyTurnNow && state.turn.number > until.afterTurn);
    if (done) {
      seat.autoPassUntil = null;
      seat.autoPassFrom = null;
      seat.autoPassPausedAt = null;
    }
    return done;
  }

  /**
   * Resumes `seat`'s paused auto-pass once the stack is clear, at a priority
   * window *after* the one it paused in. Not the same window: an attack
   * pauses it with the stack already empty, and resuming there would pass the
   * very window the attack earned. "After" is "anything has happened since",
   * which a pass by this seat always is. The scan restarts from here, so
   * nothing that happened during the pause (the interruption itself, or what
   * the seat did in answer to it) can pause it again. Called only from the
   * priority branch of `autoAdvanceHumanSeat`, never from a decision; see the
   * note there.
   */
  private resumeAutoPassIfClear(seat: Seat, state: GameState): void {
    const pausedAt = seat.autoPassPausedAt;
    if (pausedAt === null) return;
    if (state.zones.shared.stack.length > 0) return;
    if (this.game.events.length <= pausedAt) return;
    seat.autoPassPausedAt = null;
    seat.autoPassFrom = this.game.events.length;
  }

  /** Is `seat`'s auto-pass armed and actually passing — not off, and not
   * paused for an interruption? */
  private autoPassRunning(seat: Seat): boolean {
    return seat.autoPassUntil !== null && seat.autoPassPausedAt === null;
  }

  /**
   * One human-seat auto-advance at the current stopping point: a plain
   * priority window with no other legal option skips itself for *any* seat
   * (there's no real choice to take away); a seat that opted in to skipping
   * mana-only windows also skips one where tapping for mana is the only
   * other option; a seat with an active auto-pass skips its own non-empty
   * windows too, until that condition clears. Returns whether it dispatched
   * something — i.e. whether the caller should look again.
   */
  private autoAdvanceHumanSeat(s: GameState): boolean {
    // A copy makes nothing for a seat that isn't its own: whatever this
    // window or decision gets, the copy that answers for it sends.
    const asked = s.awaiting !== null ? s.awaiting.player : s.priority.holder;
    if (asked !== null && !this.answers(answeringPlayer(s, asked))) return false;
    if (s.awaiting !== null) {
      // A zone choice with only one answer — every card shown taken (Dark
      // Confidant's revealed card into the hand) — is answered for the seat
      // rather than opening a picker with nothing to pick (`forcedZoneChoice`).
      const forced = forcedZoneChoice(s);
      if (forced !== null) {
        this.act({ kind: "action", action: { type: "choose-from-zone", ...forced } });
        return true;
      }
      // Whoever answers for them passes by their own settings (rule 723.5).
      const seat = this.seatFor(answeringPlayer(s, s.awaiting.player));
      // No resuming here, only at a priority window. A decision owed while
      // paused is usually the interruption's own consequence (an edict's
      // sacrifice, asked once the edict has left the stack). Resuming before
      // it would restart the scan ahead of the answer, and the permanent the
      // seat then sacrifices would pause it all over again.
      const wasActive = this.autoPassRunning(seat);
      const justCleared = this.clearAutoPassIfDone(seat, s);
      // Whether this seat's auto-pass is still running is room policy; what
      // a skippable decision's answer *is* belongs to the decision, so the
      // room asks rather than restating it. Only `attackers` answers.
      // A stop on this step (declare attackers, say) keeps the decision too.
      const skip =
        wasActive && !justCleared && !this.holdsForStop(seat, s)
          ? autoAnswerFor(s.awaiting, s.awaiting.player, this.game.legalActions(s.awaiting.player))
          : null;
      if (skip !== null) {
        this.act({ kind: "action", action: skip });
        return true;
      }
      // A decision owed by the resolving seat is exactly what "stops on
      // anything real" means, so a pending resolve-all ends here rather than
      // surviving to pass the window after it — unless the answer is "the
      // same for all of them", which `dispatch` reads this back for.
      if (seat.resolveAllFrom !== null) {
        seat.resolveAllAsked = { from: seat.resolveAllFrom, at: this.game.events.length };
      }
      seat.resolveAllFrom = null;
      return false; // a real decision, or this seat's auto-pass just ran out
    }

    const holder = s.priority.holder;
    if (holder === null) return false;
    const seat = this.seatFor(answeringPlayer(s, holder));
    this.resumeAutoPassIfClear(seat, s);
    const wasActive = this.autoPassRunning(seat);
    const justCleared = this.clearAutoPassIfDone(seat, s);

    // What a person could do: a bot is never offered paying its last life.
    const legal = this.bots.has(seat.player) ? this.game.legalActions(holder) : this.game.offersFor(holder);
    // A tutorial asking the player to pass keeps an empty-stack window for
    // them even with nothing in it (`RoomOptions.holdsPriority`).
    const kept =
      this.holdsPriority !== null && s.zones.shared.stack.length === 0 && this.holdsPriority(this, holder);
    // What the seat is offered, which a tutorial may have cut down to the pass:
    // a window with nothing else in it passes itself, whatever the settings.
    const offered = this.guide === null ? legal : this.guide.offers(this, holder, legal);
    const forcedPass = !kept && offered.length === 1 && offered[0].kind === "pass-priority";
    // A seat playing another's turn is spared its own windows with nothing in
    // them, whatever it likes on its own: each would turn the table back to its
    // seat and away again.
    const playingAnother = holder === seat.player && playersControlledBy(s, holder).length > 0;
    const manaOnlyAndSkipping =
      !kept && (seat.pass.skipManaOnly !== false || playingAnother) && this.game.isDeadForMana(holder);
    // All there is to do is use a permanent's ability (a fetch land), nothing
    // is on the stack, and it isn't the seat's own main phase, where that
    // window is the one it plays in: passed too (`PassSettings.skipAbilityOnly`)
    // — one such land stopped the game at nearly every step of every turn.
    // A stop on the step keeps the window (`held`, below).
    const ownMain =
      s.turnOrder[s.turn.activePlayerIndex] === holder &&
      (s.turn.step === "precombat-main" || s.turn.step === "postcombat-main");
    const abilitiesOnlyAndSkipping =
      !kept &&
      seat.pass.skipAbilityOnly !== false &&
      s.zones.shared.stack.length === 0 &&
      !ownMain &&
      // Being attacked is no spell on the stack, but it is the moment such an
      // ability is for (the user, 2026-11-11): those combat windows are kept.
      !this.isBeingAttacked(s, holder) &&
      this.game.isDeadButForAbilities(holder) &&
      // A window with nothing but mana abilities is `skipManaOnly`'s to pass
      // or keep (a player holding priority with mana up, to bluff).
      !this.game.isDeadForMana(holder);

    // A one-shot resolve-all: keep passing while the stack drains, and
    // disarm the moment anything real happens (including the stack running
    // out, which is the successful ending).
    let resolvingStack = false;
    if (seat.resolveAllFrom !== null) {
      const stop = this.resolveAllStop(seat, s);
      if (stop === null) resolvingStack = true;
      else seat.resolveAllFrom = null;
    }

    // Auto-pass stops on the same "something real happened" scan — an
    // opponent casting into it, or an attack aimed here — but only *pauses*:
    // it stays armed, the seat gets its windows back to respond in, and
    // `resumeAutoPassIfClear` picks it back up once the stack is empty again.
    // It used to disarm outright, which left the player re-arming it after
    // every opponent spell for the rest of the turn. Pausing for a single
    // window would be worse than either (you'd answer the spell and lose the
    // turn straight back), which is why the pause lasts until the stack
    // clears and not one window.
    let interrupted = false;
    if (wasActive && !justCleared && seat.autoPassFrom !== null) {
      if (this.interruptSince(seat, s, seat.autoPassFrom) !== null) {
        interrupted = true;
        seat.autoPassPausedAt = this.game.events.length;
      }
    }

    // A stop holds this window against auto-pass and the preferences — not
    // against a window with nothing to do in it, nor a resolve-all.
    // So does a combat the holder could change, once blockers are declared
    // (`holdsForCombat`).
    const stopped = !forcedPass && !manaOnlyAndSkipping && !resolvingStack && this.holdsForStop(seat, s);
    const held = stopped || (!forcedPass && !resolvingStack && this.holdsForCombat(seat, s, holder));
    if (
      forcedPass ||
      manaOnlyAndSkipping ||
      resolvingStack ||
      (!held && abilitiesOnlyAndSkipping) ||
      (!held && this.passesByPreference(seat, s)) ||
      // `interrupted` guards this disjunct **and only this one**, which is the
      // non-obvious part. A window whose only legal action is passing — or,
      // for a seat that opted in, tapping for mana — has nothing to respond
      // *with*, so stopping the player there would buy them no decision and
      // turn every opponent spell into a dead click. Being interrupted still
      // pauses auto-pass above; it just doesn't hold up a window that was
      // going to pass itself anyway.
      (wasActive && !justCleared && !interrupted && !held)
    ) {
      this.act({ kind: "action", action: { type: "pass-priority", player: holder } });
      return true;
    }
    return false; // a real choice for whoever holds it
  }

  /**
   * Advances the game one settled state at a time, stopping at the first
   * thing a human has to answer — or, in `"realtime"` pacing, at each bot
   * action, which is published as its own frame and then held behind the
   * frame gate (see the class comment). Publishes exactly one frame before it
   * returns — unless it used up its slice (`SETTLE_SLICE_MS`) on bots'
   * passes, when it carries on from a timer and publishes there. One
   * `advanceUntil` hop at a time (never the cascading `autoSettle`) so a
   * just-reached stopping point can never be jumped over mid-cascade.
   *
   * A settle asked for while one is waiting to resume simply runs now in its
   * place: the loop keeps nothing between hops but the game, so starting it
   * early is the same as resuming it.
   */
  private settle(stepsLeft = SETTLE_BUDGET): void {
    if (this.stopped !== null) return;
    this.cancelResume();
    try {
      this.settleNow(stepsLeft);
    } catch (error) {
      this.stop(error);
    }
  }

  private cancelResume(): void {
    if (this.resumeHandle === null) return;
    this.timers.clearTimeout(this.resumeHandle);
    this.resumeHandle = null;
  }

  /**
   * The engine threw while advancing the game: an engine bug, or a loop it
   * gave up on (`ADVANCE_BUDGET` — loops it recognises end in a draw, rule
   * 104.4b, or are stopped, 732.3). A
   * bot's move runs from a timer, where nothing else would catch this and
   * the whole server — every room — would go down with it. Instead this room
   * alone stops: no more moves, the bots' timers cleared, and one last frame
   * saying why, for every seat to show.
   */
  private stop(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`room ${this.id}: the game stopped on an engine error`, error);
    this.stopped = message;
    this.cancelResume();
    this.dropGate();
    try {
      this.publish();
    } catch (again) {
      // The board itself may be what's broken; the log has both.
      console.error(`room ${this.id}: couldn't publish the stopped game either`, again);
    }
  }

  private settleNow(stepsLeft: number): void {
    if (this.frozen) {
      this.publish();
      return;
    }
    // A bot move is already parked on the gate; it will resume the loop
    // itself once the clients have caught up. Whatever got us here (a human
    // answering a parallel mulligan, a seat arming auto-pass) still deserves
    // to be shown right away, and publishing extends the gate's wait to that
    // newer frame, which is exactly right.
    if (this.gate !== null) {
      this.publish();
      return;
    }

    // Passes don't stop the loop (no frame, no gate), so it can run on for a
    // whole stretch of bots' empty steps: past the slice, the rest goes to a
    // timer, which lets every other room and message in first.
    const sliceEnds = this.pacing === "immediate" ? Infinity : performance.now() + this.settleSliceMs;
    const yielded = (stepsUsed: number): boolean => {
      if (performance.now() < sliceEnds) return false;
      const rest = stepsLeft - stepsUsed;
      this.resumeHandle = this.timers.setTimeout(() => {
        this.resumeHandle = null;
        this.settle(rest);
      }, 0);
      return true;
    };

    for (let i = 0; i < stepsLeft; i += 1) {
      this.game.advanceUntil(isSettled);
      this.gameChanged();
      const s = this.game.state;
      if (s.result.over) break;

      if (this.pacing !== "immediate" && this.resolvedUnshown()) {
        this.publish();
        this.holdForClients(() => this.settle());
        return;
      }
      // Something went on the stack since the last frame: show it there
      // before anyone passes it into resolving. Held for its animation, not
      // the bot-speed pause — it's what's about to happen, not a move.
      if (this.pacing !== "immediate" && this.stackArrivalUnshown()) {
        this.publish();
        this.holdForClients(() => this.settle(), false);
        return;
      }
      // A creature attacking or blocking that no frame has shown: show that
      // board, its arrows drawn, before anyone passes the combat on into
      // damage. Held the same way, for its animation only.
      if (this.pacing !== "immediate" && this.combatUnshown()) {
        this.publish();
        this.holdForClients(() => this.settle(), false);
        return;
      }
      // A card the player is reading: everything that has happened is shown
      // above, and nothing more happens behind it. `resume` carries on.
      if (this.guide?.holds(this) === true) break;

      const bot = this.currentBotActor();
      if (bot !== null) {
        if (this.pacing === "immediate") {
          this.dispatchForBot(bot);
          continue;
        }
        // Asked exactly once for this move, then carried through the wait —
        // see `botAction` for what asking twice cost.
        const move = this.botAction(bot);
        // A bot's combat damage assignment is bookkeeping too: nothing shows
        // until the damage is dealt, after every attacker's is in — a frame
        // and a bot-speed pause each made a hundred attacking tokens, each
        // blocked, take over a minute and a half (the user, 2026-10-22).
        if (this.game.isDeadForMana(bot) || move.type === "pass-priority" || move.type === "assign-combat-damage") {
          // Nothing here a spectator could watch: passing priority, or
          // tapping for mana that casting would have tapped anyway. Spending
          // a frame and a think-time beat on these is worse than pointless —
          // it puts dead time *between* a spell being cast and that spell
          // resolving, which is exactly the gap that makes a creature seem to
          // appear well after its own play animation finished. Whatever the
          // move lets through lands in the next frame and is paced there.
          //
          // `isDeadForMana` short-circuits before `move` is read, but the bot
          // has already been asked either way, so dispatching `move` rather
          // than asking again is both correct and free.
          this.dispatchBotMove(bot, move);
          if (yielded(i + 1)) return;
          continue;
        }
        // Show the board this bot is about to act on, then let the clients
        // finish playing it before the bot touches anything.
        const decidedAt = this.game.state.eventSeq;
        this.publish();
        this.holdForClients(() => {
          // The game may have moved on while we waited (a human answering the
          // other half of a parallel mulligan, say). If it did, the move was
          // decided against a board that no longer exists and has to be
          // re-derived; if it didn't — the overwhelmingly common case — the
          // answer we already have is the right one, and asking again would
          // advance the bot's own state a second time.
          //
          // This runs from the gate's timer or a client's ack, outside
          // `settle`'s catch: a throw here once took the whole shard down
          // (2026-11-10), so it stops the room as one inside `settle` does.
          try {
            const stillUp = this.currentBotActor();
            if (stillUp === bot && this.game.state.eventSeq === decidedAt) {
              this.dispatchBotMove(bot, move);
            } else if (stillUp !== null) {
              this.dispatchForBot(stillUp);
            }
          } catch (error) {
            this.stop(error);
            return;
          }
          this.settle();
        });
        return;
      }

      if (this.autoAdvanceHumanSeat(s)) {
        if (yielded(i + 1)) return;
        continue;
      }
      break;
    }
    this.publish();
  }

  /** Parks `run` until every acking seat has reported finishing the current
   * frame and the bot think-time floor has elapsed, whichever is later —
   * with `FRAME_ACK_TIMEOUT_MS` as a backstop for a seat that has gone
   * quiet. */
  private holdForClients(run: () => void, linger = true): void {
    const gate: FrameGate = {
      run,
      linger,
      minElapsed: false,
      minHandle: null,
      timeoutHandle: null,
      lingerHandle: null,
      timedOut: false,
    };
    this.gate = gate;
    gate.minHandle = this.timers.setTimeout(() => {
      gate.minHandle = null;
      gate.minElapsed = true;
      this.tryOpenGate();
    }, BOT_MIN_THINK_MS);
    // Only worth arming if the floor above didn't already carry us straight
    // through the gate (a fake immediate clock in tests does exactly that).
    if (this.gate === gate) {
      gate.timeoutHandle = this.timers.setTimeout(() => {
        gate.timeoutHandle = null;
        // Paused: stop waiting on the quiet seat, but keep waiting on the
        // pause (see tryOpenGate).
        if (this.botsPaused) {
          gate.timedOut = true;
          this.tryOpenGate();
          return;
        }
        this.openGate();
      }, FRAME_ACK_TIMEOUT_MS);
    }
  }

  /** Every seat that gates (connected, and has acked at least once) has
   * reported finishing the frame we're currently showing. */
  private everyoneCaughtUp(): boolean {
    return this.seats.every(
      (s) => s.connection === null || !s.acksFrames || s.ackedSeq >= this.seq,
    );
  }

  private tryOpenGate(): void {
    const gate = this.gate;
    if (gate === null || !gate.minElapsed) return;
    if (!gate.timedOut && !this.everyoneCaughtUp()) return;
    if (this.botsPaused) {
      if (this.stepsAllowed === 0) return;
      // A step is the host asking for this move now: no bot-speed pause.
      this.stepsAllowed -= 1;
      this.openGate();
      return;
    }
    if (gate.lingerHandle !== null) return; // already pausing
    const linger = gate.linger ? BOT_LINGER_MS[this.botSpeed] : 0;
    if (linger === 0) {
      this.openGate();
      return;
    }
    // Everyone has seen the move; the ack timeout has done its job, and
    // shouldn't cut the pause short.
    if (gate.timeoutHandle !== null) {
      this.timers.clearTimeout(gate.timeoutHandle);
      gate.timeoutHandle = null;
    }
    gate.lingerHandle = this.timers.setTimeout(() => {
      gate.lingerHandle = null;
      this.openGate();
    }, linger);
  }

  private openGate(): void {
    const gate = this.gate;
    if (gate === null) return;
    this.gate = null;
    if (gate.minHandle !== null) this.timers.clearTimeout(gate.minHandle);
    if (gate.timeoutHandle !== null) this.timers.clearTimeout(gate.timeoutHandle);
    if (gate.lingerHandle !== null) this.timers.clearTimeout(gate.lingerHandle);
    gate.run();
  }

  /** Numbers and hands out the next frame. The single path to a `state`
   * push — `room-service.ts` turns one of these into one message per connected
   * seat — so every seat always sees the same frame under the same `seq`. */
  publish(): void {
    if (this.copy?.quiet?.() === true) {
      this.unpublished = true;
      return;
    }
    this.unpublished = false;
    if (this.game.state.result.over) this.handOverRecord("over");
    this.onPublish?.(this);
    this.seq += 1;
    this.markShown();
    this.onUpdate(this);
  }

  /** The board as it stands is what the clients have been (or are being)
   * shown: what the "unshown" checks measure the next one against. */
  private markShown(): void {
    this.eventsAtPublish = this.game.events.length;
    this.stackAtPublish = [...this.game.state.zones.shared.stack];
    this.copyKeysAtPublish = new Map(
      this.stackAtPublish.map((id) => {
        const object = this.game.state.objects[id];
        return [id, object === undefined ? null : stackCopyKey(object)] as const;
      }),
    );
    this.combatAtPublish = this.combatPairs();
  }

  /**
   * A resolve-all is draining the stack and something has left it since the
   * last frame. `settle()` then shows that board and waits for the clients
   * before the next object resolves, the way it waits after a bot's move, so
   * the stack comes down one object at a time instead of vanishing in a
   * single frame. Counted in resolutions rather than stack depth: a spell
   * whose resolving puts a trigger on the stack leaves the depth unchanged.
   */
  /**
   * Something has gone on the stack since the last frame showed it. Without
   * a frame of its own, an object put on the stack and passed into resolving
   * inside one `settle()` — a trigger nobody had a response to — was never
   * drawn there: it appeared and resolved in one frame, so its leaving had
   * no entry to animate. Measured on seeded precon games, these frames cost
   * about 1-4% more watching time, once they skip the bot-speed pause.
   */
  private stackArrivalUnshown(): boolean {
    if (!this.showStackArrivals) return false;
    const shown = new Set(this.stackAtPublish);
    return this.game.state.zones.shared.stack.some((id) => !shown.has(id));
  }

  /**
   * Each attack and block on the battlefield, as `attacker->defender` and
   * `blocker->attacker` keys: what the client's arrows are drawn from
   * (`ArrowLayer` reads them off the board, not off events).
   */
  private combatPairs(): Set<string> {
    const state = this.game.state;
    const pairs = new Set<string>();
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined) continue;
      if (object.attacking !== null) pairs.add(`a:${id}->${object.attacking}`);
      if (object.blocking !== null) pairs.add(`b:${id}->${object.blocking}`);
      // The rest of a band it blocks (rule 702.22h).
      for (const also of object.blockingAlso ?? []) pairs.add(`b:${id}->${also}`);
    }
    return pairs;
  }

  /**
   * An attack or a block is on the battlefield that no frame has shown yet:
   * declared, or a creature put onto it attacking. The client draws combat's
   * arrows from the board it shows, and plays a frame's combat damage over
   * the board before that frame. So when nobody was asked anything between
   * the declaration and the damage — the defender with nothing to block
   * with, every window passing itself — both landed in one frame, the hits
   * played over a board with no attack on it, and the arrow showing who was
   * attacking whom came after the damage, or never (a user report,
   * 2026-10-12). Declaring attackers and blockers is always followed by a
   * priority window before damage (rules 508.2, 509.2), which is where
   * `settle()` stops to show it.
   */
  private combatUnshown(): boolean {
    for (const pair of this.combatPairs()) if (!this.combatAtPublish.has(pair)) return true;
    return false;
  }

  private resolvedUnshown(): boolean {
    if (!this.seats.some((seat) => seat.resolveAllFrom !== null)) return false;
    const events = this.game.events;
    // A run of copies of one ability (`stackCopyKey`: Mesmeric Orb's trigger
    // for each of sixty permanents that untapped) resolves as one frame: shown
    // once the run is over, not once a copy — sixty held frames took over three
    // minutes (`client/scripts/orb-timing.mjs`). Anything else that resolved
    // shows at once, as before.
    let run: string | null | undefined;
    for (let i = this.eventsAtPublish; i < events.length; i += 1) {
      const event = events[i];
      const type = event.type;
      if (
        type === "spell-resolved" ||
        type === "ability-resolved" ||
        type === "spell-countered" ||
        type === "spell-fizzled"
      ) {
        const key = type === "ability-resolved" ? (this.copyKeysAtPublish.get(event.object) ?? null) : null;
        if (key === null || (run !== undefined && run !== key)) return true;
        run = key;
      }
    }
    if (run === undefined || run === null) return false;
    const stack = this.game.state.zones.shared.stack;
    const top = stack.length > 0 ? this.game.state.objects[stack[stack.length - 1]] : undefined;
    return top === undefined || stackCopyKey(top) !== run;
  }

  disconnect(connection: Connection): void {
    this.host.drop(connection);
    this.detach(connection);
  }

  /** Takes `connection` off every seat it sits in but `keep`, each left held
   * for its token as a dropped player's is. */
  private detach(connection: Connection, keep?: Seat): void {
    let any = false;
    for (const seat of this.seats) {
      if (seat.connection !== connection || seat === keep) continue;
      seat.connection = null;
      seat.acksFrames = false;
      any = true;
    }
    // Whoever just dropped may have been the seat the gate was waiting on.
    if (any) this.tryOpenGate();
  }

  /** Drops any parked bot move and its timers — for a room being reaped, so
   * nothing keeps firing against a game nobody is watching. */
  dispose(): void {
    this.handOverRecord("left");
    this.cancelResume();
    const gate = this.gate;
    if (gate === null) return;
    this.gate = null;
    if (gate.minHandle !== null) this.timers.clearTimeout(gate.minHandle);
    if (gate.timeoutHandle !== null) this.timers.clearTimeout(gate.timeoutHandle);
    if (gate.lingerHandle !== null) this.timers.clearTimeout(gate.lingerHandle);
  }

  /** Every currently-connected seat, for pushing each its own redacted view. */
  connectedSeats(): { readonly seat: PlayerId; readonly connection: Connection }[] {
    const out: { seat: PlayerId; connection: Connection }[] = [];
    for (const seat of this.seats) {
      if (seat.connection !== null) out.push({ seat: seat.player, connection: seat.connection });
    }
    return out;
  }
}
