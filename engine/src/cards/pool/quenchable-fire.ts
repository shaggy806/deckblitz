import { defineCard } from "../define.js";

// EDHREC rank 31730.
// The delayed ability keeps the spell's target, so the additional damage goes
// to the player or planeswalker targeted even if the first 3 was prevented or
// redirected (the ruling). Who may pay {U}: that player, or whoever controls
// that planeswalker when paying (read live; nobody once it has left). Paying
// is a special action (rule 116.2c), and a paid ability never triggers.
const TEXT =
  "Quenchable Fire deals 3 damage to target player or planeswalker. It deals an additional 3 damage to that player or planeswalker at the beginning of your next upkeep step unless that player or that planeswalker's controller pays {U} before that step.";

export default defineCard({
  name: "Quenchable Fire",
  manaCost: "{3}{R}",
  colors: ["R"],
  types: ["sorcery"],
  text: TEXT,
  targets: ["player-or-planeswalker"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "damage", amount: 3, target: 0 },
      {
        kind: "delayed-trigger",
        at: { step: "upkeep", whose: "you" },
        unlessPaid: { by: { controllerOf: 0 }, cost: "{U}" },
        effect: { kind: "damage", amount: 3, target: 0 },
        text: "Quenchable Fire deals an additional 3 damage to that player or planeswalker unless {U} was paid before this step.",
      },
    ],
  },
});
