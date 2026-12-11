// A turn's mana goes on the creature in hand when nothing else wants it.
// From random pod 117 (2026-12-11): Sauron's seat passed its third and fourth
// turns holding Vaultbreaker ({3}{R}, dash {2}{R}), took a tapped land over
// the Island that cast it, and cast it on its fifth turn. Found by asking a
// deeper-thinking v2 the same decisions; the idle screen wants three turns.

export default {
  concept: "With nothing else to do, the creature in hand is cast as soon as the lands allow",
  from: "random pod 117 (random:117-120, seed 1), turns 9-17",
  boards: [
    {
      name: "a four-drop on four lands, empty board",
      why: "A 4/2 on turn four against an empty table is four damage a turn; held, it is nothing.",
      board: ["Mountain", "Island", "Island"],
      hand: ["Island", "Vaultbreaker"],
      round: 4,
      expect: [{ cast: "Vaultbreaker", on: 1 }],
    },
    {
      name: "a tapped land in hand doesn't keep it from being cast",
      why: "The Island hard-casts Vaultbreaker; the tapped Waterfront District still leaves its dash. Either is a play; holding it is not.",
      board: ["Mountain", "Island", "Island"],
      hand: ["Waterfront District", "Island", "Vaultbreaker"],
      round: 4,
      // First written to expect the Island: the bot plays the District and
      // dashes for {2}{R} instead, a tapped land for free and four hasty
      // damage, which is a fair line. Only the cast is expected.
      expect: [{ cast: "Vaultbreaker", on: 1 }],
    },
    {
      name: "a counterspell it has no colours for doesn't hold the turn's mana",
      why: "Four Mountains can't cast Counterspell: passing to keep them open is a turn thrown away, and the Vaultbreaker stays in hand.",
      // The first version of this board rebuilt the pod's table and
      // expected Vaultbreaker over Ashnod's Altar, which is taste.
      board: ["Mountain", "Mountain", "Mountain"],
      hand: ["Mountain", "Vaultbreaker", "Counterspell"],
      round: 4,
      expect: [{ cast: "Vaultbreaker", on: 1 }],
    },
    {
      name: "a counterspell whose only blue land is tapped doesn't hold the turn's mana",
      why: "Waterfront District enters tapped, so nothing untapped makes blue until her next turn: the three Mountains can dash Vaultbreaker or do nothing.",
      board: ["Mountain", "Mountain", "Mountain"],
      hand: ["Waterfront District", "Vaultbreaker", "Neutralizing Blast"],
      round: 4,
      expect: [{ cast: "Vaultbreaker", on: 1 }],
    },
    {
      name: "a narrow counterspell doesn't hold the whole turn's mana, turn after turn",
      why: "Neutralizing Blast counters only multicolored spells. Holding all three lands for it on turns three and four, with nothing to fear and a 4/2 in hand, is two turns of nothing.",
      // The pod's turns 9 and 13 as a board: Abstergo Entertainment filters
      // for the blue, so the Blast is castable. Passes here, where the other
      // seats play Forests: in the pod the hold came from what the rollouts'
      // opponents cast (BACKLOG "Bots", "two turns passed to hold a narrow
      // counterspell"), which a quiet table doesn't show.
      board: ["Mountain", "Mountain", "Abstergo Entertainment"],
      hand: ["Vaultbreaker", "Neutralizing Blast"],
      draws: ["Mountain"],
      round: 3,
      turns: 2,
      expect: [{ cast: "Vaultbreaker", by: 2 }],
    },
    {
      name: "an instant it can't pay for doesn't hold the turn's mana either",
      why: "Three Forests and a Courser in hand: the red Lightning Bolt beside it is no reason to pass.",
      board: ["Forest", "Forest"],
      hand: ["Forest", "Centaur Courser", "Lightning Bolt"],
      round: 4,
      expect: [{ cast: "Centaur Courser", on: 1 }],
    },
  ],
};
