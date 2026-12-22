import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const SCAVENGE_TEXT =
  "Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana cost. (Exile a creature card from your graveyard and pay its mana cost: Put a number of +1/+1 counters equal to that card's power on target creature. Scavenge only as a sorcery.)";
const CHAOS_TEXT = "Whenever chaos ensues, create two 1/1 white Warrior creature tokens.";

export default defineCard({
  name: "The Cave of Skulls",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${SCAVENGE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToGraveyard: { filter: { type: "creature" }, keywords: [{ keyword: "scavenge" }] },
      text: SCAVENGE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Warrior Token", count: 2 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
