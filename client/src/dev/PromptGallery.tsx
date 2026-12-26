/**
 * The dev build's prompt gallery (`/prompt-gallery`, never in a production
 * build): the game screen drawn over one saved decision at a time — a seat's
 * view and the offers a room pushed it (`engine/scripts/prompt-harvest.mjs`)
 * — so `e2e/prompt-render.mjs` can read off what a player is shown when the
 * game asks them something, for many decisions in a row. No room, no socket:
 * the screen gets a `NetworkGame` with nothing to send, as a replay's does,
 * except that this seat is playing, not watching, so its decision is up.
 *
 * The page waits on `window.deckblitzPrompt.show(snapshot)`; each call mounts
 * the screen afresh, with nothing carried over from the one before. What the
 * screen would send is kept in `window.deckblitzPrompt.sent`.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { seatingOf } from 'engine/client'
import type { Action, LegalAction, ObjectId, PlayerId, PlayerView } from 'engine/client'
import type { SeatStatus } from 'protocol'
import { GameScreen } from '../App.tsx'
import type { NetworkGame } from '../net/useNetworkGame.ts'
import { nameInView } from '../net/useNetworkGame.ts'

/** One saved decision: a line of the harvest's `snapshots.jsonl`. */
export interface PromptSnapshot {
  readonly id: number
  readonly seat: PlayerId
  readonly view: PlayerView
  readonly actions: readonly LegalAction[]
}

interface PromptHook {
  show: (snapshot: PromptSnapshot) => void
  /** The snapshot on screen, `null` before the first. */
  shown: number | null
  sent: Action[]
}

const noop = (): void => {}

export function PromptGallery() {
  const [snapshot, setSnapshot] = useState<PromptSnapshot | null>(null)
  useEffect(() => {
    const hook: PromptHook = {
      show: (s) => {
        hook.sent = []
        hook.shown = s.id
        setSnapshot(s)
      },
      shown: null,
      sent: [],
    }
    ;(window as Window & { deckblitzPrompt?: PromptHook }).deckblitzPrompt = hook
  }, [])
  if (snapshot === null) return <p style={{ padding: 16 }}>Prompt gallery: waiting for a decision.</p>
  return <SnapshotScreen key={snapshot.id} snapshot={snapshot} />
}

function SnapshotScreen({ snapshot }: { readonly snapshot: PromptSnapshot }) {
  const { view, seat, actions } = snapshot
  const nameOf = useCallback((id: ObjectId) => nameInView(view, id), [view])
  const opponents = useMemo(() => {
    const order = seatingOf(view)
    const i = order.indexOf(seat)
    return i < 0 ? order.filter((p) => p !== seat) : [...order.slice(i + 1), ...order.slice(0, i)]
  }, [view, seat])
  const seats = useMemo<SeatStatus[]>(
    () =>
      seatingOf(view).map((player) => ({
        player,
        claimed: player === seat,
        online: player === seat,
        displayName: null,
        isBot: player !== seat,
        deck: null,
        ready: true,
        isHost: player === seat,
        deckProblem: null,
      })),
    [view, seat],
  )
  // What the reader looks for, as the real page's dev build hangs it
  // (`App`): the board and the seat.
  useEffect(() => {
    ;(window as Window & { deckblitzView?: unknown }).deckblitzView = { view, seat, log: [], logSince: () => [] }
  }, [view, seat])
  const dispatch = useCallback((action: Action) => {
    ;(window as Window & { deckblitzPrompt?: PromptHook }).deckblitzPrompt?.sent.push(action)
  }, [])

  const game = useMemo<NetworkGame>(
    () => ({
      status: 'playing',
      everConnected: true,
      linkDown: false,
      error: null,
      errorSeq: 0,
      notice: null,
      roomId: 'prompt-gallery',
      seats,
      seat,
      opponents,
      frame: { seq: 1, view, actions, replaced: true },
      view,
      actions,
      autoPassing: false,
      autoPassPaused: false,
      isHost: true,
      botSpeed: 'normal',
      setBotSpeed: noop,
      roomSettings: null,
      setRoomSettings: noop,
      // No "goes first, the host's pick" notice over the decision.
      firstPlayerChosen: false,
      stopped: null,
      botsPaused: false,
      setBotsPaused: noop,
      stepBots: noop,
      revision: 1,
      ackFrame: noop,
      createRoom: noop,
      blitz: noop,
      blitzing: false,
      blitzReport: null,
      dismissBlitzReport: noop,
      blitzDeck: null,
      blitzDeckSaved: false,
      saveBlitzDeck: noop,
      blitzRoom: false,
      blitzAgain: null,
      gameNumber: 1,
      canRematch: false,
      rematch: noop,
      restarted: false,
      dismissRestarted: noop,
      joinRoom: noop,
      leaveRoom: noop,
      claimSeat: noop,
      takeSeat: noop,
      takeOverSeat: noop,
      roomPending: false,
      spectating: false,
      spectate: noop,
      toSeatScreen: noop,
      concede: noop,
      takeBack: noop,
      setBotTakeover: noop,
      sendPassSettings: noop,
      setPermanentPreference: noop,
      askPayPreviews: noop,
      payPreviewOf: () => undefined,
      addBot: noop,
      fillBots: noop,
      addSeat: noop,
      removeSeat: noop,
      setBotDeck: noop,
      setReady: noop,
      startGame: noop,
      lobbyBusy: null,
      dispatch,
      passTurn: noop,
      autoPass: noop,
      resolveAll: noop,
      captureEnabled: false,
      capture: { entries: null, options: null, saved: null },
      captureList: noop,
      captureOptions: noop,
      captureSave: noop,
      captureReport: noop,
      clearCapture: noop,
      builder: null,
      createBuilder: noop,
      builderUpdate: noop,
      builderStart: noop,
      builderStop: noop,
      builderSeat: noop,
      tutorial: null,
      createTutorial: noop,
      canSaveGame: false,
      savedGame: null,
      saveGame: () => Promise.resolve(false),
      loadSavedGame: noop,
      tutorialStarting: false,
      tutorialNext: noop,
      tutorialRetry: noop,
      nameOf,
      clearError: noop,
      clearNotice: noop,
      reconnect: noop,
    }),
    [seats, seat, opponents, view, actions, nameOf, dispatch],
  )
  return <GameScreen game={game} />
}
