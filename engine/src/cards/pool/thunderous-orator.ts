import { defineCard } from "../define.js";

const ATTACK_TEXT =
  "Whenever this creature attacks, it gains flying until end of turn if you control a creature with flying. The same is true for first strike, double strike, deathtouch, indestructible, lifelink, menace, and trample.";

export default defineCard({
  name: "Thunderous Orator",
  manaCost: "{1}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Kor", "Wizard"],
  power: 2,
  toughness: 2,
  keywords: ["vigilance"],
  text: `Vigilance\n${ATTACK_TEXT}`,
  triggered: [
    {
      trigger: { on: "attacks", who: "self" },
      targets: [],
      // Read as the ability resolves (the ruling), as Majestic Myriarch's.
      effect: {
        kind: "become",
        target: "source",
        duration: "end-of-turn",
        sharesKeywords: {
          from: { type: "creature", controlledBy: "you" },
          keywords: ["flying", "first-strike", "double-strike", "deathtouch", "indestructible", "lifelink", "menace", "trample"],
        },
      },
      resolve: null,
      text: ATTACK_TEXT,
    },
  ],
});
