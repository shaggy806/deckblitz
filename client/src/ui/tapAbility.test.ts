import { describe, expect, it } from 'vitest'
import { hasTapAbility, isTapAbilityLine } from './tapAbility.ts'

describe('hasTapAbility', () => {
  const card = (text: string, types: string[] = ['artifact']) => ({ text, types: types as never, counters: {} })

  it('finds a {T} ability anywhere in the text', () => {
    expect(hasTapAbility(card('{T}: Add {C}{C}.'))).toBe(true)
    expect(hasTapAbility(card('Flying\n{1}, {T}, Sacrifice a creature: Draw a card.', ['creature']))).toBe(true)
    expect(hasTapAbility(card('Exhaust — {T}: Untap target land.', ['creature']))).toBe(true)
  })

  it("doesn't count an ability given to something else, or reminder text", () => {
    expect(isTapAbilityLine('Equipped creature has "{T}: This creature deals 1 damage to any target."')).toBe(false)
    expect(isTapAbilityLine('Crew 1 (Tap any number of creatures you control with total power 1 or more: This Vehicle becomes an artifact creature until end of turn.)')).toBe(false)
    expect(hasTapAbility(card('Equipped creature gets +2/+0.\nEquip {1}'))).toBe(false)
  })

  // A bug report, 2026-11-30: Hearthhull wore the tap symbol with no charge
  // counters, its {T} ability being in the 2+ striation (rule 721.2a).
  it("doesn't count a station striation it hasn't reached", () => {
    const hearthhull = (charge: number) => ({
      types: ['artifact'] as never,
      counters: charge > 0 ? { charge } : ({} as Record<string, number>),
      text:
        'Station (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. ' +
        "Station only as a sorcery. It's an artifact creature at 8+.)\n" +
        '2+ | {1}, {T}, Sacrifice a land: Draw two cards. You may play an additional land this turn.\n' +
        '8+ | Flying, vigilance, haste\nWhenever you sacrifice a land, each opponent loses 2 life.',
    })
    expect(hasTapAbility(hearthhull(0))).toBe(false)
    expect(hasTapAbility(hearthhull(1))).toBe(false)
    expect(hasTapAbility(hearthhull(2))).toBe(true)
    expect(hasTapAbility(hearthhull(9))).toBe(true)
    // A {T} ability printed above the first symbol it has at any count.
    const diamond = { types: ['artifact'] as never, counters: {}, text: '{T}: Add one mana of any color.\nStation\n6+ | Flying, vigilance' }
    expect(hasTapAbility(diamond)).toBe(true)
  })

  it("doesn't count a level band it isn't in (rule 711.2a)", () => {
    const joraga = (level: number) => ({
      types: ['creature'] as never,
      counters: level > 0 ? { level } : ({} as Record<string, number>),
      text:
        'Level up {1}{G} ({1}{G}: Put a level counter on this. Level up only as a sorcery.)\n' +
        'LEVEL 1-4\n1/2\n{T}: Add {G}{G}.\nLEVEL 5+\n1/4\nElves you control have "{T}: Add {G}{G}."',
    })
    expect(hasTapAbility(joraga(0))).toBe(false)
    expect(hasTapAbility(joraga(1))).toBe(true)
    expect(hasTapAbility(joraga(4))).toBe(true)
    expect(hasTapAbility(joraga(5))).toBe(false)
  })

  it("doesn't count a class level it hasn't gained (rule 716.2a)", () => {
    const cls = (classLevel: number) => ({
      types: ['enchantment'] as never,
      counters: {},
      classLevel,
      text: '(Gain the next level as a sorcery to add its ability.)\nFlying\n{1}{R}: Level 2\n{T}: Draw a card.\n{4}{R}: Level 3\nTrample',
    })
    expect(hasTapAbility(cls(1))).toBe(false)
    expect(hasTapAbility(cls(2))).toBe(true)
    expect(hasTapAbility(cls(3))).toBe(true)
  })

  it('counts a max speed ability only at max speed (rule 702.178a)', () => {
    const heavy = {
      types: ['creature'] as never,
      counters: {},
      text: 'Start your engines!\nMax speed — {T}: Add {R} for each Goblin you control.',
    }
    expect(hasTapAbility(heavy, null)).toBe(false)
    expect(hasTapAbility(heavy, 3)).toBe(false)
    expect(hasTapAbility(heavy, 4)).toBe(true)
  })

  it('leaves lands out', () => {
    expect(hasTapAbility(card('{T}: Add {G}.', ['land']))).toBe(false)
    expect(hasTapAbility(card('{T}: Add {C}.\n{2}, {T}: Draw a card.', ['artifact', 'land']))).toBe(false)
  })
})
