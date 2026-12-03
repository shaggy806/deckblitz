import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "The Dark Barony",
  colors: [],
  types: ["plane"],
  subtypes: ["Ulgrotha"],
  text: "Whenever a nonblack card is put into a player's graveyard from anywhere, that player loses 1 life.\nWhenever chaos ensues, each opponent discards a card.",
  triggered: [
    {
      // A card goes to its owner's graveyard (rule 404.2): "that player" is its owner. A token is no card.
      trigger: { on: "put-into-graveyard", who: "any", filter: { notColors: ["B"], token: false } },
      targets: [],
      effect: { kind: "lose-life", amount: 1, who: { ownerOf: "trigger-object" } },
      resolve: null,
      text: "Whenever a nonblack card is put into a player's graveyard from anywhere, that player loses 1 life.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "discard", target: "each-opponent", amount: 1 },
      resolve: null,
      text: "Whenever chaos ensues, each opponent discards a card.",
    },
  ],
});
