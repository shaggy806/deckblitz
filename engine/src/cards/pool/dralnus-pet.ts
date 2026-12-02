import { defineCard } from "../define.js";

// Planeshift. Kicker of mana and a discard of a kind (rule 702.33a — any cost): `kicker.also`'s
// `discard` with `discardFilter`, which card chosen as the cost is paid once the spell is on the
// stack (601.2h) and remembered as `{ paid: "discarded" }`. "Enters with flying" is the flying for as
// long as it stays (as Anavolver's), the counters an enters replacement (rule 614.1c).
//
// Rulings:
//   - If Dralnu's Pet is kicked, Dralnu's Pet will have flying from the moment it enters. This will
//     trigger abilities that look for a creature with flying entering.
//   - If a card or token enters as a copy of a permanent, the new permanent isn't kicked, even if the
//     original was.
//   - If you put a permanent with a kicker ability onto the battlefield without casting it, you can't
//     kick it.

const KICKED_TEXT =
  "If this creature was kicked, it enters with flying and with X +1/+1 counters on it, where X is the discarded card's mana value.";

export default defineCard({
  name: "Dralnu's Pet",
  manaCost: "{1}{U}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Shapeshifter"],
  power: 2,
  toughness: 2,
  kicker: {
    cost: "{2}{B}",
    also: { text: "Discard a creature card", discard: 1, discardFilter: { type: "creature" } },
  },
  text:
    "Kicker—{2}{B}, Discard a creature card. (You may pay {2}{B} and discard a creature card in addition to any other costs as you cast this spell.)\n" +
    KICKED_TEXT,
  static: [
    {
      affects: { scope: "self" },
      replacement: {
        event: "enters-battlefield",
        counters: {
          kind: "+1/+1",
          amount: { ifCondition: { kind: "self-kicked" }, then: { manaValueOf: { paid: "discarded" } }, else: 0 },
        },
      },
      text: KICKED_TEXT,
    },
    {
      affects: { scope: "self" },
      condition: { kind: "self-kicked" },
      grantKeywords: ["flying"],
      text: KICKED_TEXT,
    },
  ],
});
