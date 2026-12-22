import { defineCard } from "../define.js";
import type { EffectSpec } from "../../effects.js";
import { CHAOS } from "../plane-helpers.js";

// ounk (a playtest plane). "When you planeswalk here" is "when you planeswalk
// to Crime Scene". A secret council's vote (rule 701.38, Trap the
// Trespassers's), not a target: a creature with hexproof can be voted for.
// "Each other creature that received at least one vote" is each one voted for
// that neither got nor tied for the most votes: one that did and wasn't
// destroyed (indestructible) isn't another one.
const EXTRA_VOTE = "While voting, you may vote an additional time.";
const VOTE_TEXT =
  "When you planeswalk here and whenever chaos ensues, each player secretly votes for a creature and then the results are revealed. Destroy each creature that received the most votes or tied for most votes. Put two +1/+1 counters on each other creature that received at least one vote.";

const VOTE: EffectSpec = {
  kind: "sequence",
  effects: [
    { kind: "vote", for: { permanent: { type: "creature" } }, secret: true },
    { kind: "for-each-voted", which: "most", simultaneous: true, effect: { kind: "destroy", target: 0 } },
    {
      kind: "for-each-voted",
      which: "voted-not-most",
      simultaneous: true,
      effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: 2 },
    },
  ],
};

export default defineCard({
  name: "Crime Scene",
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${EXTRA_VOTE}\n${VOTE_TEXT}`,
  static: [{ affects: { scope: "self" }, votesAdditionalTime: true, text: EXTRA_VOTE }],
  triggered: [
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, targets: [], effect: VOTE, resolve: null, text: VOTE_TEXT },
    { trigger: CHAOS, targets: [], effect: VOTE, resolve: null, text: VOTE_TEXT },
  ],
});
