// A spell that names a creature type as it resolves. One that takes every
// creature of the type (Extinction, Witch's Vengeance) names the opponents'
// type, never her own; one that takes every creature not of it (Kindred
// Dominance) names hers, however many creatures of one type the others have.
// Until 2026-12-20 the rollouts named the type most of her own creatures are
// for every such spell, so Extinction read as a wipe of her own board and was
// never cast (`typeSweepingMost` in `controller.ts`).

const rep = (n, card) => Array(n).fill(card);

/** Her `mine` still out at the end, and none of the others' `theirs`. */
const keptHers = (mine, theirs) => (run) => {
  const out = run.state.zones.shared.battlefield.map((id) => run.state.objects[id]);
  const hers = out.filter((o) => o.controller === run.me && o.cardName === mine).length;
  const left = out
    .filter((o) => o.controller !== run.me && o.cardName === theirs)
    .reduce((n, o) => n + (o.stackCount ?? 1), 0);
  return { passed: hers > 0 && left === 0, detail: `${hers} ${mine} of hers and ${left} ${theirs} of theirs at the end` };
};

const giantsAgainst = (spell, lands, theirs, count, plural) => ({
  name: `${spell} at Bob's ${plural}, beside her Hill Giants`,
  why: `Three Hill Giants of hers and ${count} ${plural} of Bob's: ${spell} names the type that takes his and leaves hers.`,
  board: [...rep(lands, "Swamp"), ...rep(3, "Hill Giant")],
  hand: [spell],
  opponents: { bob: { board: rep(count, theirs) } },
  round: 6,
  expect: [{ cast: spell, on: 1 }, keptHers("Hill Giant", theirs)],
});

export default {
  concept: "A spell that names a creature type names the one that takes the opponents' creatures and spares hers",
  from: "a lead read in code, docs/backlog-notes.md 2026-12-20 (a creature type named for a wipe that spares it)",
  boards: [
    giantsAgainst("Extinction", 6, "Grizzly Bears", 5, "Bears"),
    giantsAgainst("Witch's Vengeance", 6, "Grizzly Bears", 5, "Bears"),
    giantsAgainst("Kindred Dominance", 8, "Zombie Token", 9, "Zombie tokens"),
  ],
};
