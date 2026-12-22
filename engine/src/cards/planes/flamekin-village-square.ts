import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. The evoke is given to the spell as it's cast, from wherever it's cast
// (Ashling, the Limitless's, without her "from your hand"), its cost the mana
// cost less {3} of its generic mana (rule 118.7a). The permanent the spell
// becomes keeps evoke's sacrifice trigger though the plane has changed since.

const EVOKE_TEXT =
  "Each creature spell you cast has evoke. Its evoke cost is equal to its mana cost reduced by {3}. (You may cast a spell for its evoke cost. If you do, it's sacrificed when it enters.)";
const CHAOS_TEXT = "Whenever chaos ensues, return target creature card from your graveyard to the battlefield.";

export default defineCard({
  name: "Flamekin Village Square",
  colors: [],
  types: ["plane"],
  subtypes: ["Lorwyn"],
  text: `${EVOKE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: { filter: { type: "creature" }, keywordValues: [{ keyword: "evoke", cost: { manaCostLess: 3 } }] },
      text: EVOKE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } }],
      effect: { kind: "put-onto-battlefield", target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
