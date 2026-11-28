import { defineCard } from "../define.js";
import { ward } from "../helpers.js";

// Lightning Axe's "discard a card or pay {N}" as the additional cost; the
// ward's two costs are `WardCost.or`: each the targeting player can pay is a
// mode of the ward's question, its {2} paid only if that one is chosen.
export default defineCard({
  name: "Titania, Rugged Rumbler",
  manaCost: "{2}{B/G}",
  colors: ["B", "G"],
  types: ["creature"],
  supertypes: ["legendary"],
  subtypes: ["Human", "Villain"],
  power: 5,
  toughness: 5,
  text: "As an additional cost to cast this spell, discard a card or pay {2}.\nWard—Discard a card or pay {2}.",
  additionalCost: {
    options: [
      { text: "Discard a card", also: { text: "Discard a card", do: { kind: "discard", target: "you", amount: 1 } } },
      { text: "Pay {2}", mana: "{2}" },
    ],
  },
  triggered: [ward({ discard: 1, or: [{ mana: "{2}" }] })],
});
