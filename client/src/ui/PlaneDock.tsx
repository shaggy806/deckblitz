import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { ObjectId, PlayerId, PlayerView } from 'engine/client'
import { counterSummary } from './counterSummary.ts'
import { PLANAR_GLYPH } from './planarDie.ts'
import { Symbols } from './Symbols.tsx'
import { useCardArt } from './useCardArt.ts'
import { useHoverPopover } from './useHoverPopover.ts'
import './plane-dock.css'

type Planechase = NonNullable<PlayerView['planechase']>
/** A face-up plane or phenomenon, as the view has it. */
export type FaceUpPlane = Planechase['faceUp'][number]

export interface PlaneDockProps {
  readonly planechase: Planechase
  /** A player, as this viewer names them. */
  readonly labelOf: (player: PlayerId) => string
  /** Rolls the planar die, where this seat may now; `null` otherwise. */
  readonly onRoll: (() => void) | null
  /** Why it may not, for the button's tooltip. */
  readonly whyNot: string
  /** The face-up planes with an ability this seat may activate now, and what a
   * click on one does: it opens the menu a permanent's would. */
  readonly usable: ReadonlySet<ObjectId>
  readonly onUse: (plane: ObjectId) => void
  /** The object whose menu is open, the plane or not. */
  readonly selected: ObjectId | null
}

/** "Plane — Dominaria", "Phenomenon". */
const typeLine = ({ types, subtypes }: Pick<FaceUpPlane, 'types' | 'subtypes'>): string =>
  types.includes('phenomenon') ? 'Phenomenon' : subtypes.length === 0 ? 'Plane' : `Plane — ${subtypes.join(' ')}`

/**
 * The plane the table is on (Planechase, rule 901): a strip at the bottom
 * left of the board, across from the priority buttons, in the band kept clear
 * for them and the hand. The face-up card's art and name, the planar deck's
 * size, and the planar die; hovering it (a tap, by touch) opens the card, laid
 * out sideways as it's printed. The same for everyone at the table, so nobody
 * has to look for whose it is.
 */
export function PlaneDock({ planechase, labelOf, onRoll, whyNot, usable, onUse, selected }: PlaneDockProps) {
  const several = planechase.faceUp.length > 1
  return (
    <div className="plane-dock" data-plane-dock="">
      {/* Two or more at once (Spatial Merging, Norn's Seedcore): a line each,
          in the same room. */}
      <div className={`plane-tiles${several ? ' several' : ''}`}>
        {planechase.faceUp.map((plane) => (
          <PlaneTile
            key={plane.object}
            plane={plane}
            several={several}
            planechase={planechase}
            labelOf={labelOf}
            onUse={usable.has(plane.object) ? () => onUse(plane.object) : null}
            selected={selected === plane.object}
          />
        ))}
      </div>
      <button
        type="button"
        className="planar-die-button"
        disabled={onRoll === null}
        onClick={onRoll ?? undefined}
        title={onRoll === null ? whyNot : `Roll the planar die for ${planechase.rollCost}. Each roll costs {1} more until the turn ends.`}
        aria-label={`Roll the planar die: ${planechase.rollCost}`}
      >
        <span className="planar-die-mark" aria-hidden="true">
          {PLANAR_GLYPH.planeswalker}
        </span>
        <span className="planar-die-label">Roll</span>
        <Symbols text={planechase.rollCost} />
      </button>
    </div>
  )
}

function PlaneTile({
  plane,
  several,
  planechase,
  labelOf,
  onUse,
  selected,
}: {
  readonly plane: FaceUpPlane
  readonly several: boolean
  readonly planechase: Planechase
  readonly labelOf: (player: PlayerId) => string
  /** Opens the menu of its abilities, where this seat may activate one. */
  readonly onUse: (() => void) | null
  readonly selected: boolean
}) {
  const { wrapRef, popoverRef, open, handlers } = useHoverPopover<HTMLDivElement>(plane.object)
  const art = useCardArt(null, plane.name)
  const counters = counterSummary(Object.entries(plane.counters).filter(([, n]) => n > 0), 0)
  return (
    <div
      className={`plane-tile${onUse === null ? '' : ' activatable'}${selected ? ' selected' : ''}`}
      ref={wrapRef}
      data-obj-id={plane.object}
      tabIndex={0}
      aria-label={`${plane.name}. ${plane.text}`}
      {...handlers}
      {...(onUse === null
        ? {}
        : {
            role: 'button',
            onClick: onUse,
            onKeyDown: (e: KeyboardEvent) => {
              // Space passes priority wherever the focus is.
              if (e.key === 'Enter') onUse()
            },
          })}
    >
      <span className="plane-tile-art">{art.ready ? <img src={art.src} alt="" onError={art.onError} /> : null}</span>
      <span className="plane-tile-words">
        {several ? null : (
          <span className="plane-tile-note">
            {plane.types.includes('phenomenon') ? 'Phenomenon' : 'Plane'}
            {counters !== '' ? <b>{counters}</b> : null}
          </span>
        )}
        <span className="plane-tile-name">
          {plane.name}
          {several && counters !== '' ? <b>{counters}</b> : null}
        </span>
      </span>
      {open
        ? createPortal(
            <div className="mini-tile-popover plane-popover" ref={popoverRef}>
              <PlaneCard plane={plane} />
              <div className="plane-facts">
                {counters !== '' ? <span>{counters}</span> : null}
                {/* What each player last chose for it (Two Streams Facility). */}
                {(plane.chosenBy ?? []).map(({ player, option }) => (
                  <span key={player}>
                    {labelOf(player)}: <b>{option}</b>
                  </span>
                ))}
                <span>
                  Planar controller: <b>{labelOf(planechase.controller)}</b>
                </span>
                <span>
                  Planar deck: <b className="mono">{planechase.deckSize}</b>
                </span>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

/**
 * The cards of the planar deck one player looks at before the table moves on
 * (Susan Foreman), over the board as any other look at cards is. A click on
 * one puts it on the bottom of the planar deck; the table goes to the other.
 */
export function PlanarLook({
  title,
  cards,
  onPick,
  onCollapse,
}: {
  readonly title: string
  readonly cards: NonNullable<Planechase['looked']>
  readonly onPick: (index: number) => void
  readonly onCollapse: () => void
}) {
  return (
    <div className="zone-viewer-overlay">
      <div className="zone-viewer-box asking planar-look" role="dialog" aria-label={title}>
        <div className="zone-viewer-head">
          <h2>{title}</h2>
          <span className="zone-viewer-head-actions">
            <button type="button" onClick={onCollapse}>
              View board
            </button>
          </span>
        </div>
        <div className="planar-look-cards">
          {cards.map((plane, i) => (
            <button key={plane.name} type="button" className="planar-look-card" title={`Put ${plane.name} on the bottom`} onClick={() => onPick(i)}>
              <PlaneCard plane={plane} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * A plane or phenomenon card, sideways as it's printed: the art across the
 * top, its name and type line over it, and its text below, the chaos ability
 * beside the chaos symbol that sets it off (rule 311.7).
 */
export function PlaneCard({ plane }: { readonly plane: Pick<FaceUpPlane, 'name' | 'text' | 'types' | 'subtypes'> }) {
  const art = useCardArt(null, plane.name)
  return (
    <article className="plane-card">
      <div className="plane-card-art">{art.ready ? <img src={art.src} alt="" onError={art.onError} /> : null}</div>
      <header className="plane-card-bar">
        <span className="plane-card-name">{plane.name}</span>
        <span className="plane-card-type">{typeLine(plane)}</span>
      </header>
      <div className="plane-card-text">
        {plane.text.split('\n').map((line, i) => {
          const chaos = /^Whenever chaos ensues,?\s*/i.test(line)
          return (
            <p key={i} className={chaos ? 'plane-chaos' : undefined}>
              {chaos ? (
                <span className="plane-chaos-mark" aria-hidden="true">
                  {PLANAR_GLYPH.chaos}
                </span>
              ) : null}
              <span>
                <Symbols text={line} />
              </span>
            </p>
          )
        })}
      </div>
    </article>
  )
}
