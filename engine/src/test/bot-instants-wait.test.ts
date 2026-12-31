import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { activePlayerOf } from "../state.js";
import type { GameState } from "../state.js";
import { workClock } from "../work-meter.js";

// The removal census (2026-12-19, `docs/plans/removal-policy-review.md`): 68%
// of the bots' instant removal was cast in the caster's own main phase with
// nothing on the stack, and one of 248 in another player's end step. With
// `instantsWait` (on by default), an instant's removal at a creature that
// isn't an engine is kept, with its mana, for the creature to attack us, for
// something done with the creature, or for the end of the turn before ours.

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

const waiting = (): EvalBotController => new EvalBotController(A, registry);
const asBefore = (): EvalBotController => new EvalBotController(A, registry, { instantsWait: false });

/** Alice's first main phase: `swamps` Swamps and `hand` in hand, `theirs`
 * on bob's side, both hands otherwise empty. */
function mainPhase(swamps: number, hand: readonly string[], theirs: readonly string[]): { game: Game; held: ObjectId[]; ids: ObjectId[] } {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Swamp") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  for (let i = 0; i < swamps; i += 1) game.debugSpawn("Swamp", A, "battlefield", { summoningSick: false });
  const ids = theirs.map((name) => game.debugSpawn(name, B, "battlefield", { summoningSick: false }));
  const held = hand.map((name) => game.debugSpawn(name, A, "hand"));
  invalidateComputedCache();
  return { game, held, ids };
}

const castAt = (action: Action, card: ObjectId, target: ObjectId): boolean =>
  action.type === "cast-spell" &&
  action.card === card &&
  action.targets?.[0]?.kind === "object" &&
  action.targets[0].object === target;

const untapped = (state: GameState, name: string): number =>
  state.zones.shared.battlefield.filter((id) => {
    const object = state.objects[id];
    return object !== undefined && object.controller === A && object.cardName === name && !object.tapped;
  }).length;

describe("an instant's removal waits for its moment", () => {
  it("is cast in the caster's own main phase with the option off", () => {
    const { game, held, ids } = mainPhase(3, ["Murder"], ["Craw Wurm"]);
    expect(castAt(asBefore().act(game.controllerView(A)), held[0], ids[0])).toBe(true);
  });

  it("is kept through the caster's own main phase", () => {
    const { game, held } = mainPhase(3, ["Murder"], ["Craw Wurm"]);
    const action = waiting().act(game.controllerView(A));
    expect(action.type === "cast-spell" && action.card === held[0]).toBe(false);
  });

  it("is cast at the end of the turn before the caster's own", () => {
    const { game, held, ids } = mainPhase(3, ["Murder"], ["Craw Wurm"]);
    const bot = waiting();
    // Through alice's turn and bob's, to bob's end step with alice to act.
    game.advanceUntil(
      (s) => s.turn.step === "end" && activePlayerOf(s) === B && s.priority.holder === A && s.zones.shared.stack.length === 0,
    );
    expect(game.state.turn.step).toBe("end");
    expect(castAt(bot.act(game.controllerView(A)), held[0], ids[0])).toBe(true);
  });

  it("is not cast in an earlier step of that turn", () => {
    const { game, held } = mainPhase(3, ["Murder"], ["Craw Wurm"]);
    const bot = waiting();
    game.advanceUntil((s) => s.turn.step === "upkeep" && activePlayerOf(s) === B && s.priority.holder === A);
    const action = bot.act(game.controllerView(A));
    expect(action.type === "cast-spell" && action.card === held[0]).toBe(false);
  });

  it("is cast at once at a creature attacking the caster", () => {
    const { game, held, ids } = mainPhase(3, ["Murder"], ["Craw Wurm"]);
    const bot = waiting();
    game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
    expect(game.state.awaiting?.kind).toBe("attackers");
    game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: ids[0], defender: A }] });
    game.advanceUntil((s) => s.priority.holder === A || s.awaiting !== null);
    expect(game.state.priority.holder).toBe(A);
    expect(castAt(bot.act(game.controllerView(A)), held[0], ids[0])).toBe(true);
  });

  it("is cast at once at an engine", () => {
    // Consecrated Sphinx draws its controller two cards every time we draw
    // one: what an engine keeps doing is the reason not to wait.
    const { game, held, ids } = mainPhase(3, ["Murder"], ["Consecrated Sphinx"]);
    expect(castAt(waiting().act(game.controllerView(A)), held[0], ids[0])).toBe(true);
  });

  it("is kept from one that earns on its controller's turn alone, until that turn begins", () => {
    // Hero of Bladehold makes its Soldiers as it attacks.
    const { game, held, ids } = mainPhase(3, ["Murder"], ["Hero of Bladehold"]);
    const bot = waiting();
    const first = bot.act(game.controllerView(A));
    expect(first.type === "cast-spell" && first.card === held[0]).toBe(false);
    game.advanceUntil((s) => s.turn.step === "upkeep" && s.priority.holder === A && activePlayerOf(s) === B);
    expect(castAt(bot.act(game.controllerView(A)), held[0], ids[0])).toBe(true);
  });

  it("is kept from a body however big, until it attacks", () => {
    // Ghalta is a 12/12 trampler and nothing more: no problem of ours until
    // he is pointed at us, and exiled then before he deals a point.
    const { game, held, ids } = mainPhase(3, ["Murder"], ["Ghalta, Primal Hunger"]);
    const bot = waiting();
    const first = bot.act(game.controllerView(A));
    expect(first.type === "cast-spell" && first.card === held[0]).toBe(false);
    game.advanceUntil((s) => (s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.result.over);
    game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: ids[0], defender: A }] });
    game.advanceUntil((s) => s.priority.holder === A || s.awaiting !== null);
    expect(castAt(bot.act(game.controllerView(A)), held[0], ids[0])).toBe(true);
  });

  /** Alice's main phase played by `bot`, to its first pass. */
  const playMain = (game: Game, bot: EvalBotController): void => {
    for (let i = 0; i < 12; i += 1) {
      if (game.state.priority.holder !== A || activePlayerOf(game.state) !== A) break;
      const action = bot.act(game.controllerView(A));
      game.dispatch(action);
      if (action.type === "pass-priority") break;
      game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.priority.holder === A && s.awaiting === null);
    }
  };

  it("keeps the instant's mana through the rest of the turn", () => {
    // Four Swamps: Typhoid Rats (one) leaves Murder its three, Scathe
    // Zombies (three) doesn't. The Rats are cast and the Zombies stay.
    const { game, held } = mainPhase(4, ["Murder", "Scathe Zombies", "Typhoid Rats"], ["Craw Wurm"]);
    const [murder, zombies, rats] = held;
    playMain(game, waiting());
    expect(game.state.objects[murder].zone).toBe("hand");
    expect(game.state.objects[rats].zone).toBe("battlefield");
    expect(game.state.objects[zombies].zone).toBe("hand");
    expect(untapped(game.state, "Swamp")).toBe(3);
    // With no Murder to keep mana for, both creatures are cast.
    const plain = mainPhase(4, ["Scathe Zombies", "Typhoid Rats"], ["Craw Wurm"]);
    playMain(plain.game, waiting());
    expect(plain.game.state.objects[plain.held[0]].zone).toBe("battlefield");
    expect(plain.game.state.objects[plain.held[1]].zone).toBe("battlefield");
  });

  it("keeps it whenever the time runs out, once the instant is the one kept", () => {
    // Out of time as it asked whether another play would take the mana, it
    // took that for a no: Chaos Warp went at Norn's Decree with the mana of
    // Hurl Through Hell, kept for the Mycosynth Fiend that killed its seat a
    // turn later (`bot:own-scores`, 2026-12-30).
    const did = new Set<string>();
    for (let ms = 1; ms <= 60; ms += 1) {
      const { game } = mainPhase(4, ["Murder", "Scathe Zombies"], ["Craw Wurm"]);
      const bot = new EvalBotController(A, registry, { timeBudgetMs: ms, now: workClock });
      const action = bot.act(game.controllerView(A));
      if ((bot as unknown as { instantHeld: unknown }).instantHeld !== null) did.add(action.type);
    }
    expect([...did]).toEqual(["pass-priority"]);
  });
});
