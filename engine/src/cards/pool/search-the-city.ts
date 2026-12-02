import { defineCard } from "../define.js";

// The cards are exiled face up, linked to this stint (rule 607.2a). "Play" is
// a land played or a spell cast (`plays-card`, the ruling); the trigger's
// filter reads the names of the cards exiled with it as the card is played.
// One card per card played (the ruling): one from among those with the
// played card's name. The "then" comes whether or not one was put back; it
// isn't sacrificed — so no extra turn — if it has left by then (the ruling).

const ENTER_TEXT = "When this enchantment enters, exile the top five cards of your library.";
const PLAY_TEXT =
  "Whenever you play a card with the same name as one of the exiled cards, you may put one of those cards with that name into its owner's hand. Then if there are no cards exiled with this enchantment, sacrifice it. If you do, take an extra turn after this one.";

export default defineCard({
  name: "Search the City",
  manaCost: "{4}{U}",
  colors: ["U"],
  types: ["enchantment"],
  text: `${ENTER_TEXT}\n${PLAY_TEXT}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      effect: { kind: "exile-from-library", amount: 5, linked: true },
      resolve: null,
      text: ENTER_TEXT,
    },
    {
      trigger: { on: "plays-card", who: "you", filter: { sameNameWith: "exiled-with-source" } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "look-and-choose",
            zone: "exiled-with-source",
            min: 0,
            max: 1,
            filter: { sameNameWith: "trigger-object" },
            destination: "hand",
            leftover: "stay",
          },
          {
            kind: "conditional",
            condition: { kind: "not", of: { kind: "exiled-with-source", atLeast: 1, now: true } },
            then: { kind: "sacrifice-source", then: { kind: "take-extra-turn" } },
          },
        ],
      },
      resolve: null,
      text: PLAY_TEXT,
    },
  ],
});
