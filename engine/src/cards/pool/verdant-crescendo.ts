import { defineCard } from "../define.js";

// Two searches; the second reaches the graveyard too (`zones`, Elspeth's
// Devotee's shape) and reveals the Nissa it finds.
export default defineCard({
  name: "Verdant Crescendo",
  manaCost: "{3}{G}",
  colors: ["G"],
  types: ["sorcery"],
  text: "Search your library for a basic land card and put it onto the battlefield tapped. Search your library and graveyard for a card named Nissa, Nature's Artisan, reveal it, put it into your hand, then shuffle.",
  targets: [],
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "search-library",
        filter: { supertype: "basic", type: "land" },
        destination: "battlefield",
        enterTapped: true,
        min: 0,
        max: 1,
        shufflesLater: true,
      },
      {
        kind: "search-library",
        filter: { name: "Nissa, Nature's Artisan" },
        destination: "hand",
        reveal: true,
        min: 0,
        max: 1,
        zones: "library-and-graveyard",
        shufflesLater: true,
      },
      { kind: "shuffle-library", searchers: true },
    ],
  },
});
