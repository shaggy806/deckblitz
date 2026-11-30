/**
 * The tours point at the page through `data-tour="…"` attributes: the
 * contract between a tour and the controls it names, so restyling (class
 * names are styling hooks) can't silently strand a step, and the e2e walk
 * (`e2e/site-tour.spec.ts`) fails when one goes missing. Names are
 * `<page>-<thing>`:
 *
 * - corner toolbar: `corner-help`, `corner-settings`, and `help-callout`
 *   (the first-visit callout)
 * - landing: `landing-blitz`, `landing-create`, `landing-join`,
 *   `landing-deck-builder`, `landing-library`
 * - lobby: `lobby-room` (the room box: code, invite, seats), `lobby-seats`,
 *   `lobby-add-bot`, `lobby-my-deck`, `lobby-settings`, `lobby-ready`,
 *   `lobby-start`, `lobby-invite`
 * - deck builder: `db-import`, `db-my-decks`, `db-starters`, `db-editor`,
 *   `db-make-active`, `db-stand-ins` (a starter deck's stand-in list)
 * - library: `lib-search`, `lib-types`, `lib-colors`, `lib-set`, `lib-grid`,
 *   `lib-card` (every grid card; the first is the one meant),
 *   `lib-printings` (an open card's printings)
 * - game (the board tour's, `server/src/tutorials/board-tour.ts`):
 *   `game-settings`, `game-history`,
 *   `game-menu` (the top strip's buttons), `game-phase-track`,
 *   `game-priority` (the Pass row) with `game-pass`, `game-pass-turn`,
 *   `game-auto-pass`, `game-resolve-stack`, `game-decision-banner`
 *   (whose buttons {@link bannerButton} finds by label), and
 *   `game-commander-damage` (every commander-damage chip; the first is the
 *   one meant)
 *
 * The lobby's, deck builder's and library's are on no tour since the site
 * tour was cut down to the front page (2026-10-13); they stay for one to use.
 *
 * A tutorial room's coach cards name their anchors in a small grammar of
 * their own ({@link lessonAnchor}, below), which reaches these names
 * (`tour:`), cards' tiles (`data-obj-id` / `data-obj-ids`), players' panels
 * (`data-player-id`) and their zone counts (`data-graveyard-count-of`…),
 * and the phase track's pips (`data-step`).
 */

import { seatingOf } from 'engine/client'
import type { ObjectId, PlayerId, PlayerView } from 'engine/client'

/** The selector for one `data-tour` name. */
export const tourAnchor = (name: string): string => `[data-tour="${name}"]`

/** The first element with that `data-tour` name, or null. */
export const findAnchor = (name: string): Element | null => document.querySelector(tourAnchor(name))

/** The first of several anchors that's on the page — for a step whose thing
 * may or may not be there (a starter deck with no stand-ins). */
export const firstAnchor =
  (...names: readonly string[]) =>
  (): Element | null => {
    for (const n of names) {
      const el = findAnchor(n)
      if (el !== null) return el
    }
    return null
  }

/**
 * A button of the decision banner by its label ("Confirm", "Cancel",
 * "Done"…). Every decision draws its own row of buttons there, around twenty
 * kinds of them, so the banner carries the `data-tour` and its buttons are
 * found by what they say — which is also what a lesson's copy tells the
 * player to press.
 */
export const bannerButton =
  (label: string) =>
  (): Element | null => {
    const banner = findAnchor('game-decision-banner')
    if (banner === null) return null
    for (const b of banner.querySelectorAll('button')) {
      if (b.textContent?.trim().startsWith(label) === true) return b
    }
    return null
  }

// --- a tutorial room's anchors ---------------------------------------------

/**
 * Where a tutorial room's coach card points (`protocol`'s `TutorialAnchor`),
 * read: `tour:<name>` (a `data-tour` name above), `card:<Card Name>`,
 * `battlefield:<Card Name>` (only there, for a name also in the hand),
 * `player:<seat | me | opponent>`, `zone:<hand | library | graveyard |
 * exile>:<seat | me | opponent>` (that count in the player's panel, which
 * opens the zone), `step:<Step>` (a phase-track pip) or `css:<selector>`. Anything else reads as no anchor at all — a centred
 * card, rather than one waiting forever on a ring it can't place.
 */
export type LessonAnchor =
  | { readonly kind: 'tour'; readonly name: string }
  | { readonly kind: 'card'; readonly name: string }
  | { readonly kind: 'battlefield'; readonly name: string }
  | { readonly kind: 'player'; readonly who: string }
  | { readonly kind: 'zone'; readonly zone: PanelZone; readonly who: string }
  | { readonly kind: 'step'; readonly step: string }
  | { readonly kind: 'css'; readonly selector: string }

/** The zones a player's panel counts, each a link that opens the zone. */
export type PanelZone = 'hand' | 'library' | 'graveyard' | 'exile'

const PANEL_ZONES: readonly string[] = ['hand', 'library', 'graveyard', 'exile'] satisfies readonly PanelZone[]
const isPanelZone = (zone: string | undefined): zone is PanelZone => zone !== undefined && PANEL_ZONES.includes(zone)

/** The attribute `PlayerPanel` marks each zone's count with. */
const PANEL_ZONE_ATTR: Readonly<Record<PanelZone, string>> = {
  hand: 'data-hand-of',
  library: 'data-library-count-of',
  graveyard: 'data-graveyard-count-of',
  exile: 'data-exile-count-of',
}

export function parseLessonAnchor(anchor: string | undefined): LessonAnchor | null {
  if (anchor === undefined) return null
  const colon = anchor.indexOf(':')
  if (colon <= 0) return null
  const head = anchor.slice(0, colon)
  const rest = anchor.slice(colon + 1).trim()
  if (rest === '') return null
  switch (head) {
    case 'tour':
      return { kind: 'tour', name: rest }
    case 'card':
      return { kind: 'card', name: rest }
    case 'battlefield':
      return { kind: 'battlefield', name: rest }
    case 'player':
      return { kind: 'player', who: rest }
    case 'zone': {
      const [zone, who] = rest.split(':').map((part) => part.trim())
      return isPanelZone(zone) && who !== undefined && who !== '' ? { kind: 'zone', zone, who } : null
    }
    case 'step':
      return { kind: 'step', step: rest }
    case 'css':
      return { kind: 'css', selector: rest }
    default:
      return null
  }
}

/** What of a view the anchors read: a test's fake carries just this. */
export type AnchorView = Pick<PlayerView, 'objects' | 'zones' | 'turnOrder' | 'seating'>

/**
 * The cards named `name` this viewer can see, in the order a coach card
 * should point at them: the viewer's own first — hand, battlefield, command
 * zone — then anyone's, on the battlefield, on the stack, in a command zone.
 * A name matches the card's own or the face it shows.
 */
export function cardIdsNamed(view: AnchorView, seat: PlayerId | null, name: string): ObjectId[] {
  const named = (id: ObjectId): boolean => {
    const o = view.objects[id]
    return o !== undefined && (o.cardName === name || o.faceName === name || o.name === name)
  }
  const mine = (id: ObjectId, by: 'controller' | 'owner'): boolean => seat !== null && view.objects[id]?.[by] === seat
  const { zones } = view
  const order: ObjectId[] = [
    ...(seat !== null ? (zones.hands[seat] ?? []) : []),
    ...zones.battlefield.filter((id) => mine(id, 'controller')),
    ...zones.command.filter((id) => mine(id, 'owner')),
    ...zones.battlefield,
    ...zones.stack,
    ...zones.command,
  ]
  return [...new Set(order)].filter(named)
}

/** A value inside a `[attr="…"]` selector. */
const attrValue = (v: string): string => v.replace(/["\\]/g, '\\$&')

/** The selectors that find object `id`'s tile, best first: a battlefield
 * tile (which may stand for several identical permanents, `data-obj-ids`),
 * then any element carrying the id itself (a hand card, a command-zone
 * tile), then a spell's entry on the stack. */
export const objectSelectors = (id: ObjectId): readonly string[] => [
  `[data-obj-ids~="${attrValue(id)}"]`,
  `[data-obj-id="${attrValue(id)}"]`,
  `.stack-entry[data-stack-id="${attrValue(id)}"]`,
]

/** The player a `player:` anchor names: `me`, `opponent` (the next seat
 * after mine at the table — `seatingOf`, which play reversed by Aeon Engine
 * doesn't move), or a seat by id. */
export function anchorPlayer(view: AnchorView, seat: PlayerId | null, who: string): PlayerId | null {
  if (who === 'me') return seat
  if (who === 'opponent') {
    const order = seatingOf(view)
    const i = seat === null ? -1 : order.indexOf(seat)
    const after = [...order.slice(i + 1), ...order.slice(0, Math.max(i, 0))]
    return after.find((p) => p !== seat) ?? null
  }
  return view.turnOrder.includes(who as PlayerId) ? (who as PlayerId) : null
}

/** The part of `document` a resolver reads. */
export interface QueryRoot {
  querySelector(selector: string): Element | null
}

/**
 * A tutorial room's anchor as the coach layer's resolver, found again every
 * frame against the board on screen (`view()`, the frame being shown, never
 * a newer one), or `undefined` for none. A malformed CSS selector finds
 * nothing rather than throwing out of the layer's frame loop.
 */
export function lessonAnchor(
  anchor: string | undefined,
  view: () => AnchorView | null,
  seat: PlayerId | null,
  root: () => QueryRoot = () => document,
): (() => Element | null) | undefined {
  const parsed = parseLessonAnchor(anchor)
  if (parsed === null) return undefined
  const find = (selector: string): Element | null => {
    try {
      return root().querySelector(selector)
    } catch {
      return null
    }
  }
  switch (parsed.kind) {
    case 'tour':
      return () => find(tourAnchor(parsed.name))
    case 'css':
      return () => find(parsed.selector)
    case 'step':
      return () => find(`${tourAnchor('game-phase-track')} [data-step="${attrValue(parsed.step)}"]`)
    case 'player':
      return () => {
        const v = view()
        const player = v === null ? null : anchorPlayer(v, seat, parsed.who)
        return player === null ? null : find(`[data-player-id="${attrValue(player)}"]`)
      }
    case 'zone':
      return () => {
        const v = view()
        const player = v === null ? null : anchorPlayer(v, seat, parsed.who)
        return player === null ? null : find(`[${PANEL_ZONE_ATTR[parsed.zone]}="${attrValue(player)}"]`)
      }
    case 'card':
    case 'battlefield':
      return () => {
        const v = view()
        if (v === null) return null
        const ids = cardIdsNamed(v, seat, parsed.name)
        for (const id of parsed.kind === 'card' ? ids : ids.filter((i) => v.zones.battlefield.includes(i))) {
          for (const selector of objectSelectors(id)) {
            const el = find(selector)
            if (el !== null) return el
          }
        }
        return null
      }
  }
}
