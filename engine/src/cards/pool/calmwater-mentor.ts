import { defineCard } from "../define.js";

// EDHREC rank 24383.

export default defineCard({
  name: "Calmwater Mentor",
  manaCost: "{2}{W}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Seal", "Monk"],
  power: 3,
  toughness: 2,
  text: "When this creature enters, you may search your library for up to two creature cards with power 2 or less, reveal them, put them into your hand, then shuffle.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Search your library for up to two creature cards with power 2 or less?",
        effect: {
          kind: "search-library",
          filter: { type: "creature", power: { op: "lte", n: 2 } },
          destination: "hand",
          min: 0,
          max: 2,
          reveal: true,
        },
      },
      resolve: null,
      text: "When this creature enters, you may search your library for up to two creature cards with power 2 or less, reveal them, put them into your hand, then shuffle.",
    },
  ],
});
