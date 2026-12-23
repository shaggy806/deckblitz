import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { canBlock, crackback, damageThrough, isLethal } from "../bot/combat-math.js";
import { simulateAction } from "../bot/simulate.js";
import { combinations, decisionCandidates } from "../bot/decisions.js";
import type { CombatCreature } from "../bot/combat-math.js";
import { DEFAULT_WEIGHTS } from "../bot/evaluate.js";
import { createDefaultRegistry } from "../cards.js";
import type { Keyword } from "../cards/define.js";
import type { ControllerView, PlayerController } from "../controller.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asObjectId, asPlayerId } from "../primitives.js";
import type { PlayerId } from "../primitives.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");

const registry = createDefaultRegistry();

// --- combat-math ----------------------------------------------------------

let nextId = 0;
const creature = (
  power: number,
  toughness: number,
  keywords: readonly Keyword[] = [],
  extra: Partial<CombatCreature> = {},
): CombatCreature => ({
  id: asObjectId(`c${(nextId += 1)}`),
  power,
  toughness,
  damage: power,
  lethal: toughness,
  keywords: new Set(keywords),
  colors: new Set(),
  types: ["creature"],
  protectionColors: new Set(),
  protectionTypes: new Set(),
  canBlock: true,
  canAttack: true,
  isCommander: false,
  controllerLands: new Set(),
  controller: asPlayerId("p1"),
  ...extra,
});

describe("combat-math", () => {
  it("lets only flying or reach block a flyer", () => {
    const flyer = creature(3, 3, ["flying"]);
    expect(canBlock(creature(2, 2), flyer)).toBe(false);
    expect(canBlock(creature(2, 2, ["reach"]), flyer)).toBe(true);
    expect(canBlock(creature(2, 2, ["flying"]), flyer)).toBe(true);
  });

  it("blocks the biggest attacker first, saving reach for the flyer", () => {
    // One ground blocker and one reach blocker against a 5/5 and a 3/3 flyer:
    // the reach creature must take the flyer, or the flyer goes unblocked.
    const through = damageThrough(
      [creature(5, 5), creature(3, 3, ["flying"])],
      [creature(1, 1), creature(1, 1, ["reach"])],
    );
    expect(through.damage).toBe(0);
  });

  it("needs two blockers for menace", () => {
    const menace = creature(4, 4, ["menace"]);
    expect(damageThrough([menace], [creature(1, 1)]).damage).toBe(4);
    expect(damageThrough([menace], [creature(1, 1), creature(1, 1)]).damage).toBe(0);
  });

  it("lets trample through past the blocker's toughness, and doubles double strike", () => {
    expect(damageThrough([creature(6, 6, ["trample"])], [creature(2, 4)]).damage).toBe(2);
    expect(damageThrough([creature(3, 3, ["double-strike"])], []).damage).toBe(6);
  });

  it("finds commander damage lethal even when life isn't", () => {
    const game = Game.create({ seed: 1, registry, decks: [deckFor(A), deckFor(B)] });
    const commander = creature(5, 5, [], { isCommander: true });
    game.state.players[B].commanderDamageTaken = { [commander.id]: 17 } as never;
    const through = damageThrough([commander], []);
    expect(through.damage).toBeLessThan(game.state.players[B].life);
    expect(isLethal(game.state, game.registry, B, through)).toBe(true);
  });

  it("counts the life lifelink blockers gain against what gets through", () => {
    // The watched board (2026-11-15): seventeen attackers, 39 power, into
    // ten 1/1 lifelink Soldiers at 12 life. Fourteen gets through and the
    // ten blocks gain ten in the same damage step (rule 120.3f).
    const game = Game.create({ seed: 1, registry, decks: [deckFor(A), deckFor(B)] });
    game.state.players[B].life = 12;
    const attackers = [creature(5, 5), creature(4, 4), ...Array.from({ length: 15 }, () => creature(2, 2))];
    const soldiers = Array.from({ length: 10 }, () => creature(1, 1, ["lifelink"]));
    const through = damageThrough(attackers, soldiers);
    expect(through.damage).toBe(14);
    expect(through.gained).toBe(10);
    expect(isLethal(game.state, game.registry, B, through)).toBe(false);
    // The same ten without lifelink are dead, and so are two with it.
    const plain = damageThrough(attackers, Array.from({ length: 10 }, () => creature(1, 1)));
    expect(plain.gained).toBeUndefined();
    expect(isLethal(game.state, game.registry, B, plain)).toBe(true);
    expect(isLethal(game.state, game.registry, B, damageThrough(attackers, soldiers.slice(0, 2)))).toBe(true);
  });

  it("has a spare lifelink blocker join a block for its life", () => {
    const through = damageThrough([creature(3, 3)], [creature(1, 1), creature(2, 2, ["lifelink"])]);
    expect(through.damage).toBe(0);
    expect(through.gained).toBe(2);
  });

  it("gains nothing from a lifelink blocker a first striker kills, or past first-strike damage", () => {
    // The first striker kills the 1/1 before it deals damage (rule 510.4).
    expect(damageThrough([creature(2, 2, ["first-strike"])], [creature(1, 1, ["lifelink"])]).gained).toBeUndefined();
    // It survives a first strike that doesn't kill it.
    expect(damageThrough([creature(2, 2, ["first-strike"])], [creature(1, 3, ["lifelink"])]).gained).toBe(1);
    // An unblocked double striker's first hit lands before any blocker's damage.
    const through = damageThrough(
      [creature(4, 4), creature(3, 3, ["double-strike", "flying"])],
      [creature(2, 2, ["lifelink"])],
    );
    expect(through.damage).toBe(6);
    expect(through.gained).toBeUndefined();
  });
});

// --- the bot's combat decisions -------------------------------------------

function deckFor(player: PlayerId) {
  return { player, cards: Array<string>(40).fill("Forest") };
}

/** A view of `game` for `player`, as the engine would hand a controller. */
const viewOf = (game: Game, player: PlayerId): ControllerView => ({
  state: game.state,
  player,
  legalActions: () => game.legalActions(player),
});

/**
 * A two-player game stopped at Alice's attack (her turn 1) or block (Bob's
 * turn 2, attacking with the v1 bot, which swings with everything)
 * declaration, after `setup` has built the board.
 */
function atDeclaration(
  kind: "attackers" | "blockers",
  setup: (game: Game) => void,
): Game {
  const controllers: Partial<Record<PlayerId, PlayerController>> =
    kind === "blockers" ? { [B]: new HeuristicBotController(B, registry) } : {};
  const game = Game.create({ seed: 3, registry, controllers, decks: [deckFor(A), deckFor(B)] });
  game.advanceUntil((s) => s.priority.holder !== null);
  setup(game);
  game.advanceUntil((s) => s.awaiting?.kind === kind && s.awaiting.player === A);
  return game;
}

const bot = () => new EvalBotController(A, registry);

describe("EvalBotController combat", () => {
  it("swings with everything when that's lethal through the best blocks", () => {
    const game = atDeclaration("attackers", (g) => {
      for (let i = 0; i < 3; i += 1) g.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false });
      g.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
      g.state.players[B].life = 12;
    });
    // Three 6/4s into one blocker: 12 gets through, exactly lethal.
    expect(bot().declareAttackers(viewOf(game, A))).toHaveLength(3);
  });

  it("reads a token stack's attack as one entry, however many tokens it holds", () => {
    // A Krenko stack ran to 1.9 trillion Goblins (bot:lag seed 2, strong
    // decks, 2026-11-29), and v1's lethal check, a number a token, threw
    // "Invalid array length". Two blockers stop two of them.
    const declare = (tokens: number, life: number) => {
      const game = atDeclaration("attackers", (g) => {
        const stack = g.debugSpawn("Soldier Token", A, "battlefield", { summoningSick: false });
        g.state.objects[stack].isToken = true;
        g.state.objects[stack].stackCount = tokens;
        g.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
        g.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
        g.state.players[B].life = life;
      });
      return new HeuristicBotController(A, registry).declareAttackers(viewOf(game, A));
    };
    expect(declare(2_000_000_000_000, 40)).toHaveLength(1);
    // Five 1/1s past two blockers: three get through, lethal at 3.
    expect(declare(5, 3)).toHaveLength(1);
    // At 4 it is not, and a 1/1 into 2/2s stays home.
    expect(declare(5, 4)).toHaveLength(0);
  });

  it("splits its attackers to kill two opponents at once", () => {
    const C = asPlayerId("carol");
    const game = Game.create({
      seed: 3,
      registry,
      decks: [deckFor(A), deckFor(B), deckFor(C)],
    });
    game.advanceUntil((s) => s.priority.holder !== null);
    // Two 6/4s and a bear against two players at 6 with nothing to block:
    // one Wurm at each kills both. Everything at the first (the old alpha
    // strike) killed one.
    for (let i = 0; i < 2; i += 1) game.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false });
    game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
    game.state.players[B].life = 6;
    game.state.players[C].life = 6;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
    const declaration = bot().declareAttackers(viewOf(game, A));
    const at = (p: PlayerId) => declaration.filter((d) => d.defender === p).length;
    expect(at(B)).toBeGreaterThan(0);
    expect(at(C)).toBeGreaterThan(0);
    game.dispatch({ type: "declare-attackers", player: A, attackers: [...declaration] });
    game.advanceUntil((s) => s.turn.step === "end" || s.result.over);
    expect(game.state.players[B].hasLost).toBe(true);
    expect(game.state.players[C].hasLost).toBe(true);
  });

  it("holds back a blocker when attacking would lose to the crackback", () => {
    const board = (life: number) =>
      atDeclaration("attackers", (g) => {
        g.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
        // Tapped, so it can't block the bear — but it untaps for Bob's turn.
        // A 4/4 without trample, so a blocking bear stops all of it.
        g.debugSpawn("Rumbling Baloth", B, "battlefield", { summoningSick: false, tapped: true });
        g.state.players[A].life = life;
      });

    // Healthy: the free two damage is worth taking.
    expect(bot().declareAttackers(viewOf(board(40), A))).toHaveLength(1);
    // At 5 life the Baloth swinging back into an empty board is lethal (with
    // the 2-life margin); kept home, the bear blocks it.
    expect(bot().declareAttackers(viewOf(board(5), A))).toHaveLength(0);
  });

  it("counts a later opponent who could kill it alone in full", () => {
    // Carol's turn comes after Bob's, so her swing counts at
    // `crackbackParanoia` (half) — 2 of her Baloth's 4, 3 grown by
    // `crackbackGrowth`, short of Alice's 6 life less the 2-life margin. But
    // 4 alone is lethal within the margin, and a player who can take an
    // elimination mostly does (`crackbackKillShot`): the bear stays home to
    // block it.
    const C = asPlayerId("carol");
    const board = (life: number) => {
      const game = Game.create({ seed: 3, registry, decks: [deckFor(A), deckFor(B), deckFor(C)] });
      game.advanceUntil((s) => s.priority.holder !== null);
      game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
      game.debugSpawn("Rumbling Baloth", C, "battlefield", { summoningSick: false, tapped: true });
      game.state.players[A].life = life;
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
      return game;
    };
    const withKillShot = (weight: number) =>
      new EvalBotController(A, registry, { weights: { ...DEFAULT_WEIGHTS, crackbackKillShot: weight } });
    expect(withKillShot(1).declareAttackers(viewOf(board(40), A))).toHaveLength(1);
    expect(withKillShot(1).declareAttackers(viewOf(board(6), A))).toHaveLength(0);
    // Without it, Carol's half share reads as safe and the bear swings.
    expect(withKillShot(0).declareAttackers(viewOf(board(6), A))).toHaveLength(1);
  });

  it("races when the crackback is lethal whatever it holds back", () => {
    const game = atDeclaration("attackers", (g) => {
      g.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
      for (let i = 0; i < 2; i += 1) {
        g.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false, tapped: true });
      }
      g.state.players[A].life = 5;
    });
    // One bear can stop one Wurm; the other still deals 6.
    expect(bot().declareAttackers(viewOf(game, A))).toHaveLength(1);
  });

  it("chump-blocks only when the damage would be lethal", () => {
    const board = (life: number) =>
      atDeclaration("blockers", (g) => {
        g.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
        // A trampler, so a chump block saves only 2 of its 6.
        g.debugSpawn("Colossal Dreadmaw", B, "battlefield", { summoningSick: false });
        g.state.players[A].life = life;
      });
    expect(bot().declareBlockers(viewOf(board(40), A))).toHaveLength(0);
    expect(bot().declareBlockers(viewOf(board(5), A))).toHaveLength(1);
  });

  it("chumps with as many tokens of one stack as it takes to live", () => {
    // Three 6/4s at 12 life: two of them chumped leaves 6. The five Soldiers
    // are one stack, which blocked as one creature and so chumped once (a
    // watched game, 2026-11-15).
    const game = atDeclaration("blockers", (g) => {
      const stack = g.debugSpawn("Soldier Token", A, "battlefield", { summoningSick: false });
      g.state.objects[stack].isToken = true;
      g.state.objects[stack].stackCount = 5;
      for (let i = 0; i < 3; i += 1) g.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false });
      g.state.players[A].life = 12;
    });
    const chumped = (blocks: readonly { attacker: unknown; count?: number }[]) => ({
      attackers: new Set(blocks.map((b) => b.attacker)).size,
      tokens: blocks.reduce((n, b) => n + (b.count ?? 5), 0),
    });
    const v1 = new HeuristicBotController(A, registry).declareBlockers(viewOf(game, A));
    expect(chumped(v1)).toEqual({ attackers: 2, tokens: 2 });
    const v2 = bot().declareBlockers(viewOf(game, A));
    expect(chumped(v2).attackers).toBeGreaterThanOrEqual(2);
    game.dispatch({ type: "declare-blockers", player: A, blocks: v2 });
    game.advanceUntil((s) => s.turn.step === "end" || s.result.over);
    expect(game.state.players[A].hasLost).toBe(false);
  });

  it("moves a blocker off a 1/1 to chump the attacker that kills it", () => {
    // v1 blocks for value first: each Bears kills a Memnite and lives, which
    // took all five, and the 17/15 came through at 16 life with nothing left
    // to chump it (found by `bot:losses`, 2026-11-15).
    const game = Game.create({ seed: 3, registry, decks: [deckFor(A), deckFor(B)] });
    game.advanceUntil((s) => s.priority.holder !== null);
    for (let i = 0; i < 5; i += 1) game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
    const wurm = game.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false });
    game.state.objects[wurm].counters["+1/+1"] = 11;
    const small = Array.from({ length: 6 }, () => game.debugSpawn("Memnite", B, "battlefield", { summoningSick: false }));
    game.state.players[A].life = 16;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
    game.dispatch({ type: "declare-attackers", player: B, attackers: [wurm, ...small].map((attacker) => ({ attacker, defender: A })) });
    game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === A);
    const v1 =new HeuristicBotController(A, registry).declareBlockers(viewOf(game, A));
    expect(v1.filter((b) => b.attacker === wurm)).toHaveLength(1);
    expect(v1).toHaveLength(5);
    game.dispatch({ type: "declare-blockers", player: A, blocks: [...v1] });
    game.advanceUntil((s) => s.turn.step === "end" || s.result.over);
    expect(game.state.players[A].hasLost).toBe(false);
  });
});

describe("crackback in another player's turn", () => {
  const C = asPlayerId("carol");
  /** Alice, Bob and Carol; three Craw Wurms each for Bob and Carol, and
   * Alice with nothing to block with. Paused in `active`'s `step`. */
  const board = (active: PlayerId, step: string): Game => {
    const game = Game.create({ seed: 3, registry, decks: [deckFor(A), deckFor(B), deckFor(C)] });
    game.advanceUntil((s) => s.priority.holder !== null);
    for (const p of [B, C]) for (let i = 0; i < 3; i += 1) game.debugSpawn("Craw Wurm", p, "battlefield", { summoningSick: false });
    game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === active && s.turn.step === step && s.priority.holder !== null);
    return game;
  };
  const through = (game: Game): number => crackback(game.state, registry, A, 1).damage;

  it("counts every opponent in our own turn", () => {
    expect(through(board(A, "precombat-main"))).toBe(36);
  });

  it("counts the turn's player while its attack is still to come, and the players after it", () => {
    expect(through(board(B, "precombat-main"))).toBe(36);
  });

  it("leaves out the turn's player once its attack is past", () => {
    // Bob's Wurms stayed home; they don't attack again before Alice untaps.
    expect(through(board(B, "postcombat-main"))).toBe(18);
  });

  it("leaves out the players whose turns are behind us", () => {
    expect(through(board(C, "precombat-main"))).toBe(18);
    expect(through(board(C, "end"))).toBe(0);
  });
});

describe("rollout policies", () => {
  /** Bob's life after Alice passes her precombat main with a Craw Wurm out,
   * rolled to the end of her turn under `policy`. */
  const lifeAfterPass = (policy: "passive" | "combat" | "defensive"): number => {
    const game = Game.create({ seed: 3, registry, decks: [deckFor(A), deckFor(B)] });
    game.advanceUntil((s) => s.priority.holder !== null);
    game.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    const after = simulateAction(
      game.state,
      registry,
      { type: "pass-priority", player: A },
      "turn",
      policy,
    );
    expect(after).not.toBeNull();
    return after?.players[B].life ?? 0;
  };

  it("only plays combat out under the combat policy", () => {
    expect(lifeAfterPass("passive")).toBe(20);
    expect(lifeAfterPass("combat")).toBe(14);
    // Our own seat holds back; only opponents attack.
    expect(lifeAfterPass("defensive")).toBe(20);
  });
});

describe("decisions mid-resolution", () => {
  it("enumerates combinations in order, capped", () => {
    expect(combinations([1, 2, 3], 2, 10)).toEqual([
      [1, 2],
      [1, 3],
      [2, 3],
    ]);
    expect(combinations([1, 2, 3, 4], 2, 2)).toHaveLength(2);
    expect(combinations([1, 2], 3, 10)).toEqual([]);
  });

  it("offers declining an optional mode and every scry split", () => {
    const modes = decisionCandidates(
      { kind: "choose-modes", source: "s" as never, minModes: 0, maxModes: 1, modeTexts: ["x"] },
      A,
    );
    expect(modes?.map((m) => (m.type === "choose-modes" ? m.modes : null))).toEqual([[], [0]]);
    const scry = decisionCandidates(
      { kind: "scry", mode: "scry", cards: ["a", "b"] as never },
      A,
    );
    expect(scry).toHaveLength(4);
    // Mulligans aren't searched.
    expect(decisionCandidates({ kind: "mulligan", count: 0 }, A)).toBeNull();
  });

  it("aims a trigger at the opponent's best creature and takes the \"you may\"", () => {
    // Overseer of the Damned: "When it enters, you may destroy target
    // creature." v1 takes the first legal target and declines every "you may".
    const game = Game.create({
      seed: 3,
      registry,
      controllers: { [A]: new EvalBotController(A, registry) },
      decks: [deckFor(A), deckFor(B)],
    });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    const bear = game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
    const smallest = game.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
    const biggest = game.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false });
    game.debugSpawn("Overseer of the Damned", A, "battlefield", { announceEntry: true });

    // The trigger is only put on the stack the next time anyone would get
    // priority, so run to the next step rather than to "stack empty".
    game.advanceUntil((s) => s.turn.step === "begin-combat");
    const onBattlefield = (id: string) =>
      game.state.zones.shared.battlefield.includes(id as never);
    expect(onBattlefield(biggest)).toBe(false);
    expect(onBattlefield(smallest)).toBe(true);
    expect(onBattlefield(bear)).toBe(true);
  });
});
