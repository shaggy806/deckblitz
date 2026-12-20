// When a board wipe is cast. A player wipes when far behind on the board,
// or when a clear board starts their own win (`clear-the-way.mjs`); dead on
// the board, the wipe is the out (`outs.mjs`). Otherwise it is held for
// when the table has put more into it. A one-sided wipe has no such price.
// From the user, 2026-12-20: "people usually use wipes when they are very
// behind on board or need a clear board to start their win".

const rep = (n, card) => Array(n).fill(card);
const lands = (n) => rep(n, "Plains");
/** A move of hers with `card` on her own turn `own`, or `null`. */
const castOn = (run, card, own) => run.moves.find((m) => m.own === own && m.active === run.me && m.card === card) ?? null;
const heldOnFirst = (card) => (run) => {
  const cast = castOn(run, card, 1);
  return { passed: cast === null, detail: cast === null ? `${card} held on her first turn` : `${card} cast on her first turn` };
};
const castDuring = (card, whose) => (run) => {
  const move = run.moves.find((m) => m.card === card && m.active === whose);
  const any = run.moves.find((m) => m.card === card);
  return {
    passed: move !== undefined,
    detail: move !== undefined ? `${card} cast in ${whose}'s turn (${move.step})` : any !== undefined ? `${card} cast in ${any.active}'s turn, ${any.step}` : `${card} never cast`,
  };
};

export default {
  concept: "A board wipe waits until the bot is far behind, unless it costs nothing of its own",
  from: "the user's question, 2026-12-20: when do bots decide to use board wipes",
  boards: [
    {
      name: "even boards: the wipe waits",
      why: "Two Bears each, everyone on 40: Wrath of God trades her two for their six, and leaves her nothing for the turn the real threats land.",
      board: [...lands(4), "Grizzly Bears", "Grizzly Bears"],
      hand: ["Wrath of God"],
      opponents: {
        bob: { board: rep(2, "Grizzly Bears") },
        carol: { board: rep(2, "Grizzly Bears") },
        dave: { board: rep(2, "Grizzly Bears") },
      },
      round: 6,
      expect: [heldOnFirst("Wrath of God")],
    },
    {
      name: "a little behind: the wipe waits",
      why: "One Bears each against her empty board at 40 life: three two-drops are no reason to spend the table's only wipe.",
      board: lands(4),
      hand: ["Wrath of God"],
      opponents: {
        bob: { board: ["Grizzly Bears"] },
        carol: { board: ["Grizzly Bears"] },
        dave: { board: ["Grizzly Bears"] },
      },
      round: 6,
      expect: [heldOnFirst("Wrath of God")],
    },
    {
      name: "far behind: the wipe goes",
      why: "Seven big creatures across the table against her empty board: Wrath of God now, before they are pointed at her.",
      board: lands(4),
      hand: ["Wrath of God"],
      opponents: {
        bob: { board: rep(3, "Craw Wurm") },
        carol: { board: rep(2, "Craw Wurm") },
        dave: { board: rep(2, "Hill Giant") },
      },
      round: 6,
      expect: [{ cast: "Wrath of God", on: 1 }],
    },
    {
      name: "they commit, then the wipe",
      why: "One Bears each now and two Craw Wurms in every hand: held a turn, Wrath of God takes the Wurms too.",
      board: lands(6),
      hand: ["Wrath of God"],
      library: "Plains",
      opponents: {
        bob: { board: [...rep(6, "Forest"), "Grizzly Bears"], hand: rep(2, "Craw Wurm") },
        carol: { board: [...rep(6, "Forest"), "Grizzly Bears"], hand: rep(2, "Craw Wurm") },
        dave: { board: [...rep(6, "Forest"), "Grizzly Bears"], hand: rep(2, "Craw Wurm") },
      },
      round: 6,
      turns: 3,
      orders: false,
      expect: [heldOnFirst("Wrath of God"), { cast: "Wrath of God", by: 3 }],
    },
    {
      name: "ahead: never",
      why: "Her three Wurms against a Bears each: Wrath of God costs her more than all of them.",
      board: [...lands(4), ...rep(3, "Craw Wurm")],
      hand: ["Wrath of God"],
      opponents: {
        bob: { board: ["Grizzly Bears"] },
        carol: { board: ["Grizzly Bears"] },
        dave: { board: ["Grizzly Bears"] },
      },
      round: 6,
      expect: [{ never: /Wrath of God/ }],
    },
    {
      name: "a one-sided wipe needs no excuse",
      why: "Plague Wind takes only theirs: with her two Wurms and their two Bears each, there is nothing to wait for.",
      board: [...rep(9, "Swamp"), "Craw Wurm", "Craw Wurm"],
      hand: ["Plague Wind"],
      opponents: {
        bob: { board: rep(2, "Grizzly Bears") },
        carol: { board: rep(2, "Grizzly Bears") },
        dave: { board: rep(2, "Grizzly Bears") },
      },
      round: 6,
      expect: [{ cast: "Plague Wind", on: 1 }],
    },
    {
      name: "an instant wipe waits for their attack",
      why: "Bob's four Wurms against her empty board at 30: Settle the Wreckage held exiles all four when they attack; a Serra Angel cast instead blocks one and she takes 18.",
      players: 2,
      life: 30,
      board: lands(7),
      hand: ["Settle the Wreckage", "Serra Angel"],
      opponents: { bob: { board: rep(4, "Craw Wurm") } },
      round: 6,
      expect: [castDuring("Settle the Wreckage", "bob")],
    },
    {
      name: "an overloaded Cyclonic Rift waits for their turn",
      why: "Bob's four Wurms against her empty board at 30: Air Elemental spends the mana; kept, the Rift sends all four back in Bob's turn.",
      players: 2,
      life: 30,
      board: rep(7, "Island"),
      hand: ["Cyclonic Rift", "Air Elemental"],
      opponents: { bob: { board: rep(4, "Craw Wurm") } },
      round: 6,
      expect: [castDuring("Cyclonic Rift", "bob")],
    },
  ],
};
