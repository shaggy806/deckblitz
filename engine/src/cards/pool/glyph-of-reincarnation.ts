import { defineCard } from "../define.js";

// EDHREC rank 31605. Glyph of Doom's destruction (`blockedThisTurn` against
// the Wall's slot), at once, then for each player the number of the
// creatures that died this way they controlled the last time each became
// blocked by that Wall (`byBlockedBy`): the caster chooses that many creature
// cards from that player's graveyard (rule 608.2d), each entering under its
// owner's control. A creature that died is in its owner's graveyard by then,
// so it can be one of them.

const DIED = { thisWay: "died", who: "each", byBlockedBy: 0 } as const;
const THEIRS = { thisWay: "died", who: "that-player", byBlockedBy: 0 } as const;

export default defineCard({
  name: "Glyph of Reincarnation",
  manaCost: "{G}",
  colors: ["G"],
  types: ["instant"],
  text: "Cast this spell only after combat.\nDestroy all creatures that were blocked by target Wall this turn. They can't be regenerated. For each creature that died this way, put a creature card from the graveyard of the player who controlled that creature the last time it became blocked by that Wall onto the battlefield under its owner's control.",
  castOnlyIf: { kind: "turn-structure", afterCombat: true },
  targets: [{ kind: "permanent", filter: { type: "creature", subtype: "Wall" } }],
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "destroy-all",
        filter: { type: "creature", blockedThisTurn: { relation: "blocked-by", of: 0 } },
        cantBeRegenerated: true,
      },
      {
        kind: "for-each-player",
        who: "each-player",
        whoseAmount: DIED,
        // One instruction: every chosen card enters at once (rule 101.4).
        choicesHeld: true,
        effect: {
          kind: "look-and-choose",
          from: "that-player",
          zone: "graveyard",
          filter: { type: "creature" },
          min: THEIRS,
          max: THEIRS,
          destination: "battlefield",
          under: "owners",
          leftover: "stay",
          prompt: "Choose creature cards to put onto the battlefield under their owners' control",
        },
      },
    ],
  },
});
