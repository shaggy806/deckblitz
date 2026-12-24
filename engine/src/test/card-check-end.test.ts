/**
 * The last three batches of the card check of 2026-12-23: a land found and not
 * shown, X read after the effect has changed it, "they" matched a second time,
 * and "after this main phase" outside one.
 */
import { describe, expect, it } from "vitest";
import { BUILTIN_CARDS } from "../cards.js";
import {
  A,
  B,
  cast,
  controller,
  keywords,
  lands,
  pickFromZone,
  pt,
  ref,
  spawn,
  table,
  toHand,
  toLibrary,
  toStep,
  types,
  zone,
} from "./harness.js";

type Table = ReturnType<typeof table>;
type Game = Table["game"];

describe("Cultivate: \"reveal those cards\"", () => {
  const revealed = (name: string): string[] => {
    const { game, a } = table();
    lands(game, "Forest", 3);
    const forest = toLibrary(game, "Forest");
    const island = toLibrary(game, "Island");
    pickFromZone(a, forest, island);
    cast(game, toHand(game, name));
    expect(zone(game, forest)).toBe("battlefield");
    expect(zone(game, island)).toBe("hand");
    return game
      .eventsOfType("cards-revealed")
      .flatMap((e) => e.objects.map((id) => game.state.objects[id].cardName))
      .sort();
  };

  it("shows both lands, the one that goes to the hand too, as Kodama's Reach does", () => {
    expect(revealed("Cultivate")).toEqual(["Forest", "Island"]);
    expect(revealed("Kodama's Reach")).toEqual(["Forest", "Island"]);
  });
});

describe("\"gains trample and gets +X/+X, where X is its power\": X is read before the keyword changes it (rule 608.2h)", () => {
  // "Creatures with no abilities get +2/+2."
  const petroglyphs = (): { game: Game; bears: string } => {
    const { game } = table();
    spawn(game, "Muraganda Petroglyphs");
    const bears = spawn(game, "Grizzly Bears");
    expect(pt(game, bears)).toEqual({ power: 4, toughness: 4 });
    return { game, bears };
  };

  it("Overwhelming Stampede: X is 4, and with trample the Bears are a 2/2 that gets +4/+4", () => {
    const { game, bears } = petroglyphs();
    lands(game, "Forest", 5);
    cast(game, toHand(game, "Overwhelming Stampede"));
    expect([...keywords(game, bears)]).toContain("trample");
    expect(pt(game, bears)).toEqual({ power: 6, toughness: 6 });
  });

  it("Berserk and Fatal Frenzy: the same for one creature", () => {
    for (const [name, land, n] of [["Berserk", "Forest", 1], ["Fatal Frenzy", "Mountain", 3]] as const) {
      const { game, bears } = petroglyphs();
      lands(game, land, n);
      cast(game, toHand(game, name), { targets: [ref(bears)] });
      expect([...keywords(game, bears)], name).toContain("trample");
      expect(pt(game, bears), name).toEqual({ power: 6, toughness: 2 });
    }
  });

  it("no card gives an ability before it reads the power that its pump comes to", () => {
    const late = new Set<string>();
    const walk = (name: string, spec: unknown): void => {
      if (spec === null || typeof spec !== "object") return;
      if (Array.isArray(spec)) {
        for (const part of spec) walk(name, part);
        return;
      }
      const { kind, effects } = spec as { kind?: string; effects?: readonly { kind: string; power?: unknown; toughness?: unknown }[] };
      if (kind === "sequence" && effects !== undefined) {
        const granted = effects.findIndex((step) => step.kind.startsWith("grant-keyword"));
        const pump = effects.findIndex(
          (step) => step.kind.startsWith("modify-pt") && /"(powerOf|toughnessOf)"|"of":"(power|toughness)"/.test(JSON.stringify([step.power, step.toughness])),
        );
        if (granted >= 0 && pump > granted) late.add(name);
      }
      for (const part of Object.values(spec)) walk(name, part);
    };
    for (const card of BUILTIN_CARDS) walk(card.name, card);
    expect([...late]).toEqual([]);
  });
});

describe("Insurrection: \"they gain haste\" is the creatures taken", () => {
  it("a God taken as a creature has haste, though it's none under its new controller until later in the turn", () => {
    const { game } = table();
    const thassa = spawn(game, "Thassa, God of the Sea", B);
    spawn(game, "Leyline of Anticipation", B);
    spawn(game, "Leyline of Anticipation", B);
    const bears = spawn(game, "Grizzly Bears", B);
    expect(types(game, thassa)).toContain("creature"); // Bob's devotion to blue is five.
    lands(game, "Mountain", 8);
    cast(game, toHand(game, "Insurrection"));
    expect(controller(game, thassa)).toBe(A);
    expect([...keywords(game, bears)]).toContain("haste");
    spawn(game, "Leyline of Anticipation");
    spawn(game, "Leyline of Anticipation");
    expect(types(game, thassa)).toContain("creature");
    expect([...keywords(game, thassa)]).toContain("haste");
  });

  it("a God of your own that what you took makes a creature isn't one of them", () => {
    const { game } = table();
    const purphoros = spawn(game, "Purphoros, God of the Forge", A, { sick: true });
    spawn(game, "Goblin Chainwhirler", B); // {R}{R}{R}
    spawn(game, "Goblin Chainwhirler", B);
    expect(types(game, purphoros)).not.toContain("creature");
    lands(game, "Mountain", 8);
    cast(game, toHand(game, "Insurrection"));
    expect(types(game, purphoros)).toContain("creature");
    expect([...keywords(game, purphoros)]).not.toContain("haste");
  });
});

describe("\"After this main phase, there is an additional combat phase\", resolving outside a main phase", () => {
  /** The steps from now to the end of the turn, in order. */
  const restOfTurn = (game: Game): string[] => {
    const turn = game.state.turn.number;
    const steps: string[] = [];
    game.advanceUntil((s) => {
      if (s.turn.number > turn) return true;
      if (s.turn.step !== steps.at(-1)) steps.push(s.turn.step);
      return false;
    });
    return steps;
  };

  it("Relentless Assault, cast by Etali as he attacks, untaps him and adds nothing (its ruling)", () => {
    const { game, a } = table();
    const etali = spawn(game, "Etali, Primal Storm");
    const assault = toLibrary(game, "Relentless Assault");
    a.chooseCastNowFn = (_view, offer) => {
      const way = offer.casts.find((c) => c.card === assault);
      return way === undefined ? null : { type: "cast-spell", player: A, card: assault, targets: [], via: way.via, ...(offer.free ? { free: true } : {}) };
    };
    let attacks = 0;
    a.declareAttackersFn = () => ((attacks += 1) === 1 ? [{ attacker: etali, defender: B }] : []);
    const steps = restOfTurn(game);
    expect(zone(game, assault)).toBe("graveyard");
    expect(game.eventsOfType("permanent-untapped").some((e) => e.object === etali)).toBe(true);
    expect(steps.filter((s) => s === "begin-combat")).toHaveLength(1);
  });

  it("Seize the Day and Last Night Together, cast at end of combat, only do the rest of what they say", () => {
    for (const name of ["Seize the Day", "Last Night Together"]) {
      const { game, a } = table();
      spawn(game, "Vedalken Orrery");
      const bears = spawn(game, "Grizzly Bears");
      const giant = spawn(game, "Hill Giant");
      lands(game, "Mountain", 4);
      lands(game, "Forest", 1);
      const spell = toHand(game, name);
      a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
      toStep(game, "end-combat");
      cast(game, spell, { targets: name === "Seize the Day" ? [ref(bears)] : [ref(bears), ref(giant)] });
      expect(game.state.objects[bears].tapped, name).toBe(false);
      expect(restOfTurn(game), name).not.toContain("begin-combat");
    }
  });
});
