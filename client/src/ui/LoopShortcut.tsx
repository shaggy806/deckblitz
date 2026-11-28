import { useState } from 'react'

import { CountStepper } from './CountStepper.tsx'

/**
 * Loop shortcuts (rule 732.2, `docs/plans/loop-shortcuts.md`), the two
 * controls a player sees:
 *
 * - `LoopRepeat`: their marked loop has come round (the engine offers
 *   `propose-shortcut`), so they may repeat it a number of times. A row above
 *   the pass buttons, so the row of buttons doesn't move.
 * - `ShortcutAnswer`: another player proposed repeating their loop — accept
 *   it, or stop it after some number of repeats, the point where this player
 *   means to act (rule 732.2b). In the decision banner.
 *
 * Each holds its number until it's sent; the parent keys it by the offer.
 */

/** The steps of a loop, as one line. */
const stepsLine = (steps: readonly string[]): string => steps.join(', then ')

export function LoopRepeat({
  steps,
  max,
  onRepeat,
}: {
  readonly steps: readonly string[]
  readonly max: number
  readonly onRepeat: (times: number) => void
}) {
  const [times, setTimes] = useState(10)
  return (
    <div className="loop-repeat" title={`One time round: ${stepsLine(steps)}`}>
      <span>Your loop came round ({steps.length} steps).</span>
      <CountStepper label="Times" count={times} min={1} max={max} showMax={false} onChange={setTimes} />
      <button type="button" onClick={() => onRepeat(times)}>
        Repeat ×{times}
      </button>
    </div>
  )
}

export function ShortcutAnswer({
  proposer,
  times,
  steps,
  onAccept,
  onStop,
}: {
  /** Who proposed it, as the table names them. */
  readonly proposer: string
  readonly times: number
  readonly steps: readonly string[]
  readonly onAccept: () => void
  readonly onStop: (after: number) => void
}) {
  const [after, setAfter] = useState(0)
  return (
    <div className="controls">
      <span title={stepsLine(steps)}>
        {proposer} proposes to repeat their loop {times} times: {stepsLine(steps)}.
      </span>
      <button type="button" onClick={onAccept}>
        Accept
      </button>
      <CountStepper label="Stop after" count={after} min={0} max={times} showMax onChange={setAfter} />
      <button type="button" onClick={() => onStop(after)} title="Stop the loop there, so you can act before it goes round again">
        Stop after {after}
      </button>
    </div>
  )
}
