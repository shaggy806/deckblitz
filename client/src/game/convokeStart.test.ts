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
  maxGeneric: 0,
  maxCreatures: 7,
  xProof: { atX: 4, genericPerX: 1, payments: ids.map(generic) },
} as unknown as ConvokeOffer

describe('convokeStart', () => {
  it('starts from the payment proved for the X chosen', () => {
    expect(convokeStart(chord, { x: 4, targets: 0, delved: 0 })).toEqual({ picks: ids, most: 7, manaPays: true })
    expect(convokeStart(chord, { x: 2, targets: 0, delved: 0 })).toEqual({ picks: ids.slice(0, 2), most: 5, manaPays: true })
  })

  it('starts from the payment for as many as are given up, where each makes the spell cheaper', () => {
    // Rottenmouth Viper ({5}{B}, {1} less for each permanent sacrificed) with a Swamp: three creatures beside two given up.
    const viper = {
      candidates: ids,
      proof: ids.slice(0, 3).map(generic),
      manaAffordable: false,
      maxGeneric: 5,
      maxCreatures: 6,
      xProof: { atX: 2, genericPerX: -1, payments: ids.slice(0, 3).map(generic) },
    } as unknown as ConvokeOffer
    expect(convokeStart(viper, { x: 2, targets: 0, delved: 0 })).toEqual({ picks: ids.slice(0, 3), most: 4, manaPays: false })
    expect(convokeStart(viper, { x: 4, targets: 0, delved: 0 })).toEqual({ picks: ids.slice(0, 1), most: 2, manaPays: false })
    expect(convokeStart(viper, { x: 5, targets: 0, delved: 0 })).toEqual({ picks: [], most: 1, manaPays: true })
  })

  it('starts from the payment for as many targets as were chosen, where the cost turns on them', () => {
    // Fireball with two lands and two artifacts under Inspiring Statuary: {R} and three more, on X or on targets past the first.
    const fireball = {
      ...chord,
      proof: ids.slice(0, 2).map(generic),
      manaAffordable: false,
      maxGeneric: 3,
      maxCreatures: 3,
      xProof: {
        atX: 0,
        genericPerX: 1,
        payments: ids.slice(0, 2).map(generic),
        byTargetCount: { 1: { atX: 3, payments: ids.slice(0, 2).map(generic) }, 4: { atX: 0, payments: ids.slice(0, 2).map(generic) } },
      },
    } as unknown as ConvokeOffer
    expect(convokeStart(fireball, { x: 3, targets: 1, delved: 0 })).toEqual({ picks: ids.slice(0, 2), most: 3, manaPays: false })
    expect(convokeStart(fireball, { x: 1, targets: 1, delved: 0 })).toEqual({ picks: [], most: 1, manaPays: true })
    expect(convokeStart(fireball, { x: 0, targets: 1, delved: 0 })).toEqual({ picks: [], most: 0, manaPays: true })
    expect(convokeStart(fireball, { x: 0, targets: 4, delved: 0 })).toEqual({ picks: ids.slice(0, 2), most: 3, manaPays: false })
  })

  it('starts from the payment proved for the modes chosen, where they add to the cost (spree)', () => {
    const steps = {
      candidates: ids,
      proof: [],
      manaAffordable: true,
      maxGeneric: 0,
      maxCreatures: 0,
      byModes: { '1': { proof: [], maxCreatures: 1 }, '0,2': { proof: ids.slice(0, 2).map(generic), maxCreatures: 4 } },
    } as unknown as ConvokeOffer
    expect(convokeStart(steps, { targets: 0, delved: 0, modes: [2, 0] })).toEqual({ picks: ids.slice(0, 2), most: 4, manaPays: false })
    expect(convokeStart(steps, { targets: 0, delved: 0, modes: [1] })).toEqual({ picks: [], most: 1, manaPays: true })
  })

  it('starts with nobody where mana pays, and offers no more than the cost has room for', () => {
    expect(convokeStart(chord, { x: 0, targets: 0, delved: 0 })).toEqual({ picks: [], most: 3, manaPays: true })
  })

  it('leaves a spell with no X as it was, less what delve paid', () => {
    const spell = { candidates: ids, proof: [generic(ids[0])], manaAffordable: false, maxCreatures: 6 } as unknown as ConvokeOffer
    expect(convokeStart(spell, { targets: 0, delved: 0 })).toEqual({ picks: [ids[0]], most: 6, manaPays: false })
    expect(convokeStart(spell, { targets: 0, delved: 2 })).toEqual({ picks: [ids[0]], most: 4, manaPays: false })
    expect(convokeStart({ ...spell, manaAffordable: true }, { targets: 0, delved: 0 })).toEqual({ picks: [], most: 6, manaPays: true })
  })
})
