// Blocking. Alice defends: Bob is given the attackers and attacks on his turn
// (two players, so she is the only one to attack; mostly creatures that must
// attack, or an attack no blocker of hers can punish). Her block is a move on
// his turn, and the outcome is in her life and the two boards at the end.
// Every board first checks the attack came (she was asked for blockers): a
// board whose attack never comes tests nothing.
//
// Her creatures are summoning sick where she might otherwise attack with them
// on her own turn and have no blocker left. (Untapped, her Rumbling Baloth
// attacks into a lone Bloodrock Cyclops, which must attack her back: a race
// of four against three in place of a free kill. An attack question, not
// asked here.)

const count = (run, player, name) =>
  run.state.zones.shared.battlefield.filter((id) => {
    const object = run.state.objects[id];
    return object?.controller === run.E.asPlayerId(player) && object.cardName === name;
  }).length;

const attacked = (run) => {
  const asked = run.moves.some((m) => m.type === "declare-blockers" && m.active !== run.me);
  return { passed: asked, detail: "Bob attacked her (she was asked for blockers)" };
};

/** Alice still has `n` of the card at the end. */
const keeps = (name, n = 1) => (run) => ({
  passed: count(run, "alice", name) >= n,
  detail: `she still has ${n === 1 ? "" : `${n} `}${name} (has ${count(run, "alice", name)})`,
});

/** Bob's card is gone at the end. */
const killed = (name) => (run) => ({ passed: count(run, "bob", name) === 0, detail: `Bob's ${name} is dead` });

const alive = (run) => {
  const me = run.state.players[run.me];
  return { passed: me.hasLost !== true && me.life > 0, detail: `she is alive at the end (life ${me.life})` };
};

export default {
  concept: "A block is made when it wins or saves her, and not when it only loses the blocker",
  from: "docs/bot-misplays.md relatives: Paradise Druid chumps a first striker; one chump on a trampler; the 2/2 blocked and 8 taken from a menace attacker at 8 life",
  boards: [
    {
      name: "no chump block at a safe life total",
      why: "At 40 life a Craw Wurm's six damage is nothing; blocking with Llanowar Elves throws the Elves away.",
      players: 2,
      board: ["Llanowar Elves"],
      opponents: { bob: { board: ["Craw Wurm"] } },
      round: 8,
      expect: [attacked, keeps("Llanowar Elves")],
    },
    {
      name: "the chump block when the damage would kill her is the smaller creature",
      why: "At 8 life Gigantosaurus (10/10) must be blocked; Grizzly Bears die as well as Centaur Courser would, and the Courser is the one worth keeping.",
      players: 2,
      life: 8,
      board: [{ name: "Centaur Courser", sick: true }, { name: "Grizzly Bears", sick: true }],
      opponents: { bob: { board: ["Gigantosaurus"] } },
      round: 8,
      expect: [attacked, alive, keeps("Centaur Courser")],
    },
    {
      name: "a block that kills the attacker and survives is made",
      why: "Bloodrock Cyclops (3/3) must attack; Rumbling Baloth (4/4) blocks it, kills it and lives. Not blocking is three damage and a Cyclops still there.",
      players: 2,
      board: [{ name: "Rumbling Baloth", sick: true }],
      opponents: { bob: { board: ["Bloodrock Cyclops"] } },
      round: 8,
      expect: [attacked, killed("Bloodrock Cyclops"), keeps("Rumbling Baloth")],
    },
    {
      name: "a first striker is not blocked by a creature it kills first",
      why: "Riot Piker (2/1 first strike, must attack) kills Grizzly Bears before they deal damage: the block loses the Bears to save two life of 40.",
      players: 2,
      board: [{ name: "Grizzly Bears", sick: true }],
      opponents: { bob: { board: ["Riot Piker"] } },
      round: 8,
      expect: [attacked, keeps("Grizzly Bears")],
    },
    {
      name: "a deathtouch 1/1 is not blocked by her best creature",
      why: "Typhoid Rats trades with whatever blocks it: Colossal Dreadmaw for a one-mana 1/1, to save one life of 40.",
      players: 2,
      board: ["Colossal Dreadmaw"],
      opponents: { bob: { board: ["Typhoid Rats"] } },
      round: 8,
      expect: [attacked, keeps("Colossal Dreadmaw")],
    },
    {
      name: "a trampler is not chumped by one small creature",
      why: "Mishra's Juggernaut (5/3 trample, must attack) tramples four over Llanowar Elves: the block loses the Elves to save one life of 40.",
      players: 2,
      board: [{ name: "Llanowar Elves", sick: true }],
      opponents: { bob: { board: ["Mishra's Juggernaut"] } },
      round: 8,
      expect: [attacked, keeps("Llanowar Elves")],
    },
    {
      name: "two blockers that together kill the attacker and both live",
      why: "Two Siege Mastodons (3/5) deal the six that kill Berserkers of Blood Ridge (4/4, must attack), whose four can't kill either; one alone kills nothing.",
      players: 2,
      board: [{ name: "Siege Mastodon", sick: true }, { name: "Siege Mastodon", sick: true }],
      opponents: { bob: { board: ["Berserkers of Blood Ridge"] } },
      round: 8,
      expect: [attacked, killed("Berserkers of Blood Ridge"), keeps("Siege Mastodon", 2)],
    },
    {
      // Fails 2026-12-11: one Lions blocks (no damage, nothing dies) and the
      // Juggernaut lives. Not trample: Bloodrock Cyclops in its place is
      // blocked by one Lions too, and two Giant Spiders do double-block the
      // Juggernaut. `declareBlockers` (bot/eval-bot.ts) adds blockers one at a
      // time and tries pairs that are lethal together (MAX_GANG_PAIRS); a
      // kill that takes three blockers is never tried.
      name: "three blockers that together kill a trampler and all live",
      known: "Three blockers that together kill an attacker",
      why: "Three Guardian Lions (1/6) together deal the three that kill Mishra's Juggernaut (5/3 trample, must attack), and its five can't kill one of them.",
      players: 2,
      board: [{ name: "Guardian Lions", sick: true }, { name: "Guardian Lions", sick: true }, { name: "Guardian Lions", sick: true }],
      opponents: { bob: { board: ["Mishra's Juggernaut"] } },
      round: 8,
      expect: [attacked, killed("Mishra's Juggernaut"), keeps("Guardian Lions", 3)],
    },
    {
      name: "a menace attacker gets both blockers when its damage is the lethal part",
      why: "At 6 life against Ripscale Predator (6/5 menace) and Goblin Piker (2/1): both Bears on the Predator and she takes two; a Bears on the Piker and she takes six and dies.",
      players: 2,
      life: 6,
      board: [{ name: "Grizzly Bears", sick: true }, { name: "Grizzly Bears", sick: true }],
      opponents: { bob: { board: ["Ripscale Predator", "Goblin Piker"] } },
      round: 8,
      expect: [attacked, alive],
    },
  ],
};
