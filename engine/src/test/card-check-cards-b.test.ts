import { describe, expect, it } from "vitest";

import { isDeckableCard } from "../cards/classify.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import { evolve } from "../cards/helpers.js";
import { createDefaultRegistry } from "../cards/registry.js";
import type { ScriptedController } from "../controller.js";
import { validateCommanderDeck } from "../deck-validation.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { nameOf } from "../state.js";
import {
  A,
  B,
  C,
  activate,
  attack,
  cast,
  controller,
  counters,
  destroy,
  enter,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickFromZone,
  pickModes,
  pickTargets,
  pt,
  quiet,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  types,
  zone,
  type Table,
} from "./harness.js";

/**
 * Faults in the shared helpers and words that write many cards, found when the
 * most played cards were read against their official text and rulings
 * (2026-12-23).
 */

describe("the lands that say 'When this land enters, sacrifice it. When you do, search …'", () => {
  const CYCLE = ["Brokers Hideout", "Cabaretti Courtyard", "Maestros Theater", "Obscura Storefront", "Riveteers Overlook"];

  /** `name` enters under alice and its enters trigger resolves: stopped at her
   * first question or priority after the sacrifice. */
  const sacrificed = (name: string): Table & { land: ObjectId } => {
    const t = table({ deck: "Plains" });
    const land = enter(t.game, name, A, { settle: false });
    t.game.advanceUntil((s) => zone(t.game, land) === "graveyard" && (s.awaiting !== null || s.priority.holder === A));
    return { ...t, land };
  };

  it("the search is an ability of its own on the stack, to answer (rule 603.12)", () => {
    for (const name of CYCLE) {
      const { game } = sacrificed(name);
      expect(game.state.awaiting, `${name} searches while its enters trigger is still resolving`).toBeNull();
      expect(game.state.zones.shared.stack).toHaveLength(1);
      expect(life(game)).toBe(20);
    }
  });

  it("the search waits for The Gitrog Monster's draw, if its controller orders them so (rule 603.3b)", () => {
    const { game, a } = table({ deck: "Plains" });
    spawn(game, "The Gitrog Monster"); // "Whenever one or more land cards are put into your graveyard from anywhere, draw a card."
    const ring = toLibrary(game, "Sol Ring");
    game.setOrdersOwnTriggers(A, true);
    // The first of the list resolves first.
    a.orderTriggersFn = (_view, triggers) =>
      triggers.map((_, i) => i).sort((x, y) => Number(triggers[y].cardName === "The Gitrog Monster") - Number(triggers[x].cardName === "The Gitrog Monster"));
    a.chooseFromZoneFn = (_view, eligible) => eligible.slice(0, 1);
    enter(game, "Cabaretti Courtyard");
    expect(named(game, "Plains")).toHaveLength(1);
    expect(zone(game, ring)).toBe("hand");
  });

  it("no card does what its 'When you do' says in the same resolution", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      [...(def.triggered ?? []), ...(def.activated ?? [])].flatMap((ability) => {
        const text = (ability.text ?? "").replace(/\([^)]*\)/g, "");
        // Exerting is no part of a resolution: its "when you do" is the
        // triggered ability itself (rule 701.43d).
        if (!/[a-z.,] When (you|they) do,/.test(text) || /\bexert\b/.test(text)) return [];
        return JSON.stringify(ability).includes('"reflexive-trigger"') ? [] : [def.name];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

describe("a land token with a basic land type taps for its colour (rule 305.6)", () => {
  it("the Everywhere token does once Overlord of the Hauntwoods has left, and Horizon of Progress reads all five from it", () => {
    const { game } = table();
    const offers = (source: ObjectId): string[] =>
      game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === source && o.abilityIndex < 5 ? [...(o.manaColors ?? [o.text])] : []));
    lands(game, "Forest", 5);
    const overlord = toHand(game, "Overlord of the Hauntwoods");
    cast(game, overlord);
    nextTurn(game);
    nextTurn(game);
    const [everywhere] = named(game, "Everywhere Token", A);
    const horizon = spawn(game, "Horizon of Progress"); // "{T}, Pay 1 life: Add one mana of any type that a land you control could produce."
    expect(game.state.objects[everywhere].tapped).toBe(false);
    const beside = [offers(everywhere), offers(horizon)];
    destroy(game, overlord);
    expect([zone(game, overlord), zone(game, everywhere)]).toEqual(["graveyard", "battlefield"]);
    expect([offers(everywhere), offers(horizon)]).toEqual(beside);
    activate(game, everywhere, 4);
    expect(game.state.players[A].manaPool.map((unit) => unit.type)).toEqual(["G"]);
  });
});

describe("earthbend: 'when it dies or is exiled, return it to the battlefield tapped under your control' (rule 701.66a)", () => {
  /** Bob's Forest, which alice controls for good (Agent of Treachery), and
   * three Forests of her own to pay with. */
  const stolen = (): Table & { land: ObjectId } => {
    const t = table();
    const land = spawn(t.game, "Forest", B);
    lands(t.game, "Forest", 3);
    pickTargets(t.a, land);
    enter(t.game, "Agent of Treachery"); // "When this creature enters, gain control of target permanent."
    expect(controller(t.game, land)).toBe(A);
    return { ...t, land };
  };
  const expectHers = (game: Game, land: ObjectId): void => {
    expect(zone(game, land)).toBe("battlefield");
    expect([controller(game, land), game.state.objects[land].tapped]).toEqual([A, true]);
  };

  it("Badgermole Cub: another player's land comes back to the one who earthbent it as it dies", () => {
    const { game, land } = stolen();
    enter(game, "Badgermole Cub");
    destroy(game, land);
    expectHers(game, land);
  });

  it("Ba Sing Se: and as it's exiled", () => {
    const { game, land } = stolen();
    activate(game, spawn(game, "Ba Sing Se"), 1, { targets: [ref(land)] });
    lands(game, "Plains", 1, B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Swords to Plowshares", B), { player: B, targets: [ref(land)] });
    expectHers(game, land);
  });

  it("Toph, the First Metalbender: a stolen artifact she makes a land too", () => {
    const t = table();
    const { game, a } = t;
    const mind = spawn(game, "Mind Stone", B);
    pickTargets(a, mind);
    enter(game, "Agent of Treachery");
    spawn(game, "Toph, the First Metalbender");
    toStep(game, "end");
    settle(game);
    expect(pt(game, mind)).toEqual({ power: 2, toughness: 2 });
    destroy(game, mind);
    expectHers(game, mind);
  });
});

describe("'… onto a second target creature' names two different ones (Daghatar the Adamant's ruling)", () => {
  it("Nesting Grounds can't move a counter from a permanent onto itself", () => {
    const { game } = table();
    const grounds = spawn(game, "Nesting Grounds");
    lands(game, "Wastes", 1);
    const [bears, other] = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears", B)];
    game.state.objects[bears].counters = { "+1/+1": 1 };
    const move = (to: ObjectId) =>
      game.canDispatch({ type: "activate-ability", player: A, source: grounds, abilityIndex: 1, targets: [ref(bears), ref(to)] });
    expect(move(bears)).not.toBeNull();
    expect(move(other)).toBeNull();
    activate(game, grounds, 1, { targets: [ref(bears), ref(other)] });
    expect([counters(game, bears), counters(game, other)]).toEqual([0, 1]);
  });

  it("no card takes its first target again as the second or the third", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      [...(def.triggered ?? []), ...(def.activated ?? []), { text: def.text, targets: def.targets ?? [] }].flatMap(({ text, targets }) => {
        const more = targets.length < 2 ? 0 : (text?.match(/\ba (second|third) target\b/g) ?? []).length;
        const apart = targets.filter((t) => typeof t === "object" && t.kind === "other").length;
        return apart < more ? [def.name] : [];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

describe("one face of a card is no card of its own (rules 709.4, 712.3, 715.2c)", () => {
  const registry = createDefaultRegistry();

  it("every face says the faces its card says", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      (def.faces ?? []).filter((face) => JSON.stringify(registry.get(face).faces) !== JSON.stringify(def.faces)),
    );
    expect(wrong).toEqual([]);
  });

  it("an Adventure is the other half of its card, a land's too", () => {
    const wrong = BUILTIN_CARDS.filter((def) => def.subtypes.includes("Adventure") && (def.adventure !== true || isDeckableCard(def)));
    expect(wrong.map((def) => def.name)).toEqual([]);
  });

  it("Reactor Raid isn't a card to put in a deck beside Midgar, City of Mako", () => {
    const problems = (card: string): readonly string[] =>
      validateCommanderDeck({ commanders: ["Yawgmoth, Thran Physician"], cards: ["Midgar, City of Mako", card, ...Array<string>(97).fill("Swamp")] }, registry).violations;
    expect(problems("Swamp")).toEqual([]);
    expect(problems("Reactor Raid")).toEqual([expect.stringContaining("Midgar, City of Mako")]);
  });
});

describe("evolve: no creature has greater power or toughness than a noncreature permanent (rule 702.100c)", () => {
  /** `name` comes back as Myrkul's token, an enchantment and no creature, evolve and all; then a 6/6 enters. */
  const asEnchantment = (name: string): Table & { copy: ObjectId } => {
    const t = table();
    const { game, a } = t;
    spawn(game, "Myrkul, Lord of Bones"); // "… you may exile it. If you do, create a token that's a copy of that card, except it's an enchantment and loses all other card types."
    const creature = spawn(game, name);
    pickModes(a, 0);
    destroy(game, creature);
    const [copy] = named(game, name, A);
    expect(types(game, copy)).toEqual(["enchantment"]);
    enter(game, "Colossal Dreadmaw");
    return { ...t, copy };
  };

  it("Gyre Sage and Fathom Mage as Myrkul's enchantments don't evolve", () => {
    for (const name of ["Gyre Sage", "Fathom Mage", "Experiment One"]) {
      const { game, copy } = asEnchantment(name);
      expect(counters(game, copy), name).toBe(0);
    }
  });

  it("nor one that stops being a creature before the ability resolves (rule 603.4)", () => {
    const evolved = (inResponse: boolean): number => {
      const { game } = table();
      const sage = spawn(game, "Gyre Sage");
      enter(game, "Colossal Dreadmaw", A, { settle: false });
      expect(game.state.zones.shared.stack).toHaveLength(1);
      if (inResponse) game.debugApplyEffect(A, { kind: "become", target: 0, setTypes: ["enchantment"], duration: "end-of-turn" }, [ref(sage)]);
      settle(game);
      return counters(game, sage);
    };
    expect(evolved(false)).toBe(1);
    expect(evolved(true)).toBe(0);
  });

  it("every card that has evolve has this one", () => {
    const wrong = BUILTIN_CARDS.filter((def) =>
      (def.triggered ?? []).some((ability) => /^Evolve\b/.test(ability.text ?? "") && JSON.stringify(ability) !== JSON.stringify(evolve())),
    );
    expect(wrong.map((def) => def.name)).toEqual([]);
  });
});

describe("'the same is true for … trample' shares trample over planeswalkers too, as itself (rules 702.1c, 702.19c)", () => {
  // Thrasta, Tempest's Roar: "Trample, haste / Trample over planeswalkers".
  const BOTH = ["trample", "trample-over-planeswalkers"];
  const of = (game: Game, id: ObjectId): string[] => BOTH.filter((keyword) => keywords(game, id).has(keyword));

  it("Odric, Lunarch Marshal at the beginning of combat, and Thunderous Orator as it attacks", () => {
    const { game } = table({ step: "upkeep" });
    spawn(game, "Odric, Lunarch Marshal");
    const thrasta = spawn(game, "Thrasta, Tempest's Roar");
    const bears = spawn(game, "Grizzly Bears");
    toStep(game, "begin-combat");
    settle(game);
    expect(of(game, bears)).toEqual(BOTH);
    game.debugMove(thrasta, "graveyard");
    nextTurn(game);
    nextTurn(game);
    toStep(game, "begin-combat");
    settle(game);
    expect(of(game, bears)).toEqual([]);

    const { game: other, a: attacker } = table();
    spawn(other, "Thrasta, Tempest's Roar");
    const orator = spawn(other, "Thunderous Orator");
    attacker.declareAttackersFn = () => [{ attacker: orator, defender: B }];
    other.advanceUntil((s) => s.turn.step === "declare-attackers" && quiet(s) && s.priority.holder === A);
    expect(of(other, orator)).toEqual(BOTH);
  });

  it("Cairn Wanderer and Escaped Shapeshifter, for as long as a card or a creature has it", () => {
    const { game } = table();
    const wanderer = spawn(game, "Cairn Wanderer"); // "As long as a creature card with flying is in a graveyard, …"
    const shapeshifter = spawn(game, "Escaped Shapeshifter"); // "As long as an opponent controls a creature with flying …"
    const thrasta = spawn(game, "Thrasta, Tempest's Roar", B);
    expect([of(game, wanderer), of(game, shapeshifter)]).toEqual([[], BOTH]);
    destroy(game, thrasta);
    expect([of(game, wanderer), of(game, shapeshifter)]).toEqual([BOTH, []]);
  });

  it("Indominus Rex, Alpha and Kathril, Aspect Warper: a counter of each kind (rule 122.1b)", () => {
    const { game, a } = table();
    const thrasta = toHand(game, "Thrasta, Tempest's Roar");
    lands(game, "Forest", 3);
    lands(game, "Swamp", 2);
    a.chooseFromZoneFn = (_view, eligible) => eligible.filter((id) => id === thrasta);
    const rex = toHand(game, "Indominus Rex, Alpha");
    cast(game, rex);
    expect(zone(game, thrasta)).toBe("graveyard");
    expect(BOTH.map((kind) => counters(game, rex, kind))).toEqual([1, 1]);
    expect(of(game, rex)).toEqual(BOTH);

    a.choosePermanentsFn = (_view, eligible) => eligible.slice(-1);
    const bears = spawn(game, "Grizzly Bears");
    const kathril = enter(game, "Kathril, Aspect Warper");
    const put = (id: ObjectId): number => BOTH.reduce((n, kind) => n + counters(game, id, kind), 0);
    expect(put(rex) + put(bears) + put(kathril)).toBe(4);
  });
});

describe("counters that can't be put on a permanent are no option to choose (rule 608.2d, Solemnity's ruling)", () => {
  /** What `name`'s enters trigger asks alice as it resolves, taking the first option each time, and what comes of it. */
  const entering = (name: string, opts: { solemnity?: boolean; gone?: boolean } = {}): { asked: number; counters: number; tokens: number } => {
    const { game, a } = table();
    if (opts.solemnity === true) spawn(game, "Solemnity"); // "Counters can't be put on artifacts, creatures, enchantments, or lands."
    let asked = 0;
    a.chooseModesFn = () => {
      asked += 1;
      return [0];
    };
    const creature = enter(game, name, A, { settle: false });
    if (opts.gone === true) game.debugMove(creature, "hand");
    settle(game);
    return { asked, counters: counters(game, creature), tokens: game.battlefield.filter((id) => game.state.objects[id].isToken).length };
  };

  it("fabricate makes the Servos (its ruling; rule 702.123a)", () => {
    for (const [name, n] of [["Marionette Master", 3], ["Marionette Apprentice", 1], ["Angel of Invention", 2], ["Weaponcraft Enthusiast", 2]] as const) {
      expect(entering(name), name).toEqual({ asked: 1, counters: n, tokens: 0 });
      expect(entering(name, { solemnity: true }), name).toEqual({ asked: 0, counters: 0, tokens: n });
      expect(entering(name, { gone: true }), name).toEqual({ asked: 0, counters: 0, tokens: n });
    }
  });

  it("endure makes the Spirit (rule 701.63a)", () => {
    expect(entering("Dusyut Earthcarver")).toEqual({ asked: 1, counters: 3, tokens: 0 });
    expect(entering("Dusyut Earthcarver", { solemnity: true })).toEqual({ asked: 0, counters: 0, tokens: 1 });
  });

  it("but 'you may pay {1}. If you do, put a +1/+1 counter on this creature and create …' is (Nadir Kraken)", () => {
    const tentacles = (stop: (game: Game, kraken: ObjectId) => void): number => {
      const { game, a } = table();
      const kraken = spawn(game, "Nadir Kraken");
      lands(game, "Island", 1);
      pickModes(a, 0);
      game.debugApplyEffect(A, { kind: "draw", amount: 1 }, []);
      game.advanceUntil((s) => s.zones.shared.stack.length === 1);
      stop(game, kraken);
      settle(game);
      return tokensNamed(game, "Tentacle Token", A);
    };
    expect(tentacles(() => undefined)).toBe(1);
    expect(tentacles((game) => void spawn(game, "Solemnity"))).toBe(1);
    expect(tentacles((game, kraken) => void game.debugMove(kraken, "graveyard"))).toBe(1);
  });

  it("'you may put a +1/+1 counter on this creature. If you do, …' isn't offered", () => {
    const asks = (solemnity: boolean): number => {
      const { game, a } = table();
      if (solemnity) spawn(game, "Solemnity");
      spawn(game, "Grizzly Bears");
      let asked = 0;
      a.chooseModesFn = () => {
        asked += 1;
        return [];
      };
      game.debugApplyEffect(A, { kind: "may", prompt: "Put a +1/+1 counter on it?", effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 } }, [
        ref(named(game, "Grizzly Bears", A)[0]),
      ]);
      settle(game);
      return asked;
    };
    expect(asks(false)).toBe(1);
    expect(asks(true)).toBe(0);
  });
});

describe("nor as a creature enters (Solemnity)", () => {
  it("riot gives haste (its ruling), and tribute isn't paid (Solemnity's)", () => {
    const cast1 = (name: string, land: string, solemnity: boolean) => {
      const { game, a, b } = table({ players: 3 });
      if (solemnity) spawn(game, "Solemnity");
      lands(game, "Forest", 2);
      lands(game, land, 3);
      let asked = 0;
      for (const seat of [a, b]) {
        seat.chooseCreatureTypeFn = (_view, _source, options) => {
          asked += 1;
          return options[0];
        };
      }
      const creature = toHand(game, name);
      cast(game, creature);
      return { asked: asked > 0, counters: counters(game, creature), haste: keywords(game, creature).has("haste") };
    };
    // The first option is the counter; Fanatic of Xenagos: "if tribute wasn't paid, it gets +1/+1 and gains haste until end of turn".
    expect(cast1("Gruul Spellbreaker", "Mountain", false)).toEqual({ asked: true, counters: 1, haste: false });
    expect(cast1("Gruul Spellbreaker", "Mountain", true)).toEqual({ asked: false, counters: 0, haste: true });
    expect(cast1("Fanatic of Xenagos", "Mountain", false)).toEqual({ asked: true, counters: 1, haste: false });
    expect(cast1("Fanatic of Xenagos", "Mountain", true)).toEqual({ asked: false, counters: 0, haste: true });
  });
});

describe("Path of Ancestry: the commander's creature types are checked as the mana is spent (its 2023-07-28 ruling)", () => {
  /** Whether alice scries: her commander is a `floating` as she taps Path of
   * Ancestry for mana, and a `casting` as she casts Grizzly Bears with it. */
  const scries = (floating: string, casting: string): boolean => {
    const { game, a } = table({ commanders: ["Isamaru, Hound of Konda"] });
    const isamaru = game.state.zones.shared.command.find((id) => game.state.objects[id].cardName === "Isamaru, Hound of Konda")!;
    game.debugMove(isamaru, "battlefield");
    const becomes = (type: string): void => {
      a.chooseCreatureTypeFn = () => type;
      activate(game, spawn(game, "Imagecrafter"), 0, { targets: [ref(isamaru)] }); // "{T}: Choose a creature type other than Wall. Target creature becomes that type until end of turn."
      expect(subtypes(game, isamaru)).toEqual([type]);
    };
    becomes(floating);
    lands(game, "Forest", 1);
    const path = spawn(game, "Path of Ancestry");
    game.state.objects[path].tapped = false; // it enters tapped
    game.dispatch({ type: "activate-ability", player: A, source: path, abilityIndex: 0, targets: [], manaColors: ["W"] });
    expect(game.state.players[A].manaPool).toHaveLength(1);
    becomes(casting);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, { settle: false });
    expect(game.state.players[A].manaPool).toHaveLength(0);
    return game.state.zones.shared.stack.some((id) => id !== bears) || game.state.pendingTriggers.length > 0;
  };

  it("not as the land is tapped", () => {
    expect(scries("Bear", "Bear")).toBe(true);
    expect(scries("Dog", "Bear")).toBe(true);
    expect(scries("Bear", "Dog")).toBe(false);
  });
});

describe("amass: 'create a 0/0 black [subtype] Army creature token' (rule 701.47a)", () => {
  const tokens = (game: Game): ObjectId[] => game.battlefield.filter((id) => game.state.objects[id].isToken);
  const typesOf = (game: Game): string[] => tokens(game).map((id) => subtypes(game, id).join(" "));

  it("the Army enters as what it is: Orcish Bowmasters' an Orc, Dreadhorde Invasion's a Zombie, Lazotep Sliver's a Sliver", () => {
    /** How many cards alice draws as she amasses with Kindred Discovery naming `type`. */
    const drew = (type: string, amass: (game: Game) => void): number => {
      const { game, a } = table();
      a.chooseCreatureTypeFn = () => type;
      lands(game, "Island", 5);
      cast(game, toHand(game, "Kindred Discovery")); // "Whenever a creature you control of the chosen type enters or attacks, draw a card."
      const before = hand(game).length;
      amass(game);
      settle(game);
      return hand(game).length - before;
    };
    const bowmasters = (game: Game): void => void enter(game, "Orcish Bowmasters"); // itself an Orc
    expect([drew("Army", bowmasters), drew("Orc", bowmasters)]).toEqual([1, 2]);
    const invasion = (game: Game): void => {
      spawn(game, "Dreadhorde Invasion"); // "At the beginning of your upkeep, … amass Zombies 1."
      nextTurn(game);
      nextTurn(game);
    };
    expect(drew("Zombie", invasion) - drew("Goat", invasion)).toBe(1);
    const sliver = (game: Game): void => destroy(game, spawn(game, "Lazotep Sliver")); // "Whenever a nontoken Sliver you control dies, amass Slivers 2."
    expect([drew("Goat", sliver), drew("Sliver", sliver)]).toEqual([0, 1]);
  });

  it("the second a doubler makes is an Orc Army too, by that name (rule 111.4)", () => {
    const { game } = table();
    spawn(game, "Glorious Anthem"); // keeps the one without counters alive
    spawn(game, "Anointed Procession"); // "… it creates twice that many of those tokens instead."
    enter(game, "Orcish Bowmasters");
    expect(typesOf(game)).toEqual(["Orc Army", "Orc Army"]);
    expect(tokens(game).map((id) => nameOf(game.state.objects[id]))).toEqual(["Orc Army Token", "Orc Army Token"]);
  });

  it("a copy of it is one ('the original characteristics of that token as stated by the effect that put the token onto the battlefield', Glasspool Mimic's ruling)", () => {
    const { game, a } = table();
    spawn(game, "Glorious Anthem"); // the copy has no counters
    enter(game, "Orcish Bowmasters");
    const [army] = tokens(game);
    a.chooseCopyFn = () => army;
    lands(game, "Island", 3);
    const mimic = toHand(game, "Glasspool Mimic");
    cast(game, mimic);
    expect(subtypes(game, mimic).slice().sort()).toEqual(["Army", "Orc", "Rogue", "Shapeshifter"]);
  });

  it("an Army there is already gains the type, and no other is made", () => {
    const { game } = table();
    enter(game, "Orcish Bowmasters");
    destroy(game, spawn(game, "Lazotep Sliver"));
    expect(typesOf(game)).toEqual(["Orc Army Sliver"]);
    expect(nameOf(game.state.objects[tokens(game)[0]])).toBe("Orc Army Token");
  });
});

describe("'the exiled card' is each of the cards exiled, when the ability that exiled it did so more than once (rule 607.3)", () => {
  /** The seat casts, or plays, whatever a resolving ability offers it, and
   * notes the names it was offered each time; `max` of them, then declines. */
  const takeAll = (seat: ScriptedController, max = Infinity): string[][] => {
    const offers: string[][] = [];
    seat.chooseCastNowFn = (_view, offer) => {
      offers.push([...offer.casts.map((c) => c.cardName), ...(offer.lands ?? []).map((l) => l.cardName)]);
      if (offers.length > max) return null;
      const land = offer.lands?.[0];
      if (land !== undefined) return { type: "play-land", player: seat.playerId, card: land.card };
      return { type: "cast-spell", player: seat.playerId, card: offer.casts[0].card, via: "effect", targets: [], free: true };
    };
    return offers;
  };
  /** Alice's library from the top. */
  const stack = (t: Table, names: readonly string[]): void => {
    for (const name of [...names].reverse()) toLibrary(t.game, name);
  };

  it("Mosswort Bridge, its hideaway triggered twice by Ancient Greenwarden: both cards may be played", () => {
    const t = table();
    const { game, a } = t;
    spawn(game, "Ancient Greenwarden"); // "If a land entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time."
    spawn(game, "Colossal Dreadmaw");
    lands(game, "Forest", 1);
    stack(t, ["Hill Giant", "Wastes", "Wastes", "Wastes", "Grizzly Bears", "Wastes", "Wastes", "Wastes"]);
    const hidden: ObjectId[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      const pick = eligible.find((id) => game.state.objects[id].cardName !== "Wastes")!;
      hidden.push(pick);
      return [pick];
    };
    const bridge = enter(game, "Mosswort Bridge");
    expect(hidden.map((id) => zone(game, id))).toEqual(["exile", "exile"]);
    game.state.objects[bridge].tapped = false;
    const offers = takeAll(a);
    activate(game, bridge, 1);
    expect(hidden.map((id) => zone(game, id))).toEqual(["battlefield", "battlefield"]);
    expect(offers.map((o) => [...o].sort())).toEqual([["Grizzly Bears", "Hill Giant"], [expect.any(String)]]);
  });

  it("one card hidden is asked about once, as before", () => {
    const { game, a } = table();
    spawn(game, "Colossal Dreadmaw");
    spawn(game, "Colossal Dreadmaw");
    lands(game, "Forest", 1);
    const bears = toLibrary(game, "Grizzly Bears");
    pickFromZone(a, bears);
    const bridge = enter(game, "Mosswort Bridge");
    game.state.objects[bridge].tapped = false;
    const offers = takeAll(a);
    activate(game, bridge, 1);
    expect(zone(game, bears)).toBe("battlefield");
    expect(offers).toEqual([["Grizzly Bears"]]);
  });

  it("Clive's Hideaway beside Traveling Chocobo (its ruling): a land hidden is played, and the spell cast", () => {
    const t = table();
    const { game, a } = t;
    spawn(game, "Traveling Chocobo"); // "If a land or Bird you control entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time."
    for (const legend of ["Isamaru, Hound of Konda", "Kari Zev, Skyship Raider", "Thalia, Guardian of Thraben", "Yargle, Glutton of Urborg"]) spawn(game, legend);
    lands(game, "Wastes", 2);
    stack(t, ["Forest", "Wastes", "Wastes", "Wastes", "Hill Giant", "Wastes", "Wastes", "Wastes"]);
    a.chooseFromZoneFn = (_view, eligible) => [eligible.find((id) => game.state.objects[id].cardName !== "Wastes")!];
    const hideaway = enter(game, "Clive's Hideaway");
    const offers = takeAll(a);
    activate(game, hideaway, 1);
    expect(offers.map((o) => [...o].sort())).toEqual([["Forest", "Hill Giant"], ["Hill Giant"]]);
    expect(named(game, "Forest", A)).toHaveLength(1);
    expect(named(game, "Hill Giant", A)).toHaveLength(1);
  });

  it("Smuggler's Buggy: both cast, or either, the Vehicle goes back to hand once", () => {
    const hits = (max: number) => {
      const t = table();
      const { game, a } = t;
      spawn(game, "Yarok, the Desecrated"); // "If a permanent entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time."
      stack(t, ["Hill Giant", "Wastes", "Wastes", "Wastes", "Grizzly Bears", "Wastes", "Wastes", "Wastes"]);
      a.chooseFromZoneFn = (_view, eligible) => [eligible.find((id) => game.state.objects[id].cardName !== "Wastes")!];
      const buggy = enter(game, "Smuggler's Buggy");
      game.debugApplyEffect(A, { kind: "become", target: 0, addTypes: ["artifact", "creature"], duration: "end-of-turn" }, [ref(buggy)]);
      takeAll(a, max);
      attack(game, a, [buggy]);
      return { buggy: zone(game, buggy), cast: named(game, "Hill Giant", A).length + named(game, "Grizzly Bears", A).length };
    };
    expect(hits(Infinity)).toEqual({ buggy: "hand", cast: 2 });
    expect(hits(1)).toEqual({ buggy: "hand", cast: 1 });
    expect(hits(0)).toEqual({ buggy: "battlefield", cast: 0 });
  });

  it("Smirking Spelljacker: both spells it exiled may be cast as it attacks", () => {
    const { game, a } = table();
    spawn(game, "Yarok, the Desecrated");
    lands(game, "Island", 5);
    lands(game, "Mountain", 2, B);
    const shocks = [toHand(game, "Shock", B), toHand(game, "Shock", B)];
    game.dispatch({ type: "pass-priority", player: A });
    for (const shock of shocks) cast(game, shock, { player: B, targets: [ref(A)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    let next = 0;
    a.chooseTargetsFn = () => [ref(shocks[next++])];
    const spelljacker = toHand(game, "Smirking Spelljacker");
    cast(game, spelljacker);
    expect(shocks.map((id) => zone(game, id))).toEqual(["exile", "exile"]);
    game.state.objects[spelljacker].summoningSick = false;
    a.chooseCastNowFn = (_view, offer) => ({ type: "cast-spell", player: A, card: offer.casts[0].card, via: "effect", targets: [ref(B)], free: true });
    attack(game, a, [spelljacker]);
    expect(shocks.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
    expect(life(game, B)).toBe(20 - 2 - 2 - 3);
  });

  it("Spell Queller: each spell it exiled is its own owner's to cast", () => {
    const t = table({ players: 3 });
    const { game, a, b, c } = t;
    spawn(game, "Yarok, the Desecrated");
    lands(game, "Plains", 1);
    lands(game, "Island", 2);
    lands(game, "Mountain", 1, B);
    lands(game, "Mountain", 2, C);
    const shocks = [toHand(game, "Shock", B), toHand(game, "Lightning Bolt", C)];
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, shocks[0], { player: B, targets: [ref(A)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, shocks[1], { player: C, targets: [ref(A)], settle: false });
    game.dispatch({ type: "pass-priority", player: C });
    let next = 0;
    a.chooseTargetsFn = () => [ref(shocks[next++])];
    const queller = toHand(game, "Spell Queller");
    cast(game, queller);
    expect(shocks.map((id) => zone(game, id))).toEqual(["exile", "exile"]);
    const offered: Record<string, string[][]> = {};
    for (const seat of [a, b, c]) {
      seat.chooseCastNowFn = (_view, offer) => {
        (offered[seat.playerId] ??= []).push(offer.casts.map((way) => way.cardName));
        return { type: "cast-spell", player: seat.playerId, card: offer.casts[0].card, via: "effect", targets: [ref(A)], free: true };
      };
    }
    destroy(game, queller);
    settle(game);
    expect(offered).toEqual({ [B]: [["Shock"]], [C]: [["Lightning Bolt"]] });
    expect(life(game, A)).toBe(20 - 2 - 3);
  });

  it("no card asks about 'the exiled card' once, whatever it exiled", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      [...(def.triggered ?? []), ...(def.activated ?? [])].flatMap((ability) => {
        if (!/\bthe exiled card\b(?!s)/.test(ability.text ?? "")) return [];
        const asks: { from?: unknown; repeat?: unknown; copies?: unknown }[] = [];
        const walk = (value: unknown): void => {
          if (typeof value !== "object" || value === null) return;
          if ((value as { kind?: unknown }).kind === "cast-now") asks.push(value);
          for (const inner of Object.values(value)) walk(inner);
        };
        walk(ability.effect);
        return asks.some((ask) => ask.from === "exiled-with-source" && ask.repeat !== true && ask.copies === undefined) ? [def.name] : [];
      }),
    );
    expect(wrong).toEqual([]);
  });
});
