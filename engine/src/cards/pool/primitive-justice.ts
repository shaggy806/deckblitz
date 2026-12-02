import { defineCard } from "../define.js";

// Two additional costs each paid any number of times and counted apart (rule
// 118.8): `kicker` with `second`, `multi` and `keyword: "additional cost"`.
// Every payment adds a target (`timesKicked` is the total); each {1}{G} also
// gains 1 life (`ofSecond`). The same artifact can't be targeted twice (the
// ruling; rule 115.3).

export default defineCard({
  name: "Primitive Justice",
  manaCost: "{1}{R}",
  colors: ["R"],
  types: ["sorcery"],
  text:
    "As an additional cost to cast this spell, you may pay {1}{R} and/or {1}{G} any number of times.\n" +
    "Destroy target artifact. For each additional {1}{R} you paid, destroy another target artifact. For each additional {1}{G} you paid, destroy another target artifact, and you gain 1 life.",
  kicker: { cost: "{1}{R}", second: "{1}{G}", multi: true, keyword: "additional cost" },
  targets: [
    {
      kind: "any-number",
      of: "artifact",
      min: { sum: [{ timesKicked: "source" }, 1] },
      max: { sum: [{ timesKicked: "source" }, 1] },
    },
  ],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "for-each-target", from: 0, simultaneous: true, effect: { kind: "destroy", target: 0 } },
      { kind: "gain-life", amount: { timesKicked: "source", ofSecond: true } },
    ],
  },
});
