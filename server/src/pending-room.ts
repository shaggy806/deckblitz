/**
 * A room that exists (has a room code, accepts seat claims) but doesn't have
 * a `Game` yet — a waiting-room phase between "room created" and "game
 * started," needed now that a seat's deck isn't known until whoever claims
 * it actually connects (see `docs/plans/card-library-page.md`'s sibling deck-
 * builder plan). `Game.create` shuffles libraries and deals opening hands
 * immediately, for every seat, so it can't run until every seat's deck is
 * known — that's the one thing this class exists to wait for.
 *
 * Deliberately *not* a variant of `Room` (e.g. a nullable `game` field) —
 * `Room` is a heavily-used, already-tested class whose whole surface
 * (`dispatch`/`settle`/`addBot`/etc.) assumes a real `Game` exists. A pending
 * room needs none of that machinery (no dispatch, no settle, no bot turns) —
 * just the same seat-claiming bookkeeping `Room` already has, a small,
 * self-contained subset that's simpler to keep separate than to thread
 * null-checks through `Room`'s entire API for no benefit.
 */

import {
  BRACKET2_PLAYER_DECKS,
  COLORS,
  STICKER_SHEETS,
  STRONG_DECKS,
  attractionDeckProblems,
  colorIdentityOf,
  commandersIdentity,
  commandersOf,
  communalPlanarDeck,
  settleCommanderColors,
  stickerSheet,
  stickerSheetProblems,
  validateCommanderDeck,
} from "engine/local";
import type { CommanderColors } from "engine/local";
import { cardRegistry } from "./card-registry.js";
import type { CardRegistry, Color, DeckList, GameConfig, PlayerId } from "engine/local";
import { botNameFits, botNameFor } from "./bot-names.js";
import type { Connection } from "./room.js";
import { HostRole } from "./host.js";
import type { BotSpeed, RoomSettings, SavedTable, SeatStatus, WireDeck } from "protocol";
import { SEATS, UNNAMED_DECK } from "./decks.js";

export type PendingDeck = WireDeck;

interface PendingSeat {
  readonly player: PlayerId;
  clientToken: string | null;
  connection: Connection | null;
  displayName: string | null;
  isBot: boolean;
  deck: PendingDeck | null;
  /** Signaled ready via `set-ready` (or `claimSeat`'s own `ready` param) —
   * meaningless for a bot seat, which is always reported ready (see
   * `seatStatuses`/`allReady`). */
  ready: boolean;
}

const MAX_DISPLAY_NAME_LENGTH = 20;

/** A table is 2-4 seats: `SEATS` caps the top (four named seats, in seating
 * order) and Magic needs an opponent. Both ends are enforced by
 * `addSeat`/`removeSeat` rather than only by the client's own buttons, since
 * anyone in the room can send either message. */
const MIN_SEATS = 2;

/** The thread's shared card registry (`card-registry.ts`). */
const registry = (): CardRegistry => cardRegistry();

/** The maximum distinct unknown names worth naming back to the client — a
 * decklist built against an older pool could have dozens. */
const MAX_REPORTED_UNKNOWN = 5;

/** "In constructed play, a sideboard may contain no more than fifteen cards"
 * (rule 100.4a). */
const MAX_SIDEBOARD = 15;

/** A deck's colours, for naming the bot that plays it: its commanders'
 * colour identity (rule 903.4), or, without a commander, every card's. */
/**
 * Who built `deck`, when it is one of the real players' decks
 * (`STRONG_DECKS`, `BRACKET2_PLAYER_DECKS`): the same name and the same commander. The bot playing it
 * takes their name. A deck someone merely named alike has another's
 * commander or none, and a character's name.
 */
function deckCreator(deck: PendingDeck): string | null {
  const commander = commandersOf(deck)[0];
  const strong = [...STRONG_DECKS, ...BRACKET2_PLAYER_DECKS].find((d) => d.name === deck.name && d.commanders?.[0] === commander);
  return strong?.credit?.author.slice(0, MAX_DISPLAY_NAME_LENGTH) ?? null;
}

function deckIdentity(deck: PendingDeck): Set<Color> {
  const commanders = commandersOf(deck);
  if (commanders.length > 0) return commandersIdentity(commanders, registry(), deckCommanderColors(deck));
  const identity = new Set<Color>();
  for (const name of deck.cards) {
    if (!registry().has(name)) continue;
    for (const c of colorIdentityOf(registry().get(name), registry())) identity.add(c);
  }
  return identity;
}

/**
 * A claimed deck has to be buildable *before* it is stored, because nothing
 * downstream can cope with a card the registry has never heard of: the deck
 * isn't touched again until `toGameConfig`, and `Game.create` then throws
 * deep inside promotion — at the instant the room's last seat fills, taking
 * the whole room down for everyone in it rather than the one player whose
 * deck is broken.
 *
 * This is a live risk rather than a theoretical one: a deck saved in a
 * browser's `localStorage` outlives any card the pool later renames or drops.
 */
/** Why `deck` isn't a Commander-legal deck (the first reason), or `null`. A
 * card banned in Commander counts: the pool has them for casual play, and a
 * room that wants only legal decks refuses them (the user's call,
 * 2026-10-11). */
function deckProblemOf(deck: PendingDeck | null): string | null {
  if (deck === null) return null;
  const result = validateCommanderDeck(
    {
      commanders: commandersOf(deck),
      cards: deck.cards,
      size: 100,
      ...(deck.commanderColors !== undefined ? { commanderColors: deck.commanderColors } : {}),
    },
    registry(),
  );
  if (!result.legal) return result.violations[0] ?? "not a Commander-legal deck";
  const [banned] = result.banned;
  if (banned !== undefined) return `"${banned}" is banned in Commander`;
  const [playtest] = result.playtest;
  if (playtest !== undefined) return `"${playtest}" is a playtest card, not legal in Commander`;
  // A house-rule commander or pair (a creature that isn't legendary, two that
  // don't partner): played here, refused where only legal decks play.
  const [houseRule] = result.houseRules;
  if (houseRule !== undefined) return houseRule;
  // The Attraction deck's own rules (717.2a: ten or more, each a different
  // name), beside the 99's.
  const [attractionProblem] = attractionDeckProblems(attractionNames(deck), registry());
  if (attractionProblem !== undefined) return attractionProblem;
  // And its sticker sheets' (123.2a: ten or more, each a different one).
  const sheets = deck.stickerSheets ?? [];
  return sheets.length === 0 ? null : (stickerSheetProblems(sheets)[0] ?? null);
}

/** The names in `deck`'s Attraction deck, a card each. */
function attractionNames(deck: PendingDeck): readonly string[] {
  return (deck.attractions ?? []).map((entry) => (typeof entry === "string" ? entry : entry.name));
}

/** A deck's sticker sheets as they arrive: names of sheets there are, each
 * once. (The game passes over one it doesn't know, and would deal a sheet
 * listed twice twice.) */
function assertStickerSheetsAreReal(deck: PendingDeck): void {
  const sheets: unknown = deck.stickerSheets ?? [];
  if (!Array.isArray(sheets) || sheets.length > STICKER_SHEETS.length) throw new Error("a deck's sticker sheets are a list of their names");
  const seen = new Set<unknown>();
  for (const name of sheets as readonly unknown[]) {
    if (typeof name !== "string" || stickerSheet(name) === undefined) throw new Error(`not a sticker sheet: ${String(name).slice(0, 80)}`);
    if (seen.has(name)) throw new Error(`the deck has the sticker sheet ${name} twice (rule 123.2a)`);
    seen.add(name);
  }
}

/** The most cards an Attraction deck may bring: no rule caps it (717.2a sets
 * only a floor), but every card is an object in the game, and the pool has
 * fewer than thirty Attractions to tell apart. */
const MAX_ATTRACTIONS = 60;

/** `Game.create` makes each entry of a deck's Attraction deck from its
 * definition's printings and throws on one it can't (`makeAttractionCard`),
 * which would take the room down at promotion: so each is checked here, as
 * it arrives — a list of names or `{ name, collector }`, each an Attraction
 * the pool has, each named printing one the card has. */
function assertAttractionsAreBuildable(deck: PendingDeck): void {
  const entries: unknown = deck.attractions ?? [];
  if (!Array.isArray(entries)) throw new Error("an Attraction deck is a list of cards");
  if (entries.length > MAX_ATTRACTIONS) {
    throw new Error(`an Attraction deck holds at most ${MAX_ATTRACTIONS} cards here, this one has ${entries.length}`);
  }
  for (const entry of entries as readonly unknown[]) {
    const name = typeof entry === "string" ? entry : (entry as { name?: unknown } | null)?.name;
    const collector = typeof entry === "string" ? undefined : (entry as { collector?: unknown } | null)?.collector;
    if (typeof name !== "string" || (collector !== undefined && typeof collector !== "string")) {
      throw new Error("an Attraction deck's card is a name, or a name and a collector number");
    }
    if (!registry().has(name)) throw new Error(`the Attraction deck has a card this server doesn't know: ${name}`);
    const printings = registry().get(name).attractionLights;
    if (printings === undefined || printings.length === 0) {
      throw new Error(`"${name}" isn't an Attraction card, so it can't be in an Attraction deck (rule 717.2)`);
    }
    if (collector !== undefined && !printings.some((p) => p.collector === collector)) {
      throw new Error(`${name} has no printing ${collector}`);
    }
  }
}

/**
 * The colours chosen for `deck`'s commanders that choose one before the game
 * begins (rule 903.4b): the deck's own, and any its cards settle
 * (`settleCommanderColors` — a deck saved before the choice existed has its
 * colour read off what it holds). One the cards don't settle is left out, and
 * that commander plays its printed colours.
 */
export function deckCommanderColors(deck: PendingDeck): CommanderColors {
  const reg = registry();
  return settleCommanderColors(
    commandersOf(deck),
    deck.cards.filter((name) => reg.has(name)).map((name) => colorIdentityOf(reg.get(name), reg)),
    reg,
    deck.commanderColors,
  );
}

/** A deck's `commanderColors` as it arrived: an object of colour letters
 * keyed by name, which the engine reads only for the deck's own commanders. */
function assertCommanderColorsAreSafe(deck: PendingDeck): void {
  const colors: unknown = deck.commanderColors;
  if (colors === undefined) return;
  if (colors === null || typeof colors !== "object" || Array.isArray(colors)) {
    throw new Error("a deck's commander colours are a colour for each commander that chooses one");
  }
  const entries = Object.entries(colors as Record<string, unknown>);
  if (entries.length > 2) throw new Error("a deck chooses a colour for at most two commanders");
  for (const [, color] of entries) {
    if (typeof color !== "string" || !(COLORS as readonly string[]).includes(color)) {
      throw new Error("a commander's chosen colour is one of W, U, B, R or G");
    }
  }
}

function assertDeckIsBuildable(deck: PendingDeck): void {
  assertPrintingsAreSafe(deck);
  assertCommanderColorsAreSafe(deck);
  assertAttractionsAreBuildable(deck);
  assertStickerSheetsAreReal(deck);
  const commanders = commandersOf(deck);
  // A game has room for one commander, or two (rule 903.3c); more would reach
  // `Game.create` and fail there, at promotion, for the whole table.
  if (commanders.length > 2) {
    throw new Error(`a deck has at most two commanders, this one names ${commanders.length}`);
  }
  const sideboard: readonly unknown[] = deck.sideboard ?? [];
  if (!Array.isArray(sideboard) || sideboard.some((name) => typeof name !== "string")) {
    throw new Error("a sideboard is a list of card names");
  }
  if (sideboard.length > MAX_SIDEBOARD) {
    throw new Error(`a sideboard holds at most ${MAX_SIDEBOARD} cards, this one has ${sideboard.length}`);
  }
  // A Commander deck brings only companions from out there (903.5e, 702.139d):
  // the game leaves the rest out, so a name it doesn't know breaks nothing.
  const brought = commanders.length > 0 ? [] : (sideboard as readonly string[]);
  const unknown = [
    ...new Set([...deck.cards, ...commanders, ...brought].filter((name) => !registry().has(name))),
  ];
  if (unknown.length === 0) return;
  const shown = unknown.slice(0, MAX_REPORTED_UNKNOWN).join(", ");
  const rest = unknown.length > MAX_REPORTED_UNKNOWN ? `, and ${unknown.length - MAX_REPORTED_UNKNOWN} more` : "";
  throw new Error(
    `deck contains ${unknown.length} card(s) this server doesn't know: ${shown}${rest}`,
  );
}

/** A Scryfall card id — the only thing a `printings` entry may be. */
const SCRYFALL_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A deck's chosen printings end up as `VisibleObject.art` in *every* seat's
 * view, and the client turns that into an `<img src>` — so a value here is a
 * URL this server hands other people's browsers to fetch. `resolveArtUrl`
 * accepts a bare id, a Scryfall page/API link, *or* any other absolute URL
 * used verbatim, which would let one player point a table's card art at a
 * host they control and collect everyone's IP address from it.
 *
 * So only the narrowest form is accepted over the wire: a bare Scryfall card
 * id, which is what the deck builder's picker stores anyway. A card's own
 * `CardDefinition.art` can still be any of the richer shapes — that's
 * authored in this repo, not sent by a client.
 */
function assertPrintingsAreSafe(deck: PendingDeck): void {
  if (deck.printings === undefined) return;
  for (const [name, id] of Object.entries(deck.printings)) {
    if (typeof id !== "string" || !SCRYFALL_ID_RE.test(id)) {
      throw new Error(`deck has an invalid printing for "${name}" — expected a Scryfall card id`);
    }
  }
}

/** Where a seat sits in the printed seating order (`SEATS`), which is the
 * turn order a promoted room ends up with — see `toGameConfig`. */
function seatOrder(player: PlayerId): number {
  return SEATS.findIndex((s) => s.id === player);
}

function emptySeat(player: PlayerId): PendingSeat {
  return {
    player,
    clientToken: null,
    connection: null,
    displayName: null,
    isBot: false,
    deck: null,
    ready: false,
  };
}

/** Config a `PendingRoom` needs up front — everything `GameConfig` wants
 * except `decks` (unknown until every seat is filled) and `startingPlayer`
 * (picked at promotion time instead of creation time, since "the highroll"
 * doesn't mean anything until the seats — and therefore the turn order —
 * are actually settled). */
export type PendingGameConfig = Omit<GameConfig, "decks" | "startingPlayer">;

/** The range the host may set `RoomSettings.startingLife` to. */
export const STARTING_LIFE_MIN = 1;
export const STARTING_LIFE_MAX = 999;
/** The most take-backs a player the host may set short of `"unlimited"`
 * (`RoomSettings.takeBacks`). */
export const TAKE_BACKS_MAX = 99;
/** The largest seed the host may set (`RoomSettings.seed`): a game's seed is
 * 32 bits, as `create-room` deals it. */
export const SEED_MAX = 0xffffffff;

export class PendingRoom {
  readonly id: string;
  private readonly config: PendingGameConfig;
  private readonly seats: PendingSeat[];
  private lastActivityAt: number;
  /** Carried onto the promoted `Room` — see `HostRole`. */
  readonly host: HostRole;
  /** Slow by default, so a newcomer can follow the bots' moves (the user,
   * 2026-10-14); the host can speed them up from Settings. */
  botSpeed: BotSpeed = "slow";
  /** The host's choices for the game this room starts — see `RoomSettings`.
   * Starting life defaults to the room's rules (40 for Commander). */
  settings: RoomSettings;

  /** The saved game this room is for (`create-room`'s `saved`), or `null`:
   * then the seats, decks and bots are that game's and can't be changed, and
   * its people only say which of them they are. */
  readonly saved: SavedTable | null;

  constructor(id: string, players: number, config: PendingGameConfig, hostToken?: string, saved?: SavedTable) {
    this.id = id;
    this.saved = saved ?? null;
    this.config = config;
    this.settings = {
      startingLife: config.rules?.startingLife ?? 40,
      firstPlayer: "random",
      commanderLegalOnly: false,
      takeBacks: 0,
      planechase: "off",
      seed: null,
    };
    this.host = new HostRole(hostToken ?? null);
    this.seats =
      saved === undefined
        ? SEATS.slice(0, players).map((s) => emptySeat(s.id))
        : saved.recipe.seats.map((s) => this.openSeat(s.player));
    if (saved !== undefined) this.botSpeed = saved.recipe.botSpeed;
    this.lastActivityAt = Date.now();
  }

  /** `player`'s seat with nobody in it: in a saved game, still under the name
   * and with the deck it was left with. */
  private openSeat(player: PlayerId): PendingSeat {
    const was = this.saved?.recipe.seats.find((s) => s.player === player);
    if (was === undefined) return emptySeat(player);
    const deck = this.saved?.recipe.config.decks.find((d) => d.player === player);
    return {
      ...emptySeat(player),
      displayName: was.name,
      isBot: was.bot,
      deck: {
        cards: [],
        commanders: deck?.commanders ?? [],
        ...(was.deck !== undefined ? { name: was.deck } : {}),
        ...(deck?.printings !== undefined ? { printings: deck.printings } : {}),
      },
    };
  }

  private assertOpenToChange(): void {
    if (this.saved !== null) throw new Error("this is a saved game: its seats, decks and settings are as they were");
  }

  idleMs(): number {
    return Date.now() - this.lastActivityAt;
  }

  seatStatuses(): SeatStatus[] {
    return this.seats.map((s) => ({
      player: s.player,
      claimed: s.clientToken !== null,
      online: s.connection !== null,
      displayName: s.displayName,
      isBot: s.isBot,
      deck:
        s.deck === null
          ? null
          : {
              name: s.deck.name ?? UNNAMED_DECK,
              commanders: commandersOf(s.deck).map((name) => ({
                name,
                printing: s.deck?.printings?.[name] ?? null,
              })),
            },
      ready: s.isBot || s.ready,
      isHost: s.connection !== null && s.connection === this.hostConnection(),
      deckProblem: deckProblemOf(s.deck),
    }));
  }

  private humanSeats(): PendingSeat[] {
    return this.seats.filter((s) => !s.isBot);
  }

  /**
   * The most bots the game this table starts could seat: a full table less
   * the people sitting at it. Every other seat — a bot's, an open one, one
   * the host may yet add — can be a bot's by the time it starts. What the
   * room is weighed by while it waits (`admission.ts`'s `roomWeight`), so
   * that a seat or a bot added to a table never makes it heavier: only a
   * person leaving their seat does.
   */
  botsPossible(): number {
    return SEATS.length - this.seats.filter((s) => !s.isBot && s.clientToken !== null).length;
  }

  private hostConnection(): Connection | null {
    return this.host.current(this.humanSeats());
  }

  /** Whether `connection` may take a host-only action — see `HostRole`. */
  isHost(connection: Connection): boolean {
    return this.host.allows(connection, this.humanSeats());
  }

  bindHost(connection: Connection, hostToken: string | undefined): void {
    this.host.bind(connection, hostToken);
  }

  setBotSpeed(speed: BotSpeed): void {
    this.botSpeed = speed;
    this.lastActivityAt = Date.now();
  }

  /** Changes the settings named in `change`, checking each: a whole starting
   * life in range, and a first player who is `"random"` or one of this
   * table's seats. Nothing changes if any of it is refused. */
  setSettings(change: Partial<RoomSettings>): void {
    this.assertOpenToChange();
    const next = { ...this.settings };
    if (change.startingLife !== undefined) {
      const life = change.startingLife;
      if (!Number.isInteger(life) || life < STARTING_LIFE_MIN || life > STARTING_LIFE_MAX) {
        throw new Error(`starting life must be a whole number from ${STARTING_LIFE_MIN} to ${STARTING_LIFE_MAX}`);
      }
      next.startingLife = life;
    }
    if (change.firstPlayer !== undefined) {
      const first = change.firstPlayer;
      if (first !== "random" && !this.seats.some((s) => s.player === first)) {
        throw new Error(`no such seat to go first: ${String(first)}`);
      }
      next.firstPlayer = first;
    }
    if (change.commanderLegalOnly !== undefined) {
      if (typeof change.commanderLegalOnly !== "boolean") throw new Error("commanderLegalOnly must be true or false");
      next.commanderLegalOnly = change.commanderLegalOnly;
    }
    if (change.takeBacks !== undefined) {
      const count = change.takeBacks;
      if (count !== "unlimited" && (!Number.isInteger(count) || count < 0 || count > TAKE_BACKS_MAX)) {
        throw new Error(`take-backs must be a whole number from 0 to ${TAKE_BACKS_MAX}, or "unlimited"`);
      }
      next.takeBacks = count;
    }
    if (change.planechase !== undefined) {
      if (!["off", "official", "all"].includes(change.planechase)) {
        throw new Error('planechase must be "off", "official" or "all"');
      }
      next.planechase = change.planechase;
    }
    if (change.seed !== undefined) {
      const seed = change.seed;
      if (seed !== null && (!Number.isInteger(seed) || seed < 0 || seed > SEED_MAX)) {
        throw new Error(`the seed must be a whole number from 0 to ${SEED_MAX}, or random`);
      }
      next.seed = seed;
    }
    this.settings = next;
    // Turned on: a seat readied with a deck it now refuses isn't ready any
    // more — its player picks another deck, or the host turns it off.
    if (next.commanderLegalOnly) {
      for (const seat of this.seats) {
        if (!seat.isBot && seat.ready && deckProblemOf(seat.deck) !== null) seat.ready = false;
      }
    }
    this.lastActivityAt = Date.now();
  }

  /** Refuses `deck` while only Commander-legal decks may play
   * (`RoomSettings.commanderLegalOnly`), saying why. */
  private assertDeckAllowed(deck: PendingDeck | null): void {
    if (!this.settings.commanderLegalOnly) return;
    const problem = deckProblemOf(deck);
    if (problem !== null) throw new Error(`only Commander-legal decks may play here: ${problem}`);
  }

  /** The host's connection when they haven't claimed a seat — everyone
   * `connectedSeats` misses who still needs the waiting room kept current. */
  unseatedHost(): Connection | null {
    return this.host.unseatedConnection(this.seats);
  }

  private seatFor(player: PlayerId): PendingSeat {
    const seat = this.seats.find((s) => s.player === player);
    if (seat === undefined) throw new Error(`no such seat: ${player}`);
    return seat;
  }

  private fallbackDeck(player: PlayerId): PendingDeck {
    const example = SEATS.find((s) => s.id === player);
    if (example === undefined) throw new Error(`no such seat: ${player}`);
    return {
      cards: example.cards,
      commanders: example.commanders,
      name: example.name,
      ...(example.printings !== undefined ? { printings: example.printings } : {}),
    };
  }

  /** A name for the bot playing `deck` in `player`'s seat, unlike any other
   * seat's: the creator's, for a real player's deck ({@link deckCreator};
   * the user, 2026-11-15: "could we have the bot names be the creator of
   * the decks when they are being played"), and otherwise a character
   * fitting its colours ({@link botNameFor}). */
  private botName(player: PlayerId, deck: PendingDeck): string {
    const taken = new Set<string>();
    for (const s of this.seats) {
      if (s.player !== player && s.displayName !== null) taken.add(s.displayName);
    }
    const creator = deckCreator(deck);
    if (creator !== null && !taken.has(creator)) return creator;
    return botNameFor(deckIdentity(deck), taken);
  }

  /** Same claim/reclaim semantics as `Room.claimSeat` — a seat already
   * claimed by a *different* token is rejected even while offline; the same
   * token reclaims it, which is also how the seat-picker updates an
   * already-claimed seat's deck (resending `claimSeat` with the same token
   * and a new `deck`) — rejected while the seat is currently ready; un-ready
   * (`setReady`) first. `deck`, when given, becomes this seat's deck;
   * omitted (or on a silent reconnect that doesn't resend it) falls back to
   * this seat's positional starter deck (`server/src/decks.ts`) so a bare
   * room-code link with nobody having visited the deck builder still works.
   * `ready`, when given, sets this seat's ready state as part of the same
   * call — lets a first-time claim also ready up in one round trip. */
  claimSeat(
    player: PlayerId,
    clientToken: string,
    connection: Connection,
    displayName?: string,
    deck?: PendingDeck,
    ready?: boolean,
  ): void {
    const seat = this.seatFor(player);
    if (seat.isBot) throw new Error(`seat ${player} is played by a bot`);
    // The connection sitting in a seat may claim it under another token: a
    // page that pressed Ready while its `take-seat` was still on its way sends
    // one (2026-12-10: it was told its own seat "is already claimed"). Anyone
    // else needs the seat's own token.
    if (seat.clientToken !== null && seat.clientToken !== clientToken && seat.connection !== connection) {
      throw new Error(`seat ${player} is already claimed`);
    }
    // Every rejection happens before the first mutation, so a refused claim
    // leaves the seat exactly as it was and the player can try another deck.
    if (deck !== undefined) {
      this.assertOpenToChange();
      if (seat.ready) throw new Error(`seat ${player} is readied up — un-ready before changing decks`);
      assertDeckIsBuildable(deck);
    }
    if (ready === true) this.assertDeckAllowed(deck ?? seat.deck ?? this.fallbackDeck(player));
    // One connection, one seat: claiming this one gives up any other it sat
    // in. Left holding both (before 2026-12-10), only the first was let go
    // when its tab closed, and the other stayed "online" with nobody there:
    // a seat no one could take or remove, in a lobby that was never reaped.
    // One token, one seat too: a token is one player's, and everything that
    // finds a seat by it (`takeSeat`, a start's `awayClaims`, the game's
    // `seatOfToken`) takes the first it meets.
    this.vacate(connection, player, clientToken);
    seat.connection = connection;
    seat.clientToken = clientToken;
    const trimmed = displayName?.trim();
    if (trimmed) {
      seat.displayName = trimmed.slice(0, MAX_DISPLAY_NAME_LENGTH);
    }
    if (deck !== undefined) {
      seat.deck = deck;
    } else if (seat.deck === null) {
      seat.deck = this.fallbackDeck(player);
    }
    if (ready !== undefined) seat.ready = ready;
    this.lastActivityAt = Date.now();
  }

  /**
   * Seats `connection` wherever there's room — what joining a waiting room
   * does, so a device holds its own seat (un-readied) from the moment it
   * arrives rather than only once it clicks Ready. Before that, every device
   * that hadn't readied drew itself in the same first open seat. The token's
   * own seat if it already holds one; else the first seat nobody holds; else,
   * with every seat taken and the table under `SEATS.length`, a seat added for
   * it. A full four-seat table refuses. Returns the seat taken.
   */
  takeSeat(clientToken: string, connection: Connection, displayName?: string, deck?: PendingDeck): PlayerId {
    // The token's own seat, or the one this connection already sits in
    // (asking twice, under a second token, is not asking for a second seat).
    const held =
      this.seats.find((s) => s.clientToken === clientToken) ?? this.seats.find((s) => s.connection === connection);
    if (held !== undefined) {
      this.claimSeat(held.player, clientToken, connection, displayName, held.ready ? undefined : deck);
      return held.player;
    }
    // Whose seat is whose is for its people to say.
    if (this.saved !== null) throw new Error("this is a saved game: choose the seat that was yours");
    if (deck !== undefined) assertDeckIsBuildable(deck);
    const open = this.seats.find((s) => s.clientToken === null && !s.isBot);
    const player = open?.player ?? (this.seats.length < SEATS.length ? this.addSeat() : null);
    if (player === null) throw new Error("this room is full");
    const index = this.seats.findIndex((s) => s.player === player);
    this.claimSeat(player, clientToken, connection, displayName?.trim() || `Player ${index + 1}`, deck, false);
    return player;
  }

  /**
   * Adds one more seat, taking the first of `SEATS` not already at the table
   * and keeping the seats in `SEATS` order afterwards — so turn order is
   * always the printed seating order however the table was assembled, and
   * dropping the third seat of four then adding one back gives the same table
   * it started from rather than a reshuffled one. Returns the new seat.
   */
  addSeat(): PlayerId {
    this.assertOpenToChange();
    const taken = new Set(this.seats.map((s) => s.player));
    const next = SEATS.find((s) => !taken.has(s.id));
    if (next === undefined) throw new Error(`a table seats at most ${SEATS.length}`);
    this.seats.push(emptySeat(next.id));
    this.seats.sort((a, b) => seatOrder(a.player) - seatOrder(b.player));
    this.lastActivityAt = Date.now();
    return next.id;
  }

  /** Drops a seat. A seat a human holds is never pulled out from under them
   * while they are connected — leaving is that player's own call — but the
   * host may remove an open or bot-filled one, and free the seat of a player
   * who has gone (kept for them because they had readied). At the smallest table a bot's seat stays and only the
   * bot goes, back to an open seat: otherwise a bot in a two-seat lobby
   * could never be taken out (a bug report, 2026-11-25). */
  removeSeat(player: PlayerId): void {
    const index = this.seats.findIndex((s) => s.player === player);
    if (index === -1) throw new Error(`no such seat: ${player}`);
    if (this.seats[index].clientToken !== null) {
      if (this.seats[index].connection !== null) throw new Error(`seat ${player} is claimed by a player`);
      // A player who has gone (readied or not): the host frees the seat for
      // someone else (2026-12-11). Freed, not removed — the chair stays, open,
      // and a second press removes it as any open seat. Their kept token no
      // longer names a seat, so coming back they choose one as anyone does.
      this.seats[index] = this.openSeat(player);
      this.lastActivityAt = Date.now();
      return;
    }
    this.assertOpenToChange();
    if (this.seats.length <= MIN_SEATS) {
      if (!this.seats[index].isBot) throw new Error(`a game needs at least ${MIN_SEATS} seats`);
      this.seats[index] = emptySeat(player);
      this.lastActivityAt = Date.now();
      return;
    }
    this.seats.splice(index, 1);
    // The seat picked to go first is gone: back to the highroll.
    if (this.settings.firstPlayer === player) this.settings = { ...this.settings, firstPlayer: "random" };
    this.lastActivityAt = Date.now();
  }

  /** Toggles `connection`'s own already-claimed seat's ready state — the
   * seat-picker's "Ready"/"Un-ready" control once a deck's already locked
   * in. Rejects a connection that hasn't claimed a seat here. */
  setReady(connection: Connection, ready: boolean): void {
    const player = this.seatOf(connection);
    if (player === null) throw new Error("claim a seat before readying up");
    if (ready) this.assertDeckAllowed(this.seatFor(player).deck);
    this.seatFor(player).ready = ready;
    this.lastActivityAt = Date.now();
  }

  /** Fills `player`'s seat with a bot — same guards as `Room.addBot`. `deck`,
   * when given, becomes the bot's deck (validated the same way a human
   * claim's deck is); omitted falls back to that seat's positional starter
   * deck. `displayName`, when given, is its name (a waiting room's game
   * moved into a tab keeps its bots' names); otherwise one fitting its deck. */
  addBot(player: PlayerId, deck?: PendingDeck, displayName?: string): void {
    this.assertOpenToChange();
    const seat = this.seatFor(player);
    if (seat.clientToken !== null) throw new Error(`seat ${player} is already claimed`);
    if (seat.isBot) throw new Error(`seat ${player} already has a bot`);
    if (deck !== undefined) assertDeckIsBuildable(deck);
    this.assertDeckAllowed(deck ?? this.fallbackDeck(player));
    seat.isBot = true;
    seat.deck = deck ?? this.fallbackDeck(player);
    const named = displayName?.trim();
    seat.displayName = named ? named.slice(0, MAX_DISPLAY_NAME_LENGTH) : this.botName(player, seat.deck);
    this.lastActivityAt = Date.now();
  }

  /**
   * Makes the table a full one of bots: every seat nobody holds gets a bot,
   * and seats are added up to `SEATS.length`, each with one. `decks` are
   * dealt in seat order; a bot past the end plays its seat's positional
   * starter, as {@link addBot} with no deck does. All or nothing: every deck
   * is checked before a seat changes, so one refused leaves the table as it
   * was. Returns the seats filled.
   */
  fillWithBots(decks: readonly PendingDeck[] = []): PlayerId[] {
    this.assertOpenToChange();
    const taken = new Set(this.seats.map((s) => s.player));
    // In seating order, as the table will sit once the new seats are in.
    const filling = SEATS.map((s) => s.id).filter((id) => {
      if (!taken.has(id)) return true;
      const seat = this.seatFor(id);
      return seat.clientToken === null && !seat.isBot;
    });
    if (filling.length === 0) throw new Error("no seat is left to fill");
    const dealt = filling.map((player, i) => decks[i] ?? this.fallbackDeck(player));
    for (const deck of dealt) {
      assertDeckIsBuildable(deck);
      this.assertDeckAllowed(deck);
    }
    filling.forEach((player, i) => {
      if (!taken.has(player)) this.addSeat();
      this.addBot(player, dealt[i]);
    });
    return filling;
  }

  /** Changes an already-bot-filled seat's deck — the seat-picker's "pick
   * which deck this bot plays" control. Rejects a seat that isn't currently
   * a bot (a human's own deck is only set via `claimSeat`). */
  setBotDeck(player: PlayerId, deck: PendingDeck): void {
    this.assertOpenToChange();
    const seat = this.seatFor(player);
    if (!seat.isBot) throw new Error(`seat ${player} isn't played by a bot`);
    assertDeckIsBuildable(deck);
    this.assertDeckAllowed(deck);
    seat.deck = deck;
    // A real player's deck is played under its creator's name; any other
    // keeps a name that still suits its colours.
    const creator = deckCreator(deck);
    const keeps =
      creator !== null
        ? seat.displayName === creator
        : seat.displayName !== null && botNameFits(seat.displayName, deckIdentity(deck));
    if (!keeps) seat.displayName = this.botName(player, deck);
    this.lastActivityAt = Date.now();
  }

  /** `connection` walking out of the waiting room: its seat, if it holds
   * one, goes back to open — token, deck, name and ready state with it, so
   * the next person to take it starts clean — and it stops being the host
   * here until it rejoins with the host token. */
  leave(connection: Connection): void {
    this.host.drop(connection);
    this.vacate(connection);
    this.lastActivityAt = Date.now();
  }

  /** Empties every seat `connection` sits in, and every seat `clientToken`
   * holds if one is given, but `keep`. */
  private vacate(connection: Connection, keep?: PlayerId, clientToken?: string): void {
    for (let i = 0; i < this.seats.length; i++) {
      const seat = this.seats[i];
      if (seat.player === keep) continue;
      if (seat.connection === connection || (clientToken !== undefined && seat.clientToken === clientToken)) {
        this.seats[i] = this.openSeat(seat.player);
      }
    }
  }

  seatOf(connection: Connection): PlayerId | null {
    return this.seats.find((s) => s.connection === connection)?.player ?? null;
  }

  /** `connection` dropping. A seat it held and had readied stays held, to be
   * reclaimed by its token on reconnect; one it hadn't readied goes back to
   * open, since joining takes a seat at once (`takeSeat`) and a tab opened
   * and closed again would otherwise hold a chair nobody can remove. A
   * reconnect that finds it still open takes it straight back. */
  disconnect(connection: Connection): void {
    this.host.drop(connection);
    // An abandoned lobby's grace (`RoomManager.reapIdle`) runs from the last
    // person leaving, not from the last thing done here.
    this.lastActivityAt = Date.now();
    for (let i = 0; i < this.seats.length; i++) {
      const seat = this.seats[i];
      if (seat.connection !== connection) continue;
      if (seat.ready) seat.connection = null;
      else this.seats[i] = this.openSeat(seat.player);
    }
  }

  connectedSeats(): { readonly seat: PlayerId; readonly connection: Connection }[] {
    const out: { seat: PlayerId; connection: Connection }[] = [];
    for (const seat of this.seats) {
      if (seat.connection !== null) out.push({ seat: seat.player, connection: seat.connection });
    }
    return out;
  }

  /** Every seat is either claimed (which always resolves a deck — see
   * `claimSeat`) or bot-filled — every seat has somewhere to deal a hand
   * from, but says nothing about whether anyone's actually ready to start
   * (see `allReady`). */
  isReady(): boolean {
    return this.seats.every((s) => s.isBot || s.clientToken !== null);
  }

  /** Every seat is bot-filled, or claimed *and* readied up — the gate on
   * `start-game`. Stricter than `isReady`: a table can be entirely filled
   * and still not start until every human seat says go. */
  allReady(): boolean {
    // Whoever of a saved game isn't here comes to it once it is under way.
    if (this.saved !== null) {
      return this.seats.some((s) => !s.isBot && s.ready) && this.seats.every((s) => s.clientToken === null || s.ready);
    }
    return this.seats.every(
      (s) =>
        (s.isBot || (s.clientToken !== null && s.ready)) &&
        (!this.settings.commanderLegalOnly || deckProblemOf(s.deck) === null),
    );
  }

  /** What each seat's deck is called, as `seatStatuses` names it, for the
   * game this room starts: its seats are still drawn with their decks while
   * it is played (`GameRecipe.deckNames`), and the game's own config has no
   * place for a name. */
  deckNames(): Record<string, string> {
    const names: Record<string, string> = {};
    for (const s of this.seats) if (s.deck !== null) names[s.player] = s.deck.name ?? UNNAMED_DECK;
    return names;
  }

  /** The finished `GameConfig` — only meaningful once `isReady()`. The
   * host's `settings` decide the starting life and the first player; left to
   * the highroll, that's a seat drawn uniformly at random, here rather than
   * at creation since the seats aren't settled until now. */
  toGameConfig(): GameConfig {
    const decks: DeckList[] = this.seats.map((s) => {
      if (s.deck === null) throw new Error(`seat ${s.player} has no deck yet`);
      return {
        player: s.player,
        cards: s.deck.cards,
        commanders: commandersOf(s.deck),
        commanderColors: deckCommanderColors(s.deck),
        printings: s.deck.printings,
        ...(s.deck.sideboard !== undefined && s.deck.sideboard.length > 0 ? { sideboard: s.deck.sideboard } : {}),
        // A bot plays without an Attraction deck (docs/plans/attractions.md),
        // whatever deck the host handed it.
        ...(!s.isBot && s.deck.attractions !== undefined && s.deck.attractions.length > 0
          ? { attractions: s.deck.attractions }
          : {}),
        ...(!s.isBot && s.deck.stickerSheets !== undefined && s.deck.stickerSheets.length > 0
          ? { stickerSheets: s.deck.stickerSheets }
          : {}),
      };
    });
    const { startingLife, firstPlayer, takeBacks, planechase, seed } = this.settings;
    const startingPlayer =
      firstPlayer === "random" ? this.seats[Math.floor(Math.random() * this.seats.length)].player : firstPlayer;
    return {
      ...this.config,
      // The host's pasted seed, or the random one the room was made with.
      ...(seed !== null ? { seed } : {}),
      rules: { ...this.config.rules, startingLife },
      decks,
      startingPlayer,
      ...(takeBacks !== 0 ? { takeBacks } : {}),
      // Named here rather than left to the engine's own default, so a record
      // of the game still deals the same planes once more are written.
      ...(planechase === "official" || planechase === "all"
        ? { planechase: { deck: communalPlanarDeck(decks.length, seed ?? this.config.seed ?? 0, { playtest: planechase === "all" }) } }
        : {}),
    };
  }

  /** Every claimed seat that's *currently connected*, so a freshly-promoted
   * `Room` can have its live connection replayed onto it immediately rather
   * than waiting for a reconnect. A claimed seat whose player has dropped (a
   * readied one: `disconnect` frees any other) is in {@link awayClaims}. */
  claims(): {
    readonly player: PlayerId;
    readonly clientToken: string;
    readonly connection: Connection;
    readonly displayName: string | null;
  }[] {
    const out: {
      player: PlayerId;
      clientToken: string;
      connection: Connection;
      displayName: string | null;
    }[] = [];
    for (const s of this.seats) {
      if (s.clientToken !== null && s.connection !== null) {
        out.push({
          player: s.player,
          clientToken: s.clientToken,
          connection: s.connection,
          displayName: s.displayName,
        });
      }
    }
    return out;
  }

  /** Every claimed seat nobody is connected to: a player who readied up and
   * then dropped (a closed lid, a phone gone to another app), whose seat
   * `disconnect` holds for their token. The game a start deals keeps it for
   * them (`RoomManager.promote`), as a rematch keeps a dropped player's. */
  awayClaims(): { readonly player: PlayerId; readonly clientToken: string; readonly displayName: string | null }[] {
    const out: { player: PlayerId; clientToken: string; displayName: string | null }[] = [];
    for (const s of this.seats) {
      if (s.clientToken !== null && s.connection === null) {
        out.push({ player: s.player, clientToken: s.clientToken, displayName: s.displayName });
      }
    }
    return out;
  }

  /** Bot seats and their names, so a freshly-promoted `Room` can have them
   * filled the same way without re-running `addBot`'s own guards. */
  botSeats(): readonly { readonly player: PlayerId; readonly displayName: string | null }[] {
    return this.seats.filter((s) => s.isBot).map((s) => ({ player: s.player, displayName: s.displayName }));
  }
}
