import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// HOP.

const FLASHBACK_TEXT =
  "Instant and sorcery cards in graveyards have flashback. The flashback cost is equal to the card's mana cost. (Its owner may cast the card from their graveyard for its mana cost. Then they exile it.)";
const CHAOS_TEXT = "Whenever chaos ensues, take an extra turn after this one.";

export default defineCard({
  name: "Otaria",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: `${FLASHBACK_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToGraveyard: {
        filter: { typesAnyOf: ["instant", "sorcery"] },
        flashback: { cost: "mana-cost" },
        eachPlayer: true,
      },
      text: FLASHBACK_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "take-extra-turn" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
