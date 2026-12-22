import { MAX_SPEED, POISON_LETHAL } from 'engine/client'
import type { ManaPool, PlayerId, PublicPlayerInfo } from 'engine/client'
import { playerLabel } from '../format.ts'
import type { SeatClass } from '../format.ts'
import type { SeatStatus } from 'protocol'
import { CommanderDamageChip } from './CommanderDamageChip.tsx'
import { CurseChip, type CurseOnPlayer } from './CurseChip.tsx'
import { dungeonProgress } from './dungeon.ts'
import type { LatestChoice } from './latestChoice.ts'
import { MarkerIcon } from './MarkerIcon.tsx'
import { Symbols } from './Symbols.tsx'
import { TargetedMark } from './TargetedMark.tsx'

export interface PlayerPanelProps {
  readonly info: PublicPlayerInfo
  readonly seatClass: SeatClass
  /** Any player's seat colour — for colouring commander damage by whose
   * commander dealt it. */
  readonly seatClassOf: (player: PlayerId) => SeatClass
  readonly isActive: boolean
  readonly hasPriority: boolean
  /** The game is waiting on this seat (another player's, never your own):
   * what it's doing, shown with animated dots — "scrying…", "thinking…"
   * (`game/waitingLabel.ts`). */
  readonly waiting?: string | null
  /** Whether this seat's connection is currently live. `null` when unknown
   * (e.g. no room-level seat data yet). */
  readonly online?: boolean | null
  /** A bot is playing this seat: it shows a robot rather than the online
   * dot, which for a bot (no connection) read as "disconnected". */
  readonly bot?: boolean
  /** For resolving this player's chosen display name, if any. */
  readonly seats?: readonly SeatStatus[]
  /** This player's own cards currently in the (shared) exile zone. */
  readonly exileSize?: number
  /** This seat can cast or activate something from this player's graveyard
   * or exile now: the zone's button is lit (`.pp-zone-link.playable`). */
  /** How many cards in this player's hand every player knows (a bounce, a
   * regrowth, a revealed tutor): shown on another player's hand button, whose
   * viewer has them face up. */
  readonly knownInHand?: number
  readonly graveyardPlayable?: boolean
  readonly exilePlayable?: boolean
  /** Went first this game: won the highroll, or the host picked them. */
  readonly wentFirst?: boolean
  /** This player is the monarch (rule 725). */
  readonly isMonarch?: boolean
  /** This player has the initiative (rule 726). */
  readonly hasInitiative?: boolean
  /** Opens this player's dungeon map (`info.dungeon`, `info.completedDungeons`). */
  readonly onOpenDungeon?: () => void
  /** How many emblems (rule 114) this player has. */
  readonly emblemCount?: number
  /** How many delayed triggered abilities (rule 603.7) this player controls
   * are waiting to trigger: listed in the emblems viewer after the emblems. */
  readonly delayedCount?: number
  /** How many lasting effects (a resolved spell's or ability's "this turn",
   * "until your next turn") are on this player: listed in the same viewer. */
  readonly lastingCount?: number
  /** Their latest choice (a mode, a type, a name, a vote), shown as "chose
   * …" on the name row through the turn after it (`latestChoice.ts`). */
  readonly latestChoice?: LatestChoice | null
  /** The Auras attached to this player — Curses (rule 303.4). */
  readonly curses?: readonly CurseOnPlayer[]
  /** Opens a read-only viewer of this player's graveyard/exile/hand, if provided. */
  readonly onOpenGraveyard?: () => void
  readonly onOpenExile?: () => void
  readonly onOpenHand?: () => void
  readonly onOpenEmblems?: () => void
  /** Opens this player's sideboard (rule 400.11a) — only ever your own, the
   * one only you may look at; for anyone else the count alone shows. */
  readonly onOpenSideboard?: () => void
  /** Shows this player's revealed companion (`info.companion`), anyone's: it
   * stays revealed outside the game (rule 103.2b). */
  readonly onOpenCompanion?: () => void
  /** The card's name, for the link's tooltip. */
  readonly companionName?: string
  /** What putting your companion into your hand costs (rule 116.2g), set only
   * while you can do it now: the "companion" link is lit, and the card's own
   * popup (`onOpenCompanion`) offers it. */
  readonly companionCost?: string
  /** Mana abilities you have rather than a permanent (Channel's "pay 1 life:
   * add {C}", rule 605.3a), each with its words and what activating it does,
   * when you could activate one now. */
  readonly heldManaAbilities?: readonly { readonly text: string; readonly onActivate: () => void }[]
  /** Delayed abilities you may pay to stop from triggering ("… unless they
   * pay {2} before that step", rule 116.2c), when you could pay now. */
  readonly delayedPayments?: readonly {
    readonly cardName: string
    readonly cost: string
    readonly text: string
    readonly onPay: () => void
  }[]
  /** Costs an effect lets you pay any time you could cast an instant this
   * turn (Guardian Angel's {1}, rule 116.2c), when you could pay now. */
  readonly anyTimePayments?: readonly {
    readonly cardName: string
    readonly cost: string
    readonly text: string
    readonly onPay: () => void
  }[]
  readonly targetable?: boolean
  /** Picked in a decision still being built (a proliferate's players). */
  readonly selected?: boolean
  /** What on the stack targets this player (`Table`'s `aim`), or null: a
   * red frame round the panel and a "Targeted" chip beside the name. */
  readonly aimedBy?: string | null
  readonly onTargetClick?: () => void
  /** The mana in this pool what's hovered would spend (`pay-preview`'s
   * `fromPool`): those pips marked, or a "−n" beside a count. */
  readonly poolUse?: Readonly<Partial<Record<keyof ManaPool, number>>> | null
}

/** Past this many of one colour the pool stops repeating pips and writes the
 * count instead, so a ritual's worth of mana doesn't run off the panel. */
const MAX_REPEATED_PIPS = 5

/**
 * The floating mana pool as a `Symbols` string — one pip per mana, so it reads
 * like a mana cost ("{G}{G}{R}"), falling back to a count plus a single pip
 * once there's too much of one colour to spell out.
 */
const manaString = (pool: ManaPool): string => {
  const order: (keyof ManaPool)[] = ['W', 'U', 'B', 'R', 'G', 'C']
  return order
    .filter((k) => (pool[k] ?? 0) > 0)
    .map((k) => {
      const n = pool[k]
      return n > MAX_REPEATED_PIPS ? `${n}{${k}}` : `{${k}}`.repeat(n)
    })
    .join('')
}

/**
 * The pool as `manaString` draws it, with the mana a payment would spend
 * marked: as many of a colour's pips lit, or, where the colour is written as
 * a count, a "−n" beside it.
 */
function PoolWithUse({
  pool,
  use,
}: {
  readonly pool: ManaPool
  readonly use: Readonly<Partial<Record<keyof ManaPool, number>>>
}) {
  const order: (keyof ManaPool)[] = ['W', 'U', 'B', 'R', 'G', 'C']
  return (
    <>
      {order
        .filter((k) => (pool[k] ?? 0) > 0)
        .map((k) => {
          const n = pool[k]
          const used = Math.min(n, use[k] ?? 0)
          if (n > MAX_REPEATED_PIPS) {
            return (
              <span key={k} className={used > 0 ? 'pp-mana-counted using' : 'pp-mana-counted'}>
                <Symbols text={`${n}{${k}}`} />
                {used > 0 ? (
                  <span className="pp-mana-use" title={`This would spend ${used} of them`}>
                    −{used}
                  </span>
                ) : null}
              </span>
            )
          }
          return (
            <span key={k}>
              {used > 0 ? (
                <span className="pp-mana-using" title="This would spend these">
                  <Symbols text={`{${k}}`.repeat(used)} />
                </span>
              ) : null}
              {n > used ? <Symbols text={`{${k}}`.repeat(n - used)} /> : null}
            </span>
          )
        })}
    </>
  )
}

export function PlayerPanel({
  info,
  seatClass,
  seatClassOf,
  isActive,
  hasPriority,
  waiting = null,
  online = null,
  bot = false,
  seats,
  exileSize = 0,
  knownInHand = 0,
  graveyardPlayable = false,
  exilePlayable = false,
  wentFirst = false,
  isMonarch = false,
  hasInitiative = false,
  onOpenDungeon,
  emblemCount = 0,
  delayedCount = 0,
  lastingCount = 0,
  latestChoice = null,
  curses = [],
  onOpenGraveyard,
  onOpenExile,
  onOpenHand,
  onOpenEmblems,
  onOpenSideboard,
  onOpenCompanion,
  companionName,
  companionCost,
  heldManaAbilities = [],
  delayedPayments = [],
  anyTimePayments = [],
  targetable = false,
  selected = false,
  aimedBy = null,
  onTargetClick,
  poolUse = null,
}: PlayerPanelProps) {
  const mana = manaString(info.manaPool)
  const poison = info.counters.poison ?? 0
  const experience = info.counters.experience ?? 0
  const rad = info.counters.rad ?? 0
  const contract = info.counters.contract ?? 0
  const tickets = info.counters.ticket ?? 0
  const points = info.counters.point ?? 0
  const merch = info.counters['❖'] ?? 0
  const orders = info.counters['@'] ?? 0
  const classes = [
    'player-panel',
    seatClass,
    isActive ? 'active' : '',
    hasPriority ? 'priority' : '',
    targetable ? 'targetable' : '',
    selected ? 'selected' : '',
    aimedBy !== null ? 'aimed' : '',
    info.hasLost ? 'lost' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={classes}
      onClick={targetable ? onTargetClick : undefined}
      role={targetable ? 'button' : undefined}
      // Read by AnimationLayer to find this player's panel as an attack
      // lunge's target — not used for anything React-owned.
      data-player-id={info.id}
    >
      <div className="pp-head">
        {bot ? (
          <span className="pp-bot" title="played by a bot">
            <MarkerIcon marker="bot" label="bot" />
          </span>
        ) : online === null ? null : (
          <span
            className={`pp-online-dot ${online ? 'online' : 'offline'}`}
            title={online ? 'connected' : 'disconnected'}
          />
        )}
        <span className="pp-name">{playerLabel(info.id, seats)}</span>
        {aimedBy !== null ? (
          <span className="pp-aimed" title={`Targeted by ${aimedBy}`}>
            <TargetedMark by={aimedBy} inline />
            Targeted
          </span>
        ) : null}
        {/* Every counter the player has, beside the name — poison, energy,
            experience — rather than on a row of its own: they're read with
            the player, and a quadrant has no height to spare. */}
        {poison > 0 ||
        info.energy > 0 ||
        experience > 0 ||
        rad > 0 ||
        contract > 0 ||
        tickets > 0 ||
        points > 0 ||
        merch > 0 ||
        orders > 0 ? (
          <span className="pp-counters">
            {poison > 0 ? (
              <span className="pp-poison" title="Poison counters">
                <MarkerIcon marker="poison" /> {poison}/{POISON_LETHAL}
              </span>
            ) : null}
            {info.energy > 0 ? (
              <span className="pp-energy" title="Energy counters ({E} — rule 122)">
                <MarkerIcon marker="energy" /> {info.energy}
              </span>
            ) : null}
            {experience > 0 ? (
              <span className="pp-experience" title="Experience counters (rule 122.1)">
                ✦ {experience} exp
              </span>
            ) : null}
            {rad > 0 ? (
              <span
                className="pp-rad"
                title="Rad counters"
              >
                <MarkerIcon marker="rad" /> {rad}
              </span>
            ) : null}
            {contract > 0 ? (
              <span
                className="pp-contract"
                title="Contract counter (Miss Highwater): while they have one, when they lose the game, Miss Highwater's controller creates a token copy of each artifact and creature they controlled"
              >
                <MarkerIcon marker="contract" /> contract
              </span>
            ) : null}
            {tickets > 0 ? (
              <span className="pp-tickets" title="Ticket counters ({TK} — rule 107.17): spent on stickers' ticket costs (rule 123.3c)">
                <MarkerIcon marker="ticket" /> {tickets}
              </span>
            ) : null}
            {/* Kinds only a playtest plane gives. */}
            {points > 0 ? (
              <span className="pp-plane-counters" title="Point counters (Raiders' Allegiance)">
                {points} {points === 1 ? 'point' : 'points'}
              </span>
            ) : null}
            {merch > 0 ? (
              <span className="pp-plane-counters" title="❖ counters: spent on The Merch Booth's abilities">
                ❖ {merch}
              </span>
            ) : null}
            {orders > 0 ? (
              <span className="pp-plane-counters" title="@ counters: spent at Your Turn at the Merch Booth">
                @ {orders}
              </span>
            ) : null}
          </span>
        ) : null}
        {/* Speed (rule 702.179) once they have one, beside the counters:
            1 to 4, and "max" at 4 — what every "Max speed —" line asks. */}
        {info.speed !== null ? (
          <span
            className={`pp-speed${info.speed >= MAX_SPEED ? ' max' : ''}`}
            title={
              info.speed >= MAX_SPEED
                ? 'Max speed (rule 702.179e): "Max speed —" abilities are on'
                : `Speed ${info.speed} of ${MAX_SPEED} (rule 702.179): rises once on each of their turns when an opponent loses life`
            }
          >
            <MarkerIcon marker="speed" /> {info.speed >= MAX_SPEED ? 'max' : `${info.speed}/${MAX_SPEED}`}
          </span>
        ) : null}
        {wentFirst ? (
          <span className="pp-went-first" title="Went first this game">
            <MarkerIcon marker="die" label="went first" />
          </span>
        ) : null}
        {isMonarch ? (
          <span className="pp-monarch" title="The monarch (rule 725)">
            <MarkerIcon marker="monarch" label="monarch" />
          </span>
        ) : null}
        {hasInitiative ? (
          <span
            className="pp-initiative"
            title="The initiative (rule 726): ventures into Undercity at their upkeep; combat damage to them takes it"
          >
            <MarkerIcon marker="initiative" label="initiative" />
          </span>
        ) : null}
        {/* Where they are in a dungeon (rule 309 — public), and how many
            they've completed; opens the map. */}
        {info.dungeon !== null || info.completedDungeons.length > 0 ? (
          <button
            type="button"
            className="pp-dungeon"
            title={
              info.dungeon !== null
                ? `In ${info.dungeon.name}, room ${info.dungeon.map.rooms[info.dungeon.room]?.name ?? ''}` +
                  (info.completedDungeons.length > 0 ? ` — completed ${info.completedDungeons.length}` : '')
                : `Completed ${info.completedDungeons.length} dungeon${info.completedDungeons.length === 1 ? '' : 's'}`
            }
            disabled={!onOpenDungeon}
            onClick={(e) => {
              e.stopPropagation()
              onOpenDungeon?.()
            }}
          >
            {info.dungeon !== null
              ? (() => {
                  const p = dungeonProgress(info.dungeon.map, info.dungeon.room)
                  return `${info.dungeon.name} ${p.at}/${p.of}`
                })()
              : null}
            {info.completedDungeons.length > 0 ? (
              <span className="pp-dungeon-done">✓{info.completedDungeons.length}</span>
            ) : null}
          </button>
        ) : null}
        {info.enduringStory ? (
          <span className="pp-story" title="An enduring story (storied, rule 702.195), for the rest of the game">
            <MarkerIcon marker="story" label="enduring story" />
          </span>
        ) : null}
        {info.citysBlessing ? (
          <span className="pp-story" title="The city's blessing (ascend, rule 702.131), for the rest of the game">
            <MarkerIcon marker="blessing" label="city's blessing" />
          </span>
        ) : null}
        {/* Their sticker sheets, revealed all game (rule 123.2c): every
            sticker on each, and which are on something of theirs now. */}
        {(info.stickerSheets ?? []).length > 0 ? (
          <span
            className="pp-story"
            data-testid="pp-sticker-sheets"
            title={`Sticker sheets (rule 123.2c):\n${(info.stickerSheets ?? [])
              .map(
                (s) =>
                  `${s.name}:\n${s.stickers
                    .map((n) => `  ${n.kind === 'pt' ? `${n.text} P/T` : n.text}${n.cost > 0 ? ` [${n.cost} ${n.cost === 1 ? 'ticket' : 'tickets'}]` : ''}${n.used ? ' (on)' : ''}`)
                    .join('\n')}`,
              )
              .join('\n')}`}
          >
            <MarkerIcon marker="sticker" label="sticker sheets" />
          </span>
        ) : null}
        {info.commanderDamageTaken.length > 0 ? (
          <span className="pp-cmdr-dmg">
            {info.commanderDamageTaken.map((d) => (
              <CommanderDamageChip
                key={d.commander}
                damage={d}
                ownerClass={seatClassOf(d.owner)}
                ownerLabel={playerLabel(d.owner, seats)}
              />
            ))}
          </span>
        ) : null}
        {curses.length > 0 ? (
          <span className="pp-curses">
            {curses.map((c) => (
              <CurseChip key={c.id} curse={c} />
            ))}
          </span>
        ) : null}
        {/* Their latest choice, after the badges for the same reason as the
            waiting line: it changes, and nothing after it should slide. A
            long one gives way (an ellipsis; the whole line on hover). */}
        {latestChoice !== null ? (
          <span key={latestChoice.seq} className="pp-chose" title={latestChoice.line}>
            {latestChoice.text}
          </span>
        ) : null}
        {/* Last, beside the life total: after the name, it came and went with
            every bot's move and slid every badge after it. */}
        {waiting !== null ? (
          <span className="pp-waiting" role="status">
            {waiting}
            <span className="pp-waiting-dots" aria-hidden="true">
              <span>.</span>
              <span>.</span>
              <span>.</span>
            </span>
          </span>
        ) : null}
        <span className="pp-life">{info.life}</span>
      </div>
      <div className="pp-zones">
        <button
          type="button"
          className="pp-zone-link"
          // Read by AnimationLayer: flashes when this player discards, since
          // no one else's hand is drawn.
          data-hand-of={info.id}
          disabled={!onOpenHand}
          onClick={(e) => {
            e.stopPropagation()
            onOpenHand?.()
          }}
        >
          hand {info.handSize}
          {knownInHand > 0 ? <span className="pp-hand-known"> · {knownInHand} known</span> : null}
        </button>
        {/* The three counts a mill or an exile from the top moves: read by
            AnimationLayer, which runs them in step with the cards leaving. */}
        <span data-library-count-of={info.id}>library {info.librarySize}</span>
        <button
          type="button"
          className={`pp-zone-link${graveyardPlayable ? ' playable' : ''}`}
          title={graveyardPlayable ? 'You can cast or activate something from here' : undefined}
          data-graveyard-count-of={info.id}
          disabled={!onOpenGraveyard}
          onClick={(e) => {
            e.stopPropagation()
            onOpenGraveyard?.()
          }}
        >
          graveyard {info.graveyardSize}
        </button>
        <button
          type="button"
          className={`pp-zone-link${exilePlayable ? ' playable' : ''}`}
          title={exilePlayable ? 'You can cast or activate something from here' : undefined}
          data-exile-count-of={info.id}
          disabled={!onOpenExile}
          onClick={(e) => {
            e.stopPropagation()
            onOpenExile?.()
          }}
        >
          exile {exileSize}
        </button>
        {/* Only once there's one: most games never make an emblem, and the
            row has no room for a zone that's always empty. The delayed
            abilities they control waiting to trigger open in the same
            viewer, after the emblems: what comes back at end of turn, what
            rebounds at their upkeep. */}
        {emblemCount > 0 || delayedCount > 0 || lastingCount > 0 ? (
          <button
            type="button"
            className={`pp-zone-link${delayedCount > 0 || lastingCount > 0 ? ' has-delayed' : ''}`}
            title={[
              emblemCount > 0 ? 'Emblems (rule 114)' : null,
              delayedCount > 0 ? 'Delayed abilities waiting to trigger (rule 603.7): what returns or is cast later' : null,
              lastingCount > 0 ? 'Effects in force for a while: this turn, until their next turn' : null,
            ]
              .filter(Boolean)
              .join('; ')}
            disabled={!onOpenEmblems}
            onClick={(e) => {
              e.stopPropagation()
              onOpenEmblems?.()
            }}
          >
            {[
              emblemCount > 0 ? `emblems ${emblemCount}` : null,
              delayedCount > 0 ? `delayed ${delayedCount}` : null,
              lastingCount > 0 ? `effects ${lastingCount}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </button>
        ) : null}
        {/* Cards outside the game (rule 400.11a), for a wish to bring in:
            only a deck that brought a sideboard, never in Commander (903.5e). */}
        {info.sideboardSize > 0 ? (
          <button
            type="button"
            className="pp-zone-link"
            title="Sideboard: cards outside the game"
            data-sideboard-count-of={info.id}
            disabled={!onOpenSideboard}
            onClick={(e) => {
              e.stopPropagation()
              onOpenSideboard?.()
            }}
          >
            sideboard {info.sideboardSize}
          </button>
        ) : null}
        {/* A revealed companion (rule 103.2b): anyone may look. While its
            owner may pay to put it into their hand (the special action, rule
            116.2g), the link is lit as a zone you can play from is, and the
            card's popup offers it. */}
        {info.companion !== null ? (
          <button
            type="button"
            className={`pp-zone-link${companionCost !== undefined ? ' playable' : ''}`}
            title={
              companionCost !== undefined
                ? `Companion: ${companionName ?? 'your companion'} — open it to put it into your hand for ${companionCost}`
                : `Companion: ${companionName ?? 'a card outside the game'}`
            }
            data-companion-of={info.id}
            onClick={(e) => {
              e.stopPropagation()
              onOpenCompanion?.()
            }}
          >
            companion
          </button>
        ) : null}
        {heldManaAbilities.map((held, i) => (
          <button
            key={held.text + i}
            type="button"
            className="pp-zone-link"
            title={`A mana ability you have this turn: ${held.text}`}
            data-held-mana={info.id}
            onClick={(e) => {
              e.stopPropagation()
              held.onActivate()
            }}
          >
            <Symbols text={held.text} />
          </button>
        ))}
        {delayedPayments.map((pay, i) => (
          <button
            key={pay.cardName + pay.text + i}
            type="button"
            className="pp-zone-link"
            title={`Pay ${pay.cost} so ${pay.cardName}'s delayed ability won't trigger: ${pay.text}`}
            data-delayed-pay={info.id}
            onClick={(e) => {
              e.stopPropagation()
              pay.onPay()
            }}
          >
            {pay.cardName}: pay <Symbols text={pay.cost} />
          </button>
        ))}
        {anyTimePayments.map((pay, i) => (
          <button
            key={pay.cardName + pay.text + i}
            type="button"
            className="pp-zone-link"
            // What a card lets them do for nothing (Talon Gates) has no cost
            // to name.
            title={pay.cost === '{0}' ? `${pay.cardName}: ${pay.text}` : `Pay ${pay.cost} (${pay.cardName}): ${pay.text}`}
            data-any-time-pay={info.id}
            onClick={(e) => {
              e.stopPropagation()
              pay.onPay()
            }}
          >
            {pay.cost === '{0}' ? (
              `Use ${pay.cardName}`
            ) : (
              <>
                {pay.cardName}: pay <Symbols text={pay.cost} />
              </>
            )}
          </button>
        ))}
        <span>
          lands {info.landsPlayedThisTurn}/{info.maxLandsThisTurn ?? "∞"}
        </span>
        {/* At the row's end rather than a row of its own, which came and
            went with every mana added and spent and moved the board under
            it (the user's ask, 2026-10-10). */}
        {mana ? (
          <span className="pp-mana" title="Mana pool">
            {poolUse === null ? <Symbols text={mana} /> : <PoolWithUse pool={info.manaPool} use={poolUse} />}
          </span>
        ) : null}
      </div>
      {info.hasLost ? <div className="pp-lost">{info.lossReason}</div> : null}
    </div>
  )
}
