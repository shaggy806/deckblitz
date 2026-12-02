import { defineCard } from "../define.js";

const ENTERS =
  "When this creature enters, you may put a name sticker on it. Put a +1/+1 counter on it for each unique vowel on that sticker. (The vowels are A, E, I, O, U, and Y.)";

// Its blank is joined to "-o-saurus" by a hyphen: one word (rule 123.6a),
// whose blank a sticker put before it fills ("Hot-o-saurus", `nameWithSticker`).
export default defineCard({
  name: "_____-o-saurus",
  manaCost: "{4}{G}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Alien", "Dinosaur"],
  power: 3,
  toughness: 3,
  keywords: ["trample"],
  text: `Trample\n${ENTERS}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: {
        kind: "put-sticker",
        sticker: "name",
        optional: true,
        count: "unique-vowels",
        then: { kind: "add-counter", target: "source", counter: "+1/+1", amount: "x" },
      },
      text: ENTERS,
    },
  ],
});
