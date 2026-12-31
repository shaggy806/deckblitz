import { convokeProofFor } from 'engine/client'
import type { ConvokeOffer, ObjectId } from 'engine/client'

/**
 * Where the convoke or improvise step starts: the creatures already picked,
 * and the most that can help.
 *
 * Both turn on what was settled before it. The offer's `manaAffordable` and
 * `proof` are for X = 0 and its `maxCreatures` for the largest X, so at the X
 * chosen the step starts from the payment proved for it: Chord of Calling for
 * four with three lands started with nobody picked, on a "Pay with mana" the
 * engine then refused, and the cast was lost (found reading the code,
 * 2026-12-23). Each card delve exiled paid a generic mana a creature could
 * have. Where the cost turns on the number of targets too (Fireball), the
 * payment is the one proved for as many as were chosen, and where modes add to
 * it (spree under Inspiring Statuary), the one proved for those chosen.
 *
 * `manaPays`: mana alone may do at what was settled. Above X = 0 only the
 * engine knows, and refuses it where it doesn't.
 */
export function convokeStart(
  offer: ConvokeOffer,
  settled: { readonly x?: number; readonly targets: number; readonly delved: number; readonly modes?: readonly number[] },
): { readonly picks: readonly ObjectId[]; readonly most: number; readonly manaPays: boolean } {
  const { targets, delved, modes } = settled
  const chosen = modes === undefined ? undefined : offer.byModes?.[[...modes].sort((a, b) => a - b).join()]
  if (chosen !== undefined) {
    return { picks: chosen.proof.map((p) => p.creature), most: chosen.maxCreatures, manaPays: chosen.proof.length === 0 }
  }
  const x = offer.xProof === undefined ? 0 : (settled.x ?? 0)
  const counted = offer.xProof?.byTargetCount?.[targets]
  // What X takes off the most there is to pay: each less of an {X}, or each
  // more given up for a spell that is cheaper for them (Rottenmouth Viper).
  const perX = offer.xProof?.genericPerX ?? 0
  const unpaidX = offer.xProof === undefined ? 0 : perX < 0 ? -perX * x : Math.max(0, (counted ?? offer.xProof).atX - x) * perX
  const most = Math.max(0, offer.maxCreatures - delved - unpaidX)
  if (x === 0 && offer.manaAffordable) return { picks: [], most, manaPays: true }
  const ownProof = x === 0 && offer.xProof !== undefined && counted === undefined
  const proof = ownProof ? offer.proof : convokeProofFor(offer, x, targets, delved > 0 ? delved : undefined)
  const picks = proof.map((p) => p.creature).slice(0, most)
  return { picks, most, manaPays: offer.manaAffordable || picks.length === 0 }
}
