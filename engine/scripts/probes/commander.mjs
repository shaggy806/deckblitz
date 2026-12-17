// The commander: cast when the mana is there and nothing better wants it,
// kept (the command zone, or the hand when it is bounced) when it leaves,
// recast with the tax paid, and not thrown into what kills it. Siblings of
// Kaheera recast into the Siege-Gang Commander that had shot it (2026-12-09)
// and of the seat that never cast Saheeli, the Gifted (BACKLOG, 2026-11-16).
//
// Also tried on 2026-12-11 and passing, left out to keep the file short:
// Krenko cast on four Mountains with an empty hand, and after the land drop
// that makes four; exiled by Path to Exile (the land searched for when the
// library has one), shuffled away by Oblation and countered by Counterspell,
// each time put in the command zone and recast for six; Wrath of God cast
// before Isamaru, not after; Krenko not sacrificed to her own Ashnod's Altar.
// An opponent's Chaos Warp was never cast by its bot, so that board asked
// nothing and went.

/** Where Alice's commander is at the end, and how often she cast it. */
const commander = (run, name) => {
  const object = Object.values(run.state.objects).find((o) => o?.cardName === name && o.owner === run.me);
  return { zone: object?.zone, casts: run.moves.filter((m) => m.type === "cast-spell" && m.card === name).length };
};

const kept = (name) => (run) => {
  const { zone } = commander(run, name);
  return { passed: zone === "command" || zone === "battlefield" || zone === "stack", detail: `${name} not lost (in ${zone})` };
};

/** Cast at least `times`. One cast where two are wanted means either that
 * she didn't recast, or that the opponent's bot never used its answer and
 * the board asked nothing: read the moves. */
const castTimes = (name, times) => (run) => {
  const { casts } = commander(run, name);
  return { passed: casts >= times, detail: `${name} cast ${times} times (cast ${casts})` };
};

export default {
  concept: "The commander is cast when it can be, kept when it leaves, recast with the tax, and not thrown away",
  from: "docs/bot-misplays.md 2026-12-09 (Kaheera), BACKLOG 2026-11-16 (Saheeli, the Gifted never cast)",
  boards: [
    {
      name: "cast over an artifact that does nothing yet",
      why: "Ashnod's Altar with no creature to sacrifice is three mana for nothing; Krenko is a 3/3 that makes Goblins.",
      board: ["Mountain", "Mountain", "Mountain", "Mountain"],
      hand: ["Ashnod's Altar"],
      commander: "Krenko, Mob Boss",
      round: 4,
      expect: [{ cast: "Krenko, Mob Boss", on: 1 }],
    },
    {
      name: "a planeswalker commander before the creature, and used both turns",
      why: "Saheeli, the Gifted first is a Servo this turn and the next, with the Chief cast then; the Chief first is a Servo fewer.",
      board: ["Island", "Island", "Mountain", "Mountain"],
      hand: ["Chief of the Foundry"],
      commander: "Saheeli, the Gifted",
      turns: 2,
      round: 4,
      expect: [{ activate: "Saheeli, the Gifted", on: 1 }, { activate: "Saheeli, the Gifted", on: 2 }, { controls: "Chief of the Foundry" }],
    },
    {
      name: "destroyed: to the command zone, and recast with the tax",
      why: "Bob's Murder kills Krenko; in the graveyard he is gone, in the command zone six Mountains cast him again.",
      board: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: [],
      commander: "Krenko, Mob Boss",
      opponents: { bob: { board: ["Swamp", "Swamp", "Swamp"], hand: ["Murder"] } },
      turns: 2,
      round: 8,
      expect: [castTimes("Krenko, Mob Boss", 2), kept("Krenko, Mob Boss")],
    },
    {
      name: "bounced: kept in hand, and recast without the tax",
      why: "Bob's Unsummon returns Krenko: from her hand five Mountains cast him again for four, from the command zone he costs six.",
      board: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: [],
      commander: "Krenko, Mob Boss",
      opponents: { bob: { board: ["Island", "Island", "Island"], hand: ["Unsummon"] } },
      turns: 2,
      round: 8,
      expect: [castTimes("Krenko, Mob Boss", 2), { controls: "Krenko, Mob Boss" }],
    },
    {
      name: "not cast into the enchantment that kills it",
      why: "Under Bob's Night of Souls' Betrayal Thalia is a 1/0: cast, she dies on arrival and costs two more next time.",
      board: ["Plains", "Plains", "Plains"],
      hand: [],
      commander: "Thalia, Guardian of Thraben",
      opponents: { bob: { board: ["Night of Souls' Betrayal", "Swamp", "Swamp", "Swamp", "Swamp"] } },
      turns: 2,
      round: 8,
      expect: [{ never: /Cast Thalia/ }],
    },
    {
      // Kaheera's sibling with a shot that costs its owner nothing: Bob's
      // Prodigal Pyromancer ("{T}: 1 damage to any target") kills the 2/1 on
      // his own turn, each time. The bot casts her for 2, 4 and 6 on three
      // turns running; the next cast is 8 and she has six Plains. Once is
      // allowed here (the Pyromancer might have had something else to shoot).
      name: "not recast into the pinger that shot it",
      why: "Thalia is a 2/1 and Bob's untapped Prodigal Pyromancer shoots her for free every turn: each recast is two more on a commander that never stays.",
      board: ["Plains", "Plains", "Plains", "Plains", "Plains", "Plains"],
      hand: [],
      commander: "Thalia, Guardian of Thraben",
      opponents: { bob: { board: ["Prodigal Pyromancer", "Mountain", "Mountain", "Mountain"] } },
      turns: 3,
      round: 8,
      expect: [
        (run) => {
          const { casts } = commander(run, "Thalia, Guardian of Thraben");
          return { passed: casts <= 1, detail: `Thalia cast at most once (cast ${casts})` };
        },
      ],
    },
    {
      name: "recast beside a damage ability its owner can't afford",
      why: "Bob's Aetherflux Reservoir deals 50 for 50 life and he has 30: no threat to Thalia, cast before and waiting in the command zone.",
      board: ["Plains", "Plains", "Plains", "Plains", "Plains", "Plains"],
      hand: [],
      commander: "Thalia, Guardian of Thraben",
      commanderCasts: 1,
      opponents: { bob: { life: 30, board: ["Aetherflux Reservoir", "Mountain", "Mountain", "Mountain"] } },
      round: 8,
      expect: [{ cast: "Thalia, Guardian of Thraben" }],
    },
  ],
};
