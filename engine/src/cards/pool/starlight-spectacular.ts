import { defineCard } from "../define.js";

// EDHREC rank 11535.
// "Choose creatures you control one at a time": a `repeat`, one pass for each
// creature you control (each token of a stack its own creature), each pass a
// choice of one not chosen on an earlier pass — so the last is chosen for you.
// The creature chosen on pass N had N - 1 chosen before it.

const TEXT =
  "Parade! — At the beginning of combat on your turn, choose creatures you control one at a time until each creature you control has been chosen. Each of those creatures gets +1/+1 until end of turn for each creature chosen before it.";

export default defineCard({
  name: "Starlight Spectacular",
  manaCost: "{2}{W}{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: `${TEXT} (Places everyone! The first creature in line gets +0/+0.)`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "you" },
      targets: [],
      effect: {
        kind: "repeat",
        times: { countOf: { type: "creature", controlledBy: "you" } },
        effect: {
          kind: "choose-permanents",
          filter: { type: "creature", controlledBy: "you", notThisWay: "chosen", thisWayScope: "across-passes" },
          min: 1,
          upTo: 1,
          thenTogether: true,
          prompt: "Choose the next creature in the parade",
          then: {
            kind: "modify-pt",
            target: 0,
            power: { sum: [{ repeatPass: true }, -1] },
            toughness: { sum: [{ repeatPass: true }, -1] },
            duration: "end-of-turn",
          },
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
