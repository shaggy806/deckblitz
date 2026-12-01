/**
 * What the stack overlay draws for the decision you're being asked.
 *
 * A sacrifice or discard effect raises its prompt *after* the spell that
 * ordered it has finished resolving and gone to a graveyard, so a forced
 * choice used to arrive with nothing on screen explaining it. The engine
 * names the cause on `PlayerView.decisionSource`; this decides whether
 * there's a card face to show for it, and `Stack` renders it at depth 0
 * alongside the real stack.
 *
 * Lives here rather than in `Stack.tsx` so that file exports only components
 * (React Fast Refresh).
 */
import type { ObjectId, PlayerView } from 'engine/client'

/** The decision is asked as a triggered ability goes on the stack (rule
 * 603.3c-d) — its targets, its modes, or who chooses its targets — and not
 * by anything resolving: the ability asking isn't on the stack yet. (The
 * other `choose-targets` — a copy's new targets, a spell's changed ones —
 * name a stack object as their source, which never reaches this.) */
function placingTrigger(view: PlayerView): boolean {
  const awaiting = view.awaiting
  if (!awaiting) return false
  return (
    awaiting.kind === 'choose-targets' ||
    (awaiting.kind === 'choose-modes' && awaiting.announcing === true) ||
    (awaiting.kind === 'choose-creature-type' && awaiting.targetChooserFor === true)
  )
}

/** The object to draw as the decision's cause, or `null` if there's nothing
 * extra to draw — nothing pending, the cause is already on the stack, or the
 * card isn't in a zone this viewer can see (the decision strip still names it
 * in words either way). */
export function decisionGhostOf(view: PlayerView, answered = false): ObjectId | null {
  if (answered) return null
  const source = view.decisionSource
  if (!source) return null
  if (view.zones.stack.includes(source.object)) return null
  // A permanent's ability resolving and asking: the ability itself is on top
  // of the stack (it leaves only once it's done, rule 608.2n) and is drawn
  // as that permanent's card, so another copy of the card above it would be
  // a card that isn't on the stack sitting on top of it. Not so for a trigger
  // still being put there: the entry on top is an earlier one of the same
  // permanent's (Panharmonicon's second Ravenous Chupacabra trigger, a Blood
  // Artist's for each creature a Wrath took), already aimed, and without the
  // card above it the question read as that entry's asked a second time.
  const top = view.zones.stack[view.zones.stack.length - 1]
  if (top !== undefined && view.objects[top]?.sourceObjectId === source.object && !placingTrigger(view)) return null
  if (!view.objects[source.object]) return null
  return source.object
}

/** Whether the stack overlay has anything at all to draw. */
export function stackShowsSomething(view: PlayerView, answered = false): boolean {
  return view.zones.stack.length > 0 || decisionGhostOf(view, answered) !== null
}

/** How a banner names the card asking a decision: its name, and the card
 * whose static gave it the asking ability when that's another (The Tabernacle
 * at Pendrell Vale's upkeep tax on a Birds of Paradise, a Background's on a
 * commander) — the creature's own card says nothing of it. */
export function decisionSourceLabel(source: NonNullable<PlayerView['decisionSource']>): string {
  return source.grantedBy === undefined ? source.cardName : `${source.cardName} (from ${source.grantedBy})`
}
