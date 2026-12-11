import { defineCard } from "../define.js";

// "You may pay {1} any time you could cast an instant" is an action the
// effect lets its player take later: a special action (rule 116.2c — "Some
// effects allow a player to take an action at a later time … A player can
// take such an action any time they have priority"), so it doesn't use the
// stack, and it may be taken as often as {1} can be paid until end of turn.
// Each time, the next 1 damage to the spell's target is prevented — none if
// that permanent has since left the battlefield (rule 400.7).

const TEXT =
  "Prevent the next X damage that would be dealt to any target this turn. Until end of turn, you may pay {1} any time you could cast an instant. If you do, prevent the next 1 damage that would be dealt to that permanent or player this turn.";

export default defineCard({
  name: "Guardian Angel",
  manaCost: "{X}{W}",
  colors: ["W"],
  types: ["instant"],
  text: TEXT,
  targets: ["any-target"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "prevent-damage", target: 0, amount: "x" },
      {
        kind: "pay-any-time",
        cost: "{1}",
        effect: { kind: "prevent-damage", target: 0, amount: 1 },
        text: "Prevent the next 1 damage that would be dealt to that permanent or player this turn.",
      },
    ],
  },
});
