import { defineCard } from "../define.js";

// EDHREC rank 23716.
//
// Rulings:
//   If a split card is turned face up, the ability counters all spells with the same name as
//     either side of that split card.
//   The only cards you turn face up are the cards exiled with the Grimoire Thief that was
//     sacrificed.
//   The last ability counters all spells on the stack with any of the appropriate names, no
//     matter who controls them.
//   Once a player gains control of Grimoire Thief, that player can look at all cards it exiled,
//     even if those cards were exiled while someone else controlled Grimoire Thief.
//   Once a player is allowed to look at the exiled face-down cards, that player may continue to
//     do so even after Grimoire Thief leaves the battlefield or another player gains control of it.
//
// The cards are exiled face down and linked to this creature (rule 607.2a):
// `faceDown: "linked-controller"` lets its controller look, and whoever comes
// to control it after, each going on looking once allowed (406.3). The
// sacrifice ability turns the linked cards face up, then counters every spell
// on the stack sharing a name with one of them (`sameNameWith`, rule 201.2a:
// either half of a split card), read off the stint it was sacrificed from.

const TAPPED_TEXT =
  "Whenever this creature becomes tapped, exile the top three cards of target opponent's library face down.";
const LOOK_TEXT = "You may look at cards exiled with this creature.";
const COUNTER_TEXT =
  "{U}, Sacrifice this creature: Turn all cards exiled with this creature face up. Counter all spells with those names.";

export default defineCard({
  name: "Grimoire Thief",
  manaCost: "{U}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Merfolk", "Rogue"],
  power: 2,
  toughness: 2,
  text: `${TAPPED_TEXT}\n${LOOK_TEXT}\n${COUNTER_TEXT}`,
  triggered: [
    {
      trigger: { on: "becomes-tapped", who: "self" },
      targets: ["opponent"],
      effect: { kind: "exile-from-library", whose: 0, amount: 3, linked: true, faceDown: "linked-controller" },
      resolve: null,
      text: TAPPED_TEXT,
    },
  ],
  activated: [
    {
      cost: { mana: "{U}", tap: false, sacrifice: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "turn-exiled-face-up" },
          {
            kind: "for-each-on-stack",
            spells: true,
            filter: { sameNameWith: "exiled-with-source" },
            effect: { kind: "counter", target: 0 },
          },
        ],
      },
      resolve: null,
      text: COUNTER_TEXT,
    },
  ],
});
