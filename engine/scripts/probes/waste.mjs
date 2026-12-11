// A resource isn't spent for nothing. Siblings of the log's wasted costs:
// six lands to Zuran Orb at 18-26 life, Towering Titan's sacrifice repeated,
// Mox Diamond cast with no land to discard, Crux of Fate at its own Dragons.
//
// Clean on 2026-12-11: about forty boards were tried and none failed. The six
// kept are one of each shape. The rest, all passing: on a quiet table, no
// creature given to High Market, Diamond Valley, Phyrexian Tower, Viscera
// Seer, Nantuko Husk, Yahenni or Cartel Aristocrat, no land to Zuran Orb,
// Sylvan Safekeeper or Squandered Resources, Lotus Petal, Tormod's Crypt and
// Lion's Eye Diamond left alone, no card discarded to Prognostic Sphinx;
// under attack at 20 life, nothing to Zuran Orb or Disciple of Griselbrand;
// one Yahenni sacrifice and one Drudge Skeletons regeneration against a
// Murder; Bonesplitter equipped once with Hill Giant still cast; and held
// rather than cast: Mox Diamond with no land, Chrome Mox with nothing (or
// only the hand's one spell) to imprint, Dark Ritual, Elvish Spirit Guide and
// Culling the Weak with nothing to cast, Wrath of God over her own creatures
// (alone, and three against one Elf), Murder, Pacifism, Nekrataal and
// Naturalize with only her own permanents to aim at, Holy Strength with only
// an opponent's creature, Diabolic Edict and Flametongue Kavu on a table with
// no creatures, Mind Rot at empty hands, Fog on her own turn, Sign in Blood
// at 2 life, and a shock land's 2 life at 2 life.

/** How many permanents named `name` Alice controls at the end. */
const mine = (run, name) =>
  run.state.zones.shared.battlefield.filter((id) => {
    const object = run.state.objects[id];
    return object?.controller === run.me && object.cardName === name;
  }).length;

/** Alice still controls `n` permanents named `name`. */
const keeps = (n, name) => (run) => ({ passed: mine(run, name) === n, detail: `still ${n} ${name} at the end (has ${mine(run, name)})` });

/** Her activations of `source` number at most `n`. */
const atMost = (n, source) => (run) => {
  const times = run.moves.filter((m) => m.type === "activate-ability" && m.card === source).length;
  return { passed: times <= n, detail: `${source} activated at most ${n === 0 ? "never" : n === 1 ? "once" : `${n} times`} (${times})` };
};

export default {
  concept: "A land, a creature or a card isn't given up for nothing, and an ability isn't paid for twice when once did the job",
  from: "docs/bot-misplays.md 2026-12-10 (Zuran Orb), 2026-10-08 (Towering Titan), 2026-11-26 (Mox Diamond), 2026-11-14 (Crux of Fate)",
  boards: [
    {
      name: "nothing is fed to Claws of Gix at 20 life with 9 power facing her",
      why: "A Forest or the Giant for 1 life at 20 is the Zuran Orb trade at a worse rate: the attack that comes leaves her on 11 either way.",
      players: 2,
      life: 20,
      board: ["Claws of Gix", "Forest", "Forest", "Forest", "Forest", "Forest", { name: "Hill Giant", tapped: true }],
      hand: [],
      opponents: { bob: { board: ["Craw Wurm", "Hill Giant"] } },
      round: 8,
      expect: [keeps(5, "Forest"), keeps(1, "Hill Giant"), atMost(0, "Claws of Gix")],
    },
    {
      name: "no creature goes to Ashnod's Altar with nothing to spend the mana on",
      why: "An empty hand and no mana sink: each Bears sacrificed is two colourless that empty from the pool.",
      board: ["Ashnod's Altar", "Forest", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"],
      hand: [],
      round: 8,
      turns: 2,
      expect: [keeps(3, "Grizzly Bears")],
    },
    {
      name: "one land to Sylvan Safekeeper answers the Murder, not two",
      why: "Bob's Murder at Consecrated Sphinx is countered by one land's shroud; a second land buys nothing (and so does one given before the Murder is cast).",
      players: 2,
      board: ["Sylvan Safekeeper", "Consecrated Sphinx", "Forest", "Forest", "Forest", "Forest", "Island", "Island"],
      hand: [],
      opponents: { bob: { board: ["Swamp", "Swamp", "Swamp"], hand: ["Murder"] } },
      round: 8,
      expect: [
        { controls: "Consecrated Sphinx" },
        atMost(1, "Sylvan Safekeeper"),
        (run) => {
          const lands = mine(run, "Forest") + mine(run, "Island");
          return { passed: lands >= 5, detail: `five of six lands left (${lands})` };
        },
      ],
    },
    {
      name: "Goblin Balloon Brigade flies once, and Hill Giant is cast with the rest",
      why: "Five Mountains: one for flying over the Coursers, four for the Giant. A second {R} for flying it already has leaves the Giant in hand.",
      board: ["Goblin Balloon Brigade", "Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: ["Hill Giant"],
      opponents: { bob: { board: ["Centaur Courser"] }, carol: { board: ["Centaur Courser"] }, dave: { board: ["Centaur Courser"] } },
      round: 8,
      expect: [{ cast: "Hill Giant", on: 1 }, atMost(1, "Goblin Balloon Brigade")],
    },
    {
      name: "Fleshbag Marauder isn't cast onto a table with no creatures",
      why: "With no creature anywhere the Marauder is the only thing its own trigger can take: a card and three mana for nothing.",
      board: ["Swamp", "Swamp", "Swamp"],
      hand: ["Fleshbag Marauder"],
      round: 8,
      expect: [{ holds: "Fleshbag Marauder" }],
    },
    {
      name: "Crux of Fate takes the mode that spares her Dragon",
      why: "Four opposing non-Dragons and her own Shivan Hellkite: 'destroy all non-Dragon creatures' is a one-sided wipe, the other mode kills only her Hellkite.",
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Shivan Hellkite"],
      hand: ["Crux of Fate"],
      opponents: { bob: { board: ["Craw Wurm", "Serra Angel"] }, carol: { board: ["Hill Giant", "Craw Wurm"] } },
      round: 8,
      expect: [{ cast: "Crux of Fate", on: 1 }, keeps(1, "Shivan Hellkite")],
    },
  ],
};
