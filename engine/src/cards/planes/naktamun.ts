import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

const EMBALM_TEXT =
  "Each creature card in your graveyard has embalm. Its embalm cost is equal to its mana cost. (Exile a creature card from your graveyard and pay its embalm cost: Create a token that's a copy of it, except it's a white Zombie in addition to its other types with no mana cost. Embalm only as a sorcery.)";
const CHAOS_TEXT = "Whenever chaos ensues, you may discard a card. If you do, draw a card.";

export default defineCard({
  name: "Naktamun",
  colors: [],
  types: ["plane"],
  subtypes: ["Amonkhet"],
  text: `${EMBALM_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToGraveyard: { filter: { type: "creature" }, keywords: [{ keyword: "embalm" }] },
      text: EMBALM_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "may",
        prompt: "Discard a card to draw a card?",
        effect: {
          kind: "sequence",
          effects: [
            { kind: "discard", target: "you", amount: 1 },
            {
              kind: "conditional",
              condition: { kind: "this-way", what: "discarded" },
              then: { kind: "draw", amount: 1 },
            },
          ],
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
