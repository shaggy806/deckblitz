import { defineCard } from "../define.js";

const ENTERS = "When this enchantment enters, you may put a name sticker on it.";
const TAP =
  "Whenever you put a sticker on this enchantment, tap up to X target creatures, where X is the number of u's in name stickers on this enchantment.";

export default defineCard({
  name: "Make a _____ Splash",
  manaCost: "{2}{U}",
  colors: ["U"],
  types: ["enchantment"],
  keywords: ["flash"],
  text: `Flash\n${ENTERS}\n${TAP}`,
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
      targets: [
        {
          kind: "any-number",
          of: "creature",
          max: { stickersOn: "source", kind: "name", letter: "u" },
        },
      ],
      resolve: null,
      effect: { kind: "for-each-target", from: 0, simultaneous: true, effect: { kind: "tap", target: 0 } },
      text: TAP,
    },
  ],
});
