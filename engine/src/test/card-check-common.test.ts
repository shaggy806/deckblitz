import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A, B, C, D, activate, cast, counters, destroy, enter, grant, graveyard, hand, keywords, lands, life, pickFromZone, pickModes, pickPermanents,
  pickTargets, pt, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, tokensNamed, toStep, types, zone,
} from "./harness.js";
import type { Table } from "./harness.js";

/**
 * The last faults a table meets now and then or more often, of every kind,
 * found when the most played cards were read against their official text and
 * rulings (2026-12-23 and 24).
 */
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
/** The ways to cast `card` that alice is offered now. */
const castsOf = (game: Game, card: ObjectId): CastOffer[] =>
  game.legalActions(A).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);
/** Bob copies `id`, on the stack, with Return the Favor's first mode; alice passes priority first. */
const bobCopies = (game: Game, id: ObjectId): void => {
  game.dispatch({ type: "pass-priority", player: A });
  cast(game, toHand(game, "Return the Favor", B), { player: B, modes: [0], targets: [ref(id)], settle: false });
};

describe("a mana ability with {Q} in its cost (rules 107.6, 605.3a)", () => {
  it("Pili-Pala: '{2}, {Q}: Add one mana of any color' can be activated while it is tapped", () => {
    const { game } = table();
    const faerie = spawn(game, "Silkbind Faerie", A, { tapped: true });
    const pili = spawn(game, "Pili-Pala", A, { tapped: true });
    const bears = spawn(game, "Grizzly Bears", B);
    lands(game, "Island", 2);
    // The same {Q} for two mana, on an ability that isn't a mana ability.
    expect(game.canDispatch({ type: "activate-ability", player: A, source: faerie, abilityIndex: 0, targets: [ref(bears)] })).toBeNull();

    const activation: Action = { type: "activate-ability", player: A, source: pili, abilityIndex: 0, targets: [], manaColors: ["U"] };
    // An offer a color.
    expect(game.legalActions(A).filter((o) => o.kind === "activate-ability" && o.source === pili)).toHaveLength(5);
    expect(game.canDispatch(activation)).toBeNull();
    game.dispatch(activation);
    expect(game.state.objects[pili].tapped).toBe(false);
    expect(game.state.players[A].manaPool.map((m) => m.type)).toEqual(["U"]);
  });

  it("not while it is untapped, or has only come under its controller's control this turn", () => {
    const pays = (opts: { tapped?: boolean; sick?: boolean }): boolean => {
      const { game } = table();
      const pili = spawn(game, "Pili-Pala", A, opts);
      lands(game, "Island", 2);
      return game.canDispatch({ type: "activate-ability", player: A, source: pili, abilityIndex: 0, targets: [], manaColors: ["U"] }) === null;
    };
    expect([pays({ tapped: true }), pays({}), pays({ tapped: true, sick: true })]).toEqual([true, false, false]);
  });

  it("pays for the spell being cast only by hand: the lands it needs are what a payment taps", () => {
    const { game } = table();
    const pili = spawn(game, "Pili-Pala", A, { tapped: true });
    lands(game, "Island", 3);
    expect(castsOf(game, game.debugSpawn("Lightning Bolt", A, "hand"))).toHaveLength(0);
    game.dispatch({ type: "activate-ability", player: A, source: pili, abilityIndex: 0, targets: [], manaColors: ["R"] });
    expect(castsOf(game, game.debugSpawn("Lightning Bolt", A, "hand"))).toHaveLength(1);
  });
});

describe("a station symbol's striation holds every line after it (rule 721.2)", () => {
  const charge = (game: Game, id: ObjectId, n: number): void => {
    game.state.objects[id].counters.charge = n;
  };

  it("Exploration Broodship: 'cast a permanent spell from your graveyard by sacrificing a land' is an 8+ ability", () => {
    const { game } = table();
    lands(game, "Forest", 3);
    const ship = spawn(game, "Exploration Broodship");
    const bears = toGraveyard(game, "Grizzly Bears");
    charge(game, ship, 8);
    expect(castsOf(game, bears)).toHaveLength(1);
    charge(game, ship, 7);
    expect(castsOf(game, bears)).toHaveLength(0);
    charge(game, ship, 0);
    expect(castsOf(game, bears)).toHaveLength(0);
  });

  it("Uthros Research Craft: 'gets +1/+0 for each artifact you control' is a 12+ ability", () => {
    const { game } = table();
    const craft = spawn(game, "Uthros Research Craft");
    const ring = spawn(game, "Sol Ring");
    // "Each noncreature artifact you control becomes an artifact creature with base power and toughness 4/4 until end of turn."
    enter(game, "Cyberdrive Awakener");
    expect(types(game, craft)).toContain("creature");
    expect(pt(game, ring)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, craft)).toEqual({ power: 4, toughness: 4 });
    charge(game, craft, 12);
    expect(pt(game, craft).power).toBeGreaterThan(4);
  });

  it("no card with station leaves such a line outside its symbol's ability", () => {
    const bare = BUILTIN_CARDS.flatMap((def) => {
      if (!def.activated.some((a) => a.station === true)) return [];
      const lines = def.text.split("\n");
      const first = lines.findIndex((line) => /^\d+\+ \| /.test(line));
      expect(first, def.name).toBeGreaterThan(-1);
      const striation = lines.slice(first).map((line) => line.replace(/^\d+\+ \| /, ""));
      // What the card has whatever its counters: only the lines above its first symbol.
      const own = [...def.activated, ...def.triggered, ...def.static.filter((s) => s.condition === undefined)];
      return own.filter((ability) => striation.includes(ability.text ?? "")).map((ability) => `${def.name}: ${ability.text}`);
    });
    expect(bare).toEqual([]);
  });
});

describe("Time Wipe: the creature returned is chosen as the spell resolves, never targeted (its rulings)", () => {
  const mana = (game: Game): void => {
    lands(game, "Plains", 4);
    lands(game, "Island", 1);
  };

  it("with no creature of your own you simply destroy all creatures", () => {
    const { game } = table();
    mana(game);
    const bears = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Time Wipe"));
    expect(zone(game, bears)).toBe("graveyard");
  });

  it("killing one of your creatures in answer doesn't stop it", () => {
    const { game, a } = table();
    mana(game);
    lands(game, "Swamp", 3, B);
    const giant = spawn(game, "Hill Giant");
    const elves = spawn(game, "Llanowar Elves");
    const bears = spawn(game, "Grizzly Bears", B);
    pickPermanents(a, elves);
    cast(game, toHand(game, "Time Wipe"), { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Murder", B), { player: B, targets: [ref(giant)] });
    expect([zone(game, giant), zone(game, elves), zone(game, bears)]).toEqual(["graveyard", "hand", "graveyard"]);
  });

  it("a creature with shroud can be the one returned", () => {
    const { game, a } = table();
    mana(game);
    const bears = spawn(game, "Grizzly Bears");
    grant(game, bears, "shroud");
    pickPermanents(a, bears);
    cast(game, toHand(game, "Time Wipe"));
    expect(zone(game, bears)).toBe("hand");
  });

  it("no other spell or ability has a target its words don't name", () => {
    // Keywords whose rules text has the target, printed without it.
    const byKeyword =
      /\b(equip|fortify|reconfigure|shackle|earthbend|backup|soulshift|modular|mentor|support|scavenge|reinforce|haunt|provoke|partner with|enchant)\b/i;
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      [def, ...def.activated, ...def.triggered]
        .filter((it) => it.targets.length > 0 && !/target/i.test(it.text ?? "") && !byKeyword.test(it.text ?? ""))
        .map((it) => `${def.name}: ${it.text}`),
    );
    expect(wrong).toEqual([]);
  });
});

describe("riot a static gives is the permanent's as it enters, not the card's (rule 614.12, Rhythm of the Wild's ruling)", () => {
  /** Alice answers every riot with the +1/+1 counter: how often she was asked, and what it did. */
  const rhythm = (): { game: Game; did: (id: ObjectId) => { asked: number; counters: number; haste: boolean } } => {
    const { game, a } = table();
    let asked = 0;
    a.chooseCreatureTypeFn = (_view, _source, options) => {
      if (options.includes("Haste")) asked += 1;
      return options.find((o) => o.includes("counter")) ?? options[0];
    };
    spawn(game, "Rhythm of the Wild");
    return { game, did: (id) => ({ asked, counters: counters(game, id), haste: keywords(game, id).has("haste") }) };
  };
  const NONE = { asked: 0, counters: 0, haste: false };
  const COUNTER = { asked: 1, counters: 1, haste: false };

  it("a God short of devotion enters as no creature, and has none (Thassa)", () => {
    const thassa = (others: number): unknown => {
      const { game, did } = rhythm();
      // {2}{U}: one blue devotion each. Hers doesn't count as she enters.
      for (let i = 0; i < others; i += 1) spawn(game, "Propaganda");
      lands(game, "Island", 3);
      const god = toHand(game, "Thassa, God of the Sea");
      cast(game, god);
      return did(god);
    };
    expect([thassa(5), thassa(4), thassa(0)]).toEqual([COUNTER, NONE, NONE]);
  });

  it("a noncreature card that enters as a creature has it, its choice asked (Rusted Relic)", () => {
    const relic = (artifacts: number): unknown => {
      const { game, did } = rhythm();
      for (let i = 0; i < artifacts; i += 1) spawn(game, "Sol Ring");
      lands(game, "Island", 4);
      const card = toHand(game, "Rusted Relic");
      cast(game, card);
      expect(types(game, card).includes("creature")).toBe(artifacts >= 3);
      return did(card);
    };
    expect([relic(1), relic(3)]).toEqual([NONE, COUNTER]);
  });

  it("a copy has it as what it copies: Phyrexian Metamorph as a Sol Ring none, as a creature one", () => {
    const metamorph = (copied: string): unknown => {
      const { game, did } = rhythm();
      spawn(game, copied);
      lands(game, "Island", 4);
      const card = toHand(game, "Phyrexian Metamorph");
      cast(game, card);
      return did(card);
    };
    expect([metamorph("Sol Ring"), metamorph("Ornithopter")]).toEqual([NONE, COUNTER]);
  });

  it("what enters together with Rhythm of the Wild has none, whichever is moved first", () => {
    const together = (first: string, second: string): unknown => {
      const { game } = table();
      const ids = [first, second].map((name) => toGraveyard(game, name));
      lands(game, "Plains", 4);
      cast(game, toHand(game, "Replenish"));
      expect(ids.map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
      const courser = ids[first === "Courser of Kruphix" ? 0 : 1];
      return { counters: counters(game, courser), haste: keywords(game, courser).has("haste") };
    };
    const neither = { counters: 0, haste: false };
    expect(together("Courser of Kruphix", "Rhythm of the Wild")).toEqual(neither);
    expect(together("Rhythm of the Wild", "Courser of Kruphix")).toEqual(neither);
  });
});

describe("a card exiled from the graveyard pays one of a cast's costs (rules 118.3, 601.2h)", () => {
  /** Alice has Underworld Breach, `lands` and, in her graveyard, `others`. */
  const breach = (others: readonly string[], land: string, n: number): { game: Game; a: Table["a"]; others: readonly ObjectId[] } => {
    const { game, a } = table();
    spawn(game, "Underworld Breach");
    lands(game, land, n);
    return { game, a, others: others.map((name) => toGraveyard(game, name)) };
  };
  const times = (n: number, name: string): string[] => Array<string>(n).fill(name);

  it("Underworld Breach: what escape exiles isn't delved as well (Treasure Cruise)", () => {
    // {7}{U} off one Island: escape's three and delve's seven are ten other cards.
    const ten = breach(times(10, "Island"), "Island", 1);
    const cruise = toGraveyard(ten.game, "Treasure Cruise");
    const [offer] = castsOf(ten.game, cruise);
    expect([offer.escapeExile?.choices.length, offer.delve?.choices.length, offer.delve?.maxCards]).toEqual([10, 10, 7]);
    const before = hand(ten.game).length;
    cast(ten.game, cruise, { via: "escape", escapeExile: ten.others.slice(0, 3), delve: ten.others.slice(3) });
    expect([hand(ten.game).length - before, graveyard(ten.game).length]).toEqual([3, 1]);

    const nine = breach(times(9, "Island"), "Island", 1);
    const short = toGraveyard(nine.game, "Treasure Cruise");
    expect(castsOf(nine.game, short)).toHaveLength(0);
    expect(() => cast(nine.game, short, { via: "escape", escapeExile: nine.others.slice(0, 3), delve: nine.others.slice(2) })).toThrow(/two of/);
    expect(() => cast(nine.game, short, { via: "escape", delve: nine.others.slice(2) })).toThrow(/too few/);
  });

  it("Underworld Breach: nor does it pay the spell's own cost (Stitched Drake, Harvest Pyre)", () => {
    // "As an additional cost to cast this spell, exile a creature card from your graveyard."
    const left = (...others: readonly string[]): number => {
      const { game } = breach(others, "Island", 3);
      const drake = toGraveyard(game, "Stitched Drake");
      if (castsOf(game, drake).length === 0) return -1;
      cast(game, drake, { via: "escape" });
      return graveyard(game).length;
    };
    // Four cards, whichever of them is the creature; three creature cards are one short.
    expect(left("Island", "Island", "Island", "Grizzly Bears")).toBe(0);
    expect(left("Grizzly Bears", "Island", "Island", "Island")).toBe(0);
    expect(left("Grizzly Bears", "Grizzly Bears", "Grizzly Bears")).toBe(-1);
    // "Exile X cards from your graveyard": five others, less escape's three.
    const { game } = breach(times(5, "Island"), "Mountain", 2);
    spawn(game, "Grizzly Bears", B);
    expect(castsOf(game, toGraveyard(game, "Harvest Pyre"))[0].xCost?.maxX).toBe(2);
  });

  it("Kotis, Sibsig Champion: nor what his permission exiles (Gurmag Angler)", () => {
    const angler = (others: number): number => {
      const { game } = table();
      spawn(game, "Kotis, Sibsig Champion");
      lands(game, "Swamp", 1);
      for (let i = 0; i < others; i += 1) toGraveyard(game, "Island");
      return castsOf(game, toGraveyard(game, "Gurmag Angler")).length;
    };
    // {6}{B} off one Swamp: six delved and three exiled.
    expect([angler(9), angler(8)]).toEqual([1, 0]);
  });

  it("a delved creature card isn't the one Stitched Drake exiles, with delve given by Teval, Arbiter of Virtue", () => {
    const { game } = table();
    spawn(game, "Teval, Arbiter of Virtue");
    lands(game, "Island", 2);
    const [bears, land] = [toGraveyard(game, "Grizzly Bears"), toGraveyard(game, "Island")];
    const drake = toHand(game, "Stitched Drake");
    expect(() => cast(game, drake, { delve: [bears] })).toThrow(/too few/);
    const [offer] = castsOf(game, drake);
    expect(offer.delve).toMatchObject({ maxCards: 1, kept: 1 });
    cast(game, drake, { delve: [land] });
    expect(zone(game, drake)).toBe("battlefield");
  });

  it("Underworld Breach: a card discarded or sacrificed for the spell may be one of the three (ruling 2020-01-24)", () => {
    const offered = (spell: string, land: string, others: number): number => {
      const { game } = breach(times(others, "Island"), land, 2);
      toHand(game, "Shock");
      spawn(game, "Grizzly Bears");
      return castsOf(game, toGraveyard(game, spell)).length;
    };
    for (const [spell, land] of [["Tormenting Voice", "Mountain"], ["Village Rites", "Swamp"]] as const) {
      expect([1, 2, 3].map((others) => offered(spell, land, others)), spell).toEqual([0, 1, 1]);
    }
    // With cards to spare, which three is asked once the Shock is discarded.
    const { game, a, others } = breach(times(3, "Island"), "Mountain", 2);
    const shock = toHand(game, "Shock");
    const voice = toGraveyard(game, "Tormenting Voice");
    expect(castsOf(game, voice)[0].escapeExile).toBeUndefined();
    a.chooseDiscardsFn = () => [shock];
    const asked = pickFromZone(a, shock, others[0], others[1]);
    cast(game, voice, { via: "escape" });
    expect(asked.offered).toContain(shock);
    // One Island is left, and the Voice itself.
    expect([zone(game, shock), graveyard(game).length]).toEqual(["exile", 2]);
  });

  it("Underworld Breach: only a card of yours helps, never a token (Village Rites)", () => {
    const { game } = breach(times(2, "Island"), "Swamp", 1);
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 1 }, []);
    const rites = toGraveyard(game, "Village Rites");
    expect(castsOf(game, rites)).toHaveLength(0);
    const bears = spawn(game, "Grizzly Bears");
    expect(castsOf(game, rites)[0].sacrifice?.choices).toEqual([bears]);
    cast(game, rites, { via: "escape" });
    expect([zone(game, bears), graveyard(game).length]).toEqual(["exile", 1]);
  });
});

describe("\"it deals X damage\" is the permanent that entered's damage", () => {
  /** Dragonlord Dromoka (flying, lifelink) cast beside `permanent`, its ability aimed at bob: both life totals. */
  const dromoka = (permanent: string): readonly number[] => {
    const { game, a } = table();
    spawn(game, permanent);
    lands(game, "Forest", 3);
    lands(game, "Plains", 3);
    pickTargets(a, B);
    cast(game, toHand(game, "Dragonlord Dromoka"));
    return [life(game, B), life(game, A)];
  };

  it("Dragon Tempest and Scourge of Valkas: Dragonlord Dromoka's lifelink counts (their rulings)", () => {
    expect(dromoka("Warstorm Surge")).toEqual([15, 25]);
    expect(dromoka("Dragon Tempest")).toEqual([19, 21]);
    expect(dromoka("Scourge of Valkas")).toEqual([18, 22]);
  });

  it("no card says so of a permanent that entered and deals the damage itself", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      def.triggered
        .filter((t) => t.trigger.on === "enters-battlefield" && t.trigger.who !== "self" && /\benters, (it|that \w+) deals\b/.test(t.text ?? ""))
        .filter((t) => t.effect?.kind === "damage" && t.effect.from === undefined)
        .map(() => def.name),
    );
    expect(wrong).toEqual([]);
  });
});

describe("one \"draw\" for each of several players is one instruction to draw that many cards (rule 121.2a, Alms Collector's ruling)", () => {
  const PLAYERS = [A, B, C, D];
  /** What each player draws as `what` is done, bob with Alms Collector: "If an opponent would draw two or more cards, instead you and that player each draw a card." */
  const drew = (t: Table, what: () => void): number[] => {
    spawn(t.game, "Alms Collector", B);
    const before = PLAYERS.map((p) => t.game.eventsOfType("card-drawn").filter((e) => e.player === p).length);
    what();
    return PLAYERS.map((p, i) => t.game.eventsOfType("card-drawn").filter((e) => e.player === p).length - before[i]);
  };
  /** Every opponent's hand emptied, so that none of them can discard. */
  const noHands = (game: Game): void => {
    for (const p of [B, C, D]) for (const id of [...hand(game, p)]) game.debugMove(id, "library");
  };

  it("Seize the Spotlight: three fortunes are one draw of three cards and one creation of three Treasures", () => {
    const fortunes = (t: Table): void => {
      lands(t.game, "Mountain", 3);
      for (const seat of [t.b, t.c, t.d]) seat.chooseModesFn = () => [1];
      cast(t.game, toHand(t.game, "Seize the Spotlight"));
    };
    const t = table({ players: 4 });
    expect(drew(t, () => fortunes(t))).toEqual([1, 1, 0, 0]);
    expect(tokensNamed(t.game, "Treasure Token")).toBe(3);
    // "If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token."
    const xorn = table({ players: 4 });
    spawn(xorn.game, "Xorn");
    fortunes(xorn);
    expect(tokensNamed(xorn.game, "Treasure Token")).toBe(4);
  });

  it("Master of Ceremonies: three secrets are one draw of three for its controller, one for each of the others", () => {
    const t = table({ players: 4 });
    spawn(t.game, "Master of Ceremonies");
    for (const seat of [t.b, t.c, t.d]) seat.chooseModesFn = () => [2];
    // The turns of the other three come first, a card each.
    expect(drew(t, () => {
      toStep(t.game, "upkeep");
      settle(t.game);
    })).toEqual([1, 3, 2, 2]);
  });

  it("Cut a Deal, Refurbished Familiar, Hollow Marauder", () => {
    const cut = table({ players: 4 });
    lands(cut.game, "Plains", 3);
    expect(drew(cut, () => cast(cut.game, toHand(cut.game, "Cut a Deal")))).toEqual([1, 2, 1, 1]);

    const familiar = table({ players: 4 });
    noHands(familiar.game);
    expect(drew(familiar, () => enter(familiar.game, "Refurbished Familiar"))).toEqual([1, 1, 0, 0]);

    const marauder = table({ players: 4 });
    noHands(marauder.game);
    pickTargets(marauder.a, B, C, D);
    expect(drew(marauder, () => enter(marauder.game, "Hollow Marauder"))).toEqual([1, 1, 0, 0]);
  });
});

describe("what taps toward a spell's cost pays for what is added to it (rules 601.2f, 702.51a, 702.126a)", () => {
  const kicks = (game: Game, card: ObjectId): number[] => castsOf(game, card).map((o) => (o.kicked === true ? (o.kickCount ?? 1) : 0));

  it("a multikicker is offered as often as mana and artifacts pay for it (Gnarlid Pack under Inspiring Statuary)", () => {
    const { game } = table();
    spawn(game, "Inspiring Statuary");
    lands(game, "Forest", 3);
    lands(game, "Darksteel Relic", 2);
    // {1}{G}, multikicker {1}{G}: twice is {3}{G}{G}{G}, three Forests and three artifacts.
    const pack = toHand(game, "Gnarlid Pack");
    expect(kicks(game, pack)).toEqual([0, 1, 2]);
    cast(game, pack, { kicked: true, kickCount: 2, convoke: castsOf(game, pack)[2].convoke!.proof });
    expect(counters(game, pack)).toBe(2);
  });

  it("a reduction lets it be kicked once more too (Everflowing Chalice beside Foundry Inspector)", () => {
    const { game } = table();
    spawn(game, "Foundry Inspector");
    lands(game, "Wastes", 3);
    expect(kicks(game, toHand(game, "Everflowing Chalice"))).toEqual([0, 1, 2]);
  });

  it("so is a replicate (Pyromatics)", () => {
    const { game } = table();
    spawn(game, "Inspiring Statuary");
    lands(game, "Mountain", 2);
    lands(game, "Darksteel Relic", 1);
    // {1}{R}, replicate {1}{R}: once is {2}{R}{R}.
    const paid = castsOf(game, toHand(game, "Pyromatics")).map((o) => o.keywordCosts?.replicate?.[0] ?? 0);
    expect(paid).toEqual([0, 1]);
  });

  /** Every set of modes `card` is offered with can be cast as offered; the sets. */
  const modesOf = (game: Game, card: ObjectId, aim: (mode: number) => readonly ObjectId[]): readonly (readonly number[])[] => {
    const [offer] = castsOf(game, card);
    const sets = offer?.castModal?.modeSets ?? [];
    for (const modes of sets) {
      const convoke = offer.convoke?.byModes?.[modes.join()]?.proof ?? [];
      const targets = modes.flatMap((mode) => aim(mode).map((id) => ref(id)));
      expect(game.canDispatch({ type: "cast-spell", player: A, card, modes: [...modes], targets, convoke }), modes.join()).toBeNull();
    }
    return sets;
  };

  it("a spree mode is offered where artifacts pay for it (Three Steps Ahead, Return the Favor under Inspiring Statuary)", () => {
    const { game } = table();
    lands(game, "Island", 1);
    spawn(game, "Inspiring Statuary");
    spawn(game, "Ornithopter");
    // "+ {2} — Draw two cards, then discard a card."
    expect(modesOf(game, toHand(game, "Three Steps Ahead"), () => [])).toEqual([[2]]);

    const favor = table().game;
    lands(favor, "Mountain", 3);
    spawn(favor, "Inspiring Statuary");
    const shock = toHand(favor, "Shock");
    cast(favor, shock, { targets: [ref(B)], settle: false });
    expect(modesOf(favor, toHand(favor, "Return the Favor"), () => [shock])).toEqual([[0], [1]]);
  });

  it("an escalate cost can be convoked (Collective Resistance)", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    spawn(game, "Llanowar Elves");
    spawn(game, "Chief Engineer");
    spawn(game, "Sol Ring", B);
    const [offer] = castsOf(game, toHand(game, "Collective Resistance"));
    expect(offer.castModal?.maxModes).toBeGreaterThan(1);
  });
});

describe("\"discard a card\" as part of a cost never counts the spell being cast (rules 118.3, 601.2a)", () => {
  /** Alice's hand empty but for `cards`: no opening hand, and the one land she drew played. */
  const holding = (...cards: readonly string[]): { game: Game; held: readonly ObjectId[] } => {
    const { game } = table({ openingHandSize: 0 });
    for (const card of [...hand(game)]) game.dispatch({ type: "play-land", player: A, card });
    settle(game);
    expect(hand(game)).toHaveLength(0);
    return { game, held: cards.map((name) => toHand(game, name)) };
  };
  /** Every way `card` is offered: what its additional cost is called, "" for one that isn't a choice. */
  const costs = (game: Game, card: ObjectId): string[] => castsOf(game, card).map((o) => o.costOptionText ?? "");

  it("Bitter Triumph alone in hand: only 'Pay 3 life'", () => {
    const board = (...others: readonly string[]): { game: Game; giant: ObjectId; triumph: ObjectId } => {
      const { game, held } = holding("Bitter Triumph", ...others);
      lands(game, "Swamp", 2);
      return { game, giant: spawn(game, "Hill Giant", B), triumph: held[0] };
    };
    const two = board("Shock");
    expect(costs(two.game, two.triumph)).toEqual(["Discard a card", "Pay 3 life"]);
    const { game, giant, triumph } = board();
    expect(() => cast(game, triumph, { targets: [ref(giant)], costOption: 0 })).toThrow();
    expect(costs(game, triumph)).toEqual(["Pay 3 life"]);
  });

  it("Demand Answers alone in hand, with no artifact, can't be cast", () => {
    const { game, held } = holding("Demand Answers");
    lands(game, "Mountain", 2);
    expect(() => cast(game, held[0], { costOption: 1 })).toThrow();
    expect(costs(game, held[0])).toEqual([]);
    toHand(game, "Shock");
    expect(costs(game, held[0])).toHaveLength(1);
  });
});

describe("Ghostway: \"exile each creature you control\"", () => {
  it("every token of a stack, not one of them", () => {
    const { game } = table();
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 10 }, []);
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 3);
    cast(game, toHand(game, "Ghostway"));
    expect(zone(game, bears)).toBe("exile");
    expect(tokensNamed(game, "Goblin Token", A)).toBe(0);
  });
});

describe("a card about to be manifested is a 2/2 creature card already (rules 701.40a, 701.40f; Grafdigger's Cage's ruling)", () => {
  /** Alice's Reality Shift on bob's Craw Wurm, with `permanent` out and `top` on top of his library: where `top` is then. */
  const shifted = (permanent: string, top: string): string => {
    const { game } = table();
    const wurm = spawn(game, "Craw Wurm", B);
    const card = toLibrary(game, top, B);
    spawn(game, permanent);
    lands(game, "Island", 2);
    cast(game, toHand(game, "Reality Shift"), { targets: [ref(wurm)] });
    expect(zone(game, wurm)).toBe("exile");
    return zone(game, card);
  };

  it("whatever it is, it stays in the library under Grafdigger's Cage or Weathered Runestone", () => {
    for (const cage of ["Grafdigger's Cage", "Weathered Runestone"]) {
      expect(["Forest", "Lightning Bolt", "Sol Ring", "Grizzly Bears"].map((top) => shifted(cage, top)), cage).toEqual(Array(4).fill("library"));
    }
    expect(shifted("Sol Ring", "Forest")).toBe("battlefield");
  });

  it("but one an effect returns face down is still what it is in the graveyard (Yedora, Grave Gardener)", () => {
    const { game, a } = table();
    spawn(game, "Yedora, Grave Gardener");
    const [first, second] = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    pickModes(a, 0);
    destroy(game, first);
    expect(zone(game, first)).toBe("battlefield");
    spawn(game, "Grafdigger's Cage");
    destroy(game, second);
    expect(zone(game, second)).toBe("graveyard");
  });
});

describe("Clever Concealment: its targets are chosen before anything is tapped for it (rules 601.2c, 601.2h)", () => {
  it("a token that convokes it is one of its targets all the same, one of a stack or not", () => {
    /** Alice has `n` white Soldier tokens and no land: `pay` of them convoke it, all of them are targets. How many are left. */
    const left = (n: number, pay: number): number => {
      const { game } = table();
      game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: n }, []);
      const each = game.battlefield.flatMap((id) => Array.from({ length: game.state.objects[id].stackCount ?? 1 }, () => id));
      expect(each).toHaveLength(n);
      cast(game, toHand(game, "Clever Concealment"), { targets: each.map((id) => ref(id)), convoke: each.slice(0, pay).map((creature) => ({ creature })) });
      return tokensNamed(game, "Soldier Token", A);
    };
    expect([left(7, 4), left(10, 4)]).toEqual([0, 0]);
  });
});

describe("Final Fortune: \"at the beginning of that turn's end step, you lose the game\", of a copy that has ceased to exist by then", () => {
  const atEndOf = (game: Game, turn: number): void =>
    game.advanceUntil((s) => s.turn.number === turn && s.turn.step === "end" && s.zones.shared.stack.length === 1);

  it("Final Fortune copied off Isochron Scepter: 'you lose the game' goes on the stack, named for it", () => {
    const { game, a } = table({ players: 3 });
    lands(game, "Mountain", 2);
    const scepter = spawn(game, "Isochron Scepter");
    const card = game.debugSpawn("Final Fortune", A, "exile");
    game.state.objects[card].exiledWith = { source: scepter, zoneChangeCount: game.state.objects[scepter].zoneChangeCount ?? 0 };
    a.chooseCastNowFn = (_view, offer) => ({ type: "cast-spell", player: A, card: offer.casts[0].card, targets: [], via: "effect", free: true });
    pickModes(a, 0);
    activate(game, scepter, 0);
    pickModes(a);
    atEndOf(game, 2);
    expect(game.state.objects[game.state.zones.shared.stack[0]].cardName).toBe("Final Fortune");
    for (const player of [A, B]) expect(() => game.viewFor(player)).not.toThrow();
    settle(game);
    expect(game.state.players[A].hasLost).toBe(true);
  });

  it("Final Fortune copied by Return the Favor: the same at bob's extra turn", () => {
    const { game } = table({ players: 3 });
    lands(game, "Mountain", 2);
    lands(game, "Mountain", 3, B);
    const fortune = toHand(game, "Final Fortune");
    cast(game, fortune, { settle: false });
    bobCopies(game, fortune);
    settle(game);
    // Alice's extra turn is taken first, then bob's.
    atEndOf(game, 3);
    expect(game.activePlayer).toBe(B);
    expect(() => game.viewFor(B)).not.toThrow();
  });
});

describe("storm copies the spell for whoever controls the ability (rules 702.40a, 109.5)", () => {
  it("the storm of alice's Brain Freeze, copied by bob, copies it for bob, who aims it at her", () => {
    const { game, a, b } = table();
    lands(game, "Island", 2);
    lands(game, "Mountain", 1);
    lands(game, "Mountain", 3, B);
    cast(game, toHand(game, "Shock"), { targets: [ref(B)] });
    cast(game, toHand(game, "Brain Freeze"), { targets: [ref(B)], settle: false });
    const storm = game.state.zones.shared.stack.at(-1)!;
    expect(game.state.objects[storm].kind).toBe("ability");
    pickTargets(a, B);
    pickTargets(b, A);
    const before = game.state.zones.perPlayer[A].library.length;
    bobCopies(game, storm);
    settle(game);
    // One spell before it, so one copy from his ability: she mills three.
    expect(before - game.state.zones.perPlayer[A].library.length).toBe(3);
  });
});
