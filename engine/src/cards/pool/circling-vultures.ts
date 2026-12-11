import { defineCard } from "../define.js";

// EDHREC rank 26867.
// "You may discard this card any time you could cast an instant" is a special
// action (rule 116.2e): `discardAnyTime`, the `discard-at-will` action — no
// stack, its player keeps priority.

const DISCARD = "You may discard this card any time you could cast an instant.";
const UPKEEP_TEXT =
  "At the beginning of your upkeep, sacrifice this creature unless you exile the top creature card of your graveyard.";

export default defineCard({
  name: "Circling Vultures",
  manaCost: "{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Bird"],
  power: 3,
  toughness: 2,
  keywords: ["flying"],
  text: `Flying\n${DISCARD}\n${UPKEEP_TEXT}`,
  discardAnyTime: true,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      // Offered only while there's a creature card to exile (Barrow Ghoul's
      // shape): the topmost one (rule 404.2).
      effect: {
        kind: "conditional",
        condition: { kind: "cards-in-graveyard", filter: { type: "creature" }, atLeast: 1 },
        then: {
          kind: "unless",
          chooser: "you",
          options: [
            {
              doing: {
                kind: "top-of-graveyard",
                filter: { type: "creature" },
                then: { kind: "exile", target: 0 },
              },
              text: "Exile the top creature card of your graveyard",
            },
          ],
          otherwise: { kind: "sacrifice-source" },
        },
        else: { kind: "sacrifice-source" },
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
  ],
});
