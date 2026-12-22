import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PC2.

const REVEAL_TEXT = "Players play with the top card of their libraries revealed.";
const PLAY_TEXT = "You may play lands and cast spells from the top of any player's library.";
const CHAOS_TEXT = "Whenever chaos ensues, each player mills a card.";

export default defineCard({
  name: "Windriddle Palaces",
  colors: [],
  types: ["plane"],
  subtypes: ["Belenon"],
  text: `${REVEAL_TEXT}\n${PLAY_TEXT}\n${CHAOS_TEXT}`,
  static: [
    { affects: { scope: "self" }, visibility: { libraryTopRevealed: "each-player" }, text: REVEAL_TEXT },
    { affects: { scope: "self" }, mayPlay: { from: "library-top", play: true, anyLibrary: true }, text: PLAY_TEXT },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "mill", target: "each-player", amount: 1 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
