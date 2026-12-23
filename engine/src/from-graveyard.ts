/**
 * Whether a card is still in reach from its owner's graveyard by what it says
 * itself.
 *
 * One list for the evaluation (`bot/features.ts`), a surveil's call
 * (`scry-pick.ts`) and the reading of a deck's plan (`bot/deck-plan.ts`): each
 * had its own and each missed some, so Nature's Rhythm was worth nothing in a
 * graveyard, a surveil kept Gravecrawler on top, and no unearth counted toward
 * a graveyard deck (2026-12-23). A new way to cast from a graveyard
 * (`Game.legalActions`) is added here.
 */

import { activatesFrom } from "./abilities.js";
import type { CardRegistry } from "./cards/card-registry.js";
import type { CardDefinition } from "./cards/define.js";

/** Whether a card of `def` can be cast from its owner's graveyard — flashback
 * (jump-start with it), escape, disturb, retrace, harmonize, an aftermath half,
 * "you may cast this card from your graveyard", with its warp or blitz cost too
 * — or has an ability that works there (unearth, embalm, Reassembling
 * Skeleton's). Not by mayhem, which is for the turn it was discarded alone. */
export function usableFromGraveyard(registry: CardRegistry, def: CardDefinition): boolean {
  return (
    def.flashback !== null ||
    def.escape !== null ||
    def.disturb !== null ||
    def.retrace ||
    def.harmonize !== null ||
    def.mayPlaySelf?.from.includes("graveyard") === true ||
    def.warp?.fromGraveyard === true ||
    def.blitz?.fromGraveyard === true ||
    def.activated.some((ability) => activatesFrom(ability, "graveyard")) ||
    (def.split && (def.faces ?? []).some((half) => registry.has(half) && registry.get(half).aftermath))
  );
}
