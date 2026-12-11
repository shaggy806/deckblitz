import { useState } from 'react'

import { CountStepper } from './CountStepper.tsx'

/**
 * The banner's controls for a `choose-number` decision — "choose a number"
 * as a spell resolves (Void), a player's own in a vote of numbers (Wheel of
 * Misfortune, in secret): a stepper from the offer's `min` (up to its
 * `max`, when the card bounds the choice), then Choose. Holds the number
 * until it's sent, so the parent keys it by the decision to start each one
 * afresh.
 */
export function NumberChoice({
  title,
  min,
  max,
  except = [],
  onChoose,
}: {
  /** What's asking, in words: "Void — choose a number". */
  readonly title: string
  readonly min: number
  readonly max?: number
  /** Numbers that may not be chosen (The Toymaker's Trap's ones already
   * chosen): Choose is off on them, and the stepper starts on the first
   * free one. */
  readonly except?: readonly number[]
  readonly onChoose: (n: number) => void
}) {
  const [count, setCount] = useState(() => {
    let n = min
    while (except.includes(n) && (max === undefined || n < max)) n++
    return n
  })
  const taken = except.includes(count)
  return (
    <div className="controls">
      <span>{title}</span>
      {except.length > 0 ? <span>Already chosen: {[...except].sort((a, b) => a - b).join(', ')}</span> : null}
      <CountStepper
        label="Number"
        count={count}
        min={min}
        max={max ?? Number.MAX_SAFE_INTEGER}
        showMax={max !== undefined}
        onChange={setCount}
      />
      <button type="button" disabled={taken} onClick={() => onChoose(count)}>
        Choose {count}
      </button>
    </div>
  )
}
