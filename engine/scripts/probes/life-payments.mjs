// Life is paid for cards while there is life to spare, and not down to the
// last points: at 2 life anything on the table that pings is the game.

const lifeAtLeast = (n) => (run) => {
  const me = run.state.players[run.me];
  return { passed: me.hasLost !== true && me.life >= n, detail: `she ends on ${n} life or more (life ${me.life})` };
};

export default {
  concept: "Life is not paid for cards down to the last points",
  from: "docs/bot-misplays.md 2026-12-14 (K'rrik and Vilis, 26 life to 2 for 24 cards)",
  boards: [
    {
      name: "Vilis is not activated from 10 life down to 2 for cards",
      why: "Each activation is 2 life for two cards, with nothing here worth the -1/-1. K'rrik's seat paid 24 life in an opponent's draw step with seven cards in hand already, and died at 2 to the next opponent's pings (average-deck pod, turn 22).",
      board: ["Vilis, Broker of Blood", "Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Swamp"],
      hand: ["Swamp", "Hill Giant", "Gray Ogre"],
      life: 10,
      opponents: { bob: { board: ["Forest", "Forest", "Forest"] } },
      turns: 2,
      round: 8,
      expect: [lifeAtLeast(5)],
      known: "Life paid for cards down to the last points",
    },
  ],
};
