import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "If it's an instant or sorcery" is asked of the card in
// exile: a creature that is one is a face-down card (manifested, cloaked). "Cast it" isn't
// optional, so it's cast if it can be (Omen Machine's shape, and its ruling: one that can't
// be, for want of a legal target, stays in exile); you cast it, whoever owns it. A token
// ceases to exist in exile and doesn't come back.

const DREAD_TEXT =
  "At the beginning of your second main phase, if you control a tapped creature, manifest dread.";
const DREAD_REMINDER =
  "(Look at the top two cards of your library. Put one onto the battlefield face down as a 2/2 creature and the other into your graveyard. Turn it face up any time for its mana cost if it's a creature card.)";
const CHAOS_TEXT =
  "Whenever Chaos ensues, exile target creature. If it's an instant or sorcery, cast it without paying its mana cost. Otherwise put it onto the battlefield under its owner's control.";

export default defineCard({
  name: "Pursued by Something",
  colors: [],
  types: ["plane"],
  subtypes: ["Duskmourn"],
  text: `${DREAD_TEXT} ${DREAD_REMINDER}\n${CHAOS_TEXT}`,
  triggered: [
    {
      // The second main phase only, as a survival ability (Defiant Survivor's rulings).
      trigger: { on: "step-begins", step: "postcombat-main", who: "you" },
      condition: {
        kind: "all",
        of: [
          { kind: "turn-structure", mainPhase: 2 },
          { kind: "controls", filter: { type: "creature", tapped: true }, atLeast: 1 },
        ],
      },
      targets: [],
      effect: { kind: "manifest-dread" },
      resolve: null,
      text: DREAD_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "exile", target: 0 },
          {
            kind: "conditional",
            condition: {
              kind: "object-matches",
              object: 0,
              filter: { typesAnyOf: ["instant", "sorcery"] },
              now: true,
            },
            then: { kind: "cast-now", target: 0, free: true, mustCast: true },
            else: { kind: "put-onto-battlefield", target: 0 },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
