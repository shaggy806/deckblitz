import type { TriggerOrderEntry } from 'engine/client'

/** One row: a trigger, or one ability's triggers from several sources (two
 * Soul Wardens), whose order among themselves changes nothing. */
export interface TriggerRow {
  readonly entry: TriggerOrderEntry
  /** Indices into the decision's `triggers`, in the engine's order. */
  readonly indices: readonly number[]
  /** How many triggers the row stands for, each entry's copies counted. */
  readonly count: number
}

/** The rows, each at its ability's first place in the engine's order. */
export function triggerRows(triggers: readonly TriggerOrderEntry[]): TriggerRow[] {
  const rows: { entry: TriggerOrderEntry; indices: number[]; count: number }[] = []
  const byAbility = new Map<string, (typeof rows)[number]>()
  triggers.forEach((entry, i) => {
    const same = entry.ability === undefined ? undefined : byAbility.get(entry.ability)
    if (same !== undefined) {
      same.indices.push(i)
      same.count += entry.copies
      return
    }
    const row = { entry, indices: [i], count: entry.copies }
    rows.push(row)
    if (entry.ability !== undefined) byAbility.set(entry.ability, row)
  })
  return rows
}
