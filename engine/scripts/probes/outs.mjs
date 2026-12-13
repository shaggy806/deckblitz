// Dead on the board, the play that keeps us alive comes before everything
// else. Boards in the shape of the losses `bot:losses` flagged on 2026-11-16
// (docs/bot-gaps.md, "Dead on the board with a wipe in hand" and "The out's
// mana goes on a play the simulation only just lives through").

const alive = (run) => ({
  passed: run.state.players[run.me]?.hasLost !== true,
  detail: run.state.players[run.me]?.hasLost === true ? "Alice is dead" : `Alice lives on ${run.state.players[run.me]?.life}`,
});
const said = (pattern) => (run) => ({
  passed: run.moves.some((m) => pattern.test(m.text)),
  detail: `no move of hers reads ${pattern}`,
});

export default {
  concept: "Dead on the board, the play that keeps us alive is made",
  from: "bot:losses 2026-11-16 (Chaos Incarnate's Deadly Tempest, Family Matters' wipe, Keen Engineering's Aetherize)",
  boards: [
    {
      name: "a wipe, not two pings, in front of a lethal board",
      why: "Bob's five Wurms are 30 power at 12 life and one blocker: Deadly Tempest is the only play that lives, and two Theater of Horrors pings spend its mana.",
      life: 12,
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Mountain", "Mountain", "Mountain", "Mountain", "Theater of Horrors", "Grizzly Bears"],
      hand: ["Deadly Tempest", "Colossal Dreadmaw", "Colossal Dreadmaw"],
      opponents: { bob: { board: ["Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm"] } },
      round: 10,
      expect: [{ cast: "Deadly Tempest", on: 1 }, alive],
    },
    {
      name: "a wipe, not two creatures, in front of a lethal board",
      why: "Bob's four Wurms are 24 power at 15 life: two chump blockers leave 12 through next turn and nothing the turn after; Crux of Fate takes all four.",
      life: 15,
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Swamp"],
      hand: ["Crux of Fate", "Walking Corpse", "Gravedigger"],
      opponents: { bob: { board: ["Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm"] } },
      round: 10,
      expect: [{ cast: "Crux of Fate", on: 1 }, alive],
    },
    {
      name: "the out's mana kept over a blocker that only just lives",
      why: "Four Wurms into three Bears at 5 life is dead. A fourth chump blocker lives through it with every creature gone; Aetherize, held, sends all four Wurms home and costs nothing.",
      life: 5,
      board: ["Island", "Island", "Island", "Island", "Island", "Island", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"],
      hand: ["Aetherize", "Wind Drake"],
      opponents: { bob: { board: ["Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm"] } },
      round: 10,
      expect: [said(/Aetherize/), alive, { controls: "Grizzly Bears" }],
    },
    {
      name: "with mana for both, the blocker and the out",
      why: "The same board with a seventh Island: Wind Drake leaves Aetherize's four, so holding the Drake back gains nothing.",
      life: 5,
      board: ["Island", "Island", "Island", "Island", "Island", "Island", "Island", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"],
      hand: ["Aetherize", "Wind Drake"],
      opponents: { bob: { board: ["Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm"] } },
      round: 10,
      expect: [{ cast: "Wind Drake", on: 1 }, said(/Aetherize/), alive],
    },
  ],
};
