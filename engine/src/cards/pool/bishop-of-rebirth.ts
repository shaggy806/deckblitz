import { defineCard } from "../define.js";

// EDHREC rank 11644. Ixalan.

export default defineCard({
  name: "Bishop of Rebirth",
  manaCost: "{3}{W}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Vampire", "Cleric"],
  power: 3,
  toughness: 4,
  keywords: ["vigilance"],
  text: "Vigilance\nWhenever this creature attacks, you may return target creature card with mana value 3 or less from your graveyard to the battlefield.",
  triggered: [
    {
      trigger: { on: "attacks", who: "self" },
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature", manaValue: { op: "lte", n: 3 } } }],
      effect: {
        kind: "may",
        prompt: "Return the target creature card from your graveyard to the battlefield?",
        effect: { kind: "put-onto-battlefield", target: 0, underYourControl: true },
      },
      resolve: null,
      text: "Whenever this creature attacks, you may return target creature card with mana value 3 or less from your graveyard to the battlefield.",
    },
  ],
});
