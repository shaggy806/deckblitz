import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type {
  Action,
  CastVia,
  GameEvent,
  GraveyardGrant,
  KeywordCostsPaid,
  LegalAction,
  ManaType,
  ObjectId,
  PlayerId,
  PlayerView,
  TapCostOffer,
  TargetCountRange,
  TargetFacts,
  TargetRef,
  TargetSpec,
  UnavailableAbility,
  VisibleObject,
  WaterbendOffer,
} from 'engine/client'
import {
  EVERY_CREATURE_TYPE,
  anyNumberSlot,
  attackCompanyViolations,
  attackingViolations,
  blockCompanyViolations,
  blockTaxTotal,
  blockingViolations,
  concatModeSpecs,
  damageAssignmentViolations,
  describeTargetSpec,
  distinctTargetCount,
  fitsSoFar,
  fitsTogether,
  slotsLeft,
  groupBounds,
  groupPowerExceeded,
  isOptionalSpec,
  manaValue,
  maxXForTargets,
  parseManaCost,
  rangeTargetCount,
  slotOptions,
  nextTargetSlot,
  specsAtX,
  defaultAssignment,
  delvePicksFit,
  tapCountForModes,
  shareACreatureType,
  tapPicksPower,
  targetCountAtX,
  targetsWithinTaxes,
  waterbendAt,
  seatingOf,
} from 'engine/client'
import type { SeatStatus, TutorialInfo } from 'protocol'
import { nameInView, opensOnLanding, useNetworkGame } from './net/useNetworkGame.ts'
import { useOpenReplay } from './replay/recorder.ts'
import { useReplayGame } from './replay/useReplayGame.ts'
import type { ReplayControls } from './replay/useReplayGame.ts'
import type { ReplayData } from './replay/replayFile.ts'
import { ReplayBar } from './replay/ReplayBar.tsx'
import type { BlitzReport, NetworkGame } from './net/useNetworkGame.ts'
import { rematchOffer } from './net/rematch.ts'
import type { RematchOffer } from './net/rematch.ts'
import { decisionSourceLabel, stackShowsSomething } from './game/decisionSource.ts'
import { fitWidth } from './game/boardFit.ts'
import { needsOwnButton } from './game/castWay.ts'
import { isWordChoice, waitingLabel } from './game/waitingLabel.ts'
import { gameStats } from './game/gameStats.ts'
import { useTurnPassedNotice } from './game/turnPassedNotice.ts'
import { cueLengthMs, playSound } from './game/sound.ts'
import { useMusic } from './game/music.ts'
import { mulliganLive, tableActions } from './game/tableActions.ts'
import { abilitiesBySource as abilitiesBySourceOf } from './game/abilityMenu.ts'
import type { AbilityAction } from './game/abilityMenu.ts'
import { useEscape } from './ui/useEscape.ts'
import { useTouch } from './ui/touch.ts'
import { computeBoardEntries } from './game/board.ts'
import { applyBoardOrder } from './game/boardOrder.ts'
import { useBoardDrag, type BoardDragControls } from './game/useBoardDrag.ts'
import { aimedEntry, useResolveState } from './game/resolveAims.ts'
import type { ResolveAims } from './game/resolveAims.ts'
import { Symbols } from './ui/Symbols.tsx'
import { MarkerIcon } from './ui/MarkerIcon.tsx'
import type { BoardEntry } from './game/board.ts'
import { blockPairs, freeBlocker, leastBlocked, setPairCount } from './game/blockGroups.ts'
import {
  attackPairs,
  attackTaxCost,
  freeAttacker,
  isOwnDefender,
  phyrexianPipCount,
  setAttackPairCount,
} from './game/attackGroups.ts'
import {
  collapseAttacks,
  blockEntries,
  collapseBlocks,
  extraBlocks,
  expandAttackOffer,
  expandBlockOffer,
  expandIds,
  realId,
} from './game/stackMembers.ts'
import type { Members } from './game/stackMembers.ts'
import { CountStepper } from './ui/CountStepper.tsx'
import { PermanentPrefs } from './ui/PermanentPrefs.tsx'
import { NumberChoice } from './ui/NumberChoice.tsx'
import { LoopRepeat, ShortcutAnswer } from './ui/LoopShortcut.tsx'
import { StickerChoice } from './ui/StickerChoice.tsx'
import {
  addToGroup,
  clickMembers,
  deathCount,
  groupBlockers,
  lethalCount,
  mostToPlayer,
  setGroupTotal,
  setToPlayer,
  spareOne,
  survivorsOf,
  toPlayerOf,
  totalOf,
  unassigned,
} from './game/damageAssignment.ts'
import { setShare } from './game/divideShares.ts'
import { startingX } from './game/startingX.ts'
import { StableLabel } from './ui/StableLabel.tsx'
import { usePlayback } from './game/usePlayback.ts'
import { AnimationBus } from './game/animationBus.ts'
import { useGameUsage } from './usage.ts'
import { abilitySourcesOf, describeEvent, isDetailOnlyEvent, logNameAt, playerLabel, possessive, seatClassOf, withNames } from './format.ts'
import { PhaseTrack } from './ui/PhaseTrack.tsx'
import { TurnBanner } from './ui/TurnBanner.tsx'
import { AnimationLayer } from './ui/AnimationLayer.tsx'
import { ArrowLayer } from './ui/ArrowLayer.tsx'
import { highlightEvent, highlightObject } from './ui/highlight.ts'
import { SeatMenu } from './ui/SeatMenu.tsx'
import { NewVersionNotice } from './ui/NewVersionNotice.tsx'
import { TriggerOrder } from './ui/TriggerOrder.tsx'
import { usePassSettings } from './game/passSettings.ts'
import { printingSeen } from './game/seenPrintings.ts'
import { MotionControl } from './ui/MotionControl.tsx'
import { PlayerPanel } from './ui/PlayerPanel.tsx'
import { CardTile } from './ui/CardTile.tsx'
import { MiniTile } from './ui/MiniTile.tsx'
import { KeywordTips } from './ui/KeywordTips.tsx'
import { OtherFace } from './ui/OtherFace.tsx'
import { playableFaceOf } from './ui/otherFace.ts'
import { useCardData } from './cards/cardData.ts'
import { CommanderTile } from './ui/CommanderTile.tsx'
import { AbilityMenu } from './ui/AbilityMenu.tsx'
import { Stack } from './ui/Stack.tsx'
import { useStackSeeThrough } from './ui/stackSeeThrough.ts'
import type { StackSeeThrough } from './ui/stackSeeThrough.ts'
import { EventLog } from './ui/EventLog.tsx'
import { CapturePanel } from './ui/CapturePanel.tsx'
import { ZoneViewer } from './ui/ZoneViewer.tsx'
import { targetLabelFor, targetPhrase, withSeatNames } from './game/targetWording.ts'
import { PileViewer } from './ui/PileViewer.tsx'
import { DungeonViewer } from './ui/DungeonViewer.tsx'
import { PlanarLook, PlaneDock } from './ui/PlaneDock.tsx'
import { emblemToVisible } from './ui/defToVisible.ts'
import { delayedToVisible } from './ui/delayedTriggers.ts'
import { lastingToVisible } from './ui/lastingEffects.ts'
import { COLOR_NAMES, latestChoices } from './ui/latestChoice.ts'
import { CreatureTypePicker } from './ui/CreatureTypePicker.tsx'
import { carryHover } from './ui/hoverCarry.ts'
import { handPlacesBefore, slideHand } from './ui/handMotion.ts'
import { glideTiles, tileSpotsBefore } from './ui/tileShift.ts'
import { watchHandSweep } from './ui/handSweep.ts'
import { motionPrefs } from './game/motionPrefs.ts'
import { LibraryTopCard } from './ui/LibraryTopCard.tsx'
import { AttractionPiles } from './ui/AttractionPiles.tsx'
import { SeatBoard } from './lobby/SeatBoard.tsx'
import { LandingScreen } from './lobby/LandingScreen.tsx'
import { MenuBackdrop } from './lobby/MenuBackdrop.tsx'
import { CornerToolbar } from './ui/CornerToolbar.tsx'
import { CoachLayer } from './tutorial/CoachLayer.tsx'
import type { PageId } from './tutorial/types.ts'
import { lessonAnchor } from './tutorial/anchors.ts'
import { FIRST_GAME_URL, lessonUrl, useLessonCoach } from './tutorial/lesson.ts'
import type { LessonControls } from './tutorial/lesson.ts'
import { InviteLink } from './lobby/InviteLink.tsx'
import './App.css'

// Symmetric fan for the hand tray (P8): card i's offset from the hand's
// center is i - (N-1)/2; rotation and lift both scale off that same offset,
// so the fan stays symmetric regardless of hand size. Always applied,
// including the collapsed peek (priority mode, not raised) and the mulligan
// popup -- the hand should read as the same tray whether it's peeking,
// raised, or shown inside a decision popup, not switch between a flat and a
// fanned look depending on which.
// Flattened on 2026-11-11 (from 4.4 degrees and 5.2px): a tilted card's text
// is the hardest to read, and the hand is read where it sits.
const HAND_FAN_STEP_DEG = 2.6
const HAND_FAN_STEP_Y = 3.4
// The per-card step above is tuned against the mockup's own tested range (up
// to 14 cards -- see the mockup source linked from BOARD_REDESIGN_PLAN.md), where the
// outermost card lands well under these caps and nothing here changes
// anything. Applied unscaled, a hand bigger than that (draw effects easily
// push a hand past 14-20 before a discard step) grows the outermost card's
// rotation without bound -- past ~20 cards the edges approach 90 degrees and
// stop reading as a fan at all. These caps bound the *total sweep*, not each
// card's own rotation, so a large hand compresses its per-card step instead
// of blowing past a sane maximum -- same "shrink only once actually needed"
// shape as HAND_CARD_GAP's overlap floor below.
const HAND_FAN_MAX_ROT_DEG = 18
const HAND_FAN_MAX_LIFT_PX = 24

// The hand row never wraps to a second line and never shrinks card width
// below its normal --card-w size -- once N cards no longer fit the row at
// their natural width and this default gap, cards overlap (a shrinking, even
// negative, margin-left) instead. cw is measured from an actual rendered
// card (not a duplicated copy of --card-w's clamp() bounds), so this stays
// correct if that token ever changes. -cw*0.82 caps how far cards can
// overlap so at least a sliver of each stays visible in a huge hand.
const HAND_CARD_GAP = 8
const HAND_OVERLAP_FLOOR = 0.82

// Past this many cards the fan stops being a way to pick one. Measured at
// 1366x768: 32 cards leaves each one a 24px sliver of its 122px width, and
// hovering to check a card scales it 1.65x over the neighbour you were
// aiming at. The grid ("All cards") is always available; this is only the
// point at which it stops being worth hiding.
const HAND_GRID_THRESHOLD = 12

// Battlefield tiles are sized to the board they sit on: as wide as that
// board's share of its quadrant allows, wrapping to as many rows as that
// width needs (multiple rows of creatures is normal, same as a physical
// table), so a sparse board's permanents grow into the room they have and a
// crowded one's shrink. See recomputeBoardMiniW below. The ceiling is a card
// in hand's own width, and lives in App.css's `.board` rule rather than here.
// Below this floor a tile stops shrinking and the board's own scroll
// (already there regardless -- .quadrant-body's overflow-y:auto) takes over.
const MINI_SHRINK_FLOOR = 40

/** The tile width each seat's board last settled on: where its next search
 * starts (`recomputeBoardMiniW`). Kept out here because `Table` remounts with
 * every frame shown. Only ever a starting guess — the search checks it — so a
 * width left from another game costs a full search at worst. */
const boardFitWidths = new Map<PlayerId, number>()
/** What each seat's board was fitted for (its room and its rows): the same
 * again, and its width stands without a search. */
const boardFitKeys = new Map<PlayerId, string>()

// A stable reference (not `[]` inline at each use) so passing it as `Table`'s
// `actions` prop while `useDelayedView` reports `busy` doesn't itself count
// as a changed prop across re-renders.
const EMPTY_ACTIONS: readonly LegalAction[] = []
const NO_OBJECTS: ReadonlySet<ObjectId> = new Set()

type CastAction = Extract<LegalAction, { kind: 'cast-spell' }>
type ConvokeOffer = NonNullable<CastAction['convoke']>

/** A button label for one way of playing a card from a graveyard or exile.
 * The tile above already names the card, so the label says only what tells
 * this way apart from the others: the permanent type a Muldrotha-style
 * allowance spends, the face, and — when more than one permanent grants the
 * card — which one this uses. */
function graveyardVariantLabel(
  a: CastAction | LandAction,
  view: PlayerView,
  showSource: boolean,
): string {
  const verb = a.kind === 'play-land' ? 'Play' : 'Cast'
  const parts: string[] = []
  const grant = a.graveyardGrant
  if (grant?.asType !== undefined) parts.push(`as ${grant.asType}`)
  // One spell of each color (Neon Graveyard): a two-colored card is offered
  // once a color, and each row says which it spends.
  if (grant?.asColor !== undefined) parts.push(`as a ${COLOR_NAMES[grant.asColor]} spell`)
  if (showSource && grant !== undefined && grant.source !== a.card) {
    const source = view.objects[grant.source]?.cardName
    if (source !== undefined) parts.push(`via ${source}`)
  }
  if (a.kind === 'cast-spell') {
    // A split card's whole, offered beside its halves, is the fused split
    // spell (rule 702.102a): its row read "Cast Alive // Well" and no more.
    if (a.face === 0 && a.cardName.includes(' // ')) parts.push('fused')
    if (a.via !== undefined && a.via !== 'graveyard-permission') parts.push((a.via === 'flashback' || a.via === 'foretell-given') && a.altCostText !== undefined ? a.altCostText : a.via === 'more-than-meets-the-eye' ? 'More Than Meets the Eye' : a.via === 'face-down' ? 'face down, a 2/2' : a.via)
    if (a.overload) parts.push(`${a.overloadKeyword ?? 'overload'} ${a.overloadCost ?? ''}`.trim())
    if (a.free) parts.push('free')
    if (a.via === 'emerge' && a.emergeSacrifice) parts.push(`sacrificing ${a.emergeSacrifice.cardName}: −${a.emergeSacrifice.manaValue}`)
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
          ? a.altCostText.replace(/^an opponent gains/, `${playerLabel(a.altCostGainer)} gains`)
          : a.altCostText,
      )
    } else if (a.altCostGainer !== undefined) parts.push(`${playerLabel(a.altCostGainer)} gains`)
    if (a.harmonizeTap) parts.push(`tapping ${a.harmonizeTap.cardName} (−${a.harmonizeTap.power})`)
    if (a.sneakReturn) parts.push(`returning ${a.sneakReturn.cardName}`)
    if (a.webSlingingReturn) parts.push(`returning ${a.webSlingingReturn.cardName}`)
    if (a.costOptionText) parts.push(a.costOptionText)
    if (a.assist !== undefined) parts.push(`assist: ${playerLabel(a.assist)} may pay up to ${a.assistMax ?? 0}`)
    if (a.otherChooser !== undefined) parts.push(`${playerLabel(a.otherChooser)} chooses`)
  }
  return parts.length > 0 ? `${verb} ${parts.join(', ')}` : verb
}

/** A sentence carried on after a dash: its first letter lowered, and only
 * that, so the card names in it keep their capitals. */
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

/** A menu item or button for one way of playing a card, naming the card too:
 * "Cast Patron of the Akki (offering sacrificing Goblin Piker: -{1}{R})". */
function castWayLabel(a: CastAction | LandAction, view: PlayerView): string {
  // A way naming another permanent's permission (another player's hand under
  // two permissions) says whose: only offers with a choice name one.
  const variant = graveyardVariantLabel(a, view, true)
  const space = variant.indexOf(' ')
  return `${a.kind === 'play-land' ? 'Play' : 'Cast'} ${a.cardName}${space < 0 ? '' : ` (${variant.slice(space + 1)})`}`
}

/** " (via Courser of Kruphix)" for a way that names another permanent's
 * permission to play the card — the engine offers one per permission when
 * several reach a card on top of a library (The Fourth Doctor's once-a-turn
 * play beside Courser's), so the buttons tell them apart. Nothing otherwise. */
function permissionSourceSuffix(a: CastAction | LandAction, view: PlayerView): string {
  const source = a.graveyardGrant?.source
  if (source === undefined || source === a.card) return ''
  const name = view.objects[source]?.cardName
  return name === undefined ? '' : ` (via ${name})`
}

/** A row of a hand card's menu of ways to play it (the user, 2026-11-14: "a
 * small menu to choose in which manner you want to cast it and for what
 * cost"): `castWayLabel`, then the mana that way costs (the offer's
 * `manaCost`: the printed cost, or blitz's, with a kicker's added). */
function castWayRow(a: CastAction | LandAction, view: PlayerView): string {
  const label = castWayLabel(a, view)
  return a.kind === 'cast-spell' && a.manaCost !== undefined ? `${label} — ${a.manaCost}` : label
}

/** The X an ability offer fixes (`minX === maxX`), when it fixes one: an
 * ability offered once per X (Bargaining Table's opponents' hand sizes,
 * "target Saga card with mana value X") has a menu row per X, each keyed by
 * it (the engine's text already names it). */
const fixedAbilityX = (ab: AbilityAction): number | undefined =>
  ab.xCost !== undefined && ab.xCost.minX === ab.xCost.maxX ? ab.xCost.maxX : undefined

/** One ability offer's row in a permanent's menu, as a key. An "add one mana
 * of any color" ability is listed once per colour, all sharing an index --
 * the colours are what tell them apart, so they belong in the key too. So is
 * a modal ability, once per mode; one naming each opponent who may choose its
 * targets; a split's stand-in picks, all of one colour, as that colour's own
 * offer is; and one offered at each X it may be (Bargaining Table). */
const abilityItemKey = (ab: AbilityAction): string =>
  `${ab.abilityIndex}:${ab.manaColors?.join('') ?? ''}:${ab.modes?.join(',') ?? ''}:${ab.otherChooser ?? ''}:${ab.manaFor ?? ''}:${ab.divide?.total ?? ''}:${ab.manaSplit !== undefined ? 'split' : ''}:${ab.costOption ?? ''}:${ab.costCard?.card ?? ''}:${fixedAbilityX(ab) ?? ''}`

/** The "which variant of this cast" fields a `cast-spell` action carries all
 * the way from `legalActions` back into the dispatched action. */
const castExtras = (cast: CastAction) => ({
  ...(cast.via !== undefined ? { via: cast.via } : {}),
  ...(cast.face !== undefined ? { face: cast.face } : {}),
  ...(cast.kicked === true ? { kicked: true } : {}),
  ...(cast.kickCount !== undefined ? { kickCount: cast.kickCount } : {}),
  ...(cast.prototype === true ? { prototype: true } : {}),
  ...(cast.keywordCosts !== undefined ? { keywordCosts: cast.keywordCosts } : {}),
  ...(cast.emergeCost !== undefined ? { emergeCost: cast.emergeCost } : {}),
  // The Defilers' optional life (rule 601.2b): the permanents it pays for.
  ...(cast.optionalLife !== undefined ? { optionalLife: cast.optionalLife } : {}),
  ...(cast.evoke === true ? { evoke: true, evokeCost: cast.evokeCost } : {}),
  ...(cast.overload === true ? { overload: true } : {}),
  ...(cast.free === true ? { free: true } : {}),
  // Each is a variant of its own too: without the flag the engine reads the
  // cast as the ordinary one (Sephara at its full cost), and a choice of
  // additional costs that names no branch is refused outright.
  ...(cast.altCost === true ? { altCost: true } : {}),
  ...(cast.altCostIndex !== undefined ? { altCostIndex: cast.altCostIndex } : {}),
  ...(cast.costOption !== undefined ? { costOption: cast.costOption } : {}),
  // Splice (rule 702.47): the offer names the cards; the cast echoes their ids.
  ...(cast.splice !== undefined ? { splice: cast.splice.map((s) => s.object) } : {}),
  // Which graveyard permission pays for it, when several could.
  ...(cast.graveyardGrant !== undefined ? { graveyardGrant: cast.graveyardGrant } : {}),
  ...(cast.tapCost !== undefined ? { tapCost: cast.tapCost } : {}),
  // A harmonize variant's creature to tap (rule 702.180a): its own offer.
  ...(cast.harmonizeTap !== undefined ? { tap: [cast.harmonizeTap.object] } : {}),
  // A sneak variant's creature to return (rule 702.190a): its own offer.
  ...(cast.sneakReturn !== undefined ? { sneakReturn: cast.sneakReturn.object } : {}),
  // A web-slinging variant's tapped creature to return (rule 702.188a): its own offer.
  ...(cast.webSlingingReturn !== undefined ? { webSlingingReturn: cast.webSlingingReturn.object } : {}),
  // "4 damage divided as you choose" (Magma Opus): asked once the targets are in.
  ...(cast.divide !== undefined ? { divide: cast.divide } : {}),
  ...(cast.phyrexianPips !== undefined ? { phyrexianPips: cast.phyrexianPips } : {}),
  ...(cast.phyrexianLifeAtLeast !== undefined ? { phyrexianLifeAtLeast: cast.phyrexianLifeAtLeast } : {}),
  // An assist variant (rule 702.132a): the player asked to help pay.
  ...(cast.assist !== undefined ? { assist: cast.assist } : {}),
  // The opponent named to choose some of its targets or its modes (rules
  // 601.2c, 700.2e): the targets asked here are only the caster's own.
  ...(cast.otherChooser !== undefined ? { otherChooser: cast.otherChooser } : {}),
  // Not echoed either: how many distinct targets are affordable, which the
  // targeting steps keep inside (`currentSlotOptions`).
  ...(cast.targetCount !== undefined ? { targetCount: cast.targetCount } : {}),
  // Nor the Flagbearers it must name one of (`mustTargetHere`).
  ...(cast.mustTargetOneOf !== undefined ? { mustTargetOneOf: cast.mustTargetOneOf } : {}),
  // Nor these: what a target adds to the cost (Boreal Elemental's "costs {2}
  // more to cast") or takes off it, which the targeting steps keep payable.
  ...(cast.targetTaxes !== undefined ? { targetTaxes: cast.targetTaxes } : {}),
  // And the evidence each target costs (Urgent Necropsy).
  ...(cast.targetEvidence !== undefined ? { targetEvidence: cast.targetEvidence } : {}),
  ...(cast.xCost !== undefined ? { xCost: cast.xCost } : {}),
  // Not `escapeExile`: that's an offer to pick from, not a field to echo.
  // `startCast` asks for the picks and carries them as `CastPicks`.
  ...(cast.convoke !== undefined && cast.convoke.candidates.length > 0
    ? { convokeOffer: cast.convoke }
    : {}),
  // What may tap for a waterbend part of the cost (rule 701.67a): asked
  // once the targets are in, at the X chosen.
  ...(cast.waterbend !== undefined && cast.waterbend.choices.length > 0
    ? { waterbendOffer: cast.waterbend }
    : {}),
})

/** The costs of a cast already chosen before its modes / X / targets, carried
 * through each of those steps into the dispatched action: the permanent an
 * additional sacrifice cost takes (rule 601.2f — Harrow), and the cards an
 * escape cast exiles from the graveyard (rule 702.139a). */
interface CastPicks {
  readonly sacrifice?: ObjectId
  readonly escapeExile?: readonly ObjectId[]
  /** The graveyard cards delve exiles (rule 702.66a), each paying {1}. */
  readonly delve?: readonly ObjectId[]
  /** A modal spell's chosen modes (rule 601.2b: announced before X), so its
   * targets are theirs at the X chosen. */
  readonly modes?: readonly number[]
}

/** Every permanent a tap-cost offer stands for, a stack's id once per token
 * — the whole offer, for when there's exactly as much as the cost needs. */
const allTapChoices = (offer: TapCostOffer): ObjectId[] =>
  offer.choices.flatMap((id) => Array<ObjectId>(offer.copies?.[id] ?? 1).fill(id))

/** "Sacrifice a land", "Sacrifice another creature" — the thing an ability's
 * sacrifice cost names, as printed. */
const SACRIFICE_CLAUSE = /\bSacrifice (?:an? |another )([^,:.]+?)(?=[,:.]|$)/i
/** What a sacrifice cost asks for, for its prompt: the ability's own words
 * when it prints them (Hearthhull's "a land"), otherwise the type every
 * choice shares (a spell's additional cost), otherwise "permanent". */
function sacrificeNoun(
  action: AbilityAction | CastAction,
  view: PlayerView,
  choices: readonly ObjectId[],
): string {
  const printed = action.kind === 'activate-ability' ? SACRIFICE_CLAUSE.exec(action.text)?.[1] : undefined
  if (printed !== undefined) return printed
  for (const type of ['land', 'creature', 'artifact', 'enchantment', 'planeswalker'] as const) {
    if (choices.length > 0 && choices.every((id) => view.objects[id]?.types.includes(type))) return type
  }
  return 'permanent'
}
/** A zone being browsed (a player panel's graveyard, exile, … count): which
 * zone and whose, not the cards in it — `Table` reads those off each frame's
 * view, so the popup stays open and current as cards come and go. */
interface OpenZone {
  readonly zone: 'graveyard' | 'exile' | 'sideboard' | 'companion' | 'hand' | 'emblems' | 'junkyard'
  readonly player: PlayerId
}
type LandAction = Extract<LegalAction, { kind: 'play-land' }>
type SuspendAction = Extract<LegalAction, { kind: 'suspend' }>
type ForetellAction = Extract<LegalAction, { kind: 'foretell' }>
type DiscardAtWillAction = Extract<LegalAction, { kind: 'discard-at-will' }>
type PlotAction = Extract<LegalAction, { kind: 'plot' }>
type CycleAction = Extract<LegalAction, { kind: 'cycle' }>
type AttackAction = Extract<LegalAction, { kind: 'declare-attackers' }>
type EnterAttackingAction = Extract<LegalAction, { kind: 'enter-attacking' }>
type BlockAction = Extract<LegalAction, { kind: 'declare-blockers' }>
type DiscardAction = Extract<LegalAction, { kind: 'discard' }>
type ZoneChoiceAction = Extract<LegalAction, { kind: 'choose-from-zone' }>
type TurnFaceUpAction = Extract<LegalAction, { kind: 'turn-face-up' }>
type MulliganAction = Extract<LegalAction, { kind: 'mulligan' }>
type MulliganAbilityAction = Extract<LegalAction, { kind: 'mulligan-hand-ability' }>
type BottomAction = Extract<LegalAction, { kind: 'put-on-bottom' }>
type CommanderChoiceAction = Extract<LegalAction, { kind: 'commander-replacement' }>
type ShockChoiceAction = Extract<LegalAction, { kind: 'pay-life-for-untapped' }>
type MiracleChoiceAction = Extract<LegalAction, { kind: 'miracle-reveal' }>
type RevealChoiceAction = Extract<LegalAction, { kind: 'reveal-for-untapped' }>
type CopyChoiceAction = Extract<LegalAction, { kind: 'choose-copy' }>
type EnchantChoiceAction = Extract<LegalAction, { kind: 'choose-enchant' }>
type PermanentOrPlayerAction = Extract<LegalAction, { kind: 'choose-permanent-or-player' }>
type LegendRuleAction = Extract<LegalAction, { kind: 'legend-rule' }>
type TriggerOrderAction = Extract<LegalAction, { kind: 'order-triggers' }>
type CreatureTypeChoiceAction = Extract<LegalAction, { kind: 'choose-creature-type' }>
type CardNameChoiceAction = Extract<LegalAction, { kind: 'choose-card-name' }>
type ModesChoiceAction = Extract<LegalAction, { kind: 'choose-modes' }>
type SacrificeAction = Extract<LegalAction, { kind: 'sacrifice' }>
type ProliferateAction = Extract<LegalAction, { kind: 'proliferate' }>
type SplitManaAction = Extract<LegalAction, { kind: 'split-mana' }>
type TimeTravelAction = Extract<LegalAction, { kind: 'time-travel' }>
type RemoveCountersAction = Extract<LegalAction, { kind: 'remove-counters' }>

/**
 * A click on a permanent while choosing counters to remove: one more of its
 * first kind with room left, within the offer's `max`, its `perObject` and,
 * for `single`, only this permanent's (another's picks give way). With no
 * room left on it, its picks are cleared — a second click undoes.
 */
function nextCounterPick(
  offer: RemoveCountersAction,
  picks: Readonly<Record<string, number>>,
  id: string,
): Readonly<Record<string, number>> {
  const entry = offer.eligible.find((e) => e.object === id)
  if (entry === undefined) return picks
  const mine = (key: string): boolean => key.startsWith(`${id}|`)
  const base =
    offer.single === true ? Object.fromEntries(Object.entries(picks).filter(([key]) => mine(key))) : { ...picks }
  const sum = Object.values(base).reduce((n, c) => n + c, 0)
  const share = Object.entries(base)
    .filter(([key]) => mine(key))
    .reduce((n, [, c]) => n + c, 0)
  const kind = Object.entries(entry.counters).find(
    ([k, has]) => (base[`${id}|${k}`] ?? 0) < has,
  )?.[0]
  if (kind === undefined || sum >= offer.max || (offer.perObject !== undefined && share >= offer.perObject)) {
    return Object.fromEntries(Object.entries(base).filter(([key]) => !mine(key)))
  }
  return { ...base, [`${id}|${kind}`]: (base[`${id}|${kind}`] ?? 0) + 1 }
}
type VentureAction = Extract<LegalAction, { kind: 'venture' }>
type ChoosePermanentsAction = Extract<LegalAction, { kind: 'choose-permanents' }>
type SeparatePilesAction = Extract<LegalAction, { kind: 'separate-piles' }>
type ChoosePileAction = Extract<LegalAction, { kind: 'choose-pile' }>
type ChooseNumberAction = Extract<LegalAction, { kind: 'choose-number' }>
type ShortcutAnswerAction = Extract<LegalAction, { kind: 'answer-shortcut' }>
type ProposeShortcutAction = Extract<LegalAction, { kind: 'propose-shortcut' }>
type ReplacementOrderAction = Extract<LegalAction, { kind: 'replacement-order' }>
type StickerAction = Extract<LegalAction, { kind: 'put-sticker' }>
type ScryAction = Extract<LegalAction, { kind: 'scry' }>
type CastNowAction = Extract<LegalAction, { kind: 'cast-now' }>

/** What a limited `cast-now` has left — "up to two spells", "total mana value
 * 10 or less" — for its prompt: " (2 spells left)", or nothing. */
/** Card names as a list, "A and B", "A, B and C" — with semicolons between
 * where a name has a comma of its own ("Slicer, Hired Muscle; Goblin Token and
 * …"), so the list can't be read as more names than it has. */
function namesList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  const between = names.some((n) => n.includes(',')) ? '; ' : ', '
  return `${names.slice(0, -1).join(between)} and ${names[names.length - 1]}`
}

/** Where a card offered and not cast goes, as the "Don't cast" button says it
 * (`cast-now`'s `ifNotCast`), or null where the offer doesn't say. */
function ifNotCastWords(where: CastNowAction['ifNotCast'], many: boolean): string | null {
  const it = many ? 'they go' : 'it goes'
  switch (where) {
    case 'hand':
      return `${it} into your hand`
    case 'bottom-random':
      return `${it} to the bottom of your library${many ? ' in a random order' : ''}`
    case 'bottom-any-order':
      return `${it} to the bottom of your library`
    case 'graveyard':
      return `${it} to your graveyard`
    default:
      return null
  }
}

function castNowLimitText(offer: CastNowAction): string {
  const parts: string[] = []
  if (offer.castsLeft !== undefined) {
    parts.push(`${offer.castsLeft} ${offer.castsLeft === 1 ? 'spell' : 'spells'} left`)
  }
  if (offer.manaValueLeft !== undefined) parts.push(`${offer.manaValueLeft} total mana value left`)
  return parts.length > 0 ? ` (${parts.join(', ')})` : ''
}

type AssignDamageAction = Extract<LegalAction, { kind: 'assign-combat-damage' }>
type ChooseTargetsAction = Extract<LegalAction, { kind: 'choose-targets' }>

/** What a `choose-from-zone` popup asks: where the chosen cards go, and for
 * cards going back on top, that the order picked is the order they go. */
function zoneChoiceTitle(
  action: ZoneChoiceAction,
  nameOf: (player: PlayerId) => string,
  /** Every candidate is outside the game — a wish's search of the sideboard
   * (rule 701.23j). */
  fromSideboard = false,
  /** Where the candidates are, when they're all in one zone ("graveyard"):
   * "from Bob's graveyard", not "from Bob's cards". */
  zoneWord?: string,
): string {
  // What the choice is for, when the engine says (a choice among a spell's
  // targets — Wake to Slaughter).
  if (action.prompt !== undefined) return action.prompt
  // A look with nothing to take: Brutal Deceiver's, or Wand of Denial's when
  // the top card is a land.
  if (action.max === 0 && action.destination !== 'discard') return 'Looking at these cards: none can be chosen'
  const n = action.max === action.min ? `${action.max}` : `up to ${action.max}`
  const together = action.together
  // A rule over the set says what to pick: "up to 2 cards that share a land
  // type", "a Forest card and a Plains card".
  const cards =
    together?.rule === 'one-each'
      ? together.text
      : `${action.max === 1 ? 'a card' : `${n} cards`}${together ? ` ${together.text}` : ''}`
  // A split (Cultivate): which find goes where is the order they're picked in.
  if (action.split === true) {
    const first =
      action.destination === 'battlefield' ? 'onto the battlefield' : action.destination === 'hand' ? 'into your hand' : null
    const others = action.rest === 'battlefield' ? 'onto the battlefield' : action.rest === 'hand' ? 'into your hand' : null
    return first === null || others === null || action.max < 2
      ? `Choose ${cards}`
      : `Choose ${cards} — the first you pick goes ${first}${action.tapped === true && action.destination === 'battlefield' ? ' tapped' : ''}, the ${action.max === 2 ? 'other' : 'rest'} ${others}`
  }
  // Rule 103.6a, before turn 1: the Leylines in an opening hand, or the
  // Chancellors to reveal from it (rule 103.6b).
  if (action.openingHand === true && action.destination === 'reveal') return 'Opening hand: choose any of these to reveal'
  // Gemstone Caverns' "if you do, exile a card from your hand".
  if (action.openingHand === true && action.destination === 'exile') return `Opening hand: choose ${cards} to exile`
  if (action.openingHand === true) return 'Opening hand: choose any of these to begin the game with on the battlefield'
  // Choosing for someone else (Tasigur: an opponent picks for its controller),
  // or from their zones (a search of target opponent's library — Extract).
  const whose = action.forPlayer === undefined ? 'your' : `${nameOf(action.forPlayer)}'s`
  // "All cards with that name": the graveyard's are found whatever is picked
  // (rule 701.23b).
  const also = action.alsoTaken && action.alsoTaken.length > 0
    ? ` — the ${action.alsoTaken.length} in the graveyard go too`
    : ''
  const from = action.forPlayer === undefined ? '' : ` from ${whose} ${zoneWord ?? 'cards'}`
  if (fromSideboard) {
    return action.destination === 'library-top'
      ? `Choose ${cards} from your sideboard to put on top of your library`
      : `Choose ${cards} from your sideboard to put into your hand`
  }
  switch (action.destination) {
    case 'hand':
      return `Choose ${cards} to put into ${whose} hand`
    case 'battlefield':
      return `Choose ${cards}${from} to put onto the battlefield${action.tapped === true ? ' tapped' : ''}${action.forPlayer === undefined ? '' : ' under your control'}`
    case 'graveyard':
      return `Choose ${cards} to put into ${whose} graveyard`
    case 'library-top':
      // A search puts what it finds on top, never "back" (Vampiric Tutor,
      // Goblin Recruiter's "any number of Goblin cards").
      if (action.search === true) {
        return action.max === 1
          ? `Choose ${cards} to put on top of ${whose} library`
          : `Choose ${cards} to put on top of ${whose} library in the order you pick: the first you pick goes on top`
      }
      // Only some of what's looked at goes back (Dimir Charm's "put one back").
      if (action.max < action.ids.length) return `Choose ${cards} to put back on top of ${whose} library`
      return 'Put them back on top in the order you pick: the first you pick goes on top'
    case 'library-bottom':
      // The order picked is the order they go: the last one picked ends up
      // on the very bottom.
      return action.order === true
        ? 'Put them on the bottom in the order you pick: the last you pick goes on the very bottom'
        : `Choose ${cards} to put on the bottom of ${whose} library, in order: the last you pick goes on the very bottom`
    case 'exile':
      // "Behold an Elf and exile it" (the Champions, rule 701.4a).
      return action.behold === true
        ? `Behold and exile ${cards} — from your hand or a permanent you control`
        : `Choose ${cards}${from} to exile${also}`
    case 'exile-playable':
      return `Choose ${cards} you may play`
    case 'exile-face-down':
      return `Choose ${cards}${from} to exile face down`
    case 'stay':
      // Knowledge Exploitation: the find is offered to cast where it is.
      return `Choose ${cards}${from}`
    case 'behold':
      // Behold (rule 701.4a): nothing moves — a hand card is revealed, a
      // permanent is just pointed at.
      return `Choose ${cards} to behold — reveal it from your hand or pick a permanent you control`
    case 'reveal':
      // "Reveal any number of green cards in your hand" (the Scents): they
      // stay in hand. A cost's "reveal a Kithkin card" / "reveal X white
      // cards" takes exactly that many.
      return action.min === action.max && action.max > 0
        ? `Choose ${cards} to reveal from your hand`
        : `Choose any number of cards to reveal from your hand`
    case 'discard':
      // "Look at target player's hand" (Glasses of Urza): nothing to pick.
      if (action.max === 0) return `Looking at ${whose} hand`
      // "You choose a card from it. That player discards that card" (Duress).
      return `Choose ${cards} from ${whose} hand for them to discard`
    case 'manifest':
      // Manifest dread (rule 701.62a): the rest go to the graveyard. A card
      // from a hand (Scroll of Fate) comes with the engine's own prompt.
      return `Manifest dread: choose ${cards} to put onto the battlefield face down as a 2/2 — the rest go to your graveyard`
    case 'cloak':
      // Rule 701.58a: Hide in Plain Sight's two of the top five.
      return `Choose ${cards} to cloak (put onto the battlefield face down as a 2/2 with ward {2}) — the rest go to the bottom of your library in a random order`
  }
}

/**
 * `zoneChoiceTitle` with what else the popup should say (the prompt review,
 * 2026-11-30): that it's a search ("Search your library: choose a card …"),
 * where the cards not picked go, the spell a cost is for, the card an opening
 * hand's exile is for (Gemstone Caverns), and that every card shown must be
 * taken where it is so. Players' seat ids in an engine prompt become names.
 */
function zoneChoiceTitleInFull(
  action: ZoneChoiceAction,
  base: string,
  nameOf: (player: PlayerId) => string,
  named: (text: string) => string,
  askedBy: string | null,
  costOf: string | null,
): string {
  if (action.prompt !== undefined) return named(base)
  let title = base
  const whose = action.forPlayer === undefined ? 'your' : `${nameOf(action.forPlayer)}'s`
  if (action.search === true && title.startsWith('Choose ')) title = `Search ${whose} library: c${title.slice(1)}`
  if (costOf !== null) title = `${title} to pay for ${costOf}`
  if (action.openingHand === true && action.destination === 'exile' && askedBy !== null) title = `${title} for ${askedBy}`
  const rest =
    action.leftover === 'hand'
      ? `into ${whose} hand`
      : action.leftover === 'graveyard'
        ? `into ${whose} graveyard`
        : action.leftover === 'bottom-random'
          ? `to the bottom of ${whose} library in a random order`
          : action.leftover === 'bottom-any-order'
            ? `to the bottom of ${whose} library`
            : action.leftover === 'exile'
              ? 'into exile'
              : null
  if (rest !== null && !/the rest|the other/.test(title) && action.max < action.ids.length) title = `${title} — the rest go ${rest}`
  // "Choose 2 of 2": nothing to choose but that they go.
  if (action.min === action.ids.length && action.eligible.length === action.ids.length && action.ids.length > 1 && action.order !== true) {
    title = `${title} (all of them)`
  }
  return title
}

/** Whether one board permanent is a legal proliferate choice right now. */
const eligibleToProliferate = (action: ProliferateAction, id: ObjectId): boolean =>
  action.eligible.some((t) => t.kind === 'object' && t.object === id)

interface Targeting {
  readonly kind: 'cast' | 'activate' | 'choose-targets'
  readonly source: ObjectId
  readonly abilityIndex: number
  readonly label: string
  readonly specs: readonly TargetSpec[]
  readonly options: readonly (readonly TargetRef[])[]
  /** One entry per slot filled so far; `null` is an optional slot the player
   * chose to skip ("up to one target creature"). */
  readonly picked: readonly (TargetRef | null)[]
  /** The cast or ability divides `total` among the targets from slot `slot`
   * on (rules 601.2d, 603.3d — Magma Opus, Dragonlord Atarka): asked once
   * they're chosen, before it goes out. */
  readonly divide?: {
    readonly total: number
    readonly slot: number
    readonly of?: string
    readonly x?: true
    readonly upTo?: true
    /** The total at each X (index X) — "X plus 1" (Meteor Shower). */
    readonly totalByX?: readonly number[]
  }
  /** How many of its cost's Phyrexian pips could be paid with 2 life each
   * (rule 107.4f): asked once the targets are in, before it goes out. */
  readonly phyrexianPips?: number
  /** How many must be: it takes all their life, mana being unable to. */
  readonly phyrexianLifeAtLeast?: number
  /** The other player asked to help pay (assist, rule 702.132a) — echoed
   * back like `kicked`. */
  readonly assist?: PlayerId
  /** The opponent named to choose some of its targets or its modes (rules
   * 601.2c, 700.2e) — echoed back like `assist`. */
  readonly otherChooser?: PlayerId
  /** The player a mana ability's "a player of your choice adds" names
   * (Victory Chimes) — one offer per player, echoed back. */
  readonly manaFor?: PlayerId
  /** New targets for a copy of a spell (Twincast, Shiko and Narset): the
   * target each slot has now, which a Keep button takes — it may not be on
   * the board to click any more. */
  readonly current?: readonly TargetRef[]
  /** What a relation among the targets reads — who controls one, its power
   * ("controlled by different players", "total power 10 or less") — off the
   * view the choice began on (`viewTargetFacts`). */
  readonly facts?: TargetFacts
  /** What some targets add to a spell's cost and how much more can be paid
   * (the cast offer's `targetTaxes`): a target past it isn't offered. */
  readonly targetTaxes?: CastAction['targetTaxes']
  /** The evidence each target adds to collect and how much the graveyard
   * holds (the cast offer's `targetEvidence` — Urgent Necropsy). */
  readonly targetEvidence?: CastAction['targetEvidence']
  /** An X spell's offer: with `xValue` chosen, a target is offered only
   * while that X stays payable with it (a taxed target lowers the most X, a
   * cost-reducing one may be what affords it — `maxXForTargets`). */
  readonly xCost?: CastAction['xCost']
  /** Chosen modes for a targeted modal spell (Phase 11 EG-2). */
  readonly modes?: readonly number[]
  /** The Flagbearers an opponent's Standard Bearer has this cast or
   * activation name one of, if able (the offer's `mustTargetOneOf`, rule
   * 601.2c): the last slot that could still take one offers only them
   * (`mustTargetHere`). Not echoed. */
  readonly mustTargetOneOf?: readonly ObjectId[]
  /** Chosen value for `{X}`, when casting an X spell. */
  readonly xValue?: number
  /** Permanent chosen to pay a "sacrifice a creature you control" ability cost. */
  readonly sacrifice?: ObjectId
  /** The other graveyard cards an escape cast exiles (rule 702.139a), picked
   * from the variant's `escapeExile` offer before any of this — see
   * `pendingEscape`. */
  readonly escapeExile?: readonly ObjectId[]
  /** The graveyard cards delve exiles (rule 702.66a), picked from the
   * variant's `delve` offer — see `pendingDelve`. */
  readonly delve?: readonly ObjectId[]
  /** Alternative casting permission (Phase 6) — flashback / escape / foretell. */
  readonly via?: CastVia
  /** Which face of a multi-face card is being cast (Phase 10). */
  readonly face?: number
  /** Casting this for its kicker cost (rule 702.33 — P8). The engine offers
   * kicked and unkicked as separate `cast-spell` actions; this just echoes
   * which one the player picked. */
  readonly kicked?: boolean
  /** How many times a multikicker is paid (rule 702.33c) — echoed like `kicked`. */
  readonly kickCount?: number
  /** A prototyped cast (rule 718) — echoed back like `kicked`. */
  readonly prototype?: boolean
  /** The keyword costs this cast pays beyond kicker — echoed back like `kicked`. */
  readonly keywordCosts?: KeywordCostsPaid
  /** Which emerge cost it pays, when it has more than one. */
  readonly emergeCost?: string
  /** The permanents whose optional "you may pay 2 life" this cast pays (the
   * Defilers) — echoed back like `kicked`. */
  readonly optionalLife?: readonly ObjectId[]
  /** Casting this for its evoke cost (rule 702.74) — echoed back like `kicked`,
   * with which evoke cost when it has more than one. */
  readonly evoke?: boolean
  readonly evokeCost?: string
  /** Casting this for its overload cost (rule 702.126) instead of its mana
   * cost — no targets are chosen for this variant. */
  readonly overload?: boolean
  /** Casting this for free under a `CardDefinition.freeCastIf` permission
   * instead of paying the mana cost. Targets are unchanged. */
  readonly free?: boolean
  /** The colour(s) picked for an "add one mana of any color" ability. The
   * engine lists one action per colour, so this just echoes which one. */
  readonly manaColors?: readonly ManaType[]
  /** Casting for the card's alternative cost (Sephara) — its own variant,
   * echoed back like `kicked`. */
  readonly altCost?: boolean
  /** Which alternative cost it pays, past the first, echoed back; and the
   * opponent it has gain the life (Invigorate), for the label. */
  readonly altCostIndex?: number
  readonly altCostGainer?: PlayerId
  /** The branch of a choice of additional costs this variant pays (Bitter
   * Triumph's "discard a card or pay 3 life"), echoed back. */
  readonly costOption?: number
  /** The graveyard card an ability's "exile … and pay its mana cost" names
   * (Back from the Brink), echoed back. */
  readonly costCard?: ObjectId
  /** The cards spliced onto this cast (rule 702.47) — echoed back like `kicked`. */
  readonly splice?: readonly ObjectId[]
  /** The graveyard permission this cast spends (Muldrotha's type, which
   * grantor), echoed back. */
  readonly graveyardGrant?: GraveyardGrant
  /** A "tap N untapped … you control" cost still to pick for, once the
   * targets are in — see `pendingTap`. */
  readonly tapCost?: TapCostOffer
  /** A harmonize cast's creature to tap (rule 702.180a), echoed back as the
   * cast's `tap`. */
  readonly tap?: readonly ObjectId[]
  /** A sneak cast's unblocked creature to return (rule 702.190a), echoed
   * back as the cast's `sneakReturn`. */
  readonly sneakReturn?: ObjectId
  /** A web-slinging cast's tapped creature to return (rule 702.188a),
   * echoed back as the cast's `webSlingingReturn`. */
  readonly webSlingingReturn?: ObjectId
  /** A convoke spell's creatures still to pick, once the targets are in —
   * see `pendingConvoke`. */
  readonly convokeOffer?: ConvokeOffer
  /** What may tap to pay a waterbend cost — a spell's or an ability's —
   * still to pick, once the targets are in — see `pendingWaterbend`. */
  readonly waterbendOffer?: WaterbendOffer
  /** How many distinct targets the cast is affordable with, under a "for
   * each target" cost (Hinata, Dawn-Crowned) — see `currentSlotOptions`. */
  readonly targetCount?: TargetCountRange
}

/** In a choice of one player (a `choose-modes` whose modes each name one —
 * "choose an opponent", a gift's opponent), the mode `pid`'s panel picks, so
 * the player is picked on the board as well as by the banner's buttons. */
function modePlayerIndex(
  action: ModesChoiceAction | undefined,
  mode: string,
  pid: PlayerId,
): number | null {
  if (mode !== 'choose-modes' || action === undefined || action.maxModes !== 1) return null
  const i = action.modePlayers?.indexOf(pid) ?? -1
  return i >= 0 ? i : null
}

/** "Boreal Elemental costs {2} more" for each taxed object the slot being
 * filled offers, so the player sees the price before clicking it. */
function targetTaxNotes(t: Targeting, nameOf: (id: ObjectId) => string): readonly string[] {
  // Why only some targets are lit: an opponent's Standard Bearer (rule 601.2c).
  const isRequired = mustTargetHere(t)
  const flagbearers =
    isRequired === null
      ? []
      : [...new Set(affordableSlotOptions(t).flatMap((ref) => (ref.kind === 'object' && isRequired(ref) ? [nameOf(ref.object)] : [])))]
  const required = flagbearers.length === 0 ? [] : [`must target ${flagbearers.join(' or ')} if able`]
  const taxes = t.targetTaxes?.taxes
  if (taxes === undefined || taxes.length === 0) return required
  const offered = currentSlotOptions(t)
  return [
    ...required,
    ...taxes
      .filter((tax) => tax.generic > 0 && offered.some((ref) => ref.kind === 'object' && ref.object === tax.object))
      .map((tax) => `${nameOf(tax.object)} costs {${tax.generic}} more`),
  ]
}

/** `options` less the targets that would price the spell out of reach: a
 * taxed one past what's left to pay, or, at the X already chosen, one that
 * leaves that X unpayable. The engine refuses those casts; never offering
 * them saves the player the refusal. */
function payableOptions(t: Targeting, options: readonly TargetRef[]): readonly TargetRef[] {
  const { targetTaxes, targetEvidence, xCost, xValue } = t
  const taxedX = xCost !== undefined && xValue !== undefined && (xCost.targetTaxes !== undefined || xCost.maxXUnreduced !== undefined)
  if (targetTaxes === undefined && targetEvidence === undefined && !taxedX) return options
  return options.filter((ref) => {
    const picked = [...t.picked, ref]
    if (taxedX && maxXForTargets(xCost, t.targetCount, picked) < xValue) return false
    return targetsWithinTaxes({ ...(taxedX ? {} : { targetTaxes }), targetEvidence }, picked)
  })
}

/**
 * The options for the slot being filled: what `slotOptions` allows ("another
 * target" leaves out what an earlier slot took), less any that would leave
 * the cast unaffordable. Under a "for each target" cost only some numbers of
 * distinct targets are payable (`targetCount`), so an option that takes the
 * count past the most, or leaves too few slots to reach the fewest, is out.
 */
function currentSlotOptions(t: Targeting): readonly TargetRef[] {
  const options = affordableSlotOptions(t)
  // An opponent's Standard Bearer: the last place that could still take a
  // Flagbearer offers only those (rule 601.2c) — inside an "any number of"
  // group, only once a single member is left to add.
  const isRequired = mustTargetHere(t)
  if (isRequired === null) return options
  const required = options.filter(isRequired)
  if (required.length === 0) return options
  if (!inTargetGroup(t)) return required
  const { slot, start } = nextTargetSlot(t.specs, t.picked)
  const room = groupBounds(t.specs[slot], t.picked).max - (t.picked.length - start)
  return room <= 1 ? required : options
}

/**
 * Under an opponent's Standard Bearer ("must choose at least one Flagbearer
 * on the battlefield if able", the offer's `mustTargetOneOf`, rule 601.2c),
 * the test for the permanents it asks for, when the place being filled is the
 * last that could take one: none picked yet, and no later slot offers one.
 * `null` when the requirement asks nothing of this place. The engine refuses
 * a choice that skips them while one fits, so the picker never offers it.
 */
function mustTargetHere(t: Targeting): ((ref: TargetRef) => boolean) | null {
  const required = t.mustTargetOneOf
  if (required === undefined || required.length === 0) return null
  const isRequired = (ref: TargetRef | null): boolean => ref?.kind === 'object' && required.includes(ref.object)
  if (t.picked.some(isRequired)) return null
  const { slot } = nextTargetSlot(t.specs, t.picked)
  if (slot >= t.specs.length) return null
  if (t.options.slice(slot + 1).some((options) => options.some(isRequired))) return null
  return isRequired
}

/** Whether the place being filled must take one of an opponent's
 * Flagbearers, and can (`mustTargetHere`): Skip and Done are then not
 * offered. */
function mustTakeRequiredHere(t: Targeting): boolean {
  const isRequired = mustTargetHere(t)
  return isRequired !== null && affordableSlotOptions(t).some(isRequired)
}

/** {@link currentSlotOptions} before an opponent's Standard Bearer narrows them. */
function affordableSlotOptions(t: Targeting): readonly TargetRef[] {
  const i = t.picked.length
  const options = payableOptions(t, slotOptions(t.specs, t.options, i, t.picked, t.facts))
  const range = t.targetCount
  if (range === undefined) return options
  // Inside an "any number of" group, the fewest is Done's to check
  // (`mayFinishGroup`): another member never takes the count away from it.
  if (inTargetGroup(t)) {
    return options.filter((ref) => rangeTargetCount([...t.picked, ref], range) <= range.max)
  }
  // A range of an X group's members (`from` — Spinning Wheel Kick): the
  // slots before the group are outside it.
  if (range.from !== undefined) return options
  const later = t.specs.length - nextTargetSlot(t.specs, t.picked).slot - 1
  return options.filter((ref) => {
    const n = distinctTargetCount([...t.picked, ref], range.copies)
    return n <= range.max && n + later >= range.min
  })
}

/** Who controls an object, its power and its mana value, as the view shows
 * them — a creature card's in a graveyard too — for a relation among
 * targets. */
const viewTargetFacts = (view: PlayerView): TargetFacts => ({
  controllerOf: (ref) => (ref.kind === 'object' ? view.objects[ref.object]?.controller : undefined),
  powerOf: (ref) => (ref.kind === 'object' ? (view.objects[ref.object]?.power ?? 0) : 0),
  manaValueOf: (ref) => {
    const cost = ref.kind === 'object' ? view.objects[ref.object]?.manaCost : null
    return cost === null || cost === undefined ? 0 : manaValue(parseManaCost(cost))
  },
  stackSize: (ref) =>
    ref.kind === 'object' && view.zones.battlefield.includes(ref.object)
      ? (view.objects[ref.object]?.stackCount ?? 1)
      : 1,
  // What the relations between targets read (equal toughness, different
  // names, a shared type, "attached to it"): without them every target legal
  // alone was offered, and a broken pair refused only when sent.
  toughnessOf: (ref) => (ref.kind === 'object' ? (view.objects[ref.object]?.toughness ?? 0) : 0),
  nameOf: (ref) => {
    const o = ref.kind === 'object' ? view.objects[ref.object] : undefined
    // The name it has now: a copy exception's, else a copy's, else its face's.
    return o === undefined ? '' : (o.name ?? o.copyOf ?? o.faceName)
  },
  shareTypes: (a, b, share) => {
    const one = a.kind === 'object' ? view.objects[a.object] : undefined
    const other = b.kind === 'object' ? view.objects[b.object] : undefined
    if (one === undefined || other === undefined) return false
    if (share.kind === 'card') {
      return one.types.some((t) => (share.among === undefined || share.among.includes(t)) && other.types.includes(t))
    }
    // The view's subtypes are the printed words: every creature type is a flag.
    const creatureTypes = (o: VisibleObject): readonly string[] =>
      o.everyCreatureType === true ? [...o.subtypes, EVERY_CREATURE_TYPE] : o.subtypes
    return shareACreatureType([creatureTypes(one), creatureTypes(other)])
  },
  // "Of the creature type of your choice" (Aphetto Dredging): a group's
  // members all of one creature type.
  creatureTypesOf: (ref) => {
    const o = ref.kind === 'object' ? view.objects[ref.object] : undefined
    if (o === undefined) return []
    return o.everyCreatureType === true ? [...o.subtypes, EVERY_CREATURE_TYPE] : o.subtypes
  },
  attachedTo: (ref) => {
    if (ref.kind !== 'object' || !view.zones.battlefield.includes(ref.object)) return undefined
    return view.objects[ref.object]?.attachedTo ?? undefined
  },
})

/** The most tokens of the stack `id` an "any number of" group could hold,
 * with its other members as picked: each counts against the group's limits
 * (`currentSlotOptions`), so this is the top of the stack's count menu. */
function mostOfStackInGroup(t: Targeting, id: ObjectId, size: number): number {
  const group = groupStartOf(t)
  const named = (r: TargetRef | null): boolean => r?.kind === 'object' && r.object === id
  let picked: readonly (TargetRef | null)[] = [...t.picked.slice(0, group), ...t.picked.slice(group).filter((r) => !named(r))]
  let most = 0
  while (most < size && currentSlotOptions({ ...t, picked }).some(named)) {
    picked = [...picked, { kind: 'object', object: id }]
    most += 1
  }
  return most
}

/** Where the members of the "any number of target …" group the next pick
 * goes into start in `picked`, or -1 when the next pick fills a plain slot.
 * A group is usually the last slot; one that isn't is ended by an empty
 * slot, Done's `null` (`nextTargetSlot`). */
function groupStartOf(t: Pick<Targeting, 'specs' | 'picked'>): number {
  const { slot, start } = nextTargetSlot(t.specs, t.picked)
  return slot < t.specs.length && anyNumberSlot([t.specs[slot]]) === 0 ? start : -1
}

/** Whether the next pick is another member of an "any number of target …"
 * group. */
function inTargetGroup(t: Pick<Targeting, 'specs' | 'picked'>): boolean {
  return groupStartOf(t) >= 0
}

/** Whether the group being filled is its list's last slot, so Done ends the
 * choice rather than moving on to the next slot. */
function inLastGroup(t: Pick<Targeting, 'specs' | 'picked'>): boolean {
  return nextTargetSlot(t.specs, t.picked).slot === t.specs.length - 1
}

/** Whether an "any number of" group may end with what's picked: at least
 * its fewest ("exile X target creatures" — Curse of the Swine, its specs
 * fixed at the X chosen), and the fewest distinct targets the cast allows. */
function mayFinishGroup(t: Targeting): boolean {
  const { slot, start } = nextTargetSlot(t.specs, t.picked)
  const spec = t.specs[slot]
  if (spec === undefined || anyNumberSlot([spec]) !== 0) return true
  if (t.picked.length - start < groupBounds(spec).min) return false
  // Not without the Flagbearer an opponent's Standard Bearer asks for.
  if (mustTakeRequiredHere(t)) return false
  // Only the last group ends the choice, which the fewest is judged at.
  const range = t.targetCount
  return range === undefined || slot < t.specs.length - 1 || rangeTargetCount(t.picked, range) >= range.min
}

/** The spec the next pick fills: the group's, once inside it. */
function currentSpec(t: Pick<Targeting, 'specs' | 'picked'>): TargetSpec | undefined {
  return t.specs[nextTargetSlot(t.specs, t.picked).slot]
}

/** Whether an optional slot may be skipped: not when the slots after it
 * could no longer reach the fewest distinct targets the cast is affordable
 * with. */
function maySkipSlot(t: Targeting): boolean {
  // An "up to one" slot left the last that could take the Flagbearer an
  // opponent's Standard Bearer asks for (rule 601.2c): not skipped.
  if (mustTakeRequiredHere(t)) return false
  const range = t.targetCount
  if (range === undefined || range.from !== undefined) return true
  const later = t.specs.length - nextTargetSlot(t.specs, t.picked).slot - 1
  return distinctTargetCount(t.picked, range.copies) + later >= range.min
}

/**
 * Whoever the engine is actually waiting on right now — a pending
 * declaration (attackers/blockers/discard/...) if there is one,
 * else the current priority holder. NOT the same as "my seat": each device
 * only ever represents one seat, so unlike the old hot-seat client, "my
 * seat" and "whoever must act" are frequently different players.
 */
function actingPlayer(view: PlayerView): PlayerId | null {
  if (view.answering !== undefined) return view.answering
  if (view.awaiting !== null) return view.awaiting.player
  return view.priority.active ? view.priority.holder : null
}

const AWAITING_LABEL: Record<NonNullable<PlayerView['awaiting']>['kind'], string> = {
  attackers: 'declare attackers',
  blockers: 'declare blockers',
  discard: 'discard',
  'choose-from-zone': 'look at cards',
  mulligan: 'decide on a mulligan',
  'commander-replacement': 'decide where their commander goes',
  'pay-life-for-untapped': 'decide on a shock land',
  'miracle-reveal': 'decide whether to reveal a card they drew',
  'reveal-for-untapped': 'decide on a reveal land',
  'choose-copy': 'choose what to copy',
  'choose-enchant': 'choose what an Aura enchants',
  'choose-permanent-or-player': 'choose a permanent or player',
  'legend-rule': 'choose which legend to keep',
  'order-triggers': 'order their triggers',
  'choose-creature-type': 'choose a creature type',
  'choose-card-name': 'choose a card name',
  'separate-piles': 'separate piles',
  'choose-pile': 'choose a pile',
  'choose-number': 'choose a number',
  'answer-shortcut': 'answer a loop shortcut',
  'replacement-order': 'choose which effect applies first',
  'put-sticker': 'put a sticker',
  'choose-modes': 'choose a mode',
  'choose-targets': 'choose targets',
  'cast-now': 'decide whether to cast a spell',
  'assign-combat-damage': 'assign combat damage',
  sacrifice: 'choose what to sacrifice',
  proliferate: 'choose what to proliferate',
  'split-mana': 'choose their mana',
  'time-travel': 'time travel',
  'remove-counters': 'remove counters',
  'choose-permanents': 'choose permanents',
  'enter-attacking': 'choose what their creatures attack',
  scry: 'scry',
  venture: 'venture into the dungeon',
}
/** What happens to a pile (rule 700.3), in words — "into the hand". */
const PILE_FATE_TEXT: Record<SeparatePilesAction['fates']['chosen'], string> = {
  hand: 'goes into the hand',
  graveyard: 'goes into the graveyard',
  exile: 'is exiled',
  battlefield: 'goes onto the battlefield',
  'library-bottom': 'goes on the bottom of the library in any order',
  lose: 'is lost',
  other: 'is affected',
  'turned-face-up': 'is turned face up',
  'cast-or-hand': 'lets a spell from it be cast free, and the rest go into the hand',
  'play-free': 'lets its lands be played and its spells be cast free',
  'can-attack': 'can attack this turn, and no other creature of theirs can',
}

/** "The chosen pile goes into the hand, the other into the graveyard" — "the
 * other piles each", of more than two. */
function pileFatesText(fates: SeparatePilesAction['fates'], piles = 2): string {
  return `the chosen pile ${PILE_FATE_TEXT[fates.chosen]}${
    fates.rest !== undefined ? `; the ${piles > 2 ? 'other piles each' : 'other'} ${PILE_FATE_TEXT[fates.rest]}` : ''
  }`
}

/** "Separate into **three** piles". */
const PILE_COUNT_WORDS: Readonly<Record<number, string>> = { 2: 'two', 3: 'three', 4: 'four' }

/** A colour named as a permanent enters ("As this Aura enters, choose a
 * color" — Flickering Ward, Utopia Sprawl) arrives as its letter. */
/** The five basic land types: a fixed menu of them is "choose a basic land
 * type" (Convincing Mirage as it enters, Tideshaper Mystic as it resolves). */
const BASIC_LAND_TYPES: ReadonlySet<string> = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'])
/** The card types a "choose a card type" offers, as the engine words them
 * (Serra's Emissary). */
const CARD_TYPE_WORDS: ReadonlySet<string> = new Set([
  'artifact', 'battle', 'creature', 'enchantment', 'instant', 'kindred', 'land', 'planeswalker', 'sorcery',
])

const COLOR_CHOICE_NAMES: Readonly<Record<string, string>> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
}
/** A sector for a creature (rule 704.5u — space sculptor): the "all" words
 * give a whole token stack that sector. */
const SECTOR_CHOICE_NAMES: Readonly<Record<string, string>> = {
  alpha: 'Alpha',
  beta: 'Beta',
  gamma: 'Gamma',
  'all alpha': 'All in Alpha',
  'all beta': 'All in Beta',
  'all gamma': 'All in Gamma',
}
/** A hand ability's button: its text up to its reminder or its effect, less
 * the part of the cost every such ability has (the card itself, discarded or
 * revealed) — "Ninjutsu {1}{U}", "Channel — {1}{G}". Short, as it's a pill
 * on a card's top edge: "…, Discard this card" ran past the card's sides
 * (the user, 2026-11-14). An ability with no keyword or ability word to name
 * it adds the start of its effect: Armus, Skin of Evil's pill read "{2}{B}"
 * and Elvish Spirit Guide's "Exile this card from your hand", saying nothing
 * of what either does (2026-11-24). The full text is the pill's tooltip. */
function handAbilityLabel(text: string): string {
  const head = text.split(' (')[0]
  const colon = head.indexOf(':')
  const cost = (colon < 0 ? head : head.slice(0, colon))
    .replace(/, (Discard|Reveal) this card( from your hand)?$/i, '')
    .replace(/^Exile this card from your hand$/i, 'Exile')
    .replace(/, Exile this card from your hand$/i, ', exile')
    .trim()
  if (colon < 0 || !/^(\{|Exile\b|Return |Sacrifice |Pay |Tap )/.test(cost)) return cost
  const effect = head.slice(colon + 1).trim().replace(/\.$/, '')
  const short = effect.length > 32 ? `${effect.slice(0, 30).replace(/\{[^}]*$/, '').trimEnd()}…` : effect
  return `${cost}: ${short}`
}


export default function App() {
  const game = useNetworkGame()
  // Music in a room's lobby too (the user, 2026-10-10), here rather than in
  // its two screens so moving from one to the other doesn't fade it; it
  // carries on into the game, whose own `useMusic` takes over.
  useMusic(game.status === 'choosing-seat' || game.status === 'waiting-for-players')
  // A dev build hangs the newest board, its seat and the log's last lines
  // (worked out only when read) on `window`, for e2e/run-check.mjs.
  const { view, seat, nameOf, seats } = game
  useEffect(() => {
    if (!import.meta.env.DEV) return
    /** The log's lines after event `seq`, the last `max` of them, each with
     * its own `seq`: what a step of the run added. */
    const logSince = (seq: number, max: number): { seq: number; text: string }[] => {
      if (!view) return []
      return view.events
        .filter((e) => e.seq > seq && !isDetailOnlyEvent(e))
        .slice(-max)
        .map((e) => ({
          seq: e.seq,
          text: describeEvent(
            e,
            (id, heldBy) =>
              logNameAt(view.publicStints, nameOf, id, e.seq, heldBy !== undefined && heldBy !== seat, abilitySourcesOf(view.events)),
            seats,
          ),
        }))
    }
    ;(window as Window & { deckblitzView?: unknown }).deckblitzView = {
      view,
      seat,
      get log() {
        return logSince(-1, 5).map((l) => l.text)
      },
      logSince,
    }
  }, [view, seat, nameOf, seats])

  // A replay opened from Settings takes the page until it's closed; the
  // room connection waits underneath, unused.
  const replayData = useOpenReplay()
  if (replayData !== null) {
    return <ReplayApp key={`${replayData.roomId}.${replayData.game}.${replayData.recordedAt}`} data={replayData} />
  }

  return (
    <>
      <AppScreen game={game} />
      {/* The tutorials' coach marks, over whichever screen is up. */}
      <CoachLayer page={coachPageOf(game.status)} />
      {/* A newer build is out: said here on the landing page and in a lobby,
          and by the Game menu once there's a board (`ui/newVersion.ts`). */}
      {coachPageOf(game.status) === 'game' ? null : <NewVersionNotice />}
    </>
  )
}

/** Which of the tutorials' pages a connection status is. Connecting and
 * reconnecting count as the game: the layer stays quiet over them, and picks
 * a saved tour up once the landing page or the lobby is actually there. */
function coachPageOf(status: NetworkGame['status']): PageId {
  switch (status) {
    case 'no-room':
    case 'room-not-found':
      return 'landing'
    case 'choosing-seat':
    case 'waiting-for-players':
      return 'lobby'
    default:
      return 'game'
  }
}

type ShownStatus = Exclude<NetworkGame['status'], 'connecting' | 'disconnected'>

/**
 * The screen for the connection's status. A connection lost after it was
 * made keeps the last screen up and usable, with a small mark in the corner
 * (`ConnectionMark`) and nothing over it (the user, 2026-11-21; a box over a
 * dimmed screen before that, a page of its own before 2026-10-20). What is
 * done meanwhile is kept and sent when the socket is back: a table's moves
 * by its copy (`NetworkGame.linkDown`), a waiting room's and the landing
 * page's by the hook; only a game the server holds can't take a move until
 * then. A first visit that never got through has no screen to keep.
 */
function AppScreen({ game }: { readonly game: NetworkGame }) {
  const [lastShown, setLastShown] = useState<ShownStatus | null>(null)
  const connected = game.status !== 'connecting' && game.status !== 'disconnected'
  // Remembered as it renders (React's "storing information from previous
  // renders"), so the first dimmed frame already has it.
  if (connected && lastShown !== game.status) setLastShown(game.status as ShownStatus)
  // A first visit bound for the landing page draws it while the socket
  // opens, rather than a "Connecting…" box (the user, 2026-11-14) — through
  // the same tree as the connected landing, so it isn't remounted when the
  // socket opens. Anything clicked on it before then waits for the socket.
  // Only the first try: once that fails, the retries keep the "Waiting for
  // the server…" box up rather than flicking back to the landing each time.
  const [landingFirst, setLandingFirst] = useState(opensOnLanding)
  if (landingFirst && game.status === 'disconnected') setLandingFirst(false)
  const opening = game.status === 'connecting' && lastShown === null && landingFirst
  const held = connected ? null : opening ? 'no-room' : lastShown

  if (!connected && held === null) {
    if (game.status === 'connecting') {
      // What the server said while this page waits to be let in (asked to
      // slow down after a run of reloads): the wait is otherwise unexplained.
      return (
        <CenteredScreen title="Connecting…">
          {game.notice ? <p className="muted">{game.notice.message}</p> : null}
        </CenteredScreen>
      )
    }
    // A first visit that never got through fails exactly like a mid-game
    // drop — `onerror` then `onclose` — but telling someone who has only just
    // arrived that they "lost the connection" is untrue and reads as though
    // they broke something. The retry loop behind it is the same.
    return (
      <CenteredScreen title="Waiting for the server…">
        <p className="muted">
          The room server isn't answering yet. Still trying — this page will
          carry on by itself once it comes up.
        </p>
        <button type="button" onClick={game.reconnect}>
          Retry now
        </button>
      </CenteredScreen>
    )
  }
  return (
    <>
      <StatusScreen game={game} status={connected ? (game.status as ShownStatus) : (held as ShownStatus)} />
      {game.linkDown ? (
        <ConnectionMark game={game} note="Your moves are kept and sent when you're back." />
      ) : connected || opening ? null : (
        <ConnectionMark
          game={game}
          note={held === 'playing' ? "The game carries on when you're back." : "What you change is sent when you're back."}
        />
      )}
    </>
  )
}

/** The small "Reconnecting…" mark in the corner of whatever screen is up
 * while the room server's connection is down: the page under it stays as it
 * was, and usable. */
function ConnectionMark({ game, note }: { readonly game: NetworkGame; readonly note: string }) {
  return (
    <div className="connection-mark" role="status" title={`Lost the connection to the room server; retrying automatically. ${note}`}>
      <span className="connection-mark-dot" aria-hidden="true" />
      <span className="connection-mark-text">Reconnecting…</span>
      <span className="connection-mark-note">{note}</span>
      <button type="button" className="link-button" onClick={game.reconnect} disabled={game.status === 'connecting'}>
        Retry now
      </button>
    </div>
  )
}

/** The screen for a connected status (or the last one, while reconnecting). */
function StatusScreen({ game, status }: { readonly game: NetworkGame; readonly status: ShownStatus }) {
  if (status === 'room-not-found') {
    return <LandingScreen game={game} notFound />
  }
  if (status === 'no-room') {
    return <LandingScreen game={game} />
  }
  if (status === 'choosing-seat') {
    return <SeatPickerScreen game={game} />
  }
  if (status === 'waiting-for-players') {
    return <WaitingForPlayersScreen game={game} />
  }
  // Keyed on the game, so a rematch starts the screen afresh: its playback
  // seeded from the new game's first frame rather than animating it as what
  // the old one did next, and none of the old game's panels left open. A
  // restart (rule 727 — Karn Liberated) is a new game in the same room, the
  // same way.
  return <GameScreen key={`${game.gameNumber}.${game.view?.restarts ?? 0}`} game={game} />
}

function CenteredScreen({
  title,
  children,
}: {
  readonly title: string
  readonly children?: ReactNode
}) {
  return (
    <div className="overlay">
      <div className="overlay-box">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

/** How long an error sits on screen before clearing itself. Long enough to
 * read a sentence twice; short enough that a rejected click doesn't leave a
 * red bar over the board for the rest of the turn. */
/** How long a toast (a refusal, the highroll's news) stays up. App.css's
 * `.toast` fades it out over the last half second. */
const TOAST_LINGER_MS = 6000

/**
 * A rejected action, as a toast floating over the board rather than a bar in
 * the layout. Rendered inside a `.toast-stack`.
 *
 * It used to take its own row in normal flow, which meant every refused click
 * shoved the whole table down a line and left the message there until someone
 * clicked it. Now it hovers above everything, fades out on its own after
 * {@link TOAST_LINGER_MS}, and is still dismissible by clicking it.
 *
 * The timer and the node are both keyed on `errorSeq` as well as the
 * message, so the same error twice in a row restarts the clock and replays
 * the fade, rather than inheriting whatever the first one had left.
 */
function ErrorLine({ game }: { readonly game: NetworkGame }) {
  const { error, errorSeq, clearError } = game
  useEffect(() => {
    if (!error) return
    const t = window.setTimeout(clearError, TOAST_LINGER_MS)
    return () => window.clearTimeout(t)
  }, [error, errorSeq, clearError])
  if (!error) return null
  return (
    <div
      key={errorSeq}
      className="toast bad"
      onClick={clearError}
      role="alert"
      title="Click to dismiss"
    >
      ⚠ {withNames(error, game.seats, game.nameOf)}
    </div>
  )
}

/**
 * Something the player is told that is nobody's mistake (`game.notice`): a
 * move of theirs at a table was taken back, because someone conceded in the
 * moment they made it. Without it the board would simply not be the one
 * their click made, with nothing to say why. A toast like an error's, in the
 * notices' colour and up for as long as the blitz's report, since it is to
 * be read and not just noticed. One marked `sticky` stays until it is
 * clicked: it says why this screen has stopped for good (the seat is now
 * played from another tab), which a player back at this tab a minute later
 * still needs to be told.
 */
function NoticeLine({ game }: { readonly game: NetworkGame }) {
  const { notice, clearNotice } = game
  useEffect(() => {
    if (!notice || notice.sticky === true) return
    const t = window.setTimeout(clearNotice, BLITZ_REPORT_LINGER_MS)
    return () => window.clearTimeout(t)
  }, [notice, clearNotice])
  if (!notice) return null
  // The seat is played from another tab or device now: the board under it
  // has stopped for good, and a table's copy would still take clicks the
  // server refuses. Veiled rather than toasted (2026-12-11), with the way
  // back on it: a reload asks for the seat by this tab's token again.
  if (notice.code === 'seat-moved') {
    // On <body>: the notices' stack is `translate`d, which would make it the
    // box a fixed veil covers.
    return createPortal(
      <div className="result-overlay seat-moved-veil" role="dialog" aria-label="Seat moved">
        <div className="result-box">
          <p className="result-kicker">Seat moved</p>
          <p>This seat is now being played in another tab or on another device.</p>
          <div className="result-actions">
            <button type="button" className="result-primary" onClick={() => window.location.reload()}>
              Play here
            </button>
            {/* Not `leaveRoom`: it frees the seat this tab's token holds and
                forgets the token, which the tab now playing holds too. */}
            <button type="button" onClick={() => window.location.assign('/')}>
              Main menu
            </button>
          </div>
        </div>
      </div>,
      document.body,
    )
  }
  return (
    <div
      key={notice.seq}
      className={`toast info ${notice.sticky === true ? 'toast-sticky' : 'toast-long'}`}
      onClick={clearNotice}
      role="status"
      title="Click to dismiss"
    >
      {withNames(notice.message, game.seats, game.nameOf)}
    </div>
  )
}

/** How many stand-ins a blitz's notice names before "and N more". */
const BLITZ_REPORT_SHOWN = 6

/** How long a blitz's notice stays up: twice a toast's, for a list to read.
 * App.css's `.toast-long` fades it over the last half second. */
const BLITZ_REPORT_LINGER_MS = 12000

/**
 * What a blitz changed in the pasted list — the stand-ins for cards the
 * engine doesn't have yet, and any card with none — over the board as the
 * game opens, since a player should know they're not playing exactly their
 * list. It clears itself after {@link BLITZ_REPORT_LINGER_MS}, or on a click;
 * it used to stay until clicked, over the top of the board (a bug report,
 * 2026-10-21).
 */
function BlitzReportToast({ report, onDismiss }: { readonly report: BlitzReport; readonly onDismiss: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDismiss, BLITZ_REPORT_LINGER_MS)
    return () => window.clearTimeout(t)
  }, [report, onDismiss])
  const { substituted, dropped, short } = report
  const shown = substituted.slice(0, BLITZ_REPORT_SHOWN)
  const more = substituted.length - shown.length
  const counts = [
    substituted.length > 0 ? `${substituted.length} stand-in${substituted.length === 1 ? '' : 's'}` : null,
    dropped.length > 0 ? `${dropped.length} card${dropped.length === 1 ? '' : 's'} left out` : null,
    short !== undefined ? `only ${short} of 100 cards` : null,
  ].filter((c) => c !== null)
  return (
    <div className="toast info toast-long blitz-report" role="status" onClick={onDismiss} title="Click to dismiss">
      <div>
        {report.deckName}: {counts.join(', ')}.
        {substituted.length > 0 || dropped.length > 0
          ? ' Save the deck from the Game menu to change them in the deck builder.'
          : ''}
      </div>
      {short !== undefined ? (
        <div className="blitz-report-list">A Commander deck is 100 cards: this one's library will run out early.</div>
      ) : null}
      {shown.length > 0 ? (
        <div className="blitz-report-list">
          {shown.map((s) => `${s.from} → ${s.to}`).join(' · ')}
          {more > 0 ? ` · and ${more} more` : ''}
        </div>
      ) : null}
      {dropped.length > 0 ? <div className="blitz-report-list">No match: {dropped.join(', ')}</div> : null}
    </div>
  )
}

/** Who won the highroll (or who the host picked to go first), as the same toast a refusal is (in the accent
 * colours rather than the error's): over the board while the opening hands
 * are decided, gone on its own after {@link TOAST_LINGER_MS} or on a click. */
/** " with Karn Liberated": what the game's latest restart (rule 727) was done
 * with, as its log event names it, for the new game's first-player toast. */
function restartedWith(events: readonly GameEvent[]): string {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]
    if (event.type === 'game-restarted') return ` with ${event.source}`
  }
  return ''
}

function HighrollToast({ onDismiss, children }: { readonly onDismiss: () => void; readonly children: ReactNode }) {
  useEffect(() => {
    const t = window.setTimeout(onDismiss, TOAST_LINGER_MS)
    return () => window.clearTimeout(t)
  }, [onDismiss])
  return (
    <div className="toast info" onClick={onDismiss} role="status" title="Click to dismiss">
      {children}
    </div>
  )
}

/**
 * The end of the game, as its own panel over the final board: who won and
 * how, and what next. It used to be one line in the bottom-right corner
 * ("Bob wins · last player remaining"), easy to miss after a concede, with
 * nowhere to go from it. The way on is the main menu, or a rematch in the
 * same room (`rematchOffer`): the host deals it, and everyone else is carried
 * into it, told meanwhile who they're waiting on.
 */
function GameResultPanel({
  view,
  seat,
  seats,
  onDismiss,
  offer,
  onRematch,
  rematchAsked,
  saveDeck,
  onBlitzAgain,
}: {
  readonly view: PlayerView
  readonly seat: PlayerId
  readonly seats: readonly SeatStatus[]
  readonly onDismiss: () => void
  readonly offer: RematchOffer | null
  readonly onRematch: () => void
  /** Asked, and neither dealt nor refused yet: one click deals one game. */
  readonly rematchAsked: boolean
  /** The pasted deck a blitz played, which it didn't save: offered here
   * (and in the Game menu). Null when there's none to offer. */
  readonly saveDeck: { readonly saved: boolean; readonly save: () => void } | null
  /** A blitz's "Blitz again": the same deck against three new bots. Null
   * outside a blitz, and for anyone but its host. */
  readonly onBlitzAgain: (() => void) | null
}) {
  useEscape(onDismiss)
  const { winner, reason } = view.result
  const headline = winner === null ? 'Draw' : winner === seat ? 'You win!' : `${playerLabel(winner, seats)} wins`
  const seatClass = winner !== null && view.turnOrder.includes(winner) ? seatClassOf(seatingOf(view), winner) : ''
  const stats = useMemo(() => gameStats(view), [view])
  return (
    <div className="result-overlay" onClick={onDismiss}>
      <div className="result-box" role="dialog" aria-label="Game over" onClick={(e) => e.stopPropagation()}>
        <p className="result-kicker">Game over</p>
        <h2 className={`result-headline ${seatClass}`}>{headline}</h2>
        <p className="muted">
          {reason ? `${reason[0].toUpperCase()}${reason.slice(1)} · ` : ''}
          {stats.rounds !== undefined ? `${stats.rounds} round${stats.rounds === 1 ? '' : 's'}, ` : ''}
          {stats.turns} turn{stats.turns === 1 ? '' : 's'}
        </p>
        {/* Each player's game, winner first (game/gameStats.ts). */}
        <table className="result-stats">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Result</th>
              <th scope="col">Life</th>
              <th scope="col" title="Damage dealt to other players">Damage dealt</th>
              <th scope="col" title="Damage dealt to this player">Damage taken</th>
              <th scope="col">Life gained</th>
              <th scope="col">Spells cast</th>
              <th scope="col" title="Not counting the opening hand">Cards drawn</th>
            </tr>
          </thead>
          <tbody>
            {stats.players.map((p) => (
              <tr key={p.player} className={p.player === winner ? 'is-winner' : undefined}>
                <th scope="row" className={`result-player ${seatClassOf(seatingOf(view), p.player)}`}>
                  {playerLabel(p.player, seats)}
                  {p.player === seat ? <span className="muted"> (you)</span> : null}
                </th>
                <td title={p.out ? `${p.out.reason} (turn ${p.out.turn})` : undefined}>
                  {p.player === winner
                    ? 'Winner'
                    : p.out
                      ? p.out.round !== undefined
                        ? `Out, round ${p.out.round}`
                        : `Out, turn ${p.out.turn}`
                      : '—'}
                </td>
                <td>{p.life}</td>
                <td>{p.damageDealt}</td>
                <td>{p.damageTaken}</td>
                <td>{p.lifeGained}</td>
                <td>{p.spellsCast}</td>
                <td>{p.cardsDrawn}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {offer?.kind === 'waiting' ? (
          <p className="muted result-waiting" role="status">
            Waiting for {offer.host === null ? 'the host' : playerLabel(offer.host, seats)} to rematch…
          </p>
        ) : null}
        <div className="result-actions">
          <button type="button" onClick={onDismiss}>
            View the board
          </button>
          <button
            type="button"
            className={offer?.kind === 'button' ? undefined : 'result-primary'}
            onClick={() => window.location.assign('/')}
          >
            Main menu
          </button>
          {saveDeck !== null ? (
            <button
              type="button"
              disabled={saveDeck.saved}
              title="Keep this deck in your decks, to edit in the deck builder or play again"
              onClick={saveDeck.save}
            >
              {saveDeck.saved ? 'Deck saved ✓' : 'Save deck'}
            </button>
          ) : null}
          {offer?.kind === 'button' ? (
            <button
              type="button"
              className={onBlitzAgain !== null ? 'result-two-line' : 'result-primary'}
              disabled={rematchAsked}
              onClick={onRematch}
            >
              {offer.label}
              {offer.detail !== undefined ? <span className="result-button-detail">{offer.detail}</span> : null}
            </button>
          ) : null}
          {onBlitzAgain !== null ? (
            <button type="button" className="result-primary result-two-line" disabled={rematchAsked} onClick={onBlitzAgain}>
              Blitz again
              <span className="result-button-detail">three new bots</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** How long the end-of-game tune is taken to last before its recording has
 * loaded (the defeat sting runs 3.7 seconds, the victory tune 5.4). */
const TUNE_FALLBACK_MS = 4000

/**
 * Who is making whose decisions, in the top strip: the one thing on a table
 * drawn from another player's seat (or of a hand gone quiet) that says why.
 */
function ControlNotice({
  view,
  seat,
  seats,
}: {
  readonly view: PlayerView
  readonly seat: PlayerId | null
  readonly seats: NetworkGame['seats']
}) {
  const control = view.playerControl ?? []
  const mine = control.find((c) => c.controller === seat)
  const overMe = control.find((c) => c.controlled === seat)
  const notice =
    mine !== undefined
      ? `You control ${playerLabel(mine.controlled, seats)}`
      : overMe !== undefined
        ? `${playerLabel(overMe.controller, seats)} controls you`
        : view.perspective !== undefined && view.perspective !== seat
          ? `You choose for ${playerLabel(view.perspective, seats)}`
          : control.length > 0
            ? `${playerLabel(control[0].controller, seats)} controls ${playerLabel(control[0].controlled, seats)}`
            : null
  return notice === null ? null : <span className="ts-control">{notice}</span>
}

/** Leaves the waiting room for the landing page, giving up my seat so the
 * table isn't left waiting on someone who has gone. */
function BackToMenu({ game }: { readonly game: NetworkGame }) {
  return (
    <button type="button" className="link-button seat-board-back" onClick={game.leaveRoom}>
      ← Main menu
    </button>
  )
}

function SeatPickerScreen({ game }: { readonly game: NetworkGame }) {
  const roomFull = game.seats.every((s) => s.claimed || s.isBot)
  return (
    <div className="overlay menu-overlay">
      <MenuBackdrop />
      <SeatBoard
        game={game}
        below={
          // A full table can still be watched: every hand hidden, nothing to
          // do (`spectate-room`). Under the seats (the user, 2026-12-10).
          roomFull ? (
            <p className="muted room-full">
              {/* A game under way has no seat to wait for: said so, where
                  "Room is full" read as a table that might still open up. */}
              {game.roomPending ? 'Room is full.' : 'This game is already under way.'}{' '}
              <button type="button" onClick={game.spectate}>
                Spectate
              </button>
            </p>
          ) : null
        }
      >
        <BackToMenu game={game} />
        <h2>Room {game.roomId ?? ''}</h2>
        {/* No "share this room code" line: arriving in a waiting room takes
            a seat at once (`SeatBoard`), so this screen shows there only
            for the frame until the server answers — the line flickered on
            every load (the user, 2026-11-15). Where it lasts (a game under
            way, a full table) there's nothing to share. */}
        {game.roomId !== null ? <InviteLink roomId={game.roomId} /> : null}
        <div className="toast-stack">
          {/* What the room tells this page that isn't a mistake of its own:
              its seat went to another tab, the server asked it to wait. */}
          <NoticeLine game={game} />
          <ErrorLine game={game} />
        </div>
      </SeatBoard>
      <CornerToolbar />
    </div>
  )
}

/** Shown once my own seat is claimed but the room's `Game` hasn't started
 * yet — see `ConnectionStatus`'s `waiting-for-players`. `SeatBoard`'s own
 * footer already reports the precise status (seats still open vs. everyone
 * in but not all readied up), so there's no separate line to duplicate it
 * here. */
function WaitingForPlayersScreen({ game }: { readonly game: NetworkGame }) {
  return (
    <div className="overlay menu-overlay">
      <MenuBackdrop />
      <SeatBoard game={game}>
        <BackToMenu game={game} />
        <h2>Room {game.roomId ?? ''}</h2>
        {game.spectating ? (
          <p className="muted">You're spectating: you'll watch the game when it starts, every hand hidden.</p>
        ) : null}
        {game.roomId !== null ? <InviteLink roomId={game.roomId} /> : null}
        <div className="toast-stack">
          <NoticeLine game={game} />
          <ErrorLine game={game} />
        </div>
      </SeatBoard>
      <CornerToolbar />
    </div>
  )
}

/**
 * Renders once `useNetworkGame` has a claimed seat and a pushed frame.
 *
 * Everything on screen is drawn from `shown` — the frame playback has
 * actually finished animating — not from the newest push. The two differ
 * for as long as an animation is running, and mixing them is what used to
 * put a card's arrival animation over a board that already had the card on
 * it. `game.view` is only for bookkeeping that has to be current, like
 * resolving a card name in the history popup.
 */
/**
 * A replay opened from Settings ("Watch a replay"): the game screen over the
 * replay's frames (`replay/useReplayGame.ts`), with its controls.
 */
function replayLastBoard(replay: ReplayControls): Omit<PlayerView, 'events'> {
  const log = replay.replay.frames[replay.index]!.log
  const frames = replay.replay.frames
  for (let i = frames.length - 1; i >= 0; i--) if (frames[i]!.log === log) return frames[i]!.board
  return frames[replay.index]!.board
}

function ReplayApp({ data }: { readonly data: ReplayData }) {
  const { game, controls } = useReplayGame(data)
  return <GameScreen key={`${game.gameNumber}.${game.view?.restarts ?? 0}`} game={game} replay={controls} />
}

/** Exported for the dev build's prompt gallery (`dev/PromptGallery.tsx`),
 * which draws a saved decision on it. */
export function GameScreen({ game, replay }: { readonly game: NetworkGame; readonly replay?: ReplayControls }) {
  const [showHistory, setShowHistory] = useState(false)
  const [showCapture, setShowCapture] = useState(false)
  const [dismissedHighroll, setDismissedHighroll] = useState(false)
  const dismissHighroll = useCallback(() => setDismissedHighroll(true), [])
  const closeHistory = useCallback(() => setShowHistory(false), [])
  // The end-of-game panel, put aside to look at the final board.
  const [resultDismissed, setResultDismissed] = useState(false)
  const dismissResult = useCallback(() => setResultDismissed(true), [])
  const showResult = useCallback(() => setResultDismissed(false), [])
  // The error count when the rematch was asked for: the button stays down
  // until the new game replaces this screen, or a refusal comes back.
  const [rematchAskedAt, setRematchAskedAt] = useState<number | null>(null)
  const { rematch, errorSeq } = game
  const askRematch = useCallback(() => {
    setRematchAskedAt(errorSeq)
    rematch()
  }, [rematch, errorSeq])
  useEscape(showHistory ? closeHistory : undefined)
  // One bus per screen, carrying each frame's cues from playback across to
  // the overlay layer (they're siblings — see AnimationLayer's own comment).
  const [bus] = useState(() => new AnimationBus())
  // Lives here rather than in `Table`, which remounts every frame: playing a
  // card would otherwise drop the hand tray shut under a cursor still resting
  // on it. Held in one object so `Table`'s prop identity is stable.
  const [handRaised, setHandRaised] = useState(false)
  // The full-hand grid. Lives up here for exactly the reason `handRaised`
  // does: `Table` remounts every frame, so grid state held down there would
  // close itself the moment anything happened — including the card you just
  // played from inside it.
  const [handGrid, setHandGrid] = useState(false)
  // The hand card a finger last tapped, on a touch device (`ui/touch.ts`):
  // drawn grown as a hovered one is, and played by a second tap. Up here as
  // `handRaised` is, or every frame would drop it.
  const [handPick, setHandPick] = useState<ObjectId | null>(null)
  // Whose dungeon map is open: here rather than in `Table`, so it stays open
  // across frames (`TableProps.dungeonView`).
  const [dungeonViewOf, setDungeonViewOf] = useState<PlayerId | null>(null)
  // The zone being browsed, for the same reason: held in `Table` it closed
  // whenever anything happened (an opponent's spell, a trigger).
  const [openZoneOf, setOpenZoneOf] = useState<OpenZone | null>(null)
  const hand = useMemo(
    () => ({ handRaised, setHandRaised, handGrid, setHandGrid, handPick, setHandPick }),
    [handRaised, handGrid, handPick],
  )
  // The permanent whose right-click menu is open (`Table`'s renderPrefMenu):
  // up here, or the frame a setting in it makes would close it.
  const [prefMenuOf, setPrefMenuOf] = useState<readonly ObjectId[] | null>(null)
  const prefMenu = useMemo(() => ({ of: prefMenuOf, setOf: setPrefMenuOf }), [prefMenuOf])
  // The order you've dragged your own permanents into, and the drag under
  // way. Up here so a frame arriving mid-drag doesn't drop the tile.
  const boardDrag = useBoardDrag(game.roomId)
  // A fast sweep across the hand fan fills in between the pointer's move
  // events, so every card it crossed rises (`ui/handSweep.ts`).
  useEffect(() => watchHandSweep(), [])
  // Called unconditionally (before the loading-guard below) per the rules of
  // hooks. `ackFrame` is what lets the server pace its bots against these
  // animations rather than racing ahead of them.
  // A replay is watched from its player's seat, their draws flying into the
  // hand, though nothing in it can be done.
  const shown = usePlayback(game.frame, bus, game.ackFrame, game.spectating && replay === undefined ? null : game.seat)
  const view = shown.view
  // The stack's card faded to show the board under it (Alt, or its eye tab).
  const stackSeeThrough = useStackSeeThrough(view?.zones.stack ?? [])
  // My seat, and the seat the table is drawn from: the same, unless I'm making
  // another player's decisions (rule 723, Master Warcraft). Then everything the
  // table does (the hand, the board, the actions naming a player) is theirs, and
  // the view has what they can see. Concession and the menus stay my own.
  const ownSeat = game.seat
  const seat = view?.perspective ?? ownSeat
  // The seats around me as the frame being *shown* has them, not the newest
  // one: a scenario builder can change how many players there are between
  // frames, and the table must only ask the board it's drawing about the
  // players on it.
  const opponents = useMemo(() => {
    if (view === null || seat === null) return game.opponents
    // Round the table, which a reversed turn order (Aeon Engine) doesn't move.
    const order = seatingOf(view)
    const i = order.indexOf(seat)
    return i < 0 ? game.opponents.filter((p) => order.includes(p)) : [...order.slice(i + 1), ...order.slice(0, i)]
  }, [view, seat, game.opponents])
  const botPlaying = game.seats.find((s) => s.player === ownSeat)?.isBot === true
  // "Your turn ended on its own", the first few times it does
  // (`game/turnPassedNotice.ts`): not for someone watching, a seat a bot has,
  // a lesson (the coach does the explaining) or a game that's over.
  const turnPassed = useTurnPassedNotice(
    view?.turn.number ?? null,
    view !== null && ownSeat !== null && view.turnOrder[view.turn.activePlayerIndex] === ownSeat,
    view !== null &&
      !game.spectating &&
      !botPlaying &&
      game.tutorial === null &&
      !view.result.over &&
      ownSeat !== null &&
      view.players[ownSeat]?.hasLost === false,
  )
  // My passing preferences live on this device and the server does the
  // passing: sent when the game screen opens and whenever they change.
  const passSettings = usePassSettings()
  const { sendPassSettings, status, spectating } = game
  useEffect(() => {
    // A spectator has no seat to pass for.
    if (status === 'playing' && !spectating) sendPassSettings(passSettings)
  }, [passSettings, sendPassSettings, status, spectating])
  // The winner hears a tune as the game ends: with the result panel, once the
  // last frame has played. Not someone watching.
  const won = view !== null && ownSeat !== null && !spectating && view.result.over && view.result.winner === ownSeat
  useEffect(() => {
    if (won) playSound('victory')
  }, [won])
  // And a loser a sting, the moment they're out: the game's end, or knocked
  // out of a table that plays on without them.
  const lost = view !== null && ownSeat !== null && !spectating && view.players[ownSeat]?.hasLost === true
  useEffect(() => {
    if (lost) playSound('defeat')
  }, [lost])
  // The operator's usage report hears of the game once as it begins and once
  // as it ends for me (`usage.ts`): not a spectator's, not the builder's.
  const humans = game.seats.filter((s) => !s.isBot).length
  useGameUsage({
    roomId: game.roomId,
    mode:
      view === null || ownSeat === null || spectating || game.builder !== null
        ? null
        : game.tutorial !== null
          ? 'tutorial'
          : humans <= 1
            ? 'solo'
            : 'multiplayer',
    players: game.seats.length,
    humans,
    turn: view?.turn.number ?? 0,
    over: view?.result.over === true,
    outcome: won ? 'won' : lost || (view?.result.over === true && view.result.winner !== null) ? 'lost' : view?.result.over === true ? 'draw' : null,
  })
  // Music through the game, fading out as it ends — or as I'm knocked out —
  // under the tune, and back in once the tune has played. Someone watching
  // hears no tune, and the music back after a short pause.
  const ended = view !== null && (view.result.over || lost)
  const tune = won ? 'victory' : lost ? 'defeat' : null
  const backAfterMs = !ended
    ? null
    : tune !== null && motionPrefs().soundVolume > 0
      ? (cueLengthMs(tune) ?? TUNE_FALLBACK_MS)
      : TUNE_FALLBACK_MS / 2
  useMusic(view !== null && !ended, backAfterMs)
  // What the table may act on: the mulligan stays up through a frame playing
  // out, its buttons locked (`locked` below) — see `tableActions`.
  const latestActions = game.frame?.actions ?? EMPTY_ACTIONS
  const actionsOnTable = useMemo(
    () => tableActions(shown.actions, latestActions, shown.busy, botPlaying),
    [shown.actions, latestActions, shown.busy, botPlaying],
  )
  // Its buttons stay live through another player's mulligan, which leaves the
  // viewer's own decision as it was (`mulliganLive`).
  const tableLocked = shown.busy && !mulliganLive(shown.actions, latestActions, shown.busy)
  // A tutorial room's lesson on the coach overlay: the card the frame on
  // screen carries (never a newer frame's, which would describe a board
  // that hasn't played out yet), its anchor found on that same board.
  const shownViewRef = useRef(view)
  useLayoutEffect(() => {
    shownViewRef.current = view
  }, [view])
  const anchorFor = useCallback(
    (anchor: string | undefined) => lessonAnchor(anchor, () => shownViewRef.current, seat),
    [seat],
  )
  const { tutorialNext, tutorialRetry } = game
  const lessonControls = useMemo<LessonControls>(
    () => ({
      next: tutorialNext,
      retry: tutorialRetry,
      // Out of the room the way the Game menu's "Leave the room" goes.
      exit: () => window.location.assign('/'),
      again: (lesson) => window.location.assign(lessonUrl(lesson)),
      realGame: () => window.location.assign(FIRST_GAME_URL),
    }),
    [tutorialNext, tutorialRetry],
  )
  useLessonCoach(spectating ? null : shown.tutorial, anchorFor, lessonControls)
  if (view === null || seat === null || opponents.length === 0) {
    return <CenteredScreen title="Loading…" />
  }
  const over = view.result.over
  const activeSeatClass = seatClassOf(seatingOf(view), view.activePlayer)
  const showHighroll = view.turn.number === 0 && !dismissedHighroll

  return (
    <div className={`app active-${activeSeatClass}`}>
      {/* One slim row replaces the old topbar + seat-banner + per-layout
          pinned PhaseTrack/TurnBanner — room code, whose-turn (spelled out),
          the step pips, who's actually waiting to act, and the menu, all in
          one place instead of stacked as separate banners. */}
      <header className="top-strip">
        <span className="ts-room">
          room {game.roomId}
          {replay !== undefined ? (
            <span className="ts-spectating"> · replay</span>
          ) : game.spectating ? (
            <span className="ts-spectating"> · spectating</span>
          ) : null}
          {/* A person's seat nobody is connected to can be taken over, on the
              seat screen (2026-12-11: a watcher was never offered it). */}
          {replay === undefined && game.spectating && !over && game.seats.some((s) => s.claimed && !s.online) ? (
            <button
              type="button"
              className="ts-take-seat"
              title="Nobody is connected to a player's seat. Open the seat screen to take it over."
              onClick={game.toSeatScreen}
            >
              take a seat
            </button>
          ) : null}
        </span>
        {/* A finished game has no turn or step: the strip says "Game over"
            alone, where it went on reading "Alice's turn · Precombat Main
            Phase" with M1 lit. */}
        {over ? null : <TurnBanner view={view} seats={game.seats} />}
        {over ? null : <PhaseTrack view={view} seat={seat} />}
        <ControlNotice view={view} seat={ownSeat} seats={game.seats} />
        <span className="ts-acting">
          {over
            ? 'Game over'
            : shown.busy
              ? 'Resolving…'
              : `${playerLabel(actingPlayer(view) ?? seat, game.seats)} to act`}
        </span>
        <div className="ts-menu">
          {/* The host can stop the bots to look at something, and let them
              go a move at a time; everyone else sees that they're stopped.
              Icons rather than words: the strip has no room to spare, and
              words here squeezed the phase track down to four steps at
              1366px. */}
          {game.isHost && game.seats.some((s) => s.isBot) && !over ? (
            <>
              {/* Left of the pause button, so its appearing on a pause doesn't
                  push that button along under the cursor (the menu is
                  right-anchored); the phase track's free space takes it. */}
              {game.botsPaused ? (
                <button
                  type="button"
                  className="ts-icon"
                  aria-label="Let the bots make one move"
                  title="Let the bots make one move"
                  onClick={game.stepBots}
                >
                  ⏭
                </button>
              ) : null}
              <button
                type="button"
                className={`ts-icon${game.botsPaused ? ' ts-paused' : ''}`}
                aria-pressed={game.botsPaused}
                aria-label={game.botsPaused ? 'Resume the bots' : 'Pause the bots'}
                title={game.botsPaused ? 'Resume the bots' : 'Pause the bots'}
                onClick={() => game.setBotsPaused(!game.botsPaused)}
              >
                {game.botsPaused ? '▶' : '⏸'}
              </button>

            </>
          ) : game.botsPaused ? (
            <span className="ts-paused-badge">Bots paused</span>
          ) : null}
          {/* The bots' speed is in Settings: only the host sets it, and only a
              table with bots needs it. */}
          <MotionControl
            botSpeed={
              game.isHost && game.seats.some((s) => s.isBot)
                ? { speed: game.botSpeed, onChange: game.setBotSpeed }
                : undefined
            }
          />
          <button type="button" data-tour="game-history" aria-expanded={showHistory} onClick={() => setShowHistory((open) => !open)}>
            History
          </button>
          {/* A developer's server only (`--capture`), and only its host. */}
          {game.captureEnabled && game.isHost ? (
            <button type="button" onClick={() => setShowCapture(true)}>
              Capture
            </button>
          ) : null}
          {/* A replay has nothing of a player's to do: its way out is its bar. */}
          {replay === undefined ? (
            <SeatMenu game={game} view={view} onShowResult={over && resultDismissed ? showResult : undefined} />
          ) : null}
        </div>
      </header>

      {replay !== undefined ? <ReplayBar controls={replay} /> : null}

      <div className="toast-stack">
        {game.stopped !== null ? (
          // Not dismissible and never gone: nothing can be played here now.
          <div className="toast bad" role="alert">
            ⚠ This game has stopped: the engine hit an error, and nothing more can be played in this room.{' '}
            <span className="muted">({game.stopped})</span>
          </div>
        ) : null}
        {game.blitzReport !== null ? <BlitzReportToast report={game.blitzReport} onDismiss={game.dismissBlitzReport} /> : null}
        {game.restarted && !game.isHost ? (
          <HighrollToast onDismiss={game.dismissRestarted}>
            {(() => {
              const host = game.seats.find((s) => s.isHost)
              return `${host ? playerLabel(host.player, game.seats) : 'The host'} restarted the game`
            })()}
          </HighrollToast>
        ) : null}
        {showHighroll ? (
          <HighrollToast onDismiss={dismissHighroll}>
            {(view.restarts ?? 0) > 0
              ? `${playerLabel(view.startingPlayer, game.seats)} restarted the game${restartedWith(view.events)} and goes first`
              : game.firstPlayerChosen
              ? `${playerLabel(view.startingPlayer, game.seats)} goes first, the host's pick`
              : (
                <>
                  <MarkerIcon marker="die" /> {playerLabel(view.startingPlayer, game.seats)} won the highroll and goes
                  first
                </>
              )}
          </HighrollToast>
        ) : null}
        {turnPassed.show ? (
          <HighrollToast onDismiss={turnPassed.dismiss}>
            Turn passed automatically: nothing to play. Set stops in Settings.
          </HighrollToast>
        ) : null}
        <NoticeLine game={game} />
        {/* Last: an error comes and goes, and above the notices that stay it
            pushed them down a line each time (the jitter sweep, 2026-10-10). */}
        <ErrorLine game={game} />
      </div>

      {/* A sibling of <Table>, not a child: Table remounts on every frame
          it's keyed on, which would tear down anything animating inside it.
          Its cues come off the bus, each carrying the board it belongs to. */}
      <AnimationLayer bus={bus} seat={seat} seats={game.seats} />

      <Table
        key={shown.revision}
        view={view}
        seat={seat}
        opponents={opponents}
        game={game}
        // Emptied while a frame is still playing out: those actions belong
        // to a board the player can't see yet, and taking one now would race
        // the animation showing how the game got there. The server holds its
        // bots to the same rule — see `ackFrame`.
        // And while a bot plays this seat (the seat menu's "Let a bot play
        // for me"), whose moves the server makes and whose answers it would
        // refuse from here. The mulligan alone stays up, locked (see
        // `tableActions`) — unless the frame is another player's mulligan,
        // which leaves this seat's own as it was (`mulliganLive`).
        actions={actionsOnTable}
        locked={tableLocked}
        hand={hand}
        prefMenu={prefMenu}
        lesson={spectating ? null : shown.tutorial}
        previousView={shown.previousView}
        answered={shown.answered}
        boardDrag={boardDrag}
        aims={bus.aims}
        dungeonView={{ of: dungeonViewOf, set: setDungeonViewOf }}
        zoneBrowse={{ of: openZoneOf, set: setOpenZoneOf }}
        stackSeeThrough={stackSeeThrough}
      />

      {showHistory ? (
        // A panel down the right edge, not a popup over the board: the log is
        // for reading beside the game it tells of (it was a full-screen box
        // you had to close to see the board). Nothing behind it is covered by
        // a scrim or blocked: Close, the History button or Escape puts it away.
        <div className="zone-viewer-overlay history-overlay">
          <div
            className="zone-viewer-box history-box"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="History"
          >
            <div className="zone-viewer-head">
              <h2>History</h2>
              {/* Here rather than as a ↺ in the top strip, which read as a
                  restart beside the Game menu's real one (the user,
                  2026-10-07): this is where a player comes having missed
                  something. It closes the log, so the board is in view. */}
              <button
                type="button"
                disabled={shown.busy || !shown.replayable}
                title="Play the last update's animations again"
                onClick={() => {
                  setShowHistory(false)
                  shown.replay()
                }}
              >
                Replay last move
              </button>
              <button type="button" onClick={() => setShowHistory(false)}>
                Close
              </button>
            </div>
            <EventLog
              events={replay?.log ?? view.events}
              nameAt={((abilities, stints, nameOf) => (id: ObjectId, seq: number, heldBy?: PlayerId) =>
                logNameAt(stints, nameOf, id, seq, heldBy !== undefined && heldBy !== game.seat, abilities))(
                abilitySourcesOf(replay?.log ?? view.events),
                // A replay's History lists the whole game: its names are as
                // the game's last board has them, which has seen the most.
                replay === undefined ? view.publicStints : replayLastBoard(replay).publicStints,
                replay === undefined ? game.nameOf : (id: ObjectId) => {
                  const named = game.nameOf(id)
                  return named !== id ? named : nameInView(replayLastBoard(replay) as PlayerView, id)
                },
              )}
              seats={game.seats}
              roomId={game.roomId}
              printingOf={printingSeen}
              exportable={replay === undefined}
              {...(replay !== undefined ? { upTo: replay.upTo } : {})}
              onSelect={(event) => {
                // A replay goes to the move: the board as that entry left it.
                if (replay !== undefined) {
                  replay.pause()
                  replay.seekEvent(event.seq)
                  return
                }
                // The board is in view beside the panel: point the entry's
                // cards and players out on it — or, for a card since gone to
                // a graveyard or exile, in that zone.
                highlightEvent(event, (id) => {
                  const o = view.objects[id]
                  return o === undefined ? undefined : { zone: o.zone, owner: o.owner }
                })
              }}
              onSelectCard={(id, event) => {
                // A name in the entry: that card, wherever it is now, and
                // the entry as a whole only when it can't be found (an
                // ability that has left the stack).
                const locate = (each: ObjectId) => {
                  const o = view.objects[each]
                  return o === undefined ? undefined : { zone: o.zone, owner: o.owner }
                }
                if (highlightObject(id, locate) === 0) highlightEvent(event, locate)
              }}
            />
          </div>
        </div>
      ) : null}

      {over && !resultDismissed ? (
        <GameResultPanel
          view={view}
          seat={ownSeat ?? seat}
          seats={game.seats}
          onDismiss={dismissResult}
          offer={rematchOffer({
            canRematch: game.canRematch,
            isHost: game.isHost,
            blitz: game.blitzRoom,
            seats: game.seats,
          })}
          onRematch={askRematch}
          rematchAsked={rematchAskedAt === game.errorSeq}
          saveDeck={game.blitzDeck !== null ? { saved: game.blitzDeckSaved, save: game.saveBlitzDeck } : null}
          onBlitzAgain={game.isHost ? game.blitzAgain : null}
        />
      ) : null}

      {showCapture ? <CapturePanel game={game} onClose={() => setShowCapture(false)} /> : null}
      {BuilderPanel !== null && game.builder !== null ? (
        <Suspense fallback={null}>
          <BuilderPanel game={game} />
        </Suspense>
      ) : null}
    </div>
  )
}

/** The scenario builder's drawer: a dev build only. In a production build
 * `import.meta.env.DEV` is `false`, so the import is dead code and the
 * builder isn't in the bundle at all. */
const BuilderPanel = import.meta.env.DEV ? lazy(() => import('./builder/BuilderPanel.tsx')) : null

interface TableProps {
  readonly view: PlayerView
  readonly seat: PlayerId
  readonly opponents: readonly PlayerId[]
  readonly game: NetworkGame
  /** `usePlayback`'s held-back list, matching the held-back `view` above
   * — never `game.actions` directly, which is already ahead of what's drawn
   * on screen (see GameScreen's own comment). */
  readonly actions: readonly LegalAction[]
  /** A frame is still playing out: what `actions` holds anyway (the
   * mulligan) is shown but can't be answered yet. */
  readonly locked: boolean
  /** The lesson this game is, if it is one: what its card leaves open beyond
   * `actions`, and whether it's about the hand. */
  readonly lesson: TutorialInfo | null
  /** The peekable hand tray's raised state, owned by `GameScreen` so it
   * survives this component's per-frame remount. */
  readonly hand: {
    readonly handRaised: boolean
    readonly setHandRaised: (raised: boolean) => void
    /** Whether the whole hand is open as a wrapped grid — the way to pick a
     * card out of a hand too big to fan (see `HAND_GRID_THRESHOLD`). */
    readonly handGrid: boolean
    readonly setHandGrid: (open: boolean) => void
    /** The hand card last tapped on a touch device, shown grown: a tap has
     * no hover, so the first tap on a card reads it and the second plays it
     * (`tapHandCard`). Always null with a mouse. */
    readonly handPick: ObjectId | null
    readonly setHandPick: (card: ObjectId | null) => void
  }
  /** The permanent whose right-click menu is open, owned by `GameScreen` so
   * it stays open across the frames its settings make. */
  readonly prefMenu: {
    /** The tile's permanents (a folded land stack is several). */
    readonly of: readonly ObjectId[] | null
    readonly setOf: (ids: readonly ObjectId[] | null) => void
  }
  /** The board shown before this one: what `Stack` needs to animate only its
   * new arrivals, and `ArrowLayer` only its new arrows. */
  readonly previousView: PlayerView | null
  /** A later frame is playing over this board, so its pending decision has
   * been answered (`Playback.answered`): the stack draws no "prompted by". */
  readonly answered: boolean
  /** Your own permanents' dragged order and the drag in progress, owned by
   * `GameScreen` so a drag survives this component's per-frame remount. */
  readonly boardDrag: BoardDragControls
  /** What is resolving over this board while a frame's first half plays on
   * it, for the targeted marks (`aim`) and `ArrowLayer` (owned by the
   * animation bus, which outlives this component's per-frame remount). */
  readonly aims: ResolveAims
  /** Whose dungeon map is open (their progress chip), or nobody's — owned by
   * `GameScreen`, so the map stays open as frames land (it closed on every
   * one, and a venture's marker could never be seen moving). */
  readonly dungeonView: { readonly of: PlayerId | null; readonly set: (of: PlayerId | null) => void }
  /** The zone being browsed (a graveyard, exile, …), or none — owned by
   * `GameScreen` for the same reason, so it stays open while frames land. */
  readonly zoneBrowse: { readonly of: OpenZone | null; readonly set: (of: OpenZone | null) => void }
  /** The stack faded to show the board under it — owned by `GameScreen`, so
   * a pinned tab outlasts the frames landing while it's up. */
  readonly stackSeeThrough: StackSeeThrough
}

/**
 * Everything interactive. Keyed on the parent's played-back revision, so
 * every in-progress selection resets in step with the board the player can
 * see, not with every raw network push (see usePlayback). State that should
 * *not* reset per frame — the hand tray being raised — lives in `GameScreen`
 * and arrives through props.
 */
function Table({
  view,
  seat,
  opponents,
  game,
  actions,
  locked,
  lesson,
  hand,
  prefMenu,
  previousView,
  answered,
  boardDrag,
  aims,
  dungeonView,
  zoneBrowse,
  stackSeeThrough,
}: TableProps) {

  const [targeting, setTargeting] = useState<Targeting | null>(null)
  // Whether the collapsed hand tray (priority mode only -- see .hand-strip's
  // peekable variant) is raised. Hover/focus raises it; a two-zone hitbox
  // (a small .hand-trigger vs. the whole peekable strip) means raising it
  // needs less precision than keeping it raised does, so idle mouse movement
  // doesn't summon it but browsing it tolerates real cursor drift.
  //
  // Owned by `GameScreen`, not by this component: `Table` remounts on every
  // frame it's keyed on, and a local `useState` here dropped the hand back
  // into its tray the instant you played a card -- out from under a cursor
  // that was still sitting on it, mid-reach for the next one.
  const { handRaised, setHandRaised, handGrid, setHandGrid, handPick, setHandPick } = hand
  // A touch device (`ui/touch.ts`): the tray is raised and lowered by its own
  // button, never by where the pointer is, and a hand card is read by one tap
  // and played by the next. Nothing below changes for a mouse.
  const touch = useTouch()
  // Measured (not guessed) hand-row layout, recomputed whenever the row's
  // real rendered width changes (viewport resize, peekable<->in-flow mode
  // switch) or the hand's card count changes -- see HAND_CARD_GAP's comment.
  const handRowRef = useRef<HTMLDivElement>(null)
  const [handCardGap, setHandCardGap] = useState(HAND_CARD_GAP)
  // Per-player board elements (keyed by seat, since up to 4 boards each need
  // independent handling), each with its tiles sized to fill the height its
  // quadrant gives it.
  // A Map + shared observers rather than one ref/effect per player, since
  // `renderBoard` runs in a loop/JSX map and hooks can't be called
  // conditionally or a variable number of times per render. See
  // `registerBoardEl`/`recomputeBoardMiniW` below.
  const boardElsRef = useRef<Map<PlayerId, HTMLDivElement>>(new Map())
  const boardResizeObserverRef = useRef<ResizeObserver | null>(null)
  const boardMutationObserverRef = useRef<MutationObserver | null>(null)
  // Set while an `{X}` cost is being chosen, before target selection — for an
  // X spell (`CastAction`) or an X activated ability (`AbilityAction`, EG-3).
  const [pendingX, setPendingX] = useState<
    | ({
        readonly action: CastAction | AbilityAction | TurnFaceUpAction | SuspendAction
        readonly value: number
      } & CastPicks)
    | null
  >(null)
  // Set while a targeted modal spell's modes are being chosen (Phase 11 EG-2),
  // before target selection.
  const [pendingModes, setPendingModes] = useState<
    | ({
        readonly cast: CastAction
        readonly picked: readonly number[]
      } & CastPicks)
    | null
  >(null)
  // Set while choosing which creature to sacrifice for an ability's cost.
  const [pendingSac, setPendingSac] = useState<AbilityAction | CastAction | null>(null)
  /** An escape cast waiting on which other graveyard cards it exiles (rule
   * 702.139a), asked in a `ZoneViewer` before its modes / X / targets.
   * `sacrifice` is an additional cost already picked, if it had one. */
  const [pendingEscape, setPendingEscape] = useState<
    | ({
        readonly cast: CastAction
        readonly offer: NonNullable<CastAction['escapeExile']>
      } & Pick<CastPicks, 'sacrifice'>)
    | null
  >(null)
  /** A delve cast waiting on which graveyard cards it exiles (rule 702.66a),
   * asked in a `ZoneViewer` after any escape choice and before modes / X /
   * targets, carrying the costs already picked. */
  const [pendingDelve, setPendingDelve] = useState<
    | ({
        readonly cast: CastAction
        readonly offer: NonNullable<CastAction['delve']>
        /** An {X} spell's X, chosen first: its range is the offer's
         * `byX` at that X, and targeting carries on from here. */
        readonly xValue?: number
      } & Omit<CastPicks, 'delve'>)
    | null
  >(null)
  const [selectedSource, setSelectedSource] = useState<ObjectId | null>(null)
  // The offer hovered for a payment preview (`pay-preview`): a card in hand
  // or an item in a menu (`item`, which a warning is said for). Here, not in
  // `GameScreen`: a new frame brings new offers.
  const [payHover, setPayHover] = useState<{ readonly legal: LegalAction; readonly item: string } | null>(null)
  /**
   * The pointer onto an offer (`legal`) or off it (`null`). Its preview shows
   * as soon as the room has answered for it (`payPreviewOf`, kept until the
   * game changes); one not yet asked for is asked at once, alone, and then
   * `alongside` it (the rest of the hand, the rest of a menu) in one request,
   * so the next card the pointer reaches is already known and a sweep across
   * the hand asks the room twice, not once a card. Nothing is asked twice.
   */
  const hoverPay = useCallback(
    (legal: LegalAction | null | undefined, item = '', alongside: readonly LegalAction[] = []) => {
      if (legal === null || legal === undefined || touch) {
        setPayHover(null)
        return
      }
      setPayHover({ legal, item })
      game.askPayPreviews([legal])
      game.askPayPreviews(alongside)
    },
    [game, touch],
  )
  const payShown = payHover === null ? null : (game.payPreviewOf(payHover.legal) ?? null)
  // The viewer's standing preferences for their permanents (the right-click
  // menu), by permanent.
  const myPrefs = new Map((view.myPermanentPreferences ?? []).map((p) => [p.object, p]))
  /** What paying for the hovered `item` would tap that the viewer protects
   * from the auto-payer, said as a warning; `null` where nothing is. */
  const protectedWarning = (item: string): string | null => {
    if (payShown === null || payHover?.item !== item) return null
    const names = payShown.sources
      .filter((id) => myPrefs.get(id)?.protectFromAutoPay === true)
      .map((id) => game.nameOf(id))
    return names.length === 0 ? null : `Taps ${names.join(', ')}, which you protect from auto-pay`
  }
  // What a spell or ability on the stack is aimed at, marked on the board:
  // the top of the stack's targets, or those of the entry the pointer is on
  // (Stack's `onFocusEntry`). A bot's Swords to Plowshares shows what it's
  // about to exile before anyone lets it resolve, instead of in the History.
  // While a frame plays out over this board, whatever resolves in it is
  // marked instead, and an entry that has resolved is marked no more
  // (`aimedEntry`; the bus's `aims`, played by usePlayback).
  const [stackFocus, setStackFocus] = useState<ObjectId | null>(null)
  const resolve = useResolveState(aims)
  const aimId: ObjectId | null = useMemo(
    () => aimedEntry(view.zones.stack, stackFocus, resolve),
    [view, stackFocus, resolve],
  )
  const aim = useMemo(() => {
    const id = aimId
    const source = id === null ? undefined : view.objects[id]
    const targets = source?.targets ?? []
    if (source === undefined || targets.length === 0) return null
    const by =
      source.kind === 'ability'
        ? `${(source.sourceObjectId ? view.objects[source.sourceObjectId]?.cardName : undefined) ?? source.cardName}'s ability`
        : source.cardName
    return {
      by,
      objects: new Set(targets.flatMap((t) => (t.kind === 'object' ? [t.object] : []))),
      players: new Set(targets.flatMap((t) => (t.kind === 'player' ? [t.player] : []))),
    }
  }, [view, aimId])
  // Attacker -> chosen defender. A creature that must attack (rule 508.1d)
  // and has only one defender it may attack starts out assigned to it, as a
  // click on it would; one with a choice waits for the player to make it.
  const [attackAssignments, setAttackAssignments] = useState<
    Record<string, PlayerId | ObjectId>
  >(() => {
    const raw = actions.find((a): a is AttackAction => a.kind === 'declare-attackers')
    // In members, as the bar works (game/stackMembers.ts).
    const offer = raw
      ? expandAttackOffer(raw, (id) => view.objects[id]?.stackCount ?? 1).offer
      : undefined
    const start: Record<string, PlayerId | ObjectId> = {}
    for (const id of offer?.mustAttack ?? []) {
      const defenders = offer?.defendersFor[id] ?? []
      if (defenders.length === 1) start[id] = defenders[0]
    }
    return start
  })
  /**
   * Attackers picked but not yet pointed at anyone — the pending group.
   *
   * Declaring an attack is two facts, not one: *which* creatures attack, and
   * *who each one attacks*. At two players the second is free (there is one
   * opponent), which is why this used to be a single focused attacker and a
   * one-button "attack with all". At three or four it is the whole decision,
   * and a button that sends every creature at `defendersFor(id)[0]` is
   * picking an opponent for you at random.
   *
   * So: click creatures to build this group, click a player or planeswalker
   * to send the group there. A creature with only one legal defender skips
   * the group entirely and is assigned on click, which keeps a two-player
   * board at one click per attacker exactly as before.
   */
  const [attackPicks, setAttackPicks] = useState<readonly ObjectId[]>([])
  /**
   * Bands declared with the attack (rule 702.22c), each a list of attacking
   * objects (a token stack's whole entry joins as one). `bandDraft` is the
   * band being built — while it isn't null, a click on an attacking creature
   * adds or drops it instead of taking it out of the attack. Which bands are
   * legal is the engine's call (`combat/banding.ts`): a refusal comes back
   * as the error banner, as any declaration's does.
   */
  const [attackBands, setAttackBands] = useState<readonly (readonly ObjectId[])[]>([])
  const [bandDraft, setBandDraft] = useState<readonly ObjectId[] | null>(null)
  const [blockAssign, setBlockAssign] = useState<Record<string, ObjectId>>({})
  // The further attackers a creature that can block additional creatures
  // blocks beside its `blockAssign` one (the offer's `maxBlocks`), by blocker.
  const [blockExtra, setBlockExtra] = useState<Record<string, ObjectId[]>>({})
  // How many blockers share each token of an attacking token stack, by
  // attacker (`stackMembers.ts`'s `PerToken`; 1 when absent), and which
  // stack's popup is open to set it (`renderBlockSplitMenu`).
  const [blockPerToken, setBlockPerToken] = useState<Record<string, number>>({})
  const [blockSplit, setBlockSplit] = useState<ObjectId | null>(null)
  const [blockFocus, setBlockFocus] = useState<ObjectId | null>(null)
  const [discardPicks, setDiscardPicks] = useState<readonly ObjectId[]>([])
  const [revealPick, setRevealPick] = useState<ObjectId | null>(null)
  const [bottomPicks, setBottomPicks] = useState<readonly ObjectId[]>([])
  // Per-blocker combat-damage amounts (EG-4a), in the offer's order: null
  // until the player edits one, meaning the engine's standard split.
  const [damagePicks, setDamagePicks] = useState<readonly number[] | null>(null)
  const [modePicks, setModePicks] = useState<readonly number[]>([])
  // The X typed for a "you may pay {X}" / "any amount of {E}" (the offer's
  // `xCost`): null until edited, meaning the most it may be.
  const [modeX, setModeX] = useState<number | null>(null)
  // "Same for all" ticked on a trigger's choice among modes (the offer's
  // `sameForAll`): the answer goes for its identical triggers too.
  const [modesForAll, setModesForAll] = useState(false)
  const [sacrificePicks, setSacrificePicks] = useState<readonly ObjectId[]>([])
  const [permanentPicks, setPermanentPicks] = useState<readonly ObjectId[]>([])
  // Separating permanents on the board: the pile each has been put into so
  // far (one not listed is in the last pile), and the pile a click puts one
  // into — always the first with two piles; chosen with three (Whims of the
  // Fates).
  const [pileOf, setPileOf] = useState<Readonly<Record<ObjectId, number>>>({})
  const [pileBrush, setPileBrush] = useState(0)
  /** A cast or activation whose targets are in, waiting on which permanents
   * its "tap N untapped … you control" cost taps (rule 601.2h — costs are
   * paid last). `picks` names a stack once per token. */
  const [pendingTap, setPendingTap] = useState<{
    readonly action: Action
    readonly offer: TapCostOffer
    readonly picks: readonly ObjectId[]
  } | null>(null)
  /** A convoke spell whose targets are in, waiting on which creatures help
   * pay for it (rule 702.51) — none at all is paying with mana. The engine
   * works out what each one pays. */
  // A cast whose targets are in, waiting on how its divided damage is split
  // among them (Magma Opus). `shares` follows `targets`; `resume` carries the
  // cast on from there — convoke, a tap cost, or straight out.
  const [pendingDivision, setPendingDivision] = useState<{
    readonly total: number
    /** What's divided — damage, or "+1/+1 counters" (`divide.of`). */
    readonly of: string
    /** "Distribute **up to** that many" (Lathiel): less than all may go out. */
    readonly upTo?: boolean
    readonly targets: readonly TargetRef[]
    readonly shares: readonly number[]
    /** What the button that answers does: a trigger's counters aren't cast. */
    readonly verb: 'Cast' | 'Activate' | 'Confirm'
    readonly resume: (division: readonly number[]) => void
  } | null>(null)
  // A cast or ability whose targets are in, waiting on how many of its
  // Phyrexian pips the player pays with life (rule 107.4f).
  const [pendingPhyrexian, setPendingPhyrexian] = useState<{
    readonly pips: number
    readonly atLeast: number
    readonly resume: (life: number) => void
  } | null>(null)
  const [pendingConvoke, setPendingConvoke] = useState<{
    readonly action: Action
    readonly offer: ConvokeOffer
    readonly picks: readonly ObjectId[]
  } | null>(null)
  /** A spell or ability with a waterbend cost whose targets (and X) are in,
   * waiting on which artifacts and creatures tap to pay for it (rule
   * 701.67a): up to `max`, each paying {1}; none at all is paying with mana.
   * `least` is how many the mana can't do without — the offer's proof at
   * this X, which `picks` starts from. A stack is named once per token. */
  const [pendingWaterbend, setPendingWaterbend] = useState<{
    readonly action: Action
    readonly offer: WaterbendOffer
    readonly max: number
    readonly least: number
    readonly picks: readonly ObjectId[]
  } | null>(null)
  /** The token stack whose "how many of these?" menu is open, if any. */
  const [stackMenu, setStackMenu] = useState<ObjectId | null>(null)
  // A tile of several attackers clicked while declaring attacks: the popup
  // that sets how many of them attack each defender (`renderAttackSplitMenu`).
  // `anchor` is the tile's id, `members` every creature it stands for.
  const [attackSplit, setAttackSplit] = useState<{
    readonly anchor: ObjectId
    readonly members: readonly ObjectId[]
  } | null>(null)
  // Proliferate picks are `TargetRef`s, not ids: rule 701.34 lets you choose
  // players as well as permanents (a player with energy, poison or experience
  // counters).
  const [proliferatePicks, setProliferatePicks] = useState<readonly TargetRef[]>([])
  // "N mana in any combination of …": how many of each colour so far.
  // Cleared once sent, so the next split starts from nothing.
  const [manaSplit, setManaSplit] = useState<Readonly<Record<string, number>>>({})
  // A mana ability activated by hand whose split is the player's to pick
  // (`manaSplit` on the offer: "X mana in any combination" with too many
  // splits to list), asked in the same strip as the engine's own.
  const [pendingManaSplit, setPendingManaSplit] = useState<AbilityAction | null>(null)
  // Time travel's answer as it's built: +1 or -1 per object, absent = neither;
  // and which way a click on a permanent goes.
  const [timeTravelPicks, setTimeTravelPicks] = useState<Readonly<Record<string, 1 | -1>>>({})
  const [timeTravelBrush, setTimeTravelBrush] = useState<1 | -1>(1)
  // How many of each kind come off each object, keyed `${object}|${kind}`.
  const [counterPicks, setCounterPicks] = useState<Readonly<Record<string, number>>>({})
  // Whose dungeon map is open (their progress chip), or nobody's.
  const { of: dungeonViewOf, set: setDungeonViewOf } = dungeonView
  const { of: openZoneOf, set: setZoneView } = zoneBrowse
  // A forced-decision popup (choose-from-zone, scry/surveil, the creature-type
  // picker) hidden via its "View board" button so the board can be read before
  // answering. The way back is a "Show choices" button in the decision strip.
  // Table remounts per frame, but no frame arrives while the game waits on
  // this seat's answer, so this outlives exactly the decision it belongs to.
  const [decisionCollapsed, setDecisionCollapsed] = useState(false)
  // The card picked from a `cast-now` offer of several (or of cards looked
  // at first — the top of a library), whose ways to cast it the decision
  // strip then offers. Per frame, like `decisionCollapsed`.
  const [castNowPick, setCastNowPick] = useState<ObjectId | null>(null)
  // The same for the popup a graveyard or exile target is picked from, by the
  // slot it was hidden for (`zoneTargetKey`): the next slot, or a targeting
  // backed out of and begun again, starts shown.
  const [zoneTargetHidden, setZoneTargetHidden] = useState<string | null>(null)

  // --- classify the legal actions ------------------------------------
  const landByCard = useMemo(() => {
    const m = new Map<ObjectId, LandAction>()
    for (const a of actions) if (a.kind === 'play-land') m.set(a.card, a)
    return m
  }, [actions])
  const castByCard = useMemo(() => {
    const m = new Map<ObjectId, CastAction>()
    // First entry wins: a kickable spell is enumerated unkicked then kicked
    // (P8), and this map backs the "just cast it" shortcuts, which mean the
    // plain cast. The per-variant buttons come from `playFacesByCard`.
    for (const a of actions) if (a.kind === 'cast-spell' && !m.has(a.card)) m.set(a.card, a)
    return m
  }, [actions])
  // Card definitions by name, for a hand card drawn as the one face it can
  // be played as (`playableFaceOf`); its `OtherFace` asks for the shards.
  const faceLookup = useCardData()
  /** Every playable face of a card (a multi-face card has 2+). */
  const playFacesByCard = useMemo(() => {
    const m = new Map<ObjectId, (CastAction | LandAction)[]>()
    for (const a of actions) {
      if (a.kind !== 'cast-spell' && a.kind !== 'play-land') continue
      const list = m.get(a.card) ?? []
      list.push(a)
      m.set(a.card, list)
    }
    return m
  }, [actions])
  const suspendByCard = useMemo(() => {
    const m = new Map<ObjectId, SuspendAction>()
    for (const a of actions) if (a.kind === 'suspend') m.set(a.card, a)
    return m
  }, [actions])
  const cycleByCard = useMemo(() => {
    const m = new Map<ObjectId, CycleAction>()
    for (const a of actions) if (a.kind === 'cycle') m.set(a.card, a)
    return m
  }, [actions])
  const foretellByCard = useMemo(() => {
    const m = new Map<ObjectId, ForetellAction>()
    for (const a of actions) if (a.kind === 'foretell') m.set(a.card, a)
    return m
  }, [actions])
  // "You may discard this card any time you could cast an instant" (Circling
  // Vultures, rule 116.2e): a Discard button, as Foretell's.
  const discardAtWillByCard = useMemo(() => {
    const m = new Map<ObjectId, DiscardAtWillAction>()
    for (const a of actions) if (a.kind === 'discard-at-will') m.set(a.card, a)
    return m
  }, [actions])
  // One offer per plot cost: a card's own and one a static gives it
  // (Fblthp, Lost on the Range's top card) are each a button.
  const plotByCard = useMemo(() => {
    const m = new Map<ObjectId, PlotAction[]>()
    for (const a of actions) if (a.kind === 'plot') m.set(a.card, [...(m.get(a.card) ?? []), a])
    return m
  }, [actions])
  const plotButtons = (id: ObjectId, plots: readonly PlotAction[]) =>
    plots.map((plot) => (
      <button
        key={plot.cost}
        type="button"
        onClick={() =>
          askLifeThen(plot, (life) =>
            game.dispatch({
              type: 'plot',
              player: seat,
              card: id,
              ...(plots.length > 1 ? { cost: plot.cost } : {}),
              ...life,
            }),
          )
        }
      >
        Plot <Symbols text={plot.cost} />
      </button>
    ))
  // A revealed companion that can go into the hand (rule 116.2g): offered on
  // the card in its own popup (your panel's "companion" link, lit while you
  // can), not as a button of its own that comes and goes with your mana.
  const takeCompanion = useMemo(() => {
    for (const a of actions) if (a.kind === 'take-companion') return a
    return undefined
  }, [actions])
  // A delayed ability you may pay to stop ("unless they pay {2} before that
  // step", rule 116.2c — Sabertooth Cobra): on your own panel, since its
  // source may well be gone.
  const delayedPayments = useMemo(
    () => actions.filter((a): a is Extract<LegalAction, { kind: 'pay-delayed-deadline' }> => a.kind === 'pay-delayed-deadline'),
    [actions],
  )
  // A cost you may pay any time you could cast an instant this turn
  // (Guardian Angel's {1}, rule 116.2c): on your own panel too.
  const anyTimePayments = useMemo(
    () => actions.filter((a): a is Extract<LegalAction, { kind: 'pay-any-time' }> => a.kind === 'pay-any-time'),
    [actions],
  )
  // A mana ability you have rather than a permanent (Channel's "pay 1 life:
  // add {C}", rule 605.3a): on your own panel too, for the same reason.
  const heldManaAbilities = useMemo(
    () => actions.filter((a): a is Extract<LegalAction, { kind: 'player-mana-ability' }> => a.kind === 'player-mana-ability'),
    [actions],
  )
  // A face-down permanent that can be turned face up (rule 701.40b): the
  // offer sits in the permanent's own ability menu, as its abilities do.
  // A Room's locked doors that can be unlocked (rule 709.5e): a special
  // action, offered in the Room's own ability menu, as turning face up is.
  const unlockBySource = useMemo(() => {
    const m = new Map<ObjectId, Extract<LegalAction, { kind: 'unlock-door' }>[]>()
    for (const a of actions) {
      if (a.kind !== 'unlock-door') continue
      m.set(a.permanent, [...(m.get(a.permanent) ?? []), a])
    }
    return m
  }, [actions])
  // A prepared permanent's copy of its prepare spell (rule 722.3c), cast
  // from exile: offered in the permanent's own ability menu, since the copy
  // belongs to it (`VisibleObject.preparedBy`).
  const preparedCastsBySource = useMemo(() => {
    const m = new Map<ObjectId, CastAction[]>()
    for (const a of actions) {
      if (a.kind !== 'cast-spell') continue
      const by = view.objects[a.card]?.preparedBy
      if (by === undefined) continue
      m.set(by, [...(m.get(by) ?? []), a])
    }
    return m
  }, [actions, view.objects])
  // A Licid's Aura effect its player may end (rule 116.2c): a special
  // action, offered in the Aura's own ability menu.
  const licidEndBySource = useMemo(() => {
    const m = new Map<ObjectId, Extract<LegalAction, { kind: 'end-licid-effect' }>>()
    for (const a of actions) if (a.kind === 'end-licid-effect') m.set(a.permanent, a)
    return m
  }, [actions])
  // A permanent's effect this seat may pay to ignore until end of turn (Leonin
  // Arbiter): a special action, offered in that permanent's menu, whoever's it is.
  const ignoreEffectBySource = useMemo(() => {
    const m = new Map<ObjectId, Extract<LegalAction, { kind: 'ignore-static-effect' }>>()
    for (const a of actions) if (a.kind === 'ignore-static-effect') m.set(a.permanent, a)
    return m
  }, [actions])
  // Every way to turn each face-down permanent face up: its mana cost, its
  // morph or disguise cost, or both (a manifested card with morph).
  const faceUpBySource = useMemo(() => {
    const m = new Map<ObjectId, Extract<LegalAction, { kind: 'turn-face-up' }>[]>()
    for (const a of actions) if (a.kind === 'turn-face-up') m.set(a.permanent, [...(m.get(a.permanent) ?? []), a])
    return m
  }, [actions])
  // One of each set of interchangeable "{T}: Add {W}"s (`abilityMenu.ts`).
  const abilitiesBySource = useMemo(() => abilitiesBySourceOf(actions), [actions])
  // Each player's latest choice, for the "chose …" on their panel's name row
  // (`ui/latestChoice.ts`), named as the History panel names it.
  // `Table` remounts every frame, so the scan of the whole log for ability
  // sources waits until a choice actually names something.
  const choices = useMemo(() => {
    let abilities: ReturnType<typeof abilitySourcesOf> | undefined
    return latestChoices(
      view.events,
      (id, seq) =>
        logNameAt(view.publicStints, game.nameOf, id, seq, false, (abilities ??= abilitySourcesOf(view.events))),
      game.seats,
      (id) => view.objects[id]?.controller,
    )
  }, [view.events, view.publicStints, view.objects, game.nameOf, game.seats])
  // What a hand card can't do right now, and why (`Game.unavailableHandAbilities`):
  // greyed pills beside the ones on offer. A player left a game holding
  // Colossal Skyturtle with one channel ability missing, their graveyard
  // empty and nothing saying so (2026-11-24).
  const unavailableBySource = useMemo(() => {
    const m = new Map<ObjectId, UnavailableAbility[]>()
    for (const u of view.unavailableHandAbilities ?? []) m.set(u.source, [...(m.get(u.source) ?? []), u])
    return m
  }, [view.unavailableHandAbilities])

  // The offer with each compacted token stack as one member per token
  // (game/stackMembers.ts): the bar picks and counts creatures, and
  // `confirmAttackers` folds the members back into counted entries.
  //
  // Creatures put onto the battlefield attacking, with a choice of what each
  // attacks (rule 508.4 — the `enter-attacking` decision), are answered with
  // the same bar: its offer, reshaped as an attack in which every one of them
  // must be sent somewhere (`mustAttack`), and `confirmAttackers` sends the
  // answer as that decision's instead.
  const enterAttackingAction = actions.find(
    (a): a is EnterAttackingAction => a.kind === 'enter-attacking',
  )
  const rawAttackAction = useMemo((): AttackAction | undefined => {
    const declared = actions.find((a): a is AttackAction => a.kind === 'declare-attackers')
    if (declared !== undefined || enterAttackingAction === undefined) return declared
    const ids = enterAttackingAction.creatures.map((c) => c.object)
    const defenders = [...new Set(enterAttackingAction.creatures.flatMap((c) => c.options))]
    return {
      kind: 'declare-attackers',
      eligible: ids,
      defenders,
      defendersFor: Object.fromEntries(enterAttackingAction.creatures.map((c) => [c.object, c.options])),
      mustAttack: ids,
    }
  }, [actions, enterAttackingAction])
  const attackExpansion = useMemo(
    () =>
      rawAttackAction
        ? expandAttackOffer(rawAttackAction, (id) => view.objects[id]?.stackCount ?? 1)
        : null,
    [rawAttackAction, view],
  )
  const attackAction = attackExpansion?.offer
  // Which defenders *this* attacker may legally be sent at. Not the same as
  // `attackAction.defenders`, which is the union across every attacker: a
  // goaded creature has to attack someone other than its goader when it can
  // (rule 701.15b), and picking from the union builds a declaration the
  // server rejects.
  const defendersFor = useCallback(
    (attacker: ObjectId): readonly (PlayerId | ObjectId)[] =>
      attackAction?.defendersFor[attacker] ?? [],
    [attackAction],
  )
  /**
   * May the pending group be pointed at this defender?
   *
   * **All of them or none** — a defender every selected creature may legally
   * attack. Assigning just the ones that can and leaving the rest behind
   * would quietly split an attack the player thought they were sending one
   * way, which is the same silent split the old "Attack with all" button
   * caused by sending each creature at its own `defendersFor(id)[0]`.
   *
   * The check is **per attacker, never off the offer's `defenders` union** —
   * that union says who may be attacked *at all*, and a declaration built
   * from it is one the engine refuses (both `actions.ts` and
   * `decisions/attackers.ts` warn about exactly this, and a refusal surfaces
   * as a red error banner rather than a partial attack). Goad (rule 701.15b)
   * and Vow of Duty are what make the legal set differ per creature.
   */
  const canSendPicksAt = useCallback(
    (defender: PlayerId | ObjectId): boolean =>
      attackPicks.length > 0 &&
      attackPicks.every((p) => defendersFor(p).includes(defender)),
    [attackPicks, defendersFor],
  )
  const sendPicksAt = useCallback(
    (defender: PlayerId | ObjectId) => {
      if (!canSendPicksAt(defender)) return
      // Two plain updaters rather than one nested inside the other: a
      // `setState` updater has to stay pure (see the note on `setTargeting`).
      setAttackAssignments((cur) => ({
        ...cur,
        ...Object.fromEntries(attackPicks.map((p) => [p, defender])),
      }))
      setAttackPicks([])
    },
    [attackPicks, canSendPicksAt],
  )
  // As with attacks: a compacted stack blocks as its members, one per token.
  const rawBlockAction = actions.find(
    (a): a is BlockAction => a.kind === 'declare-blockers',
  )
  const blockExpansion = useMemo(
    () => (rawBlockAction ? expandBlockOffer(rawBlockAction) : null),
    [rawBlockAction],
  )
  const blockAction = blockExpansion?.offer
  /** The members of whichever combat declaration is being built. */
  const stackMembers: Members = useMemo(
    () => attackExpansion?.members ?? blockExpansion?.members ?? new Map(),
    [attackExpansion, blockExpansion],
  )
  /** Every member of the board tile an id is drawn in — several when
   * identical tokens fold into one (`computeBoardEntries`), itself alone
   * otherwise. The block bar counts and spreads blocks over a whole tile. */
  const tileMembers = useMemo(() => {
    const out = new Map<ObjectId, readonly ObjectId[]>()
    for (const pid of view.turnOrder) {
      for (const entry of computeBoardEntries(view, pid)) {
        // A compacted stack's members are members of its tile too.
        const members = expandIds(entry.ids, stackMembers)
        for (const id of members) out.set(id, members)
        for (const id of entry.ids) out.set(id, members)
      }
    }
    return out
  }, [view, stackMembers])
  const tileOf = useCallback(
    (id: ObjectId): readonly ObjectId[] => tileMembers.get(id) ?? [id],
    [tileMembers],
  )
  const discardAction = actions.find(
    (a): a is DiscardAction => a.kind === 'discard',
  )
  const zoneChoiceAction = actions.find(
    (a): a is ZoneChoiceAction => a.kind === 'choose-from-zone',
  )
  // How many players' libraries the choice's cards are in: more than one is
  // a search of several at once (Jace, Architect of Thought's −8).
  const zoneChoiceLibraries =
    zoneChoiceAction === undefined
      ? 0
      : new Set(
          zoneChoiceAction.ids.flatMap((id) => {
            const card = view.objects[id]
            return card?.zone === 'library' ? [card.owner] : []
          }),
        ).size
  const mulliganAction = actions.find(
    (a): a is MulliganAction => a.kind === 'mulligan',
  )
  // Any card with the ability: they all replace the same hand (rule 103.5b).
  const mulliganAbility = actions.find(
    (a): a is MulliganAbilityAction => a.kind === 'mulligan-hand-ability',
  )
  const bottomAction = actions.find(
    (a): a is BottomAction => a.kind === 'put-on-bottom',
  )
  const commanderChoiceAction = actions.find(
    (a): a is CommanderChoiceAction => a.kind === 'commander-replacement',
  )
  const shockChoiceAction = actions.find(
    (a): a is ShockChoiceAction => a.kind === 'pay-life-for-untapped',
  )
  const miracleChoiceAction = actions.find(
    (a): a is MiracleChoiceAction => a.kind === 'miracle-reveal',
  )
  const revealChoiceAction = actions.find(
    (a): a is RevealChoiceAction => a.kind === 'reveal-for-untapped',
  )
  const copyChoiceAction = actions.find(
    (a): a is CopyChoiceAction => a.kind === 'choose-copy',
  )
  const enchantAction = actions.find(
    (a): a is EnchantChoiceAction => a.kind === 'choose-enchant',
  )
  const permanentOrPlayerAction = actions.find(
    (a): a is PermanentOrPlayerAction => a.kind === 'choose-permanent-or-player',
  )
  const legendAction = actions.find((a): a is LegendRuleAction => a.kind === 'legend-rule')
  const triggerOrderAction = actions.find((a): a is TriggerOrderAction => a.kind === 'order-triggers')
  const cardNameChoiceAction = actions.find(
    (a): a is CardNameChoiceAction => a.kind === 'choose-card-name',
  )
  const creatureTypeChoiceAction = actions.find(
    (a): a is CreatureTypeChoiceAction => a.kind === 'choose-creature-type',
  )
  const modesChoiceAction = actions.find(
    (a): a is ModesChoiceAction => a.kind === 'choose-modes',
  )
  const sacrificeAction = actions.find(
    (a): a is SacrificeAction => a.kind === 'sacrifice',
  )
  const choosePermanentsAction = actions.find(
    (a): a is ChoosePermanentsAction => a.kind === 'choose-permanents',
  )
  const separatePilesAction = actions.find((a): a is SeparatePilesAction => a.kind === 'separate-piles')
  const choosePileAction = actions.find((a): a is ChoosePileAction => a.kind === 'choose-pile')
  const chooseNumberAction = actions.find((a): a is ChooseNumberAction => a.kind === 'choose-number')
  const shortcutAnswerAction = actions.find((a): a is ShortcutAnswerAction => a.kind === 'answer-shortcut')
  // The marked loop come round (rule 732.2a): offered in a priority window.
  const proposeShortcutAction = actions.find((a): a is ProposeShortcutAction => a.kind === 'propose-shortcut')
  const replacementOrderAction = actions.find((a): a is ReplacementOrderAction => a.kind === 'replacement-order')
  const stickerAction = actions.find((a): a is StickerAction => a.kind === 'put-sticker')
  /** "_____ Goblin — a sticker on it", "Stiltstrider — a sticker on Grizzly Bears". */
  const stickerTitle = (a: StickerAction): string =>
    `${game.nameOf(a.source)} — a sticker on ${a.object === a.source ? 'it' : game.nameOf(a.object)}`
  // Piles of permanents (Liliana of the Veil) are made and shown on the
  // board; piles of cards (Fact or Fiction) in a popup.
  const pilesOnBoard = useMemo(() => {
    const objects = separatePilesAction?.objects ?? choosePileAction?.piles.flat() ?? []
    return objects.length > 0 && objects.every((id) => view.objects[id]?.zone === 'battlefield')
  }, [separatePilesAction, choosePileAction, view.objects])
  // How many piles: two, or the offer's `pileCount` (three for Whims of the
  // Fates); a permanent not yet moved is in the last.
  const pileCount = Math.max(2, separatePilesAction?.pileCount ?? choosePileAction?.piles.length ?? 2)
  const lastPile = pileCount - 1
  const pileIndexOf = useCallback((id: ObjectId): number => pileOf[id] ?? lastPile, [pileOf, lastPile])
  const pilesFaceDown = (separatePilesAction ?? choosePileAction)?.faceDown
  const pileLabels: readonly string[] =
    pilesFaceDown === true
      ? ['Pile 1 (face down)', 'Pile 2 (face up)']
      : pilesFaceDown === 'both'
        ? ['Pile 1 (face down)', 'Pile 2 (face down)']
        : Array.from({ length: pileCount }, (_, i) => `Pile ${i + 1}`)
  const proliferateAction = actions.find(
    (a): a is ProliferateAction => a.kind === 'proliferate',
  )
  const splitManaAction = actions.find((a): a is SplitManaAction => a.kind === 'split-mana')
  // The split to ask: the engine's, or a hand activation's (`pendingManaSplit`).
  const manaSplitAsk = splitManaAction ?? pendingManaSplit?.manaSplit
  const timeTravelAction = actions.find((a): a is TimeTravelAction => a.kind === 'time-travel')
  const removeCountersAction = actions.find((a): a is RemoveCountersAction => a.kind === 'remove-counters')
  const ventureAction = actions.find((a): a is VentureAction => a.kind === 'venture')
  const scryAction = actions.find((a): a is ScryAction => a.kind === 'scry')
  const castNowAction = actions.find((a): a is CastNowAction => a.kind === 'cast-now')
  // "You may cast a spell from your hand" and the like: more than one card on
  // offer, or cards to look at first, so the card is picked from a popup.
  const castNowPicking =
    castNowAction !== undefined && (castNowAction.cards.length > 1 || castNowAction.looked !== undefined)
  const assignDamageAction = actions.find(
    (a): a is AssignDamageAction => a.kind === 'assign-combat-damage',
  )
  // The split as it stands, which the board draws as well as the bar (a
  // badge on each blocker), so it's worked out up here: the engine's
  // standard split until the player changes it. None for Butcher Orgg's
  // yes-or-no question. Trample over planeswalkers: what goes on to the planeswalker's
  // controller is held within what the blockers' amounts allow, so sparing a
  // blocker takes it back rather than leaving a split the engine refuses.
  const damageAnswer = useMemo(() => {
    if (!assignDamageAction || assignDamageAction.mayDivide !== undefined) {
      return null
    }
    const picks = damagePicks ?? defaultAssignment(assignDamageAction)
    return assignDamageAction.overPlaneswalker === undefined
      ? picks
      : setToPlayer(assignDamageAction, picks, toPlayerOf(assignDamageAction, picks))
  }, [assignDamageAction, damagePicks])
  const damageGroups = useMemo(
    () => (assignDamageAction ? groupBlockers(assignDamageAction, view) : []),
    [assignDamageAction, view],
  )
  /** Each blocker's position in the offer, which is where its amount goes. */
  const damageIndex = useMemo(
    () => new Map(assignDamageAction?.blockers.map((id, i) => [id, i]) ?? []),
    [assignDamageAction],
  )
  /** The blockers a board tile stands for, as offer positions: every one of
   * them, since a folded token stack is one tile and several blockers. */
  const damageMembersOf = useCallback(
    (ids: readonly ObjectId[]): number[] =>
      ids.flatMap((i) => {
        const at = damageIndex.get(i)
        return at === undefined ? [] : [at]
      }),
    [damageIndex],
  )
  const damageSurvivors = useMemo(
    () => (assignDamageAction ? survivorsOf(assignDamageAction) : new Set<number>()),
    [assignDamageAction],
  )
  const chooseTargetsAction = actions.find(
    (a): a is ChooseTargetsAction => a.kind === 'choose-targets',
  )
  // A `choose-targets` decision (a triggered ability / a suspended spell —
  // ROADMAP Phase 11 EG-1) drives the same targeting flow as a cast, but it's
  // *derived* from the decision rather than stored — only the running picks
  // live in state — so a state refresh mid-choice just re-derives it.
  const [ctPicks, setCtPicks] = useState<readonly (TargetRef | null)[]>([])
  const activeTargeting: Targeting | null = useMemo(
    () =>
      targeting ??
      (chooseTargetsAction
        ? {
            kind: 'choose-targets',
            source: chooseTargetsAction.source,
            abilityIndex: 0,
            label:
              chooseTargetsAction.prompt ??
              (chooseTargetsAction.current !== undefined
                ? `Choose new targets for the copy of ${chooseTargetsAction.cardName}`
                : `Choose targets for ${chooseTargetsAction.cardName}${
                    chooseTargetsAction.sameStillWaiting !== undefined
                      ? ` (then ${chooseTargetsAction.sameStillWaiting} more of its triggers)`
                      : ''
                  }`),
            specs: chooseTargetsAction.specs,
            options: chooseTargetsAction.options,
            picked: ctPicks,
            ...(chooseTargetsAction.current !== undefined ? { current: chooseTargetsAction.current } : {}),
            ...(chooseTargetsAction.divide !== undefined ? { divide: chooseTargetsAction.divide } : {}),
            facts: viewTargetFacts(view),
          }
        : null),
    [targeting, chooseTargetsAction, ctPicks, view],
  )
  // A slot's label, which is written from its controller's side: when these
  // are another player's targets (Mausoleum Turnkey's "of an opponent's
  // choice"), "your graveyard" names that player.
  const targetsFor = targeting === null ? chooseTargetsAction?.targetsFor : undefined
  const describeSlot = (spec: TargetSpec | string): string => {
    // "The next opponent" is counted from the controller (`targetsFor` when
    // someone else chooses): named before the label is retold for the chooser.
    const words = withSeatNames(describeTargetSpec(spec), view.turnOrder, targetsFor ?? seat, (p) =>
      playerLabel(p, game.seats),
    )
    return targetsFor === undefined || targetsFor === seat
      ? words
      : targetLabelFor(words, playerLabel(targetsFor, game.seats))
  }
  /** The card asking the decision, with the card that gave it the asking
   * ability where that's another (`decisionSourceLabel`); null for none. */
  const askedBy = view.decisionSource === null ? null : decisionSourceLabel(view.decisionSource)
  /** The card asking a decision, as the engine names it (`decisionSource`:
   * a copy by the card it copies, rule 707.2 — "Consecrated Sphinx", not the
   * Phantasmal Image underneath, as its tile reads), else as the log does. */
  const askerName = (id: ObjectId): string =>
    view.decisionSource?.object === id && askedBy !== null ? askedBy : game.nameOf(id)
  const canPass = actions.some((a) => a.kind === 'pass-priority')
  // Rolling the planar die (Planechase, rule 901.9), offered while this seat
  // may: the button by the plane, not one of the priority bar's.
  const planarRoll = actions.find((a) => a.kind === 'roll-planar-die') ?? null
  // The top of the planar deck, while this seat chooses which card of it goes
  // to the bottom (Susan Foreman).
  const planesLookedAt = view.planechase?.looked
  // Only the active player may skip the rest of their own turn — a defender
  // holding priority to respond during it shouldn't get this button.
  const canPassTurn = canPass && seat === view.activePlayer && lesson?.allows.passTurn !== false
  // A lesson's card can ask for a declaration with someone in it.
  const declareAtLeast = lesson?.allows.declareAtLeast ?? 0
  // And for each attacker to go at the player it names.
  const attackAtWrong = Object.entries(attackAssignments).some(([id, defender]) => {
    const wanted = lesson?.allows.attackAt[view.objects[id as ObjectId]?.cardName ?? '']
    return wanted !== undefined && wanted !== defender
  })

  const mode:
    | 'discard'
    | 'attackers'
    | 'blockers'
    | 'choose-from-zone'
    | 'mulligan'
    | 'put-on-bottom'
    | 'commander-replacement'
    | 'pay-life-for-untapped'
    | 'miracle-reveal'
    | 'reveal-for-untapped'
    | 'choose-copy'
    | 'choose-enchant'
    | 'choose-permanent-or-player'
    | 'legend-rule'
    | 'order-triggers'
    | 'choose-creature-type'
    | 'choose-card-name'
    | 'separate-piles'
    | 'choose-pile'
    | 'choose-number'
    | 'answer-shortcut'
    | 'replacement-order'
    | 'put-sticker'
    | 'choose-modes'
    | 'sacrifice'
    | 'proliferate'
    | 'split-mana'
    | 'time-travel'
    | 'remove-counters'
    | 'venture'
    | 'choose-permanents'
    | 'scry'
    | 'choose-x'
    | 'choose-cast-modes'
    | 'choose-escape-exile'
    | 'choose-delve'
    | 'choose-sacrifice'
    | 'choose-tap'
    | 'choose-convoke'
    | 'choose-waterbend'
    | 'choose-division'
    | 'choose-phyrexian'
    | 'assign-combat-damage'
    | 'targeting'
    | 'cast-now'
    | 'priority' = mulliganAction
    ? 'mulligan'
    : commanderChoiceAction
      ? 'commander-replacement'
    : shockChoiceAction
      ? 'pay-life-for-untapped'
    : miracleChoiceAction
      ? 'miracle-reveal'
    : revealChoiceAction
      ? 'reveal-for-untapped'
      : copyChoiceAction
        ? 'choose-copy'
        : enchantAction
          ? 'choose-enchant'
        : permanentOrPlayerAction
          ? 'choose-permanent-or-player'
        : legendAction
          ? 'legend-rule'
        : triggerOrderAction
          ? 'order-triggers'
        : creatureTypeChoiceAction
          ? 'choose-creature-type'
        : cardNameChoiceAction
          ? 'choose-card-name'
        : separatePilesAction
          ? 'separate-piles'
        : choosePileAction
          ? 'choose-pile'
        : chooseNumberAction
          ? 'choose-number'
        : shortcutAnswerAction
          ? 'answer-shortcut'
        : replacementOrderAction
          ? 'replacement-order'
        : stickerAction
          ? 'put-sticker'
        : pendingPhyrexian !== null && (modesChoiceAction || attackAction)
          ? 'choose-phyrexian'
        // "Unless you waterbend {2}": which tap, once the player says yes.
        : pendingWaterbend !== null && modesChoiceAction
          ? 'choose-waterbend'
        : modesChoiceAction
          ? 'choose-modes'
        : sacrificeAction
          ? 'sacrifice'
        : proliferateAction
          ? 'proliferate'
        : splitManaAction
          ? 'split-mana'
        : timeTravelAction
          ? 'time-travel'
        : removeCountersAction
          ? 'remove-counters'
        : ventureAction
          ? 'venture'
        : choosePermanentsAction
          ? 'choose-permanents'
        : scryAction
          ? 'scry'
        : assignDamageAction
          ? 'assign-combat-damage'
        : bottomAction
          ? 'put-on-bottom'
      : discardAction
        ? 'discard'
          : attackAction
            ? 'attackers'
            : blockAction
              ? 'blockers'
              : zoneChoiceAction
                ? 'choose-from-zone'
                : pendingEscape
                  ? 'choose-escape-exile'
                : pendingDelve
                  ? 'choose-delve'
                : pendingModes
                  ? 'choose-cast-modes'
                : pendingX
                  ? 'choose-x'
                  : pendingSac
                    ? 'choose-sacrifice'
                    : pendingTap
                      ? 'choose-tap'
                    : pendingConvoke
                      ? 'choose-convoke'
                    : pendingWaterbend
                      ? 'choose-waterbend'
                    : pendingDivision
                      ? 'choose-division'
                    : pendingPhyrexian
                      ? 'choose-phyrexian'
                    : pendingManaSplit
                      ? 'split-mana'
                    : activeTargeting
                      ? 'targeting'
                    // Last: once a variant is picked, its X / modes / targets
                    // steps above take over until the cast goes out.
                    : castNowAction
                      ? 'cast-now'
                      : 'priority'

  // Every mode but the mulligan keeps the hand in its fixed tray (mulligan
  // shows the hand in its own centered popup instead -- see
  // renderMulliganModal). This is what keeps .quadrant-grid from losing
  // height (and recomputeBoardMiniW crushing the board's mini tiles to
  // compensate) every time a decision comes up -- see renderHandStrip/the
  // .decision-banner CSS. A decision that picks cards out of the hand
  // (discard, put-on-bottom, a reveal land's reveal) holds the tray open instead (`handForcedOpen`)
  // and asks in the same bottom-right banner as every other decision: docking
  // its controls beside the hand used to pull the whole strip out of the tray
  // and squash the board for as long as it was up.
  const peekable = mode !== 'mulligan'
  const handForcedOpen =
    mode === 'discard' || mode === 'put-on-bottom' || mode === 'reveal-for-untapped'

  // --- dispatch helpers --------------------------------------------
  const pass = useCallback(() => {
    if (canPass) game.dispatch({ type: 'pass-priority', player: seat })
  }, [canPass, game, seat])

  // A payment with pips life could pay (rule 107.4f; K'rrik): how many, the
  // payer's call, then `send` with the answer.
  const askLifeThen = (
    offer: { readonly phyrexianPips?: number; readonly phyrexianLifeAtLeast?: number },
    send: (life: { readonly phyrexianLife?: number }) => void,
  ): void => {
    const pips = offer.phyrexianPips
    if (pips === undefined || pips === 0) send({})
    else {
      setPendingPhyrexian({
        pips,
        atLeast: offer.phyrexianLifeAtLeast ?? 0,
        resume: (n) => send(n > 0 ? { phyrexianLife: n } : {}),
      })
    }
  }

  const finishTargets = useCallback(
    // Named, so the division step's `resume` can call back into it.
    function finish(
      t: Pick<
        Targeting,
        | 'kind'
        | 'source'
        | 'abilityIndex'
        | 'xValue'
        | 'sacrifice'
        | 'escapeExile'
        | 'delve'
        | 'via'
        | 'face'
        | 'modes'
        | 'kicked'
        | 'kickCount'
        | 'prototype'
        | 'keywordCosts'
        | 'emergeCost'
        | 'optionalLife'
        | 'evoke'
        | 'evokeCost'
        | 'overload'
        | 'free'
        | 'manaColors'
        | 'altCost'
        | 'altCostIndex'
        | 'costOption'
        | 'costCard'
        | 'splice'
        | 'graveyardGrant'
        | 'tapCost'
        | 'tap'
        | 'sneakReturn'
        | 'webSlingingReturn'
        | 'convokeOffer'
        | 'waterbendOffer'
        | 'divide'
        | 'phyrexianPips'
        | 'phyrexianLifeAtLeast'
        | 'assist'
        | 'otherChooser'
        | 'manaFor'
      >,
      targets: readonly (TargetRef | null)[],
      division?: readonly number[],
      phyrexianLife?: number,
    ): void {
      const action: Action =
        t.kind === 'choose-targets'
          ? {
              type: 'choose-targets',
              player: seat,
              targets: [...targets],
              ...(division !== undefined ? { division: [...division] } : {}),
            }
          : t.kind === 'cast'
            ? {
                type: 'cast-spell',
                player: seat,
                card: t.source,
                targets: [...targets],
                ...(t.modes !== undefined ? { modes: [...t.modes] } : {}),
                ...(t.xValue !== undefined ? { xValue: t.xValue } : {}),
                ...(t.via !== undefined ? { via: t.via } : {}),
                ...(t.face !== undefined ? { face: t.face } : {}),
                ...(t.kicked === true ? { kicked: true } : {}),
                ...(t.kickCount !== undefined ? { kickCount: t.kickCount } : {}),
                ...(t.prototype === true ? { prototype: true } : {}),
                ...(t.keywordCosts !== undefined ? { keywordCosts: t.keywordCosts } : {}),
                ...(t.emergeCost !== undefined ? { emergeCost: t.emergeCost } : {}),
                ...(t.optionalLife !== undefined ? { optionalLife: [...t.optionalLife] } : {}),
                ...(t.assist !== undefined ? { assist: t.assist } : {}),
                ...(t.otherChooser !== undefined ? { otherChooser: t.otherChooser } : {}),
                ...(t.evoke === true ? { evoke: true, evokeCost: t.evokeCost } : {}),
                ...(t.overload === true ? { overload: true } : {}),
                ...(t.free === true ? { free: true } : {}),
                ...(t.altCost === true ? { altCost: true } : {}),
                ...(t.altCostIndex !== undefined ? { altCostIndex: t.altCostIndex } : {}),
                ...(t.costOption !== undefined ? { costOption: t.costOption } : {}),
                ...(t.splice !== undefined ? { splice: [...t.splice] } : {}),
                ...(t.graveyardGrant !== undefined ? { graveyardGrant: t.graveyardGrant } : {}),
                ...(t.sacrifice !== undefined ? { sacrifice: t.sacrifice } : {}),
                ...(t.escapeExile !== undefined ? { escapeExile: [...t.escapeExile] } : {}),
                ...(t.delve !== undefined && t.delve.length > 0 ? { delve: [...t.delve] } : {}),
                ...(t.tap !== undefined ? { tap: [...t.tap] } : {}),
                ...(t.sneakReturn !== undefined ? { sneakReturn: t.sneakReturn } : {}),
                ...(t.webSlingingReturn !== undefined ? { webSlingingReturn: t.webSlingingReturn } : {}),
                ...(division !== undefined ? { division: [...division] } : {}),
                ...(phyrexianLife !== undefined && phyrexianLife > 0 ? { phyrexianLife } : {}),
              }
            : {
                type: 'activate-ability',
                player: seat,
                source: t.source,
                abilityIndex: t.abilityIndex,
                targets: [...targets],
                ...(t.modes !== undefined ? { modes: [...t.modes] } : {}),
                ...(t.otherChooser !== undefined ? { otherChooser: t.otherChooser } : {}),
                ...(t.costOption !== undefined ? { costOption: t.costOption } : {}),
                ...(t.costCard !== undefined ? { costCard: t.costCard } : {}),
                ...(t.sacrifice !== undefined ? { sacrifice: t.sacrifice } : {}),
                ...(t.xValue !== undefined ? { xValue: t.xValue } : {}),
                ...(t.manaColors !== undefined ? { manaColors: t.manaColors } : {}),
                ...(t.manaFor !== undefined ? { manaFor: t.manaFor } : {}),
                ...(division !== undefined ? { division: [...division] } : {}),
                ...(phyrexianLife !== undefined && phyrexianLife > 0 ? { phyrexianLife } : {}),
              }
      // Two or more targets to divide among: ask how, then carry on from here
      // with the answer. One takes it all, which the engine works out itself.
      const members =
        t.divide === undefined
          ? []
          : targets.slice(t.divide.slot).filter((r): r is TargetRef => r !== null)
      if (t.divide !== undefined && division === undefined && members.length >= 2) {
        // "X damage divided" (Fire Covenant): the X just chosen; "X plus 1"
        // (Meteor Shower): the engine's total at that X.
        const total =
          t.divide.x === true
            ? (t.xValue ?? 0)
            : t.divide.totalByX !== undefined
              ? (t.divide.totalByX[t.xValue ?? 0] ?? t.divide.total)
              : t.divide.total
        const base = Math.floor(total / members.length)
        setPendingDivision({
          total,
          of: t.divide.of ?? 'damage',
          upTo: t.divide.upTo === true,
          targets: members,
          shares: members.map((_m, i) => base + (i < total % members.length ? 1 : 0)),
          verb: t.kind === 'cast' ? 'Cast' : t.kind === 'activate' ? 'Activate' : 'Confirm',
          // Back into this with the split: everything it needs is in the
          // arguments, so an earlier render's copy does as well.
          resume: (chosen) => finish(t, targets, chosen),
        })
        return
      }
      // Phyrexian mana (rule 107.4f): how many pips to pay with life, the
      // caster's call. Asked once, then on with the answer.
      if (
        t.phyrexianPips !== undefined &&
        t.phyrexianPips > 0 &&
        phyrexianLife === undefined &&
        action.type !== 'choose-targets'
      ) {
        setPendingPhyrexian({
          pips: t.phyrexianPips,
          atLeast: t.phyrexianLifeAtLeast ?? 0,
          resume: (n) => finish(t, targets, division, n),
        })
        return
      }
      const convoke = t.convokeOffer
      if (convoke !== undefined && action.type === 'cast-spell') {
        // Each card delve exiled paid a generic mana a creature could have:
        // one fewer creature can help.
        const delved = action.delve?.length ?? 0
        setPendingConvoke({
          action,
          offer: delved > 0 ? { ...convoke, maxCreatures: Math.max(0, convoke.maxCreatures - delved) } : convoke,
          // A spell mana alone can't pay starts from a set known to work —
          // with delve too (Hogaak), the set for the cards it exiles.
          picks: convoke.manaAffordable
            ? []
            : (convoke.proofByDelve?.[delved] ?? convoke.proof).map((p) => p.creature),
        })
        return
      }
      // Waterbend (rule 701.67a): which artifacts and creatures tap for the
      // waterbend part, at the X chosen. Nothing to tap for at this X (X=0)
      // asks nothing; mana pays it.
      const bend = t.waterbendOffer
      if (bend !== undefined && action.type !== 'choose-targets') {
        const at = waterbendAt(bend, t.xValue ?? 0)
        if (at.max > 0) {
          setPendingWaterbend({ action, offer: bend, max: at.max, least: at.proof.length, picks: [...at.proof] })
          return
        }
      }
      // Escalate's tap (rule 702.120a) is per mode chosen beyond the first:
      // counted now the modes are in, none for one mode.
      const offered = t.tapCost
      const offer =
        offered?.perExtraMode === true ? { ...offered, count: tapCountForModes(offered, t.modes) } : offered
      if (offer === undefined || action.type === 'choose-targets') {
        game.dispatch(action)
        return
      }
      if (offer.perExtraMode === true && offer.count === 0) {
        game.dispatch({ ...action, tap: [] })
        return
      }
      // Exactly as much as the cost needs leaves nothing to choose. (Crew
      // always asks: which creatures crew is the player's call.)
      const every = allTapChoices(offer)
      if (offer.totalPower === undefined && offer.anyNumber !== true && every.length === offer.count) {
        game.dispatch({ ...action, tap: every })
        return
      }
      setPendingTap({ action, offer, picks: [] })
    },
    [game, seat],
  )

  const beginTargeting = useCallback(
    (t: Omit<Targeting, 'picked'>) => {
      // Nothing to choose — no slots, or only an "any number of" group with
      // no candidates, whose empty choice is the only one.
      if (
        t.specs.length === 0 ||
        (t.specs.length === 1 && anyNumberSlot(t.specs) === 0 && slotOptions(t.specs, t.options, 0, []).length === 0)
      ) {
        finishTargets(t, [])
        return
      }
      setTargeting({ ...t, picked: [], facts: viewTargetFacts(view) })
    },
    [finishTargets, view],
  )

  /** Cast, past the additional-cost step — `chosen` holds the costs picked so
   * far: the permanent a `CardDefinition.additionalCost` sacrifices (Harrow:
   * "sacrifice a land") and, once asked, the cards an escape cast exiles. */
  const startCast = useCallback(
    (cast: CastAction, chosen: CastPicks = {}) => {
      // Escape (rule 702.139a): which other graveyard cards pay the exile
      // half of the cost is the caster's choice. Asked next, before modes / X
      // / targets — unless the graveyard holds exactly as many as the cost
      // needs, which leaves nothing to choose.
      const escape = cast.escapeExile
      if (
        escape !== undefined &&
        chosen.escapeExile === undefined &&
        escape.choices.length !== escape.count
      ) {
        setPendingEscape({
          cast,
          offer: escape,
          ...(chosen.sacrifice !== undefined ? { sacrifice: chosen.sacrifice } : {}),
        })
        return
      }
      const paid: Omit<CastPicks, 'delve'> = {
        ...(chosen.sacrifice !== undefined ? { sacrifice: chosen.sacrifice } : {}),
        ...(chosen.escapeExile !== undefined
          ? { escapeExile: chosen.escapeExile }
          : escape !== undefined
            ? { escapeExile: escape.choices }
            : {}),
      }
      // Delve (rule 702.66a): which graveyard cards pay generic mana, and how
      // many. Asked next, unless there's no choice: every card it may exile,
      // all of them needed.
      const delve = cast.delve
      const noDelveChoice =
        delve !== undefined &&
        delve.minCards === delve.maxCards &&
        delve.choices.length === delve.maxCards
      // An {X} spell asks after X, whose range it depends on (`confirmX`).
      const delveAfterX = delve?.byX !== undefined
      if (delve !== undefined && chosen.delve === undefined && !noDelveChoice && !delveAfterX) {
        setPendingDelve({ cast, offer: delve, ...paid })
        return
      }
      const delved = chosen.delve ?? (noDelveChoice && !delveAfterX ? delve?.choices : undefined)
      const picks: CastPicks = { ...paid, ...(delved !== undefined ? { delve: delved } : {}) }
      if (cast.castModal) {
        setPendingModes({ cast, picked: [], ...picks })
        return
      }
      // An offer whose targets fix X (Stolen by the Fae's "mana value X")
      // has nothing to ask.
      const fixedX =
        cast.xCost?.minX !== undefined && cast.xCost.minX === cast.xCost.maxX ? cast.xCost.maxX : undefined
      if (cast.xCost && fixedX === undefined) {
        setPendingX({ action: cast, value: startingX(cast.xCost, cast.delve), ...picks })
        return
      }
      // With X fixed by the offer, nothing else asks its delve range (March of
      // Otherworldly Light): as `confirmX` does, at that X.
      const fixedRange = fixedX === undefined || picks.delve !== undefined ? undefined : delve?.byX?.[fixedX]
      let fixedDelve: readonly ObjectId[] | undefined
      if (delve !== undefined && fixedRange !== undefined && fixedRange.maxCards > 0) {
        const { choices, fromHand } = delve
        if (fixedRange.minCards !== fixedRange.maxCards || choices.length !== fixedRange.maxCards) {
          setPendingDelve({
            cast,
            offer: { choices, ...fixedRange, ...(fromHand !== undefined ? { fromHand } : {}) },
            xValue: fixedX,
            ...paid,
          })
          return
        }
        fixedDelve = choices
      }
      beginTargeting({
        kind: 'cast',
        source: cast.card,
        abilityIndex: 0,
        label: `Cast ${cast.cardName}`,
        specs: cast.targetSpecs,
        options: cast.targetOptions,
        ...(fixedX !== undefined ? { xValue: fixedX } : {}),
        ...castExtras(cast),
        ...picks,
        ...(fixedDelve !== undefined ? { delve: fixedDelve } : {}),
      })
    },
    [beginTargeting],
  )

  /** A cast's targeting, at the X chosen, with the costs picked so far. */
  const castAtX = useCallback(
    (action: CastAction, value: number, picks: CastPicks) => {
      // Where X and the number of targets trade off (Fireball's "{1} more
      // for each target beyond the first"), the X chosen leaves only some
      // counts payable.
      const atX = action.targetCount === undefined ? null : targetCountAtX(action.targetCount, action.xCost, value)
      // A modal spell's targets are its chosen modes', in order (rule 700.2).
      const chosen = picks.modes?.map((i) => action.castModal?.modes[i]).filter((m) => m !== undefined)
      beginTargeting({
        kind: 'cast',
        source: action.card,
        abilityIndex: 0,
        label: `Cast ${action.cardName}`,
        // A target count tied to X (Curse of the Swine, Heliod's
        // Intervention's "X target artifacts") is fixed by it.
        // Each mode's slot relations are its own: moved to where its slots sit.
        specs: specsAtX(chosen ? concatModeSpecs(chosen.map((m) => m.targetSpecs)) : action.targetSpecs, value),
        options: chosen ? chosen.flatMap((m) => m.targetOptions) : action.targetOptions,
        xValue: value,
        ...castExtras(action),
        ...(atX !== null ? { targetCount: atX } : {}),
        ...picks,
      })
    },
    [beginTargeting],
  )

  /** The delve choice's Confirm: carry on casting with those cards. */
  const confirmDelve = useCallback(
    (delve: readonly ObjectId[]) => {
      if (!pendingDelve) return
      const { cast, offer: _offer, xValue, ...picks } = pendingDelve
      setPendingDelve(null)
      if (xValue !== undefined) castAtX(cast, xValue, { ...picks, delve })
      else startCast(cast, { ...picks, delve })
    },
    [pendingDelve, startCast, castAtX],
  )

  /** The escape choice's Confirm: carry on casting with those cards. */
  const confirmEscapeExile = useCallback(
    (escapeExile: readonly ObjectId[]) => {
      if (!pendingEscape) return
      const { cast, sacrifice } = pendingEscape
      setPendingEscape(null)
      startCast(cast, { ...(sacrifice !== undefined ? { sacrifice } : {}), escapeExile })
    },
    [pendingEscape, startCast],
  )

  const beginCast = useCallback(
    (cast: CastAction) => {
      // An additional sacrifice cost (rule 601.2f) is chosen first, before
      // modes / X / targets — same order the rules announce costs in.
      if (cast.sacrifice) {
        if (cast.sacrifice.choices.length === 0) return
        if (cast.sacrifice.choices.length === 1) {
          startCast(cast, { sacrifice: cast.sacrifice.choices[0] })
        } else {
          setPendingSac(cast)
        }
        return
      }
      startCast(cast)
    },
    [startCast],
  )

  // Confirm the chosen modes for a targeted modal spell (Phase 11 EG-2) →
  // proceed to targeting over the union of those modes' target specs.
  const confirmModes = useCallback(() => {
    if (!pendingModes?.cast.castModal) return
    const { cast, picked, ...picks } = pendingModes
    const modes = [...picked].sort((a, b) => a - b)
    setPendingModes(null)
    // "Choose X" (Doomsday Confluence): X is the number of modes chosen
    // (rule 601.2b), so there's no X of its own to ask.
    if (cast.castModal?.modesX === true) {
      castAtX(cast, modes.length, { ...picks, modes })
      return
    }
    // A modal spell with {X} (Clan Defiance) announces X after its modes
    // (rule 601.2b), then its targets at that X.
    const fixedX =
      cast.xCost?.minX !== undefined && cast.xCost.minX === cast.xCost.maxX ? cast.xCost.maxX : undefined
    if (cast.xCost && fixedX === undefined) {
      setPendingX({ action: cast, value: startingX(cast.xCost, cast.delve), ...picks, modes })
      return
    }
    const chosen = modes.map((i) => cast.castModal!.modes[i])
    beginTargeting({
      kind: 'cast',
      source: cast.card,
      abilityIndex: 0,
      label: `Cast ${cast.cardName}`,
      // No {X} to pay is X of 0 (rule 107.3b), or the one X its targets fix.
      specs: specsAtX(concatModeSpecs(chosen.map((m) => m.targetSpecs)), fixedX ?? 0),
      options: chosen.flatMap((m) => m.targetOptions),
      modes,
      ...(fixedX !== undefined ? { xValue: fixedX } : {}),
      ...castExtras(cast),
      ...picks,
    })
  }, [beginTargeting, castAtX, pendingModes])

  /** Dispatch / begin one playable face of a hand card. */
  const playFace = useCallback(
    (a: CastAction | LandAction) => {
      if (a.kind === 'play-land') {
        game.dispatch({
          type: 'play-land',
          player: seat,
          card: a.card,
          ...(a.face !== undefined ? { face: a.face } : {}),
          ...(a.graveyardGrant !== undefined ? { graveyardGrant: a.graveyardGrant } : {}),
        })
      } else {
        beginCast(a)
      }
    },
    [beginCast, game, seat],
  )

  const startAbilityAtX = useCallback(
    (action: AbilityAction, value: number) => {
      beginTargeting({
        kind: 'activate',
        source: action.source,
        abilityIndex: action.abilityIndex,
        label: action.text || `${action.cardName} ability`,
        specs: action.targetSpecs,
        options: action.targetOptions,
        xValue: value,
        ...(action.modes !== undefined ? { modes: action.modes } : {}),
        ...(action.otherChooser !== undefined ? { otherChooser: action.otherChooser } : {}),
        ...(action.costOption !== undefined ? { costOption: action.costOption } : {}),
        ...(action.costCard !== undefined ? { costCard: action.costCard.card } : {}),
        ...(action.tapCost !== undefined ? { tapCost: action.tapCost } : {}),
        ...(action.waterbend !== undefined && action.waterbend.choices.length > 0
          ? { waterbendOffer: action.waterbend }
          : {}),
        ...(action.divide !== undefined ? { divide: action.divide } : {}),
        ...(action.phyrexianPips !== undefined ? { phyrexianPips: action.phyrexianPips } : {}),
        ...(action.phyrexianLifeAtLeast !== undefined ? { phyrexianLifeAtLeast: action.phyrexianLifeAtLeast } : {}),
        ...(action.mustTargetOneOf !== undefined ? { mustTargetOneOf: action.mustTargetOneOf } : {}),
      })
    },
    [beginTargeting],
  )

  const confirmX = useCallback(() => {
    if (!pendingX) return
    const { action, value, ...picks } = pendingX
    setPendingX(null)
    if (action.kind === 'activate-ability') {
      startAbilityAtX(action, value)
      return
    }
    // Suspend X (rule 702.62a): X time counters, for that much mana.
    if (action.kind === 'suspend') {
      askLifeThen(action,(life) =>
        game.dispatch({ type: 'suspend', player: seat, card: action.card, xValue: value, ...life }),
      )
      return
    }
    // A morph or disguise cost's {X} (Bane of the Living).
    if (action.kind === 'turn-face-up') {
      askLifeThen(action,(life) =>
        game.dispatch({ type: 'turn-face-up', player: seat, permanent: action.permanent, morph: true, xValue: value, ...life }),
      )
      return
    }
    // Delve on an {X} spell (rule 702.66a): its range at this X, asked now.
    const range = action.delve?.byX?.[value]
    if (action.delve !== undefined && range !== undefined && picks.delve === undefined && range.maxCards > 0) {
      const { choices, fromHand } = action.delve
      if (range.minCards === range.maxCards && choices.length === range.maxCards) {
        castAtX(action, value, { ...picks, delve: choices })
        return
      }
      setPendingDelve({
        cast: action,
        offer: { choices, ...range, ...(fromHand !== undefined ? { fromHand } : {}) },
        xValue: value,
        ...picks,
      })
      return
    }
    castAtX(action, value, picks)
  }, [castAtX, game, pendingX, seat, startAbilityAtX])

  const startAbility = useCallback(
    (ab: AbilityAction, sacrifice?: ObjectId) => {
      beginTargeting({
        kind: 'activate',
        source: ab.source,
        abilityIndex: ab.abilityIndex,
        label: ab.text || `${ab.cardName} ability`,
        specs: ab.targetSpecs,
        options: ab.targetOptions,
        ...(sacrifice !== undefined ? { sacrifice } : {}),
        // An offer at one X that also names its sacrifice ("Sacrifice a
        // creature with mana value X" — Sidisi, Regent of the Mire).
        ...(ab.xCost !== undefined && ab.xCost.minX === ab.xCost.maxX ? { xValue: ab.xCost.maxX } : {}),
        ...(ab.manaColors !== undefined ? { manaColors: ab.manaColors } : {}),
        // A modal ability is offered once per mode (rule 700.2b).
        ...(ab.modes !== undefined ? { modes: ab.modes } : {}),
        // The opponent named to choose some of its targets (rule 601.2c).
        ...(ab.otherChooser !== undefined ? { otherChooser: ab.otherChooser } : {}),
        // The branch of a choice of costs this row pays (Bullseye's).
        ...(ab.costOption !== undefined ? { costOption: ab.costOption } : {}),
        // The graveyard card this row exiles and pays the cost of.
        ...(ab.costCard !== undefined ? { costCard: ab.costCard.card } : {}),
        ...(ab.manaFor !== undefined ? { manaFor: ab.manaFor } : {}),
        ...(ab.tapCost !== undefined ? { tapCost: ab.tapCost } : {}),
        ...(ab.waterbend !== undefined && ab.waterbend.choices.length > 0 ? { waterbendOffer: ab.waterbend } : {}),
        ...(ab.divide !== undefined ? { divide: ab.divide } : {}),
        ...(ab.phyrexianPips !== undefined ? { phyrexianPips: ab.phyrexianPips } : {}),
        ...(ab.phyrexianLifeAtLeast !== undefined ? { phyrexianLifeAtLeast: ab.phyrexianLifeAtLeast } : {}),
        // The Flagbearers an opponent's Standard Bearer asks for (rule 601.2c).
        ...(ab.mustTargetOneOf !== undefined ? { mustTargetOneOf: ab.mustTargetOneOf } : {}),
      })
    },
    [beginTargeting],
  )

  const clickAbility = useCallback(
    (ab: AbilityAction) => {
      // An offer at one X whose cost names a permanent to sacrifice (Sidisi's
      // "a creature with mana value X") asks which, below, and keeps its X.
      if (ab.xCost && !(ab.xCost.minX === ab.xCost.maxX && ab.sacrifice !== undefined)) {
        // An offer whose targets fix X (Rydia's "Saga card with mana value
        // X") has nothing to ask.
        if (ab.xCost.minX === ab.xCost.maxX) {
          startAbilityAtX(ab, ab.xCost.maxX)
          return
        }
        setPendingX({ action: ab, value: ab.xCost.maxX })
        return
      }
      if (ab.manaSplit) {
        setManaSplit({})
        setPendingManaSplit(ab)
        return
      }
      if (ab.sacrifice) {
        if (ab.sacrifice.choices.length === 0) return
        if (ab.sacrifice.choices.length === 1) {
          startAbility(ab, ab.sacrifice.choices[0])
        } else {
          setPendingSac(ab)
        }
        return
      }
      startAbility(ab)
    },
    [startAbility, startAbilityAtX],
  )

  const pickTarget = useCallback(
    // `null` skips the current slot, which is legal only for an optional one
    // — the Skip button is only rendered for those.
    (ref: TargetRef | null) => {
      const t = activeTargeting
      if (!t) return
      const derived = t.kind === 'choose-targets'
      const commit = (picked: readonly (TargetRef | null)[]): void => {
        if (derived) setCtPicks(picked)
        else setTargeting({ ...t, picked })
      }
      // Dispatch outside any state updater (updaters must be pure; React
      // double-invokes them in dev).
      const finish = (picked: readonly (TargetRef | null)[]): void => {
        if (derived) setCtPicks([])
        else setTargeting(null)
        finishTargets(t, picked)
      }
      // What's picked so far, moved on past what leaves no choice: a group
      // with no candidates (none it is), and a group whose every candidate
      // is taken — the choice done after the last slot's, the empty slot
      // that ends one with a slot after it (`targetSpans`) otherwise.
      const settle = (picked: readonly (TargetRef | null)[]): void => {
        for (;;) {
          const { slot, start } = nextTargetSlot(t.specs, picked)
          const spec = t.specs[slot]
          if (spec === undefined) {
            finish(picked)
            return
          }
          const grouped = anyNumberSlot([spec]) === 0
          // A group that may take none at all — "up to X" at an X of 0, or
          // Reap's count for an opponent with no black permanents — is
          // passed over like one with no candidates.
          const empty =
            grouped &&
            (groupBounds(spec, picked).max === 0 ||
              (picked.length === start
                ? (t.options[slot] ?? []).length === 0
                : slotOptions(t.specs, t.options, picked.length, picked, t.facts).length === 0))
          if (!empty) {
            commit(picked)
            return
          }
          if (slot === t.specs.length - 1) {
            finish(picked)
            return
          }
          picked = [...picked, null]
        }
      }
      if (inTargetGroup(t)) {
        // Another member of an "any number of" group — or `null`, Done.
        if (ref === null) {
          if (!mayFinishGroup(t)) return
          if (inLastGroup(t)) finish(t.picked)
          else settle([...t.picked, null])
          return
        }
        settle([...t.picked, ref])
        return
      }
      settle([...t.picked, ref])
    },
    [activeTargeting, finishTargets],
  )

  /** An "any number of" group's members picked from a popup at once, which
   * ends the group. */
  const pickTargetGroup = useCallback(
    (refs: readonly TargetRef[]) => {
      const t = activeTargeting
      if (!t) return
      const picked = [...t.picked, ...refs]
      // A group with a slot after it ends at an empty slot, and the choice
      // goes on (`targetSpans`).
      if (!inLastGroup(t)) {
        const next = [...picked, null]
        if (t.kind === 'choose-targets') setCtPicks(next)
        else setTargeting({ ...t, picked: next })
        return
      }
      if (t.kind === 'choose-targets') setCtPicks([])
      else setTargeting(null)
      finishTargets(t, picked)
    },
    [activeTargeting, finishTargets],
  )

  /** Take a member already picked back out of an "any number of" group. */
  const unpickTarget = useCallback(
    (ref: TargetRef): boolean => {
      const t = activeTargeting
      if (!t || !inTargetGroup(t)) return false
      const group = groupStartOf(t)
      const same = (r: TargetRef | null): boolean =>
        r !== null &&
        (r.kind === 'player'
          ? ref.kind === 'player' && r.player === ref.player
          : ref.kind === 'object' && r.object === ref.object)
      if (!t.picked.slice(group).some(same)) return false
      const picked = [...t.picked.slice(0, group), ...t.picked.slice(group).filter((r) => !same(r))]
      if (t.kind === 'choose-targets') setCtPicks(picked)
      else setTargeting({ ...t, picked })
      return true
    },
    [activeTargeting],
  )

  /** Whether a hand card can do something from the hand besides being cast or
   * played: cycle, suspend, foretell, or an activated ability (ninjutsu,
   * channel). Such a card's click opens its ways-to-play menu. */
  const handExtraWays = useCallback(
    (id: ObjectId) =>
      cycleByCard.has(id) ||
      suspendByCard.has(id) ||
      foretellByCard.has(id) ||
      discardAtWillByCard.has(id) ||
      (abilitiesBySource.get(id)?.length ?? 0) > 0,
    [cycleByCard, suspendByCard, foretellByCard, discardAtWillByCard, abilitiesBySource],
  )

  const clickHandCard = useCallback(
    (id: ObjectId) => {
      if (mode === 'discard') {
        if (!discardAction) return
        // A cost can name a kind of card ("Discard a creature card"): only
        // the offered ones can be picked.
        if (!discardAction.from.includes(id)) return
        // "With different names" (Ormos, Archive Keeper): a card whose name
        // is already picked can't be.
        const names = discardAction.differentNames
        const nameOf = (x: ObjectId) => names?.[discardAction.from.indexOf(x)]
        // "With the same name" (Sphinx of the Chimes): only the picked name.
        const same = discardAction.sameNames
        const sameOf = (x: ObjectId) => same?.[discardAction.from.indexOf(x)]
        setDiscardPicks((cur) => {
          if (cur.includes(id)) return cur.filter((x) => x !== id)
          if (cur.length >= discardAction.count) return cur
          if (names !== undefined && cur.some((x) => nameOf(x) === nameOf(id))) return cur
          if (same !== undefined && cur.some((x) => sameOf(x) !== sameOf(id))) return cur
          return [...cur, id]
        })
        return
      }
      if (mode === 'reveal-for-untapped') {
        // One card, of the kinds the land names: clicking it again unpicks it.
        if (!revealChoiceAction?.options.includes(id)) return
        setRevealPick((cur) => (cur === id ? null : id))
        return
      }
      if (mode === 'put-on-bottom') {
        if (!bottomAction) return
        setBottomPicks((cur) => {
          if (cur.includes(id)) return cur.filter((x) => x !== id)
          if (cur.length >= bottomAction.count) return cur
          return [...cur, id]
        })
        return
      }
      if (mode !== 'priority') return
      const opts = playFacesByCard.get(id) ?? []
      // More than one way to play it (a second face, a kicker, blitz), or a
      // lone cast that sacrifices a permanent or asks another player to help
      // pay: a hand card opens a menu of them, each with its cost (the cast
      // rows of `AbilityMenu` below), so the choice stays explicit. So does a
      // card that can also be cycled, suspended, foretold or use an ability
      // from the hand (ninjutsu, channel): the menu lists those beside the
      // cast, rather than a click casting it outright (the user, 2026-11-28).
      // Elsewhere (the top of a library) the ways are buttons by the card.
      const inHand = view.objects[id]?.zone === 'hand'
      const extras = inHand && handExtraWays(id)
      if (opts.length === 1 && !needsOwnButton(opts[0]) && !extras) playFace(opts[0])
      else if ((opts.length > 0 || extras) && inHand) setSelectedSource((cur) => (cur === id ? null : id))
    },
    [bottomAction, discardAction, revealChoiceAction, mode, playFace, playFacesByCard, view.objects, handExtraWays],
  )

  /** A click on a hand card's tile. With a mouse, `clickHandCard`. By touch,
   * where the tap is the hover too, the first tap on a card only picks it
   * (grown, to be read) and a second plays it; then the tray goes down, since
   * on a phone it covers the board the spell is aimed at or paid from — but
   * not under a menu of ways to play it, which hangs from the card. A
   * decision's picks from the hand (a discard) toggle at once, as a click
   * does: nothing there is lost by a tap. */
  const tapHandCard = useCallback(
    (id: ObjectId) => {
      if (!touch || mode === 'mulligan') {
        clickHandCard(id)
        return
      }
      if (mode !== 'priority') {
        setHandPick(id)
        clickHandCard(id)
        return
      }
      if (handPick !== id) {
        setHandPick(id)
        return
      }
      clickHandCard(id)
      const ways = playFacesByCard.get(id) ?? []
      if (ways.length === 1 && !needsOwnButton(ways[0]) && !handExtraWays(id)) {
        setHandPick(null)
        setHandRaised(false)
      }
    },
    [touch, mode, handPick, clickHandCard, playFacesByCard, setHandPick, setHandRaised, handExtraWays],
  )

  /** Which id a click on a (possibly stacked) tile should act on. */
  const pickIdForClick = useCallback(
    (ids: readonly ObjectId[]): ObjectId => {
      if (mode === 'targeting' && activeTargeting) {
        const slot = currentSlotOptions(activeTargeting)
        const found = ids.find((i) =>
          slot.some((o) => o.kind === 'object' && o.object === i),
        )
        if (found) return found
      }
      if (mode === 'choose-sacrifice' && pendingSac?.sacrifice !== undefined) {
        const choices = pendingSac.sacrifice.choices
        const found = ids.find((i) => choices.includes(i))
        if (found) return found
      }
      if (mode === 'choose-copy' && copyChoiceAction) {
        const found = ids.find((i) => copyChoiceAction.options.includes(i))
        if (found) return found
      }
      // A stack of tokens being separated: a member not yet in the pile a
      // click fills — one still in the last pile first — or, once all are,
      // the first, sent back to the last.
      if (mode === 'separate-piles' && separatePilesAction) {
        const members = ids.filter((i) => separatePilesAction.objects.includes(i))
        const found =
          members.find((i) => pileIndexOf(i) === lastPile && lastPile !== pileBrush) ??
          members.find((i) => pileIndexOf(i) !== pileBrush)
        if (found) return found
      }
      if (mode === 'choose-permanent-or-player' && permanentOrPlayerAction) {
        const found = ids.find((i) => permanentOrPlayerAction.eligible.some((t) => t.kind === 'object' && t.object === i))
        if (found) return found
      }
      // A sacrifice of several: each member of a folded tile is its own pick
      // (Wildfire's four lands out of six Mountains in one tile) — an
      // eligible one not yet picked, or, once all are, one to un-pick.
      if (mode === 'sacrifice' && sacrificeAction) {
        const found =
          ids.find((i) => sacrificeAction.eligible.includes(i) && !sacrificePicks.includes(i)) ??
          ids.find((i) => sacrificePicks.includes(i))
        if (found !== undefined) return found
      }
      // A tile standing for several identical permanents: take a member not
      // already picked, so a second click picks the next one rather than
      // un-picking the first.
      const picking =
        mode === 'choose-tap'
          ? pendingTap
          : mode === 'choose-convoke'
            ? pendingConvoke
            : mode === 'choose-waterbend'
              ? pendingWaterbend
            : mode === 'choose-permanents'
              ? { picks: permanentPicks }
              : mode === 'proliferate'
                ? { picks: proliferatePicks.flatMap((t) => (t.kind === 'object' ? [t.object] : [])) }
                : null
      if (picking) {
        const fresh = ids.find((i) => !picking.picks.includes(i))
        if (fresh !== undefined) return fresh
      }
      return ids[0]
    },
    [mode, activeTargeting, pendingSac, copyChoiceAction, permanentOrPlayerAction, separatePilesAction, pileIndexOf, lastPile, pileBrush, pendingTap, pendingConvoke, pendingWaterbend, permanentPicks, proliferatePicks, sacrificeAction, sacrificePicks],
  )

  const clickPermanent = useCallback(
    (ids: readonly ObjectId[]) => {
      const id = pickIdForClick(ids)
      if (mode === 'choose-sacrifice' && pendingSac?.sacrifice !== undefined) {
        // One click is the whole answer: the cost names one permanent.
        if (!pendingSac.sacrifice.choices.includes(id)) return
        const sacChoice = pendingSac
        setPendingSac(null)
        if (sacChoice.kind === 'cast-spell') startCast(sacChoice, { sacrifice: id })
        else startAbility(sacChoice, id)
        return
      }
      if (mode === 'targeting' && activeTargeting) {
        // In an "any number of" group a token stack is a count, as for a
        // sacrifice: more than one of it can be among the group's targets.
        const size = activeTargeting.facts?.stackSize?.({ kind: 'object', object: id }) ?? 1
        if (inTargetGroup(activeTargeting) && mostOfStackInGroup(activeTargeting, id, size) > 1) {
          setStackMenu((cur) => (cur === id ? null : id))
          return
        }
        const slot = currentSlotOptions(activeTargeting)
        if (slot.some((o) => o.kind === 'object' && o.object === id)) {
          pickTarget({ kind: 'object', object: id })
        } else {
          unpickTarget({ kind: 'object', object: id })
        }
        return
      }
      if (mode === 'attackers' && attackAction) {
        // An opponent's planeswalker is a defender, not an attacker, so a
        // click on one sends the pending group at it (the same thing
        // clicking a seat panel does).
        // Over the whole tile — several folded tokens, or a compacted
        // stack's members (game/stackMembers.ts) — and a click takes one
        // that isn't attacking yet (game/attackGroups.ts).
        const members = expandIds(ids, stackMembers)
        // Building a band: an attacking creature goes in or out of it.
        if (bandDraft !== null) {
          const attackingReal = [...new Set(members.filter((m) => attackAssignments[m] !== undefined).map(realId))]
          if (attackingReal.length === 0) return
          setBandDraft((cur) => {
            const now = cur ?? []
            return attackingReal.every((r) => now.includes(r))
              ? now.filter((r) => !attackingReal.includes(r))
              : [...now, ...attackingReal.filter((r) => !now.includes(r))]
          })
          return
        }
        if (!members.some((i) => attackAction.eligible.includes(i))) {
          sendPicksAt(id)
          return
        }
        // A tile of several — a token stack, or identical tokens folded
        // together — asks how many attack each defender, in a popup beside
        // it (the user's ask, 2026-10-07), rather than taking one a click.
        if (members.filter((i) => attackAction.eligible.includes(i)).length > 1) {
          setAttackSplit((cur) => (cur?.anchor === id ? null : { anchor: id, members }))
          return
        }
        const fresh = freeAttacker(members, attackAction.eligible, attackAssignments, attackPicks)
        if (fresh === null) {
          // Every member is attacking or waiting already: take the tile back
          // out of the attack. One creature's tile toggles, as it always
          // did; a stack's count row in the bar takes out fewer.
          setAttackAssignments((cur) => {
            const next = { ...cur }
            for (const i of members) delete next[i]
            return next
          })
          setAttackPicks((cur) => cur.filter((x) => !members.includes(x)))
          return
        }
        const myDefenders = defendersFor(fresh)
        // No choice to make, so don't make the player make one: a creature
        // with exactly one legal defender is assigned outright. That is what
        // keeps a two-player board at one click per attacker, and it also
        // covers a goaded creature whose goader is its only legal target.
        if (myDefenders.length === 1) {
          setAttackAssignments((cur) => ({ ...cur, [fresh]: myDefenders[0] }))
          return
        }
        setAttackPicks((cur) => [...cur, fresh])
        return
      }
      if (mode === 'assign-combat-damage' && assignDamageAction && damageAnswer) {
        // All of them, not just the one `pickIdForClick` picked.
        const members = damageMembersOf(ids)
        if (members.length > 0) {
          setDamagePicks(clickMembers(assignDamageAction, members, damageAnswer))
        }
        return
      }
      if (mode === 'choose-tap' && pendingTap) {
        const { offer } = pendingTap
        if (!offer.choices.includes(id)) return
        if ((offer.copies?.[id] ?? 1) > 1) {
          setStackMenu((cur) => (cur === id ? null : id))
          return
        }
        setPendingTap((cur) =>
          cur === null
            ? cur
            : {
                ...cur,
                picks: cur.picks.includes(id)
                  ? cur.picks.filter((x) => x !== id)
                  : // Crew taps any number; a count-based cost swaps out its oldest pick.
                    offer.totalPower === undefined && offer.anyNumber !== true && cur.picks.length >= offer.count
                    ? [...cur.picks.slice(1), id]
                    : [...cur.picks, id],
              },
        )
        return
      }
      if (mode === 'choose-convoke' && pendingConvoke) {
        const { offer } = pendingConvoke
        if (!offer.candidates.includes(id)) return
        if ((offer.copies?.[id] ?? 1) > 1) {
          setStackMenu((cur) => (cur === id ? null : id))
          return
        }
        setPendingConvoke((cur) =>
          cur === null
            ? cur
            : {
                ...cur,
                picks: cur.picks.includes(id)
                  ? cur.picks.filter((x) => x !== id)
                  : cur.picks.length >= offer.maxCreatures
                    ? cur.picks
                    : [...cur.picks, id],
              },
        )
        return
      }
      if (mode === 'choose-waterbend' && pendingWaterbend) {
        const { offer } = pendingWaterbend
        if (!offer.choices.includes(id)) return
        if ((offer.copies?.[id] ?? 1) > 1) {
          setStackMenu((cur) => (cur === id ? null : id))
          return
        }
        setPendingWaterbend((cur) =>
          cur === null
            ? cur
            : {
                ...cur,
                picks: cur.picks.includes(id)
                  ? cur.picks.filter((x) => x !== id)
                  : cur.picks.length >= cur.max
                    ? cur.picks
                    : [...cur.picks, id],
              },
        )
        return
      }
      if (mode === 'choose-enchant' && enchantAction) {
        if (enchantAction.options.includes(id)) {
          game.dispatch({ type: 'choose-enchant', player: seat, enchant: id })
        }
        return
      }
      if (mode === 'choose-permanent-or-player' && permanentOrPlayerAction) {
        if (permanentOrPlayerAction.eligible.some((t) => t.kind === 'object' && t.object === id)) {
          game.dispatch({ type: 'choose-permanent-or-player', player: seat, choice: { kind: 'object', object: id } })
        }
        return
      }
      if (mode === 'choose-copy' && copyChoiceAction) {
        if (copyChoiceAction.options.includes(id)) {
          game.dispatch({ type: 'choose-copy', player: seat, copy: id })
        }
        return
      }
      if (mode === 'legend-rule' && legendAction) {
        if (legendAction.options.includes(id)) {
          game.dispatch({ type: 'legend-rule', player: seat, keep: id })
        }
        return
      }
      if (mode === 'sacrifice' && sacrificeAction) {
        if (!sacrificeAction.eligible.includes(id)) return
        // A compacted token stack is one tile standing for several tokens, so
        // how many of it to give up is a choice, not a toggle — it gets the
        // count menu instead.
        if ((sacrificeAction.copies?.[id] ?? 1) > 1) {
          setStackMenu((cur) => (cur === id ? null : id))
          return
        }
        setSacrificePicks((cur) =>
          cur.includes(id)
            ? cur.filter((x) => x !== id)
            : cur.length >= sacrificeAction.count
              ? [...cur.slice(1), id]
              : [...cur, id],
        )
        return
      }
      if (mode === 'choose-permanents' && choosePermanentsAction) {
        if (!choosePermanentsAction.eligible.includes(id)) return
        // A token stack is one tile for several tokens: how many of it is a
        // count, as for a sacrifice.
        if ((choosePermanentsAction.copies?.[id] ?? 1) > 1) {
          setStackMenu((cur) => (cur === id ? null : id))
          return
        }
        setPermanentPicks((cur) => {
          if (cur.includes(id)) return cur.filter((x) => x !== id)
          // Under a set rule ("with different powers"), a click swaps out
          // whichever pick it can't sit beside.
          const together = choosePermanentsAction.together
          let kept = together ? cur.filter((x) => fitsSoFar(together, [x, id])) : cur
          // One of each: the oldest pick gives way to one that can't join them all.
          if (together) while (kept.length > 0 && !fitsSoFar(together, [...kept, id])) kept = kept.slice(1)
          return kept.length >= choosePermanentsAction.max ? [...kept.slice(1), id] : [...kept, id]
        })
        return
      }
      if (mode === 'remove-counters' && removeCountersAction) {
        setCounterPicks((cur) => nextCounterPick(removeCountersAction, cur, id))
        return
      }
      // Separating permanents (rule 700.3): a click moves one between the
      // piles — into the pile being filled (the first, with two), or back
      // out of it to the last.
      if (mode === 'separate-piles' && separatePilesAction && pilesOnBoard) {
        if (!separatePilesAction.objects.includes(id)) return
        setPileOf((cur) => {
          const rest = { ...cur }
          delete rest[id]
          const into = (cur[id] ?? lastPile) === pileBrush ? lastPile : pileBrush
          return into === lastPile ? rest : { ...rest, [id]: into }
        })
        return
      }
      if (mode === 'time-travel' && timeTravelAction) {
        if (!timeTravelAction.eligible.includes(id)) return
        // The brush says which way a click goes; clicking the same way again
        // leaves it be.
        setTimeTravelPicks((cur) => {
          const next = { ...cur }
          if (next[id] === timeTravelBrush) delete next[id]
          else next[id] = timeTravelBrush
          return next
        })
        return
      }
      if (mode === 'proliferate' && proliferateAction) {
        if (!eligibleToProliferate(proliferateAction, id)) return
        // A token stack is one tile for several tokens: how many of it is a
        // count, as for a sacrifice.
        if ((proliferateAction.copies?.[id] ?? 1) > 1) {
          setStackMenu((cur) => (cur === id ? null : id))
          return
        }
        // A plain toggle, with no cap: "any number" has no count to enforce,
        // which is the one thing that makes this different from every other
        // multi-select decision on the board.
        setProliferatePicks((cur) =>
          cur.some((t) => t.kind === 'object' && t.object === id)
            ? cur.filter((t) => !(t.kind === 'object' && t.object === id))
            : [...cur, { kind: 'object', object: id }],
        )
        return
      }
      if (mode === 'blockers' && blockAction) {
        // Over the whole tile, not `id`: a folded tile is several creatures,
        // and a click takes one that fits (game/blockGroups.ts). A compacted
        // stack is its members here (game/stackMembers.ts).
        const members = expandIds(ids, stackMembers)
        // A creature that can block more than one attacker, already blocking
        // and with room left: a click picks it up for one more (Two-Headed
        // Giant of Foriys); full, it comes out of every block.
        const multi = members.length === 1 ? blockAction.eligible.find((e) => e.blocker === members[0]) : undefined
        if (multi?.maxBlocks !== undefined && blockAssign[multi.blocker] !== undefined) {
          const held = 1 + (blockExtra[multi.blocker]?.length ?? 0)
          if (held < multi.maxBlocks && blockFocus !== multi.blocker) {
            setBlockFocus(multi.blocker)
            return
          }
          setBlockAssign((cur) => {
            const next = { ...cur }
            delete next[multi.blocker]
            return next
          })
          setBlockExtra((cur) => {
            const next = { ...cur }
            delete next[multi.blocker]
            return next
          })
          setBlockFocus(null)
          return
        }
        if (members.some((i) => blockAction.eligible.some((e) => e.blocker === i))) {
          const fresh = freeBlocker(members, blockAction, blockAssign, blockFocus)
          if (fresh === null) {
            // Every member is blocking or waiting for an attacker already:
            // the click takes the tile back out of the block. One creature's
            // tile toggles, as it always did; a stack's count row in the bar
            // is how to take out fewer than all of it.
            setBlockAssign((cur) => {
              const next = { ...cur }
              for (const i of members) delete next[i]
              return next
            })
            setBlockFocus(null)
            return
          }
          const canBlock = blockAction.eligible.find((e) => e.blocker === fresh)?.canBlock ?? []
          if (canBlock.length === 1) {
            setBlockAssign((cur) => ({ ...cur, [fresh]: canBlock[0] }))
          } else {
            setBlockFocus(fresh)
          }
          return
        }
        if (blockFocus && blockAssign[blockFocus] !== undefined) {
          // One more attacker for a creature already blocking (`maxBlocks`),
          // or, clicking one it blocks, that one taken back.
          const focus = blockFocus
          const canBlock = blockAction.eligible.find((e) => e.blocker === focus)?.canBlock ?? []
          const at = ids.find((i) => canBlock.includes(i))
          if (at === undefined) return
          const extra = blockExtra[focus] ?? []
          if (blockAssign[focus] === at) {
            setBlockAssign((cur) => {
              const next = { ...cur }
              if (extra.length > 0) next[focus] = extra[0]
              else delete next[focus]
              return next
            })
            setBlockExtra((cur) => ({ ...cur, [focus]: extra.slice(1) }))
          } else if (extra.includes(at)) {
            setBlockExtra((cur) => ({ ...cur, [focus]: extra.filter((a) => a !== at) }))
          } else {
            setBlockExtra((cur) => ({ ...cur, [focus]: [...extra, at] }))
          }
          setBlockFocus(null)
          return
        }
        if (blockFocus) {
          const at = leastBlocked(ids, blockFocus, blockAction, blockAssign)
          if (at !== null) {
            setBlockAssign((cur) => {
              const next = { ...cur, [blockFocus]: at }
              // A stack (or folded tile) of blockers onto a stack of
              // attackers blocks one for one, as far as it goes — 100 of
              // 200 Soldiers on 100 Zombies — rather than a single blocker
              // to count up from; the bar's row sets any other number.
              const pair = blockPairs(blockAction, next, tileOf).find(
                (p) => p.blockers.includes(blockFocus) && p.attackers.includes(at),
              )
              return pair !== undefined && pair.attackers.length > 1
                ? setPairCount(pair, Math.min(pair.max, pair.attackers.length), blockAction, next)
                : next
            })
            setBlockFocus(null)
          }
          return
        }
        // An attacking token stack with no blocker waiting: how many of the
        // blockers on it share each token (`renderBlockSplitMenu`).
        const stack = ids.find((i) => (blockAction.attackerTokens?.[i] ?? 1) > 1)
        if (stack !== undefined) setBlockSplit((cur) => (cur === stack ? null : stack))
        return
      }
      // Asked to pay for a choice ("unless its controller pays {3}"): the
      // payer's mana abilities, to pick the sources by hand (rule 605.3a);
      // the engine offers those alone then.
      if (mode === 'choose-modes' && abilitiesBySource.has(id)) {
        setSelectedSource((cur) => (cur === id ? null : id))
        return
      }
      if (
        mode === 'priority' &&
        (abilitiesBySource.has(id) ||
          faceUpBySource.has(id) ||
          unlockBySource.has(id) ||
          licidEndBySource.has(id) ||
          ignoreEffectBySource.has(id) ||
          preparedCastsBySource.has(id))
      ) {
        setSelectedSource((cur) => (cur === id ? null : id))
      }
    },
    [
      abilitiesBySource,
      faceUpBySource,
      unlockBySource,
      licidEndBySource,
      ignoreEffectBySource,
      preparedCastsBySource,
      assignDamageAction,
      attackAction,
      attackAssignments,
      attackPicks,
      bandDraft,
      damageAnswer,
      damageMembersOf,
      sendPicksAt,
      blockAction,
      blockAssign,
      blockExtra,
      blockFocus,
      stackMembers,
      tileOf,
      mode,
      pickIdForClick,
      pickTarget,
      unpickTarget,
      sacrificeAction,
      choosePermanentsAction,
      separatePilesAction,
      pilesOnBoard,
      lastPile,
      pileBrush,
      pendingSac,
      startCast,
      startAbility,
      pendingTap,
      pendingConvoke,
      pendingWaterbend,
      proliferateAction,
      timeTravelAction,
      timeTravelBrush,
      removeCountersAction,
      activeTargeting,
      defendersFor,
      enchantAction,
      permanentOrPlayerAction,
      copyChoiceAction,
      legendAction,
      game,
      seat,
    ],
  )

  const clickPlayerTarget = useCallback(
    (pid: PlayerId) => {
      const playerMode = modePlayerIndex(modesChoiceAction, mode, pid)
      if (playerMode !== null) {
        game.dispatch({ type: 'choose-modes', player: seat, modes: [playerMode] })
        return
      }
      if (mode === 'choose-enchant' && enchantAction) {
        if ((enchantAction.players ?? []).includes(pid)) {
          game.dispatch({ type: 'choose-enchant', player: seat, enchant: pid })
        }
        return
      }
      if (mode === 'choose-permanent-or-player' && permanentOrPlayerAction) {
        if (permanentOrPlayerAction.eligible.some((t) => t.kind === 'player' && t.player === pid)) {
          game.dispatch({ type: 'choose-permanent-or-player', player: seat, choice: { kind: 'player', player: pid } })
        }
        return
      }
      if (mode === 'attackers' && attackAction) {
        sendPicksAt(pid)
        return
      }
      if (mode === 'proliferate' && proliferateAction) {
        if (!proliferateAction.eligible.some((t) => t.kind === 'player' && t.player === pid)) return
        setProliferatePicks((cur) =>
          cur.some((t) => t.kind === 'player' && t.player === pid)
            ? cur.filter((t) => !(t.kind === 'player' && t.player === pid))
            : [...cur, { kind: 'player', player: pid }],
        )
        return
      }
      if (mode !== 'targeting' || !activeTargeting) return
      const slot = currentSlotOptions(activeTargeting)
      if (slot.some((o) => o.kind === 'player' && o.player === pid)) {
        pickTarget({ kind: 'player', player: pid })
      } else {
        unpickTarget({ kind: 'player', player: pid })
      }
    },
    [attackAction, mode, pickTarget, unpickTarget, activeTargeting, sendPicksAt, proliferateAction, enchantAction, permanentOrPlayerAction, modesChoiceAction, game, seat],
  )

  const confirmAttackers = useCallback(() => {
    if (enterAttackingAction !== undefined) {
      game.dispatch({
        type: 'enter-attacking',
        player: seat,
        assignments: Object.entries(attackAssignments).map(([object, target]) => ({
          object: object as ObjectId,
          target,
        })),
      })
      return
    }
    // Each band's entries share its number (`AttackerDeclaration.band`).
    const bandOf = new Map<ObjectId, number>()
    attackBands.forEach((band, i) => {
      for (const id of band) bandOf.set(id, i + 1)
    })
    const attackers = collapseAttacks(attackAssignments, stackMembers).map((d) => {
      const band = bandOf.get(d.attacker)
      return band === undefined ? d : { ...d, band }
    })
    // Phyrexian mana to attack (Norn's Annex's {W/P} a creature): how many
    // pips go in life is the attacker's call (rule 107.4f), asked as a
    // spell's are, when they could pay life at all.
    const tax = attackAction?.attackTax
    const pips = phyrexianPipCount(attackTaxCost(attackAssignments, tax).phyrexian)
    askLifeThen((tax?.lifeBudget ?? 0) >= 2 ? { phyrexianPips: pips } : {}, (life) =>
      game.dispatch({ type: 'declare-attackers', player: seat, attackers, ...life }),
    )
  }, [attackAction, attackAssignments, attackBands, enterAttackingAction, game, seat, stackMembers])

  const confirmBlockers = useCallback(() => {
    game.dispatch({
      type: 'declare-blockers',
      player: seat,
      blocks: [...collapseBlocks(blockAssign, stackMembers, blockPerToken), ...extraBlocks(blockExtra, blockAssign)],
    })
  }, [blockAssign, blockExtra, blockPerToken, game, seat, stackMembers])

  const confirmDiscard = useCallback(() => {
    game.dispatch({ type: 'discard', player: seat, cards: [...discardPicks] })
  }, [discardPicks, game, seat])

  const confirmZoneChoice = useCallback(
    (chosen: readonly ObjectId[]) => {
      game.dispatch({ type: 'choose-from-zone', player: seat, chosen: [...chosen] })
    },
    [game, seat],
  )

  const confirmScry = useCallback(
    (away: readonly ObjectId[]) => {
      game.dispatch({ type: 'scry', player: seat, away: [...away] })
    },
    [game, seat],
  )

  const confirmMulligan = useCallback(
    (keep: boolean) => {
      game.dispatch({ type: 'mulligan', player: seat, keep })
    },
    [game, seat],
  )

  const confirmBottom = useCallback(() => {
    game.dispatch({ type: 'put-on-bottom', player: seat, cards: [...bottomPicks] })
  }, [bottomPicks, game, seat])

  // --- keyboard ----------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Typing in a text field (the capture panel's note, a bug report) is
      // text, not a pass.
      const t = e.target
      const typing =
        t instanceof HTMLElement &&
        (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable)
      // Nor is Space behind a popup (History, a graveyard): it's the page,
      // not a pass the player can see the board for.
      const behindPopup = document.querySelector('.zone-viewer-overlay') !== null
      if (e.key === ' ' && mode === 'priority' && !typing && !behindPopup) {
        e.preventDefault()
        pass()
      } else if (e.key === 'Escape') {
        setTargeting(null)
        setSelectedSource(null)
        setBlockFocus(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, pass])

  // --- render ----------------------------------------------------
  // "Another target" leaves out what an earlier slot already took, and a
  // "for each target" cost what it couldn't pay for.
  const targetSlot = activeTargeting ? currentSlotOptions(activeTargeting) : []
  // A slot's options that nothing on the board stands for — a card in a
  // graveyard (Regrowth, Rydia's Summon) or in exile. They're picked from a
  // popup of just those cards.
  const zoneTargetIds = targetSlot.flatMap((o) =>
    o.kind === 'object' &&
    !view.zones.battlefield.includes(o.object) &&
    !view.zones.stack.includes(o.object)
      ? [o.object]
      : [],
  )
  // The same for what an entering Aura enchants, when that's a card in a
  // graveyard (Animate Dead's "enchant creature card in a graveyard").
  const enchantGraveyardIds =
    mode === 'choose-enchant' && enchantAction
      ? enchantAction.options.filter((id) => !view.zones.battlefield.includes(id))
      : []
  // And for which of a resolution's own targets goes next, when they've left
  // the battlefield (Chaotic Transformation's exiled permanents, their
  // controller picking which is replaced first).
  const permanentOrPlayerCardIds =
    mode === 'choose-permanent-or-player' && permanentOrPlayerAction
      ? permanentOrPlayerAction.eligible.flatMap((t) =>
          t.kind === 'object' && !view.zones.battlefield.includes(t.object) ? [t.object] : [],
        )
      : []
  const zoneTargetKey = activeTargeting
    ? `${activeTargeting.kind}:${activeTargeting.source}:${activeTargeting.abilityIndex}:${activeTargeting.picked.length}`
    : null
  const zoneTargetCollapsed = zoneTargetKey !== null && zoneTargetHidden === zoneTargetKey
  // What a choice of a source of damage names that the board and the stack
  // don't show (rule 609.7a): a commander in the command zone, or a card a
  // waiting effect refers to. A departed source is picked by its ability on
  // the stack (`Stack`'s `pickSources`).
  const permanentPopupIds =
    mode === 'choose-permanents' && choosePermanentsAction
      ? choosePermanentsAction.eligible.filter(
          (id) =>
            view.objects[id] !== undefined &&
            !view.zones.battlefield.includes(id) &&
            !view.zones.stack.includes(id) &&
            !view.zones.stack.some((entry) => view.objects[entry]?.sourceObjectId === id),
        )
      : []
  const pickedObjKeys = new Set(
    (activeTargeting?.picked ?? [])
      .filter((r) => r?.kind === 'object')
      .map((r) => (r?.kind === 'object' ? r.object : '')),
  )
  /**
   * The seat-colour class of whoever an attack is aimed at — the defending
   * player, or the controller of the defending planeswalker. Drives the
   * attacking tile's outline, which is the readable half of "who is this
   * creature hitting": the ⚔ badge is four characters over art, at a tile
   * size where that is regularly illegible.
   */
  const attackSeatClass = (t: PlayerId | ObjectId): string | null => {
    const pw = view.objects[t as ObjectId]
    // A battle's attacker is aimed at its protector (rule 310.9d).
    const pid = pw ? (pw.protector ?? pw.controller) : (t as PlayerId)
    // Turn-order position, not table position — the same rule every other
    // seat colour in the client follows, so the outline matches the panel.
    return view.turnOrder.includes(pid) ? seatClassOf(seatingOf(view), pid) : null
  }

  /** Label for an attack target — a player, or an opponent's planeswalker. */
  const attackTargetLabel = (t: PlayerId | ObjectId): string =>
    view.objects[t as ObjectId]
      ? game.nameOf(t as ObjectId)
      : playerLabel(t as PlayerId, game.seats)

  const playerIsTargetable = (pid: PlayerId): boolean => {
    if (modePlayerIndex(modesChoiceAction, mode, pid) !== null) return true
    if (mode === 'choose-enchant' && enchantAction) {
      return (enchantAction.players ?? []).includes(pid)
    }
    if (mode === 'choose-permanent-or-player' && permanentOrPlayerAction) {
      return permanentOrPlayerAction.eligible.some((t) => t.kind === 'player' && t.player === pid)
    }
    if (mode === 'attackers' && attackAction) {
      return canSendPicksAt(pid)
    }
    if (mode === 'proliferate' && proliferateAction) {
      return proliferateAction.eligible.some((t) => t.kind === 'player' && t.player === pid)
    }
    return (
      mode === 'targeting' &&
      targetSlot.some((o) => o.kind === 'player' && o.player === pid)
    )
  }

  const tileFor = (
    obj: VisibleObject,
    ids: readonly ObjectId[] = [obj.id],
    opts: { stackCount?: number; mini?: boolean } = {},
  ) => {
    const id = obj.id
    let highlight = false
    let selected = false
    let activatable = false
    let badge: string | null = null
    // Both halves of "is this attacking someone": a declaration this seat is
    // still building (`attackAssignments`, mine only) and an attack already
    // on the board (`obj.attacking`, which every seat sees).
    // Every creature the tile stands for, a compacted stack as its members
    // (game/stackMembers.ts) while a combat declaration is being built.
    const members = expandIds(ids, stackMembers)
    const assignedAt = members.map((m) => attackAssignments[m]).find((d) => d !== undefined)
    // A creature entering attacking whose target is still being chosen
    // (rule 508.4) attacks its first option meanwhile, as far as the view
    // says — that's a placeholder, not a choice, so the tile shows none.
    const choosingTarget =
      enterAttackingAction?.creatures.some((c) => members.includes(c.object)) ?? false
    const aimedAt = assignedAt ?? (choosingTarget ? null : obj.attacking) ?? null
    const attackSeat = aimedAt === null ? null : attackSeatClass(aimedAt)

    // An attacker in a band says so (rule 702.22c); a blocker of a band,
    // how many more of it it blocks (702.22h).
    if (obj.attacking && !choosingTarget) badge = `⚔ ${attackTargetLabel(obj.attacking)}${obj.band !== undefined ? ' · banded' : ''}`
    // Named off the board shown, as the tile is: the game may already have
    // moved on past this combat, the attacker gone (a raw id read in its place).
    else if (obj.blocking)
      badge = `\u{1F6E1} ${view.objects[obj.blocking]?.name ?? game.nameOf(obj.blocking)}${
        obj.blockingAlso !== undefined ? ` +${obj.blockingAlso.length}` : ''
      }`
    else if (obj.isCommander) badge = 'Commander'

    if (mode === 'targeting') {
      highlight = ids.some((i) =>
        targetSlot.some((o) => o.kind === 'object' && o.object === i),
      )
      selected = ids.some((i) => pickedObjKeys.has(i))
      // A token stack can be named once per token.
      const named = (activeTargeting?.picked ?? []).filter((r) => r?.kind === 'object' && r.object === id).length
      const of = activeTargeting?.facts?.stackSize?.({ kind: 'object', object: id }) ?? 1
      if (of > 1 && named > 0) badge = `✓ ${named}/${of}`
    } else if (mode === 'attackers' && attackAction) {
      // An opponent's planeswalker is a legal defender: highlight it once a
      // group is waiting, so it can be clicked as the attack target.
      const isDefenderPw = Boolean(view.objects[id]) && canSendPicksAt(id)
      const free = freeAttacker(members, attackAction.eligible, attackAssignments, attackPicks)
      const attacking = members.filter((m) => attackAssignments[m] !== undefined)
      const picked = members.filter((m) => attackPicks.includes(m))
      highlight = free !== null || isDefenderPw
      selected = attacking.length > 0 || picked.length > 0
      // Building a band: what's attacking can join it; what's in it is picked.
      if (bandDraft !== null) {
        highlight = attacking.length > 0
        selected = ids.some((i) => bandDraft.includes(i))
      }
      // A tile of several: how many of them attack, its count row in the
      // bar says whom. One creature: whom it attacks.
      if (attacking.length > 0) {
        badge =
          members.length > 1
            ? `⚔ ${attacking.length}/${members.length}`
            : `⚔ ${attackTargetLabel(attackAssignments[attacking[0]])}`
      }
      // A selected-but-unpointed attacker is a distinct state from an
      // assigned one, and the board has to say which is which.
      else if (picked.length > 0) badge = members.length > 1 ? `⚔ ? ×${picked.length}` : '⚔ ?'
      const band = attackBands.findIndex((b) => ids.some((i) => b.includes(i)))
      if (band >= 0 && badge !== null) badge = `${badge} · band ${band + 1}`
    } else if (mode === 'blockers' && blockAction) {
      // Over every creature the tile stands for (folded tokens, or a
      // compacted stack's members).
      const isBlocker = members.some((i) => blockAction.eligible.some((e) => e.blocker === i))
      const blocking = members.filter((i) => blockAssign[i] !== undefined)
      const focusedCanHit =
        blockFocus !== null && leastBlocked(members, blockFocus, blockAction, blockAssign) !== null
      // An attacking token stack opens its "blockers per token" popup on a
      // click (`renderBlockSplitMenu`), so it's always clickable.
      const splittable = ids.some((i) => (blockAction.attackerTokens?.[i] ?? 1) > 1)
      highlight = isBlocker || focusedCanHit || splittable
      selected = blocking.length > 0 || (blockFocus !== null && members.includes(blockFocus))
      if (blocking.length > 0) {
        badge =
          members.length > 1
            ? `\u{1F6E1} ${blocking.length}/${members.length}`
            : `\u{1F6E1} ${game.nameOf(blockAssign[blocking[0]])}${
                (blockExtra[blocking[0]]?.length ?? 0) > 0 ? ` +${blockExtra[blocking[0]].length}` : ''
              }`
      }
    } else if (mode === 'assign-combat-damage' && assignDamageAction && damageAnswer) {
      const members = damageMembersOf(ids)
      if (members.length > 0) {
        const dmg = totalOf(members, damageAnswer)
        const dead = deathCount(assignDamageAction, members, damageAnswer, damageSurvivors)
        highlight = true
        selected = lethalCount(assignDamageAction, members, damageAnswer) > 0
        // The amount, on the creature it's going to: with a crowd blocking,
        // the board is where you can see which one is which. A folded token
        // stack says how many of it die, the way a sacrifice does.
        if (members.length > 1 && dead > 0) badge = `☠ ${dead}/${members.length}`
        else if (dmg > 0) badge = `${dmg} dmg${dead > 0 ? ' ☠' : ''}`
      }
    } else if (mode === 'choose-modes' && modesChoiceAction?.aboutObject !== undefined) {
      // "For each creature, … unless they pay": the one being asked about.
      highlight = ids.includes(modesChoiceAction.aboutObject)
      // And the payer's mana abilities, to pay by hand (`clickPermanent`).
      activatable = ids.some((i) => abilitiesBySource.has(i))
      selected = selectedSource !== null && ids.includes(selectedSource)
    } else if (mode === 'choose-sacrifice' && pendingSac?.sacrifice !== undefined) {
      const choices = pendingSac.sacrifice.choices
      highlight = ids.some((i) => choices.includes(i))
    } else if (mode === 'choose-tap' && pendingTap) {
      // Over every permanent the tile stands for: several identical ones
      // folded together, or one of the engine's token stacks.
      const { offer, picks } = pendingTap
      const members = ids.filter((i) => offer.choices.includes(i))
      const taken = picks.filter((x) => members.includes(x)).length
      const of = members.reduce((n, i) => n + (offer.copies?.[i] ?? 1), 0)
      highlight = of > taken
      selected = taken > 0
      if (of > 1 && taken > 0) badge = `↷ ${taken}/${of}`
    } else if (mode === 'choose-convoke' && pendingConvoke) {
      const { offer, picks } = pendingConvoke
      const members = ids.filter((i) => offer.candidates.includes(i))
      const taken = picks.filter((x) => members.includes(x)).length
      const of = members.reduce((n, i) => n + (offer.copies?.[i] ?? 1), 0)
      highlight = of > taken && picks.length < offer.maxCreatures
      selected = taken > 0
      if (of > 1 && taken > 0) badge = `↷ ${taken}/${of}`
    } else if (mode === 'choose-waterbend' && pendingWaterbend) {
      const { offer, picks, max } = pendingWaterbend
      const members = ids.filter((i) => offer.choices.includes(i))
      const taken = picks.filter((x) => members.includes(x)).length
      const of = members.reduce((n, i) => n + (offer.copies?.[i] ?? 1), 0)
      highlight = of > taken && picks.length < max
      selected = taken > 0
      if (of > 1 && taken > 0) badge = `↷ ${taken}/${of}`
    } else if (mode === 'choose-enchant' && enchantAction) {
      highlight = enchantAction.options.includes(id)
    } else if (mode === 'choose-permanent-or-player' && permanentOrPlayerAction) {
      highlight = ids.some((i) => permanentOrPlayerAction.eligible.some((t) => t.kind === 'object' && t.object === i))
    } else if (mode === 'choose-copy' && copyChoiceAction) {
      highlight = ids.some((i) => copyChoiceAction.options.includes(i))
    } else if (mode === 'legend-rule' && legendAction) {
      highlight = legendAction.options.includes(id)
    } else if (mode === 'sacrifice' && sacrificeAction) {
      // A tile can stand for several: identical permanents folded on the
      // board (each its own pick) and a token stack the engine keeps as one
      // (`copies`). Count what's taken against all the tile holds.
      const members = ids.filter((i) => sacrificeAction.eligible.includes(i))
      const taken = sacrificePicks.filter((x) => members.includes(x)).length
      const of = members.reduce((n, i) => n + (sacrificeAction.copies?.[i] ?? 1), 0)
      highlight = of > taken
      selected = taken > 0
      // A stack gives up some of itself, so the tile has to say how many —
      // "selected" alone can't tell three of nine from nine of nine.
      if (of > 1 && taken > 0) badge = `☠ ${taken}/${of}`
    } else if (mode === 'separate-piles' && separatePilesAction && pilesOnBoard) {
      const members = ids.filter((i) => separatePilesAction.objects.includes(i))
      const counts = Array.from({ length: pileCount }, (_, k) => members.filter((i) => pileIndexOf(i) === k).length)
      // Lit while a click would still move one into the pile being filled;
      // marked once any has left the last pile.
      highlight = members.some((i) => pileIndexOf(i) !== pileBrush)
      selected = members.some((i) => pileIndexOf(i) !== lastPile)
      if (members.length > 0) {
        badge =
          members.length === 1
            ? `Pile ${pileIndexOf(members[0]) + 1}`
            : counts
                .flatMap((n, k) => (pileCount === 2 || n > 0 ? [`Pile ${k + 1}: ${n}`] : []))
                .join(' · ')
      }
    } else if (mode === 'choose-pile' && choosePileAction && pilesOnBoard) {
      const counts = choosePileAction.piles.map((pile) => ids.filter((i) => pile.includes(i)).length)
      const shown = counts.flatMap((n, k) => (n > 0 ? [k] : []))
      highlight = shown.length > 0
      if (shown.length > 1) badge = shown.map((k) => `Pile ${k + 1}: ${counts[k]}`).join(' · ')
      else if (shown.length === 1) badge = `Pile ${shown[0] + 1}`
    } else if (mode === 'choose-permanents' && choosePermanentsAction) {
      const taken = permanentPicks.filter((x) => x === id).length
      const of = choosePermanentsAction.copies?.[id] ?? 1
      // Under a total-power cap (Slaughter the Strong's 4), one whose power
      // alone is past it can never be kept: not lit. (One that only doesn't
      // fit beside what's picked stays lit: picking it shows the total over
      // the cap, and Confirm off, which the player can then undo.)
      const cap = choosePermanentsAction.maxTotalPower
      const fits = cap === undefined || (choosePermanentsAction.powers?.[id] ?? 0) <= cap
      highlight = choosePermanentsAction.eligible.includes(id) && taken === 0 && fits
      selected = taken > 0
      if (of > 1 && taken > 0) badge = `✓ ${taken}/${of}`
    } else if (mode === 'remove-counters' && removeCountersAction) {
      const entry = removeCountersAction.eligible.find((e) => e.object === id)
      const taken = Object.entries(counterPicks)
        .filter(([key]) => key.startsWith(`${id}|`))
        .reduce((n, [, count]) => n + count, 0)
      highlight = entry !== undefined && taken === 0
      selected = taken > 0
      if (taken > 0) badge = `−${taken}`
    } else if (mode === 'time-travel' && timeTravelAction) {
      const pick = timeTravelPicks[id]
      highlight = timeTravelAction.eligible.includes(id) && pick === undefined
      selected = pick !== undefined
      if (pick !== undefined) badge = pick === 1 ? '+1 time' : '−1 time'
    } else if (mode === 'proliferate' && proliferateAction) {
      // Every member of a folded tile (identical tokens with the same
      // counters), each a pick of its own; a compacted stack's count is
      // chosen from its menu.
      const members = ids.filter((i) => eligibleToProliferate(proliferateAction, i))
      const taken = proliferatePicks.filter((t) => t.kind === 'object' && members.includes(t.object)).length
      const of = members.reduce((n, i) => n + (proliferateAction.copies?.[i] ?? 1), 0)
      highlight = members.length > 0 && taken === 0
      selected = taken > 0
      if (of > 1 && taken > 0) badge = `✓ ${taken}/${of}`
    } else if (mode === 'choose-modes') {
      // Asked to pay for a choice: the payer's mana abilities, to pay by
      // hand (`clickPermanent`).
      activatable = ids.some((i) => abilitiesBySource.has(i))
      selected = selectedSource !== null && ids.includes(selectedSource)
    } else if (mode === 'priority') {
      // On another player's board too: an ability anyone may activate (Excavation,
      // Capricopian), which only comes in the offers when this seat may.
      activatable = ids.some(
        (i) =>
          abilitiesBySource.has(i) ||
          faceUpBySource.has(i) ||
          unlockBySource.has(i) ||
          licidEndBySource.has(i) ||
          ignoreEffectBySource.has(i) ||
          preparedCastsBySource.has(i),
      )
      selected = selectedSource !== null && ids.includes(selectedSource)
    }
    // A plotted card on its owner's board (rule 702.170): marked, and cast
    // with a click like a hand card once the free cast is on offer — on a
    // later turn, in its owner's main phase (`clickHandCard`).
    const plottedCast = obj.plotted === true && mode === 'priority' && castByCard.has(id)
    if (obj.plotted === true) {
      badge ??= 'Plotted'
      if (plottedCast) highlight = true
    }
    const onTileClick = plottedCast ? () => clickHandCard(id) : () => clickPermanent(ids)
    // What's hovered would tap it to pay (`pay-preview`), and whether it's
    // one the viewer protects from the auto-payer.
    const paying = payShown === null ? [] : ids.filter((i) => payShown.sources.includes(i))
    const payMark =
      paying.length === 0 ? null : paying.some((i) => myPrefs.get(i)?.protectFromAutoPay === true) ? 'protected' : 'tap'
    // The viewer's own permanent: a right-click opens its menu of standing
    // preferences (`renderPrefMenu`), which the tile marks.
    const mine = obj.zone === 'battlefield' && obj.controller === seat
    const prefs = mine
      ? {
          level: Math.max(0, ...ids.map((i) => myPrefs.get(i)?.resolutionPriority ?? 0)),
          protect: ids.some((i) => myPrefs.get(i)?.protectFromAutoPay === true),
        }
      : null

    // Any of the permanents the tile stands for (a folded land stack).
    const aimedBy = aim !== null && ids.some((i) => aim.objects.has(i)) ? aim.by : null
    // A tile of several attacking tokens: how many of them are blocked —
    // declared (`blocked`, which every seat sees, and which stays true once
    // the blockers are gone) or, while this seat is still choosing, picked
    // in its own block bar.
    const pendingBlocked =
      mode === 'blockers'
        ? new Set([...Object.values(blockAssign), ...extraBlocks(blockExtra, blockAssign).map((b) => b.attacker)])
        : null
    const blockedCount =
      obj.attacking !== null && ids.length > 1
        ? ids.filter((i) => view.objects[i]?.blocked || pendingBlocked?.has(i)).length
        : 0
    const goaders = obj.goadedBy
      .filter((p) => view.turnOrder.includes(p))
      .map((p) => ({ seat: seatClassOf(seatingOf(view), p), name: playerLabel(p, game.seats) }))
    const enchanting =
      obj.attachedToPlayer !== null && view.turnOrder.includes(obj.attachedToPlayer)
        ? { seat: seatClassOf(seatingOf(view), obj.attachedToPlayer), name: playerLabel(obj.attachedToPlayer, game.seats) }
        : null
    // A battle's protector (rule 310.9), named on its tile.
    const protectedBy =
      obj.protector !== undefined && view.turnOrder.includes(obj.protector)
        ? { seat: seatClassOf(seatingOf(view), obj.protector), name: playerLabel(obj.protector, game.seats) }
        : null
    // The player chosen for it (Black Vise's opponent), named on its tile.
    const chosenPlayer =
      obj.chosenPlayer !== undefined && view.turnOrder.includes(obj.chosenPlayer)
        ? { seat: seatClassOf(seatingOf(view), obj.chosenPlayer), name: playerLabel(obj.chosenPlayer, game.seats) }
        : null
    // Who owns and who controls it, where the board doesn't say (the user,
    // 2026-11-24): a permanent sits on its controller's side as if it were
    // theirs, and an attachment under its host whoever controls it.
    const seatOf = (p: PlayerId) =>
      view.turnOrder.includes(p) ? { seat: seatClassOf(seatingOf(view), p), name: playerLabel(p, game.seats) } : null
    // Each player's answer as it entered (Archangel of Strife's war or peace).
    const chosenBy = (obj.chosenBy ?? []).flatMap((answer) => {
      const chooser = seatOf(answer.player)
      return chooser === null ? [] : [{ ...chooser, option: answer.option }]
    })
    const onBattlefield = obj.zone === 'battlefield'
    const ownedBy = onBattlefield && obj.owner !== obj.controller ? seatOf(obj.owner) : null
    const host = obj.attachedTo !== null ? view.objects[obj.attachedTo] : undefined
    const controlledBy =
      onBattlefield && host !== undefined && host.controller !== obj.controller ? seatOf(obj.controller) : null
    // A face-down permanent wears its owner's card back.
    const backSeat = view.turnOrder.includes(obj.owner) ? seatClassOf(seatingOf(view), obj.owner) : null
    if (opts.mini) {
      return (
        <MiniTile
          key={id}
          obj={obj}
          highlight={highlight}
          selected={selected}
          activatable={activatable}
          badge={badge}
          stackCount={opts.stackCount ?? null}
          blockedCount={blockedCount}
          attackSeat={attackSeat}
          aimedBy={aimedBy}
          goaders={goaders}
          enchanting={enchanting}
          protectedBy={protectedBy}
          chosenPlayer={chosenPlayer}
          chosenBy={chosenBy}
          ownedBy={ownedBy}
          controlledBy={controlledBy}
          held={(obj.holding ?? []).map((h) => ({ id: h, obj: view.objects[h] ?? null }))}
          ownerSeat={backSeat}
          controllerSpeed={view.players[obj.controller]?.speed ?? null}
          onClick={onTileClick}
          payMark={payMark}
          prefs={prefs}
          {...(mine && !touch ? { onContextMenu: () => prefMenu.setOf(ids) } : {})}
        />
      )
    }
    return (
      <CardTile
        key={id}
        obj={obj}
        highlight={highlight}
        selected={selected}
        activatable={activatable}
        badge={badge}
        stackCount={opts.stackCount ?? null}
        attackSeat={attackSeat}
        aimedBy={aimedBy}
        goaders={goaders}
        enchanting={enchanting}
        protectedBy={protectedBy}
        chosenPlayer={chosenPlayer}
        chosenBy={chosenBy}
        ownedBy={ownedBy}
        controlledBy={controlledBy}
        ownerSeat={backSeat}
        onClick={onTileClick}
      />
    )
  }

  const renderBoard = (pid: PlayerId, isOpp: boolean, landsBelow: boolean) => {
    // Your own board is in the order you've dragged it into; everyone
    // else's is as the board lays it out (`computeBoardEntries`).
    const own = pid === seat
    const entries = own
      ? applyBoardOrder(computeBoardEntries(view, pid), boardDrag.order)
      : computeBoardEntries(view, pid)
    const lands = entries.filter((e) => e.bucket === 'land')
    // Creatures, artifacts, and enchantments all share one area — no
    // per-type labels or sub-columns, just "everything that isn't a land".
    const permanents = entries.filter((e) => e.bucket !== 'land')

    const { drag } = boardDrag
    const renderEntries = (list: readonly BoardEntry[], row: 'lands' | 'permanents') => (
      <div className="board-row-cards" data-drag-row={own ? row : undefined}>
        {list.map((entry) => {
          const dragged = own && drag !== null && entry.ids.includes(drag.key)
          const dropSide =
            own && drag?.drop && entry.ids.includes(drag.drop.key)
              ? drag.drop.after
                ? ' drop-after'
                : ' drop-before'
              : ''
          return (
          <div
            // A phased-out permanent (rule 702.26) is drawn dimmed: there,
            // but treated as though it doesn't exist until it phases in.
            // A plotted card (rule 702.170) is in exile, not on the
            // battlefield: drawn apart from the permanents beside it.
            className={`board-entry${own ? ' draggable' : ''}${dragged ? ' dragging' : ''}${dropSide}${entry.sample.phasedOut === true ? ' phased-out' : ''}${entry.sample.plotted === true ? ' plotted' : ''}`}
            title={
              entry.sample.phasedOut === true
                ? 'Phased out'
                : entry.sample.plotted === true
                  ? 'Plotted — in exile; its owner may cast it without paying its mana cost on a later turn, as a sorcery'
                  : undefined
            }
            key={entry.ids[0]}
            data-obj-ids={entry.ids.join(' ')}
            // How many permanents the tile stands for, which a leave reads to
            // tell part of a stack going from the whole of it (`runLeaves`).
            data-count={entry.count}
            style={dragged ? { translate: `${drag.dx}px ${drag.dy}px` } : undefined}
            onPointerDown={own ? (e) => boardDrag.start(e, entry.ids[0]) : undefined}
            // The art is an image the browser would drag natively, which
            // cancels the pointer stream this drag runs on.
            onDragStart={own ? (e) => e.preventDefault() : undefined}
          >
            {tileFor(entry.sample, entry.ids, {
              // Identical permanents folded here in the client, each of which
              // may itself be one of the engine's compacted token stacks —
              // see `BoardEntry.count`.
              stackCount: entry.count,
              mini: true,
            })}
            {entry.attachments.length > 0 ? (
              <div className="attachments">
                {entry.attachments.map((a, i) => (
                  <div
                    key={a.id}
                    // Back to front: the first attachment sits directly
                    // behind the host and each later one further back, so
                    // every strip stays visible instead of being covered by
                    // the attachment peeking out below it. Read via var()
                    // in App.css (same reason as the hand fan's own --z) so
                    // the plain :hover rule there can still win over it.
                    style={
                      { '--att-z': entry.attachments.length - i } as CSSProperties
                    }
                  >
                    {tileFor(a, [a.id], { mini: true })}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          )
        })}
      </div>
    )

    // Lands and permanents each always reserve their row, even empty, so the
    // board doesn't resize/jump around as things come and go. Lands get
    // their own row, like a physical Commander table's mana base — kept
    // nearest this seat's own edge of the table, so creatures from every
    // side meet toward the middle of the screen. Which edge that is depends
    // on the seat's row in the quadrant grid, not on whether it's an
    // opponent: in the 2x2 grid the bottom-right seat is an opponent sitting
    // along the *bottom* edge, so its lands belong under its creatures just
    // like your own. (Keying this off `isOpp` is a leftover from the layout
    // where every opponent stacked above you, and left that one seat
    // mirrored the wrong way.)
    const landRow = (
      <div className="board-row" key="lands">
        {renderEntries(lands, 'lands')}
      </div>
    )
    const permanentRow = (
      <div className="board-row" key="permanents">
        {renderEntries(permanents, 'permanents')}
      </div>
    )
    const rows = landsBelow ? [permanentRow, landRow] : [landRow, permanentRow]

    // Drawn at the width it last settled on, so a remounted board's first
    // layout is already the right one (`recomputeBoardMiniW`).
    const fitted = boardFitWidths.get(pid)
    return (
      <div
        className={`board ${isOpp ? 'opp' : 'you'} ${seatClassOf(seatingOf(view), pid)}`}
        ref={registerBoardEl(pid)}
        style={fitted === undefined ? undefined : ({ '--mini-w-fit': `${fitted}px` } as CSSProperties)}
      >
        {rows}
      </div>
    )
  }

  /** Command zone (above) + library (below), to the right of a player's
   * board. The library shows a face-down back by default — the count is
   * still public — unless something that player controls (e.g. Oracle of
   * Mul Daya) makes its top card public knowledge, in which case that card
   * renders face-up in its place. */
  /** A commander in the command zone isn't a battlefield permanent, so it
   * doesn't go through `tileFor` (targeting/attacking/blocking don't apply)
   * — it's castable like a hand card instead, via the same `castByCard`
   * map and `clickHandCard` dispatch (which only ever consults that map,
   * not which zone the card is actually sitting in). Rendered compactly
   * (art and cost, the full card on hover) rather than as a full `CardTile`
   * — see `CommanderTile`. */
  const commandZoneTile = (obj: VisibleObject, paired = false) => {
    const castable = mode === 'priority' && castByCard.has(obj.id)
    // An ability that works from the command zone (commander ninjutsu), or
    // more than one way to cast it (dash, blitz, kicker), or one that must say
    // what it costs (offering's sacrifice): the tile opens its ability menu,
    // with each cast in it.
    const ways = playFacesByCard.get(obj.id) ?? []
    const usable =
      mode === 'priority' &&
      ((abilitiesBySource.get(obj.id)?.length ?? 0) > 0 || ways.length > 1 || ways.some(needsOwnButton))
    // What's still owed, from the engine: less than 2 per cast once a
    // reduction has outrun the printed generic part (affinity on a
    // commander), none for a tax paid in life.
    const commanderTax = obj.commanderTax ?? 0
    const fullTax = 2 * (view.players[obj.owner]?.commanderCastCounts?.[obj.cardName] ?? 0)
    return (
      <CommanderTile
        key={obj.id}
        obj={obj}
        highlight={castable || usable}
        extraGenericCost={commanderTax}
        taxReducedFrom={obj.commanderTax !== undefined && commanderTax < fullTax ? fullTax : undefined}
        onClick={usable ? () => setSelectedSource(obj.id) : castable ? () => clickHandCard(obj.id) : undefined}
        paired={paired}
      />
    )
  }

  /** A library's revealed top card (Oracle of Mul Daya's "play with the top
   * card of your library revealed"). Not a permanent, so not `tileFor`: that
   * drew a full-height card in a rail sized for a squat pile, and routed its
   * clicks to the battlefield handler, which knows nothing of playing a card.
   * It's playable the way a hand card is — the engine offers a `play-land`
   * (or `cast-spell`) naming it — so it goes through `clickHandCard`, and is
   * drawn as it would be in the hand, scaled down to the face-down pile's
   * box (`.library-top`), with the card full size on hover
   * (`LibraryTopCard`). A card playable more than one way (a modal
   * double-faced card's two land faces) gets a button per way, as in the
   * hand. */
  const libraryTopTile = (obj: VisibleObject, pid: PlayerId) => {
    const faceOpts = mode === 'priority' ? (playFacesByCard.get(obj.id) ?? []) : []
    // Plotted from the top of the library (Fblthp, Lost on the Range).
    const plots = mode === 'priority' ? (plotByCard.get(obj.id) ?? []) : []
    // Turned face up as it's revealed: a card the board before didn't show
    // on top (Oracle of Mul Daya arriving, a draw, a shuffle).
    const flipIn = previousView !== null && (previousView.revealedLibraryTop[pid] ?? null) !== obj.id
    return (
      <>
        <LibraryTopCard
          key={obj.id}
          obj={obj}
          highlight={faceOpts.length > 0 || plots.length > 0}
          onClick={() => clickHandCard(obj.id)}
          flipIn={flipIn}
          // What casting it would tap, lit as for a card in hand (the user,
          // 2026-12-08): Future Sight's top card, an impulse play.
          onEnter={
            mode === 'priority' && !touch
              ? () => hoverPay(castByCard.get(obj.id), `top:${obj.id}`, [...castByCard.values()])
              : undefined
          }
          onLeave={mode === 'priority' && !touch ? () => hoverPay(null) : undefined}
        />
        {plots.length > 0 ? <div className="library-top-actions">{plotButtons(obj.id, plots)}</div> : null}
        {/* A column beside the card, as the plot buttons are: a way each. */}
        {faceOpts.length > 1 || faceOpts.some(needsOwnButton) ? (
          <div className="library-top-actions">
            {faceOpts.map((a, i) => (
              <button key={i} type="button" onClick={() => playFace(a)}>
                {needsOwnButton(a) ? (
                  <Symbols text={castWayLabel(a, view)} />
                ) : (
                  <>
                    {a.kind === 'play-land' ? 'Play' : 'Cast'} {a.cardName}
                    {permissionSourceSuffix(a, view)}
                  </>
                )}
              </button>
            ))}
          </div>
        ) : null}
      </>
    )
  }

  const renderSideZone = (pid: PlayerId) => {
    const commandIds = view.zones.command.filter((id) => view.objects[id]?.owner === pid)
    const topId = view.revealedLibraryTop[pid] ?? null
    const topObj = topId !== null ? view.objects[topId] : undefined
    const librarySize = view.players[pid].librarySize
    // Unfinity's Attractions (rule 717): only a player who brought an
    // Attraction deck, or has had an Attraction go to the junkyard.
    const attractionDeckSize = view.players[pid].attractionDeckSize
    const junkyard = view.players[pid].junkyard.flatMap((id) => view.objects[id] ?? [])
    const hasAttractions = attractionDeckSize > 0 || junkyard.length > 0

    return (
      <div className={`side-zone ${seatClassOf(seatingOf(view), pid)}`}>
        <div className="side-zone-section">
          <div className="side-zone-label">
            Command{commandIds.length > 1 ? ` (${commandIds.length})` : ''}
          </div>
          {/* Partners (rule 702.124) share the one slot as tiles of their
              own, each with a shorter art box so both fit: the rail is a
              single card wide and height-capped, and two full-height tiles
              would push the library off the bottom of the quadrant. */}
          <div className={`side-zone-cards${commandIds.length > 1 ? ' command-stack' : ''}`}>
            {commandIds.length > 0 ? (
              commandIds.map((id) => {
                const obj = view.objects[id]
                return obj ? commandZoneTile(obj, commandIds.length > 1) : null
              })
            ) : (
              <div className="card-slot-empty" title="empty command zone" />
            )}
          </div>
        </div>
        {hasAttractions ? (
          <div className="side-zone-section">
            <div className="side-zone-label">Attractions</div>
            <AttractionPiles
              player={pid}
              deckSize={attractionDeckSize}
              junkyard={junkyard}
              onOpenJunkyard={() => openZone('junkyard', pid)}
            />
          </div>
        ) : null}
        <div className="side-zone-section">
          <div className="side-zone-label">Library ({librarySize})</div>
          {/* `data-library-of` is what the draw animation flies a cardback
              out of — an anchor that survives the top card being revealed
              (which swaps the pile below for a real tile). */}
          <div className="side-zone-cards" data-library-of={pid}>
            {topObj ? (
              libraryTopTile(topObj, pid)
            ) : librarySize > 0 ? (
              <div
                className="card-back"
                title={`${librarySize} card${librarySize === 1 ? '' : 's'} face down`}
              >
                <span className="card-back-count">{librarySize}</span>
              </div>
            ) : (
              // An empty library keeps the pile's place and shape, outlined —
              // drawing from it loses the game (rule 704.5b), so it should be
              // as plain to see as a full one.
              <div className="library-empty" title="Library empty">
                <span className="library-empty-count">0</span>
                <span className="library-empty-label">empty</span>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  const handIds = view.zones.hands[seat] ?? []
  // A layout effect, not a plain one: `Table` remounts on every frame it's
  // shown, so the spacing starts back at HAND_CARD_GAP each time, and
  // measured after the browser had painted, the hand showed one frame at
  // that default before snapping to its real spacing. During the mulligan,
  // where the hand fills the popup and the bots' decisions arrive as a run
  // of frames, that was the hand jittering each time an opponent chose.
  useLayoutEffect(() => {
    const row = handRowRef.current
    if (!row) return
    const recompute = () => {
      const cardEl = row.querySelector<HTMLElement>('.hand-card .card-tile')
      // offsetWidth, not getBoundingClientRect().width -- the latter is the
      // *visual* (post-transform) bounding box, which for any card past the
      // fan's uncapped range is rotated by up to HAND_FAN_MAX_ROT_DEG and
      // therefore reports a width inflated well past the card's real,
      // unrotated size (a rotated rectangle's axis-aligned bounding box is
      // always wider than the rectangle itself). Since every card shares the
      // same CSS width regardless of its own rotation, offsetWidth (the
      // layout box, untouched by the `rotate`/`translate` CSS properties)
      // gives the true, stable card width no matter which card in the row
      // happens to get queried. Using the rotated bounding width here was
      // the actual cause of a hand's fan looking wrong past ~16 cards (the
      // point the rotation cap engages): an inflated cw overstates how much
      // overlap is needed, so cards get crushed far tighter than the real
      // available width requires.
      const cw = cardEl?.offsetWidth ?? 0
      const n = row.querySelectorAll('.hand-card').length
      if (cw === 0 || n <= 1) {
        setHandCardGap(HAND_CARD_GAP)
        return
      }
      const naturalTotal = n * cw + (n - 1) * HAND_CARD_GAP
      const available = row.clientWidth
      if (naturalTotal <= available) {
        setHandCardGap(HAND_CARD_GAP)
        return
      }
      const overlap = (available - n * cw) / (n - 1)
      setHandCardGap(Math.max(overlap, -cw * HAND_OVERLAP_FLOOR))
    }
    recompute()
    const observer = new ResizeObserver(recompute)
    observer.observe(row)
    return () => observer.disconnect()
  }, [handIds.length])
  // The card under a resting pointer is a new element after this remount:
  // take up its hover as it stood (`hoverCarry.ts`). After the spacing
  // above, which can move the hand under the pointer before it paints.
  const playerColRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const col = playerColRef.current
    return col === null ? undefined : carryHover(col)
  }, [handCardGap])
  // The fan glides from the last board's hand to this one's — closing round
  // a card played, opening for one drawn — rather than jumping at the
  // remount (`handMotion.ts`). Again from the same places while the
  // spacing settles before this board paints; after that, a re-layout (a
  // resize) only records where the cards are.
  const [handBefore] = useState(handPlacesBefore)
  const handPainted = useRef(false)
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      handPainted.current = true
    })
    return () => cancelAnimationFrame(id)
  }, [])
  useLayoutEffect(() => {
    const row = handRowRef.current
    if (row === null) return
    const prefs = motionPrefs()
    const glide = !handPainted.current && !prefs.reduced && document.visibilityState !== 'hidden'
    return slideHand(row, glide ? handBefore : null, prefs.animScale)
  }, [handCardGap, handIds.length, handBefore])
  // The boards' tiles glide the same way (`tileShift.ts`): a permanent
  // entering or leaving, or a stack splitting, moved every tile after it at
  // the remount. Started in a microtask, so still before this board paints
  // but after everything that measures it as it mounts — the layout effect
  // that publishes the frame's second half is the parent's, and runs after
  // this one: a flight aimed at a tile mid-glide would land where it was.
  const [tilesBefore] = useState(tileSpotsBefore)
  useLayoutEffect(() => {
    const prefs = motionPrefs()
    if (prefs.reduced || document.visibilityState === 'hidden') return
    let cancel: (() => void) | null = null
    let gone = false
    queueMicrotask(() => {
      if (!gone) cancel = glideTiles(tilesBefore, prefs.animScale)
    })
    return () => {
      gone = true
      cancel?.()
    }
  }, [tilesBefore])

  /** Sizes `boardEl`'s tiles to the largest width at which its rows still fit
   * the height its quadrant gives it (`.quadrant-body`'s content box),
   * wrapping to however many rows that width needs. A sparse board's tiles
   * grow into the room they have; a crowded one's shrink, down to
   * MINI_SHRINK_FLOOR, past which the board scrolls instead. App.css's
   * `.board` rule caps the result at a card in hand's width, so a lone land
   * on an empty board doesn't balloon to fill it.
   *
   * A binary search over the width (`game/boardFit.ts`'s `fitWidth`), rather
   * than a step loop or a ratio-based guess: reflowed wrap counts don't scale
   * linearly with tile size, but a wider tile never makes the rows any
   * shorter, so "does it fit at w" is monotonic. Each probe is a forced layout
   * (only of the quadrant — `.quadrant-body` is a size container), and boards
   * are searched often: on every frame shown (`Table` remounts) and every
   * change to a board's tiles. A dozen probes each time made this the page's
   * biggest main-thread cost on a slow laptop (2026-10-13), so the search
   * starts from the width this seat's board last settled on
   * (`boardFitWidths`) — two probes when that's still the answer. It lands
   * where a search from scratch would, so a board still grows back as soon as
   * it has room again (a creature dying, say). */
  const recomputeBoardMiniW = (pid: PlayerId, boardEl: HTMLDivElement) => {
    const scrollArea = boardEl.closest<HTMLElement>('.quadrant-body')
    const first = boardEl.firstElementChild
    const last = boardEl.lastElementChild
    if (
      !scrollArea ||
      !(first instanceof HTMLElement) ||
      !(last instanceof HTMLElement)
    ) {
      return
    }
    const area = getComputedStyle(scrollArea)
    const available =
      scrollArea.clientHeight - parseFloat(area.paddingTop) - parseFloat(area.paddingBottom)
    const own = getComputedStyle(boardEl)
    const chrome =
      parseFloat(own.paddingTop) +
      parseFloat(own.paddingBottom) +
      parseFloat(own.borderTopWidth) +
      parseFloat(own.borderBottomWidth)
    // The rows' own extent, not the board's box. The board is stretched to
    // its quadrant's full height (`.quadrant-body .board-with-sidezone`), so
    // its box is as tall as the command/library rail beside it however small
    // the tiles get -- measuring that is what pinned every board at the
    // floor, since a rail a few pixels taller than its quadrant read as a
    // board that no tile size could ever fit. offsetTop/offsetHeight, not
    // getBoundingClientRect: a tapped tile's rotation is visual overflow,
    // which mustn't count as the board needing less room.
    const fits = (width: number): boolean => {
      boardEl.style.setProperty('--mini-w-fit', `${width}px`)
      return last.offsetTop + last.offsetHeight - first.offsetTop + chrome <= available
    }
    // What the fit depends on: the room, and how many tiles each row holds
    // (a land turned creature moves rows) and what's in them (an attachment,
    // a chip). Unchanged since the last search — the usual case, a frame
    // that moved something elsewhere — its width stands without a probe.
    // Each probe restyles every tile under the board (`--mini-w-fit` is
    // inherited), so this is most of what a frame used to cost a slow
    // machine (a performance trace, 2026-10-13).
    const clientWidth = boardEl.clientWidth
    const rows = Array.from(boardEl.children, (row) => row.childElementCount).join(',')
    const key = `${available}|${chrome}|${clientWidth}|${rows}|${boardEl.getElementsByTagName('*').length}`
    const known = boardFitWidths.get(pid)
    const set = (width: number) => {
      // Only a change is written: a write restyles the board.
      if (boardEl.style.getPropertyValue('--mini-w-fit') !== `${width}px`) {
        boardEl.style.setProperty('--mini-w-fit', `${width}px`)
      }
      boardFitWidths.set(pid, width)
      boardFitKeys.set(pid, key)
    }
    if (known !== undefined && boardFitKeys.get(pid) === key) {
      set(known)
      return
    }
    // A tile is never wider than its board, and past App.css's cap every
    // width lays out the same, so the upper bound only has to be big enough.
    // Crowded even at the floor, it stays there and the board scrolls.
    // The last probe may have been another width: `set` puts it right.
    set(fitWidth(fits, MINI_SHRINK_FLOOR, clientWidth, known))
  }
  // Two triggers to recompute a board: its scrollable area resizing (window
  // resize, a layout change) and its own tile count changing (a permanent
  // entering/leaving) -- the latter doesn't necessarily change
  // .quadrant-body's own box size (it's the *content* that grew, and
  // overflow:auto means that alone doesn't resize the scrolling box), so
  // ResizeObserver alone wouldn't catch it; a MutationObserver on each
  // board's subtree does. One shared instance of each rather than one
  // ref/effect per player -- see boardElsRef's comment above.
  useEffect(() => {
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        for (const [pid, boardEl] of boardElsRef.current) {
          if (boardEl.closest('.quadrant-body') === entry.target) recomputeBoardMiniW(pid, boardEl)
        }
      }
    })
    const mutationObserver = new MutationObserver((mutations) => {
      const changed = new Set<HTMLDivElement>()
      for (const m of mutations) {
        const boardEl = (m.target as HTMLElement).closest<HTMLDivElement>('.board')
        if (boardEl) changed.add(boardEl)
      }
      for (const [pid, boardEl] of boardElsRef.current) {
        if (changed.has(boardEl)) recomputeBoardMiniW(pid, boardEl)
      }
    })
    boardResizeObserverRef.current = resizeObserver
    boardMutationObserverRef.current = mutationObserver
    for (const [pid, el] of boardElsRef.current) {
      const scrollArea = el.closest('.quadrant-body')
      if (scrollArea) resizeObserver.observe(scrollArea)
      mutationObserver.observe(el, { childList: true, subtree: true })
      recomputeBoardMiniW(pid, el)
    }
    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
    }
  }, [])
  // One ref callback per seat for this mount: a new function each render
  // would have React detach and reattach the board — and search its fit —
  // on every render, a hover's included.
  const [boardRefs] = useState(() => new Map<PlayerId, (el: HTMLDivElement | null) => void>())
  const registerBoardEl = (pid: PlayerId) => {
    let ref = boardRefs.get(pid)
    if (ref === undefined) {
      ref = attachBoardEl(pid)
      boardRefs.set(pid, ref)
    }
    return ref
  }
  const attachBoardEl = useCallback(
    (pid: PlayerId) => (el: HTMLDivElement | null) => {
      const prev = boardElsRef.current.get(pid)
      if (prev) {
        const prevScrollArea = prev.closest('.quadrant-body')
        if (prevScrollArea) boardResizeObserverRef.current?.unobserve(prevScrollArea)
      }
      if (el) {
        boardElsRef.current.set(pid, el)
        const scrollArea = el.closest('.quadrant-body')
        if (scrollArea) boardResizeObserverRef.current?.observe(scrollArea)
        boardMutationObserverRef.current?.observe(el, { childList: true, subtree: true })
        recomputeBoardMiniW(pid, el)
      } else {
        boardElsRef.current.delete(pid)
      }
    },
    [],
  )
  const onlineOf = (pid: PlayerId): boolean | null =>
    game.seats.find((s) => s.player === pid)?.online ?? null
  // Exile is one shared zone (not per-player) — split it by each object's
  // owner so it can be shown/browsed per player-panel like the graveyard is.
  // By the view's owner list, which a face-down card is on too: it has no
  // object here for any seat that can't look at it.
  const exileOf = (pid: PlayerId): readonly ObjectId[] =>
    view.zones.exile.filter((id) => view.zones.exileOwners[id] === pid)
  /** A card in a graveyard or in exile this seat can do something with now:
   * cast it (flashback, escape, a permission — any cast that names where
   * it's from), play it as a land, or activate an ability of it that works
   * from there. What the zone viewer offers, and what lights the zone's
   * button on a player's panel. */
  const playableOutOfZone = (id: ObjectId): boolean =>
    castByCard.get(id)?.via !== undefined || landByCard.has(id) || abilitiesBySource.has(id)
  const openZone =(zone: OpenZone['zone'], player: PlayerId) => setZoneView({ zone, player })
  // The browsed zone as this frame's view has it: its cards now, not when it
  // was opened.
  const zoneView = ((): {
    readonly title: string
    readonly ids: readonly ObjectId[]
    /** Draws what isn't in `view.objects` (emblems); the view's objects otherwise. */
    readonly resolve?: (id: ObjectId) => VisibleObject | undefined
  } | null => {
    if (openZoneOf === null) return null
    const pid = openZoneOf.player
    const whose = possessive(playerLabel(pid, game.seats))
    switch (openZoneOf.zone) {
      case 'graveyard':
        return { title: `${whose} graveyard`, ids: view.zones.graveyards[pid] ?? [] }
      case 'exile':
        return { title: `${whose} exile`, ids: exileOf(pid) }
      case 'sideboard':
        return { title: 'Your sideboard', ids: view.zones.sideboard }
      case 'companion': {
        const card = view.players[pid]?.companion ?? null
        return { title: `${whose} companion`, ids: card === null ? [] : [card] }
      }
      case 'hand':
        return { title: `${whose} hand`, ids: view.zones.hands[pid] ?? [] }
      // Face up in the command zone, everyone's to look at (rule 717.6a).
      case 'junkyard':
        return { title: `${whose} junkyard`, ids: view.players[pid]?.junkyard ?? [] }
      case 'emblems': {
        // Their emblems, then the delayed abilities they control waiting to
        // trigger (the user, 2026-11-25: what returns at end of turn, what
        // rebounds at their next upkeep).
        const ownerOf = (p: PlayerId) => (p === seat ? 'your' : possessive(playerLabel(p, game.seats)))
        const emblems = view.emblems.flatMap((e, i) => (e.owner === pid ? [emblemToVisible(e, i)] : []))
        const delayed = (view.delayedTriggers ?? []).flatMap((d, i) =>
          d.controller === pid ? [delayedToVisible(d, i, ownerOf, view.objects)] : [],
        )
        // Then what resolved spells and abilities left on them for a while
        // (the user, 2026-11-24: "include end of turn effects").
        const lasting = (view.lastingEffects ?? []).flatMap((e, i) =>
          e.player === pid ? [lastingToVisible(e, i, ownerOf)] : [],
        )
        const cards = [...emblems, ...delayed, ...lasting]
        const byId = new Map(cards.map((c) => [c.id, c]))
        const parts = [
          emblems.length > 0 ? 'emblems' : null,
          delayed.length > 0 ? 'delayed abilities' : null,
          lasting.length > 0 ? 'effects' : null,
        ].filter((p): p is string => p !== null)
        const title = `${whose} ${parts.length === 0 ? 'emblems' : parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`}`
        return { title, ids: cards.map((c) => c.id), resolve: (id) => byId.get(id) }
      }
    }
  })()

  let controls: ReactNode
  if (view.result.over) {
    controls = (
      <div className="controls">
        <strong>
          {view.result.winner ? `${playerLabel(view.result.winner, game.seats)} wins` : 'Draw'}
        </strong>
        <span className="muted">{view.result.reason}</span>
        <button type="button" onClick={() => window.location.assign('/')}>
          Main menu
        </button>
      </div>
    )
  } else if (mode === 'choose-enchant' && enchantAction) {
    // The Aura may still be somewhere this seat can't see (a library it's
    // being tutored out of), so its name comes with the decision.
    controls = (
      <div className="controls">
        <span>
          {askedBy ?? game.nameOf(enchantAction.source)} is entering the
          battlefield — {enchantGraveyardIds.length > 0 ? 'choose the card' : `click ${(enchantAction.players ?? []).length > 0 ? 'the player' : 'what'}`} it enchants.
        </span>
        {enchantGraveyardIds.length > 0 && decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'choose-permanent-or-player' && permanentOrPlayerAction) {
    // Untargeted: anything highlighted can be chosen, hexproof or not.
    const players = permanentOrPlayerAction.eligible.some((t) => t.kind === 'player')
    const permanents = permanentOrPlayerAction.eligible.some((t) => t.kind === 'object')
    controls = (
      <div className="controls">
        <span>
          {askedBy ?? game.nameOf(permanentOrPlayerAction.source)}:{' '}
          {permanentOrPlayerAction.prompt} —{' '}
          {permanentOrPlayerCardIds.length > 0
            ? 'choose one of the cards shown.'
            : `click ${permanents && players ? 'a highlighted permanent or player' : players ? 'a player' : 'a highlighted permanent'}.`}
        </span>
        {permanentOrPlayerCardIds.length > 0 && decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'order-triggers' && triggerOrderAction) {
    controls = (
      <TriggerOrder
        triggers={triggerOrderAction.triggers}
        why={triggerOrderAction.why}
        onConfirm={(order) => game.dispatch({ type: 'order-triggers', player: seat, order })}
      />
    )
  } else if (mode === 'legend-rule' && legendAction) {
    // Copies of one legend share a name, so buttons couldn't tell them apart:
    // the choice is made on the board, where each shows its own state.
    controls = (
      <div className="controls">
        <span>
          You control more than one {legendAction.name} — click the one to keep. The rest go to
          the graveyard.
        </span>
        <button
          type="button"
          onClick={() =>
            game.dispatch({ type: 'legend-rule', player: seat, keep: legendAction.options[0] })
          }
        >
          Keep the oldest
        </button>
      </div>
    )
  } else if (mode === 'choose-copy' && copyChoiceAction) {
    // Picked on the board, where each permanent shows what it is (Clone's
    // options are creatures, Vesuva's lands, Sculpting Steel's artifacts): two copies
    // of one card are two buttons with the same name.
    controls = (
      <div className="controls">
        <span>{askerName(copyChoiceAction.source)} — click the permanent to copy</span>
        <button
          type="button"
          onClick={() => game.dispatch({ type: 'choose-copy', player: seat, copy: null })}
        >
          Copy nothing
        </button>
      </div>
    )
  } else if (mode === 'choose-creature-type' && creatureTypeChoiceAction?.catalog) {
    // The full creature-type catalog is far too many buttons for this strip —
    // it's answered in the `CreatureTypePicker` popup rendered below.
    controls = (
      <div className="controls">
        <span>{askerName(creatureTypeChoiceAction.source)} — choosing a creature type</span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'choose-card-name' && cardNameChoiceAction) {
    // Thousands of names: answered in the `CreatureTypePicker` popup below,
    // as a whole catalogue of creature types is.
    controls = (
      <div className="controls">
        <span>
          {askerName(cardNameChoiceAction.source)} — choosing {cardNameChoiceAction.label}
        </span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'choose-creature-type' && creatureTypeChoiceAction?.looked) {
    // A hand looked at before the choice (Arachne, Psionic Weaver): hand and
    // answers are one popup, rendered below.
    controls = (
      <div className="controls">
        <span>{askerName(creatureTypeChoiceAction.source)} — looking at a hand, then choosing</span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'choose-creature-type' && creatureTypeChoiceAction) {
    // A short fixed menu reusing the same decision (Heraldic Banner's colours,
    // Frontier Siege's Khans/Dragons) — plain buttons still fit.
    controls = (
      <div className="controls">
        <span>
          {askerName(creatureTypeChoiceAction.source)} —{' '}
          {creatureTypeChoiceAction.prompt ??
            (creatureTypeChoiceAction.options.every((t) => view.turnOrder.includes(t as PlayerId))
              ? 'choose its protector'
              : creatureTypeChoiceAction.options.every((t) => t in COLOR_CHOICE_NAMES)
                ? 'choose a color'
                : creatureTypeChoiceAction.options.every((t) => BASIC_LAND_TYPES.has(t))
                  ? 'choose a basic land type'
                  : creatureTypeChoiceAction.options.every((t) => t === 'odd' || t === 'even')
                    ? 'choose odd or even'
                    : // What it enters with: riot's and unleash's own words,
                      // the keyword named, since the card often doesn't print
                      // it (riot granted by another card).
                      creatureTypeChoiceAction.entersWith === 'riot'
                      ? 'riot: enters with a +1/+1 counter or haste'
                      : creatureTypeChoiceAction.entersWith === 'unleash'
                        ? 'unleash: enter with a +1/+1 counter (it then can’t block while it has one) or with none'
                        : creatureTypeChoiceAction.options.every((t) => CARD_TYPE_WORDS.has(t))
                          ? 'choose a card type'
                          : creatureTypeChoiceAction.options.every((t) => /^\d+$/.test(t))
                            ? // Read ahead (rule 702.155a): the chapter a Saga starts on.
                              view.objects[creatureTypeChoiceAction.source]?.subtypes.includes('Saga') === true
                              ? 'read ahead: choose the chapter to start on'
                              : 'choose a number'
                            : 'choose one')}
        </span>
        {creatureTypeChoiceAction.options.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() =>
              game.dispatch({ type: 'choose-creature-type', player: seat, creatureType: t })
            }
          >
            {/* A battle's protector is chosen among players (rule 310.9a). */}
            {/* A colour's letter is its name only in a menu of colours: "choose
                a letter" offers B and G as letters. */}
            {view.turnOrder.includes(t as PlayerId)
              ? playerLabel(t as PlayerId, game.seats)
              : ((creatureTypeChoiceAction.options.every((o) => o.length !== 1 || o in COLOR_CHOICE_NAMES)
                  ? COLOR_CHOICE_NAMES[t]
                  : undefined) ??
                SECTOR_CHOICE_NAMES[t] ??
                t)}
          </button>
        ))}
      </div>
    )
  } else if (mode === 'choose-modes' && modesChoiceAction) {
    const { minModes, maxModes, modeTexts, modePlayers, source, ward, about, aboutCard, sameForAll, orNone, xCost, context } = modesChoiceAction
    // "You may pay {X}" / "one or more {E}" / "any amount of {E}": the X
    // sent with a yes, from `minX` (0 unless one or more) to `maxX`.
    const xMin = xCost?.minX ?? 0
    const xMax = xCost?.maxX ?? 0
    const xPaid = Math.max(xMin, Math.min(xMax, modeX ?? xMax))
    const withX = xCost !== undefined ? { xValue: xPaid } : {}
    // "Unless you waterbend {2}" (rule 701.67a): a yes asks which artifacts
    // and creatures tap first, starting from the offer's proof.
    const sendModes = (action: Extract<Action, { type: 'choose-modes' }>) => {
      const bend = modesChoiceAction.waterbend
      if (bend !== undefined && action.modes.length > 0 && bend.max > 0) {
        setPendingWaterbend({ action, offer: bend, max: bend.max, least: bend.proof.length, picks: [...bend.proof] })
      } else game.dispatch(action)
    }
    // A choice among players (Tasigur's "you choose an opponent") reads with
    // their names; the engine's own text names the seat. So does a mode
    // naming seats that isn't about one of them (Reverse the Sands' "p2 gets
    // 5 life").
    const modeLabel = (i: number): ReactNode => {
      const player = modePlayers?.[i] ?? null
      if (player === null) return <Symbols text={withNames(modeTexts[i], game.seats, game.nameOf)} />
      // A mode naming its player in its own words (a gift's "Promise the
      // gift to …") keeps them; otherwise it's "Choose …".
      return modeTexts[i].includes(player)
        ? withNames(modeTexts[i], game.seats, game.nameOf)
        : `Choose ${playerLabel(player, game.seats)}`
    }
    // A "may" — one mode, yes or no. Up to one of several (an additional
    // vote, "time" or "knowledge" or none) is one button each plus none.
    const optional = minModes === 0 && maxModes === 1 && modeTexts.length === 1
    // The question with who or what it's about named in it ("attacking Carol?"
    // for myriad's "attacking this player?", "put Rootbound Crag on top" for
    // Sylvan Library's "this card", "put Shock into your hand" for Tainted
    // Pact's "that card", Primal Surge's "the exiled card"), any seat id in it
    // a name.
    const aboutCardWords = /\b(?:(?:this|that) (?:card|creature|permanent|spell|[A-Z][\w'-]*)|the (?:exiled|drawn|discarded) card)\b/
    const aboutNamed = withNames(
      about !== undefined && /\b(this|that) player\b/.test(modeTexts[0] ?? '')
        ? (modeTexts[0] ?? '').replace(/\b(this|that) player\b/, playerLabel(about, game.seats))
        : aboutCard !== undefined && aboutCardWords.test(modeTexts[0] ?? '')
          ? (modeTexts[0] ?? '').replace(aboutCardWords, game.nameOf(aboutCard))
          : (modeTexts[0] ?? ''),
      game.seats,
      game.nameOf,
    )
    const oneOrNone = minModes === 0 && maxModes === 1 && modeTexts.length > 1
    const single = (minModes === 1 || oneOrNone) && maxModes === 1
    const toggle = (i: number) =>
      setModePicks((prev) =>
        prev.includes(i)
          ? prev.filter((x) => x !== i)
          : prev.length >= maxModes
            ? [...prev.slice(1), i]
            : [...prev, i],
      )
    // A choice among modes with identical triggers under it: ticked, the
    // answer goes for all of them (a "you may" has its own buttons below).
    const offerForAll = !optional && sameForAll !== undefined
    const forAll = offerForAll && modesForAll ? { forAll: true } : {}
    controls = (
      <div className="controls">
        <span>
          {askerName(source)} —{' '}
          {optional
            ? <Symbols text={aboutNamed} />
            : oneOrNone
              ? 'choose one, or none'
              : single
                ? // Every option a player (Baleful Mastery's "an opponent of
                  // your choice"): say so.
                  modePlayers !== undefined && modePlayers.every((p) => p !== null)
                  ? modePlayers.includes(seat)
                    ? 'choose a player'
                    : 'choose an opponent'
                  : 'choose one'
                : `${orNone ? 'you may choose' : 'choose'} ${minModes === maxModes ? minModes : `${minModes}–${maxModes}`}`}
          {/* The same question once per player (myriad): which one this is,
              named in the question where it says "this player". */}
          {about !== undefined && !(optional && aboutNamed !== modeTexts[0]) ? ` — ${playerLabel(about, game.seats)}` : ''}
          {/* …or once per card (Sylvan Library), named where it says "this card". */}
          {aboutCard !== undefined && !(optional && aboutNamed !== modeTexts[0]) ? ` — ${game.nameOf(aboutCard)}` : ''}
        </span>
        {/* The asking ability's own words, where the question alone doesn't
            say what answering does (an "unless", a "may … if you do"). */}
        {context !== undefined ? (
          <span className="modes-context">
            <Symbols text={context} />
          </span>
        ) : null}
        {offerForAll ? (
          <label
            className="modes-for-all"
            title={`The same choice for this trigger and the ${sameForAll} identical ${sameForAll === 1 ? 'one' : 'ones'} under it on the stack`}
          >
            <input type="checkbox" checked={modesForAll} onChange={(e) => setModesForAll(e.target.checked)} />
            Same for all {(sameForAll ?? 0) + 1}
          </label>
        ) : null}
        {optional ? (
          <>
            {xCost !== undefined && (
              <>
                <span>
                  {xCost.energy ? (
                    <>Pay <Symbols text="{E}" /> ×</>
                  ) : xCost.times !== undefined ? (
                    <>Pay <Symbols text={xCost.times} /> ×</>
                  ) : (
                    'X ='
                  )}
                </span>
                <input
                  type="number"
                  aria-label="X"
                  min={xMin}
                  max={xMax}
                  value={xPaid}
                  onChange={(e) =>
                    setModeX(Math.max(xMin, Math.min(xMax, Math.floor(Number(e.target.value) || 0))))
                  }
                  style={{ width: '4rem' }}
                />
                <span>(max {xMax})</span>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setModeX(null)
                askLifeThen(modesChoiceAction,(life) =>
                  sendModes({ type: 'choose-modes', player: seat, modes: [0], ...withX, ...life }),
                )
              }}
            >
              {ward || xCost !== undefined || modesChoiceAction.waterbend !== undefined ? 'Pay' : 'Yes'}
            </button>
            <button
              type="button"
              onClick={() => {
                setModeX(null)
                game.dispatch({ type: 'choose-modes', player: seat, modes: [] })
              }}
            >
              {ward || xCost !== undefined || modesChoiceAction.waterbend !== undefined ? `Don't pay` : 'No'}
            </button>
            {/* Identical triggers still on the stack under this one: answer
                them all now. Each still resolves on its own. */}
            {sameForAll !== undefined && (
              <>
                <button
                  type="button"
                  title={`The same answer for this trigger and the ${sameForAll} identical ${sameForAll === 1 ? 'one' : 'ones'} under it on the stack`}
                  onClick={() => {
                    setModeX(null)
                    askLifeThen(modesChoiceAction,(life) =>
                      sendModes({ type: 'choose-modes', player: seat, modes: [0], forAll: true, ...withX, ...life }),
                    )
                  }}
                >
                  Yes to all {sameForAll + 1}
                </button>
                <button
                  type="button"
                  title={`The same answer for this trigger and the ${sameForAll} identical ${sameForAll === 1 ? 'one' : 'ones'} under it on the stack`}
                  onClick={() => {
                    setModeX(null)
                    game.dispatch({ type: 'choose-modes', player: seat, modes: [], forAll: true })
                  }}
                >
                  No to all {sameForAll + 1}
                </button>
              </>
            )}
          </>
        ) : single ? (
          <>
            {modeTexts.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() =>
                  askLifeThen(modesChoiceAction,(life) =>
                    sendModes({ type: 'choose-modes', player: seat, modes: [i], ...forAll, ...life }),
                  )
                }
              >
                {modeLabel(i)}
              </button>
            ))}
            {planesLookedAt !== undefined && decisionCollapsed ? (
              <button type="button" onClick={() => setDecisionCollapsed(false)}>
                Show cards
              </button>
            ) : null}
            {oneOrNone && (
              <button
                type="button"
                onClick={() => game.dispatch({ type: 'choose-modes', player: seat, modes: [], ...forAll })}
              >
                Choose none
              </button>
            )}
          </>
        ) : (
          <>
            {modeTexts.map((_, i) => (
              <button
                key={i}
                type="button"
                className={modePicks.includes(i) ? 'selected' : undefined}
                aria-pressed={modePicks.includes(i)}
                onClick={() => toggle(i)}
              >
                {modeLabel(i)}
              </button>
            ))}
            <button
              type="button"
              className="primary"
              disabled={modePicks.length < minModes || modePicks.length > maxModes}
              onClick={() =>
                askLifeThen(modesChoiceAction,(life) =>
                  sendModes({ type: 'choose-modes', player: seat, modes: [...modePicks], ...forAll, ...life }),
                )
              }
            >
              Confirm
            </button>
            {/* "You may choose two" (Shadrix Silverquill): none at all is an
                answer too, never just one. */}
            {orNone && (
              <button
                type="button"
                onClick={() => game.dispatch({ type: 'choose-modes', player: seat, modes: [], ...forAll })}
              >
                Choose none
              </button>
            )}
          </>
        )}
      </div>
    )
  } else if (mode === 'choose-cast-modes' && pendingModes?.cast.castModal) {
    const cm = pendingModes.cast.castModal
    const picked = pendingModes.picked
    const uncastable = (i: number) =>
      cm.modes[i].targetOptions.some((o) => o.length === 0)
    // Spree (rule 702.172a): each mode adds its own cost, so only some sets
    // of modes can be paid for together — the offer's `modeSets`. A mode is
    // open while some payable set holds it beside what's picked, and Confirm
    // waits for picks that are one of those sets.
    // Pawprints (rule 700.2i) likewise, where a set may hold a mode twice.
    const sets = cm.modeSets
    const copiesIn = (set: readonly number[], i: number) => set.filter((p) => p === i).length
    const within = (picks: readonly number[], set: readonly number[]) =>
      picks.every((p) => copiesIn(picks, p) <= copiesIn(set, p))
    const fits = (picks: readonly number[]) => sets === undefined || sets.some((s) => within(picks, s))
    const complete =
      sets === undefined
        ? picked.length >= cm.minModes && picked.length <= cm.maxModes
        : sets.some((s) => s.length === picked.length && within(picked, s))
    // "You may choose the same mode more than once" (rule 700.2d): each
    // click adds another copy of the mode, up to the most allowed; Clear
    // starts over.
    const repeat = cm.repeatModes === true
    const copies = (i: number) => copiesIn(picked, i)
    const budget = cm.pawprintBudget
    const spent = picked.reduce((n, i) => n + (cm.modes[i].pawprints ?? 1), 0)
    const toggle = (i: number) =>
      setPendingModes((prev) =>
        prev === null
          ? prev
          : {
              ...prev,
              picked: repeat
                ? prev.picked.length >= cm.maxModes
                  ? prev.picked
                  : [...prev.picked, i]
                : prev.picked.includes(i)
                ? prev.picked.filter((x) => x !== i)
                : prev.picked.length >= cm.maxModes
                  ? [...prev.picked.slice(1), i]
                  : [...prev.picked, i],
            },
      )
    controls = (
      <div className="controls">
        <span>
          {pendingModes.cast.cardName} — choose{' '}
          {budget !== undefined ? (
            <>
              up to {budget} <Symbols text="{P}" /> worth of modes ({spent}/{budget})
            </>
          ) : cm.modesX === true ? (
            // "Choose X": as many modes as the X it pays for, up to what it can.
            <>
              X modes (X = {picked.length}, at most {cm.maxModes}
              {cm.repeatModes === true && '; a mode may repeat'})
            </>
          ) : (
            <>
              {cm.minModes === cm.maxModes ? cm.minModes : `${cm.minModes}–${cm.maxModes}`}
              {cm.repeatModes === true && ` (a mode may repeat — ${picked.length}/${cm.maxModes})`}
            </>
          )}
        </span>
        {cm.modes.map((m, i) => (
          <button
            key={i}
            type="button"
            className={picked.includes(i) ? 'selected' : undefined}
            aria-pressed={picked.includes(i)}
            disabled={
              repeat
                ? uncastable(i) || picked.length >= cm.maxModes || !fits([...picked, i])
                : (uncastable(i) || !fits([...picked, i])) && !picked.includes(i)
            }
            onClick={() => toggle(i)}
          >
            <Symbols text={m.text} />
            {repeat && copies(i) > 0 && ` ×${copies(i)}`}
          </button>
        ))}
        {repeat && (
          <button
            type="button"
            disabled={picked.length === 0}
            onClick={() => setPendingModes((prev) => (prev === null ? prev : { ...prev, picked: [] }))}
          >
            Clear
          </button>
        )}
        <button
          type="button"
          disabled={!complete}
          className="primary"
          onClick={confirmModes}
        >
          Confirm
        </button>
        <button type="button" onClick={() => setPendingModes(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'choose-tap' && pendingTap) {
    const { action, offer, picks } = pendingTap
    const what =
      action.type === 'cast-spell' || action.type === 'activate-ability'
        ? game.nameOf(action.type === 'cast-spell' ? action.card : action.source)
        : ''
    // Crew (rule 702.122a): any number of creatures, their powers adding up
    // to at least N.
    const power = tapPicksPower(offer, picks)
    // "Tap two untapped creatures you control that share a creature type"
    // (Weight of Conscience): the engine's own check, so Confirm isn't
    // refused after the fact.
    const typesOf = offer.creatureTypes
    const shareNoType =
      typesOf !== undefined && picks.length > 1 && !shareACreatureType(picks.map((id) => typesOf[realId(id)] ?? []))
    controls = (
      <div className="controls">
        <span>
          {offer.anyNumber === true
            ? offer.count > 0
              ? `${what}: tap at least ${offer.count} — ${picks.length} chosen`
              : `${what}: tap any number — ${picks.length} chosen`
            : offer.totalPower !== undefined
              ? `${what}: tap creatures with total power ${offer.totalPower} — power ${power}/${offer.totalPower}`
              : `${what}: tap ${offer.count} — ${picks.length}/${offer.count} chosen`}
          {offer.creatureTypes !== undefined ? (shareNoType ? ' · these share no creature type' : ' · sharing a creature type') : ''}
        </span>
        <button
          type="button"
          className="primary"
          disabled={
            offer.anyNumber === true
              ? // A per-tap reduction's fewest (Explosive Singularity).
                picks.length < offer.count
              : offer.totalPower !== undefined
                ? power < offer.totalPower
                : picks.length !== offer.count || shareNoType
          }
          onClick={() => {
            setPendingTap(null)
            game.dispatch({ ...action, tap: [...picks] } as Action)
          }}
        >
          Confirm
        </button>
        <button type="button" onClick={() => setPendingTap(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'split-mana' && manaSplitAsk) {
    // "N mana in any combination of …", how many of each colour, as one
    // answer — the engine used to ask each unit's colour in turn, fifty times
    // for a big Klauth attack (a live report, 2026-10-08). The same strip
    // asks for a mana ability activated by hand with too many splits to list.
    const byHand = splitManaAction ? null : pendingManaSplit
    const { colors, amount } = manaSplitAsk
    const sum = colors.reduce((n, c) => n + (manaSplit[c] ?? 0), 0)
    controls = (
      <div className="controls">
        <span>
          Add {amount} mana in any combination — {sum}/{amount}
        </span>
        <span className="stack-counts">
          {colors.map((color) => {
            const count = manaSplit[color] ?? 0
            return (
              <CountStepper
                key={color}
                label={`{${color}}`}
                symbol={<Symbols text={`{${color}}`} />}
                count={count}
                max={count + (amount - sum)}
                showMax={false}
                maxButton
                onChange={(n) => setManaSplit((cur) => ({ ...cur, [color]: n }))}
              />
            )
          })}
        </span>
        <button
          type="button"
          disabled={sum !== amount}
          onClick={() => {
            const counts = Object.fromEntries(
              colors.flatMap((c): [string, number][] => ((manaSplit[c] ?? 0) > 0 ? [[c, manaSplit[c] ?? 0]] : [])),
            )
            setManaSplit({})
            if (byHand) {
              // The split's picks first, then any after them as the offer
              // has them (a triggered mana ability's).
              const picks = colors.flatMap((c) => Array<ManaType>(manaSplit[c] ?? 0).fill(c))
              setPendingManaSplit(null)
              startAbility({ ...byHand, manaColors: [...picks, ...(byHand.manaColors ?? []).slice(amount)] })
            } else game.dispatch({ type: 'split-mana', player: seat, counts } as Action)
          }}
        >
          Add mana
        </button>
        {byHand ? (
          <button
            type="button"
            onClick={() => {
              setManaSplit({})
              setPendingManaSplit(null)
            }}
          >
            Cancel
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'venture' && ventureAction) {
    // Rule 701.49: the room at a fork (or the dungeon to enter) is picked on
    // the map, in the popup below; the strip only says so, with the way back
    // to it once "View board" has hidden it. The initiative's venture comes
    // from no card (rule 726.2), so its source isn't in the view: no prefix.
    const what =
      ventureAction.dungeons !== undefined
        ? 'venture into the dungeon: choose a dungeon'
        : `venture into ${ventureAction.maps[0]?.name ?? 'the dungeon'}: choose the next room`
    controls = (
      <div className="controls">
        <span>
          {view.objects[ventureAction.source] !== undefined
            ? `${askerName(ventureAction.source)} — ${what}`
            : what.charAt(0).toUpperCase() + what.slice(1)}
        </span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'remove-counters' && removeCountersAction) {
    // "Remove a +1/+1 counter from a creature you control", "three counters
    // from among creatures you control", "up to four charge counters": how
    // many of each kind from each, between the offer's min and max in all.
    const offer = removeCountersAction
    const key = (object: string, kind: string): string => `${object}|${kind}`
    const removals = offer.eligible.flatMap((e) =>
      Object.keys(e.counters).flatMap((kind) => {
        const count = counterPicks[key(e.object, kind)] ?? 0
        return count > 0 ? [{ object: e.object, kind, count }] : []
      }),
    )
    const sum = removals.reduce((n, r) => n + r.count, 0)
    const fromObjects = new Set(removals.map((r) => r.object))
    const shareOf = (object: string): number =>
      removals.filter((r) => r.object === object).reduce((n, r) => n + r.count, 0)
    const valid =
      sum >= offer.min && sum <= offer.max && (offer.single !== true || fromObjects.size <= 1)
    controls = (
      <div className="controls">
        <span>
          {askedBy !== null ? `${askedBy}: ` : ''}
          {offer.prompt} — {sum}
          {offer.min === offer.max ? `/${offer.max}` : ` (${offer.min}–${offer.max})`}
        </span>
        <span className="stack-counts">
          {offer.eligible.flatMap((e) =>
            Object.entries(e.counters).map(([kind, has]) => {
              const count = counterPicks[key(e.object, kind)] ?? 0
              // All from one permanent: another's are closed once one is picked.
              const closed = offer.single === true && fromObjects.size > 0 && !fromObjects.has(e.object)
              const room = Math.min(
                has,
                count + (offer.max - sum),
                offer.perObject === undefined ? has : count + (offer.perObject - shareOf(e.object)),
              )
              return (
                <CountStepper
                  key={key(e.object, kind)}
                  label={`${game.nameOf(e.object)}: ${kind} (${has})`}
                  count={count}
                  max={closed ? count : room}
                  showMax={false}
                  onChange={(n) => setCounterPicks((cur) => ({ ...cur, [key(e.object, kind)]: n }))}
                />
              )
            }),
          )}
        </span>
        <button type="button" disabled={sum === 0} onClick={() => setCounterPicks({})}>
          Clear
        </button>
        <button
          type="button"
          className="primary"
          disabled={!valid}
          onClick={() => {
            setCounterPicks({})
            game.dispatch({ type: 'remove-counters', player: seat, removals } as Action)
          }}
        >
          Remove
        </button>
      </div>
    )
  } else if (mode === 'time-travel' && timeTravelAction) {
    // Rule 701.56a: for each permanent you control with a time counter and
    // each suspended card you own, add one, remove one, or neither — all at
    // once, so one answer for the lot. Permanents are clicked on the board,
    // the brush saying which way; a suspended card is in exile, off the
    // board, so it alone gets a row here.
    const pickFor = (id: string): 1 | -1 | 0 => timeTravelPicks[id] ?? 0
    const setPick = (id: string, delta: 1 | -1 | 0) =>
      setTimeTravelPicks((cur) => {
        const next = { ...cur }
        if (delta === 0) delete next[id]
        else next[id] = delta
        return next
      })
    const suspendedHere = timeTravelAction.eligible.filter((id) => view.objects[id]?.zone === 'exile')
    const onBoard = timeTravelAction.eligible.length - suspendedHere.length
    const adding = timeTravelAction.eligible.filter((id) => pickFor(id) === 1).length
    const removing = timeTravelAction.eligible.filter((id) => pickFor(id) === -1).length
    controls = (
      <div className="controls">
        <span>
          {askedBy !== null ? `${askedBy}: ` : ''}
          Time travel · +{adding} / −{removing}
          {onBoard > 0 ? ' — click your permanents to add or remove a time counter' : ''}
        </span>
        {onBoard > 0 &&
          ([1, -1] as const).map((brush) => (
            <button
              key={brush}
              type="button"
              className={timeTravelBrush === brush ? 'selected' : undefined}
              aria-pressed={timeTravelBrush === brush}
              onClick={() => setTimeTravelBrush(brush)}
            >
              {brush === 1 ? 'Add a counter' : 'Remove a counter'}
            </button>
          ))}
        {suspendedHere.map((id) => (
          <span key={id} className="stack-counts">
            <span>
              {game.nameOf(id)} (suspended, {(view.objects[id]?.counters?.time ?? 0) + pickFor(id)} time)
            </span>
            {([-1, 0, 1] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                className={pickFor(id) === delta ? 'selected' : undefined}
                aria-pressed={pickFor(id) === delta}
                onClick={() => setPick(id, delta)}
              >
                {delta === -1 ? '−1' : delta === 1 ? '+1' : 'Leave'}
              </button>
            ))}
          </span>
        ))}
        <button type="button" disabled={adding + removing === 0} onClick={() => setTimeTravelPicks({})}>
          Clear
        </button>
        {/* Never disabled: leaving everything as it is is an answer too. */}
        <button
          type="button"
          className={adding + removing > 0 ? 'primary' : undefined}
          onClick={() => {
            const ids = timeTravelAction.eligible
            const add = ids.filter((id) => pickFor(id) === 1)
            const remove = ids.filter((id) => pickFor(id) === -1)
            setTimeTravelPicks({})
            game.dispatch({ type: 'time-travel', player: seat, add, remove } as Action)
          }}
        >
          Confirm
        </button>
      </div>
    )
  } else if (mode === 'choose-division' && pendingDivision) {
    // At least 1 each, all of it (rule 601.2d): a share can grow only by what
    // the others can spare (game/divideShares.ts).
    const { total, of: dividing, upTo, targets: divTargets, shares, verb, resume } = pendingDivision
    const sum = shares.reduce((a, b) => a + b, 0)
    controls = (
      <div className="controls">
        <span>
          Divide {upTo ? 'up to ' : ''}
          {total} {dividing} — {sum}/{total}
        </span>
        <span className="stack-counts">
          {divTargets.map((ref, i) => (
            <CountStepper
              key={ref.kind === 'player' ? ref.player : ref.object}
              label={ref.kind === 'player' ? playerLabel(ref.player, game.seats) : game.nameOf(ref.object)}
              count={shares[i]}
              min={1}
              max={total - (divTargets.length - 1)}
              onChange={(n) =>
                setPendingDivision((cur) =>
                  cur === null ? cur : { ...cur, shares: setShare(cur.shares, i, n, cur.total) },
                )
              }
            />
          ))}
        </span>
        <button
          type="button"
          className="primary"
          disabled={upTo ? sum > total : sum !== total}
          onClick={() => {
            setPendingDivision(null)
            resume(shares)
          }}
        >
          {verb}
        </button>
        <button type="button" onClick={() => setPendingDivision(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'choose-phyrexian' && pendingPhyrexian) {
    // Each Phyrexian pip, or a pip K'rrik lets you pay in life: its colour, or
    // 2 life (rule 107.4f). Paying with mana still pays life for a pip mana
    // can't cover.
    const { pips, atLeast, resume } = pendingPhyrexian
    controls = (
      <div className="controls">
        <span>{atLeast > 0 ? 'Mana can’t pay this: pay all your life?' : 'Pay with life rather than mana?'}</span>
        {Array.from({ length: pips + 1 }, (_unused, n) => n).filter((n) => n >= atLeast).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              setPendingPhyrexian(null)
              resume(n)
            }}
          >
            {n === 0 ? 'Mana' : `${n} with life (${2 * n} life)`}
          </button>
        ))}
        <button type="button" onClick={() => setPendingPhyrexian(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'choose-convoke' && pendingConvoke) {
    const { action, offer, picks } = pendingConvoke
    const name = action.type === 'cast-spell' ? game.nameOf(action.card) : ''
    // Improvise (rule 702.126a) rides the same offer: artifacts, generic only.
    // A spell with both (one granted): creatures convoke, artifacts improvise.
    const verb = offer.improvise === true ? 'improvise' : offer.alsoImprovise === true ? 'convoke or improvise' : 'convoke'
    const what = offer.improvise === true ? 'artifact' : offer.alsoImprovise === true ? 'creature or artifact' : 'creature'
    controls = (
      <div className="controls">
        <span>
          {name}: {verb} — tap up to {offer.maxCreatures} {what}
          {offer.maxCreatures === 1 ? '' : 's'} to help pay ({picks.length} chosen)
        </span>
        <button
          type="button"
          className="primary"
          disabled={!offer.manaAffordable && picks.length === 0}
          onClick={() => {
            setPendingConvoke(null)
            game.dispatch(
              picks.length === 0
                ? action
                : ({ ...action, convoke: picks.map((creature) => ({ creature })) } as Action),
            )
          }}
        >
          {picks.length === 0
            ? 'Pay with mana'
            : `${offer.improvise === true ? 'Improvise' : offer.alsoImprovise === true ? 'Convoke and improvise' : 'Convoke'} ${picks.length}`}
        </button>
        <button type="button" onClick={() => setPendingConvoke(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'choose-waterbend' && pendingWaterbend) {
    const { action, max, least, picks, offer } = pendingWaterbend
    const name =
      action.type === 'cast-spell'
        ? game.nameOf(action.card)
        : action.type === 'activate-ability'
          ? game.nameOf(action.source)
          : action.type === 'choose-modes' && modesChoiceAction
            ? askerName(modesChoiceAction.source)
            : ''
    controls = (
      <div className="controls">
        <span>
          {offer.creaturesOnly === true ? (
            <>
              {name}: tap up to {max} creature{max === 1 ? '' : 's'} to pay <Symbols text="{1}" /> each
            </>
          ) : (
            <>
              {name}: waterbend — tap up to {max} artifact{max === 1 ? '' : 's'} or creature
              {max === 1 ? '' : 's'} to pay <Symbols text="{1}" /> each
            </>
          )}
          {least > 0 ? `, at least ${least}` : ''} ({picks.length} chosen)
        </span>
        <button
          type="button"
          className="primary"
          disabled={picks.length < least}
          onClick={() => {
            setPendingWaterbend(null)
            game.dispatch({ ...action, waterbend: [...picks] } as Action)
          }}
        >
          {picks.length === 0
            ? 'Pay with mana'
            : `${offer.creaturesOnly === true ? 'Tap' : 'Waterbend'} ${picks.length}`}
        </button>
        <button type="button" onClick={() => setPendingWaterbend(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'sacrifice' && sacrificeAction) {
    controls = (
      <div className="controls">
        <span>
          {askedBy !== null ? `${askedBy}: ` : ''}
          {sacrificeAction.exile ? 'Exile' : 'Sacrifice'} {sacrificeAction.count} — {sacrificePicks.length}/
          {sacrificeAction.count} chosen
        </span>
        <button
          type="button"
          className="primary"
          disabled={sacrificePicks.length !== sacrificeAction.count}
          onClick={() =>
            game.dispatch({ type: 'sacrifice', player: seat, permanents: [...sacrificePicks] })
          }
        >
          Confirm
        </button>
      </div>
    )
  } else if (mode === 'separate-piles' && separatePilesAction) {
    const source = askedBy !== null ? `${askedBy}: ` : ''
    const choice = separatePilesAction.atRandom
      ? 'one is chosen at random'
      : `${separatePilesAction.anOpponentChooses
          ? 'an opponent chooses'
          : separatePilesAction.chooser === seat ? 'you choose' : `${playerLabel(separatePilesAction.chooser, game.seats)} chooses`} one`
    const howMany = PILE_COUNT_WORDS[pileCount] ?? String(pileCount)
    if (pilesOnBoard) {
      const piles = Array.from({ length: pileCount }, (_, k) =>
        separatePilesAction.objects.filter((id) => pileIndexOf(id) === k),
      )
      const moved = separatePilesAction.objects.length - piles[lastPile].length
      controls = (
        <div className="controls">
          <span>
            {source}separate into {howMany} piles — {choice}; {pileFatesText(separatePilesAction.fates, pileCount)}.
            <span className="muted">
              {' '}
              {pileCount === 2
                ? `Click a permanent to move it to pile 1 · pile 1: ${piles[0].length} · pile 2: ${piles[1].length}`
                : `Pick a pile, then click permanents to move them into it · pile ${pileCount}: ${piles[lastPile].length}`}
            </span>
          </span>
          {pileCount > 2
            ? piles.slice(0, lastPile).map((pile, k) => (
                <button
                  key={k}
                  type="button"
                  className={pileBrush === k ? 'selected' : undefined}
                  aria-pressed={pileBrush === k}
                  onClick={() => setPileBrush(k)}
                >
                  Pile {k + 1} ({pile.length})
                </button>
              ))
            : null}
          <button type="button" disabled={moved === 0} onClick={() => setPileOf({})}>
            Clear
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => game.dispatch({ type: 'separate-piles', player: seat, piles: piles.map((pile) => [...pile]) })}
          >
            Confirm piles
          </button>
        </div>
      )
    } else {
      controls = (
        <div className="controls">
          <span className="muted">
            {decisionCollapsed ? `${source}separating cards into ${howMany} piles` : 'Look at the popup to separate the cards'}
          </span>
          {decisionCollapsed ? (
            <button type="button" onClick={() => setDecisionCollapsed(false)}>
              Show choices
            </button>
          ) : null}
        </div>
      )
    }
  } else if (mode === 'choose-number' && chooseNumberAction) {
    controls = (
      <NumberChoice
        // A fresh stepper per question: one source may ask twice in a row
        // (Price of Betrayal's energy, then its poison), a smaller range
        // the second time.
        key={`${chooseNumberAction.source}:${chooseNumberAction.prompt ?? ''}:${chooseNumberAction.min}:${chooseNumberAction.max ?? ''}:${chooseNumberAction.except?.join(',') ?? ''}`}
        // Only the first letter lowered: a prompt may name cards.
        title={`${askerName(chooseNumberAction.source)} — ${lowerFirst(chooseNumberAction.prompt ?? 'choose a number')}${
          chooseNumberAction.max === undefined ? '' : ` (${chooseNumberAction.min}–${chooseNumberAction.max})`
        }`}
        min={chooseNumberAction.min}
        {...(chooseNumberAction.max !== undefined ? { max: chooseNumberAction.max } : {})}
        {...(chooseNumberAction.except !== undefined ? { except: chooseNumberAction.except } : {})}
        onChoose={(number) => game.dispatch({ type: 'choose-number', player: seat, number })}
      />
    )
  } else if (mode === 'answer-shortcut' && shortcutAnswerAction) {
    controls = (
      <ShortcutAnswer
        key={`${shortcutAnswerAction.proposer}|${shortcutAnswerAction.times}`}
        proposer={playerLabel(shortcutAnswerAction.proposer, game.seats)}
        times={shortcutAnswerAction.times}
        steps={shortcutAnswerAction.steps}
        onAccept={() => game.dispatch({ type: 'answer-shortcut', player: seat })}
        onStop={(after) => game.dispatch({ type: 'answer-shortcut', player: seat, stopAfter: after })}
      />
    )
  } else if (mode === 'put-sticker' && stickerAction) {
    // Rule 123.3: the sticker is picked on the player's sheets, in the
    // popup below; the strip only says so, with the way back to it once
    // "View board" has hidden it.
    controls = (
      <div className="controls">
        <span>{stickerTitle(stickerAction)}: choose a sticker</span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show stickers
          </button>
        ) : null}
        {decisionCollapsed && stickerAction.optional && stickerAction.stage === 'choose' ? (
          <button
            type="button"
            onClick={() => game.dispatch({ type: 'put-sticker', player: seat, sticker: null, position: 0 })}
          >
            No sticker
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'replacement-order' && replacementOrderAction) {
    controls = (
      <div className="controls">
        <span>{replacementOrderAction.event}. Which applies first?</span>
        {replacementOrderAction.options.map((option, i) => (
          <button
            key={option.key}
            type="button"
            onClick={() => game.dispatch({ type: 'replacement-order', player: seat, option: i })}
          >
            {option.name}: {option.text}
            {option.who === undefined ? '' : ` ${playerLabel(option.who, game.seats)}`}
            {option.result === undefined ? '' : ` (${option.result})`}
          </button>
        ))}
      </div>
    )
  } else if (mode === 'choose-pile' && choosePileAction) {
    const source = askedBy !== null ? `${askedBy}: ` : ''
    if (pilesOnBoard) {
      controls = (
        <div className="controls">
          <span>
            {source}choose a pile — {pileFatesText(choosePileAction.fates)}.
          </span>
          {choosePileAction.piles.map((pile, i) => (
            <button
              key={i}
              type="button"
              onClick={() => game.dispatch({ type: 'choose-pile', player: seat, pile: i })}
            >
              {pileLabels[i]} ({pile.length})
            </button>
          ))}
        </div>
      )
    } else {
      controls = (
        <div className="controls">
          <span className="muted">
            {decisionCollapsed ? `${source}choosing a pile` : 'Look at the popup to choose a pile'}
          </span>
          {decisionCollapsed ? (
            <button type="button" onClick={() => setDecisionCollapsed(false)}>
              Show choices
            </button>
          ) : null}
        </div>
      )
    }
  } else if (mode === 'choose-permanents' && choosePermanentsAction) {
    const { min, max, maxTotalPower, powers } = choosePermanentsAction
    // Kept under a total-power cap (Slaughter the Strong): the running total
    // against it, a negative power subtracting, as the engine counts it.
    const totalPower =
      maxTotalPower === undefined ? 0 : permanentPicks.reduce((n, id) => n + (powers?.[id] ?? 0), 0)
    const overCap = maxTotalPower !== undefined && totalPower > maxTotalPower
    // One of each: what's still wanted, by name, since which is which can't be
    // seen on the board.
    const pickTogether = choosePermanentsAction.together
    const oneOfEach = pickTogether?.rule === 'one-of-each' ? pickTogether : undefined
    const stillWanted = oneOfEach === undefined ? [] : slotsLeft(oneOfEach, permanentPicks)
    const breaksTogether = pickTogether !== undefined && !fitsTogether(pickTogether, permanentPicks)
    // A sum to reach (Phyrexian Dreadnought): each token of a stack counts.
    const sumToReach = pickTogether?.rule === 'total' ? pickTogether.atLeast : undefined
    const sumSoFar = permanentPicks.reduce((n, id) => n + Number(pickTogether?.tags[id]?.[0] ?? 0), 0)
    controls = (
      <div className="controls">
        <span>
          {askedBy !== null ? `${askedBy}: ` : ''}
          <Symbols text={choosePermanentsAction.prompt} />
          {/* Asked once for each player (Chaos Defiler): whose this one is. */}
          {choosePermanentsAction.about !== undefined
            ? ` (one of ${playerLabel(choosePermanentsAction.about, game.seats)}'s)`
            : ''}{' '}
          —{' '}
          {maxTotalPower !== undefined
            ? `total power ${totalPower}/${maxTotalPower}`
            : sumToReach !== undefined
              ? `total power ${sumSoFar} of ${sumToReach} or more`
            : oneOfEach !== undefined
              ? stillWanted.length > 0
                ? `still to choose: ${stillWanted.join(', ')}`
                : `${permanentPicks.length} chosen`
              : `${permanentPicks.length}/${max} chosen`}
          {/* Each one paid for (Dream Tides): the price so far, paid on Done. */}
          {choosePermanentsAction.payEach !== undefined && permanentPicks.length > 0 ? (
            <>
              {' — pay '}
              <Symbols text={choosePermanentsAction.payEach.repeat(permanentPicks.length)} />
            </>
          ) : null}
        </span>
        {permanentPopupIds.length > 0 && decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
        <button
          type="button"
          disabled={permanentPicks.length === 0}
          onClick={() => setPermanentPicks([])}
        >
          Clear
        </button>
        <button
          type="button"
          className="primary"
          disabled={permanentPicks.length < min || permanentPicks.length > max || overCap || breaksTogether}
          onClick={() =>
            game.dispatch({ type: 'choose-permanents', player: seat, permanents: [...permanentPicks] })
          }
        >
          Confirm
        </button>
      </div>
    )
  } else if (mode === 'proliferate' && proliferateAction) {
    // A player's own counters are theirs to want, poison aside.
    const mine = proliferateAction.eligible
      .filter((t) =>
        t.kind === 'player'
          ? t.player === seat && (view.players[seat]?.counters.poison ?? 0) === 0
          : view.objects[t.object]?.controller === seat,
      )
      // A token stack is named once per token.
      .flatMap((t) =>
        Array<TargetRef>(t.kind === 'object' ? (proliferateAction.copies?.[t.object] ?? 1) : 1).fill(t),
      )
    // Permanents and players alike are picked on the board: a player's
    // panel shows the counters they have.
    controls = (
      <div className="controls">
        <span>
          {askedBy !== null ? `${askedBy}: ` : ''}
          Proliferate — click the permanents and players to add counters to ·{' '}
          {proliferatePicks.length} chosen
        </span>
        {/* Atraxa asks this every end step, and the answer is nearly always
            "everything of mine" — so that has to be one click, not five.
            Not offered with nothing of yours to pick. */}
        {mine.length > 0 ? (
          <button type="button" onClick={() => setProliferatePicks(mine)}>
            All mine
          </button>
        ) : null}
        <button
          type="button"
          disabled={proliferatePicks.length === 0}
          onClick={() => setProliferatePicks([])}
        >
          Clear
        </button>
        {/* Never disabled: choosing nothing is a legal answer (rule 701.34a). */}
        <button
          type="button"
          className={proliferatePicks.length > 0 ? 'primary' : undefined}
          onClick={() =>
            game.dispatch({
              type: 'proliferate',
              player: seat,
              chosen: [...proliferatePicks],
            })
          }
        >
          Confirm
        </button>
      </div>
    )
  } else if (mode === 'commander-replacement' && commanderChoiceAction) {
    // A commander in a graveyard or exile is already there (rule 903.9a); one
    // headed for a hand or library hasn't moved yet (903.9b).
    const cmdZone = commanderChoiceAction.intendedZone
    const cmdThere = cmdZone === 'graveyard' || cmdZone === 'exile'
    const cmdZoneName = cmdZone === 'exile' ? 'exile' : `your ${cmdZone}`
    controls = (
      <div className="controls">
        <span>
          {game.nameOf(commanderChoiceAction.commander)}{' '}
          {cmdThere
            ? `is in ${cmdZoneName} — move it to the command zone?`
            : commanderChoiceAction.fromCommandZone === true
              ? `would go to ${cmdZoneName} — keep it in the command zone instead?`
              : `would go to ${cmdZoneName} — move it to the command zone instead?`}
        </span>
        <button
          type="button"
          onClick={() =>
            game.dispatch({ type: 'commander-replacement', player: seat, toCommandZone: true })
          }
        >
          Command zone
        </button>
        <button
          type="button"
          disabled={lesson?.allows.leaveCommander === false}
          onClick={() =>
            game.dispatch({ type: 'commander-replacement', player: seat, toCommandZone: false })
          }
        >
          {cmdThere ? `Leave in ${cmdZone}` : `Put into ${cmdZone}`}
        </button>
      </div>
    )
  } else if (mode === 'cast-now' && castNowAction) {
    // "You may cast [a card]" while something resolves: each way to cast it
    // runs the ordinary cast steps, and the finished cast goes out as the
    // decision's answer (`useNetworkGame`'s `dispatch` wraps it). With
    // several cards on offer the card is picked in the popup first.
    const card = castNowPicking ? castNowPick : (castNowAction.cards[0] ?? null)
    const ways = card === null ? [] : castNowAction.casts.filter((c) => c.card === card)
    // "You may play the exiled card" (hideaway): a land is played, not cast.
    const landWays = card === null ? [] : (castNowAction.lands ?? []).filter((l) => l.card === card)
    const verb = landWays.length > 0 ? 'Play' : 'Cast'
    controls = card === null ? (
      <div className="controls">
        <span className="muted">
          {decisionCollapsed ? 'Choosing a spell to cast' : 'Look at the popup to choose'}
        </span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    ) : (
      <div className="controls">
        <span>
          {verb}{' '}
          {castNowAction.miracleByFace !== undefined
            ? game.nameOf(card)
            : (ways[0]?.cardName ?? landWays[0]?.cardName ?? game.nameOf(card))}
          {castNowAction.miracle !== undefined && ways.length > 0 ? (
            castNowAction.miracleByFace !== undefined ? (
              // Each half's or face's own, on its button (Aminatou's Rooms).
              ' for its miracle cost'
            ) : (
              <> for its miracle cost, <Symbols text={castNowAction.miracle} /></>
            )
          ) : null}
          {castNowAction.suspendCost === true && ways.length > 0 ? ' for its suspend cost' : null}
          {castNowAction.madness !== undefined && ways.length > 0 ? (
            <> for its madness cost, <Symbols text={castNowAction.madness} /></>
          ) : castNowAction.byDiscarding === true && ways.length > 0
            ? ' by discarding a card rather than paying its mana cost'
            : castNowAction.byPayingEnergy === true && ways.length > 0
            ? <> by paying <Symbols text="{E}" /> equal to its mana value rather than its mana cost</>
            : castNowAction.byPayingLife === true && ways.length > 0
            ? ' by paying life equal to its mana value rather than its mana cost'
            : castNowAction.byPaying !== undefined && ways.length > 0
            ? <> by paying <Symbols text={castNowAction.byPaying} /> rather than its mana cost</>
            : castNowAction.alsoPaying !== undefined && ways.length > 0
            ? <> by paying <Symbols text={castNowAction.alsoPaying} /> in addition to its other costs</>
            : castNowAction.free && ways.length > 0
              ? ' without paying its mana cost'
              : castNowAction.suspendCost === true && ways.length > 0
                ? null
                : ' now'}
          ?{castNowLimitText(castNowAction)}
        </span>
        {landWays.map((l, i) => (
          <button
            key={`land-${i}`}
            type="button"
            onClick={() =>
              game.dispatch({
                type: 'cast-now',
                player: seat,
                cast: { type: 'play-land', player: seat, card: l.card, ...(l.face !== undefined ? { face: l.face } : {}) },
              })
            }
          >
            Play {l.cardName}
          </button>
        ))}
        {ways.map((c, i) => (
          <button key={i} type="button" onClick={() => beginCast(c)}>
            Cast {c.cardName}
            {/* From somewhere other than where it was looked at: a graveyard
                (Emet-Selch's cast from your graveyard). */}
            {view.objects[c.card]?.zone === 'graveyard'
              ? ` from ${view.objects[c.card]?.owner === seat ? 'your' : `${playerLabel(view.objects[c.card]!.owner, game.seats)}'s`} graveyard`
              : null}
            {/* A gift costs no mana: "(gift)", nothing after it. */}
            {c.kicked ? (
              <>
                {' '}({c.kickerKeyword ?? 'kicked'}
                {c.kickerCost ? <> <Symbols text={c.kickerCost} /></> : null})
              </>
            ) : null}
            {c.costOptionText ? <> (<Symbols text={c.costOptionText} />)</> : null}
            {castNowAction.miracle !== undefined ? (
              <> (miracle <Symbols text={castNowAction.miracleByFace?.[c.face ?? 0] ?? castNowAction.miracle} />)</>
            ) : null}
            {castNowAction.suspendCost === true ? ' (suspend cost)' : null}
            {castNowAction.madness !== undefined ? (
              <> (madness <Symbols text={castNowAction.madness} />)</>
            ) : castNowAction.byDiscarding === true ? ' (discard a card)' : castNowAction.byPayingEnergy === true ? (
              <> (pay <Symbols text="{E}" /> × its mana value)</>
            ) : castNowAction.byPayingLife === true ? ' (pay life equal to its mana value)' : castNowAction.byPaying !== undefined ? (
              <> (pay <Symbols text={castNowAction.byPaying} />)</>
            ) : castNowAction.alsoPaying !== undefined ? (
              <> (and <Symbols text={castNowAction.alsoPaying} />)</>
            ) : c.free ? (
              ' (free)'
            ) : c.manaCost ? (
              // Paid as usual: what it costs, so a "Cast Chaos Warp" isn't
              // taken for a free one.
              <> <Symbols text={c.manaCost} /></>
            ) : (
              ''
            )}
            {castNowAction.anyMana === true ? ' (mana of any type)' : null}
            {c.prototype ? <> (prototype <Symbols text={c.prototypeCost ?? ''} />)</> : null}
            {c.keywordCostsText ? <> (<Symbols text={c.keywordCostsText} />)</> : null}
            {c.evoke ? <> (evoke <Symbols text={c.evokeCost ?? ''} />)</> : null}
            {c.splice?.map((s) => (
              <span key={s.object}> (splicing {s.cardName} <Symbols text={s.cost} />)</span>
            ))}
          </button>
        ))}
        {castNowPicking ? (
          <button type="button" onClick={() => setCastNowPick(null)}>
            Back
          </button>
        ) : null}
        {castNowAction.mustCast === true ? null : (
          <button type="button" onClick={() => game.dispatch({ type: 'cast-now', player: seat, cast: null })}>
            {verb === 'Play' ? "Don't play" : "Don't cast"}
            {/* Where the card goes instead (discover's "into your hand"). */}
            {ifNotCastWords(castNowAction.ifNotCast, castNowAction.cards.length > 1) !== null
              ? ` — ${ifNotCastWords(castNowAction.ifNotCast, castNowAction.cards.length > 1)}`
              : ''}
          </button>
        )}
      </div>
    )
  } else if (mode === 'pay-life-for-untapped' && shockChoiceAction) {
    controls = (
      <div className="controls">
        <span>
          {game.nameOf(shockChoiceAction.source)} — pay {shockChoiceAction.life} life to have
          it enter untapped?
        </span>
        <button
          type="button"
          onClick={() =>
            game.dispatch({ type: 'pay-life-for-untapped', player: seat, pay: true })
          }
        >
          Pay {shockChoiceAction.life} life
        </button>
        <button
          type="button"
          onClick={() =>
            game.dispatch({ type: 'pay-life-for-untapped', player: seat, pay: false })
          }
        >
          Enter tapped
        </button>
      </div>
    )
  } else if (mode === 'miracle-reveal' && miracleChoiceAction) {
    // Rule 702.94a: revealing puts the miracle trigger on the stack, which
    // offers the cast as it resolves.
    controls = (
      <div className="controls">
        {miracleChoiceAction.by !== undefined || miracleChoiceAction.cost === undefined ? (
          // God-Eternal Kefnet's "you may reveal the first card you draw each
          // turn as you draw it": no miracle, no cost.
          <span>
            {miracleChoiceAction.by !== undefined ? `${game.nameOf(miracleChoiceAction.by)} — r` : 'R'}eveal{' '}
            {game.nameOf(miracleChoiceAction.source)}, the first card you drew this turn?
          </span>
        ) : (
          <span>
            Miracle — reveal {game.nameOf(miracleChoiceAction.source)} to cast it for{' '}
            <Symbols text={miracleChoiceAction.cost} />?
          </span>
        )}
        <button
          type="button"
          onClick={() => game.dispatch({ type: 'miracle-reveal', player: seat, reveal: true })}
        >
          Reveal
        </button>
        <button
          type="button"
          onClick={() => game.dispatch({ type: 'miracle-reveal', player: seat, reveal: false })}
        >
          Keep hidden
        </button>
      </div>
    )
  } else if (mode === 'reveal-for-untapped' && revealChoiceAction) {
    // Picked in the hand, as a discard is: the cards it could show are lit.
    controls = (
      <div className="controls">
        <span>
          {game.nameOf(revealChoiceAction.source)} — click a card in your hand to reveal it, and
          it enters untapped
        </span>
        <button
          type="button"
          disabled={revealPick === null}
          onClick={() => game.dispatch({ type: 'reveal-for-untapped', player: seat, reveal: revealPick })}
        >
          Reveal
        </button>
        <button
          type="button"
          onClick={() => game.dispatch({ type: 'reveal-for-untapped', player: seat, reveal: null })}
        >
          Enter tapped
        </button>
      </div>
    )
  } else if (mode === 'put-on-bottom' && bottomAction) {
    controls = (
      <div className="controls">
        <span>
          Put {bottomAction.count} {bottomAction.count === 1 ? 'card' : 'cards'} on the bottom of your library — click cards in your
          hand · {bottomPicks.length}/{bottomAction.count}
        </span>
        <button
          type="button"
          disabled={bottomPicks.length !== bottomAction.count}
          className="primary"
          onClick={confirmBottom}
        >
          Confirm
        </button>
      </div>
    )
  } else if (mode === 'targeting' && activeTargeting) {
    // A slot whose only legal options are spells on the stack (Counterspell
    // and the like) asks here like any other: the spell is picked on the
    // stack itself (see Stack.tsx's targetSlot/onTargetClick wiring), and
    // this says what is being picked, with Cancel beside it. It had no prompt
    // from 2026-09-13, when the prompt was a row of name buttons doubling the
    // stack's cards; once the pulse became the banner's own ring, the empty
    // banner was a flashing line that asked for nothing (a bug report,
    // 2026-11-18).
    const grouped = inTargetGroup(activeTargeting)
    const groupPicked = grouped ? activeTargeting.picked.length - groupStartOf(activeTargeting) : 0
    const slotSpec = currentSpec(activeTargeting)
    // A copy's target can always be kept, whether or not it's still there to
    // click — and so can a spell's whose targets an effect lets its player
    // choose again, but not one that must change ("change the target of …":
    // its own target isn't among the slot's options).
    const slotIndex = activeTargeting.picked.length
    const nowTarget = activeTargeting.current?.[slotIndex]
    const keep =
      nowTarget !== undefined &&
      (activeTargeting.options?.[slotIndex] ?? []).some((o) =>
        o.kind === 'player'
          ? nowTarget.kind === 'player' && o.player === nowTarget.player
          : nowTarget.kind === 'object' && o.object === nowTarget.object,
      )
        ? nowTarget
        : undefined
    const keepLabel =
      keep === undefined
        ? ''
        : keep.kind === 'player'
          ? playerLabel(keep.player, game.seats)
          : view.objects[keep.object]
            ? game.nameOf(keep.object)
            : 'its target'
    controls = (
      <div className="controls">
        <span>
          {activeTargeting.label}: choose {slotSpec === undefined ? 'a target' : targetPhrase(describeSlot(slotSpec))}
          {grouped
            ? ` — ${groupPicked} chosen`
            : // Which of several targets this is; a lone one needs no count.
              activeTargeting.specs.length > 1
              ? ` (target ${nextTargetSlot(activeTargeting.specs, activeTargeting.picked).slot + 1} of ${activeTargeting.specs.length})`
              : ''}
          {/* A modal trigger's chosen mode brings this target (Shadrix
              Silverquill): which mode it's for. */}
          {activeTargeting.kind === 'choose-targets' && chooseTargetsAction?.slotModes !== undefined
            ? (() => {
                const mode = chooseTargetsAction.slotModes[nextTargetSlot(activeTargeting.specs, activeTargeting.picked).slot]
                return mode == null ? null : (
                  <>
                    {' — for “'}
                    <Symbols text={mode} />
                    {'”'}
                  </>
                )
              })()
            : null}
          {/* What a target on offer adds to the cost (Boreal Elemental's
              "costs {2} more to cast"): the card's own cost can't say it,
              since it's the target that's taxed. */}
          {targetTaxNotes(activeTargeting, game.nameOf).map((note) => (
            <span key={note} className="target-tax-note">
              {' · '}
              <Symbols text={note} />
            </span>
          ))}
        </span>
        {zoneTargetIds.length > 0 && zoneTargetCollapsed ? (
          <button type="button" onClick={() => setZoneTargetHidden(null)}>
            Show choices
          </button>
        ) : null}
        {keep !== undefined ? (
          <button type="button" onClick={() => pickTarget(keep)}>
            Keep {keepLabel}
          </button>
        ) : null}
        {grouped ? (
          <button type="button" className="primary" disabled={!mayFinishGroup(activeTargeting)} onClick={() => pickTarget(null)}>
            Done
          </button>
        ) : slotSpec !== undefined && isOptionalSpec(slotSpec) ? (
          <button
            type="button"
            disabled={!maySkipSlot(activeTargeting)}
            onClick={() => pickTarget(null)}
          >
            Skip
          </button>
        ) : null}
        {activeTargeting.kind === 'choose-targets' ? null : (
          <button type="button" onClick={() => setTargeting(null)}>
            Cancel
          </button>
        )}
      </div>
    )
  } else if (
    mode === 'choose-sacrifice' &&
    pendingSac !== null &&
    pendingSac.sacrifice !== undefined
  ) {
    // Either an activated ability's sacrifice cost, or a spell's additional
    // cost to cast (rule 601.2f — Harrow "sacrifice a land"). P8.
    // The choices are picked on the board, where each one is highlighted —
    // a list of names can't tell two Forests apart.
    // Or "Unattach an Equipment from Captain America" (rule 701.3d), offered
    // the same way.
    // And a mana ability's "Untap a tapped land an opponent controls"
    // (Benthic Explorers).
    const unattach = pendingSac.sacrifice.unattach === true
    const untap = 'untap' in pendingSac.sacrifice && pendingSac.sacrifice.untap === true
    const noun = unattach ? 'Equipment' : sacrificeNoun(pendingSac, view, pendingSac.sacrifice.choices)
    controls = (
      <div className="controls">
        <span>
          {pendingSac.cardName} — choose {/^[aeiou]/i.test(noun) ? 'an' : 'a'} {noun} to{' '}
          {unattach ? 'unattach' : untap ? 'untap' : pendingSac.sacrifice.exile === true ? 'exile' : 'sacrifice'}
        </span>
        <button type="button" onClick={() => setPendingSac(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'choose-escape-exile' && pendingEscape) {
    // The choice itself is the ZoneViewer popup below; this strip is what
    // shows under it.
    const n = pendingEscape.offer.count
    controls = (
      <div className="controls">
        <span className="muted">
          {pendingEscape.cast.via === 'escape' ? 'Escape' : 'Cast'} {pendingEscape.cast.cardName} — choose{' '}
          {n} other card{n === 1 ? '' : 's'} to exile
        </span>
        <button type="button" onClick={() => setPendingEscape(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'choose-delve' && pendingDelve) {
    // The choice itself is the ZoneViewer popup below.
    const { minCards, maxCards, fromHand } = pendingDelve.offer
    controls = (
      <div className="controls">
        <span className="muted">
          {fromHand !== undefined ? pendingDelve.cast.cardName : `Delve ${pendingDelve.cast.cardName}`} — exile{' '}
          {minCards === maxCards ? maxCards : `${minCards}–${maxCards}`} card
          {maxCards === 1 ? '' : 's'}
          {fromHand !== undefined ? (
            <>
              {' '}
              from your hand, each taking <Symbols text={`{${fromHand.each}}`} /> off
              {fromHand.count < pendingDelve.offer.choices.length ? (
                <>
                  , or from your graveyard, each paying <Symbols text="{1}" /> of what those leave
                </>
              ) : null}
            </>
          ) : (
            <>
              {' '}
              from your graveyard, each paying <Symbols text="{1}" />
            </>
          )}
        </span>
        <button type="button" onClick={() => setPendingDelve(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'choose-x' && pendingX) {
    const pxMax = pendingX.action.xCost?.maxX ?? 0
    const pxMin = pendingX.action.xCost?.minX ?? 0
    const pxVerb =
      pendingX.action.kind === 'activate-ability'
        ? 'Activate'
        : pendingX.action.kind === 'turn-face-up'
          ? 'Turn face up'
          : pendingX.action.kind === 'suspend'
            ? 'Suspend'
            : 'Cast'
    controls = (
      <div className="controls">
        <span>
          {pxVerb} {pendingX.action.cardName} —{' '}
          {pendingX.action.kind === 'cast-spell' && pendingX.action.xCost?.sacrifice === true
            ? 'how many to sacrifice'
            : pendingX.action.kind === 'cast-spell' && pendingX.action.xCost?.removesCounters === true
              ? 'how many counters to remove'
              : pendingX.action.kind === 'cast-spell' && pendingX.action.xCost?.exilesFromGraveyard === true
                ? 'how many cards to exile from your graveyard'
              : pendingX.action.kind === 'cast-spell' && pendingX.action.xCost?.casualty === true
                ? 'choose X for casualty'
              : pendingX.action.kind === 'cast-spell' && pendingX.action.xCost?.chosenNumber === true
              ? 'choose a number'
              : pendingX.action.kind === 'cast-spell' && pendingX.action.xCost?.paidInLife === true
                ? 'choose X, paid in life'
              : 'choose X'}
        </span>
        <input
          type="number"
          min={pxMin}
          max={pxMax}
          value={pendingX.value}
          onChange={(e) => {
            const n = Math.max(pxMin, Math.min(pxMax, Math.floor(Number(e.target.value) || 0)))
            setPendingX({ ...pendingX, value: n })
          }}
          style={{ width: '4rem' }}
        />
        <span>(max {pxMax})</span>
        <button type="button" className="primary" onClick={confirmX}>
          Confirm
        </button>
        <button type="button" onClick={() => setPendingX(null)}>
          Cancel
        </button>
      </div>
    )
  } else if (mode === 'attackers' && attackAction) {
    const assignedCount = Object.keys(attackAssignments).length
    // Everything not already pointed at someone, and not already waiting.
    const unpicked = attackAction.eligible.filter(
      (id) => attackAssignments[id] === undefined && !attackPicks.includes(id),
    )
    // Where the current group could be sent: a defender every one of them may
    // legally attack. Empty means the selection has no common target — a
    // goaded creature mixed in with ordinary ones does this — and the player
    // has to narrow it rather than have the attack split for them.
    const groupTargets =
      attackPicks.length === 0
        ? []
        : (attackAction.defenders ?? []).filter((d) => canSendPicksAt(d))
    // Creatures that must attack and aren't yet pointed at anyone — the
    // engine's own check against this offer, so Confirm can't disagree with
    // the validator.
    const unmetMusts = attackingViolations(
      Object.entries(attackAssignments).map(([attacker, defender]) => ({
        attacker: attacker as ObjectId,
        defender,
      })),
      attackAction,
    ).map((v) => v.attacker)
    // Rules keyed to the other attackers (a lone Mogg Flunkies, one too many
    // under Silent Arbiter): the engine's check again, so Confirm is off
    // rather than refused with a toast.
    const companyBroken =
      enterAttackingAction !== undefined
        ? []
        : attackCompanyViolations(collapseAttacks(attackAssignments, stackMembers), attackAction).flatMap((v) =>
            v.kind === 'attacks-alone'
              ? [`${game.nameOf(v.attacker)} can only attack alone`]
              : v.kind === 'needs-companion'
                ? [`${game.nameOf(v.attacker)} can't attack unless ${v.companion} also attacks`]
              : v.kind === 'needs-company'
                ? [`${game.nameOf(v.attacker)} can't attack without ${v.others === 1 ? 'another attacker' : `${v.others} other attackers`}`]
                : v.kind === 'too-many'
                  ? [
                      `no more than ${v.most} creature${v.most === 1 ? '' : 's'} can attack${
                        v.defender !== undefined && game.seats.some((s) => s.player === v.defender)
                          ? ` ${playerLabel(v.defender as PlayerId, game.seats)}`
                          : ''
                      }`,
                    ]
                  : v.kind === 'attack-with-one'
                    ? // "Must attack [you] with at least one creature" (Seeker of
                      // Slaanesh, Trove of Temptation): whom, its player first.
                      [
                        `at least one creature must attack${
                          v.defenders === undefined
                            ? ''
                            : ` ${v.defenders
                                .map((d) =>
                                  game.seats.some((s) => s.player === d)
                                    ? playerLabel(d as PlayerId, game.seats)
                                    : game.nameOf(d as ObjectId),
                                )
                                .join(' or ')}`
                        }`,
                      ]
                    : // Fewer than must attack: named above when it's a creature not yet sent.
                    unmetMusts.length > 0
                    ? []
                    : [`${v.possible - v.obeyed} more must attack`],
          )
    // A tile of several with some attacking: a count per defender, rather
    // than a click per creature (game/attackGroups.ts).
    const pairs = attackPairs(attackAssignments, attackPicks, defendersFor, tileOf)
    // What attacking costs (Ghostly Prison, Propaganda, Sivitri's life).
    const attackTax = attackTaxCost(attackAssignments, attackAction.attackTax)
    // Its mana as symbols: the generic, then any Phyrexian pips (Norn's Annex).
    const attackManaText = `${attackTax.mana > 0 ? `{${attackTax.mana}}` : ''}${attackTax.phyrexian}`
    // Picking attackers to aim says so ("2 selected · click who they
    // attack"). With more than one defender to aim at, that has a line of its
    // own from the start, so picking doesn't wrap the prompt and grow the
    // panel a line (the jitter sweep, 2026-10-10).
    const pickHint =
      attackPicks.length > 0
        ? `${attackPicks.length} selected · ${
            groupTargets.length > 0 ? 'click who they attack' : 'no one legal for all of them — narrow the selection'
          }`
        : ''
    const hintLine = attackAction.defenders.length > 1
    controls = (
      <div className="controls">
        <span>
          {enterAttackingAction !== undefined
            ? // Rule 508.4: each creature put onto the battlefield attacking
              // needs a target, so the count is out of all of them.
              `${askedBy !== null ? `${askedBy}: ` : ''}${
                attackAction.eligible.length === 1 ? 'it enters' : 'they enter'
              } attacking — choose the player or planeswalker ${
                attackAction.eligible.length === 1 ? 'it' : 'each'
              } attacks (${assignedCount} of ${attackAction.eligible.length} chosen)`
            : `Declare attackers — ${assignedCount} attacking`}
          {!hintLine && pickHint ? `, ${pickHint}` : ''}
          {unmetMusts.length > 0 && enterAttackingAction === undefined
            ? ` · ${namesList(unmetMusts.map((id) => game.nameOf(id)))} must attack`
            : ''}
          {companyBroken.length > 0 ? ` · ${companyBroken.join(' · ')}` : ''}
          {attackAtWrong ? ' · not whom the lesson asked: press Clear to start again' : ''}
          {attackManaText !== '' || attackTax.life > 0 || attackTax.permanents.length > 0 ? (
            <>
              {' '}
              · {attackManaText !== '' || attackTax.life > 0 ? 'costs ' : ''}
              {attackManaText !== '' ? <Symbols text={attackManaText} /> : null}
              {attackManaText !== '' && attackTax.life > 0 ? ' and ' : ''}
              {attackTax.life > 0 ? `${attackTax.life} life` : ''}
              {attackTax.permanents.length > 0
                ? `${attackManaText !== '' || attackTax.life > 0 ? ' and ' : ''}${attackTax.permanents.join(' and ')}`
                : ''}{' '}
              to attack
              {attackTax.overBudget ? ' — more than you can surely pay' : ''}
            </>
          ) : // Nothing declared yet: who costs what to attack (Ghostly Prison),
            // before the cost turns up on the first click.
            enterAttackingAction === undefined && attackAction.attackTax !== undefined
            ? Object.entries(attackAction.attackTax.perCreature)
                .filter(([, n]) => n > 0)
                .map(([p, n]) => (
                  <span key={p}>
                    {' · attacking '}
                    {playerLabel(p as PlayerId, game.seats)}
                    {' costs '}
                    <Symbols text={`{${n}}`} />
                    {' a creature'}
                  </span>
                ))
            : null}
          {hintLine ? <span className="decision-hint">{pickHint || ' '}</span> : null}
        </span>
        {pairs.length > 0 ? (
          <span className="stack-counts">
            {pairs.map((p) => (
              <CountStepper
                key={`${p.attackers[0]}>${p.defender}`}
                label={`${game.nameOf(p.attackers[0])} → ${attackTargetLabel(p.defender)}`}
                count={p.count}
                max={p.max}
                onChange={(n) =>
                  setAttackAssignments((cur) => setAttackPairCount(p, n, attackPicks, defendersFor, cur))
                }
              />
            ))}
          </span>
        ) : null}
        {/* Bands (rule 702.22c), when something attacking can lead one: a
            chip per band formed, and "Band…" to build another by clicking
            attacking creatures on the board. */}
        {attackAction.banding !== undefined && enterAttackingAction === undefined ? (
          <span className="attack-bands">
            {attackBands.map((band, i) => (
              <button
                key={band.join(',')}
                type="button"
                className="attack-band-chip"
                title="Break up this band"
                onClick={() => setAttackBands((cur) => cur.filter((_, k) => k !== i))}
              >
                Band {i + 1}: {band.map((id) => game.nameOf(id)).join(' + ')} ✕
              </button>
            ))}
            {bandDraft === null ? (
              <button
                type="button"
                disabled={!Object.keys(attackAssignments).some((m) => (attackAction.banding ?? {})[realId(m as ObjectId)] !== undefined)}
                title="Click attacking creatures to put them in one band"
                onClick={() => setBandDraft([])}
              >
                Band…
              </button>
            ) : (
              <>
                <span className="decision-hint">
                  {bandDraft.length === 0
                    ? 'click attackers to band together'
                    : bandDraft.map((id) => game.nameOf(id)).join(' + ')}
                </span>
                <button
                  type="button"
                  disabled={bandDraft.length < 2}
                  onClick={() => {
                    const draft = bandDraft
                    setAttackBands((cur) => [...cur.map((b) => b.filter((id) => !draft.includes(id))).filter((b) => b.length > 1), draft])
                    setBandDraft(null)
                  }}
                >
                  Make band
                </button>
                <button type="button" onClick={() => setBandDraft(null)}>
                  Cancel
                </button>
              </>
            )}
          </span>
        ) : null}
        {/* "All attack" and Clear stay, disabled while there's nothing for
            them to do: coming and going, they moved Confirm's neighbours on
            every click. */}
        <button
          type="button"
          disabled={unpicked.length === 0}
          onClick={() => {
            // As a click on each would: a creature with only one legal
            // defender (every one, at a two-player table without a
            // planeswalker) is sent there outright, and only those with a
            // real choice wait in the group for the player to point.
            const single = unpicked.filter((id) => defendersFor(id).length === 1)
            const choosing = unpicked.filter((id) => defendersFor(id).length !== 1)
            if (single.length > 0) {
              setAttackAssignments((cur) => ({
                ...cur,
                ...Object.fromEntries(single.map((id) => [id, defendersFor(id)[0]])),
              }))
            }
            if (choosing.length > 0) setAttackPicks((cur) => [...cur, ...choosing])
          }}
        >
          <StableLabel widest={['All attack', 'Select all']}>
            {unpicked.length > 0 && unpicked.some((id) => defendersFor(id).length !== 1) ? 'Select all' : 'All attack'}
          </StableLabel>
        </button>
        <button
          type="button"
          disabled={attackPicks.length === 0 && assignedCount === 0}
          onClick={() => {
            setAttackPicks([])
            setAttackAssignments({})
            setAttackBands([])
          }}
        >
          Clear
        </button>
        <button
          type="button"
          disabled={unmetMusts.length > 0 || companyBroken.length > 0 || assignedCount < declareAtLeast || attackAtWrong}
          // Gold once there is something to confirm, as the zone viewer's
          // Confirm is: "No attacks" stays one plain answer among the others.
          className={enterAttackingAction !== undefined || assignedCount > 0 ? 'primary' : undefined}
          onClick={confirmAttackers}
        >
          {enterAttackingAction !== undefined ? (
            'Confirm'
          ) : (
            <StableLabel widest={['No attacks', `Attack with ${attackAction.eligible.length}`]}>
              {assignedCount === 0 ? 'No attacks' : `Attack with ${assignedCount}`}
            </StableLabel>
          )}
        </button>
      </div>
    )
  } else if (mode === 'blockers' && blockAction) {
    const n = Object.keys(blockAssign).length
    // The set-level rules (menace, Lure) are the engine's own check against
    // this same offer, so Confirm can't disagree with the validator.
    const violations = blockingViolations(
      [...blockEntries(blockAssign, blockPerToken), ...extraBlocks(blockExtra, blockAssign)],
      blockAction,
    )
    const loneMenace = violations.flatMap((v) => (v.kind === 'menace' ? [v] : []))
    // "Can't be blocked unless all creatures defending player controls block
    // it" (Tromokratis), blocked by only some.
    const partlyBlocked = [
      ...new Set(violations.flatMap((v) => (v.kind === 'blocked-by-all' ? [v.attacker] : []))),
    ]
    const unforcedBlockers = violations.flatMap((v) =>
      v.kind === 'must-be-blocked' ? [v.blocker] : [],
    )
    const unblockedMusts = violations.flatMap((v) =>
      v.kind === 'must-be-blocked-if-able' ? [v.attacker] : [],
    )
    const overBlocked = violations.flatMap((v) => (v.kind === 'single-blocker' ? [v.attacker] : []))
    // A creature that has to block if able (provoke) and isn't.
    const requiredBlockers = violations.flatMap((v) => (v.kind === 'block-requirement' ? [v.blocker] : []))
    // What Confirm sends: the company rules (a lone Craven Hulk) and the cost
    // of blocking (rule 509.1d) are read from it, as the engine reads them.
    const declaredBlocks = [...collapseBlocks(blockAssign, stackMembers, blockPerToken), ...extraBlocks(blockExtra, blockAssign)]
    const lonelyBlockers = blockCompanyViolations(declaredBlocks, blockAction).map((v) =>
      v.companion === 'greater-power'
        ? `${game.nameOf(v.blocker)} can't block unless a creature with greater power also blocks`
        : v.others === 1
        ? `${game.nameOf(v.blocker)} can't block alone`
        : `${game.nameOf(v.blocker)} can't block unless at least ${v.others} other creatures block`,
    )
    const blockCost =
      blockAction.blockTax === undefined
        ? { generic: 0, life: 0 }
        : blockTaxTotal(declaredBlocks, blockAction.blockTax, (id) => view.objects[id]?.stackCount ?? 1)
    // A folded tile of yours with blocks out: a count to set, rather than a
    // click per creature (game/blockGroups.ts).
    const pairs = blockPairs(blockAction, blockAssign, tileOf)
    controls = (
      <div className="controls">
        <span>
          Declare blockers — {n} assigned
          {blockFocus
            ? ` · pick an attacker for ${game.nameOf(blockFocus)}`
            : ''}
          {loneMenace.length > 0
            ? ` · ${loneMenace
                .map((v) => `${game.nameOf(v.attacker)} needs ${v.needs}+ blockers`)
                .join(', ')}`
            : ''}
          {partlyBlocked.length > 0
            ? ` · ${partlyBlocked
                .map((id) => game.nameOf(id))
                .join(', ')} must be blocked by all your creatures or none`
            : ''}
          {unforcedBlockers.length > 0
            ? ` · ${unforcedBlockers
                .map((id) => game.nameOf(id))
                .join(', ')} must block (Lure)`
            : ''}
          {requiredBlockers.length > 0
            ? ` · ${requiredBlockers
                .map((id) => game.nameOf(id))
                .join(', ')} must block if able`
            : ''}
          {unblockedMusts.length > 0
            ? ` · ${unblockedMusts
                .map((id) => {
                  // "Must be blocked by two or more creatures if able" (Gorm
                  // the Great): how many, when that's the one still unmet.
                  const least = Math.max(1, ...(blockAction.mustBeBlockedByAtLeast?.[id] ?? []))
                  return least > 1
                    ? `${game.nameOf(id)} must be blocked by ${least} or more creatures if able`
                    : `${game.nameOf(id)} must be blocked if able`
                })
                .join(', ')}`
            : ''}
          {overBlocked.length > 0
            ? ` · ${overBlocked
                .map((id) => game.nameOf(id))
                .join(', ')} can't be blocked by more than one creature`
            : ''}
          {lonelyBlockers.length > 0 ? ` · ${lonelyBlockers.join(' · ')}` : ''}
          {blockCost.generic > 0 || blockCost.life > 0 ? (
            <>
              {' '}
              · costs {blockCost.generic > 0 ? <Symbols text={`{${blockCost.generic}}`} /> : null}
              {blockCost.generic > 0 && blockCost.life > 0 ? ' and ' : ''}
              {blockCost.life > 0 ? `${blockCost.life} life` : ''}
            </>
          ) : null}
        </span>
        {pairs.length > 0 ? (
          <span className="stack-counts">
            {pairs.map((p) => (
              <CountStepper
                key={`${p.blockers[0]}>${p.attackers[0]}`}
                label={`${game.nameOf(p.blockers[0])} → ${game.nameOf(p.attackers[0])}${
                  p.attackers.length > 1 ? ` ×${p.attackers.length}` : ''
                }`}
                count={p.count}
                max={p.max}
                maxButton
                onChange={(n) => setBlockAssign((cur) => setPairCount(p, n, blockAction, cur))}
              />
            ))}
          </span>
        ) : null}
        {/* A stack blocking a stack: how the blockers spread over the
            attackers, and one click to a block of 1, 2 or 3 on each (the
            user, 2026-10-22: 200 Soldiers on 100 Zombies). */}
        {pairs
          .filter((p) => p.attackers.length > 1)
          .map((p) => {
            const per = p.attackers.length
            const each = Array.from({ length: Math.min(3, Math.floor(p.max / per)) }, (_, i) => i + 1)
            const low = Math.floor(p.count / per)
            const extra = p.count % per
            return (
              <span key={`each-${p.blockers[0]}>${p.attackers[0]}`} className="block-pair-each">
                <span className="block-pair-summary">
                  {p.count === 0
                    ? 'none blocked'
                    : p.count < per
                      ? `${p.count} of ${per} blocked, 1 on each`
                      : extra === 0
                        ? `every one blocked, ${low} on each`
                        : `every one blocked, ${low}–${low + 1} on each`}
                </span>
                {each.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={p.count === k * per ? 'selected' : undefined}
                    aria-pressed={p.count === k * per}
                    onClick={() => setBlockAssign((cur) => setPairCount(p, k * per, blockAction, cur))}
                  >
                    {k} each
                  </button>
                ))}
              </span>
            )
          })}
        <button
          type="button"
          onClick={() => {
            setBlockAssign({})
            setBlockExtra({})
            setBlockFocus(null)
          }}
        >
          Clear
        </button>
        <button
          type="button"
          disabled={
            loneMenace.length > 0 ||
            partlyBlocked.length > 0 ||
            unforcedBlockers.length > 0 ||
            requiredBlockers.length > 0 ||
            unblockedMusts.length > 0 ||
            overBlocked.length > 0 ||
            lonelyBlockers.length > 0 ||
            n < declareAtLeast
          }
          className={n > 0 ? 'primary' : undefined}
          onClick={confirmBlockers}
        >
          <StableLabel widest={['No blocks', `Block (${blockAction.eligible.length})`]}>
            {n === 0 ? 'No blocks' : `Block (${n})`}
          </StableLabel>
        </button>
      </div>
    )
  } else if (mode === 'discard' && discardAction) {
    const fromEffect =
      view.awaiting?.kind === 'discard' && view.awaiting.fromEffect === true
    controls = (
      <div className="controls">
        <span>
          {fromEffect
            ? `${askedBy !== null ? `${askedBy}: ` : ''}Discard ${
                discardAction.upTo !== true
                  ? discardAction.count
                  : // A cap below the cards there are to choose from (Jaya Ballard's +1).
                    discardAction.count < discardAction.from.length
                    ? `up to ${discardAction.count}`
                    : 'any number of cards'
              }${
                discardAction.upTo === true && discardAction.count >= discardAction.from.length
                  ? ''
                  : ` card${discardAction.count === 1 ? '' : 's'}`
              }${discardAction.differentNames !== undefined ? ' with different names' : ''}${
                discardAction.sameNames !== undefined ? ' with the same name' : ''
              }`
            : 'Discard to hand size'}
          {discardAction.orOneOf !== undefined
            ? `, or one ${discardAction.orOneKind ?? 'qualifying'} card`
            : ''}{' '}
          — click cards in your hand · {discardPicks.length}/{discardAction.count}
        </span>
        <button
          type="button"
          disabled={
            // "Any number": none up to the hand.
            (discardAction.upTo === true ? discardPicks.length > discardAction.count : discardPicks.length !== discardAction.count) &&
            !(discardPicks.length === 1 && (discardAction.orOneOf ?? []).includes(discardPicks[0]))
          }
          className="primary"
          onClick={confirmDiscard}
        >
          Discard
        </button>
      </div>
    )
  } else if (mode === 'choose-from-zone' && zoneChoiceAction) {
    controls = (
      <div className="controls">
        <span className="muted">
          {decisionCollapsed
            ? 'Choosing from a set of cards'
            : // A look with nothing to take (Herald's Horn's top card that
              // isn't of the type): there's nothing to choose.
              zoneChoiceAction.max === 0 || zoneChoiceAction.eligible.length === 0
              ? 'Look at the popup'
              : 'Look at the popup to choose'}
        </span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'scry' && scryAction) {
    controls = (
      <div className="controls">
        <span className="muted">
          {scryAction.mode === 'surveil' ? 'Surveil' : 'Scry'} — pick cards to
          move {scryAction.mode === 'surveil' ? 'to your graveyard' : 'to the bottom'}
        </span>
        {decisionCollapsed ? (
          <button type="button" onClick={() => setDecisionCollapsed(false)}>
            Show choices
          </button>
        ) : null}
      </div>
    )
  } else if (mode === 'assign-combat-damage' && assignDamageAction?.mayDivide !== undefined) {
    // Butcher Orgg's "you may assign this creature's combat damage divided as
    // you choose among defending player and/or any number of creatures they
    // control": yes or no first; the division, on a yes, is the next bar.
    const offer = assignDamageAction
    // Asked of the defending player themself where they assign its damage
    // (banding, Defensive Formation — rule 702.22j).
    const defender =
      offer.mayDivide === seat
        ? 'yourself and your'
        : `${offer.mayDivide === undefined ? 'the defending player' : playerLabel(offer.mayDivide, game.seats)} and their`
    controls = (
      <div className="controls damage-assign">
        <span>
          Divide {game.nameOf(offer.attacker)}&rsquo;s {offer.power} damage among {defender} creatures?
        </span>
        <button
          type="button"
          className="primary"
          onClick={() => game.dispatch({ type: 'assign-combat-damage', player: seat, assignment: [], divide: true })}
        >
          Divide
        </button>
        <button
          type="button"
          onClick={() => game.dispatch({ type: 'assign-combat-damage', player: seat, assignment: [] })}
        >
          No
        </button>
      </div>
    )
  } else if (mode === 'assign-combat-damage' && assignDamageAction && damageAnswer) {
    // Starts at the engine's standard split: kill as many blockers as
    // possible, the cheapest first, then trample the rest over or leave it on
    // a blocker. Any split is legal (there's no damage assignment order since
    // Foundations); only trampling over needs lethal on every blocker.
    //
    // A row per group of interchangeable blockers rather than per blocker
    // (see game/damageAssignment.ts), scrolling past a few, with the board
    // taking clicks for the same choice. One input per blocker made a token
    // stack of twenty blocking into a panel taller than the quadrant under it.
    const offer = assignDamageAction
    const picks = damageAnswer
    const free = unassigned(offer, picks)
    const everyone = offer.blockers.map((_, i) => i)
    const allLethal = lethalCount(offer, everyone, picks) === offer.blockers.length
    const dead = deathCount(offer, everyone, picks, damageSurvivors)
    // Rule 510.1c, from the engine. Its `whyCannot` runs the same function on
    // the same offer, so a split this button enables is one the server takes.
    const valid = damageAssignmentViolations(offer, picks) === null
    const attacked = view.objects[offer.attacker]?.attacking ?? null
    const overTo = attacked === null ? 'the defender' : attackTargetLabel(attacked)
    // Trample over planeswalkers (rule 702.19c): past lethal on the blockers
    // and the planeswalker's loyalty, on to its controller.
    const overPw = offer.overPlaneswalker
    const toPlayer = toPlayerOf(offer, picks)
    const mostOn = mostToPlayer(offer, picks)
    // Butcher Orgg's division: what no creature gets goes to the defending
    // player, with no lethal owed to anything.
    const dividedTo = offer.dividing !== undefined ? playerLabel(offer.dividing, game.seats) : null
    const status =
      dividedTo !== null
        ? `→ ${dividedTo}: ${free}`
        : overPw !== undefined
        ? `→ ${overTo}: ${free}${free < overPw.loyaltyLeft ? ` of ${overPw.loyaltyLeft} loyalty left` : ''}`
        : offer.blockers.length === 0
        ? 'no blocker left: no damage'
        : free > 0
        ? offer.trample
          ? allLethal
            ? `→ ${overTo}: ${free}`
            : `${free} left · trample needs lethal on all`
          : `${free} left to assign`
        : offer.trample
          ? `→ ${overTo}: 0`
          : null
    controls = (
      <div className="controls damage-assign">
        <span>
          {/* Banding hands the division to the other side (rules
              702.22j-k), and Defensive Formation the defending player's
              attackers': it's the opponent's creature's damage being split,
              and a blocker's among the band it blocks. */}
          {offer.forOpponent === true || dividedTo !== null ? 'You divide ' : 'Assign '}
          {offer.forOpponent === true
            ? `${playerLabel(view.objects[offer.attacker]?.controller ?? seat, game.seats)}'s `
            : null}
          {game.nameOf(offer.attacker)}&rsquo;s {offer.power} damage
          {dividedTo !== null
            ? offer.dividing === seat
              ? ' among yourself and your creatures'
              : ` among ${dividedTo} and their creatures`
            : overPw !== undefined
              ? ' (trample over planeswalkers)'
              : offer.trample
                ? ' (trample)'
                : ''}
          {offer.blockers.length > 0 ? (
            <span className="muted">
              {' '}
              · click {offer.blocking === true ? 'an attacker' : dividedTo !== null ? 'a creature' : 'a blocker'} to kill
              or spare it
            </span>
          ) : null}
        </span>
        <div className="damage-rows">
          {damageGroups.map((g) => {
            const total = totalOf(g.members, picks)
            const killed = deathCount(offer, g.members, picks, damageSurvivors)
            // Lethal on an indestructible blocker, which it survives.
            const shrugged = killed === 0 && lethalCount(offer, g.members, picks) > 0
            const size = g.members.length
            const fewer = spareOne(g.members, picks)
            const more = addToGroup(offer, g.members, picks)
            return (
              <div key={g.members[0]} className="damage-row">
                <span className="damage-name" title={`${g.label} · ${g.detail}`}>
                  {g.label} <span className="muted">{g.detail}</span>
                </span>
                <button
                  type="button"
                  className="damage-step"
                  aria-label={`Spare one of ${g.label}`}
                  disabled={!fewer}
                  onClick={() => fewer && setDamagePicks(fewer)}
                >
                  −
                </button>
                <input
                  type="number"
                  min={0}
                  max={total + Math.max(0, free)}
                  value={total}
                  aria-label={`Damage to ${g.label}`}
                  onChange={(e) =>
                    setDamagePicks(setGroupTotal(offer, g, picks, Number(e.target.value) || 0))
                  }
                />
                <button
                  type="button"
                  className="damage-step"
                  aria-label={`More damage to ${g.label}`}
                  disabled={!more}
                  onClick={() => more && setDamagePicks(more)}
                >
                  +
                </button>
                <span className="damage-dead">
                  {/* Lethal damage on one that doesn't die (indestructible): it survives. */}
                  {killed > 0 ? (size > 1 ? `☠ ${killed}/${size}` : '☠') : shrugged ? 'survives' : ''}
                </span>
              </div>
            )
          })}
        </div>
        {status !== null ? (
          <span className={valid ? '' : 'damage-short'}>{status}</span>
        ) : null}
        {overPw !== undefined ? (
          <div className="damage-row">
            <span className="damage-name" title="Trample over planeswalkers: past its blockers and the planeswalker's loyalty">
              → {playerLabel(overPw.player, game.seats)}{' '}
              <span className="muted">up to {mostOn}</span>
            </span>
            <button
              type="button"
              className="damage-step"
              aria-label="Less damage to the planeswalker's controller"
              disabled={toPlayer <= 0}
              onClick={() => setDamagePicks(setToPlayer(offer, picks, toPlayer - 1))}
            >
              −
            </button>
            <input
              type="number"
              min={0}
              max={mostOn}
              value={toPlayer}
              aria-label="Damage to the planeswalker's controller"
              onChange={(e) => setDamagePicks(setToPlayer(offer, picks, Number(e.target.value) || 0))}
            />
            <button
              type="button"
              className="damage-step"
              aria-label="More damage to the planeswalker's controller"
              disabled={toPlayer >= mostOn}
              onClick={() => setDamagePicks(setToPlayer(offer, picks, toPlayer + 1))}
            >
              +
            </button>
          </div>
        ) : null}
        {offer.blockers.length > 0 || overPw === undefined ? (
          <span className="muted">
            ☠ {dead}/{offer.blockers.length}
          </span>
        ) : null}
        <button type="button" disabled={damagePicks === null} onClick={() => setDamagePicks(null)}>
          Reset
        </button>
        <button
          type="button"
          className="primary"
          disabled={!valid}
          onClick={() =>
            game.dispatch({
              type: 'assign-combat-damage',
              player: seat,
              assignment: [...picks],
            })
          }
        >
          Confirm
        </button>
        {/* "You may have it assign its combat damage as though it weren't
            blocked" (Thorn Elemental): all of it to what it's attacking. */}
        {offer.mayUnblocked === true ? (
          <button
            type="button"
            title={`As though it weren't blocked: all ${offer.power} to ${overTo}`}
            onClick={() =>
              game.dispatch({
                type: 'assign-combat-damage',
                player: seat,
                assignment: [],
                asThoughUnblocked: true,
              })
            }
          >
            All to {overTo}
          </button>
        ) : null}
        {/* Attackers still to assign that are in the same situation as this
            one (a stack of tokens each blocked alike): the same split for
            all of them, rather than a prompt per token (the user,
            2026-10-22). */}
        {offer.alike !== undefined && offer.alike > 0 ? (
          <button
            type="button"
            disabled={!valid}
            title={`This split for this attacker and the ${offer.alike} others blocked the same way`}
            onClick={() =>
              game.dispatch({
                type: 'assign-combat-damage',
                player: seat,
                assignment: [...picks],
                forAll: true,
              })
            }
          >
            Same for all {offer.alike + 1}
          </button>
        ) : null}
      </div>
    )
  } else {
    // Reaching this fallback with `awaiting` set always means it's someone
    // else's declaration pending (a decision of ours would have matched one
    // of the branches above) — that's a "waiting on them", not a priority
    // window of our own.
    const who = actingPlayer(view) ?? seat
    const awaiting = view.awaiting
    controls = (
      <div className="controls">
        {/* Only the "waiting on someone else" line — what they're deciding
            isn't shown anywhere else. The other case this used to render
            ("X has priority · <step>") is already in the top strip, spelled
            out, as "X to act" plus the full phase name; repeating it here
            was what pushed these four buttons onto a second row and made
            this corner tall enough to cover a whole quadrant's rail. */}
        {/* A row of its own above the buttons (`.priority-waiting`), so its
            coming and going moves none of them. */}
        {awaiting !== null ? (
          <span className="muted priority-waiting">
            {`Waiting for ${playerLabel(who, game.seats)} to ${isWordChoice(awaiting) ? 'make a choice' : AWAITING_LABEL[awaiting.kind]}…`}
          </span>
        ) : null}
        {/* A loop the player marked has come round (rule 732.2a): repeat it.
            A row of its own above the buttons, as the waiting line is. */}
        {proposeShortcutAction !== undefined && !game.spectating ? (
          <LoopRepeat
            key={proposeShortcutAction.steps.join('|')}
            steps={proposeShortcutAction.steps}
            max={proposeShortcutAction.max}
            onRepeat={(times) => game.dispatch({ type: 'propose-shortcut', player: seat, times })}
          />
        ) : null}
        {/* A spectator only watches: no passing of any kind. */}
        {game.spectating ? null : (
          <>
            {/* Only while something is actually on the stack: with an empty one
                there is nothing to resolve, and the button would read as a
                second, vaguer "Pass". First in the row, so the right-anchored
                buttons after it stay where they are as it comes and goes. */}
            {view.zones.stack.length > 0 ? (
              <button
                type="button"
                data-tour="game-resolve-stack"
                onClick={game.resolveAll}
                disabled={!canPass}
                title="Pass until the stack is empty; stops if anything needs you"
              >
                Resolve stack (
                {/* An entry standing for several identical triggers is that many. */}
                {view.zones.stack.reduce((n, id) => n + (view.objects[id]?.stackCount ?? 1), 0)})
              </button>
            ) : null}
            <button
              type="button"
              data-tour="game-pass"
              onClick={pass}
              disabled={!canPass}
              title="Pass priority (Space)"
            >
              {touch ? 'Pass' : 'Pass (space)'}
            </button>
            <button
              type="button"
              data-tour="game-pass-turn"
              onClick={game.passTurn}
              disabled={!canPassTurn}
              title="Pass until end of turn; stops if you can respond"
            >
              Pass turn
            </button>
            {/* Short labels so all four fit one row; `title` carries the full
                sentence, since that's the part that actually explains them. */}
            <button
              type="button"
              data-tour="game-auto-pass"
              onClick={game.autoPass}
              disabled={lesson?.allows.autoPass === false}
              title={
                game.autoPassPaused
                  ? 'Paused for a response; resumes when the stack clears. Click to turn off.'
                  : game.autoPassing
                    ? 'Stop passing automatically'
                    : 'Pass until my next turn'
              }
            >
              {/* Paused is still on: say so, or a button that reads "Stop
                  auto-pass" while the game waits on you looks like it broke. */}
              <StableLabel widest={['Auto-pass paused', 'Stop auto-pass', 'Auto-pass']}>
                {game.autoPassPaused ? 'Auto-pass paused' : game.autoPassing ? 'Stop auto-pass' : 'Auto-pass'}
              </StableLabel>
            </button>
          </>
        )}
      </div>
    )
  }

  // A hand card's menu is its ways to be cast alone: what else it does from
  // the hand (cycling, ninjutsu) is the pills on its top edge.
  const selectedInHand =
    mode === 'priority' && selectedSource !== null && view.objects[selectedSource]?.zone === 'hand'
  const selectedAbilities = selectedSource && !selectedInHand
    ? (abilitiesBySource.get(selectedSource) ?? [])
    : []
  const selectedFaceUp = selectedSource ? faceUpBySource.get(selectedSource) : undefined
  const selectedUnlocks = selectedSource ? (unlockBySource.get(selectedSource) ?? []) : []
  const selectedLicidEnd = selectedSource ? licidEndBySource.get(selectedSource) : undefined
  const selectedIgnoreEffect = selectedSource ? ignoreEffectBySource.get(selectedSource) : undefined
  const selectedPreparedCasts = selectedSource ? (preparedCastsBySource.get(selectedSource) ?? []) : []
  // A commander whose tile opened the menu (it has an ability that works from
  // the command zone) is still cast from it.
  // So is a hand card with more than one way to be played (`clickHandCard`):
  // a face that's a land is one of them.
  const selectedCast =
    selectedSource !== null &&
    (selectedInHand
      ? playFacesByCard.has(selectedSource)
      : view.objects[selectedSource]?.zone === 'command' && castByCard.has(selectedSource))
  const selectedCastOpts = selectedCast ? (playFacesByCard.get(selectedSource) ?? []) : []
  const selectedCastWays = selectedCastOpts.length > 1 || selectedCastOpts.some(needsOwnButton)
  // What else a selected hand card can do from the hand, listed in its menu
  // beside the cast (`handExtraWays`; its pills on the card do the same).
  const selectedCycle = selectedInHand ? cycleByCard.get(selectedSource) : undefined
  const selectedSuspend = selectedInHand ? suspendByCard.get(selectedSource) : undefined
  const selectedForetell = selectedInHand ? foretellByCard.get(selectedSource) : undefined
  const selectedDiscardAtWill = selectedInHand ? discardAtWillByCard.get(selectedSource) : undefined
  const selectedHandAbilities = selectedInHand ? (abilitiesBySource.get(selectedSource) ?? []) : []
  const selectedHandExtras =
    selectedCycle !== undefined ||
    selectedSuspend !== undefined ||
    selectedForetell !== undefined ||
    selectedDiscardAtWill !== undefined ||
    selectedHandAbilities.length > 0

  const renderPlayerPanel = (pid: PlayerId) => (
    <PlayerPanel
      key={pid}
      info={view.players[pid]}
      poolUse={pid === seat && payShown !== null && Object.keys(payShown.fromPool).length > 0 ? payShown.fromPool : null}
      seatClass={seatClassOf(seatingOf(view), pid)}
      seatClassOf={(player) => seatClassOf(seatingOf(view), player)}
      isActive={view.activePlayer === pid}
      hasPriority={view.priority.holder === pid}
      waiting={
        // Someone else the game is waiting on. Your own turn to act is said
        // by the decision banner; this is for watching everyone else's.
        pid !== seat && !view.result.over && actingPlayer(view) === pid
          ? waitingLabel(view, pid, game.seats.find((s) => s.player === pid)?.isBot === true)
          : null
      }
      online={onlineOf(pid)}
      bot={game.seats.find((s) => s.player === pid)?.isBot === true}
      seats={game.seats}
      exileSize={exileOf(pid).length}
      // Lit while this seat can cast or activate something from there (the
      // user, 2026-11-25): any player's graveyard or exile.
      knownInHand={
        pid === seat ? 0 : (view.zones.hands[pid] ?? []).filter((id) => view.objects[id]?.knownToAll === true).length
      }
      graveyardPlayable={(view.zones.graveyards[pid] ?? []).some(playableOutOfZone)}
      exilePlayable={exileOf(pid).some(playableOutOfZone)}
      wentFirst={pid === view.startingPlayer}
      isMonarch={view.monarch === pid}
      hasInitiative={view.initiative === pid}
      onOpenDungeon={() => setDungeonViewOf(pid)}
      emblemCount={view.emblems.filter((e) => e.owner === pid).length}
      delayedCount={(view.delayedTriggers ?? []).filter((d) => d.controller === pid).length}
      lastingCount={(view.lastingEffects ?? []).filter((e) => e.player === pid).length}
      latestChoice={choices.get(pid) ?? null}
      curses={view.zones.battlefield.flatMap((id) => {
        const o = view.objects[id]
        return o !== undefined && o.attachedToPlayer === pid
          ? [
              {
                id,
                name: o.cardName,
                art: o.art,
                controllerClass: seatClassOf(seatingOf(view), o.controller),
                controllerLabel: playerLabel(o.controller, game.seats),
              },
            ]
          : []
      })}
      onOpenEmblems={() => openZone('emblems', pid)}
      onOpenGraveyard={() => openZone('graveyard', pid)}
      onOpenExile={() => openZone('exile', pid)}
      onOpenSideboard={pid === seat ? () => openZone('sideboard', pid) : undefined}
      onOpenCompanion={() => {
        if (view.players[pid].companion !== null) openZone('companion', pid)
      }}
      {...(view.players[pid].companion !== null
        ? { companionName: view.objects[view.players[pid].companion]?.cardName }
        : {})}
      {...(pid === seat && mode === 'priority' && takeCompanion !== undefined
        ? { companionCost: takeCompanion.cost }
        : {})}
      {...(pid === seat && mode === 'priority' && delayedPayments.length > 0
        ? {
            delayedPayments: delayedPayments.map((pay) => ({
              cardName: pay.cardName,
              cost: pay.cost,
              text: pay.text,
              onPay: () => game.dispatch({ type: 'pay-delayed-deadline', player: seat, delayed: pay.delayed }),
            })),
          }
        : {})}
      {...(pid === seat && mode === 'priority' && anyTimePayments.length > 0
        ? {
            anyTimePayments: anyTimePayments.map((pay) => ({
              cardName: pay.cardName,
              cost: pay.cost,
              text: pay.text,
              onPay: () => game.dispatch({ type: 'pay-any-time', player: seat, payment: pay.payment }),
            })),
          }
        : {})}
      {...(pid === seat && mode === 'priority' && heldManaAbilities.length > 0
        ? {
            heldManaAbilities: heldManaAbilities.map((held) => ({
              text: held.text,
              onActivate: () => game.dispatch({ type: 'player-mana-ability', player: seat, ability: held.ability }),
            })),
          }
        : {})}
      onOpenHand={
        pid === seat
          ? undefined
          : () => openZone('hand', pid)
      }
      targetable={playerIsTargetable(pid)}
      selected={
        mode === 'proliferate' && proliferatePicks.some((t) => t.kind === 'player' && t.player === pid)
      }
      aimedBy={aim !== null && aim.players.has(pid) ? aim.by : null}
      onTargetClick={() => clickPlayerTarget(pid)}
    />
  )

  /** The mulligan keep/decide prompt as its own centered popup instead of an
   * inline banner at the bottom of the screen -- it's the one forced
   * decision that blocks the whole game for every player still deciding, so
   * it gets an attention-grabbing placement of its own rather than sharing
   * the hand-strip's `.controls` slot with every other forced decision. The
   * hand itself renders inside the popup (via `renderHand`, the same one
   * every other mode uses) rather than separately below it, so the whole
   * decision -- what's in your hand and whether to keep it -- lives in one
   * place instead of split across a banner and a strip. */
  /**
   * "How many of these?" for a compacted token stack — the same menu shape a
   * permanent's activated abilities get, hung off the same tile, because the
   * question is the same kind of question: this one tile can do more than one
   * thing and you have to say which.
   *
   * A stack is a single entry in the offer standing for `copies` permanents
   * (see the engine's `sacrifice` LegalAction), and the answer names it once
   * per token given up. Without this the tile could only be picked or not,
   * and a demand for three against a stack of nine had no answer the Confirm
   * button would ever accept.
   */
  const renderStackCountMenu = () => {
    if (stackMenu === null) return null
    // The same menu answers two questions: how many of a stack to sacrifice,
    // and how many of it to tap for a cost.
    const pick =
      mode === 'sacrifice' && sacrificeAction
        ? {
            verb: 'Sacrifice',
            count: sacrificeAction.count,
            of: sacrificeAction.copies?.[stackMenu] ?? 1,
            picks: sacrificePicks,
            set: (next: readonly ObjectId[]) => setSacrificePicks(next),
          }
        : mode === 'targeting' && activeTargeting && inTargetGroup(activeTargeting)
        ? ((t: Targeting) => {
            const group = groupStartOf(t)
            const objects = t.picked.slice(group).flatMap((r) => (r?.kind === 'object' ? [r.object] : []))
            const of = t.facts?.stackSize?.({ kind: 'object', object: stackMenu }) ?? 1
            const others = objects.filter((x) => x !== stackMenu).length
            return {
              verb: 'Target',
              count: others + mostOfStackInGroup(t, stackMenu, of),
              of,
              picks: objects,
              set: (next: readonly ObjectId[]) => {
                const players = t.picked.slice(group).filter((r) => r?.kind === 'player')
                const picked = [
                  ...t.picked.slice(0, group),
                  ...players,
                  ...next.map((object): TargetRef => ({ kind: 'object', object })),
                ]
                if (t.kind === 'choose-targets') setCtPicks(picked)
                else setTargeting({ ...t, picked })
              },
            }
          })(activeTargeting)
        : mode === 'proliferate' && proliferateAction
        ? {
            verb: 'Proliferate',
            // "Any number": the stack's own size is the only cap.
            count: Number.POSITIVE_INFINITY,
            of: proliferateAction.copies?.[stackMenu] ?? 1,
            picks: proliferatePicks.flatMap((t) => (t.kind === 'object' ? [t.object] : [])),
            set: (next: readonly ObjectId[]) =>
              setProliferatePicks((cur) => [
                ...cur.filter((t) => t.kind === 'player'),
                ...next.map((object): TargetRef => ({ kind: 'object', object })),
              ]),
          }
        : mode === 'choose-permanents' && choosePermanentsAction
          ? {
              verb: 'Choose',
              count: choosePermanentsAction.max,
              of: choosePermanentsAction.copies?.[stackMenu] ?? 1,
              picks: permanentPicks,
              set: (next: readonly ObjectId[]) => setPermanentPicks(next),
            }
        : mode === 'choose-tap' && pendingTap
          ? {
              verb: 'Tap',
              // Crew has no count: every token on offer could be tapped.
              count:
                pendingTap.offer.totalPower !== undefined || pendingTap.offer.anyNumber === true
                  ? allTapChoices(pendingTap.offer).length
                  : pendingTap.offer.count,
              of: pendingTap.offer.copies?.[stackMenu] ?? 1,
              picks: pendingTap.picks,
              set: (next: readonly ObjectId[]) =>
                setPendingTap((cur) => (cur === null ? cur : { ...cur, picks: next })),
            }
          : mode === 'choose-convoke' && pendingConvoke
            ? {
                verb: pendingConvoke.offer.improvise === true ? 'Improvise' : 'Convoke',
                count: pendingConvoke.offer.maxCreatures,
                of: pendingConvoke.offer.copies?.[stackMenu] ?? 1,
                picks: pendingConvoke.picks,
                set: (next: readonly ObjectId[]) =>
                  setPendingConvoke((cur) => (cur === null ? cur : { ...cur, picks: next })),
              }
            : mode === 'choose-waterbend' && pendingWaterbend
              ? {
                  verb: pendingWaterbend.offer.creaturesOnly === true ? 'Tap' : 'Waterbend',
                  count: pendingWaterbend.max,
                  of: pendingWaterbend.offer.copies?.[stackMenu] ?? 1,
                  picks: pendingWaterbend.picks,
                  set: (next: readonly ObjectId[]) =>
                    setPendingWaterbend((cur) => (cur === null ? cur : { ...cur, picks: next })),
                }
              : null
    if (pick === null) return null
    const taken = pick.picks.filter((x) => x === stackMenu).length
    // What this stack could be raised to: everything not already promised to
    // some *other* entry, capped at the stack's own size.
    const most = Math.min(pick.of, pick.count - (pick.picks.length - taken))
    const setTo = (n: number) => {
      pick.set([...pick.picks.filter((x) => x !== stackMenu), ...Array<ObjectId>(n).fill(stackMenu)])
      setStackMenu(null)
    }
    return (
      <AbilityMenu
        source={stackMenu}
        title={`${game.nameOf(stackMenu)} ×${pick.of}`}
        ariaLabel={`How many to ${pick.verb.toLowerCase()}`}
        items={Array.from({ length: most + 1 }, (_unused, n) => ({
          key: String(n),
          label: n === 0 ? 'None' : `${pick.verb} ${n}`,
          onSelect: () => setTo(n),
        }))}
        onClose={() => setStackMenu(null)}
      />
    )
  }

  /**
   * A permanent's own menu (a right-click on a tile of yours on the
   * battlefield): its standing preferences, a row each (`PermanentPrefs`).
   * A folded tile's settings go to every permanent in it. Escape or a click
   * elsewhere closes it; it stays open across the frames its settings make.
   */
  const renderPrefMenu = () => {
    const ids = (prefMenu.of ?? []).filter(
      (i) => view.objects[i]?.zone === 'battlefield' && view.objects[i]?.controller === seat,
    )
    if (ids.length === 0) return null
    const level = Math.max(0, ...ids.map((i) => myPrefs.get(i)?.resolutionPriority ?? 0))
    const protect = ids.some((i) => myPrefs.get(i)?.protectFromAutoPay === true)
    return (
      <AbilityMenu
        source={ids[0]}
        title={ids.length > 1 ? `${game.nameOf(ids[0])} ×${ids.length}` : game.nameOf(ids[0])}
        ariaLabel={`${game.nameOf(ids[0])} settings`}
        items={[]}
        onClose={() => prefMenu.setOf(null)}
      >
        <PermanentPrefs
          level={level}
          protect={protect}
          onLevel={(n) => ids.forEach((i) => game.setPermanentPreference(i, { resolutionPriority: n }))}
          onProtect={(on) => ids.forEach((i) => game.setPermanentPreference(i, { protectFromAutoPay: on }))}
        />
      </AbilityMenu>
    )
  }

  /**
   * How many of a tile of attackers attack each defender: a row per defender
   * any of them may attack, each a count (`CountStepper`) and "All", over
   * the same assignments the bar's count rows set (`setAttackPairCount`).
   * Opened by clicking the tile in the attack declaration; Done, Escape or a
   * click elsewhere closes it, keeping what's set.
   */
  const renderAttackSplitMenu = () => {
    if (attackSplit === null || mode !== 'attackers' || !attackAction) return null
    const members = attackSplit.members.filter((m) => attackAction.eligible.includes(m))
    if (members.length === 0) return null
    const defenders = [...new Set(members.flatMap((m) => defendersFor(m)))]
    const rows = defenders.map((defender) => {
      const count = members.filter((m) => attackAssignments[m] === defender).length
      const free = members.filter(
        (m) => attackAssignments[m] === undefined && !attackPicks.includes(m) && defendersFor(m).includes(defender),
      ).length
      return { attackers: members, defender, count, max: count + free }
    })
    const attacking = rows.reduce((n, r) => n + r.count, 0)
    const set = (row: (typeof rows)[number], n: number) =>
      setAttackAssignments((cur) => setAttackPairCount(row, n, attackPicks, defendersFor, cur))
    return (
      <AbilityMenu
        source={attackSplit.anchor}
        title={`${game.nameOf(members[0])} ×${members.length} — ${attacking} attacking`}
        ariaLabel="How many attack each defender"
        items={[]}
        onClose={() => setAttackSplit(null)}
      >
        <div className="attack-split">
          {rows.map((row) => (
            <div key={row.defender} className="attack-split-row">
              <CountStepper
                label={`→ ${attackTargetLabel(row.defender)}`}
                count={row.count}
                max={row.max}
                onChange={(n) => set(row, n)}
              />
              <button type="button" disabled={row.count === row.max} onClick={() => set(row, row.max)}>
                All
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="attack-split-done" onClick={() => setAttackSplit(null)}>
          Done
        </button>
      </AbilityMenu>
    )
  }

  /**
   * How many of the blockers on an attacking token stack share each of its
   * tokens (the offer's `attackerTokens`; the engine's `attackerMember`): 1,
   * the default, a token each; 2 pairs them, which a stack with menace needs;
   * and so on, the blockers going to tokens in the order they were assigned.
   * Opened by clicking the stack with no blocker of yours waiting.
   */
  const renderBlockSplitMenu = () => {
    if (blockSplit === null || mode !== 'blockers' || !blockAction) return null
    const tokens = blockAction.attackerTokens?.[blockSplit] ?? 1
    if (tokens <= 1) return null
    const blockers = Object.values(blockAssign).filter((a) => a === blockSplit).length
    const k = blockPerToken[blockSplit] ?? 1
    const blocked = blockers === 0 ? 0 : Math.ceil(blockers / k)
    const last = blockers % k
    return (
      <AbilityMenu
        source={blockSplit}
        title={`${game.nameOf(blockSplit)} ×${tokens} — ${blockers} blocking`}
        ariaLabel="How many blockers share each token"
        items={[]}
        onClose={() => setBlockSplit(null)}
      >
        <div className="attack-split">
          <div className="attack-split-row">
            <CountStepper
              label="Blockers per token"
              count={k}
              max={Math.max(1, blockers)}
              onChange={(n) => setBlockPerToken((cur) => ({ ...cur, [blockSplit]: Math.max(1, n) }))}
            />
            <span />
          </div>
        </div>
        <p className="block-split-summary">
          {blockers === 0
            ? 'Pick a creature of yours to block with, then click this stack.'
            : `${blockers} blocking ${blocked} token${blocked === 1 ? '' : 's'}, ${k} on each${
                last > 0 && blocked > 1 ? ` (${last} on the last)` : ''
              }.`}
        </p>
        <button type="button" className="attack-split-done" onClick={() => setBlockSplit(null)}>
          Done
        </button>
      </AbilityMenu>
    )
  }

  const renderMulliganModal = () => {
    if (mode !== 'mulligan' || !mulliganAction) return null
    return (
      <div className="mulligan-modal">
        <span>
          {mulliganAction.count === 0
            ? 'Keep your opening hand?'
            : `Mulligan #${mulliganAction.count} taken — keep this hand?`}
        </span>
        {renderHand()}
        <div className="mulligan-modal-actions">
          {mulliganAction.mustKeep ? null : (
            <button type="button" disabled={locked} onClick={() => confirmMulligan(false)}>
              Mulligan
            </button>
          )}
          {mulliganAbility ? (
            <button
              type="button"
              disabled={locked}
              onClick={() =>
                game.dispatch({ type: 'mulligan-hand-ability', player: seat, card: mulliganAbility.card })
              }
            >
              {view.objects[mulliganAbility.card]?.cardName}: exile this hand, draw as many
            </button>
          ) : null}
          {/* Keeping is what most hands do: the primary button, so the pair
              doesn't read as two equal choices. Last in the row, where every
              other dialog has its primary button (the result, the tour, a
              decision's Confirm). */}
          <button type="button" className="primary" disabled={locked} onClick={() => confirmMulligan(true)}>
            Keep
          </button>
        </div>
      </div>
    )
  }

  /** Wraps `renderHandAndControls` with the collapsed-peek tray behavior —
   * every mode except the mulligan popup (see `peekable`'s own comment
   * above, by the `mode` computation); a decision on the hand itself
   * (discard, put-on-bottom) holds it raised. A two-zone hitbox: a small
   * `.hand-trigger` hugging the bottom edge is what raises it, but the whole
   * (much larger) `.hand-strip` has to be left before it lowers again --
   * easier to leave up than to summon by accident. */
  const renderHandStrip = () => {
    return (
      <div
        // Empty in the mulligan (the popup holds the hand), and out of the
        // layout then: in flow, it took the board's height on top of the
        // band the board keeps for the tray.
        className={`hand-strip ${peekable ? 'peekable' : 'idle'} ${handRaised || handForcedOpen || lesson?.step?.showHand === true ? 'raised' : ''} ${
          handForcedOpen ? 'hand-decision' : ''
        }${view.planechase !== undefined ? ' beside-plane' : ''}`}
        // By touch the tray's own button raises and lowers it (below): a
        // tap sends these too, as it lands and as the next one lands
        // elsewhere.
        onMouseLeave={touch ? undefined : () => setHandRaised(false)}
      >
        {peekable && !touch ? (
          <div className="hand-trigger" onMouseEnter={() => setHandRaised(true)} />
        ) : null}
        <div
          className="hand-strip-inner"
          onMouseEnter={peekable && !touch ? () => setHandRaised(true) : undefined}
        >
          {renderHandAndControls()}
        </div>
      </div>
    )
  }

  /** The ability menu (for a selected permanent with 2+ activated
   * abilities), the priority/attack/block/etc. controls, and your own hand
   * — the interactive strip below the quadrant grid, shared by every player
   * count (2-4). */
  /** Your hand, fanned (see HAND_FAN_STEP_DEG/HAND_FAN_STEP_Y) -- always,
   * including the collapsed peek and the mulligan popup, not just while
   * actively raised/browsing. Shared between `renderHandAndControls` (every
   * mode except mulligan, which shows it inside its own popup instead --
   * see `renderMulliganModal`) so the hand only has one render path. */
  const renderHand = (layout: 'fan' | 'grid' = 'fan') => {
    const grid = layout === 'grid'
    // Only ever compresses the per-card step below the tuned default above
    // (never exceeds it), so an ordinary-sized hand renders identically to
    // before -- see HAND_FAN_MAX_ROT_DEG/HAND_FAN_MAX_LIFT_PX's comment.
    const maxFanOffset = (handIds.length - 1) / 2
    const fanStepDeg =
      maxFanOffset > 0
        ? Math.min(HAND_FAN_STEP_DEG, HAND_FAN_MAX_ROT_DEG / maxFanOffset)
        : HAND_FAN_STEP_DEG
    const fanStepY =
      maxFanOffset > 0
        ? Math.min(HAND_FAN_STEP_Y, HAND_FAN_MAX_LIFT_PX / maxFanOffset)
        : HAND_FAN_STEP_Y
    return (
    <div className="hand">
      <h3>
        {possessive(playerLabel(seat, game.seats))} hand ({handIds.length})
        {!grid && handIds.length > HAND_GRID_THRESHOLD ? (
          <button
            type="button"
            className="hand-grid-open"
            onClick={() => setHandGrid(true)}
            title="Show every card at full size — the fan gets too tight to pick from"
          >
            All cards
          </button>
        ) : null}
      </h3>
      <div className={grid ? 'hand-grid' : 'hand-cards'} ref={grid ? undefined : handRowRef}>
        {handIds.map((id, i) => {
          const obj = view.objects[id]
          if (!obj) return null
          const fanOffset = i - (handIds.length - 1) / 2
          const fanStyle: CSSProperties = {
            '--r': `${fanOffset * fanStepDeg}deg`,
            '--y': `${Math.abs(fanOffset) * fanStepY}px`,
            // Baseline stacking order, read via var(--z) in App.css so a
            // plain stylesheet :hover rule can still win over it (same
            // reason --r/--y are custom properties feeding a real `rotate`/
            // `translate` property instead of baking straight into an
            // inline transform -- see that comment below). Highest at the
            // center and falling off toward both edges, so the hand reads as
            // a fan opening outward from the middle: each card is overlapped
            // by its more-central neighbour and reveals its own outer edge,
            // symmetrically on both sides. Deliberately not plain DOM order
            // (where the last card would always win and the whole hand would
            // shingle one way), and deliberately not the reverse of this
            // either -- edges-in-front puts the outermost, most-rotated
            // cards on top of everything, which reads as the fan being in
            // front of itself rather than fanning out.
            '--z': Math.round((maxFanOffset - Math.abs(fanOffset)) * 10),
            // Never wraps to a second row and never shrinks the card
            // itself -- past a natural fit, cards overlap (a shrinking,
            // even negative, gap) instead. See HAND_CARD_GAP's comment.
            marginLeft: i === 0 ? 0 : `${handCardGap}px`,
          } as CSSProperties
          // The grid exists to undo exactly what the fan does, so it takes
          // none of it: no rotation, no lift, no stacking order and — the
          // one that matters — no negative margin. Every card gets its own
          // full width and is a full-size click target.
          const slotStyle: CSSProperties = grid ? {} : fanStyle
          let highlight = false
          let selected = false
          if (mode === 'discard') {
            highlight = discardAction?.from.includes(id) ?? false
            selected = discardPicks.includes(id)
            // "With different names": a name already picked is spent.
            const names = discardAction?.differentNames
            if (highlight && !selected && names !== undefined && discardAction !== undefined) {
              const nameAt = (x: ObjectId) => names[discardAction.from.indexOf(x)]
              if (discardPicks.some((x) => nameAt(x) === nameAt(id))) highlight = false
            }
            // "With the same name": only the name already picked.
            const same = discardAction?.sameNames
            if (highlight && !selected && same !== undefined && discardAction !== undefined) {
              const sameAt = (x: ObjectId) => same[discardAction.from.indexOf(x)]
              if (discardPicks.some((x) => sameAt(x) !== sameAt(id))) highlight = false
            }
          } else if (mode === 'put-on-bottom') {
            highlight = bottomAction?.from.includes(id) ?? false
            selected = bottomPicks.includes(id)
          } else if (mode === 'reveal-for-untapped') {
            highlight = revealChoiceAction?.options.includes(id) ?? false
            selected = revealPick === id
          } else if (mode === 'priority') {
            highlight = landByCard.has(id) || castByCard.has(id)
          }
          const suspend = mode === 'priority' ? suspendByCard.get(id) : undefined
          const foretell = mode === 'priority' ? foretellByCard.get(id) : undefined
          const discardAtWill = mode === 'priority' ? discardAtWillByCard.get(id) : undefined
          const plot = mode === 'priority' ? plotByCard.get(id) : undefined
          const cycle = mode === 'priority' ? cycleByCard.get(id) : undefined
          // Abilities that work from the hand (ninjutsu, channel): a button
          // each, as cycling's.
          const handAbilities = mode === 'priority' ? (abilitiesBySource.get(id) ?? []) : []
          // And the ones it can't use now, greyed, each saying why.
          const offAbilities = mode === 'priority' ? (unavailableBySource.get(id) ?? []) : []
          const faceOpts =
            mode === 'priority' ? (playFacesByCard.get(id) ?? []) : []
          // More than one way to play this card: a multi-face card's sides,
          // or a kickable spell's kicked / unkicked casts (P8). An emerge or
          // offering cast sacrifices a permanent, so even alone it's chosen
          // by name — never a click on the card that sacrifices silently.
          // So is a cast that asks another player to help pay (assist).
          // A click on the card opens them as a menu, each with its cost
          // (`clickHandCard`; the user, 2026-11-14 — they were a column of
          // buttons under the card); a pill on its top edge says there's a
          // choice, and opens it too.
          const multiFace = faceOpts.length > 1 || faceOpts.some(needsOwnButton)
          // A modal double-faced card playable only as its other face (a
          // land back with no mana for the front) is turned to that face,
          // so the face that lights up is the one a click plays; the face
          // it can't be played as shows unlit beside it on hover.
          const shownObj = playableFaceOf(
            obj,
            faceOpts.map((a) => a.face),
            faceLookup,
          )
          return (
            <div
              key={id}
              className={touch && handPick === id ? 'hand-card touch-picked' : 'hand-card'}
              data-obj-id={id}
              style={slotStyle}
              onMouseEnter={
                mode === 'priority' && !touch
                  ? () => hoverPay(castByCard.get(id), `hand:${id}`, [...castByCard.values()])
                  : undefined
              }
              onMouseLeave={mode === 'priority' && !touch ? () => hoverPay(null) : undefined}
            >
              {/* Over the card as it's raised: casting it would tap a
                  permanent the player protects from the auto-payer. */}
              {protectedWarning(`hand:${id}`) !== null ? (
                <span className="pay-warning" role="status">
                  ⚠ {protectedWarning(`hand:${id}`)}
                </span>
              ) : null}
              <CardTile
                obj={shownObj}
                highlight={highlight || Boolean(suspend) || Boolean(foretell) || Boolean(discardAtWill) || Boolean(plot) || Boolean(cycle) || handAbilities.length > 0}
                selected={selected || (multiFace && selectedSource === id)}
                layout="art-first"
                onClick={() => tapHandCard(id)}
                // By touch a card that can't be played now still takes the
                // tap that picks it, to be read. Not in the mulligan's
                // popup, where no card grows.
                takesTap={touch && mode !== 'mulligan'}
              />
              {/* Beside the card once it has grown under the pointer, on the
                  side facing the middle of the hand (App.css): a double-faced
                  card's other face, then the keyword tips. */}
              <OtherFace
                obj={shownObj}
                layout="art-first"
                className={`hand-other-face${fanOffset > 0 ? ' to-left' : ''}`}
              />
              <KeywordTips obj={shownObj} className={`hand-kw-tips${fanOffset > 0 ? ' to-left' : ''}`} />
              {/* What else the card can do from the hand: pills on its top
                  edge (App.css), seen in the lowered tray too. */}
              {multiFace || suspend || foretell || discardAtWill || plot || cycle || handAbilities.length > 0 || offAbilities.length > 0 ? (
              <div className="hand-card-actions">
              {multiFace ? (
                <button
                  type="button"
                  className="hand-card-ways-pill"
                  aria-haspopup="menu"
                  onClick={() => clickHandCard(id)}
                >
                  {faceOpts.length > 1 ? `${faceOpts.length} ways to play` : 'Cast…'}
                </button>
              ) : null}
              {suspend ? (
                <button
                  type="button"
                  onClick={() =>
                    suspend.xCost !== undefined
                      ? setPendingX({ action: suspend, value: suspend.xCost.maxX })
                      : askLifeThen(suspend,(life) =>
                          game.dispatch({ type: 'suspend', player: seat, card: id, ...life }),
                        )
                  }
                >
                  Suspend <Symbols text={suspend.cost} />
                </button>
              ) : null}
              {foretell ? (
                <button
                  type="button"
                  onClick={() => game.dispatch({ type: 'foretell', player: seat, card: id })}
                >
                  Foretell
                </button>
              ) : null}
              {discardAtWill ? (
                <button
                  type="button"
                  onClick={() => game.dispatch({ type: 'discard-at-will', player: seat, card: id })}
                >
                  Discard
                </button>
              ) : null}
              {plot ? plotButtons(id, plot) : null}
              {cycle ? (
                <button
                  type="button"
                  onClick={() =>
                    askLifeThen(cycle,(life) => game.dispatch({ type: 'cycle', player: seat, card: id, ...life }))
                  }
                >
                  {/* "Basic landcycling {2}", not "Cycle {2}": a landcycling searches. */}
                  {cycle.name === undefined || cycle.name === 'Cycling' ? 'Cycle' : cycle.name} <Symbols text={cycle.cost} />
                </button>
              ) : null}
              {handAbilities.map((ab) => (
                <button key={`ab-${ab.abilityIndex}:${ab.costOption ?? ''}`} type="button" title={ab.text} onClick={() => clickAbility(ab)}>
                  <Symbols text={handAbilityLabel(ab.text)} />
                </button>
              ))}
              {offAbilities.map((ab) => (
                <span
                  key={`off-${ab.abilityIndex}`}
                  className="hand-ability-off"
                  role="note"
                  aria-label={`${handAbilityLabel(ab.text)}: not available. ${ab.why}`}
                  data-why={ab.why}
                >
                  <span className="hand-ability-off-pill">
                    <Symbols text={handAbilityLabel(ab.text)} />
                  </span>
                </span>
              ))}
              </div>
              ) : null}
            </div>
          )
        })}
        {handIds.length === 0 ? <span className="muted">empty</span> : null}
      </div>
    </div>
    )
  }

  const renderHandAndControls = () => (
    <>
      {/* An activated ability's menu used to dock here, a whole screen away
          from the permanent it belonged to; it's a popover beside the tile
          now (see `AbilityMenu`, rendered near the other floating overlays
          below).

          priority mode's controls (Pass/Pass turn/Auto-pass/Skip-mana) render
          in a fixed bottom-right bar instead (see .priority-actions below),
          mulligan's Keep/Mulligan choice (with the hand itself) renders as
          its own centered popup (see .mulligan-modal below), and every other
          mode floats its controls in a fixed .decision-banner (see the return
          below) -- docking them here would force this whole strip out of its
          peekable/fixed tray and into normal layout flow, which used to steal
          height from .quadrant-grid (and the board's own mini tiles) every
          time one of those decisions came up. Discard and put-on-bottom were
          the last to dock here, and squashed the board while they were up. */}

      {/* mulligan shows the hand inside its own popup instead (see
          renderMulliganModal) -- rendering it here too would show it twice */}
      {mode === 'mulligan' ? null : renderHand()}
    </>
  )

  // Every player count uses the same quadrant-cell frame (one bordered,
  // rounded-rect box per seat: a head with that seat's PlayerPanel, a body
  // with their board + command/library rail, internally scrolling on its
  // own) -- there's no separate "classic" layout for 2 players anymore. 1
  // opponent (2-player) is a single-column, 2-row grid (opponent on top, you
  // on the bottom); 2-3 opponents (3-4 players) is the 2x2 grid, per-cell
  // order [opponents[0], opponents[1], you, opponents[2]] — top-left,
  // top-right, bottom-left (always you), bottom-right, with a 3-player game
  // simply leaving the 4th cell blank.
  const quadrantCells: readonly PlayerId[] =
    opponents.length === 1
      ? [opponents[0], seat]
      : [opponents[0], opponents[1], seat, opponents[2]].filter(
          (pid): pid is PlayerId => pid !== undefined,
        )
  // Mirrors .quadrant-grid / .quadrant-grid.two-player's grid-template-columns
  // in App.css — the only thing the cell order needs it for is telling a
  // top-row cell from a bottom-row one.
  const quadrantColumns = opponents.length === 1 ? 1 : 2

  // While a group of attackers waits for a defender, an opponent's whole board
  // takes the click their panel does. Whatever has a click of its own keeps it:
  // a legal planeswalker or battle is an enabled tile, so it's attacked itself.
  // One these attackers can't attack is no click on its controller either.
  const clickBoardAsDefender = (pid: PlayerId, e: ReactMouseEvent<HTMLElement>) => {
    const el = e.target as Element
    // A hover card or a count popup is portalled out of the board, and React
    // still bubbles its clicks through here.
    if (!e.currentTarget.contains(el)) return
    if (el.closest('button:not(:disabled), a, input, select') !== null) return
    const tile = el.closest<HTMLElement>('[data-obj-id]')?.dataset.objId
    const obj = tile === undefined ? undefined : view.objects[realId(tile as ObjectId)]
    if (obj !== undefined && isOwnDefender(obj.types)) return
    sendPicksAt(pid)
  }

  return (
    <div className="player-col" ref={playerColRef}>
      {/* The band under the board the hand's tray and the priority controls
          are drawn over. Reserved in the mulligan too, where neither is
          drawn: the board was the band's height taller behind the mulligan
          popup and shrank as the game began, every library column with it
          (found 2026-10-10). */}
      <main className="table bottom-band">
        <div className={`quadrant-grid ${opponents.length === 1 ? 'two-player' : ''}`}>
          {quadrantCells.map((pid, i) => (
            <div
              className={`quadrant-cell ${seatClassOf(seatingOf(view), pid)} ${
                pid === seat ? 'self' : ''
              } ${
                view.activePlayer === pid ? 'active-turn' : ''
              } ${view.players[pid]?.hasLost ? 'eliminated' : ''} ${
                mode === 'attackers' && canSendPicksAt(pid) ? 'attack-target' : ''
              }`}
              key={pid}
            >
              <div className="quadrant-head">{renderPlayerPanel(pid)}</div>
              <div
                className="quadrant-body"
                onClick={mode === 'attackers' && canSendPicksAt(pid) ? (e) => clickBoardAsDefender(pid, e) : undefined}
              >
                <div className="board-with-sidezone">
                  {/* a cell past the first row sits along the bottom edge of
                      the table, so its lands go under its creatures — see
                      renderBoard. The grid is one column for 2 players and
                      two for 3-4, so that's just the cell's index against
                      the column count. */}
                  {renderBoard(pid, pid !== seat, i >= quadrantColumns)}
                  {renderSideZone(pid)}
                </div>
              </div>
            </div>
          ))}
          {/* a 3-player game leaves the 4th cell blank rather than switching
              grid shapes */}
          {opponents.length === 2 ? <div className="quadrant-blank" /> : null}
        </div>
      </main>

      {renderHandStrip()}

      {view.planechase !== undefined && mode !== 'mulligan' ? (
        <PlaneDock
          planechase={view.planechase}
          labelOf={(player) => playerLabel(player, game.seats)}
          onRoll={planarRoll === null ? null : () => game.dispatch({ type: 'roll-planar-die', player: seat })}
          whyNot={
            view.activePlayer === seat
              ? 'The planar die is rolled in your main phase, with nothing on the stack and its cost paid.'
              : `Only ${playerLabel(view.activePlayer, game.seats)} can roll the planar die this turn.`
          }
          usable={mode === 'priority' ? new Set(abilitiesBySource.keys()) : NO_OBJECTS}
          onUse={(plane) => clickPermanent([plane])}
          selected={selectedSource}
        />
      ) : null}
      {/* The cards themselves, not just their names on the buttons below
          (Susan Foreman's look at the planar deck). */}
      {mode === 'choose-modes' && modesChoiceAction !== undefined && planesLookedAt !== undefined && !decisionCollapsed ? (
        <PlanarLook
          title={`${askerName(modesChoiceAction.source)} — choose the one to put on the bottom of the planar deck`}
          cards={planesLookedAt}
          onPick={(i) => game.dispatch({ type: 'choose-modes', player: seat, modes: [i] })}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {/* A finger can't hover the tray open, and a tap on a lowered card
          played it (`docs/client-gaps.md`): by touch the lowered tray takes
          no taps and this button raises and lowers it. Not while a decision
          holds the tray open. */}
      {touch && peekable && !handForcedOpen && !handGrid ? (
        <button
          type="button"
          className={handRaised ? 'hand-toggle open' : 'hand-toggle'}
          aria-pressed={handRaised}
          onClick={() => {
            setHandPick(null)
            setHandRaised(!handRaised)
          }}
        >
          {handRaised ? 'Hide hand' : `Hand (${handIds.length})`}
        </button>
      ) : null}

      {mode === 'priority' ? (
        <div className="priority-actions" data-tour="game-priority">{controls}</div>
      ) : peekable ? (
        <div className="decision-banner" data-tour="game-decision-banner">{controls}</div>
      ) : null}

      {/* The selected permanent's activated abilities, beside the permanent
          itself rather than in a bar at the bottom of the screen. Picking
          one hands off to `clickAbility` (targeting, an {X} prompt, a
          sacrifice choice), so the menu closes either way. */}
      {selectedSource !== null &&
      (selectedAbilities.length > 0 ||
        selectedCastWays ||
        selectedHandExtras ||
        selectedFaceUp !== undefined ||
        selectedUnlocks.length > 0 ||
        selectedLicidEnd !== undefined ||
        selectedIgnoreEffect !== undefined ||
        selectedPreparedCasts.length > 0) ? (
        <AbilityMenu
          source={selectedSource}
          placement={selectedInHand ? 'above' : 'beside'}
          {...(selectedInHand ? { ariaLabel: `Ways to play ${game.nameOf(selectedSource)}` } : {})}
          title={game.nameOf(selectedSource)}
          items={[
            // More than one way to cast it, or one that must say what it
            // costs: an item each, named as a graveyard card's ways are
            // (`castWayLabel`).
            ...(selectedCastWays
              ? selectedCastOpts.map((a, i) => ({
                  key: `cast:${i}`,
                  label: castWayRow(a, view),
                  onHover: (on: boolean) =>
                    hoverPay(on ? a : null, `menu:cast:${i}`, [...selectedCastOpts, ...selectedAbilities]),
                  warning: protectedWarning(`menu:cast:${i}`),
                  onSelect: () => {
                    setSelectedSource(null)
                    playFace(a)
                  },
                }))
              : selectedCast
              ? [
                  {
                    key: 'cast',
                    label:
                      selectedInHand && selectedCastOpts.length === 1
                        ? castWayRow(selectedCastOpts[0], view)
                        : `Cast ${game.nameOf(selectedSource)}`,
                    onSelect: () => {
                      setSelectedSource(null)
                      // A hand card's one cast, picked from its menu: a
                      // click on the card would only open the menu again.
                      if (selectedInHand && selectedCastOpts.length === 1) playFace(selectedCastOpts[0])
                      else clickHandCard(selectedSource)
                    },
                  },
                ]
              : []),
            // A hand card's other ways from the hand (`handExtraWays`), after
            // its casts, as its pills are.
            ...(selectedCycle !== undefined
              ? [
                  {
                    key: 'cycle',
                    label: `${selectedCycle.name === undefined || selectedCycle.name === 'Cycling' ? 'Cycle' : selectedCycle.name} — ${selectedCycle.cost}`,
                    onSelect: () => {
                      setSelectedSource(null)
                      askLifeThen(selectedCycle, (life) =>
                        game.dispatch({ type: 'cycle', player: seat, card: selectedSource, ...life }),
                      )
                    },
                  },
                ]
              : []),
            ...(selectedSuspend !== undefined
              ? [
                  {
                    key: 'suspend',
                    label: `Suspend — ${selectedSuspend.cost}`,
                    onSelect: () => {
                      setSelectedSource(null)
                      if (selectedSuspend.xCost !== undefined) setPendingX({ action: selectedSuspend, value: selectedSuspend.xCost.maxX })
                      else
                        askLifeThen(selectedSuspend, (life) =>
                          game.dispatch({ type: 'suspend', player: seat, card: selectedSource, ...life }),
                        )
                    },
                  },
                ]
              : []),
            ...(selectedForetell !== undefined
              ? [
                  {
                    key: 'foretell',
                    label: 'Foretell — {2}',
                    onSelect: () => {
                      setSelectedSource(null)
                      game.dispatch({ type: 'foretell', player: seat, card: selectedSource })
                    },
                  },
                ]
              : []),
            ...(selectedDiscardAtWill !== undefined
              ? [
                  {
                    key: 'discard-at-will',
                    label: 'Discard it',
                    onSelect: () => {
                      setSelectedSource(null)
                      game.dispatch({ type: 'discard-at-will', player: seat, card: selectedSource })
                    },
                  },
                ]
              : []),
            ...selectedHandAbilities.map((ab) => ({
              key: `hand-ab:${ab.abilityIndex}:${ab.costOption ?? ''}`,
              label: handAbilityLabel(ab.text),
              onSelect: () => {
                setSelectedSource(null)
                clickAbility(ab)
              },
            })),
            // Its prepare spell's copy (rule 722.3c), cast as a hand card is
            // (`playFace`): the same targeting, {X} and payment flow.
            ...selectedPreparedCasts.slice(0, 1).map((c) => ({
              key: `prepared:${c.card}`,
              label: `Cast ${c.cardName} (prepared)`,
              onSelect: () => {
                setSelectedSource(null)
                playFace(c)
              },
            })),
            ...selectedUnlocks.map((u) => ({
              key: `unlock:${u.door}`,
              label: `Unlock ${u.doorName} — pay ${u.cost}`,
              onSelect: () => {
                setSelectedSource(null)
                askLifeThen(u,(life) =>
                  game.dispatch({ type: 'unlock-door', player: seat, permanent: u.permanent, door: u.door, ...life }),
                )
              },
            })),
            ...(selectedLicidEnd !== undefined
              ? [
                  {
                    key: 'end-licid-effect',
                    label: `End the effect — pay ${selectedLicidEnd.cost}`,
                    onSelect: () => {
                      setSelectedSource(null)
                      askLifeThen(selectedLicidEnd,(life) =>
                        game.dispatch({ type: 'end-licid-effect', player: seat, permanent: selectedLicidEnd.permanent, ...life }),
                      )
                    },
                  },
                ]
              : []),
            ...(selectedIgnoreEffect !== undefined
              ? [
                  {
                    key: 'ignore-static-effect',
                    label: `Ignore its effect until end of turn — pay ${selectedIgnoreEffect.cost}`,
                    onSelect: () => {
                      setSelectedSource(null)
                      game.dispatch({ type: 'ignore-static-effect', player: seat, permanent: selectedIgnoreEffect.permanent })
                    },
                  },
                ]
              : []),
            ...(selectedFaceUp ?? []).map((up) => ({
              key: `turn-face-up:${up.morph ?? 'cost'}`,
              label: `Turn face up — ${up.cardName}, ${up.morph !== undefined ? `${up.morph} ` : ''}${up.cost}`,
              onSelect: () => {
                setSelectedSource(null)
                if (up.xCost !== undefined) {
                  setPendingX({ action: up, value: up.xCost.maxX })
                  return
                }
                askLifeThen(up,(life) =>
                  game.dispatch({
                    type: 'turn-face-up',
                    player: seat,
                    permanent: up.permanent,
                    ...(up.morph !== undefined ? { morph: true } : {}),
                    ...life,
                  }),
                )
              },
            })),
            ...selectedAbilities.map((ab) => ({
            key: abilityItemKey(ab),
            label:
              (ab.text || `Ability ${ab.abilityIndex + 1}`) +
              (ab.otherChooser !== undefined ? ` (${playerLabel(ab.otherChooser, game.seats)} chooses)` : '') +
              (ab.manaFor !== undefined ? ` (${playerLabel(ab.manaFor, game.seats)} adds it)` : ''),
            onHover: (on: boolean) =>
              hoverPay(on ? ab : null, `menu:ab:${abilityItemKey(ab)}`, [...selectedCastOpts, ...selectedAbilities]),
            warning: protectedWarning(`menu:ab:${abilityItemKey(ab)}`),
            onSelect: () => {
              setSelectedSource(null)
              clickAbility(ab)
            },
          })),
          ]}
          onClose={() => setSelectedSource(null)}
        />
      ) : null}

      {renderStackCountMenu()}
      {renderAttackSplitMenu()}
      {renderBlockSplitMenu()}
      {renderPrefMenu()}

      {renderMulliganModal()}
      {/* moved here (from GameScreen, a sibling of Table) so it can reuse
          Table's own targeting state/handlers -- a spell on the stack is
          just another legal-target object (e.g. a counterspell targeting
          "spell"), the same architecture tileFor already uses for
          battlefield permanents. */}
      {stackShowsSomething(view, answered) ? (
        <Stack
          view={view}
          answered={answered}
          targetSlot={
            // A source of damage may be a spell on the stack (rule 609.7a —
            // Circle of Protection): it's picked there, as a target is.
            mode === 'choose-permanents' && choosePermanentsAction
              ? choosePermanentsAction.eligible.map((object) => ({ kind: 'object' as const, object }))
              : targetSlot
          }
          pickedIds={mode === 'choose-permanents' ? new Set<string>(permanentPicks) : pickedObjKeys}
          onTargetClick={(id) => clickPermanent([id])}
          activatable={mode === 'priority' ? new Set(abilitiesBySource.keys()) : undefined}
          pickSources={mode === 'choose-permanents'}
          aimed={aim}
          onFocusEntry={setStackFocus}
          seats={game.seats}
          previousStack={previousView?.zones.stack ?? null}
          seeThrough={stackSeeThrough}
        />
      ) : null}
      {/* What points at what: the aimed stack entry's targets (or what's
          resolving's, as it does), attackers, blockers. Inside Table so it
          re-measures against each board. */}
      <ArrowLayer view={view} previousView={previousView} aimId={aimId} resolve={resolve} />

      {/* The whole hand at full size, for a hand too big to pick out of the
          fan. Deliberately the *same* card renderer the fan uses, so every
          action a card has there — cast, play, a second face, Foretell,
          Suspend, Cycle — comes along unchanged; only the layout differs. */}
      {handGrid ? (
        <div
          className="hand-grid-overlay"
          role="dialog"
          aria-label="Your hand"
          onClick={(e) => {
            // Click the backdrop to close, but not a click that landed on a
            // card: playing one from in here shouldn't also dismiss it.
            if (e.target === e.currentTarget) setHandGrid(false)
          }}
        >
          <div className="hand-grid-box">
            <div className="hand-grid-head">
              <button type="button" onClick={() => setHandGrid(false)}>
                Close
              </button>
            </div>
            {renderHand('grid')}
          </div>
        </div>
      ) : null}

      {zoneView ? (
        <ZoneViewer
          title={zoneView.title}
          ids={zoneView.ids}
          resolve={zoneView.resolve ?? ((id) => view.objects[id])}
          onClose={() => setZoneView(null)}
          castable={
            // Your companion, while you may pay to put it into your hand
            // (rule 116.2g): the one thing to do from its popup.
            openZoneOf?.zone === 'companion' && openZoneOf.player === seat && mode === 'priority' && takeCompanion !== undefined
              ? {
                  ids: zoneView.ids,
                  label: () => `Put into your hand ${takeCompanion.cost}`,
                  onCast: () => {
                    setZoneView(null)
                    game.dispatch({ type: 'take-companion', player: seat })
                  },
                }
              : {
            // Flashback/escape/… casts from the graveyard (Phase 6), plus a
            // land playable from the graveyard (Ramunap Excavator — P2B), and
            // an ability that works from here (a graveyard ability, or one of
            // a suspended card's — Greater Gargadon), which opens its menu.
            ids: zoneView.ids.filter(playableOutOfZone),
            label: (id) => {
              const c = castByCard.get(id)
              if (c?.via === undefined && !landByCard.has(id) && abilitiesBySource.has(id)) return 'Activate'
              // Most routes read fine as their own name ("flashback", "escape");
              // a permission granted by another permanent doesn't.
              if (c?.via === 'graveyard-permission') return 'Cast from graveyard'
              // `other-hand` is a permission's play from a hidden zone: another
              // player's hand (Sen Triplets) or the sideboard (The Holodeck).
              if (c?.via === 'other-hand') return openZoneOf?.zone === 'sideboard' ? 'Cast from sideboard' : 'Cast from their hand'
              // A morph a permission lets be cast only face down here.
              if (c?.via === 'face-down') return 'Cast face down'
              if (c?.via) return `Cast (${c.via})`
              if (landByCard.has(id)) return 'Play land'
              return 'Cast'
            },
            onCast: (id) => {
              const land = landByCard.get(id)
              const c = castByCard.get(id)
              setZoneView(null)
              if (land) playFace(land)
              else if (c?.via !== undefined) beginCast(c)
              else if (abilitiesBySource.has(id)) setSelectedSource(id)
              else if (c) beginCast(c)
            },
            // Several ways to play one card from here: which Muldrotha type
            // it spends, which permission pays, which face.
            variants: (id) => {
              const ways = playFacesByCard.get(id) ?? []
              // Name the granting permanent only when two of them grant this
              // card — not when the other way is its own flashback or escape.
              const sources = new Set(ways.flatMap((a) => (a.graveyardGrant ? [a.graveyardGrant.source] : [])))
              return ways.map((a) => ({
                label: graveyardVariantLabel(a, view, sources.size > 1),
                ownButton: needsOwnButton(a),
                onChoose: () => {
                  setZoneView(null)
                  playFace(a)
                },
              }))
            },
          }}
        />
      ) : null}

      {mode === 'cast-now' && castNowAction && castNowPicking && castNowPick === null ? (
        <ZoneViewer
          title={`${askerName(castNowAction.source)} — you may ${
            // A land among them is played, not cast (Brilliant Ultimatum, Gix).
            (castNowAction.lands ?? []).length > 0 ? 'play or cast' : 'cast'
          } ${
            castNowAction.cards.length === 1 ? 'this spell' : 'one of these'
          }${castNowAction.byPayingLife === true
            ? ' by paying life equal to its mana value'
            : castNowAction.byPaying !== undefined
              ? ' for another cost rather than its mana cost'
              : castNowAction.alsoPaying !== undefined
                ? ' for its other costs and more'
                : castNowAction.free
                  ? ' without paying its mana cost'
                  : ''}${castNowAction.anyMana === true ? ', with mana of any type' : ''}${castNowLimitText(castNowAction)}`}
          ids={castNowAction.looked ?? castNowAction.cards}
          resolve={(id) => view.objects[id]}
          selection={{
            min: castNowAction.mustCast === true ? 1 : 0,
            max: 1,
            eligible: castNowAction.cards,
            ...(castNowAction.mustCast === true
              ? {}
              : {
                  noneLabel: `Don't cast${
                    ifNotCastWords(castNowAction.ifNotCast, castNowAction.cards.length > 1) === null
                      ? ''
                      : ` — ${ifNotCastWords(castNowAction.ifNotCast, castNowAction.cards.length > 1)}`
                  }`,
                }),
            onConfirm: (chosen) => {
              const card = chosen[0]
              if (card === undefined) {
                game.dispatch({ type: 'cast-now', player: seat, cast: null })
                return
              }
              // One way to cast it goes straight into the cast steps; more
              // (kicked or not, a face) are offered as buttons.
              const ways = castNowAction.casts.filter((c) => c.card === card)
              const lands = (castNowAction.lands ?? []).filter((l) => l.card === card)
              if (ways.length === 1 && lands.length === 0) beginCast(ways[0])
              else setCastNowPick(card)
            },
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'separate-piles' && separatePilesAction && !pilesOnBoard ? (
        <PileViewer
          title={`${askedBy ?? 'Piles'} — separate into ${PILE_COUNT_WORDS[pileCount] ?? pileCount} piles: ${
            separatePilesAction.atRandom
              ? 'one is chosen at random'
              : `${separatePilesAction.anOpponentChooses
                  ? 'an opponent chooses'
                  : separatePilesAction.chooser === seat ? 'you choose' : `${playerLabel(separatePilesAction.chooser, game.seats)} chooses`} one`
          }, and ${pileFatesText(separatePilesAction.fates, pileCount)}`}
          resolve={(id) => view.objects[id]}
          labels={pileLabels}
          separate={{
            objects: separatePilesAction.objects,
            count: pileCount,
            onConfirm: (piles) => game.dispatch({ type: 'separate-piles', player: seat, piles: piles.map((p) => [...p]) }),
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'choose-pile' && choosePileAction && !pilesOnBoard ? (
        <PileViewer
          title={
            // Piles made in exile (Hostile Negotiations): nobody separated them.
            choosePileAction.piles.flat().some((id) => view.objects[id]?.zone === 'exile')
              ? `${askedBy ?? 'Piles'} — choose a pile; ${pileFatesText(choosePileAction.fates)}`
              : `${askedBy ?? 'Piles'} — ${playerLabel(choosePileAction.separator, game.seats)} separated these: choose a pile; ${pileFatesText(choosePileAction.fates)}`
          }
          resolve={(id) => view.objects[id]}
          labels={pileLabels}
          choose={{
            piles: choosePileAction.piles,
            onChoose: (pile) => game.dispatch({ type: 'choose-pile', player: seat, pile }),
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'choose-from-zone' && zoneChoiceAction ? (
        <ZoneViewer
          title={zoneChoiceTitleInFull(
            zoneChoiceAction,
            zoneChoiceTitle(
              zoneChoiceAction,
              (p) => playerLabel(p, game.seats),
              zoneChoiceAction.ids.length > 0 && zoneChoiceAction.ids.every((id) => view.objects[id]?.zone === 'outside'),
              // All in one graveyard, library or hand: named so.
              (() => {
                const zones = new Set(zoneChoiceAction.ids.map((id) => view.objects[id]?.zone))
                const only = zones.size === 1 ? [...zones][0] : undefined
                return only === 'graveyard' || only === 'library' || only === 'hand' ? only : undefined
              })(),
            ),
            (p) => playerLabel(p, game.seats),
            (text) => withNames(text, game.seats, game.nameOf),
            askedBy,
            zoneChoiceAction.forCostOf !== undefined ? game.nameOf(zoneChoiceAction.forCostOf) : null,
          )}
          ids={zoneChoiceAction.ids}
          resolve={(id) => view.objects[id]}
          selection={{
            min: zoneChoiceAction.min,
            max: zoneChoiceAction.max,
            eligible: zoneChoiceAction.eligible,
            onConfirm: confirmZoneChoice,
            // An optional behold (Theorist's Sanctum): declining it isn't "putting" anything.
            ...(zoneChoiceAction.behold === true ? { noneLabel: "Don't behold" } : {}),
            ...(zoneChoiceAction.destination === 'reveal' ? { noneLabel: 'Reveal none' } : {}),
            ...(zoneChoiceAction.destination === 'exile' || zoneChoiceAction.destination === 'exile-face-down'
              ? { noneLabel: 'Exile none' }
              : {}),
            // A discard declined isn't "putting" anything (Mox Diamond).
            ...(zoneChoiceAction.destination === 'discard' ? { noneLabel: 'Discard none' } : {}),
            // Chosen where it is, for what follows (Spirit of Resilience's copy):
            // nothing is put anywhere.
            ...(zoneChoiceAction.destination === 'stay' ? { noneLabel: 'Choose none' } : {}),
            ...(zoneChoiceAction.openingHand === true && zoneChoiceAction.destination !== 'reveal' ? { noneLabel: 'Keep them in hand' } : {}),
            // A look alone (Glasses of Urza): closing it is the answer.
            ...(zoneChoiceAction.max === 0 ? { noneLabel: 'Done' } : {}),
            // Which of two replacements applies first (rule 616.1 — Gravebane
            // Zombie beside Rest in Peace): each answer says what it does. One
            // card is two buttons; several are picked, the rest exiled.
            ...(zoneChoiceAction.answerLabels !== undefined
              ? zoneChoiceAction.eligible.length === 1
                ? {
                    answers: [
                      {
                        label: zoneChoiceAction.answerLabels.take,
                        onChoose: () => confirmZoneChoice([zoneChoiceAction.eligible[0]]),
                      },
                      { label: zoneChoiceAction.answerLabels.decline, onChoose: () => confirmZoneChoice([]) },
                    ],
                  }
                : { noneLabel: zoneChoiceAction.answerLabels.decline }
              : {}),
            // A library search's finds: sorted, identical cards as one tile.
            ...(zoneChoiceAction.search === true ? { unordered: true } : {}),
            ...(zoneChoiceAction.together
              ? {
                  fits: (picked: readonly ObjectId[]) => fitsTogether(zoneChoiceAction.together!, picked),
                  // One card from each of several libraries (Jace, Architect
                  // of Thought's −8): a second pick from one library takes
                  // the first's place.
                  swaps:
                    zoneChoiceAction.together.rule === 'distinct' ||
                    zoneChoiceAction.together.rule === 'one-of-each' ||
                    (zoneChoiceAction.together.rule === 'one-each' && zoneChoiceLibraries > 1),
                  ...(zoneChoiceAction.together.rule === 'one-of-each'
                    ? { sits: (picked: readonly ObjectId[]) => fitsSoFar(zoneChoiceAction.together!, picked) }
                    : {}),
                }
              : {}),
            ...((zoneChoiceAction.destination === 'library-top' || zoneChoiceAction.destination === 'library-bottom') &&
            zoneChoiceAction.shuffledIn !== true
              ? { ordered: true }
              : {}),
            // Cards of the planar deck put on its bottom in the order picked
            // (Interplanar Tunnel's others): moved by the effect, not here.
            ...(zoneChoiceAction.order === true ? { ordered: true } : {}),
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
          // Several libraries searched at once: whose each card is.
          {...(zoneChoiceLibraries > 1
            ? {
                captionOf: (id: ObjectId) => {
                  const card = view.objects[id]
                  return card?.zone === 'library' ? `${playerLabel(card.owner, game.seats)}'s library` : undefined
                },
              }
            : {})}
        />
      ) : null}

      {mode === 'targeting' && activeTargeting && zoneTargetIds.length > 0 ? (
        <ZoneViewer
          // One popup per slot, so a pick made for the last one doesn't
          // carry over.
          key={zoneTargetKey ?? ''}
          title={`${game.nameOf(activeTargeting.source)} — target ${describeSlot(currentSpec(activeTargeting) ?? 'card')}`}
          ids={zoneTargetIds}
          resolve={(id) => view.objects[id]}
          selection={
            inTargetGroup(activeTargeting)
              ? {
                  // An "any number of" group: every member at once, up to
                  // its most ("up to three target creature cards") — the
                  // most the target picked before it allows, where it's
                  // read from one (Reap's opponent).
                  min: 0,
                  max: Math.min(
                    zoneTargetIds.length,
                    groupBounds(currentSpec(activeTargeting) ?? 'creature', activeTargeting.picked).max -
                      (activeTargeting.picked.length - groupStartOf(activeTargeting)),
                  ),
                  eligible: zoneTargetIds,
                  noneLabel: 'Choose none',
                  onConfirm: (chosen) =>
                    pickTargetGroup(chosen.map((object) => ({ kind: 'object', object }))),
                  // "With total power 10 or less" (Reunion of the House),
                  // "total mana value 3 or less" (Patch Up): Confirm waits
                  // until the picks obey it.
                  fits: (chosen: readonly ObjectId[]) =>
                    !groupPowerExceeded(
                      activeTargeting.specs,
                      [...activeTargeting.picked, ...chosen.map((object) => ({ kind: 'object' as const, object }))],
                      activeTargeting.facts,
                    ),
                  ...(activeTargeting.kind === 'choose-targets'
                    ? {}
                    : { onCancel: () => setTargeting(null) }),
                }
              : {
            min:
              isOptionalSpec(currentSpec(activeTargeting) ?? 'creature') &&
              maySkipSlot(activeTargeting)
                ? 0
                : 1,
            max: 1,
            eligible: zoneTargetIds,
            noneLabel: 'Skip',
            onConfirm: (chosen) =>
              pickTarget(chosen[0] === undefined ? null : { kind: 'object', object: chosen[0] }),
            ...(activeTargeting.kind === 'choose-targets'
              ? {}
              : { onCancel: () => setTargeting(null) }),
          }}
          collapsed={zoneTargetCollapsed}
          onCollapse={() => setZoneTargetHidden(zoneTargetKey)}
        />
      ) : null}

      {mode === 'choose-permanents' && choosePermanentsAction && permanentPopupIds.length > 0 ? (
        <ZoneViewer
          key={`permanents:${permanentPopupIds.join(',')}`}
          title={`${askedBy ?? 'Choose'} — ${choosePermanentsAction.prompt.toLowerCase()}${
            choosePermanentsAction.about !== undefined ? ` (one of ${playerLabel(choosePermanentsAction.about, game.seats)}'s)` : ''
          }`}
          ids={permanentPopupIds}
          resolve={(id) => view.objects[id]}
          selection={{
            // With sources on the board too, it may be answered there.
            min: permanentPopupIds.length === choosePermanentsAction.eligible.length ? 1 : 0,
            max: 1,
            eligible: permanentPopupIds,
            noneLabel: 'Choose on the board',
            onConfirm: (chosen) => {
              if (chosen[0] === undefined) setDecisionCollapsed(true)
              else game.dispatch({ type: 'choose-permanents', player: seat, permanents: [chosen[0]] })
            },
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'choose-enchant' && enchantAction && enchantGraveyardIds.length > 0 ? (
        // "Enchant creature card in a graveyard" (Animate Dead put onto the
        // battlefield by Replenish, Sun Titan): the cards it could enchant
        // aren't on the board, so they're picked from a popup of just those.
        <ZoneViewer
          key={`enchant:${enchantAction.source}`}
          title={`${askedBy ?? game.nameOf(enchantAction.source)} — choose the card it enchants`}
          ids={enchantGraveyardIds}
          resolve={(id) => view.objects[id]}
          selection={{
            min: 1,
            max: 1,
            eligible: enchantGraveyardIds,
            onConfirm: (chosen) => {
              if (chosen[0] !== undefined) game.dispatch({ type: 'choose-enchant', player: seat, enchant: chosen[0] })
            },
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'choose-permanent-or-player' && permanentOrPlayerAction && permanentOrPlayerCardIds.length > 0 ? (
        // Which of a resolution's own targets goes next, when they're cards
        // off the battlefield now (Chaotic Transformation's exiled
        // permanents): picked from a popup of just those.
        <ZoneViewer
          key={`permanent-or-player:${permanentOrPlayerAction.source}:${permanentOrPlayerCardIds.join(',')}`}
          title={`${askedBy ?? game.nameOf(permanentOrPlayerAction.source)} — ${permanentOrPlayerAction.prompt}`}
          ids={permanentOrPlayerCardIds}
          resolve={(id) => view.objects[id]}
          selection={{
            min: 1,
            max: 1,
            eligible: permanentOrPlayerCardIds,
            onConfirm: (chosen) => {
              if (chosen[0] !== undefined) {
                game.dispatch({
                  type: 'choose-permanent-or-player',
                  player: seat,
                  choice: { kind: 'object', object: chosen[0] },
                })
              }
            },
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'choose-escape-exile' && pendingEscape ? (
        <ZoneViewer
          title={`Exile ${pendingEscape.offer.count} other card${
            pendingEscape.offer.count === 1 ? '' : 's'
          } to ${pendingEscape.cast.via === 'escape' ? 'escape' : 'cast'} ${pendingEscape.cast.cardName}`}
          ids={pendingEscape.offer.choices}
          resolve={(id) => view.objects[id]}
          selection={{
            min: pendingEscape.offer.count,
            max: pendingEscape.offer.count,
            eligible: pendingEscape.offer.choices,
            onConfirm: confirmEscapeExile,
            // Nothing is committed yet: backing out just drops the cast.
            onCancel: () => setPendingEscape(null),
          }}
        />
      ) : null}

      {mode === 'choose-delve' && pendingDelve ? (
        <ZoneViewer
          title={`${pendingDelve.offer.fromHand !== undefined ? '' : 'Delve '}${pendingDelve.cast.cardName}: exile up to ${pendingDelve.offer.maxCards}${
            pendingDelve.offer.minCards > 0 ? ` (at least ${pendingDelve.offer.minCards})` : ''
          }${
            pendingDelve.offer.fromHand !== undefined
              ? ` from your hand, each taking ${pendingDelve.offer.fromHand.each} generic mana off${
                  pendingDelve.offer.fromHand.count < pendingDelve.offer.choices.length
                    ? ', or from your graveyard (after the hand cards), each paying one of what those leave'
                    : ''
                }`
              : ', each paying one generic mana'
          }`}
          ids={pendingDelve.offer.choices}
          resolve={(id) => view.objects[id]}
          selection={{
            min: pendingDelve.offer.minCards,
            max: pendingDelve.offer.maxCards,
            eligible: pendingDelve.offer.choices,
            // Cards from both zones: the mix decides, not just how many.
            fits: (picked) => delvePicksFit(pendingDelve.offer, pendingDelve.offer, picked),
            onConfirm: confirmDelve,
            // Nothing exiled: mana pays it all.
            noneLabel: 'Exile none',
            onCancel: () => setPendingDelve(null),
          }}
        />
      ) : null}

      {mode === 'venture' && ventureAction ? (
        ventureAction.dungeons !== undefined ? (
          <DungeonViewer
            kind="dungeon"
            title="Venture into the dungeon — choose a dungeon"
            maps={ventureAction.maps}
            onPick={(dungeon) => game.dispatch({ type: 'venture', player: seat, dungeon } as Action)}
            collapsed={decisionCollapsed}
            onCollapse={() => setDecisionCollapsed(true)}
          />
        ) : ventureAction.maps[0] !== undefined ? (
          <DungeonViewer
            kind="room"
            title={`Venture into ${ventureAction.maps[0].name} — choose the next room`}
            map={ventureAction.maps[0]}
            marker={ventureAction.from ?? 0}
            rooms={ventureAction.rooms ?? []}
            onPick={(room) => game.dispatch({ type: 'venture', player: seat, room } as Action)}
            collapsed={decisionCollapsed}
            onCollapse={() => setDecisionCollapsed(true)}
          />
        ) : null
      ) : null}

      {mode === 'put-sticker' && stickerAction && !decisionCollapsed ? (
        <StickerChoice
          // Two sticker kickers ask about one spell in turn: a popup each.
          key={`${stickerAction.source}|${stickerAction.object}|${stickerAction.stage}|${stickerAction.stickers.length}`}
          title={stickerTitle(stickerAction)}
          offer={stickerAction}
          sheets={view.players[seat]?.stickerSheets ?? []}
          onPut={(sticker, position) => game.dispatch({ type: 'put-sticker', player: seat, sticker, position })}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {dungeonViewOf !== null ? (
        <DungeonViewer
          kind="view"
          player={dungeonViewOf}
          title={`${possessive(playerLabel(dungeonViewOf, game.seats))} dungeon${
            view.players[dungeonViewOf]?.dungeon ? ` — ${view.players[dungeonViewOf]?.dungeon?.name}` : ''
          }`}
          map={view.players[dungeonViewOf]?.dungeon?.map ?? null}
          marker={view.players[dungeonViewOf]?.dungeon?.room ?? null}
          completed={view.players[dungeonViewOf]?.completedDungeons ?? []}
          onClose={() => setDungeonViewOf(null)}
        />
      ) : null}

      {mode === 'choose-creature-type' && creatureTypeChoiceAction?.looked ? (
        <ZoneViewer
          key={creatureTypeChoiceAction.source}
          title={`${askerName(creatureTypeChoiceAction.source)} — the hand you're looking at`}
          ids={creatureTypeChoiceAction.looked}
          resolve={(id) => view.objects[id]}
          selection={{
            min: 0,
            max: 0,
            eligible: [],
            onConfirm: () => {},
            answers: creatureTypeChoiceAction.options.map((option) => ({
              label: option,
              onChoose: () => game.dispatch({ type: 'choose-creature-type', player: seat, creatureType: option }),
            })),
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'choose-creature-type' && creatureTypeChoiceAction?.catalog ? (
        <CreatureTypePicker
          // Remount per decision, so a previous search doesn't carry over.
          key={creatureTypeChoiceAction.source}
          sourceName={askerName(creatureTypeChoiceAction.source)}
          options={creatureTypeChoiceAction.options}
          suggested={creatureTypeChoiceAction.suggested}
          prompt={creatureTypeChoiceAction.prompt}
          onPick={(creatureType) =>
            game.dispatch({ type: 'choose-creature-type', player: seat, creatureType })
          }
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'choose-card-name' && cardNameChoiceAction ? (
        <CreatureTypePicker
          // Remount per decision, so a previous search doesn't carry over.
          key={cardNameChoiceAction.source}
          sourceName={askerName(cardNameChoiceAction.source)}
          options={cardNameChoiceAction.options}
          suggested={cardNameChoiceAction.suggested}
          noun={{ one: cardNameChoiceAction.label, many: 'card names' }}
          suggestedLabel="Suggested"
          seen={
            cardNameChoiceAction.looked !== undefined
              ? {
                  label: 'In the hand you looked at',
                  names: cardNameChoiceAction.looked.map((id) => game.nameOf(id)),
                }
              : undefined
          }
          maxShown={300}
          onPick={(name) => game.dispatch({ type: 'choose-card-name', player: seat, name })}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}

      {mode === 'scry' && scryAction ? (
        <ZoneViewer
          title={
            scryAction.mode === 'surveil'
              ? 'Surveil — pick cards to put in your graveyard'
              : 'Scry — pick cards to put on the bottom'
          }
          ids={scryAction.cards}
          resolve={(id) => view.objects[id]}
          selection={{
            min: 0,
            max: scryAction.cards.length,
            eligible: scryAction.cards,
            onConfirm: confirmScry,
          }}
          collapsed={decisionCollapsed}
          onCollapse={() => setDecisionCollapsed(true)}
        />
      ) : null}
    </div>
  )
}
