import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. The first ability is Mana Flare's triggered
// mana ability (rule 605.1b) for any permanent, a mana creature or a Treasure
// too; the second Yurlok of Scorch Thrash's, from the command zone. "Drain
// target player's mana" is what its reminder text says, Drain Power's effect
// after untapping the lands: the mana they lose this way costs them life
// ("Burn!") through the ability above, and it's you who then have it to lose
// if you don't spend it.

const TAP_TEXT = "Whenever a player taps a permanent for mana, they add one mana of any type that permanent produced.";
const LOSS_TEXT = "A player losing unspent mana causes that player to lose that much life.";
const CHAOS_TEXT = "Whenever chaos ensues, drain target player's mana.";

export default defineCard({
  name: "Jace's Zendikar",
  colors: [],
  types: ["plane"],
  subtypes: ["Zendikar"],
  text: `${TAP_TEXT}\n${LOSS_TEXT}\n${CHAOS_TEXT} (They untap each land they control, then activate a mana ability of each of those lands, then they lose all unspent mana. Burn! You add the mana they lost this way.)`,
  static: [{ affects: { scope: "self" }, manaLossCausesLifeLoss: true, text: LOSS_TEXT }],
  triggered: [
    {
      trigger: { on: "tapped-for-mana", who: "any", filter: {} },
      targets: [],
      effect: { kind: "add-mana", mana: "produced", amount: 1 },
      resolve: null,
      text: TAP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["player"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "untap-all", filter: { type: "land", controlledBy: "you" }, controlledByTarget: 0 },
          { kind: "activate-mana-of-each-land", target: 0 },
          { kind: "lose-unspent-mana", target: 0, addLostTo: "you" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
