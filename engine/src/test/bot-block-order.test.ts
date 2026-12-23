/**
 * v2's blocks where every way to block is added up and the likeliest played
 * out (`bot/block-order.ts`, 2026-12-22). The boards are ones the climb from
 * v1's blocks got wrong: it couldn't take one creature off a double block, or
 * move one onto an attacker already blocked, and stopped there.
 */
import { describe, expect, it } from "vitest";

import type { BlockerDeclaration, LegalAction } from "../actions.js";
import { blocksBySums, blocksWorth, everyBlock } from "../bot/block-order.js";
import type { BlockBoard } from "../bot/block-order.js";
import type { CombatCreature } from "../bot/combat-math.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { Keyword } from "../cards/define.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asObjectId, asPlayerId } from "../primitives.js";
import type { ObjectId } from "../primitives.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");
const registry = createDefaultRegistry();

type Blockers = Extract<LegalAction, { kind: "declare-blockers" }>;

/** Bob attacking Alice with all of `theirs`, stopped at her blocks. */
function attacked(life: number, mine: readonly string[], theirs: readonly string[]) {
  const deck = (player: typeof A) => ({ player, cards: Array<string>(40).fill("Forest") });
  const game = Game.create({ seed: 3, registry, decks: [deck(A), deck(B)] });
  game.advanceUntil((s) => s.priority.holder !== null);
  const blockers = mine.map((card) => game.debugSpawn(card, A, "battlefield", { summoningSick: false }));
  const attackers = theirs.map((card) => game.debugSpawn(card, B, "battlefield", { summoningSick: false }));
  game.state.players[A].life = life;
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
  game.dispatch({ type: "declare-attackers", player: B, attackers: attackers.map((attacker) => ({ attacker, defender: A })) });
  game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === A);
  return { game, blockers, attackers };
}

/** Whether Alice is alive after the combat `blocks` makes. */
function lives(game: Game, blocks: readonly BlockerDeclaration[]): boolean {
  const copy = Game.fromSnapshot(game.snapshot(), { registry });
  copy.dispatch({ type: "declare-blockers", player: A, blocks: [...blocks] });
  copy.advanceUntil((s) => s.turn.step === "end" || s.result.over);
  return !copy.state.players[A].hasLost;
}

const v2 = (game: Game) => new EvalBotController(A, registry).declareBlockers(game.controllerView(A));
const v1 = (game: Game) => new HeuristicBotController(A, registry).declareBlockers(game.controllerView(A));

describe("v2's blocks, every way tried in order", () => {
  it("puts both creatures on the trampler that would kill it", () => {
    // 6/6 trample, 1/6 and 1/1 at 6 life. The Rats on the Dreadmaw stop one of
    // its six and the Angel on the Memnite another: 5 and 1 come through. Both
    // on the Dreadmaw, 1 does, and the other two deal 2.
    const { game, blockers, attackers } = attacked(6, ["Typhoid Rats", "Serra Angel"], ["Colossal Dreadmaw", "Guardian Lions", "Memnite"]);
    expect(lives(game, v1(game))).toBe(false);
    const blocks = v2(game);
    expect(blocks.map((b) => [b.blocker, b.attacker]).sort()).toEqual(blockers.map((b) => [b, attackers[0]]).sort());
    expect(lives(game, blocks)).toBe(true);
  });

  it("moves a blocker off the 1/1 to kill the 6/6 with two", () => {
    // Each block v1 makes is good alone: a Giant kills the Memnite for
    // nothing, and the other holds back 3 of the trampler's 6. Two Giants
    // kill it.
    const { game, attackers } = attacked(8, ["Hill Giant", "Hill Giant"], ["Memnite", "Colossal Dreadmaw"]);
    expect(v2(game).map((b) => b.attacker)).toEqual([attackers[1], attackers[1]]);
  });

  it("still finds the block that lives on a board with too many to add up", () => {
    // Six blockers and five attackers are 6^6 ways to block, 46,656.
    const { game } = attacked(
      9,
      ["Typhoid Rats", "Serra Angel", "Grizzly Bears", "Centaur Courser", "Hill Giant", "Memnite"],
      ["Colossal Dreadmaw", "Colossal Dreadmaw", "Craw Wurm", "Rumbling Baloth", "Guardian Lions"],
    );
    const blocks = v2(game);
    expect(blocks.length).toBeGreaterThanOrEqual(5);
    expect(lives(game, blocks)).toBe(true);
  });
});

// --- the sums themselves ----------------------------------------------------

let next = 0;
const creature = (power: number, toughness: number, keywords: readonly Keyword[] = [], extra: Partial<CombatCreature> = {}): CombatCreature => ({
  id: asObjectId(`c${(next += 1)}`),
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

/** Sums over `all`, a body worth its power and toughness and a life one. */
const sums = (all: readonly CombatCreature[], incoming: number, extra: Partial<BlockBoard> = {}): BlockBoard => ({
  creatures: new Map(all.map((c) => [c.id, c])),
  isToken: () => false,
  lasts: (c) => c.keywords.has("indestructible"),
  bodyWorth: (c) => c.power + c.toughness,
  incoming,
  taking: (damage) => damage,
  commanderCost: () => 0,
  ...extra,
});
const on = (attacker: CombatCreature, ...blockers: readonly CombatCreature[]): BlockerDeclaration[] =>
  blockers.map((b) => ({ blocker: b.id, attacker: attacker.id }));

describe("blocksWorth", () => {
  it("adds the damage stopped and the attacker killed, less the blocker lost", () => {
    const bear = creature(2, 2);
    const other = creature(2, 2);
    expect(blocksWorth(sums([bear, other], 2), [])).toBe(0);
    // Stops 2, kills 4 points of Bears, loses 4.
    expect(blocksWorth(sums([bear, other], 2), on(bear, other))).toBe(2);
  });

  it("loses no blocker to an attacker a first striker kills", () => {
    const bear = creature(2, 2);
    const knight = creature(2, 2, ["first-strike"]);
    expect(blocksWorth(sums([bear, knight], 2), on(bear, knight))).toBe(6);
    // The other way round the blocker dies before it deals anything.
    expect(blocksWorth(sums([bear, knight], 2), on(knight, bear))).toBe(-2);
  });

  it("holds a trampler back by what kills its blockers, one each with deathtouch", () => {
    const wurm = creature(6, 6, ["trample"]);
    const wall = creature(0, 4, ["indestructible"]);
    expect(blocksWorth(sums([wurm, wall], 6), on(wurm, wall))).toBe(4);
    const viper = creature(6, 6, ["trample", "deathtouch"]);
    expect(blocksWorth(sums([viper, wall], 6), on(viper, wall))).toBe(1);
  });

  it("counts the commander damage a chump stops", () => {
    const commander = creature(5, 5, [], { isCommander: true });
    const token = creature(1, 1);
    const board = (cost: number) =>
      sums([commander, token], 5, { isToken: (id) => id === token.id, taking: () => 0, commanderCost: (_, damage) => cost * damage });
    expect(blocksWorth(board(0), on(commander, token))).toBeLessThan(0);
    expect(blocksWorth(board(1), on(commander, token))).toBeGreaterThan(0);
  });
});

describe("everyBlock", () => {
  const offer = (canBlock: Readonly<Record<string, readonly CombatCreature[]>>, extra: Partial<Blockers> = {}): Blockers => ({
    kind: "declare-blockers",
    eligible: Object.entries(canBlock).map(([blocker, attackers]) => ({ blocker: asObjectId(blocker), canBlock: attackers.map((a) => a.id) })),
    menaceAttackers: [],
    mustBlock: [],
    ...extra,
  });
  const one = (blocker: ObjectId, attacker: ObjectId): BlockerDeclaration => ({ blocker, attacker });
  const plain = (blocks: readonly BlockerDeclaration[]): string => blocks.map((b) => `${b.blocker}>${b.attacker}`).sort().join();

  it("lists each way once, none among them, and gives up past its most", () => {
    const [x, y] = [creature(1, 1), creature(1, 1)];
    const legal = offer({ a: [x, y], b: [x] });
    // a: none, x or y; b: none or x.
    expect(everyBlock(legal, one, plain, 10)).toHaveLength(6);
    expect(everyBlock(legal, one, plain, 5)).toBeNull();
    // Two blockers alike are one choice: neither, one or both on x.
    const alike = (blocks: readonly BlockerDeclaration[]): string => blocks.map((b) => b.attacker).sort().join();
    expect(everyBlock(offer({ a: [x], b: [x] }), one, alike, 10)).toHaveLength(3);
  });

  it("leaves out one blocker alone on a menace attacker", () => {
    const x = creature(1, 1, ["menace"]);
    const ways = everyBlock(offer({ a: [x], b: [x] }, { menaceAttackers: [x.id] }), one, plain, 10);
    expect(ways?.map(({ blocks }) => blocks.length).sort()).toEqual([0, 2]);
  });
});

describe("blocksBySums", () => {
  it("puts two on what neither kills alone, whatever it starts from", () => {
    const giant = creature(4, 4);
    const small = creature(1, 1);
    const [x, y] = [creature(2, 3), creature(2, 3)];
    const board = sums([giant, small, x, y], 5);
    const legal: Blockers = {
      kind: "declare-blockers",
      eligible: [x, y].map((c) => ({ blocker: c.id, canBlock: [giant.id, small.id] })),
      menaceAttackers: [],
      mustBlock: [],
    };
    const one = (blocker: ObjectId, attacker: ObjectId): BlockerDeclaration => ({ blocker, attacker });
    for (const start of [[], on(small, x), [...on(small, x), ...on(giant, y)]]) {
      const blocks = blocksBySums(board, legal, one, (id) => id, start);
      expect(blocks.map((b) => b.attacker)).toEqual([giant.id, giant.id]);
    }
  });
});
