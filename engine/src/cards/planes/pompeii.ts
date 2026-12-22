import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Its eruption counters sit on it in the command zone (rule 122.1,
// `Game.addCounter`) and go as it's planeswalked away from: turned up again,
// it's a new object (901.7a). A chaos ability resolving after that counts them
// as they last were (608.2h). The damage is dealt to everything at once; the
// sacrifices and the planeswalk follow it.

const COUNTER_TEXT = "When you planeswalk to Pompeii and at the beginning of your upkeep, put an eruption counter on it.";
const BLANK_TEXT = "Whenever you roll a blank on the planar die, scry 2. Then put an eruption counter on Pompeii.";
const CHAOS_TEXT =
  "When chaos ensues, Pompeii deals damage to each creature and each player equal to the number of eruption counters on Pompeii. Each player sacrifices a land of their choice. Then planeswalk.";

const ERUPTION = { kind: "add-counter", target: "source", counter: "eruption", amount: 1 } as const;
const ERUPTIONS = { countersOn: "source", counter: "eruption" } as const;

export default defineCard({
  name: "Pompeii",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${COUNTER_TEXT}\n${BLANK_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: ERUPTION,
      resolve: null,
      text: COUNTER_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: ERUPTION,
      resolve: null,
      text: COUNTER_TEXT,
    },
    {
      trigger: { on: "event", event: "rolls-planar-blank", who: "you" },
      targets: [],
      effect: { kind: "sequence", effects: [{ kind: "scry", amount: 2 }, ERUPTION] },
      resolve: null,
      text: BLANK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "sequence",
            simultaneous: true,
            effects: [
              { kind: "damage-all", filter: { type: "creature" }, amount: ERUPTIONS },
              { kind: "damage", amount: ERUPTIONS, who: "each-player" },
            ],
          },
          { kind: "sacrifice", who: "each-player", filter: { type: "land" }, count: 1 },
          { kind: "planeswalk" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
