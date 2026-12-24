import { defineCard } from "../define.js";
import { thisOrAnother } from "../helpers.js";

export default defineCard({
  name: "Archon of Redemption",
  manaCost: "{3}{W}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Archon"],
  power: 3,
  toughness: 4,
  keywords: ["flying"],
  text:
    "Flying\n" +
    "Whenever Archon of Redemption or another creature you control with flying " +
    "enters, you may gain life equal to that creature's power.",
  triggered: [
    ...thisOrAnother({
      trigger: {
        on: "enters-battlefield",
        who: "you-control",
        filter: { type: "creature", keyword: "flying" },
      },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Gain life equal to that creature's power?",
        // Its power as this resolves, or as it last existed (the ruling).
        effect: { kind: "gain-life", amount: { powerOf: "trigger-object" } },
      },
      resolve: null,
      text:
        "Whenever Archon of Redemption or another creature you control with flying " +
        "enters, you may gain life equal to that creature's power.",
    }),
  ],
});
