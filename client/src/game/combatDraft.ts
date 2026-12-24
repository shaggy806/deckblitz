/**
 * The attack or block a player is building, from one frame to the next while
 * the same declaration waits on them. Mana they make for what it costs (rules
 * 508.1i, 509.1e) changes the game, and `Table` is drawn anew for every
 * change: what they had picked went with it.
 */

import type { ObjectId, PlayerId, PlayerView } from 'engine/client'
import { realId } from './stackMembers.ts'

/** What is picked so far, as the attack and block bars hold it (App.tsx says
 * what each is); ids are members, where a token stack has them. */
export interface CombatDraft {
  readonly attackAssignments: Readonly<Record<string, PlayerId | ObjectId>>
  readonly attackPicks: readonly ObjectId[]
  readonly attackBands: readonly (readonly ObjectId[])[]
  readonly blockAssign: Readonly<Record<string, ObjectId>>
  readonly blockExtra: Readonly<Record<string, ObjectId[]>>
}

/** Where the last draft is held, outside what is drawn anew. */
export interface CombatDraftHolder {
  readonly get: () => CombatDraft | null
  readonly set: (draft: CombatDraft) => void
}
export function combatDraftHolder(): CombatDraftHolder {
  let held: CombatDraft | null = null
  return {
    get: () => held,
    set: (draft) => {
      held = draft
    },
  }
}

/** `draft`, where `view` waits for the declaration `previous` was already
 * waiting for: without what has left the battlefield since (a creature
 * sacrificed for the mana). Null for any other frame. */
export function keptDraft(draft: CombatDraft | null, previous: PlayerView | null, view: PlayerView): CombatDraft | null {
  const now = view.awaiting
  const before = previous?.awaiting
  if (draft === null || previous === null || now === null || (now.kind !== 'attackers' && now.kind !== 'blockers')) return null
  if (before?.kind !== now.kind || before.player !== now.player || previous.turn.number !== view.turn.number) return null
  // A stack's tokens are named by member only while there are several.
  const there = (id: ObjectId): boolean => {
    const real = realId(id)
    if (!view.zones.battlefield.includes(real)) return false
    const tokens = view.objects[real]?.stackCount ?? 1
    return tokens > 1 ? id !== real && Number(id.slice(real.length + 1)) < tokens : id === real
  }
  const isPlayer = (at: PlayerId | ObjectId): boolean => view.players[at as PlayerId] !== undefined
  const only = <T>(of: Readonly<Record<string, T>>, stands: (to: T) => boolean): Record<string, T> =>
    Object.fromEntries(Object.entries(of).filter(([id, to]) => there(id as ObjectId) && stands(to)))
  return {
    attackAssignments: only(draft.attackAssignments, (at) => isPlayer(at) || there(at as ObjectId)),
    attackPicks: draft.attackPicks.filter(there),
    attackBands: draft.attackBands.map((band) => band.filter(there)).filter((band) => band.length > 1),
    blockAssign: only(draft.blockAssign, there),
    blockExtra: only(draft.blockExtra, (also) => also.every(there)),
  }
}
