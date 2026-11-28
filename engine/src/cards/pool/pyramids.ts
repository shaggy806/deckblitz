import { defineCard } from "../define.js";

// Antiquities (ATQ). No rulings.
//
// The second mode is a resolved replacement (rule 614.1a) on the land in its
// stint now (rule 400.7): the next time it would be destroyed this turn — by
// an effect, or for lethal damage as a land that's also a creature (rule
// 704.5g) — it isn't, and all damage marked on it is removed instead. It
// isn't regeneration: the land isn't tapped or removed from combat, and
// "can't be regenerated" doesn't stop it. Beside another replacement, the
// land's controller chooses which applies (rule 616.1).

const TEXT =
  "{2}: Choose one —\n• Destroy target Aura attached to a land.\n• The next time target land would be destroyed this turn, remove all damage marked on it instead.";

export default defineCard({
  name: "Pyramids",
  manaCost: "{6}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  activated: [
    {
      cost: { mana: "{2}", tap: false },
      targets: [],
      effect: {
        kind: "modal",
        announced: true,
        minModes: 1,
        maxModes: 1,
        modes: [
          {
            text: "Destroy target Aura attached to a land.",
            targets: [{ kind: "permanent", whose: "any", filter: { subtype: "Aura", attachedTo: { type: "land" } } }],
            effect: { kind: "destroy", target: 0 },
          },
          {
            text: "The next time target land would be destroyed this turn, remove all damage marked on it instead.",
            targets: [{ kind: "permanent", whose: "any", filter: { type: "land" } }],
            effect: {
              kind: "replacement-effect",
              duration: "end-of-turn",
              next: true,
              object: 0,
              replacement: { event: "would-be-destroyed", filter: {}, instead: { effect: { kind: "heal", target: 0 } } },
            },
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
