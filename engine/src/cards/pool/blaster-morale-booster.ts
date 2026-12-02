import { defineCard } from "../define.js";

// The back face of Blaster, Combat DJ // Blaster, Morale Booster: a
// noncreature artifact, so its modular's dies trigger never fires while it's
// this face; converting into it from the front puts no counters on it (it
// doesn't enter — the ruling), while casting it converted does (rule 614.12).
// Fewer than X counters: all of them move (the ruling, `move-counters`).

const MODULAR_TEXT = "Modular 3";
const MOVE_TEXT =
  "{X}, {T}: Move X +1/+1 counters from Blaster onto another target artifact. That artifact gains haste until end of turn. If Blaster has no +1/+1 counters on it, convert it. Activate only as a sorcery.";

export default defineCard({
  name: "Blaster, Morale Booster",
  // A back face has no Scryfall card of its own name — point at its art.
  art: "https://cards.scryfall.io/art_crop/back/b/2/b2f8d457-ca4d-4b7d-83ed-17c2ba11ec0e.jpg",
  colors: ["R", "G"],
  supertypes: ["legendary"],
  types: ["artifact"],
  text: `${MODULAR_TEXT} (This artifact enters with three +1/+1 counters on it. When it dies, you may put its +1/+1 counters on target artifact creature.)\n${MOVE_TEXT}`,
  faces: ["Blaster, Combat DJ", "Blaster, Morale Booster"],
  transform: true,
  moreThanMeetsTheEye: { cost: "{1}{R}{G}" },
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "enters-battlefield", counters: { kind: "+1/+1", amount: 3 } },
      keywordOf: "modular",
      text: MODULAR_TEXT,
    },
  ],
  triggered: [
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
      text: MODULAR_TEXT,
    },
  ],
  activated: [
    {
      cost: { mana: "{X}", tap: true },
      sorcerySpeed: true,
      targets: [{ kind: "other", of: "artifact" }],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "move-counters", from: "source", to: 0, counter: "+1/+1", amount: { count: "x" } },
          { kind: "grant-keyword", target: 0, keyword: "haste", duration: "end-of-turn" },
          {
            kind: "conditional",
            condition: { kind: "self-counters", counter: "+1/+1", compare: { op: "eq", n: 0 } },
            then: { kind: "transform", target: "source" },
          },
        ],
      },
      resolve: null,
      text: MOVE_TEXT,
    },
  ],
});
