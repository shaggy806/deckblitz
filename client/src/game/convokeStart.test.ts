import { describe, expect, it } from 'vitest'
import type { ConvokeOffer, ObjectId } from 'engine/client'
import { convokeStart } from './convokeStart.ts'

const ids = ['elf', 'bear', 'giant', 'wurm'] as ObjectId[]
const generic = (creature: ObjectId) => ({ creature, pays: 'generic' as const })
/** Chord of Calling ({X}{G}{G}{G}) with three Forests and four creatures: X at
 * most 4, the creatures paying all of it. */
const chord = {
  candidates: ids,
  proof: [],
  manaAffordable: true,
  maxCreatures: 7,
  xProof: { atX: 4, genericPerX: 1, payments: ids.map(generic) },
} as unknown as ConvokeOffer

describe('convokeStart', () => {
  it('starts from the payment proved for the X chosen', () => {
    expect(convokeStart(chord, { x: 4, targets: 0, delved: 0 })).toEqual({ picks: ids, most: 7 })
    expect(convokeStart(chord, { x: 2, targets: 0, delved: 0 })).toEqual({ picks: ids.slice(0, 2), most: 5 })
  })

  it('starts with nobody where mana pays, and offers no more than the cost has room for', () => {
    expect(convokeStart(chord, { x: 0, targets: 0, delved: 0 })).toEqual({ picks: [], most: 3 })
  })

  it('leaves a spell with no X as it was, less what delve paid', () => {
    const spell = { candidates: ids, proof: [generic(ids[0])], manaAffordable: false, maxCreatures: 6 } as unknown as ConvokeOffer
    expect(convokeStart(spell, { targets: 0, delved: 0 })).toEqual({ picks: [ids[0]], most: 6 })
    expect(convokeStart(spell, { targets: 0, delved: 2 })).toEqual({ picks: [ids[0]], most: 4 })
    expect(convokeStart({ ...spell, manaAffordable: true }, { targets: 0, delved: 0 })).toEqual({ picks: [], most: 6 })
  })
})
