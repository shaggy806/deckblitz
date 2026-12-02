import { defineCard } from "../define.js";

// "When you do" (rule 603.12): the reflexive trigger only once a sticker is
// on (`then` follows only then), X read from that sticker as it went on.
const ENTERS =
  "When this creature enters, you may put a name sticker on it. When you do, up to X target creatures each get -1/-1 until end of turn, where X is the number of unique vowels on that sticker.";

export default defineCard({
  name: "Wolf in _____ Clothing",
  manaCost: "{3}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Wolf", "Guest"],
  power: 2,
  toughness: 3,
  text: `${ENTERS} (The vowels are A, E, I, O, U, and Y.)`,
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
        then: {
          kind: "reflexive-trigger",
          targets: [{ kind: "any-number", of: "creature", max: { triggerValue: true } }],
          value: "x",
          effect: {
            kind: "for-each-target",
            from: 0,
            simultaneous: true,
            effect: { kind: "modify-pt", target: 0, power: -1, toughness: -1, duration: "end-of-turn" },
          },
          text: "Up to X target creatures each get -1/-1 until end of turn.",
        },
      },
      text: ENTERS,
    },
  ],
});
