import { defineCard } from "../define.js";

const ENTERS =
  "When this enchantment enters, you may put a name sticker on it, then it becomes an Aura with enchant creature. Return a creature card from your graveyard to the battlefield and attach this Aura to it.";
const PUMP = "Enchanted creature gets +2/+0 for each name sticker on this Aura with seven or fewer letters.";
const LEAVES = "When this Aura leaves the battlefield, sacrifice enchanted creature.";

// Cloudform's shape: an enchantment until its enters ability resolves, then
// an Aura with enchant creature (`swap-enchant` with `becomeAura`, layer 4 at
// that timestamp). Gone before then, it gets no sticker and becomes nothing,
// but a creature card still returns (its rulings); one it can't be attached
// to stays, and the Aura goes to the graveyard (rule 704.5m).
export default defineCard({
  name: "Last Voyage of the _____",
  manaCost: "{3}{B}",
  colors: ["B"],
  types: ["enchantment"],
  text: `${ENTERS}\n${PUMP}\n${LEAVES}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: {
        kind: "sequence",
        effects: [
          { kind: "put-sticker", sticker: "name", optional: true },
          { kind: "swap-enchant", enchant: "creature", becomeAura: true },
          {
            kind: "look-and-choose",
            zone: "graveyard",
            filter: { type: "creature" },
            min: 1,
            max: 1,
            destination: "battlefield",
            leftover: "stay",
            prompt: "Return a creature card from your graveyard to the battlefield",
            then: { kind: "attach", target: 0 },
          },
        ],
      },
      text: ENTERS,
    },
    {
      trigger: { on: "leaves-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: { kind: "sacrifice-target", target: "attached" },
      text: LEAVES,
    },
  ],
  static: [
    {
      affects: { scope: "attached" },
      grantPtPerCount: { stickersOnSource: { kind: "name", letters: { atMost: 7 } }, pt: [2, 0] },
      text: PUMP,
    },
  ],
});
