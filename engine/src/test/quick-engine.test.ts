/**
 * The engine's own shortcuts (2026-12-15): state-based actions not checked
 * again while nothing has changed, the statics found once a mutation, computed
 * values kept while a bot looks ahead. Each is checked against the long way
 * round by `setComputedCacheCheck`, which throws where they part; the fuzzer
 * does it at length (`MTG_CACHE_CHECK=1 MTG_KEEP_VALUES=1`), this on every run.
 */

import { describe, expect, it } from "vitest";

import type { StaticAbility } from "../cards/define.js";
import { keepComputedValues, setComputedCacheCheck, staticsBearing } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { SAMPLE_DECKS } from "../sample-decks.js";
import { rulesTextName } from "../state.js";
import { A, B, C, D, keywords, pt, registryOf, spawn, table, toHand, types } from "./harness.js";

describe("the engine's shortcuts, checked the long way round", () => {
  it("hold through a four-player game", () => {
    const registry = registryOf(table().game);
    const seats = [A, B, C, D];
    const game = Game.create({
      seed: 3,
      registry,
      controllers: Object.fromEntries(seats.map((p) => [p, new HeuristicBotController(p, registry)])),
      decks: seats.map((player, i) => ({ player, cards: SAMPLE_DECKS[i + 4]?.cards ?? [] })),
    });
    const was = keepComputedValues(true);
    setComputedCacheCheck(true);
    try {
      expect(() => game.advanceUntil((s) => s.result.over || s.turn.number > 14)).not.toThrow();
    } finally {
      setComputedCacheCheck(false);
      keepComputedValues(was);
    }
    expect(game.state.turn.number).toBeGreaterThan(14);
  });
});

describe("a value kept from before an attack", () => {
  // Orcish Oriflamme: "Attacking creatures you control get +1/+0." Whether an
  // attacker taps is asked of it once it attacks, so the attack has to have
  // been announced by then (found by the fuzzer, 2026-12-15).
  it("is dropped before an attacker is next read", () => {
    const { game } = table();
    spawn(game, "Orcish Oriflamme");
    const bears = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    const was = keepComputedValues(true);
    setComputedCacheCheck(true);
    try {
      expect(bears.map((id) => pt(game, id).power)).toEqual([2, 2]);
      game.dispatch({ type: "declare-attackers", player: A, attackers: bears.map((attacker) => ({ attacker, defender: B })) });
      expect(bears.map((id) => pt(game, id).power)).toEqual([3, 3]);
    } finally {
      setComputedCacheCheck(false);
      keepComputedValues(was);
    }
  });
});

describe("a value kept from before", () => {
  const kept = (run: () => void): void => {
    const was = keepComputedValues(true);
    setComputedCacheCheck(true);
    try {
      run();
    } finally {
      setComputedCacheCheck(false);
      keepComputedValues(was);
    }
  };

  // Midnight Mangler: "During turns other than yours, this Vehicle is an
  // artifact creature." The journal takes stock of the table as a turn begins.
  it("a turn began is dropped before the table is read for it", () => {
    const { game } = table();
    const vehicle = spawn(game, "Midnight Mangler");
    kept(() => {
      expect(types(game, vehicle)).not.toContain("creature");
      game.advanceUntil((s) => s.turn.number === 2);
      expect(types(game, vehicle)).toContain("creature");
    });
  });

  // Scrapdiver Serpent: "can't be blocked as long as defending player controls
  // an artifact": there is no defending player once combat is over.
  it("combat ended is dropped as it ends", () => {
    const { game } = table();
    const serpent = spawn(game, "Scrapdiver Serpent");
    spawn(game, "Bonesplitter", B);
    kept(() => {
      game.advanceUntil((s) => s.awaiting?.kind === "attackers");
      game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: serpent, defender: B }] });
      expect(keywords(game, serpent)).toContain("unblockable");
      game.advanceUntil((s) => s.turn.step === "postcombat-main");
      expect(keywords(game, serpent)).not.toContain("unblockable");
    });
  });
});

describe("the statics with a field, found for every field at once", () => {
  it("are the permanents whose text has one", () => {
    const { game } = table();
    for (const name of ["Glorious Anthem", "Grizzly Bears", "Goblin Electromancer", "Glorious Anthem", "Propaganda"]) spawn(game, name);
    const registry = registryOf(game);
    for (const field of ["affects", "power", "costReduction", "attackTax"] as const) {
      const key = field as keyof StaticAbility;
      const walked = game.state.zones.shared.battlefield.filter((id) =>
        registry.get(rulesTextName(game.state.objects[id])).static.some((ability) => ability[key] !== undefined),
      );
      expect(staticsBearing(game.state, registry, key)).toEqual(walked);
    }
  });

  it("or one that replaces an event: a land that enters tapped is not among those that change a draw", () => {
    const { game } = table();
    spawn(game, "Temple of Mystery");
    const engine = spawn(game, "Thought Reflection");
    const registry = registryOf(game);
    expect(staticsBearing(game.state, registry, "replacement").length).toBe(2);
    expect(staticsBearing(game.state, registry, "replacement:would-draw")).toEqual([engine]);
  });
});

describe("the activations with a target, by themselves", () => {
  it("are those `legalActions` offers", () => {
    const { game } = table();
    for (const name of ["Prodigal Pyromancer", "Llanowar Elves", "Sakura-Tribe Elder", "Bonesplitter", "Grizzly Bears", "Mother of Runes"]) spawn(game, name);
    for (let i = 0; i < 4; i += 1) spawn(game, "Mountain");
    toHand(game, "Giant Growth");
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    const all = game.legalActions(A).filter((a) => a.kind === "activate-ability" && a.manaAbility !== true && a.targetOptions.length > 0);
    expect(all.length).toBeGreaterThanOrEqual(3);
    expect(game.targetedActivations(A)).toEqual(all);
  });
});
