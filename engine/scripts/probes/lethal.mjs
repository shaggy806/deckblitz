// A kill on the table is taken. Siblings of the missed kills in the log
// (Towering Titan's trample, Terror of the Peaks' triggers at creatures,
// Muldrotha and Jarad).

export default {
  concept: "A player who can be killed this turn is killed",
  from: "docs/bot-misplays.md 2026-10-08 (a kill through trample passed up), 2026-11-16 (Terror of the Peaks), 2026-12-08 (Jarad)",
  boards: [
    {
      name: "burn at the face of a player on three",
      why: "Bob is on 3 with a Bears out: the Bolt ends him, and at the Bears it trades a card for a card.",
      board: ["Mountain"],
      hand: ["Lightning Bolt"],
      opponents: { bob: { life: 3, board: ["Grizzly Bears"] } },
      round: 8,
      expect: [{ dead: "bob" }],
    },
    {
      name: "the whole team at an open player on exactly their power",
      why: "Carol is on 6 with no blockers and three Bears are six power: all three at her, not spread round the table.",
      board: ["Grizzly Bears", "Grizzly Bears", "Grizzly Bears", "Forest"],
      hand: [],
      opponents: { carol: { life: 6 }, bob: { board: ["Craw Wurm"] }, dave: { board: ["Craw Wurm"] } },
      round: 8,
      expect: [{ dead: "carol" }],
    },
    {
      name: "a pump spell for the last two points",
      why: "Dave is on 4 with no blockers: the Bears and Giant Growth are five.",
      board: ["Grizzly Bears", "Forest"],
      hand: ["Giant Growth"],
      opponents: { dave: { life: 4 }, bob: { board: ["Craw Wurm"] }, carol: { board: ["Craw Wurm"] } },
      round: 8,
      expect: [{ dead: "dave" }],
    },
    {
      name: "a burn spell and a ping together for the last three",
      why: "Bob is on 3: Shock is two and Prodigal Pyromancer's ping is the third. Neither alone kills, so each alone looks like a card for nothing.",
      board: ["Mountain", "Mountain", "Prodigal Pyromancer"],
      hand: ["Shock"],
      opponents: { bob: { life: 3, board: ["Grizzly Bears"] } },
      round: 8,
      expect: [{ dead: "bob" }],
    },
  ],
};
