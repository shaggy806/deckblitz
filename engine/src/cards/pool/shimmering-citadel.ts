import { defineCard } from "../define.js";

// EDHREC rank 32506.

export default defineCard({
  name: "Shimmering Citadel",
  colors: [],
  types: ["land"],
  text: "This land enters tapped.\n{T}: Add {W} or {U}.\nExhaust — {3}{W}{U}, {T}: You draw two cards and gain 1 life. Put a depletion counter on this land. (Activate each exhaust ability only once.)",
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [],
      effect: { kind: "add-mana", mana: { oneOf: ["W", "U"] }, amount: 1 },
      resolve: null,
      text: "{T}: Add {W} or {U}.",
    },
    {
      cost: { mana: "{3}{W}{U}", tap: true },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 2 },
          { kind: "gain-life", amount: 1 },
          { kind: "add-counter", target: "source", counter: "depletion", amount: 1 },
        ],
      },
      resolve: null,
      text: "Exhaust — {3}{W}{U}, {T}: You draw two cards and gain 1 life. Put a depletion counter on this land.",
      exhaust: true,
    },
  ],
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "enters-battlefield", tapped: true },
      text: "This land enters tapped.",
    },
  ],
});
