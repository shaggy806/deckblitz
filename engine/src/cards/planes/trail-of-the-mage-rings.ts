import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Cast Through Time's grant for every player's spells (`allSpells`),
// read as the spell resolves. The cast on the next upkeep is the rebound's own
// delayed trigger, so it comes even once the game has left (the rulings).

const REBOUND_TEXT =
  "Instant and sorcery spells have rebound. (The spell's controller exiles the spell as it resolves if they cast it from their hand. At the beginning of that player's next upkeep, they may cast that card from exile without paying its mana cost.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, you may search your library for an instant or sorcery card, reveal it, put it into your hand, then shuffle.";

export default defineCard({
  name: "Trail of the Mage-Rings",
  colors: [],
  types: ["plane"],
  subtypes: ["Vryn"],
  text: `${REBOUND_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: { allSpells: true, keywords: ["rebound"], filter: { typesAnyOf: ["instant", "sorcery"] } },
      text: REBOUND_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "may",
        prompt: "Search your library for an instant or sorcery card?",
        effect: {
          kind: "search-library",
          filter: { typesAnyOf: ["instant", "sorcery"] },
          destination: "hand",
          min: 0,
          max: 1,
          reveal: true,
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
