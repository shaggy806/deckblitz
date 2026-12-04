import { defineCard } from "../define.js";

const LANDS_TEXT = "You may play any number of lands on each of your turns.";
const PAIN_TEXT =
  "Whenever you play a land, if it wasn't the first land you played this turn, this enchantment deals 1 damage to you.";

// Any number of land drops (`anyNumberOfLands`, rule 305.2). The damage is a
// `plays-land` trigger timed "the second land you played this turn, or any
// later one" (`nthEachTurn: 2, orLater`): the intervening "if" (603.4) can't
// change between the land being played and the trigger resolving, since
// which land was first is settled, so the timing wrapper says the same.
// Lands put onto the battlefield aren't played and count for neither.
export default defineCard({
  name: "Fastbond",
  manaCost: "{G}",
  colors: ["G"],
  types: ["enchantment"],
  text: `${LANDS_TEXT}\n${PAIN_TEXT}`,
  static: [{ affects: { scope: "self" }, anyNumberOfLands: true, text: LANDS_TEXT }],
  triggered: [
    {
      trigger: { on: "plays-land", who: "you", nthEachTurn: 2, orLater: true },
      targets: [],
      effect: { kind: "damage", amount: 1, who: "you" },
      resolve: null,
      text: PAIN_TEXT,
    },
  ],
});
