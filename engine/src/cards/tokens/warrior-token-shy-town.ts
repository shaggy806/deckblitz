import { defineCard } from "../define.js";

// Shy Town's 2/2 red Warrior with haste and "Cowards can't block Warriors", as
// Boldwyr Intimidator says it: any Coward, any Warrior, whoever controls them.
// No token printing in the Oracle snapshot.

const CANT_BLOCK = "Cowards can't block Warriors.";

export default defineCard({
  name: "Warrior Token (Shy Town)",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Warrior"],
  power: 2,
  toughness: 2,
  keywords: ["haste"],
  text: `Haste\n${CANT_BLOCK}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", subtype: "Warrior" } },
      restrictions: [{ kind: "cant-be-blocked", by: { subtype: "Coward" } }],
      text: CANT_BLOCK,
    },
  ],
});
