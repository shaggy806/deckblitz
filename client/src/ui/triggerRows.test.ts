import { describe, expect, it } from 'vitest'
import type { TriggerOrderEntry } from 'engine/client'
import { triggerRows } from './triggerRows.ts'

const entry = (cardName: string, ability: string | undefined, copies = 1): TriggerOrderEntry =>
  ({ source: cardName as TriggerOrderEntry['source'], cardName, text: '', copies, ...(ability ? { ability } : {}) })

describe('the trigger-order rows', () => {
  it("makes one row of one ability's triggers from several sources, at its first place", () => {
    const rows = triggerRows([entry('Soul Warden', 'sw'), entry('Impact Tremors', 'it'), entry('Soul Warden', 'sw', 3)])
    expect(rows.map((r) => [r.entry.cardName, r.indices, r.count])).toEqual([
      ['Soul Warden', [0, 2], 4],
      ['Impact Tremors', [1], 1],
    ])
  })

  it('keeps entries without an ability key (a game saved before it) apart', () => {
    expect(triggerRows([entry('Soul Warden', undefined), entry('Soul Warden', undefined)])).toHaveLength(2)
  })

  it('answers with every index once', () => {
    const triggers = [entry('A', 'a'), entry('B', 'b'), entry('A', 'a'), entry('C', 'c'), entry('B', 'b')]
    const order = triggerRows(triggers).flatMap((r) => r.indices)
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4])
  })
})
