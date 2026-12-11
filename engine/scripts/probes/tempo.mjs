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
      name: "the pod's own turn: Sauron's seat on its fourth turn",
      why: "As it stood on turn 13: three lands, the Island in hand, the commander two lands off, nobody's board a threat.",
      board: ["Adventurer's Inn", "Abstergo Entertainment", "Mountain"],
      hand: ["Island", "Ashnod's Altar", "Island", "Vaultbreaker", "Plaza of Heroes", "Island", "Neutralizing Blast", "Waterfront District"],
      commander: "Sauron, the Dark Lord",
      opponents: {
        bob: { board: [{ name: "Daring Buccaneer", tapped: true }, "Fellwar Stone", "Mountain", "Mountain", "Mountain"] },
        carol: { board: ["Island", "Island", "Island"] },
        dave: { board: ["Twitching Doll", "Dark Depths", "Cavern of Souls", "Forest"] },
      },
      round: 4,
      expect: [{ cast: "Vaultbreaker", on: 1 }],
    },
  ],
};
