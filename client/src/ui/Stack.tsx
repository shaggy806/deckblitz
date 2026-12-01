import type { CSSProperties } from 'react'
import type { ObjectId, PlayerView, TargetRef, VisibleObject } from 'engine/client'
import { seatingOf } from 'engine/client'
import type { SeatStatus } from 'protocol'
import { decisionGhostOf } from '../game/decisionSource.ts'
import { describeTarget, playerLabel, seatClassOf } from '../format.ts'
import { nameInView } from '../net/useNetworkGame.ts'
import { CardTile } from './CardTile.tsx'
import { stackDepthVars } from './stackDepth.ts'
import { stackRuns } from '../game/stackCopies.ts'
import type { StackSeeThrough } from './stackSeeThrough.ts'

/** A permanent drawn on the stack as its card: none of its state on the
 * battlefield — tapped, damage, counters, combat, attachments — which is
 * about the board, not about what's resolving. */
function asCardFace(obj: VisibleObject): VisibleObject {
  return {
    ...obj,
    tapped: false,
    damageMarked: 0,
    counters: {},
    summoningSick: false,
    attacking: null,
    blocking: null,
    attachedTo: null,
    attachedToPlayer: null,
    goadedBy: [],
    suspected: false,
    saddled: false,
  }
}

/** How many entries the pile needs before it offers to be shown as a list. */
const LIST_FROM = 4

export interface StackProps {
  readonly view: PlayerView
  /** The current target slot's legal options (e.g. from a Counterspell's
   * "spell" target) -- an entry highlights and becomes clickable when its id
   * appears here, the same "is this object a legal target right now" check
   * `tileFor` runs for battlefield permanents. Omit/empty outside targeting. */
  readonly targetSlot?: readonly TargetRef[]
  /** Ids already picked for the in-progress targeting decision. */
  readonly pickedIds?: ReadonlySet<string>
  /** Only called for an id that's actually in `targetSlot` (CardTile itself
   * won't dispatch a click otherwise -- see its own `clickable` gate). */
  readonly onTargetClick?: (id: ObjectId) => void
  /** Spells with an ability of their own this seat may activate while they're
   * on the stack (Lightning Storm, rule 113.6): clickable outside targeting,
   * the click opening its ability menu through `onTargetClick`. */
  readonly activatable?: ReadonlySet<ObjectId>
  /** An ability's entry also picks its source once that has left the
   * battlefield — a choice of a source of damage (rule 609.7a), which may be
   * a dead creature whose trigger is waiting. */
  readonly pickSources?: boolean
  /** Spells the focused stack entry targets (`Table`'s `aim`) and what that
   * entry is called — a counterspell's spell gets the reticle too. */
  readonly aimed?: { readonly by: string; readonly objects: ReadonlySet<ObjectId> } | null
  /** The pointer (or keyboard focus) is on an entry, or has left: the board
   * then marks that entry's targets rather than the top's. */
  readonly onFocusEntry?: (id: ObjectId | null) => void
  /** For naming each entry's controller. */
  readonly seats?: readonly SeatStatus[]
  /** What was on the stack in the board shown before this one, so only an
   * entry that has just arrived plays the arrival animation. `Table` (and
   * this with it) remounts every frame, so without it every entry replayed
   * its arrival each time anything happened. `null` when there was no
   * earlier board: everything counts as new. */
  readonly previousStack?: readonly ObjectId[] | null
  /** The decision this board was waiting on has been answered — a later
   * frame is playing over it — so no "prompted by" card is drawn. */
  readonly answered?: boolean
  /** Faded to show the board under it, and the eye tab that pins that
   * (`stackSeeThrough.ts`); absent, neither. */
  readonly seeThrough?: StackSeeThrough
}

/**
 * A floating overlay of the actual stack, as card faces — top of stack
 * first (depth 0), since that's what a player facing a decision is
 * responding to. Every object renders as the same full `CardTile`, just
 * progressively smaller/dimmer/more rotated with depth, so going deeper
 * reads as distance rather than a jarring format change. Hovering (or
 * focusing) any entry cancels its depth styling via CSS alone — see
 * `.stack-entry:hover`/`:focus-within` in App.css — so a buried card can
 * still be read at full size/rotation/opacity without needing to resolve
 * everything in front of it first. The top-of-stack card's screen position
 * never moves as the stack grows or shrinks — depth 0 always sits at this
 * overlay's fixed anchor (top:0; right:0), with deeper cards positioned
 * outward from there — and casting/resolving animates via each entry's own
 * `top`/`right`/`transform`/`opacity` transition (see .stack-entry), not a
 * re-mount, since React keys these by object id and reuses the same DOM
 * node across a stack-size change. The caller only mounts this when there's
 * something to draw (`stackShowsSomething`) — Arena-style, it isn't a
 * permanent panel, it just appears when something's happening.
 */
export function Stack({
  view,
  targetSlot = [],
  pickedIds,
  onTargetClick,
  activatable,
  pickSources = false,
  aimed = null,
  onFocusEntry,
  seats,
  previousStack = null,
  answered = false,
  seeThrough,
}: StackProps) {
  const before = previousStack === null ? null : new Set(previousStack)
  // The card that caused the decision you're being asked, when it isn't
  // already on the stack. A sacrifice or discard effect raises its prompt
  // *after* the spell that ordered it has finished resolving and gone to a
  // graveyard, so without this a forced choice arrives with nothing on screen
  // explaining it. It rides at depth 0 -- where whatever you're responding to
  // always sits -- and isn't a real stack object, so it's never targetable.
  const ghost = decisionGhostOf(view, answered)
  // Copies of one ability in a row (Mesmeric Orb's trigger for each of sixty
  // permanents) are one entry, "×60": `stackRuns`. Each still resolves on its
  // own; the entry is its top copy.
  const runs = [...(ghost ? [[ghost]] : []), ...stackRuns(view, [...view.zones.stack].reverse())]
  const N = runs.length
  // Named as its tile reads (a copy exception's name, else the copied card's,
  // else the face that's up — Venom, not the Eddie Brock it transformed
  // from), and one gone from the game by `nameInView`, never its raw id.
  const nameOf = (id: ObjectId): string => {
    const o = view.objects[id]
    return o !== undefined ? (o.name ?? o.copyOf ?? o.faceName ?? o.cardName) : nameInView(view, id)
  }
  /** What an entry's card shows. An ability carries only its source's card
   * name, so drawn by itself it's the card as printed — a prototyped Combat
   * Thresher's draw trigger read {7} 3/3 beside the {2}{W} 1/1 that made it.
   * While the source is still on the battlefield it's drawn as that
   * permanent is now (cost, colors, size, types, text, art), keeping the
   * entry's own identity and targets and none of the permanent's board state. */
  const faceOf = (obj: VisibleObject): VisibleObject => {
    const source = obj.kind === 'ability' && obj.sourceObjectId ? view.objects[obj.sourceObjectId] : undefined
    if (source === undefined || source.zone !== 'battlefield') return obj
    return asCardFace({
      ...source,
      id: obj.id,
      kind: obj.kind,
      zone: obj.zone,
      controller: obj.controller,
      sourceObjectId: obj.sourceObjectId,
      abilityIndex: obj.abilityIndex,
      targets: obj.targets,
      xValue: obj.xValue,
      stackCount: obj.stackCount,
      isCopy: obj.isCopy,
    })
  }
  // A player target by their display name, not their seat id ("→ alice").
  const tgt = (ref: TargetRef): string =>
    ref.kind === 'player' ? playerLabel(ref.player, seats) : describeTarget(ref, nameOf)
  const isTargetable = (id: ObjectId): boolean =>
    targetSlot.some((o) => o.kind === 'object' && o.object === id)

  // A list once the pile is deep enough to bury a card (the tab shows from
  // four entries; past the seventh they sit exactly behind each other).
  const canList = seeThrough !== undefined && N >= LIST_FROM
  const listed = canList && seeThrough.listed
  return (
    <div className={`stack-overlay${seeThrough?.on === true ? ' see-through' : ''}${listed ? ' as-list' : ''}`}
      style={listed ? ({ '--stack-cols': Math.min(N, 4) } as CSSProperties) : undefined}
    >
      {canList ? (
        <button
          type="button"
          className={`stack-list-toggle${listed ? ' pinned' : ''}`}
          aria-pressed={listed}
          aria-label={listed ? 'Show the stack as a pile' : `Show the stack as a list (${N})`}
          title={listed ? 'Show the stack as a pile' : 'Show every item on the stack, in order'}
          onClick={seeThrough.toggleList}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 6h13M8 12h13M8 18h13" />
            <circle cx="3.5" cy="6" r="1" />
            <circle cx="3.5" cy="12" r="1" />
            <circle cx="3.5" cy="18" r="1" />
          </svg>
          <span className="stack-list-count">{N}</span>
        </button>
      ) : null}
      {seeThrough !== undefined ? (
        // Beside the top card, never faded itself: the way back.
        <button
          type="button"
          className={`stack-see-through${seeThrough.pinned ? ' pinned' : ''}`}
          aria-pressed={seeThrough.pinned}
          aria-label="See the board under the stack"
          title="See the board under the stack (or hold Alt)"
          onClick={seeThrough.toggle}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {seeThrough.pinned ? <path d="M3 3l18 18" /> : null}
          </svg>
        </button>
      ) : null}
      <div className="stack-pile">
        {runs.map((run, depth) => {
          const id = run[0]
          const obj = view.objects[id]
          if (!obj) return null
          // How many abilities the entry stands for: each copy in the run,
          // and each identical one an object already stands for itself.
          const copies = run.reduce((n, member) => n + (view.objects[member]?.stackCount ?? 1), 0)
          // The run's first copy a target slot can take (Stifle): the entry
          // lights up and a click picks that one.
          // A source of damage the entry's ability refers to after it left
          // the battlefield (rule 609.7a — a dead creature's dies trigger):
          // picked by clicking the ability, since the card isn't on the board.
          const departedSource =
            pickSources && obj.kind === 'ability' && obj.sourceObjectId && view.objects[obj.sourceObjectId]?.zone !== 'battlefield'
              ? obj.sourceObjectId
              : undefined
          const targetId =
            run.find((member) => isTargetable(member)) ??
            (departedSource !== undefined && isTargetable(departedSource) ? departedSource : id)
          const isTop = depth === 0
          // Only the card in front says whose it is and what it targets
          // (App.css, `.shows-lines`) — a "prompted by" card when there is
          // one. The entry under that card used to say it too, and its lines
          // sat against a card that hid its own: "prompted by" over "Alice ·
          // Soul Warden's ability" over a Ravenous Chupacabra asking for its
          // target read as Soul Warden asking (the check of 2026-11-16). It
          // says them when hovered, as any buried entry does.
          const showsLines = isTop || listed
          // Custom properties (`stackDepthVars`), not the `top`/`right`/
          // `transform`/`opacity`/`z-index` properties directly -- same trick
          // the hand fan uses (see App.tsx's HAND_FAN_STEP_DEG comment) so
          // .stack-entry:hover can cancel the depth styling (including
          // bringing a buried card to the front) with a plain CSS rule
          // instead of fighting an inline style, which always wins over a
          // stylesheet rule short of `!important` -- z-index included, or a
          // hovered deep card would pop to full size but stay painted under
          // shallower ones.
          const style = listed ? ({ '--st-z': N - depth } as CSSProperties) : (stackDepthVars(depth, N) as CSSProperties)
          const isGhost = id === ghost
          const label = isGhost
            ? 'prompted by'
            : obj.kind === 'ability'
              ? `${obj.sourceObjectId ? nameOf(obj.sourceObjectId) : obj.cardName}'s ability${
                  // Several identical triggers as one entry (a watcher seeing a
                  // token stack enter, a run of copies): each resolves on its own.
                  copies > 1 ? ` ×${copies}` : ''
                }`
              : obj.isCopy
                ? `copy of ${obj.cardName}`
                : null
          const targetable = !isGhost && isTargetable(targetId)
          const isNew = before === null || !before.has(id)
          return (
            <div
              className={`stack-entry${isTop ? ' is-top' : ''}${showsLines ? ' shows-lines' : ''}${
                isGhost ? ' is-prompt' : ''
              }${isNew ? ' is-new' : ''}`}
              key={id}
              style={style}
              // Read by AnimationLayer to find the entry as it leaves the
              // stack, by the id its resolving event names.
              data-stack-id={isGhost ? undefined : id}
              onMouseEnter={isGhost ? undefined : () => onFocusEntry?.(id)}
              onMouseLeave={isGhost ? undefined : () => onFocusEntry?.(null)}
              onFocus={isGhost ? undefined : () => onFocusEntry?.(id)}
              onBlur={isGhost ? undefined : () => onFocusEntry?.(null)}
            >
              <div
                className="stack-entry-label"
                // One line, cut short with the whole of it here: a label that
                // wrapped drew its card a line lower, so the top card's place
                // moved as the top changed (the jitter sweep, 2026-10-10).
                title={[isGhost ? null : playerLabel(obj.controller, seats), label].filter(Boolean).join(' · ')}
              >
                {/* Whose it is, in their seat colour: the card alone doesn't
                    say, and in a four-player game it's the first question. */}
                {!isGhost ? (
                  <span className={`stack-entry-who ${seatClassOf(seatingOf(view), obj.controller)}`}>
                    {playerLabel(obj.controller, seats)}
                  </span>
                ) : null}
                {!isGhost && label ? ' · ' : null}
                {label}
              </div>
              {/* The card in a box of its own size, which a card resolving
                  off the stack flies from (AnimationLayer). */}
              <div className="stack-card">
                <CardTile
                  // The decision's cause is a card, not an object on the
                  // board here: a creature that tapped to activate the
                  // ability asking you something is drawn untapped, as an
                  // ability's entry is.
                  obj={isGhost ? asCardFace(obj) : faceOf(obj)}
                  badge={obj.isCopy ? 'copy' : undefined}
                  highlight={targetable}
                  activatable={!isGhost && !targetable && (activatable?.has(id) ?? false)}
                  selected={
                    !isGhost &&
                    (run.some((member) => pickedIds?.has(member) ?? false) ||
                      (departedSource !== undefined && (pickedIds?.has(departedSource) ?? false)))
                  }
                  aimedBy={!isGhost && aimed !== null && run.some((member) => aimed.objects.has(member)) ? aimed.by : null}
                  onClick={!isGhost && onTargetClick ? () => onTargetClick(targetId) : undefined}
                />
              </div>
              {!isGhost && obj.targets && obj.targets.length > 0 ? (
                <div className="stack-targets" title={`→ ${obj.targets.map(tgt).join(', ')}`}>
                  {'→ '}
                  {obj.targets.map(tgt).join(', ')}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
