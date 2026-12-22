import { defineCard } from "../define.js";

// WHO. "As a result of rolling the planar die" is the planeswalking ability
// (rule 901.8), any player's: the planeswalk away from this phenomenon (rule
// 312.7) and a card's "planeswalk" still happen.

const ENCOUNTER_TEXT =
  "When you encounter Fixed Point in Time, until your next turn, if a player would planeswalk as a result of rolling the planar die, chaos ensues instead.";

export default defineCard({
  name: "Fixed Point in Time",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT} (Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "replacement-effect",
        duration: "until-your-next-turn",
        replacement: {
          event: "would-planeswalk",
          who: "any-player",
          byPlanarDie: true,
          instead: { effect: { kind: "chaos-ensues" } },
        },
      },
      resolve: null,
      text: ENCOUNTER_TEXT,
    },
  ],
});
