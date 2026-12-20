// Board wipes in every shape the cards are written in, read as wipes: cast
// when far behind, never over a board that is only her own, and after combat
// when they would take her attackers. `bot:tags -- --check sweeper` found the
// bots' wipe rules (`sweepsOf`) reading only destroy, damage, exile and bounce
// "all": -X/-X to all, -1/-1 counters on all, "each player sacrifices",
// a chosen creature type, an X condition, a modal spell's mode and overload
// were not wipes to them (2026-12-20).

const rep = (n, card) => Array(n).fill(card);
/** Seven big creatures across the table against her empty board. */
const farBehind = {
  bob: { board: rep(3, "Craw Wurm") },
  carol: { board: rep(2, "Craw Wurm") },
  dave: { board: rep(2, "Hill Giant") },
};
/** The same, tapped from their own attacks: nothing to block her with. */
const tapped = (n, card) => rep(n, { name: card, tapped: true });
const farBehindTapped = {
  bob: { board: tapped(3, "Craw Wurm") },
  carol: { board: tapped(2, "Craw Wurm") },
  dave: { board: tapped(2, "Hill Giant") },
};
/** A Craw Wurm each against her three: the same creature, so no wipe can
 * spare hers alone (an X, a mana value or a creature type chosen). */
const wurmEach = { bob: { board: ["Craw Wurm"] }, carol: { board: ["Craw Wurm"] }, dave: { board: ["Craw Wurm"] } };
/** Cast in her second main phase, after her attack, not before it. */
const afterCombat = (card) => (run) => {
  const cast = run.moves.find((m) => m.own === 1 && m.active === run.me && m.card === card);
  const attacked = run.moves.some((m) => m.own === 1 && m.type === "declare-attackers" && !/nothing/i.test(m.text));
  return {
    passed: cast !== undefined && cast.step === "postcombat-main" && attacked,
    detail: cast === undefined ? `${card} never cast` : `${card} cast in ${cast.step}${attacked ? ", after an attack" : ", no attack"}`,
  };
};

/** Each shape: the card, the lands it needs, and her extra cards for the X. */
const SHAPES = [
  { card: "Toxic Deluge", lands: rep(4, "Swamp"), shape: "-X/-X to all, X paid in life" },
  { card: "Black Sun's Zenith", lands: rep(8, "Swamp"), shape: "-1/-1 counters on all" },
  { card: "Kindred Dominance", lands: rep(7, "Swamp"), shape: "a chosen creature type spared" },
  { card: "Austere Command", lands: rep(6, "Plains"), shape: "a modal spell's modes" },
  { card: "Damn", lands: rep(4, "Plains"), shape: "overload" },
  { card: "Blasphemous Edict", lands: rep(5, "Swamp"), shape: "each player sacrifices thirteen" },
  { card: "Martial Coup", lands: rep(7, "Plains"), shape: "destroy all behind an X of five" },
];

export default {
  concept: "A board wipe is read as one whatever shape its text takes",
  from: "bot:tags, 2026-12-20: 239 of 561 tagged sweepers unread by the wipe rules",
  boards: SHAPES.flatMap(({ card, lands, shape }) => [
    {
      name: `far behind: ${card} (${shape})`,
      why: `Seven big creatures against her empty board: ${card} now.`,
      board: lands,
      hand: [card],
      opponents: farBehind,
      round: 6,
      expect: [{ cast: card, on: 1 }],
    },
    {
      name: `her attack first: ${card} (${shape})`,
      why: `Their creatures are tapped, so her two Craw Wurms attack freely before ${card} takes them; cast before combat, their attack is lost.`,
      board: [...lands, "Craw Wurm", "Craw Wurm"],
      hand: [card],
      opponents: farBehindTapped,
      round: 6,
      expect: [afterCombat(card)],
    },
    {
      name: `ahead: no ${card} (${shape})`,
      why: `Her three Wurms against a Craw Wurm each: ${card} costs her three for their one each.`,
      board: [...lands, ...rep(3, "Craw Wurm")],
      hand: [card],
      opponents: wurmEach,
      round: 6,
      expect: [{ never: new RegExp(card.replace(/[’']/g, ".")) }],
    },
  ]),
};
