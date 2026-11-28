import { defineCard } from "../define.js";
import type { CardFilter } from "../../filter.js";

// The Dark (DRK). No rulings.
//
// Neither of the last two sentences is a triggered ability: each is a rule
// for the rest of the turn (rule 611.2c), so it reaches a creature the
// targeted creature deals damage to whenever that happens, and acts as the
// damage is dealt — a creature dealt lethal combat damage by it can't use a
// regeneration shield against the state-based check that follows (rule
// 701.19c), and dies into exile (rule 614.1a). "A creature dealt damage by
// the targeted creature" reads the damage dealt this turn by that creature in
// its stint then (rule 400.7), as the filter's `damagedThisTurnBy` does.
// "When that creature leaves the battlefield this turn" is Heart Wolf's
// delayed trigger.

const TEXT =
  "{3}, {T}: Target attacking creature gets +2/+0 until end of turn. When that creature leaves the battlefield this turn, sacrifice this artifact. If the creature deals damage to a creature this turn, the creature dealt damage can't be regenerated this turn. If a creature dealt damage by the targeted creature would die this turn, exile that creature instead.";

const REGEN_TEXT = "If the creature deals damage to a creature this turn, the creature dealt damage can't be regenerated this turn.";

const DAMAGED_BY_IT: CardFilter = { type: "creature", damagedThisTurnBy: { source: { target: 0 } } };
// The third sentence is a rule made as the ability resolves (rule 611.2c):
// "deals damage" from then on, not damage it dealt earlier this turn.
const DAMAGED_BY_IT_FROM_NOW: CardFilter = { type: "creature", damagedThisTurnBy: { source: { target: 0 }, sinceResolution: true } };

export default defineCard({
  name: "Runesword",
  manaCost: "{6}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  activated: [
    {
      cost: { mana: "{3}", tap: true },
      targets: [{ kind: "permanent", whose: "any", filter: { type: "creature", attacking: true } }],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt", target: 0, power: 2, toughness: 0, duration: "end-of-turn" },
          {
            kind: "delayed-trigger",
            at: { leaves: 0, to: ["graveyard", "exile", "hand", "library", "command"], thisTurn: true },
            effect: { kind: "sacrifice-source" },
            text: "When that creature leaves the battlefield this turn, sacrifice Runesword.",
          },
          {
            kind: "timed-static",
            static: [{ affects: { scope: "filter", filter: DAMAGED_BY_IT_FROM_NOW }, cantBeRegenerated: true, text: REGEN_TEXT }],
            duration: "end-of-turn",
            text: REGEN_TEXT,
          },
          {
            kind: "replacement-effect",
            duration: "end-of-turn",
            replacement: { event: "would-be-put-into-graveyard", instead: "exile", from: "battlefield", filter: DAMAGED_BY_IT },
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
