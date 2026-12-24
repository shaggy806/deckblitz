import { describe, expect, it } from 'vitest'
import type { ObjectId, PlayerView } from 'engine/client'
import { keptDraft } from './combatDraft.ts'
import type { CombatDraft } from './combatDraft.ts'

/** A board waiting for alice's declaration, `stacks` its creatures by how many tokens each is. */
const board = (stacks: Readonly<Record<string, number>>, over: Partial<Record<'kind' | 'player' | 'turn', string | number>> = {}) =>
  ({
    awaiting: over.kind === 'none' ? null : { kind: over.kind ?? 'attackers', player: over.player ?? 'alice' },
    turn: { number: over.turn ?? 3 },
    players: { alice: {}, bob: {}, carol: {} },
    zones: { battlefield: Object.keys(stacks) },
    objects: Object.fromEntries(Object.entries(stacks).map(([id, stackCount]) => [id, { id, stackCount }])),
  }) as unknown as PlayerView

const ids = (...of: string[]) => of as ObjectId[]
const draft = {
  attackAssignments: { bears: 'bob', goblin: 'walker', 'soldiers#0': 'carol', 'soldiers#2': 'carol' },
  attackPicks: ids('elf', 'soldiers#1'),
  attackBands: [ids('bears', 'goblin')],
  blockAssign: {},
  blockExtra: {},
} as unknown as CombatDraft
const all = { bears: 1, goblin: 1, elf: 1, soldiers: 3, walker: 1 }

describe('keptDraft: an attack being built, through the mana made for what it costs', () => {
  it('keeps it while the same declaration waits', () => {
    expect(keptDraft(draft, board(all), board(all))).toEqual(draft)
  })

  it('drops what was sacrificed for the mana: a creature, a token of a stack, the planeswalker attacked', () => {
    expect(keptDraft(draft, board(all), board({ bears: 1, elf: 1, soldiers: 2, walker: 1 }))).toEqual({
      ...draft,
      attackAssignments: { bears: 'bob', 'soldiers#0': 'carol' },
      attackBands: [],
    })
    const left = keptDraft(draft, board(all), board({ bears: 1, goblin: 1, soldiers: 1 }))
    expect(left?.attackAssignments).toEqual({ bears: 'bob' })
    expect(left?.attackPicks).toEqual([])
  })

  it('starts afresh for anything else: another turn, a block, a combat after the attack was made', () => {
    expect(keptDraft(draft, board(all, { turn: 2 }), board(all))).toBeNull()
    expect(keptDraft(draft, board(all), board(all, { kind: 'blockers' }))).toBeNull()
    expect(keptDraft(draft, board(all, { kind: 'none' }), board(all))).toBeNull()
    expect(keptDraft(draft, null, board(all))).toBeNull()
    expect(keptDraft(null, board(all), board(all))).toBeNull()
  })
})
