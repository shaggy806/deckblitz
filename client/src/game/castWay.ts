import type { LegalAction, ObjectId, PlayerId, PlayerView } from 'engine/client'
import type { SeatStatus } from 'protocol'
import { playerLabel } from '../format.ts'
import { COLOR_NAMES } from '../ui/latestChoice.ts'
import { namesOn, shownName } from '../ui/shownName.ts'

type CastAction = Extract<LegalAction, { kind: 'cast-spell' }>
type LandAction = Extract<LegalAction, { kind: 'play-land' }>
type CastNowAction = Extract<LegalAction, { kind: 'cast-now' }>

/**
 * Whether a way to play a card must be chosen on a labelled button of its own,
 * even when it's the only way: one that sacrifices a permanent (emerge,
 * offering), returns one to its owner's hand (sneak, web-slinging), taps one
 * (harmonize) or asks another player to help pay (assist). A bare click on the
 * card, wherever it is, never does what it doesn't say: in combat, sneak was a
 * card's only way, and a click cast it and sent the attacker home unasked
 * (2026-11-24).
 */
export function needsOwnButton(way: {
  readonly kind: string
  readonly emergeSacrifice?: unknown
  readonly assist?: unknown
  readonly sneakReturn?: unknown
  readonly webSlingingReturn?: unknown
  readonly harmonizeTap?: unknown
}): boolean {
  return (
    way.kind === 'cast-spell' &&
    (way.emergeSacrifice !== undefined ||
      way.assist !== undefined ||
      way.sneakReturn !== undefined ||
      way.webSlingingReturn !== undefined ||
      way.harmonizeTap !== undefined)
  )
}

/** Who and what the words for a way to play a card name: the board's
 * permanents, the players as the table knows them, and the reader's seat. */
export interface WayNames {
  readonly view: PlayerView
  readonly seats: readonly SeatStatus[]
  readonly seat: PlayerId
}

/** Permissions a list says by where it is: a graveyard's popup, exile's or
 * another player's hand's, the buttons beside a library's top card, a
 * `cast-now` offer's own banner. */
const SAID_BY_THE_LIST: ReadonlySet<CastAction['via']> = new Set(['graveyard-permission', 'impulse', 'other-hand', 'library-top', 'effect'])

/** What tells one way of playing a card apart from the others, a phrase each:
 * the permanent type a Muldrotha-style allowance spends, a kicker paid, what
 * it sacrifices, who chooses its targets, and — when more than one permanent
 * grants the card (`showSource`) — which one this uses. Every list of ways is
 * worded from it (the hand's menu, a zone's popup, a library's top card and
 * `cast-now`'s buttons), so none can leave two ways reading the same. `paid`
 * says how it's paid for where the offer around it does. */
export function wayParts(
  a: CastAction | LandAction,
  { view, seats }: WayNames,
  showSource: boolean,
  paid: readonly string[] = a.kind === 'cast-spell' && a.free === true ? ['free'] : [],
): string[] {
  const parts: string[] = []
  const nameOf = ({ object, cardName }: { readonly object: ObjectId; readonly cardName: string }): string =>
    namesOn(view, () => cardName)(object)
  const grant = a.graveyardGrant
  if (grant?.asType !== undefined) parts.push(`as ${grant.asType}`)
  // One spell of each color (Neon Graveyard): a two-colored card is offered
  // once a color, and each row says which it spends.
  if (grant?.asColor !== undefined) parts.push(`as a ${COLOR_NAMES[grant.asColor]} spell`)
  if (showSource && grant !== undefined && grant.source !== a.card) {
    const source = view.objects[grant.source]
    if (source !== undefined) parts.push(`via ${shownName(source)}`)
  }
  if (a.kind === 'cast-spell') {
    // A split card's whole, offered beside its halves, is the fused split
    // spell (rule 702.102a): its row read "Cast Alive // Well" and no more.
    if (a.face === 0 && a.cardName.includes(' // ')) parts.push('fused')
    if (a.via !== undefined && !SAID_BY_THE_LIST.has(a.via)) parts.push(a.viaText ?? (a.via === 'more-than-meets-the-eye' ? 'More Than Meets the Eye' : a.via === 'face-down' ? 'face down, a 2/2' : a.via))
    if (a.overload) parts.push(`${a.overloadKeyword ?? 'overload'} ${a.overloadCost ?? ''}`.trim())
    parts.push(...paid)
    // Emerge's creature, whose mana value comes off (an offering's is told by
    // its `kickerCost`): after the keyword, which is the way itself from the
    // hand and the alternative cost of a cast from anywhere else.
    const emerging = a.emergeSacrifice && a.kickerKeyword !== 'offering' ? `sacrificing ${nameOf(a.emergeSacrifice)}: −${a.emergeSacrifice.manaValue}` : null
    if (emerging !== null && a.altCost !== true) parts.push(emerging)
    if (a.kicked) parts.push(`${a.kickerKeyword ?? 'kicked'} ${a.kickerCost ?? ''}`.trim())
    if (a.xCost?.minX !== undefined && a.xCost.minX === a.xCost.maxX) parts.push(`X=${a.xCost.maxX}`)
    if (a.prototype) parts.push(`prototype ${a.prototypeCost ?? ''}`.trim())
    if (a.keywordCostsText) parts.push(a.keywordCostsText)
    if (a.optionalLifeText !== undefined) parts.push(a.optionalLifeText)
    if (a.splice) parts.push(`splicing ${a.splice.map((s) => `${s.cardName} ${s.cost}`).join(' and ')}`)
    if (a.evoke) parts.push(a.altCostText !== undefined ? `evoke: ${a.altCostText}` : `evoke ${a.evokeCost ?? ''}`.trim())
    // Invigorate's "an opponent gains 3 life", with the one this way names:
    // "Bob gains 3 life" (it read "an opponent gains 3 life, Bob gains").
    if (a.altCost && a.altCostText !== undefined) {
      parts.push(
        a.altCostGainer !== undefined
          ? a.altCostText.replace(/^an opponent gains/, `${playerLabel(a.altCostGainer, seats)} gains`)
          : a.altCostText,
      )
    } else if (a.altCostGainer !== undefined) parts.push(`${playerLabel(a.altCostGainer, seats)} gains`)
    if (emerging !== null && a.altCost === true) parts.push(emerging)
    if (a.harmonizeTap) parts.push(`tapping ${nameOf(a.harmonizeTap)} (−${a.harmonizeTap.power})`)
    if (a.sneakReturn) parts.push(`returning ${nameOf(a.sneakReturn)}`)
    if (a.webSlingingReturn) parts.push(`returning ${nameOf(a.webSlingingReturn)}`)
    if (a.costOptionText) parts.push(a.costOptionText)
    if (a.assist !== undefined) parts.push(`assist: ${playerLabel(a.assist, seats)} may pay up to ${a.assistMax ?? 0}`)
    if (a.otherChooser !== undefined) parts.push(`${playerLabel(a.otherChooser, seats)} chooses`)
  }
  return parts
}

const verbOf = (a: CastAction | LandAction): string => (a.kind === 'play-land' ? 'Play' : 'Cast')

/** The buttons for the ways of playing one card shown beside them (a
 * graveyard's or exile's popup), which names the card already: "Cast kicked
 * {2}". Each says besides what tells it from the others on the list: whose
 * permission it is, where two permanents grant the card; which half of the
 * card it plays, where they aren't all one (an Adventure and its creature,
 * both "Cast free" under Dauthi Voidwalker); and the mana it costs, where
 * that differs and its words don't hold it (a card's own flashback beside the
 * one Snapcaster Mage gave it). */
export function wayLabels(ways: readonly (CastAction | LandAction)[], names: WayNames): readonly string[] {
  const costOf = (a: CastAction | LandAction): string | undefined =>
    a.kind === 'cast-spell' && a.free !== true ? a.manaCost : undefined
  const differ = (of: (a: CastAction | LandAction) => string | undefined): boolean => new Set(ways.map(of)).size > 1
  const showSource = new Set(ways.flatMap((a) => (a.graveyardGrant ? [a.graveyardGrant.source] : []))).size > 1
  const showName = differ((a) => a.cardName)
  const showCost = differ(costOf)
  return ways.map((a) => {
    const parts = wayParts(a, names, showSource).join(', ')
    const label = [verbOf(a), ...(showName ? [a.cardName] : []), parts !== '' && showName ? `(${parts})` : parts]
      .filter((s) => s !== '')
      .join(' ')
    const cost = costOf(a)
    return showCost && cost !== undefined && !label.includes(cost) ? `${label} — ${cost}` : label
  })
}

/** The button of a card with one way to be cast from a zone's popup: under
 * the name of what lets it be ("flashback"), or from where it is under a
 * permission that is another card's — and which half of it, where that isn't
 * the card itself (Murderous Rider's Swift End under Haldan). `otherHand`: how
 * another player's hidden zone is called there. */
export function loneWayLabel(a: CastAction, card: string, otherHand: string): string {
  const cast = a.cardName === card ? 'Cast' : `Cast ${a.cardName}`
  switch (a.via) {
    case undefined:
      return cast
    case 'graveyard-permission':
      return `${cast} from graveyard`
    // After its Adventure too (rule 715.3d): "Cast (adventure)" read as the
    // Adventure once more.
    case 'impulse':
    case 'adventure':
      return `${cast} from exile`
    // A permission's play from a hidden zone: another player's hand (Sen
    // Triplets) or the sideboard (The Holodeck).
    case 'other-hand':
      return `${cast} from ${otherHand}`
    // A morph a permission lets be cast only face down here.
    case 'face-down':
      return 'Cast face down'
    default:
      return `${cast} (${a.viaText ?? a.via})`
  }
}

/** A menu item or button for one way of playing a card, naming the card too:
 * "Cast Patron of the Akki (offering sacrificing Goblin Piker: -{1}{R})". */
export function castWayLabel(a: CastAction | LandAction, names: WayNames): string {
  // A way naming another permanent's permission says whose, since only offers
  // with a choice name one: another player's hand under two permissions, a
  // library's top card under two (The Fourth Doctor's once-a-turn play beside
  // Courser of Kruphix's).
  const parts = wayParts(a, names, true)
  return `${verbOf(a)} ${a.cardName}${parts.length > 0 ? ` (${parts.join(', ')})` : ''}`
}

/** A row of a hand card's menu of ways to play it (the user, 2026-11-14: "a
 * small menu to choose in which manner you want to cast it and for what
 * cost"): `castWayLabel`, then the mana that way costs (the offer's
 * `manaCost`: the printed cost, or blitz's, with a kicker's added). */
export function castWayRow(a: CastAction | LandAction, names: WayNames): string {
  const label = castWayLabel(a, names)
  return a.kind === 'cast-spell' && a.manaCost !== undefined ? `${label} — ${a.manaCost}` : label
}

/** A button of a `cast-now` offer ("you may cast the exiled card"): the card,
 * from a graveyard if it's there (Emet-Selch's cast from yours), how the offer
 * has it paid for with whatever else tells this way from the others, and the
 * mana it costs where it's paid for as usual — so a "Cast Chaos Warp" isn't
 * taken for a free one. */
export function castNowLabel(a: CastAction, offer: CastNowAction, names: WayNames): string {
  const instead =
    offer.madness !== undefined
      ? `madness ${offer.madness}`
      : offer.byDiscarding === true
        ? 'discard a card'
        : offer.byPayingEnergy === true
          ? 'pay {E} × its mana value'
          : offer.byPayingLife === true
            ? 'pay life equal to its mana value'
            : offer.byPaying !== undefined
              ? `pay ${offer.byPaying}`
              : offer.alsoPaying !== undefined
                ? `and ${offer.alsoPaying}`
                : a.free === true
                  ? 'free'
                  : null
  const paid = [
    ...(offer.miracle !== undefined ? [`miracle ${offer.miracleByFace?.[a.face ?? 0] ?? offer.miracle}`] : []),
    ...(offer.suspendCost === true ? ['suspend cost'] : []),
    ...(instead !== null ? [instead] : []),
    ...(offer.anyMana === true ? ['mana of any type'] : []),
  ]
  const card = names.view.objects[a.card]
  const from =
    card?.zone === 'graveyard'
      ? ` from ${card.owner === names.seat ? 'your' : `${playerLabel(card.owner, names.seats)}'s`} graveyard`
      : ''
  const parts = wayParts(a, names, true, paid)
  const cost = instead === null && a.manaCost ? ` ${a.manaCost}` : ''
  return `Cast ${a.cardName}${from}${parts.length > 0 ? ` (${parts.join(', ')})` : ''}${cost}`
}
