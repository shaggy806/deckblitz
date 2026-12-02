/**
 * Freed-queue cards re-read against their text: Call to the Void (a secret
 * choice of a creature each player controls and one they don't — the vote's
 * `for.permanent.and`) and Goblin Rock Sled (its own last attack keeping it
 * tapped, and a Mountain wanted on the defender's side).
 */
import { describe, expect, it } from "vitest";

import { defendersForAttacker } from "../combat/eligibility.js";
import { effectiveColors } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import { canPairCommanders, validateCommanderDeck } from "../deck-validation.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  B,
  C,
  cast,
  grant,
  lands,
  life,
  nextTurn,
  pickPermanents,
  ref,
  settle,
  registryOf,
  spawn,
  table,
  toGraveyard,
  toHand,
  toStep,
  watchTargets,
  zone,
} from "./harness.js";

describe("Call to the Void", () => {
  it("each player picks one of theirs and one of someone else's, unseen until all are in; each is destroyed once", () => {
    const { game, a, b, c } = table({ players: 3 });
    const aliceBear = spawn(game, "Grizzly Bears", A);
    const aliceLion = spawn(game, "Savannah Lions", A);
    const bobGiant = spawn(game, "Hill Giant", B);
    const bobElf = spawn(game, "Llanowar Elves", B);
    const carolOgre = spawn(game, "Gray Ogre", C);
    const asked: { player: string; prompt: string; eligible: ObjectId[]; castSoFar: number }[] = [];
    const votesShown = (): number => game.state.eventLog.filter((e) => e.type === "vote-cast").length;
    const answer = (player: string, own: ObjectId, other: ObjectId) => (_view: unknown, eligible: readonly ObjectId[]) => {
      const awaiting = game.state.awaiting;
      const prompt = awaiting?.kind === "choose-permanents" ? awaiting.prompt : "";
      asked.push({ player, prompt, eligible: [...eligible], castSoFar: votesShown() });
      return [eligible.includes(own) ? own : other];
    };
    a.choosePermanentsFn = answer("a", aliceBear, bobGiant);
    b.choosePermanentsFn = answer("b", bobElf, carolOgre);
    c.choosePermanentsFn = answer("c", carolOgre, bobGiant);
    lands(game, "Swamp", 5);
    cast(game, toHand(game, "Call to the Void"));
    // Six questions, two a player, their own creature first.
    expect(asked.map((q) => q.player)).toEqual(["a", "a", "b", "b", "c", "c"]);
    expect(asked[0].eligible.sort()).toEqual([aliceBear, aliceLion].sort());
    expect(asked[0].prompt).toBe("Secretly choose a creature you control");
    expect(asked[1].eligible.sort()).toEqual([bobGiant, bobElf, carolOgre].sort());
    expect(asked[1].prompt).toBe("Secretly choose a creature you don't control");
    expect(asked[3].eligible.sort()).toEqual([aliceBear, aliceLion, carolOgre].sort());
    // Nobody's choice was shown before the last was made.
    expect(asked.every((q) => q.castSoFar === 0)).toBe(true);
    const finished = game.state.eventLog.filter((e) => e.type === "votes-finished");
    expect(finished).toHaveLength(1);
    expect(finished[0].type === "votes-finished" && finished[0].votes.length).toBe(6);
    // Bear, Giant (twice), Elf, Ogre (twice): each destroyed once; the Lion lives.
    for (const id of [aliceBear, bobGiant, bobElf, carolOgre]) expect(zone(game, id)).toBe("graveyard");
    expect(zone(game, aliceLion)).toBe("battlefield");
  });

  it("a player with no creature of their own is asked only for another's", () => {
    const { game, a, b } = table({ players: 2 });
    const bobGiant = spawn(game, "Hill Giant", B);
    const asked: string[] = [];
    a.choosePermanentsFn = (_view, eligible) => {
      asked.push("a");
      return [eligible[0]];
    };
    b.choosePermanentsFn = (_view, eligible) => {
      asked.push("b");
      return [eligible[0]];
    };
    lands(game, "Swamp", 5);
    cast(game, toHand(game, "Call to the Void"));
    // Alice has none to give; Bob has none of hers to take.
    expect(asked).toEqual(["a", "b"]);
    expect(zone(game, bobGiant)).toBe("graveyard");
  });

  it("v1 gives up the least of its own and takes the most of theirs, whatever comes first", () => {
    for (const order of [["Craterhoof Behemoth", "Llanowar Elves"], ["Llanowar Elves", "Craterhoof Behemoth"]]) {
      const { game } = table({ players: 2 });
      for (const name of order) spawn(game, name, A);
      for (const name of order) spawn(game, name, B);
      lands(game, "Swamp", 5);
      cast(game, toHand(game, "Call to the Void"), { settle: false });
      game.advanceUntil((s) => s.awaiting?.kind === "choose-permanents" || s.result.over);
      const bot = new HeuristicBotController(A, game.registry);
      const picks: string[] = [];
      for (let i = 0; i < 2; i += 1) {
        const awaiting = game.state.awaiting;
        if (awaiting?.kind !== "choose-permanents" || awaiting.player !== A) throw new Error("alice was never asked");
        const chosen = bot.choosePermanents(game.controllerView(A), awaiting.eligible, awaiting.min, awaiting.max);
        expect(chosen).toHaveLength(1);
        picks.push(`${game.state.objects[chosen[0]].controller}:${game.state.objects[chosen[0]].cardName}`);
        game.dispatch({ type: "choose-permanents", player: A, permanents: chosen });
      }
      expect(picks).toEqual([`${A}:Llanowar Elves`, `${B}:Craterhoof Behemoth`]);
    }
  });
});

describe("Faceless One", () => {
  const colorsOf = (game: Game, id: ObjectId): string[] =>
    [...effectiveColors(game.state, registryOf(game), game.state.objects[id])].sort();
  const deck = (cards: readonly string[]) => [...cards, ...Array<string>(98 - cards.length).fill("Wastes")];

  it("as a commander beside a Background, it's the chosen colour and the pair's identity has it", () => {
    const { game } = table({
      commanders: ["Faceless One", "Acolyte of Bahamut"],
      commanderColors: { "Faceless One": "B" },
    });
    const faceless = game.state.zones.shared.command.find((c) => game.state.objects[c].cardName === "Faceless One");
    if (faceless === undefined) throw new Error("not in the command zone");
    expect(colorsOf(game, faceless)).toEqual(["B"]);
    expect(game.state.players[A].commanderIdentity).toEqual(["B", "G"]);
  });

  it("in the 99 it's colourless", () => {
    const { game } = table();
    expect(colorsOf(game, spawn(game, "Faceless One"))).toEqual([]);
  });

  it("pairs with a Choose a Background commander or a Background, never as a third", () => {
    const { game } = table();
    const registry = registryOf(game);
    expect(canPairCommanders(registry, "Faceless One", "Acolyte of Bahamut")).toBe(true);
    expect(canPairCommanders(registry, "Abdel Adrian, Gorion's Ward", "Faceless One")).toBe(true);
    expect(canPairCommanders(registry, "Faceless One", "Akiri, Line-Slinger")).toBe(false);
    const pair = validateCommanderDeck(
      { commanders: ["Abdel Adrian, Gorion's Ward", "Faceless One"], cards: deck([]), commanderColors: { "Faceless One": "R" } },
      registry,
    );
    expect(pair.violations).toEqual([]);
    expect(pair.identity).toBe("WR");
    const three = validateCommanderDeck(
      {
        commanders: ["Abdel Adrian, Gorion's Ward", "Faceless One", "Acolyte of Bahamut"],
        cards: deck([]).slice(1),
        commanderColors: { "Faceless One": "R" },
      },
      registry,
    );
    expect(three.legal).toBe(false);
  });
});

describe("Flaming Gambit", () => {
  it("the damaged player may have one of their creatures dealt the damage instead — even a hexproof one", () => {
    const { game, b } = table();
    const giant = spawn(game, "Hill Giant", B);
    grant(game, giant, "hexproof");
    const offered: ObjectId[][] = [];
    b.choosePermanentsFn = (_view, eligible) => {
      offered.push([...eligible]);
      return [giant];
    };
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Flaming Gambit"), { targets: [ref(B)], x: 3 });
    expect(offered).toEqual([[giant]]);
    expect(life(game, B)).toBe(20);
    expect(zone(game, giant)).toBe("graveyard");
  });

  it("declined, the player takes it", () => {
    const { game, a, b } = table();
    const giant = spawn(game, "Hill Giant", B);
    spawn(game, "Grizzly Bears", A);
    b.choosePermanentsFn = () => [];
    a.choosePermanentsFn = () => {
      throw new Error("alice isn't asked");
    };
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Flaming Gambit"), { targets: [ref(B)], x: 3 });
    expect(life(game, B)).toBe(17);
    expect(game.state.objects[giant].damageMarked ?? 0).toBe(0);
  });

  it("at a planeswalker, its controller chooses; with no creature they aren't asked", () => {
    const { game, b } = table();
    const walker = spawn(game, "Chandra, Torch of Defiance", B);
    const before = game.state.objects[walker].counters.loyalty ?? 0;
    b.choosePermanentsFn = () => {
      throw new Error("bob has no creature to choose");
    };
    lands(game, "Mountain", 3);
    cast(game, toHand(game, "Flaming Gambit"), { targets: [ref(walker)], x: 2 });
    expect(game.state.objects[walker].counters.loyalty).toBe(before - 2);
  });

  it("flashback for {X}{R}{R}", () => {
    const { game, b } = table();
    b.choosePermanentsFn = () => [];
    const gambit = toGraveyard(game, "Flaming Gambit");
    lands(game, "Mountain", 4);
    cast(game, gambit, { targets: [ref(B)], x: 2, via: "flashback" });
    expect(life(game, B)).toBe(18);
    expect(zone(game, gambit)).toBe("exile");
  });
});

describe("Nova Pentacle", () => {
  it("the named opponent picks any creature, and the chosen source's next damage to you goes to it", () => {
    const { game, a, b } = table({ players: 3 });
    lands(game, "Mountain", 1);
    lands(game, "Wastes", 3);
    const pentacle = spawn(game, "Nova Pentacle");
    const bears = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant", B);
    const offers = game.legalActions(A).filter((o) => o.kind === "activate-ability" && o.source === pentacle);
    expect(offers.map((o) => o.kind === "activate-ability" && o.otherChooser).sort()).toEqual([B, C]);
    const seen = watchTargets(b, () => [bears]);
    const bolt = toHand(game, "Lightning Bolt");
    cast(game, bolt, { targets: [ref(A)], settle: false });
    pickPermanents(a, bolt);
    game.dispatch({ type: "activate-ability", player: A, source: pentacle, abilityIndex: 0, targets: [], otherChooser: B });
    settle(game);
    expect(seen.asked).toBe(1);
    // Any creature, not only the chooser's own (the ruling).
    expect([...seen.offered[0]].sort()).toEqual([bears, giant].sort());
    expect(life(game, A)).toBe(20);
    expect(zone(game, bears)).toBe("graveyard");
    expect(game.state.objects[pentacle].tapped).toBe(true);
  });

  it("can't be activated with no creature to target", () => {
    const { game } = table();
    lands(game, "Wastes", 3);
    const pentacle = spawn(game, "Nova Pentacle");
    expect(game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === pentacle)).toBe(false);
  });
});

describe("Goblin Rock Sled", () => {
  it("attacks only a player who controls a Mountain", () => {
    const { game } = table();
    const sled = spawn(game, "Goblin Rock Sled");
    expect(defendersForAttacker(game.state, game.registry, A, sled)).toEqual([]);
    spawn(game, "Mountain", B);
    expect(defendersForAttacker(game.state, game.registry, A, sled)).toEqual([B]);
  });

  it("stays tapped through its controller's next untap step after it attacked, then untaps the one after", () => {
    const { game, a, b } = table();
    spawn(game, "Mountain", B);
    const sled = spawn(game, "Goblin Rock Sled");
    b.declareBlockersFn = () => [];
    a.declareAttackersFn = () => [{ attacker: sled, defender: B }];
    toStep(game, "postcombat-main");
    expect(game.state.objects[sled].tapped).toBe(true);
    a.declareAttackersFn = () => [];
    nextTurn(game);
    nextTurn(game);
    // Alice's untap step: it attacked during her last turn.
    expect(game.state.turn.activePlayerIndex).toBe(0);
    expect(game.state.objects[sled].tapped).toBe(true);
    nextTurn(game);
    nextTurn(game);
    // It didn't attack during the turn just gone (it was tapped).
    expect(game.state.objects[sled].tapped).toBe(false);
  });

  it("a sled that didn't attack untaps as usual", () => {
    const { game } = table();
    const sled = spawn(game, "Goblin Rock Sled", A, { tapped: true });
    nextTurn(game);
    nextTurn(game);
    expect(game.state.objects[sled].tapped).toBe(false);
  });
});
