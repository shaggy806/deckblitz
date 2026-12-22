import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type {
  GameEvent,
  ObjectId,
  Phase,
  PlayerId,
  PlayerView,
  TargetRef,
  VisibleObject,
} from 'engine/client'
import { publicNameAt, seatingOf } from 'engine/client'
import { CardTile } from './CardTile.tsx'
import { flyIntoHand, flyOutOfHand, liftFromHand, placeLiftedSpotlight } from './handMotion.ts'
import { closeStackGap } from './stackDepth.ts'
import { revealGrid } from './revealLayout.ts'
import { diceStrikeMs, throwDice } from './diceRoll.ts'
import { PlaneCard } from './PlaneDock.tsx'
import type { FaceUpPlane } from './PlaneDock.tsx'
import { defToVisible } from './defToVisible.ts'
import { loadCard, peekCard } from '../cards/cardData.ts'
import { forYou, playerLabel, possessive, seatClassOf } from '../format.ts'
import type { SeatClass } from '../format.ts'
import type { SeatStatus } from 'protocol'
import {
  CARD_STEP_MS,
  DEATH_STEP_MS,
  DRAW_STEP_MS,
  HAND_DRAW_STEP_MS,
  handDrawStaggerMs,
  ENTER_STEP_MS,
  FLIP_STEP_MS,
  HURT_STEP_MS,
  CROWN_STEP_MS,
  DISCARD_STEP_MS,
  MARK_STEP_MS,
  MAX_PEELED,
  MILL_STAGGER_MS,
  MILL_STEP_MS,
  MOVE_STEP_MS,
  PHASE_STEP_MS,
  CARD_HOLD_MS,
  revealHoldMs,
  DICE_STEP_MS,
  PLANE_STEP_MS,
  MULLIGAN_RETURN_MS,
  SHUFFLE_STEP_MS,
  STACK_EXIT_MS,
  TAP_STEP_MS,
  TRIGGER_STEP_MS,
  TURN_STEP_MS,
  cardsOffLibraries,
  flightMs,
  isModalChoice,
  libraryPeels,
  modesHoldMs,
} from '../game/animationSchedule.ts'
import { Symbols } from './Symbols.tsx'
import type { PeelPart } from '../game/animationSchedule.ts'
import type { AnimationBus, AnimationCue, BoardMounted } from '../game/animationBus.ts'
import { motionPrefs, useMotionPrefs } from '../game/motionPrefs.ts'
import { playSound, preloadSounds } from '../game/sound.ts'

/** How far an attacker visually lunges toward what it's hitting, in px — a
 * fixed jab distance rather than a fraction of the real gap between the two
 * tiles, so a creature attacking across the whole board doesn't windup
 * absurdly far (see runHit below). */
const LUNGE_DISTANCE_PX = 46
const LUNGE_DURATION_MS = 380
/** Fraction of LUNGE_DURATION_MS at which the lunge reaches its target —
 * matches the lunge keyframes' own `offset: 0.4` peak — so the target's own
 * hit-reaction (runHit's second `.animate()` call) starts right as the
 * attacker actually arrives, not before or after. */
const LUNGE_IMPACT_FRACTION = 0.4
const HIT_REACTION_DURATION_MS = 320
/** Each overlay's visible lifetime *is* the slot its event reserves inside
 * the frame (see animationSchedule.ts), so the next animation picks up right
 * as this one finishes rather than leaving a gap or cutting it off early.
 * The matching CSS `animation-duration`s in App.css are written to the same
 * numbers. */
const PLAYED_CARD_DURATION_MS = CARD_STEP_MS
const TURN_BANNER_DURATION_MS = TURN_STEP_MS
const PHASE_BANNER_DURATION_MS = PHASE_STEP_MS
const DEATH_DURATION_MS = DEATH_STEP_MS
const DRAWN_CARD_DURATION_MS = DRAW_STEP_MS
/** The pose `.mini-tile.tapped` wears in App.css. Untapping starts from it,
 * and by then the tile no longer has the class to read it from. */
const TAPPED_POSE = 'rotate(20deg) scale(0.68)'

/** A duration at the viewer's speed (see `motionPrefs.ts`). Every timer and
 * `.animate()` here goes through this, matching the scaled slots
 * `animationSchedule` reserved for them. */
function scaled(ms: number): number {
  return ms * motionPrefs().animScale
}

/** The words a cast caption adds for a spell not cast from hand. */
const FROM_ZONE: Readonly<Record<string, string>> = {
  graveyard: 'from their graveyard',
  exile: 'from exile',
  command: 'from the command zone',
  library: 'from their library',
}

/** How far the banner queue may fall behind the game before it starts
 * dropping the oldest. */
const MAX_QUEUED_BANNERS = 3

const PHASE_LABEL: Record<Phase, string> = {
  // "beginning" (untap/upkeep/draw) always opens with turn-began, which
  // already gets its own (bigger) banner — a second one half a second later
  // announcing "Beginning Phase" would just be noise, so it's never enqueued
  // (see the `phase === 'beginning'` guard in animationSchedule).
  beginning: '',
  'precombat-main': 'Main Phase',
  combat: 'Combat',
  'postcombat-main': 'Main Phase',
  ending: 'End Phase',
}

/** Cards someone showed the table (rule 701.20). Held up briefly and then
 * gone — the History log keeps the permanent record, so this never has to be
 * dismissed and never blocks anyone. */
interface Reveal {
  readonly key: string
  readonly caption: string
  readonly cards: readonly VisibleObject[]
  /** What was chosen, a line each, under the caption: a modal spell's or
   * ability's modes (`isModalChoice`), shown beside its card. */
  readonly lines?: readonly string[]
  /** How long it's held up, before `animScale`: longer the more cards
   * there are to read (`revealHoldMs`). */
  readonly ms: number
}

/**
 * The reveals showing, one under another near the top of the screen, sized
 * so every card of every one is on it (`revealLayout.ts`): the grid is
 * measured against the layer here and handed to App.css as `--reveal-cols`
 * and `--reveal-fit` on the tray, before paint and again when the window is
 * resized. Several can be up at once (a reveal isn't paced, so the game goes
 * on under it), and they share the room: each used to be drawn at the same
 * spot, one over the other.
 */
function RevealTray({ reveals }: { readonly reveals: readonly Reveal[] }) {
  const trayRef = useRef<HTMLDivElement>(null)
  const counts = reveals.map((r) => r.cards.length).join(',')
  useLayoutEffect(() => {
    const tray = trayRef.current
    const layer = tray?.parentElement
    if (!tray || !layer) return
    const fit = () => {
      const probe = tray.querySelector<HTMLElement>('.reveal-probe')
      const group = tray.querySelector<HTMLElement>('.reveal-show')
      const caption = tray.querySelector<HTMLElement>('.reveal-caption')
      const cards = tray.querySelector<HTMLElement>('.reveal-cards')
      if (!probe || !group || !caption || !cards) return
      const px = (value: string) => Number.parseFloat(value) || 0
      const grid = revealGrid(counts.split(',').map(Number), {
        width: layer.clientWidth * 0.96,
        // Down to a little above the bottom edge, from where the tray starts.
        height: layer.clientHeight * 0.96 - tray.offsetTop,
        full: probe.getBoundingClientRect().width,
        gap: px(getComputedStyle(cards).columnGap),
        caption: caption.offsetHeight + px(getComputedStyle(group).rowGap),
        between: px(getComputedStyle(tray).rowGap),
      })
      tray.style.setProperty('--reveal-cols', String(grid.cols))
      tray.style.setProperty('--reveal-fit', `${Math.floor(grid.cardW)}px`)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [counts])
  return (
    <div className="reveal-tray" ref={trayRef}>
      <div className="reveal-probe" aria-hidden="true" />
      {reveals.map((r) => (
        <div key={r.key} className="reveal-show" style={{ '--reveal-ms': `${r.ms}ms` } as CSSProperties}>
          <div className="reveal-caption">{r.caption}</div>
          {r.lines !== undefined ? (
            <ul className="reveal-modes">
              {r.lines.map((line, i) => (
                <li key={i}>
                  <Symbols text={line} />
                </li>
              ))}
            </ul>
          ) : null}
          <div className="reveal-cards">
            {r.cards.map((obj) => (
              <CardTile key={obj.id} obj={obj} layout="art-first" />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** The table arriving on a plane or phenomenon (Planechase, rule 701.31): its
 * card held up for everyone, for `PLANE_STEP_MS`. */
interface PlaneArrival {
  readonly key: string
  readonly caption: string
  readonly planes: readonly FaceUpPlane[]
}

interface PlayedCard {
  readonly key: string
  readonly obj: VisibleObject
  /** It flies on to where it went in the frame's second half (its place on
   * the stack, or its tile): it comes in and is shown as ever, then holds
   * there (`CARD_HOLD_MS`, `.holds`) instead of shrinking away, until its
   * flight lifts the card out (`liftSpotlight`). */
  readonly holds: boolean
  /** Where the card flies in from, as an offset in px from the centre of the
   * viewport to the centre of its owner's cell in the table grid — so a card
   * comes off the side of the screen belonging to whoever played it. Fed to
   * the CSS keyframes as `--fly-x`/`--fly-y`. */
  readonly originX: number
  readonly originY: number
  /** Who played it, spelled out over the card ("Bob casts"), in their seat
   * colour: where it flew in from says which side of the table, but not
   * whose that is. */
  readonly caption: string
  readonly seatClass: SeatClass | null
  /** Where it stood in the viewer's own hand, when it was played from there:
   * the spotlight lifts out of that very place (`placeLiftedSpotlight`)
   * rather than coming in from below. */
  readonly fromHand?: { readonly x: number; readonly y: number; readonly width: number; readonly rotate: number }
}

/** The centre of `player`'s cell in the table grid, relative to the centre of
 * the viewport. Measured off the live DOM rather than derived from the seat
 * layout, so the 2-player (stacked) and 3-4 player (2x2) grids both work
 * without this knowing which is on screen. Falls back to straight up from the
 * bottom (your own cards) or down from the top (everyone else's) if the cell
 * can't be found — mid-remount, say. */
/**
 * Where a card *being played* should fly out of.
 *
 * Its own place in the hand fan when it is still there, which is what makes
 * the exit read as the card lifting off rather than vanishing. This works
 * because the cue fires while `usePlayback` is still showing the frame
 * *before* the play — the card is on screen at this instant and gone a
 * moment later, which is also why the position has to be measured now
 * rather than looked up when the animation ends.
 *
 * `null` when the card was never in this seat's hand (an opponent's play, or
 * a cast from the command zone or a graveyard), leaving {@link flyOrigin}'s
 * cell-centre as the fallback.
 */
function handOrigin(object: ObjectId): { x: number; y: number } | null {
  const el = document.querySelector<HTMLElement>(
    `.hand-cards [data-obj-id="${CSS.escape(object)}"]`,
  )
  if (el === null) return null
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return null
  return {
    x: r.left + r.width / 2 - window.innerWidth / 2,
    y: r.top + r.height / 2 - window.innerHeight / 2,
  }
}

function flyOrigin(player: PlayerId, seat: PlayerId): { x: number; y: number } {
  const panel = document.querySelector<HTMLElement>(
    `[data-player-id="${CSS.escape(player)}"]`,
  )
  const cell = panel?.closest<HTMLElement>('.quadrant-cell') ?? panel
  if (!cell) return { x: 0, y: player === seat ? window.innerHeight * 0.45 : -window.innerHeight * 0.45 }
  const r = cell.getBoundingClientRect()
  return {
    x: r.left + r.width / 2 - window.innerWidth / 2,
    y: r.top + r.height / 2 - window.innerHeight / 2,
  }
}

interface DrawnCard {
  readonly key: string
  /** Start and end of the flight, each an offset in px from the centre of the
   * viewport — the owner's library pile, and the edge of their cell where
   * their hand sits. Fed to the CSS keyframes as `--draw-*`. */
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
  /** The library pile's card width, which the drawn card keeps (the user,
   * 2026-10-11: a fixed small back didn't match the deck it came off). */
  readonly width: number
  /** The owner's seat colour, off their quadrant, for the cardback's tint
   * (App.css's `.seat-tinted`) — the flight is portalled out of it. */
  readonly seat: string
}

/**
 * Where a drawn card flies: out of `player`'s library pile and into their
 * hand — the near edge of their cell in the table grid, which is the bottom
 * for you (where your own tray lives) and the top for a seat across the
 * table. Measured off the live DOM so both grid shapes work without this
 * knowing which is on screen; `null` if either end can't be found, in which
 * case the draw simply isn't animated.
 */
function drawFlight(
  player: PlayerId,
): { fromX: number; fromY: number; toX: number; toY: number; width: number; seat: string } | null {
  const pile = libraryCardOf(player)
  const panel = document.querySelector<HTMLElement>(`[data-player-id="${CSS.escape(player)}"]`)
  const cell = panel?.closest<HTMLElement>('.quadrant-cell')
  if (!pile || !cell) return null

  const p = pile.getBoundingClientRect()
  const to = handPoint(cell)
  return {
    fromX: p.left + p.width / 2 - window.innerWidth / 2,
    fromY: p.top + p.height / 2 - window.innerHeight / 2,
    toX: to.x,
    toY: to.y,
    // The pile's own card size: the card drawn is one of them.
    width: p.width,
    seat: getComputedStyle(cell).getPropertyValue('--seat').trim(),
  }
}

/** `player`'s seat colour, off their quadrant, for a cardback's tint. */
function seatColourOf(player: PlayerId): string {
  const panel = document.querySelector<HTMLElement>(`[data-player-id="${CSS.escape(player)}"]`)
  const cell = panel?.closest<HTMLElement>('.quadrant-cell')
  return cell ? getComputedStyle(cell).getPropertyValue('--seat').trim() : ''
}

/** The card `player`'s library pile shows — its cardback, or the top card
 * when that's revealed — or the pile itself once it's empty. The pile's own
 * box (`data-library-of`) stretches to the rail's height, 150×428 at
 * 2560×1440 round a 150×210 card, so a draw or a peel starting from the box
 * started below the card, or came out a tall slab. */
function libraryCardOf(player: PlayerId): HTMLElement | null {
  const pile = document.querySelector<HTMLElement>(`[data-library-of="${CSS.escape(player)}"]`)
  return pile?.querySelector<HTMLElement>('.card-back, .card-tile') ?? pile
}

/** Where a seat's hand is, for a card flying into it: the middle of the near
 * edge of that seat's cell, as an offset from the centre of the viewport.
 * Top half of the table means a seat facing us, so their hand reads as being
 * off the top of their own cell; ours is off the bottom of it. */
function handPoint(cell: HTMLElement): { x: number; y: number } {
  const cy = window.innerHeight / 2
  const c = cell.getBoundingClientRect()
  const topRow = c.top + c.height / 2 < cy
  return { x: c.left + c.width / 2 - window.innerWidth / 2, y: (topRow ? c.top : c.bottom) - cy }
}

interface Banner {
  readonly key: string
  readonly kind: 'turn' | 'phase'
  readonly text: string
  readonly seatClass: SeatClass | null
}

/** The DOM node `MiniTile`/`PlayerPanel` render for a combat participant —
 * `data-obj-id` for a creature/planeswalker, `data-player-id` for a player,
 * found via the `TargetRef` discriminant `damage-dealt` itself carries. */
function elementFor(ref: TargetRef): HTMLElement | null {
  const selector =
    ref.kind === 'object'
      ? `[data-obj-id="${CSS.escape(ref.object)}"]`
      : `[data-player-id="${CSS.escape(ref.player)}"]`
  return document.querySelector<HTMLElement>(selector)
}

/**
 * The transform a tile is already wearing, as a string safe to compose with.
 * A tapped permanent carries `rotate(20deg) scale(0.68)` from CSS — and, on
 * `MiniTile`, that arrives as the separate `rotate`/`scale` properties rather
 * than inside `transform`, so both have to be folded back in by hand.
 */
function srcBaseTransform(el: HTMLElement): string {
  const cs = getComputedStyle(el)
  const parts: string[] = []
  if (cs.transform && cs.transform !== 'none') parts.push(cs.transform)
  if (cs.rotate && cs.rotate !== 'none') parts.push(`rotate(${cs.rotate})`)
  if (cs.scale && cs.scale !== 'none') {
    const [sx, sy = sx] = cs.scale.split(/\s+/)
    parts.push(`scale(${sx}, ${sy})`)
  }
  return parts.join(' ')
}

/**
 * Punches the source's own battlefield tile a short distance toward what it
 * just hit, and shakes/flashes the thing on the receiving end right as the
 * punch lands — triggered off `damage-dealt` (rather than
 * `attacker-declared`) so it fires at the moment a creature actually
 * connects, not when it's merely declared as attacking, and covers a
 * blocker's damage back at its attacker the same way it covers the
 * attacker's own hit. Found via the `data-obj-id`/`data-player-id`
 * attributes `MiniTile`/`PlayerPanel` render, not by anything React owns:
 * this fires while the board on screen is still the one from *before* the
 * frame being played, which is exactly the "before" picture the punch needs
 * to start from (see usePlayback.ts).
 *
 * Whether it drew anything: a token the board folds into another's tile has
 * no tile of its own to punch with (its tile shows a fellow token), so a
 * stack's tokens hitting one by one strike once, on the tile's own token.
 */
function runHit(source: ObjectId, target: TargetRef): boolean {
  const srcEl = elementFor({ kind: 'object', object: source })
  const targetEl = elementFor(target)
  if (!srcEl || !targetEl) return false
  const lungeMs = scaled(LUNGE_DURATION_MS)
  const reactionMs = scaled(HIT_REACTION_DURATION_MS)

  // Reduced motion keeps the information — what got hit — and drops the
  // movement: no jab, no shake, just the red flash on the target.
  if (motionPrefs().reduced) {
    targetEl.animate(
      [
        { filter: 'brightness(1)' },
        { filter: 'brightness(1.5) drop-shadow(0 0 10px rgba(255, 70, 70, 0.85))', offset: 0.3 },
        { filter: 'brightness(1)' },
      ],
      { duration: lungeMs + reactionMs, easing: 'ease-out' },
    )
    return true
  }

  const a = srcEl.getBoundingClientRect()
  const d = targetEl.getBoundingClientRect()
  const dx = d.left + d.width / 2 - (a.left + a.width / 2)
  const dy = d.top + d.height / 2 - (a.top + a.height / 2)
  const dist = Math.hypot(dx, dy) || 1
  // Kept inside the board's scroll box: that box clips it at its edge anyway,
  // and a tile translated past its bottom or right edge counts toward the
  // box's scrollable overflow, flashing a scrollbar for the length of the
  // jab (an opponent's creature near the bottom of a crowded board, lunging
  // down at you).
  const box = srcEl.closest('.quadrant-body')?.getBoundingClientRect()
  // The room between the tile and each edge, never past zero either way (a
  // tile already scrolled partly out of view just doesn't move that way).
  const within = (v: number, lo: number, hi: number) =>
    Math.max(Math.min(0, lo), Math.min(Math.max(0, hi), v))
  const nx = box
    ? within((dx / dist) * LUNGE_DISTANCE_PX, box.left - a.left, box.right - a.right)
    : (dx / dist) * LUNGE_DISTANCE_PX
  const ny = box
    ? within((dy / dist) * LUNGE_DISTANCE_PX, box.top - a.top, box.bottom - a.bottom)
    : (dy / dist) * LUNGE_DISTANCE_PX
  const base = srcBaseTransform(srcEl)

  // The jab itself travels on the outer box (`data-obj-id`), which carries no
  // transform of its own, so the path is a straight line to the target.
  srcEl.animate(
    [
      { transform: `translate(0, 0) ${base}`, offset: 0 },
      { transform: `translate(${nx}px, ${ny}px) ${base}`, offset: LUNGE_IMPACT_FRACTION },
      { transform: `translate(0, 0) ${base}`, offset: 1 },
    ],
    { duration: lungeMs, easing: 'ease-out' },
  )

  // Only the box moves: the tile inside keeps whatever tilt it has (an
  // attacker is tapped). Straightening it up to full size as it connected
  // was tried, and read as the card spinning rather than striking.

  window.setTimeout(() => {
    // Direction-agnostic shake (a fixed left/right wobble, not aimed back
    // along the hit vector) -- simpler than steering it, and reads the same
    // either way since it's over in a fifth of a second. Composed onto the
    // target's own transform for the same reason as the lunge above: a
    // blocker taking damage back is usually tapped too.
    const targetBase = srcBaseTransform(targetEl)
    targetEl.animate(
      [
        { transform: `translate(0, 0) ${targetBase}`, filter: 'brightness(1)', offset: 0 },
        {
          transform: `translate(-5px, 0) ${targetBase}`,
          filter: 'brightness(1.5) drop-shadow(0 0 10px rgba(255, 70, 70, 0.85))',
          offset: 0.22,
        },
        { transform: `translate(4px, 0) ${targetBase}`, offset: 0.5 },
        { transform: `translate(-2px, 0) ${targetBase}`, offset: 0.78 },
        { transform: `translate(0, 0) ${targetBase}`, filter: 'brightness(1)', offset: 1 },
      ],
      { duration: reactionMs, easing: 'ease-out' },
    )
  }, lungeMs * LUNGE_IMPACT_FRACTION)
  return true
}

/**
 * A permanent leaving the board, shown where it stands — there's no graveyard
 * or exile drawn on the table for it to travel to. Where it went decides the
 * look, so exile can't be mistaken for dying: a permanent going to a
 * graveyard drains of colour and sinks away; one going to exile flares
 * white-blue and dissolves upward; anything else (a library, the command
 * zone) just fades. Runs while the board on screen is still the one that has
 * it (see usePlayback), and the frame holds that board for `DEATH_STEP_MS`,
 * so the tile is gone by the time it finishes rather than blinking out.
 */
function runDeath(object: ObjectId, toZone: string): void {
  const el = elementFor({ kind: 'object', object })
  if (!el) return // never drawn (entered and left inside one frame)
  const timing: KeyframeAnimationOptions = {
    duration: scaled(DEATH_DURATION_MS),
    easing: 'ease-in',
    fill: 'forwards',
  }
  if (motionPrefs().reduced) {
    // Still told apart by colour, without the movement.
    const tint = toZone === 'exile' ? 'brightness(1.8) saturate(0.3)' : 'grayscale(1)'
    el.animate([{ opacity: 1, filter: 'none' }, { opacity: 0, filter: tint }], timing)
    return
  }
  const base = srcBaseTransform(el)
  if (toZone === 'exile') {
    // One filter list in every keyframe, so it interpolates: lists that
    // differ (`brightness blur` → `brightness saturate drop-shadow`) step
    // from one to the next instead, as the mill peel's did (black cards).
    el.animate(
      [
        {
          opacity: 1,
          filter: 'brightness(1) saturate(1) blur(0px) drop-shadow(0 0 0px rgba(150, 220, 255, 0))',
          transform: `translateY(0) scale(1) ${base}`,
        },
        {
          opacity: 1,
          filter: 'brightness(2) saturate(0.3) blur(0px) drop-shadow(0 0 12px rgba(150, 220, 255, 0.95))',
          transform: `translateY(0) scale(1.05) ${base}`,
          offset: 0.3,
        },
        {
          opacity: 0,
          filter: 'brightness(2.4) saturate(0) blur(4px) drop-shadow(0 0 12px rgba(150, 220, 255, 0))',
          transform: `translateY(-18%) scale(1.12) ${base}`,
        },
      ],
      timing,
    )
    return
  }
  if (toZone === 'graveyard') {
    el.animate(
      [
        { opacity: 1, filter: 'grayscale(0) brightness(1)', transform: `translateY(0) scale(1) ${base}` },
        {
          opacity: 0.9,
          filter: 'grayscale(0.8) brightness(0.8)',
          transform: `translateY(0) scale(0.97) ${base}`,
          offset: 0.3,
        },
        {
          opacity: 0,
          filter: 'grayscale(1) brightness(0.4)',
          transform: `translateY(14%) scale(0.8) ${base}`,
        },
      ],
      timing,
    )
    return
  }
  el.animate([{ opacity: 1 }, { opacity: 0 }], timing)
}

/**
 * Flies a copy of an element from where it is now to `to` (an offset from
 * the centre of the viewport), shrinking and fading as it lands — the one
 * helper every "a card moves from here to there" animation goes through.
 *
 * A copy, because the element itself belongs to a board that `Table` is about
 * to remount: the copy lives in its own container on `<body>`, outside React
 * entirely, and removes itself when it lands. The original is hidden for the
 * flight so the card doesn't appear to be in two places. Sized from the
 * tile's layout box rather than its on-screen one, which a tapped tile's
 * tilt makes wider than the tile itself.
 */
function flyGhost(el: HTMLElement, to: { x: number; y: number }, duration: number): void {
  const ghost = makeGhost(el)
  if (ghost === null) return
  const { box, rect: r } = ghost
  const dx = to.x - (r.left + r.width / 2 - window.innerWidth / 2)
  const dy = to.y - (r.top + r.height / 2 - window.innerHeight / 2)
  releaseWhenDone(
    box,
    box.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        {
          transform: `translate(${dx * 0.15}px, ${dy * 0.15}px) scale(1.08)`,
          opacity: 1,
          offset: 0.2,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(0.55)`, opacity: 0 },
      ],
      { duration, easing: 'cubic-bezier(0.3, 0, 0.35, 1)', fill: 'forwards' },
    ),
  )
}

/**
 * The copy `flyGhost` and the stack exits fly: `el` cloned into its own
 * fixed box on `<body>`, placed exactly over it, with the original hidden.
 *
 * The copy has left whatever sized it, so the size tokens its contents read
 * are pinned on the box in px: `--mini-w` from a battlefield tile's own
 * layout width (not its tilted on-screen box), `--card-w` from a card's. And
 * it's put back into the box's flow: a stack entry is absolutely placed by
 * its depth, and would replay its arrival animation as a new node.
 */
function makeGhost(el: HTMLElement): { box: HTMLElement; rect: DOMRect } | null {
  const rect = el.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  const copy = el.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-obj-id')
  copy.removeAttribute('data-stack-id')
  Object.assign(copy.style, {
    position: 'relative',
    top: '0',
    right: '0',
    animation: 'none',
    transition: 'none',
  })
  const box = document.createElement('div')
  box.className = 'ghost-flight'
  const tile = el.querySelector<HTMLElement>('.mini-tile')
  if (tile) box.style.setProperty('--mini-w', `${tile.offsetWidth}px`)
  const card = el.querySelector<HTMLElement>('.card-tile')
  if (card) box.style.setProperty('--card-w', `${card.offsetWidth}px`)
  box.style.left = `${rect.left}px`
  box.style.top = `${rect.top}px`
  box.style.width = `${rect.width}px`
  box.style.height = `${rect.height}px`
  box.appendChild(copy)
  document.body.appendChild(box)
  el.style.visibility = 'hidden'
  return { box, rect }
}

function releaseWhenDone(box: HTMLElement, animation: Animation): void {
  animation.onfinish = () => box.remove()
  animation.oncancel = () => box.remove()
}

/** The stack entry an event is about, on the board still on screen: the
 * spell or ability by its own id. Never another entry standing in for it —
 * an ability put on the stack and resolved within one frame was never drawn,
 * and finding it by its source instead dissolved an older ability of the
 * same permanent, further down, which then came back on the next board. */
function stackEntryFor(ev: GameEvent): HTMLElement | null {
  if (
    ev.type === 'ability-resolved' ||
    ev.type === 'spell-resolved' ||
    ev.type === 'spell-countered' ||
    ev.type === 'spell-fizzled'
  ) {
    return document.querySelector<HTMLElement>(
      `.stack-entry[data-stack-id="${CSS.escape(ev.object)}"]`,
    )
  }
  return null
}

/**
 * Something leaving the stack, over the board it's still on. A resolving
 * permanent spell flies to its controller's side of the table, where it's
 * about to appear. Everything else ends where it is — there's no graveyard
 * drawn to send it to: an instant or sorcery flares and lifts away, spent; an
 * ability dissolves; a countered or fizzled spell visibly breaks — a shudder,
 * drained of colour, then it drops and fades — so it can't be mistaken for
 * having resolved. Reduced motion fades the entry, whatever the outcome.
 */
function runStackExit(ev: GameEvent, view: PlayerView, seat: PlayerId, putDown: boolean): void {
  const el = stackEntryFor(ev)
  if (!el) return
  // The rest of the pile moves up behind it now, not when the frame's new
  // board lands (`closeStackGap`).
  closeStackGap(el)
  const duration = scaled(STACK_EXIT_MS)
  // A permanent spell whose landing is to come (`putDownOnTile`): picked up
  // off the stack, to be put down on its tile once the new board is shown.
  if (putDown && ev.type === 'spell-resolved' && liftOffStack(ev.object, el, duration)) return
  if (motionPrefs().reduced) {
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: 'forwards' })
    return
  }
  if (ev.type === 'ability-resolved') {
    const ghost = makeGhost(el)
    if (ghost === null) return
    releaseWhenDone(
      ghost.box,
      ghost.box.animate(
        [
          { transform: 'scale(1)', opacity: 1, filter: 'brightness(1)' },
          { transform: 'scale(1.04)', opacity: 0.9, filter: 'brightness(1.4)', offset: 0.3 },
          { transform: 'scale(0.8)', opacity: 0, filter: 'brightness(1.8) blur(2px)' },
        ],
        { duration, easing: 'ease-in', fill: 'forwards' },
      ),
    )
    return
  }
  if (ev.type !== 'spell-resolved' && ev.type !== 'spell-countered' && ev.type !== 'spell-fizzled') {
    return
  }
  const obj = view.objects[ev.object]
  if (ev.type === 'spell-resolved' && obj?.zone === 'battlefield') {
    // A permanent: to its controller's side, where it's about to appear.
    flyGhost(el, flyOrigin(obj.controller, seat), duration)
    return
  }
  const ghost = makeGhost(el)
  if (ghost === null) return
  if (ev.type === 'spell-resolved') {
    releaseWhenDone(
      ghost.box,
      ghost.box.animate(
        [
          // One filter list throughout, so it interpolates (see runDeath).
          {
            transform: 'translateY(0) scale(1)',
            opacity: 1,
            filter: 'brightness(1) blur(0px) drop-shadow(0 0 0px rgba(255, 200, 90, 0))',
          },
          {
            transform: 'translateY(0) scale(1.05)',
            opacity: 1,
            filter: 'brightness(1.6) blur(0px) drop-shadow(0 0 14px rgba(255, 200, 90, 0.9))',
            offset: 0.3,
          },
          {
            transform: 'translateY(-12%) scale(0.95)',
            opacity: 0,
            filter: 'brightness(2) blur(3px) drop-shadow(0 0 14px rgba(255, 200, 90, 0))',
          },
        ],
        { duration, easing: 'ease-in', fill: 'forwards' },
      ),
    )
    return
  }
  releaseWhenDone(
    ghost.box,
    ghost.box.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg)', filter: 'grayscale(0)', opacity: 1 },
        { transform: 'translate(-6px, 0) rotate(-2deg)', filter: 'grayscale(0.7)', offset: 0.12 },
        { transform: 'translate(6px, 0) rotate(2deg)', filter: 'grayscale(1)', offset: 0.24 },
        {
          transform: 'translate(0, 0) rotate(0deg)',
          filter: 'grayscale(1) brightness(0.6)',
          opacity: 1,
          offset: 0.4,
        },
        {
          transform: 'translate(0, 16%) rotate(6deg) scale(0.85)',
          filter: 'grayscale(1) brightness(0.4)',
          opacity: 0,
        },
      ],
      { duration, easing: 'ease-in', fill: 'forwards' },
    ),
  )
}

/** How much bigger a card lifted off the stack is drawn while it's held. */
const LIFT_SCALE = 1.06
/** The shadow a lifted card casts on the table, and none once it's down. */
const LIFTED_SHADOW = 'drop-shadow(0 16px 18px rgba(0, 0, 0, 0.6))'
const FLAT_SHADOW = 'drop-shadow(0 0 0 rgba(0, 0, 0, 0))'

/** A card held up, waiting by its object id for its flight in the second
 * half: a resolving permanent spell picked up off the stack in the first
 * (`liftOffStack`), to be put down on its tile (`putDownOnTile`); or a cast
 * spell's or a played land's spotlight card (`liftSpotlight`), to go into its
 * place on the stack (`slotIntoStack`) or onto its tile. */
interface LiftedCard {
  /** A `.ghost-flight` box with no size of its own, placed on the card's
   * centre: it carries the card (and later what it lands as) by that point. */
  readonly box: HTMLElement
  /** The card's copy, centred on the box. */
  readonly face: HTMLElement
  /** The face's width before the box's scale. */
  readonly width: number
  /** Where its centre is. */
  readonly x: number
  readonly y: number
  /** The box's scale while it's held. */
  readonly scale: number
  /** Casts the lifted shadow (a card picked up off the stack), which it
   * loses as it's put down. */
  readonly shadow: boolean
  /** The spotlight's "Bob casts" caption, left standing where it was (its
   * own box on `<body>`) to fade as the card leaves. */
  readonly caption: HTMLElement | null
  readonly timer: number
}
const lifted = new Map<ObjectId, LiftedCard>()

/** A held card whose landing never came: it fades where it hovers. */
function dropLifted(card: LiftedCard, delay = 0): void {
  window.clearTimeout(card.timer)
  if (card.caption) {
    releaseWhenDone(
      card.caption,
      card.caption.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: scaled(ENTER_STEP_MS) * 0.6,
        delay,
        fill: 'forwards',
      }),
    )
  }
  const fade = card.box.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: scaled(ENTER_STEP_MS) * 0.6,
    delay,
    fill: 'forwards',
  })
  releaseWhenDone(card.box, fade)
}

/** A copy of spotlight `el`'s caption fixed on `<body>` at the same place
 * and size, to stand there while its card flies off; null with none. */
function standingCaption(el: HTMLElement): HTMLElement | null {
  const caption = el.querySelector<HTMLElement>('.played-card-caption')
  if (!caption) return null
  const r = caption.getBoundingClientRect()
  if (r.width === 0) return null
  const stand = caption.cloneNode(true) as HTMLElement
  Object.assign(stand.style, {
    position: 'fixed',
    left: `${r.left}px`,
    top: `${r.top}px`,
    margin: '0',
    translate: 'none',
    // Its size came from the spotlight's own --card-w, which isn't in scope
    // on `<body>`.
    fontSize: getComputedStyle(caption).fontSize,
    zIndex: '10001',
    pointerEvents: 'none',
  })
  document.body.appendChild(stand)
  return stand
}

/** Each spotlight held for its flight (`PlayedCard.holds`), by object id:
 * what takes it out of `AnimationLayer`'s state once its card is lifted out
 * of it (`liftSpotlight`) or its landing isn't coming. */
const heldSpotlights = new Map<ObjectId, () => void>()

/** Every card still held from an earlier frame: a new frame starting means
 * its landing isn't coming. */
function dropAllLifted(): void {
  for (const card of lifted.values()) dropLifted(card)
  lifted.clear()
  for (const release of heldSpotlights.values()) release()
  heldSpotlights.clear()
}

/** The spotlight overlay (`.played-card-fly`) showing `object`, if any. */
function spotlightOf(object: ObjectId): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.played-card-fly[data-played-obj="${CSS.escape(object)}"]`)
}

/**
 * A cast spell's or a played land's spotlight, held at the end of its beat
 * (`.holds`), taken out of React into a box on `<body>` like a card lifted off
 * the stack — its card with the caption above it, the same size and place on
 * screen — for its flight to where it went. The overlay itself is hidden and
 * dropped from `AnimationLayer`'s state. Null if it isn't on screen.
 */
function liftSpotlight(object: ObjectId): LiftedCard | null {
  const el = spotlightOf(object)
  const card = el?.querySelector<HTMLElement>('.card-tile')
  if (!el || !card) return null
  const r = card.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return null
  const w = card.offsetWidth
  const h = card.offsetHeight
  const copy = el.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-played-obj')
  copy.classList.remove('holds')
  // The caption stays where it stands, in a box of its own, and fades there:
  // carried in the copy, "Player 1 plays" rode along with the card for the
  // first part of its flight (a bug report, 2026-10-07). Hidden rather than
  // removed in the copy, which keeps the card where it sits under it.
  const caption = standingCaption(el)
  const copied = copy.querySelector<HTMLElement>('.played-card-caption')
  if (copied) copied.style.visibility = 'hidden'
  // The overlay's card sits under its caption; the copy is placed so its card
  // fills the face, the caption standing above it as it did.
  Object.assign(copy.style, {
    position: 'absolute',
    left: `${-card.offsetLeft}px`,
    top: `${-card.offsetTop}px`,
    margin: '0',
    width: `${w}px`,
    transform: 'none',
    // The spotlight's own place beside the stack (`--spot-x`, a `translate`
    // its class keeps): the box already stands where the card did, and the
    // copy carrying it too drew the card that far right of its flight, so it
    // overshot the stack and snapped back as it landed (a bug report).
    translate: 'none',
    opacity: '1',
    animation: 'none',
    transition: 'none',
  })
  copy.style.setProperty('--card-w', `${w}px`)
  const face = document.createElement('div')
  face.style.position = 'absolute'
  face.style.left = `${-w / 2}px`
  face.style.top = `${-h / 2}px`
  face.style.width = `${w}px`
  face.style.height = `${h}px`
  face.dataset.part = 'face'
  face.appendChild(copy)
  const box = document.createElement('div')
  box.className = 'ghost-flight'
  box.dataset.object = object
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  const scale = r.width / w
  box.style.left = `${x}px`
  box.style.top = `${y}px`
  box.style.transform = `scale(${scale})`
  box.appendChild(face)
  document.body.appendChild(box)
  el.style.visibility = 'hidden'
  heldSpotlights.get(object)?.()
  heldSpotlights.delete(object)
  return {
    box,
    face,
    width: w,
    x,
    y,
    scale,
    shadow: false,
    caption,
    timer: 0,
  }
}

/** The card held for `object`'s flight, taken: lifted off the stack, or its
 * spotlight lifted out now. */
function takeHeld(object: ObjectId): LiftedCard | null {
  const held = lifted.get(object)
  lifted.delete(object)
  if (held) window.clearTimeout(held.timer)
  return held ?? liftSpotlight(object)
}

/** Where the card held for `object` is, without taking it. */
function heldCentre(object: ObjectId): { x: number; y: number } | null {
  const held = lifted.get(object)
  if (held) return { x: held.x, y: held.y }
  const r = spotlightOf(object)?.querySelector('.card-tile')?.getBoundingClientRect()
  if (!r || r.width === 0) return null
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

/** A held spotlight's caption fades out over the first part of its flight. */
function fadeCaption(held: LiftedCard, delay: number, duration: number): void {
  if (!held.caption) return
  releaseWhenDone(
    held.caption,
    held.caption.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: duration * 0.25,
      delay,
      fill: 'both',
    }),
  )
}

/**
 * A resolving permanent spell, picked up off the stack: its card (the stack
 * entry without its caption and target line) is copied into a box on
 * `<body>`, outside React, over the entry, which is hidden; over the exit beat
 * it lifts a little, casting a shadow, and it waits there — through the new
 * board being shown — for `putDownOnTile` to carry it to its tile. False if
 * the entry has no box on screen to copy.
 */
function liftOffStack(object: ObjectId, el: HTMLElement, duration: number): boolean {
  const card = el.querySelector<HTMLElement>('.card-tile')
  if (!card) return false
  const r = card.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return false
  const copy = el.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-stack-id')
  copy.classList.remove('is-new')
  for (const extra of copy.querySelectorAll('.stack-entry-label, .stack-targets')) extra.remove()
  Object.assign(copy.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    right: 'auto',
    transform: 'none',
    opacity: '1',
    animation: 'none',
    transition: 'none',
  })
  const face = document.createElement('div')
  face.style.position = 'absolute'
  face.style.left = `${-r.width / 2}px`
  face.style.top = `${-r.height / 2}px`
  face.style.width = `${r.width}px`
  face.style.height = `${r.height}px`
  face.style.setProperty('--card-w', `${card.offsetWidth}px`)
  face.dataset.part = 'face'
  face.appendChild(copy)
  const box = document.createElement('div')
  box.className = 'ghost-flight'
  box.dataset.object = object
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  box.style.left = `${x}px`
  box.style.top = `${y}px`
  box.appendChild(face)
  document.body.appendChild(box)
  el.style.visibility = 'hidden'
  box.animate(
    [
      { transform: 'scale(1)', filter: FLAT_SHADOW },
      { transform: `scale(${LIFT_SCALE})`, filter: LIFTED_SHADOW },
    ],
    { duration, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'forwards' },
  )
  lifted.get(object)?.box.remove()
  // A backstop: the landing is scheduled in the same frame, and a frame
  // never runs past the server's 12 s wait for it.
  const timer = window.setTimeout(() => {
    if (lifted.get(object)?.box === box) {
      lifted.delete(object)
      box.remove()
    }
  }, 12_000)
  lifted.set(object, { box, face, width: r.width, x, y, scale: LIFT_SCALE, shadow: true, caption: null, timer })
  return true
}

/** Whether the middle of `el` can be seen: inside the window and every box
 * round it that clips (a quadrant's scroll box), so a tile scrolled out of
 * view isn't flown to. */
function inView(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return false
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false
  for (let p = el.parentElement; p !== null && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p)
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
    const pr = p.getBoundingClientRect()
    if (x < pr.left || x > pr.right || y < pr.top || y > pr.bottom) return false
  }
  return true
}

/** The size tokens a mini tile reads off its board, pinned in px on `to` so
 * a copy of the tile outside the board draws the same. */
function pinTileTokens(to: HTMLElement, tile: HTMLElement): void {
  const cs = getComputedStyle(tile)
  to.style.setProperty('--mini-w', `${tile.offsetWidth}px`)
  for (const name of ['--mt-banner-h', '--mini-h']) {
    const value = cs.getPropertyValue(name).trim()
    if (value) to.style.setProperty(name, value)
  }
}

/**
 * A resolving permanent spell put down on the board, over the new one: the
 * card lifted off the stack (`liftOffStack`) travels onto the permanent's
 * tile, shrinking to the tile's width as the full card fades into a copy of
 * the mini tile, which lands exactly on it — the real tile held hidden until
 * then. A tapped tile is drawn tilted inside its layout box (the outer
 * `data-obj-id` box), and the copy is of that box, so it lands tilted. One
 * folded into a tile already on the board lands on it and the tile glows
 * "+1". A played land does the same from its spotlight. With no card held
 * (the entry wasn't on screen) the permanent grows in as any arrival does;
 * with no tile to land on (scrolled out of view, or not shown to this viewer)
 * the card fades where it hovers instead. The flight takes `duration`, what
 * `measureFlight` made of the distance.
 */
function putDownOnTile(object: ObjectId, isToken: boolean, delay: number, duration: number): Animation | null {
  const held = takeHeld(object)
  if (!held) {
    runEnter(object, isToken, delay)
    return null
  }
  const wrap = tileTargetOf(object)
  const tile = wrap?.querySelector<HTMLElement>('.mini-tile')
  if (!wrap || !tile) {
    dropLifted(held, delay)
    runEnter(object, isToken, delay)
    return null
  }
  const t = wrap.getBoundingClientRect()
  const width = wrap.offsetWidth
  const height = wrap.offsetHeight
  const copy = wrap.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-obj-id')
  Object.assign(copy.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    margin: '0',
    animation: 'none',
    transition: 'none',
  })
  const landing = document.createElement('div')
  landing.style.position = 'absolute'
  landing.style.left = `${-width / 2}px`
  landing.style.top = `${-height / 2}px`
  landing.style.width = `${width}px`
  landing.style.height = `${height}px`
  landing.style.opacity = '0'
  pinTileTokens(landing, tile)
  landing.dataset.part = 'landing'
  landing.appendChild(copy)
  held.box.appendChild(landing)

  const timing: KeyframeAnimationOptions = {
    duration,
    delay,
    easing: FLIGHT_EASING,
    fill: 'both',
  }
  const dx = t.left + t.width / 2 - held.x
  const dy = t.top + t.height / 2 - held.y
  // The tile's width over the card's: the card shrinks to it as the tile
  // grows from the card's, so the two stay one width while they cross-fade,
  // each keeping its own shape.
  const k = t.width / held.width
  const flight = held.box.animate(
    [
      {
        transform: `translate(0, 0) scale(${held.scale})`,
        ...(held.shadow ? { filter: LIFTED_SHADOW } : {}),
      },
      { transform: `translate(${dx}px, ${dy}px) scale(1)`, ...(held.shadow ? { filter: FLAT_SHADOW } : {}) },
    ],
    timing,
  )
  fadeCaption(held, delay, duration)
  held.face.animate([{ transform: 'scale(1)' }, { transform: `scale(${k})` }], timing)
  landing.animate([{ transform: `scale(${1 / k})` }, { transform: 'scale(1)' }], timing)
  const fade: KeyframeAnimationOptions = { duration, delay, fill: 'both' }
  held.face.animate(
    [{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.8 }, { opacity: 0 }],
    fade,
  )
  landing.animate(
    [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }],
    fade,
  )
  releaseWhenDone(held.box, flight)
  // What the e2e suite (e2e/put-down.spec.ts) reads a flight by.
  held.box.dataset.to = 'tile'
  held.box.dataset.flightMs = String(duration)
  if (wrap.dataset.objId === object) {
    // Hidden for exactly the flight (`HIDE_UNTIL_LANDED`).
    wrap.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay + duration, fill: 'backwards' })
  } else {
    glow(tile, 'gain', delay + duration, scaled(ENTER_STEP_MS))
    floatText(wrap, '+1', 'gain', delay + duration, scaled(ENTER_STEP_MS) * 1.5)
  }
  return flight
}

/*
 * HIDE_UNTIL_LANDED: the place a card flies to (its tile, its stack entry) is
 * hidden for exactly the flight, by an animation started in the same task as
 * the flight's, so the two end at the same moment of the same timeline: the
 * frame the place shows in is the frame the flight's finish event removes the
 * copy (events go out as a frame's animations update, before it paints), so
 * there's never a frame with both nor one with neither. Showing it a little
 * early, as the first put-down did, put the tile beside a copy still a few
 * pixels short of it once flights grew longer with distance.
 */

/** How every card flight eases: gently off, gently down. */
const FLIGHT_EASING = 'cubic-bezier(0.45, 0, 0.25, 1)'

/** The tile `object` lands on (`putDownOnTile`), if there is one in view. */
function tileTargetOf(object: ObjectId): HTMLElement | null {
  const wrap = boardTileOf(object)
  if (!wrap || !wrap.querySelector('.mini-tile') || !inView(wrap)) return null
  return wrap
}

/** Where a spell's card goes on the stack (`slotIntoStack`): its entry, and
 * how the entry's depth styling (`stackDepthVars`) draws it. */
interface StackSpot {
  readonly entry: HTMLElement
  /** The centre of the entry's card on screen. */
  readonly x: number
  readonly y: number
  /** The entry's own transform (its depth's rotation and scale) as a 2D
   * matrix, taken about the top left of its box. */
  readonly matrix: DOMMatrixReadOnly
  /** The centre of the entry's card in the entry's own box, untransformed. */
  readonly cx: number
  readonly cy: number
  /** The card's width on screen, unrotated: its layout width at the entry's
   * scale. */
  readonly width: number
  /** The card's layout width, which sizes everything on it (`--card-w`). */
  readonly cardWidth: number
}

/**
 * The place `object`'s entry takes in the stack pile on the board now shown,
 * or null if it has none in view. Its arrival animation (`is-new`) is
 * cancelled first, for good: the card arrives by its flight instead, and the
 * arrival's own movement would put the entry somewhere else while it's
 * measured.
 */
function stackSpotOf(object: ObjectId): StackSpot | null {
  const entry = document.querySelector<HTMLElement>(`.stack-entry[data-stack-id="${CSS.escape(object)}"]`)
  // The card's own box (`.stack-card`, Stack.tsx), the tile's size exactly:
  // what's placed in the entry, where the tile is placed in it.
  const card = entry?.querySelector<HTMLElement>('.stack-card')
  if (!entry || !card || card.offsetParent !== entry) return null
  for (const animation of entry.getAnimations()) {
    if (animation instanceof CSSAnimation && animation.animationName === 'stack-arrive') animation.cancel()
  }
  const r = card.getBoundingClientRect()
  if (r.width === 0 || r.height === 0 || !inView(card)) return null
  const transform = getComputedStyle(entry).transform
  const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform)
  return {
    entry,
    // The centre of a rotated box's bounding box is the rotated centre.
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    matrix,
    cx: card.offsetLeft + card.offsetWidth / 2,
    cy: card.offsetTop + card.offsetHeight / 2,
    width: card.offsetWidth * Math.hypot(matrix.a, matrix.b),
    cardWidth: card.offsetWidth,
  }
}

/**
 * A copy of the entry at `spot`, drawn as the entry is: its card's centre on
 * the origin of whatever it's put in, and the entry's own rotation and scale
 * (its depth) about that point.
 */
function entryCopy(spot: StackSpot): HTMLElement {
  const { entry, matrix } = spot
  const copy = entry.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-stack-id')
  copy.classList.remove('is-new')
  Object.assign(copy.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    right: 'auto',
    margin: '0',
    width: `${entry.offsetWidth}px`,
    height: `${entry.offsetHeight}px`,
    transform: 'none',
    animation: 'none',
    transition: 'none',
  })
  const drawn = document.createElement('div')
  drawn.style.position = 'absolute'
  drawn.style.left = `${-spot.cx}px`
  drawn.style.top = `${-spot.cy}px`
  drawn.style.width = `${entry.offsetWidth}px`
  drawn.style.height = `${entry.offsetHeight}px`
  drawn.style.transformOrigin = `${spot.cx}px ${spot.cy}px`
  drawn.style.transform = `matrix(${matrix.a}, ${matrix.b}, ${matrix.c}, ${matrix.d}, 0, 0)`
  drawn.style.setProperty('--card-w', `${spot.cardWidth}px`)
  drawn.appendChild(copy)
  return drawn
}

/**
 * A spell cast onto the stack, over the new board: its spotlight card, held at
 * the end of its beat, flies to the stack pile and settles into exactly the
 * place its entry takes — the entry's depth styling included, so one buried
 * under later arrivals lands tilted and shrunk where it lies — turning and
 * shrinking into it as the card cross-fades into a copy of the entry. The
 * real entry is held hidden until the copy is down on it. `onLanded` is
 * called when it is (or at once, with nothing to fly).
 *
 * With no spotlight drawn (nothing to fly) the entry simply appears; with no
 * entry in view the card fades where it hovers.
 */
function slotIntoStack(
  object: ObjectId,
  delay: number,
  duration: number,
  onLanded: () => void,
): Animation | null {
  const held = takeHeld(object)
  const spot = stackSpotOf(object)
  if (!held || !spot) {
    if (held) dropLifted(held, delay)
    onLanded()
    return null
  }
  const { entry, matrix } = spot
  const landing = entryCopy(spot)
  landing.style.opacity = '0'
  landing.dataset.part = 'landing'
  // Around it, what undoes its turn and scale at the start of the flight, so
  // the two begin as one card.
  const grow = document.createElement('div')
  grow.style.position = 'absolute'
  grow.style.left = '0'
  grow.style.top = '0'
  grow.style.transformOrigin = '0 0'
  grow.appendChild(landing)
  held.box.appendChild(grow)

  const timing: KeyframeAnimationOptions = { duration, delay, easing: FLIGHT_EASING, fill: 'both' }
  const dx = spot.x - held.x
  const dy = spot.y - held.y
  const angle = (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI
  // As in `putDownOnTile`: the card shrinks (and here turns) into the entry
  // as the entry's copy grows (and turns back) from the card, so the two stay
  // one shape while they cross-fade.
  const k = spot.width / held.width
  const flight = held.box.animate(
    [
      { transform: `translate(0, 0) scale(${held.scale})`, ...(held.shadow ? { filter: LIFTED_SHADOW } : {}) },
      { transform: `translate(${dx}px, ${dy}px) scale(1)`, ...(held.shadow ? { filter: FLAT_SHADOW } : {}) },
    ],
    timing,
  )
  held.face.animate([{ transform: 'rotate(0deg) scale(1)' }, { transform: `rotate(${angle}deg) scale(${k})` }], timing)
  grow.animate([{ transform: `rotate(${-angle}deg) scale(${1 / k})` }, { transform: 'rotate(0deg) scale(1)' }], timing)
  const fade: KeyframeAnimationOptions = { duration, delay, fill: 'both' }
  held.face.animate(
    [{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.8 }, { opacity: 0 }],
    fade,
  )
  landing.animate(
    [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }],
    fade,
  )
  fadeCaption(held, delay, duration)
  releaseWhenDone(held.box, flight)
  // What the e2e suite (e2e/put-down.spec.ts) reads a flight by.
  held.box.dataset.to = 'stack'
  held.box.dataset.flightMs = String(duration)
  // Hidden for exactly the flight (`HIDE_UNTIL_LANDED`).
  entry.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay + duration, fill: 'backwards' })
  afterLanding(flight, onLanded)
  return flight
}

/**
 * Runs `fn` once `flight` is down and the frame it landed in is painted. Not
 * on a timer of the flight's length: the flight starts on the next animation
 * frame, so the timer runs out a frame or more before it lands, and what
 * `fn` sets off (`aims.landed`, which re-renders the whole `Table`) then held
 * the card short of the stack for 100–200 ms on a 4-player board. The frame
 * callback is that same frame's, run before its paint; the task it queues
 * runs after.
 */
function afterLanding(flight: Animation, fn: () => void): void {
  const landed = (): void => {
    requestAnimationFrame(() => window.setTimeout(fn, 0))
  }
  // A flight cancelled (its box taken down early) is down as far as it goes.
  flight.finished.then(landed, landed)
}

/**
 * A triggered or activated ability going on the stack, over the new board: a
 * copy of its entry comes out of the permanent it came from — the size of that
 * tile, upright — and flies into the place the entry takes in the pile,
 * turning and growing into it as it goes; the real entry is held hidden until
 * the copy is down on it. Plays in the trigger's beat, beside its source's
 * pulse (`runPulse`).
 *
 * The flight, or null, leaving the entry to arrive in place as before, under
 * reduced motion, when the source has no tile in view (it has left the
 * battlefield: a dies trigger), or when the entry isn't on the board shown
 * (the trigger already resolved, or the stack is out of view).
 */
function flyAbilityIn(object: ObjectId, source: ObjectId, delay: number, duration: number): Animation | null {
  if (motionPrefs().reduced) return null
  const tile = document.querySelector<HTMLElement>(`[data-obj-id="${CSS.escape(source)}"] .mini-tile`)
  if (!tile || !inView(tile)) return null
  const spot = stackSpotOf(object)
  if (!spot) return null
  const from = tile.getBoundingClientRect()
  const box = document.createElement('div')
  box.className = 'ghost-flight'
  box.style.left = `${spot.x}px`
  box.style.top = `${spot.y}px`
  box.appendChild(entryCopy(spot))
  document.body.appendChild(box)
  const dx = from.left + from.width / 2 - spot.x
  const dy = from.top + from.height / 2 - spot.y
  const angle = (Math.atan2(spot.matrix.b, spot.matrix.a) * 180) / Math.PI
  // The tile's own width, not its tilted box: a tapped source is drawn turned.
  const k = (tile.offsetWidth || from.width) / spot.width
  const flight = box.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) rotate(${-angle}deg) scale(${k})`, opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
    ],
    { duration, delay, easing: FLIGHT_EASING, fill: 'both' },
  )
  releaseWhenDone(box, flight)
  box.dataset.trigger = object
  spot.entry.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay + duration, fill: 'backwards' })
  return flight
}

/**
 * The entries put on the stack above a spell still flying into its place
 * (a trigger of its cast, a copy of it): each is new on this board, and is
 * held hidden until the spell under it has landed, then fades in — so the
 * pile builds in the order it happened rather than the card landing on top
 * of what came after it, and then dropping under it. `landings` are the
 * spells flying in this half, with when each lands (ms from now).
 */
function holdEntriesAbove(landings: ReadonlyMap<ObjectId, number>, flying: ReadonlySet<ObjectId>): void {
  if (landings.size === 0) return
  const pile = document.querySelector('.stack-pile')
  if (!pile) return
  // In the pile's order, top first: each entry waits for every landing under it.
  const entries = [...pile.querySelectorAll<HTMLElement>(':scope > .stack-entry')]
  for (const [index, entry] of entries.entries()) {
    const id = entry.dataset.stackId as ObjectId | undefined
    if (id === undefined || landings.has(id) || flying.has(id) || !entry.classList.contains('is-new')) continue
    let until = 0
    for (const below of entries.slice(index + 1)) {
      const landsAt = landings.get(below.dataset.stackId as ObjectId)
      if (landsAt !== undefined) until = Math.max(until, landsAt)
    }
    if (until === 0) continue
    const fadeIn = scaled(ENTER_STEP_MS)
    // To its own depth's opacity: the last keyframe is left to the entry.
    entry.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: until / (until + fadeIn) }], {
      duration: until + fadeIn,
      fill: 'backwards',
    })
  }
}

/**
 * How long a second-half `putDown` cue's flight takes on the board now
 * mounted, at the viewer's speed (`usePlayback` retimes the half with it):
 * from where its card is held to its tile or its place on the stack, at a
 * steady speed (`flightMs`). Where it won't fly (nothing held, nowhere in
 * view to land), what plays instead: a fade, or a tile growing in.
 */
function measureFlight(cue: AnimationCue): number {
  const ev = cue.event
  const fallback = scaled(ENTER_STEP_MS)
  if (!cue.putDown || cue.half !== 'after') return cue.flightMs ?? fallback
  let to: { x: number; y: number } | null = null
  if (ev.type === 'spell-cast') to = stackSpotOf(ev.object)
  else if (ev.type === 'permanent-entered-battlefield') {
    const r = tileTargetOf(ev.object)?.getBoundingClientRect()
    if (r) to = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  const from = ev.type === 'spell-cast' || ev.type === 'permanent-entered-battlefield' ? heldCentre(ev.object) : null
  if (!from || !to) return fallback
  const diagonal = Math.hypot(window.innerWidth, window.innerHeight)
  return scaled(flightMs(Math.hypot(to.x - from.x, to.y - from.y), diagonal))
}

/**
 * The permanent a triggered ability came from lights up as the trigger goes
 * on the stack, so where a trigger came from is visible on the board and not
 * only in its stack label. Plays over the new board (its ability is on the
 * stack there); a source that has already left, a dies trigger's, has no
 * tile to light. Under reduced motion it glows without the swell.
 */
/**
 * Sources of a frame's triggers that won't be on its new board (a creature
 * whose own death triggered), snapshotted over the old board as the frame
 * starts (`captureGoneSources`), so their pulse can still play where they
 * stood (`runPulse`).
 */
const goneSources = new Map<ObjectId, HTMLElement>()

function captureGoneSources(cue: AnimationCue): void {
  const { view, prev } = cue
  if (prev === null || motionPrefs().reduced) return
  const last = prev.events.at(-1)?.seq ?? -1
  for (let i = view.events.length - 1; i >= 0; i -= 1) {
    const ev = view.events[i]
    if (ev.seq <= last) break
    if (ev.type !== 'ability-triggered' || goneSources.has(ev.source)) continue
    if (view.objects[ev.source]?.zone === 'battlefield') continue
    const tile = document.querySelector<HTMLElement>(`[data-obj-id="${CSS.escape(ev.source)}"] .mini-tile`)
    const rect = tile?.getBoundingClientRect()
    if (!tile || !rect || rect.width === 0) continue
    const box = document.createElement('div')
    box.className = 'ghost-flight'
    box.style.setProperty('--mini-w', `${tile.offsetWidth}px`)
    box.style.left = `${rect.left}px`
    box.style.top = `${rect.top}px`
    box.style.width = `${rect.width}px`
    box.style.height = `${rect.height}px`
    box.style.visibility = 'hidden'
    box.appendChild(tile.cloneNode(true))
    document.body.appendChild(box)
    goneSources.set(ev.source, box)
    window.setTimeout(() => {
      if (goneSources.get(ev.source) === box) goneSources.delete(ev.source)
      box.remove()
    }, 15_000)
  }
}

function runPulse(source: ObjectId, delay: number): void {
  const tile = document.querySelector<HTMLElement>(
    `[data-obj-id="${CSS.escape(source)}"] .mini-tile`,
  )
  if (!tile) {
    // Gone from the board (its own death triggered it): its snapshot comes
    // back where it stood, pulses, and fades.
    const box = goneSources.get(source)
    goneSources.delete(source)
    if (!box) return
    const duration = scaled(TRIGGER_STEP_MS)
    box.style.visibility = 'visible'
    const ghost = box.firstElementChild as HTMLElement | null
    ghost?.animate(
      [
        { boxShadow: '0 0 0 0 rgba(255, 190, 70, 0)', filter: 'grayscale(0.6) brightness(0.8)' },
        {
          boxShadow: '0 0 0 3px rgba(255, 198, 86, 0.95), 0 0 20px 6px rgba(255, 160, 40, 0.7)',
          filter: 'grayscale(0) brightness(1.2)',
          offset: 0.35,
        },
        { boxShadow: '0 0 0 0 rgba(255, 190, 70, 0)', filter: 'grayscale(1) brightness(0.6)' },
      ],
      { duration, delay, easing: 'ease-out', fill: 'both' },
    )
    const fade = box.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.2 }, { opacity: 0.85, offset: 0.6 }, { opacity: 0 }], {
      duration,
      delay,
      fill: 'both',
    })
    fade.onfinish = () => box.remove()
    fade.oncancel = () => box.remove()
    return
  }
  const timing: KeyframeAnimationOptions = { duration: scaled(TRIGGER_STEP_MS), delay, easing: 'ease-out' }
  tile.animate(
    [
      { boxShadow: '0 0 0 0 rgba(255, 190, 70, 0)' },
      {
        boxShadow: '0 0 0 3px rgba(255, 198, 86, 0.95), 0 0 20px 6px rgba(255, 160, 40, 0.7)',
        offset: 0.35,
      },
      { boxShadow: '0 0 0 0 rgba(255, 190, 70, 0)' },
    ],
    timing,
  )
  if (!motionPrefs().reduced) {
    tile.animate([{ scale: '1' }, { scale: '1.08', offset: 0.35 }, { scale: '1' }], timing)
  }
}

/** A nonland permanent arriving on the battlefield lands with a thud
 * (`enter`), `at` ms from now: as its card is put down on its tile, or as its
 * tile grows in. A land arrives quietly (one played sounded as it was). */
function enterSound(obj: VisibleObject | undefined, at: number): void {
  if (obj !== undefined && !obj.types.includes('land')) playSound('enter', at)
}

/** The sound an event makes, if any (and if the viewer has sound on), on
 * the screen of `seat`; `before` is the board the frame started from, for
 * what only it still shows (what a permanent that has left was). */
function soundFor(ev: GameEvent, seat: PlayerId, before: PlayerView | null = null): void {
  switch (ev.type) {
    case 'spell-cast':
      playSound('cast')
      return
    case 'land-played':
      playSound('land')
      return
    case 'card-drawn':
      playSound('draw')
      return
    // A mulligan's shuffle sounds as it twists (`fire`).
    case 'library-shuffled':
      playSound('shuffle')
      return
    case 'cards-discarded':
      playSound('discard')
      return
    case 'cards-milled':
      playSound('mill')
      return
    case 'counter-added':
      playSound('counters')
      return
    case 'spell-countered':
    case 'spell-fizzled':
      playSound('countered')
      return
    case 'attackers-declared':
      playSound('attack')
      return
    case 'blocker-declared':
      playSound('block')
      return
    // Combat damage sounds with its strike (`fire`), where one is drawn.
    case 'permanent-left-battlefield':
      playSound(
        ev.toZone === 'exile'
          ? 'exile'
          : // A creature dying (rule 700.4: put into a graveyard from the
            // battlefield) has a voice of its own; anything else leaving
            // (a noncreature permanent, a creature returned to hand) breaks.
            ev.toZone === 'graveyard' && before?.objects[ev.object]?.types.includes('creature') === true
            ? 'creature-death'
            : 'death',
      )
      return
    case 'life-changed':
      playSound(ev.delta > 0 ? 'gain' : 'loss')
      return
    case 'turn-began':
      // Your own turn is announced; anyone else's only marked.
      playSound(ev.activePlayer === seat ? 'your-turn' : 'turn')
      return
    case 'dice-rolled':
      // As the dice hit the table, not as they leave the roller's hand.
      playSound(
        ev.results.length > 1 ? 'dice' : 'die',
        diceStrikeMs(scaled(DICE_STEP_MS), motionPrefs().reduced),
      )
      return
    case 'planeswalked':
      playSound('enter')
      return
    case 'permanent-tapped':
      playSound('tap')
      return
    case 'permanent-untapped':
      playSound('untap')
      return
    // An ability going on the stack: a trigger, or an activated ability other
    // than a mana ability (which doesn't use the stack, and has no `ability`).
    case 'ability-triggered':
      playSound('ability')
      return
    case 'ability-activated':
      if (ev.ability !== undefined) playSound('ability')
      return
    default:
      return
  }
}

/** A permanent's tile on the battlefield — its outer `data-obj-id` box (the
 * hand and the stack carry the id too, so this looks only on a board). */
function boardTileOf(object: ObjectId): HTMLElement | null {
  const id = CSS.escape(object)
  // A permanent the board folded into another's tile (two Soldiers from
  // Raise the Alarm) is drawn by that tile, which lists it in `data-obj-ids`.
  return (
    document.querySelector<HTMLElement>(`.board [data-obj-id="${id}"]`) ??
    document.querySelector<HTMLElement>(`.board [data-obj-ids~="${id}"] [data-obj-id]`)
  )
}

/**
 * Permanents leaving in one frame, gathered per tile as arrivals are
 * (`runEnters`). A tile that loses only some of what it stands for — Treasures
 * sacrificed for mana, Goblins out of a token stack — stays, and says "−N"
 * with a red glow rather than playing the whole tile's leave (the user,
 * 2026-10-10). A token split off an engine stack was never drawn: it's found
 * by the stack its leave names (`stack`). Anything else leaves as it always
 * has, through `leave`.
 */
function runLeaves(
  cues: readonly { readonly object: ObjectId; readonly stack?: ObjectId; readonly delay: number }[],
  leave: (index: number) => void,
  sound: (index: number) => void,
): void {
  const byTile = new Map<HTMLElement, number[]>()
  cues.forEach((cue, i) => {
    const wrap = boardTileOf(cue.object) ?? (cue.stack !== undefined ? boardTileOf(cue.stack) : null)
    if (!wrap) {
      leave(i)
      return
    }
    byTile.set(wrap, [...(byTile.get(wrap) ?? []), i])
  })
  for (const [wrap, members] of byTile) {
    const shown = Number(wrap.closest('[data-count]')?.getAttribute('data-count') ?? members.length)
    if (members.length >= shown) {
      for (const i of members) leave(i)
      continue
    }
    const first = members.reduce((a, b) => (cues[b].delay < cues[a].delay ? b : a))
    const delay = cues[first].delay
    const duration = scaled(DEATH_STEP_MS)
    const tile = wrap.querySelector<HTMLElement>('.mini-tile') ?? wrap
    glow(tile, 'loss', delay, duration)
    floatText(wrap, `−${members.length}`, 'loss', delay, duration * 1.5)
    window.setTimeout(() => sound(first), delay)
  }
}

/**
 * Arrivals in one frame, one animation per tile: identical permanents fold
 * into one tile, so several can arrive on it at once. A tile that's new grows
 * in once and says "×N"; one already on the board that some joined just
 * glows and says "+N" rather than arriving again.
 */
interface EnterCue {
  readonly object: ObjectId
  readonly isToken: boolean
  readonly delay: number
  /** How many tokens the event stands for (`permanent-entered-battlefield`'s
   * `count`). */
  readonly count: number
  readonly prev: PlayerView | null
}

function runEnters(cues: readonly EnterCue[]): void {
  const arriving = new Set(cues.map((c) => c.object))
  const byTile = new Map<HTMLElement, { first: (typeof cues)[number]; count: number }>()
  // Tokens the engine folded straight into a stack already out (a second
  // Raise the Alarm's Soldiers into the first two's `stackCount`): their
  // arrival names the stack, which was on the board before the frame, so
  // the stack's tile glows and says how many joined it rather than playing
  // as if it had just arrived.
  const joined = new Map<HTMLElement, { first: (typeof cues)[number]; count: number }>()
  for (const cue of cues) {
    const wrap = boardTileOf(cue.object)
    if (!wrap) continue
    const into = cue.prev?.objects[cue.object]?.zone === 'battlefield' ? joined : null
    const map = into ?? byTile
    const seen = map.get(wrap)
    const n = into ? cue.count : 1
    if (seen) seen.count += n
    else map.set(wrap, { first: cue, count: n })
  }
  for (const [wrap, { first, count }] of byTile) {
    const shown = wrap.dataset.objId as ObjectId | undefined
    const duration = scaled(ENTER_STEP_MS)
    if (shown === undefined || arriving.has(shown)) {
      runEnter(first.object, first.isToken, first.delay)
      if (count > 1) floatText(wrap, `×${count}`, 'info', first.delay, duration * 1.5)
    } else {
      const tile = wrap.querySelector<HTMLElement>('.mini-tile')
      if (tile) glow(tile, 'gain', first.delay, duration)
      floatText(wrap, `+${count}`, 'gain', first.delay, duration * 1.5)
    }
  }
  for (const [wrap, { first, count }] of joined) {
    if (byTile.has(wrap)) continue
    const duration = scaled(ENTER_STEP_MS)
    const tile = wrap.querySelector<HTMLElement>('.mini-tile')
    if (tile) glow(tile, 'gain', first.delay, duration)
    floatText(wrap, `+${count}`, 'gain', first.delay, duration * 1.5)
  }
}

type Tone = 'gain' | 'loss' | 'info'

/** The glow colour for each tone, as the `r, g, b` an `rgba()` takes. */
const TONE_RGB: Record<Tone, string> = {
  gain: '110, 220, 140',
  loss: '255, 90, 90',
  info: '130, 190, 255',
}

/**
 * A few words floating up off an element and fading: "−3" off a life total,
 * "+1/+1" off a creature, "Flying" off one that just gained it. Made outside
 * React, like the ghosts, and gone when it's done. Waits out `delay` hidden
 * (`fill: 'both'`), since after-half cues are all started at once. Under
 * reduced motion it fades where it is instead of rising. Starts from the
 * middle of the element, or `down` (a fraction of its height) from its top —
 * past 1, below it. Kept inside the game's width (less a docked side panel),
 * so a number off something at the screen's edge is read whole.
 */
function floatText(
  from: Element,
  text: string,
  tone: Tone,
  delay: number,
  duration: number,
  down = 0.5,
): void {
  const r = from.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return
  const el = document.createElement('div')
  el.className = `float-text ${tone}`
  el.textContent = text
  el.style.top = `${r.top + r.height * down}px`
  document.body.appendChild(el)
  const half = el.getBoundingClientRect().width / 2
  const rightEdge = (document.querySelector('.app')?.getBoundingClientRect().right ?? window.innerWidth) - 8
  el.style.left = `${Math.max(8 + half, Math.min(r.left + r.width / 2, rightEdge - half))}px`
  const rise = motionPrefs().reduced ? 0 : 1
  const animation = el.animate(
    [
      { opacity: 0, transform: `translate(-50%, -50%) translateY(${0.4 * rise}em) scale(0.85)` },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1.1)', offset: 0.18 },
      { opacity: 1, transform: `translate(-50%, -50%) translateY(${-1.2 * rise}em)`, offset: 0.7 },
      { opacity: 0, transform: `translate(-50%, -50%) translateY(${-2 * rise}em)` },
    ],
    { duration, delay, easing: 'ease-out', fill: 'both' },
  )
  animation.onfinish = () => el.remove()
  animation.oncancel = () => el.remove()
}

/** A ring of colour round a tile that comes and goes: counters, buffs. */
function glow(el: HTMLElement, tone: Tone, delay: number, duration: number): void {
  const rgb = TONE_RGB[tone]
  el.animate(
    [
      { boxShadow: `0 0 0 0 rgba(${rgb}, 0)` },
      { boxShadow: `0 0 0 3px rgba(${rgb}, 0.95), 0 0 18px 5px rgba(${rgb}, 0.6)`, offset: 0.3 },
      { boxShadow: `0 0 0 0 rgba(${rgb}, 0)` },
    ],
    { duration, delay, easing: 'ease-out' },
  )
}

/**
 * A permanent arriving: it grows into its place on the new board rather than
 * popping in. A token, which had no spell to show it coming, also shimmers in
 * cyan, so making tokens reads differently from a spell resolving. Reduced
 * motion fades it in.
 */
function runEnter(object: ObjectId, isToken: boolean, delay: number): void {
  const wrap = boardTileOf(object)
  if (!wrap) return
  const duration = scaled(ENTER_STEP_MS)
  const timing: KeyframeAnimationOptions = { duration, delay, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)', fill: 'backwards' }
  if (motionPrefs().reduced) wrap.animate([{ opacity: 0 }, { opacity: 1 }], timing)
  else {
    wrap.animate(
      [
        { opacity: 0, scale: '0.55', translate: '0 -0.8em' },
        { opacity: 1, scale: '1', translate: '0 0' },
      ],
      timing,
    )
  }
  const tile = wrap.querySelector<HTMLElement>('.mini-tile')
  if (isToken && tile) {
    tile.animate(
      [
        { filter: 'brightness(2) saturate(0.4)', boxShadow: '0 0 0 3px rgba(120, 230, 255, 0.95), 0 0 22px 8px rgba(90, 210, 255, 0.7)' },
        { filter: 'brightness(1) saturate(1)', boxShadow: '0 0 0 0 rgba(120, 230, 255, 0)' },
      ],
      { duration: duration * 1.4, delay, easing: 'ease-out', fill: 'backwards' },
    )
  }
}

/** "+1/+1", "+1/+1 ×2", "+1 charge": what a `counter-added` says, as short
 * as it can. A P/T counter's kind already carries its sign. */
function counterText(counter: string, amount: number): string {
  if (/^[+-]\d+\/[+-]\d+$/.test(counter)) return amount > 1 ? `${counter} ×${amount}` : counter
  return `+${amount} ${counter}`
}

/**
 * Counters landing on a permanent, or a buff that isn't counters (a pump
 * until end of turn, a granted keyword): the tile glows and the change floats
 * off it. Counters and buffs glow in different colours — green (or purple for
 * a −1/−1 counter) for counters, blue for a buff, red for a shrink — so a
 * permanent getting bigger for good reads differently from one pumped for
 * the turn.
 */
function runMark(ev: GameEvent, delay: number): void {
  if (ev.type !== 'counter-added' && ev.type !== 'pt-modified' && ev.type !== 'keyword-granted') {
    return
  }
  const wrap = boardTileOf(ev.object)
  const tile = wrap?.querySelector<HTMLElement>('.mini-tile')
  if (!wrap || !tile) return
  const duration = scaled(MARK_STEP_MS)
  let tone: Tone
  let text: string
  if (ev.type === 'counter-added') {
    const shrinking = ev.counter.startsWith('-')
    tone = shrinking ? 'loss' : 'gain'
    // Several tokens of a stack, each with these counters: said once, with
    // how many (`count`, which `mergeFoldedCounters` adds up for tokens
    // folded back into the stack).
    const tokens = ev.count ?? 1
    text = counterText(ev.counter, ev.amount) + (tokens > 1 ? ` on ${tokens}` : '')
    if (shrinking) glow(tile, 'loss', delay, duration)
    else glow(tile, 'gain', delay, duration)
  } else if (ev.type === 'pt-modified') {
    const sign = (n: number): string => (n >= 0 ? `+${n}` : `−${-n}`)
    tone = ev.power + ev.toughness < 0 ? 'loss' : 'info'
    text = `${sign(ev.power)}/${sign(ev.toughness)}`
    glow(tile, tone, delay, duration)
  } else {
    tone = 'info'
    text = ev.keyword.charAt(0).toUpperCase() + ev.keyword.slice(1)
    glow(tile, 'info', delay, duration)
  }
  floatText(wrap, text, tone, delay, duration * 1.5)
}

/**
 * A static buff: an anthem or a lord coming or going changes other
 * permanents' P/T through the layers, with no event naming them (Lord of
 * Lineage's "other Vampires get +2/+2"). On the new board, every permanent
 * whose P/T moved while nothing in the frame named it gets the buff's glow
 * and its "+2/+2", at the frame's last beat. Not across a turn's end, where
 * a turn's pumps simply wear off.
 */
function runStaticBuffs({ view, prev, events, lastBeat }: BoardMounted): void {
  if (view.turn.number !== prev.turn.number || view.turn.step === 'cleanup') return
  const named = new Set<string>()
  for (const event of events) {
    for (const [key, value] of Object.entries(event)) {
      if (key === 'seq' || key === 'type') continue
      if (typeof value === 'string') named.add(value)
      else if (Array.isArray(value)) for (const v of value) if (typeof v === 'string') named.add(v)
    }
  }
  const delay = lastBeat
  const duration = scaled(MARK_STEP_MS)
  const sign = (n: number): string => (n >= 0 ? `+${n}` : `−${-n}`)
  for (const [id, obj] of Object.entries(view.objects) as [ObjectId, (typeof view.objects)[ObjectId]][]) {
    if (obj.zone !== 'battlefield' || obj.power === null || obj.toughness === null || named.has(id)) continue
    const was = prev.objects[id]
    if (was?.zone !== 'battlefield' || was.power === null || was.toughness === null) continue
    const dp = obj.power - was.power
    const dt = obj.toughness - was.toughness
    if (dp === 0 && dt === 0) continue
    const wrap = boardTileOf(id)
    const tile = wrap?.querySelector<HTMLElement>('.mini-tile')
    if (!wrap || !tile) continue
    const tone: Tone = dp + dt < 0 ? 'loss' : 'info'
    glow(tile, tone, delay, duration)
    floatText(wrap, `${sign(dp)}/${sign(dt)}`, tone, delay, duration * 1.5)
  }
}

/** A double-faced card turning over: the new face swings in edge-on. */
function runFlip(object: ObjectId, delay: number): void {
  const tile = boardTileOf(object)?.querySelector<HTMLElement>('.mini-tile')
  if (!tile) return
  tile.animate(
    [
      { rotate: 'y 90deg', filter: 'brightness(1.8)' },
      { rotate: 'y 0deg', filter: 'brightness(1)' },
    ],
    { duration: scaled(FLIP_STEP_MS), delay, easing: 'ease-out', fill: 'backwards' },
  )
}

/**
 * Life gained or lost, or damage marked on a creature: a green or red flash
 * and the amount floating off it. A player's shows on their panel's life
 * total; a creature's on its tile, if it survived to be on the new board (one
 * that died has already faded). Colour and a number, so reduced motion keeps
 * all of it but the rise.
 */
function runHurt(ev: GameEvent, delay: number): void {
  const duration = scaled(HURT_STEP_MS)
  if (ev.type === 'life-changed') {
    const panel = document.querySelector<HTMLElement>(`[data-player-id="${CSS.escape(ev.player)}"]`)
    if (!panel) return
    const tone: Tone = ev.delta > 0 ? 'gain' : 'loss'
    const rgb = TONE_RGB[tone]
    panel.animate(
      [
        { boxShadow: `inset 0 0 0 0 rgba(${rgb}, 0)` },
        { boxShadow: `inset 0 0 0 2px rgba(${rgb}, 0.9), 0 0 22px 2px rgba(${rgb}, 0.55)`, offset: 0.2 },
        { boxShadow: `inset 0 0 0 0 rgba(${rgb}, 0)` },
      ],
      { duration, delay, easing: 'ease-out' },
    )
    const life = panel.querySelector<HTMLElement>('.pp-life') ?? panel
    life.animate([{ color: `rgb(${rgb})` }, { color: `rgb(${rgb})`, offset: 0.6 }, {}], {
      duration,
      delay,
      fill: 'backwards',
    })
    floatText(life, ev.delta > 0 ? `+${ev.delta}` : `−${-ev.delta}`, tone, delay, duration * 1.3)
    return
  }
  if (ev.type !== 'damage-dealt' || ev.target.kind !== 'object') return
  const wrap = boardTileOf(ev.target.object)
  if (!wrap) return
  const tile = wrap.querySelector<HTMLElement>('.mini-tile')
  // Combat damage already had its hit reaction over the old board; burn and
  // abilities had nothing, so they get the red flash here.
  if (tile && !ev.combat) glow(tile, 'loss', delay, duration)
  floatText(wrap, `−${ev.amount}`, 'loss', delay, duration * 1.3)
}

/**
 * A permanent returned to its owner's hand flies there — the draw flight run
 * in reverse — to the hand edge of its *owner's* cell, read off the old board
 * (`prev`), so a stolen creature goes home rather than to whoever had it.
 * Falls back to the board it was on, then to the ordinary fade where there's
 * nothing to fly or motion is reduced.
 */
function runBounce(object: ObjectId, prev: PlayerView | null): void {
  const el = elementFor({ kind: 'object', object })
  const owner = prev?.objects[object]?.owner
  const ownerCell = owner
    ? document
        .querySelector<HTMLElement>(`[data-player-id="${CSS.escape(owner)}"]`)
        ?.closest<HTMLElement>('.quadrant-cell')
    : null
  const cell = ownerCell ?? el?.closest<HTMLElement>('.quadrant-cell')
  if (!el || !cell || motionPrefs().reduced) {
    runDeath(object, 'hand')
    return
  }
  flyGhost(el, handPoint(cell), scaled(DEATH_DURATION_MS))
}

/**
 * Cards leaving libraries from the top, shown on each library pile — there's
 * no graveyard or exile drawn to send them to. Each peels off the top as a
 * cardback and turns over as it goes: a milled card darkening as it drops
 * away, an exiled one flaring white-blue and dissolving upward, so the two
 * read differently.
 *
 * Takes a whole run of mill and exile events at once (the ones sharing a
 * beat — see `libraryPeels`): a cascade or an "exile until" announces each
 * card as its own move, and those have to peel one after another off one
 * pile, with one count running down, rather than all at once on top of
 * each other.
 *
 * So the number reads: the cards go one after another (`MILL_STAGGER_MS`
 * apart, up to `MAX_PEELED` of them), the pile's count ticks down as each
 * one leaves — this is the old board, so it would otherwise sit on the old
 * number and then jump — and the total floats off the pile ("−3 exiled").
 * The cards still to go sit on the pile, the next to go on top, each with
 * the number the pile's cardback shows while it's the top card, so the
 * count on the pile itself is seen running down too.
 */
function runMill(events: readonly GameEvent[], view: PlayerView): void {
  for (const { player, parts } of libraryPeels(events)) peelFrom(player, parts, view)
}

/** What a card peeling off a library shows: the card it was publicly known
 * as when it left (`publicNameAt` — milled into a graveyard, exiled face up,
 * revealed by a cascade), or `null` for one nobody saw, which stays a
 * cardback (a card exiled face down). The shown board's own object when it's
 * still that card — with its owner's printing — or else one made from its
 * definition: a cascade's misses have gone back under the library by now.
 * `later` when that definition hasn't been fetched yet. */
type PeelFace = { readonly now: VisibleObject } | { readonly later: Promise<VisibleObject | null> } | null

function peelFace(card: { readonly object: ObjectId; readonly seq: number }, view: PlayerView): PeelFace {
  const name = publicNameAt(view.publicStints, card.object, card.seq)
  if (name === undefined) return null
  const shown = view.objects[card.object]
  if (shown !== undefined && (shown.faceName === name || shown.cardName === name)) return { now: shown }
  const def = peekCard(name)
  if (def) return { now: defToVisible(def) }
  return { later: loadCard(name).then((d) => (d ? defToVisible(d) : null)) }
}

/** The cards of one library's `parts` peeling off the top of `player`'s
 * pile, each part where the one before it left off — see {@link runMill}. */
/** How far through its lift a peeling card has cleared its pile: up, turned
 * and off the number it carried (`peelCards`' keyframes). */
const PEEL_CLEARS = 0.2

function peelFrom(player: PlayerId, parts: readonly PeelPart[], view: PlayerView): void {
  const pile = document.querySelector<HTMLElement>(`[data-library-of="${CSS.escape(player)}"]`)
  // What peels, and what the total floats off: the card the pile shows.
  const top = libraryCardOf(player)
  if (!pile || !top) return
  const duration = scaled(MILL_STEP_MS)
  const stagger = scaled(MILL_STAGGER_MS)
  const who = CSS.escape(player)

  // The counts on the old board, run in step: the library's down — "Library
  // (53)" over the pile, the number on its cardback when the top isn't
  // revealed, "library 53" in the player's panel — and the graveyard's (or
  // exile's) up, by an even share of the cards for each one shown leaving,
  // as it lifts clear of the pile. Each count is read once, before any of
  // it moves, and every later step counts on from there.
  const library = [
    pile.parentElement?.querySelector<HTMLElement>('.side-zone-label'),
    pile.querySelector<HTMLElement>('.card-back-count'),
    document.querySelector<HTMLElement>(`[data-library-count-of="${who}"]`),
  ].filter((el): el is HTMLElement => el != null)
  const graveyard = document.querySelector<HTMLElement>(`[data-graveyard-count-of="${who}"]`)
  const exile = document.querySelector<HTMLElement>(`[data-exile-count-of="${who}"]`)
  const startOf = new Map<HTMLElement, number>()
  for (const el of [...library, graveyard, exile]) {
    const start = Number(/\d+/.exec(el?.textContent ?? '')?.[0] ?? NaN)
    if (el && Number.isFinite(start)) startOf.set(el, start)
  }
  const tick = (el: HTMLElement | null, value: number, at: number): void => {
    if (!el || !startOf.has(el)) return
    window.setTimeout(() => {
      el.textContent = el.textContent?.replace(/\d+/, String(Math.max(0, value))) ?? null
    }, at)
  }

  // The number on the pile's cardback (none when its top card is revealed).
  const pileCount = pile.querySelector<HTMLElement>('.card-back-count')
  // The card the pile shows face up, when its top is revealed or known
  // (Courser of Kruphix, a card put back on top for all to see): it peels off
  // face up, as it's seen, rather than as a cardback turning over into the
  // card that was showing all along; and once it has gone the pile is a
  // cardback, not that card still on it (the user, 2026-11-28).
  const shownTop = pile.querySelector<HTMLElement>('[data-library-top]')?.dataset.libraryTop
  let shownTopLeaves: number | null = null
  let runEnds = 0
  const pileStart = pileCount === null ? undefined : startOf.get(pileCount)
  // Each card goes in under the one before it, so the card peeling is on top
  // of the ones still waiting their turn — all of them sit on the pile from
  // the start, and a later one on top would hide the peel under itself.
  let above: HTMLElement | null = null
  const place = (card: HTMLElement): void => {
    if (above === null) document.body.appendChild(card)
    else above.before(card)
    above = card
  }

  let left = 0
  const landed = { graveyard: 0, exile: 0 }
  for (const part of parts) {
    const shown = Math.min(part.count, MAX_PEELED)
    const begin = part.startStep * stagger
    const into = part.exile ? exile : graveyard
    const intoKey = part.exile ? 'exile' : 'graveyard'
    // Just under the pile, rising towards it: the turned-over cards fan out
    // level with the pile, and a total over them hid the cards it counts.
    floatText(
      top,
      `−${part.count} ${part.exile ? 'exiled' : 'milled'}`,
      'loss',
      begin,
      duration + (shown - 1) * stagger,
      1.18,
    )
    for (let i = 0; i < shown; i += 1) {
      const moved = Math.ceil((part.count * (i + 1)) / shown)
      // The library counts down as the card clears the pile (a fifth of its
      // lift: up and turned, its number gone), uncovering the next card,
      // which carries the new number — so the label, the panel and the pile
      // say the same throughout (a card's number staying while the label had
      // moved on, or the other way about, read as two counts); the graveyard
      // (or exile) counts up a little later, the card on its way there.
      const lifts = begin + i * stagger
      for (const el of library) tick(el, (startOf.get(el) ?? 0) - left - moved, lifts + duration * PEEL_CLEARS)
      if (into) tick(into, (startOf.get(into) ?? 0) + landed[intoKey] + moved, lifts + duration * 0.35)
    }
    // The pile's number as each card is its top card: the cards waiting
    // cover the pile's own cardback, so they carry its count down with them.
    const numbers =
      pileStart === undefined
        ? null
        : Array.from({ length: shown }, (_, i) =>
            Math.max(0, pileStart - left - Math.ceil((part.count * i) / shown)),
          )
    left += part.count
    landed[intoKey] += part.count
    const faces = part.cards.slice(0, shown).map((c) => peelFace(c, view))
    const faceUp = part.cards.slice(0, shown).map((c, i) => {
      const it = shownTop !== undefined && c.object === shownTop && faces[i] !== null
      if (it && shownTopLeaves === null) shownTopLeaves = begin + i * stagger + duration * PEEL_CLEARS
      return it
    })
    peelCards(top, shown, part.exile, begin, numbers, place, faces, faceUp)
    runEnds = Math.max(runEnds, begin + (shown - 1) * stagger + duration)
  }
  // The shown top card has left: a cardback over the pile for the rest of
  // the run (under the cards still to go), counting what's left, or nothing
  // at all once the library is empty — until the next board draws it.
  if (shownTopLeaves !== null && above !== null) {
    const r = top.getBoundingClientRect()
    const labelStart = library[0] === undefined ? undefined : startOf.get(library[0])
    const remaining = labelStart === undefined ? undefined : Math.max(0, labelStart - left)
    const cover = document.createElement('div')
    cover.className = 'peel-cover'
    const seat = getComputedStyle(top).getPropertyValue('--seat').trim()
    if (seat !== '') {
      cover.classList.add('seat-tinted')
      cover.style.setProperty('--seat', seat)
    }
    cover.style.left = `${r.left}px`
    cover.style.top = `${r.top}px`
    cover.style.width = `${r.width}px`
    cover.style.height = `${Math.min(r.height, r.width * 1.4)}px`
    if (remaining !== 0) {
      const back = cover.appendChild(document.createElement('div'))
      back.className = 'card-back'
      if (remaining !== undefined) {
        const count = back.appendChild(document.createElement('span'))
        count.className = 'card-back-count'
        count.textContent = String(remaining)
      }
    }
    ;(above as HTMLElement).before(cover)
    const hideTop = window.setTimeout(() => {
      if (remaining === 0) top.style.visibility = 'hidden'
    }, shownTopLeaves)
    const a = cover.animate([{ opacity: 0 }, { opacity: remaining === 0 ? 0 : 1 }], {
      duration: 1,
      delay: shownTopLeaves,
      fill: 'both',
    })
    window.setTimeout(() => {
      window.clearTimeout(hideTop)
      cover.remove()
      a.cancel()
    }, runEnds + scaled(150))
  }
}

/** `shown` cards peeling off `top` (a library pile's card),
 * `MILL_STAGGER_MS` apart from `begin`, each showing its entry in `numbers`
 * if there are any, each put on the page by `place` — see {@link runMill}.
 * A card with a face in `faces` turns over as it lifts off and is held,
 * fanned out beside the pile so a run of them can be read, before it drops
 * away (milled) or flares off (exiled); one without stays a cardback. */
function peelCards(
  top: HTMLElement,
  shown: number,
  exile: boolean,
  begin: number,
  numbers: readonly number[] | null,
  place: (card: HTMLElement) => void,
  faces: readonly PeelFace[] = [],
  faceUp: readonly boolean[] = [],
): void {
  const duration = scaled(MILL_STEP_MS)
  const stagger = scaled(MILL_STAGGER_MS)
  const reduced = motionPrefs().reduced
  const r = top.getBoundingClientRect()
  if (r.width === 0) return
  // Card-shaped, even off a pile with no card left to measure.
  const height = Math.min(r.height, r.width * 1.4)
  // The faces fan out towards the middle of the screen, each a little past
  // the one before, grown to be read: at least 170px wide, whatever the size
  // of the pile they came off (a short screen's is small).
  const grow = Math.min(2.2, Math.max(1.35, 170 / r.width))
  const step = r.width * grow * 0.62
  const toward = r.left + r.width / 2 > window.innerWidth / 2 ? -1 : 1
  for (let i = 0; i < shown; i += 1) {
    const card = document.createElement('div')
    card.className = 'peel-card'
    // The pile's seat colour, for the cardback's tint: the card is about to
    // leave the quadrant that sets it. None, none (plain leather).
    const seat = getComputedStyle(top).getPropertyValue('--seat').trim()
    if (seat !== '') {
      card.classList.add('seat-tinted')
      card.style.setProperty('--seat', seat)
    }
    card.style.left = `${r.left}px`
    card.style.top = `${r.top}px`
    card.style.width = `${r.width}px`
    card.style.height = `${height}px`
    const back = document.createElement('div')
    back.className = 'card-back'
    const number = numbers?.[i]
    if (number !== undefined) {
      const count = back.appendChild(document.createElement('span'))
      count.className = 'card-back-count'
      count.textContent = String(number)
    }
    const face = faces[i] ?? null
    // A card seen face up on the pile starts as it was seen: no back, and
    // no turn (`peelFrom`'s `shownTop`).
    const seen = faceUp[i] === true
    const delay = begin + i * stagger
    if (face === null) {
      card.appendChild(back)
      place(card)
      animateBack(card, exile, reduced, duration, delay)
      continue
    }
    // Two sides, turned together: the back on the pile, the face behind it.
    card.style.setProperty('--card-w', `${r.width}px`)
    const flip = card.appendChild(document.createElement('div'))
    flip.className = 'peel-flip'
    back.classList.add('peel-side')
    if (!reduced && !seen) flip.appendChild(back)
    const front = flip.appendChild(document.createElement('div'))
    front.className = reduced || seen ? 'peel-side peel-front peel-front-flat' : 'peel-side peel-front'
    // Until the card is drawn (a definition still loading), it's a cardback.
    front.appendChild(document.createElement('div')).className = 'card-back'
    place(card)
    const root = createRoot(front)
    const render = (obj: VisibleObject | null): void => {
      if (obj !== null && card.isConnected) root.render(<CardTile obj={obj} layout="art-first" />)
    }
    if ('now' in face) render(face.now)
    else void face.later.then(render, () => {})
    const dx = toward * step * (i + 1)
    const end = exile
      ? { transform: `translate(${dx}px, -95%) scale(${grow * 1.1})`, filter: 'grayscale(1) brightness(2.2) blur(3px)' }
      : { transform: `translate(${dx}px, 15%) scale(${grow * 0.85})`, filter: 'grayscale(1) brightness(0.4) blur(0px)' }
    const held = { transform: `translate(${dx}px, -60%) scale(${grow})`, filter: 'grayscale(0) brightness(1) blur(0px)' }
    const frames: Keyframe[] = reduced
      ? [
          { opacity: 1, filter: 'grayscale(0) brightness(1) blur(0px)' },
          { opacity: 1, filter: 'grayscale(0) brightness(1) blur(0px)', offset: 0.75 },
          { opacity: 0, filter: end.filter },
        ]
      : [
          { opacity: 1, transform: 'translate(0px, 0%) scale(1)', filter: 'grayscale(0) brightness(1) blur(0px)' },
          { opacity: 1, transform: `translate(${dx * 0.35}px, -60%) scale(${grow})`, offset: 0.25 },
          { opacity: 1, ...held, offset: 0.4 },
          { opacity: 1, ...held, offset: 0.78 },
          { opacity: 0, ...end },
        ]
    const timing: KeyframeAnimationOptions = { duration, delay, easing: 'ease-in-out', fill: 'both' }
    const a = card.animate(frames, timing)
    if (!reduced && !seen) {
      flip.animate(
        [
          { transform: 'rotateY(0deg)' },
          { transform: 'rotateY(180deg)', offset: 0.25 },
          { transform: 'rotateY(180deg)' },
        ],
        timing,
      )
    }
    const done = (): void => {
      card.remove()
      // Unmounted after this task: React won't unmount a root mid-commit.
      window.setTimeout(() => root.unmount(), 0)
    }
    a.onfinish = done
    a.oncancel = done
  }
}

/**
 * Cards exiled from a library going back under it (`cards-returned-to-library`:
 * a cascade's or discover's misses), as a mulligan's hand goes back
 * (`runReturnHand`): each held face up beside the pile, where the peel that
 * exiled it had shown it, then flying onto the pile and turning face down as
 * it settles, one after another within `MULLIGAN_RETURN_MS`, with a draw's
 * sound. The pile's count is already the board's. At most seven are shown.
 */
function runPutBack(ev: GameEvent, view: PlayerView, delay: number): void {
  if (ev.type !== 'cards-returned-to-library' || motionPrefs().reduced) return
  const top = libraryCardOf(ev.player)
  const r = top?.getBoundingClientRect()
  if (!top || !r || r.width === 0) return
  const cards = ev.objects.slice(0, 7)
  const total = scaled(MULLIGAN_RETURN_MS)
  const flight = total * 0.55
  const stagger = cards.length > 1 ? (total - flight) / (cards.length - 1) : 0
  const height = Math.min(r.height, r.width * 1.4)
  const grow = Math.min(2.2, Math.max(1.35, 170 / r.width))
  const step = r.width * grow * 0.62
  const toward = r.left + r.width / 2 > window.innerWidth / 2 ? -1 : 1
  const seat = getComputedStyle(top).getPropertyValue('--seat').trim()
  cards.forEach((object, i) => {
    // Its face as it was last seen (in exile), held where a peel holds one.
    const stint = view.publicStints[object]?.at(-1)
    const face = stint === undefined ? null : peelFace({ object, seq: stint.from }, view)
    const card = document.createElement('div')
    card.className = 'peel-card'
    if (seat !== '') {
      card.classList.add('seat-tinted')
      card.style.setProperty('--seat', seat)
    }
    card.style.left = `${r.left}px`
    card.style.top = `${r.top}px`
    card.style.width = `${r.width}px`
    card.style.height = `${height}px`
    card.style.setProperty('--card-w', `${r.width}px`)
    const flip = card.appendChild(document.createElement('div'))
    flip.className = 'peel-flip'
    const back = flip.appendChild(document.createElement('div'))
    back.className = 'card-back peel-side'
    const front = flip.appendChild(document.createElement('div'))
    front.className = 'peel-side peel-front'
    front.appendChild(document.createElement('div')).className = 'card-back'
    document.body.appendChild(card)
    const root = createRoot(front)
    const render = (obj: VisibleObject | null): void => {
      if (obj !== null && card.isConnected) root.render(<CardTile obj={obj} layout="art-first" />)
    }
    if (face !== null) {
      if ('now' in face) render(face.now)
      else void face.later.then(render, () => {})
    }
    const at = delay + i * stagger
    const dx = toward * step * (cards.length - i)
    const held = `translate(${dx}px, -60%) scale(${grow})`
    const timing: KeyframeAnimationOptions = { duration: flight, delay: at, easing: 'ease-in-out', fill: 'both' }
    const a = card.animate(
      [
        { opacity: 0, transform: held },
        { opacity: 1, transform: held, offset: 0.15 },
        { opacity: 1, transform: `translate(${dx * 0.35}px, -40%) scale(${grow * 0.8})`, offset: 0.6 },
        { opacity: 1, transform: 'translate(0px, 0%) scale(1)' },
      ],
      timing,
    )
    // Face up while held (a face-down one stays a back), face down on the pile.
    flip.animate(
      face === null
        ? [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(0deg)' }]
        : [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: 0.45 }, { transform: 'rotateY(0deg)' }],
      timing,
    )
    playSound('draw', at + flight * 0.8)
    const done = (): void => {
      card.remove()
      window.setTimeout(() => root.unmount(), 0)
    }
    a.onfinish = done
    a.oncancel = done
  })
}

/**
 * The viewer's mulligan sending the hand on screen (in the mulligan popup)
 * back onto the library: a draw in reverse (`flyOutOfHand`), card after card
 * from the right, within `MULLIGAN_RETURN_MS`, each with a draw's sound. The
 * ms it takes, for the shuffle to follow; 0 when there's nothing to fly (no
 * hand on screen, no pile, reduced motion).
 */
function runReturnHand(seat: PlayerId): number {
  if (motionPrefs().reduced) return 0
  const pile = libraryCardOf(seat)
  const cards = [...document.querySelectorAll<HTMLElement>('.hand-cards .hand-card[data-obj-id]')].reverse()
  if (pile === null || cards.length === 0) return 0
  const total = scaled(MULLIGAN_RETURN_MS)
  const flight = total * 0.55
  const stagger = cards.length > 1 ? (total - flight) / (cards.length - 1) : 0
  const colour = seatColourOf(seat)
  cards.forEach((card, i) => {
    const object = card.dataset.objId as ObjectId
    flyOutOfHand(object, pile, colour, i * stagger, flight)
    playSound('draw', i * stagger)
  })
  return total
}

/** At most how many cards a shuffle twists out over its pile. */
const SHUFFLE_CARDS = 7
/** Of a shuffle's beat, how long a revealed top card takes to turn face down
 * first (`runShuffle`). */
const SHUFFLE_FLIP_MS = 360
/** How far apart the shuffle's bottom and top cards turn, and slide (in
 * card widths), at full swing. */
const SHUFFLE_TWIST_DEG = 64
const SHUFFLE_SPREAD = 0.5

/**
 * A library shuffled (`library-shuffled`, or a mulligan's, which announces
 * none): cardback copies stacked on the pile fan out in a twist one way, sweep
 * through each other to the other side and settle square again, the way a
 * deck spins in a tabletop shuffle. Each card starts a moment after the one
 * under it, so the deck twists rather than swinging as one. Fixed boxes on
 * `<body>` like the mill's peels, so a card swung past the library's zone
 * overhangs it rather than growing it. The pile's own card stays underneath
 * as the deck's bottom, and its number rides on the top copy. Nothing for a
 * pile out of view or of fewer than two cards; never under reduced motion,
 * whose shuffle is only heard (`animationSchedule`'s `sound` slot).
 */
function runShuffle(player: PlayerId): void {
  if (motionPrefs().reduced) return
  const top = libraryCardOf(player)
  if (top === null) return
  const r = top.getBoundingClientRect()
  if (r.width === 0) return
  const who = CSS.escape(player)
  const pileCount = top.querySelector<HTMLElement>('.card-back-count')
  const countText =
    document.querySelector<HTMLElement>(`[data-library-count-of="${who}"]`)?.textContent ?? pileCount?.textContent
  const count = Number(/\d+/.exec(countText ?? '')?.[0] ?? NaN)
  const n = Number.isFinite(count) ? Math.min(SHUFFLE_CARDS, count) : SHUFFLE_CARDS
  if (n < 2) return

  const height = Math.min(r.height, r.width * 1.4)
  const seat = getComputedStyle(top).getPropertyValue('--seat').trim()
  const total = scaled(SHUFFLE_STEP_MS)
  // A revealed top card turns face down before the pile is shuffled (the
  // user, 2026-10-10): it swings edge-on, the top card back swings in where
  // it was, and the shuffle takes the rest of the beat. The tile stays
  // edge-on until the shuffled board replaces it.
  const revealed = top.classList.contains('card-tile')
  const flip = revealed ? scaled(SHUFFLE_FLIP_MS) : 0
  if (revealed) {
    top.animate([{ rotate: 'y 0deg' }, { rotate: 'y 90deg' }], { duration: flip / 2, easing: 'ease-in', fill: 'forwards' })
  }
  const stagger = (total - flip) * 0.025
  const duration = total - flip - stagger * (n - 1)
  // How far the outermost cards reach past the pile's sides at full swing:
  // their swing, and the corners a turned card sticks out by.
  const swing = SHUFFLE_TWIST_DEG / 2
  const radians = (swing * Math.PI) / 180
  const reach = (r.width * SHUFFLE_SPREAD) / 2 + (r.width * Math.cos(radians) + height * Math.sin(radians) - r.width) / 2
  // A pile at the screen's edge swings in from it, rather than off the page.
  const margin = 8
  let shift = 0
  if (r.right + reach > window.innerWidth - margin) shift = window.innerWidth - margin - (r.right + reach)
  else if (r.left - reach < margin) shift = margin - (r.left - reach)
  for (let i = 0; i < n; i += 1) {
    const card = document.createElement('div')
    card.className = 'shuffle-card'
    if (seat !== '') {
      card.classList.add('seat-tinted')
      card.style.setProperty('--seat', seat)
    }
    card.style.left = `${r.left}px`
    card.style.top = `${r.top}px`
    card.style.width = `${r.width}px`
    card.style.height = `${height}px`
    const back = card.appendChild(document.createElement('div'))
    back.className = 'card-back'
    if (i === n - 1 && pileCount !== null) {
      const number = back.appendChild(document.createElement('span'))
      number.className = 'card-back-count'
      number.textContent = pileCount.textContent
    }
    document.body.appendChild(card)
    if (revealed) {
      // Hidden while the face turns away; the top one swings in edge-on
      // after it, and the rest are under it once it's there.
      const top = i === n - 1
      card.animate([{ opacity: 0 }, { opacity: 0 }], { duration: top ? flip / 2 : flip })
      if (top) {
        card.animate([{ rotate: 'y 90deg' }, { rotate: 'y 0deg' }], {
          duration: flip / 2,
          delay: flip / 2,
          easing: 'ease-out',
          fill: 'backwards',
        })
      }
    }
    // From the bottom card (-0.5) to the top (+0.5): the further from the
    // middle, the further it swings, so the two ends cross.
    const f = i / (n - 1) - 0.5
    const angle = f * SHUFFLE_TWIST_DEG
    const dx = f * r.width * SHUFFLE_SPREAD
    const rise = -i * 1.5
    const lift = rise - height * 0.04
    const a = card.animate(
      [
        { transform: `translate(0px, ${rise}px) rotate(0deg) scale(1)` },
        { transform: `translate(${shift + dx}px, ${lift}px) rotate(${angle}deg) scale(1.04)`, offset: 0.28 },
        { transform: `translate(${shift - dx}px, ${lift}px) rotate(${-angle}deg) scale(1.04)`, offset: 0.62 },
        { transform: `translate(${shift * 0.15 + dx * 0.15}px, ${rise}px) rotate(${angle * 0.15}deg) scale(1)`, offset: 0.86 },
        { transform: `translate(0px, ${rise}px) rotate(0deg) scale(1)` },
      ],
      { duration, delay: flip + i * stagger, easing: 'ease-in-out', fill: 'both' },
    )
    a.onfinish = () => card.remove()
    a.oncancel = () => card.remove()
  }
}

/** A cardback peeling off a pile, for a card nobody saw — see
 * {@link peelCards}. */
function animateBack(card: HTMLElement, exile: boolean, reduced: boolean, duration: number, delay: number): void {
  // Each animation's filters are one list of functions, so they
  // interpolate: two lists that differ animate discretely, and Chromium
  // painted a mill's last filter from the start — its cards waiting their
  // turn came out black, though their computed style said otherwise.
  const frames: Keyframe[] = reduced
    ? exile
      ? [
          { opacity: 1, filter: 'brightness(1) saturate(1)' },
          { opacity: 0, filter: 'brightness(1.8) saturate(0.3)' },
        ]
      : [
          { opacity: 1, filter: 'grayscale(0) brightness(1)' },
          { opacity: 0, filter: 'grayscale(1) brightness(0.5)' },
        ]
    : exile
      ? [
          {
            opacity: 1,
            transform: 'translateY(0) rotateY(0deg)',
            filter: 'brightness(1) saturate(1) blur(0px) drop-shadow(0 0 0px rgba(150, 220, 255, 0))',
          },
          {
            opacity: 1,
            transform: 'translateY(-25%) rotateY(70deg)',
            filter: 'brightness(2) saturate(1) blur(0px) drop-shadow(0 0 12px rgba(150, 220, 255, 0.95))',
            offset: 0.45,
          },
          {
            opacity: 0,
            transform: 'translateY(-55%) rotateY(90deg) scale(1.1)',
            filter: 'brightness(2.4) saturate(0) blur(4px) drop-shadow(0 0 12px rgba(150, 220, 255, 0))',
          },
        ]
      : [
          { opacity: 1, transform: 'translate(0, 0) rotateY(0deg)', filter: 'grayscale(0) brightness(1)' },
          { opacity: 1, transform: 'translate(0, -30%) rotateY(70deg)', offset: 0.4 },
          {
            opacity: 0,
            transform: 'translate(8%, 25%) rotateY(90deg) scale(0.85)',
            filter: 'grayscale(1) brightness(0.4)',
          },
        ]
  const a = card.animate(frames, { duration, delay, easing: 'ease-in-out', fill: 'both' })
  a.onfinish = () => card.remove()
  a.oncancel = () => card.remove()
}

/**
 * A discarded card leaving the hand, where it is. Your own card lifts out of
 * the fan and greys away; another player's hand isn't drawn, so their "hand"
 * link flashes red and says how many went.
 */
function runDiscard(ev: GameEvent, seat: PlayerId): void {
  if (ev.type !== 'cards-discarded') return
  const duration = scaled(DISCARD_STEP_MS)
  if (ev.player !== seat) {
    const link = document.querySelector<HTMLElement>(`[data-hand-of="${CSS.escape(ev.player)}"]`)
    if (!link) return
    glow(link, 'loss', 0, duration)
    floatText(link, `−${ev.objects.length} discarded`, 'loss', 0, duration * 1.6)
    return
  }
  for (const id of ev.objects) {
    const el = document.querySelector<HTMLElement>(`.hand-cards [data-obj-id="${CSS.escape(id)}"]`)
    if (!el) continue
    if (motionPrefs().reduced) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: 'forwards' })
      continue
    }
    const ghost = makeGhost(el)
    if (ghost === null) continue
    releaseWhenDone(
      ghost.box,
      ghost.box.animate(
        [
          { transform: 'translateY(0)', opacity: 1, filter: 'grayscale(0)' },
          { transform: 'translateY(-20%)', opacity: 1, filter: 'grayscale(0.8)', offset: 0.35 },
          { transform: 'translateY(-10%) scale(0.85)', opacity: 0, filter: 'grayscale(1) brightness(0.5)' },
        ],
        { duration, easing: 'ease-in', fill: 'forwards' },
      ),
    )
  }
}

/**
 * Moves across the board (a change of control, an Aura or Equipment going to
 * a new host, the monarch's crown) need both boards: where the thing was, on
 * the old one, and where it is, on the new. The frame's first half snapshots
 * the old spot the moment it starts (`captureMove`), as a hidden copy, keyed
 * by the event; the second half flies that copy onto the thing's new place
 * (`runMove`/`runCrown`). A snapshot nobody collects (the frame's second half
 * was dropped at its ceiling) removes itself.
 */
const captured = new Map<number, { box: HTMLElement; rect: DOMRect }>()

function captureMove(ev: GameEvent): void {
  let el: HTMLElement | null = null
  if (ev.type === 'control-changed') el = boardTileOf(ev.object)
  else if (ev.type === 'permanent-attached') el = boardTileOf(ev.source)
  else if (ev.type === 'monarch-changed') el = document.querySelector<HTMLElement>('.pp-monarch')
  else if (ev.type === 'initiative-taken') el = document.querySelector<HTMLElement>('.pp-initiative')
  else if (ev.type === 'ventured') el = openMapMarker(ev.player)
  if (!el || motionPrefs().reduced) return
  const rect = el.getBoundingClientRect()
  if (rect.width === 0) return
  const copy = el.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-obj-id')
  const box = document.createElement('div')
  box.className = 'ghost-flight'
  const tile = el.querySelector<HTMLElement>('.mini-tile')
  if (tile) box.style.setProperty('--mini-w', `${tile.offsetWidth}px`)
  box.style.left = `${rect.left}px`
  box.style.top = `${rect.top}px`
  box.style.width = `${rect.width}px`
  box.style.height = `${rect.height}px`
  box.style.visibility = 'hidden'
  box.appendChild(copy)
  document.body.appendChild(box)
  captured.set(ev.seq, { box, rect })
  window.setTimeout(() => {
    if (captured.get(ev.seq)?.box === box) captured.delete(ev.seq)
    box.remove()
  }, 15_000)
}

/** Flies a captured copy from its old place onto `target`'s, holding the real
 * `target` hidden until it lands, then `after`. */
function flyCaptured(
  seq: number,
  target: HTMLElement,
  delay: number,
  duration: number,
  after?: () => void,
): boolean {
  const snap = captured.get(seq)
  captured.delete(seq)
  if (!snap) return false
  const to = target.getBoundingClientRect()
  const { box, rect: from } = snap
  box.style.visibility = 'visible'
  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  const flight = box.animate(
    [
      { transform: 'translate(0, 0) scale(1)', offset: 0 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 24}px) scale(1.1)`, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(1)` },
    ],
    { duration, delay, easing: 'cubic-bezier(0.4, 0, 0.3, 1)', fill: 'both' },
  )
  target.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay + duration, fill: 'backwards' })
  flight.onfinish = () => {
    box.remove()
    after?.()
  }
  flight.oncancel = () => box.remove()
  return true
}

/**
 * A permanent that changed controller slides across to its new controller's
 * board; an Aura or Equipment that moved glides onto its new host, which then
 * glows. Without a snapshot (it wasn't on the old board: an Aura just cast,
 * a creature entering under someone else's control) it simply arrives.
 */
function runMove(ev: GameEvent, delay: number): void {
  const duration = scaled(MOVE_STEP_MS)
  if (ev.type === 'control-changed') {
    const tile = boardTileOf(ev.object)
    if (!tile) return
    if (!flyCaptured(ev.seq, tile, delay, duration)) runEnter(ev.object, false, delay)
    return
  }
  if (ev.type !== 'permanent-attached') return
  const attachment = boardTileOf(ev.source)
  const host = boardTileOf(ev.target)?.querySelector<HTMLElement>('.mini-tile')
  if (host) glow(host, 'info', delay + (attachment ? duration * 0.7 : 0), duration)
  if (attachment) flyCaptured(ev.seq, attachment, delay, duration)
}

/** The venture marker on `player`'s dungeon map, if their map is open. */
function openMapMarker(player: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `.dungeon-box[data-player="${CSS.escape(player)}"] .dungeon-room-marker`,
  )
}

/** A venture (rule 701.49): the player's dungeon chip, whose count just
 * ticked, pops; on their map, if it's open, the marker flies from the room it
 * was in to the new one (or the room glows, entering a dungeon). */
function runVenture(ev: GameEvent, delay: number): void {
  if (ev.type !== 'ventured') return
  const duration = scaled(CROWN_STEP_MS)
  const reduced = motionPrefs().reduced
  const chip = document.querySelector<HTMLElement>(`[data-player-id="${CSS.escape(ev.player)}"] .pp-dungeon`)
  chip?.animate(
    reduced
      ? [{ filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }]
      : [
          { scale: '1', filter: 'brightness(1)' },
          { scale: '1.3', filter: 'brightness(1.7)', offset: 0.4 },
          { scale: '1', filter: 'brightness(1)' },
        ],
    { duration, delay, easing: 'ease-out', fill: 'backwards' },
  )
  const marker = openMapMarker(ev.player)
  if (!marker) {
    captured.get(ev.seq)?.box.remove()
    captured.delete(ev.seq)
    return
  }
  if (flyCaptured(ev.seq, marker, delay, duration)) return
  marker.closest<HTMLElement>('.dungeon-room')?.animate(
    [{ filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }],
    { duration, delay, easing: 'ease-out', fill: 'backwards' },
  )
}

/** A designation passing to its new holder — the monarch's crown, the
 * initiative's key: it flies from the old holder's panel to the new one's,
 * or pops in if nobody had it. */
function runCrown(ev: GameEvent, delay: number): void {
  if (ev.type === 'ventured') {
    runVenture(ev, delay)
    return
  }
  if (ev.type !== 'monarch-changed' && ev.type !== 'initiative-taken') return
  const chip = ev.type === 'monarch-changed' ? '.pp-monarch' : '.pp-initiative'
  const crown = document.querySelector<HTMLElement>(
    `[data-player-id="${CSS.escape(ev.player)}"] ${chip}`,
  )
  if (!crown) return
  const duration = scaled(CROWN_STEP_MS)
  if (flyCaptured(ev.seq, crown, delay, duration)) return
  crown.animate(
    motionPrefs().reduced
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ scale: '0', opacity: 0 }, { scale: '1.6', opacity: 1, offset: 0.6 }, { scale: '1', opacity: 1 }],
    { duration, delay, easing: 'ease-out', fill: 'backwards' },
  )
}

/**
 * A permanent tilting to tapped, or back upright. Plays in a frame's second
 * half, over the board that already shows the tile in its new pose, so it
 * runs from the old pose to whatever the tile is wearing now. `fill:
 * 'backwards'` holds the old pose through `delay`, and the cue is started
 * before that board is painted (see `usePlayback`), so the new pose never
 * flashes up first.
 */
function runTap(object: ObjectId, tapped: boolean, delay: number): void {
  const tile = document.querySelector<HTMLElement>(
    `[data-obj-id="${CSS.escape(object)}"] .mini-tile`,
  )
  if (!tile) return
  const timing: KeyframeAnimationOptions = {
    duration: scaled(TAP_STEP_MS),
    delay,
    easing: 'cubic-bezier(0.3, 0, 0.3, 1)',
    fill: 'backwards',
  }
  tile.animate([{ transform: tapped ? 'none' : TAPPED_POSE }, {}], timing)
  if (!tapped) return
  // The dimming scrim darkens with the tilt rather than ahead of it. (An
  // untapped tile has no scrim left to fade out.)
  try {
    tile.animate([{ opacity: 0 }, {}], { ...timing, pseudoElement: '::before' })
  } catch {
    // A browser that can't animate a pseudo-element just shows the scrim.
  }
}

/**
 * Purely cosmetic overlays — a card zooming up when cast or played, an
 * attacker hitting whatever it deals combat damage to, a permanent fading as
 * it leaves the board, and Hearthstone-style turn/phase banners.
 *
 * Deliberately a sibling of `<Table>` in `GameScreen`, not something inside
 * it: `Table` remounts wholesale on every frame it's keyed on, which would
 * tear down every in-flight animation. Its cues come from the bus
 * `usePlayback` publishes to as it plays each frame, and each cue carries
 * the board it belongs to — so the card drawn here is the card as it looked
 * in that frame, not as it looks in whatever the server has pushed since.
 *
 * Every visual here is additive (a portalled overlay, or a `.animate()` call
 * on an existing node) — nothing here ever affects game state, and a missed
 * or double-played animation is harmless.
 */
export function AnimationLayer({
  bus,
  seat,
  seats,
}: {
  readonly bus: AnimationBus
  readonly seat: PlayerId
  readonly seats?: readonly SeatStatus[]
}) {
  const [reveals, setReveals] = useState<readonly Reveal[]>([])
  const [arrivals, setArrivals] = useState<readonly PlaneArrival[]>([])
  const [playedCards, setPlayedCards] = useState<readonly PlayedCard[]>([])
  const [drawnCards, setDrawnCards] = useState<readonly DrawnCard[]>([])
  const [activeBanner, setActiveBanner] = useState<Banner | null>(null)
  const bannerQueueRef = useRef<Banner[]>([])
  const bannerTimerRef = useRef<number | null>(null)

  // Read through refs, so the one subscription below survives every push
  // instead of being torn down and rebuilt (which would drop cues already
  // waiting on their own timers).
  const seatRef = useRef(seat)
  const seatsRef = useRef(seats)
  useEffect(() => {
    seatRef.current = seat
    seatsRef.current = seats
  }, [seat, seats])

  // The recorded sounds load ahead of the first frame, so its draws are
  // heard — or as soon as sound is turned up from off.
  const soundOn = useMotionPrefs().soundVolume > 0
  useEffect(() => {
    if (soundOn) preloadSounds()
  }, [soundOn])

  useEffect(
    () => () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current)
    },
    [],
  )

  // What changed on a new board with no event to say so.
  useEffect(() => bus.onBoard(runStaticBuffs), [bus])

  useEffect(() => {
    const advanceBannerQueue = () => {
      if (bannerTimerRef.current !== null) return
      const next = bannerQueueRef.current.shift()
      if (!next) return
      setActiveBanner(next)
      bannerTimerRef.current = window.setTimeout(
        () => {
          setActiveBanner(null)
          bannerTimerRef.current = null
          advanceBannerQueue()
        },
        scaled(next.kind === 'turn' ? TURN_BANNER_DURATION_MS : PHASE_BANNER_DURATION_MS),
      )
    }
    const enqueueBanner = (b: Banner) => {
      bannerQueueRef.current.push(b)
      // Banners are captions: they hold nothing up (see animationSchedule's
      // PACED), which means the game can outrun this queue. Keep only the
      // most recent few, so a backlog gets dropped rather than narrating a
      // turn that finished several turns ago.
      if (bannerQueueRef.current.length > MAX_QUEUED_BANNERS) {
        bannerQueueRef.current.splice(0, bannerQueueRef.current.length - MAX_QUEUED_BANNERS)
      }
      advanceBannerQueue()
    }

    const fire = (cue: AnimationCue): void => {
      const { event: ev, view } = cue
      soundFor(ev, seatRef.current, cue.prev)
      if (ev.type === 'spell-cast' || ev.type === 'land-played') {
        const obj = view.objects[ev.object]
        if (!obj) return
        const key = `card-${ev.seq}`
        const origin = handOrigin(ev.object) ?? flyOrigin(ev.player, seatRef.current)
        // Out of its own place in the viewer's hand, which it leaves empty.
        // Reduced motion fades the card in place instead, so the hand keeps it.
        const fromHand = motionPrefs().reduced ? null : liftFromHand(ev.object)
        const who = playerLabel(ev.player, seatsRef.current)
        const verb = ev.type === 'land-played' ? 'plays' : 'casts'
        // Where it came from, when that isn't the hand: flashback, a
        // commander, an impulse draw are worth saying.
        const from = FROM_ZONE[ev.from] ?? ''
        const caption = forYou(`${who} ${verb}${from ? ` ${from}` : ''}`)
        const seatClass = seatClassOf(seatingOf(view), ev.player)
        const holds = cue.putDown === true
        setPlayedCards((cur) => [
          ...cur,
          {
            key,
            obj,
            holds,
            originX: origin.x,
            originY: origin.y,
            caption,
            seatClass,
            ...(fromHand ? { fromHand } : {}),
          },
        ])
        const remove = (): void => setPlayedCards((cur) => cur.filter((c) => c.key !== key))
        if (holds) {
          // Until its flight takes the card, or a new frame says it won't
          // come; and a backstop past any frame's length.
          heldSpotlights.set(ev.object, remove)
          window.setTimeout(() => {
            if (heldSpotlights.get(ev.object) === remove) heldSpotlights.delete(ev.object)
            remove()
          }, scaled(CARD_HOLD_MS) + 12_000)
        } else window.setTimeout(remove, scaled(PLAYED_CARD_DURATION_MS))
      } else if (ev.type === 'damage-dealt' && ev.combat) {
        // Heard as often as it's seen: once for a stack's tokens hitting one
        // by one, which strike once on their shared tile (`runHit`).
        if (runHit(ev.source, ev.target)) playSound('hit')
      } else if (
        ev.type === 'spell-resolved' ||
        ev.type === 'ability-resolved' ||
        ev.type === 'spell-countered' ||
        ev.type === 'spell-fizzled'
      ) {
        runStackExit(ev, view, seatRef.current, cue.putDown === true)
      } else if (ev.type === 'permanent-left-battlefield') {
        if (ev.toZone === 'hand') runBounce(ev.object, cue.prev)
        else runDeath(ev.object, ev.toZone)
      } else if (ev.type === 'cards-discarded') {
        runDiscard(ev, seatRef.current)
      } else if (ev.type === 'library-shuffled') {
        runShuffle(ev.player)
      } else if (ev.type === 'mulligan-taken') {
        // The viewer's own hand goes back onto the library first, out of the
        // mulligan popup, and the library twists once it's there.
        const back = ev.player === seatRef.current ? runReturnHand(ev.player) : 0
        playSound('shuffle', back)
        if (back > 0) window.setTimeout(() => runShuffle(ev.player), back)
        else runShuffle(ev.player)
      } else if (ev.type === 'dice-rolled') {
        throwDice({
          seq: ev.seq,
          sides: ev.sides,
          results: ev.results,
          ...(ev.planar !== undefined ? { planar: ev.planar } : {}),
          who: playerLabel(ev.player, seatsRef.current),
          seatClass: seatClassOf(seatingOf(view), ev.player),
          from: flyOrigin(ev.player, seatRef.current),
          durationMs: scaled(DICE_STEP_MS),
          reduced: motionPrefs().reduced,
        })
      } else if (ev.type === 'planeswalked') {
        const planes = (view.planechase?.faceUp ?? []).filter((p) => ev.to.includes(p.object))
        if (planes.length === 0) return
        const key = `planes-${ev.seq}`
        const caption = `${playerLabel(ev.player, seatsRef.current)} planeswalks`
        setArrivals((cur) => [...cur, { key, caption, planes }])
        window.setTimeout(() => setArrivals((cur) => cur.filter((a) => a.key !== key)), scaled(PLANE_STEP_MS))
      } else if (ev.type === 'cards-revealed') {
        const cards = ev.objects
          .map((id) => view.objects[id])
          .filter((o): o is VisibleObject => o !== undefined)
        if (cards.length === 0) return
        const key = `reveal-${ev.seq}`
        const who = playerLabel(ev.player, seatsRef.current)
        const ms = revealHoldMs(cards.length)
        setReveals((cur) => [
          ...cur,
          { key, caption: `${who} reveals from their ${ev.from}`, cards, ms },
        ])
        window.setTimeout(() => {
          setReveals((cur) => cur.filter((r) => r.key !== key))
        }, scaled(ms))
      } else if (isModalChoice(ev)) {
        // The modes someone chose, for the rest of the table (the user,
        // 2026-11-24): the one who chose them just clicked them.
        if (ev.player === undefined || ev.player === seatRef.current) return
        const source = view.objects[ev.source] ?? cue.prev?.objects[ev.source]
        const texts = ev.texts
        const lines =
          texts !== undefined && texts.length === ev.modes.length
            ? texts.map((t) => t.replace(/^•\s*/, ''))
            : ev.modes.map((m) => `Mode ${m + 1}`)
        const key = `modes-${ev.seq}`
        const who = playerLabel(ev.player, seatsRef.current)
        const ms = modesHoldMs(ev.modes.length)
        setReveals((cur) => [
          ...cur,
          {
            key,
            caption: `${who} chose${source !== undefined ? ` for ${source.name ?? source.cardName}` : ''}`,
            cards: source !== undefined ? [source] : [],
            lines,
            ms,
          },
        ])
        window.setTimeout(() => {
          setReveals((cur) => cur.filter((r) => r.key !== key))
        }, scaled(ms))
      } else if (ev.type === 'card-drawn') {
        const flight = drawFlight(ev.player)
        if (!flight) return
        const key = `draw-${ev.seq}`
        setDrawnCards((cur) => [...cur, { key, ...flight }])
        window.setTimeout(() => {
          setDrawnCards((cur) => cur.filter((c) => c.key !== key))
        }, scaled(DRAWN_CARD_DURATION_MS))
      } else if (ev.type === 'turn-began') {
        enqueueBanner({
          key: `turn-${ev.seq}`,
          kind: 'turn',
          text: `${possessive(playerLabel(ev.activePlayer, seatsRef.current))} Turn${ev.extra ? ' (extra)' : ''}`,
          seatClass: seatClassOf(seatingOf(view), ev.activePlayer),
        })
      } else if (ev.type === 'step-began') {
        const text = PHASE_LABEL[ev.phase]
        if (!text) return
        enqueueBanner({ key: `phase-${ev.seq}`, kind: 'phase', text, seatClass: null })
      }
    }

    return bus.subscribe((cues) => {
      // A new frame: any card still held up from the last one won't land.
      const opening = cues.find((c) => c.half === 'before')
      if (opening) {
        dropAllLifted()
        // Over the old board, before anything leaves it.
        captureGoneSources(opening)
      }
      // Arrivals are gathered and played per tile after the loop (`runEnters`).
      const enters: EnterCue[] = []
      // So are permanents leaving (`runLeaves`), so part of a stack going
      // reads as the stack going down rather than as the tile leaving.
      const leaves: AnimationCue[] = []
      // So are cards leaving libraries: a run of them shares one beat (one
      // delay), and plays as one, each library's cards in one sequence
      // (`runMill`).
      const mills = new Map<number, { events: GameEvent[]; view: PlayerView }>()
      // Spells flying into the stack pile, with when each lands, for what was
      // put on the stack above them (`holdEntriesAbove`).
      const stackLandings = new Map<ObjectId, number>()
      // Abilities flying in from their sources, which hold their own entries.
      const abilitiesFlying = new Set<ObjectId>()
      // Cards drawn into the viewer's own hand, a run per beat (`handDraw`):
      // dealt one after another into their places (`flyIntoHand`).
      const handDraws = new Map<number, { player: PlayerId; objects: ObjectId[] }>()
      for (const cue of cues) {
        if (cue.half === 'after') {
          // Started now, in the task that mounted the new board, with the
          // wait handed to the animation itself: a timer would let that board
          // paint once in its final pose before the animation took it back.
          if (cue.event.type === 'permanent-tapped') runTap(cue.event.object, true, cue.delay)
          else if (cue.event.type === 'permanent-untapped') {
            runTap(cue.event.object, false, cue.delay)
          } else if (cue.event.type === 'ability-triggered' || cue.event.type === 'ability-activated') {
            const { source } = cue.event
            const object = cue.event.type === 'ability-triggered' ? cue.event.object : cue.event.ability
            runPulse(source, cue.delay)
            if (object !== undefined) {
              // Its arrows wait for it to land (`usePlayback` marked it
              // arriving); one that doesn't fly is there already.
              const duration = scaled(TRIGGER_STEP_MS)
              const flight = flyAbilityIn(object, source, cue.delay, duration)
              if (flight) {
                abilitiesFlying.add(object)
                bus.addLanding(flight)
                afterLanding(flight, () => bus.aims.landed(object))
              } else bus.aims.landed(object)
            }
          }
          else if (cue.event.type === 'permanent-entered-battlefield' && cue.putDown) {
            const object = cue.event.object
            const duration = cue.flightMs ?? measureFlight(cue)
            const flight = putDownOnTile(object, cue.view.objects[object]?.isToken ?? false, cue.delay, duration)
            if (flight) bus.addLanding(flight)
            // The thud as the card lands on its tile, not as it sets off.
            enterSound(cue.view.objects[object], cue.delay + duration)
          } else if (cue.event.type === 'spell-cast' && cue.putDown) {
            const object = cue.event.object
            const duration = cue.flightMs ?? measureFlight(cue)
            stackLandings.set(object, cue.delay + duration)
            const flight = slotIntoStack(object, cue.delay, duration, () => bus.aims.landed(object))
            if (flight) bus.addLanding(flight)
            // Its sound was the cast's.
            continue
          } else if (cue.event.type === 'permanent-entered-battlefield') {
            const object = cue.event.object
            // One sound per tile, as one animation: a folded member is silent.
            const tile = boardTileOf(object)
            const folded = tile !== null && enters.some((e) => boardTileOf(e.object) === tile)
            enters.push({
              object,
              isToken: cue.view.objects[object]?.isToken ?? false,
              delay: cue.delay,
              count: cue.event.count ?? 1,
              prev: cue.prev,
            })
            if (folded) continue
            enterSound(cue.view.objects[object], cue.delay)
          } else if (
            cue.event.type === 'counter-added' ||
            cue.event.type === 'pt-modified' ||
            cue.event.type === 'keyword-granted'
          ) {
            runMark(cue.event, cue.delay)
          } else if (cue.event.type === 'card-drawn') {
            const run = handDraws.get(cue.delay) ?? { player: cue.event.player, objects: [] }
            run.objects.push(cue.event.object)
            handDraws.set(cue.delay, run)
            // Heard card by card as the run is dealt, below.
            continue
          } else if (cue.event.type === 'permanent-transformed') runFlip(cue.event.object, cue.delay)
          else if (cue.event.type === 'control-changed' || cue.event.type === 'permanent-attached') {
            runMove(cue.event, cue.delay)
          } else if (
            cue.event.type === 'monarch-changed' ||
            cue.event.type === 'initiative-taken' ||
            cue.event.type === 'ventured'
          ) {
            runCrown(cue.event, cue.delay)
          } else if (cue.event.type === 'life-changed' || cue.event.type === 'damage-dealt') {
            runHurt(cue.event, cue.delay)
          } else if (cue.event.type === 'cards-returned-to-library') {
            runPutBack(cue.event, cue.view, cue.delay)
            // Its draws are heard card by card (`runPutBack`).
            continue
          }
          const ev = cue.event
          const before = cue.prev
          window.setTimeout(() => soundFor(ev, seatRef.current, before), cue.delay)
          continue
        }
        // A move's snapshot is of the board as the frame starts, so it's taken
        // now rather than at its slot.
        if (
          cue.event.type === 'control-changed' ||
          cue.event.type === 'permanent-attached' ||
          cue.event.type === 'monarch-changed' ||
          cue.event.type === 'initiative-taken' ||
          cue.event.type === 'ventured'
        ) {
          captureMove(cue.event)
          continue
        }
        if (cue.event.type === 'permanent-left-battlefield' && cue.event.toZone !== 'hand') {
          leaves.push(cue)
          continue
        }
        if (cardsOffLibraries(cue.event) > 0) {
          const run = mills.get(cue.delay) ?? { events: [], view: cue.view }
          run.events.push(cue.event)
          mills.set(cue.delay, run)
          continue
        }
        window.setTimeout(() => fire(cue), cue.delay)
      }
      runEnters(enters)
      runLeaves(
        leaves.map((cue) => {
          const ev = cue.event as Extract<GameEvent, { type: 'permanent-left-battlefield' }>
          return { object: ev.object, ...(ev.stack !== undefined ? { stack: ev.stack } : {}), delay: cue.delay }
        }),
        (i) => window.setTimeout(() => fire(leaves[i]), leaves[i].delay),
        (i) => soundFor(leaves[i].event, seatRef.current, leaves[i].prev),
      )
      for (const [delay, run] of handDraws) {
        const stagger = scaled(handDrawStaggerMs(run.objects.length))
        const pile = libraryCardOf(run.player)
        const seatColour = seatColourOf(run.player)
        run.objects.forEach((object, i) => {
          flyIntoHand(object, pile, seatColour, delay + i * stagger, scaled(HAND_DRAW_STEP_MS))
          playSound('draw', delay + i * stagger)
        })
      }
      holdEntriesAbove(stackLandings, abilitiesFlying)
      for (const [delay, run] of mills) {
        window.setTimeout(() => {
          runMill(run.events, run.view)
          for (const ev of run.events) soundFor(ev, seatRef.current)
        }, delay)
      }
    })
  }, [bus])

  // A card played from the viewer's hand starts its spotlight where it stood
  // there: placed as it mounts, before it paints (`placeLiftedSpotlight`).
  const placedSpotlights = useRef(new Set<string>())
  useLayoutEffect(() => {
    const placed = placedSpotlights.current
    const live = new Set(playedCards.map((c) => c.key))
    for (const key of placed) if (!live.has(key)) placed.delete(key)
    for (const c of playedCards) {
      if (c.fromHand === undefined || placed.has(c.key)) continue
      const el = document.querySelector<HTMLElement>(`.played-card-fly[data-played-key="${CSS.escape(c.key)}"]`)
      if (el === null) continue
      placeLiftedSpotlight(el, c.fromHand)
      placed.add(c.key)
    }
  }, [playedCards])

  // Only this layer knows where a held card is, so it measures the flights
  // `usePlayback` retimes the second half by.
  useEffect(() => bus.setFlightMeasure(measureFlight), [bus])

  if (
    playedCards.length === 0 &&
    drawnCards.length === 0 &&
    reveals.length === 0 &&
    arrivals.length === 0 &&
    !activeBanner
  ) {
    return null
  }

  // Draws in a layer of their own, under the dialogs (the mulligan popup):
  // an opponent's new hand flew over ours while we chose (the user,
  // 2026-10-11). Everything else stays on top of everything.
  const draws =
    drawnCards.length === 0
      ? null
      : createPortal(
          <div className="anim-layer anim-layer-draws">
            {drawnCards.map((c) => (
              <div
                key={c.key}
                className="drawn-card-fly seat-tinted"
                style={
                  {
                    '--seat': c.seat,
                    '--draw-from-x': `${c.fromX}px`,
                    '--draw-from-y': `${c.fromY}px`,
                    '--draw-to-x': `${c.toX}px`,
                    '--draw-to-y': `${c.toY}px`,
                    '--draw-w': `${c.width}px`,
                  } as CSSProperties
                }
              >
                <div className="card-back" />
              </div>
            ))}
          </div>,
          document.body,
        )
  if (playedCards.length === 0 && reveals.length === 0 && arrivals.length === 0 && !activeBanner) return draws

  return (
    <>
      {draws}
      {createPortal(
        <div className="anim-layer">
          {playedCards.map((c) => (
            <div
              key={c.key}
              className={`played-card-fly${c.holds ? ' holds' : ''}${c.fromHand ? ' from-hand' : ''}`}
              data-played-key={c.key}
              // Read by `liftSpotlight` to find the card its flight takes.
              data-played-obj={c.obj.id}
              style={
                { '--fly-x': `${c.originX}px`, '--fly-y': `${c.originY}px` } as CSSProperties
              }
            >
              <div className={`played-card-caption ${c.seatClass ?? ''}`}>{c.caption}</div>
              <CardTile obj={c.obj} layout="art-first" />
            </div>
          ))}
          {reveals.length > 0 ? <RevealTray reveals={reveals} /> : null}
          {arrivals.map((a) => (
            <div
              key={a.key}
              className={`plane-arrival${a.planes.length > 1 ? ' several' : ''}`}
              style={{ '--reveal-ms': `${PLANE_STEP_MS}ms` } as CSSProperties}
            >
              <div className="reveal-caption">{a.caption}</div>
              <div className="plane-arrival-cards">
                {a.planes.map((plane) => (
                  <PlaneCard key={plane.object} plane={plane} />
                ))}
              </div>
            </div>
          ))}
          {activeBanner ? (
            <div
              key={activeBanner.key}
              className={`tp-banner tp-${activeBanner.kind} ${activeBanner.seatClass ?? ''}`}
            >
              {activeBanner.text}
            </div>
          ) : null}
        </div>,
        document.body,
      )}
    </>
  )
}
