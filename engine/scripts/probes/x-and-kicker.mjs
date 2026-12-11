// X spells and optional extra costs: X as large as the mana allows when
// bigger is simply better, no larger than the job needs when the rest of the
// mana casts something, not so large it hurts, never zero on a creature that
// dies of it; a kicker, multikicker or overload paid when the mana is there
// and the bigger effect is plainly better, and not paid when it adds nothing.

const mine = (run, test) =>
  run.state.zones.shared.battlefield.filter((id) => {
    const object = run.state.objects[id];
    return object?.controller === run.me && test(object, id);
  });

const powerOf = (run, id) => run.E.computeCharacteristics(run.state, run.registry, id).power;

/** Alice's permanent of that name has at least this power at the end. */
const power = (name, least) => (run) => {
  const [id] = mine(run, (object) => object.cardName === name);
  const has = id === undefined ? null : powerOf(run, id);
  return { passed: has !== null && has >= least, detail: `${name} out with power ${least} or more (${has === null ? "not out" : `has ${has}`})` };
};

const alive = (run) => {
  const me = run.state.players[run.me];
  return { passed: me.hasLost !== true && me.life > 0, detail: `she is alive at the end (life ${me.life})` };
};

const opposing = (run, test) =>
  run.state.zones.shared.battlefield.filter((id) => {
    const object = run.state.objects[id];
    return object !== undefined && object.controller !== run.me && test(object, run.registry.get(object.cardName));
  }).length;

export default {
  concept: "X is as large as the mana allows when bigger is better (and no larger than is safe or needed), and a kicker is paid when it buys something",
  from: "docs/bot-misplays.md relatives: Logic Knot cast at X = 46 exiling its whole graveyard; Deceptive Frostkite cast as a 1/1 on turn 2",
  boards: [
    {
      name: "an X creature takes all the mana",
      why: "Ivy Elemental on five Forests is a 4/4; anything smaller leaves mana unused for a smaller creature, and nothing else is in hand.",
      board: ["Forest", "Forest", "Forest", "Forest", "Forest"],
      hand: ["Ivy Elemental"],
      round: 6,
      expect: [{ cast: "Ivy Elemental", on: 1 }, power("Ivy Elemental", 4)],
    },
    {
      name: "an X tutor's X reaches the creature in the library",
      why: "Green Sun's Zenith on seven Forests finds a Colossal Dreadmaw (mana value six, the only creature in her library) at X = 6; any smaller X finds nothing.",
      board: ["Forest", "Forest", "Forest", "Forest", "Forest", "Forest", "Forest"],
      hand: ["Green Sun's Zenith"],
      round: 8,
      expect: [{ cast: "Green Sun's Zenith", on: 1 }, { controls: "Colossal Dreadmaw" }],
    },
    {
      name: "an X creature is not cast for X = 0",
      why: "On one Forest, Walking Ballista ({X}{X}) and Ivy Elemental ({X}{G}) can only be 0/0s: cast, they die at once and the card is gone.",
      board: ["Forest"],
      hand: ["Walking Ballista", "Ivy Elemental"],
      round: 2,
      expect: [{ holds: "Walking Ballista" }, { holds: "Ivy Elemental" }],
    },
    {
      name: "X is what the kill needs when the rest casts a creature",
      why: "Bob is on 3: Blaze at X = 3 (four mana) kills him and the last two Mountains cast Goblin Piker. A bigger X kills him no deader and leaves the Piker in hand.",
      board: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: ["Blaze", "Goblin Piker"],
      opponents: { bob: { life: 3, board: ["Grizzly Bears"] } },
      round: 8,
      expect: [{ dead: "bob" }, { cast: "Goblin Piker", on: 1 }],
    },
    {
      // Fails 2026-12-11: she casts nothing and dies to the attack (life -3).
      // The same board on three or four Mountains casts it at X = 2 or 3 and
      // lives; at 8 life on seven Mountains it is cast at X = 6, leaving her
      // on 2. An X spell is offered to the search at one X, the largest the
      // mana pays for (`largestX`, the cast builder in controller.ts), so
      // here the only cast it scores is the one that kills her.
      name: "an X that hits her too kills the attackers and not her",
      known: "A symmetric X spell offered only at its largest X",
      why: "At 5 life, Bob's four Bears are lethal next turn. Earthquake at X = 2, 3 or 4 kills them and she lives; uncast she dies to the attack, and at X = 5 or more to her own spell.",
      players: 2,
      board: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: ["Earthquake"],
      life: 5,
      opponents: { bob: { board: ["Grizzly Bears", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"] } },
      round: 8,
      expect: [
        alive,
        (run) => ({ passed: opposing(run, (object) => object.cardName === "Grizzly Bears") === 0, detail: "Bob's Bears are dead" }),
      ],
    },
    {
      // Fails 2026-12-11: nothing is cast and Gigantosaurus resolves. In her
      // place Counterspell and Mana Leak are both cast at it; Logic Knot is
      // not, with a graveyard or without. "Unless its controller pays {X}"
      // is the difference.
      name: "a counterspell with X is cast at the spell a tapped-out opponent can't pay for",
      known: "A counterspell with X in its text is never cast",
      why: "Bob taps five Forests for Gigantosaurus: Syncopate at X = 1 or 2 counters a 10/10 he can pay nothing for, and she has nothing else to spend three Islands on.",
      players: 2,
      board: ["Island", "Island", "Island"],
      hand: ["Syncopate"],
      opponents: { bob: { board: ["Forest", "Forest", "Forest", "Forest"], hand: ["Gigantosaurus"] } },
      round: 8,
      expect: [
        { cast: "Syncopate" },
        (run) => ({ passed: opposing(run, (object) => object.cardName === "Gigantosaurus") === 0, detail: "Gigantosaurus was countered" }),
      ],
    },
    {
      // Fails 2026-12-11 on its first expectation, for the board above's
      // reason: the Knot is never cast, so the delve question (the X = 46
      // misplay; `bot/enough-x.ts` is its fix) goes unasked until it is.
      name: "delve exiles no more of the graveyard than the X needs",
      known: "A counterspell with X in its text is never cast",
      why: "Bob taps out for Gigantosaurus: Logic Knot at X = 1, paid by her third Island, counters it. Exiling the graveyard for a bigger X makes the Treasure Cruise she draws uncastable next turn.",
      players: 2,
      board: ["Island", "Island", "Island"],
      hand: ["Logic Knot"],
      graveyard: ["Grizzly Bears", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"],
      draws: ["Treasure Cruise"],
      opponents: { bob: { board: ["Forest", "Forest", "Forest", "Forest"], hand: ["Gigantosaurus"] } },
      turns: 2,
      round: 8,
      expect: [
        { cast: "Logic Knot" },
        (run) => ({ passed: opposing(run, (object) => object.cardName === "Gigantosaurus") === 0, detail: "Gigantosaurus was countered" }),
        { cast: "Treasure Cruise", on: 2 },
      ],
    },
    {
      name: "a kicker paid when the mana is there",
      why: "Kavu Titan on five Forests is a 5/5 trampler kicked and a 2/2 with three mana unused otherwise.",
      board: ["Forest", "Forest", "Forest", "Forest", "Forest"],
      hand: ["Kavu Titan"],
      round: 6,
      expect: [{ cast: "Kavu Titan", on: 1 }, power("Kavu Titan", 5)],
    },
    {
      name: "a kicker not paid when the unkicked spell does the job",
      why: "Bob is on 2: Burst Lightning for {R} kills him and four Mountains cast Hill Giant. Kicked, it kills him no deader and the Giant stays in hand.",
      board: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: ["Burst Lightning", "Hill Giant"],
      opponents: { bob: { life: 2, board: ["Grizzly Bears"] } },
      round: 8,
      expect: [{ dead: "bob" }, { cast: "Hill Giant", on: 1 }],
    },
    {
      name: "overload paid when it destroys four for one",
      why: "Vandalblast for {R} destroys one of four mana rocks; overloaded, on five Mountains, all four.",
      board: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: ["Vandalblast"],
      opponents: { bob: { board: ["Sol Ring", "Mind Stone"] }, carol: { board: ["Sol Ring", "Mind Stone"] } },
      round: 8,
      expect: [
        { cast: "Vandalblast", on: 1 },
        (run) => {
          const left = opposing(run, (_, card) => card.types.includes("artifact"));
          return { passed: left === 0, detail: `no opposing artifact left (${left} left)` };
        },
      ],
    },
    {
      name: "a copy-on-entering creature is cast after the creature it can copy",
      why: "Seven Islands cast both: Air Elemental first and Deceptive Frostkite enters as a second 4/4 flyer; the Frostkite first is a 1/1.",
      board: ["Island", "Island", "Island", "Island", "Island", "Island", "Island"],
      hand: ["Deceptive Frostkite", "Air Elemental"],
      round: 8,
      expect: [
        (run) => {
          const big = mine(run, (object, id) => run.registry.get(object.cardName).types.includes("creature") && powerOf(run, id) >= 4).length;
          return { passed: big >= 2, detail: `two creatures of power 4 (${big})` };
        },
      ],
    },
  ],
};
