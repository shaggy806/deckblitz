import { defineCard } from "../define.js";

// EDHREC rank 23513.
//
// Only the Aura is targeted; where it goes is chosen as the spell resolves
// (rule 608.2c), among the permanents of the type of the one it's on now that
// it could legally enchant (rule 701.3b), other than that one. On a
// permanent that's both (Dryad Arbor), either type is "that type".
//
// Rulings:
//   Only targets the Aura and not either of the things the Aura may be on.
//   If you change this card's target, you can change which Aura is targeted,
//   but you can't choose where that Aura will be moved.

const TEXT = "Attach target Aura attached to a creature or land to another permanent of that type.";

export default defineCard({
  name: "Enchantment Alteration",
  manaCost: "{U}",
  colors: ["U"],
  types: ["instant"],
  text: TEXT,
  targets: [{ kind: "permanent", filter: { subtype: "Aura", attachedTo: { typesAnyOf: ["creature", "land"] } } }],
  effect: {
    kind: "conditional",
    condition: { kind: "target", index: 0, filter: { attachedTo: { types: ["creature", "land"] } } },
    then: {
      kind: "attach",
      attachment: 0,
      target: { among: { typesAnyOf: ["creature", "land"] }, prompt: "Attach that Aura to another creature or land", another: true },
    },
    else: {
      kind: "conditional",
      condition: { kind: "target", index: 0, filter: { attachedTo: { type: "creature" } } },
      then: {
        kind: "attach",
        attachment: 0,
        target: { among: { type: "creature" }, prompt: "Attach that Aura to another creature", another: true },
      },
      else: {
        kind: "attach",
        attachment: 0,
        target: { among: { type: "land" }, prompt: "Attach that Aura to another land", another: true },
      },
    },
  },
});
