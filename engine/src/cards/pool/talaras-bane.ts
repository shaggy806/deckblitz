import { defineCard } from "../define.js";

// EDHREC rank 31028.
//
// Rulings:
//   If the creature card has "*" in its power or toughness, the ability that defines "*" works
//     in all zones. Note that the card is in the opponent's hand when Talara's Bane checks its
//     toughness.
//
// The card is chosen and stays in the hand (`destination: "stay"`), so its toughness is read
// there, before the discard (the ruling); then that one card is discarded (`discard-card` of
// `{ thisWay: "chosen" }`). With no green or white creature card, nothing is chosen: no life, no
// discard.

export default defineCard({
  name: "Talara's Bane",
  manaCost: "{1}{B}",
  colors: ["B"],
  types: ["sorcery"],
  text: "Target opponent reveals their hand. You choose a green or white creature card from it. You gain life equal to that creature card's toughness, then that player discards that card.",
  targets: ["opponent"],
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "discard-chosen",
        target: 0,
        filter: { type: "creature", anyOf: [{ colors: ["G"] }, { colors: ["W"] }] },
        destination: "stay",
      },
      { kind: "gain-life", amount: { toughnessOf: { thisWay: "chosen" } } },
      { kind: "discard-card", target: { thisWay: "chosen" } },
    ],
  },
});
