import { describe, expect, it } from 'vitest'
import { bodyText, keywordLine } from './keywordLine.ts'

type Worded = Parameters<typeof keywordLine>[0]
const has = (extra: Partial<Worded> = {}): Worded => ({ keywords: [], toxic: 0, ...extra })

describe('keywordLine', () => {
  it('lists a protection it was given beside its keywords (a bug report, 2026-12-31)', () => {
    expect(keywordLine(has({ protectedFrom: ['Protection from black and from green'] }))).toBe('Protection from black and from green')
    expect(
      keywordLine(has({ keywords: ['flying', 'first-strike'], toxic: 2, protectedFrom: ['Protection from red', 'Hexproof from monocolored'] })),
    ).toBe('Flying, First strike, Protection from red, Hexproof from monocolored, Toxic 2')
  })

  it('is empty for a card with none', () => {
    expect(keywordLine(has())).toBe('')
  })
})

const AKROMA = 'Flying, first strike, vigilance, trample, haste, protection from black and from red'
const akroma: Worded['keywords'] = ['flying', 'first-strike', 'vigilance', 'trample', 'haste']

describe('bodyText', () => {
  it('drops a printed line the bold line says whole, protection included', () => {
    expect(bodyText(has({ keywords: akroma, protectedFrom: ['Protection from black and from red'] }), AKROMA)).toBe('')
    // With a Sword of Feast and Famine: her own two are among the three.
    expect(bodyText(has({ keywords: akroma, protectedFrom: ['Protection from black, from red, and from green'] }), AKROMA)).toBe('')
  })

  it('keeps the part of it the bold line has no word for: a card in a hand', () => {
    expect(bodyText(has({ keywords: akroma }), AKROMA)).toBe('Protection from black and from red')
  })

  it('drops protection printed on a second line, and stops at the first line that says more', () => {
    const inquisitor = has({
      keywords: ['first-strike', 'vigilance'],
      protectedFrom: ['Protection from Vampires, from Werewolves, and from Zombies'],
    })
    expect(bodyText(inquisitor, 'First strike, vigilance\nProtection from Vampires, from Werewolves, and from Zombies')).toBe('')
    const paladin = has({ keywords: ['first-strike'], protectedFrom: ['Protection from red'] })
    expect(bodyText(paladin, 'First strike\nProtection from red\nWhen this creature enters, draw a card.')).toBe(
      'When this creature enters, draw a card.',
    )
    // Keywords further down are a level's, a token's: left alone.
    expect(bodyText(has({ keywords: ['flying'] }), 'Level up {2}\nLEVEL 1-4\n5/5\nFlying')).toBe('Level up {2}\nLEVEL 1-4\n5/5\nFlying')
  })

  it("never cuts a clause out of a sentence that happens to use the bold line's words", () => {
    const rescued = has({ keywords: ['flying'], protectedFrom: ['Protection from each of your opponents'] })
    const text = 'When this creature enters, each of your opponents, in turn order, may draw a card.'
    expect(bodyText(rescued, `Flying\n${text}`)).toBe(text)
    expect(bodyText(rescued, text)).toBe(text)
  })

  it('keeps the line that says how long a protection lasts', () => {
    expect(bodyText(has({ protectedFrom: ['Protection from red'] }), 'Protection from red until end of turn')).toBe(
      'Protection from red until end of turn',
    )
  })

  it("keeps a restatement's other half after a full stop, and any other text whole", () => {
    expect(bodyText(has({ keywords: ['deathtouch', 'lifelink'] }), 'Deathtouch, lifelink. When this dies, create a token.')).toBe(
      'When this dies, create a token.',
    )
    expect(bodyText(has({ toxic: 2 }), 'Toxic 2\nWard {1}')).toBe('Ward {1}')
    expect(bodyText(has(), 'Ward {1}')).toBe('Ward {1}')
  })
})
