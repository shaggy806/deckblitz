import { useLayoutEffect } from 'react'
import { isTouch } from './touch.ts'

/**
 * How wide the game's page is laid out on a phone.
 *
 * A phone shows the whole desktop board drawn small, every seat at once,
 * and never scrolls (the user, 2026-11-23, of a friend's phone in Chrome's
 * "Desktop site" mode). Laid out as wide as the phone's own screen, about
 * 390px, the top bar ran off its edge with the Game menu on it and a seat
 * showed one column of tiles; on its side a seat's board was cut under its
 * first row. So the page asks for a desktop's width by its viewport tag while
 * a game is up, and `ui/touch.ts` measures how small that is drawn
 * (`--touch-k`), which what a finger hits or reads is sized by. The menus,
 * the library and the deck builder reflow to a phone and are left alone.
 */

/** Upright: what a phone's "Desktop site" lays a page out at. */
const UPRIGHT_WIDTH = 980
/** On its side: as wide as gives the board this much height, which two rows
 * of seats need for a commander and a row or two of tiles each. */
const SIDE_HEIGHT = 640
const SIDE_MOST = 1500
/** A screen whose short side is under this is a phone's; a tablet's is a
 * small desktop's already. */
const PHONE_BELOW = 600

export interface PhoneWindow {
  readonly innerWidth: number
  readonly innerHeight: number
  readonly screenWidth: number
  readonly screenHeight: number
  readonly landscape: boolean
}

/** The width to lay the game out at, or null for the screen's own. */
export function gamePageWidth(w: PhoneWindow): number | null {
  const short = Math.min(w.screenWidth, w.screenHeight)
  if (!(short > 0) || short >= PHONE_BELOW) return null
  if (!w.landscape) return UPRIGHT_WIDTH
  // Its shape is the same however wide the page is laid out now.
  const wide = w.innerHeight > 0 ? (SIDE_HEIGHT * w.innerWidth) / w.innerHeight : UPRIGHT_WIDTH
  return Math.round(Math.min(SIDE_MOST, Math.max(UPRIGHT_WIDTH, wide)))
}

/** Lays the page out for the game while the caller is mounted, on a phone.
 * Again only when the phone is turned: an address bar sliding away or a
 * keyboard coming up changes the window's shape too, and the board must not
 * be drawn anew for it. */
export function usePhonePage(): void {
  useLayoutEffect(() => {
    const tag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    if (tag === null || !isTouch()) return
    const before = tag.content
    const turned = window.matchMedia('(orientation: landscape)')
    let timer: number | undefined
    const lay = (): void => {
      const width = gamePageWidth({
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        screenWidth: window.screen.width,
        screenHeight: window.screen.height,
        landscape: turned.matches,
      })
      // No scale is said: a browser then fits the page to its window, which
      // on a phone on its side can be narrower than its screen (the notch).
      tag.content = width === null ? before : `width=${width}`
    }
    const onTurn = (): void => {
      // The window has its new shape a moment after the turn is told.
      window.clearTimeout(timer)
      timer = window.setTimeout(lay, 150)
    }
    lay()
    turned.addEventListener('change', onTurn)
    return () => {
      window.clearTimeout(timer)
      turned.removeEventListener('change', onTurn)
      tag.content = before
    }
  }, [])
}
