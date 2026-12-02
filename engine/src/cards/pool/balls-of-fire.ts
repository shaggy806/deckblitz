import { defineCard } from "../define.js";

const ENTERS = "When this enchantment enters, you may put a name sticker on it.";
const BURN =
  "Whenever you put a sticker on this enchantment, it deals damage equal to the number of o's in name stickers on this enchantment to any target.";

export default defineCard({
  name: "_____ Balls of Fire",
  manaCost: "{3}{R}",
  colors: ["R"],
  types: ["enchantment"],
  text: `${ENTERS}\n${BURN}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: { kind: "put-sticker", sticker: "name", optional: true },
      text: ENTERS,
    },
    {
      trigger: { on: "event", event: "puts-sticker", who: "self", by: "you" },
      targets: ["any-target"],
      resolve: null,
      effect: { kind: "damage", target: 0, amount: { stickersOn: "source", kind: "name", letter: "o" } },
      text: BURN,
    },
  ],
});
