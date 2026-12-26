import { describe, expect, it } from 'vitest'
import { gamePageWidth } from './phonePage.ts'

describe('gamePageWidth', () => {
  it("lays a phone's game out as wide as a desktop's", () => {
    const upright = { innerWidth: 390, innerHeight: 664, screenWidth: 390, screenHeight: 844, landscape: false }
    expect(gamePageWidth(upright)).toBe(980)
    // The same once it is laid out so.
    expect(gamePageWidth({ ...upright, innerWidth: 980, innerHeight: 1668 })).toBe(980)
  })
  it('gives the board height enough on its side, whichever way the screen is reported', () => {
    const side = { innerWidth: 750, innerHeight: 342, screenWidth: 390, screenHeight: 844, landscape: true }
    expect(gamePageWidth(side)).toBe(1404)
    expect(gamePageWidth({ ...side, screenWidth: 844, screenHeight: 390 })).toBe(1404)
    expect(gamePageWidth({ ...side, innerWidth: 1404, innerHeight: 640 })).toBe(1404)
    expect(gamePageWidth({ ...side, innerHeight: 200 })).toBe(1500)
  })
  it("leaves a tablet, and a screen that doesn't say its size, alone", () => {
    expect(gamePageWidth({ innerWidth: 768, innerHeight: 1024, screenWidth: 768, screenHeight: 1024, landscape: false })).toBeNull()
    expect(gamePageWidth({ innerWidth: 390, innerHeight: 664, screenWidth: 0, screenHeight: 0, landscape: false })).toBeNull()
  })
})
