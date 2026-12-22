import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

const TRICK =
  'Whenever a player performs a magic trick, they create a Hat token. (You perform a magic trick when you cast an instant or spell with flash, or turn a face-down creature face-up. Hat tokens are artifact tokens with "{1}, {T}, Sacrifice this artifact: Create a 1/1 white Rabbit creature token.")';
const FLASH = "Whenever Chaos ensues, until your next turn, creature cards in your hand have flash.";

const HAT = { kind: "create-token", token: "Hat Token", count: 1, who: "trigger-player" } as const;

/** A magic trick is either thing its brackets say, so the ability is two triggers. Turning a
 * creature face up is its controller's special action, or the doing of whoever controls the effect
 * that turns it (608.2c).
 *
 * The chaos ability reaches the creature cards in the hand as it resolves (611.2c), and one cast is
 * still a spell with flash (400.7g): a magic trick. */
export default defineCard({
  name: "Preston's Stage",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${TRICK}\n${FLASH}`,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any", filter: { anyOf: [{ type: "instant" }, { keyword: "flash" }] } },
      targets: [],
      effect: HAT,
      resolve: null,
      text: TRICK,
    },
    {
      trigger: { on: "turned-face-up", who: "any", wasCreature: true },
      targets: [],
      effect: HAT,
      resolve: null,
      text: TRICK,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "grant-keyword-all",
        filter: { type: "creature" },
        keyword: "flash",
        duration: "until-your-next-turn",
        inHand: true,
      },
      resolve: null,
      text: FLASH,
    },
  ],
});
