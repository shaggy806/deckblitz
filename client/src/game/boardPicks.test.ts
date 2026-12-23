import { describe, expect, it } from 'vitest'
import type { LegalAction, ObjectId } from 'engine/client'
import { brushTile, clickCounters, clickTile, countersOff, pickedOnTile, timeBadge } from './boardPicks.ts'
import type { BoardPicks, CounterPicks, TimePicks } from './boardPicks.ts'

const id = (n: number) => `obj-${n}` as ObjectId

/** Three tapped Islands the board folds into one tile, and a Forest. */
const islands = [id(1), id(2), id(3)]
const forest = id(9)

const board = (over: Partial<BoardPicks> = {}): BoardPicks => ({
  offered: [...islands, forest],
  most: 2,
  picks: [],
  ...over,
})

/** `clicks` clicks on the tile `ids`, with what it says after each. */
const clicking = (start: BoardPicks, ids: readonly ObjectId[], clicks: number): string[] => {
  let now = start
  return Array.from({ length: clicks }, () => {
    const click = clickTile(now, ids)
    if (click === null || 'stack' in click) return 'no pick'
    now = { ...now, picks: click.picks }
    const { taken, of } = pickedOnTile(now, ids)
    return `${taken}/${of}`
  })
}

describe('picks on a tile standing for several permanents', () => {
  it('counts whichever of them are picked, not only the first', () => {
    expect(pickedOnTile(board({ picks: [id(2)] }), islands)).toEqual({ of: 3, taken: 1, open: true })
    expect(pickedOnTile(board({ picks: [id(2), id(3)] }), islands)).toEqual({ of: 3, taken: 2, open: true })
    expect(pickedOnTile(board({ picks: [forest] }), islands)).toEqual({ of: 3, taken: 0, open: true })
    expect(pickedOnTile(board({ most: 3, picks: islands }), islands)).toEqual({ of: 3, taken: 3, open: false })
  })

  it("counts a token stack's tokens, and leaves out what can't be picked", () => {
    const copies = { [id(1)]: 9 }
    expect(pickedOnTile(board({ copies, picks: [id(1), id(1), id(2)] }), [id(1), id(2)])).toEqual({ of: 10, taken: 3, open: true })
    expect(pickedOnTile(board({ offered: [id(2)] }), islands)).toEqual({ of: 1, taken: 0, open: true })
    expect(pickedOnTile(board({ offered: [forest] }), islands)).toEqual({ of: 0, taken: 0, open: false })
  })

  it('takes one more a click up to the most there may be, then none (Snap\'s "up to two lands")', () => {
    expect(clicking(board(), islands, 4)).toEqual(['1/3', '2/3', '0/3', '1/3'])
  })

  it('undoes a choice of one with a second click, rather than moving it to the tile\'s next', () => {
    expect(clicking(board({ most: 1 }), islands, 3)).toEqual(['1/3', '0/3', '1/3'])
  })

  it('takes them all back once every one is picked', () => {
    expect(clicking(board({ most: 6 }), islands, 4)).toEqual(['1/3', '2/3', '3/3', '0/3'])
  })

  it('toggles a tile of one, and swaps the oldest pick out for another tile\'s', () => {
    expect(clicking(board(), [forest], 2)).toEqual(['1/1', '0/1'])
    expect(clickTile(board({ picks: [forest, id(1)] }), [id(4)])).toBeNull()
    const full = board({ offered: [...islands, forest, id(4)], picks: [forest, id(1)] })
    expect(clickTile(full, [id(4)])).toEqual({ picks: [id(1), id(4)] })
  })

  it('refuses one past the most where the picks are capped (convoke), its own tile still taking back', () => {
    const paid = board({ picks: [id(1), id(2)], capped: true })
    expect(pickedOnTile(paid, [forest]).open).toBe(false)
    expect(clickTile(paid, [forest])).toEqual({ picks: [id(1), id(2)] })
    expect(clickTile(paid, islands)).toEqual({ picks: [] })
  })

  it("keeps only the picks a new one can sit beside, and undoes a tile whose own can't (different names)", () => {
    // No two of the Islands together.
    const names = board({ most: 3, beside: (picks, next) => picks.filter((x) => !(islands.includes(x) && islands.includes(next))) })
    expect(clickTile({ ...names, picks: [forest, id(1)] }, islands)).toEqual({ picks: [forest] })
    expect(clickTile({ ...names, picks: [forest] }, islands)).toEqual({ picks: [forest, id(1)] })
  })

  it("asks how many of a token stack, and picks the tile's loose tokens one a click", () => {
    const stacked = board({ copies: { [id(1)]: 9 }, most: 5 })
    expect(clickTile(stacked, islands)).toEqual({ stack: id(1) })
    expect(clickTile({ ...stacked, picks: [id(1), id(1)] }, islands)).toEqual({ picks: [id(1), id(1), id(2)] })
    // Every member picked from: the stack's menu again, where None is an answer.
    expect(clickTile({ ...stacked, picks: [id(1), id(2), id(3)] }, islands)).toEqual({ stack: id(1) })
  })

  it('has nothing to do with a tile none of which is offered', () => {
    expect(clickTile(board({ offered: [forest] }), islands)).toBeNull()
  })
})

describe('time counters put on and taken off a tile standing for several permanents', () => {
  const click = (picks: TimePicks, brush: 1 | -1): TimePicks => brushTile(picks, islands, brush)

  it('gives each of them one in turn, then leaves them all alone', () => {
    const one = click({ [forest]: -1 }, 1)
    expect(one).toEqual({ [forest]: -1, [id(1)]: 1 })
    const three = click(click(one, 1), 1)
    expect(three).toEqual({ [forest]: -1, [id(1)]: 1, [id(2)]: 1, [id(3)]: 1 })
    expect(click(three, 1)).toEqual({ [forest]: -1 })
  })

  it('takes one left alone before turning one the other way', () => {
    const both = click(click({}, 1), -1)
    expect(both).toEqual({ [id(1)]: 1, [id(2)]: -1 })
    expect(click(both, 1)).toEqual({ [id(1)]: 1, [id(2)]: -1, [id(3)]: 1 })
    expect(click(click(both, 1), 1)).toEqual({ [id(1)]: 1, [id(2)]: 1, [id(3)]: 1 })
  })

  it('goes one way, the other, and back to neither for a permanent with a tile of its own', () => {
    expect(brushTile({}, [forest], 1)).toEqual({ [forest]: 1 })
    expect(brushTile({ [forest]: 1 }, [forest], -1)).toEqual({ [forest]: -1 })
    expect(brushTile({ [forest]: -1 }, [forest], -1)).toEqual({})
  })

  it('says how many go which way', () => {
    expect(timeBadge(0, 0, 3)).toBeNull()
    expect(timeBadge(1, 0, 1)).toBe('+1 time')
    expect(timeBadge(0, 1, 1)).toBe('−1 time')
    expect(timeBadge(2, 0, 3)).toBe('+1 time 2/3')
    expect(timeBadge(1, 2, 3)).toBe('+1: 1 · −1: 2')
  })
})

describe('counters taken off a tile standing for several permanents', () => {
  type Offer = Extract<LegalAction, { kind: 'remove-counters' }>
  const offer = (counters: Record<string, number>, more: Partial<Offer> = {}): Offer =>
    ({
      kind: 'remove-counters',
      prompt: 'Remove counters',
      eligible: [...islands, forest].map((object) => ({ object, counters, controller: 'alice' })),
      min: 1,
      max: 3,
      ...more,
    }) as unknown as Offer
  /** How many are off the Islands' tile after each of `clicks` clicks on it. */
  const clicking = (of: Offer, clicks: number, from: CounterPicks = {}): number[] => {
    let picks = from
    return Array.from({ length: clicks }, () => {
      picks = clickCounters(of, picks, islands)
      return countersOff(picks, islands)
    })
  }

  it('goes on to the next permanent once one has none left, then takes them all back', () => {
    expect(clicking(offer({ '+1/+1': 1 }), 5)).toEqual([1, 2, 3, 0, 1])
    expect(clicking(offer({ '+1/+1': 1 }, { max: 2 }), 3)).toEqual([1, 2, 0])
  })

  it('takes several off one before the next, every kind it has', () => {
    const twoKinds = offer({ '+1/+1': 1, charge: 1 }, { max: 6 })
    expect(clickCounters(twoKinds, { [`${id(1)}|+1/+1`]: 1 }, islands)).toEqual({ [`${id(1)}|+1/+1`]: 1, [`${id(1)}|charge`]: 1 })
    expect(clicking(twoKinds, 7)).toEqual([1, 2, 3, 4, 5, 6, 0])
  })

  it('keeps to one permanent where they must all come from one, its own picks giving way to another tile', () => {
    const single = offer({ charge: 2 }, { single: true })
    expect(clicking(single, 3)).toEqual([1, 2, 0])
    expect(clickCounters(single, { [`${id(1)}|charge`]: 2 }, [forest])).toEqual({ [`${forest}|charge`]: 1 })
  })

  it('takes no more off each than the offer lets it', () => {
    expect(clicking(offer({ loyalty: 4 }, { perObject: 1, max: 9 }), 4)).toEqual([1, 2, 3, 0])
  })

  it('leaves another tile\'s alone, and has no room past the most', () => {
    const others = { [`${forest}|+1/+1`]: 3 }
    expect(clickCounters(offer({ '+1/+1': 3 }), others, islands)).toEqual(others)
    expect(clicking(offer({ '+1/+1': 3 }, { max: 4 }), 2, others)).toEqual([1, 0])
  })
})
