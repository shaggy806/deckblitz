import { defineCard } from "../define.js";

// EDHREC rank 27814.
//
// The opponent is chosen just before it moves (`choosePlayerOnEnter`, rule
// 614.1c), and the counters are counted from that player's side as it enters
// (`controlledBy: "chosen-player"`): no one can act between the two (its
// ruling).
//
// Rulings:
//   You choose an opponent while Canker Abomination is entering the
//   battlefield. No player may take actions between the time you choose the
//   opponent and the time Canker Abomination gets -1/-1 counters.

const TEXT =
  "As this creature enters, choose an opponent. This creature enters with a -1/-1 counter on it for each creature that player controls.";

export default defineCard({
  name: "Canker Abomination",
  manaCost: "{2}{B/G}{B/G}",
  colors: ["B", "G"],
  types: ["creature"],
  subtypes: ["Treefolk", "Horror"],
  power: 6,
  toughness: 6,
  text: TEXT,
  choosePlayerOnEnter: "opponent",
  static: [
    {
      affects: { scope: "self" },
      replacement: {
        event: "enters-battlefield",
        counters: {
          kind: "-1/-1",
          amount: { countOf: { type: "creature", controlledBy: "chosen-player" }, excludeSelf: true },
        },
      },
      text: TEXT,
    },
  ],
});
