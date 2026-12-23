import { describe, expect, it } from 'vitest'
import type { CardDefinition } from 'engine/client'
import { cardSearchText, matchesTerms, otherSidesOf, searchHaystack, searchTerms } from './search.ts'

const atraxa = "atraxa, praetors' voice \n legendary creature — phyrexian angel horror \n flying, vigilance, deathtouch, lifelink"
const dragon = 'shivan dragon \n creature — dragon \n flying\n{r}: this creature gets +1/+0 until end of turn.'

describe('searchTerms', () => {
  it('splits a query into its words, lowercased', () => {
    expect(searchTerms('  Flying   Dragon ')).toEqual(['flying', 'dragon'])
    expect(searchTerms('')).toEqual([])
  })

  it('keeps a quoted phrase whole, closed or not', () => {
    expect(searchTerms('dragon "until end of turn"')).toEqual(['dragon', 'until end of turn'])
    expect(searchTerms('"draw a card')).toEqual(['draw a card'])
    expect(searchTerms('""')).toEqual([])
  })
})

describe('matchesTerms', () => {
  const finds = (haystack: string, query: string) => matchesTerms(haystack, searchTerms(query))

  it('finds a card by words in any order, across name, type and text', () => {
    expect(finds(atraxa, 'atraxa praetors')).toBe(true)
    expect(finds(dragon, 'flying dragon')).toBe(true)
    expect(finds(dragon, 'dragon flying')).toBe(true)
    expect(finds(atraxa, 'flying dragon')).toBe(false)
  })

  it('needs a quoted phrase as written', () => {
    expect(finds(dragon, '"end of turn"')).toBe(true)
    expect(finds(dragon, '"turn of end"')).toBe(false)
  })

  it('matches everything on an empty query', () => {
    expect(finds(dragon, '')).toBe(true)
  })
})

describe('searchHaystack', () => {
  const finds = (haystack: string, query: string) => matchesTerms(haystack, searchTerms(query))
  const ice = searchHaystack(['Fire // Ice', 'Instant // Instant', 'Tap target permanent.\nDraw a card.', null, ''])

  it('lowercases and finds a quoted phrase across a line break in one field', () => {
    expect(finds(ice, '"tap target permanent. draw a card"')).toBe(true)
  })

  it("never runs a phrase from one field into the next", () => {
    expect(finds(ice, '"instant tap"')).toBe(false)
    expect(finds(ice, '"ice instant"')).toBe(false)
    expect(finds(ice, 'ice instant')).toBe(true)
  })
})

// The deck builder's search read a card's subtypes and its front's text and no
// more: "legendary dragon" listed 10 cards there and 195 in the library.
describe("a card's searchable text", () => {
  const def = (over: Partial<CardDefinition>): CardDefinition =>
    ({ supertypes: [], types: ['creature'], subtypes: [], text: '', faces: null, split: false, prepareSpell: null, ...over }) as unknown as CardDefinition
  const cards = [
    def({
      name: 'Atarka, World Render',
      supertypes: ['legendary'],
      subtypes: ['Dragon'],
      text: 'Flying, trample\nWhenever a Dragon you control attacks, it gains double strike until end of turn.',
    }),
    def({ name: 'Shivan Dragon', subtypes: ['Dragon'], text: 'Flying\n{R}: This creature gets +1/+0 until end of turn.' }),
    def({
      name: 'Delver of Secrets',
      subtypes: ['Human', 'Wizard'],
      faces: ['Delver of Secrets', 'Insectile Aberration'],
      text: 'At the beginning of your upkeep, look at the top card of your library. You may reveal that card. If an instant or sorcery card is revealed this way, transform this creature.',
    }),
    def({ name: 'Brazen Borrower', subtypes: ['Faerie', 'Rogue'], faces: ['Brazen Borrower', 'Petty Theft'], text: 'Flash\nFlying' }),
    def({ name: 'Fire // Ice', types: ['instant'], split: true, faces: ['Fire // Ice', 'Fire', 'Ice'], text: 'Fire deals 2 damage divided as you choose among one or two targets.' }),
    def({ name: 'Azusa, Lost but Seeking', supertypes: ['legendary'], subtypes: ['Human', 'Monk'] }),
  ]
  const faces = [
    def({ name: 'Insectile Aberration', subtypes: ['Human', 'Insect'], text: 'Flying' }),
    def({ name: 'Petty Theft', types: ['instant'], subtypes: ['Adventure'], text: "Return target nonland permanent an opponent controls to its owner's hand." }),
    def({ name: 'Fire', types: ['instant'] }),
    def({ name: 'Ice', types: ['instant'] }),
  ]
  const named = (name: string) => [...cards, ...faces].find((c) => c.name === name)
  const search = (query: string): string[] =>
    cards.filter((c) => matchesTerms(cardSearchText(c, otherSidesOf(c, named)), searchTerms(query))).map((c) => c.name)

  it('has the whole type line in it', () => {
    expect(search('legendary dragon')).toEqual(['Atarka, World Render'])
    expect(search('creature faerie')).toEqual(['Brazen Borrower'])
  })

  it("has the other side's name and text in it: a back face, an Adventure", () => {
    expect(search('Insectile Aberration')).toEqual(['Delver of Secrets'])
    expect(search('petty theft')).toEqual(['Brazen Borrower'])
    expect(search('"nonland permanent"')).toEqual(['Brazen Borrower'])
  })

  it('finds a split card by a half, and a card by a name it is printed under', () => {
    expect(search('fire ice')).toEqual(['Fire // Ice'])
    expect(search('princess sarah')).toEqual(['Azusa, Lost but Seeking'])
  })
})
