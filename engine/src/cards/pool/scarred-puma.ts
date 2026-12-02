import { defineCard } from "../define.js";

// Invasion (INV). EDHREC rank 32179. A restriction on the whole declaration
// of attackers (rule 508.1c), as Okk's is: `CantAttack.unlessJoinedBy`, one
// of the others declared beside it black or green as attackers are declared.

const TEXT = "This creature can't attack unless a black or green creature also attacks.";

export default defineCard({
  name: "Scarred Puma",
  manaCost: "{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Cat"],
  power: 2,
  toughness: 1,
  text: TEXT,
  static: [
    {
      affects: { scope: "self" },
      restrictions: [
        {
          kind: "cant-attack",
          unlessJoinedBy: {
            anyOf: [
              { type: "creature", colors: ["B"] },
              { type: "creature", colors: ["G"] },
            ],
          },
        },
      ],
      text: TEXT,
    },
  ],
});
