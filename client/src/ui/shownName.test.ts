import { describe, expect, it } from 'vitest'
import type { ObjectId, PlayerView, VisibleObject } from 'engine/client'
import { groupBlockers } from '../game/damageAssignment.ts'
import type { AssignDamageOffer } from '../game/damageAssignment.ts'
import { namesOn, shownName } from './shownName.ts'

const obj = (over: Partial<VisibleObject>): VisibleObject =>
  ({
    id: 'obj-1',
    cardName: 'Clone',
    faceName: 'Clone',
    copyOf: null,
    power: 4,
    toughness: 4,
    counters: {},
    keywords: [],
    attachedTo: null,
    ...over,
  }) as unknown as VisibleObject

const clone = obj({ copyOf: 'Serra Angel' })

describe('what the page calls an object', () => {
  it('calls a copy by what it copies, as its tile does', () => {
    expect(shownName(clone)).toBe('Serra Angel')
    // …and a renamed one by its new name (Lazav's "except its name is …").
    expect(shownName(obj({ copyOf: 'Serra Angel', name: 'Lazav, the Multifarious' }))).toBe('Lazav, the Multifarious')
  })

  it("calls a double-faced card by the face that's up", () => {
    expect(shownName(obj({ cardName: 'Delver of Secrets', faceName: 'Insectile Aberration' }))).toBe('Insectile Aberration')
  })

  it('calls a face-down permanent what its viewer may know of it', () => {
    const down = (card?: string) =>
      obj({ cardName: 'Face-Down Creature', faceName: 'Face-Down Creature', faceDown: { kind: 'manifest', ...(card ? { card } : {}) } })
    expect(shownName(down())).toBe('Face-down (manifested)')
    expect(shownName(down('Forest'))).toBe('Manifested: Forest')
  })

  it('calls a Room by its unlocked doors', () => {
    const doors = (left: boolean, right: boolean) =>
      obj({
        cardName: 'Unholy Annex // Ritual Chamber',
        faceName: 'Unholy Annex // Ritual Chamber',
        doors: [
          { door: 'left', name: 'Unholy Annex', manaCost: null, text: '', unlocked: left },
          { door: 'right', name: 'Ritual Chamber', manaCost: null, text: '', unlocked: right },
        ],
      })
    expect(shownName(doors(true, false))).toBe('Unholy Annex')
    expect(shownName(doors(false, false))).toBe('Unholy Annex // Ritual Chamber')
  })

  it('names a token whose maker set its size by the size it has', () => {
    const token = obj({ cardName: 'X/X Dinosaur Token (Trample)', faceName: 'X/X Dinosaur Token (Trample)', power: 7, toughness: 5 })
    expect(shownName(token)).toBe('7/5 Dinosaur Token (Trample)')
  })
})

describe('names by id', () => {
  const view = { objects: { 'obj-1': clone }, zones: { stack: [] }, emblems: [] } as unknown as PlayerView
  const nameOf = namesOn(view, (id) => `elsewhere ${id}`)

  it("reads the board it's given, a stack's member as its stack, and asks elsewhere for the rest", () => {
    expect(nameOf('obj-1' as ObjectId)).toBe('Serra Angel')
    expect(nameOf('obj-1#3' as ObjectId)).toBe('Serra Angel')
    expect(nameOf('obj-2' as ObjectId)).toBe('elsewhere obj-2')
  })

  it('names a blocker in the damage bar as its tile does', () => {
    const offer = { kind: 'assign-combat-damage', attacker: 'obj-9', blockers: ['obj-1'], lethal: [4], power: 5 } as unknown as AssignDamageOffer
    const board = { ...view, zones: { battlefield: ['obj-1'], stack: [] } } as unknown as PlayerView
    expect(groupBlockers(offer, board)[0].label).toBe('Serra Angel')
  })
})
