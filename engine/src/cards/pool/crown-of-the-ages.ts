import { defineCard } from "../define.js";

// EDHREC rank 24662.
//
// Only the Aura is targeted; the creature it moves to is chosen as the
// ability resolves (rule 608.2c — Simic Guildmage's `attach` to `{ among }`),
// among those the Aura could legally enchant (rule 701.3b) other than the one
// it's on. With none, it stays where it is.
//
// Rulings:
//   This only targets the Aura and not either creature. This means it can
//   move Auras onto a creature which can't normally be targeted by spells and
//   abilities if the Aura is legal on that creature.

const TEXT = "{4}, {T}: Attach target Aura attached to a creature to another creature.";

export default defineCard({
  name: "Crown of the Ages",
  manaCost: "{2}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  activated: [
    {
      cost: { mana: "{4}", tap: true },
      targets: [{ kind: "permanent", filter: { subtype: "Aura", attachedTo: { type: "creature" } } }],
      effect: {
        kind: "attach",
        attachment: 0,
        target: { among: { type: "creature" }, prompt: "Attach that Aura to another creature", another: true },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
