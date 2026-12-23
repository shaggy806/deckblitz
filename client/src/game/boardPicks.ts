/**
 * Picking several permanents on the board for one decision — a sacrifice, a
 * tap, convoke or waterbend cost, proliferate, "untap up to two lands" —
 * where one tile can stand for several of them: identical lands or tokens the
 * board folds together (`BoardEntry.ids`), or a token stack the engine keeps
 * as one object (`copies`, named once per token picked). The tile's count and
 * light, its click and the stack's "how many of these?" menu all read the one
 * record, so none of them can count only the tile's first permanent.
 */

import type { LegalAction, ObjectId } from 'engine/client'
import { clickFolded } from '../ui/zoneFold.ts'

export interface BoardPicks {
  /** Everything that may be picked. */
  readonly offered: readonly ObjectId[]
  /** How many tokens each stack among them stands for; one not listed is one. */
  readonly copies?: Readonly<Record<string, number>> | undefined
  /** The most picks there may be. */
  readonly most: number
  readonly picks: readonly ObjectId[]
  /** With `most` made, another is refused (convoke) rather than taking the
   * oldest one's place. */
  readonly capped?: true
  /** The picks that can stay beside `id`, under a rule about the set ("with
   * different powers"). */
  readonly beside?: (picks: readonly ObjectId[], id: ObjectId) => readonly ObjectId[]
}

function withOneMore(board: BoardPicks, picks: readonly ObjectId[], id: ObjectId): readonly ObjectId[] {
  const kept = board.beside?.(picks, id) ?? picks
  if (kept.length < board.most) return [...kept, id]
  return board.capped === true ? picks : [...kept.slice(1), id]
}

/** Of the permanents a tile stands for (`ids`), how many may be picked —
 * every token of a stack — and how many are; and whether one more could be. */
export function pickedOnTile(
  { offered, copies, picks, most, capped }: BoardPicks,
  ids: readonly ObjectId[],
): { readonly of: number; readonly taken: number; readonly open: boolean } {
  const members = ids.filter((i) => offered.includes(i))
  const of = members.reduce((n, i) => n + (copies?.[i] ?? 1), 0)
  const taken = picks.filter((x) => members.includes(x)).length
  return { of, taken, open: of > taken && !(capped === true && picks.length >= most) }
}

/**
 * What a click on a tile does: one more of its permanents is picked, and once
 * no more can be, the click takes them all back (`clickFolded`, as a search's
 * folded cards do) — which for a tile of one is the plain toggle. A token
 * stack's turn opens its count menu instead (`stack`), since how many of it
 * is a number to say. `null` where the tile has nothing to pick.
 */
export function clickTile(
  board: BoardPicks,
  ids: readonly ObjectId[],
): { readonly stack: ObjectId } | { readonly picks: readonly ObjectId[] } | null {
  const members = ids.filter((i) => board.offered.includes(i))
  if (members.length === 0) return null
  const next = members.find((i) => !board.picks.includes(i)) ?? members[0]
  if ((board.copies?.[next] ?? 1) > 1) return { stack: next }
  return { picks: clickFolded(board.picks, members, (picks, id) => withOneMore(board, picks, id)) }
}

/** Time travel's answer as it's built: a time counter put on (1) or taken off
 * (−1), by permanent; one not listed is left as it is. */
export type TimePicks = Readonly<Record<string, 1 | -1>>

/**
 * A click on a tile while time travelling (rule 701.56a), `brush` saying
 * which way it goes. Each permanent of a tile is its own choice, so a click
 * takes one more of them that way: one left alone first, then one going the
 * other way. Once they all go that way, the click leaves them all alone.
 */
export function brushTile(picks: TimePicks, members: readonly ObjectId[], brush: 1 | -1): TimePicks {
  const next = members.find((i) => picks[i] === undefined) ?? members.find((i) => picks[i] !== brush)
  if (next !== undefined) return { ...picks, [next]: brush }
  return Object.fromEntries(Object.entries(picks).filter(([id]) => !members.includes(id as ObjectId)))
}

/** What a tile says of that: how many of its `of` permanents go each way. */
export function timeBadge(adding: number, removing: number, of: number): string | null {
  if (adding > 0 && removing > 0) return `+1: ${adding} · −1: ${removing}`
  if (adding + removing === 0) return null
  const way = adding > 0 ? '+1 time' : '−1 time'
  return of === 1 ? way : `${way} ${adding + removing}/${of}`
}

type RemoveCountersOffer = Extract<LegalAction, { kind: 'remove-counters' }>

/** Counters picked to come off, how many of each kind by object: keyed
 * `${object}|${kind}`. */
export type CounterPicks = Readonly<Record<string, number>>

const sumOf = (picks: CounterPicks): number => Object.values(picks).reduce((n, c) => n + c, 0)
/** The picks off `ids`, or, not `on` them, the rest. */
const picksOn = (picks: CounterPicks, ids: readonly ObjectId[], on = true): CounterPicks =>
  Object.fromEntries(Object.entries(picks).filter(([key]) => ids.some((id) => key.startsWith(`${id}|`)) === on))

/** How many counters come off the permanents a tile stands for (`ids`). */
export const countersOff = (picks: CounterPicks, ids: readonly ObjectId[]): number => sumOf(picksOn(picks, ids))

/** One more counter off `id`, of its first kind with room left: within the
 * offer's `max`, its `perObject` and, for `single`, only this permanent's
 * (another's picks give way). `null` with no room on it. */
function oneMoreOff(offer: RemoveCountersOffer, picks: CounterPicks, id: ObjectId): CounterPicks | null {
  const entry = offer.eligible.find((e) => e.object === id)
  if (entry === undefined) return null
  const base = offer.single === true ? picksOn(picks, [id]) : picks
  const kind = Object.entries(entry.counters).find(([k, has]) => (base[`${id}|${k}`] ?? 0) < has)?.[0]
  if (kind === undefined || sumOf(base) >= offer.max) return null
  if (offer.perObject !== undefined && countersOff(base, [id]) >= offer.perObject) return null
  return { ...base, [`${id}|${kind}`]: (base[`${id}|${kind}`] ?? 0) + 1 }
}

/**
 * A click on a tile while choosing counters to remove: one more comes off it,
 * from the first of its permanents with room. With no room left on any, the
 * tile's picks are cleared, so a last click undoes.
 */
export function clickCounters(offer: RemoveCountersOffer, picks: CounterPicks, ids: readonly ObjectId[]): CounterPicks {
  const before = countersOff(picks, ids)
  for (const id of ids) {
    const more = oneMoreOff(offer, picks, id)
    // All from one permanent: moving on to the tile's next is no more.
    if (more !== null && countersOff(more, ids) > before) return more
  }
  return picksOn(picks, ids, false)
}
