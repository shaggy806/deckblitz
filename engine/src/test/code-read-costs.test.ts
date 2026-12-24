/**
 * What a read of the whole code found on 2026-12-23 about costs, prohibitions,
 * faces, and types off the battlefield: a rule asked in several places and
 * forgotten in one of them.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import { poolSize } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A,
  activate,
  attack,
  B,
  C,
  cast,
  counters,
  enter,
  hand,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  types,
  zone,
  type Table,
} from "./harness.js";

const TAMIYO = "Tamiyo, Collector of Tales";
const SIGARDA = "Sigarda, Host of Herons";

/** Everyone who is asked to choose a mode (a "may" and an "unless" are), with
 * what they're offered, each saying yes to the first. */
function eager(t: Table): { player: PlayerId; modes: readonly string[] }[] {
  const asked: { player: PlayerId; modes: readonly string[] }[] = [];
  for (const seat of [t.a, t.b, t.c, t.d]) {
    seat.chooseModesFn = (view) => {
      const offer = view.state.awaiting;
      asked.push({ player: seat.playerId, modes: offer?.kind === "choose-modes" ? offer.modes.map((m) => m.text) : [] });
      return [0];
    };
  }
  return asked;
}

describe("what an opponent's spell or ability can't cause you to do", () => {
  it("each opponent discards a card, Tamiyo's player none (Burglar Rat, three players)", () => {
    const { game, b, c } = table({ players: 3 });
    spawn(game, TAMIYO, B);
    const asked: PlayerId[] = [];
    for (const seat of [b, c]) {
      const discard = seat.chooseDiscardsFn;
      seat.chooseDiscardsFn = (...args) => {
        asked.push(seat.playerId);
        return discard(...args);
      };
    }
    const before = [hand(game, B).length, hand(game, C).length];
    enter(game, "Burglar Rat");
    expect([hand(game, B).length, hand(game, C).length]).toEqual([before[0], before[1] - 1]);
    expect(asked).toEqual([C]);
  });

  it("a card revealed is discarded unless they pay, and Tamiyo's player keeps it for nothing (Sirocco)", () => {
    const { game } = table();
    spawn(game, TAMIYO, B);
    const brainstorm = toHand(game, "Brainstorm", B);
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Sirocco"), { targets: [ref(B)] });
    expect([zone(game, brainstorm), life(game, B)]).toEqual(["hand", 20]);
  });

  it("lose 5 life unless you discard: no such way out for Tamiyo's player (Painful Quandary)", () => {
    const t = table();
    spawn(t.game, "Painful Quandary", B);
    spawn(t.game, TAMIYO);
    const asked = eager(t);
    lands(t.game, "Plains", 1);
    const before = hand(t.game).length;
    cast(t.game, toHand(t.game, "Savannah Lions"));
    expect(asked).toEqual([]);
    expect([life(t.game), hand(t.game).length]).toEqual([15, before]);
  });

  it("counter it unless you discard your hand: only an empty one (Perplex)", () => {
    for (const cards of [0, 2]) {
      const t = table();
      t.game.debugApplyEffect(A, { kind: "discard-hand", who: "you" });
      spawn(t.game, TAMIYO);
      const asked = eager(t);
      lands(t.game, "Plains", 1);
      const lions = toHand(t.game, "Savannah Lions");
      for (let i = 0; i < cards; i += 1) toHand(t.game, "Wastes");
      lands(t.game, "Underground Sea", 3, B);
      cast(t.game, lions, { settle: false });
      t.game.dispatch({ type: "pass-priority", player: A });
      cast(t.game, toHand(t.game, "Perplex", B), { player: B, targets: [ref(lions)] });
      expect(asked.length).toBe(cards === 0 ? 1 : 0);
      expect([zone(t.game, lions), hand(t.game).length]).toEqual([cards === 0 ? "battlefield" : "graveyard", cards]);
    }
  });

  it("ward—discard a card can't be paid by Tamiyo's player (Maha, Its Feathers Night)", () => {
    const t = table();
    const maha = spawn(t.game, "Maha, Its Feathers Night", B);
    spawn(t.game, TAMIYO);
    const asked = eager(t);
    lands(t.game, "Swamp", 3);
    const murder = toHand(t.game, "Murder");
    const before = hand(t.game).length;
    cast(t.game, murder, { targets: [ref(maha)] });
    expect(asked).toEqual([]);
    expect([zone(t.game, maha), zone(t.game, murder), hand(t.game).length]).toEqual(["battlefield", "graveyard", before - 1]);
  });

  it("ward—sacrifice can't be paid by Sigarda's player, though a cost of their own can", () => {
    const t = table();
    const sauron = spawn(t.game, "Sauron, the Dark Lord", B);
    const sigarda = spawn(t.game, SIGARDA);
    const asked = eager(t);
    lands(t.game, "Swamp", 3);
    cast(t.game, toHand(t.game, "Murder"), { targets: [ref(sauron)] });
    expect(asked).toEqual([]);
    expect([zone(t.game, sauron), zone(t.game, sigarda)]).toEqual(["battlefield", "battlefield"]);
    // "You may still sacrifice permanents to pay the costs of spells you cast"
    // (Tajuru Preserver's ruling).
    const bears = spawn(t.game, "Grizzly Bears");
    lands(t.game, "Swamp", 2);
    cast(t.game, toHand(t.game, "Altar's Reap"), { sacrifice: bears });
    expect(zone(t.game, bears)).toBe("graveyard");
  });

  it("2 damage unless you sacrifice a creature: Sigarda's player takes it (Mogis, God of Slaughter)", () => {
    const t = table();
    spawn(t.game, "Mogis, God of Slaughter", B);
    const sigarda = spawn(t.game, SIGARDA);
    const asked = eager(t);
    nextTurn(t.game);
    nextTurn(t.game);
    expect(asked).toEqual([]);
    expect([zone(t.game, sigarda), life(t.game)]).toEqual(["battlefield", 18]);
  });

  it("any opponent may sacrifice a creature: Sigarda's player isn't asked, another is (Desecration Demon)", () => {
    const t = table({ players: 3 });
    const demon = spawn(t.game, "Desecration Demon");
    spawn(t.game, SIGARDA, B);
    const bears = spawn(t.game, "Grizzly Bears", C);
    const asked = eager(t);
    t.game.advanceUntil((s) => s.turn.step === "postcombat-main");
    expect(asked.map((q) => q.player)).toEqual([C]);
    expect([zone(t.game, bears), counters(t.game, demon)]).toEqual(["graveyard", 1]);
  });

  it("only the way they can take is offered (Torment of Hailfire: Sigarda's player may discard)", () => {
    const t = table();
    spawn(t.game, SIGARDA, B);
    const asked = eager(t);
    lands(t.game, "Swamp", 3);
    const before = hand(t.game, B).length;
    cast(t.game, toHand(t.game, "Torment of Hailfire"), { x: 1 });
    expect(asked).toEqual([{ player: B, modes: ["Discard a card"] }]);
    expect([hand(t.game, B).length, life(t.game, B)]).toEqual([before - 1, 20]);
  });

  it("you may discard your hand and draw five: Tamiyo's player can't, so draws none (Will of the Jeskai)", () => {
    const t = table({ players: 3 });
    spawn(t.game, TAMIYO, B);
    const asked = eager(t);
    lands(t.game, "Mountain", 4);
    const before = [...hand(t.game, B)];
    cast(t.game, toHand(t.game, "Will of the Jeskai"), { modes: [0] });
    expect(asked.map((q) => q.player)).toEqual([A, C]);
    expect(hand(t.game, B)).toEqual(before);
    expect([hand(t.game, A).length, hand(t.game, C).length]).toEqual([5, 5]);
  });

  it("its controller may sacrifice it: not Sigarda's player, who takes the 5 (Star Athlete)", () => {
    const t = table();
    const athlete = spawn(t.game, "Star Athlete");
    spawn(t.game, SIGARDA, B);
    const bears = spawn(t.game, "Grizzly Bears", B);
    const asked = eager(t);
    pickTargets(t.a, bears);
    attack(t.game, t.a, [athlete]);
    expect(asked).toEqual([]);
    // 5 from the ability and 3 from the attack.
    expect([zone(t.game, bears), life(t.game, B)]).toEqual(["battlefield", 12]);
  });

  it("discard a card or sacrifice a permanent: only what they can do and be made to (Eumidian Wastewaker)", () => {
    // "If one of those players can't discard a card (such as by having no cards
    // in hand), that player must sacrifice a permanent."
    const discard = "Discard a card";
    const sacrifice = "Sacrifice a permanent";
    for (const [holding, protector, offered, bobs] of [
      [true, undefined, [discard, sacrifice], ["graveyard", "battlefield"]],
      [false, undefined, [sacrifice], ["hand", "graveyard"]],
      [true, SIGARDA, [discard], ["graveyard", "battlefield"]],
      [false, SIGARDA, undefined, ["hand", "battlefield"]],
      [true, TAMIYO, undefined, ["hand", "battlefield"]],
    ] as const) {
      const t = table({ openingHandSize: 0 });
      const waker = spawn(t.game, "Eumidian Wastewaker");
      if (protector !== undefined) spawn(t.game, protector, B);
      const bears = spawn(t.game, "Grizzly Bears", B);
      const card = holding ? toHand(t.game, "Shock", B) : undefined;
      t.b.chooseSacrificesFn = () => [bears];
      const asked = eager(t);
      attack(t.game, t.a, [waker]);
      expect(asked.filter((q) => q.player === B).map((q) => q.modes)).toEqual(offered === undefined ? [] : [offered]);
      expect([card === undefined ? "hand" : zone(t.game, card), zone(t.game, bears)]).toEqual(bobs);
    }
    // One of Bob's, taken and then killed in response: still Alice's hand.
    const t = table({ openingHandSize: 0 });
    const waker = spawn(t.game, "Eumidian Wastewaker", B);
    lands(t.game, "Mountain", 3);
    lands(t.game, "Swamp", 3, B);
    const [murder] = [toHand(t.game, "Murder", B), toHand(t.game, "Shock")];
    cast(t.game, toHand(t.game, "Act of Treason"), { targets: [ref(waker)] });
    const asked = eager(t);
    t.a.declareAttackersFn = () => [{ attacker: waker, defender: B }];
    t.game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.zones.shared.stack.length > 0 && s.priority.holder === A);
    t.game.dispatch({ type: "pass-priority", player: A });
    cast(t.game, murder, { player: B, targets: [ref(waker)] });
    expect(asked[0]).toEqual({ player: A, modes: [discard, sacrifice] });
  });

  it("each player who can't: one it can't make do it is one (Cruel Grimnarch, Plaguecrafter)", () => {
    // "For each opponent who can't, you gain 4 life."
    const { game } = table();
    spawn(game, TAMIYO, B);
    enter(game, "Cruel Grimnarch");
    expect([life(game), hand(game, B).length]).toEqual([24, 7]);
    // "Each player who can't discards a card."
    const t = table();
    const sigarda = spawn(t.game, SIGARDA, B);
    enter(t.game, "Plaguecrafter");
    expect([zone(t.game, sigarda), hand(t.game, B).length]).toEqual(["battlefield", 6]);
  });

  it("whoever is told to do it, the opponent's spell or ability causes it (Feast of Worms, Tariff, Soul Ransom)", () => {
    const { game } = table();
    const sigarda = spawn(game, SIGARDA, B);
    const legend = spawn(game, "Yavimaya, Cradle of Growth", B);
    const [plains] = lands(game, "Plains", 1, B);
    lands(game, "Savannah", 7);
    // "Its controller sacrifices another land of their choice."
    cast(game, toHand(game, "Feast of Worms"), { targets: [ref(legend)] });
    expect([zone(game, legend), zone(game, plains)]).toEqual(["graveyard", "battlefield"]);
    cast(game, toHand(game, "Tariff"));
    expect(zone(game, sigarda)).toBe("battlefield");
    // Its controller draws two "even if you can't sacrifice Soul Ransom".
    const ransom = spawn(game, "Soul Ransom", B);
    game.state.objects[ransom].attachedTo = spawn(game, "Grizzly Bears");
    const before = hand(game, B).length;
    activate(game, ransom);
    expect([zone(game, ransom), hand(game, B).length]).toEqual(["battlefield", before + 2]);
  });
});

describe("a discard is caused by whoever controls the ability, or pays the cost", () => {
  it("a creature taken and then dead: its owner has Tamiyo, and keeps their hand (Elvish Doomsayer)", () => {
    const { game } = table();
    spawn(game, TAMIYO, B);
    const doomsayer = spawn(game, "Elvish Doomsayer", B);
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Act of Treason"), { targets: [ref(doomsayer)] });
    const before = hand(game, B).length;
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(doomsayer)] });
    expect([zone(game, doomsayer), hand(game, B).length]).toEqual(["graveyard", before]);
  });

  it("a token, which is no more by then: Obstinate Baloth is put onto the battlefield", () => {
    const { game } = table({ openingHandSize: 0 });
    lands(game, "Mountain", 1);
    game.debugApplyEffect(A, { kind: "create-token", token: "Elvish Doomsayer", count: 1 });
    const baloth = toHand(game, "Obstinate Baloth", B);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(named(game, "Elvish Doomsayer")[0])] });
    expect(zone(game, baloth)).toBe("battlefield");
  });

  it("the cost of an ability of an opponent's permanent: no opponent causes it (Soul Ransom, Obstinate Baloth)", () => {
    const { game, a } = table();
    const ransom = spawn(game, "Soul Ransom", B);
    game.state.objects[ransom].attachedTo = spawn(game, "Grizzly Bears");
    const baloth = toHand(game, "Obstinate Baloth");
    a.chooseDiscardsFn = (cards) => [baloth, cards.find((card) => card.id !== baloth)!.id];
    activate(game, ransom);
    expect([zone(game, ransom), zone(game, baloth)]).toEqual(["graveyard", "graveyard"]);
  });
});

describe("a payment by sacrificing", () => {
  /** `count` tokens named `name` made at once: one stack. */
  function stackOf(game: Game, name: string, count: number, player: PlayerId = A): ObjectId {
    game.debugApplyEffect(player, { kind: "create-token", token: name, count });
    const [stack] = named(game, name, player);
    expect(game.state.objects[stack].stackCount).toBe(count);
    return stack;
  }

  it("counts every token of a stack (Phyrexian Soulgorger's third upkeep, ten Goblins)", () => {
    const t = table();
    const soulgorger = spawn(t.game, "Phyrexian Soulgorger");
    t.game.state.objects[soulgorger].counters.age = 2;
    stackOf(t.game, "Goblin Token", 10);
    const asked = eager(t);
    t.a.chooseSacrificesFn = (_view, eligible, count) => {
      const goblins = eligible.find((id) => id !== soulgorger)!;
      return Array<ObjectId>(count).fill(goblins);
    };
    nextTurn(t.game);
    nextTurn(t.game);
    expect(asked.length).toBe(1);
    expect(zone(t.game, soulgorger)).toBe("battlefield");
    expect(tokensNamed(t.game, "Goblin Token", A)).toBe(7);
  });

  it("counts them for a spell's cost too (Betrayal of Flesh's three lands, ten Saprolings under Life and Limb)", () => {
    const { game, a } = table();
    spawn(game, "Life and Limb");
    lands(game, "Gilded Lotus", 2);
    const saprolings = stackOf(game, "Saproling Token", 10);
    const bears = spawn(game, "Grizzly Bears", B);
    const giant = toGraveyard(game, "Hill Giant");
    a.chooseSacrificesFn = (_view, _eligible, count) => Array<ObjectId>(count).fill(saprolings);
    cast(game, toHand(game, "Betrayal of Flesh"), { kicked: true, modes: [0, 1], targets: [ref(bears), ref(giant)] });
    expect([zone(game, bears), zone(game, giant)]).toEqual(["graveyard", "battlefield"]);
    expect(tokensNamed(game, "Saproling Token")).toBe(7);
  });

  it("isn't offered of what can't be sacrificed (Curse Artifact, an Ornithopter in Assault Suit)", () => {
    const t = table();
    const thopter = spawn(t.game, "Ornithopter", B);
    const suit = spawn(t.game, "Assault Suit", B);
    t.game.state.objects[suit].attachedTo = thopter;
    lands(t.game, "Swamp", 4);
    cast(t.game, toHand(t.game, "Curse Artifact"), { targets: [ref(thopter)] });
    const asked = eager(t);
    nextTurn(t.game);
    expect(asked).toEqual([]);
    expect([zone(t.game, thopter), life(t.game, B)]).toEqual(["battlefield", 18]);
  });
});

type Cast = Extract<LegalAction, { kind: "cast-spell" }>;

/** The ways A is offered to cast `card`, as its face `face` (0, its front). */
const casts = (game: Game, card: ObjectId, face: number): Cast[] =>
  game.legalActions(A).filter((l): l is Cast => l.kind === "cast-spell" && l.card === card && (l.face ?? 0) === face);

describe("what a static gives a spell it gives the face being cast (rules 712.11c, 715.3a)", () => {
  it("convoke: an artifact has it, its Adventure hasn't (Chief Engineer, Monster Manual)", () => {
    const { game } = table();
    spawn(game, "Chief Engineer");
    const bears = lands(game, "Grizzly Bears", 4);
    lands(game, "Forest", 2);
    const manual = toHand(game, "Monster Manual");
    expect([casts(game, manual, 0).length, casts(game, manual, 1).length]).toEqual([1, 0]);
    expect(() => cast(game, manual, { face: 1, convoke: [{ creature: bears[0], pays: "generic" }] })).toThrow(/convoke/);
    cast(game, manual, { convoke: casts(game, manual, 0)[0].convoke!.proof });
    expect(zone(game, manual)).toBe("battlefield");
  });

  it("convoke: an artifact behind a creature has it (Halvar, God of Battle, cast as Sword of the Realms)", () => {
    const { game } = table();
    spawn(game, "Chief Engineer");
    lands(game, "Savannah Lions", 3);
    const halvar = toHand(game, "Halvar, God of Battle");
    expect(casts(game, halvar, 0)).toEqual([]);
    const [sword] = casts(game, halvar, 1);
    cast(game, halvar, { face: 1, convoke: sword.convoke!.proof });
    expect(types(game, halvar)).toEqual(["artifact"]);
  });

  it("the next spell's convoke too, and its price is the face's (Wand of the Worldsoul, Stomp)", () => {
    const { game } = table();
    // {2} off the Giant, which would leave it nothing generic to convoke for.
    const goreclaw = spawn(game, "Goreclaw, Terror of Qal Sisma");
    const wand = spawn(game, "Wand of the Worldsoul");
    game.state.objects[wand].tapped = false;
    activate(game, wand, 1);
    lands(game, "Mountain", 1);
    const [stomp] = casts(game, toHand(game, "Bonecrusher Giant"), 1);
    expect(stomp.convoke).toMatchObject({ maxGeneric: 1, maxCreatures: 2, proof: [{ creature: goreclaw, pays: "generic" }] });
    cast(game, stomp.card, { face: 1, targets: [ref(B)], convoke: stomp.convoke!.proof });
    expect(life(game, B)).toBe(18);
  });

  it("replicate: an instant has it though the card is a creature (Djinn Illuminatus, Stomp)", () => {
    const { game } = table();
    spawn(game, "Djinn Illuminatus");
    lands(game, "Mountain", 4);
    const giant = toHand(game, "Bonecrusher Giant");
    expect(casts(game, giant, 0).filter((c) => c.keywordCosts?.replicate !== undefined)).toEqual([]);
    expect(casts(game, giant, 1).map((c) => c.keywordCosts?.replicate)).toEqual([undefined, [1]]);
    cast(game, giant, { face: 1, targets: [ref(B)], keywordCosts: { replicate: [1] } });
    expect(life(game, B)).toBe(16);
  });

  it("offspring: a creature has it, its Adventure hasn't (Zinnia, Valley's Voice, Bonecrusher Giant)", () => {
    const { game } = table();
    spawn(game, "Zinnia, Valley's Voice");
    lands(game, "Mountain", 5);
    const giant = toHand(game, "Bonecrusher Giant");
    const offspring = (face: number): (true | undefined)[] => casts(game, giant, face).map((c) => c.keywordCosts?.offspring);
    expect([offspring(0), offspring(1)]).toEqual([[undefined, true], [undefined]]);
  });

  it("a creature spell without paying its mana cost is no Adventure (World War Hulk, Bonecrusher Giant)", () => {
    const { game } = table();
    enter(game, "World War Hulk");
    lands(game, "Mountain", 2);
    const giant = toHand(game, "Bonecrusher Giant");
    expect([casts(game, giant, 0).map((c) => c.altCost), casts(game, giant, 1).map((c) => c.altCost)]).toEqual([[true], [undefined]]);
    cast(game, giant, { altCost: true });
    expect(zone(game, giant)).toBe("battlefield");
  });
});

describe("the cards a cast may delve are counted from the face's price (Teval, Arbiter of Virtue)", () => {
  it("Stomp's one generic, though Goreclaw leaves the Giant none", () => {
    const { game } = table();
    spawn(game, "Teval, Arbiter of Virtue");
    spawn(game, "Goreclaw, Terror of Qal Sisma");
    lands(game, "Mountain", 1);
    const card = toGraveyard(game, "Wastes");
    const giant = toHand(game, "Bonecrusher Giant");
    const [stomp] = casts(game, giant, 1);
    expect(stomp.delve).toEqual({ choices: [card], minCards: 1, maxCards: 1 });
    cast(game, giant, { face: 1, targets: [ref(B)], delve: stomp.delve!.choices });
    expect([life(game, B), zone(game, card)]).toEqual([18, "exile"]);
  });

  it("none of Stomp's {R}, though the Giant has two generic (Goblin Electromancer)", () => {
    const { game } = table();
    spawn(game, "Teval, Arbiter of Virtue");
    spawn(game, "Goblin Electromancer");
    lands(game, "Mountain", 3);
    toGraveyard(game, "Wastes");
    const giant = toHand(game, "Bonecrusher Giant");
    expect([casts(game, giant, 0)[0].delve?.maxCards, casts(game, giant, 1)[0].delve]).toEqual([1, undefined]);
  });
});

describe("a spell cast bestowed is paid for as the Aura spell it is (rule 702.103d)", () => {
  /** Boon Satyr's two ways to be cast, {1}{G}{G} and bestowed for {3}{G}{G}:
   * which are offered, and which the cast itself allows. */
  function ways(source: string, forests: number, bears = 1): { creature: boolean; bestowed: boolean; game: Game; satyr: ObjectId; host: ObjectId } {
    const { game } = table();
    spawn(game, source);
    lands(game, "Forest", forests);
    const others = lands(game, "Grizzly Bears", bears);
    const satyr = toHand(game, "Boon Satyr");
    const [creature, bestowed] = [false, true].map((overload) => {
      const offer = casts(game, satyr, 0).find((o) => (o.overload === true) === overload);
      const convoke = offer?.convoke?.proof;
      const why = game.canDispatch({
        type: "cast-spell",
        player: A,
        card: satyr,
        ...(overload ? { overload, targets: [ref(others[0])] } : {}),
        // As offered; or, where it isn't, with all the creatures that could help.
        convoke: convoke ?? (offer === undefined && bears > 1 ? others.slice(1).map((creature) => ({ creature, pays: "generic" as const })) : []),
      });
      expect(why === null).toBe(offer !== undefined);
      return offer !== undefined;
    });
    return { creature, bestowed, game, satyr, host: others[0] };
  }

  it("Aura spells cost less, and creature spells don't make it cheaper (Hero of Iroas, Goreclaw)", () => {
    // "Hero of Iroas's first ability will apply if you cast a card for its bestow cost."
    const { game, satyr, host, ...hero } = ways("Hero of Iroas", 4);
    expect(hero).toEqual({ creature: true, bestowed: true });
    cast(game, satyr, { overload: true, targets: [ref(host)] });
    expect([game.state.objects[satyr].attachedTo, pt(game, host)]).toEqual([host, { power: 6, toughness: 4 }]);
    expect(ways("Hero of Iroas", 3)).toMatchObject({ creature: true, bestowed: false });
    expect(ways("Goreclaw, Terror of Qal Sisma", 4)).toMatchObject({ creature: true, bestowed: false });
    expect(ways("Goreclaw, Terror of Qal Sisma", 5)).toMatchObject({ creature: true, bestowed: true });
  });

  it("less for what it would enchant, and offered for that alone (Strong Back); more under Thalia", () => {
    // "Aura spells you cast that target enchanted creature cost {3} less."
    const { game } = table();
    const [strong, other] = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    game.state.objects[spawn(game, "Strong Back")].attachedTo = strong;
    lands(game, "Forest", 2);
    const satyr = toHand(game, "Boon Satyr");
    expect(casts(game, satyr, 0).map((o) => [o.overload, o.reducingTargets])).toEqual([[true, [strong]]]);
    const at = (host: ObjectId): string | null =>
      game.canDispatch({ type: "cast-spell", player: A, card: satyr, overload: true, targets: [ref(host)] });
    expect([at(strong), at(other)]).toEqual([null, expect.stringMatching(/cannot pay/)]);
    // "Noncreature spells cost {1} more."
    expect(ways("Thalia, Guardian of Thraben", 5)).toMatchObject({ creature: true, bestowed: false });
    expect(ways("Thalia, Guardian of Thraben", 6)).toMatchObject({ creature: true, bestowed: true });
  });

  it("the X it can have (Nyxborn Hydra under Hero of Iroas)", () => {
    const { game } = table();
    spawn(game, "Hero of Iroas");
    lands(game, "Forest", 5);
    const hydra = toHand(game, "Nyxborn Hydra");
    expect(casts(game, hydra, 0).map((o) => [o.overload === true, o.xCost?.maxX])).toEqual([[false, 4], [true, 4]]);
  });

  it("creature spells' convoke isn't its own, and noncreature spells' is (Eirdu, Caetus)", () => {
    expect(ways("Eirdu, Carrier of Dawn", 2, 5)).toMatchObject({ creature: true, bestowed: false });
    expect(ways("Caetus, Sea Tyrant of Segovia", 2, 5)).toMatchObject({ creature: false, bestowed: true });
  });
});

it("mana for activating abilities pays for cycling, one of them (The Enigma Jewel, rule 702.29a)", () => {
  const { game } = table();
  const jewel = spawn(game, "The Enigma Jewel");
  game.state.objects[jewel].tapped = false;
  const card = toHand(game, "Miscalculation");
  const before = hand(game).length;
  expect(game.canDispatch({ type: "cycle", player: A, card })).toBeNull();
  game.dispatch({ type: "cycle", player: A, card });
  settle(game);
  expect([zone(game, card), hand(game).length, game.state.objects[jewel].tapped]).toEqual(["graveyard", before, true]);
});

it("what mana does for abilities of creatures it doesn't for a creature card in hand, which is none (rule 109.2)", () => {
  const { game } = table();
  lands(game, "Forest", 5);
  // "Spend this mana only to … activate abilities of creatures", and its ruling.
  const castle = spawn(game, "Castle Garenbrig");
  game.state.objects[castle].tapped = false;
  activate(game, castle, 1);
  expect(poolSize(game.state.players[A].manaPool)).toBe(6);
  const cycles = (name: string): string | null => game.canDispatch({ type: "cycle", player: A, card: toHand(game, name) });
  expect(cycles("Barkhide Mauler")).toMatch(/cannot pay/);
  // "As though it were mana of any color to activate abilities of creatures you
  // control": cycling {R} off the Forest left.
  spawn(game, "Agatha's Soul Cauldron");
  expect(cycles("Desert Cerodon")).toMatch(/cannot pay/);
});

it("a permanent without its abilities shows nobody the next card (Courser of Kruphix, Kenrith's Transformation)", () => {
  for (const [name, all] of [["Courser of Kruphix", true], ["Glarb, Calamity's Augur", false]] as const) {
    const { game } = table();
    const seer = spawn(game, name);
    const seen = (viewer: PlayerId): boolean => game.viewFor(viewer).revealedLibraryTop[A] !== null;
    expect([seen(A), seen(B)]).toEqual([true, all]);
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Kenrith's Transformation"), { targets: [ref(seer)] });
    expect([seen(A), seen(B)]).toEqual([false, false]);
    // Nor is the card then drawn one that everybody saw.
    const top = game.state.zones.perPlayer[A].library[0];
    game.debugApplyEffect(A, { kind: "draw", amount: 1 });
    expect(hand(game)).toContain(top);
    expect(game.viewFor(B).objects[top]).toBeUndefined();
  }
});

describe("a card's types off the battlefield are what they are now", () => {
  it("delirium counts them as Tarmogoyf does (Biotransference; Grist, the Hunger Tide)", () => {
    for (const [made, cards] of [
      ["Biotransference", ["Grizzly Bears", "Lightning Bolt", "Divination"]],
      // A creature in every zone but one (its first ability).
      ["Wastes", ["Grist, the Hunger Tide", "Lightning Bolt", "Divination"]],
    ] as const) {
      const { game } = table();
      spawn(game, made);
      const channeler = spawn(game, "Dragon's Rage Channeler");
      const goyf = spawn(game, "Tarmogoyf");
      for (const card of cards) toGraveyard(game, card);
      expect([pt(game, goyf).power, pt(game, channeler).power]).toEqual([4, 3]);
    }
  });

  it("so does the count of six (Omnivorous Flytrap)", () => {
    const { game, a } = table();
    spawn(game, "Biotransference");
    for (const card of ["Grizzly Bears", "Lightning Bolt", "Divination", "Forest", "Glorious Anthem"]) toGraveyard(game, card);
    const bears = spawn(game, "Grizzly Bears");
    pickTargets(a, bears, null);
    enter(game, "Omnivorous Flytrap");
    expect(counters(game, bears)).toBe(4);
  });

  it("and the cards exiled with a permanent (Keen-Eyed Curator, Mirror Golem)", () => {
    const { game, a } = table();
    spawn(game, "Biotransference");
    const curator = spawn(game, "Keen-Eyed Curator");
    lands(game, "Wastes", 6);
    for (const card of ["Grizzly Bears", "Lightning Bolt", "Divination"]) {
      activate(game, curator, 0, { targets: [ref(toGraveyard(game, card))] });
    }
    expect(pt(game, curator)).toEqual({ power: 7, toughness: 7 });
    pickModes(a, 0);
    pickTargets(a, toGraveyard(game, "Hill Giant"));
    const golem = enter(game, "Mirror Golem");
    const rod = spawn(game, "Rod of Ruin");
    const aim = { type: "activate-ability", player: A, source: rod, abilityIndex: 0, targets: [ref(golem)] } as const;
    expect(game.canDispatch(aim)).not.toBeNull();
    expect(game.canDispatch({ ...aim, targets: [ref(curator)] })).toBeNull();
  });

  it("Grist is a creature spell, and a card cast for its bestow cost is none (their rulings)", () => {
    for (const [name, creature] of [["Grist, the Hunger Tide", true], ["Boon Satyr", false]] as const) {
      const { game } = table();
      lands(game, "Bayou", 5);
      lands(game, "Island", 2, B);
      const bears = spawn(game, "Grizzly Bears");
      spawn(game, "Beast Whisperer");
      spawn(game, "Monastery Swiftspear");
      const card = toHand(game, name);
      cast(game, card, { settle: false, ...(creature ? {} : { overload: true, targets: [ref(bears)] }) });
      // "Whenever you cast a creature spell", or prowess's noncreature one: never both.
      const triggered = game.state.zones.shared.stack.slice(1).map((id) => game.state.objects[id].cardName);
      expect(triggered).toEqual([creature ? "Beast Whisperer" : "Monastery Swiftspear"]);
      game.dispatch({ type: "pass-priority", player: A });
      const legal = (counter: string): boolean =>
        game.canDispatch({ type: "cast-spell", player: B, card: toHand(game, counter, B), targets: [ref(card)] }) === null;
      expect([legal("Essence Scatter"), legal("Negate")]).toEqual([creature, !creature]);
    }
  });

  it("so are those of an ability's source, and of the creature cards in a graveyard (Rust, Volo)", () => {
    // "Target activated ability from an artifact source": a creature card's own
    // cycling, under Biotransference.
    for (const artifact of [false, true]) {
      const { game } = table();
      if (artifact) spawn(game, "Biotransference");
      lands(game, "Wastes", 2);
      lands(game, "Forest", 1, B);
      game.dispatch({ type: "cycle", player: A, card: toHand(game, "Barkhide Mauler") });
      const [cycling] = game.state.zones.shared.stack;
      game.dispatch({ type: "pass-priority", player: A });
      const rust = { type: "cast-spell", player: B, card: toHand(game, "Rust", B), targets: [ref(cycling)] } as const;
      expect(game.canDispatch(rust) === null).toBe(artifact);
    }
    // "A creature spell that doesn't share a creature type with … a creature card
    // in your graveyard": Grist is an Insect there.
    const { game } = table();
    spawn(game, "Volo, Guide to Monsters");
    toGraveyard(game, "Grist, the Hunger Tide");
    lands(game, "Swamp", 4);
    cast(game, toHand(game, "Giant Cockroach"));
    expect(named(game, "Giant Cockroach").length).toBe(1);
  });

  it("a creature spell is an enchantment spell under Secret Arcade, for Swan Song too", () => {
    const { game } = table();
    spawn(game, "Secret Arcade");
    lands(game, "Forest", 2);
    lands(game, "Island", 1, B);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, { settle: false });
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Swan Song", B), { player: B, targets: [ref(bears)] });
    expect([zone(game, bears), tokensNamed(game, "2/2 Blue Bird Token", A)]).toEqual(["graveyard", 1]);
  });
});

it("a Role isn't created for a creature that can't be enchanted (Embereth Veteran, Anti-Magic Aura; rule 303.4i)", () => {
  for (const shut of [false, true]) {
    const { game } = table();
    const veteran = spawn(game, "Embereth Veteran");
    const bears = spawn(game, "Grizzly Bears");
    spawn(game, "Eidolon of Blossoms");
    if (shut) game.state.objects[spawn(game, "Anti-Magic Aura")].attachedTo = bears;
    lands(game, "Wastes", 1);
    const before = hand(game).length;
    activate(game, veteran, 0, { targets: [ref(bears)] });
    expect(named(game, "Young Hero Role Token").length).toBe(shut ? 0 : 1);
    // "Whenever an enchantment you control enters, draw a card."
    expect(hand(game).length).toBe(before + (shut ? 0 : 1));
  }
});
