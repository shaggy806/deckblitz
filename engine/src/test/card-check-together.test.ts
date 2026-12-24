/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about what one instruction does to several players or
 * permanents at once, and what hears it: "one or more" goes off once for it
 * (rules 603.2c, 608.2f), and "for the first time" isn't used up by a part.
 */
import { describe, expect, it } from "vitest";

import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A,
  activate,
  attack,
  B,
  C,
  cast,
  controller,
  counters,
  D,
  destroy,
  enter,
  hand,
  keywords,
  lands,
  life,
  loyalty,
  named,
  nextTurn,
  pickModes,
  pickTargets,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  tokensNamed,
  toStep,
  zone,
} from "./harness.js";

/** `by` carries out `spec`, and what it set off settles. */
const apply = (game: Game, by: PlayerId, spec: unknown, targets: readonly (PlayerId | ObjectId)[] = []): void => {
  game.debugApplyEffect(by, spec as never, targets.map(ref));
  settle(game);
};

/** How often `source`'s abilities have triggered. */
const fired = (game: Game, source: ObjectId): number =>
  game
    .eventsOfType("ability-triggered")
    .filter((e) => e.source === source)
    .reduce((n, e) => n + (e.copies ?? 1), 0);

describe("token copies one instruction makes are created together (rules 608.2f, 603.2c)", () => {
  it("Kambal, Profiteering Mayor: its own copies of an opponent's two Goblins drain once", () => {
    // One Goblin: one copy, one drain.
    const one = table();
    spawn(one.game, "Kambal, Profiteering Mayor");
    one.game.debugApplyEffect(B, { kind: "create-token", token: "Goblin Token", count: 1 });
    settle(one.game);
    expect(tokensNamed(one.game, "Goblin Token", A)).toBe(1);
    expect([life(one.game), life(one.game, B)]).toEqual([21, 19]);

    const { game } = table();
    spawn(game, "Kambal, Profiteering Mayor");
    lands(game, "Mountain", 2, B);
    toStep(game, "precombat-main", B);
    cast(game, toHand(game, "Dragon Fodder", B), { player: B });
    expect(tokensNamed(game, "Goblin Token", B)).toBe(2);
    expect(tokensNamed(game, "Goblin Token", A)).toBe(2);
    expect([life(game), life(game, B)]).toEqual([21, 19]);
  });

  it("Second Harvest: a copied Soul Warden sees the copied Soldier enter with it, whichever was there first", () => {
    const gained = (order: "warden first" | "soldier first"): number => {
      const { game } = table();
      lands(game, "Forest", 4);
      const warden = spawn(game, "Soul Warden");
      const soldier = (): void => apply(game, A, { kind: "create-token", token: "Soldier Token", count: 1 });
      const copy = (): void => apply(game, A, { kind: "create-token-copy", of: 0, count: 1 }, [warden]);
      for (const make of order === "warden first" ? [copy, soldier] : [soldier, copy]) make();
      const before = life(game);
      cast(game, toHand(game, "Second Harvest"));
      return life(game) - before;
    };
    // The two Wardens there already see two creatures each, the new one the new Soldier.
    expect(gained("warden first")).toBe(5);
    expect(gained("soldier first")).toBe(5);
  });

  it("Kindred Charge: 'exile them at the beginning of the next end step' is one ability over the copies of both creatures (rule 603.7)", () => {
    const { game, a } = table();
    // "Whenever one or more other creatures you control leave the battlefield without dying, draw a card."
    spawn(game, "Dour Port-Mage");
    spawn(game, "Llanowar Elves");
    spawn(game, "Elvish Mystic");
    lands(game, "Mountain", 6);
    a.chooseCreatureTypeFn = () => "Elf";
    cast(game, toHand(game, "Kindred Charge"));
    expect([tokensNamed(game, "Llanowar Elves", A), tokensNamed(game, "Elvish Mystic", A)]).toEqual([1, 1]);
    const before = hand(game).length;
    nextTurn(game, "upkeep");
    expect([tokensNamed(game, "Llanowar Elves", A), tokensNamed(game, "Elvish Mystic", A)]).toEqual([0, 0]);
    expect(hand(game).length).toBe(before + 1);
  });

  it("Impulsive Pilferer: encore's tokens, one for each opponent, are one creation", () => {
    const { game } = table({ players: 4 });
    const staff = spawn(game, "Staff of the Storyteller"); // "whenever you create one or more creature tokens"
    spawn(game, "Peregrin Took"); // "… those tokens plus an additional Food token are created instead"
    const pilferer = toGraveyard(game, "Impulsive Pilferer");
    lands(game, "Mountain", 4);
    activate(game, pilferer, 0);
    expect(tokensNamed(game, "Impulsive Pilferer", A)).toBe(3);
    expect(counters(game, staff, "story")).toBe(1);
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
  });
});

describe("what an effect does with the token it made, a doubler's additional one has too (Adrix and Nev's ruling)", () => {
  it("Fractal Harness for X = 3 makes two Fractals with three +1/+1 counters each", () => {
    // Fractal Summoning puts them the same way.
    const summoning = table().game;
    spawn(summoning, "Adrix and Nev, Twincasters");
    lands(summoning, "Forest", 5);
    cast(summoning, toHand(summoning, "Fractal Summoning"), { x: 3 });
    expect(named(summoning, "Fractal Token").map((id) => counters(summoning, id))).toEqual([3, 3]);

    const { game } = table();
    spawn(game, "Adrix and Nev, Twincasters");
    lands(game, "Forest", 6);
    cast(game, toHand(game, "Fractal Harness"), { x: 3 });
    expect(named(game, "Fractal Token").map((id) => counters(game, id))).toEqual([3, 3]);
  });

  it("Amzu, Swarm's Hunger; Grist, the Plague Swarm; Determined Iteration: the second token has the counters, or the haste, as well", () => {
    const { game: amzu, a } = table();
    pickModes(a, 0); // "you may create"
    spawn(amzu, "Adrix and Nev, Twincasters");
    spawn(amzu, "Amzu, Swarm's Hunger");
    // The greatest mana value among the cards that left is 4.
    apply(amzu, A, { kind: "exile", target: 0 }, [toGraveyard(amzu, "Hill Giant")]);
    expect(named(amzu, "Insect Token (Black-Green)").map((id) => counters(amzu, id))).toEqual([4, 4]);

    const grist = table().game;
    spawn(grist, "Adrix and Nev, Twincasters");
    const walker = spawn(grist, "Grist, the Plague Swarm");
    toLibrary(grist, "Murder");
    loyalty(grist, walker, 1, { atLeast: 3 });
    expect(named(grist, "Insect Token (Black-Green)").map((id) => counters(grist, id, "deathtouch"))).toEqual([1, 1]);

    const { game } = table();
    spawn(game, "Adrix and Nev, Twincasters");
    spawn(game, "Determined Iteration");
    apply(game, A, { kind: "create-token", token: "Soldier Token", count: 1 });
    const before = named(game, "Soldier Token", A);
    toStep(game, "begin-combat");
    settle(game);
    const populated = named(game, "Soldier Token", A).filter((id) => !before.includes(id));
    expect(populated.map((id) => keywords(game, id).has("haste"))).toEqual([true, true]);
  });

  it("Brimaz, King of Oreskos: both Cats are blocking that creature", () => {
    const { game, a, b } = table();
    spawn(game, "Adrix and Nev, Twincasters", B);
    const brimaz = spawn(game, "Brimaz, King of Oreskos", B);
    const giant = spawn(game, "Hill Giant");
    a.declareAttackersFn = () => [{ attacker: giant, defender: B }];
    b.declareBlockersFn = () => [{ blocker: brimaz, attacker: giant }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.zones.shared.stack.length > 0);
    settle(game);
    expect(named(game, "Cat Soldier Token (Vigilance)", B).map((id) => game.state.objects[id].blocking)).toEqual([giant, giant]);
  });
});

describe("'whenever you create a token' hears the creation, not a permanent entering (rules 111.13, 603.6a)", () => {
  it("Rosie Cotton of South Lane: the token a copied creature spell becomes isn't created (rule 608.3f)", () => {
    const { game, a } = table();
    spawn(game, "Rosie Cotton of South Lane");
    const giant = spawn(game, "Hill Giant");
    lands(game, "Forest", 3);
    lands(game, "Island", 1);
    pickTargets(a, giant);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, { settle: false });
    cast(game, toHand(game, "Double Major"), { targets: [ref(bears)] });
    expect(tokensNamed(game, "Grizzly Bears", A)).toBe(1);
    expect(counters(game, giant)).toBe(0);
  });

  it("Mirkwood Bats: a copy of a permanent spell that becomes a token isn't created", () => {
    const { game } = table();
    const bats = spawn(game, "Mirkwood Bats");
    spawn(game, "Jin-Gitaxias, Progress Tyrant");
    lands(game, "Island", 2);
    cast(game, toHand(game, "Mind Stone"));
    // Jin-Gitaxias copied it: one Mind Stone is a card, the other a token.
    expect(named(game, "Mind Stone", A).length).toBe(2);
    expect(tokensNamed(game, "Mind Stone", A)).toBe(1);
    expect(fired(game, bats)).toBe(0);
    expect(life(game, B)).toBe(20);
  });

  it("Rosie Cotton of South Lane: a creature token created under Torpor Orb triggers it", () => {
    const { game, a } = table();
    spawn(game, "Rosie Cotton of South Lane");
    spawn(game, "Torpor Orb", B);
    const giant = spawn(game, "Hill Giant");
    pickTargets(a, giant);
    apply(game, A, { kind: "create-token", token: "Goblin Token", count: 1 });
    expect(counters(game, giant)).toBe(1);
  });

  it("Rosie Cotton of South Lane: Panharmonicon doesn't double it, as Teysa Karlov doesn't double 'whenever you sacrifice'", () => {
    const { game, a } = table();
    spawn(game, "Rosie Cotton of South Lane");
    spawn(game, "Panharmonicon");
    const giant = spawn(game, "Hill Giant");
    pickTargets(a, giant);
    apply(game, A, { kind: "create-token", token: "Food Token", count: 1 });
    expect(counters(game, giant)).toBe(1);
  });

  it("Staff of the Storyteller: Gandalf the White doubles it for no legendary creature created, as he does what hears one enter", () => {
    const { game } = table();
    const staff = spawn(game, "Staff of the Storyteller");
    const warden = spawn(game, "Soul Warden");
    spawn(game, "Gandalf the White");
    apply(game, A, { kind: "create-token-copy", of: 0, count: 1 }, [spawn(game, "Isamaru, Hound of Konda", B)]);
    expect(fired(game, warden)).toBe(2);
    expect(counters(game, staff, "story")).toBe(1);
  });

  it("every card whose words are \"whenever you create\" a token says so (`created`)", () => {
    const wrong: string[] = [];
    const look = (value: unknown, card: string): void => {
      if (typeof value !== "object" || value === null) return;
      const { trigger, text } = value as { trigger?: { on?: string; created?: boolean }; text?: unknown };
      const says = typeof text === "string" && /\bwhen(ever)? you create\b[^.,]*\btokens?\b/i.test(text);
      if (says && trigger?.on === "enters-battlefield" && trigger.created !== true) wrong.push(card);
      if (trigger?.created === true && !says) wrong.push(`${card}, whose words aren't`);
      for (const inner of Object.values(value)) look(inner, card);
    };
    for (const card of BUILTIN_CARDS) look(card, card.name);
    expect(wrong).toEqual([]);
  });
});

describe("what a flicker returns enters together (rule 603.2c)", () => {
  it("Ingenious Artillerist: two artifacts Ghostly Flicker returns are one trigger, for 2", () => {
    // Torbran, Thane of Red Fell adds 2 to each damage a red source deals an
    // opponent: one trigger for two artifacts is 4, two for one each 6.
    for (const how of ["Open the Vaults", "Ghostly Flicker"]) {
      const { game } = table();
      const artillerist = spawn(game, "Ingenious Artillerist");
      spawn(game, "Torbran, Thane of Red Fell");
      lands(game, "Plains", 6);
      lands(game, "Island", 3);
      const two = ["Sol Ring", "Mind Stone"].map((name) => (how === "Ghostly Flicker" ? spawn(game, name) : toGraveyard(game, name)));
      cast(game, toHand(game, how), how === "Ghostly Flicker" ? { targets: two.map((id) => ref(id)) } : {});
      expect(two.map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
      expect([how, fired(game, artillerist), life(game, B)]).toEqual([how, 1, 16]);
    }
  });
});

describe("damage one source deals to several at once is one event (rules 608.2f, 119.9)", () => {
  it("Marauding Blight-Priest: Inferno Titan's divided damage with lifelink is one life gain", () => {
    const { game, a } = table();
    const priest = spawn(game, "Marauding Blight-Priest");
    spawn(game, "Whip of Erebos"); // creatures you control have lifelink
    const giants = [spawn(game, "Hill Giant", B), spawn(game, "Hill Giant", B), spawn(game, "Hill Giant", B)];
    pickTargets(a, ...giants);
    enter(game, "Inferno Titan"); // 3 damage divided among up to three targets
    expect(life(game, A)).toBe(23);
    expect(fired(game, priest)).toBe(1);
    expect(life(game, B)).toBe(19);
  });
});

describe("counters one instruction puts on several permanents, or of several kinds, are put at once (rules 608.2f, 603.2c)", () => {
  it("Deepglow Skate: two kinds of counters doubled on one permanent are one event for All Will Be One", () => {
    const board = (put: (game: Game) => void): { plus: number; oil: number; triggers: number } => {
      const { game, a } = table();
      // "Whenever you put one or more counters on a permanent or player, this enchantment deals that much damage to target …".
      spawn(game, "All Will Be One");
      const bears = spawn(game, "Grizzly Bears");
      const merchant = spawn(game, "Gray Merchant of Asphodel", B);
      game.state.objects[bears].counters["+1/+1"] = 2;
      game.state.objects[bears].counters.oil = 2;
      let triggers = 0;
      a.chooseTargetsFn = (_view, _source, _specs, legal) => {
        if (legal[0].some((t) => t.kind === "object" && t.object === bears)) return [ref(bears)];
        triggers += 1;
        return [ref(zone(game, merchant) === "battlefield" ? merchant : B)];
      };
      a.chooseProliferateFn = () => [ref(bears)];
      put(game);
      settle(game);
      return { plus: counters(game, bears), oil: counters(game, bears, "oil"), triggers };
    };
    expect(board((game) => game.debugApplyEffect(A, { kind: "proliferate" }, []))).toEqual({ plus: 3, oil: 3, triggers: 1 });
    expect(board((game) => enter(game, "Deepglow Skate"))).toEqual({ plus: 4, oil: 4, triggers: 1 });
  });

  it("Deepglow Skate: doubled on two Heroes, one event for Invisible Woman, Sue Storm", () => {
    const board = (put: (game: Game) => void): { counters: number[]; triggers: number } => {
      const { game, a } = table();
      // "Whenever you put one or more +1/+1 counters on one or more other Heroes you control, you may create …".
      spawn(game, "Invisible Woman, Sue Storm");
      const heroes = [spawn(game, "Spider-Man, Brooklyn Visionary"), spawn(game, "Captain America, First Avenger")];
      for (const hero of heroes) game.state.objects[hero].counters["+1/+1"] = 2;
      let triggers = 0;
      a.chooseModesFn = () => {
        triggers += 1;
        return [0];
      };
      a.chooseProliferateFn = () => heroes.map(ref);
      pickTargets(a, ...heroes);
      put(game);
      settle(game);
      return { counters: heroes.map((hero) => counters(game, hero)), triggers };
    };
    expect(board((game) => game.debugApplyEffect(A, { kind: "proliferate" }, []))).toEqual({ counters: [3, 3], triggers: 1 });
    expect(board((game) => enter(game, "Deepglow Skate"))).toEqual({ counters: [4, 4], triggers: 1 });
  });

  it("Vorel of the Hull Clade: two kinds doubled on one creature are one event (All Will Be One)", () => {
    const { game, a } = table();
    spawn(game, "All Will Be One");
    const merchant = spawn(game, "Gray Merchant of Asphodel", B);
    const vorel = spawn(game, "Vorel of the Hull Clade");
    const bears = spawn(game, "Grizzly Bears");
    game.state.objects[bears].counters["+1/+1"] = 1;
    game.state.objects[bears].counters.oil = 1;
    lands(game, "Forest", 1);
    lands(game, "Island", 1);
    let triggers = 0;
    a.chooseTargetsFn = () => {
      triggers += 1;
      return [ref(merchant)];
    };
    activate(game, vorel, 0, { targets: [ref(bears)] });
    expect([counters(game, bears), counters(game, bears, "oil")]).toEqual([2, 2]);
    expect(triggers).toBe(1);
  });

  it("Forgotten Ancient: the counters moved onto several creatures are put on them at once", () => {
    const wallsAfterMovingOnto = (heroes: 1 | 2): number => {
      const { game, a } = table();
      const ancient = spawn(game, "Forgotten Ancient", A);
      spawn(game, "Invisible Woman, Sue Storm", A);
      const onto = [spawn(game, "Brave Brawler", A), spawn(game, "Brave Brawler", A)].slice(0, heroes);
      game.state.objects[ancient].counters["+1/+1"] = 4;
      let asked = 0;
      a.choosePermanentsFn = () => {
        const next = onto[asked];
        asked += 1;
        return next === undefined ? [] : [next];
      };
      a.chooseNumberFn = () => 2;
      pickModes(a, 0); // Invisible Woman's "you may create a Wall"
      toStep(game, "draw", A);
      for (const hero of onto) expect(counters(game, hero)).toBe(2);
      return tokensNamed(game, "Wall Token (The Fantastic Four)", A);
    };
    expect(wallsAfterMovingOnto(1)).toBe(1);
    expect(wallsAfterMovingOnto(2)).toBe(1);
  });

  it("Aetherborn Marauder: the counters moved from two creatures are put on it at once, Hardened Scales adding one", () => {
    const { game, a } = table();
    spawn(game, "Hardened Scales");
    const givers = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    for (const id of givers) game.state.objects[id].counters["+1/+1"] = 1;
    let asked = 0;
    a.choosePermanentsFn = () => {
      const next = givers[asked];
      asked += 1;
      return next === undefined ? [] : [next];
    };
    a.chooseNumberFn = () => 1;
    const marauder = enter(game, "Aetherborn Marauder");
    expect(givers.map((id) => counters(game, id))).toEqual([0, 0]);
    expect(counters(game, marauder)).toBe(3);
  });

  it("Thrive, and counters distributed among creatures as it resolves: one event for Invisible Woman, Sue Storm", () => {
    const board = (put: (game: Game, a: ReturnType<typeof table>["a"], heroes: ObjectId[]) => void): { counters: number[]; triggers: number } => {
      const { game, a } = table();
      const woman = spawn(game, "Invisible Woman, Sue Storm");
      const heroes = [spawn(game, "Spider-Man, Brooklyn Visionary"), spawn(game, "Captain America, First Avenger")];
      put(game, a, heroes);
      settle(game);
      return { counters: heroes.map((hero) => counters(game, hero)), triggers: fired(game, woman) };
    };
    const thrive = board((game, _a, heroes) => {
      lands(game, "Forest", 3);
      cast(game, toHand(game, "Thrive"), { x: 2, targets: heroes.map(ref) });
    });
    expect(thrive).toEqual({ counters: [1, 1], triggers: 1 });
    const distributed = board((game, a, heroes) => {
      a.choosePermanentsFn = () => heroes;
      a.chooseNumberFn = () => 1;
      apply(game, A, { kind: "counters-distributed", counter: "+1/+1", total: 2, filter: { type: "creature", controlledBy: "you" } });
    });
    expect(distributed).toEqual({ counters: [1, 1], triggers: 1 });
  });
});

describe("tokens several players create for one instruction enter together (rule 608.2f)", () => {
  it("Skyclave Apparition: 'each of those players creates a token' (its ruling): Kambal, Profiteering Mayor copies both", () => {
    const { game, a } = table({ players: 3 });
    const doubler = spawn(game, "Panharmonicon");
    const exiled = [spawn(game, "Hill Giant", B), spawn(game, "Grizzly Bears", C)];
    let n = 0;
    a.chooseTargetsFn = () => [ref(exiled[n++])];
    const apparition = enter(game, "Skyclave Apparition");
    expect(exiled.map((id) => zone(game, id))).toEqual(["exile", "exile"]);
    destroy(game, doubler);
    // "Whenever one or more tokens your opponents control enter, for each of them, create a tapped token that's a copy of it. This ability
    // triggers only once each turn."
    spawn(game, "Kambal, Profiteering Mayor");
    destroy(game, apparition);
    const illusions = (player: typeof A): number => tokensNamed(game, "Illusion Token (Skyclave Apparition)", player);
    expect([illusions(B), illusions(C)]).toEqual([1, 1]);
    expect(illusions(A)).toBe(2);
  });

  it("Endless Foot Assault: 'for each opponent, create a token', all at once as Adeline's are", () => {
    const gained = (attacker: string): string => {
      const { game, a } = table({ players: 4 });
      // "Whenever one or more tokens you control enter, each opponent loses 1 life and you gain 1 life."
      spawn(game, "Kambal, Profiteering Mayor");
      spawn(game, attacker);
      attack(game, a, [spawn(game, "Grizzly Bears")]);
      return `${attacker}: ${life(game, A) - 20}`;
    };
    expect(gained("Adeline, Resplendent Cathar")).toBe("Adeline, Resplendent Cathar: 1");
    expect(gained("Endless Foot Assault")).toBe("Endless Foot Assault: 1");
  });

  // "For each permanent put into a graveyard this way, its controller creates …": one event over all the players,
  // so Kambal's "whenever one or more tokens your opponents control enter, for each of them, create a tapped token
  // that's a copy of it", once each turn, sees all three.
  it("Terastodon: the Elephants of several players enter together", () => {
    const { game, a } = table({ players: 4 });
    spawn(game, "Kambal, Profiteering Mayor");
    const rings = [B, C, D].map((player) => spawn(game, "Sol Ring", player));
    pickModes(a, 0);
    pickTargets(a, ...rings);
    enter(game, "Terastodon");
    expect([B, C, D].map((player) => tokensNamed(game, "Elephant Token", player))).toEqual([1, 1, 1]);
    expect(tokensNamed(game, "Elephant Token", A)).toBe(3);
  });

  it("Adeline, Resplendent Cathar: 'for each opponent' is one creation, which Jinnie Fay or Moonlit Meditation is asked about once and takes whole", () => {
    const made = (replacer: "Jinnie Fay, Jetmir's Second" | "Moonlit Meditation", answer: number): { asked: number; tokens: string[] } => {
      const { game, a } = table({ players: 4 });
      const bears = spawn(game, "Grizzly Bears");
      const by = spawn(game, replacer);
      if (replacer === "Moonlit Meditation") game.debugApplyEffect(A, { kind: "attach", target: 0 }, [ref(bears)], { source: by });
      spawn(game, "Adeline, Resplendent Cathar");
      let asked = 0;
      a.chooseModesFn = () => {
        asked += 1;
        return [answer];
      };
      attack(game, a, [bears]);
      const tokens = game.battlefield.filter((id) => game.state.objects[id].isToken).map((id) => game.state.objects[id].cardName);
      return { asked, tokens };
    };
    const three = (name: string): string[] => [name, name, name];
    expect(made("Jinnie Fay, Jetmir's Second", 0)).toEqual({ asked: 1, tokens: three("Human Token") });
    expect(made("Jinnie Fay, Jetmir's Second", 1)).toEqual({ asked: 1, tokens: three("2/2 Green Cat Token (Haste)") });
    expect(made("Moonlit Meditation", 1)).toEqual({ asked: 1, tokens: three("Grizzly Bears") });
  });

  it("Oversimplify: each player's Fractal enters 0/0, its counters put on it after (Garruk's Uprising)", () => {
    const { game } = table({ players: 3 });
    // "Whenever a creature you control with power 4 or greater enters, draw a card."
    const uprising = spawn(game, "Garruk's Uprising");
    for (const player of [A, B, C]) spawn(game, "Gigantosaurus", player);
    lands(game, "Forest", 3);
    lands(game, "Island", 2);
    cast(game, toHand(game, "Oversimplify"));
    expect([A, B, C].map((player) => named(game, "Fractal Token", player).map((id) => counters(game, id)))).toEqual([[10], [10], [10]]);
    expect(fired(game, uprising)).toBe(0);
  });
});

describe("what one instruction does to each of several is one event, whether or not its card says so (rule 608.2f)", () => {
  it("Thornbow Archer: 'each opponent who doesn't control an Elf loses 1 life' is one loss for Ob Nixilis, Captive Kingpin", () => {
    const { game, a } = table({ players: 4 });
    // "Whenever one or more opponents each lose exactly 1 life, put a +1/+1 counter on Ob Nixilis."
    const nixilis = spawn(game, "Ob Nixilis, Captive Kingpin");
    const archer = spawn(game, "Thornbow Archer");
    a.declareAttackersFn = () => [{ attacker: archer, defender: B }];
    // Before the Archer's own damage.
    game.advanceUntil((s) => s.turn.step === "declare-blockers");
    expect([B, C, D].map((player) => life(game, player))).toEqual([19, 19, 19]);
    expect(counters(game, nixilis)).toBe(1);
  });

  it("Waylay: 'exile them' takes the three Knights together (Dour Port-Mage)", () => {
    const { game } = table();
    spawn(game, "Dour Port-Mage");
    lands(game, "Plains", 3);
    cast(game, toHand(game, "Waylay"));
    expect(tokensNamed(game, "2/2 White Knight Token", A)).toBe(3);
    const before = hand(game).length;
    nextTurn(game, "upkeep");
    expect(tokensNamed(game, "2/2 White Knight Token", A)).toBe(0);
    expect(hand(game).length).toBe(before + 1);
  });
});

describe("'create a Clue token and a Food token', 'put a +1/+1 counter on it and a +1/+1 counter on this': one instruction each", () => {
  it("Triplicate Titan's three Golems are one entry for Kambal, Profiteering Mayor", () => {
    const { game } = table();
    spawn(game, "Kambal, Profiteering Mayor");
    destroy(game, spawn(game, "Triplicate Titan"));
    expect(["Golem Flying Token", "Golem Vigilance Token", "Golem Trample Token"].map((name) => tokensNamed(game, name, A))).toEqual([1, 1, 1]);
    expect([life(game), life(game, B)]).toEqual([21, 19]);
  });

  it("Jinnie Fay is asked about the three of them once, and takes them all", () => {
    for (const card of ["Triplicate Titan", "Bestial Menace"]) {
      const { game, a } = table();
      spawn(game, "Jinnie Fay, Jetmir's Second");
      let asked = 0;
      a.chooseModesFn = () => {
        asked += 1;
        return [1];
      };
      if (card === "Triplicate Titan") destroy(game, spawn(game, card));
      else {
        lands(game, "Forest", 5);
        cast(game, toHand(game, card));
      }
      expect([card, asked, tokensNamed(game, "2/2 Green Cat Token (Haste)", A)]).toEqual([card, 1, 3]);
    }
  });

  it("Hate Mirage's two copies enter together, and are exiled together", () => {
    const { game } = table();
    spawn(game, "Kambal, Profiteering Mayor");
    spawn(game, "Dour Port-Mage");
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Hate Mirage"), { targets: ["Hill Giant", "Grizzly Bears"].map((name) => ref(spawn(game, name, B))) });
    expect([tokensNamed(game, "Hill Giant", A), tokensNamed(game, "Grizzly Bears", A), life(game)]).toEqual([1, 1, 21]);
    const before = hand(game).length;
    nextTurn(game, "upkeep");
    expect(tokensNamed(game, "Hill Giant", A) + tokensNamed(game, "Grizzly Bears", A)).toBe(0);
    expect(hand(game).length).toBe(before + 1);
  });

  it("every card that says so in one sentence does it at once (`simultaneous`, `together`)", () => {
    const wrong: string[] = [];
    /** The steps of a `sequence`, each with whether it is done with the one before it. */
    const look = (value: unknown, card: string, said: string): void => {
      if (typeof value !== "object" || value === null) return;
      const node = value as { kind?: string; effects?: readonly { kind: string; investigate?: boolean }[]; simultaneous?: boolean; together?: boolean; text?: unknown };
      const text = typeof node.text === "string" ? node.text : said;
      const beside = (kinds: readonly string[]): boolean =>
        (node.effects ?? []).some((step, n, all) => n > 0 && kinds.includes(step.kind) && kinds.includes(all[n - 1].kind) && step.investigate !== true);
      if (node.kind === "sequence" && node.simultaneous !== true) {
        // "create a Clue token, a Food token, and a Treasure token", in no other words between them.
        if (beside(["create-token"]) && /\bcreates? (?:an?|\w+) [^.]*?tokens?(?: with [^.]*?)?,? and (?:an?|two|three) [^.]*? tokens?\b/i.test(text.replace(/"[^"]*"/g, "")) && !/tokens? and create/i.test(text)) wrong.push(card);
        // "put a +1/+1 counter on that creature and a plan counter on this enchantment".
        if (node.together !== true && beside(["add-counter", "add-counter-all"]) && /\bputs? (?:an?|two|three|four|five) [^.]*?counters?(?: on [^.]*?)?,? and (?:an?|two|three|four|five) [^.]*?counters?\b/i.test(text)) wrong.push(card);
      }
      for (const inner of Object.values(value)) look(inner, card, text);
    };
    for (const card of BUILTIN_CARDS) look(card, card.name, "");
    expect(wrong).toEqual([]);
  });
});

describe("what one sentence moves, moves together (rules 608.2f, 603.10a)", () => {
  it("Wizard Mentor returns itself and the other creature at once (Dour Port-Mage)", () => {
    const { game } = table();
    spawn(game, "Dour Port-Mage");
    const mentor = spawn(game, "Wizard Mentor");
    const bears = spawn(game, "Grizzly Bears");
    const before = hand(game).length;
    activate(game, mentor, 0, { targets: [ref(bears)] });
    // The two of them, and the one card drawn.
    expect(hand(game).length).toBe(before + 3);
  });
});

describe("investigating several times is done one at a time (Tamiyo Meets the Story Circle's ruling)", () => {
  it("Confirm Suspicions: three Clues, three entries for Kambal, Profiteering Mayor", () => {
    const { game } = table();
    spawn(game, "Kambal, Profiteering Mayor");
    apply(game, A, { kind: "create-token", token: "Clue Token", investigate: true, count: 3 });
    expect(tokensNamed(game, "Clue Token", A)).toBe(3);
    expect([life(game), life(game, B)]).toEqual([23, 17]);
    expect(game.eventsOfType("investigated").length).toBe(3);
  });
});

describe("'one or more …' that triggers once each turn is caused by every one of them (rule 603.2d)", () => {
  // Gandalf the White: "If a legendary permanent or an artifact entering or
  // leaving the battlefield causes a triggered ability of a permanent you
  // control to trigger, that ability triggers an additional time."
  it("Morbid Opportunist: Gandalf doubles it for the legendary creature among the dead, whichever is announced first", () => {
    for (const dead of [["Isamaru, Hound of Konda", "Grizzly Bears"], ["Grizzly Bears", "Isamaru, Hound of Konda"]]) {
      const { game } = table();
      const opportunist = spawn(game, "Morbid Opportunist");
      spawn(game, "Gandalf the White");
      lands(game, "Swamp", 9);
      for (const name of dead) spawn(game, name, B);
      cast(game, toHand(game, "Plague Wind"));
      expect([dead, fired(game, opportunist)]).toEqual([dead, 2]);
    }
  });

  for (const [watcher, plain, legend] of [
    ["Welcoming Vampire", "Grizzly Bears", "Isamaru, Hound of Konda"],
    ["Enduring Innocence", "Grizzly Bears", "Isamaru, Hound of Konda"],
    ["Elvish Warmaster", "Llanowar Elves", "Marwyn, the Nurturer"],
  ]) {
    it(`${watcher}: Gandalf doubles it for the legendary creature among those that enter, whichever is announced first`, () => {
      for (const back of [[legend, plain], [plain, legend]]) {
        const { game } = table();
        const id = spawn(game, watcher);
        spawn(game, "Gandalf the White");
        lands(game, "Swamp", 9);
        for (const name of back) toGraveyard(game, name);
        cast(game, toHand(game, "Rise of the Dark Realms"));
        expect([back, fired(game, id)]).toEqual([back, 2]);
      }
    });
  }

  it("Sally Sparrow: caused by the creatures that left and no other permanent, and by their dying (Teysa Karlov's ruling)", () => {
    const investigated = (doubler: string, how: "exile" | "destroy", names: readonly string[]): number => {
      const { game } = table();
      const sally = spawn(game, "Sally Sparrow");
      spawn(game, doubler);
      const leaving = names.map((name) => spawn(game, name));
      const each = how === "exile" ? { kind: "exile", target: 0 } : { kind: "destroy", target: 0 };
      apply(game, A, { kind: "for-each-target", from: 0, effect: each, simultaneous: true }, leaving);
      return fired(game, sally);
    };
    expect(investigated("Gandalf the White", "exile", ["Grizzly Bears", "Isamaru, Hound of Konda"])).toBe(2);
    // The Sol Ring left with the Bears, and wasn't among what Sally saw leave.
    expect(investigated("Gandalf the White", "exile", ["Sol Ring", "Grizzly Bears"])).toBe(1);
    expect(investigated("Teysa Karlov", "destroy", ["Grizzly Bears", "Hill Giant"])).toBe(2);
    expect(investigated("Teysa Karlov", "exile", ["Grizzly Bears", "Hill Giant"])).toBe(1);
  });

  it("Panharmonicon doubles Welcoming Vampire once for two small creatures", () => {
    const { game } = table();
    const vampire = spawn(game, "Welcoming Vampire");
    spawn(game, "Panharmonicon");
    lands(game, "Swamp", 9);
    for (const name of ["Grizzly Bears", "Llanowar Elves"]) toGraveyard(game, name);
    cast(game, toHand(game, "Rise of the Dark Realms"));
    expect(fired(game, vampire)).toBe(2);
  });

  it("every 'whenever one or more … die, enter or leave the battlefield' is `batched`, once each turn or not", () => {
    const wrong: string[] = [];
    const look = (value: unknown, card: string): void => {
      if (typeof value !== "object" || value === null) return;
      const { trigger, text } = value as { trigger?: { on?: string; batched?: boolean; who?: string }; text?: unknown };
      const event = typeof text === "string" ? /^(?:.* — )?Whenever one or more [^,]*? (die|enter|leave the battlefield|are put into a graveyard from the battlefield|are returned to hand)\b/.exec(text) : null;
      if (event !== null && ["dies", "enters-battlefield", "leaves-battlefield"].includes(trigger?.on ?? "") && trigger?.batched !== true) wrong.push(card);
      for (const inner of Object.values(value)) look(inner, card);
    };
    for (const card of BUILTIN_CARDS) look(card, card.name);
    expect(wrong).toEqual([]);
  });
});

describe("a creature that leaves the game with its owner leaves the battlefield without dying (rule 603.6c)", () => {
  it("Dour Port-Mage draws for the one you controlled", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Dour Port-Mage");
    lands(game, "Island", 8);
    const [giant, bears] = [spawn(game, "Hill Giant", B), spawn(game, "Grizzly Bears", B)];
    for (const id of [giant, bears]) cast(game, toHand(game, "Control Magic"), { targets: [ref(id)] });
    expect([controller(game, giant), controller(game, bears)]).toEqual([A, A]);
    // Exiled, a stolen creature draws the card.
    const before = hand(game).length;
    apply(game, A, { kind: "exile", target: 0 }, [giant]);
    expect(hand(game).length).toBe(before + 1);
    // Bob leaves the game, and his Bears with him.
    game.concede(B);
    settle(game);
    expect(hand(game).length).toBe(before + 2);
  });

  it("every card that says 'leaves the battlefield without dying' names all the places there are but a graveyard", () => {
    const wrong: string[] = [];
    const look = (value: unknown, card: string): void => {
      if (typeof value !== "object" || value === null) return;
      const { trigger, text } = value as { trigger?: { on?: string; to?: readonly string[] }; text?: unknown };
      if (trigger?.on === "leaves-battlefield" && typeof text === "string" && /leaves? the battlefield without dying/.test(text)) {
        if ([...(trigger.to ?? [])].sort().join() !== "command,exile,hand,library") wrong.push(card);
      }
      for (const inner of Object.values(value)) look(inner, card);
    };
    for (const card of BUILTIN_CARDS) look(card, card.name);
    expect(wrong).toEqual([]);
  });
});
