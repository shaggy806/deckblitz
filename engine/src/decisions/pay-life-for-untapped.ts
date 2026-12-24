/**
 * A shock land's "you may pay N life. If you don't, it enters tapped" — Steam
 * Vents and friends.
 *
 * Raised by `Game.askEnterChoice` as the land is about to enter, before it
 * moves (rule 614.12a), as every other "as this enters" choice is: the next
 * card of the library it leaves hasn't been seen, and nothing has seen it
 * arrive. The answer waits on the land (`enterChoice.paidLife`), and
 * `moveObject` has it enter by it.
 *
 * The answer half is as small as a decision gets — the offer is echoed back,
 * and the only thing to validate is that the player was asked.
 */

import type { Action, LegalAction } from "../actions.js";
import { defineDecision } from "./define.js";

export const payLifeForUntapped = defineDecision({
  kind: "pay-life-for-untapped",

  // The land about to enter is the source, and the prompt names it.
  hasSource: true,

  legal: (_ctx, awaiting): LegalAction[] => [
    {
      kind: "pay-life-for-untapped",
      source: awaiting.source,
      life: awaiting.life,
      ...(awaiting.anyway !== undefined ? { anyway: awaiting.anyway } : {}),
    },
  ],

  whyCannot: (ctx, action, player): string | null => {
    const asked = `${player} is not being asked about a shock land`;
    if (action.type !== "pay-life-for-untapped") return asked;
    const awaiting = ctx.state.awaiting;
    if (
      awaiting === null ||
      awaiting.kind !== "pay-life-for-untapped" ||
      awaiting.player !== player
    ) {
      return asked;
    }
    // Nothing else to check: both answers are always legal (it's asked only
    // of a player who can pay).
    return null;
  },

  apply: (host, action): void => {
    if (action.type !== "pay-life-for-untapped") return;
    host.applyPayLifeForUntapped(action.player, action.pay);
  },

  ask: (controller, view, awaiting, player): Action => ({
    type: "pay-life-for-untapped",
    player,
    pay: controller.payLifeForUntapped(view, awaiting.source, awaiting.life),
  }),

  // Both answers, always — a binary choice needs no cap and no ranking, which
  // makes this the only searched kind that ignores `limit`.
  candidates: (legal, player): Action[] => {
    if (legal.kind !== "pay-life-for-untapped") return [];
    return [true, false].map((pay) => ({ type: "pay-life-for-untapped", player, pay }));
  },

  // Biased towards paying, so the fuzzer mostly plays on an untapped board
  // rather than stalling itself out on shocklands.
  randomAnswer: (_legal, player, rng): Action => ({
    type: "pay-life-for-untapped",
    player,
    pay: rng.random() < 0.7,
  }),
});
