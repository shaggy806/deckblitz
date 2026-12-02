import { defineCard } from "../define.js";

// Weatherlight (WTH). A state trigger (rule 603.8): it triggers as soon as
// any player has an empty hand — mid-resolution too, between a Wheel of
// Fortune's discard and its draws (`emit` looks again after any card goes
// into or out of a hand) — and not again while an instance is waiting or on
// the stack. "If this permanent is an enchantment" is checked as it triggers
// and as it resolves (603.4); once it has become a creature it's no longer
// an enchantment (205.1a), so it doesn't trigger again.

const TEXT = "When a player has no cards in hand, if this permanent is an enchantment, it becomes a 4/4 Crocodile creature.";

export default defineCard({
  name: "Veiled Crocodile",
  manaCost: "{2}{U}",
  colors: ["U"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: {
        on: "state",
        state: { kind: "of-player", player: "a-player", condition: { kind: "hand-size", atMost: 0 } },
      },
      condition: { kind: "source", filter: { type: "enchantment" } },
      targets: [],
      effect: {
        kind: "become",
        target: "source",
        power: 4,
        toughness: 4,
        setTypes: ["creature"],
        setSubtypes: ["Crocodile"],
        duration: "permanent",
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
