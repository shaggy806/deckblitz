import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { GameEvent, ObjectId, PlayerId } from 'engine/client'
import type { SeatStatus } from 'protocol'
import { HIDDEN_CARD, describeEvent, isDetailOnlyEvent } from '../format.ts'
import { requestCards, useCard } from '../cards/cardData.ts'
import type { SeenPrinting } from '../game/seenPrintings.ts'
import { CardTile } from './CardTile.tsx'
import { defToVisible } from './defToVisible.ts'
import { exportLog, logFileName, logText } from './logExport.ts'
import { markCard, splitMarked } from './logMarks.ts'
import { OtherFace } from './OtherFace.tsx'
import { useHoverPopover } from './useHoverPopover.ts'

/** What to call object `id` in the line for event `seq` — the name it was
 * known by then (`publicNameAt`), so a line keeps its card's name after the
 * card goes somewhere hidden. */
export type NameAt = (id: ObjectId, seq: number, heldBy?: PlayerId) => string

/** The printing object `id` was drawn in while it was called `name`
 * (`game/seenPrintings.ts`), or `undefined` when it had none of its own or
 * this page never saw it. */
export type PrintingOf = (id: ObjectId, name: string) => SeenPrinting | undefined

export interface EventLogProps {
  readonly events: readonly GameEvent[]
  readonly nameAt: NameAt
  /** The room's seats, for the players' display names. */
  readonly seats: readonly SeatStatus[]
  /** The room the game is in, for the name of the file "Export log" saves
   * (`logFileName`). */
  readonly roomId?: string | null
  /** Each named card's own printing, so its preview is the card the board
   * showed and not the name's default art. Without it, the default. */
  readonly printingOf?: PrintingOf
  /** Picks an entry: the caller points out on the board what it was about. */
  readonly onSelect?: (event: GameEvent) => void
  /** Picks one card's name in an entry: the caller points out that card,
   * not the entry's first. Without it a name's click is the entry's. */
  readonly onSelectCard?: (id: ObjectId, event: GameEvent) => void
  /** Offers "Export log" (the default). A replay's log, the whole game
   * already in a file, doesn't. */
  readonly exportable?: boolean
  /** A replay's place in its game: the last event the board shows. The log
   * then lists the whole game, the lines past this one dimmed, and keeps the
   * line it's at in view. */
  readonly upTo?: number
}

/** The History panel a log name sits in: its card preview opens beside it,
 * not over the lines under the name (`useHoverPopover`'s `beside`). Module
 * level, so its identity is stable across renders. */
const besideHistory = (anchor: HTMLElement): Element | null => anchor.closest('.history-box')

/**
 * A card name in a log line (marked as it's substituted — `logMarks.ts`), which shows the whole card on hover or focus,
 * portalled out of the log's scroll box the way the board's previews are
 * (`useHoverPopover`). The definition is fetched the first time the pointer
 * reaches the name rather than for every name the log holds.
 */
function LogCardName({
  id,
  name,
  printingOf,
  onPick,
}: {
  readonly id?: ObjectId
  readonly name: string
  /** The printing the game drew this card in under this name, when known:
   * the preview is that one, not the name's default. Asked as the preview is
   * drawn, since the page may have seen the card after the line was. */
  readonly printingOf?: PrintingOf
  /** A click on this name, when the log's entries can be picked. */
  readonly onPick?: () => void
}) {
  const def = useCard(name)
  // Drawn as the face the log names, which for a double-faced card can be
  // its back (`defToVisible` titles one by its front), and in the printing
  // the board showed it in: which of that printing's images the name is
  // comes with it.
  const cardOf = () => {
    if (!def) return null
    const printing = id !== undefined ? printingOf?.(id, name) : undefined
    return {
      ...defToVisible(def, printing?.art),
      faceName: def.name,
      ...(printing !== undefined ? { faceIsBack: printing.faceIsBack } : {}),
    }
  }
  const { wrapRef, popoverRef, open, handlers } = useHoverPopover<HTMLElement>(def, besideHistory)
  const card = open ? cardOf() : null
  const load = () => requestCards([name])
  return (
    <strong
      className="ev-card"
      ref={wrapRef}
      tabIndex={0}
      {...handlers}
      title={onPick ? 'Show this card' : undefined}
      onClick={(e) => {
        // By touch, the tap that opens the card (`useHoverPopover`).
        handlers.onClick?.(e)
        if (onPick) {
          // This card, not the entry's first: the line's own click
          // would point out whichever card it finds first.
          e.stopPropagation()
          onPick()
        }
      }}
      onMouseEnter={(e) => {
        load()
        handlers.onMouseEnter?.(e)
      }}
      onFocus={(e) => {
        load()
        handlers.onFocus?.(e)
      }}
      // A finger's touch, which is its tap or its long press.
      onPointerDown={(e) => {
        load()
        handlers.onPointerDown?.(e)
      }}
    >
      {name}
      {card
        ? createPortal(
            <div className="mini-tile-popover over-history" ref={popoverRef}>
              <CardTile obj={card} />
              <OtherFace obj={card} />
            </div>,
            document.body,
          )
        : null}
    </strong>
  )
}

/**
 * One line: an event's sentence, with its card names as hoverable bold runs.
 * Memoised on the sentence itself (`marked`, the names in it marked): the
 * History stays open beside the game, `GameScreen` renders several times a
 * frame, and the list only grows. A name a line learns later (a card since
 * seen) is a new sentence, and that line alone is drawn again.
 */
const LogLine = memo(function LogLine({
  event,
  marked,
  numbered,
  place,
  printingOf,
  onSelect,
  onSelectCard,
}: {
  readonly event: GameEvent
  readonly marked: string
  /** The event's number is for telling a bug report's lines apart: only the
   * detailed view carries it. */
  readonly numbered: boolean
  /** Its class in a replay, against the place the replay is at. */
  readonly place: '' | ' ev-now' | ' ev-ahead'
  readonly printingOf?: PrintingOf
  readonly onSelect?: (event: GameEvent) => void
  readonly onSelectCard?: (id: ObjectId, event: GameEvent) => void
}) {
  return (
    <li
      className={`ev ev-${event.type}${onSelect ? ' selectable' : ''}${place}`}
      onClick={onSelect ? () => onSelect(event) : undefined}
      title={onSelect ? 'Show on the board' : undefined}
    >
      {numbered ? <span className="ev-seq">{event.seq}</span> : null}
      <span className="ev-text">
        {splitMarked(marked).map((part, i) => {
          if (part.text.length === 0) return null
          if (!part.card) return <span key={i}>{part.text}</span>
          const id = part.id
          return (
            <LogCardName
              key={i}
              id={id}
              name={part.text}
              printingOf={printingOf}
              onPick={onSelectCard !== undefined && id !== undefined ? () => onSelectCard(id, event) : undefined}
            />
          )
        })}
      </span>
    </li>
  )
})

/**
 * The game's history. Opens **concise**: priority passing, step boundaries,
 * mana entering a pool and the lands tapping to fill it are the bulk of the
 * log by volume and none of it is what anyone opens the history to find
 * (see `isDetailOnlyEvent`). "Detailed" puts every event back for when
 * something needs actually debugging.
 *
 * The choice is per-session rather than persisted — it's a debugging mode,
 * and the useful default is the one you get on every fresh visit.
 *
 * "Export log" saves the log as a text file (`logExport.ts`): every event,
 * whichever view is showing. It is part of the log, so it is wherever the
 * log is — any seat or spectator, a game in progress or over, a room on the
 * server or one in the page.
 */
export function EventLog({
  events,
  nameAt,
  seats,
  roomId,
  printingOf,
  onSelect,
  onSelectCard,
  exportable = true,
  upTo,
}: EventLogProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [detailed, setDetailed] = useState(false)

  const shown = useMemo(() => {
    if (detailed) return events
    // Everything drawn before the first turn began is the opening hand and
    // whatever the mulligans redrew — up to seven lines per player before the
    // game has even started, and the `mulligan-taken` / `hand-kept` lines
    // already say what happened. Dropped by position rather than by event
    // type, so an ordinary draw on turn one still shows.
    const firstTurn = events.find((e) => e.type === 'turn-began')?.seq ?? Infinity
    return events.filter(
      (e) => !isDetailOnlyEvent(e) && !(e.type === 'card-drawn' && e.seq < firstTurn),
    )
  }, [events, detailed])

  // A card this seat was never shown is plain words: there's nothing to hover.
  const lines = useMemo(
    () =>
      shown.map((event) => ({
        event,
        marked: describeEvent(
          event,
          (id, heldBy) => {
            const name = nameAt(id, event.seq, heldBy)
            return name === HIDDEN_CARD ? name : markCard(id, name)
          },
          seats,
        ),
      })),
    [shown, nameAt, seats],
  )
  // The caller's handlers are new functions each render, over its newest
  // board: the lines get ones that last, which call whichever is newest.
  const handlers = useRef({ onSelect, onSelectCard })
  useLayoutEffect(() => {
    handlers.current = { onSelect, onSelectCard }
  })
  const select = useCallback((event: GameEvent) => handlers.current.onSelect?.(event), [])
  const selectCard = useCallback((id: ObjectId, event: GameEvent) => handlers.current.onSelectCard?.(id, event), [])
  const selectable = onSelect !== undefined
  const cardsSelectable = onSelectCard !== undefined

  // New lines are followed only while the reader is at the newest one (the
  // user, 2026-11-14): scrolled up to read something, the list stays where
  // it is as lines arrive below. It opens at the bottom. "At the bottom" has
  // a line's slack, so a sub-pixel scroll offset doesn't count as scrolled up.
  const following = useRef(true)
  const noteScroll = () => {
    const box = boxRef.current
    if (!box) return
    const slack = parseFloat(getComputedStyle(box).lineHeight) || box.clientHeight * 0.05
    following.current = box.scrollHeight - box.scrollTop - box.clientHeight <= slack
  }
  useLayoutEffect(() => {
    const box = boxRef.current
    if (box && following.current && upTo === undefined) box.scrollTop = box.scrollHeight
  }, [shown.length, upTo])
  // A replay's line: the last one listed at or before its place.
  const now = upTo === undefined ? undefined : shown.findLast((e) => e.seq <= upTo)?.seq
  useLayoutEffect(() => {
    if (now === undefined) return
    boxRef.current?.querySelector('.ev-now')?.scrollIntoView({ block: 'nearest' })
  }, [now])

  // Kept whole too, so a render that changes no line doesn't walk them.
  const list = useMemo(
    () =>
      lines.map(({ event, marked }) => (
        <LogLine
          key={event.seq}
          event={event}
          marked={marked}
          numbered={detailed}
          place={upTo === undefined ? '' : event.seq === now ? ' ev-now' : event.seq > upTo ? ' ev-ahead' : ''}
          printingOf={printingOf}
          onSelect={selectable ? select : undefined}
          onSelectCard={cardsSelectable ? selectCard : undefined}
        />
      )),
    [lines, detailed, upTo, now, printingOf, selectable, cardsSelectable, select, selectCard],
  )

  return (
    <div className={detailed ? 'event-log detailed' : 'event-log'} ref={boxRef} onScroll={noteScroll}>
      <div className="event-log-head">
        <h3>Log</h3>
        <div className="event-log-tools">
          {exportable ? (
            <button
              type="button"
              className="event-log-export"
              disabled={events.length === 0}
              title="Save the whole log as a text file, every line numbered, with the game's replay after it"
              onClick={() => void exportLog(logFileName(roomId ?? null, events), logText(events, nameAt, seats), roomId ?? null)}
            >
              Export log
            </button>
          ) : null}
          <label className="event-log-toggle">
            <input
              type="checkbox"
              checked={detailed}
              onChange={(e) => setDetailed(e.target.checked)}
            />
            Detailed
          </label>
        </div>
      </div>
      <ul>
        {list}
      </ul>
      {shown.length === 0 ? <p className="event-log-empty">Nothing yet.</p> : null}
    </div>
  )
}
