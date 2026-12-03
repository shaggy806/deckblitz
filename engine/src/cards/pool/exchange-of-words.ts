import { defineCard } from "../define.js";

// Rule 612.5 names this card: a text-changing effect (701.12h, layer 3) for
// as long as it remains on the battlefield. Each creature's rules text becomes
// the other's as it was when the trigger resolved; names, costs, colors, types
// and P/T stay. Gone before the trigger resolves, or either target illegal,
// and nothing is exchanged (701.12a, 611.2b — the rulings); either creature
// leaving later ends nothing for the other.
const ENTERS =
  "When this enchantment enters, choose two target creatures. For as long as this enchantment remains on the battlefield, exchange the text boxes of those creatures.";

export default defineCard({
  name: "Exchange of Words",
  manaCost: "{1}{U}{U}",
  colors: ["U"],
  types: ["enchantment"],
  text: ENTERS,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: ["creature", { kind: "other", of: "creature", than: { slot: 0 } }],
      effect: { kind: "exchange-text-boxes", objects: [0, 1], duration: "while-source" },
      resolve: null,
      text: ENTERS,
    },
  ],
});
