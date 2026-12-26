import { useCallback, useEffect, useRef } from 'react'
import type { HTMLAttributes } from 'react'

/** How long a finger rests on something before it is held, not tapped. */
export const LONG_PRESS_MS = 450
/** How far it may drift meanwhile, in CSS pixels. */
export const LONG_PRESS_SLOP = 12

/**
 * Handlers for each of a list of things a finger may hold: `onHold` with the
 * one held, and the click the finger's lifting sends isn't a click. For one
 * thing that opens a popover, `useHoverPopover` has its own.
 */
export function useLongPress<T>(onHold: (held: T) => void): (of: T) => HTMLAttributes<HTMLElement> {
  const press = useRef<{ readonly timer: number; readonly x: number; readonly y: number } | null>(null)
  const swallowClick = useRef(false)
  const end = useCallback(() => {
    if (press.current !== null) window.clearTimeout(press.current.timer)
    press.current = null
  }, [])
  useEffect(() => end, [end])
  return useCallback(
    (of: T) => ({
      onPointerDown: (e) => {
        swallowClick.current = false
        end()
        if (e.pointerType === 'mouse') return
        const timer = window.setTimeout(() => {
          press.current = null
          swallowClick.current = true
          onHold(of)
        }, LONG_PRESS_MS)
        press.current = { timer, x: e.clientX, y: e.clientY }
      },
      onPointerMove: (e) => {
        const p = press.current
        if (p !== null && Math.hypot(e.clientX - p.x, e.clientY - p.y) > LONG_PRESS_SLOP) end()
      },
      onPointerUp: end,
      onPointerCancel: end,
      onPointerLeave: end,
      onClickCapture: (e) => {
        if (!swallowClick.current) return
        swallowClick.current = false
        e.stopPropagation()
        e.preventDefault()
      },
      // The browser's own long-press menu ("save image").
      onContextMenu: (e) => e.preventDefault(),
    }),
    [end, onHold],
  )
}
