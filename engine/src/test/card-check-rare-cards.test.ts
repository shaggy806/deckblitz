import { describe, expect, it } from "vitest";

import type { TriggeredAbility } from "../abilities.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  B,
  activate,
  cast,
  controller,
  counters,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  pickModes,
  pickTargets,
  pt,
  quiet,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  types,
  zone,
} from "./harness.js";

/**
 * Rare slips in cards' own definitions and in small shared words, found when
 * the most played cards were read against their official text and rulings
 * (2026-12-24).
 */

/** Whether anything in `node` is an object `test` says yes to. */
function some(node: unknown, test: (part: Readonly<Record<string, unknown>>) => boolean): boolean {
  if (node === null || typeof node !== "object") return false;
  if (!Array.isArray(node) && test(node as Readonly<Record<string, unknown>>)) return true;
  return Object.values(node).some((child) => some(child, test));
}

describe("Arcane Denial: its controller may draw up to two cards", () => {
  /** What alice, whose Lightning Bolt was countered, draws at the next upkeep, answering with the mode that says `answer`. */
  const draws = (answer: RegExp | null): number => {
    const { game, a } = table();
    lands(game, "Mountain", 1, A);
    lands(game, "Island", 2, B);
    const bolt = toHand(game, "Lightning Bolt");
    cast(game, bolt, { targets: [ref(B)], settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.priority.holder === B);
    a.chooseModesFn = (_view, _min, _max, modes) => (answer === null ? [] : [modes.findIndex((text) => answer.test(text))]);
    cast(game, toHand(game, "Arcane Denial", B), { player: B, targets: [ref(bolt)] });
    const before = hand(game, A).length;
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "upkeep" && quiet(s) && s.priority.holder !== null);
    return hand(game, A).length - before;
  };

  it("is two, one or none, as the player chooses (its ruling)", () => {
    expect([draws(/\btwo\b/i), draws(/\bone\b/i), draws(null)]).toEqual([2, 1, 0]);
  });
});

describe("combat damage to an opponent isn't damage to the creature's own controller (rules 614.9, 102.2)", () => {
  /** Alice's `attacker` attacks bob, unblocked; `mirrored`, his Mirror Strike has it deal its damage to her instead. */
  const strike = (mirrored: boolean, attacker: string, other?: string): { lost: number[]; drew: number; milled: number } => {
    const { game, a } = table();
    if (other !== undefined) spawn(game, other);
    const creature = spawn(game, attacker);
    lands(game, "Plains", 4, B);
    const mirror = toHand(game, "Mirror Strike", B);
    pickModes(a, 0);
    pickTargets(a, B);
    const before = { hand: hand(game, A).length, milled: graveyard(game, B).length + (mirrored ? 1 : 0) };
    a.declareAttackersFn = () => [{ attacker: creature, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === B);
    if (mirrored) cast(game, mirror, { player: B, targets: [ref(creature)], settle: false });
    game.advanceUntil((s) => s.turn.step === "postcombat-main");
    return {
      lost: [20 - life(game, A), 20 - life(game, B)],
      drew: hand(game, A).length - before.hand,
      milled: graveyard(game, B).length - before.milled,
    };
  };

  it("Coastal Piracy draws for the first alone", () => {
    expect(strike(false, "Grizzly Bears", "Coastal Piracy")).toEqual({ lost: [0, 2], drew: 1, milled: 0 });
    expect(strike(true, "Grizzly Bears", "Coastal Piracy")).toEqual({ lost: [2, 0], drew: 0, milled: 0 });
  });

  it("nor does Mindscour Dragon mill or Black Widow, Intel Expert draw for it", () => {
    expect(strike(false, "Mindscour Dragon")).toEqual({ lost: [0, 4], drew: 0, milled: 4 });
    expect(strike(true, "Mindscour Dragon")).toEqual({ lost: [4, 0], drew: 0, milled: 0 });
    expect(strike(false, "Black Widow, Intel Expert")).toEqual({ lost: [0, 3], drew: 2, milled: 0 });
    expect(strike(true, "Black Widow, Intel Expert")).toEqual({ lost: [3, 0], drew: 0, milled: 0 });
  });

  it("no card of the pool that says an opponent is set off by its own controller", () => {
    const says = /deals? combat damage to (an opponent|one of your opponents)\b/i;
    const wrong = BUILTIN_CARDS.filter((def) =>
      some(def, (part) => {
        if (!("trigger" in part && "effect" in part)) return false;
        const { trigger, text } = part as unknown as TriggeredAbility;
        return trigger.on === "deals-combat-damage-to-player" && trigger.toOpponent !== true && says.test(text ?? "");
      }),
    );
    expect(wrong.map((def) => def.name)).toEqual([]);
  });
});

describe("discard a card at random, then shuffle: a card discarded to the library is shuffled away", () => {
  const SEEDS = [1, 2, 3, 4, 5, 6];
  const library = (game: Game): readonly ObjectId[] => game.state.zones.perPlayer[A].library;

  /** Alice takes the first card of every choice: the card found, then the one Library of Leng puts on top. */
  const onTop = (play: (game: Game, a: ReturnType<typeof table>["a"]) => void): boolean[] =>
    SEEDS.map((seed) => {
      const { game, a } = table({ seed });
      spawn(game, "Library of Leng");
      const chosen: ObjectId[] = [];
      a.chooseFromZoneFn = (_view, eligible) => {
        chosen.push(eligible[0]);
        return [eligible[0]];
      };
      play(game, a);
      game.advanceUntil((s) => chosen.length === 2 && quiet(s));
      expect(zone(game, chosen[1])).toBe("library");
      return library(game)[0] === chosen[1];
    });

  // On top still one time in thirty or so, by the shuffle's own luck.
  it("Gamble, with Library of Leng", () => {
    expect(
      onTop((game) => {
        spawn(game, "Mountain");
        cast(game, toHand(game, "Gamble"));
      }),
    ).toContain(false);
  });

  it("Wild Research", () => {
    expect(
      onTop((game) => {
        lands(game, "Plains", 2);
        toLibrary(game, "Pacifism");
        activate(game, spawn(game, "Wild Research"));
      }),
    ).toContain(false);
  });

  it("Night Out in Vegas", () => {
    expect(
      onTop((game, a) => {
        pickModes(a, 2);
        spawn(game, "Night Out in Vegas");
      }),
    ).toContain(false);
  });

  it("Gamble shuffles once, after the discard", () => {
    const { game } = table();
    spawn(game, "Mountain");
    cast(game, toHand(game, "Gamble"));
    const told = game.state.eventLog.map((e) => e.type).filter((type) => type === "cards-discarded" || type === "library-shuffled");
    expect(told).toEqual(["cards-discarded", "library-shuffled"]);
  });
});

describe("Chaos Warp: if it's a permanent card, they put it onto the battlefield", () => {
  it("a battle is one (rule 110.4a)", () => {
    const { game } = table();
    lands(game, "Mountain", 3);
    // A token of bob's ceases to exist, so the battle is the one card in the library he shuffles.
    game.debugApplyEffect(B, { kind: "create-token", token: "Goblin Token", count: 1 }, []);
    const [goblin] = named(game, "Goblin Token", B);
    (game.state.zones.perPlayer[B].library as ObjectId[]).length = 0;
    const siege = toLibrary(game, "Invasion of Zendikar", B);
    cast(game, toHand(game, "Chaos Warp"), { targets: [ref(goblin)] });
    expect([zone(game, siege), controller(game, siege)]).toEqual(["battlefield", B]);
  });
});

describe("Swan Song: its controller creates a Bird", () => {
  it("the player whose spell it was, not the card's owner", () => {
    const { game, a } = table();
    lands(game, "Island", 4, A);
    lands(game, "Island", 1, B);
    // Alice casts bob's Lightning Bolt from his graveyard with Memory Plunder.
    const bolt = toGraveyard(game, "Lightning Bolt", B);
    a.chooseCastNowFn = () => ({ type: "cast-spell", player: A, card: bolt, targets: [ref(B)], via: "effect", free: true });
    cast(game, toHand(game, "Memory Plunder"), { targets: [ref(bolt)], settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.includes(bolt) && s.priority.holder === B);
    cast(game, toHand(game, "Swan Song", B), { player: B, targets: [ref(bolt)] });
    expect(zone(game, bolt)).toBe("graveyard");
    expect(named(game, "2/2 Blue Bird Token").map((id) => controller(game, id))).toEqual([A]);
  });
});

describe("if you cast this spell during your main phase", () => {
  /** Bob casts `name` in alice's main phase, in answer to her Opt, and she takes it with Commandeer. */
  const commandeered = (name: string, land: string, aimed: boolean): { game: Game; bears: ObjectId } => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Island", 8);
    lands(game, land, 3, B);
    cast(game, toHand(game, "Opt"), { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    const spell = toHand(game, name, B);
    cast(game, spell, { player: B, targets: aimed ? [ref(bears)] : [], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, toHand(game, "Commandeer"), { targets: [ref(spell)] });
    return { game, bears };
  };

  it("isn't so for whoever took the spell: Unbreakable Formation, Might of Old Krosa", () => {
    const formation = commandeered("Unbreakable Formation", "Plains", false);
    expect(keywords(formation.game, formation.bears).has("indestructible")).toBe(true);
    expect([counters(formation.game, formation.bears), keywords(formation.game, formation.bears).has("vigilance")]).toEqual([0, false]);
    const might = commandeered("Might of Old Krosa", "Forest", true);
    expect(pt(might.game, might.bears)).toEqual({ power: 4, toughness: 4 });
  });

  it("is so for whoever cast it then", () => {
    const { game } = table();
    lands(game, "Plains", 3);
    const bears = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Unbreakable Formation"));
    expect([counters(game, bears), keywords(game, bears).has("vigilance")]).toEqual([1, true]);
  });

  it("no card of the pool asks it without asking who cast it", () => {
    const wrong = BUILTIN_CARDS.filter(
      (def) =>
        /if you cast (this spell|it) during your main phase/i.test(def.text ?? "") &&
        !some(def, (part) => part.cast === true && part.castBy === "you"),
    );
    expect(wrong.map((def) => def.name)).toEqual([]);
  });
});

describe("Tribute to the World Tree: a card if its power is 3 or greater, otherwise two +1/+1 counters", () => {
  /** Heliod, God of the Sun (5/6, a creature by devotion) enters beside two White Knights; `exiled`, one of them goes in response. */
  const heliod = (exiled: boolean, beside = "Tribute to the World Tree"): { types: readonly string[]; drew: number; counters: number } => {
    const { game } = table();
    spawn(game, beside);
    lands(game, "Plains", 5);
    const knight = spawn(game, "White Knight");
    spawn(game, "White Knight");
    const god = toHand(game, "Heliod, God of the Sun");
    cast(game, god, { settle: false });
    game.advanceUntil((s) => s.objects[god].zone === "battlefield" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    const before = hand(game).length;
    if (exiled) cast(game, toHand(game, "Swords to Plowshares"), { targets: [ref(knight)] });
    else settle(game);
    return { types: types(game, god), drew: hand(game).length - before, counters: counters(game, god) };
  };

  it("one that is no creature any more has no power (rule 208.3)", () => {
    expect(heliod(false)).toEqual({ types: ["enchantment", "creature"], drew: 1, counters: 0 });
    expect(heliod(true)).toEqual({ types: ["enchantment"], drew: 0, counters: 2 });
  });

  it("nor is that power greater than Shelinda, Yevon Acolyte's: the counter goes on it", () => {
    expect(heliod(false, "Shelinda, Yevon Acolyte").counters).toBe(0);
    expect(heliod(true, "Shelinda, Yevon Acolyte").counters).toBe(1);
  });
});

describe("Yorvo, Lord of Garenbrig: a second counter if its power is greater than Yorvo's", () => {
  /** Nylea, God of the Hunt (6/6, a creature by devotion) enters beside Yorvo and Llanowar Elves; `exiled`, the Elves go in response. */
  const nylea = (exiled: boolean): { creature: boolean; counters: number } => {
    const { game } = table();
    const yorvo = enter(game, "Yorvo, Lord of Garenbrig");
    const elves = spawn(game, "Llanowar Elves");
    lands(game, "Forest", 4);
    lands(game, "Plains", 1);
    const god = toHand(game, "Nylea, God of the Hunt");
    cast(game, god, { settle: false });
    game.advanceUntil((s) => s.objects[god].zone === "battlefield" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    if (exiled) cast(game, toHand(game, "Swords to Plowshares"), { targets: [ref(elves)] });
    else settle(game);
    return { creature: types(game, god).includes("creature"), counters: counters(game, yorvo) };
  };

  it("one that is no creature any more has none (rule 208.3)", () => {
    expect(nylea(false)).toEqual({ creature: true, counters: 6 });
    expect(nylea(true)).toEqual({ creature: false, counters: 5 });
  });
});

describe("a Class becomes a level once (rule 603.2e)", () => {
  it("Wizard Class, its level ability copied by Rings of Brighthearth, draws two cards", () => {
    const { game, a } = table();
    const wizard = spawn(game, "Wizard Class");
    spawn(game, "Rings of Brighthearth");
    lands(game, "Island", 5);
    pickModes(a, 0); // {2}: the copy
    const before = hand(game).length;
    activate(game, wizard);
    expect([game.state.objects[wizard].classLevel, hand(game).length - before]).toEqual([2, 2]);
  });
});

describe("the monarch's ability: at the beginning of the monarch's end step, that player draws a card (rule 725.2)", () => {
  it("copied by another with Return the Favor, has the monarch draw again, not whoever copied it", () => {
    const { game } = table();
    lands(game, "Mountain", 3, B);
    game.debugApplyEffect(A, { kind: "become-monarch" }, []);
    game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    const ability = game.state.zones.shared.stack[0];
    const before = [hand(game, A).length, hand(game, B).length];
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Return the Favor", B), { player: B, modes: [0], targets: [ref(ability)] });
    expect([hand(game, A).length - before[0], hand(game, B).length - before[1]]).toEqual([2, 0]);
  });
});
