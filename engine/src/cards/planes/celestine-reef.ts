import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. "You" and "your opponents" are the planar controller's as chaos
// ensued, whoever's turn it is after.

const MOAT_TEXT = "Creatures without flying or islandwalk can't attack.";
const CHAOS_TEXT =
  "Whenever chaos ensues, until a player planeswalks, you can't lose the game and your opponents can't win the game.";

export default defineCard({
  name: "Celestine Reef",
  colors: [],
  types: ["plane"],
  subtypes: ["Luvion"],
  text: `${MOAT_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", notKeyword: "flying", not: { keyword: "islandwalk" } } },
      restrictions: ["cant-attack"],
      text: MOAT_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "prohibit",
        prohibits: [
          { act: "lose-game", who: "you" },
          { act: "win-game", who: "each-opponent" },
        ],
        duration: "until-a-player-planeswalks",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
