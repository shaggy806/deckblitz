import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Planar Chaos's coin: the caster flips it, whoever the planar controller
// is. The revealed card is cast as the chaos ability resolves or not at all,
// by the planar controller, and stays on top of its owner's library otherwise.

const CAST_TEXT =
  "Whenever a player casts a spell, that player flips a coin. If the player loses the flip, counter that spell.";
const CHAOS_TEXT =
  "Whenever chaos ensues, target player reveals the top card of their library. If it's a nonland card, you may cast it without paying its mana cost.";

export default defineCard({
  name: "Mirrored Depths",
  colors: [],
  types: ["plane"],
  subtypes: ["Karsus"],
  text: `${CAST_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any" },
      targets: [],
      effect: {
        kind: "as-player",
        who: "trigger-controller",
        effect: { kind: "flip-coin", lost: { kind: "counter", target: "trigger-object" } },
      },
      resolve: null,
      text: CAST_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["player"],
      effect: { kind: "cast-now", from: { libraryTop: 1, reveal: true, of: { target: 0 } }, free: true },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
