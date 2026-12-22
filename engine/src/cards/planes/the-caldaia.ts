import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

const BLITZ_TEXT =
  "Creature spells you cast from your hand have blitz {3}. (If you cast a spell for its blitz cost, it gains haste and \"When this creature dies, draw a card.\" Sacrifice it at the beginning of the next end step.)";
const CHAOS_TEXT = "Whenever chaos ensues, return target creature card from your graveyard to your hand.";

export default defineCard({
  name: "The Caldaia",
  colors: [],
  types: ["plane"],
  subtypes: ["Capenna"],
  text: `${BLITZ_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: {
        filter: { type: "creature" },
        castFrom: ["hand"],
        keywordValues: [{ keyword: "blitz", cost: "{3}" }],
      },
      text: BLITZ_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } }],
      effect: { kind: "return-to-hand", target: 0, from: "graveyard" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
