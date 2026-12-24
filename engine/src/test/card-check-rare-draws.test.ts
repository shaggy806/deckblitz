/** The rare faults of the card check of 2026-12-23 in riot, draws, mana doublers and stacks (`docs/card-check-2026-12-23.md`). */
import { describe, expect, it } from "vitest";
import {
  A, B, activate, attack, cast, counters, enter, graveyard, hand, keywords, lands, life, named, pickModes, pickPermanents, pickTargets, quiet, ref,
  settle, spawn, table, toGraveyard, toHand, toLibrary, toStep, types, zone,
} from "./harness.js";
import { POOL_CARDS } from "../cards/generated.js";

type Game = ReturnType<typeof table>["game"];
type Seat = ReturnType<typeof table>["a"];

const pass = (game: Game, player = A): void => game.dispatch({ type: "pass-priority", player });
const emptyHand = (game: Game, player = A): void => {
  for (const id of [...hand(game, player)]) game.debugMove(id, "library");
};

/** Alice answers every riot with the +1/+1 counter; how often she was asked. */
/** Alice answers every riot with the +1/+1 counter; how often she was asked. */
const answersCounter = (seat: any): { asked: number } => {
  const seen = { asked: 0 };
  seat.chooseCreatureTypeFn = (_view: any, _source: any, options: readonly string[]) => {
    if (options.includes("Haste")) seen.asked += 1;
    return options.find((o) => o.includes("counter")) ?? options[0];
  };
  return seen;
};
/** What riot did as `id` entered. */
const riot = (game: any, id: any, seen: { asked: number }): { asked: number; counters: number; haste: boolean } => ({
  asked: seen.asked,
  counters: counters(game, id),
  haste: keywords(game, id).has("haste"),
});
const NONE = { asked: 0, counters: 0, haste: false };
const COUNTER = { asked: 1, counters: 1, haste: false };

const rhythm = (): any => {
  const t = table();
  const seen = answersCounter(t.a);
  return { ...t, seen, enchantment: spawn(t.game, "Rhythm of the Wild") };
};

describe("Rhythm of the Wild", () => {
  it("Rhythm of the Wild: returned to hand as Rescuer Sphinx enters, it still gives the Sphinx riot (ruling 2019-05-03)", () => {
    const { game, a, seen, enchantment } = rhythm();
    lands(game, "Island", 4);
    pickPermanents(a, enchantment);
    const sphinx = toHand(game, "Rescuer Sphinx");
    cast(game, sphinx);
    expect(zone(game, enchantment)).toBe("hand");
    // Its own counter for the return, and riot's.
    expect(riot(game, sphinx, seen)).toEqual({ asked: 1, counters: 2, haste: false });
  });

  it("Rhythm of the Wild: a creature entering at the same time as it has no riot (rule 614.12)", () => {
    const together = (first: string, second: string): any => {
      const { game, a } = table();
      const seen = answersCounter(a);
      const ids = [first, second].map((name) => toGraveyard(game, name));
      lands(game, "Plains", 4);
      cast(game, toHand(game, "Replenish"));
      expect(ids.map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
      return riot(game, named(game, "Courser of Kruphix")[0], seen);
    };
    // Listed first, the Courser is right.
    expect(together("Courser of Kruphix", "Rhythm of the Wild")).toEqual(NONE);
    expect(together("Rhythm of the Wild", "Courser of Kruphix")).toEqual(NONE);
  });

  it("Rhythm of the Wild: a creature that can't have a +1/+1 counter put on it gains haste (ruling 2019-01-25)", () => {
    const { game, seen } = rhythm();
    spawn(game, "Solemnity");
    lands(game, "Forest", 2);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect({ counters: riot(game, bears, seen).counters, haste: riot(game, bears, seen).haste }).toEqual({ counters: 0, haste: true });
  });

  it("Rhythm of the Wild: there after Humility, it gives riot that Humility doesn't take away (rules 613.7, 614.12)", () => {
    const under = (...enchantments: string[]): any => {
      const { game, a } = table();
      const seen = answersCounter(a);
      for (const name of enchantments) {
        lands(game, "Forest", 1);
        lands(game, "Mountain", 1);
        lands(game, "Plains", 2);
        cast(game, toHand(game, name));
      }
      lands(game, "Forest", 2);
      const bears = toHand(game, "Grizzly Bears");
      cast(game, bears);
      return { ...riot(game, bears, seen), hasRiot: keywords(game, bears).has("riot") };
    };
    // The later Humility takes riot away; the later Rhythm gives it, as the engine itself says of the Bears once there.
    expect(under("Rhythm of the Wild", "Humility")).toEqual({ ...NONE, hasRiot: false });
    expect(under("Humility", "Rhythm of the Wild")).toEqual({ ...COUNTER, hasRiot: true });
  });
});

describe("a card that can't enter the battlefield", () => {
  it("Loot, Exuberant Explorer: under Grafdigger's Cage the creature card goes to the bottom with the rest", () => {
    const { game, a } = table();
    lands(game, "Forest", 6);
    const loot = spawn(game, "Loot, Exuberant Explorer");
    spawn(game, "Grafdigger's Cage", B);
    const six = ["Forest", "Sol Ring", "Forest", "Sol Ring", "Forest", "Craw Wurm"].map((n) => toLibrary(game, n));
    const wurm = six[5];
    a.chooseFromZoneFn = (_view: any, eligible: any) => eligible.filter((id: any) => id === wurm);
    activate(game, loot);
    expect(zone(game, wurm)).toBe("library");
    const library = game.state.zones.perPlayer[A].library;
    expect([...library.slice(-6)].sort()).toEqual([...six].sort());
  });

  it("Genesis Wave: under Grafdigger's Cage a creature card among them goes to the graveyard with the rest, and an artifact enters", () => {
    const { game, a } = table();
    lands(game, "Forest", 5);
    spawn(game, "Grafdigger's Cage", B);
    const wurm = toLibrary(game, "Craw Wurm");
    const ring = toLibrary(game, "Sol Ring");
    a.chooseFromZoneFn = (_view: any, eligible: any, _min: any, max: any) => eligible.slice(0, max);
    const wave = toHand(game, "Genesis Wave");
    cast(game, wave, { x: 2 } as any);
    expect([zone(game, wurm), zone(game, ring)]).toEqual(["graveyard", "battlefield"]);
  });
});

describe("Brave the Sands", () => {
  it("Brave the Sands: each of eight tokens made at once can block an additional creature", () => {
    const blocked = (tokens: number, attackers: number): number => {
      const { game, a, b } = table();
      spawn(game, "Brave the Sands", B);
      game.debugApplyEffect(B, { kind: "create-token", token: "Soldier Token", count: tokens } as any);
      settle(game);
      const attacking = Array.from({ length: attackers }, () => spawn(game, "Grizzly Bears"));
      // One Soldier for each attacker, going round again once each has one.
      b.declareBlockersFn = () => {
        const soldiers = named(game, "Soldier Token", B);
        return attacking.map((attacker, i) => ({ attacker, blocker: soldiers[i % soldiers.length] }));
      };
      attack(game, a, attacking);
      return life(game, B);
    };
    // Three Soldiers, each an object of its own, block six; eight are one stack, and nine attackers are one too many.
    expect(blocked(3, 6)).toBe(20);
    expect(blocked(8, 8)).toBe(20);
    expect(blocked(8, 9)).toBe(20);
    expect(blocked(8, 16)).toBe(20);
  });
});

describe("a creature that deals damage is a permanent on the battlefield, not a creature card (rule 109.2)", () => {
  it("Obscuring Haze: \"by creatures your opponents control\" — a Twinshot Sniper channelled from the hand deals its 2 damage", () => {
    const { game } = table();
    lands(game, "Forest", 3);
    lands(game, "Mountain", 2, B);
    const sniper = toHand(game, "Twinshot Sniper", B);
    cast(game, toHand(game, "Obscuring Haze"));
    pass(game);
    activate(game, sniper, 0, { player: B, targets: [ref(A)] });
    expect(zone(game, sniper)).toBe("graveyard");
    expect(life(game, A)).toBe(18);
  });

  it("Obscuring Haze: \"by creatures your opponents control\" — a cycled Gempalm Incinerator deals its damage", () => {
    const { game, b } = table();
    lands(game, "Forest", 3);
    lands(game, "Mountain", 2, B);
    for (let i = 0; i < 3; i += 1) spawn(game, "Goblin Piker", B);
    const giant = spawn(game, "Hill Giant");
    const incinerator = toHand(game, "Gempalm Incinerator", B);
    cast(game, toHand(game, "Obscuring Haze"));
    pass(game);
    pickTargets(b, giant);
    pickModes(b, 0);
    game.dispatch({ type: "cycle", player: B, card: incinerator } as any);
    settle(game);
    expect(zone(game, incinerator)).toBe("graveyard");
    expect(zone(game, giant)).toBe("graveyard");
  });

  // Not of this batch: the same question asked of a static's `source`.
  it("Gratuitous Violence: \"a creature you control\" — a channelled Twinshot Sniper's 2 damage isn't doubled", () => {
    const { game } = table();
    lands(game, "Mountain", 2);
    spawn(game, "Gratuitous Violence");
    activate(game, toHand(game, "Twinshot Sniper"), 0, { targets: [ref(B)] });
    expect(life(game, B)).toBe(18);
  });

  it("one sacrificed for its own ability deals it as it last was, and \"creature sources\" takes in a card", () => {
    const dealt = (double: string, dealer: (game: Game) => void): number => {
      const { game } = table();
      lands(game, "Mountain", 2);
      spawn(game, double);
      dealer(game);
      return 20 - life(game, B);
    };
    const fanatic = (game: Game): void => activate(game, spawn(game, "Mogg Fanatic"), 0, { targets: [ref(B)] });
    const sniper = (game: Game): void => activate(game, toHand(game, "Twinshot Sniper"), 0, { targets: [ref(B)] });
    expect(dealt("Gratuitous Violence", fanatic)).toBe(2);
    expect(dealt("Absorbing Man and Titania", sniper)).toBe(4);
  });

  it("a card whose text says \"source\" of a type says so in its filter, and no other does", () => {
    const wrong: string[] = [];
    const look = (name: string, node: any, text: string): void => {
      if (node === null || typeof node !== "object") return;
      const own = typeof node.text === "string" ? node.text : text;
      const filter = node.event === "would-deal-damage" ? node.source : node.kind === "damage-rule" ? node.by?.filter : undefined;
      if (filter !== undefined && (filter.type ?? filter.types ?? filter.subtype ?? filter.subtypes) !== undefined) {
        if (/ sources? /i.test(own.replace(/\.$/, " ")) !== (filter.asSource === true)) wrong.push(name);
      }
      for (const key of Object.keys(node)) look(name, node[key], own);
    };
    for (const def of POOL_CARDS) look(def.name, def, "");
    expect(wrong).toEqual([]);
  });
});

// How often a cost paid any number of times is offered is the mana its player can make over that cost (`kickedVariants` in

/** The types of `player`'s floating mana, sorted. */
const pool = (game: Game, player = A): string[] => game.state.players[player].manaPool.map((unit) => unit.type).sort();

/** What a Forest of alice's makes, tapped by hand, beside `board` (a Damping
 * Sphere is bob's). */
function forestMakes(...board: readonly string[]): string[] {
  const { game } = table();
  for (const name of board) spawn(game, name, name === "Damping Sphere" ? B : A);
  activate(game, spawn(game, "Forest"), 0, { settle: false });
  return pool(game);
}

/** Alice draws one card, answering each question with the option that names
 * the first of `wanted` it offers; how many cards her hand gained. */
function drawsOne(game: Game, a: Seat, wanted: readonly string[]): number {
  a.chooseModesFn = () => {
    const awaiting = game.state.awaiting as { modes?: readonly { text: string }[] } | null;
    const texts = awaiting?.modes?.map((mode) => mode.text) ?? [];
    for (const word of wanted) {
      const at = texts.findIndex((text) => text.includes(word));
      if (at >= 0) return [at];
    }
    return [0];
  };
  a.chooseFromZoneFn = (_view, eligible, _min, max) => eligible.slice(0, max);
  const before = hand(game).length;
  game.debugApplyEffect(A, { kind: "draw", amount: 1 }, []);
  settle(game);
  return hand(game).length - before;
}

