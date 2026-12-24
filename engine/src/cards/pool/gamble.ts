import { defineCard } from "../define.js";

// EDHREC rank 241.
//
// Rulings: "You might end up discarding the card you searched for." The
// shuffle comes after the discard, as printed: one that goes to the library
// instead (Library of Leng, Wheel of Sun and Moon) is shuffled away.

export default defineCard({
  name: "Gamble",
  manaCost: "{R}",
  colors: ["R"],
  types: ["sorcery"],
  text: "Search your library for a card, put that card into your hand, discard a card at random, then shuffle.",
  effect: {
    kind: "sequence",
    effects: [
      { kind: "search-library", filter: {}, destination: "hand", min: 1, max: 1, shufflesLater: true },
      { kind: "discard", target: "you", amount: 1, random: true },
      { kind: "shuffle-library", searchers: true },
    ],
  },
});
