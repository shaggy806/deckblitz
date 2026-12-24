import { describe, expect, it } from "vitest";

import type { Action, LegalAction } from "../actions.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A, B, cast, counters, enter, grant, hand, lands, pickPermanents, pt, ref, settle, spawn, table, toGraveyard, toHand, types, zone,
} from "./harness.js";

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
