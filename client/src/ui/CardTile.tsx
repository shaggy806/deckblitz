import { useLayoutEffect, useMemo, useRef } from 'react'
import type { CSSProperties } from 'react'
import type { VisibleObject } from 'engine/client'
import { CostSymbols, LoyaltyCounter, Symbols } from './Symbols.tsx'
import { cardTint } from './symbols.ts'
import { manaSymbolUrl } from './mana.ts'
import { TargetedMark } from './TargetedMark.tsx'
import { BadgeText, MarkerIcon } from './MarkerIcon.tsx'
import { KEYWORD_REMINDER } from './keywordReminders.ts'
import { stripReminders } from './textKeywords.ts'
import { CardFlags } from './CardFlags.tsx'
import type { Goader } from './CardFlags.tsx'
import { faceDownArtClass, faceDownLabel } from './faceDown.ts'
import { shownName } from './shownName.ts'
import { ArtCredit } from './ArtCredit.tsx'
import { TaxBadge } from './TaxBadge.tsx'
import { counterSummary } from './counterSummary.ts'
import { useCardArt } from './useCardArt.ts'
import { AttractionLights } from './AttractionLights.tsx'
import { ColorLine } from './ColorLine.tsx'
import { PLANAR_DIE_CARD, PLANAR_GLYPH } from './planarDie.ts'
import { putVar, recallFit, rememberFit, shrinkToFit } from './textFit.ts'
import type { Fit } from './textFit.ts'
import { useFontEpoch } from './textWidth.ts'

const TAP_ICON_URL = manaSymbolUrl('T')

/** Rules text without the Room reminder every door repeats ("You may cast
 * either half…") and with `stripReminders`' — a Room's door blocks, or the
 * whole card in hand, say as much without it. */
function doorText(text: string): string {
  return stripReminders(
    text
      .split('\n')
      .filter((line) => !line.startsWith('(You may cast either half.'))
      .join('\n'),
  )
}

export interface CardTileProps {
  readonly obj: VisibleObject
  readonly highlight?: boolean
  readonly selected?: boolean
  readonly dimmed?: boolean
  /** Subtle marker: this permanent has an ability you could activate. */
  readonly activatable?: boolean
  readonly badge?: string | null
  /** Extra generic mana this specific card currently costs beyond its
   * printed cost (the commander tax, rule 903.4) — shown next to the cost
   * pips rather than folded into them, so the printed cost stays legible. */
  readonly extraGenericCost?: number
  /** The whole commander tax, when cost reductions paid some of it
   * (`TaxBadge`). */
  readonly taxReducedFrom?: number
  /** What on the stack targets this card (a spell a counterspell is aimed
   * at), or null: a red frame and a reticle over the art. */
  readonly aimedBy?: string | null
  /** Who has goaded it (`CardFlags`), each with their seat colour. */
  readonly goaders?: readonly Goader[]
  /** The player this Aura is attached to (a Curse), drawn as a flag. */
  readonly enchanting?: Goader | null
  /** Its owner when someone else controls it, or null (`CardFlags`). */
  readonly ownedBy?: Goader | null
  /** Its controller when it's attached to another player's permanent, or
   * null (`CardFlags`). */
  readonly controlledBy?: Goader | null
  /** 'title' (default): a name+cost bar above the art, like a real card's
   * frame -- used everywhere except the hand. 'art-first': cost pips
   * overlaid on the art itself, with the name below it instead -- the
   * mockup's own hand-card treatment (real mana-symbol SVGs via `Symbols`
   * in place of its placeholder colored circles). */
  readonly layout?: 'title' | 'art-first'
  /** Leave the flag chips (`CardFlags`) and the counters off the card: the
   * board's hover card lists them in its tips column instead (`MiniTile`). */
  readonly notesAside?: boolean
  readonly onClick?: () => void
  /** Take `onClick` even with nothing to do (not highlighted, selected or
   * activatable), where the tile is otherwise a disabled button: a hand card
   * on a touch device, whose first tap picks it to be read (`App.tsx`'s
   * `tapHandCard`). It is drawn as before, without the `clickable` class. */
  readonly takesTap?: boolean
  /** The owner's seat class (`seatClassOf`), for a face-down permanent's
   * card back in their colour (`faceDownArtClass`); `null` for the plain
   * back. */
  readonly ownerSeat?: string | null
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

function typeLine(obj: VisibleObject): string {
  // "Legendary Creature — Human Warrior": supertypes first (rule 205.4).
  const types = [...(obj.supertypes ?? []), ...obj.types].map(cap).join(' ')
  return obj.subtypes.length > 0
    ? `${types} — ${obj.subtypes.join(' ')}`
    : types
}

/** The card's keywords, normalized to individual lowercase words so a
 * multi-word keyword (e.g. "first strike") matches a comma-separated line
 * listing it alongside others. */
function keywordWordSet(obj: VisibleObject): Set<string> {
  const words = obj.keywords.flatMap((k) => k.replace(/-/g, ' ').toLowerCase().split(' '))
  // A printed "Toxic 2" line restates the bold line's "Toxic 2" too.
  return new Set(obj.toxic > 0 ? [...words, 'toxic', String(obj.toxic)] : words)
}

/** True when `text` (a full text block or a single line) only restates
 * words from `kw` (e.g. "First strike", "Deathtouch, lifelink"). */
function isJustKeywords(text: string, kw: Set<string>): boolean {
  if (text.length === 0) return false
  // ("Start your engines!" has a mark of its own.)
  const words = text.toLowerCase().split(/[\s,.!]+/).filter(Boolean)
  return words.length > 0 && words.every((w) => kw.has(w))
}

/** The rules text to actually display: drops a leading segment that only
 * restates the card's keyword abilities, since those already render as
 * their own bold `.ct-kw` line above — most cards print keywords as their
 * own leading sentence of Oracle text, so showing both is otherwise pure
 * duplication (Wurmcoil Engine: "Deathtouch, lifelink" bold, then the exact
 * same words again to start the body text). The leading segment can be
 * terminated either by a real line break or, for some hand-authored cards
 * in this pool, a ". " within one paragraph (e.g. "Deathtouch, lifelink.
 * When ~ dies, …") — both count. Only ever strips the one leading segment,
 * and only when there's more text after it — a keyword-only card (e.g. a
 * vanilla "Flying" creature) has nothing left to strip; it already
 * collapses to just the bold line via `showText` below. A *later* mention
 * of the same word (e.g. Wurmcoil's own text describing what abilities the
 * tokens it creates have) is left alone; only the leading restatement is
 * ever removed. */
function bodyText(obj: VisibleObject, text: string): string {
  if ((obj.keywords.length === 0 && obj.toxic === 0) || text.length === 0) return text
  const kw = keywordWordSet(obj)
  const lead = text.match(/^([^.\n]+)([.\n]\s*|$)/)
  if (lead && isJustKeywords(lead[1], kw)) {
    return text.slice(lead[0].length)
  }
  // A keyword line with something else in it — Akroma's "Flying, first
  // strike, vigilance, trample, haste, protection from black and from red" —
  // keeps only what the bold line doesn't already say.
  if (lead) {
    const items = lead[1].split(/,\s*/)
    const rest = items.filter((item) => !isJustKeywords(item, kw))
    if (rest.length > 0 && rest.length < items.length) {
      return cap(rest.join(', ')) + text.slice(lead[1].length)
    }
  }
  return text
}

/** The scale a hovered hand card's shrunk rules text reads at (10.5px ×
 * 0.8 × the 1.65 grow: 13.9px at 1080p), and how much taller than a card
 * the hovered card may grow to fit it at that scale (a fraction of its
 * height) before the scale gives way instead. */
const READ_SCALE = 0.8
const READ_GROW_MAX = 0.7

/** A fitted scale as its custom property has it: none at full size. */
const scaleVar = (scale: number | undefined): string | null => (scale === undefined || scale === 1 ? null : String(scale))

const fitStyle = (vars: Record<`--${string}`, string | null>): CSSProperties | undefined =>
  Object.values(vars).some((v) => v !== null) ? (vars as CSSProperties) : undefined

/** The text's box and type size, exactly, and the window they're in: what
 * a fit found for one card holds for. (`offsetWidth` would round, and a
 * client rect is turned by the hand's fan.) */
function boxOf(el: HTMLElement): string {
  const cs = getComputedStyle(el)
  return [cs.width, cs.height, cs.padding, cs.fontSize, innerWidth, innerHeight, devicePixelRatio].join('|')
}

export function CardTile({
  obj,
  highlight = false,
  selected = false,
  dimmed = false,
  activatable = false,
  badge = null,
  extraGenericCost = 0,
  taxReducedFrom,
  aimedBy = null,
  goaders = [],
  enchanting = null,
  ownedBy = null,
  controlledBy = null,
  layout = 'title',
  ownerSeat = null,
  notesAside = false,
  onClick,
  takesTap = false,
}: CardTileProps) {
  // A Clone renders the *copied* card's face; a multi-face card renders its up
  // face (`faceName`); `cardName` stays the true identity for the log.
  const face = obj.copyOf ?? obj.faceName ?? obj.cardName
  // A face-down permanent shows a card back, never art (rule 708.2a).
  const faceDown = faceDownLabel(obj)
  const art = useCardArt(obj.art, face, { backFace: obj.faceIsBack, skip: faceDown !== null })
  const isCreature = obj.power !== null && obj.toughness !== null
  const counters = Object.entries(obj.counters).filter(
    ([k, n]) => n !== 0 && k !== 'loyalty',
  )
  const clickable = Boolean(onClick) && (highlight || selected || activatable)
  // Drops a leading line that just restates the keywords (see bodyText's
  // comment) before deciding whether there's any body text left to show at
  // all -- a keyword-only card (nothing left after stripping) shows just
  // the bold keyword line below, not an empty rules-text box.
  // Reminder text goes first: the hover card's keyword tooltips carry it
  // (`stripReminders`), and a leading "Flying (This creature can't…)" only
  // reads as the bare keyword line it restates once its aside is gone.
  // A Room's reminder ("You may cast either half…") goes too: every door
  // repeats it, and the card in hand carries both doors' text.
  const displayText = bodyText(obj, doorText(obj.text))
  // A Room shows its two doors instead, locked or not (`obj.doors`).
  const showText =
    obj.doors === undefined && displayText.length > 0 && !isJustKeywords(displayText, keywordWordSet(obj))
  // Toxic last, as its total: a granted one is in no rules text at all.
  const keywordLine = [
    ...obj.keywords.map((k) => KEYWORD_REMINDER[k].name),
    ...(obj.toxic > 0 ? [`Toxic ${obj.toxic}`] : []),
  ].join(', ')
  const tint = cardTint(obj)

  const artFirst = layout === 'art-first'
  // Hand cards (art-first) have a fixed box -- rather than silently clipping
  // a wordy card's rules text (Wurmcoil Engine and the like), shrink it in
  // small steps until it actually fits, or the floor is hit. A single
  // ratio-based guess (targetHeight/scrollHeight) over/undershoots because
  // font-size doesn't reduce wrapped line count linearly, so this measures
  // and re-checks after each step instead -- cheap enough for a few lines of
  // text on the modest number of cards a hand ever holds.
  // The scale is set as `--fit-scale`, which App.css turns into the
  // `--text-scale` the text and its symbols read, so a hovered hand card can
  // swap in its reading scale (`--read-scale`).
  const typeLineText = typeLine(obj)
  // What it's called; a Room's card is drawn whole, both its doors under the
  // one title, whichever are unlocked.
  const name = obj.doors === undefined ? shownName(obj) : (obj.name ?? face)
  const nameMarks = `${obj.copyOf ? 'copy' : ''}${obj.faces && obj.faces.length > 1 && obj.doors === undefined ? '⇄' : ''}`
  const countersText =
    !notesAside && (counters.length > 0 || obj.regenerationShields > 0)
      ? counterSummary(counters, obj.regenerationShields)
      : null
  // Everything the three fits read, but the box they fit: that is checked
  // against the remembered one below. A face that finishes loading changes
  // every width, so each fit is of its `fonts`.
  const fonts = useFontEpoch()
  const fitKey = JSON.stringify([
    fonts,
    artFirst,
    name,
    nameMarks,
    typeLineText,
    keywordLine,
    showText ? displayText : null,
    countersText,
    obj.spellFace,
    obj.doors,
  ])
  // Drawn at the last fit from the first layout on (`textFit.ts`), so a card
  // that hasn't changed since the last frame's board shrinks nothing.
  const guess = useMemo(() => (artFirst ? recallFit(fitKey) : null), [artFirst, fitKey])
  const textRef = useRef<HTMLSpanElement>(null)
  const typeRef = useRef<HTMLSpanElement>(null)
  const nameRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = textRef.current
    const typeEl = typeRef.current
    const nameEl = nameRef.current
    if (!el || !typeEl || !nameEl) return
    const tile = el.closest<HTMLElement>('.card-tile')
    // `--read-extra` goes on the hand card's own box when it's in one, where
    // the actions over the card read it as well as the tile (App.css).
    const holder = tile?.parentElement?.classList.contains('hand-card') === true ? tile.parentElement : tile
    const draw = (fit: Omit<Fit, 'box'> | null) => {
      putVar(el, '--fit-scale', scaleVar(fit?.text))
      putVar(el, '--read-scale', scaleVar(fit?.read?.scale))
      if (holder != null) putVar(holder, '--read-extra', fit?.read ? `${fit.read.extra}px` : null)
      putVar(typeEl, '--type-scale', scaleVar(fit?.type))
      putVar(nameEl, '--name-scale', scaleVar(fit?.name))
    }
    draw(guess)
    if (guess !== null && boxOf(el) === guess.box) return
    draw(null)
    // A card on the stack is as tall as its text needs up to a limit (App.css,
    // `.stack-card`), and past that its text shrinks the same way.
    const fitsText = artFirst || el.closest('.stack-card') !== null
    // The floor is low enough for a Saga's three chapters (Urza's Saga).
    const text = fitsText
      ? shrinkToFit(
          0.45,
          () => el.scrollHeight > el.clientHeight,
          (scale) => el.style.setProperty('--fit-scale', String(scale)),
        )
      : 1
    // A hand card grows 1.65x on hover, which is where it's read; but text
    // shrunk to fit stayed too small to read even then (The Dawning Archaic
    // at 0.55, the user, 2026-10-15). So for the hovered card: the largest
    // scale up to READ_SCALE whose text fits a card at most READ_GROW_MAX
    // taller, and how much taller (`--read-extra`, in the tile's own px). The
    // hovered card grows upward by that much (App.css).
    let reading: Fit['read'] = null
    if (text < READ_SCALE && tile !== null && holder != null && el.closest('.hand-card') !== null) {
      const room = el.clientHeight
      const cap = tile.offsetHeight * READ_GROW_MAX
      let read = READ_SCALE
      let extra = 0
      for (; read > text; read = Math.round((read - 0.05) * 100) / 100) {
        el.style.setProperty('--fit-scale', String(read))
        extra = el.scrollHeight - room
        if (extra <= cap) break
      }
      el.style.setProperty('--fit-scale', String(text))
      if (read > text) {
        reading = { scale: read, extra: Math.ceil(extra) }
        el.style.setProperty('--read-scale', String(read))
        holder.style.setProperty('--read-extra', `${reading.extra}px`)
      }
    }
    // Same idea, one dimension: the hand's type line is a single
    // `white-space:nowrap` line (see .ct-type), so "doesn't fit" means it
    // overflows horizontally.
    const shrinkLine = (line: HTMLElement, property: string): number =>
      shrinkToFit(
        0.55,
        () => line.scrollWidth > line.clientWidth,
        (scale) => line.style.setProperty(property, String(scale)),
      )
    const type = artFirst ? shrinkLine(typeEl, '--type-scale') : 1
    // And the name, the same way: Smaug, the Great Calamity shrinks to fit
    // the hand's tile rather than end in "Cala…". A title bar's name that wraps
    // (a hover card, the stack) overflows only on a word too long for its row,
    // and shrinks the same way; one on a single line keeps its ellipsis.
    const nameScale =
      artFirst || getComputedStyle(nameEl).whiteSpace !== 'nowrap' ? shrinkLine(nameEl, '--name-scale') : 1
    if (artFirst) rememberFit(fitKey, { text, read: reading, type, name: nameScale, box: boxOf(el) })
  }, [artFirst, fitKey, guess])
  // A split card's two costs share the top with its name: seven pips at full
  // size outrun a hand card's width, the halves running into each other. So
  // they shrink together, in steps, until the hand's two overlays keep a gap
  // and a title bar keeps its name a quarter of the row, down to 60%.
  const tileRef = useRef<HTMLButtonElement>(null)
  const splitKey = obj.splitCosts?.join(' ') ?? null
  useLayoutEffect(() => {
    const tile = tileRef.current
    if (!tile || splitKey === null) return
    tile.style.removeProperty('--cost-scale')
    const left = tile.querySelector<HTMLElement>('.ct-cost-left')
    const right = tile.querySelector<HTMLElement>('.ct-cost-right')
    const title = tile.querySelector<HTMLElement>('.ct-title')
    const name = title?.querySelector<HTMLElement>('.ct-name') ?? null
    if (!left || !right) return
    // Offsets, not client rects: a hovered hand card is scaled by a
    // transform, which a ratio shouldn't see.
    const fits = (): boolean => {
      if (artFirst) {
        const l = left.parentElement ?? left
        const r = right.parentElement ?? right
        return r.offsetLeft - (l.offsetLeft + l.offsetWidth) >= 3
      }
      return title === null || name === null || name.offsetWidth >= title.clientWidth / 4
    }
    let scale = 1
    while (!fits() && scale > 0.6) {
      scale = Math.round((scale - 0.05) * 100) / 100
      tile.style.setProperty('--cost-scale', String(scale))
    }
  }, [artFirst, splitKey, name])
  const nameNode = (
    <span className="ct-name" ref={nameRef} style={fitStyle({ '--name-scale': scaleVar(guess?.name) })}>
      {name}
      {obj.copyOf ? <span className="ct-copy"> (copy)</span> : null}
      {obj.faces && obj.faces.length > 1 && obj.doors === undefined ? (
        <span className="ct-copy" title={obj.faces.join(' // ')}> ⇄</span>
      ) : null}
    </span>
  )
  // What it costs *now*, when the engine says that differs from the printed
  // cost (Blasphemous Act at {R} with nine creatures out). The printed cost
  // stays reachable as the tooltip rather than being shown struck through:
  // the tile is small, and the number you have to pay is the one that
  // matters at a glance. Commander tax is not in here — it has its own
  // badge, just below.
  const shownCost = obj.effectiveManaCost ?? obj.manaCost
  // A split card shown whole has two costs, one per half, drawn apart at
  // the top's two ends as the printed card has them rather than as their
  // sum (the user, 2026-10-10: Expansion // Explosion). Each is the half's
  // printed cost: a reduction is to whichever half is cast.
  const [leftCost, rightCost] = obj.splitCosts ?? [null, null]
  const halfCost = (cost: string | null, side: 'left' | 'right') =>
    cost ? (
      <span className={`ct-cost ct-cost-${side}`} title={`${obj.faces?.[side === 'left' ? 1 : 2] ?? ''} ${cost}`}>
        <CostSymbols shown={cost} printed={cost} />
      </span>
    ) : null
  const leftCostNode = obj.splitCosts ? halfCost(leftCost, 'left') : null
  const costNode = obj.splitCosts ? halfCost(rightCost, 'right') : obj.manaCost ? (
    <span
      className={`ct-cost${obj.effectiveManaCost !== undefined ? ' reduced' : ''}`}
      title={
        obj.effectiveManaCost !== undefined ? `Printed cost ${obj.manaCost}` : undefined
      }
    >
      <CostSymbols shown={shownCost ?? ''} printed={obj.manaCost} />
      <TaxBadge owed={extraGenericCost} reducedFrom={taxReducedFrom} />
    </span>
  ) : null

  const classes = [
    'card-tile',
    artFirst ? 'art-first' : '',
    // The loyalty shield stands taller than a P/T box, and the foot with it:
    // the corner chips sit that much higher (.card-flags).
    obj.loyalty !== null ? 'has-loyalty' : '',
    obj.supertypes?.includes('legendary') ? 'legendary' : '',
    // An Attraction's 1-6 column down the right: the text keeps clear of it.
    obj.lights !== undefined && faceDown === null ? 'has-lights' : '',
    obj.tapped ? 'tapped' : '',
    highlight ? 'highlight' : '',
    selected ? 'selected' : '',
    activatable ? 'activatable' : '',
    dimmed ? 'dimmed' : '',
    aimedBy !== null ? 'aimed' : '',
    clickable ? 'clickable' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      ref={tileRef}
      className={classes}
      onClick={clickable || takesTap ? onClick : undefined}
      disabled={!clickable && !(takesTap && Boolean(onClick))}
    >
      {artFirst ? null : (
        <span className="ct-title">
          {leftCostNode}
          {nameNode}
          {costNode}
          <ColorLine colors={obj.colors} />
        </span>
      )}

      <span className={faceDown !== null ? `ct-art ${faceDownArtClass(ownerSeat)}` : `ct-art tint-${tint}`}>
        {art.ready ? (
          <img
            src={art.src}
            alt=""
            loading="lazy"
            onError={art.onError}
          />
        ) : null}
        {/* The planeswalking ability's own card (rule 901.8), which no card
            prints: the die's face that set it off. */}
        {face === PLANAR_DIE_CARD ? (
          <span className="ct-planar" aria-hidden="true">
            {PLANAR_GLYPH.planeswalker}
          </span>
        ) : null}
        {artFirst && leftCostNode ? <span className="ct-cost-overlay left">{leftCostNode}</span> : null}
        {artFirst && costNode ? <span className="ct-cost-overlay">{costNode}</span> : null}
        {/* In the art box rather than at a fixed offset from the card's top,
            which assumed a one-line title: a long name wraps where a card
            is shown to be read (the hover card, the stack), and the badge
            used to land on its second line. */}
        {badge ? (
          <span className="card-badge">
            <BadgeText text={badge} />
          </span>
        ) : null}
        {aimedBy !== null ? <TargetedMark by={aimedBy} /> : null}
      </span>

      {artFirst ? (
        <span className="ct-name-row">
          {nameNode}
          <ColorLine colors={obj.colors} />
        </span>
      ) : null}

      <span className="ct-type" ref={typeRef} style={fitStyle({ '--type-scale': scaleVar(guess?.type) })}>
        {typeLineText}
      </span>

      <span
        className="ct-text"
        ref={textRef}
        style={fitStyle({ '--fit-scale': scaleVar(guess?.text), '--read-scale': scaleVar(guess?.read?.scale) })}
      >
        {/* An adventurer's Adventure or an omen card's Omen — the other spell
            the card can be cast as, which the printed card shows beside its
            creature's text (a bug report, 2026-10-04: a hand's Smaug, the
            Great Calamity showed only "Flying"). A preparation card's
            prepare spell too (rule 722.2), on the battlefield as well: what
            its controller casts a copy of while it's prepared (a bug report,
            2026-11-18: a hand's Studious First-Year showed no Rampant
            Growth). */}
        {obj.spellFace ? (
          <span className="ct-spellface">
            <span className="ct-sf-head">
              <b>{obj.spellFace.name}</b>
              {obj.spellFace.manaCost ? (
                <>
                  {' '}
                  <Symbols text={obj.spellFace.manaCost} />
                </>
              ) : null}
              <span className="ct-sf-type">
                {' — '}
                {obj.spellFace.types.map(cap).join(' ')}
                {obj.spellFace.subtypes.length > 0 ? ` — ${obj.spellFace.subtypes.join(' ')}` : ''}
              </span>
            </span>
            <span className="ct-rules">
              <Symbols text={stripReminders(obj.spellFace.text)} />
            </span>
          </span>
        ) : null}
        {/* A Room's doors (rule 709.5): both printed halves, each marked
            locked or unlocked — a locked door's text isn't the permanent's,
            so it's drawn dimmed. */}
        {obj.doors?.map((d) => (
          <span key={d.door} className={`ct-spellface ct-door${d.unlocked ? ' unlocked' : ' locked'}`}>
            <span className="ct-sf-head">
              <span className="ct-door-lock">
                <MarkerIcon marker={d.unlocked ? 'unlocked' : 'locked'} label={d.unlocked ? 'unlocked' : 'locked'} />
              </span>{' '}
              <b>{d.name}</b>
              {d.manaCost ? (
                <>
                  {' '}
                  <Symbols text={d.manaCost} />
                </>
              ) : null}
            </span>
            <span className="ct-rules">
              <Symbols text={doorText(d.text)} />
            </span>
          </span>
        ))}
        {keywordLine ? <b className="ct-kw">{keywordLine}</b> : null}
        {showText ? (
          <span className="ct-rules">
            <Symbols text={displayText} />
          </span>
        ) : null}
        {countersText !== null ? <span className="ct-counters">{countersText}</span> : null}
      </span>

      {/* The card's foot: the illustrator and copyright (the credit Scryfall
          asks for beside an art crop, artistCredit.ts) on two lines, and the
          P/T box or loyalty shield at its right end, as a printed card sets
          them. The credit takes the row's height and whatever width the stat
          leaves, its type squeezed to fit (the user, 2026-11-21: it lay
          along the foot of the art before, over the picture). A face-down
          card keeps the row for its P/T and credits nobody. */}
      <span className="ct-foot">
        {faceDown === null ? (
          <ArtCredit art={obj.art} name={face} backFace={obj.faceIsBack} className="ct-credit" fit />
        ) : null}
        {isCreature ? (
          <span className="ct-pt">
            {obj.power}/{obj.toughness}
            {obj.damageMarked > 0 ? (
              <span className="ct-dmg"> −{obj.damageMarked}</span>
            ) : null}
          </span>
        ) : null}
        {obj.loyalty !== null ? <LoyaltyCounter value={obj.loyalty} /> : null}
      </span>

      {obj.lights !== undefined && faceDown === null ? <AttractionLights lights={obj.lights} /> : null}
      {notesAside ? null : (
        <CardFlags
          obj={obj}
          goaders={goaders}
          enchanting={enchanting}
          ownedBy={ownedBy}
          controlledBy={controlledBy}
          compact={false}
        />
      )}
      {obj.tapped && TAP_ICON_URL ? (
        <img className="tap-icon" src={TAP_ICON_URL} alt="" />
      ) : null}
    </button>
  )
}
