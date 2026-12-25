import { describe, expect, it, vi } from 'vitest'

import { putVar, recallFit, rememberFit, shrinkToFit } from './textFit.ts'

const fit = { text: 0.6, read: { scale: 0.8, extra: 40 }, type: 1, name: 0.9, box: '100px|60px' }

describe('shrinkToFit', () => {
  it('stops at the first step that fits, and at the floor when none does', () => {
    let drawn = 1
    const set = (scale: number) => {
      drawn = scale
    }
    expect(shrinkToFit(0.45, () => drawn > 0.72, set)).toBe(0.7)
    drawn = 1
    expect(shrinkToFit(0.45, () => true, set)).toBe(0.45)
  })

  it('draws nothing when the text fits as it is', () => {
    const set = vi.fn()
    expect(shrinkToFit(0.45, () => false, set)).toBe(1)
    expect(set).not.toHaveBeenCalled()
  })
})

describe('the fits remembered', () => {
  it('come back by what the card says, and not for another card', () => {
    rememberFit('Wurmcoil Engine', fit)
    expect(recallFit('Wurmcoil Engine')).toEqual(fit)
    expect(recallFit('Craw Wurm')).toBeNull()
  })
})

describe('putVar', () => {
  it('writes only what changes', () => {
    const style = new Map<string, string>()
    const setProperty = vi.fn((k: string, v: string) => void style.set(k, v))
    const removeProperty = vi.fn((k: string) => void style.delete(k))
    const el = { style: { getPropertyValue: (k: string) => style.get(k) ?? '', setProperty, removeProperty } } as unknown as HTMLElement
    putVar(el, '--fit-scale', null)
    expect(removeProperty).not.toHaveBeenCalled()
    putVar(el, '--fit-scale', '0.6')
    putVar(el, '--fit-scale', '0.6')
    expect(setProperty).toHaveBeenCalledTimes(1)
    putVar(el, '--fit-scale', null)
    expect(removeProperty).toHaveBeenCalledTimes(1)
  })
})
