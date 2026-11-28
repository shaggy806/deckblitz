import { defineCard } from "../define.js";

// An optional additional cost paid any number of times that isn't
// multikicker (rule 118.8): `kicker` with `multi: true` and `keyword:
// "additional cost"`, so nothing else sees a kicked spell (702.33d is
// kicker's own). How many times it was paid is `timesKicked`.

export default defineCard({
  name: "Taste of Paradise",
  manaCost: "{3}{G}",
  colors: ["G"],
  types: ["sorcery"],
  text: "As an additional cost to cast this spell, you may pay {1}{G} any number of times.\nYou gain 3 life plus an additional 3 life for each additional {1}{G} you paid.",
  kicker: { cost: "{1}{G}", multi: true, keyword: "additional cost" },
  effect: { kind: "gain-life", amount: { sum: [3, { product: [3, { timesKicked: "source" }] }] } },
});
