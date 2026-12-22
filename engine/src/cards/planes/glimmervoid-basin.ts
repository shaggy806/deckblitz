import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Radiate's copying for whoever cast the spell, and for each other spell
// and each card off the battlefield too (`offBattlefield`). "With a single
// target" counts every target chosen (rule 115.9a), so a spell that names one
// thing twice sets off nothing (its ruling). The chaos tokens copy the creature
// for every player but its controller, all at once.
const COPY =
  "Whenever a player casts an instant or sorcery spell with a single target, that player copies that spell for each other spell, permanent, card not on the battlefield, and/or player the spell could target. Each copy targets a different one of them.";
const CREATURE =
  "Whenever chaos ensues, choose target creature. Each player except that creature's controller creates a token that's a copy of that creature.";

export default defineCard({
  name: "Glimmervoid Basin",
  colors: [],
  types: ["plane"],
  subtypes: ["Mirrodin"],
  text: `${COPY}\n${CREATURE}`,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any", filter: { typesAnyOf: ["instant", "sorcery"], targets: { count: 1 } } },
      targets: [],
      effect: {
        kind: "copy-spell",
        target: "trigger-spell",
        controller: "trigger-controller",
        forEachItCouldTarget: { filter: {}, players: true, offBattlefield: true, other: "targeted" },
      },
      resolve: null,
      text: COPY,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        except: { controllerOf: 0 },
        simultaneous: true,
        effect: { kind: "create-token-copy", of: 0, count: 1, who: "that-player" },
      },
      resolve: null,
      text: CREATURE,
    },
  ],
});
