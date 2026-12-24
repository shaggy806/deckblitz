// The last faults of the check of the 2,000 most played cards against their text and rulings (2026-12-24): each rare, or left before
// because it had grown. Every test here failed before its fix.
import { describe, expect, it } from "vitest";
import { BUILTIN_CARDS } from "../cards/generated.js";
import {
  A, B, activate, attack, cast, checkStateBased, controller, counters, enter, hand, keywords, lands, named, nextTurn, pickFromZone,
  pickTargets, pt, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, toStep, zone,
} from "./harness.js";

type Game = ReturnType<typeof table>["game"];
type ObjectId = ReturnType<typeof spawn>;

/** Priority passed until `player` has it, with the stack as it is. */
const give = (game: Game, player: typeof A): void => {
  for (let i = 0; i < 8 && game.state.priority.holder !== player; i++) game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
};
const effect = (game: Game, player: typeof A, spec: any, targets: any[] = []): void => {
  game.debugApplyEffect(player, spec, targets);
  checkStateBased(game);
  settle(game);
};

describe("Inspiring Call: \"those creatures\" are the ones a card was drawn for", () => {
  it("not a Bear that came with counters in place of the draw (Words of Wilding beside Master Biomancer)", () => {
    const { game } = table();
    const words = spawn(game, "Words of Wilding");
    spawn(game, "Master Biomancer");
    const wall = spawn(game, "Grizzly Bears");
    effect(game, A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 }, [ref(wall)]);
    lands(game, "Forest", 4);
    activate(game, words, 0);
    cast(game, toHand(game, "Inspiring Call"));
    const [bear] = named(game, "Bear Token", A);
    expect(counters(game, bear)).toBe(2);
    expect(keywords(game, wall).has("indestructible")).toBe(true);
    expect(keywords(game, bear).has("indestructible")).toBe(false);
  });
});

describe("Necromancy", () => {
  /** Bob's upkeep, alice with priority; a Grizzly Bears waits in his graveyard. */
  function bobsUpkeep(game: Game): ObjectId {
    const bears = toGraveyard(game, "Grizzly Bears", B);
    lands(game, "Swamp", 3);
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "upkeep" && s.priority.holder === A);
    return bears;
  }

  // Its ruling (2022-12-08): "The sacrifice occurs only if you cast it using its own ability. If you cast it using some other effect (for
  // example, if another effect allowed you to cast it as though it had flash), then it won't be sacrificed." Leyline of Anticipation is right.
  it("ruling: not sacrificed when another effect let it be cast as though it had flash (Elsha of the Infinite, off the library)", () => {
    const { game } = table();
    spawn(game, "Elsha of the Infinite"); // "… from the top of your library. If you cast a spell this way, you may cast it as though it had flash."
    const necromancy = toLibrary(game, "Necromancy");
    const bears = bobsUpkeep(game);
    cast(game, necromancy, { via: "library-top" });
    expect(controller(game, bears)).toBe(A);
    nextTurn(game);
    expect([zone(game, necromancy), zone(game, bears)]).toEqual(["battlefield", "battlefield"]); // both in graveyards today
  });

  it("the CONTROLLER OF THE PERMANENT IT BECOMES sacrifices it at the next cleanup step, whoever that is by then", () => {
    const { game } = table();
    const necromancy = toHand(game, "Necromancy");
    const bears = bobsUpkeep(game);
    cast(game, necromancy); // by its own flash
    expect(controller(game, bears)).toBe(A);
    // Bob takes it in his main phase; the cleanup step of this turn is the next one.
    toStep(game, "precombat-main", B);
    lands(game, "Island", 2, B);
    cast(game, toHand(game, "Steal Enchantment", B), { player: B, targets: [ref(necromancy)] });
    expect([zone(game, necromancy), controller(game, necromancy)]).toEqual(["battlefield", B]);
    nextTurn(game);
    // Sacrificed by bob, and the Bears by alice as it leaves: with nobody having taken it, it goes (aura-enchants-graveyard-card.test.ts).
    expect([zone(game, necromancy), zone(game, bears)]).toEqual(["graveyard", "graveyard"]);
  });
});

describe("Whip of Erebos: exile it at the beginning of the next end step", () => {
  // "It" is the creature the ability returned, expected on the battlefield; one that isn't there as the delayed
  // ability resolves isn't affected (rule 603.7c). Grafdigger's Cage kept this one in the graveyard.
  it("a card that never entered the battlefield stays in the graveyard (Grafdigger's Cage)", () => {
    const { game } = table();
    const whip = spawn(game, "Whip of Erebos");
    spawn(game, "Grafdigger's Cage", B);
    lands(game, "Swamp", 4);
    const giant = toGraveyard(game, "Hill Giant");
    activate(game, whip, 0, { targets: [ref(giant)] });
    expect(zone(game, giant)).toBe("graveyard");
    nextTurn(game);
    expect(zone(game, giant)).toBe("graveyard");
  });

  it("an unearthed card that never entered stays too, and one that did is exiled", () => {
    const after = (cage: boolean): string => {
      const { game } = table();
      if (cage) spawn(game, "Grafdigger's Cage", B);
      lands(game, "Swamp", 1);
      const zombie = toGraveyard(game, "Dregscape Zombie");
      activate(game, zombie, 0);
      expect(zone(game, zombie)).toBe(cage ? "graveyard" : "battlefield");
      nextTurn(game);
      return zone(game, zombie);
    };
    expect(after(false)).toBe("exile");
    expect(after(true)).toBe("graveyard");
  });

  it("a card exiled instead of entering isn't returned to its owner's hand (Ilharg, the Raze-Boar beside Containment Priest)", () => {
    const after = (priest: boolean): string => {
      const { game, a } = table();
      const boar = spawn(game, "Ilharg, the Raze-Boar");
      if (priest) spawn(game, "Containment Priest", B);
      const giant = toHand(game, "Hill Giant");
      pickFromZone(a, giant);
      attack(game, a, [boar]);
      expect(zone(game, giant)).toBe(priest ? "exile" : "battlefield");
      nextTurn(game);
      return zone(game, giant);
    };
    expect(after(false)).toBe("hand");
    expect(after(true)).toBe("exile");
  });

  // "It" is what this resolution put there: every such ability says so (`about`), so that one which put nothing there isn't set up.
  it("every ability that puts a card onto the battlefield and later exiles, returns or sacrifices it means the one it put there", () => {
    const wrong: string[] = [];
    for (const def of BUILTIN_CARDS) {
      const walk = (node: unknown): void => {
        if (node === null || typeof node !== "object") return;
        const spec = node as { kind?: string; effects?: { kind?: string; target?: unknown; about?: unknown; effect?: { target?: unknown } }[] };
        if (spec.kind === "sequence" && Array.isArray(spec.effects)) {
          const put = spec.effects.findIndex((e) => e.kind === "put-onto-battlefield");
          if (put >= 0) {
            for (const e of spec.effects.slice(put + 1)) {
              if (e.kind === "delayed-trigger" && e.about === undefined && e.effect?.target === spec.effects[put].target) wrong.push(def.name);
            }
          }
        }
        for (const value of Object.values(node)) walk(value);
      };
      walk([def.effect, def.triggered, def.activated, def.modal]);
    }
    expect(wrong).toEqual([]);
  });
});

/** Alice's ability of `id` has resolved and what it triggered is alone on the stack, waiting. */
const triggerWaiting = (game: Game): void =>
  game.advanceUntil(
    (s) => s.zones.shared.stack.length === 1 && s.objects[s.zones.shared.stack[0]].abilityKind === "triggered" && s.priority.holder === A,
  );
/** Alice blinks `id` with Flicker of Fate, over what is on the stack, and everything resolves. */
const flicker = (game: Game, id: ObjectId): void => {
  lands(game, "Plains", 2);
  cast(game, toHand(game, "Flicker of Fate"), { targets: [ref(id)] });
};

describe("a Class blinked with a trigger of its level waiting", () => {
  // Rule 113.7a: the ability no longer needs its source; the text has no "if" (603.4).
  it("Wizard Class: 'When this Class becomes level 2, draw two cards'", () => {
    const { game } = table();
    const wizard = spawn(game, "Wizard Class");
    lands(game, "Island", 3);
    activate(game, wizard, 0, { settle: false });
    triggerWaiting(game);
    const before = hand(game).length;
    flicker(game, wizard);
    expect(zone(game, wizard)).toBe("battlefield");
    expect(hand(game).length - before).toBe(2);
  });

  it("Cleric Class: 'Whenever you gain life, put a +1/+1 counter on target creature you control'", () => {
    const { game, a } = table();
    const cleric = spawn(game, "Cleric Class");
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 4);
    activate(game, cleric);
    pickTargets(a, bears);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Healing Salve"), { modes: [0], targets: [ref(A)], settle: false });
    triggerWaiting(game);
    flicker(game, cleric);
    expect(counters(game, bears)).toBe(1);
  });
});

describe("Fell the Mighty", () => {
  it("Fell the Mighty: \"power greater than target creature's power\" takes a power below 0 as it is (rule 107.1b)", () => {
    const { game } = table();
    lands(game, "Plains", 5, A);
    const ids = ["Char-Rumbler", "Wall of Omens", "Grizzly Bears"].map((name) => spawn(game, name, B));
    expect(ids.map((id) => pt(game, id).power)).toEqual([-1, 0, 2]);
    cast(game, toHand(game, "Fell the Mighty", A), { targets: [ref(ids[0])] });
    expect(ids.map((id) => zone(game, id))).toEqual(["battlefield", "graveyard", "graveyard"]);
  });

  it("Pelt Collector, the same comparison: with its power below 0 a creature with power 0 entering triggers it (its ruling)", () => {
    const { game } = table();
    const collector = spawn(game, "Pelt Collector", A);
    game.debugApplyEffect(A, { kind: "modify-pt", target: 0, power: -2, toughness: 0, duration: "end-of-turn" }, [ref(collector)]);
    expect(pt(game, collector).power).toBe(-1);
    enter(game, "Wall of Omens", A);
    expect(counters(game, collector)).toBe(1);
  });
});
