import { defineCard } from "../define.js";
import type { StaticCondition } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// ounk (a playtest plane). "When you planeswalk here" is "when you planeswalk
// to The Command Zone". "Their commander" is a commander they own (rule
// 903.3), either one of two (702.124e). Who controls theirs and who doesn't
// is found once, before anyone draws; the others each choose in turn order
// and then every commander put onto the battlefield enters at once (101.4).
// Put there, not cast: no commander tax, and none added.
//
// "An ability of your commander" is one of any commander the planar
// controller owns, wherever it triggers from (eminence in the command zone,
// a "when you cast this spell") and whoever controls it; not a delayed or
// reflexive ability it made (603.2d).
const ARRIVE_TEXT =
  "When you planeswalk here, each player who controls their commander draws a card. Other players may put their commander from the command zone onto the battlefield.";
const DOUBLE_TEXT =
  "If an ability of your commander would trigger during your turn, that ability triggers an additional time.";
const CHAOS_TEXT =
  "Whenever chaos ensues, the number of times each commander has been cast from the command zone becomes 0.";

const CONTROLS_THEIRS: StaticCondition = {
  kind: "of-player",
  player: "that-player",
  condition: { kind: "controls", filter: { isCommander: true, ownedBy: "you" }, atLeast: 1 },
};

export default defineCard({
  name: "The Command Zone",
  colors: [],
  types: ["plane"],
  subtypes: ["MagicCon"],
  text: `${ARRIVE_TEXT}\n${DOUBLE_TEXT}\n${CHAOS_TEXT} (This resets commander tax.)`,
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "your-turn" },
      doubleTriggersOf: { filter: { isCommander: true, ownedBy: "you" }, anywhere: true },
      text: DOUBLE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        whoIf: { kind: "not", of: CONTROLS_THEIRS },
        before: {
          kind: "for-each-player",
          who: "each-player",
          whoIf: CONTROLS_THEIRS,
          effect: { kind: "draw", amount: 1, who: "that-player" },
        },
        choicesHeld: true,
        effect: {
          kind: "look-and-choose",
          player: "that-player",
          zone: "command",
          min: 0,
          max: 1,
          destination: "battlefield",
          leftover: "stay",
        },
      },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "reset-commander-casts" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
