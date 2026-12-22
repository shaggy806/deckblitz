import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. The search is Scholarship Sponsor's, to the hand: who searches is
// fixed as it resolves, and nobody's find changes what another may take.

const SEARCH_TEXT =
  "When you planeswalk to Enigma Ridges, each player who controls fewer lands than the player who controls the most lands searches their library for a number of basic land cards less than or equal to the difference, reveals them, puts them into their hand, then shuffles.";
const CHAOS_TEXT = "Whenever chaos ensues, draw a card, then you may put a land card from your hand onto the battlefield.";

const LANDS = { type: "land", controlledBy: "you" } as const;

export default defineCard({
  name: "Enigma Ridges",
  colors: [],
  types: ["plane"],
  subtypes: ["Echoir"],
  text: `${SEARCH_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        whoIf: {
          kind: "of-player",
          player: "that-player",
          condition: { kind: "player-compare", stat: { controls: { type: "land" } }, compare: "fewer", than: "an-opponent" },
        },
        effect: {
          kind: "search-library",
          who: "that-player",
          filter: { supertype: "basic", type: "land" },
          destination: "hand",
          reveal: true,
          min: 0,
          max: {
            difference: [
              { amongPlayers: "greatest", of: { countOf: LANDS, forEachPlayer: true } },
              { countOf: LANDS, forPlayer: "that-player" },
            ],
          },
        },
      },
      resolve: null,
      text: SEARCH_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 1 },
          {
            kind: "look-and-choose",
            zone: "hand",
            min: 0,
            max: 1,
            destination: "battlefield",
            leftover: "stay",
            filter: { type: "land" },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
