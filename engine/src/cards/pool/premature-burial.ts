import { defineCard } from "../define.js";

// EDHREC rank 30359.
//
// "Entered since your last turn ended" is the journal's `entered` entries in
// the window `since-your-last-turn` (every turn after your most recent one
// before this, this turn included; with no turn of yours yet, all of them),
// for this creature in its current stint (rule 400.7: one that left and came
// back entered again, as a new object).

export default defineCard({
  name: "Premature Burial",
  manaCost: "{1}{B}",
  colors: ["B"],
  types: ["sorcery"],
  text: "Destroy target nonblack creature that entered since your last turn ended.",
  targets: [
    {
      kind: "permanent",
      filter: {
        type: "creature",
        notColors: ["B"],
        journaled: { what: "entered", window: "since-your-last-turn" },
      },
    },
  ],
  effect: { kind: "destroy", target: 0 },
});
