import { defineCard } from "../define.js";
import type { CardFilter } from "../../filter.js";
import { CHAOS } from "../plane-helpers.js";

// ounk (a playtest plane). "Their commander" is a commander that player owns
// (rule 903.3): one they cast, or one of theirs attacking under their control —
// each of them, if they have two. Saying the words is the choice itself, so it
// is asked as any "may". Asked as the spell is cast, the commander becomes a
// Knight on the stack, and the permanent it becomes goes on being one (rule
// 400.7a). If a player has planeswalked away before that ability resolves, the
// time it would last until has come, and it does nothing.
const THEIR_COMMANDER: CardFilter = { isCommander: true, not: { notOwnedByController: true } };

const STAND_TEXT =
  'Whenever a player casts their commander or attacks with their commander, they may say "Only one may stand." If they do, that commander becomes a Knight in addition to its other types until a player planeswalks away from Game Knights Live.';
const KNIGHTS_TEXT = "Knights you control have double strike and trample.";
const DRAW_TEXT = "Whenever this creature deals combat damage to a player, draw a card";
const CHAOS_TEXT = `Whenever chaos ensues, commanders you control can't be blocked this turn and gain "${DRAW_TEXT}" until end of turn.`;

const COMMANDERS: CardFilter = { isCommander: true, controlledBy: "you" };

const STAND = {
  kind: "each-player-may",
  who: "trigger-controller",
  prompt: 'Say "Only one may stand." and have your commander become a Knight?',
  effect: {
    kind: "become",
    target: "trigger-object",
    addSubtypes: ["Knight"],
    duration: "until-a-player-planeswalks-from-this-plane",
  },
} as const;

export default defineCard({
  name: "Game Knights Live",
  colors: [],
  types: ["plane"],
  subtypes: ["MagicCon"],
  text: `${STAND_TEXT}\n${KNIGHTS_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { subtype: "Knight", controlledBy: "you" } },
      grantKeywords: ["double-strike", "trample"],
      text: KNIGHTS_TEXT,
    },
  ],
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    {
      trigger: { on: "cast-spell", who: "any", filter: THEIR_COMMANDER },
      targets: [],
      effect: STAND,
      resolve: null,
      text: STAND_TEXT,
    },
    {
      trigger: { on: "attacks", who: "any", filter: THEIR_COMMANDER },
      targets: [],
      effect: STAND,
      resolve: null,
      text: STAND_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "restrict", filter: COMMANDERS, restrictions: ["cant-be-blocked"], asItResolves: true },
          {
            kind: "grant-triggered-all",
            filter: COMMANDERS,
            duration: "end-of-turn",
            ability: {
              trigger: { on: "deals-combat-damage-to-player", who: "self" },
              targets: [],
              effect: { kind: "draw", amount: 1 },
              resolve: null,
              text: `${DRAW_TEXT}.`,
            },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
