import type { TargetSpec } from "../../target.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. "For each opponent, … from that player's graveyard" is one optional
// slot a seat, 1-3 (Tasha, the Witch Queen's), exiled at once.

const AWAY_TEXT = "When you planeswalk away from Orzhova, each player returns all creature cards from their graveyard to the battlefield.";
const CHAOS_TEXT = "Whenever chaos ensues, for each opponent, exile up to one target creature card from that player's graveyard.";

const creatureCardOf = (seat: number): TargetSpec => ({
  kind: "optional",
  of: { kind: "card-in-graveyard", whose: { seat }, filter: { type: "creature" } },
});

export default defineCard({
  name: "Orzhova",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${AWAY_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: {
        kind: "return-from-graveyard",
        from: "each-graveyard",
        filter: { type: "creature" },
        destination: "battlefield",
        count: "all",
      },
      resolve: null,
      text: AWAY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [creatureCardOf(1), creatureCardOf(2), creatureCardOf(3)],
      effect: {
        kind: "sequence",
        simultaneous: true,
        effects: [
          { kind: "exile", target: 0 },
          { kind: "exile", target: 1 },
          { kind: "exile", target: 2 },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
