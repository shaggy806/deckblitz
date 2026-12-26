import { useState } from 'react'
import { useTouch } from './touch.ts'

const SEEN_KEY = 'mtg-engine:touch-tip-seen'

function seen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) !== null
  } catch {
    return true
  }
}

/**
 * Said once on a touch device, in its first game: what a finger does for a
 * mouse's hover and right-click. Nothing on the board shows that holding a
 * card does anything (a player on a phone, 2026-12-25: "Idek how to access
 * right click stuff").
 */
export function TouchTip() {
  const touch = useTouch()
  const [open, setOpen] = useState(() => !seen())
  if (!touch || !open) return null
  return (
    <div className="touch-tip" role="note" aria-label="Playing by touch">
      <p>
        <strong>Hold a card</strong> to read it. Holding one of <strong>your own cards on the board</strong> also opens
        its options.
      </p>
      <button
        type="button"
        onClick={() => {
          setOpen(false)
          try {
            window.localStorage.setItem(SEEN_KEY, '1')
          } catch {
            // Said again next game.
          }
        }}
      >
        Got it
      </button>
    </div>
  )
}
