import type { ActivatedAbility } from "../../abilities.js";
import type { TargetSpec } from "../../target.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Low Gravity gives each creature the ability, so its own controller
// activates it, when they could cast a sorcery (rule 602.5d). The chaos
// ability's slots are one per opponent, each bound to that player by seat (a
// game seats at most four), as Sepulchral Primordial's: the cards put enter
// together, face down 2/2s that are Cyberman artifact creatures (rule 708.2a).

const GRAVITY_TEXT =
  'Low Gravity — All creatures have "{2}: This creature gains flying until end of turn. Activate only as a sorcery."';
const CHAOS_TEXT =
  "Whenever chaos ensues, for each opponent, choose up to one target creature card in that player's graveyard. Put those cards onto the battlefield face down under your control. They're 2/2 Cyberman artifact creatures.";

const LEAP: ActivatedAbility = {
  cost: { mana: "{2}", tap: false },
  targets: [],
  effect: { kind: "grant-keyword", target: "source", keyword: "flying", duration: "end-of-turn" },
  resolve: null,
  sorcerySpeed: true,
  text: "{2}: This creature gains flying until end of turn. Activate only as a sorcery.",
};

const perOpponent = (seat: number): TargetSpec => ({
  kind: "optional",
  of: { kind: "card-in-graveyard", whose: { seat }, filter: { type: "creature" } },
});

export default defineCard({
  name: "The Moonbase",
  colors: [],
  types: ["plane"],
  subtypes: ["Moon"],
  text: `${GRAVITY_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "all-creatures" },
      grantsActivated: [LEAP],
      text: GRAVITY_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [perOpponent(1), perOpponent(2), perOpponent(3)],
      effect: {
        kind: "sequence",
        simultaneous: true,
        effects: [0, 1, 2].map((slot) => ({
          kind: "put-onto-battlefield" as const,
          target: slot,
          underYourControl: true,
          faceDown: "2/2 Cyberman artifact creature" as const,
        })),
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
