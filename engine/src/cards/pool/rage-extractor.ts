import { defineCard } from "../define.js";

// Its ruling: any spell with any Phyrexian mana symbol in its mana cost, whatever
// the symbol's colour and however it was paid — `phyrexianManaInCost` reads the
// mana cost, not the payment. (Oracle prints the symbol as {H}.)

const TEXT =
  "Whenever you cast a spell with {H} in its mana cost, this artifact deals damage equal to that spell's mana value to any target.";

export default defineCard({
  name: "Rage Extractor",
  manaCost: "{4}{R/P}",
  colors: ["R"],
  types: ["artifact"],
  text: `({R/P} can be paid with either {R} or 2 life.)\n${TEXT}`,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "you", filter: { phyrexianManaInCost: true } },
      targets: ["any-target"],
      effect: { kind: "damage", amount: { manaValueOf: "trigger-object" }, target: 0 },
      resolve: null,
      text: TEXT,
    },
  ],
});
