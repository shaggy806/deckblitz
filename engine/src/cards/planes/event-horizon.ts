import { defineCard } from "../define.js";
import { addManaAbility } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. Wastes has no basic land type to be set, as
// Blood Moon sets Mountain, so "nonbasic lands are Wastes" is read as what
// being one comes to in official wording (Ultima, Origin of Oblivion): they
// lose all land types and abilities and have "{T}: Add {C}." They stay
// nonbasic and keep their names, their other types and their supertypes, as
// they would under Blood Moon. The mana ability comes from the same static as
// the loss, so it stays (rule 613.7).

const LANDS_TEXT = "Nonbasic lands are Wastes.";
const TAP_TEXT = "Whenever you tap a permanent for {C}, add an additional {C}.";
const DRAW_TEXT = "Draw four cards.";
const DESTROY_TEXT = "Destroy target permanent.";
const RETURN_TEXT = "You may return target creature card from your graveyard to the battlefield.";

export default defineCard({
  name: "Event Horizon",
  colors: [],
  types: ["plane"],
  subtypes: ["Blind Eternities"],
  text: `${LANDS_TEXT}\n${TAP_TEXT}\nWhenever chaos ensues, choose one —\n• ${DRAW_TEXT}\n• ${DESTROY_TEXT}\n• ${RETURN_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "land", notSupertype: "basic" } },
      loseLandTypes: true,
      loseAllAbilities: true,
      grantsActivated: [addManaAbility({ mana: "C", text: "{T}: Add {C}." })],
      text: LANDS_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "tapped-for-mana", who: "you-control", filter: {}, producing: "C" },
      targets: [],
      effect: { kind: "add-mana", mana: "C", amount: 1 },
      resolve: null,
      text: TAP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "modal",
        announced: true,
        minModes: 1,
        maxModes: 1,
        modes: [
          { text: DRAW_TEXT, effect: { kind: "draw", amount: 4 } },
          { text: DESTROY_TEXT, targets: ["permanent"], effect: { kind: "destroy", target: 0 } },
          {
            text: RETURN_TEXT,
            targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } }],
            effect: {
              kind: "modal",
              minModes: 0,
              maxModes: 1,
              modes: [{ text: "Return it to the battlefield", effect: { kind: "put-onto-battlefield", target: 0 } }],
            },
          },
        ],
      },
      resolve: null,
      text: "Whenever chaos ensues, choose one —",
    },
  ],
});
