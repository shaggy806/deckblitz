import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. In each player's untap step the other players' permanents untap with
// theirs. "Doesn't untap during its controller's untap step" is about that
// step alone: such a permanent untaps in anyone else's.

const UNTAP_TEXT = "All permanents untap during each player's untap step.";
const CHAOS_TEXT =
  "Whenever chaos ensues, you may search your library for up to three basic land cards, put them onto the battlefield tapped, then shuffle.";

export default defineCard({
  name: "Horizon Boughs",
  colors: [],
  types: ["plane"],
  subtypes: ["Pyrulea"],
  text: `${UNTAP_TEXT}\n${CHAOS_TEXT}`,
  static: [{ affects: { scope: "self" }, untapsDuringOthersUntap: { everyones: {} }, text: UNTAP_TEXT }],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "may",
        prompt: "Search your library for up to three basic land cards?",
        effect: {
          kind: "search-library",
          filter: { supertype: "basic", type: "land" },
          destination: "battlefield",
          enterTapped: true,
          min: 0,
          max: 3,
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
