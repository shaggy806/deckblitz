import { defineCard } from "../define.js";

// EDHREC rank 16691.
//
// Rulings:
//   If a card you chose to exile leaves exile or somehow never moved to the exile zone in the
//     first place, Lumbering Battlement doesn't get +2/+2 for that card.
//   Auras attached to the exiled creatures will be put into their owners' graveyards. Any
//     Equipment will become unattached and remain on the battlefield. Any counters on the exiled
//     creatures will cease to exist. When the cards return to the battlefield, they will be new
//     objects with no connection to the cards that were exiled.
//   If Lumbering Battlement leaves the battlefield before its triggered ability resolves, you
//     can't exile any nontoken creatures.
//
// The exile lasts until this creature leaves (rule 610.3), and nothing is
// exiled once it already has (`source-on-battlefield`, the third ruling). The
// count is the cards in exile linked to this stint of it (rule 607.2a), so a
// card that has left exile no longer counts.

const ENTERS_TEXT =
  "When this creature enters, exile any number of other nontoken creatures you control until it leaves the battlefield.";
const PT_TEXT = "This creature gets +2/+2 for each card exiled with it.";

export default defineCard({
  name: "Lumbering Battlement",
  manaCost: "{4}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Beast"],
  power: 4,
  toughness: 5,
  keywords: ["vigilance"],
  text: `Vigilance\n${ENTERS_TEXT}\n${PT_TEXT}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      effect: {
        kind: "conditional",
        condition: { kind: "source-on-battlefield" },
        then: {
          kind: "choose-permanents",
          filter: { type: "creature", controlledBy: "you", token: false },
          exceptSource: true,
          upTo: { countOf: { type: "creature", controlledBy: "you", token: false } },
          then: { kind: "exile", target: 0, untilSourceLeaves: true },
          prompt: "Exile any number of other nontoken creatures you control until this creature leaves the battlefield",
        },
      },
      resolve: null,
      text: ENTERS_TEXT,
    },
  ],
  static: [
    {
      affects: { scope: "self" },
      grantPtPerCount: { aggregate: { aggregate: "count", filter: {}, in: "exiled-with-source" }, pt: [2, 2] },
      text: PT_TEXT,
    },
  ],
});
