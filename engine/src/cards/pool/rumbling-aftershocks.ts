import { defineCard } from "../define.js";

// Worldwake (WWK). The target is chosen as the ability goes on the stack, and
// "you may" is asked as it resolves. "The number of times that spell was
// kicked" is `{ timesKicked: "trigger-spell" }`: that spell as it is on the
// stack, or as it last was there if it has been countered in response
// (rule 608.2h) — once for a plain kicker, the count for multikicker.

const TEXT =
  "Whenever you cast a kicked spell, you may have this enchantment deal damage to any target equal to the number of times that spell was kicked.";

export default defineCard({
  name: "Rumbling Aftershocks",
  manaCost: "{4}{R}",
  colors: ["R"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "you", filter: { kicked: true } },
      targets: ["any-target"],
      effect: {
        kind: "may",
        prompt: "Have Rumbling Aftershocks deal damage to that target?",
        effect: { kind: "damage", amount: { timesKicked: "trigger-spell" }, target: 0 },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
