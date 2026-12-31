/**
 * Loops that make mana and nothing else (`bot/combo-lines.ts`,
 * `docs/plans/combo-lines.md`, "Mana without end"): found, judged by what the
 * mana buys, spent by v1's rules, and a tutor's first thing to find.
 */

import { describe, expect, it } from "vitest";

import { manaWith, readyCombos, searchCombos } from "../bot/combo-lines.js";
import type { ComboTable, SpellbookCombo } from "../bot/combo-lines.js";
import { enoughX, withEnoughX } from "../bot/enough-x.js";
import { evaluateState, DEFAULT_WEIGHTS } from "../bot/evaluate.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { killsWithMana } from "../bot/mana-outlets.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId } from "../primitives.js";
import { COMMANDER_RULES } from "../state.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice's precombat main, both hands empty, both at 40; her library `cards`, with creatures worth having to `size`. */
function table(cards: readonly string[] = [], size = 60): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: player === A ? [...cards, ...Array<string>(size - cards.length).fill("Serra Angel")] : Array<string>(60).fill("Wastes") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) {
    const zones = game.state.zones.perPlayer[player];
    zones.library = [...zones.library, ...zones.hand];
    for (const id of zones.hand) game.state.objects[id]!.zone = "library";
    zones.hand = [];
    game.state.players[player].life = 40;
  }
  return game;
}

const on = (game: Game, names: readonly string[], zone: "battlefield" | "hand" = "battlefield"): ObjectId[] =>
  names.map((name) => game.debugSpawn(name, A, zone, { summoningSick: false }));

const lands = (game: Game, n: number, name = "Island"): void => {
  on(game, Array<string>(n).fill(name));
};

const combo = (cards: Readonly<Record<string, string>>, decisive = false): SpellbookCombo => ({
  id: "", produces: [], popularity: 1, decisive,
  cards: Object.entries(cards).map(([name, zones]) => ({ name, zones })),
});

/** The table of those combos alone, as a room hands it over. */
function tableOf(...combos: readonly SpellbookCombo[]): ComboTable {
  const names = [...new Set(combos.flatMap((it) => it.cards.map((card) => card.name)))];
  return { names, combos: combos.map((it) => [1, it.decisive ? 1 : 0, ...it.cards.flatMap((card) => [names.indexOf(card.name), card.zones])]) };
}

const KINNAN = combo({ "Kinnan, Bonder Prodigy": "B", "Basalt Monolith": "B" });
const RINGS = combo({ "Rings of Brighthearth": "B", "Basalt Monolith": "B" });
const SCEPTER = combo({ "Dramatic Reversal": "E", "Isochron Scepter": "B" });
const FREED = combo({ "Bloom Tender": "B", "Freed from the Real": "B" });

const value = (end: Game["state"]): number => evaluateState(end, registry, A, DEFAULT_WEIGHTS);
const search = (game: Game, it: SpellbookCombo) =>
  searchCombos(game.state, registry, A, readyCombos(game.state, A, [it]), { nodes: 600, depth: 12, repeats: 256, value, margin: 10, valueNodes: 300 });

/** Alice's turn as the bot plays it, what it does in words, to its end or the game's. */
function plays(game: Game, options: ConstructorParameters<typeof EvalBotController>[2]): string[] {
  const bot = new EvalBotController(A, registry, options);
  const did: string[] = [];
  const turn = game.state.turn.number;
  for (let i = 0; i < 1500 && !game.state.result.over && game.state.turn.number === turn; i += 1) {
    const asked = game.state.awaiting?.player ?? game.state.priority.holder;
    if (asked === null) {
      game.advanceUntil((s) => s.awaiting !== null || s.priority.holder !== null || s.result.over);
      continue;
    }
    if (asked !== A) {
      const { awaiting } = game.state;
      game.dispatch(awaiting?.kind === "answer-shortcut" ? { type: "answer-shortcut", player: asked } : { type: "pass-priority", player: asked });
      continue;
    }
    const state = game.state;
    const action = bot.act(game.controllerView(A));
    const id = (action as { card?: ObjectId; source?: ObjectId }).card ?? (action as { source?: ObjectId }).source;
    const chosen = action.type === "choose-from-zone" ? action.chosen.map((it) => state.objects[it]!.cardName).join() : "";
    const times = action.type === "propose-shortcut" ? ` ${action.times}` : "";
    const x = (action as { xValue?: number }).xValue;
    if (action.type !== "pass-priority") did.push(`${action.type} ${id === undefined ? chosen : state.objects[id]!.cardName}${times}${x === undefined ? "" : ` X=${x}`}`.trim());
    game.dispatch(action);
  }
  return did;
}

describe("a loop that makes mana", () => {
  it("is judged with plenty of it floating, not by a time or two round", () => {
    const game = table();
    lands(game, 4);
    on(game, ["Kinnan, Bonder Prodigy", "Basalt Monolith", "Thrasios, Triton Hero"]);
    const { line } = search(game, KINNAN);
    expect(line?.mana).toBe(true);
    // Tapped, untapped, resolved: a mana a time round, and nothing before it.
    expect(line?.cycle?.start).toBe(0);
    expect(line?.cycle?.length).toBe(3);
    // Sixty to dig with, and for the whole table's life once there is a card to take it with.
    expect(line!.repeats).toBe(60);
    on(game, ["Walking Ballista"], "hand");
    expect(search(game, KINNAN).line!.repeats).toBe(110);
  });

  it("isn't gone round with nothing to spend it on", () => {
    const game = table();
    lands(game, 4);
    on(game, ["Rings of Brighthearth", "Basalt Monolith"]);
    expect(search(game, RINGS).line).toBeNull();
  });

  it("is found where its first time round is paid for from the lands", () => {
    const game = table();
    lands(game, 4);
    on(game, ["Rings of Brighthearth", "Basalt Monolith", "Thrasios, Triton Hero"]);
    expect(search(game, RINGS).line?.mana).toBe(true);
  });

  it("is told by which of a card's abilities is on the stack", () => {
    // "Tap" and "untap enchanted creature" were one position to the search.
    const game = table();
    lands(game, 5);
    on(game, ["Kinnan, Bonder Prodigy", "Bloom Tender", "Thrasios, Triton Hero"]);
    on(game, ["Freed from the Real"], "hand");
    expect(search(game, FREED).line?.mana).toBe(true);
  });

  it("is made of the rest of the board where a piece untaps it", () => {
    const board = (rocks: readonly string[]): Game => {
      const game = table();
      lands(game, 4);
      on(game, [...rocks, "Thrasios, Triton Hero"]);
      on(game, ["Isochron Scepter", "Dramatic Reversal"], "hand");
      return game;
    };
    expect(search(board(["Sol Ring", "Mind Stone"]), SCEPTER).line?.mana).toBe(true);
    // Two mana for the two it costs: nothing.
    expect(search(board(["Sol Ring"]), SCEPTER).line).toBeNull();
  });
});

describe("a loop that does more than make mana, or less", () => {
  it("wins by the creature it grows", () => {
    const board = (creature: string, others: readonly string[]): { readonly game: Game; readonly it: SpellbookCombo } => {
      const game = table();
      lands(game, 3, "Forest");
      const [id] = on(game, [creature]);
      on(game, [...others, "Umbral Mantle"]);
      if (creature.startsWith("Marwyn")) game.state.objects[id!]!.counters = { "+1/+1": 4 };
      return { game, it: combo({ "Umbral Mantle": "B", [creature]: "B" }) };
    };
    for (const { game, it: mantle } of [board("Priest of Titania", ["Llanowar Elves", "Elvish Mystic", "Fyndhorn Elves"]), board("Marwyn, the Nurturer", [])]) {
      expect(search(game, mantle).line?.wins).toBe(true);
    }
  });

  it("is let go where that creature can attack", () => {
    // Closed first with its own ability on the stack, Valley Floodcaller tapped for it.
    const game = table();
    lands(game, 3);
    on(game, ["Valley Floodcaller", "Sol Ring", "Mind Stone", "Llanowar Elves"]);
    on(game, ["Retraction Helix"], "hand");
    expect(search(game, combo({ "Valley Floodcaller": "B", "Retraction Helix": "H", "Sol Ring": "B" }, true)).line?.wins).toBe(true);
  });

  it("is no loop where tokens are tapped for it, and Thopter Foundry's is found past them", () => {
    const board = (out: readonly string[]): Game => {
      const game = table();
      lands(game, 4);
      on(game, ["Urza, Lord High Artificer"]);
      for (const token of on(game, ["Construct Token", "Blue Thopter Token", "Blue Thopter Token"])) game.state.objects[token]!.isToken = true;
      on(game, out);
      return game;
    };
    const { line } = search(board(["Thopter Foundry", "Sword of the Meek"]), combo({ "Urza, Lord High Artificer": "B", "Thopter Foundry": "B", "Sword of the Meek": "B" }));
    expect(line).not.toBeNull();
    expect(line?.mana).toBeUndefined();
    expect(line?.steps.some(({ what }) => what.includes("Thopter Foundry"))).toBe(true);
  });

  it("is gone on with until every land is tapped, where the engine has no repeat to offer before", () => {
    const game = table();
    lands(game, 14, "Swamp");
    on(game, ["Pitiless Plunderer", "Ashnod's Altar"]);
    game.debugSpawn("Reassembling Skeleton", A, "graveyard");
    on(game, ["Exsanguinate"], "hand");
    plays(game, { comboTable: () => tableOf(combo({ "Pitiless Plunderer": "B", "Ashnod's Altar": "B", "Reassembling Skeleton": "G" })) });
    expect(game.state.result).toMatchObject({ over: true, winner: A });
  });
});

describe("the mana of a loop", () => {
  it("loads a Walking Ballista that is out before it is fired", () => {
    const game = table();
    lands(game, 5);
    on(game, ["Kinnan, Bonder Prodigy", "Basalt Monolith"]);
    const [ballista] = on(game, ["Walking Ballista"]);
    game.state.objects[ballista!]!.counters = { "+1/+1": 2 };
    plays(game, { comboTable: () => tableOf(KINNAN) });
    expect(game.state.result).toMatchObject({ over: true, winner: A });
  });

  it("isn't spent drawing our own library", () => {
    const game = table();
    lands(game, 4);
    game.state.players[A].manaPool = [{ type: "U", count: 90 }];
    const [zenith] = on(game, ["Blue Sun's Zenith"], "hand");
    const cast = () => game.legalActions(A).find((it) => it.kind === "cast-spell" && it.card === zenith)!;
    const { targetOptions, xCost } = withEnoughX(game.state, registry, cast() as Parameters<typeof withEnoughX>[2]);
    // Bob has fewer cards than that, and loses.
    expect(targetOptions[0]).toEqual([{ kind: "player", player: B }]);
    expect(xCost!.maxX).toBeGreaterThan(game.state.zones.perPlayer[B].library.length);
    // With more than it could draw him, no more than we can spare.
    const more = game.state.zones.perPlayer[B].library;
    game.state.zones.perPlayer[B].library = [...more, ...more, ...more];
    const kept = withEnoughX(game.state, registry, cast() as Parameters<typeof withEnoughX>[2]);
    expect(kept.targetOptions[0]).toHaveLength(2);
    expect(kept.xCost!.maxX).toBe(game.state.zones.perPlayer[A].library.length - 8);
  });

  it("is spent on what kills, each player's worth in one shortcut", () => {
    const game = table();
    lands(game, 4);
    on(game, ["Kinnan, Bonder Prodigy", "Basalt Monolith"]);
    on(game, ["Walking Ballista"], "hand");
    const did = plays(game, { comboTable: () => tableOf(KINNAN) });
    expect(game.state.result.over && game.state.result.winner).toBe(A);
    expect(did.length).toBeLessThan(20);
    expect(did.filter((it) => it.startsWith("propose-shortcut")).length).toBe(2);
  });

  it("is no loop where each time round takes a card", () => {
    // "Discard a card: Add {B}": Sol Ring, Demonic Tutor and Gray Merchant went
    // for a mana each, and the game with them.
    const game = table();
    lands(game, 3, "Swamp");
    on(game, ["Skirge Familiar"]);
    on(game, ["Sol Ring", "Mana Vault", "Demonic Tutor", "Gray Merchant of Asphodel", "Sheoldred, the Apocalypse", "Vilis, Broker of Blood", "Massacre Wurm"], "hand");
    const familiar = combo({ "Sheoldred, the Apocalypse": "B", "Vilis, Broker of Blood": "B", "Skirge Familiar": "B" });
    expect(search(game, familiar).line).toBeNull();
    expect(plays(game, { comboTable: () => tableOf(familiar) }).filter((move) => move.startsWith("mark-loop"))).toEqual([]);
  });

  it("goes round a question asked each time in the same shortcut", () => {
    // Rings of Brighthearth offers a copy of every one of Walking Ballista's
    // pings: each was looked ahead afresh, thirteen minutes for one turn.
    const game = table();
    lands(game, 4);
    on(game, ["Rings of Brighthearth", "Basalt Monolith"]);
    on(game, ["Walking Ballista"], "hand");
    const did = plays(game, { comboTable: () => tableOf(RINGS) });
    expect(game.state.result.over && game.state.result.winner).toBe(A);
    expect(did.length).toBeLessThan(40);
  });

  it("isn't spent on the last cards of a library with nothing in it to win by", () => {
    const game = table([], 45);
    lands(game, 4);
    on(game, ["Kinnan, Bonder Prodigy", "Basalt Monolith", "Thrasios, Triton Hero"]);
    plays(game, { comboTable: () => tableOf(KINNAN) });
    const left = game.state.zones.perPlayer[A].library.length;
    expect(game.state.players[A].hasLost).toBe(false);
    expect(left).toBeGreaterThanOrEqual(24);
    expect(left).toBeLessThan(40);
  });
});

describe("a combo with our commander a piece", () => {
  it("is ready with it in the command zone, and all of it played in a turn", () => {
    const game = Game.create({
      seed: 3,
      registry,
      rules: COMMANDER_RULES,
      decks: [
        { player: A, cards: Array<string>(99).fill("Serra Angel"), commanders: ["Kinnan, Bonder Prodigy"] },
        { player: B, cards: Array<string>(99).fill("Wastes"), commanders: [] },
      ],
    });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
    lands(game, 2, "Tropical Island");
    lands(game, 3);
    on(game, ["Basalt Monolith", "Walking Ballista"], "hand");
    expect(readyCombos(game.state, A, [KINNAN]).length).toBe(1);
    plays(game, { comboTable: () => tableOf(KINNAN) });
    expect(game.state.result.over && game.state.result.winner).toBe(A);
  });
});

describe("a tutor", () => {
  it("is cast for the piece that makes mana without end, where there is something to spend it on", () => {
    const board = (outlet: readonly string[]): Game => {
      const game = table(["Rings of Brighthearth", "Phyrexian Metamorph", "Mind Stone"]);
      lands(game, 5);
      on(game, ["Basalt Monolith", "Mox Opal", "Ornithopter", ...outlet]);
      on(game, ["Fabricate"], "hand");
      return game;
    };
    const did = plays(board(["Urza, Lord High Artificer"]), { comboTable: () => tableOf(RINGS) });
    expect(did[0]).toBe("cast-spell Fabricate");
    expect(did[1]).toBe("choose-from-zone Rings of Brighthearth");
  });

  it("with an X pays for the piece and no more", () => {
    const game = table(["Rings of Brighthearth", "Phyrexian Metamorph"]);
    lands(game, 8);
    on(game, ["Basalt Monolith", "Ornithopter", "Urza, Lord High Artificer"]);
    on(game, ["Reshape"], "hand");
    const did = plays(game, { comboTable: () => tableOf(RINGS) });
    expect(did[0]).toBe("cast-spell Reshape X=3");
  });

  it("knows which combos would make mana on this board", () => {
    const board = (rocks: readonly string[]) => {
      const game = table(["Dramatic Reversal"]);
      lands(game, 4);
      on(game, rocks);
      on(game, ["Isochron Scepter"], "hand");
      const found = game.state.zones.perPlayer[A].library.find((id) => game.state.objects[id]!.cardName === "Dramatic Reversal")!;
      return manaWith(game.state, registry, A, SCEPTER, found);
    };
    expect(board(["Sol Ring", "Mind Stone"])).not.toBeNull();
    expect(board(["Sol Ring"])).toBeNull();
  });
});

describe("a tutor for a combo's last piece", () => {
  const soul = combo({ "Warren Soultrader": "B", Gravecrawler: "B", "Blood Artist": "B" }, true);
  const drain = combo({ "Sanguine Bond": "B", "Exquisite Blood": "B" }, true);

  /** What the live bot does with `tutor`, `out` in the order given, `life` left and `piece` in the library. */
  const played = (tutor: string, piece: string, out: readonly string[], it: SpellbookCombo, life = 40): { readonly action: string; readonly gaveUp: string | undefined } => {
    const game = table([piece, "Swamp", "Island"]);
    lands(game, 4, "Swamp");
    lands(game, 2);
    on(game, out);
    const [card] = on(game, [tutor], "hand");
    game.state.players[A].life = life;
    const bot = new EvalBotController(A, registry, { comboTable: () => tableOf(it) });
    const action = bot.act(game.controllerView(A)) as { readonly type: string; readonly card?: ObjectId; readonly sacrifice?: ObjectId };
    return { action: action.card === card ? "cast" : action.type, gaveUp: action.sacrifice === undefined ? undefined : game.state.objects[action.sacrifice]!.cardName };
  };

  it("isn't paid for with another piece", () => {
    expect(played("Diabolic Intent", "Gravecrawler", ["Blood Artist", "Reassembling Skeleton", "Warren Soultrader"], soul)).toEqual({ action: "cast", gaveUp: "Reassembling Skeleton" });
    const mill = combo({ "Painter's Servant": "B", Grindstone: "B" }, true);
    expect(played("Tinker", "Grindstone", ["Mind Stone", "Painter's Servant"], mill)).toEqual({ action: "cast", gaveUp: "Mind Stone" });
  });

  it("isn't cast with the last of our life", () => {
    expect(played("Grim Tutor", "Gravecrawler", ["Blood Artist", "Warren Soultrader"], soul).action).toBe("cast");
    expect(played("Grim Tutor", "Gravecrawler", ["Blood Artist", "Warren Soultrader"], soul, 3).action).not.toBe("cast");
  });

  it("waits for a land, and for what keeps us alive", () => {
    const first = (hand: readonly string[], beside: (game: Game) => void = () => {}): string => {
      const game = table(["Exquisite Blood"]);
      lands(game, 4, "Swamp");
      on(game, ["Sanguine Bond"]);
      on(game, hand, "hand");
      beside(game);
      const action = new EvalBotController(A, registry, { comboTable: () => tableOf(drain) }).act(game.controllerView(A)) as { readonly card?: ObjectId };
      return action.card === undefined ? "nothing" : game.state.objects[action.card]!.cardName;
    };
    expect(first(["Diabolic Tutor", "Doom Blade"])).toBe("Diabolic Tutor");
    expect(first(["Diabolic Tutor", "Swamp"])).toBe("Swamp");
    // And for a source of mana that leaves enough for it.
    expect(first(["Diabolic Tutor", "Sol Ring"])).toBe("Sol Ring");
    expect(first(["Diabolic Tutor", "Arcane Signet"])).toBe("Diabolic Tutor");
    // Dead to the Wurm, and mana for one of the two (F52JG-1 turn 39).
    const dying = (game: Game): void => {
      game.debugSpawn("Craw Wurm", B, "battlefield", { summoningSick: false });
      game.state.players[A].life = 6;
    };
    expect(first(["Diabolic Tutor", "Doom Blade"], dying)).toBe("Doom Blade");
  });

  it("is one that puts it where the combo has a use for it, and leaves us a library", () => {
    expect(played("Imperial Seal", "Exquisite Blood", ["Sanguine Bond"], drain).action).toBe("cast");
    // On top of the library, after the fetch land that would shuffle it away;
    // and an instant's moment is the end of the turn before ours.
    expect(played("Imperial Seal", "Exquisite Blood", ["Sanguine Bond", "Polluted Delta"], drain).action).not.toBe("cast");
    for (const tutor of ["Vampiric Tutor", "Entomb", "Doomsday"]) expect(played(tutor, "Exquisite Blood", ["Sanguine Bond"], drain).action, tutor).not.toBe("cast");
  });
});

describe("what endless mana is for", () => {
  it("knows the cards that kill with it", () => {
    const kills = (name: string): boolean => killsWithMana(registry.get(name));
    for (const name of ["Walking Ballista", "Exsanguinate", "Torment of Hailfire", "Crackle with Power", "Comet Storm"]) expect(kills(name), name).toBe(true);
    // Creatures alone, ourselves as well, once, once a turn, and given up from the hand.
    for (const name of ["Flame Discharge", "Duskwielder", "Starstorm", "Earthquake", "Pestilence", "Lightning Bolt", "Twinshot Sniper", "Thrasios, Triton Hero"]) expect(kills(name), name).toBe(false);
  });

  it("isn't an X that draws the last of the library", () => {
    const game = table([], 40);
    lands(game, 4);
    game.state.players[A].manaPool = [{ type: "U", count: 200 }];
    const [card] = on(game, ["Wan Shi Tong, Librarian"], "hand");
    const offer = game.legalActions(A).find((it) => it.kind === "cast-spell" && it.card === card);
    expect(offer?.kind).toBe("cast-spell");
    if (offer?.kind !== "cast-spell") return;
    const library = game.state.zones.perPlayer[A].library.length;
    const x = enoughX(game.state, registry, offer)!;
    expect(Math.floor(x / 2)).toBe(library - 8);
  });

  it("nor one that has each player draw it", () => {
    const game = table([], 40);
    lands(game, 4);
    game.state.players[A].manaPool = [{ type: "U", count: 100 }];
    const [each] = on(game, ["Prosperity"], "hand");
    const offer = game.legalActions(A).find((it) => it.kind === "cast-spell" && it.card === each);
    if (offer?.kind !== "cast-spell") throw new Error("not offered");
    expect(enoughX(game.state, registry, offer)).toBe(game.state.zones.perPlayer[A].library.length - 8);
  });
});

describe("a combo's piece among several cards found", () => {
  it("is found along with them, on top", () => {
    // Goblin Recruiter: "any number of Goblin cards, … on top in any order".
    const krenko = combo({ "Krenko, Mob Boss": "B", "Skirk Prospector": "B", "Goblin Warchief": "B" }, true);
    const game = table(["Goblin Warchief", "Siege-Gang Commander", "Goblin Trashmaster", "Rundvelt Hordemaster"]);
    lands(game, 6, "Mountain");
    on(game, ["Krenko, Mob Boss", "Skirk Prospector"]);
    game.dispatch({ type: "cast-spell", player: A, card: on(game, ["Goblin Recruiter"], "hand")[0]!, targets: [] });
    while (game.state.awaiting === null) game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
    const action = new EvalBotController(A, registry, { comboTable: () => tableOf(krenko) }).act(game.controllerView(A));
    expect(action.type).toBe("choose-from-zone");
    if (action.type !== "choose-from-zone") return;
    expect(action.chosen.length).toBeGreaterThan(1);
    game.dispatch(action);
    expect(game.state.objects[game.state.zones.perPlayer[A].library[0]!]!.cardName).toBe("Goblin Warchief");
  });
});
