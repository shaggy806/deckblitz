import { defineCard } from "../define.js";

const YOURS = { type: "creature", controlledBy: "you" } as const;

// X is read once, before the effect changes anything (rule 608.2h), so the pump
// goes first: trample takes away a bonus for creatures with no abilities
// (Muraganda Petroglyphs).
export default defineCard({
  name: "Overwhelming Stampede",
  manaCost: "{3}{G}{G}",
  colors: ["G"],
  types: ["sorcery"],
  text:
    "Until end of turn, creatures you control gain trample and get +X/+X, where X is the greatest power among creatures you control.",
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "modify-pt-all",
        filter: YOURS,
        power: { aggregate: "max", of: "power", filter: YOURS },
        toughness: { aggregate: "max", of: "power", filter: YOURS },
        duration: "end-of-turn",
      },
      { kind: "grant-keyword-all", filter: YOURS, keyword: "trample", duration: "end-of-turn" },
    ],
  },
});
