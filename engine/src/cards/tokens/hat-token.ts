import { defineCard } from "../define.js";

// Preston's Stage's, a playtest plane: "Hat tokens are artifact tokens with '…'",
// so named as rule 111.4 names a token nothing else does.
export default defineCard({
  name: "Hat Token",
  types: ["artifact"],
  subtypes: ["Hat"],
  text: "{1}, {T}, Sacrifice this artifact: Create a 1/1 white Rabbit creature token.",
  activated: [
    {
      cost: { mana: "{1}", tap: true, sacrifice: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Rabbit Token", count: 1 },
      resolve: null,
      text: "{1}, {T}, Sacrifice this artifact: Create a 1/1 white Rabbit creature token.",
    },
  ],
});
