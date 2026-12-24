import { describe, expect, it } from "vitest";
import {
  A, B, activate, cast, checkStateBased, counters, hand, keywords, lands, life, pickTargets, pt, ref, spawn, table, toGraveyard, toHand, tokensNamed, zone,
} from "./harness.js";
import type { Table } from "./harness.js";

type Game = Table["game"];
type ObjectId = ReturnType<typeof toHand>;

/** Bob's permanents of these names, entering in this order; `on` puts an Aura or Equipment (its place in the list) on another of them. */
function bobs(game: Game, names: readonly string[], on: Readonly<Record<number, number>> = {}): ObjectId[] {
  const ids = names.map((name) => spawn(game, name, B));
  for (const [what, host] of Object.entries(on)) game.state.objects[ids[Number(what)]].attachedTo = ids[host];
  checkStateBased(game);
  return ids;
}

const zones = (game: Game, ids: readonly ObjectId[]): string[] => ids.map((id) => zone(game, id));

describe("Decimate", () => {
  /** Alice's Decimate: its artifact, its creature, its enchantment, its land. */
  const decimate = (game: Game, ...targets: readonly ObjectId[]): void => {
    lands(game, "Taiga", 4, A);
    cast(game, toHand(game, "Decimate", A), { targets: targets.map(ref) });
  };

  it("Decimate: the four are destroyed at once, so the creature that the target artifact makes indestructible survives", () => {
    const { game } = table();
    const [hammer, bears, propaganda, forest] = bobs(game, ["Hammer of Nazahn", "Grizzly Bears", "Propaganda", "Forest"], { 0: 1 });
    expect(keywords(game, bears).has("indestructible")).toBe(true);
    decimate(game, hammer, bears, propaganda, forest);
    expect(zones(game, [hammer, bears, propaganda, forest])).toEqual(["graveyard", "battlefield", "graveyard", "graveyard"]);
  });

  it("Hex, the same word on `for-each-target`: of Knight Exemplar and another Knight among its six, only the Exemplar is destroyed (the Exemplar's ruling)", () => {
    const { game } = table();
    lands(game, "Swamp", 6, A);
    const ids = bobs(game, ["Knight Exemplar", "Silver Knight", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears", "Grizzly Bears"]);
    cast(game, toHand(game, "Hex", A), { targets: ids.map(ref) });
    expect(zones(game, ids)).toEqual(["graveyard", "battlefield", "graveyard", "graveyard", "graveyard", "graveyard"]);
  });

  it("Decimate: one permanent that is both the target artifact and the target creature is destroyed once, so a single shield counter saves it", () => {
    const { game } = table();
    const [ornithopter, propaganda, forest] = bobs(game, ["Ornithopter", "Propaganda", "Forest"]);
    game.state.objects[ornithopter].counters.shield = 1;
    decimate(game, ornithopter, ornithopter, propaganda, forest);
    // Call to the Void's ruling: "If a creature is chosen more than once, it is destroyed only once. For example, having a single shield counter on it would allow it to survive."
    expect(zones(game, [ornithopter, propaganda, forest])).toEqual(["battlefield", "graveyard", "graveyard"]);
    expect(counters(game, ornithopter, "shield")).toBe(0);
  });

  it("Decimate: an umbra that is the target enchantment and is destroyed for the target creature too goes once, and the creature's other umbra stays", () => {
    const { game, b } = table();
    const [ring, wurm, bearUmbra, hyenaUmbra, forest] = bobs(game, ["Sol Ring", "Craw Wurm", "Bear Umbra", "Hyena Umbra", "Forest"], { 2: 1, 3: 1 });
    let asked = 0;
    b.chooseReplacementOrderFn = (_view, offer) => {
      asked += 1;
      return offer.options.findIndex((o) => o.name === "Bear Umbra");
    };
    decimate(game, ring, wurm, bearUmbra, forest);
    expect(asked).toBe(1);
    // The umbras' ruling: the spell destroys "the Aura in two different ways at the same time, but the result is the same as destroying it once".
    expect(zones(game, [wurm, bearUmbra, hyenaUmbra])).toEqual(["battlefield", "graveyard", "battlefield"]);
  });
});

describe("Convert to Slime", () => {
  it("Convert to Slime: what it does next waits for bob to say which umbra goes, and counts everything destroyed", () => {
    const { game, b } = table();
    const [wurm, ring, propaganda, bear, hyena] = bobs(game, ["Craw Wurm", "Sol Ring", "Propaganda", "Bear Umbra", "Hyena Umbra"], { 3: 0, 4: 0 });
    b.chooseReplacementOrderFn = (_view, offer) => offer.options.findIndex((o) => o.name === "Bear Umbra");
    toGraveyard(game, "Sol Ring", A);
    toGraveyard(game, "Grizzly Bears", A);
    toGraveyard(game, "Forest", A);
    toGraveyard(game, "Rancor", A);
    lands(game, "Swamp", 2, A);
    lands(game, "Forest", 3, A);
    cast(game, toHand(game, "Convert to Slime", A), { targets: [ring, wurm, propaganda].map(ref) });
    expect(zones(game, [wurm, ring, propaganda, bear, hyena])).toEqual(["battlefield", "graveyard", "graveyard", "graveyard", "battlefield"]);
    const ooze = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].isToken === true);
    // Sol Ring 1, Propaganda 3, Bear Umbra 4.
    expect(ooze === undefined ? undefined : pt(game, ooze)).toEqual({ power: 8, toughness: 8 });
  });
});

describe("What would save a permanent from a wipe, destroyed by it too", () => {
  // The first of the two is right today.
  it.each([
    ["the Mystic last", ["Craw Wurm", "Rancor", "Umbra Mystic"], 0, 1],
    ["the Mystic first", ["Umbra Mystic", "Craw Wurm", "Rancor"], 1, 2],
  ] as const)("Wrath of God: the Aura that Umbra Mystic gives umbra armor saves its creature, though the Mystic is destroyed with it (%s)", (_order, names, wurm, rancor) => {
    const { game } = table();
    lands(game, "Plains", 4, A);
    const ids = bobs(game, names, { [rancor]: wurm });
    cast(game, toHand(game, "Wrath of God", A));
    // The Rancor is destroyed instead, and goes back to bob's hand.
    const after = { "Craw Wurm": "battlefield", Rancor: "hand", "Umbra Mystic": "graveyard" };
    expect(Object.fromEntries(names.map((name, i) => [name, zone(game, ids[i])]))).toEqual(after);
  });

  it("Ruinous Ultimatum: an umbra saves the creature it is on, though both are destroyed at once and the umbra is the older (Bruna, Light of Alabaster took it over)", () => {
    const { game } = table();
    lands(game, "Mountain", 2, A);
    lands(game, "Plains", 3, A);
    lands(game, "Swamp", 2, A);
    const ids = bobs(game, ["Bear Umbra", "Bruna, Light of Alabaster"], { 0: 1 });
    cast(game, toHand(game, "Ruinous Ultimatum", A));
    // The umbras' ruling: "If a spell or ability would destroy both an Aura with umbra armor and the creature it's enchanting at the same time, umbra armor's effect will save the enchanted creature".
    expect(zones(game, ids)).toEqual(["graveyard", "battlefield"]);
  });

  it("Day of Judgment: Dr. McCoy, Surly Surgeon saves a creature with a +1/+1 counter, though destroyed with it and the older", () => {
    const { game } = table();
    lands(game, "Plains", 4, A);
    const ids = bobs(game, ["Dr. McCoy, Surly Surgeon", "Grizzly Bears", "Hill Giant"]);
    game.state.objects[ids[1]].counters["+1/+1"] = 1;
    cast(game, toHand(game, "Day of Judgment", A));
    expect(zones(game, ids)).toEqual(["graveyard", "battlefield", "graveyard"]);
    expect(counters(game, ids[1])).toBe(0);
  });

  it("Ruinous Ultimatum: a creature and both its umbras lose the umbras alone, and an umbra elsewhere saves nothing", () => {
    const { game } = table();
    lands(game, "Mountain", 2, A);
    lands(game, "Plains", 3, A);
    lands(game, "Swamp", 2, A);
    const ids = bobs(game, ["Bear Umbra", "Bear Umbra", "Craw Wurm", "Grizzly Bears"], { 0: 2, 1: 2 });
    cast(game, toHand(game, "Ruinous Ultimatum", A));
    expect(zones(game, ids)).toEqual(["graveyard", "graveyard", "battlefield", "graveyard"]);
  });
});

const refs = (ids: readonly ObjectId[]) => ids.map((id) => ref(id));

describe("Run Away Together", () => {
  // "Return those creatures to their owners' hands" is one event, so each is read as it was with the other still there (rules 603.10a,
  // 608.2f, 608.2h), as Wrath of God's are: `simultaneously` opens a leave batch and never takes its snapshots (`snapshotLeaving`).
  it("Run Away Together: the two leave at once, each read as it last existed beside the other, whichever was named first", () => {
    /** Nadier ("when Nadier leaves the battlefield, create a number of … tokens equal to its power") beside bob's Elvish Champion is 4/4. */
    const elves = (first: "Nadier" | "Champion"): number => {
      const { game } = table();
      lands(game, "Island", 2);
      const nadier = spawn(game, "Nadier, Agent of the Duskenel");
      const champion = spawn(game, "Elvish Champion", B);
      cast(game, toHand(game, "Run Away Together"), { targets: refs(first === "Nadier" ? [nadier, champion] : [champion, nadier]) });
      expect([zone(game, nadier), zone(game, champion)]).toEqual(["hand", "hand"]);
      return tokensNamed(game, "Elf Warrior Token", A);
    };
    expect(elves("Nadier")).toBe(4); // the board is right
    expect(elves("Champion")).toBe(4);
  });
});

describe("Heliod's Intervention", () => {
  // "Destroy X target artifacts and/or enchantments": the same cause as Run Away Together's second test.
  it("Heliod's Intervention: an anthem and an artifact creature destroyed at once, the creature read as it was under the anthem", () => {
    /** The +1/+1 counters bob's Death's Presence puts on his Bears for an Ornithopter that Glorious Anthem had made 1/3. */
    const forTheOrnithopter = (first: "Ornithopter" | "Anthem"): number => {
      const { game, b } = table();
      lands(game, "Plains", 4);
      const anthem = spawn(game, "Glorious Anthem", B);
      const ornithopter = spawn(game, "Ornithopter", B);
      spawn(game, "Death's Presence", B);
      const bears = spawn(game, "Grizzly Bears", B);
      pickTargets(b, bears);
      cast(game, toHand(game, "Heliod's Intervention"), {
        modes: [0], x: 2, targets: refs(first === "Anthem" ? [anthem, ornithopter] : [ornithopter, anthem]),
      });
      expect([zone(game, anthem), zone(game, ornithopter)]).toEqual(["graveyard", "graveyard"]);
      return counters(game, bears);
    };
    expect(forTheOrnithopter("Ornithopter")).toBe(1); // the board is right
    expect(forTheOrnithopter("Anthem")).toBe(1);
  });
});

/** What each trigger of an All Will Be One dealt, in order (bob is the one target there is). */
const dealt = (game: Game): number[] =>
  game.state.eventLog.flatMap((e) =>
    e.type === "damage-dealt" && game.state.objects[e.source]?.cardName === "All Will Be One" ? [e.amount] : [],
  );

describe("All Will Be One", () => {
  // Rules 122.6 (counters a permanent enters with are put on it) and 603.2c: one event, one trigger, for all of them. The engine has it so
  // for one kind of counter, and for several kinds under proliferate (`counters-put-on-players.test.ts`: "two kinds at once is one trigger of 2").
  it("whenever you put one or more counters on a permanent: one trigger for a permanent that enters with several kinds of counter", () => {
    const { game } = table({ life: 40 });
    spawn(game, "All Will Be One");
    lands(game, "Forest", 2);
    lands(game, "Island", 1);
    // Enters with a +1/+1, a flying, a deathtouch and a shield counter.
    const toolkit = toHand(game, "Agent's Toolkit");
    cast(game, toolkit);
    expect(game.state.objects[toolkit].counters).toEqual({ "+1/+1": 1, flying: 1, deathtouch: 1, shield: 1 });
    expect(life(game, B)).toBe(40 - 4);
    expect(dealt(game)).toEqual([4]); // four triggers of 1 today
  });

  it("the same of two +1/+1 counters and a lifelink counter: Dust Animus", () => {
    const { game } = table({ life: 40 });
    spawn(game, "All Will Be One");
    lands(game, "Plains", 7);
    const animus = toHand(game, "Dust Animus");
    cast(game, animus);
    expect(game.state.objects[animus].counters).toEqual({ "+1/+1": 2, lifelink: 1 });
    expect(dealt(game)).toEqual([3]); // [1, 2] today
  });

  it("a creature another permanent gives a counter of another kind to, as it enters: one trigger of 2 (Grumgully and Tayam)", () => {
    const { game } = table({ life: 40 });
    spawn(game, "Grumgully, the Generous");
    spawn(game, "Tayam, Luminous Enigma");
    spawn(game, "All Will Be One");
    lands(game, "Forest", 2);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(game.state.objects[bears].counters).toEqual({ "+1/+1": 1, vigilance: 1 });
    expect(dealt(game)).toEqual([2]);
  });

  // Rule 702.104a: "As this creature enters, choose an opponent. That player may put an additional N +1/+1 counters on it as it enters."
  // Rule 122.6a: the effect says which player puts them, so it isn't the creature's controller.
  it("whenever YOU put: not for the six counters an opponent puts on her creature for its tribute, and yes for his", () => {
    const { game, b } = table({ life: 40 });
    spawn(game, "All Will Be One", A);
    spawn(game, "All Will Be One", B);
    lands(game, "Forest", 6);
    b.chooseCreatureTypeFn = (_view, _source, options) => options[0]; // "Put 6 +1/+1 counters on it"
    const ravager = toHand(game, "Nessian Wilds Ravager");
    cast(game, ravager);
    expect(counters(game, ravager)).toBe(6);
    expect({ alice: life(game, A), bob: life(game, B) }).toEqual({ alice: 40 - 6, bob: 40 }); // the other way round today
  });
});

describe("Terrasymbiosis", () => {
  it("whenever YOU put one or more +1/+1 counters on a creature you control: not those an opponent puts there for its tribute", () => {
    const { game, a, b } = table();
    spawn(game, "Terrasymbiosis");
    lands(game, "Forest", 6);
    a.chooseModesFn = () => [0]; // she draws whenever she's asked
    b.chooseCreatureTypeFn = (_view, _source, options) => options[0];
    const ravager = toHand(game, "Nessian Wilds Ravager");
    const before = hand(game).length - 1;
    cast(game, ravager);
    expect(counters(game, ravager)).toBe(6);
    expect(hand(game).length).toBe(before); // six cards drawn today
  });

  // The same cause in the count itself: "If you would put …, put twice that many. If an opponent would put …, they put half that many".
  it("(Vorinclex, Monstrous Raider beside it: tribute's counters are halved for its controller's creature, an opponent putting them)", () => {
    const { game, b } = table();
    spawn(game, "Vorinclex, Monstrous Raider");
    lands(game, "Forest", 6);
    b.chooseCreatureTypeFn = (_view, _source, options) => options[0];
    const ravager = toHand(game, "Nessian Wilds Ravager");
    cast(game, ravager);
    expect(counters(game, ravager)).toBe(3); // 12 today
  });
});
