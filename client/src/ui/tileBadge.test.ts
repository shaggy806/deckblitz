import { describe, expect, it } from 'vitest'
import { attacking, blocking, damageTo, hoverBadge, inBand, picked, saying, someAttacking, someBlocking, toAttack } from './tileBadge.ts'

describe('a tile\'s badge', () => {
  it('is short on the tile and in words on its hover card', () => {
    expect(attacking('Bob')).toEqual({ mark: '⚔ Bob', says: 'Attacking Bob' })
    expect(attacking('Bob', true)).toEqual({ mark: '⚔ Bob · banded', says: 'Attacking Bob, in a band' })
    expect(someAttacking(2, 5)).toEqual({ mark: '⚔ 2/5', says: '2 of 5 attacking' })
    expect(inBand(toAttack(1, 1), 2)).toEqual({ mark: '⚔ ? · band 2', says: 'Picked to attack: choose whom, in band 2' })
    expect(blocking('Craw Wurm', 1)).toEqual({ mark: '\u{1F6E1} Craw Wurm +1', says: 'Blocking Craw Wurm and 1 more' })
    expect(someBlocking(1, 3).says).toBe('1 of 3 blocking')
    expect(picked('☠', 1, 4)).toEqual({ mark: '☠ 1/4', says: '1 of 4 chosen' })
    expect(damageTo(3, true)).toEqual({ mark: '3 dmg ☠', says: '3 damage, enough to destroy it' })
  })
})

describe('hoverBadge', () => {
  it('has the stack count (the user, 2026-12-31), then the rest of the top row', () => {
    expect(hoverBadge(5, 0, null, false)).toBe('×5')
    expect(hoverBadge(5, 2, attacking('Bob'), true)).toBe('×5 · Attacking Bob · 2 of 5 blocked · Tapped')
    expect(hoverBadge(null, 0, saying('Commander'), false)).toBe('Commander')
  })

  it('says nothing of a tile with none', () => {
    expect(hoverBadge(null, 0, null, false)).toBeNull()
    expect(hoverBadge(1, 0, null, false)).toBeNull()
  })
})
