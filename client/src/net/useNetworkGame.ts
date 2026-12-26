/**
 * Owns the WebSocket connection to the room server and exposes the current
 * seat's view of the game. Unlike the old hot-seat `useGame`, this device
 * never holds a `Game` — it only ever sees the one seat's redacted `PlayerView`
 * the server pushes it, and every action is sent over the wire rather than
 * dispatched locally.
 *
 * On load: a `?room=CODE` in the URL joins that room; otherwise the caller
 * gets `status: 'no-room'` and can create or join one. Once a room is joined,
 * a previously-claimed seat (its token stored in sessionStorage, keyed by
 * room id) is reclaimed automatically; otherwise `status: 'choosing-seat'`
 * lists the open seats to pick from — except in a dev build joining a game
 * already under way (a dev-rooms board), which takes the first free seat.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { SAMPLE_DECKS, seatingOf } from 'engine/client'
import type {
  Action,
  LegalAction,
  ObjectId,
  PaymentPreview,
  PermanentPreferenceSetting,
  PlayerId,
  PlayerView,
} from 'engine/client'
import { PayPreviewCache } from './payPreviewCache.ts'
import type { Frame } from '../game/usePlayback.ts'
import { realId } from '../game/stackMembers.ts'
import { noteHandPass } from '../game/turnPassedNotice.ts'
import type {
  BotSpeed,
  BuilderInfo,
  CaptureSummary,
  ClientMessage,
  PassSettings,
  RoomSettings,
  ScenarioSpec,
  SeatStatus,
  ServerMessage,
  TutorialInfo,
  WireDeck,
} from 'protocol'
import { prefetchArt } from '../ui/art.ts'
import { withItsSize } from '../ui/shownName.ts'
import { recordFrame } from '../replay/recorder.ts'
import { randomBotDecks } from '../lobby/randomBotDeck.ts'
import { isBotDeckPool } from '../lobby/randomBotDeck.ts'
import type { BotDeckPool } from '../lobby/randomBotDeck.ts'
import { BLITZ_PARAM, BLITZ_POOL_PARAM, DEFAULT_BLITZ_POOL, blitzReady, wireDeck } from '../lobby/blitzDeck.ts'
import { isRematch } from './rematch.ts'
import { stopsBelongTo } from '../game/passSettings.ts'
import { notePrintings } from '../game/seenPrintings.ts'
import { rememberBotSpeed, rememberedBotSpeed } from '../ui/botSpeeds.ts'
import { rememberTakeBacks, rememberedTakeBacks } from '../ui/takeBacks.ts'
import { NO_EVENT_LOG, receiveFrame } from './eventLog.ts'
import type { EventLogState } from './eventLog.ts'
import { FIRST_GAME_PARAM, LESSON_PARAM } from '../tutorial/lesson.ts'
import type { GameKey } from './rematch.ts'
import { localMode } from '../local/localMode.ts'
import { localStart } from '../lobby/localStart.ts'
import { createDeckFromImport, listDecks, listPickableDecks } from '../deck-builder/decks.ts'
import { HybridSocket, isLocalRoom, isTableRoom } from '../local/localSocket.ts'
import { keepSavedGame } from '../local/savedGames.ts'
import { tablesMode } from '../local/tablesMode.ts'
import type { RoomSocket } from '../local/localSocket.ts'
import {
  adoptSpareSeat,
  awaySpareSeat,
  clearStoredSeat,
  forgetSpareSeat,
  loadStoredSeat,
  loadWatching,
  spareSeats,
  storeSeat,
  storeWatching,
} from './seatStore.ts'

const SERVER_URL =
  (import.meta.env.VITE_SERVER_URL as string | undefined) ??
  `ws://${window.location.hostname}:4000`

export type ConnectionStatus =
  | 'connecting'
  | 'no-room'
  | 'room-not-found'
  | 'choosing-seat'
  /** My own seat is claimed, but the room's `Game` doesn't exist yet — at
   * least one other seat is still open (see the server's `PendingRoom`).
   * `seat` is set the same as it is once `playing`; `seats` keeps updating
   * live as other seats fill. */
  | 'waiting-for-players'
  | 'playing'
  | 'disconnected'

const MAX_RECONNECT_DELAY_MS = 8000

/** A blitz game's seats: mine and three bots, the table its decks are built for. */
const BLITZ_PLAYERS = 4

/** What a blitz did to the pasted list, shown over its game until dismissed. */
export interface BlitzReport {
  readonly deckName: string
  readonly substituted: readonly { readonly from: string; readonly to: string }[]
  readonly dropped: readonly string[]
  /** The list is short of a Commander deck's 100 cards: how many it has. It
   * is played as it is, with a word of warning. */
  readonly short?: number
}

/** How a blitz is dealt. */
export interface BlitzOptions {
  /** The pool the three bots' decks come from (`DEFAULT_BLITZ_POOL`, Bracket
   * 3, if not said). */
  readonly against?: BotDeckPool
  /** Whether the result screen offers to save the deck: a pasted list's
   * blitz does; a first game's starter and a deck already saved don't. */
  readonly offerSave?: boolean
}

/** A stable empty list, so "no frame yet" doesn't look like a changed
 * `actions` prop on every re-render. */
const EMPTY_ACTIONS: readonly LegalAction[] = []

/** The most the page keeps of what it sent with its connection down. */
const HELD_MAX = 40

/** How long past a reconnect what was kept waits for the page to be back
 * where it was (2026-12-11, the lobby break-test): a page that comes back
 * unseated (its seat taken meanwhile, the room full) would otherwise keep a
 * click until it next sat down there, maybe minutes on, and an "Add player"
 * from before the drop would suddenly be sent. Long enough for the seat's
 * own answer to come back first. */
const HELD_GRACE_MS = 8000

/** The room watched (or none), kept for this page's reconnects. The tab's
 * storage, which a reload watches again by (`seatStore.ts`), is written only
 * where the player pressed Spectate (`spectate`): a device put out of its
 * seat at a table watches too, and its reload is the seat screen, where the
 * seat can be taken back. Seated or gone, both forget it. */
function setWatching(ref: { current: string | null }, roomId: string | null): void {
  ref.current = roomId
  if (roomId === null) storeWatching(null)
}

/** What is never kept for a connection that is down: a game's moves and
 * acks (the frame they answered won't be the one that comes back), and the
 * joining and leaving the page does again, or has already done, by itself. */
const NOT_HELD: ReadonlySet<string> = new Set([
  'dispatch',
  'ack',
  'resync',
  'event-deltas',
  'join-room',
  'spectate-room',
  'leave-room',
  'claim-seat',
  'take-seat',
])

/** The host token for a room this tab created (see the server's `HostRole`).
 * Per-tab for the same reason the seat token is: two tabs are two players. */
const hostKey = (roomId: string): string => `mtg-engine:host:${roomId}`

function loadHostToken(roomId: string): string | undefined {
  try {
    return window.sessionStorage.getItem(hostKey(roomId)) ?? undefined
  } catch {
    return undefined
  }
}

function storeHostToken(roomId: string, token: string): void {
  try {
    window.sessionStorage.setItem(hostKey(roomId), token)
  } catch {
    // Blocked storage: this tab is still host until it reconnects.
  }
}

/** How long a `create-room` waits for its answer before another may be
 * sent: the server answers in a moment, so this only frees the button where
 * something went wrong on the way. */
const CREATE_ANSWER_MS = 8_000

function newClientToken(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)
}

function roomUrl(roomId: string): URL {
  const url = new URL(window.location.href)
  url.searchParams.set('room', roomId)
  return url
}

function clearRoomFromUrl(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete('room')
  window.history.replaceState(null, '', url)
}

/** A dev build's `?check=<title>`, or a piece of one: open the scenario
 * builder and play that manual check (`builder/ManualChecksSection.tsx`). */
export const CHECK_PARAM = 'check'

/** What `view` calls object `id` (`NetworkGame.nameOf`); a replay's game
 * names its cards the same way. */
export function nameInView(view: PlayerView | null, id: ObjectId): string {
  // A member id (`<id>#<k>`, one token of a compacted stack while a
  // combat declaration is built — game/stackMembers.ts) is its stack.
  const o = view?.objects[realId(id)]
  if (o) {
    // The card it really is, for the History; what the board calls it is
    // `shownName` (ui/shownName.ts).
    return withItsSize(o.faceName ?? o.cardName, o)
  }
  // The pending decision's source when it's no object this seat is
  // shown — a dungeon in the command zone, whose room ability is asking
  // (Tomb of Annihilation's Veils of Fear): the view names it.
  const source = view?.decisionSource
  if (source && source.object === id) return source.cardName
  // A face-up plane, whose own abilities the planar controller is offered.
  const plane = view?.planechase?.faceUp.find((p) => p.object === id)
  if (plane) return plane.name
  // An emblem's object, whose activated abilities its owner is offered.
  const emblem = view?.emblems.find((e) => e.object === id)
  if (emblem) return emblem.source === null ? 'Emblem' : `Emblem — ${emblem.source}`
  // Gone altogether (a token that left the battlefield) while an ability of
  // its is on the stack, which keeps its name: never its raw id.
  const ability = view?.zones.stack.map((s) => view.objects[s]).find((s) => s?.sourceObjectId === id)
  if (ability) return ability.cardName
  return id
}

/** Whether this page load ends on the landing page once the socket opens:
 * no room to join and nothing for `onopen` to start. Such a load draws the
 * landing while the first connection is still opening, rather than a
 * "Connecting…" box (the user, 2026-11-14); anything clicked on it before
 * then waits in `useNetworkGame`'s pre-open queue. */
export function opensOnLanding(): boolean {
  const params = new URL(window.location.href).searchParams
  return (
    !params.has('room') &&
    !params.has(LESSON_PARAM) &&
    !params.has(FIRST_GAME_PARAM) &&
    !params.has(BLITZ_PARAM) &&
    !(import.meta.env.DEV && params.has(CHECK_PARAM))
  )
}

/** A `?tutorial=` the page loaded with (`lessonUrl`), taken off the URL as
 * it's read so a reload doesn't open a second room. */
function takeLessonFromUrl(): string | null {
  const url = new URL(window.location.href)
  const lesson = url.searchParams.get(LESSON_PARAM)
  if (lesson === null) return null
  url.searchParams.delete(LESSON_PARAM)
  window.history.replaceState(null, '', url)
  return lesson
}

/** A `?first-game=` the page loaded with (`FIRST_GAME_URL`), taken off the URL
 * the same way. */
function takeFirstGameFromUrl(): boolean {
  const url = new URL(window.location.href)
  if (!url.searchParams.has(FIRST_GAME_PARAM)) return false
  url.searchParams.delete(FIRST_GAME_PARAM)
  window.history.replaceState(null, '', url)
  return true
}

/** A `?blitz=` the page loaded with (the deck builder's Blitz button,
 * `blitzUrl`): the deck it names and the pool its bots are dealt from, taken
 * off the URL the same way. Null for none, or a deck no longer here. */
function takeBlitzFromUrl(): { readonly deck: WireDeck; readonly against: BotDeckPool } | null {
  const url = new URL(window.location.href)
  const key = url.searchParams.get(BLITZ_PARAM)
  if (key === null) return null
  const pool = url.searchParams.get(BLITZ_POOL_PARAM)
  url.searchParams.delete(BLITZ_PARAM)
  url.searchParams.delete(BLITZ_POOL_PARAM)
  window.history.replaceState(null, '', url)
  const found = listPickableDecks().find((d) => d.key === key)
  if (found === undefined) return null
  return {
    deck: wireDeck(found),
    against: isBotDeckPool(pool) ? pool : DEFAULT_BLITZ_POOL,
  }
}

/** The starter deck for someone just out of Learn Commander. */
const FIRST_GAME_DECK = 'First Flight'

/** How long a seat-board request may wait on the server before the board
 * takes clicks again anyway (`NetworkGame.lobbyBusy`). */
const LOBBY_REQUEST_TIMEOUT_MS = 5000

/** What a capture-enabled server has answered so far — see
 * `NetworkGame.capture`. */
export interface CaptureState {
  /** The room's recent bot decisions, newest first, once listed. */
  readonly entries: readonly CaptureSummary[] | null
  /** What the bot could have done at one of them, once asked. */
  readonly options: {
    readonly id: number
    readonly did: string
    readonly options: readonly { readonly index: number; readonly text: string }[]
  } | null
  /** Where the last save was written. */
  readonly saved: string | null
}

const NO_CAPTURE: CaptureState = { entries: null, options: null, saved: null }

export interface NetworkGame {
  readonly status: ConnectionStatus
  /** Whether this page has ever had the room server on the line. A first
   * visit to a server that isn't up yet fails the same way a mid-game drop
   * does — `onerror` then `onclose`, straight to `disconnected` without ever
   * passing through `no-room` — but "lost the connection" is untrue for
   * someone who has only just arrived, and it reads as though they broke
   * something. The retry loop is identical either way; only the wording
   * differs (see `App`'s `disconnected` branch). */
  readonly everConnected: boolean
  /**
   * Set while the room server's connection is down under a game with other
   * people in it that this tab holds its own copy of (a table): the status
   * stays `playing` and the board stays live. The moves this seat makes are
   * made on the copy and kept, and go to the server when it is back
   * (`TableCopy.linkDown`, `resume`); everyone else's wait until then.
   */
  readonly linkDown: boolean
  readonly error: string | null
  /** Bumped by every error that arrives, including a repeat of the one
   * already showing. `error` alone can't tell a second identical refusal
   * from the first (setting the same string doesn't even re-render), so the
   * toast keys on this to restart its clock and its fade. */
  readonly errorSeq: number
  /** Something the player is told that is nobody's mistake (the server's
   * `notice`): a move of theirs at a table that was taken back because
   * someone else's input came first. `seq` restarts its toast, as
   * `errorSeq` does an error's. `sticky`: up until dismissed (the seat is
   * now played from another tab, and this board has stopped for good). */
  readonly notice: {
    readonly message: string
    readonly seq: number
    readonly sticky?: boolean
    /** `seat-moved`: this seat is played elsewhere now (App's `SeatMovedVeil`). */
    readonly code?: 'seat-moved'
  } | null
  readonly roomId: string | null
  readonly seats: readonly SeatStatus[]
  readonly seat: PlayerId | null
  readonly opponents: readonly PlayerId[]
  /**
   * The most recent push, whole: its frame number, the board, and what this
   * seat may do on it. Handed to `usePlayback`, which plays each frame's
   * animations out before showing its board — so anything the *player* looks
   * at should come from there, not from `view` below.
   */
  readonly frame: Frame | null
  /** The newest board the server has sent, which during an animation is
   * ahead of what's drawn. For bookkeeping that has to be current (seating,
   * card names) rather than for rendering the table. */
  readonly view: PlayerView | null
  readonly actions: readonly LegalAction[]
  /** Whether *my* seat currently has an auto-pass in effect, paused or not. */
  readonly autoPassing: boolean
  /** Whether that auto-pass is paused while something I'd want to respond
   * to plays out. It resumes by itself once the stack is clear. */
  readonly autoPassPaused: boolean
  /** Whether this client runs the room: sizes the table, fills bot seats,
   * starts the game, sets bot speed. The room's creator, or a stand-in while
   * they're away. */
  readonly isHost: boolean
  readonly botSpeed: BotSpeed
  /** Host only — the server refuses anyone else. */
  setBotSpeed: (speed: BotSpeed) => void
  /** The waiting room's game settings (starting life, who goes first), or
   * `null` once the game exists. */
  readonly roomSettings: RoomSettings | null
  /** Host only, before the game starts: change some of them. */
  setRoomSettings: (settings: Partial<RoomSettings>) => void
  /** The host picked who went first, so nobody won a highroll. */
  readonly firstPlayerChosen: boolean
  /** The server stopped this game after an engine error: why. */
  readonly stopped: string | null
  /** The host has paused the bots; every seat sees it. */
  readonly botsPaused: boolean
  /** Host only: pause or resume the bots, or let one held move go. */
  setBotsPaused: (paused: boolean) => void
  stepBots: () => void
  /** Changes whenever a new state arrives — a stable signature for `key`ing UI. */
  readonly revision: number
  /** Tells the server this client has finished showing frame `seq`. The room
   * won't let a bot take its next move until every seat that acks has caught
   * up, which is what keeps bot play in step with the animations. */
  ackFrame: (seq: number) => void
  /** Opens a two-seat room with this tab as its host. The table is sized
   * from the seat board afterwards (`addSeat`/`removeSeat`). */
  createRoom: () => void
  /** Blitzing: plays `deck` against three bots on random decks from one pool
   * (`options.against`, Bracket 3 by default) at once — a four-seat room, my
   * seat claimed and readied, the bots added and the game started, with no
   * seat board in between. `report` is what the import changed, shown over
   * the game (`blitzReport`). */
  blitz: (deck: WireDeck, report: BlitzReport, options?: BlitzOptions) => void
  /** A blitz between its click and the game's first frame. */
  readonly blitzing: boolean
  /** What the blitz's import changed, until dismissed — and gone for good
   * once the room deals a rematch, which is a game the player has already
   * been told about. */
  readonly blitzReport: BlitzReport | null
  dismissBlitzReport: () => void
  /** The pasted deck this tab is blitzing, for the result screen's offer to
   * save it: a blitz saves nothing by itself. Null for the first game's
   * starter deck, a deck the deck builder blitzed (`offerSave`), in any other room, and after a reload. */
  readonly blitzDeck: WireDeck | null
  /** Whether {@link saveBlitzDeck} has kept it. */
  readonly blitzDeckSaved: boolean
  /** Keeps the blitzed deck in this browser's decks, as the active one (the
   * Game menu and the result screen offer it). Does nothing a second time. */
  saveBlitzDeck: () => void
  /** Whether the joined room is one this tab blitzed into, so its rematch
   * can be offered as "Blitz again". Forgotten on a reload, which only
   * costs the name. */
  readonly blitzRoom: boolean
  /** In a blitz's room: a new blitz with the same deck against three other
   * bots, in a room of its own (the end screen's "Blitz again", beside a
   * rematch against the same three — the user, 2026-11-28). Null elsewhere,
   * and after a reload, which forgets the deck. */
  readonly blitzAgain: (() => void) | null
  /** Which game of the room the frames are from: 1, then one more per
   * rematch (`state.game`). Keys the game screen, so a rematch starts it
   * afresh. 0 before the first frame. */
  readonly gameNumber: number
  /** The room can deal a rematch once its game is over (`state.canRematch`). */
  readonly canRematch: boolean
  /** Host only, once the game is over: deal the next game into this room,
   * everyone at the table carried into it. `restart` deals it mid-game, the
   * game in progress thrown away (the Game menu's "Restart game"). */
  rematch: (restart?: boolean) => void
  /** The game was restarted before it was over: a rematch's first frame
   * arrived while the last one's game was still going. For everyone but the
   * host, who asked, to be told why the board just changed. */
  readonly restarted: boolean
  dismissRestarted: () => void
  joinRoom: (roomId: string) => void
  /** Walks back out of a room that hasn't started yet, to the landing page —
   * giving up my seat, if I hold one, so the table can fill it again. */
  leaveRoom: () => void
  /** Claims `seat` (the first time it's called for that seat) or updates it
   * (any later call — reuses the same seat's already-stored token, so the
   * server treats it as a reclaim rather than a conflicting claim). That's
   * also how the seat-picker changes its own deck while un-ready: call this
   * again with a new `deck` and no `ready`. `ready`, when given, sets this
   * seat's ready state as part of the same call — the "Ready" button's
   * first click claims and readies in one round trip. */
  claimSeat: (seat: PlayerId, displayName?: string, deck?: WireDeck, ready?: boolean) => void
  /** Takes whichever seat the waiting room has free (adding one to a full
   * table under four), un-readied — what arriving in a waiting room does,
   * once a join. `asked`: the player pressed for it (a watcher sitting down
   * after all), so it goes whether or not the page has asked already. */
  takeSeat: (displayName?: string, deck?: WireDeck, asked?: boolean) => void
  /** Takes over `seat` of a game under way: a player's seat nobody is
   * connected to (their phone died, they are back in another browser), on
   * the player's own confirm, never by the page itself. The seat is this
   * tab's from then on, by a token of its own, and the device that held it
   * can only watch. The server refuses while someone is connected to it. */
  takeOverSeat: (seat: PlayerId) => void
  /** Whether the joined room is still the waiting room. */
  readonly roomPending: boolean
  /** Watching the room without a seat (`spectate`): its seat board, then its
   * game with every hand hidden and nothing to do. */
  readonly spectating: boolean
  /** Watch the joined room without a seat — what a full table offers. */
  spectate: () => void
  /** A watcher back to the seat screen, where "Take this seat" is offered for
   * a person's seat nobody is connected to: the watch forgotten and the page
   * loaded again, as opening the room's link afresh would (2026-12-11). */
  toSeatScreen: () => void
  /** Concede the game (rule 104.3a): lose and leave it, and keep watching. */
  concede: () => void
  /** Spend one of my take-backs (the house rule, `RoomSettings.takeBacks`):
   * the game goes back to the start of turn `turn`, one of the view's
   * `takeBacks.turns`, for everyone. */
  takeBack: (turn: number) => void
  /** Hand my seat to a bot (`true`) or take it back (`false`). */
  setBotTakeover: (on: boolean) => void
  /** Send my priority-passing preferences to the server, which does the
   * passing (`game/passSettings.ts`). */
  sendPassSettings: (settings: PassSettings) => void
  /** Fills an open seat with a basic heuristic bot instead of a human.
   * Omitted `deck` falls back to that seat's positional starter deck. */
  addBot: (seat: PlayerId, deck?: WireDeck, pool?: string) => void
  /** Makes the table a full one of bots in one request: every seat nobody
   * holds gets a bot, and seats are added up to four, each with one. `decks`
   * are dealt to them in seat order, one per bot. */
  fillBots: (decks: readonly WireDeck[], pool?: string) => void
  /** Adds one more seat to the table, up to four — how the table is sized,
   * now that the landing page doesn't ask. Only usable before the game
   * starts. */
  addSeat: () => void
  /** Drops an open or bot-filled seat, down to two. A seat a human has
   * claimed is refused by the server. */
  removeSeat: (seat: PlayerId) => void
  /** Changes which deck an already-bot-filled seat brings — only usable
   * before the room's game has started. */
  setBotDeck: (seat: PlayerId, deck: WireDeck) => void
  /** Toggles my own already-claimed seat between ready and not — only usable
   * before the room's game has started. Un-ready to edit my deck again. */
  setReady: (ready: boolean) => void
  /** Explicitly starts the game — only takes effect once every seat is
   * filled and ready; the server rejects it otherwise. */
  startGame: () => void
  /**
   * The seat board's request still waiting on the server, by key
   * (`'add-seat'`, `'add-bot:<seat>:<pool>'`, `'fill-bots:<pool>'`, `'remove-seat:<seat>'`,
   * `'ready'`, `'deck:<seat>'`, `'settings'`, `'start'`), or `null`. While
   * one waits, the seat board's other requests are ignored: each changes
   * the board only once the server answers (a `room-joined` refresh, or an
   * `error`), so a second click went out against the board as it was — a
   * second bot over the first, the same seat removed twice, a solo game
   * started twice (the user's report, 2026-11-11). Cleared by that answer,
   * or after `LOBBY_REQUEST_TIMEOUT_MS`.
   */
  lobbyBusy: string | null
  dispatch: (action: Action) => void
  /** This seat's standing preference for a permanent it controls (the
   * right-click menu): the fields given replace its own. */
  setPermanentPreference: (object: ObjectId, setting: PermanentPreferenceSetting) => void
  /** Asks what paying for each of `actions` would use (`pay-preview`), one
   * request for all of them, leaving out those already answered or asked
   * since the game last changed. */
  askPayPreviews: (actions: readonly LegalAction[]) => void
  /** What paying for `action` would use, where the room has said since the
   * game last changed (`undefined`: not yet; `null`: nothing to show). */
  payPreviewOf: (action: LegalAction) => PaymentPreview | null | undefined
  passTurn: () => void
  /** Toggles auto-passing my priority windows clean through an opponent's
   * turn too, stopping only once it's my own turn again. */
  autoPass: () => void
  /** One-shot: pass my priority until the stack has drained. Stops as soon
   * as anything real happens — a decision for me, an opponent acting, or
   * something of mine being targeted or leaving the battlefield. */
  resolveAll: () => void
  /** Whether the server keeps bot decisions for saving as training
   * scenarios — a developer's server (`--capture`), never the public site. */
  readonly captureEnabled: boolean
  readonly capture: CaptureState
  /** Asks for the room's recent bot decisions (host only). */
  captureList: () => void
  /** Asks what the bot could have done at decision `id`. */
  captureOptions: (id: number) => void
  /** Saves decision `id` as a training scenario: option `expect` was the
   * right answer, or anything but what the bot did. */
  captureSave: (id: number, expect: number | 'not-this', note: string, name?: string) => void
  /** Files a bug report: the game as it stands, with what went wrong. */
  captureReport: (title: string, description: string, image?: string) => void
  /** Forgets the capture answers, for closing the panel. */
  clearCapture: () => void
  /** The scenario builder's state, in a builder room (a server started with
   * `--builder`, reached from a dev build only); `null` anywhere else. */
  readonly builder: BuilderInfo | null
  /** Opens a scenario builder room, this tab its host and first seat. */
  createBuilder: () => void
  /** Replaces the scenario being built (host only, while building). */
  builderUpdate: (spec: ScenarioSpec) => void
  /** Starts play from the scenario, or goes back to building it — from the
   * scenario play started from, or (`snapshot`) from the game as it stands. */
  builderStart: () => void
  builderStop: (snapshot: boolean) => void
  /** Moves this tab to another seat, to act for that side. */
  builderSeat: (seat: PlayerId) => void
  /** Where a tutorial room's lesson stands, from the newest frame
   * (`state.tutorial`); `null` in any other room. What the coach shows comes
   * from the frame on screen instead (`Playback.tutorial`). */
  readonly tutorial: TutorialInfo | null
  /** Opens lesson `lesson` in a tutorial room of its own, against its
   * scripted opponent, and takes the seat it keeps for this tab — straight
   * into the game, no seat board. */
  createTutorial: (lesson: string) => void
  /** Whether the game on screen can be saved to play on another day
   * (`local/savedGames.ts`): one this tab plays or holds a copy of, from a
   * seat, and not a lesson. */
  readonly canSaveGame: boolean
  /** In the waiting room of a saved game with other people in it: how far it
   * had got. Its seats, decks and settings can't be changed; each person
   * says which seat was theirs (`SeatBoard`). */
  readonly savedGame: { readonly turn: number; readonly round: number | null } | null
  /** Saves it, over any earlier save of the same game. False if it couldn't. */
  saveGame: () => Promise<boolean>
  /** Opens a save (the text `saveGame` kept, or a file of one) and sits this
   * tab down in it. `error` says why, if it won't open. */
  loadSavedGame: (text: string) => void
  /** Between `createTutorial` and the lesson's first frame. */
  readonly tutorialStarting: boolean
  /** Next, on the coach card `step` (host only — the tab that opened it). */
  tutorialNext: (step: string) => void
  /** Rewinds the lesson to the start of its chapter. */
  tutorialRetry: () => void
  nameOf: (id: ObjectId) => string
  clearError: () => void
  clearNotice: () => void
  reconnect: () => void
}

export function useNetworkGame(): NetworkGame {
  const wsRef = useRef<RoomSocket | null>(null)
  const roomIdRef = useRef<string | null>(null)
  const isPlayingRef = useRef(false)
  /** True while waiting on the reply to a `join-room` we just sent — an
   * `error` in that window means the room itself is gone, not just a
   * rejected seat claim or dispatch. */
  const joiningRef = useRef(false)
  /** A seat claim sent but not yet confirmed by a `state` message. The seat is
   * only written to `sessionStorage` once confirmed, so a rejected claim never
   * poisons the auto-reclaim on the next load. */
  const pendingClaimRef = useRef<{ seat: PlayerId | null; clientToken: string } | null>(null)
  /** Whether the page may still take a seat by itself since it last joined
   * the room (each `join-room` allows one). A page whose seat is taken from
   * under it on the same connection (the room opened in a duplicated tab,
   * which holds the same token) must not take it straight back: the two tabs
   * would trade the seat for as long as both were open. */
  const mayTakeSeatRef = useRef(false)
  /** The name and deck this page last asked for its waiting-room seat with
   * (`takeSeat`, `claimSeat`): what a new connection asks with again where it
   * finds the page no longer seated (its seat was let go when the old
   * connection dropped, or is held for its token). */
  const lastSeatAskRef = useRef<{ roomId: string; displayName?: string; deck?: WireDeck } | null>(null)
  /** A claim asked for while a `take-seat` was still on its way (Ready
   * pressed in that instant): sent when the server names the seat, for the
   * seat it named. Sent at once under a token of its own (before 2026-12-10)
   * it was refused as someone else's claim on the seat the page had just
   * been given. */
  const afterTakeRef = useRef<{ displayName?: string; deck?: WireDeck; ready?: boolean } | null>(null)
  /** The seat board as the server last sent it, for the callbacks. */
  const seatsRef = useRef<readonly SeatStatus[]>([])
  /** Whether the room is still a waiting room, as last heard. */
  const roomPendingRef = useRef(false)
  /** The room this page is watching (`spectate`), to watch again on a new
   * connection: the server forgets a watcher with its socket. */
  const watchingRef = useRef<string | null>(loadWatching())
  /** When a `create-room` was sent that hasn't been answered yet, else 0:
   * one room a click (`createRoom`). */
  const creatingRef = useRef(0)
  /** The wait before asking again after a `slow-down` (`transport.ts`). */
  const slowDownTimerRef = useRef<number | null>(null)
  /** The host token sent with `create-room`, kept until `room-created` says
   * which room it belongs to. */
  const pendingHostTokenRef = useRef<string | null>(null)
  /** A waiting room this tab just made, until its first seat board: where
   * the bot speed last picked on this device is asked for
   * (`rememberedBotSpeed`). */
  const newRoomRef = useRef<string | null>(null)
  /** Set by `createBuilder` until its room is joined: a builder room seats
   * its creator at once, with no seat board to choose from. */
  const pendingBuilderRef = useRef(false)
  /** Set by `blitz` until its game's first frame: the deck and bots to seat
   * once the room is joined, and whether that's been sent — and, for a
   * lobby's game moved into this tab (`startGame`), the seat to keep, the
   * room's settings and its bot speed. */
  const pendingBlitzRef = useRef<{
    deck: WireDeck
    bots: readonly WireDeck[]
    sent: boolean
    seatIndex?: number
    /** A lobby's game moved here: the place of whoever goes first, or null. */
    firstIndex?: number | null
    /** A lobby's game moved here (`startGameNow`), not a blitz: its room
     * is no blitz room, so it offers no "Blitz again". */
    fromLobby?: true
    /** A lobby's game moved here: your name and the bots', kept. */
    name?: string | null
    botNames?: readonly (string | null)[]
    settings?: RoomSettings | null
    botSpeed?: BotSpeed
  } | null>(null)
  /** The decks this tab sent for each seat of the waiting room it's in
   * (`claim-seat`, `take-seat`, `add-bot`, `set-bot-deck`): the seat board
   * names a deck but doesn't carry its list, and a game moved into this tab
   * needs the lists (`lobby/localStart.ts`). */
  const sentDecksRef = useRef<{ roomId: string | null; decks: Map<PlayerId, WireDeck> }>({
    roomId: null,
    decks: new Map(),
  })
  /** The deck a `take-seat` in flight sent, until the server names the seat. */
  const pendingTakeDeckRef = useRef<WireDeck | null>(null)
  /** Set by `createTutorial` until its seat is claimed: the seat the tutorial
   * room keeps for this tab, once `room-created` names it. */
  const pendingTutorialRef = useRef<{ seat: PlayerId | null } | null>(null)
  /** The token a saved game being opened will hold its seat by, until it is
   * open (`loadSavedGame`). */
  const pendingLoadRef = useRef<string | null>(null)
  /** `createTutorial`, for the socket's `onopen` (a `?tutorial=` URL), which
   * is built before it. */
  const startTutorialRef = useRef<(lesson: string) => void>(() => {})
  /** The same for a `?first-game=` URL. */
  const startFirstGameRef = useRef<() => void>(() => {})
  /** The same for a `?blitz=` URL: `blitz` itself. */
  const blitzRef = useRef<(deck: WireDeck, report: BlitzReport, options?: BlitzOptions) => void>(() => {})
  /** The game the last frame was from, to tell a rematch's first frame. */
  const lastGameRef = useRef<GameKey | null>(null)
  /** The event log as this socket's frames have built it (`eventLog.ts`). */
  const eventLogRef = useRef<EventLogState>(NO_EVENT_LOG)
  const unmountedRef = useRef(false)
  const reconnectAttemptRef = useRef(0)
  const reconnectTimeoutRef = useRef<number | null>(null)
  /** Always holds the latest `openSocket`, so a scheduled retry can call it
   * without `openSocket` naming itself inside its own initializer. */
  const openSocketRef = useRef<() => void>(() => {})

  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [everConnected, setEverConnected] = useState(false)
  const [linkDown, setLinkDown] = useState(false)
  /** Whether the page's socket is open: what it sends otherwise is kept
   * (`heldRef`), since a closed socket drops it and a connecting one throws. */
  const socketOpenRef = useRef(false)
  /** What the page sent while a connection it once had was down: a waiting
   * room's changes, the landing page's clicks. Sent when it is back and the
   * page is where it was (`HELD_MAX` at most); a game's own moves aren't
   * kept here, the frame they answered being gone by then. */
  const heldRef = useRef<string[]>([])
  /** When the socket last opened: what was kept is dropped `HELD_GRACE_MS`
   * after it, unless sent by then or the socket has opened again since. */
  const reopenedAtRef = useRef(0)
  /** The status the page had when its connection last dropped: where it has
   * to be again before what it kept is sent. */
  const droppedFromRef = useRef<ConnectionStatus | null>(null)
  const statusRef = useRef<ConnectionStatus>('connecting')
  useEffect(() => {
    statusRef.current = status
  }, [status])
  const [error, setError] = useState<string | null>(null)
  const [errorSeq, setErrorSeq] = useState(0)
  const [notice, setNotice] = useState<NetworkGame['notice']>(null)
  // The payment previews the room has answered since the game last changed
  // (each frame clears them), and the ones asked for: a hand swept twice
  // asks once. A state tick re-draws the page as answers land.
  const payCacheRef = useRef(new PayPreviewCache())
  const [, setPayAnswered] = useState(0)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [seats, setSeats] = useState<readonly SeatStatus[]>([])
  const [seat, setSeat] = useState<PlayerId | null>(null)
  /** Whether the joined room is still the waiting room (no `Game` yet). */
  const [roomPending, setRoomPending] = useState(false)
  /** How many watch the waiting room (`room-joined`'s `spectators`). */
  const [roomSpectators, setRoomSpectators] = useState(0)
  const [spectating, setSpectating] = useState(false)
  const [frame, setFrame] = useState<Frame | null>(null)
  const [autoPassing, setAutoPassing] = useState(false)
  const [autoPassPaused, setAutoPassPaused] = useState(false)
  const [isHost, setIsHost] = useState(false)
  const [botSpeed, setBotSpeedState] = useState<BotSpeed>('slow')
  const [roomSettings, setRoomSettingsState] = useState<RoomSettings | null>(null)
  // The seat board's request in flight (`NetworkGame.lobbyBusy`): the ref is
  // what refuses a second click at once, the state what the board draws.
  const [lobbyBusy, setLobbyBusy] = useState<string | null>(null)
  const lobbyBusyRef = useRef<string | null>(null)
  const lobbyTimerRef = useRef<number | null>(null)
  const endLobbyRequest = useCallback(() => {
    if (lobbyTimerRef.current !== null) window.clearTimeout(lobbyTimerRef.current)
    lobbyTimerRef.current = null
    if (lobbyBusyRef.current === null) return
    lobbyBusyRef.current = null
    setLobbyBusy(null)
  }, [])
  /** Runs `request` unless another of the seat board's is still waiting. */
  const lobbyRequest = useCallback(
    (key: string, request: () => void): void => {
      if (lobbyBusyRef.current !== null) return
      lobbyBusyRef.current = key
      setLobbyBusy(key)
      lobbyTimerRef.current = window.setTimeout(endLobbyRequest, LOBBY_REQUEST_TIMEOUT_MS)
      request()
    },
    [endLobbyRequest],
  )
  const [firstPlayerChosen, setFirstPlayerChosen] = useState(false)
  const [stopped, setStopped] = useState<string | null>(null)
  const [botsPaused, setBotsPausedState] = useState(false)
  const [captureEnabled, setCaptureEnabled] = useState(false)
  const [capture, setCapture] = useState<CaptureState>(NO_CAPTURE)
  const [builder, setBuilder] = useState<BuilderInfo | null>(null)
  const [blitzing, setBlitzing] = useState(false)
  const [blitzReport, setBlitzReport] = useState<BlitzReport | null>(null)
  const [blitzDeck, setBlitzDeck] = useState<WireDeck | null>(null)
  const [blitzDeckSaved, setBlitzDeckSaved] = useState(false)
  const saveBlitzDeck = useCallback(() => {
    if (blitzDeck === null || blitzDeckSaved) return
    createDeckFromImport(
      blitzDeck.name ?? 'Blitzed deck',
      blitzDeck.cards,
      blitzDeck.commanders ?? [],
      blitzDeck.printings,
      blitzDeck.sideboard ?? [],
      blitzDeck.attractions ?? [],
      blitzDeck.commanderColors ?? {},
      blitzDeck.stickerSheets ?? [],
    )
    setBlitzDeckSaved(true)
  }, [blitzDeck, blitzDeckSaved])
  const [blitzRoomId, setBlitzRoomId] = useState<string | null>(null)
  /** The last blitz dealt: its deck, how it was dealt and its bots' decks, for
   * "Blitz again" (`blitzAgain`). */
  /** The room this tab last left, whose frames still in flight are dropped. */
  const leftRoomRef = useRef<string | null>(null)
  const lastBlitzRef = useRef<{
    readonly deck: WireDeck
    readonly against: BotDeckPool
    readonly offerSave: boolean
    readonly bots: readonly WireDeck[]
  } | null>(null)
  const [gameNumber, setGameNumber] = useState(0)
  const [canRematch, setCanRematch] = useState(false)
  const [restarted, setRestarted] = useState(false)
  const [tutorial, setTutorial] = useState<TutorialInfo | null>(null)
  const [savedGame, setSavedGame] = useState<NetworkGame['savedGame']>(null)
  // Already on its way when the page loads at `?tutorial=` (`lessonUrl`):
  // the lesson's room is asked for once the connection opens, and the page
  // says so from its first paint rather than after the wait for that.
  const [tutorialStarting, setTutorialStarting] = useState(() => {
    if (typeof window === 'undefined') return false
    const params = new URL(window.location.href).searchParams
    return params.get(LESSON_PARAM) !== null && params.get('room') === null
  })
  /** Whether the last frame's game was over, to tell a restart from a rematch. */
  const lastOverRef = useRef(false)
  const view = frame?.view ?? null
  const actions = frame?.actions ?? EMPTY_ACTIONS

  /** What the landing page sent before the first connection opened (it's
   * drawn while that connection opens: `opensOnLanding`), each with whether
   * it was a solo room's (`sendSolo`); null once it has opened. `onopen`
   * sends them on. A real WebSocket throws on a send while it's connecting. */
  const preOpenRef = useRef<{ readonly data: string; readonly solo: boolean }[] | null>([])
  const send = useCallback((message: ClientMessage) => {
    const data = JSON.stringify(message)
    if (preOpenRef.current !== null) preOpenRef.current.push({ data, solo: false })
    else if (socketOpenRef.current) wsRef.current?.send(data)
    else if (!NOT_HELD.has(message.type) && heldRef.current.length < HELD_MAX) heldRef.current.push(data)
  }, [])
  /** A room only this tab will play in — a blitz, a lesson — created in the
   * tab's own room worker in local mode, on the server otherwise. */
  /** Records the deck this tab sent for `seat` of room `roomId`
   * (`sentDecksRef`), starting afresh for a new room. */
  const noteSentDeck = useCallback((roomId: string, seat: PlayerId, deck: WireDeck) => {
    if (sentDecksRef.current.roomId !== roomId) sentDecksRef.current = { roomId, decks: new Map() }
    sentDecksRef.current.decks.set(seat, deck)
  }, [])

  const sendSolo = useCallback((message: ClientMessage) => {
    const ws = wsRef.current
    const data = JSON.stringify(message)
    if (preOpenRef.current !== null) preOpenRef.current.push({ data, solo: true })
    else if (ws instanceof HybridSocket) ws.sendLocal(data)
    else ws?.send(data)
  }, [])

  /** Asks waiting room `id` for a seat (`take-seat`): the one this tab's
   * token holds there, else the one the browser kept from a tab since closed
   * if nobody is in it (`seatStore.ts`), else whichever is free. */
  const askForSeat = useCallback(
    (id: string, displayName?: string, deck?: WireDeck) => {
      const token =
        loadStoredSeat(id)?.clientToken ?? awaySpareSeat(id, seatsRef.current)?.clientToken ?? newClientToken()
      pendingClaimRef.current = { seat: null, clientToken: token }
      pendingTakeDeckRef.current = deck ?? null
      send({ type: 'take-seat', roomId: id, clientToken: token, displayName, deck })
    },
    [send],
  )

  const openSocket = useCallback(() => {
    // In local mode a blitz's and a lesson's rooms run in a worker in this
    // tab instead (`local/localSocket.ts`); the messages are the same either
    // way, and everything else still goes to the server.
    const ws: RoomSocket = localMode()
      ? new HybridSocket(
          () => new WebSocket(SERVER_URL) as RoomSocket,
          // A table's copy is a game played here too: the server's
          // connection dropping under it isn't the page's to act on.
          () => isLocalRoom(roomIdRef.current) || isTableRoom(roomIdRef.current),
          // A reload into a game played here needn't wait for the server.
          isLocalRoom(new URL(window.location.href).searchParams.get('room')),
          // A game with other people in it, played on each player's own
          // device (`local/tablesMode.ts`): this tab's seat there is the one
          // it holds in the room, by the same token.
          tablesMode()
            ? {
                seatToken: (id) => loadStoredSeat(id)?.clientToken ?? pendingClaimRef.current?.clientToken ?? null,
                // A tab with no seat of its own there: the ones this browser
                // kept from tabs since closed, the table's to give or not.
                // The one it gives is this tab's own from then on.
                spareTokens: (id) => spareSeats(id).map((s) => s.clientToken),
                adoptSpare: (id, seat) => adoptSpareSeat(id, seat as PlayerId),
              }
            : null,
        )
      : (new WebSocket(SERVER_URL) as RoomSocket)
    wsRef.current = ws
    socketOpenRef.current = false
    isPlayingRef.current = false
    // Whatever the last connection was asked went with it: nothing is on
    // its way on this one. Kept (before 2026-12-10), a claim the old
    // connection had confirmed read as confirmed on the new one too, so a
    // page back from a dropped connection showed itself seated in a waiting
    // room where the server had let its seat go, and "Ready" was refused.
    pendingClaimRef.current = null
    pendingTakeDeckRef.current = null
    afterTakeRef.current = null
    // A room asked for on the landing page before the connection opened is
    // still to be sent; any other create went with the last connection.
    if (!(preOpenRef.current ?? []).some((queued) => queued.data.includes('"type":"create-room"'))) creatingRef.current = 0
    if (slowDownTimerRef.current !== null) window.clearTimeout(slowDownTimerRef.current)
    slowDownTimerRef.current = null
    const isCurrent = () => wsRef.current === ws
    if (ws instanceof HybridSocket) {
      ws.onlink = (up) => {
        // A solo game needs nothing of the server: its drop is nobody's news.
        if (isCurrent()) setLinkDown(!up && isTableRoom(roomIdRef.current))
      }
    }

    const joinRoomId = (id: string) => {
      joiningRef.current = true
      mayTakeSeatRef.current = true
      roomIdRef.current = id
      if (leftRoomRef.current === id) leftRoomRef.current = null
      send({ type: 'join-room', roomId: id, hostToken: loadHostToken(id) })
    }

    ws.onopen = () => {
      if (!isCurrent()) return
      const preOpen = preOpenRef.current ?? []
      preOpenRef.current = null
      socketOpenRef.current = true
      if (heldRef.current.length > 0) {
        const at = Date.now()
        reopenedAtRef.current = at
        window.setTimeout(() => {
          // Still open, and not opened again since: nothing can have been
          // kept after this reopen, so whatever is left is from before it.
          if (socketOpenRef.current && reopenedAtRef.current === at) heldRef.current = []
        }, HELD_GRACE_MS)
      }
      // A new connection is sent the whole log on its first frame; until
      // then there's nothing to add to. And from here on, frames need carry
      // only the events this socket hasn't had.
      eventLogRef.current = NO_EVENT_LOG
      send({ type: 'event-deltas' })
      reconnectAttemptRef.current = 0
      setEverConnected(true)
      setError(null)
      const url = new URL(window.location.href)
      const fromUrl = url.searchParams.get('room')
      const lesson = fromUrl ? null : takeLessonFromUrl()
      const firstGame = !fromUrl && takeFirstGameFromUrl()
      const blitzFromUrl = fromUrl ? null : takeBlitzFromUrl()
      // A join clicked on the landing before now put its room in the URL, so
      // the join here is that one: what it queued is dropped, not sent twice.
      if (fromUrl) {
        joinRoomId(fromUrl)
      } else {
        setStatus('no-room')
        for (const { data, solo } of preOpen) {
          if (solo && ws instanceof HybridSocket) ws.sendLocal(data)
          else ws.send(data)
        }
        // What the landing page was asked while the connection was down.
        for (const data of heldRef.current.splice(0)) ws.send(data)
        // "Play again", or Learn Commander from a lobby: a room of its own.
        if (lesson !== null) startTutorialRef.current(lesson)
        // The way on from Learn Commander.
        else if (firstGame) startFirstGameRef.current()
        // The deck builder's Blitz button. The builder checked the deck
        // against the card pool before sending it here; this checks it again
        // without one, for a deck changed or deleted in another tab since.
        else if (blitzFromUrl !== null) {
          const ready = blitzReady(blitzFromUrl.deck, 'saved')
          if ('report' in ready) {
            // Already one of the player's decks: no offer to save it.
            blitzRef.current(ready.deck, ready.report, { against: blitzFromUrl.against, offerSave: false })
          } else setError(ready.problem)
        }
        // A dev build's `?check=<title>`: a builder room, whose Manual checks
        // list takes the parameter and plays that test (e2e/run-check.mjs).
        else if (import.meta.env.DEV && url.searchParams.has(CHECK_PARAM)) {
          const hostToken = newClientToken()
          pendingHostTokenRef.current = hostToken
          pendingBuilderRef.current = true
          send({ type: 'builder-create', hostToken })
        }
      }
    }

    ws.onmessage = (event) => {
      if (!isCurrent()) return
      const message = JSON.parse(event.data as string) as ServerMessage
      switch (message.type) {
        case 'room-created': {
          creatingRef.current = 0
          if (pendingLoadRef.current !== null) {
            // A saved game, opened: its seat is held by this token already,
            // so the page comes to the room as after a reload.
            // One with friends in it is a waiting room on the server, this
            // tab its host by the same token.
            if (message.seat !== undefined) storeSeat(message.roomId, message.seat, pendingLoadRef.current)
            storeHostToken(message.roomId, pendingLoadRef.current)
            pendingLoadRef.current = null
          }
          if (pendingHostTokenRef.current !== null) {
            storeHostToken(message.roomId, pendingHostTokenRef.current)
            pendingHostTokenRef.current = null
            // A lobby's room: a blitz's sets its own speed, a lesson keeps
            // the server's.
            if (pendingBlitzRef.current === null && pendingTutorialRef.current === null) newRoomRef.current = message.roomId
          }
          // A lobby's game moved into this tab takes the blitz's way in but
          // is no blitz (a bug report, 2026-12-08: it offered "Blitz again").
          if (pendingBlitzRef.current !== null && pendingBlitzRef.current.fromLobby !== true) setBlitzRoomId(message.roomId)
          if (pendingTutorialRef.current !== null) pendingTutorialRef.current.seat = message.seat ?? null
          roomIdRef.current = message.roomId
          setRoomId(message.roomId)
          window.history.replaceState(null, '', roomUrl(message.roomId))
          joinRoomId(message.roomId)
          return
        }
        case 'room-joined': {
          // A seat-board refresh the server sent before it saw my
          // `leave-room` — I've already left, so it mustn't pull me back in.
          if (message.roomId !== roomIdRef.current) return
          // A blitz's room, or a lobby's game moving into this tab, on its
          // way to its first frame: the seat board on screen (a lobby's, its
          // Start game saying "Starting…") stays as it is until then, rather
          // than the new room's empty seats and a Start game button flashing
          // past as if the click had failed (a bug report, 2026-11-12).
          const blitzBound = pendingBlitzRef.current !== null && message.pending === true
          // The seat board as the server now has it: whatever it was asked.
          if (!blitzBound) endLobbyRequest()
          // The answer to this connection's own `join-room`, as against a
          // refresh of a board it is already looking at.
          const answersJoin = joiningRef.current
          joiningRef.current = false
          roomIdRef.current = message.roomId
          setRoomId(message.roomId)
          if (!blitzBound) {
            setSeats(message.seats)
            seatsRef.current = message.seats
          }
          setIsHost(message.isHost)
          setBotSpeedState(message.botSpeed)
          setRoomSettingsState(message.settings ?? null)
          setRoomPending(message.pending === true)
          setSavedGame(message.pending === true ? (message.saved ?? null) : null)
          roomPendingRef.current = message.pending === true
          setRoomSpectators(message.spectators ?? 0)
          // Watching, not seated: the seat board as it changes, no seat.
          if (message.spectating === true) {
            setWatching(watchingRef, message.roomId)
            setSpectating(true)
            setSeat(null)
            setStatus('waiting-for-players')
            return
          }
          // Back on a new connection to a room this page was watching: the
          // server forgot the watcher with its socket, so it asks again
          // (left as it was, the page said "spectating" and was sent nothing).
          if (answersJoin && watchingRef.current === message.roomId) {
            send({ type: 'spectate-room', roomId: message.roomId })
            return
          }
          setSpectating(false)
          // A blitz's room, just made: take the first seat with the deck,
          // ready, fill the rest with bots and start, all in one go (the
          // server handles a socket's messages in order). Until the first
          // frame, the landing page stays up saying so, rather than the
          // seat board flashing past.
          const blitz = pendingBlitzRef.current
          // A lobby's game moved into this tab (`startGame`) goes the same
          // way, keeping its seat, settings and bot speed.
          if (blitz !== null && message.pending === true) {
            if (!blitz.sent) {
              blitz.sent = true
              const at = Math.min(blitz.seatIndex ?? 0, message.seats.length - 1)
              const mine = message.seats[at]
              const others = message.seats.filter((_, i) => i !== at)
              if (blitz.settings) {
                // Who goes first by their place: this room's seats have
                // names of their own, and one it lacks has it refuse the lot.
                const first = blitz.firstIndex == null ? undefined : message.seats[blitz.firstIndex]
                const settings: RoomSettings = { ...blitz.settings, firstPlayer: first?.player ?? 'random' }
                send({ type: 'set-room-settings', roomId: message.roomId, settings })
              }
              // A blitz has no waiting room to set house rules in, and
              // nobody else at the table: take-backs without limit, always,
              // whatever a waiting room last set (the user, 2026-11-21 and
              // 2026-12-10).
              else if (blitz.settings === undefined) {
                send({ type: 'set-room-settings', roomId: message.roomId, settings: { takeBacks: 'unlimited' } })
              }
              const clientToken = newClientToken()
              pendingClaimRef.current = { seat: mine.player, clientToken }
              const displayName = blitz.name ?? undefined
              send({ type: 'claim-seat', roomId: message.roomId, seat: mine.player, clientToken, deck: blitz.deck, ready: true, ...(displayName ? { displayName } : {}) })
              others.forEach((s, i) => {
                const botName = blitz.botNames?.[i] ?? undefined
                send({ type: 'add-bot', roomId: message.roomId, seat: s.player, deck: blitz.bots[i], ...(botName ? { displayName: botName } : {}) })
              })
              // A lobby's game keeps the lobby's speed; a blitz plays at the
              // one last picked on this device.
              const speed = blitz.botSpeed ?? rememberedBotSpeed()
              if (speed !== null && speed !== message.botSpeed) send({ type: 'set-bot-speed', roomId: message.roomId, speed })
              send({ type: 'start-game', roomId: message.roomId })
            }
            return
          }
          // A waiting room this tab just made opens at the speed its host
          // last picked, not at the server's Slow every time.
          if (newRoomRef.current === message.roomId) {
            newRoomRef.current = null
            const speed = rememberedBotSpeed()
            if (speed !== null && speed !== message.botSpeed && message.isHost && message.pending === true) {
              send({ type: 'set-bot-speed', roomId: message.roomId, speed })
            }
            // Take-backs as this device last set them (on unless turned off),
            // not the server's off every time.
            const takeBacks = rememberedTakeBacks() ? 'unlimited' : 0
            if (message.isHost && message.pending === true && (message.settings?.takeBacks ?? 0) !== takeBacks) {
              send({ type: 'set-room-settings', roomId: message.roomId, settings: { takeBacks } })
            }
          }
          // A tutorial room, just made: claim the seat it kept for this tab.
          // Its game is already dealt, so straight to the first frame.
          const lesson = pendingTutorialRef.current
          if (lesson !== null && lesson.seat !== null && message.pending !== true) {
            pendingTutorialRef.current = null
            const clientToken = newClientToken()
            pendingClaimRef.current = { seat: lesson.seat, clientToken }
            send({ type: 'claim-seat', roomId: message.roomId, seat: lesson.seat, clientToken })
            return
          }
          let pending = pendingClaimRef.current
          // Where the server has this connection sitting in a waiting room:
          // its word, not what this page last asked for.
          const sitting = message.pending === true ? (message.seat ?? null) : undefined
          if (pending && pending.seat === null && message.pending !== true) {
            // The game started while this page's `take-seat` was on its way
            // (a connection back as the host pressed Start): there is no
            // seat board to be seated at now. A seat its token holds in the
            // game is claimed below, as for any page coming to a game.
            pendingClaimRef.current = null
            pendingTakeDeckRef.current = null
            afterTakeRef.current = null
            pending = null
          }
          if (pending && pending.seat === null) {
            // A `take-seat` in flight: the server names the seat it gave us.
            // A board refresh from before it was handled has none yet.
            const given = message.seat ?? null
            if (given === null) return
            if (pendingTakeDeckRef.current !== null) noteSentDeck(message.roomId, given, pendingTakeDeckRef.current)
            pendingTakeDeckRef.current = null
            pendingClaimRef.current = null
            storeSeat(message.roomId, given, pending.clientToken)
            setWatching(watchingRef, null)
            setSeat(given)
            setStatus('waiting-for-players')
            // Ready pressed while the seat was still on its way: asked for
            // now, for the seat the server gave.
            const after = afterTakeRef.current
            afterTakeRef.current = null
            if (after !== null) {
              if (after.deck !== undefined) noteSentDeck(message.roomId, given, after.deck)
              pendingClaimRef.current = { seat: given, clientToken: pending.clientToken }
              send({ type: 'claim-seat', roomId: message.roomId, seat: given, clientToken: pending.clientToken, ...after })
            }
            return
          }
          if (pending && pending.seat !== null) {
            // A claim of this page's is on its way. In a waiting room the
            // server says where this connection sits: a board sent before it
            // handled the claim (someone else's change crossing it) doesn't
            // have us there yet, and the answer is still to come. In a game
            // the answer is a frame, or an `error`.
            if (message.pending !== true || (sitting !== undefined && sitting !== pending.seat)) {
              if (sitting !== undefined && sitting !== null) setSeat(sitting)
              return
            }
            // My own claim-seat succeeded — an outright rejection would
            // have come back as `error` instead. The room just isn't ready
            // to start yet (see the server's `PendingRoom`) — persist the
            // claim now rather than waiting for a `state` that might be a
            // while off, so a refresh while waiting still reclaims the same
            // seat; stay on this status showing a waiting panel until a
            // real `state` promotes us.
            pendingClaimRef.current = null
            storeSeat(message.roomId, pending.seat, pending.clientToken)
            setWatching(watchingRef, null)
            setSeat(pending.seat)
            setStatus('waiting-for-players')
            return
          }
          if (sitting !== undefined) {
            // A waiting room, with nothing of this page's on its way.
            if (sitting !== null) {
              setSeat(sitting)
              setStatus('waiting-for-players')
              return
            }
            // Not seated on this connection. A new connection to a room this
            // page sat in (a dropped Wi-Fi, a laptop woken) asks for its
            // seat again, with the token, name and deck it had: readied, the
            // seat was held for it; not readied, it was let go and is taken
            // again. Once a join: a page whose seat went to another tab with
            // its token stays out of it (`mayTakeSeatRef`).
            //
            // A saved game's waiting room gives no seat but one asked for by
            // name: this tab's own there (the opener's from the start, or
            // one chosen before a reload), unless someone else is in it.
            const own = message.saved !== undefined ? loadStoredSeat(message.roomId) : null
            const there = own === null ? undefined : message.seats.find((s) => s.player === own.seat)
            if (mayTakeSeatRef.current && own !== null && there !== undefined && !(there.claimed && there.online)) {
              mayTakeSeatRef.current = false
              pendingClaimRef.current = { seat: own.seat, clientToken: own.clientToken }
              send({
                type: 'claim-seat',
                roomId: message.roomId,
                seat: own.seat,
                clientToken: own.clientToken,
                ...(there.displayName !== null ? { displayName: there.displayName } : {}),
                ready: true,
              })
              return
            }
            const last = lastSeatAskRef.current
            if (message.saved === undefined && mayTakeSeatRef.current && last !== null && last.roomId === message.roomId) {
              mayTakeSeatRef.current = false
              askForSeat(message.roomId, last.displayName, last.deck)
              return
            }
            setSeat(null)
            setStatus('choosing-seat')
            return
          }
          const stored = loadStoredSeat(message.roomId)
          // No seat of this tab's in a game under way: the one this browser
          // kept from a tab since closed, where nobody is in it
          // (`seatStore.ts`). The room's link opened again after the tab was
          // closed by accident is the player's way back to their seat.
          // Only as the answer to this page's own join, never on a seat
          // board shown again as people come and go (a page on the seat
          // screen of a game under way is told, since 2026-12-10): the seat
          // of another tab of this browser, closed since, shows as Away with
          // its "Take this seat" like anyone's, and a table's copy can't
          // seat the page by a token the table hasn't seated it by.
          const mine =
            stored ?? (message.pending !== true && answersJoin ? awaySpareSeat(message.roomId, message.seats) : null)
          // A scenario builder just opened, or — in a dev build — a game
          // already under way with no seat of this tab's (a dev-rooms
          // board): take the first seat free and go straight to the board.
          // The seat picker there was the lobby's seat board, deck pickers
          // and a Ready button that only claimed the seat. A full room still
          // gets the picker, to spectate.
          if (!mine && message.pending !== true && (pendingBuilderRef.current || import.meta.env.DEV)) {
            pendingBuilderRef.current = false
            const free = message.seats.find((s) => !s.claimed && !s.isBot)
            if (free !== undefined) {
              const clientToken = newClientToken()
              pendingClaimRef.current = { seat: free.player, clientToken }
              send({ type: 'claim-seat', roomId: message.roomId, seat: free.player, clientToken })
              return
            }
          }
          // In a waiting room the seat board takes a seat itself (`takeSeat`,
          // which reuses the stored token, so a readied seat comes back and
          // an un-readied one, freed when this device dropped, is taken
          // again with the deck it had).
          if (mine && message.pending !== true) {
            pendingClaimRef.current = {
              seat: mine.seat,
              clientToken: mine.clientToken,
            }
            send({
              type: 'claim-seat',
              roomId: message.roomId,
              seat: mine.seat,
              clientToken: mine.clientToken,
            })
          } else {
            setSeat(null)
            setStatus('choosing-seat')
          }
          return
        }
        case 'state': {
          // A frame from a room this tab has just left, sent before the
          // server saw the leave (a "Blitz again" leaves a finished game for
          // a new room): it would end the new blitz's setup as if its game
          // had begun.
          if (message.roomId === leftRoomRef.current) return
          // A new game state: what paying for anything would use may differ.
          payCacheRef.current.newFrame()
          endLobbyRequest()
          // The frame carries only the events this socket hasn't had: put
          // the whole log back together, which is what everything past here
          // sees. One that doesn't follow on is dropped, never shown or
          // acked, and the whole log asked for again — the answer is the
          // current frame again (eventLog.ts).
          const verdict = receiveFrame(eventLogRef.current, {
            roomId: message.roomId,
            game: message.game,
            eventsFrom: message.eventsFrom,
            events: message.view.events,
          })
          eventLogRef.current = verdict.state
          if (verdict.kind === 'drop') {
            if (verdict.resync) send({ type: 'resync', roomId: message.roomId })
            return
          }
          const events = verdict.log.events
          const view = events === message.view.events ? message.view : { ...message.view, events }
          const wasPlaying = isPlayingRef.current
          isPlayingRef.current = true
          roomPendingRef.current = false
          seatsRef.current = message.seats
          pendingBlitzRef.current = null
          setBlitzing(false)
          setTutorialStarting(false)
          // The game's first frame names every card in it: load their art now.
          if (message.artManifest) prefetchArt(message.artManifest)
          // A `state` for our pending seat confirms the claim — persist it now,
          // and clear any "seat is taken" error from an earlier failed attempt.
          // (A `take-seat` on its way as the game started is answered by a
          // frame too, for the seat its token holds.)
          const pending = pendingClaimRef.current
          if (pending && message.spectating !== true && (pending.seat === null || message.seat === pending.seat)) {
            storeSeat(message.roomId, message.seat, pending.clientToken)
            pendingClaimRef.current = null
            pendingTakeDeckRef.current = null
            afterTakeRef.current = null
          }
          // Watching, to watch again on a new connection; or seated.
          setWatching(watchingRef, message.spectating === true ? message.roomId : null)
          if (!wasPlaying) setError(null)
          // A rematch: what the blitz's import changed was the last game's
          // news, not this one's.
          const game: GameKey = { roomId: message.roomId, game: message.game }
          if (isRematch(lastGameRef.current, game)) {
            setBlitzReport(null)
            setRestarted(!lastOverRef.current)
          }
          lastGameRef.current = game
          lastOverRef.current = view.result.over
          // A player's priority stops are this game's, not the next one's.
          if (message.spectating !== true) stopsBelongTo(`${message.roomId}:${message.game}`)
          // The History log draws a card in the printing a frame showed it in.
          notePrintings(`${message.roomId}:${message.game}`, view.objects)
          setGameNumber(message.game)
          setSpectating(message.spectating === true)
          setCanRematch(message.canRematch === true)
          setSeats(message.seats)
          setSeat(message.seat)
          setTutorial(message.tutorial ?? null)
          setFrame({
            seq: message.seq,
            view,
            actions: message.actions,
            ...(message.tutorial !== undefined ? { tutorial: message.tutorial } : {}),
            ...(message.replaced === true ? { replaced: true as const } : {}),
          })
          // Kept for the replay "Export log" writes into its file.
          recordFrame({
            roomId: message.roomId,
            game: message.game,
            seat: message.seat,
            spectating: message.spectating === true,
            view,
            seats: message.seats,
            replaced: message.replaced === true,
            ...(message.artManifest ? { art: message.artManifest } : {}),
          })
          setAutoPassing(message.autoPassing)
          setAutoPassPaused(message.autoPassPaused)
          setIsHost(message.isHost)
          setBotSpeedState(message.botSpeed)
          setRoomSettingsState(null)
          setFirstPlayerChosen(message.firstPlayerChosen === true)
          setStopped(message.stopped ?? null)
          setBotsPausedState(message.botsPaused === true)
          setCaptureEnabled(message.capture === true)
          setBuilder(message.builder ?? null)
          // A builder's seat switch moves this tab's claim with it: a refresh
          // should come back to the seat it's in now.
          if (message.builder !== undefined) {
            const held = loadStoredSeat(message.roomId)
            if (held && held.seat !== message.seat) storeSeat(message.roomId, message.seat, held.clientToken)
          }
          setStatus('playing')
          return
        }
        case 'pay-preview': {
          if (message.roomId !== roomIdRef.current) return
          // Only for the game as it stands: an answer to a request made
          // before the last frame is about a game that's gone.
          if (payCacheRef.current.answer(message.key, message.previews)) setPayAnswered((n) => n + 1)
          return
        }
        case 'notice': {
          // A table saying this tab's token no longer holds its seat (taken
          // over on another device): the tab's record of the seat goes, and
          // the browser's, so nothing asks for the seat by that token again.
          // Its copy would refuse it, a second message saying the same.
          if (message.code === 'seat-taken-over') {
            const stale = loadStoredSeat(message.roomId)
            if (stale !== null) {
              clearStoredSeat(message.roomId)
              forgetSpareSeat(message.roomId, stale.clientToken)
            }
          }
          if (message.roomId !== roomIdRef.current) return
          setNotice((n) => ({
            message: message.message,
            seq: (n?.seq ?? 0) + 1,
            sticky: message.sticky === true,
            ...(message.code === 'seat-moved' ? { code: 'seat-moved' as const } : {}),
          }))
          return
        }
        case 'capture-list': {
          setCapture((c) => ({ ...c, entries: message.entries, saved: null }))
          return
        }
        case 'capture-options': {
          setCapture((c) => ({
            ...c,
            options: { id: message.id, did: message.did, options: message.options },
            saved: null,
          }))
          return
        }
        case 'capture-saved': {
          setCapture((c) => ({ ...c, saved: message.file }))
          return
        }
        case 'error': {
          // About a room this tab has just left ("room ABCDE has already
          // started", a request of the old room's still in flight): nothing
          // to show, and it mustn't end a "Blitz again"'s setup on its way
          // into the new room.
          const left = leftRoomRef.current
          if (left !== null && message.code === undefined && message.message.includes(`room ${left} `)) return
          endLobbyRequest()
          creatingRef.current = 0
          pendingLoadRef.current = null
          const slowDown = message.code === 'slow-down'
          if (slowDown) {
            // This address sent the server more than it takes in a few
            // seconds (a page reloaded over and over, a household on one
            // connection), and it looked at nothing: whatever was on its way
            // is gone, and says nothing about the room.
            pendingClaimRef.current = null
            pendingTakeDeckRef.current = null
            afterTakeRef.current = null
            const id = roomIdRef.current
            if (id !== null && !isPlayingRef.current) {
              // In a waiting room, or on the way into a room: asked again
              // once the server listens, the page staying where it is. Read
              // as any other error (before 2026-12-10), the answer to a
              // `join-room` meant "no such room": a dozen quick reloads put
              // the player on the landing page, out of their seat.
              setNotice((n) => ({
                message: 'The server is getting a lot of requests from this connection. Trying again in a few seconds…',
                seq: (n?.seq ?? 0) + 1,
              }))
              if (slowDownTimerRef.current === null) {
                slowDownTimerRef.current = window.setTimeout(
                  () => {
                    slowDownTimerRef.current = null
                    if (isCurrent() && socketOpenRef.current && roomIdRef.current === id) joinRoomId(id)
                  },
                  (message.retryMs ?? 5_000) + 300 + Math.random() * 400,
                )
              }
              return
            }
          }
          if (joiningRef.current) {
            // The room itself doesn't exist (e.g. the server restarted) —
            // distinct from a rejected seat claim or in-game dispatch.
            joiningRef.current = false
            roomIdRef.current = null
            setRoomId(null)
            clearRoomFromUrl()
            if (message.code === 'table') {
              // The room is there, but its game is on its players' own
              // devices (a table) and this page can't hold a copy of one:
              // tables are off here, or the tab's worker failed. Said in so
              // many words, not as a room that wasn't found.
              setError("That game is being played on its players' own devices, and this browser can't join it that way.")
              setErrorSeq((n) => n + 1)
              setStatus('no-room')
              return
            }
            setStatus('room-not-found')
            return
          }
          setError(
            slowDown
              ? 'The server is getting a lot of requests from this connection. Give it a few seconds and try again.'
              : message.message,
          )
          setErrorSeq((n) => n + 1)
          // A create the server refused for its limits (full, or this
          // address has too many rooms open): no room was made, so the host
          // token minted for it and a blitz's report of its list go too.
          // (Told to slow down inside a room, nothing was being made.)
          if (message.code !== undefined && !(slowDown && roomIdRef.current !== null)) {
            pendingHostTokenRef.current = null
            setBlitzReport(null)
          }
          // A blitz that went wrong on the way in leaves its room's seat
          // board up, error and all, to carry on from by hand. A lesson
          // refused (an unknown id) leaves the landing page up.
          pendingBlitzRef.current = null
          setBlitzing(false)
          pendingTutorialRef.current = null
          setTutorialStarting(false)
          if (!isPlayingRef.current && roomIdRef.current !== null) {
            // A rejected seat claim — drop the unconfirmed claim. The server
            // follows up with a fresh `room-joined`.
            if (pendingClaimRef.current !== null) {
              const id = roomIdRef.current
              const refused = pendingClaimRef.current.clientToken
              // In a game under way it was the token that was refused: it
              // goes wherever it is kept, so nothing (an auto-reclaim
              // included) retries it in a loop. In a waiting room the claim
              // may have been refused for its deck (one the room doesn't
              // allow, a change while readied) with the seat still this
              // page's: the token stays, and the seat board that follows
              // says where the page sits. Dropped there too (before
              // 2026-12-10), a reload after such a refusal took a second
              // seat and left the first, readied, with nobody in it.
              if (id !== null && !roomPendingRef.current) {
                clearStoredSeat(id)
                forgetSpareSeat(id, refused)
              }
              pendingClaimRef.current = null
              pendingTakeDeckRef.current = null
              afterTakeRef.current = null
            }
            setStatus('choosing-seat')
          }
          return
        }
      }
    }

    ws.onclose = () => {
      if (!isCurrent() || unmountedRef.current) return
      socketOpenRef.current = false
      setLinkDown(false)
      if (statusRef.current !== 'connecting' && statusRef.current !== 'disconnected') droppedFromRef.current = statusRef.current
      // On the landing page, which stays up and usable: what is clicked
      // there waits for the next connection, as on a first visit.
      if (roomIdRef.current === null && preOpenRef.current === null) preOpenRef.current = []
      isPlayingRef.current = false
      // Nothing asked of this connection will be answered now (a room asked
      // for before it ever opened is still waiting to be sent).
      pendingClaimRef.current = null
      pendingTakeDeckRef.current = null
      afterTakeRef.current = null
      if (!(preOpenRef.current ?? []).some((queued) => queued.data.includes('"type":"create-room"'))) creatingRef.current = 0
      if (slowDownTimerRef.current !== null) window.clearTimeout(slowDownTimerRef.current)
      slowDownTimerRef.current = null
      pendingBlitzRef.current = null
      setBlitzing(false)
      endLobbyRequest()
      pendingTutorialRef.current = null
      setTutorialStarting(false)
      setStatus('disconnected')
      const delay = Math.min(1000 * 2 ** reconnectAttemptRef.current, MAX_RECONNECT_DELAY_MS)
      reconnectAttemptRef.current += 1
      reconnectTimeoutRef.current = window.setTimeout(() => openSocketRef.current(), delay)
    }
    ws.onerror = () => {
      if (!isCurrent()) return
      setError('Could not reach the room server.')
      setErrorSeq((n) => n + 1)
    }
  }, [send, noteSentDeck, endLobbyRequest, askForSeat])

  useEffect(() => {
    openSocketRef.current = openSocket
  }, [openSocket])

  useEffect(() => {
    unmountedRef.current = false
    openSocket()
    return () => {
      unmountedRef.current = true
      if (reconnectTimeoutRef.current !== null) {
        window.clearTimeout(reconnectTimeoutRef.current)
        reconnectTimeoutRef.current = null
      }
      wsRef.current?.close()
    }
  }, [openSocket])

  const createRoom = useCallback(() => {
    // One room a click: a second click before the first was answered (a
    // double-click on "Create a game") made a second room, the first left
    // empty on the server with nobody to close it (2026-12-10). A create
    // the server never answers stops counting after a few seconds.
    if (Date.now() - creatingRef.current < CREATE_ANSWER_MS) return
    // (Nor while one asked for before the connection opened is still to go.)
    if ((preOpenRef.current ?? []).some((queued) => queued.data.includes('"type":"create-room"'))) return
    creatingRef.current = Date.now()
    const hostToken = newClientToken()
    pendingHostTokenRef.current = hostToken
    setBlitzReport(null)
    send({ type: 'create-room', hostToken })
  }, [send])

  const blitz = useCallback(
    (deck: WireDeck, report: BlitzReport, { against = DEFAULT_BLITZ_POOL, offerSave = true }: BlitzOptions = {}) => {
      const hostToken = newClientToken()
      pendingHostTokenRef.current = hostToken
      // Bracket 3 unless asked (`DEFAULT_BLITZ_POOL`): the upgraded
      // precons, the bots at their best. A first game is Bracket 2. Not the
      // decks it was last dealt against, while the pool has others (a
      // "Blitz again" deals three new bots).
      const taken = [
        ...(deck.name === undefined ? [] : [deck.name]),
        ...(lastBlitzRef.current?.bots ?? []).flatMap((b) => (b.name === undefined ? [] : [b.name])),
      ]
      const bots = randomBotDecks(BLITZ_PLAYERS - 1, taken, Math.random, against)
      lastBlitzRef.current = { deck, against, offerSave, bots }
      pendingBlitzRef.current = { deck, bots, sent: false }
      setBlitzing(true)
      setBlitzDeck(offerSave ? deck : null)
      setBlitzDeckSaved(false)
      setBlitzReport(
        report.substituted.length > 0 || report.dropped.length > 0 || report.short !== undefined ? report : null,
      )
      sendSolo({ type: 'create-room', hostToken, players: BLITZ_PLAYERS })
    },
    [sendSolo],
  )

  useEffect(() => {
    startFirstGameRef.current = () => {
      const starter = SAMPLE_DECKS.find((d) => d.name === FIRST_GAME_DECK) ?? SAMPLE_DECKS[0]
      blitz(
        {
          cards: starter.cards,
          commanders: starter.commanders,
          name: starter.name,
          ...(starter.printings !== undefined ? { printings: starter.printings } : {}),
        },
        { deckName: starter.name, substituted: [], dropped: [] },
        { against: 'precon', offerSave: false },
      )
    }
    blitzRef.current = blitz
  }, [blitz])

  const dismissBlitzReport = useCallback(() => setBlitzReport(null), [])

  const createTutorial = useCallback(
    (lesson: string) => {
      // A second click while the first is on its way opens nothing more.
      if (pendingTutorialRef.current !== null) return
      const hostToken = newClientToken()
      pendingHostTokenRef.current = hostToken
      pendingTutorialRef.current = { seat: null }
      setBlitzReport(null)
      setTutorialStarting(true)
      sendSolo({ type: 'tutorial-create', lesson, hostToken })
    },
    [sendSolo],
  )
  const saveGame = useCallback(async (): Promise<boolean> => {
    const ws = wsRef.current
    const id = roomIdRef.current
    if (id === null || !(ws instanceof HybridSocket)) return false
    const text = await ws.saveGame(id)
    return text !== null && (await keepSavedGame(text))
  }, [])

  const loadSavedGame = useCallback((text: string) => {
    const ws = wsRef.current
    const token = newClientToken()
    pendingLoadRef.current = token
    setBlitzReport(null)
    setError(null)
    if (ws instanceof HybridSocket && ws.loadGame(text, token)) return
    pendingLoadRef.current = null
    setError("Saved games can't be opened in this browser: they're played on your own device, which isn't working here.")
    setErrorSeq((n) => n + 1)
  }, [])

  useEffect(() => {
    startTutorialRef.current = createTutorial
  }, [createTutorial])

  const tutorialNext = useCallback(
    (step: string) => {
      const id = roomIdRef.current
      if (id !== null) send({ type: 'tutorial-next', roomId: id, step })
    },
    [send],
  )

  const tutorialRetry = useCallback(() => {
    const id = roomIdRef.current
    if (id !== null) send({ type: 'tutorial-retry', roomId: id })
  }, [send])

  const joinRoom = useCallback(
    (id: string) => {
      joiningRef.current = true
      mayTakeSeatRef.current = true
      roomIdRef.current = id
      // Back into a room left earlier: its frames count again.
      if (leftRoomRef.current === id) leftRoomRef.current = null
      setBlitzReport(null)
      window.history.replaceState(null, '', roomUrl(id))
      send({ type: 'join-room', roomId: id, hostToken: loadHostToken(id) })
    },
    [send],
  )

  const setBotSpeed = useCallback(
    (speed: BotSpeed) => {
      const id = roomIdRef.current
      if (id === null) return
      // The next room this device makes opens at it too.
      rememberBotSpeed(speed)
      send({ type: 'set-bot-speed', roomId: id, speed })
    },
    [send],
  )

  const setRoomSettings = useCallback(
    (settings: Partial<RoomSettings>) => {
      const id = roomIdRef.current
      if (id === null) return
      // The next room this device makes, and its next blitz, take it too.
      if (settings.takeBacks !== undefined) rememberTakeBacks(settings.takeBacks !== 0)
      lobbyRequest('settings', () => send({ type: 'set-room-settings', roomId: id, settings }))
    },
    [send, lobbyRequest],
  )

  const setBotsPaused = useCallback(
    (paused: boolean) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'set-bots-paused', roomId: id, paused })
    },
    [send],
  )

  const stepBots = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    send({ type: 'step-bots', roomId: id })
  }, [send])

  const claimSeat = useCallback(
    (chosen: PlayerId, displayName?: string, deck?: WireDeck, ready?: boolean) => {
      const id = roomIdRef.current
      if (id === null) return
      // Reuse the seat's already-stored token when this is an update to a
      // seat we've already claimed (e.g. changing our own deck while
      // un-ready) — a fresh token here would read to the server as a
      // different device trying to steal an already-claimed seat.
      const existing = loadStoredSeat(id)
      const token = existing && existing.seat === chosen ? existing.clientToken : newClientToken()
      // What a new connection asks for this page's seat with again.
      const asked = lastSeatAskRef.current?.roomId === id ? lastSeatAskRef.current : { roomId: id }
      lastSeatAskRef.current = {
        ...asked,
        ...(displayName ? { displayName } : {}),
        ...(deck !== undefined ? { deck } : {}),
      }
      // Not persisted yet — the `room-joined`/`state` handlers store it once
      // the server confirms the claim (see `pendingClaimRef`).
      const key = ready === true ? 'ready' : deck !== undefined ? `deck:${chosen}` : `claim:${chosen}`
      lobbyRequest(key, () => {
        if (pendingClaimRef.current !== null && pendingClaimRef.current.seat === null) {
          // The page's `take-seat` is still on its way, so `chosen` is only
          // where the seat board guessed it would sit: asked for once the
          // server names the seat (`afterTakeRef`). The default name went
          // with the guess; the server has named the seat it gave.
          const typed = displayName !== undefined && !/^Player \d+$/.test(displayName) ? displayName : undefined
          afterTakeRef.current = { ...(typed !== undefined ? { displayName: typed } : {}), ...(deck !== undefined ? { deck } : {}), ...(ready !== undefined ? { ready } : {}) }
          return
        }
        pendingClaimRef.current = { seat: chosen, clientToken: token }
        if (deck !== undefined) noteSentDeck(id, chosen, deck)
        send({ type: 'claim-seat', roomId: id, seat: chosen, clientToken: token, displayName, deck, ready })
      })
    },
    [send, noteSentDeck, lobbyRequest],
  )

  const takeSeat = useCallback(
    (displayName?: string, deck?: WireDeck, asked?: boolean) => {
      const id = roomIdRef.current
      if (id === null) return
      // By itself, once a join (`mayTakeSeatRef`), and only on a connection
      // that can carry it: one that is down asks when it is back. A player's
      // own press (`asked`) is not the page asking by itself.
      if ((!mayTakeSeatRef.current && asked !== true) || !socketOpenRef.current) return
      mayTakeSeatRef.current = false
      lastSeatAskRef.current = { roomId: id, ...(displayName ? { displayName } : {}), ...(deck !== undefined ? { deck } : {}) }
      askForSeat(id, displayName, deck)
    },
    [askForSeat],
  )

  const takeOverSeat = useCallback(
    (chosen: PlayerId) => {
      const id = roomIdRef.current
      if (id === null) return
      lobbyRequest(`take-over:${chosen}`, () => {
        // A token of this tab's own, which the seat is held by from here on.
        // Whatever this tab kept for the room is not it (a seat it was put
        // out of): a table seats the tab by the token it asks with
        // (`seatToken`, in `openSocket`).
        const clientToken = newClientToken()
        clearStoredSeat(id)
        pendingClaimRef.current = { seat: chosen, clientToken }
        // Answered by a frame of the seat, stored then; or by an `error`,
        // the seat board staying up.
        send({ type: 'claim-seat', roomId: id, seat: chosen, clientToken, takeover: true })
      })
    },
    [send, lobbyRequest],
  )

  const concede = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    send({ type: 'concede', roomId: id })
  }, [send])

  const takeBack = useCallback(
    (turn: number) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'take-back', roomId: id, turn })
    },
    [send],
  )

  const sendPassSettings = useCallback(
    (settings: PassSettings) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'set-pass-settings', roomId: id, settings })
    },
    [send],
  )

  const setPermanentPreference = useCallback(
    (object: ObjectId, setting: PermanentPreferenceSetting) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'set-permanent-preference', roomId: id, object, setting })
    },
    [send],
  )

  const askPayPreviews = useCallback(
    (actions: readonly LegalAction[]) => {
      const id = roomIdRef.current
      if (id === null) return
      const request = payCacheRef.current.request(actions)
      if (request !== null) send({ type: 'pay-preview', roomId: id, key: request.key, actions: request.actions })
    },
    [send],
  )

  const payPreviewOf = useCallback(
    (action: LegalAction) => payCacheRef.current.get(action),
    [],
  )

  const setBotTakeover = useCallback(
    (on: boolean) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'bot-takeover', roomId: id, on })
    },
    [send],
  )

  const decidingCast = actions.some((a) => a.kind === 'cast-now')
  const dispatch = useCallback(
    (action: Action) => {
      const id = roomIdRef.current
      if (id === null) return
      // A cast a resolving spell asked for ("you may cast that card" — the
      // `cast-now` decision) is built by the ordinary cast steps and sent as
      // that decision's answer: one cast face down too (morph), which its way
      // doesn't tell from any other.
      const sent: Action =
        action.type === 'cast-spell' && (action.via === 'effect' || (action.via === 'face-down' && decidingCast))
          ? { type: 'cast-now', player: action.player, cast: action }
          : action
      // A pass made by hand, for the "your turn ended on its own" notice.
      if (sent.type === 'pass-priority') noteHandPass()
      send({ type: 'dispatch', roomId: id, action: sent })
    },
    [send, decidingCast],
  )

  const ackFrame = useCallback(
    (seq: number) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'ack', roomId: id, seq })
    },
    [send],
  )

  const addBot = useCallback(
    (seat: PlayerId, deck?: WireDeck, pool?: string) => {
      const id = roomIdRef.current
      if (id === null) return
      lobbyRequest(`add-bot:${seat}:${pool ?? ''}`, () => {
        if (deck !== undefined) noteSentDeck(id, seat, deck)
        send({ type: 'add-bot', roomId: id, seat, deck })
      })
    },
    [send, noteSentDeck, lobbyRequest],
  )

  const fillBots = useCallback(
    (decks: readonly WireDeck[], pool?: string) => {
      const id = roomIdRef.current
      if (id === null) return
      // One message, so one answer: the server seats them all or none. The
      // decks aren't noted as sent (which seat gets which is the server's to
      // say); a game moved into this tab finds each by its name, which every
      // bot pool's deck has (`lobby/localStart.ts`).
      lobbyRequest(`fill-bots:${pool ?? ''}`, () => send({ type: 'fill-bots', roomId: id, decks }))
    },
    [send, lobbyRequest],
  )

  const setBotDeck = useCallback(
    (seat: PlayerId, deck: WireDeck) => {
      const id = roomIdRef.current
      if (id === null) return
      lobbyRequest(`deck:${seat}`, () => {
        noteSentDeck(id, seat, deck)
        send({ type: 'set-bot-deck', roomId: id, seat, deck })
      })
    },
    [send, noteSentDeck, lobbyRequest],
  )

  const leaveRoom = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    send({ type: 'leave-room', roomId: id })
    leftRoomRef.current = id
    // The server has just freed the seat, so the stored claim would only
    // reclaim someone else's the next time this room is joined. The one
    // the browser keeps for a closed tab goes with it, if it is this tab's.
    const mine = loadStoredSeat(id)
    if (mine !== null) forgetSpareSeat(id, mine.clientToken)
    clearStoredSeat(id)
    pendingClaimRef.current = null
    pendingTakeDeckRef.current = null
    afterTakeRef.current = null
    lastSeatAskRef.current = null
    mayTakeSeatRef.current = false
    setWatching(watchingRef, null)
    if (slowDownTimerRef.current !== null) window.clearTimeout(slowDownTimerRef.current)
    slowDownTimerRef.current = null
    joiningRef.current = false
    roomIdRef.current = null
    clearRoomFromUrl()
    setRoomId(null)
    setSeats([])
    seatsRef.current = []
    setSeat(null)
    setRoomPending(false)
    setSavedGame(null)
    roomPendingRef.current = false
    setSpectating(false)
    setIsHost(false)
    setError(null)
    setBlitzReport(null)
    setStatus('no-room')
  }, [send])

  /** "Blitz again": out of this room, and the same deck dealt against three
   * new bots (`blitz` skips the last ones' decks). Its stand-ins were reported
   * the first time, so not again; a deck saved since isn't offered again. */
  const blitzAgain = useCallback(() => {
    const last = lastBlitzRef.current
    if (last === null) return
    leaveRoom()
    blitz(
      last.deck,
      { deckName: last.deck.name ?? '', substituted: [], dropped: [] },
      { against: last.against, offerSave: last.offerSave && !blitzDeckSaved },
    )
  }, [leaveRoom, blitz, blitzDeckSaved])

  const toSeatScreen = useCallback(() => {
    storeWatching(null)
    window.location.reload()
  }, [])

  const spectate = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    pendingClaimRef.current = null
    pendingTakeDeckRef.current = null
    afterTakeRef.current = null
    setError(null)
    // Pressed by the player: a reload watches again (`setWatching`).
    storeWatching(id)
    send({ type: 'spectate-room', roomId: id })
  }, [send])

  const addSeat = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    lobbyRequest('add-seat', () => send({ type: 'add-seat', roomId: id }))
  }, [send, lobbyRequest])

  const removeSeat = useCallback(
    (seat: PlayerId) => {
      const id = roomIdRef.current
      if (id === null) return
      lobbyRequest(`remove-seat:${seat}`, () => send({ type: 'remove-seat', roomId: id, seat }))
    },
    [send, lobbyRequest],
  )

  const setReady = useCallback(
    (ready: boolean) => {
      const id = roomIdRef.current
      if (id === null) return
      lobbyRequest('ready', () => send({ type: 'set-ready', roomId: id, ready }))
    },
    [send, lobbyRequest],
  )

  /**
   * Starts the waiting room's game — in this tab, when it's yours alone: you
   * host and sit at it, every other seat is a bot, and nobody watches
   * (`lobby/localStart.ts`). Then, as a blitz does, the same table is built
   * in this tab's worker and started there, and the server's room is left.
   * Anything else, or no local rooms in this tab, starts it on the server.
   */
  const startGameNow = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    const verdict = localMode()
      ? localStart({
          seats,
          seat,
          isHost,
          pending: roomPending,
          spectators: roomSpectators,
          settings: roomSettings,
          botSpeed,
          sent: sentDecksRef.current.roomId === id ? sentDecksRef.current.decks : new Map(),
          saved: listDecks().map(wireDeck),
        })
      : null
    if (verdict === null || !('local' in verdict)) {
      send({ type: 'start-game', roomId: id })
      return
    }
    const plan = verdict.local
    // "Starting…" until the game's first frame here (or an error), however
    // long a slow machine takes to build it: not the lobby's usual backstop.
    if (lobbyTimerRef.current !== null) window.clearTimeout(lobbyTimerRef.current)
    lobbyTimerRef.current = null
    send({ type: 'leave-room', roomId: id })
    clearStoredSeat(id)
    pendingClaimRef.current = null
    const hostToken = newClientToken()
    pendingHostTokenRef.current = hostToken
    pendingBlitzRef.current = {
      deck: plan.deck,
      bots: plan.bots,
      sent: false,
      fromLobby: true,
      seatIndex: plan.seatIndex,
      firstIndex: plan.firstIndex,
      settings: plan.settings,
      botSpeed: plan.botSpeed,
      name: plan.name,
      botNames: plan.botNames,
    }
    setBlitzing(true)
    setBlitzReport(null)
    sendSolo({ type: 'create-room', hostToken, players: seats.length })
  }, [send, sendSolo, seats, seat, isHost, roomPending, roomSpectators, roomSettings, botSpeed])

  /** `startGameNow`, once: a second click before the server (or the local
   * start) answers started a solo game twice (`lobbyBusy`). */
  const startGame = useCallback(() => lobbyRequest('start', startGameNow), [lobbyRequest, startGameNow])

  const rematch = useCallback(
    (restart = false) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'rematch', roomId: id, ...(restart ? { restart: true as const } : {}) })
    },
    [send],
  )
  const dismissRestarted = useCallback(() => setRestarted(false), [])

  const passTurn = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    noteHandPass()
    send({ type: 'pass-turn', roomId: id })
  }, [send])

  const autoPass = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    noteHandPass()
    send({ type: 'auto-pass', roomId: id })
  }, [send])

  const resolveAll = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    noteHandPass()
    send({ type: 'resolve-all', roomId: id })
  }, [send])

  const captureList = useCallback(() => {
    const id = roomIdRef.current
    if (id === null) return
    send({ type: 'capture-list', roomId: id })
  }, [send])

  const captureOptions = useCallback(
    (capture: number) => {
      const id = roomIdRef.current
      if (id === null) return
      send({ type: 'capture-options', roomId: id, id: capture })
    },
    [send],
  )

  const captureSave = useCallback(
    (capture: number, expect: number | 'not-this', note: string, name?: string) => {
      const id = roomIdRef.current
      if (id === null) return
      send({
        type: 'capture-save',
        roomId: id,
        id: capture,
        expect,
        note,
        ...(name !== undefined && name.trim() !== '' ? { name } : {}),
      })
    },
    [send],
  )

  const captureReport = useCallback(
    (title: string, description: string, image?: string) => {
      const id = roomIdRef.current
      if (id === null) return
      send({
        type: 'capture-report',
        roomId: id,
        title,
        description,
        ...(image !== undefined ? { image } : {}),
      })
    },
    [send],
  )

  const clearCapture = useCallback(() => setCapture(NO_CAPTURE), [])

  const createBuilder = useCallback(() => {
    const hostToken = newClientToken()
    pendingHostTokenRef.current = hostToken
    pendingBuilderRef.current = true
    send({ type: 'builder-create', hostToken })
  }, [send])

  const builderUpdate = useCallback(
    (spec: ScenarioSpec) => {
      const id = roomIdRef.current
      if (id !== null) send({ type: 'builder-update', roomId: id, spec })
    },
    [send],
  )

  const builderStart = useCallback(() => {
    const id = roomIdRef.current
    if (id !== null) send({ type: 'builder-start', roomId: id })
  }, [send])

  const builderStop = useCallback(
    (snapshot: boolean) => {
      const id = roomIdRef.current
      if (id !== null) send({ type: snapshot ? 'builder-snapshot' : 'builder-stop', roomId: id })
    },
    [send],
  )

  const builderSeat = useCallback(
    (to: PlayerId) => {
      const id = roomIdRef.current
      if (id !== null) send({ type: 'builder-seat', roomId: id, seat: to })
    },
    [send],
  )

  const nameOf = useCallback((id: ObjectId): string => nameInView(view, id), [view])

  const clearError = useCallback(() => setError(null), [])
  const clearNotice = useCallback(() => setNotice(null), [])
  // Back in the waiting room it was in, as it was (seated, or still picking
  // a seat): what it was asked meanwhile is sent now. A page seated before
  // the drop passes through the seat picker on its way back, and waits. In a
  // game, or out of the room, those clicks were made on something that isn't
  // there any more, and they go.
  // A page that was still on its way to a seat comes back seated, since it
  // asks for its seat again: that is no less than where it was, and its
  // clicks go too. They never did (2026-12-10: a drop landing as the seat's
  // answer does is recorded as "picking a seat" as well, `statusRef` being
  // a render behind, and a browser test lost its click that way once).
  useEffect(() => {
    if (heldRef.current.length === 0 || !socketOpenRef.current) return
    if (status === 'connecting' || status === 'disconnected') return
    const lobby = status === 'waiting-for-players' || status === 'choosing-seat'
    const from = droppedFromRef.current
    const whereItWas = status === from || (status === 'waiting-for-players' && from === 'choosing-seat')
    if (lobby && !whereItWas) return
    const held = heldRef.current.splice(0)
    if (!lobby) return
    for (const data of held) {
      const id = (JSON.parse(data) as { roomId?: unknown }).roomId
      if (id === undefined || id === roomIdRef.current) wsRef.current?.send(data)
    }
  }, [status, seat])

  const reconnect = useCallback(() => {
    // Down under a table: only the server's side is opened again.
    const ws = wsRef.current
    if (socketOpenRef.current && ws instanceof HybridSocket) {
      ws.retryServer()
      return
    }
    if (reconnectTimeoutRef.current !== null) {
      window.clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }
    reconnectAttemptRef.current = 0
    setStatus('connecting')
    setError(null)
    openSocket()
  }, [openSocket])

  // In turn order *starting right after this seat* (wrapping around), not
  // just "everyone else in the array" — so a seating layout (the quadrant
  // grid) can place the next player after you, then the next, etc. in a
  // consistent rotation regardless of where you sit in the raw turn order.
  // Round the table (`seatingOf`): a reversed turn order (Aeon Engine)
  // doesn't move anyone's seat.
  const opponents = (() => {
    if (!view || seat === null) return []
    const order = seatingOf(view)
    const i = order.indexOf(seat)
    return [...order.slice(i + 1), ...order.slice(0, i)]
  })()

  return {
    status,
    everConnected,
    linkDown,
    error,
    errorSeq,
    roomId,
    seats,
    seat,
    opponents,
    frame,
    view,
    actions,
    autoPassing,
    autoPassPaused,
    isHost,
    botSpeed,
    setBotSpeed,
    roomSettings,
    setRoomSettings,
    firstPlayerChosen,
    stopped,
    botsPaused,
    setBotsPaused,
    stepBots,
    revision: frame?.seq ?? 0,
    ackFrame,
    createRoom,
    blitz,
    blitzing,
    blitzReport,
    blitzDeck: blitzRoomId !== null && blitzRoomId === roomId ? blitzDeck : null,
    blitzDeckSaved,
    saveBlitzDeck,
    dismissBlitzReport,
    blitzRoom: blitzRoomId !== null && blitzRoomId === roomId,
    blitzAgain: blitzRoomId !== null && blitzRoomId === roomId ? blitzAgain : null,
    gameNumber,
    canRematch,
    rematch,
    restarted,
    dismissRestarted,
    joinRoom,
    leaveRoom,
    claimSeat,
    takeSeat,
    takeOverSeat,
    roomPending,
    spectating,
    spectate,
    toSeatScreen,
    concede,
    takeBack,
    setBotTakeover,
    sendPassSettings,
    setPermanentPreference,
    askPayPreviews,
    payPreviewOf,
    addBot,
    fillBots,
    setBotDeck,
    addSeat,
    lobbyBusy,
    removeSeat,
    setReady,
    startGame,
    dispatch,
    passTurn,
    autoPass,
    resolveAll,
    captureEnabled,
    capture,
    captureList,
    captureOptions,
    captureSave,
    captureReport,
    clearCapture,
    builder,
    createBuilder,
    builderUpdate,
    builderStart,
    builderStop,
    builderSeat,
    tutorial,
    createTutorial,
    canSaveGame: (isLocalRoom(roomId) || isTableRoom(roomId)) && !spectating && tutorial === null,
    savedGame,
    saveGame,
    loadSavedGame,
    tutorialStarting,
    tutorialNext,
    tutorialRetry,
    nameOf,
    clearError,
    clearNotice,
    notice,
    reconnect,
  }
}
