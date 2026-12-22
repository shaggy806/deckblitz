import { defineCard } from "../define.js";

// Serra's Jace's Realm's token (a playtest plane): a 4/4 with a name of its own.
const TEXT = "When this token becomes the target of a spell or ability, sacrifice it.";

export default defineCard({
  name: "Phantasmal Angel",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Angel", "Illusion"],
  power: 4,
  toughness: 4,
  keywords: ["flying"],
  text: `Flying\n${TEXT}`,
  triggered: [
    {
      trigger: { on: "becomes-target", who: "self" },
      targets: [],
      effect: { kind: "sacrifice-source" },
      resolve: null,
      text: TEXT,
    },
  ],
});
