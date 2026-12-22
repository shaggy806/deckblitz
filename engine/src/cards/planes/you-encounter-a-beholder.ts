import { defineCard } from "../define.js";
import type { DieResultRow, EffectSpec } from "../../effects.js";

// ounk (a playtest phenomenon). Each player rolls and does what their own
// result says, one player at a time in turn order from the planar controller,
// who is the active player (rule 901.6). "Their commander" is a commander they
// own, looked for on the battlefield under their control as they roll; two d20
// with the lower ignored is one roll (706.6), whose result is the die kept.
const ENCOUNTER_TEXT =
  "When you encounter this phenomenon, starting with you, each player rolls a d20. Players who control their commander roll with advantage. (They roll 2d20 and ignore the lower roll.)";
const TABLE_TEXT =
  "1-9 | Create a Treasure token.\n10-19 | Draw a card.\n20 | Create a Treasure token, draw a card, then you may cast a spell from your hand without paying its mana cost.";

const TREASURE: EffectSpec = { kind: "create-token", token: "Treasure Token", count: 1 };
const DRAW: EffectSpec = { kind: "draw", amount: 1 };
const TABLE: readonly DieResultRow[] = [
  { min: 1, max: 9, effect: TREASURE },
  { min: 10, max: 19, effect: DRAW },
  { min: 20, effect: { kind: "sequence", effects: [TREASURE, DRAW, { kind: "cast-now", from: "hand", free: true }] } },
];

export default defineCard({
  name: "You Encounter a Beholder!",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT}\n${TABLE_TEXT}\n(Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        effect: {
          kind: "as-player",
          who: "that-player",
          effect: {
            kind: "conditional",
            condition: {
              kind: "of-player",
              player: "that-player",
              condition: { kind: "controls", filter: { isCommander: true, ownedBy: "you" }, atLeast: 1 },
            },
            then: { kind: "roll-dice", sides: 20, count: 2, keepHighest: 1, table: TABLE },
            else: { kind: "roll-dice", sides: 20, table: TABLE },
          },
        },
      },
      resolve: null,
      text: `${ENCOUNTER_TEXT}\n${TABLE_TEXT}`,
    },
  ],
});
