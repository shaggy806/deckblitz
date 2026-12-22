import { defineCard } from "../define.js";
import { CHOSEN_THIS_WAY } from "../../effects.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. Tarkir's five clans, each a name and nothing more.
// Nobody sees a choice until all have chosen; then the plane keeps each
// player's (rule 607.2d), and they're in that clan while it stays face up.
// "Your clan" is the clan of whoever is the planar controller at the time.
// Nobody is in a clan if the game began here (rule 901.5: nothing triggers):
// then every player is one "not in your clan", and none is in it.

const JOIN_TEXT =
  "When you planeswalk here, each player secretly chooses a Tarkir clan. Reveal the choices, then each player joins the clan they chose for as long you are on this plane.";
const ATTACK_TEXT =
  "Whenever you attack a player not in your clan, creatures attacking that player get +2/+0 until end of turn.";
const CHAOS_TEXT = "Whenever chaos ensues, each player in your clan draws two cards and creates a Treasure token.";

export default defineCard({
  name: "Goldengrave",
  colors: [],
  types: ["plane"],
  subtypes: ["Tarkir"],
  text: `${JOIN_TEXT}\n${ATTACK_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "vote", choose: true, secret: true, for: { options: ["Abzan", "Jeskai", "Sultai", "Mardu", "Temur"] } },
          { kind: "for-each-vote", effect: { kind: "note", word: CHOSEN_THIS_WAY, by: "that-player" } },
        ],
      },
      resolve: null,
      text: JOIN_TEXT,
    },
    {
      trigger: { on: "attacks-player", who: "you", defender: "chose-otherwise" },
      targets: [],
      effect: {
        kind: "modify-pt-all",
        filter: { type: "creature", attackingPlayerRef: "trigger-player" },
        power: 2,
        toughness: 0,
        duration: "end-of-turn",
      },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "chose-as-you",
        effect: {
          kind: "sequence",
          effects: [
            { kind: "draw", amount: 2, who: "that-player" },
            { kind: "create-token", token: "Treasure Token", count: 1, who: "that-player" },
          ],
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
