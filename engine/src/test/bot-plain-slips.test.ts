/**
 * Plain slips found by reading bot games (the hunt of 2026-12-24,
 * `docs/bot-misplays.md`), each on a board like the one it came from.
 */
import { describe, expect, it } from "vitest";
import { EvalBotController } from "../bot/eval-bot.js";
import { losesByNextUpkeep } from "../bot/next-upkeep.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, activate, checkStateBased, lands, settle, spawn, table, toHand, toLibrary, cast } from "./harness.js";

type Bot = typeof HeuristicBotController | typeof EvalBotController;
const BOTS: readonly (readonly [string, Bot])[] = [
  ["v1", HeuristicBotController],
  ["v2", EvalBotController],
];

/** Alice's questions as something resolves are answered by `bot`. */
const seat = (game: Game, a: ReturnType<typeof table>["a"], bot: Bot): void => {
  const player = new bot(A, game.registry);
  a.chooseModesFn = (view, min, max, texts) => player.chooseModes(view, min, max, texts);
  a.chooseTargetsFn = (view, name, specs, options) => player.chooseTargets(view, name, specs, options);
  a.chooseFromZoneFn = (view, eligible, min, max) => player.chooseFromZone(view, eligible, min, max);
};

describe.each(BOTS)("%s", (_name, bot) => {
  it("doesn't pay its last life to Erebos, Bleak-Hearted, one trigger after another", () => {
    const { game, a } = table({ life: 12 });
    game.state.zones.perPlayer[A].hand.length = 0;
    spawn(game, "Erebos, Bleak-Hearted");
    for (let i = 0; i < 8; i += 1) spawn(game, "Grizzly Bears");
    for (let i = 0; i < 12; i += 1) toLibrary(game, "Forest");
    seat(game, a, bot);
    // All at once, so that eight payments are asked for one after another.
    game.debugApplyEffect(B, { kind: "destroy-all", filter: { subtype: "Bear" } }, []);
    checkStateBased(game);
    settle(game);
    expect(game.state.players[A].life).toBeGreaterThanOrEqual(5);
  });

  it("puts Heliod, Sun-Crowned's counter where one does something", () => {
    const { game, a } = table();
    const heliod = spawn(game, "Heliod, Sun-Crowned");
    // Dearer than he is, which is how the targets are ranked.
    const prison = spawn(game, "Smothering Tithe");
    lands(game, "Plains", 1);
    seat(game, a, bot);
    cast(game, toHand(game, "Healing Salve"), { targets: [{ kind: "player", player: A }], modes: [0] });
    settle(game);
    expect(game.state.objects[prison].counters["+1/+1"] ?? 0).toBe(0);
    expect(game.state.objects[heliod].counters["+1/+1"]).toBe(1);
  });

  it("takes Sword of Hearth and Home's blink of its own creature", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    const sword = spawn(game, "Sword of Hearth and Home");
    lands(game, "Plains", 2);
    toLibrary(game, "Forest");
    activate(game, sword, 0, { targets: [{ kind: "object", object: bears }] });
    const stint = game.state.objects[bears].zoneChangeCount ?? 0;
    seat(game, a, bot);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    game.advanceUntil((s) => s.turn.step === "postcombat-main");
    expect(game.state.objects[bears].zoneChangeCount ?? 0).toBeGreaterThan(stint);
    expect(game.state.objects[bears].tapped).toBe(false);
  });

  it("leaves itself a library to draw from when Atraxa, Grand Unifier offers the rest of it", () => {
    const { game, a } = table();
    game.state.zones.perPlayer[A].library.length = 0;
    for (const name of ["Forest", "Sol Ring", "Grizzly Bears", "Shock", "Divination", "Ghostly Prison"]) toLibrary(game, name);
    for (const land of ["Forest", "Plains", "Island", "Swamp"]) lands(game, land, 2);
    const atraxa = toHand(game, "Atraxa, Grand Unifier");
    seat(game, a, bot);
    cast(game, atraxa);
    settle(game);
    expect(game.state.zones.perPlayer[A].library.length).toBeGreaterThanOrEqual(4);
  });
});

it("a creature that wipes the board as it enters waits for our own attack", () => {
  class Asked extends HeuristicBotController {
    waits(view: ReturnType<Game["controllerView"]>, card: string): boolean {
      return view.legalActions().some((o) => o.kind === "cast-spell" && o.cardName === card && this.holdsWipeForCombat(view.state, o));
    }
  }
  const { game } = table({ life: 40 });
  lands(game, "Plains", 8);
  spawn(game, "Craw Wurm", B);
  toHand(game, "Wakening Sun's Avatar");
  const waits = (): boolean => new Asked(A, game.registry).waits(game.controllerView(A), "Wakening Sun's Avatar");
  expect(waits()).toBe(false);
  spawn(game, "Serra Angel");
  expect(waits()).toBe(true);
});

it("Gray Merchant of Asphodel is cast behind the free Zombies that raise its drain", () => {
  const { game } = table({ players: 4, life: 40 });
  spawn(game, "Rooftop Storm");
  lands(game, "Swamp", 2);
  for (const name of ["Gray Merchant of Asphodel", "Lord of the Undead", "Death Baron", "Diregraf Captain"]) toHand(game, name);
  const bot = new EvalBotController(A, game.registry);
  const order: string[] = [];
  for (let i = 0; i < 40 && order.length < 4; i += 1) {
    const action = game.state.priority.holder === A && game.state.awaiting === null ? bot.act(game.controllerView(A)) : null;
    if (action?.type === "cast-spell") order.push(game.state.objects[action.card].cardName);
    if (action !== null && action.type === "pass-priority" && game.state.zones.shared.stack.length === 0) break;
    if (action === null) game.advanceUntil((s) => s.priority.holder === A && s.awaiting === null);
    else game.dispatch(action);
    game.advanceUntil((s) => s.awaiting === null && s.zones.shared.stack.length === 0 && s.priority.holder === A);
  }
  expect(order).toHaveLength(4);
  expect(order[3]).toBe("Gray Merchant of Asphodel");
});

it("Black Market Connections out on 1 life is a game lost at the next main phase", () => {
  const { game } = table({ life: 40 });
  spawn(game, "Black Market Connections");
  const lost = (life: number): boolean => {
    game.state.players[A].life = life;
    return losesByNextUpkeep(game.state, game.registry, A);
  };
  expect(lost(1)).toBe(true);
  expect(lost(20)).toBe(false);
});

it("Sakura-Tribe Elder isn't cashed in during a combat it has no part in", () => {
  class Asked extends HeuristicBotController {
    held(view: ReturnType<Game["controllerView"]>): boolean | undefined {
      const offer = view.legalActions().find((o) => o.kind === "activate-ability" && o.cardName === "Sakura-Tribe Elder");
      return offer === undefined ? undefined : this.holdsCreatureFetch(view.state, offer);
    }
  }
  const inCombat = (blocks: boolean): boolean | undefined => {
    const { game, b } = table({ life: 40 });
    const elder = spawn(game, "Sakura-Tribe Elder", B);
    const bears = spawn(game, "Grizzly Bears");
    b.declareBlockersFn = () => (blocks ? [{ blocker: elder, attacker: bears }] : []);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    game.dispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: bears, defender: B }] });
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === B && s.awaiting === null);
    return new Asked(B, game.registry).held(game.controllerView(B));
  };
  expect(inCombat(false)).toBe(true);
  expect(inCombat(true)).toBe(false);
});

it("with no time to search, a cast isn't paid for with the attackers of a kill", () => {
  class Asked extends EvalBotController {
    spends(view: ReturnType<Game["controllerView"]>): boolean {
      const offer = view.legalActions().find((o) => o.kind === "cast-spell" && o.cardName === "Grizzly Bears");
      if (offer?.kind !== "cast-spell") throw new Error("Grizzly Bears can't be cast");
      return this.paysWithTheKill(view.state, { type: "cast-spell", player: A, card: offer.card, targets: [] });
    }
  }
  const spends = (life: number, forests: number): boolean => {
    const { game } = table();
    for (let i = 0; i < 4; i += 1) spawn(game, "Llanowar Elves");
    lands(game, "Forest", forests);
    toHand(game, "Grizzly Bears");
    game.state.players[B].life = life;
    return new Asked(A, game.registry).spends(game.controllerView(A));
  };
  expect(spends(4, 0)).toBe(true);
  // Two Elves are enough, there is no kill to lose, or the lands pay.
  expect(spends(2, 0)).toBe(false);
  expect(spends(9, 0)).toBe(false);
  expect(spends(4, 2)).toBe(false);
});

// Laid first it took back an untapped Swamp, and Mayhem Devil was a mana short
// (the hunt of 2026-12-24's evening, b04 turn 12).
it("a land that takes one back is laid after the spell the others pay for, and takes back a tapped one", () => {
  const mainPhase = (spell: string): { spell: boolean; land: boolean; untapped: number } => {
    const { game } = table({ life: 40 });
    // The table has no land limit: one drop, or the Swamp taken back is laid again.
    Object.assign(game.state, { rules: { ...game.state.rules, maxLandsPerTurn: 1 } });
    game.state.zones.perPlayer[A].hand.length = 0;
    lands(game, "Swamp", 2);
    spawn(game, "Rakdos Signet");
    const card = toHand(game, spell);
    const carnarium = toHand(game, "Rakdos Carnarium");
    const bot = new EvalBotController(A, game.registry);
    for (let i = 0; i < 40 && game.state.turn.step === "precombat-main"; i += 1) {
      const state = game.state;
      if (state.awaiting === null && state.priority.holder === B) {
        game.dispatch({ type: "pass-priority", player: B });
        continue;
      }
      const action = bot.act(game.controllerView(A));
      if (action.type === "pass-priority" && state.zones.shared.stack.length === 0) break;
      game.dispatch(action);
    }
    const out = (id: string): boolean => game.state.objects[id as typeof card].zone === "battlefield";
    return {
      spell: out(card),
      land: out(carnarium),
      untapped: game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].cardName === "Swamp" && !game.state.objects[id].tapped).length,
    };
  };
  expect(mainPhase("Mayhem Devil")).toEqual({ spell: true, land: true, untapped: 0 });
  // Nothing to cast: it's laid all the same.
  expect(mainPhase("Craterhoof Behemoth")).toMatchObject({ spell: false, land: true });
});
