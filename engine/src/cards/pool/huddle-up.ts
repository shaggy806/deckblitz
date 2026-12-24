import { defineCard } from "../define.js";

export default defineCard({
  name: "Huddle Up",
  manaCost: "{2}{U}",
  colors: ["U"],
  types: ["sorcery"],
  assist: true,
  text: "Assist (Another player can pay up to {2} of this spell's cost.)\nTwo target players each draw a card.",
  targets: ["player", { kind: "other", of: "player", than: { slots: [0] } }],
  // In turn order (rule 121.2c).
  effect: { kind: "for-each-target", from: 0, simultaneous: true, effect: { kind: "draw", amount: 1, target: 0 } },
});
