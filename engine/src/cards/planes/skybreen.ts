import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// HOP.

const REVEAL_TEXT = "Players play with the top card of their libraries revealed.";
const CANT_CAST_TEXT = "Spells that share a card type with the top card of a library can't be cast.";
const CHAOS_TEXT = "Whenever chaos ensues, target player loses life equal to the number of cards in their hand.";

export default defineCard({
  name: "Skybreen",
  colors: [],
  types: ["plane"],
  subtypes: ["Kaldheim"],
  text: `${REVEAL_TEXT}\n${CANT_CAST_TEXT}\n${CHAOS_TEXT}`,
  static: [
    { affects: { scope: "self" }, visibility: { libraryTopRevealed: "each-player" }, text: REVEAL_TEXT },
    {
      affects: { scope: "self" },
      prohibits: [
        { act: "cast", who: "each-player", filter: { sharesCardTypeWith: { typesOf: { libraryTop: "each-player" } } } },
      ],
      text: CANT_CAST_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["player"],
      effect: { kind: "lose-life", amount: { cardsInHand: { target: 0 } }, target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
