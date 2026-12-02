import { defineCard } from "../define.js";

// EDHREC rank 31417. Both counts are taken as it resolves. With the opponent
// gone illegal by then, the number of creatures they control can't be found
// out, so no damage is dealt (rule 608.2b); with the creature gone illegal,
// there's nothing to deal it to.

const TEXT =
  "Superior Numbers deals damage to target creature equal to the number of creatures you control in excess of the number of creatures target opponent controls.";

export default defineCard({
  name: "Superior Numbers",
  manaCost: "{G}{G}",
  colors: ["G"],
  types: ["sorcery"],
  text: TEXT,
  targets: ["creature", "opponent"],
  effect: {
    kind: "damage",
    target: 0,
    amount: {
      difference: [
        { countOf: { type: "creature", controlledBy: "you" } },
        { countOf: { type: "creature", controlledBy: "you" }, forTarget: 1 },
      ],
    },
  },
});
