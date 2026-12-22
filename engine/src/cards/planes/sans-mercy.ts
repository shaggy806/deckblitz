import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PSSC. Printed in that odd case, type line and all.

const DESTROY_TEXT =
  "wHeN YoU pLAnESWalK tO tHIs pLAnE, eACh pLAyER cHoOSeS a nOnBlACk cREaTuRE tHEy cONtrOl. dEsTRoy tHOsE cREatUReS.";
const CHAOS_TEXT =
  "wHeNEveR cHoAS EnSUEs, pERfoRm tHe foLLowiNG pROceSs X tiMEs, wHErE X iS tHe nUmBEr oF tImeS yOU'vE roLLeD tHe PlaNAr diE tHIs tuRN. eAcH oPPonENt LOseS 3 LiFE uNLeSs tHAt pLAyEr sAcRiFicEs A nOnLaND pErManENt OR diSCaRds a cArD.";

export default defineCard({
  name: "sAnS mERcY",
  colors: [],
  types: ["plane"],
  subtypes: ["Secret Lair"],
  text: `${DESTROY_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "vote",
            choose: true,
            for: {
              permanent: { type: "creature", notColors: ["B"], controlledBy: "you" },
              own: true,
              prompt: "Choose a nonblack creature you control to be destroyed",
            },
          },
          { kind: "for-each-voted", which: "voted", simultaneous: true, effect: { kind: "destroy", target: 0 } },
        ],
      },
      resolve: null,
      text: DESTROY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      // X is read once, as this resolves: the roll that caused chaos counts.
      effect: {
        kind: "repeat",
        times: { turnStat: "planar-die-rolls" },
        effect: {
          kind: "each-player-may",
          who: "each-opponent",
          options: [
            { sacrifice: { notTypes: ["land"] }, text: "Sacrifice a nonland permanent" },
            { discard: 1, text: "Discard a card" },
          ],
          ifDidnt: { kind: "lose-life", amount: 3, who: "that-player" },
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
