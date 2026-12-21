// A number chosen by what it does: life paid as a permanent enters for its
// size, a sweep of the permanents with that mana value, cards drawn. Until
// 2026-12-20 the look-ahead's stand-in took the least allowed every time
// (`HeuristicBotController.chooseNumber`), so none of these cards did
// anything there: Diminishing Returns drew no cards, Void destroyed what costs
// 0 and Minion of the Wastes entered as a 0/0, and none was cast; Phyrexian
// Processor was cast for 0 life.

const rep = (n, card) => Array(n).fill(card);

/** Her answer to the number `card` asks is more than 0. */
const paysSome = (card) => (run) => {
  const cast = run.moves.findIndex((m) => m.active === run.me && m.card === card);
  const answer = cast < 0 ? undefined : run.moves.slice(cast).find((m) => /number: \d+/.test(m.text ?? ""));
  const n = answer === undefined ? undefined : Number(/number: (\d+)/.exec(answer.text)[1]);
  return { passed: n !== undefined && n > 0, detail: n === undefined ? `${card}'s number never asked` : `named ${n}` };
};

/** None of the others' `name` left at the end. */
const noneLeft = (name) => (run) => {
  const left = run.state.zones.shared.battlefield.filter((id) => {
    const o = run.state.objects[id];
    return o.controller !== run.me && o.cardName === name;
  }).length;
  return { passed: left === 0, detail: `${left} ${name} of theirs at the end` };
};

export default {
  concept: "A number is chosen by what it does: life for a body, a mana value to sweep, cards to draw",
  from: "the look-ahead's least-allowed number, found 2026-12-20 beside the creature-type choice (`chosen-type.mjs`)",
  boards: [
    {
      name: "Phyrexian Processor is paid for",
      why: "Six Plains and 40 life against empty boards: the Processor's tokens are the life paid, and 0 makes it a 4-mana artifact that does nothing.",
      board: rep(6, "Plains"),
      hand: ["Phyrexian Processor"],
      round: 4,
      orders: false,
      expect: [{ cast: "Phyrexian Processor", on: 1 }, paysSome("Phyrexian Processor")],
    },
    {
      name: "Minion of the Wastes is cast, and paid for",
      why: "Its power and toughness are the life paid: a 0/0 to the look-ahead, so it was never cast.",
      board: rep(6, "Swamp"),
      hand: ["Minion of the Wastes"],
      round: 4,
      orders: false,
      expect: [{ cast: "Minion of the Wastes", on: 1 }, paysSome("Minion of the Wastes")],
    },
    {
      name: "Void names the opponent's creatures' mana value",
      why: "Four Bears of Bob's against her Hill Giant: Void at 2 takes them all and leaves hers. At 0 it took nothing, so it was never cast.",
      board: [...rep(3, "Swamp"), ...rep(3, "Mountain"), "Hill Giant"],
      hand: ["Void"],
      opponents: { bob: { board: rep(4, "Grizzly Bears") } },
      round: 4,
      orders: false,
      expect: [{ cast: "Void", on: 1 }, noneLeft("Grizzly Bears")],
    },
    {
      name: "Diminishing Returns refills an empty hand",
      why: "Alone with Bob, who holds three cards: seven new cards for her, four more for him. Drawing none, it read as throwing her hand away.",
      board: rep(5, "Island"),
      hand: ["Diminishing Returns"],
      players: 2,
      opponents: { bob: { hand: rep(3, "Forest") } },
      round: 6,
      orders: false,
      expect: [{ cast: "Diminishing Returns", on: 1 }, paysSome("Diminishing Returns")],
    },
  ],
};
