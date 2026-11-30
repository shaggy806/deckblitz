import { describe, expect, it } from 'vitest'
import type { LegalAction, PaymentPreview } from 'engine/client'
import { PayPreviewCache } from './payPreviewCache.ts'

const cast = (card: string) => ({ kind: 'cast-spell', card }) as unknown as LegalAction
const preview = (source: string): PaymentPreview => ({ sources: [source as PaymentPreview['sources'][number]], fromPool: {} })

describe('the payment preview cache', () => {
  it('asks for an offer once, and keeps its answer until the game changes', () => {
    const cache = new PayPreviewCache()
    const first = cache.request([cast('a')])
    expect(first?.actions).toEqual([cast('a')])
    // Asked again before the answer: nothing more to send.
    expect(cache.request([cast('a')])).toBeNull()
    expect(cache.answer(first!.key, [preview('forest')])).toBe(true)
    expect(cache.get(cast('a'))).toEqual(preview('forest'))
    expect(cache.request([cast('a')])).toBeNull()
    cache.newFrame()
    expect(cache.get(cast('a'))).toBeUndefined()
    expect(cache.request([cast('a')])?.actions).toEqual([cast('a')])
  })

  it('asks for the rest of a hand in one request, leaving out what it has', () => {
    const cache = new PayPreviewCache()
    const hovered = cache.request([cast('a')])
    const rest = cache.request([cast('a'), cast('b'), cast('c'), cast('b')])
    expect(rest?.actions).toEqual([cast('b'), cast('c')])
    cache.answer(rest!.key, [null, preview('island')])
    expect(cache.get(cast('b'))).toBeNull()
    expect(cache.get(cast('c'))).toEqual(preview('island'))
    expect(cache.get(cast('a'))).toBeUndefined()
    expect(hovered).not.toBeNull()
  })

  it('drops an answer to a request made before the game changed', () => {
    const cache = new PayPreviewCache()
    const old = cache.request([cast('a')])
    cache.newFrame()
    expect(cache.answer(old!.key, [preview('forest')])).toBe(false)
    expect(cache.get(cast('a'))).toBeUndefined()
  })
})
