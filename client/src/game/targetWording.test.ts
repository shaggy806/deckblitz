import { describe, expect, it } from 'vitest'
import { describeTargetSpec } from 'engine/client'
import { targetLabelFor, targetPhrase, withSeatNames } from './targetWording.ts'

describe('targetLabelFor', () => {
  it("names the controller's graveyard to the opponent choosing (Mausoleum Turnkey)", () => {
    const label = describeTargetSpec({ kind: 'card-in-graveyard', whose: 'you', filter: { type: 'creature' } })
    expect(label).toContain('your graveyard')
    expect(targetLabelFor(label, 'Alice')).toBe(label.replace('your graveyard', "Alice's graveyard"))
  })

  it('retells what the controller controls, owns and opposes', () => {
    expect(targetLabelFor('creature you control', 'Alice')).toBe('creature Alice controls')
    expect(targetLabelFor("creature you don't control", 'Alice')).toBe("creature Alice doesn't control")
    expect(targetLabelFor('permanent you own', 'Alice')).toBe('permanent Alice owns')
    expect(targetLabelFor('creature an opponent controls', 'Alice')).toBe("creature Alice's opponent controls")
    expect(targetLabelFor("card in an opponent's graveyard", 'Alice')).toBe("card in Alice's opponent's graveyard")
    expect(targetLabelFor('opponent', 'Alice')).toBe('opponent of Alice')
    expect(targetLabelFor('player or opponent', 'Alice')).toBe('player or opponent of Alice')
    expect(targetLabelFor('opponent with more life than you', 'Alice')).toBe('opponent of Alice with more life than Alice')
  })

  it('leaves a label that names nobody alone', () => {
    expect(targetLabelFor('any target', 'Alice')).toBe('any target')
    expect(targetLabelFor('opponent of the active player with more life than them', 'Alice')).toBe(
      'opponent of the active player with more life than them',
    )
  })
})

describe('withSeatNames', () => {
  const order = ['alice', 'bob', 'carol', 'dave']
  const name = (p: string) => p[0]!.toUpperCase() + p.slice(1)

  it('names the seats the engine counts, from the controller round the table', () => {
    expect(withSeatNames('permanent the next opponent controls', order, 'carol', name)).toBe('permanent Dave controls')
    expect(withSeatNames("card in the opponent 2 seats on's graveyard", order, 'carol', name)).toBe(
      "card in Alice's graveyard",
    )
    expect(withSeatNames("the next opponent's graveyard", order, 'dave', name)).toBe("Alice's graveyard")
  })

  it('leaves what it cannot place as it was', () => {
    expect(withSeatNames('permanent the opponent 5 seats on controls', order, 'alice', name)).toBe(
      'permanent the opponent 5 seats on controls',
    )
    expect(withSeatNames('the next opponent', order, 'nobody', name)).toBe('the next opponent')
    expect(withSeatNames('creature you control', order, 'alice', name)).toBe('creature you control')
  })
})

describe('targetPhrase', () => {
  it("words a slot as the cards do: 'target player', 'another target creature'", () => {
    expect(targetPhrase('player')).toBe('target player')
    expect(targetPhrase('creature you control')).toBe('target creature you control')
    expect(targetPhrase('another creature')).toBe('another target creature')
    expect(targetPhrase(describeTargetSpec({ kind: 'other', of: 'any-target' }))).toBe('any other target')
  })

  it("says 'up to one' for an optional slot, and leaves counted or 'any' slots alone", () => {
    expect(targetPhrase('artifact or enchantment (optional)')).toBe('up to one target artifact or enchantment')
    expect(targetPhrase('any target')).toBe('any target')
    expect(targetPhrase('up to 3 targets')).toBe('up to 3 targets')
    expect(targetPhrase('1 target')).toBe('1 target')
  })
})
