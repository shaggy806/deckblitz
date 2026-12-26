import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { PlayerId } from 'engine/client'
import type { NetworkGame } from '../net/useNetworkGame.ts'
import type { SeatCommander } from 'protocol'
import { playerLabel, SEAT_CLASSES } from '../format.ts'
import { commanderPrintings, deckLabel, getActiveDeck, setActive } from '../deck-builder/decks.ts'
import type { DeckContents, PickableDeck } from '../deck-builder/decks.ts'
import { wireDeck } from './blitzDeck.ts'
import { CommanderArt } from './CommanderArt.tsx'
import { DeckPickerModal } from './DeckPickerModal.tsx'
import { HouseRulesPanel, RoomSettingsPanel } from './RoomSettingsPanel.tsx'
import { BOT_DECK_POOLS, randomBotDeck } from './randomBotDeck.ts'
import './lobby.css'

/** A table is 2-4 seats. Mirrors `PendingRoom`'s own limits, which are what
 * actually enforce this — these only decide whether to draw the control. */
const MIN_SEATS = 2
const MAX_SEATS = 4
/** A phone's double-tap may not count its second tap as a double-click
 * (2026-12-11): a "Take it" this soon after the question is that tap. */
const TAKE_IT_GRACE_MS = 500

/**
 * The seat-picker/waiting-room board: one panel per seat, side by side, each
 * showing who's sitting there and what deck (and commander) they're
 * bringing — with a blank "+" slot for a still-undecided seat. Shared
 * between `SeatPickerScreen` (before I've claimed a seat — my own panel
 * doubles as the join form) and `WaitingForPlayersScreen` (after — I'm just
 * watching the rest of the table fill in).
 *
 * Filling every seat doesn't start the game by itself: each seat has to
 * ready up (a green outline — bots always are) and the *Start game* button
 * at the bottom only lights up once every seat has. Un-readying (mine only)
 * reopens my own deck slot for editing; a readied deck is locked until then.
 *
 * This is also where the table gets its size (2-4 seats), via an "Add player"
 * tile the size of a seat on the end of the row and a small × on any seat
 * nobody is sitting in.
 * That question used to be asked on the landing page instead, as three "N
 * players" buttons above "Create a game" — before anyone had seen a seat, in
 * a layout where nothing tied the counts to the button below them. Here the
 * seats are on screen, and a wrong guess costs one click rather than a whole
 * new room.
 *
 * Choosing a deck never navigates away to `/deck-builder` — the old flow's
 * dead end, since that page has no room context and there was no way back to
 * this room short of re-entering its code by hand. The popup this opens
 * (`DeckPickerModal`) picks from decks already on this browser; its own
 * "Build or import a deck" link carries `?room=<code>` along so the deck
 * builder's own back link can return here instead.
 *
 * Everything that shapes the table for everyone — seats, bots and their
 * decks, bot speed, starting — is the host's (`game.isHost`, the room's
 * creator); everyone else sees those controls' results but not the controls,
 * since the server refuses them. Your own seat, deck and ready state are
 * always yours.
 *
 * Two boxes side by side: the room's own — its header (`children`: the room
 * code and the way back) over the seats — sized to the seats, and the room's
 * settings and Start game in a box of their own at the screen's right edge.
 * One box holding both ran the screen's width: a long, mostly empty panel
 * around a small table.
 */
export function SeatBoard({
  game,
  children,
  below,
}: {
  readonly game: NetworkGame
  readonly children?: ReactNode
  /** Under the seats, in the room's box: a full table's Spectate (the user,
   * 2026-12-10: it sat above the tiles). */
  readonly below?: ReactNode
}) {
  const joined = game.seat !== null
  const nextSeatIndex = game.seats.findIndex((s) => !s.claimed && !s.isBot)
  const nextSeat = nextSeatIndex === -1 ? null : game.seats[nextSeatIndex]
  // The seat this device either already holds, or would claim on "Ready" —
  // `null` once every seat is spoken for and I'm not one of them.
  // A saved game's waiting room: each person says which seat was theirs, and
  // that is all there is to choose.
  const saved = game.savedGame
  const mySeatPlayer = game.spectating ? null : joined ? game.seat : saved !== null ? null : nextSeat?.player ?? null
  const mySeatStatus = joined ? game.seats.find((s) => s.player === game.seat) : undefined
  const amReady = mySeatStatus?.ready ?? false

  const [name, setName] = useState('')
  const [myDeck, setMyDeck] = useState<DeckContents | null>(() => getActiveDeck())
  const [pickerSeat, setPickerSeat] = useState<PlayerId | null>(null)
  /** The seat of a game under way whose "Take this seat" is being confirmed. */
  const [takingOver, setTakingOver] = useState<PlayerId | null>(null)
  /** When "Take this seat" was pressed: "Take it" ignores a click within
   * `TAKE_IT_GRACE_MS` of it, whatever click count the browser gives. */
  const askedAtRef = useRef(0)

  // Arriving in a waiting room takes a seat straight away, un-readied: until
  // it did, every device that hadn't readied drew itself in the same first
  // open seat, so two people joining both showed as Player 1. Once per
  // mount, so a refusal (a full four-seat table) doesn't retry in a loop.
  const tookSeat = useRef(false)
  const { takeSeat, roomPending, spectating } = game
  useEffect(() => {
    if (joined || !roomPending || spectating || saved !== null || tookSeat.current) return
    tookSeat.current = true
    takeSeat(undefined, myDeck ? wireDeck(myDeck) : undefined)
  }, [joined, roomPending, spectating, saved, takeSeat, myDeck])

  const readyUp = () => {
    if (mySeatPlayer === null) return
    if (joined && name.trim()) {
      // Seated on arrival under a default name: a name typed since goes
      // with the Ready.
      game.claimSeat(mySeatPlayer, name.trim(), undefined, true)
    } else if (!joined) {
      // First click: claims the seat and readies up in one round trip.
      game.claimSeat(
        mySeatPlayer,
        name.trim() || `Player ${nextSeatIndex + 1}`,
        myDeck ? wireDeck(myDeck) : undefined,
        true,
      )
    } else {
      // Already claimed (un-readied earlier) — any deck change was already
      // persisted immediately by `pick` below, so just flip ready back on.
      game.setReady(true)
    }
  }

  /** A watcher sits down after all: someone left, the host added a place or
   * took one out, and the table has room again (an open seat, or fewer than
   * four, which the server adds to for a newcomer). A watcher's page takes
   * no seat by itself, and had no way to but reloading (2026-12-10). */
  const roomToSit = saved === null && (nextSeat !== null || game.seats.length < MAX_SEATS)
  const sitDown = () => {
    if (!roomToSit) return
    takeSeat(name.trim() || undefined, myDeck ? wireDeck(myDeck) : undefined, true)
  }

  const pickingForMySeat = pickerSeat !== null && pickerSeat === mySeatPlayer

  const pick = (deck: PickableDeck) => {
    if (pickerSeat === null) return
    if (pickingForMySeat) {
      setMyDeck(deck)
      if (deck.ref) setActive(deck.ref)
      // Already claimed (editing while un-ready) — push the change now
      // rather than waiting for a "Ready" click that might resend it.
      if (joined) game.claimSeat(pickerSeat, undefined, wireDeck(deck))
    } else {
      const wire = wireDeck(deck)
      const status = game.seats.find((s) => s.player === pickerSeat)
      if (status?.isBot) game.setBotDeck(pickerSeat, wire)
      else game.addBot(pickerSeat, wire)
    }
    setPickerSeat(null)
  }

  const allReady = saved !== null ? joined : game.seats.every((s) => s.ready)
  // The seats of a game already started, shown to someone who came by its
  // link: nothing here is being set up any more (a started room calls every
  // seat ready, and names the deck each is playing).
  const underWay = !roomPending
  // A person's seat nobody is connected to, in a game under way, shown to a
  // page with no seat: theirs to take over (the user, 2026-12-10). A player
  // back on another device or in another browser, where the seat's token
  // didn't come with them, could only watch a bot play their seat. Whether
  // or not a bot plays it meanwhile (`isBot`); never a seat someone is at.
  const canTakeOver = (s: (typeof game.seats)[number]) =>
    underWay && !joined && !spectating && s.claimed && !s.online
  // The seat whose "Take this seat" was pressed and is being confirmed,
  // while it can still be taken: its player back, the question goes.
  const confirmingSeat = game.seats.find((s) => s.player === takingOver && canTakeOver(s)) ?? null
  // And it isn't asked again by itself should the seat come free once more:
  // the press is forgotten as the seat stops being one to take (state put
  // right while rendering, which React re-renders from at once).
  if (takingOver !== null && confirmingSeat === null) setTakingOver(null)
  const host = game.isHost
  const canAddSeat = saved === null && host && game.seats.length < MAX_SEATS
  const hostSeat = game.seats.find((s) => s.isHost)
  // Nobody is sitting here, and dropping it wouldn't take the table below
  // two — or it is a bot's, which at two seats takes the bot out and leaves
  // the seat open (`PendingRoom.removeSeat`), so a bot can always be removed.
  // The seat I haven't claimed yet but would take on "Ready" counts as
  // mine: removing the chair out from under myself just shunts me to the
  // next one, which reads as a bug.
  // A player's seat they've gone from (readied, then their connection
  // closed): the host frees it for someone else (2026-12-11), never while
  // they're there.
  const isGoneFrom = (s: (typeof game.seats)[number]) =>
    !underWay && s.claimed && !s.online && !s.isBot && s.player !== mySeatPlayer
  const isRemovable = (s: (typeof game.seats)[number]) =>
    host &&
    !underWay &&
    ((saved === null && !s.claimed && s.player !== mySeatPlayer && (game.seats.length > MIN_SEATS || s.isBot)) || isGoneFrom(s))
  const seatLabel = (s: (typeof game.seats)[number]) =>
    s.claimed || s.isBot || saved !== null
      ? playerLabel(s.player, game.seats)
      : `Player ${game.seats.indexOf(s) + 1}`
  // How many bots "Fill with bots" would seat: one in every seat nobody
  // holds, and one in each place the table has left up to four. None until
  // my own seat is settled (taken on arrival, or given up to watch): the
  // server fills every open seat, and the one I'm about to take is still
  // open to it.
  const botSeats =
    joined || game.spectating
      ? MAX_SEATS - game.seats.length + game.seats.filter((s) => !s.claimed && !s.isBot).length
      : 0

  // The request still waiting on the server (`NetworkGame.lobbyBusy`): the
  // board takes no clicks till it's answered, and the control pressed says so.
  const busy = game.lobbyBusy
  const pending = (key: string): string => (busy === key ? ' pending' : '')

  return (
    <div className="seat-board" aria-busy={busy !== null}>
      <div className="seat-board-main">
        <div className="overlay-box seat-board-box" data-tour="lobby-room">
          {children}
          {/* Always four places, so the board never moves as seats come and
              go: the seats, then an Add player tile in each place left —
              a plain empty place for anyone but the host. */}
          <div className="seat-board-grid" data-tour="lobby-seats">
            {game.seats.map((s, i) => {
              const isMySeat = s.player === mySeatPlayer
              // My own seat draws from the local deck, which has the whole
              // printings map; every other seat only gets its commanders' ones,
              // which the server forwards on its `SeatStatus`.
              // In a game under way a seat's deck is the one it is playing, as
              // the room names it (the user, 2026-12-10: every seat was a
              // blank box there): never the deck this browser has picked,
              // and nothing about it is still to choose.
              const dealt = underWay || saved !== null ? s.deck : null
              // Readied with no deck of my own, I play the starter deck the
              // room gave the seat (`PendingRoom.claimSeat`'s fallback), and
              // my slot says so as everyone else's page does: it read "No
              // deck" beside "✓ Ready" (found 2026-12-10). Until then the
              // empty slot is the prompt to pick one.
              const mine: SlotDeck | null =
                myDeck !== null ? { name: myDeck.name, commanders: commanderPrintings(myDeck) } : amReady ? s.deck : null
              const deck: SlotDeck | null = dealt ?? (isMySeat ? mine : s.deck)
              // My own seat's deck is editable until I ready up; any other
              // still-open or bot-filled seat is editable by anyone at any time
              // (a bot has no ready state of its own to gate on); a human's
              // seat other than mine is never editable.
              const deckEditable = dealt === null && saved === null && (isMySeat ? !amReady : host && !s.claimed)
              const removable = isRemovable(s)
              // "Commander-legal decks only": what this seat's deck breaks,
              // the server's reason.
              const refused = game.roomSettings?.commanderLegalOnly === true ? s.deckProblem : null

              return (
                <div
                  key={s.player}
                  className={`seat-panel ${SEAT_CLASSES[i % SEAT_CLASSES.length]}${s.ready ? ' ready' : ''}`}
                >
                  <div className="seat-panel-head">
                    {isMySeat && !amReady ? (
                      // My name is typed on the name itself, until I ready up;
                      // the seat's current name shows as the placeholder, so an
                      // untouched field reads as the plain heading.
                      <input
                        className="seat-panel-name seat-panel-name-input"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={seatLabel(s)}
                        maxLength={20}
                        title="Your name: click to change it"
                        aria-label="Your name"
                      />
                    ) : (
                      <span className="seat-panel-name">
                        {seatLabel(s)}
                        {isMySeat && joined ? ' (you)' : ''}
                      </span>
                    )}
                    {s.isHost ? <span className="seat-host-badge">Host</span> : null}
                    <span className="seat-panel-tag">
                      {/* In a game under way every seat is "ready": what a
                          newcomer wants to know is who is at the table. A
                          person's seat nobody is connected to is Away
                          whether or not a bot plays it meanwhile: it read
                          "Bot", as if it had never been anyone's. */}
                      {underWay && s.claimed && !s.online
                        ? 'Away'
                        : s.isBot
                          ? 'Bot'
                          : s.claimed
                            ? underWay
                              ? 'Playing'
                              : s.ready
                                ? 'Ready'
                                : s.online
                                  ? 'Taken'
                                  : 'Taken · offline'
                            : 'Open'}
                    </span>
                    {removable ? (
                      <button
                        type="button"
                        className={`seat-panel-remove${pending(`remove-seat:${s.player}`)}`}
                        title={
                          isGoneFrom(s)
                            ? 'Free this seat: its player has gone'
                            : game.seats.length > MIN_SEATS
                              ? 'Remove this seat'
                              : 'Remove this bot'
                        }
                        aria-label={
                          isGoneFrom(s)
                            ? `Free seat ${i + 1}`
                            : game.seats.length > MIN_SEATS
                              ? `Remove seat ${i + 1}`
                              : `Remove the bot in seat ${i + 1}`
                        }
                        onClick={() => game.removeSeat(s.player)}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>

                  <DeckSlot
                    deck={deck}
                    inPlay={underWay && !isMySeat}
                    inPlayNote={
                      confirmingSeat?.player === s.player
                        ? 'Play this seat from here?'
                        : underWay && s.claimed && !s.online && s.isBot
                          ? 'A bot is playing it for now'
                          : undefined
                    }
                    noteAsks={confirmingSeat?.player === s.player}
                    editable={deckEditable}
                    tour={isMySeat ? 'lobby-my-deck' : undefined}
                    pending={busy === `deck:${s.player}`}
                    onClick={() => setPickerSeat(s.player)}
                  />
                  {refused !== null ? (
                    <span className="seat-deck-refused" title={refused}>
                      Not Commander-legal: {refused}
                    </span>
                  ) : null}

                  {/* Every seat keeps a Ready button's room, filled or not, so
                      the row holds its height as seats ready up and bots sit
                      down (the user's ask, 2026-10-10). */}
                  <div className="seat-panel-action">
                    <button type="button" className="seat-panel-ready-btn seat-action-room" tabIndex={-1} disabled aria-hidden="true">
                      ✓ Ready
                    </button>
                    {isMySeat ? (
                      saved !== null ? (
                        <span className="seat-panel-status ready">✓ Your seat</span>
                      ) : amReady ? (
                        <button
                          type="button"
                          className={`seat-panel-ready-btn active${pending('ready')}`}
                          data-tour="lobby-ready"
                          onClick={() => game.setReady(false)}
                        >
                          ✓ Ready
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={`seat-panel-ready-btn next${pending('ready')}`}
                          data-tour="lobby-ready"
                          onClick={readyUp}
                          disabled={refused !== null}
                          title={refused !== null ? 'Only Commander-legal decks may play in this room' : undefined}
                        >
                          Ready
                        </button>
                      )
                    ) : canTakeOver(s) ? (
                      confirmingSeat?.player === s.player ? (
                        // The confirm, in the button's own place so asking
                        // moves nothing. Cancel first and holding the focus,
                        // the answer that does it last, as every confirm
                        // here: a second Enter doesn't take the seat.
                        <div
                          className="seat-panel-takeover"
                          role="group"
                          aria-label={`Take over ${seatLabel(s)}'s seat?`}
                        >
                          <button type="button" autoFocus onClick={() => setTakingOver(null)}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="seat-panel-ready-btn next"
                            title="Play this seat from this device. The device that had it can only watch from then on."
                            onClick={(e) => {
                              // The second click of a double-click on "Take
                              // this seat" lands here, on the half of the
                              // row this button took: it answers nothing.
                              if (e.detail > 1 || performance.now() - askedAtRef.current < TAKE_IT_GRACE_MS) return
                              setTakingOver(null)
                              game.takeOverSeat(s.player)
                            }}
                          >
                            Take it
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={`seat-panel-ready-btn seat-panel-takeover-btn${pending(`take-over:${s.player}`)}`}
                          title="Nobody is connected to this seat. Take it over to play it from this device."
                          onClick={() => {
                            askedAtRef.current = performance.now()
                            setTakingOver(s.player)
                          }}
                        >
                          Take this seat
                        </button>
                      )
                    ) : saved !== null && !s.claimed && !s.isBot ? (
                      spectating ? null : (
                        <button
                          type="button"
                          className={`seat-panel-ready-btn${joined ? '' : ' next'}${pending('ready')}`}
                          onClick={() => game.claimSeat(s.player, s.displayName ?? undefined, undefined, true)}
                        >
                          {joined ? 'Sit here instead' : 'This was my seat'}
                        </button>
                      )
                    ) : host && !s.claimed && !s.isBot ? (
                      // One button per strength of deck, so a table can mix
                      // them (the user's ask, 2026-11-11; it was one button
                      // and a room-wide "Bot decks" setting).
                      <div className="seat-panel-add-bots" role="group" aria-label="Add a bot" data-tour="lobby-add-bot">
                        <span className="seat-panel-add-bots-label" aria-hidden="true">
                          + Bot · Bracket
                        </span>
                        {BOT_DECK_POOLS.map(({ pool, label, bracket, hint }) => (
                          <button
                            key={pool}
                            type="button"
                            className={`seat-panel-add-bot${pending(`add-bot:${s.player}:${pool}`)}`}
                            title={hint}
                            aria-label={`Add ${label.toLowerCase()} bot`}
                            onClick={() => game.addBot(s.player, randomBotDeck(game.seats, Math.random, pool), pool)}
                          >
                            {bracket}
                          </button>
                        ))}
                      </div>
                    ) : underWay ? null : s.ready ? (
                      // Someone else's seat says where it stands in the
                      // place mine has its Ready button: it was a blank gap
                      // under every bot.
                      <span className="seat-panel-status ready">✓ Ready</span>
                    ) : s.claimed ? (
                      <span className="seat-panel-status">Not ready</span>
                    ) : null}
                  </div>
                </div>
              )
            })}

            {Array.from({ length: MAX_SEATS - game.seats.length }, (_, i) =>
              canAddSeat ? (
                <button
                  key={`add-${i}`}
                  type="button"
                  // The new seat comes in at the first empty place.
                  className={`seat-add-panel${i === 0 ? pending('add-seat') : ''}`}
                  onClick={game.addSeat}
                >
                  <span className="seat-add-plus">+</span>
                  <span className="seat-add-label">Add player</span>
                </button>
              ) : (
                <div key={`add-${i}`} className="seat-add-panel seat-add-empty" aria-hidden="true" />
              ),
            )}
          </div>
          {/* Watching, or able to watch: under the seats, which are what the
              screen is about. */}
          {spectating && roomPending && roomToSit ? (
            <p className="muted room-full">
              {nextSeat !== null ? 'A seat is open.' : 'There is room at the table.'}{' '}
              <button type="button" disabled={busy !== null} onClick={sitDown}>
                {nextSeat !== null ? 'Take it' : 'Take a seat'}
              </button>
            </p>
          ) : null}
          {below}
        </div>

        <aside className="overlay-box seat-board-side">
          {saved !== null ? (
            <div className="seat-board-saved">
              <h2>Saved game</h2>
              <p>{saved.round !== null && saved.turn > 0 ? `Goes on from round ${saved.round}.` : 'Goes on from the opening hands.'}</p>
            </div>
          ) : (
            <>
              <RoomSettingsPanel game={game} seatLabel={seatLabel} botSeats={botSeats} />
              <HouseRulesPanel game={game} />
            </>
          )}

          <div className="seat-board-footer">
            {host ? (
              <button
                type="button"
                className={`start-game-btn primary${pending('start')}`}
                data-tour="lobby-start"
                disabled={!allReady}
                onClick={game.startGame}
              >
                {busy === 'start' ? 'Starting…' : 'Start game'}
              </button>
            ) : null}
            {/* Always there (empty for a host with everyone ready), two lines
                tall, so the box holds its height. */}
            <p className="muted seat-board-hint">
              {/* Looking at a game under way, watching, or at a full table
                  with no seat: there is no deck to pick and nothing to
                  ready (it said so to all three before 2026-12-10). */}
              {!roomPending
                ? confirmingSeat !== null
                  ? // What taking a seat over does, said while it's asked.
                    // (Two lines at most, like the rest: a third grew the box.)
                    'Take this seat and the device that had it can only watch.'
                  : mySeatPlayer !== null
                    ? 'This game is under way. Press Ready to take the open seat.'
                    : game.seats.some(canTakeOver)
                      ? 'This game is under way. A seat marked Away can be taken over.'
                      : 'This game is under way.'
                : saved !== null
                  ? !joined
                    ? spectating
                      ? null
                      : 'Choose the seat you had in this game.'
                    : host
                      ? 'Send your friends the link. A bot plays for anyone missing.'
                      : `Waiting for ${hostSeat ? playerLabel(hostSeat.player, game.seats) : 'the host'} to start the game…`
                : spectating || mySeatPlayer === null
                  ? null
                  : !amReady
                    ? 'Pick a deck, then press Ready.'
                    : !allReady
                      ? 'Waiting for everyone to ready up…'
                      : !host
                        ? `Waiting for ${hostSeat ? playerLabel(hostSeat.player, game.seats) : 'the host'} to start the game…`
                        : null}
            </p>
          </div>
        </aside>
      </div>

      {pickerSeat !== null ? (
        <DeckPickerModal
          title={pickingForMySeat ? 'Choose your deck' : "Choose the bot's deck"}
          roomId={game.roomId}
          forBot={!pickingForMySeat}
          current={pickingForMySeat ? myDeck?.name : game.seats.find((s) => s.player === pickerSeat)?.deck?.name}
          onPick={pick}
          onClose={() => setPickerSeat(null)}
        />
      ) : null}
    </div>
  )
}

/** What a seat's deck slot shows: the deck's name and its commanders, each
 * with the printing it brings — the thumbnail previews what will hit the
 * table, so it shows the art its owner picked. */
type SlotDeck = {
  readonly name: string
  readonly commanders: readonly SeatCommander[]
}

function DeckSlot({
  deck,
  inPlay = false,
  inPlayNote,
  noteAsks = false,
  editable,
  tour,
  pending = false,
  onClick,
}: {
  readonly deck: SlotDeck | null
  /** A seat of a game under way: where the room names no deck for it (a
   * board built by hand, with no commander), not drawn as a deck still to
   * pick ("+", "No deck"). */
  readonly inPlay?: boolean
  /** What such a seat says about itself: that a bot is playing for a player
   * who is away, or the question its "Take this seat" asks. Under its deck,
   * on the line a waiting room's "Change deck" has; with no deck to draw,
   * in place of "In the game". */
  readonly inPlayNote?: string
  /** The note is that question: drawn as the slot's call, not as an aside. */
  readonly noteAsks?: boolean
  readonly editable: boolean
  /** A deck chosen for it is still on its way to the server. */
  readonly pending?: boolean
  /** Its `data-tour` name, for my own seat's slot. */
  readonly tour?: string
  readonly onClick: () => void
}) {
  const commanderNames = deck?.commanders.map((c) => c.name).join(' & ') ?? ''
  // A seat in play has no deck to pick, so the hint's line is free for what
  // the seat has to say, and the slot keeps the height it has everywhere.
  const note = inPlay && deck !== null ? inPlayNote : undefined

  return (
    <button
      type="button"
      data-tour={tour}
      className={`seat-deck-slot${deck ? '' : ' blank'}${editable ? ' editable' : ''}${pending ? ' pending' : ''}`}
      onClick={editable ? onClick : undefined}
      disabled={!editable}
    >
      {deck ? (
        <>
          <CommanderArt commanders={deck.commanders} className="seat-deck-art" blankClass="blank" />
          {/* `data-deck`: the name as it travels ("<commander> by <creator>"
              for a real player's deck), where the text is its title. */}
          <span className="seat-deck-name" data-deck={deck.name}>
            {deckLabel(deck.name)}
          </span>
          <span className="seat-deck-commander" title={commanderNames || undefined}>
            {commanderNames || 'No commander'}
          </span>
        </>
      ) : (
        // Laid out like a chosen deck — an art-shaped box, then the name and
        // commander lines — so an empty seat is exactly as tall as a filled
        // one and the row doesn't go ragged as decks are picked.
        <>
          <span className="seat-deck-art blank-art">{inPlay ? null : <span className="seat-deck-plus">+</span>}</span>
          <span className="seat-deck-name muted">{inPlay ? (inPlayNote ?? 'In the game') : 'No deck'}</span>
          <span className="seat-deck-commander">&nbsp;</span>
        </>
      )}
      {/* Kept, hidden, once the slot locks: a readied seat lost its line. */}
      {note !== undefined ? (
        <span className={`seat-deck-hint ${noteAsks ? 'asks' : 'note'}`}>{note}</span>
      ) : (
        <span className={`seat-deck-hint${editable ? '' : ' hidden'}`} aria-hidden={!editable}>
          {deck ? 'Change deck' : 'Pick a deck'}
        </span>
      )}
    </button>
  )
}
