/**
 * The room protocol: every message a client device and the room server send
 * each other, as JSON over one WebSocket per connection.
 *
 * This is the contract itself, imported by both sides rather than restated
 * on each. It used to be two hand-synced copies (`server/src/protocol.ts`
 * and `client/src/net/protocol.ts`) on the reasoning that a Node package and
 * a browser bundle can't share a module — but nothing here survives
 * compilation, so there was never anything to share *at runtime* to begin
 * with, and both workspaces already depend on `engine`.
 */

import type {
  Action,
  ArtManifestEntry,
  AttractionDeckEntry,
  CommanderColors,
  GameConfig,
  LegalAction,
  ObjectId,
  PaymentPreview,
  PermanentPreferenceSetting,
  PlayerId,
  PlayerView,
  Step,
  TriggerOrderSetting,
} from "engine";
import type { BuilderInfo, ScenarioSpec } from "./scenario.js";
import type { TutorialInfo } from "./tutorial.js";

/**
 * A player's standing priority-passing preferences — their own, kept on
 * their device and sent whenever they change (`set-pass-settings`). The
 * server does the passing (`Room.autoAdvanceHumanSeat`); none of them passes
 * a window with something on the stack, or answers a decision.
 */
export interface PassSettings {
  /** On your own turn, pass the upkeep and draw steps' windows. */
  readonly passToMain: boolean;
  /** Pass every combat step's window, on any turn. Declaring attackers and
   * blockers is still asked, and a player being attacked keeps their combat
   * windows where they have something to do in them. With blockers declared,
   * so does anyone who could change the combat (see `skipAbilityOnly`). */
  readonly passThroughCombat: boolean;
  /** Order your own simultaneous triggers (rule 603.3b, the engine's
   * `order-triggers` decision) rather than leave it to the engine:
   * `"when-it-matters"` only where the engine's order can't settle it.
   * Absent from a client older than the setting: off. */
  readonly orderTriggers?: TriggerOrderSetting;
  /** Skip your own priority windows where the only legal thing to do is tap
   * for mana, same as one with no options at all. On unless turned off —
   * absent (a client older than the setting) is on too. Off is for a player
   * who wants to hold priority with mana up, to bluff an instant. */
  readonly skipManaOnly?: boolean;
  /** Skip your priority windows where all you could do, beyond tapping for
   * mana, is activate an ability of a permanent you have out (a fetch land,
   * a utility land): with nothing on the stack, and not your own main
   * phases, where such a window is the one you play in. A stop on the step
   * keeps it. On unless turned off — absent is on too. One such land used to
   * stop the game at nearly every step of every player's turn.
   *
   * None of these settings, nor Auto-pass or Pass Turn armed earlier, passes
   * the declare-blockers window of a player who could change the combat: a
   * spell or ability that bears on the damage dealt or on another player's
   * board (the engine's `Game.canChangeCombat`) keeps it, as a stop would. */
  readonly skipAbilityOnly?: boolean;
  /** Steps whose first priority window you keep whatever passes it
   * otherwise (these settings, Auto-pass, Pass Turn) — on your own turns
   * (`mine`) and on everyone else's (`theirs`). */
  readonly stops: { readonly mine: readonly Step[]; readonly theirs: readonly Step[] };
}

/** A deck as it travels over the wire — `claim-seat`, `add-bot`, and
 * `set-bot-deck` all carry one of these. `name` is a display label only (the
 * client's local deck name, or a starter deck's name); nothing server-side
 * keys off it. */
export interface WireDeck {
  readonly cards: readonly string[];
  /** One or two commanders: two for a Partner pair, or a commander and its
   * Background (rule 903.3c). */
  readonly commanders?: readonly string[];
  /** The colour chosen for a commander that says "If ~ is your commander,
   * choose a color before the game begins" (rule 903.4b — Clara Oswald, The
   * Prismatic Piper), by its name: `DeckList.commanderColors`. Chosen as the
   * deck is built. Absent, the server reads it off the deck's cards where
   * they settle it (`settleCommanderColors`). */
  readonly commanderColors?: CommanderColors;
  readonly name?: string;
  /** Which printing of each card this deck brings, keyed by card name — a
   * Scryfall card id (or any reference `CardDefinition.art` accepts). Purely
   * cosmetic; it rides through to `DeckList.printings` so every device in
   * the room draws the art its owner chose. Absent for a deck built before
   * the picker existed, or one that never left a card's default printing. */
  readonly printings?: Readonly<Record<string, string>>;
  /** The deck's sideboard (rule 100.4): cards outside the game (400.11a),
   * which a wish can bring in, or one revealed as a companion (103.2b) —
   * `DeckList.sideboard`. At most fifteen (100.4a), which the server refuses
   * past. With `commanders` only companions count (903.5e: Commander games use
   * no sideboards; 702.139d): the game leaves out the rest. Absent means none. */
  readonly sideboard?: readonly string[];
  /** The deck's Attraction deck (rule 717.2), apart from `cards`:
   * `DeckList.attractions`, each a card name or a name and the collector
   * number of the printing whose lit numbers it brings (717.1: two printings
   * of one Attraction light different numbers). The server refuses an entry
   * that isn't an Attraction it knows, or a printing the card hasn't; the
   * deck's size and singleton rules (717.2a) are the Commander-legal check's.
   * A bot's seat plays without one. Absent means none. */
  readonly attractions?: readonly AttractionDeckEntry[];
  /** The sticker sheets the deck brings (rule 123.2a), by name:
   * `DeckList.stickerSheets`, three of which are dealt as the game starts.
   * The server refuses a name that isn't a sheet, or one twice; that there
   * are ten is the Commander-legal check's. A bot's seat brings none of its
   * own. Absent, a deck with a card that puts stickers brings every sheet. */
  readonly stickerSheets?: readonly string[];
}

/** A commander as the seat board shows it. */
export interface SeatCommander {
  readonly name: string;
  readonly printing: string | null;
}

export interface SeatStatus {
  readonly player: PlayerId;
  /** Someone has claimed this seat (has a `clientToken` on file), regardless
   * of whether their connection is currently up. */
  readonly claimed: boolean;
  /** Whether the claiming connection is live right now. Only meaningful
   * when `claimed` — an unclaimed seat is never `online`. */
  readonly online: boolean;
  /** The claimer's chosen name, or `null` to fall back to the seat's own
   * label ("Alice", "Bob", ...). */
  readonly displayName: string | null;
  /** A bot is playing this seat. A bot's own seat is never `claimed` or
   * `online`. A person's seat a bot plays for them is both `isBot` and
   * `claimed`: one they handed over (`bot-takeover`), or one a stand-in bot
   * plays while they're away from a game dealt without them. `claimed` and
   * not `online` is a person's seat nobody is connected to, whether or not a
   * bot plays it meanwhile: what another device may take over
   * (`claim-seat`'s `takeover`). */
  readonly isBot: boolean;
  /** The deck this seat is bringing, so every device in the room (not just
   * this seat's own) can show it on the seat-picker screen — `null` before a
   * `PendingRoom` seat has resolved one (never true once `claimed` or
   * `isBot`, both of which always resolve a deck immediately). Once the game
   * is under way, the deck the seat is playing: the seats are still shown
   * then, to a page that opened the game's link with no seat in it (always
   * `null` there before 2026-12-10, which drew four blank boxes). Its
   * commanders are the ones the game was dealt, and `null` is left for a
   * seat of a board built by hand that has neither a name nor a commander. */
  readonly deck: {
    readonly name: string;
    /** Its commanders — none, one, or a Partner pair — each with the printing
     * the deck brings for it, if that isn't the default. Only the commanders,
     * since they're all the seat board draws; the whole printings map travels
     * with the deck itself. */
    readonly commanders: readonly SeatCommander[];
  } | null;
  /** This seat has signaled it's ready to start (`set-ready`) — a bot seat
   * is always ready, since there's no human decision to wait on. The room
   * only promotes once every seat is ready (`start-game`), not the instant
   * the last seat is filled — see `PendingRoom.allReady`. Always `true` once
   * the room is promoted to a real `Room` (the concept is behind us by
   * then). */
  readonly ready: boolean;
  /** This seat's connection currently holds the host role (see `HostRole`).
   * `false` for every seat when the host hasn't claimed one. */
  readonly isHost: boolean;
  /** Why this seat's deck isn't Commander-legal (the first reason
   * `validateCommanderDeck` gives), or `null` when it is — or there's no
   * deck, or the room is promoted. What `RoomSettings.commanderLegalOnly`
   * refuses. */
  readonly deckProblem: string | null;
}

/**
 * How long a room lets a bot's move sit on screen before the next one — a
 * pause on top of waiting for every client to finish animating it. Set by the
 * host (`set-bot-speed`); `"normal"` by default.
 */
export type BotSpeed = "fast" | "normal" | "slow";

/**
 * The host's choices for the game a waiting room will start, set before it
 * starts (`set-room-settings`) and shown to everyone in the room. Bot speed
 * is its own setting (`set-bot-speed`), since it stays adjustable mid-game.
 */
export interface RoomSettings {
  /** Each player's starting life total: 40 by default (rule 903.7), and
   * 1-999 (the server's check). */
  readonly startingLife: number;
  /** Who takes the first turn: `"random"` — the highroll, a seat drawn at
   * random as the game starts — or the seat the host picked. Back to
   * `"random"` if that seat is removed. */
  readonly firstPlayer: "random" | PlayerId;
  /** Only Commander-legal decks may play (`validateCommanderDeck`: 100
   * cards, singleton, within the commanders' colour identity, …): a seat
   * can't ready up with one that isn't, and turning this on un-readies any
   * such seat. Off by default — any deck the server can build is welcome. */
  readonly commanderLegalOnly: boolean;
  /** A house rule: how many times over the game each player may take the
   * game back to the start of a recent turn (the `take-back` message, the
   * engine's `take-back.ts`). 0, the default, is off; a whole number up to
   * 99, or `"unlimited"`. */
  readonly takeBacks: number | "unlimited";
  /** Planechase (rule 901): planes everyone plays on, turned up from one
   * planar deck the table shares, and a planar die to roll. `"official"`
   * deals the planes and phenomena of the printed Planechase cards, `"all"`
   * the playtest ones too. `"off"` by default. */
  readonly planechase: "off" | "official" | "all";
  /** The seed the game is dealt from (`GameConfig.seed`, which decides
   * every shuffle): `null`, the default, is a fresh random one as the game
   * starts; a whole number from 0 to 4294967295 — the "seed N" of a game
   * log's first line — deals the same shuffles that game had. The starting
   * player is still `firstPlayer`'s, and a rematch deals a fresh seed. */
  readonly seed: number | null;
}

export type ClientMessage =
  | {
      readonly type: "create-room";
      /** How many seats the room should open with (2-4). Defaults to 2, which
       * is what the client sends — the table is sized on the seat board now
       * (`add-seat`/`remove-seat`), where you can see what a seat is. Kept as
       * a parameter for scripts and tests that want a 3-4 player room in one
       * step. */
      readonly players?: number;
      /** A secret the creating client keeps and presents on `join-room` to be
       * this room's host (see `HostRole`). Omitted means nobody is bound as
       * host, and the role falls to the first connected human seat. */
      readonly hostToken?: string;
      /** A game with other people in it, saved by one of them, to play on:
       * its waiting room has that game's seats, and starting it deals every
       * device the saved state. Answered with the seat of whoever saved it. */
      readonly saved?: SavedTable;
    }
  | {
      readonly type: "join-room";
      readonly roomId: string;
      /** The token from this room's `create-room`, if this client created it
       * — binds this connection as the host. */
      readonly hostToken?: string;
    }
  | {
      /** Watch this room without a seat — what a full table offers instead
       * of one. The waiting room's seat board, then every frame of its game
       * as a `state` with `spectating: true`: no hand, no actions. Leaving
       * (`leave-room`) or closing the connection stops it. */
      readonly type: "spectate-room";
      readonly roomId: string;
    }
  | {
      /** This seat's priority-passing preferences (`PassSettings`). */
      readonly type: "set-pass-settings";
      readonly roomId: string;
      readonly settings: PassSettings;
    }
  | {
      /** This seat's standing preference for `object`, a permanent it
       * controls (the right-click menu; the engine's `PermanentPreference`):
       * the fields given replace its own. Ignored where `object` isn't one. */
      readonly type: "set-permanent-preference";
      readonly roomId: string;
      readonly object: ObjectId;
      readonly setting: PermanentPreferenceSetting;
    }
  | {
      /** What paying for each of `actions`, this seat's offers, would use
       * (the engine's `paymentPreview`), shown as one is hovered: the hovered
       * one alone first, then the rest of a hand or a menu in one go.
       * Answered with `pay-preview` and the same `key`, the previews in the
       * same order; nothing changes in the game. */
      readonly type: "pay-preview";
      readonly roomId: string;
      readonly key: string;
      readonly actions: readonly LegalAction[];
    }
  | {
      /** This connection's player concedes (rule 104.3a): they lose and
       * leave the game, and go on watching. A decision they owe is answered
       * by a bot first. Not during the opening hands. */
      readonly type: "concede";
      readonly roomId: string;
    }
  | {
      /** This connection's player spends one of their take-backs (the house
       * rule, `RoomSettings.takeBacks`): the game goes back to the start of
       * turn `turn` (one of the view's `takeBacks.turns`: the turn in
       * progress or one of the few before it), for everyone, at once. Refused
       * where the game allows none, they have none left, or that start isn't
       * one they can go back to. */
      readonly type: "take-back";
      readonly roomId: string;
      readonly turn: number;
    }
  | {
      /** Hands this connection's seat to a bot (`on`), or takes it back. The
       * player keeps watching; their own actions are refused meanwhile. */
      readonly type: "bot-takeover";
      readonly roomId: string;
      readonly on: boolean;
    }
  | {
      /** Takes a seat in a waiting room without naming one: the token's own
       * seat if it holds one, else the first open seat, else a seat added
       * for it while the table has fewer than four (`PendingRoom.takeSeat`).
       * Un-readied. The `room-joined` that follows says which seat
       * (`seat`). What a device sends on arriving in a waiting room. */
      readonly type: "take-seat";
      readonly roomId: string;
      readonly clientToken: string;
      readonly displayName?: string;
      readonly deck?: WireDeck;
    }
  | {
      readonly type: "claim-seat";
      readonly roomId: string;
      readonly seat: PlayerId;
      /** Persisted client-side (e.g. localStorage) so a refresh reclaims the same seat. */
      readonly clientToken: string;
      /** Omit to keep whatever name (if any) this seat already had — e.g. a
       * silent reconnect shouldn't blank out a name chosen earlier. */
      readonly displayName?: string;
      /** The deck to seed this seat with (built or picked in the client's
       * deck builder). Omitted — including a silent reconnect, which
       * shouldn't re-deal a fresh deck onto an already-seated player — falls
       * back to this seat's positional starter deck (`server/src/decks.ts`).
       * Only meaningful the first time a seat is claimed: the room's `Game`
       * doesn't exist yet at that point (see `PendingRoom`), so there's
       * nothing here to re-deal even if a later reconnect omitted it. */
      readonly deck?: WireDeck;
      /** Sets this seat's ready state as part of the same claim — lets the
       * seat-picker's "Ready" button claim-and-ready in one round trip the
       * first time a seat is filled. Omitted leaves `ready` at whatever it
       * already was (`false` for a brand new seat). A reclaim that also
       * changes `deck` is rejected while the seat is currently ready — see
       * `PendingRoom.claimSeat`; un-ready first (`set-ready`). */
      readonly ready?: boolean;
      /** Takes over a seat of a game under way that is held for a player
       * nobody is connected to (their phone died, they came back in another
       * browser): the seat's token becomes this `clientToken`, so the device
       * that held it can't take it back by the old one. Asked on the
       * player's own confirm, never by a page itself (`Room.takeOverSeat`).
       * Refused while a connection is in the seat; a waiting room's seats
       * aren't taken this way (the flag is ignored there). */
      readonly takeover?: boolean;
    }
  | {
      /** Fills an open seat with a basic heuristic bot instead of a human.
       * Host only. Omitted
       * `deck` falls back to that seat's positional starter deck, same as an
       * omitted `deck` on `claim-seat`. */
      readonly type: "add-bot";
      readonly roomId: string;
      readonly seat: PlayerId;
      readonly deck?: WireDeck;
      /** The bot's name: a waiting room's game moved into this tab keeps the
       * names its bots had there (`client/src/lobby/localStart.ts`). Omitted,
       * one is chosen to fit its deck. */
      readonly displayName?: string;
    }
  | {
      /** Changes which deck an already-bot-filled seat is bringing — only
       * meaningful before the room's `Game` exists (a `PendingRoom`); once
       * promoted, decks are baked into the game and can't change. Host only. */
      readonly type: "set-bot-deck";
      readonly roomId: string;
      readonly seat: PlayerId;
      readonly deck: WireDeck;
    }
  | {
      /** Adds one more seat to a room that hasn't started yet — the seat
       * board's "Add seat" tile. How big the table is used to be answered on
       * the landing page, before anyone had seen a seat; it's asked here
       * instead, where the seats are visible and a wrong guess costs one
       * click to fix. Rejected once the table is full (four seats). Host only. */
      readonly type: "add-seat";
      readonly roomId: string;
    }
  | {
      /** Drops a seat from a room that hasn't started yet. Rejected below two
       * seats, and for a seat a human has claimed — that player leaving is
       * theirs to do. Host only. */
      readonly type: "remove-seat";
      readonly roomId: string;
      readonly seat: PlayerId;
    }
  | {
      /** Makes a waiting room a full table of bots in one go — the seat
       * board's "Fill with bots": every seat nobody holds gets a bot, and
       * seats are added up to four, each with one. `decks` are dealt to them
       * in seat order (the client sends one per bot, all of one strength); a
       * bot past the end plays its seat's positional starter, as an
       * `add-bot` with no deck does. All or nothing: a deck refused, or a
       * table with no seat left to fill, changes nothing. Host only. */
      readonly type: "fill-bots";
      readonly roomId: string;
      readonly decks?: readonly WireDeck[];
    }
  | {
      /** Toggles the caller's own already-claimed seat between ready and not
       * — the seat-picker's "Ready"/"Un-ready" button once a deck's already
       * locked in. Only valid before the room's game exists. */
      readonly type: "set-ready";
      readonly roomId: string;
      readonly ready: boolean;
    }
  | {
      /** Walks back out of a room that hasn't started yet — the seat board's
       * Back button. Frees the caller's seat, if it holds one, so the table
       * isn't left waiting on someone who has gone, and stops sending them
       * the waiting room. A host token is kept: the creator rejoining by the
       * code is the host again. Only valid before the room's game exists. */
      readonly type: "leave-room";
      readonly roomId: string;
    }
  | {
      /** Explicitly starts the game once every seat is filled (bot or
       * claimed) and every human seat has readied up. Host only. Rejected
       * while any seat still isn't ready. */
      readonly type: "start-game";
      readonly roomId: string;
    }
  | {
      /** Deals a new game into this room once its game is over, under the
       * same code: the same seats, players, decks and settings, a fresh
       * shuffle and (unless the host picked who goes first) a fresh
       * highroll. Everyone at the table is carried into it, with no seat
       * board in between; the new game's frames carry the next `game`
       * number. Host only, and only in a room whose frames say
       * `canRematch`. */
      readonly type: "rematch";
      readonly roomId: string;
      /** The host's "Restart game": deal it even though the game in
       * progress isn't over, which is otherwise refused (a rematch belongs
       * after a result, and a stray one mid-game would throw a game away). */
      readonly restart?: true;
    }
  | {
      /** Sets how fast this room's bots play. Host only; allowed before and
       * during the game, and takes effect from the next bot move. */
      readonly type: "set-bot-speed";
      readonly roomId: string;
      readonly speed: BotSpeed;
    }
  | {
      /** Changes some of the waiting room's `RoomSettings`; what's left out
       * stays as it was. Host only, and only before the game starts. */
      readonly type: "set-room-settings";
      readonly roomId: string;
      readonly settings: Partial<RoomSettings>;
    }
  | {
      /** Pauses or resumes this room's bots. Host only, and only once the
       * game is running. While paused no bot moves on (nor does a resolve-all
       * resolve its next object) until resumed, or stepped. */
      readonly type: "set-bots-paused";
      readonly roomId: string;
      readonly paused: boolean;
    }
  | {
      /** While the bots are paused, lets exactly one held move go. Host only. */
      readonly type: "step-bots";
      readonly roomId: string;
    }
  | {
      readonly type: "dispatch";
      readonly roomId: string;
      readonly action: Action;
    }
  | {
      /**
       * Auto-pass this seat's own priority windows for the rest of the
       * current turn — never another seat's. Stops early if this seat is
       * asked for a real decision (blockers, a discard, a damage split).
       */
      readonly type: "pass-turn";
      readonly roomId: string;
    }
  | {
      /**
       * Toggles auto-passing this seat's own priority windows clean through
       * an opponent's turn too, stopping only once it's this seat's own turn
       * again (or a real decision comes up). Calling it again while already
       * active cancels it.
       */
      readonly type: "auto-pass";
      readonly roomId: string;
    }
  | {
       /**
        * Pass this seat's priority repeatedly until the stack has drained —
        * a trigger-heavy turn otherwise asks for priority between every
        * object on it.
        *
        * **One-shot, not a mode**, which is what separates it from the three
        * above: it arms, the stack empties, and it disarms itself. Nothing is
        * remembered for the next stack.
        *
        * It stops the moment anything real happens rather than only when the
        * stack is empty — this seat being asked for a decision, an opponent
        * casting or activating into the window, a permanent this seat owns
        * leaving the battlefield, or anything of this seat's becoming a
        * target. It only ever passes *this* seat's priority; other seats
        * still pass their own, so on a table of humans it drains only as
        * fast as everyone else lets it.
        */
      readonly type: "resolve-all";
      readonly roomId: string;
    }
  | {
      /**
       * "I have finished showing frame `seq`" — sent once this client has
       * played out that push's animations and put its board on screen. The
       * room holds a bot's next move until every acking seat has caught up
       * (see `Room`'s frame gate), which is what keeps a bot from playing
       * three cards while the first one is still flying across the table.
       *
       * Seats that never ack simply don't participate in the gate, so an
       * older or headless client can't deadlock a room; a seat that acks and
       * then stalls is covered by the gate's own timeout instead.
       */
      readonly type: "ack";
      readonly roomId: string;
      readonly seq: number;
    }
  | {
      /**
       * "I keep the event log myself": from now on this connection's `state`
       * frames carry only the events it hasn't been sent yet (see the
       * message's `eventsFrom`). Sent once, as the socket opens. A connection
       * that never sends it — a client older than it, a script — goes on
       * getting the whole log in every frame.
       */
      readonly type: "event-deltas";
    }
  | {
      /**
       * "My event log doesn't line up with this frame's `eventsFrom`" — a
       * frame this client couldn't use. The server answers with the current
       * frame again, to this connection alone and under the same `seq`,
       * carrying the whole log (`eventsFrom: 0`). Nothing is answered for a
       * room with no game, or one the connection neither sits in nor watches.
       */
      readonly type: "resync";
      readonly roomId: string;
    }
  // --- capture (a server started with `--capture` only; see the `state`
  // message's `capture`) -----------------------------------------------------
  | {
      /** The room's recent bot decisions, to pick a blunder from. Answered
       * with `capture-list`. Host only. */
      readonly type: "capture-list";
      readonly roomId: string;
    }
  | {
      /** Everything the bot could have done at one of them. Answered with
       * `capture-options`. Host only. */
      readonly type: "capture-options";
      readonly roomId: string;
      readonly id: number;
    }
  | {
      /** Saves decision `id` as a training scenario: the right answer is
       * option `expect`, or anything but what the bot did. Answered with
       * `capture-saved`. Host only. */
      readonly type: "capture-save";
      readonly roomId: string;
      readonly id: number;
      readonly expect: number | "not-this";
      readonly note: string;
      readonly name?: string;
    }
  | {
      /** Files a bug report: the game as it stands, with what went wrong.
       * Answered with `capture-saved`. Host only. */
      readonly type: "capture-report";
      readonly roomId: string;
      readonly title: string;
      readonly description: string;
      /** A photo of what went wrong, as a PNG, JPEG, GIF or WebP data URL. */
      readonly image?: string;
    }
  // --- the scenario builder (a server started with `--builder` only; see
  // `scenario.ts` and the `state` message's `builder`) ------------------------
  | {
      /** Opens a scenario builder room, the creator its host and first seat.
       * Answered with `room-created`; the client then joins and claims a
       * seat as for any room. */
      readonly type: "builder-create";
      readonly hostToken: string;
    }
  | {
      /** Replaces the scenario being built and rebuilds the board from it.
       * Host only, while building. */
      readonly type: "builder-update";
      readonly roomId: string;
      readonly spec: ScenarioSpec;
    }
  | {
      /** Starts play from the scenario: a real game, bots in the seats it
       * names. Host only, while building. */
      readonly type: "builder-start";
      readonly roomId: string;
    }
  | {
      /** Back to building, from the scenario play started from. Host only,
       * while playing. */
      readonly type: "builder-stop";
      readonly roomId: string;
    }
  | {
      /** Back to building, from the game as it stands now. Host only, while
       * playing. */
      readonly type: "builder-snapshot";
      readonly roomId: string;
    }
  | {
      /** Moves this connection to another seat — any seat no one else holds
       * and no bot plays — so a developer can act for every side. */
      readonly type: "builder-seat";
      readonly roomId: string;
      readonly seat: PlayerId;
    }
  // --- tutorial rooms (any server; see `tutorial.ts` and the `state`
  // message's `tutorial`) -----------------------------------------------------
  | {
      /** Opens a tutorial room on lesson `lesson`'s first board, against its
       * scripted opponent. Answered with `room-created`, whose `seat` is the
       * seat kept for the creator: the client joins (presenting `hostToken`)
       * and claims it as for any room. An unknown lesson is refused. */
      readonly type: "tutorial-create";
      readonly lesson: string;
      /** As `create-room`'s: binds the creator as the room's host on
       * `join-room`, which is who may press Next and Retry. */
      readonly hostToken?: string;
    }
  | {
      /** The player pressed Next on a coach card whose `advance` is
       * `"next"`. Host only; refused on a `"goal"` card. */
      readonly type: "tutorial-next";
      readonly roomId: string;
      /** The id of the card the Next was pressed on, so a double click (or a
       * stale card) can't skip the one after it. */
      readonly step: string;
    }
  | {
      /** Rewinds the lesson to the start of its current chapter: the board as
       * it stood then, the chapter's goals undone. Host only. */
      readonly type: "tutorial-retry";
      readonly roomId: string;
    }
  | {
      /**
       * "I can hold a copy of a game": this connection's page can run a room
       * of its own (`docs/plans/replicated-rooms.md`), on the build it names.
       * Sent once the page's worker has the card pool loaded, and again on
       * each new connection. A waiting room whose every member said so, with
       * one build between them, starts as a **table** (`table-start`) and not
       * as a game on the server.
       */
      readonly type: "table-capable";
      /** The page's build: copies of one game must run the same engine. An
       * empty one takes the word back (the page's worker failed). */
      readonly build: string;
      /** Not yet, but shortly: the page has started loading what a copy
       * needs (the card pool, a few seconds on a slow machine) and will say
       * `table-capable` again without this when it has. A game started in
       * the meantime waits a few seconds for it, where it would otherwise
       * start on the server for want of this one page's word. */
      readonly soon?: true;
    }
  | {
      /**
       * One input this device made at a table, to take its place in the
       * order.
       *
       * `after` is where the device takes the log to end once its own inputs
       * still on their way are in: how many inputs it has seen put in order,
       * plus how many of its own it has sent since (`mine`). The server takes
       * the input only if the log does end there **and** its last `mine`
       * entries are this device's — so that after one of a run of inputs is
       * refused, a later one of the run can't be taken on the strength of
       * the count alone, someone else's input standing where the refused one
       * would have. Otherwise it answers `table-refused`. The device applied
       * the input to its own copy when it made it, and undoes it then.
       *
       * `after: null` is an input that may land anywhere: one made out of
       * turn (a concession, a setting, an opening-hand decision, which every
       * player makes at once). The device has *not* applied it; every device,
       * the sender too, applies it where the order puts it. Never refused.
       *
       * `game` is the game it was made in (`TableRecipe.gameNumber`). One
       * still on its way when a rematch is dealt belongs to a game that is
       * gone: the server drops it, with no answer, rather than put it in the
       * new game's order.
       */
      readonly type: "table-input";
      readonly roomId: string;
      readonly game?: number;
      /** Which of this device's copies made it: a number the device picks
       * afresh each time it is dealt one. Sent back with a refusal, so a
       * copy dealt since doesn't take a refusal of the last one's input for
       * its own. */
      readonly copy?: number;
      readonly after: number | null;
      /** How many of the entries just before `after` the device counts as its
       * own, sent and not yet confirmed. 0 if absent. */
      readonly mine?: number;
      readonly input: RoomInput;
    }
  | {
      /**
       * Back at a table, or arriving at one: a reload, a dropped connection,
       * someone coming to watch. `clientToken` reclaims the seat it claimed
       * in the waiting room; without one (or with one the table doesn't
       * know) the connection watches. Answered with a `table-start`.
       *
       * With `from`, its log begins there: the device holds (or will deal)
       * the game up to that place itself. Without it the server chooses:
       * where another device is at the table, the game as that device holds
       * it (`table-start`'s `state`) and the inputs since, which costs a
       * device nothing to start from however long the game has run; else
       * the whole log from the deal.
       *
       * `spares`: from a tab with no token of its own, the tokens its
       * browser kept from other tabs' seats here (the room's link opened
       * again after a tab was closed). The first whose seat nobody is
       * connected to gives that seat back, where a tab's own `clientToken`
       * takes its seat from whoever is in it; with none free the connection
       * watches.
       *
       * `take`: the seat of a person nobody is connected to, taken over by
       * this device on its player's confirm (`claim-seat`'s `takeover`, at
       * a table): the seat is held by `clientToken` from here on. Refused
       * with an `error`, the connection left where it was, while a device
       * is in the seat.
       */
      readonly type: "table-join";
      readonly roomId: string;
      readonly clientToken?: string;
      readonly from?: number;
      readonly spares?: readonly string[];
      readonly take?: PlayerId;
    }
  | {
      /**
       * A fingerprint of this device's copy of a table's game as it stood
       * with exactly the first `at` inputs in (`stateDigest`): sent every so
       * many inputs, by every device, at the same places. The server compares
       * each against the host's for the same place; a device whose copy
       * differs is dealt the host's (`table-start` with `state` and
       * `resync`). The server reads nothing into the text.
       */
      readonly type: "table-digest";
      readonly roomId: string;
      readonly game: number;
      readonly at: number;
      readonly digest: string;
    }
  | {
      /**
       * This device's copy of a table's game, for a device that needs one:
       * the answer to `table-state-wanted`. `state` is the game as text
       * (`stateToJson`) with exactly the first `at` inputs of the table's log
       * in: none of this device's own that the server hasn't placed. Empty: it
       * has none to give, and the server asks the next.
       */
      readonly type: "table-state";
      readonly roomId: string;
      readonly request: number;
      readonly game: number;
      readonly at: number;
      readonly state: string;
    }
  | {
      /** The host deals a new game at the table: the same seats and decks, a
       * fresh shuffle. Every device is sent a new `table-start`. */
      readonly type: "table-rematch";
      readonly roomId: string;
    };

/**
 * One thing done to a room's game: the unit a game held on several devices is
 * kept in step by (`docs/plans/replicated-rooms.md`). Every write a room makes
 * to its game is one of these, made by exactly one copy of the room and
 * applied by every copy in one order (`server/src/room.ts`'s `Room.act`).
 *
 * - `action`: an engine `Action`, a person's or a bot's, or one the room
 *   makes for a seat (an auto-pass, a zone choice with one answer).
 * - `concede`: `player` concedes (rule 104.3a), any decision they owe
 *   answered first. One input and not several (sent as the answers and then
 *   the concession, the first answer handed the move on, and that copy moved
 *   before the concession reached it), and without the answers in it: every
 *   copy works them out for itself where the input lands, the same way
 *   (`Room.applyInput`), since by then the game may have moved on from the
 *   one the player's device answered.
 * - `orders-own-triggers`: `player`'s setting for ordering their own
 *   simultaneous triggers, which the engine reads (`PassSettings`).
 *
 * An `action` made when its player is the one the game waits on is **in
 * turn**: nobody else's can come before it but what follows. The rest are
 * made **out of turn** — a concession, the setting, and an opening-hand
 * decision, which is asked of everyone at once — and may land anywhere in
 * the order (`table-input`'s `after: null`).
 */
export type RoomInput =
  | { readonly kind: "action"; readonly action: Action }
  | { readonly kind: "concede"; readonly player: PlayerId }
  /** `player` takes the game back to the start of turn `turn` (the house
   * rule). Made out of turn; one that lands where the game no longer takes
   * it is dropped. */
  | { readonly kind: "take-back"; readonly player: PlayerId; readonly turn: number }
  | { readonly kind: "orders-own-triggers"; readonly player: PlayerId; readonly on: TriggerOrderSetting }
  /** `player`'s standing preference for a permanent they control (the
   * right-click menu): applied where it lands, ignored if it has gone. */
  | {
      readonly kind: "permanent-preference";
      readonly player: PlayerId;
      readonly object: ObjectId;
      readonly setting: PermanentPreferenceSetting;
    };

/** A seat at a table, as its recipe names it. */
/** A saved game as its waiting room is made from it (`create-room`'s `saved`). */
export interface SavedTable {
  readonly recipe: TableRecipe;
  /** The game (`stateToJson`), which the server passes on unread. */
  readonly state: string;
  /** How far it had got, for the waiting room to say. */
  readonly turn: number;
  readonly round: number | null;
  /** The seat of the player whose save it is. */
  readonly seat: PlayerId;
}

export interface TableSeat {
  readonly player: PlayerId;
  readonly name: string | null;
  /** Played by a bot, which the host's device runs. */
  readonly bot: boolean;
  /** What its deck is called, as the waiting room showed it: every copy
   * names it on the seats of the game under way (`SeatStatus.deck`), since
   * the game's config has the deck's cards and commanders but no name.
   * Absent, the seat's deck goes by a nameless one's label. */
  readonly deck?: string;
}

/**
 * What every device at a table deals its own copy of the game from: the
 * finished game config the waiting room built (decks, seed, id salt, rules,
 * who starts) and the room around it. The server keeps it and hands it out;
 * only the devices read `config`, which is the engine's `GameConfig` as plain
 * data.
 */
export interface TableRecipe {
  /** Which game this is under the room's code: 1, then one more a rematch. */
  readonly gameNumber: number;
  readonly config: TableGameConfig;
  /** The host's setting for who goes first, which a rematch deals by. */
  readonly firstPlayer: "random" | PlayerId;
  readonly botSpeed: BotSpeed;
  /** Every seat, in seating order. */
  readonly seats: readonly TableSeat[];
  /** What this game's saves go by, in one that was opened from a save: saved
   * again, it replaces that one. */
  readonly saveId?: string;
}

/** The engine's `GameConfig` without what isn't data (a registry, controllers). */
export type TableGameConfig = Omit<GameConfig, "registry" | "controllers">;

/** One input in a table's log: its place, the seat whose device sent it (the
 * host's, for a bot's move), and the input. */
export interface TableEntry {
  readonly index: number;
  readonly from: PlayerId;
  readonly input: RoomInput;
}

/** One bot decision a capture-enabled room kept — see `capture-list`. */
export interface CaptureSummary {
  readonly id: number;
  readonly player: PlayerId;
  readonly turn: number;
  readonly step: string;
  /** `"priority"`, or the kind of decision it was answering. */
  readonly decision: string;
  /** What the bot did, in words. */
  readonly did: string;
}

export type ServerMessage =
  | {
      readonly type: "room-created";
      readonly roomId: string;
      /** The seat kept for the creator — a tutorial room's, whose other
       * seats are its scripted opponents. Absent for any other room. */
      readonly seat?: PlayerId;
    }
  | {
      readonly type: "room-joined";
      readonly roomId: string;
      readonly seats: readonly SeatStatus[];
      /** Whether *this* connection holds the host role — true for a host who
       * hasn't claimed a seat, which no `SeatStatus.isHost` can say. */
      readonly isHost: boolean;
      readonly botSpeed: BotSpeed;
      /** The waiting room's game settings. Absent once the game exists. */
      readonly settings?: RoomSettings;
      /** The seat *this* connection holds, if any — how a `take-seat` learns
       * which seat it was given. */
      readonly seat?: PlayerId | null;
      /** A saved game's waiting room: its people take the seats they had
       * (an open one's `SeatStatus.displayName` says whose), nothing else
       * about it can be changed, and it starts without whoever isn't there. */
      readonly saved?: { readonly turn: number; readonly round: number | null };
      /** Whether the room is still the waiting room (no `Game` yet). */
      readonly pending?: boolean;
      /** This connection is watching, not seated (`spectate-room`). */
      readonly spectating?: true;
      /** How many connections are watching this waiting room
       * (`spectate-room`); a waiting room only, and absent at none. A game
       * its host starts with every other seat a bot moves into the host's
       * browser (`client/src/lobby/localStart.ts`) only while nobody is
       * watching, since a game in a browser can't be watched. */
      readonly spectators?: number;
    }
  | {
      /** Pushed to every connected seat after a room is created/joined or any dispatch settles. */
      readonly type: "state";
      readonly roomId: string;
      /**
       * This push's frame number, counting up for the life of the room. A
       * client plays each frame's new events out in order and replies with
       * `ack` once the resulting board is on screen; the room uses those acks
       * to pace its bots (see `Room`). Every seat in a room sees the same
       * `seq` for the same frame.
       */
      readonly seq: number;
      /** Which game of this room the frame is from: 1 for the first, one
       * more for each `rematch`. `seq` keeps counting across a rematch, so
       * this is what tells a client the board is a new game's, to start
       * showing afresh rather than animate it as what the old game did
       * next. */
      readonly game: number;
      readonly seat: PlayerId;
      /** The board as this seat sees it — except that its `events` are the
       * game's event log from index `eventsFrom` on, not the whole of it. */
      readonly view: PlayerView;
      /**
       * Where in the game's event log `view.events` starts. 0 — the whole
       * log — on a connection's first frame of a room's game, after anything
       * that puts a new game under the room's code (a rematch, a scenario
       * builder's rebuild, a tutorial's retry or next board), after joining,
       * claiming a seat, spectating or a `resync`, and always for a
       * connection that hasn't sent `event-deltas`. Otherwise it's the length
       * of the log this connection was sent in its last frame of this game,
       * and `view.events` holds only what has happened since: a client
       * appends them to what it has. One that doesn't line up (its log isn't
       * `eventsFrom` long) asks for a `resync`. Absent from a server older
       * than it: the whole log.
       */
      readonly eventsFrom?: number;
      /** The game this frame shows was put in place of the one the last
       * frame showed (`Room.replaceGame`: a move at a table undone, a copy
       * taking another's state): its log isn't the old one grown, so there
       * is nothing to animate from the old board to this one. The client
       * shows it as it stands. Always with `eventsFrom: 0`. */
      readonly replaced?: true;
      readonly actions: readonly LegalAction[];
      readonly seats: readonly SeatStatus[];
      /** Whether *this* seat currently has an auto-pass in effect, paused or
       * not. */
      readonly autoPassing: boolean;
      /** Whether that auto-pass is paused: something the seat would want to
       * respond to happened, so its windows are its own until the stack is
       * clear again, when auto-pass resumes by itself. */
      readonly autoPassPaused: boolean;
      /** Whether *this* connection holds the host role. */
      readonly isHost: boolean;
      readonly botSpeed: BotSpeed;
      /** The host has paused the bots (`set-bots-paused`): shown to every
       * seat, so nobody wonders why the table stopped. */
      readonly botsPaused: boolean;
      /** The host picked who goes first (`RoomSettings.firstPlayer`), so
       * nobody won a highroll. Absent when the first player was drawn at
       * random. */
      readonly firstPlayerChosen?: true;
      /** This room can deal a `rematch` once its game is over: it was
       * started from a waiting room. Absent in a scenario builder's room or
       * one a script built. */
      readonly canRematch?: true;
      /** The engine threw while advancing this game, so the room stopped it
       * (`Room.stop`): why, in the engine's words. No move is taken after. */
      readonly stopped?: string;
      /** Present when this server captures bot decisions for training
       * scenarios — a developer's server, never the public site. */
      readonly capture?: true;
      /** Present in a scenario builder room — see `scenario.ts`. */
      readonly builder?: BuilderInfo;
      /** Present in a tutorial room: where its lesson stands — see
       * `tutorial.ts`. Never the board's spec, nor anything a seat's view
       * hides. */
      readonly tutorial?: TutorialInfo;
      /** This connection is a spectator (`spectate-room`): `seat` is only
       * whose side of the table is drawn nearest, `view` hides every hand,
       * and `actions` is empty. */
      readonly spectating?: true;
      /** On a connection's first frame of a game only: every card in every
       * player's deck, as the art its tiles will ask for, for the client to
       * load quietly ahead of time (`artManifest` in the engine). It names
       * what's in each deck — accepted, for games among friends. */
      readonly artManifest?: readonly ArtManifestEntry[];
    }
  | { readonly type: "capture-list"; readonly entries: readonly CaptureSummary[] }
  | {
      readonly type: "capture-options";
      readonly id: number;
      readonly did: string;
      readonly options: readonly { readonly index: number; readonly text: string }[];
    }
  | { readonly type: "capture-saved"; readonly file: string }
  | {
      /**
       * This room's game is a **table**: played on its players' own devices,
       * each holding a copy, the server only putting their inputs in order
       * (`docs/plans/replicated-rooms.md`). Sent when a waiting room starts
       * as one, when a rematch deals a new game (a new `recipe`, an empty
       * log), and in answer to `table-join` (the log from the place asked).
       * The device deals its copy from `recipe` and applies `log` in order.
       */
      readonly type: "table-start";
      readonly roomId: string;
      readonly recipe: TableRecipe;
      /** The seat this connection plays, or `null`: it watches. */
      readonly seat: PlayerId | null;
      /** The seat whose device runs the bots, or `null` while nobody is
       * connected to. */
      readonly host: PlayerId | null;
      /** The inputs put in order so far, from `from` on. */
      readonly from: number;
      readonly log: readonly TableEntry[];
      /** The people whose devices are connected to the table now. Absent
       * from a server older than it: everyone. */
      readonly online?: readonly PlayerId[];
      /** The people this game was dealt without, each until their device has
       * been back: a stand-in bot plays their seat, on a copy dealt at any
       * time. Someone who left a game they were dealt into is not one: their
       * choices wait for them. Absent: nobody. */
      readonly standIns?: readonly PlayerId[];
      /** The game as another device at the table holds it, as text
       * (`stateToJson`), with the first `from` inputs in: the copy starts
       * from it, not from the recipe's deal, and applies `log` on top. */
      readonly state?: string;
      /** This device's copy didn't match the host's (`table-digest`): it is
       * dealt again from the host's state. */
      readonly resync?: true;
    }
  | {
      /** Another device needs the game as this one holds it: answer with
       * `table-state`, quoting `request`. */
      readonly type: "table-state-wanted";
      readonly roomId: string;
      readonly request: number;
    }
  | {
      /** Who is connected to a table changed (a device dropped, or came
       * back): to every device there, for the dot beside each player. */
      readonly type: "table-seats";
      readonly roomId: string;
      readonly online: readonly PlayerId[];
    }
  | {
      /** An input took its place in a table's order: to every device there,
       * the one that sent it included (its confirmation). */
      readonly type: "table-input";
      readonly roomId: string;
      readonly index: number;
      readonly from: PlayerId;
      readonly input: RoomInput;
      /** The `copy` the device that sent it named, if it named one: how
       * that device tells an input of the copy it holds now from one its
       * last copy sent before it was dealt again. */
      readonly copy?: number;
    }
  | {
      /** This device's `table-input` came too late: the log no longer ended
       * at `after` (it ends at `head`). The input was not taken. */
      readonly type: "table-refused";
      readonly roomId: string;
      readonly after: number;
      readonly head: number;
      /** The refused input's `copy`, if it named one. */
      readonly copy?: number;
    }
  | {
      /** Another device runs the table's bots from now on. */
      readonly type: "table-host";
      readonly roomId: string;
      readonly host: PlayerId | null;
    }
  | {
      readonly type: "error";
      readonly message: string;
      /** Set on a create the server refused for its limits: `server-full`
       * (every room shard is at its cap) or `too-many-rooms` (this address
       * already has its share open); and on a `join-room` or `spectate-room`
       * for a room whose game is a **table** (`table`): there is no game on
       * the server to join, and a page that can hold a copy asks for the
       * table (`table-join`) instead of showing this. `slow-down`: this
       * address sent more than the server takes in a few seconds (a page
       * reloaded over and over, a household on one connection), and the
       * message it answers was not looked at: nothing is known about the
       * room, so a page on its way into one asks again after `retryMs`
       * rather than calling the room gone. Absent on every other error. */
      readonly code?: "server-full" | "too-many-rooms" | "table" | "slow-down";
      /** The room a `table` error is about. */
      readonly roomId?: string;
      /** With `slow-down`: how long until the server takes this address's
       * messages again, in milliseconds. */
      readonly retryMs?: number;
    }
  | {
      /** Something the player should be told that is nobody's mistake: a
       * move of theirs at a table that was taken back because someone else's
       * input came first (`docs/plans/replicated-rooms.md`, "The undo").
       * Shown as a toast, like an `error`, without its warning.
       *
       * `sticky`: left up until the player dismisses it, where it explains a
       * screen that won't move again by itself (their seat is now played
       * from another tab or device).
       *
       * `code` `"seat-taken-over"`: the token this connection came to a table
       * with held a seat that another device has since taken over
       * (`table-join`'s `take`). The page forgets that token, so nothing
       * asks for the seat by it again; a game the server holds says the same
       * by refusing the token's claim.
       *
       * `code` `"seat-moved"` (2026-12-11): this connection's seat is now
       * played from another tab or device. The page veils its stopped board
       * with the message and a "Play here" (a reload, which takes the seat
       * back), so a table's copy under it takes no clicks. */
      readonly type: "notice";
      readonly roomId: string;
      readonly message: string;
      readonly sticky?: true;
      readonly code?: "seat-taken-over" | "seat-moved";
    }
  | {
      /** The answer to a `pay-preview` with this `key`, a preview for each of
       * its `actions` in order: `null` where the offer isn't one the seat has
       * now, or the cast can't be played out. */
      readonly type: "pay-preview";
      readonly roomId: string;
      readonly key: string;
      readonly previews: readonly (PaymentPreview | null)[];
    };
