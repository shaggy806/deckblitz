import { defineCard } from "../define.js";

// "Rather than pay the echo cost": every echo trigger (rule 702.30a) of a
// permanent its controller controls offers a {0} beside the echo cost
// (`StaticAbility.echoCostMayBeZero`), paid by acknowledging it (rule 118.5).
// Paying {0} instead isn't paying the echo cost, so Shah of Naar Isle's "when
// this creature's echo cost is paid" doesn't trigger off it.

export default defineCard({
  name: "Thick-Skinned Goblin",
  manaCost: "{1}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Goblin", "Shaman"],
  power: 2,
  toughness: 1,
  text: "You may pay {0} rather than pay the echo cost for permanents you control.\n{R}: This creature gains protection from red until end of turn.",
  static: [
    {
      affects: { scope: "self" },
      echoCostMayBeZero: true,
      text: "You may pay {0} rather than pay the echo cost for permanents you control.",
    },
  ],
  activated: [
    {
      cost: { mana: "{R}", tap: false },
      targets: [],
      effect: { kind: "grant-protection", target: "source", from: { colors: ["R"] }, duration: "end-of-turn" },
      resolve: null,
      text: "{R}: This creature gains protection from red until end of turn.",
    },
  ],
});
