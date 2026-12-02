import { defineCard } from "../define.js";

// The front face of Blaster, Combat DJ // Blaster, Morale Booster.
//
// Modular 1, granted, is its two abilities (rule 702.43a) stamped `keywordOf`
// so a modular-reading card counts them: the "enters with" replacement as a
// granted static, which applies to a permanent entering under it (rule 614.12,
// `enteringGrantedStatics` — and not to one entering beside Blaster, its
// ruling), and the dies trigger as a granted one, looked back on when Blaster
// dies with them (rule 603.10a, the ruling). "Nontoken" is read as applying to
// both the artifact creatures and the Vehicles.

const MTMTE = "More Than Meets the Eye {1}{R}{G} (You may cast this card converted for {1}{R}{G}.)";
const GRANT_TEXT =
  "Other nontoken artifact creatures and Vehicles you control have modular 1. (They enter with an additional +1/+1 counter on them. When they die, you may put their +1/+1 counters on target artifact creature.)";
const CONVERT_TEXT = "Whenever you put one or more +1/+1 counters on Blaster, convert it.";

export default defineCard({
  name: "Blaster, Combat DJ",
  manaCost: "{3}{R}{G}",
  colors: ["R", "G"],
  supertypes: ["legendary"],
  types: ["artifact", "creature"],
  subtypes: ["Robot"],
  power: 3,
  toughness: 3,
  text: `${MTMTE}\n${GRANT_TEXT}\n${CONVERT_TEXT}`,
  faces: ["Blaster, Combat DJ", "Blaster, Morale Booster"],
  transform: true,
  moreThanMeetsTheEye: { cost: "{1}{R}{G}" },
  static: [
    {
      affects: {
        scope: "filter",
        filter: { anyOf: [{ types: ["artifact", "creature"] }, { subtype: "Vehicle" }], token: false, controlledBy: "you" },
        excludeSelf: true,
      },
      grantsStatic: [
        {
          affects: { scope: "self" },
          replacement: { event: "enters-battlefield", counters: { kind: "+1/+1", amount: 1 } },
          keywordOf: "modular",
          text: "Modular 1",
        },
      ],
      grantsTriggered: [
        {
          trigger: { on: "dies", who: "self" },
          targets: [{ kind: "permanent", filter: { types: ["artifact", "creature"] } }],
          effect: {
            kind: "may",
            prompt: "Put this creature's +1/+1 counters on target artifact creature?",
            effect: {
              kind: "add-counter",
              target: 0,
              counter: "+1/+1",
              amount: { countersOn: "source", counter: "+1/+1" },
            },
          },
          resolve: null,
          keywordOf: "modular",
          text: "Modular 1",
        },
      ],
      text: GRANT_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "counters-put", who: "self", counter: "+1/+1", byYou: true },
      targets: [],
      effect: { kind: "transform", target: "source" },
      resolve: null,
      text: CONVERT_TEXT,
    },
  ],
});
