import { defineCard } from "../define.js";

// EDHREC rank 20787.

export default defineCard({
  name: "Goramou the Coral-Taken",
  manaCost: "{1}{R}{G}",
  colors: ["R", "G"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Shark"],
  power: 3,
  toughness: 4,
  text: "When Goramou enters, create a Blood token. (It's an artifact with \"{1}, {T}, Discard a card, Sacrifice this token: Draw a card.\")\nWhenever you discard one or more land cards, you may exile one of them from your graveyard. If you do, put that card onto the battlefield tapped at the beginning of the next end step.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Blood Token", count: 1 },
      resolve: null,
      text: "When Goramou enters, create a Blood token.",
    },
    {
      trigger: { on: "discards", who: "you", filter: { type: "land" } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "look-and-choose",
            zone: "graveyard",
            min: 0,
            max: 1,
            filter: { inSet: "trigger-batch", type: "land" },
            destination: "exile",
            leftover: "stay",
            prompt: "You may exile one of the discarded land cards. If you do, it enters tapped at the next end step.",
          },
          {
            kind: "conditional",
            condition: { kind: "this-way", what: "exiled", atLeast: 1 },
            then: {
              kind: "delayed-trigger",
              at: { step: "end" },
              remember: { exiled: { set: { thisWay: "exiled" } } },
              effect: { kind: "put-onto-battlefield", target: { remembered: "exiled" }, enterTapped: true },
              text: "Put that card onto the battlefield tapped.",
            },
          },
        ],
      },
      resolve: null,
      text: "Whenever you discard one or more land cards, you may exile one of them from your graveyard. If you do, put that card onto the battlefield tapped at the beginning of the next end step.",
    },
  ],
  // "One of them": a land card discarded in that event and still in your
  // graveyard (`trigger-batch`). "That card" at the next end step is the one
  // exiled, found in exile then (rule 400.7: none if it has left exile).
});
