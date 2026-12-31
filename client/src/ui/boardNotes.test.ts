import { describe, expect, it } from 'vitest'
import type { CardDefinition, VisibleObject } from 'engine/client'
import { boardNotes } from './boardNotes.ts'
import { defToVisible } from './defToVisible.ts'

const bears = (extra: Partial<VisibleObject> = {}): VisibleObject => ({
  ...defToVisible({
    name: 'Grizzly Bears',
    faces: null,
    art: null,
    manaCost: '{1}{G}',
    text: '',
    types: ['creature'],
    supertypes: [],
    subtypes: ['Bear'],
    power: 2,
    toughness: 2,
    loyalty: null,
    keywords: [],
    toxic: 0,
    colors: ['G'],
  } as unknown as CardDefinition),
  ...extra,
})
const bob = { seat: 'seat-b', name: 'Bob' }

describe('boardNotes', () => {
  it('says in words every mark a tile has at its foot (the user, 2026-12-31)', () => {
    const notes = boardNotes(
      { obj: bears({ summoningSick: true, counters: { '+1/+1': 3 } }), goaders: [bob], controlledBy: bob },
      { aimedBy: 'Lightning Bolt', prefs: { level: 2, protect: true } },
    )
    expect(notes.map((n) => n.name)).toEqual([
      'Targeted',
      'Controlled by Bob',
      'Summoning sick',
      'Goaded by Bob',
      'Counters',
      'Resolution priority 2',
      'Protected from auto-pay',
    ])
    expect(notes[0].text).toBe('Lightning Bolt, on the stack, targets it.')
    // Each a box of its own in the column.
    expect(new Set(notes.map((n) => n.key)).size).toBe(notes.length)
  })

  it('has none for a permanent with nothing marked on it', () => {
    expect(boardNotes({ obj: bears(), goaders: [] }, { prefs: { level: 0, protect: false } })).toEqual([])
  })
})
