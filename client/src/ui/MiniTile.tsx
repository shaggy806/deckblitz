import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { VisibleObject } from 'engine/client'
import { CardTile } from './CardTile.tsx'
import { keywordLabel } from './abilityIcons.ts'
import { useHoverPopover } from './useHoverPopover.ts'
import { KeywordTips } from './KeywordTips.tsx'
import { OtherFace } from './OtherFace.tsx'
import { KeywordIcon } from './KeywordIcon.tsx'
import { cardTint } from './symbols.ts'
import { LoyaltyCounter } from './Symbols.tsx'
import { manaSymbolUrl } from './mana.ts'
import { TargetedMark } from './TargetedMark.tsx'
import { CardFlags, lightPartner } from './CardFlags.tsx'
import { boardNotes } from './boardNotes.ts'
import type { PrefMarks } from './boardNotes.ts'
import { hoverBadge } from './tileBadge.ts'
import type { TileBadge } from './tileBadge.ts'
import { CounterChips } from './CounterChips.tsx'
import type { ChosenAnswer, Goader } from './CardFlags.tsx'
import { faceDownArtClass, faceDownLabel } from './faceDown.ts'
import { roomLabel } from './rooms.ts'
import { shownName } from './shownName.ts'
import { BadgeText, MarkerIcon } from './MarkerIcon.tsx'
import { useCardArt } from './useCardArt.ts'
import { AttractionLights } from './AttractionLights.tsx'
import { ColorLine } from './ColorLine.tsx'
import { putVar } from './textFit.ts'
import { textEmWidth, useFontEpoch } from './textWidth.ts'
import { hasTapAbility } from './tapAbility.ts'

const TAP_ICON_URL = manaSymbolUrl('T')

export interface MiniTileProps {
  readonly obj: VisibleObject
  readonly highlight?: boolean
  readonly selected?: boolean
  readonly dimmed?: boolean
  readonly activatable?: boolean
  /** Its badge: short on the tile, in words on the hover card. */
  readonly badge?: TileBadge | null
  readonly extraGenericCost?: number
  readonly stackCount?: number | null
  /** How many of the attacking tokens this tile stands for are blocked
   * (declared, or picked in this seat's block bar): drawn beside the `×N`
   * pill as a shield and the count. 0 draws nothing. */
  readonly blockedCount?: number
  /** The seat-colour class of whoever this permanent is attacking, or null.
   * The tile is outlined in it, because on a crowded board the `⚔ <name>`
   * badge has room for a letter or two of the name — colour survives at that
   * size where text does not. */
  readonly attackSeat?: string | null
  /** What on the stack targets this permanent (`Table`'s `aim`), or null:
   * a red frame and a reticle over the art. */
  readonly aimedBy?: string | null
  /** Who has goaded it (`CardFlags`), each with their seat colour. */
  readonly goaders?: readonly Goader[]
  /** The player this Aura is attached to (a Curse), drawn as a flag. */
  readonly enchanting?: Goader | null
  /** This battle's protector (rule 310.9), or null. */
  readonly protectedBy?: Goader | null
  /** The player chosen for this permanent, or null. */
  readonly chosenPlayer?: Goader | null
  /** What each player chose as it entered (Archangel of Strife). */
  readonly chosenBy?: readonly ChosenAnswer[]
  /** Its owner when someone else controls it, or null (`CardFlags`). */
  readonly ownedBy?: Goader | null
  /** Its controller when it's attached to another player's permanent, or
   * null (`CardFlags`). */
  readonly controlledBy?: Goader | null
  /** The cards in exile this permanent holds (`VisibleObject.holding`),
   * each with what this seat can see of it — `null` for one exiled face
   * down (rule 406.3), drawn as a card back. Shown beside the hover card. */
  readonly held?: readonly HeldCard[]
  /** The owner's seat class (`seatClassOf`), for a face-down permanent's
   * card back in their colour (`faceDownArtClass`); `null` for the plain
   * back. */
  readonly ownerSeat?: string | null
  /** Its controller's speed (`PublicPlayerInfo.speed`), for whether a
   * "Max speed —" ability is one it has now (`hasTapAbility`). */
  readonly controllerSpeed?: number | null
  readonly onClick?: () => void
  /** A right-click on it (the viewer's own permanent: its quality-of-life
   * menu). The browser's own menu is kept for any other tile. */
  readonly onContextMenu?: () => void
  /** By touch, a long press on it does this besides opening its card: that
   * same menu, which a finger has no right button for. */
  readonly onHold?: () => void
  /** The viewer's standing preferences for it, marked on the tile: its
   * resolution priority, and whether the auto-payer leaves it alone. */
  readonly prefs?: PrefMarks | null
  /** What's hovered (a card in hand, an ability in a menu) would be paid
   * for by tapping it (`'tap'`), or it's one the viewer protects from the
   * auto-payer and would be tapped all the same (`'protected'`). */
  readonly payMark?: 'tap' | 'protected' | null
}

export interface HeldCard {
  readonly id: string
  readonly obj: VisibleObject | null
}

/**
 * A battlefield permanent reduced to a name banner, its image and a stat
 * badge — no cost, type line, or rules text, which is what made the board
 * cluttered at a glance. Hovering (or focusing, for keyboard/touch) reveals
 * the full `CardTile` in a popover anchored to the tile itself. Everywhere
 * else a
 * card needs to be read directly (hand, the stack, library) — that's still
 * `CardTile`, unchanged; this is battlefield-only (`tileFor` in `App.tsx`).
 * `CommanderTile` gives the command zone the same treatment in a text-only
 * shape.
 *
 * The popover is portalled to `document.body` and placed from JS — see
 * `useHoverPopover` for why it can't just be a CSS-revealed child.
 */
export function MiniTile({
  obj,
  highlight = false,
  selected = false,
  dimmed = false,
  activatable = false,
  badge = null,
  extraGenericCost = 0,
  stackCount = null,
  blockedCount = 0,
  attackSeat = null,
  aimedBy = null,
  goaders = [],
  enchanting = null,
  protectedBy = null,
  chosenPlayer = null,
  chosenBy = [],
  ownedBy = null,
  controlledBy = null,
  held = [],
  ownerSeat = null,
  controllerSpeed = null,
  onClick,
  onContextMenu,
  onHold,
  prefs = null,
  payMark = null,
}: MiniTileProps) {
  const face = obj.copyOf ?? obj.faceName ?? obj.cardName
  // A face-down permanent shows a card back, never art (rule 708.2a).
  const faceDown = faceDownLabel(obj)
  const art = useCardArt(obj.art, face, { backFace: obj.faceIsBack, skip: faceDown !== null })
  const isCreature = obj.power !== null && obj.toughness !== null
  /** The top-left corner has its row of pills: ×N, and how many are blocked. */
  const hasCornerPills = (stackCount !== null && stackCount > 1) || blockedCount > 0
  const clickable = Boolean(onClick) && (highlight || selected || activatable)
  const tint = cardTint(obj)
  const flagSources = { obj, goaders, enchanting, protectedBy, chosenPlayer, chosenBy, ownedBy, controlledBy }
  // Untapped, a permanent that taps for an ability says so in its corner;
  // tapped, the {T} across its art says the rest. Only an ability it has
  // now: not a station striation or level band it hasn't reached.
  const canTap = !obj.tapped && faceDown === null && hasTapAbility(obj, controllerSpeed)

  const { wrapRef, popoverRef, open, handlers } = useHoverPopover(
    held.length > 0 ? [obj, held] : obj,
    undefined,
    // By touch, a tap on a permanent a decision is picking from (an
    // attacker, a target) answers it and opens nothing: a long press reads.
    !(highlight || selected),
    onHold,
  )
  // A paired creature (soulbond) lights its partner while it's hovered:
  // which two are paired is otherwise only the "paired" flag on each.
  const pairedWith = obj.pairedWith
  useEffect(() => {
    const el = wrapRef.current
    if (el === null || pairedWith === undefined) return
    const on = (): void => lightPartner(pairedWith, true)
    const off = (): void => lightPartner(pairedWith, false)
    el.addEventListener('mouseenter', on)
    el.addEventListener('mouseleave', off)
    return () => {
      el.removeEventListener('mouseenter', on)
      el.removeEventListener('mouseleave', off)
      off()
    }
  }, [wrapRef, pairedWith])

  // The name on the strip, and its width in ems for the strip's CSS to fit
  // a long one by (`.mt-banner-text`): measured once a name, on a canvas, so
  // a board of a hundred tiles reads no layout for it.
  // A Room's name comes with a lock drawn for a locked door (`roomLabel`),
  // measured as the em space it takes, beside a space.
  const room = faceDown === null ? roomLabel(obj) : null
  const bannerName = shownName(obj)
  const bannerMeasured = room?.lock ? `${bannerName}  ` : bannerName
  const bannerRef = useRef<HTMLSpanElement>(null)
  const fonts = useFontEpoch()
  useLayoutEffect(() => {
    const el = bannerRef.current
    if (!el) return
    const em = textEmWidth(bannerMeasured, 'board-name', el)
    putVar(el, '--name-em', em === null ? null : String(em))
  }, [bannerMeasured, fonts])

  const classes = [
    'mini-tile',
    // A gold name banner, as a legendary card's frame is marked (rule 205.4d).
    obj.supertypes?.includes('legendary') ? 'legendary' : '',
    obj.tapped ? 'tapped' : '',
    highlight ? 'highlight' : '',
    selected ? 'selected' : '',
    activatable ? 'activatable' : '',
    dimmed ? 'dimmed' : '',
    attackSeat ? `attacking-at ${attackSeat}` : '',
    aimedBy !== null ? 'aimed' : '',
    clickable ? 'clickable' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={`mini-tile-wrap${payMark === null ? '' : payMark === 'tap' ? ' pay-preview-tap' : ' pay-preview-protected'}`}
      ref={wrapRef}
      // Read by AnimationLayer to find this tile's DOM node for an attack
      // lunge — not used for anything React-owned.
      data-obj-id={obj.id}
      {...handlers}
      onContextMenu={
        onContextMenu === undefined
          ? handlers.onContextMenu
          : (e) => {
              e.preventDefault()
              onContextMenu()
            }
      }
    >
      <button
        type="button"
        className={classes}
        onClick={clickable ? onClick : undefined}
        disabled={!clickable}
      >
        {/* The name, on a banner above the art rather than overlaid on it:
            a permanent is recognizable at a glance without hovering, and a
            label strip can't cover the part of the art you'd recognize it
            by. Everything else stays an overlay on the art itself, inside
            .mt-body — which is what carries the 4:3 aspect ratio (and is
            the positioning context for those overlays) now that the tile
            itself is banner + art, not art alone. */}
        <span className="mt-banner" title={room?.text ?? bannerName}>
          <span
            className="mt-banner-text"
            ref={bannerRef}
            style={{ '--name-em': textEmWidth(bannerMeasured, 'board-name', null) } as CSSProperties}
          >
            {room?.lock === 'before' ? (
              <>
                <MarkerIcon marker="locked" label="locked" />{' '}
              </>
            ) : null}
            {bannerName}
            {room?.lock === 'after' ? (
              <>
                {' '}
                <MarkerIcon marker="locked" label="a door locked" />
              </>
            ) : null}
          </span>
          <ColorLine colors={obj.colors} />
        </span>
        <span className="mt-body">
          <span className={faceDown !== null ? `mt-art ${faceDownArtClass(ownerSeat)}` : `mt-art tint-${tint}`}>
            {art.ready ? (
              <img
                src={art.src}
                alt=""
                loading="lazy"
                onError={art.onError}
              />
            ) : null}
          </span>

          {/* One icon per keyword, stacked in the art's corner — enough to
              recognize at a glance which keywords a permanent has; the words
              themselves are in the hover card's keyword line. Under the
              corner's pills when the tile has any (the same test as the
              row below): drawn in the same corner, the ×N pill hid a
              stack's first icon, which for Pegasus tokens is its only one. */}
          {obj.keywords.length > 0 || obj.toxic > 0 ? (
            <span className={`mt-kw${hasCornerPills ? ' below-stack' : ''}`}>
              {obj.keywords.map((k) => (
                <span key={k} role="img" aria-label={keywordLabel(k)}>
                  <KeywordIcon keyword={k} />
                </span>
              ))}
              {/* Toxic is a number, not a keyword (and a granted one shows
                  nowhere else): its total, in poison green. */}
              {obj.toxic > 0 ? (
                <span className="mt-toxic" role="img" aria-label={`Toxic ${obj.toxic}`} title={`Toxic ${obj.toxic}`}>
                  {obj.toxic}
                </span>
              ) : null}
            </span>
          ) : null}

          {/* The tile's foot, a row as the full card's is (`.ct-foot`): its chips,
              then its P/T or loyalty. In one row, the chips have the room the
              numbers leave and never stand over them; one that hasn't enough
              is cut short, and the hover card says it whole. */}
          <span className="mt-foot">
            {/* The viewer's own marks stand on top of the flags, in the one
                column: in a corner of their own it was the same corner, and a
                priority covered the "Z" of a summoning-sick creature. */}
            <CardFlags {...flagSources} compact>
              {prefs !== null && (prefs.level > 0 || prefs.protect) ? (
                <span
                  className="mt-prefs"
                  title={[
                    prefs.level > 0 ? `Resolution priority ${prefs.level}` : '',
                    prefs.protect ? 'Protected from auto-pay' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  {prefs.level > 0 ? `▲${prefs.level}` : ''}
                  {prefs.protect ? <MarkerIcon marker="locked" label="protected from auto-pay" /> : null}
                </span>
              ) : null}
            </CardFlags>
            {isCreature ? (
              <span className="ct-pt">
                {obj.power}/{obj.toughness}
                {obj.damageMarked > 0 ? <span className="ct-dmg"> −{obj.damageMarked}</span> : null}
              </span>
            ) : null}
            {obj.loyalty !== null ? <LoyaltyCounter value={obj.loyalty} /> : null}
          </span>
          {obj.lights !== undefined && faceDown === null ? <AttractionLights lights={obj.lights} /> : null}
          <CounterChips obj={obj} />

          {hasCornerPills ? (
            <span className="mt-stack-row">
              {stackCount !== null && stackCount > 1 ? (
                <span className="card-stack">×{stackCount}</span>
              ) : null}
              {blockedCount > 0 ? (
                <span
                  className="mt-blocked"
                  title={`${blockedCount} of ${stackCount ?? blockedCount} blocked`}
                >
                  <MarkerIcon marker="shield" />
                  {blockedCount}
                </span>
              ) : null}
            </span>
          ) : null}
          {badge !== null ? (
            <span className="mt-badge">
              <BadgeText text={badge.mark} />
            </span>
          ) : null}
          {obj.tapped && TAP_ICON_URL ? (
            <img className="tap-icon" src={TAP_ICON_URL} alt="" />
          ) : null}
          {/* What's hovered would tap it to pay: the tap symbol, as it tips
              into the tapped pose (`.pay-preview-tap`). */}
          {payMark !== null && !obj.tapped && TAP_ICON_URL ? (
            <img
              className="tap-icon pay-tap-icon"
              src={TAP_ICON_URL}
              alt={payMark === 'protected' ? 'Would be tapped to pay, though protected' : 'Would be tapped to pay'}
            />
          ) : null}
          {canTap && TAP_ICON_URL ? (
            <img
              className={`mt-tap-ability${badge !== null ? ' below-badge' : ''}`}
              src={TAP_ICON_URL}
              alt="Has a {T} ability"
              title="It has a {T} ability"
            />
          ) : null}
          {aimedBy !== null ? <TargetedMark by={aimedBy} /> : null}
        </span>
      </button>

      {open
        ? createPortal(
            <div className={`mini-tile-popover${held.length > 0 ? ' with-held' : ''}`} ref={popoverRef}>
              <CardTile
                obj={obj}
                extraGenericCost={extraGenericCost}
                badge={hoverBadge(stackCount, blockedCount, badge, obj.tapped)}
                goaders={goaders}
                enchanting={enchanting}
                ownedBy={ownedBy}
                controlledBy={controlledBy}
                ownerSeat={ownerSeat}
                notesAside
              />
              <OtherFace obj={obj} />
              {/* Summoning sickness, counters and the other chips, as tips
                  beside the card rather than along its bottom. */}
              <KeywordTips obj={obj} notes={boardNotes(flagSources, { aimedBy, prefs })} />
              {held.length > 0 ? (
                <div className={`popover-held held-${Math.min(held.length, 3)}`}>
                  <span className="popover-held-label">Exiled with it</span>
                  <div className="popover-held-cards">
                    {held.map((h) =>
                      h.obj !== null ? (
                        <CardTile key={h.id} obj={h.obj} />
                      ) : (
                        <div key={h.id} className="card-back" title="face-down card" />
                      ),
                    )}
                  </div>
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
