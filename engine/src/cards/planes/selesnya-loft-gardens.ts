import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Doubling Season for every player (rule 614.16): whoever's effect it is
// and whoever's permanents they are. Counters put as a cost aren't an effect's.

const TOKENS_TEXT = "If an effect would create one or more tokens, it creates twice that many of those tokens instead.";
const COUNTERS_TEXT =
  "If an effect would put one or more counters on a permanent, it puts twice that many of those counters on that permanent instead.";
const CHAOS_TEXT =
  "Whenever chaos ensues, until end of turn, whenever you tap a land for mana, add one mana of any type that land produced.";

export default defineCard({
  name: "Selesnya Loft Gardens",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${TOKENS_TEXT}\n${COUNTERS_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "would-create-token", instead: { modify: { times: 2 } }, anyController: true },
      text: TOKENS_TEXT,
    },
    {
      affects: { scope: "self" },
      replacement: { event: "would-add-counter", instead: { modify: { times: 2 } }, byEffectOnly: true, anyController: true },
      text: COUNTERS_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "delayed-trigger",
        at: { whenever: { on: "tapped-for-mana", who: "you-control", filter: { type: "land" } } },
        effect: { kind: "add-mana", mana: "produced", amount: 1 },
        text: "Whenever you tap a land for mana, add one mana of any type that land produced.",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
