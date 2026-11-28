import { defineCard } from "../define.js";

// "Target spell with a single target" (rule 115.9a) is any such spell: "if
// that target is you" is asked as the ability resolves (rule 608.2), not of
// the target as it's chosen, so with the spell aimed elsewhere by then nothing
// happens. Its new target must be a player, and legal for the spell (115.7a).
// X is defined by the ability's text (rule 107.3c): twice the target spell's
// mana value, the target chosen before the total cost is (601.2c, 601.2f, by
// 602.2b) — `xIs: { manaValueOfTarget: 0, times: 2 }`, offered once per X.

export default defineCard({
  name: "Reflecting Mirror",
  manaCost: "{4}",
  colors: [],
  types: ["artifact"],
  text: "{X}, {T}: Change the target of target spell with a single target if that target is you. The new target must be a player. X is twice the mana value of that spell.",
  activated: [
    {
      cost: { mana: "{X}", tap: true },
      xIs: { manaValueOfTarget: 0, times: 2 },
      targets: [{ kind: "spell", filter: { targets: { count: 1 } } }],
      effect: {
        kind: "conditional",
        condition: { kind: "target", index: 0, filter: { targets: { player: "you" } } },
        then: { kind: "change-targets", target: 0, how: "change", newTargetIs: "player" },
      },
      resolve: null,
      text: "{X}, {T}: Change the target of target spell with a single target if that target is you. The new target must be a player. X is twice the mana value of that spell.",
    },
  ],
});
