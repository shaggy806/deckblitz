import { demonstrate } from "../helpers.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Every player's spells (`allSpells`): demonstrate is the caster's
// ability, so they decide on the copy and choose an opponent of theirs.

const DEMONSTRATE_TEXT =
  "Instant and sorcery spells players cast have demonstrate. (Whenever a player casts an instant or sorcery spell, they may copy it. If they do, they choose an opponent to also copy it. Players may choose new targets for their copies.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, return up to one target instant or sorcery card from a graveyard to its owner's hand.";

export default defineCard({
  name: "Strixhaven",
  colors: [],
  types: ["plane"],
  subtypes: ["Arcavios"],
  text: `${DEMONSTRATE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: {
        allSpells: true,
        filter: { typesAnyOf: ["instant", "sorcery"] },
        triggered: [demonstrate()],
      },
      text: DEMONSTRATE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [
        {
          kind: "optional",
          of: { kind: "card-in-graveyard", whose: "any", filter: { typesAnyOf: ["instant", "sorcery"] } },
        },
      ],
      effect: { kind: "return-to-hand", target: 0, from: "graveyard" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
