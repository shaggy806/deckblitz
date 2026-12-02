import { defineCard } from "../define.js";

// EDHREC rank 20123.
//
// One secret `choose` for a permanent with an `and`: each player is asked for
// a creature they control, then one they don't (`own`, so "you" is the
// chooser), every answer held until all are in (the ruling: written down and
// revealed together). Chosen, not targeted. A creature chosen more than once is
// destroyed once (the ruling): `for-each-voted` acts on each permanent once,
// all of them in one event.

const TEXT =
  "Each player secretly chooses a creature they control and a creature they don't control. Then those choices are revealed. Destroy each creature chosen this way.";

export default defineCard({
  name: "Call to the Void",
  manaCost: "{4}{B}",
  colors: ["B"],
  types: ["sorcery"],
  text: TEXT,
  targets: [],
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "vote",
        choose: true,
        secret: true,
        for: {
          permanent: { type: "creature", controlledBy: "you" },
          own: true,
          prompt: "Secretly choose a creature you control",
          and: { permanent: { type: "creature", controlledBy: "opponent" }, prompt: "Secretly choose a creature you don't control" },
        },
      },
      {
        kind: "for-each-voted",
        which: "voted",
        simultaneous: true,
        effect: { kind: "destroy", target: 0 },
      },
    ],
  },
});
