import { defineCard } from "../define.js";

// MOC. The roll of every player, and "away from a plane": the planeswalk away
// from this phenomenon itself (rule 312.7) doesn't end it.

const ENCOUNTER_TEXT =
  "When you encounter Chaotic Aether, each blank roll of the planar die is a {CHAOS} roll until a player planeswalks away from a plane.";

export default defineCard({
  name: "Chaotic Aether",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT} (Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "timed-static",
        static: [
          {
            affects: { scope: "self" },
            planarDieAs: { blank: "chaos" },
            text: "Each blank roll of the planar die is a {CHAOS} roll.",
          },
        ],
        duration: "until-a-player-planeswalks-from-a-plane",
        text: "Each blank roll of the planar die is a {CHAOS} roll until a player planeswalks away from a plane.",
      },
      resolve: null,
      text: ENCOUNTER_TEXT,
    },
  ],
});
