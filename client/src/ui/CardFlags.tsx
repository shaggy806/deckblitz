import type { CSSProperties, ReactNode } from 'react'
import type { VisibleObject } from 'engine/client'
import { MarkerIcon, type Marker } from './MarkerIcon.tsx'

/** A player who goaded a creature, as a tile draws them: their seat colour
 * class (`seatClassOf`) and display name. */
export interface Goader {
  readonly seat: string
  readonly name: string
}

/** A player's answer to an "each player chooses" as the permanent entered
 * (Archangel of Strife): who, in their seat colour, and what they chose. */
export interface ChosenAnswer extends Goader {
  readonly option: string
}

/** A chosen colour is stored as its mana letter (Heraldic Banner's `"U"`). */
const COLOR_WORD: Readonly<Record<string, string>> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
}

/**
 * The small chips along a permanent's bottom-left corner: summoning sickness,
 * and the designations nothing else on the tile shows — goaded (rule 701.15)
 * suspected (701.60), saddled (702.171b), solved (719.3b), harnessed (701.64), Ring-bearer (701.54) and a sector (702.158b). A designation isn't an ability, so it isn't in the
 * keyword icons; suspect's menace and can't-block are, but not the fact that
 * it's suspected. Also how many cards it holds in exile (`holding` — a
 * Banishing Light's), which the hover card shows, and what was chosen as it
 * entered (`chosen` — Frostcliff Siege's "Jeskai" or "Temur"), since that
 * decides which of its abilities it has and nothing else on the card says.
 *
 * A goad chip is drawn in its goader's seat colour and names them, because
 * who goaded it is the part that matters: it has to attack someone else.
 * `compact` is the battlefield tile's short form ("Z", "Goad", "Sus").
 *
 * A Curse names the player it enchants (`enchanting`), in their seat colour:
 * it sits on its controller's board but is attached to someone else. A
 * battle names its protector (`protectedBy` — rule 310.9) the same way: a
 * Siege sits on its controller's board, defended by an opponent. So does a
 * permanent's chosen player (`chosenPlayer` — Black Vise's opponent), its
 * owner when someone else controls it (`ownedBy`), and its controller when
 * it's attached to another player's permanent (`controlledBy`).
 */
/** Marks (or unmarks) the board tile of `id` as a paired partner being
 * pointed at: App.css's `.paired-lit`. A class on the tile's own element, so
 * nothing above has to re-render for a hover. */
export function lightPartner(id: string | undefined, on: boolean): void {
  if (id === undefined) return
  for (const el of document.querySelectorAll(`.board [data-obj-id="${id}"]`)) el.classList.toggle('paired-lit', on)
}

/** What `CardFlags` and `flagNotes` read. */
export interface FlagSources {
  readonly obj: VisibleObject
  readonly goaders: readonly Goader[]
  /** The player this Aura is attached to (a Curse), or null. */
  readonly enchanting?: Goader | null
  /** This battle's protector, or null. */
  readonly protectedBy?: Goader | null
  /** The player chosen for this permanent, or null. */
  readonly chosenPlayer?: Goader | null
  /** What each player chose as it entered, in order (Archangel of Strife). */
  readonly chosenBy?: readonly ChosenAnswer[]
  /** Its owner, when they aren't its controller (a stolen or exchanged
   * permanent), or null. */
  readonly ownedBy?: Goader | null
  /** Its controller, when where it's drawn doesn't say so (an Aura or
   * Equipment under another player's permanent), or null. */
  readonly controlledBy?: Goader | null
}

/** One flag: its chip (`compact` on a board tile, `long` elsewhere), and the
 * heading and sentence the hover card's tips column gives it (`flagNotes`). */
interface Flag {
  readonly key: string
  readonly className: string
  readonly compact: string
  /** A marker drawn before the chip's text, short form or long. */
  readonly icon?: Marker
  readonly long: string
  readonly name: string
  readonly text: string
  readonly seat?: string
}

function flagsOf({
  obj,
  goaders,
  enchanting = null,
  protectedBy = null,
  chosenPlayer = null,
  chosenBy = [],
  ownedBy = null,
  controlledBy = null,
}: FlagSources): Flag[] {
  const flags: Flag[] = []
  // A hand card the whole table knows (the user, 2026-11-25): its owner sees
  // that the others see it too.
  if (obj.knownToAll === true && obj.zone === 'hand') {
    flags.push({
      key: 'known',
      className: 'chosen',
      compact: 'Known',
      long: 'known to all',
      name: 'Known to every player',
      text: 'Every player saw this card go into the hand (a bounce, a return from a graveyard, a revealed tutor) or saw it revealed there, so it is face up to them.',
    })
  }
  // Who controls it and who owns it, where the board doesn't say (the user,
  // 2026-11-24): a permanent is drawn on its controller's side, or under
  // its host when attached, and is assumed to be its controller's own.
  if (controlledBy !== null) {
    flags.push({
      key: 'controlled-by',
      className: 'enchanting',
      compact: `Ctrl ${controlledBy.name}`,
      long: `controlled by ${controlledBy.name}`,
      name: `Controlled by ${controlledBy.name}`,
      text: `${controlledBy.name} controls it, though it's attached to another player's permanent.`,
      seat: controlledBy.seat,
    })
  }
  if (ownedBy !== null) {
    flags.push({
      key: 'owned-by',
      className: 'enchanting',
      compact: `Own ${ownedBy.name}`,
      long: `owned by ${ownedBy.name}`,
      name: `Owned by ${ownedBy.name}`,
      text: `${ownedBy.name} owns it, but another player controls it: it goes to ${ownedBy.name}'s graveyard, hand or library if it leaves the battlefield.`,
      seat: ownedBy.seat,
    })
  }
  const held = obj.holding?.length ?? 0
  // Several choices come comma-separated, in the order chosen (Tablet of the
  // Guilds' "W, U", Illusionary Terrain's two land types): each colour
  // letter becomes its word. A card name's own comma splits a part that's
  // never a letter, so rejoining gives it back unchanged.
  const chosen =
    obj.chosen === undefined
      ? null
      : obj.chosen
          .split(', ')
          .map((part) => COLOR_WORD[part] ?? part)
          .join(', ')
  const level = obj.classLevel ?? null
  if (obj.summoningSick && obj.power !== null && obj.toughness !== null) {
    flags.push({
      key: 'sick',
      className: 'sick',
      compact: 'Z',
      long: 'sick',
      name: 'Summoning sick',
      text: "It came under its controller's control this turn: it can't attack or use {T} abilities until their next turn, unless it has haste.",
    })
  }
  if (enchanting !== null) {
    flags.push({
      key: 'enchanting',
      className: 'enchanting',
      compact: `→ ${enchanting.name}`,
      long: `on ${enchanting.name}`,
      name: `On ${enchanting.name}`,
      text: `Enchanting ${enchanting.name}: attached to the player, not to a permanent.`,
      seat: enchanting.seat,
    })
  }
  if (protectedBy !== null) {
    flags.push({
      key: 'protected',
      className: 'enchanting',
      icon: 'shield',
      compact: protectedBy.name,
      long: `protected by ${protectedBy.name}`,
      name: `Protected by ${protectedBy.name}`,
      text: `${protectedBy.name} defends it when it's attacked.`,
      seat: protectedBy.seat,
    })
  }
  if (chosenPlayer !== null) {
    flags.push({
      key: 'chosen-player',
      className: 'enchanting',
      compact: `◎ ${chosenPlayer.name}`,
      long: `chose ${chosenPlayer.name}`,
      name: `Chose ${chosenPlayer.name}`,
      text: `The chosen player: ${chosenPlayer.name}.`,
      seat: chosenPlayer.seat,
    })
  }
  if (obj.secretChoice !== undefined) {
    const yours = obj.secretChoice === 'yours'
    flags.push({
      key: 'secret',
      className: 'chosen',
      compact: yours ? 'secret' : '◎ ?',
      long: yours ? 'secret' : 'chose secretly',
      name: 'Secret choice',
      text: yours
        ? 'Your secret choice: only you can see it until you reveal it.'
        : 'A secret choice: hidden until its controller reveals it.',
    })
  }
  for (const g of goaders) {
    flags.push({
      key: `goad-${g.seat}`,
      className: 'goad',
      compact: 'Goad',
      long: 'goaded',
      name: `Goaded by ${g.name}`,
      text: `It attacks each combat if able, and a player other than ${g.name} if able.`,
      seat: g.seat,
    })
  }
  if (obj.suspected) {
    flags.push({ key: 'suspected', className: 'suspect', compact: 'Sus', long: 'suspected', name: 'Suspected', text: "It has menace and can't block." })
  }
  if (obj.sector !== undefined) {
    // Space sculptor (rule 702.158b): which sector it's in decides what can
    // block it under Space Beleren's +1, and what its −1 and −5 reach.
    const greek = { alpha: 'α', beta: 'β', gamma: 'γ' }[obj.sector]
    const word = obj.sector.charAt(0).toUpperCase() + obj.sector.slice(1)
    flags.push({
      key: 'sector',
      className: `sector-${obj.sector}`,
      compact: greek,
      long: `${obj.sector} sector`,
      name: `${word} sector`,
      text: 'Its sector designation (space sculptor). Two creatures are in the same sector when both have this one.',
    })
  }
  if (obj.solved === true) {
    flags.push({ key: 'solved', className: 'solved', compact: 'Slv', long: 'solved', name: 'Solved', text: 'Its Solved ability works now (rule 719.3b).' })
  }
  if (obj.harnessed === true) {
    flags.push({ key: 'harnessed', className: 'harnessed', compact: 'Hrn', long: 'harnessed', name: 'Harnessed', text: 'Its ∞ ability works now (rule 701.64).' })
  }
  if (obj.pairedWith !== undefined) {
    // Soulbond (rule 702.95): which two are paired matters when two soulbond
    // creatures are out. Hovering its tile lights the partner (`MiniTile`).
    flags.push({ key: 'paired', className: 'paired', compact: '∞', long: 'paired', name: 'Paired', text: 'Paired by soulbond: its partner lights up while you hover this.' })
  }
  if (obj.saddled) {
    flags.push({ key: 'saddled', className: 'saddled', compact: 'Sdl', long: 'saddled', name: 'Saddled', text: "Saddled until end of turn: its abilities that work while it's saddled apply." })
  }
  if (obj.ringBearer) {
    flags.push({
      key: 'ring',
      className: 'ring',
      compact: 'Ring',
      long: 'Ring-bearer',
      name: 'Ring-bearer',
      text: "It's legendary and can't be blocked by creatures with greater power; the Ring emblem says what else.",
    })
  }
  if (obj.preparedSpell !== undefined) {
    flags.push({
      key: 'prepared',
      className: 'prepared',
      compact: 'Prep',
      long: 'prepared',
      name: 'Prepared',
      text: 'Its controller may cast a copy of its spell: open its menu. Doing so unprepares it.',
    })
  }
  if (level !== null) {
    flags.push({
      key: 'level',
      className: 'level',
      compact: `Lv ${level}`,
      long: `level ${level}`,
      name: `Level ${level}`,
      text: `A Class at level ${level}: it has the abilities of level ${level} and below.`,
    })
  }
  // Each player's answer, in the order they chose (Archangel of Strife).
  for (const [i, answer] of chosenBy.entries()) {
    flags.push({
      key: `chosen-by-${i}`,
      className: 'chosen',
      compact: `${answer.name}: ${answer.option}`,
      long: `${answer.name} chose ${answer.option}`,
      name: `${answer.name} chose ${answer.option}`,
      text: `As it entered, ${answer.name} chose ${answer.option}.`,
      seat: answer.seat,
    })
  }
  if (chosen !== null) {
    flags.push({ key: 'chosen', className: 'chosen', compact: chosen, long: `chose ${chosen}`, name: `Chose ${chosen}`, text: `Chosen as it entered: ${chosen}.` })
  }
  if (obj.storedResults !== undefined && obj.storedResults.length > 0) {
    const dice = obj.storedResults.join(' ')
    flags.push({
      key: 'stored',
      className: 'chosen',
      icon: 'die',
      compact: dice,
      long: `stored ${dice}`,
      name: `Stored results: ${dice}`,
      text: `Die results stored on it, oldest first: ${dice}.`,
    })
  }
  if (held > 0) {
    flags.push({
      key: 'holding',
      className: 'holding',
      compact: `Ex ${held}`,
      long: `${held} exiled`,
      name: `${held} exiled`,
      text: `Holding ${held} card${held === 1 ? '' : 's'} in exile, shown beside it.`,
    })
  }
  return flags
}

/** The flags as the hover card's tips column gives them (`KeywordTips`'s
 * `notes`): beside the card with what each means, rather than as chips along
 * its bottom (the user, 2026-11-11). */
export function flagNotes(sources: FlagSources): { key: string; name: string; text: string }[] {
  return flagsOf(sources).map((f) => ({ key: `flag-${f.key}`, name: f.name, text: f.text }))
}

export function CardFlags({
  compact,
  children = null,
  ...sources
}: FlagSources & {
  readonly compact: boolean
  /** Something more in the same corner, after the flags: on a board tile, the
   * viewer's own marks (`MiniTile`). */
  readonly children?: ReactNode
}) {
  const flags = flagsOf(sources)
  if (flags.length === 0 && children === null) return null
  return (
    <span className="card-flags">
      {flags.map((f) => (
        <span
          key={f.key}
          className={`card-flag ${f.className}`}
          style={f.seat !== undefined ? ({ '--goader': `var(--${f.seat})` } as CSSProperties) : undefined}
          title={`${f.name}: ${f.text}`}
        >
          {f.icon !== undefined && compact ? (
            <>
              <MarkerIcon marker={f.icon} /> {f.compact}
            </>
          ) : compact ? (
            f.compact
          ) : (
            f.long
          )}
        </span>
      ))}
      {children}
    </span>
  )
}
