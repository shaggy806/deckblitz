/**
 * Human-readable one-liners for `GameEvent`s, used by the event log and by the
 * scripts that print one (`game:replay --log`, the fuzzer's `--log`), which
 * import this file as it is: types Node strips, and nothing of the page.
 */

import { MAX_SPEED, publicNameAt } from 'engine/client'
import type { CombatWord, GameEvent, ObjectId, PlayerId, Step, TargetRef, VoteChoice } from 'engine/client'
import type { SeatStatus } from 'protocol'

/** A log line's name for an object. `heldBy` is the player in whose hidden
 * zone the event had it (a draw): a seat that isn't theirs names it only by
 * what was public then. */
export type NameOf = (id: ObjectId, heldBy?: PlayerId) => string

/** A colour chosen from a menu ("choose a color" — Persecute, Heraldic
 * Banner), which the engine records as its letter. */
const CHOSEN_COLOR_NAMES: Readonly<Record<string, string>> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
}

/**
 * Bookkeeping the engine has to record but nobody reads back: priority going
 * round the table, every step boundary, mana entering and leaving a pool,
 * lands tapping to pay for it, damage being wiped at end of turn. A full log
 * is most of this by volume — a single turn against three bots runs to
 * dozens of lines before anything happens — so the history opens without
 * them and offers them behind a toggle for when something needs debugging.
 *
 * The test is deliberately "is this an implementation detail", not "is this
 * unimportant": anything a player could point at and ask "when did that
 * happen?" stays in the default view.
 */
/** A combat restriction as the log says it — "X can't block this turn". */
const RESTRICTION_TEXT: Record<CombatWord, string> = {
  'cant-attack': "can't attack",
  'cant-block': "can't block",
  'cant-be-attacked': "can't be attacked",
  'must-attack': 'must attack',
  'must-block': 'must block',
  'must-be-blocked': 'must be blocked by every creature able',
  'must-be-blocked-if-able': 'must be blocked if able',
  'attack-only-nearest': 'may attack only the nearest opponent in the chosen direction',
  'doesnt-untap': "doesn't untap during its controller's untap step",
  'cant-be-blocked': "can't be blocked",
  'cant-turn-face-up': "can't be turned face up",
  'cant-crew': "can't crew Vehicles",
  'can-only-attack-alone': 'can attack only alone',
  'cant-attack-alone': "can't attack alone",
  'cant-attack-unless-two-others': "can't attack unless two other creatures attack",
  'cant-block-alone': "can't block alone",
  'cant-block-unless-two-others': "can't block unless two other creatures block",
  'cant-attack-unless-greater-power-joins': "can't attack unless a creature with greater power also attacks",
  'cant-block-unless-greater-power-joins': "can't block unless a creature with greater power also blocks",
}

/** A colour as the log says it — "becomes black". */
/** Where in a library a permanent was put, for the log: " (second from the
 * top)". Nothing when the move didn't say. Exported for its test. */
export function libraryPlace(at: 'top' | 'bottom' | 'shuffle' | { readonly fromTop: number } | undefined): string {
  if (at === undefined) return ''
  if (at === 'top') return ' (on top)'
  if (at === 'bottom') return ' (on the bottom)'
  if (at === 'shuffle') return ' (shuffled in)'
  const n = at.fromTop
  if (n <= 1) return ' (on top)'
  const word = n === 2 ? 'second' : n === 3 ? 'third' : `${n}th`
  return ` (${word} from the top)`
}

const COLOR_WORD = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' } as const

const NOISY_EVENTS: ReadonlySet<GameEvent['type']> = new Set([
  'priority-received',
  'priority-passed',
  'step-began',
  'mana-added',
  // Bookkeeping for "whenever … is tapped for mana" — the mana's own line says it.
  'permanent-tapped-for-mana',
  // Bookkeeping for expend's "whenever you expend N" — the spend's own lines say it.
  'mana-expended',
  // Bookkeeping for "the amassed Army" — the token and its counters have lines of their own.
  'amassed',
  // Bookkeeping for "whenever you … at random" (Chira, All In) — the discard,
  // flip, roll or pick has its own line.
  'acted-at-random',
  // Bookkeeping for "whenever … mentors a creature" — the counter has its own line.
  'mentored',
  // Bookkeeping for "whenever your untap step untaps …" — the permanents' own untaps say it.
  'untap-step-untapped',
  // The card is on the stack, its sacrifices still to choose — `spell-cast` says it.
  'spell-announced',
  'permanent-tapped',
  'permanent-untapped',
  'damage-cleared',
  'library-shuffled',
  'pt-modifier-expired',
  'trigger-removed',
  'ability-resolved',
  // The chapter ability's own resolution — for "whenever the final chapter
  // ability of a Saga you control resolves".
  'chapter-resolved',
  // The chapter ability's triggering — its own line comes as it resolves.
  'chapter-triggered',
  'flashback-grant-expired',
  'time-counter-removed',
  // One per targeted object on every targeted spell — bookkeeping for
  // "becomes the target of" triggers, and the spell's own line already
  // names its targets.
  'object-targeted',
  'player-targeted',
  // Once per spell or ability whose targets were chosen or changed — for
  // Psychic Battle's "whenever a player chooses one or more targets".
  'targets-chosen',
  // The whole-declaration summary, for "whenever you attack with N or more
  // creatures" — every attacker already has its own `attacker-declared` line.
  'attackers-declared',
  'attacked-alone',
  'player-attacked',
  'player-attacked-unblocked',
  'planeswalker-attacked',
  // Each says again what another line has said: the mana added, the life
  // lost, the commander's move as its owner chose it, the fight.
  'mana-ability-resolved',
  'life-paid',
  'commander-put-into-command-zone',
  'creature-fought',
  // Every blocker already has its own `blocker-declared` line.
  'attacker-blocked',
  'attackers-blocked',
  // The dying, milling or discarding that put them there has its own line.
  'cards-put-into-graveyard',
  'cards-put-into-exile',
  'cards-put-into-library',
  // Bookkeeping: identical tokens drawn as one stack again.
  'tokens-folded',
  // Bookkeeping for "whenever you pay life" — the life change has its own line.
  'life-paid',
  // Bookkeeping for "whenever a mana ability of this creature resolves" — the mana's own line says it.
  'mana-ability-resolved',
  // Bookkeeping for "whenever you investigate" — the Clue has its own line.
  'investigated',
])

/** Whether `event` only shows up in the history's detailed mode. */
export function isDetailOnlyEvent(event: GameEvent): boolean {
  // A tapping its player chose under "each player may tap" (Raiding Party)
  // is that player's decision, which the log says like any other.
  if (event.type === 'permanent-tapped' && event.chosen) return false
  return NOISY_EVENTS.has(event.type)
}

/** Where a card was played or cast from — said only when it isn't the hand,
 * which is where nearly everything comes from. */
function fromZone(zone: string): string {
  if (zone === 'hand') return ''
  return ` from ${zone === 'command' ? 'the command zone' : zone}`
}

/** What else is said of how a spell was cast, after where from: the keyword it
 * was cast for ("(escape)"). Nothing for a permission another card gave, or a
 * cast that something asked for as it resolved — its zone is said already, and
 * the engine's words for those are its own (`CastVia`: "impulse", "effect") —
 * nor for a card cast after its Adventure, or face down, as its name says. */
const CAST_VIA: Readonly<Partial<Record<NonNullable<Extract<GameEvent, { type: 'spell-cast' }>['via']>, string>>> = {
  'other-hand': " from another player's hand",
  'graveyard-permission': '',
  impulse: '',
  'library-top': '',
  effect: '',
  adventure: '',
  'face-down': '',
  'foretell-given': ' (foretell)',
  'more-than-meets-the-eye': ' (More Than Meets the Eye)',
}

export function describeTarget(ref: TargetRef, nameOf: NameOf): string {
  return ref.kind === 'player' ? ref.player : nameOf(ref.object)
}

/**
 * One event as a sentence. Players go by their display names from `seats`
 * (`playerLabel`), never their seat ids; without `seats`, by the
 * capitalised seat id.
 */
export function describeEvent(event: GameEvent, nameOf: NameOf, seats: readonly SeatStatus[] = []): string {
  return forYou(eventText(event, nameOf, seats))
}

/** A player's name with an 's, or "Your" for a seat named "You". */
export const possessive = (name: string): string => (name === 'You' ? 'Your' : `${name}'s`)

/** A line about a seat named "You", as a lesson names its player: "You plays
 * Swamp" reads "You play Swamp". */
export function forYou(text: string): string {
  return text.replace(/^You ([a-z]+)/, (_, verb: string) => {
    if (verb === 'has') return 'You have'
    if (/(ss|sh|ch|x|o)es$/.test(verb)) return `You ${verb.slice(0, -2)}`
    return `You ${verb.endsWith('s') && !verb.endsWith('ss') ? verb.slice(0, -1) : verb}`
  })
}

function eventText(event: GameEvent, nameOf: NameOf, seats: readonly SeatStatus[]): string {
  // One argument only: `objects.map(name)` must not hand the index on as `heldBy`.
  const name = (id: ObjectId): string => nameOf(id)
  const who = (id: PlayerId): string => playerLabel(id, seats)
  const tgt = (ref: TargetRef): string => (ref.kind === 'player' ? who(ref.player) : name(ref.object))
  // An attack's defender is a player or a planeswalker/battle.
  const defender = (id: PlayerId | ObjectId): string =>
    seats.some((s) => s.player === id) ? who(id as PlayerId) : name(id as ObjectId)
  const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`)
  const voteText = (choice: VoteChoice): string =>
    'option' in choice
      ? choice.about !== undefined
        ? `${who(choice.about)} as ${choice.text}`
        : choice.text
      : 'player' in choice
        ? who(choice.player)
        : 'number' in choice
          ? String(choice.number)
          : 'name' in choice
            ? choice.name
            : name(choice.object)

  switch (event.type) {
    case 'game-started':
      return `${event.players.map(who).join(' vs ')} · ${who(event.startingPlayer)} first · seed ${event.seed}`
    case 'game-restarted':
      return `${who(event.by)} restarts the game with ${event.source}: a new game begins, ${who(event.by)} first`
    case 'turn-began':
      return `${event.round !== undefined ? `Round ${event.round}, turn ${event.turn}` : `Turn ${event.turn}`} — ${who(event.activePlayer)}${event.extra ? ' (extra turn)' : ''}`
    case 'extra-turn-queued':
      return `${who(event.player)} takes an extra turn after this one`
    case 'turn-order-reversed':
      return `The turn order is reversed: ${event.turnOrder.map((p) => who(p)).join(', ')}`
    case 'turn-skipped':
      return `${who(event.player)} skips a turn`
    case 'delayed-trigger-paid-off':
      return `${who(event.player)} pays ${event.cost} so ${name(event.source)}'s delayed ability won't trigger (${event.text})`
    case 'paid-any-time':
      return `${who(event.player)} pays ${event.cost} for ${name(event.source)}: ${event.text}`
    case 'static-effect-ignored':
      return `${who(event.player)} pays ${event.cost} to ignore ${name(event.object)}'s effect until end of turn`
    case 'player-control-began':
      return event.during === 'search'
        ? `${who(event.controller)} controls ${who(event.controlled)} while they search their library`
        : `${who(event.controller)} controls ${who(event.controlled)} this ${event.during === 'next-combat' ? 'combat' : 'turn'}`
    case 'untap-step-skipped':
      return `${who(event.player)} skips their untap step`
    case 'step-skipped':
      return `${who(event.player)} skips their ${event.step === 'combat' || event.step === 'main' ? `${event.step} phase` : `${event.step} step`}`
    case 'removed-from-combat':
      return `${name(event.object)} is removed from combat`
    case 'additional-combat-queued':
      return `${who(event.player)} gets an additional combat phase`
    case 'additional-combat-phase':
      return `additional combat phase`
    case 'phase-ended-by-effect':
      return event.what === 'turn' ? `the turn ends` : `the combat phase ends`
    case 'spell-copied':
      return `${who(event.controller)} copies ${name(event.original)}`
    case 'ability-copied':
      return event.source === null
        ? `${who(event.controller)} copies an ability`
        : `${who(event.controller)} copies an ability of ${name(event.source)}`
    case 'lore-counter-added':
      return `${name(event.object)} — lore counter ${event.lore}`
    case 'saga-completed':
      return `${name(event.object)} has finished its final chapter`
    case 'chapter-resolved':
      return `${name(event.saga)}'s ${event.final ? 'final ' : ''}chapter ability resolves`
    case 'permanent-transformed':
      return `${name(event.object)} transforms (now ${event.front ? 'front' : 'back'} face)`
    case 'permanent-flipped':
      return `${name(event.object)} flips`
    case 'became-monstrous':
      return `${name(event.object)} becomes monstrous`
    case 'became-harnessed':
      return `${name(event.object)} becomes harnessed`
    case 'became-renowned':
      return `${name(event.object)} becomes renowned`
    case 'became-saddled':
      return `${name(event.object)} becomes saddled`
    case 'permanent-exerted':
      return `${who(event.player)} exerts ${name(event.object)}`
    case 'creature-tapped-for':
      return event.as === 'enlist'
        ? `${name(event.for)} enlists ${name(event.creature)}`
        : event.as === 'crew'
          ? `${name(event.creature)} crews ${name(event.for)}`
          : event.as === 'teamwork'
            ? `${name(event.creature)} is tapped for ${name(event.for)}'s teamwork`
            : `${name(event.creature)} saddles ${name(event.for)}`
    case 'permanents-phased-out':
      return `${event.objects.map(name).join(', ')} phase${event.objects.length === 1 ? 's' : ''} out`
    case 'permanents-phased-in':
      return `${event.objects.map(name).join(', ')} phase${event.objects.length === 1 ? 's' : ''} in`
    case 'gift-promised':
      return `${who(event.player)} promises ${name(event.spell)}'s gift to ${who(event.to)}`
    case 'gift-given':
      return `${who(event.player)} gives ${name(event.source)}'s gift to ${who(event.to)}`
    case 'mentored':
      return `${name(event.object)} mentors ${name(event.target)}`
    case 'day-night-changed':
      return `it becomes ${event.value}`
    case 'counter-failed':
      return `${name(event.object)} can't be countered`
    case 'monarch-changed':
      return event.via === 'monarch-left'
        ? `${who(event.player)} becomes the monarch (the monarch left the game)`
        : `${who(event.player)} becomes the monarch (${event.via})`
    case 'initiative-taken':
      return event.via === 'holder-left'
        ? `${who(event.player)} takes the initiative (its holder left the game)`
        : event.via === 'combat-damage'
          ? `${who(event.player)} takes the initiative (combat damage)`
          : `${who(event.player)} takes the initiative`
    case 'ventured':
      return event.entered
        ? `${who(event.player)} enters ${event.dungeon}: ${event.roomName}`
        : `${who(event.player)} ventures into ${event.roomName} (${event.dungeon})`
    case 'dungeon-completed':
      return `${who(event.player)} completes ${event.dungeon}`
    // Planechase (rules 311.7, 701.31).
    case 'chaos-ensued':
      // For those planes alone ("chaos ensues on each of them", Pools of
      // Becoming), which may be only revealed.
      return event.for === undefined ? 'Chaos ensues' : `Chaos ensues for ${event.for.map((id) => name(id)).join(', ')}`
    case 'planeswalked':
      return event.to.length === 0
        ? `${who(event.player)} planeswalks`
        : `${who(event.player)} planeswalks to ${event.to.map((id) => name(id)).join(' and ')}`
    case 'energy-changed':
      return `${who(event.player)} ${event.delta >= 0 ? '+' : ''}${event.delta} energy (now ${event.energy})`
    case 'player-counters-changed':
      return `${who(event.player)} ${event.delta >= 0 ? 'gets' : 'loses'} ${Math.abs(
        event.delta,
      )} ${event.counter} counter${Math.abs(event.delta) === 1 ? '' : 's'} (now ${event.total})`
    case 'emblem-created':
      return `${who(event.player)} gets an emblem — "${event.text}"`
    case 'ring-tempted':
      return event.chosen === null
        ? `The Ring tempts ${who(event.player)} (${event.count} time${event.count === 1 ? '' : 's'})`
        : `The Ring tempts ${who(event.player)} (${event.count} time${event.count === 1 ? '' : 's'}) — ${name(event.chosen)} is the Ring-bearer`
    case 'card-on-adventure':
      return `${name(event.object)} goes on an adventure (exiled)`
    case 'enduring-story':
      return `${who(event.player)} has an enduring story`
    case 'citys-blessing':
      return `${who(event.player)} gets the city's blessing`
    case 'speed-changed':
      return event.from === undefined
        ? `${who(event.player)} starts their engines — speed ${event.speed}`
        : event.speed >= MAX_SPEED
          ? `${who(event.player)} reaches max speed`
          : `${who(event.player)}'s speed rises to ${event.speed}`
    case 'became-prepared':
      return `${name(event.object)} becomes prepared — ${name(event.copy)} can be cast`
    case 'became-unprepared':
      return `${name(event.object)} is no longer prepared`
    case 'cascade-revealed':
      return event.cast
        ? `${who(event.player)} cascades into ${name(event.cast)} (${event.exiled.length} exiled)`
        : `${who(event.player)} cascades — nothing to cast (${event.exiled.length} exiled)`
    case 'step-began':
      return `[${event.phase}] ${event.step}`
    case 'priority-received':
      return `→ ${who(event.player)}`
    case 'priority-passed':
      return `${who(event.player)} passes`
    case 'permanent-untapped':
      return `${name(event.object)} untaps`
    case 'permanent-tapped':
      return event.chosen && event.by !== undefined
        ? `${who(event.by)} taps ${name(event.object)}`
        : `${name(event.object)} taps`
    case 'permanent-tapped-for-mana':
      return `${who(event.player)} taps ${name(event.object)} for mana`
    case 'mana-added':
      return `${who(event.player)} adds ${event.amount}{${event.mana}}`
    case 'card-drawn':
      return `${who(event.player)} draws ${nameOf(event.object, event.player)}`
    case 'draw-from-empty-library':
      return `${who(event.player)} draws from an empty library!`
    case 'cards-discarded':
      return `${who(event.player)} discards ${event.objects.map(name).join(', ')}`
    case 'cards-revealed':
      // A face-down permanent shown to everyone (rule 708.9).
      return event.from === 'battlefield'
        ? `${who(event.player)} reveals face-down ${event.objects.map(name).join(', ')}`
        : `${who(event.player)} reveals ${event.objects.map(name).join(', ')} from their ${event.from}`
    case 'card-manifested':
      return `${who(event.player)} ${event.kind === 'cloak' ? 'cloaks' : 'manifests'} the top card of ${
        event.library !== undefined && event.library !== event.player ? `${who(event.library)}'s` : 'their'
      } library`
    case 'permanent-turned-face-down':
      return `${name(event.object)} is turned face down`
    case 'permanent-turned-face-up':
      return `${who(event.player)} turns ${name(event.object)} face up`
    case 'evidence-collected':
      // The cards exiled are logged as they move; this is the "whenever you
      // collect evidence" moment (rule 701.59a).
      return `${who(event.player)} collects evidence ${event.amount}`
    case 'cards-chosen-from-zone':
      // Chosen and not moved (a `stay` choice — Sylvan Library's two cards):
      // what's done with them comes next. Named as any other: a hand card is
      // only named to who may see it.
      if (event.chosenOnly === true) {
        // A choice across zones (Lich's Mastery, Nicol Bolas, Dragon-God):
        // the hand's picks are counted, never named, until they're exiled.
        const hidden = event.fromHand ?? 0
        const named = event.objects.map(name).join(', ')
        const fromHand = hidden === 1 ? 'a card from their hand' : `${hidden} cards from their hand`
        const picks = hidden === 0 ? named : named === '' ? fromHand : `${named} and ${fromHand}`
        return picks !== ''
          ? `${who(event.player)} chooses ${picks}`
          : `${who(event.player)} chooses nothing`
      }
      if (event.objects.length === 0) return `${who(event.player)} takes nothing`
      {
        const went = (to: typeof event.to, cards: string): string =>
          to === 'battlefield'
            ? `puts ${cards} onto the battlefield`
            : to === 'graveyard'
              ? `puts ${cards} into a graveyard`
              : to === 'exile'
                ? `exiles ${cards}`
                : to === 'library-top'
                  ? `puts ${cards} on top of a library`
                  : to === 'library-bottom'
                    ? `puts ${cards} on the bottom of a library`
                    : `takes ${cards}`
        // A split search (Cultivate): the first find one way, the rest another.
        if (event.rest !== undefined && event.objects.length > 1) {
          const [first, ...others] = event.objects.map(name)
          return `${who(event.player)} ${went(event.to, first)} and ${went(event.rest === 'hand' ? undefined : event.rest, others.join(', '))}`
        }
        return `${who(event.player)} ${went(event.to, event.objects.map(name).join(', '))}`
      }
    case 'library-searched':
      return event.owner === event.player
        ? `${who(event.player)} searches their library`
        : `${who(event.player)} searches ${possessive(who(event.owner))} library`
    case 'library-shuffled':
      return `${who(event.player)} shuffles their library`
    case 'scried':
      return `${who(event.player)} ${event.mode}s ${event.looked} (${event.movedAway} ${
        event.mode === 'surveil' ? 'to graveyard' : 'to bottom'
      })`
    case 'proliferated':
      return event.count > 0
        ? `${who(event.player)} proliferates (${event.count})`
        : `${who(event.player)} proliferates nothing`
    case 'damage-cleared':
      return `damage cleared from ${event.objects.length} permanent(s)`
    case 'land-played':
      return `${who(event.player)} plays ${name(event.object)}${fromZone(event.from)}`
    case 'spell-cast':
      return `${who(event.player)} casts ${name(event.object)}${fromZone(event.from)}${
        event.via === undefined ? '' : (CAST_VIA[event.via] ?? ` (${event.via})`)
      }${event.x != null ? ` (X=${event.x})` : ''}${
        event.targets.length ? ` at ${event.targets.map(tgt).join(', ')}` : ''
      }`
    case 'spell-resolved':
      return `${name(event.object)} resolves`
    case 'flashback-granted':
      return `${name(event.object)} gains flashback ${event.cost}`
    case 'graveyard-cast-granted':
      return `${who(event.player)} may cast ${name(event.object)} from the graveyard this turn`
    case 'flashback-grant-expired':
      return `${name(event.object)}'s flashback grant expires`
    case 'card-suspended':
      return `${who(event.player)} suspends ${name(event.object)} (${event.timeCounters} time counter${
        event.timeCounters === 1 ? '' : 's'
      })`
    case 'time-counter-removed':
      return `${name(event.object)} — time counter removed (${event.remaining} left)`
    case 'time-counter-added':
      return `${name(event.object)} — time counter added (${event.now})`
    case 'card-foretold':
      return `${who(event.player)} foretells a card`
    case 'card-plotted':
      return `${name(event.object)} becomes plotted`
    case 'companion-revealed':
      return `${who(event.player)} reveals ${name(event.object)} as their companion`
    case 'companion-taken':
      return `${who(event.player)} puts their companion, ${name(event.object)}, into their hand`
    case 'card-cycled':
      return `${who(event.player)} cycles ${name(event.object)}`
    // A Room's door (rule 709.5h), as it entered with the door cast, by its
    // unlock cost or by an effect; a Class's level (716.2a).
    case 'door-unlocked':
      return `${who(event.player)} unlocks the ${event.door} door of ${name(event.object)}${event.fully ? ', fully unlocking it' : ''}`
    case 'class-level-gained':
      return `${name(event.object)} becomes level ${event.level}`
    case 'escape-cost-paid':
      return `${name(event.object)} escapes (exiling ${event.exiled.length} cards)`
    case 'spell-fizzled':
      return `${name(event.object)} fizzles — ${event.reason}`
    case 'spell-countered':
      // An ability is gone by now: named by its source.
      if (event.source === undefined) return `${name(event.object)} is countered`
      return `${name(event.source)}'s ability is countered${(event.count ?? 1) > 1 ? ` ×${event.count}` : ''}`
    case 'spell-exiled':
      return `${name(event.object)} is exiled from the stack`
    case 'ward-paid':
      return `${who(event.player)} pays ward for ${name(event.object)}`
    case 'ward-unpaid':
      return `${who(event.player)} doesn't pay ward for ${name(event.object)}`
    case 'control-changed':
      return `${who(event.controller)} gains control of ${name(event.object)}${
        event.untilEndOfCombat === true ? ' until end of combat' : event.untilEndOfTurn ? ' until EOT' : ''
      }`
    case 'spell-control-changed':
      return `${who(event.controller)} gains control of ${name(event.object)}`
    case 'text-boxes-exchanged':
      return `${name(event.object)} and ${name(event.withObject)} exchange text boxes`
    case 'permanent-copied':
      return event.copyOf
        ? event.asTurnedFaceUp === true
          ? `${name(event.object)} is turned face up as a copy of ${event.copyOf}`
          : event.became === true
            ? `${name(event.object)} becomes a copy of ${event.copyOf}`
            : `${name(event.object)} enters as a copy of ${event.copyOf}`
        : `${name(event.object)} copies nothing`
    case 'creature-type-chosen': {
      // A creature's sector (rule 704.5u — space sculptor), its controller's
      // choice: "all …" is every token of its stack. No creature type is one
      // of these words.
      const sector = /^(all )?(alpha|beta|gamma)$/.exec(event.creatureType)
      if (sector !== null) {
        return `${name(event.object)}${sector[1] !== undefined ? ' (every one)' : ''} goes into the ${sector[2]} sector`
      }
      // A player chosen (Black Vise's opponent, a battle's protector) goes by
      // name; so does a chooser who isn't its controller (Callous Oppressor).
      return `${event.chooser !== undefined ? `${who(event.chooser)} chooses for ${name(event.object)}:` : `${name(event.object)} chooses`} ${
        seats.some((s) => s.player === event.creatureType)
          ? who(event.creatureType as PlayerId)
          : (CHOSEN_COLOR_NAMES[event.creatureType] ?? event.creatureType)
      }`
    }
    case 'secret-choice-made':
      return `${who(event.player)} secretly chooses for ${name(event.object)}`
    case 'secret-choice-revealed':
      return `${who(event.player)} reveals the choice for ${name(event.object)}: ${
        seats.some((s) => s.player === event.choice) ? who(event.choice as PlayerId) : event.choice
      }`
    case 'number-chosen':
      return `${who(event.player)} chooses ${event.number} for ${name(event.object)}`
    case 'acted-at-random':
      return `${who(event.player)} ${
        { discard: 'discards', targets: 'selects targets', modes: 'chooses modes', coins: 'flips coins', dice: 'rolls dice' }[event.act]
      } at random`
    case 'permanent-or-player-chosen':
      return `${who(event.player)} chooses ${
        event.chosen.kind === 'player'
          ? who(event.chosen.player)
          : event.chosen.kind === 'object'
            ? name(event.chosen.object)
            : 'nothing'
      } for ${name(event.source)}`
    case 'sticker-put': {
      const paid = event.paid > 0 ? `, paying ${event.paid} ticket${event.paid === 1 ? '' : 's'}` : ''
      if (event.kind === 'name') {
        return `${who(event.player)} puts the name sticker “${event.sticker}” on ${name(event.object)}${paid}, now named ${event.name ?? name(event.object)}`
      }
      if (event.kind === 'art') return `${who(event.player)} puts an art sticker on ${name(event.object)}`
      if (event.kind === 'pt') return `${who(event.player)} puts the ${event.sticker} sticker on ${name(event.object)}${paid}`
      return `${who(event.player)} puts the ability sticker “${event.sticker}” on ${name(event.object)}${paid}`
    }
    case 'assist-requested':
      return `${who(event.caster)} asks ${who(event.player)} to assist with ${name(event.object)}`
    case 'assist-chosen':
      return event.amount === 0
        ? `${who(event.player)} offers nothing toward ${name(event.object)}`
        : `${who(event.player)} offers ${event.amount} generic mana toward ${name(event.object)}`
    case 'choice-requested':
      return `${who(event.caster)} asks ${who(event.player)} to choose ${event.what === 'modes' ? 'the mode' : 'targets'} for ${name(event.object)}`
    case 'turn-taken-back':
      return `${who(event.player)} takes the game back to the start of turn ${event.turn}`
    case 'cast-reversed':
      return `${who(event.player)}'s cast of ${name(event.object)} is undone — ${event.reason}`
    case 'crime-committed':
      // Targeting an opponent or what they have (rule 700.13).
      return `${who(event.player)} commits a crime with ${
        event.source !== undefined ? `${name(event.source)}'s ability` : name(event.object)
      }`
    case 'card-name-chosen':
      return `${who(event.player)} names ${event.name} for ${name(event.object)}`
    case 'replacement-order-chosen':
      return `${who(event.player)} applies ${event.effect} first`
    case 'pile-chosen':
      return event.atRandom === true
        ? `${name(event.source)} chooses ${who(event.player)}'s pile ${event.pile + 1} at random (${
            event.objects.length === 1 ? '1 object' : `${event.objects.length} objects`
          })`
        : `${who(event.player)} chooses pile ${event.pile + 1} (${
            event.objects.length === 1 ? '1 object' : `${event.objects.length} objects`
          }) for ${name(event.source)}`
    case 'ability-activated':
      return `${who(event.player)} activates ${name(event.source)}${
        event.onStack ? '' : ' (mana)'
      }`
    case 'ability-resolved':
      return `${name(event.source)}'s ability resolves`
    case 'object-targeted':
      return `${name(event.object)} becomes the target of ${name(event.source)} (${event.by})`
    case 'player-targeted':
      return `${who(event.player)} becomes the target of ${name(event.source)} (${event.by})`
    case 'targets-chosen':
      return `${who(event.player)} chooses targets for ${name(event.object)}`
    case 'ability-triggered':
      // Several identical instances as one stack entry (Delney's "triggers an
      // additional time"): each resolves on its own, so the log counts them.
      return (event.copies ?? 1) > 1
        ? `${name(event.source)}'s trigger goes on the stack ×${event.copies} (${who(event.controller)})`
        : `${name(event.source)}'s trigger goes on the stack (${who(event.controller)})`
    case 'tokens-folded':
      return `${event.folded.length + 1} ${name(event.into)} tokens are one stack again`
    case 'delayed-trigger-created':
      return `${name(event.source)} sets up a later trigger: ${event.text}`
    case 'trigger-removed':
      return `${name(event.source)}'s trigger removed — ${event.reason}`
    case 'pt-modified':
      return `${name(event.object)} ${signed(event.power)}/${signed(event.toughness)}${
        event.duration === 'end-of-turn' ? ' until EOT' : ''
      }`
    case 'counter-added':
      return `${name(event.object)} gets ${event.amount} ${event.counter} counter(s)`
    case 'counter-removed':
      return `${name(event.object)} loses ${event.amount} ${event.counter} counter(s)`
    case 'keyword-granted':
      return `${name(event.object)} gains ${event.keyword}${
        event.duration === 'end-of-turn' ? ' until EOT' : ''
      }`
    case 'prohibition-imposed': {
      if (event.regeneration === true) {
        const objects = event.objects ?? (event.object !== undefined ? [event.object] : [])
        return `${objects.map(name).join(', ')} can't be regenerated this turn`
      }
      if (event.lands === true) {
        return `${event.players.map((p) => who(p)).join(', ')} can't play lands this turn`
      }
      if (event.monarch === true) {
        return `${event.players.map((p) => who(p)).join(', ')} can't become the monarch this turn`
      }
      const what = [event.spells ? `cast ${event.spellsLabel ?? 'spells'}` : null, event.abilities ? 'activate abilities' : null]
        .filter((w) => w !== null)
        .join(' or ')
      return event.object !== undefined
        ? `${name(event.object)}'s activated abilities can't be activated ${
            event.untilYourNextTurn === true
              ? event.by !== undefined
                ? `until ${who(event.by)}'s next turn`
                : 'until their next turn'
              : 'this turn'
          }`
        : `${event.players.map((p) => who(p)).join(', ')} can't ${what} this turn`
    }
    case 'restrictions-imposed': {
      // Space Beleren's +1 (rule 702.158e): "only by creatures in the same
      // sector", not unblockable.
      if (event.sameSector === true) {
        return `${who(event.player)}: for the rest of the turn, creatures in each sector can be blocked only by creatures in the same sector`
      }
      // A "can't attack" bound to one player names them (Chaos Dragon's
      // "can't attack the player who rolled highest").
      const what = event.restrictions
        .map((r, i) => {
          const at = event.atPlayers?.[i]
          return at === null || at === undefined ? RESTRICTION_TEXT[r] : `${RESTRICTION_TEXT[r]} ${who(at)}`
        })
        .join(' and ')
      return event.object === undefined
        ? `${who(event.player)}: ${event.duration === undefined ? 'for the rest of the turn, ' : ''}affected creatures ${what}`
        : `${name(event.object)} ${what}${
            event.nextTurnOf !== undefined
              ? ` during ${who(event.nextTurnOf)}'s next turn`
              : event.duration === undefined || event.duration === 'end-of-turn'
                ? ' this turn'
                : typeof event.duration === 'object' && 'untilEndOfCombat' in event.duration
                  ? ' this combat'
                  : ''
          }`
    }
    case 'pt-modifier-expired':
      return `${event.objects.map(name).join(', ')} — modifiers wear off`
    case 'permanent-animated':
      return `${name(event.object)} becomes a ${event.power}/${event.toughness} creature${
        event.duration === 'end-of-turn' ? ' until EOT' : ''
      }`
    case 'types-added':
      return `${name(event.object)} becomes ${[...event.subtypes, ...event.types].join(' ')}${
        event.replaces === true ? '' : ' in addition to its other types'
      }${
        event.duration === 'end-of-turn' ? ' until EOT' : ''
      }`
    case 'vote-cast':
      return `${name(event.source)} — ${who(event.vote.voter)} ${event.choice === true ? 'chooses' : 'votes for'} ${voteText(event.vote.choice)}`
    case 'votes-finished':
      return event.votes.length === 0
        ? `${name(event.source)} — ${event.choice === true ? 'nothing chosen' : 'nobody voted'}`
        : `${name(event.source)} — ${
            event.choice === true ? (event.secret ? 'choices revealed' : 'choices made') : event.secret ? 'votes revealed' : 'voting done'
          }: ${event.votes
            .map((v) => `${who(v.voter)} → ${voteText(v.choice)}`)
            .join(', ')}`
    case 'chosen-at-random':
      return `${name(event.source)} chooses ${
        event.chosen.kind === 'player'
          ? who(event.chosen.player)
          : event.chosen.kind === 'card'
            ? name(event.chosen.object)
            : `“${event.chosen.text}”`
      } at random`
    case 'random-player-chosen':
      return `${who(event.chosen)} is chosen at random: ${name(event.object)} attacks them this combat if able`
    case 'attacker-declared':
      return `${name(event.attacker)} attacks ${defender(event.defender)}`
    case 'entered-attacking':
      return `${name(event.object)} enters attacking ${defender(event.defender)}`
    case 'attack-reselected':
      return `${name(event.object)} is now attacking ${defender(event.defender)}`
    case 'attackers-declared':
      return `${who(event.player)} attacks with ${event.attackers.length}`
    case 'attacked-alone':
      return `${name(event.attacker)} attacked alone`
    case 'attacker-unblocked':
      return `${name(event.attacker)} isn't blocked`
    case 'attackers-blocked':
      return `${event.attackers.map(name).join(', ')} blocked`
    case 'cards-put-into-graveyard':
      return `${event.arrivals.map((a) => name(a.object)).join(', ')} put into a graveyard`
    case 'dice-rolled': {
      // The planar die (rule 901.3a) shows a symbol, not a number.
      if (event.planar !== undefined) {
        const face = event.planar === 'planeswalker' ? 'the Planeswalker symbol' : event.planar === 'chaos' ? 'chaos' : 'a blank'
        return `${who(event.player)} rolls the planar die: ${face}`
      }
      // A die shifted after the roll (Night Shift of the Living Dead) reads
      // as what it came up and what it became.
      const shifts = event.shifts
      const shown = event.results.map((r, i) => (shifts?.[i] ? `${r} → ${r + shifts[i]}` : String(r)))
      const total = event.results.reduce((n, r, i) => n + r + (shifts?.[i] ?? 0), 0)
      return `${who(event.player)} rolls ${event.results.length === 1 ? `a d${event.sides}` : `${event.results.length}d${event.sides}`}: ${shown.join(', ')}${event.results.length > 1 ? ` (total ${total})` : ''}`
    }
    // Attractions (rules 701.51, 701.52, 702.159).
    case 'attraction-opened':
      return `${who(event.player)} opens an Attraction: ${name(event.object)}`
    case 'rolled-to-visit':
      return `${who(event.player)} rolls to visit their Attractions: ${event.result}`
    case 'attraction-visited':
      return `${name(event.object)} is visited`
    case 'prize-claimed':
      return `${who(event.player)} claims the prize of ${name(event.object)}`
    case 'coin-flipped':
      return event.won === undefined
        ? `${who(event.player)} flips a coin: ${event.came}`
        : `${who(event.player)} ${event.won ? 'wins' : 'loses'} a coin flip`
    case 'cards-put-into-exile':
      return `${event.arrivals.map((a) => name(a.object)).join(', ')} put into exile`
    case 'player-attacked':
      return `${who(event.player)} attacks ${who(event.defender)} with ${event.attackers.length}`
    case 'loyalty-changed':
      return `${name(event.object)} ${signed(event.delta)} loyalty (now ${event.loyalty})`
    case 'blocker-declared':
      return `${name(event.blocker)} blocks ${name(event.attacker)}`
    case 'attacker-blocked':
      return `${name(event.attacker)} is blocked`
    case 'permanent-entered-battlefield':
      // Identical tokens made at once can be one stack from the start, and
      // one event for them all.
      return `${name(event.object)} enters the battlefield${(event.count ?? 1) > 1 ? ` ×${event.count}` : ''}${
        event.under !== undefined ? ` under ${possessive(who(event.under))} control` : ''
      }`
    case 'permanent-left-battlefield':
      return `${name(event.object)} leaves the battlefield → ${event.toZone}${libraryPlace(event.libraryAt)}`
    case 'permanent-attached':
      return `${name(event.source)} attaches to ${name(event.target)}`
    case 'permanent-unattached':
      return `${name(event.object)} becomes unattached from ${name(event.from)}`
    case 'damage-dealt':
      return `${name(event.source)} deals ${event.amount} to ${tgt(event.target)}`
    case 'life-changed':
      return `${who(event.player)} ${signed(event.delta)} life (now ${event.life})`
    case 'permanent-destroyed':
      return `${name(event.object)} destroyed — ${event.reason}`
    case 'permanent-destroy-prevented':
      return `${name(event.object)} not destroyed — ${event.reason}`
    case 'regeneration-shield-created':
      return `${name(event.object)} will regenerate the next time it would be destroyed this turn`
    case 'combat-damage-prevention-set':
      return event.partialBy !== undefined
        ? `${name(event.partialBy)}: some combat damage is prevented this turn`
        : `all combat damage is prevented this turn`
    case 'damage-prevented':
      return `${name(event.source)}'s ${event.amount} damage to ${tgt(event.target)} is prevented`
    case 'graveyard-replaced-with-exile':
      return `${name(event.object)} is exiled instead of going to a graveyard`
    case 'leave-replaced-with-exile':
      return `${name(event.object)} is exiled instead of going to ${event.intendedZone === 'hand' ? 'a hand' : event.intendedZone === 'library' ? 'a library' : `the ${event.intendedZone}`}`
    case 'damage-redirected':
      return `${name(event.source)}'s ${event.amount} damage to ${tgt(event.from)} is dealt to ${tgt(event.to)} instead`
    case 'prevention-shield-created':
      // A rule over a set of recipients (a damage-rule): the card says which.
      if (event.target === undefined) {
        return event.from !== undefined
          ? `damage from ${name(event.from)} will be prevented or redirected`
          : 'a damage prevention effect is set up'
      }
      if (event.redirectTo !== undefined) {
        return event.nextTime && event.from !== undefined
          ? `the next damage ${name(event.from)} would deal to ${tgt(event.target)} this turn will be dealt to ${tgt(event.redirectTo)} instead`
          : `the next ${event.amount} damage to ${tgt(event.target)} this turn will be dealt to ${tgt(event.redirectTo)} instead`
      }
      return event.all
        ? `all damage to ${tgt(event.target)} is prevented this turn`
        : event.nextTime && event.from !== undefined
          ? `the next damage ${name(event.from)} would deal to ${tgt(event.target)} this turn will be prevented`
          : event.from !== undefined
            ? `a shield prevents the next ${event.amount} damage ${name(event.from)} would deal to ${tgt(event.target)}`
            : `a shield prevents the next ${event.amount} damage to ${tgt(event.target)}`
    case 'color-changed':
      return `${name(event.object)} becomes ${event.colors.map((c) => COLOR_WORD[c]).join(' and ')}`
    case 'draw-redirected':
      return `${who(event.from)}'s draw is redirected — ${who(event.to)} draws instead`
    case 'modes-chosen': {
      const chooser = event.player === undefined ? '' : `${who(event.player)} `
      if (event.modes.length === 0) return `${name(event.source)} — ${chooser}declined`
      // What was chosen, in its own words; its number only where it has none.
      const texts = event.texts
      return texts !== undefined && texts.length === event.modes.length
        ? `${name(event.source)} — ${chooser}chose: ${texts.map((t) => t.replace(/\.$/, '')).join('; ')}`
        : `${name(event.source)} — ${chooser}chose mode(s) ${event.modes.map((m) => m + 1).join(', ')}`
    }
    case 'permanent-returned-to-hand':
      return `${name(event.object)} returns to ${who(event.owner)}'s hand`
    case 'permanent-exiled':
      return `${name(event.object)} is exiled`
    case 'permanent-sacrificed':
      return `${who(event.player)} sacrifices ${name(event.object)}`
    case 'cards-milled':
      return `${who(event.player)} mills ${event.objects.map(name).join(', ')}`
    case 'cards-left-graveyard':
      // A count, not names: some of these cards may have gone somewhere
      // this seat can't see (an opponent's hand), and an unknown id has no
      // name to show.
      return event.objects.length === 1
        ? 'a card leaves a graveyard'
        : `${event.objects.length} cards leave a graveyard`
    case 'player-lost':
      return `${who(event.player)} loses: ${event.reason}`
    case 'game-ended':
      return event.winner
        ? `${who(event.winner)} wins — ${event.reason}`
        : `draw — ${event.reason}`
    case 'mulligan-taken':
      return `${who(event.player)} mulligans (#${event.count})`
    case 'hand-exiled-while-mulliganing':
      return `${who(event.player)} uses ${name(event.card)}, exiling ${event.objects.map(name).join(', ')}`
    case 'hand-kept':
      return event.mulligans > 0
        ? `${who(event.player)} keeps, after ${event.mulligans} mulligan(s)`
        : `${who(event.player)} keeps their opening hand`
    case 'cards-put-on-bottom':
      return `${who(event.player)} puts ${event.objects.map(name).join(', ')} on the bottom of their library`
    case 'cards-returned-to-library':
      return `${who(event.player)} puts ${event.objects.length === 1 ? 'an exiled card' : `${event.objects.length} exiled cards`} on the bottom of their library`
    case 'cards-shuffled-into-library':
      return `${who(event.player)} shuffles ${event.objects.map(name).join(', ')} into their library`
    case 'cards-put-into-library':
      // Not named: a card from a hand stays hidden on its way there.
      return `${event.arrivals.length === 1 ? 'A card is' : `${event.arrivals.length} cards are`} put into a library`
    case 'commander-zone-decision': {
      // A graveyard or exile it's already in (rule 903.9a); a hand or library
      // it hasn't reached (903.9b).
      const there = event.from === 'graveyard' || event.from === 'exile'
      const zone = event.from === 'exile' ? 'exile' : `the ${event.from}`
      if (event.toCommandZone) {
        return there
          ? `${name(event.object)} goes to the command zone from ${zone}`
          : `${name(event.object)} goes to the command zone instead of ${zone}`
      }
      return there
        ? `${name(event.object)} stays in ${zone}`
        : `${name(event.object)} goes to its owner's ${event.from}`
    }
    // The events below had no sentence and printed as their JSON (the user's
    // exported logs, 2026-11-17: every mana ability, and each commander's
    // move to the command zone).
    case 'commander-put-into-command-zone':
      return `${name(event.object)} is put into ${possessive(who(event.owner))} command zone from the ${event.from}`
    case 'mana-ability-resolved':
      return `${name(event.object)}'s mana ability resolves`
    case 'mana-expended':
      return `${who(event.player)} has spent ${event.after} mana this turn`
    case 'life-paid':
      return `${who(event.player)} pays ${event.amount} life`
    case 'untap-step-untapped':
      return `${who(event.player)} untaps ${event.count} permanent(s)`
    case 'player-attacked-unblocked':
      return `${who(event.player)} attacks ${who(event.defender)} with ${event.attackers.length} unblocked`
    case 'planeswalker-attacked':
      return `${who(event.player)} attacks ${name(event.planeswalker)} with ${event.attackers.length}`
    case 'chapter-triggered':
      return `${name(event.saga)}'s ${event.final ? 'final ' : ''}chapter ability triggers`
    case 'permanent-attached-to-player':
      return `${name(event.source)} attaches to ${who(event.player)}`
    case 'permanent-mutated':
      return `${name(event.object)} mutates`
    case 'keywords-lost':
      return `${name(event.object)} loses ${event.keywords.join(', ')}`
    case 'became-crewed':
      return event.crew.length > 0
        ? `${name(event.object)} becomes crewed by ${event.crew.map(name).join(', ')}`
        : `${name(event.object)} becomes crewed`
    case 'creature-fought':
      return `${name(event.object)} fights ${name(event.opponent)}`
    case 'creatures-fought':
      return `${event.objects.map(name).join(' and ')} fight`
    case 'explored':
      return event.revealed === null
        ? `${name(event.object)} explores`
        : `${name(event.object)} explores: ${name(event.revealed)}${event.land ? ', a land' : ''}`
    case 'connived':
      return `${name(event.object)} connives${event.nonland > 0 ? ` (${event.nonland} nonland discarded)` : ''}`
    case 'investigated':
      return `${who(event.player)} investigates`
    case 'foraged':
      return `${who(event.player)} forages`
    case 'amassed':
      return `${who(event.player)} amasses (${name(event.object)})`
    case 'discovered':
      return event.hit === null
        ? `${who(event.player)} discovers ${event.amount} and finds nothing`
        : `${who(event.player)} discovers ${event.amount}: ${name(event.hit)}`
    case 'clashed':
      return `${who(event.player)} clashes and ${event.won ? 'wins' : "doesn't win"}`
    case 'bent':
      return `${who(event.player)} ${event.how}bends`
    case 'case-solved':
      return `${name(event.object)} is solved`
    case 'dread-manifested':
      return `${who(event.player)} manifests dread`
    case 'cumulative-upkeep-unpaid':
      return `${who(event.player)} doesn't pay ${possessive(name(event.object))} cumulative upkeep`
    case 'cumulative-upkeep-paid':
      return `${who(event.player)} pays ${possessive(name(event.object))} cumulative upkeep`
    // Not cast yet: its `spell-cast` follows once its sacrifices are chosen.
    case 'spell-announced':
      return ''
    // Never logged: each asks the triggers about deaths and leaves that have
    // their own events (`Game.emit`), or that the player's loss already says
    // (`permanent-left-game`, rule 603.6c).
    case 'permanents-died':
    case 'token-put-into-graveyard':
    case 'permanents-left':
    case 'permanent-left-game':
    case 'permanents-left-game':
      return ''
    default: {
      // Every event has a sentence: one added to the engine without a case
      // here fails the build on this line. Its JSON is still what a client
      // older than its server shows.
      const unworded: never = event
      return JSON.stringify(unworded)
    }
  }
}

/** A player's chosen display name if they've set one (via `seats`, when
 * available), otherwise their seat id capitalized ("alice" -> "Alice"). */
export const playerLabel = (id: PlayerId, seats?: readonly SeatStatus[]): string => {
  const custom = seats?.find((s) => s.player === id)?.displayName
  return custom || id.charAt(0).toUpperCase() + id.slice(1)
}

/** What the log calls a card this seat was never shown. */
export const HIDDEN_CARD = 'a card'

/** A log line's name for `id`, given what `nameOf` answered: `nameOf` hands
 * back the bare id for an object this seat isn't shown, which read as "Bob
 * draws obj-169". */
export const logName = (id: ObjectId, name: string): string => (name === id ? HIDDEN_CARD : name)

/** What a log line about event `seq` calls `id`: the name it was publicly known
 * by then, so the line keeps it after the card goes somewhere hidden; else what
 * this seat knows it as, or {@link HIDDEN_CARD}. */
export const logNameAt = (
  publicStints: Parameters<typeof publicNameAt>[0],
  nameOf: (id: ObjectId) => string,
  id: ObjectId,
  seq: number,
  /** The card was hidden from this seat then (another player's draw): what
   * the seat knows it as now would say what was drawn ("Silumgar draws
   * Swamp", once the Swamp is played). */
  hiddenThen = false,
  /** Each ability the history put on the stack, and what it's an ability of
   * ({@link abilitySourcesOf}): an ability is no card and has no public
   * stint, so it's named by its source, on the stack and after. */
  abilities?: ReadonlyMap<ObjectId, ObjectId>,
): string => {
  const source = abilities?.get(id)
  if (source !== undefined) return `${logNameAt(publicStints, nameOf, source, seq)}'s ability`
  return publicNameAt(publicStints, id, seq) ?? (hiddenThen ? HIDDEN_CARD : logName(id, nameOf(id)))
}

/** Each ability `events` put on the stack (activated, triggered or copied),
 * mapped to the object it's an ability of. */
export function abilitySourcesOf(events: readonly GameEvent[]): ReadonlyMap<ObjectId, ObjectId> {
  const sources = new Map<ObjectId, ObjectId>()
  for (const event of events) {
    if (event.type === 'ability-activated') {
      if (event.ability !== undefined) sources.set(event.ability, event.source)
    } else if (event.type === 'ability-triggered') {
      sources.set(event.object, event.source)
    } else if (event.type === 'ability-copied') {
      if (event.source !== null) sources.set(event.copy, event.source)
    }
  }
  return sources
}

/** `text` — a refusal from the engine or server, which names players by
 * seat id ("bob is not being asked to block") and objects by id — with each
 * seat's `playerLabel` and each object's name (`nameOf`) in their place. */
export const withNames = (
  text: string,
  seats: readonly SeatStatus[] | undefined,
  nameOf: NameOf,
): string => {
  const ids = (seats ?? []).map((s) => s.player)
  const seatRe = ids.length > 0 ? new RegExp(`\\b(${ids.join('|')})\\b`, 'g') : null
  const named = seatRe === null ? text : text.replace(seatRe, (id) => playerLabel(id as PlayerId, seats))
  return named.replace(/\bobj-\d+\b/g, (id) => nameOf(id as ObjectId))
}

export type SeatClass = 'seat-a' | 'seat-b' | 'seat-c' | 'seat-d'

export const SEAT_CLASSES: readonly SeatClass[] = ['seat-a', 'seat-b', 'seat-c', 'seat-d']

/**
 * A stable per-player identity class, by seating order rather than table
 * position — so a given player reads as the same color on every device
 * regardless of which side of the screen they're rendered on.
 */
export function seatClassOf(turnOrder: readonly PlayerId[], id: PlayerId): SeatClass {
  return SEAT_CLASSES[turnOrder.indexOf(id) % SEAT_CLASSES.length]
}

/** Full step names, spelled out — the phase track's pips use abbreviations. */
export const STEP_LABEL: Record<Step, string> = {
  untap: 'Untap',
  upkeep: 'Upkeep',
  draw: 'Draw',
  'precombat-main': 'Precombat Main Phase',
  'begin-combat': 'Beginning of Combat',
  'declare-attackers': 'Declare Attackers',
  'declare-blockers': 'Declare Blockers',
  'combat-damage': 'Combat Damage',
  'end-combat': 'End of Combat',
  'postcombat-main': 'Postcombat Main Phase',
  end: 'End Step',
  cleanup: 'Cleanup',
}
