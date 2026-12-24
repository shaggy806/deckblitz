import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A, B, C, D, cast, counters, enter, grant, hand, keywords, lands, life, pickPermanents, pickTargets, pt, ref, settle, spawn, table, toGraveyard, toHand,
  tokensNamed, toStep, types, zone,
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
