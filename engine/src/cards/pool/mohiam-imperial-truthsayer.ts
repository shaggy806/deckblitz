import { defineCard } from "../define.js";

// EDHREC rank 25268.

export default defineCard({
  name: "Mohiam, Imperial Truthsayer",
  manaCost: "{1}{U}{B}",
  colors: ["U", "B"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Advisor"],
  power: 1,
  toughness: 3,
  text: "{T}: Look at the top card of target player's library. You may put it into their graveyard.\nAt the beginning of your end step, you may pay {2}. When you do, exile the top card of two target players' libraries. For each nonland card exiled this way, its owner loses life equal to its mana value and it becomes plotted. (Its owner may cast it as a sorcery on a later turn without paying its mana cost.)",
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: ["player"],
      effect: {
        kind: "look-and-choose",
        from: { target: 0 },
        zone: "library",
        count: 1,
        min: 0,
        max: 1,
        destination: "graveyard",
        leftover: "stay",
      },
      resolve: null,
      text: "{T}: Look at the top card of target player's library. You may put it into their graveyard.",
    },
  ],
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: [],
      // Two different players (rule 115.3), one top card each. Each card's
      // owner is the player whose library it left, so each player loses life
      // for their own nonland card, once.
      effect: {
        kind: "may",
        prompt: "Pay {2} to exile the top card of two target players' libraries?",
        cost: "{2}",
        effect: {
          kind: "reflexive-trigger",
          targets: ["player", { kind: "other", of: "player", than: { slots: [0] } }],
          effect: {
            kind: "sequence",
            effects: [
              { kind: "exile-from-library", whose: 0, amount: 1 },
              { kind: "exile-from-library", whose: 1, amount: 1 },
              {
                kind: "lose-life",
                who: "each-player",
                amount: {
                  aggregate: "sum",
                  of: "mana-value",
                  filter: { notTypes: ["land"] },
                  in: { thisWay: "exiled", who: "each", byOwner: true },
                },
              },
              { kind: "become-plotted", target: "exiled-this-way", filter: { notTypes: ["land"] } },
            ],
          },
          text: "When you do, exile the top card of two target players' libraries. For each nonland card exiled this way, its owner loses life equal to its mana value and it becomes plotted.",
        },
      },
      resolve: null,
      text: "At the beginning of your end step, you may pay {2}. When you do, exile the top card of two target players' libraries. For each nonland card exiled this way, its owner loses life equal to its mana value and it becomes plotted.",
    },
  ],
});
