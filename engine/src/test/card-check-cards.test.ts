import { describe, expect, it } from "vitest";

import type { TriggeredAbility } from "../abilities.js";
import { BUILTIN_CARDS, TOKEN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, activate, attack, cast, checkStateBased, controller, counters, destroy, enter, keywords, lands, life, pickModes, pickTargets, pt, ref, registryOf, settle, spawn, table, toGraveyard, toHand, tokensNamed, zone } from "./harness.js";

/**
 * Faults in cards' own definitions, found when the most played cards were read
 * against their official text and rulings (2026-12-23).
 */
const refusal = (game: Game, source: ObjectId, abilityIndex: number, player: PlayerId = A): string | null =>
  game.canDispatch({ type: "activate-ability", player, source, abilityIndex, targets: [] });

/** Every triggered ability of the pool, printed or given by another, with the card that has it. */
const TRIGGERS: readonly { readonly card: string; readonly ability: TriggeredAbility }[] = BUILTIN_CARDS.flatMap((def) => {
  const found: { card: string; ability: TriggeredAbility }[] = [];
  const visit = (node: unknown): void => {
    if (node === null || typeof node !== "object") return;
    if ("trigger" in node && "effect" in node) found.push({ card: def.name, ability: node as TriggeredAbility });
    for (const child of Object.values(node)) visit(child);
  };
  visit(def);
  return found;
});

/** What an ability's effect says, without what the abilities it makes or gives say: a reflexive, a delayed or a granted one. */
const ownText = (effect: unknown): string =>
  JSON.stringify(effect ?? null, (_key, value: unknown) => {
    if (value === null || typeof value !== "object") return value;
    const { kind } = value as { readonly kind?: unknown };
    return "trigger" in value || kind === "reflexive-trigger" || kind === "delayed-trigger" ? null : value;
  });

describe("Karn, the Great Creator: activated abilities of artifacts your opponents control can't be activated", () => {
  it("stops an opponent's Sol Ring and leaves its controller's own alone", () => {
    const { game } = table();
    const theirs = spawn(game, "Sol Ring", A);
    expect(refusal(game, theirs, 0)).toBeNull();
    spawn(game, "Karn, the Great Creator", B);
    expect(refusal(game, theirs, 0)).not.toBeNull();

    const { game: own } = table();
    const mine = spawn(own, "Sol Ring", A);
    spawn(own, "Karn, the Great Creator", A);
    expect(refusal(own, mine, 0)).toBeNull();
  });

  it("no other static whose text names only your opponents stops you", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      (def.static ?? []).flatMap((s) => {
        const text = s.text?.replace(/\([^)]*\)/g, "") ?? "";
        const opponentsAlone = /opponent/i.test(text) && !/\byou\b|\byour (?!opponents)/i.test(text);
        // A count of each such player's own permanents is written from their side (Lavinia, Azorius Renegade).
        const spec = JSON.stringify(s.prohibits ?? null);
        return opponentsAlone && spec.includes('"you"') && !spec.includes("forEachPlayer") ? [def.name] : [];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

describe("Terror of the Peaks: the damage is the entering creature's power as the ability resolves (its ruling)", () => {
  /** `source` in play, a Serra Angel or Grizzly Bears just entered under it, its trigger on the stack, and Giant Growth resolved on the newcomer in response. */
  const grown = (source: string, newcomer: string) => {
    const t = table();
    const { game, a } = t;
    spawn(game, source);
    lands(game, "Forest", 3);
    lands(game, "Plains", 3);
    pickTargets(a, B);
    pickModes(a, 0);
    const creature = toHand(game, newcomer);
    const growth = toHand(game, "Giant Growth");
    const triggered = (): void =>
      game.advanceUntil((s) => s.objects[creature].zone === "battlefield" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    cast(game, creature, { settle: false });
    triggered();
    cast(game, growth, { targets: [ref(creature)], settle: false });
    triggered();
    return { ...t, creature };
  };

  it("Bears grown to 5/5 in response deal 5, not 2", () => {
    const { game, creature } = grown("Terror of the Peaks", "Grizzly Bears");
    expect(pt(game, creature).power).toBe(5);
    settle(game);
    expect(life(game, B)).toBe(15);
  });

  it("gone before it resolves, its power is the one it last had", () => {
    const { game, creature } = grown("Terror of the Peaks", "Grizzly Bears");
    activate(game, spawn(game, "Viscera Seer"), 0, { sacrifice: creature });
    expect(zone(game, creature)).toBe("graveyard");
    expect(life(game, B)).toBe(15);
  });

  it("Archon of Redemption's life is counted the same way", () => {
    const { game } = grown("Archon of Redemption", "Serra Angel");
    settle(game);
    expect(life(game, A)).toBe(27);
  });

  it("no card takes a creature's power as its ability triggers", () => {
    // `{ triggerValue: true }` is a number of the event's own, and one creature entering or attacking has none: only "one or more" are counted.
    const wrong = TRIGGERS.filter(
      ({ ability: { trigger, effect } }) =>
        (trigger.on === "enters-battlefield" || trigger.on === "attacks") &&
        !("batched" in trigger && trigger.batched === true) &&
        ownText(effect).includes('"triggerValue"'),
    ).map(({ card }) => card);
    expect(wrong).toEqual([]);
  });
});

describe("Otawara, Soaring City: target artifact, creature, enchantment, or planeswalker", () => {
  it("a land that is one of those too, and no battle", () => {
    const { game } = table();
    lands(game, "Island", 4);
    const otawara = toHand(game, "Otawara, Soaring City");
    const aims = (name: string): boolean =>
      game.canDispatch({ type: "activate-ability", player: A, source: otawara, abilityIndex: 1, targets: [ref(spawn(game, name, B))] }) === null;
    expect(["Arcane Signet", "Urza's Saga", "Darksteel Citadel", "Dryad Arbor", "Jace Beleren"].filter((name) => !aims(name))).toEqual([]);
    expect(["Wastes", "Invasion of Zendikar"].filter(aims)).toEqual([]);

    const saga = spawn(game, "Urza's Saga", B);
    activate(game, otawara, 1, { targets: [ref(saga)] });
    expect(zone(game, saga)).toBe("hand");
  });

  it("only a card that says \"nonland permanent\" aims at one", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) => {
      const found: string[] = [];
      const visit = (node: unknown, text: string): void => {
        if (node === null || typeof node !== "object") return;
        const own = "text" in node && typeof node.text === "string" ? node.text : text;
        if ("targets" in node && JSON.stringify(node.targets).includes('"nonland-permanent') && !/nonland permanent/i.test(own)) found.push(def.name);
        for (const child of Object.values(node)) visit(child, own);
      };
      visit(def, "");
      return found;
    });
    expect(wrong).toEqual([]);
  });
});

describe("\"When [this] dies, return it\": a commander put into the command zone isn't in the graveyard to return (rules 903.9a, 400.7e)", () => {
  const LEGENDS = [
    "Aclazotz, Deepest Betrayal",
    "Edgar, Charmed Groom",
    "Homura, Human Ascendant",
    "Ojer Axonil, Deepest Might",
    "Ojer Kaslem, Deepest Growth",
    "Ojer Pakpatiq, Deepest Epoch",
    "Ojer Taq, Deepest Foundation",
    "Optimus Prime, Hero",
  ];
  /** Where `name`, alice's commander, is once it has died, she putting it into the command zone or not. */
  const died = (name: string, toCommandZone: boolean): string => {
    const { game, a } = table();
    const id = spawn(game, name);
    game.state.objects[id].isCommander = true;
    a.commanderReplacementFn = () => toCommandZone;
    destroy(game, id);
    return zone(game, id);
  };

  for (const name of LEGENDS) {
    it(`${name} stays in the command zone, and returns from the graveyard`, () => {
      expect(died(name, true)).toBe("command");
      expect(died(name, false)).toBe("battlefield");
    });
  }

  it("Galian Beast too, as Vincent Valentine's other side", () => {
    const beast = (toCommandZone: boolean): string => {
      const { game, a } = table();
      const id = spawn(game, "Vincent Valentine");
      game.state.objects[id].isCommander = true;
      game.debugApplyEffect(A, { kind: "transform", target: 0 }, [ref(id)]);
      a.commanderReplacementFn = () => toCommandZone;
      destroy(game, id);
      return zone(game, id);
    };
    expect(beast(true)).toBe("command");
    expect(beast(false)).toBe("battlefield");
  });

  it("no card that dies calls the card it became its source", () => {
    const wrong = TRIGGERS.filter(({ ability: { trigger, effect } }) => {
      if (!("who" in trigger) || trigger.who !== "self") return false;
      if (trigger.on !== "dies" && trigger.on !== "leaves-battlefield") return false;
      let moves = false;
      // One held to the graveyard (`from`) finds nothing in the command zone.
      JSON.parse(ownText(effect), (_key, node: { kind?: string; target?: unknown; from?: unknown } | null) => {
        if (node?.target === "source" && node.kind === "put-onto-battlefield") moves = true;
        if (node?.target === "source" && node.from === undefined && ["return-to-hand", "exile", "put-on-library", "shuffle-into-library"].includes(node.kind ?? "")) moves = true;
        return node;
      });
      return moves;
    }).map(({ card }) => card);
    expect(wrong).toEqual([]);
  });
});

describe("\"You may … target …\": the choice is made as the ability resolves (rule 603.5)", () => {
  /** What alice is asked, the target she chose already on the stack with its ability: she says no. */
  const declined = (setUp: (t: ReturnType<typeof table>) => ObjectId): { readonly asked: number; readonly now: string } => {
    const t = table();
    let asked = 0;
    t.a.chooseModesFn = () => {
      asked += 1;
      return [];
    };
    const target = setUp(t);
    return { asked, now: zone(t.game, target) };
  };

  it("Mortuary Mire: she targets a creature card, then leaves it in the graveyard", () => {
    const mire = declined(({ game, a }) => {
      const witness = toGraveyard(game, "Eternal Witness");
      pickTargets(a, witness);
      enter(game, "Mortuary Mire");
      return witness;
    });
    expect(mire).toEqual({ asked: 1, now: "graveyard" });
  });

  it("Mortuary Mire: with no creature card to target, nothing goes on the stack (rule 603.3d)", () => {
    const { game } = table();
    enter(game, "Mortuary Mire", A, { settle: false });
    game.advanceUntil((s) => s.pendingTriggers.length === 0 && s.awaiting === null);
    expect(game.state.zones.shared.stack).toEqual([]);

    toGraveyard(game, "Grizzly Bears");
    enter(game, "Mortuary Mire", A, { settle: false });
    game.advanceUntil((s) => s.pendingTriggers.length === 0 && s.awaiting === null);
    expect(game.state.zones.shared.stack).toHaveLength(1);
  });

  it("Emeria, the Sky Ruin: no to a Sun Titan that Containment Priest would exile", () => {
    const upkeep = (yes: boolean): string => {
      const { game, a } = table({ step: "upkeep" });
      spawn(game, "Emeria, the Sky Ruin");
      lands(game, "Plains", 7);
      const titan = toGraveyard(game, "Sun Titan");
      a.chooseModesFn = () => (yes ? [0] : []);
      pickTargets(a, titan);
      game.advanceUntil((s) => s.turn.number === 3 && s.turn.step === "upkeep" && s.zones.shared.stack.length === 1);
      spawn(game, "Containment Priest", B);
      settle(game);
      return zone(game, titan);
    };
    expect(upkeep(true)).toBe("exile");
    expect(upkeep(false)).toBe("graveyard");
  });

  it("Sun Titan: asked as it enters and as it attacks", () => {
    const entered = declined(({ game, a }) => {
      const bears = toGraveyard(game, "Grizzly Bears");
      pickTargets(a, bears);
      enter(game, "Sun Titan");
      return bears;
    });
    const attacked = declined(({ game, a }) => {
      const bears = toGraveyard(game, "Grizzly Bears");
      pickTargets(a, bears);
      attack(game, a, [spawn(game, "Sun Titan")]);
      return bears;
    });
    expect([entered, attacked]).toEqual([
      { asked: 1, now: "graveyard" },
      { asked: 1, now: "graveyard" },
    ]);
  });

  it("Jugan, the Rising Star: the counters go as they were divided, or not at all", () => {
    const shared = (yes: boolean): readonly number[] => {
      const { game, a } = table();
      const jugan = spawn(game, "Jugan, the Rising Star");
      const [one, two] = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
      a.chooseModesFn = () => (yes ? [0] : []);
      game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(jugan)]);
      game.advanceUntil((s) => s.awaiting?.kind === "choose-targets");
      game.dispatch({ type: "choose-targets", player: A, targets: [ref(one), ref(two)], division: [4, 1] });
      settle(game);
      return [counters(game, one), counters(game, two)];
    };
    expect(shared(true)).toEqual([4, 1]);
    expect(shared(false)).toEqual([0, 0]);
  });

  it("no card takes the yes as the target is chosen", () => {
    const mayTarget = TRIGGERS.flatMap(({ card, ability: { effect, targets, text } }) => {
      const words = (text ?? "").replace(/\([^)]*\)/g, "").replace(/"[^"]*"/g, "");
      if (!/\byou may (?!cast)[^.]*\btarget\b/i.test(words)) return [];
      return [{
        card,
        upTo: /\b(up to|any number of)\b/i.test(words),
        mayBeEmpty: (targets ?? []).some(
          (spec) => typeof spec === "object" && (spec.kind === "optional" || (spec.kind === "any-number" && (spec.min ?? 0) === 0)),
        ),
        asks: /"kind":"(may|each-player-may|cast-now)"|"optional":true|"min":0/.test(ownText(effect)),
      }];
    });
    expect(mayTarget.length).toBeGreaterThan(400);
    // Only "up to" and "any number of" can be aimed at nothing, and then "you may" is still asked.
    expect(mayTarget.filter((t) => t.mayBeEmpty && !(t.upTo && t.asks)).map((t) => t.card)).toEqual([]);
  });
});

describe("\"That card from your graveyard\": a card that went anywhere else is left where it is", () => {
  /** Bob, holding `held` alone, discards it to alice's Mind Rot, `watcher` in play under `whose` control; every "you may" is a yes. */
  const discarded = (watcher: string, whose: PlayerId, held: string, others: readonly string[] = []) => {
    const t = table();
    const { game, a, b } = t;
    lands(game, "Swamp", 3);
    game.state.zones.perPlayer[B].hand = [];
    const card = toHand(game, held, B);
    const source = spawn(game, watcher, whose);
    for (const other of others) spawn(game, other);
    pickModes(a, 0);
    pickModes(b, 0);
    cast(game, toHand(game, "Mind Rot"), { targets: [ref(B)] });
    return { ...t, card, source };
  };
  const EXILERS: readonly (readonly [string, PlayerId])[] = [
    ["Bag of Holding", B],
    ["Containment Construct", B],
    ["Currency Converter", B],
    ["Moonstone, Harsh Mistress", B],
    ["Necropotence", B],
    ["Tinybones, Bauble Burglar", A],
  ];

  for (const [name, whose] of EXILERS) {
    it(`${name}: an Island is exiled, an Obstinate Baloth put onto the battlefield instead stays there`, () => {
      const island = discarded(name, whose, "Island");
      expect(zone(island.game, island.card)).toBe("exile");
      const baloth = discarded(name, whose, "Obstinate Baloth");
      expect(zone(baloth.game, baloth.card)).toBe("battlefield");
      expect(controller(baloth.game, baloth.card)).toBe(B);
    });
  }

  it("Containment Construct doesn't ask about a card that isn't there", () => {
    const asked = (held: string): number => {
      const { game, b } = table();
      lands(game, "Swamp", 3);
      game.state.zones.perPlayer[B].hand = [];
      toHand(game, held, B);
      spawn(game, "Containment Construct", B);
      let times = 0;
      b.chooseModesFn = () => {
        times += 1;
        return [];
      };
      cast(game, toHand(game, "Mind Rot"), { targets: [ref(B)] });
      return times;
    };
    expect([asked("Island"), asked("Obstinate Baloth")]).toEqual([1, 0]);
  });

  it("Tergrid takes a discarded or a sacrificed card from a graveyard, and none that was exiled instead", () => {
    const taken = (others: readonly string[]): readonly string[] => {
      const { game, card } = discarded("Tergrid, God of Fright", A, "Grizzly Bears", others);
      const elves = spawn(game, "Llanowar Elves", B);
      game.debugApplyEffect(A, { kind: "sacrifice", who: "each-opponent", filter: { type: "creature" }, count: 1 }, []);
      checkStateBased(game);
      settle(game);
      return [card, elves].map((id) => (controller(game, id) === A ? "taken" : zone(game, id)));
    };
    expect(taken([])).toEqual(["taken", "taken"]);
    expect(taken(["Rest in Peace"])).toEqual(["exile", "exile"]);
  });

  it("Yidaro, exiled as it was cycled, isn't shuffled in or put onto the battlefield (its ruling)", () => {
    const cycled = (times: number, others: readonly string[]): string => {
      const { game } = table();
      for (const other of others) spawn(game, other);
      lands(game, "Mountain", 2 * times);
      let yidaro = toHand(game, "Yidaro, Wandering Monster");
      for (let i = 0; i < times; i += 1) {
        if (i > 0) yidaro = toHand(game, "Yidaro, Wandering Monster");
        const way = game.legalActions(A).find((o) => o.kind === "cycle" && o.card === yidaro);
        expect(way).toBeDefined();
        game.dispatch({ type: "cycle", player: A, card: yidaro });
        settle(game);
      }
      return zone(game, yidaro);
    };
    expect([cycled(1, []), cycled(4, [])]).toEqual(["library", "battlefield"]);
    expect([cycled(1, ["Rest in Peace"]), cycled(4, ["Rest in Peace"])]).toEqual(["exile", "exile"]);
  });

  describe("a card with madness, not cast, is still the card discarded (rule 400.7k)", () => {
    /** Bob discards Fiery Temper to Mind Rot and doesn't cast it, madness's ability or `watcher`'s resolving first. */
    const uncast = (watcher: string, first: "madness" | "watcher"): string => {
      const { game, b } = table();
      spawn(game, watcher, B);
      lands(game, "Swamp", 3);
      game.state.zones.perPlayer[B].hand = [];
      const temper = toHand(game, "Fiery Temper", B);
      pickModes(b, 0);
      b.chooseFromZoneFn = (_view, eligible, _min, max) => eligible.slice(0, max);
      game.setOrdersOwnTriggers(B, true);
      let ordered = 0;
      b.orderTriggersFn = (_view, triggers) => {
        ordered += 1;
        const madness = triggers.findIndex((t) => t.text.startsWith("Madness"));
        return first === "madness" ? [madness, 1 - madness] : [1 - madness, madness];
      };
      cast(game, toHand(game, "Mind Rot"), { targets: [ref(B)] });
      expect(ordered).toBe(1);
      return zone(game, temper);
    };

    for (const watcher of ["Necropotence", "Bag of Holding", "Containment Construct", "Conspiracy Theorist", "Toluz, Clever Conductor"]) {
      it(`${watcher}: its controller chooses whether it ends up exiled or in the graveyard (Necropotence's ruling)`, () => {
        expect(uncast(watcher, "madness")).toBe("exile");
        expect(uncast(watcher, "watcher")).toBe("graveyard");
      });
    }

    it("Tergrid takes a Basking Rootwalla from the graveyard", () => {
      const { game, card } = discarded("Tergrid, God of Fright", A, "Basking Rootwalla");
      expect([zone(game, card), controller(game, card)]).toEqual(["battlefield", A]);
    });
  });

  it("no trigger that says \"from … graveyard\" of a card takes it from anywhere else", () => {
    const wrong = TRIGGERS.filter(({ ability: { trigger, effect, text } }) => {
      if (trigger.on !== "discards" && trigger.on !== "sacrifice" && trigger.on !== "this-cycled") return false;
      if (!/\b(that card|it)\b[^.]* from (your|a|their) graveyard/i.test(text ?? "")) return false;
      let anywhere = false;
      JSON.parse(ownText(effect), (_key, node: { kind?: string; target?: unknown; from?: unknown; fromGraveyard?: unknown } | null) => {
        const names = node?.target === "trigger-object" || node?.target === "source";
        if (names && ["exile", "put-onto-battlefield", "return-to-hand", "shuffle-into-library"].includes(node?.kind ?? "")) {
          if (node?.from !== "graveyard" && node?.fromGraveyard !== true) anywhere = true;
        }
        return node;
      });
      return anywhere;
    }).map(({ card }) => card);
    expect(wrong).toEqual([]);
  });
});

describe("\"An Elemental you control\" is any permanent with the type, not only a creature (rules 109.2, 700.4)", () => {
  /** Whether an ability of `watcher`'s, alice's, triggers as `dying` is destroyed under `whose` control, with something to target or not. */
  const hears = (watcher: string, dying: string, whose: PlayerId = A): boolean => {
    const { game } = table();
    const source = spawn(game, watcher);
    const id = spawn(game, dying, whose);
    const from = game.state.eventSeq;
    destroy(game, id);
    return game.state.eventLog.some(
      (e) => e.seq >= from && (e.type === "ability-triggered" || e.type === "trigger-removed") && e.source === source,
    );
  };

  it("Omnath, Locus of Rage deals its 3 damage for Hoofprints of the Stag", () => {
    const { game, a } = table();
    spawn(game, "Omnath, Locus of Rage");
    pickTargets(a, B);
    destroy(game, spawn(game, "Mulldrifter"));
    expect(life(game, B)).toBe(17);
    destroy(game, spawn(game, "Hoofprints of the Stag"));
    expect(life(game, B)).toBe(14);
  });

  /** What a trigger's first clause says of the permanent it watches: "another Zombie you control dies", of "this creature or another nontoken Zombie …". */
  const ownWords = (text: string | undefined): string =>
    (text ?? "").replace(/\([^)]*\)/g, "").split(/[,.]/)[0].replace(/\bthis creature or (?=another\b)|\bnontoken /gi, "");

  it("every \"whenever a [creature type] dies\" hears Firdoch Core, an artifact with every creature type", () => {
    const heard: string[] = [];
    const deaf: string[] = [];
    for (const { name, triggered } of BUILTIN_CARDS) {
      for (const { trigger, text, condition, fromGraveyard } of triggered) {
        if (trigger.on !== "dies" || trigger.who === "self" || condition !== undefined || fromGraveyard === true) continue;
        const event = ownWords(text);
        if (!/\bdies?\b/.test(event) || /creature|token|enchanted|equipped|artifact/i.test(event) || !JSON.stringify(trigger.filter ?? null).includes('"subtype')) continue;
        // Jason Bright's asks for a power that was changed, which no noncreature has.
        if (name === "Jason Bright, Glowing Prophet") continue;
        (hears(name, "Firdoch Core", /opponent/.test(event) ? B : A) ? heard : deaf).push(name);
      }
    }
    expect(deaf, deaf.join("; ")).toEqual([]);
    expect(heard.length).toBeGreaterThan(25);
  });

  it("they are counted, paid with and given abilities too", () => {
    const { game } = table();
    // Merrow Commerce is a Kindred Enchantment — Merfolk, Firdoch Core whatever is asked for.
    const sniper = spawn(game, "Harpoon Sniper");
    spawn(game, "Merrow Commerce");
    const attacker = spawn(game, "Craw Wurm", B);
    game.state.objects[attacker].attacking = A;
    lands(game, "Plains", 1);
    activate(game, sniper, 0, { targets: [ref(attacker)] });
    expect(game.state.objects[attacker].damageMarked).toBe(2);

    const rat = spawn(game, "Pack Rat");
    expect(pt(game, rat)).toEqual({ power: 1, toughness: 1 });
    spawn(game, "Firdoch Core");
    expect(pt(game, rat)).toEqual({ power: 2, toughness: 2 });

    const wand = spawn(game, "Diviner's Wand");
    lands(game, "Island", 4);
    const mayCounter = (): boolean => game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === wand && /Counter target spell/.test(o.text));
    const spell = toHand(game, "Lightning Bolt", B);
    lands(game, "Mountain", 1, B);
    cast(game, toHand(game, "Psychic Trance"));
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, spell, { player: B, targets: [ref(A)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    expect(mayCounter()).toBe(true);
  });

  it("no trigger whose words name a creature type alone asks for a creature", () => {
    const wrong = TRIGGERS.filter(({ card, ability: { trigger, text } }) => {
      // It can be attached to nothing but a creature.
      if (card === "Sword of the Squeak" || /\bcreature/i.test(ownWords(text))) return false;
      let asks = false;
      JSON.parse(JSON.stringify(trigger), (_key, node: { type?: unknown } | null) => {
        if (node?.type === "creature" && /"subtypes?":/.test(JSON.stringify(node))) asks = true;
        return node;
      });
      return asks;
    }).map(({ card }) => card);
    expect(wrong).toEqual([]);
  });

  it("\"Goblins you control get +1/+0 and gain haste until end of turn\" holds for one that is a creature only later in the turn (rules 208.3a, 611.2c)", () => {
    const { game } = table();
    lands(game, "Mountain", 6);
    const core = spawn(game, "Firdoch Core");
    activate(game, spawn(game, "Battle Cry Goblin"));
    activate(game, core, 1);
    expect(pt(game, core)).toEqual({ power: 5, toughness: 4 });
    expect(keywords(game, core).has("haste")).toBe(true);
  });

  it("no effect that gives a creature type's permanents power or a keyword for a while asks for creatures", () => {
    const wrong = new Set<string>();
    let asked = 0;
    for (const def of BUILTIN_CARDS) {
      /** `words`: the text nearest above. */
      const visit = (value: unknown, words: string): void => {
        if (value === null || typeof value !== "object") return;
        const node = value as {
          readonly kind?: unknown;
          readonly text?: unknown;
          readonly filter?: { readonly type?: unknown; readonly subtype?: string; readonly subtypes?: readonly string[]; readonly attacking?: unknown; readonly blocking?: unknown };
        };
        const text = typeof node.text === "string" ? node.text : words;
        const types = [node.filter?.subtype, ...(node.filter?.subtypes ?? [])].filter((t) => t !== undefined);
        const inCombat = node.filter?.attacking !== undefined || node.filter?.blocking !== undefined;
        if ((node.kind === "modify-pt-all" || node.kind === "grant-keyword-all") && types.length > 0 && !inCombat) {
          // Mice, Wolves, Elves: the first letters are enough.
          const named = types.map((t) => new RegExp(`\\b(${t.slice(0, 3)}|${t[0]}ice\\b)`));
          const alone = text
            .replaceAll(/\([^)]*\)/g, "")
            .replaceAll(/\bthis creature\b/gi, "it")
            .split(/(?<=\.["”]?)\s+|\n/)
            .some((s) => !/\bcreature/i.test(s) && named.some((n) => n.test(s)));
          if (alone) asked += 1;
          if (alone && node.filter?.type === "creature") wrong.add(def.name);
        }
        for (const child of Object.values(node)) visit(child, text);
      };
      visit(def, def.text);
    }
    expect([...wrong]).toEqual([]);
    expect(asked).toBeGreaterThan(30);
  });
});

describe("\"Each player puts a vow counter on a creature they control\" is each player's to put", () => {
  it("Promise of Loyalty beside Vorinclex: alice's counter doubled, half of bob's one rounded down to none", () => {
    const vows = (vorinclex: boolean): readonly number[] => {
      const { game } = table();
      const mine = spawn(game, vorinclex ? "Vorinclex, Monstrous Raider" : "Grizzly Bears");
      const theirs = spawn(game, "Grizzly Bears", B);
      lands(game, "Plains", 5);
      cast(game, toHand(game, "Promise of Loyalty"));
      return [counters(game, mine, "vow"), counters(game, theirs, "vow")];
    };
    expect(vows(false)).toEqual([1, 1]);
    expect(vows(true)).toEqual([2, 0]);
  });
});

describe("several cards that one instruction moves go at once", () => {
  it("Faith & Grief: two cards leave the graveyard as one event, for one Spirit of Quintorius's (his ruling)", () => {
    const { game } = table();
    spawn(game, "Quintorius, Field Historian");
    lands(game, "Plains", 5);
    const ring = toGraveyard(game, "Sol Ring");
    const pacifism = toGraveyard(game, "Pacifism");
    const ishgard = toHand(game, "Ishgard, the Holy See");
    cast(game, ishgard, { face: 1, targets: [ref(ring), ref(pacifism)] });
    expect([zone(game, ring), zone(game, pacifism)]).toEqual(["hand", "hand"]);
    expect(tokensNamed(game, "Spirit Token (Red-White)")).toBe(1);
  });

  it("Force of Rage sacrifices every token it made, a doubled one too, at once", () => {
    const { game } = table();
    spawn(game, "Anointed Procession");
    lands(game, "Mountain", 3);
    cast(game, toHand(game, "Force of Rage"));
    const elementals = (): number => game.battlefield.filter((id) => game.state.objects[id].isToken).reduce((n, id) => n + (game.state.objects[id].stackCount ?? 1), 0);
    expect(elementals()).toBe(4);
    game.advanceUntil((s) => s.turn.number === 3 && s.turn.step === "draw");
    expect(elementals()).toBe(0);
  });

  it("Unfinished Business brings the creature first, then its Aura and Equipment together", () => {
    const { game } = table();
    lands(game, "Plains", 5);
    const [bears, aura, sword] = ["Grizzly Bears", "Rancor", "Bonesplitter"].map((name) => toGraveyard(game, name));
    cast(game, toHand(game, "Unfinished Business"), { targets: [ref(bears), ref(aura), ref(sword)] });
    expect([aura, sword].map((id) => game.state.objects[id].attachedTo)).toEqual([bears, bears]);
    expect(pt(game, bears)).toEqual({ power: 6, toughness: 2 });
  });

  it("no card moves the members of one group one after the other", () => {
    const MOVES = ["return-to-hand", "exile", "destroy", "put-onto-battlefield", "put-on-library", "put-into-graveyard", "sacrifice-target", "shuffle-into-library"];
    const wrong = BUILTIN_CARDS.filter((def) => {
      let apart = false;
      JSON.parse(JSON.stringify(def), (_key, node: { kind?: string; simultaneous?: boolean; effect?: { kind?: string } } | null) => {
        if (node?.kind === "for-each-target" && node.simultaneous !== true && MOVES.includes(node.effect?.kind ?? "")) apart = true;
        return node;
      });
      return apart;
    }).map((def) => def.name);
    expect(wrong).toEqual([]);
  });
});

describe("Boseiju, Who Endures: a land card with a basic land type, not a basic land card", () => {
  it("no question speaks of a basic land card where the search takes others", () => {
    const wrong = BUILTIN_CARDS.filter((def) => {
      let misled = false;
      JSON.parse(JSON.stringify(def), (_key, node: { prompt?: string; effect?: { kind?: string; filter?: object } } | null) => {
        const { prompt, effect } = node ?? {};
        const basic = JSON.stringify(effect?.filter ?? null).includes('"supertype":"basic"');
        if (effect?.kind === "search-library" && /\bbasic land card/.test(prompt ?? "") && !basic) misled = true;
        return node;
      });
      return misled;
    }).map((def) => def.name);
    expect(wrong).toEqual([]);
  });
});

describe("a token's name is the one its maker gives it, or else its types and \"Token\" (rules 111.4, 111.11)", () => {
  it("Mutable Explorer's Mutavault is named Mutavault: Pithing Needle stops its {1} too", () => {
    const { game, a } = table();
    a.chooseCardNameFn = () => "Mutavault";
    enter(game, "Mutable Explorer");
    const token = game.battlefield.find((id) => game.state.objects[id].isToken)!;
    const card = spawn(game, "Mutavault");
    lands(game, "Wastes", 3);
    expect([refusal(game, card, 1), refusal(game, token, 1)]).toEqual([null, null]);
    cast(game, toHand(game, "Pithing Needle"));
    expect([refusal(game, card, 1), refusal(game, token, 1)]).not.toContain(null);
  });

  it("Bitterbloom Bearer's blue and black Faerie Token goes back with the blue ones (Echoing Truth)", () => {
    const { game } = table();
    lands(game, "Island", 4);
    for (const token of ["Blue-Black Faerie Token", "Faerie Token", "Faerie Token", "Faerie Rogue Token"]) {
      game.debugApplyEffect(A, { kind: "create-token", token, count: 1 }, []);
    }
    const tokens = (): ObjectId[] => game.battlefield.filter((id) => game.state.objects[id].isToken);
    const [target] = tokens();
    // "… and all other permanents with the same name as that permanent …": not the Faerie Rogue.
    cast(game, toHand(game, "Echoing Truth"), { targets: [ref(target)] });
    expect(tokens().map((id) => game.state.objects[id].cardName)).toEqual(["Faerie Rogue Token"]);
  });

  it("each card's tokens have the names its words give them", () => {
    const tokens = new Map(TOKEN_CARDS.map((def) => [def.name, def]));
    const registry = registryOf(table().game);
    const nameIn = (key: string): string => {
      const def = tokens.get(key)!;
      return def.tokenName ?? (/\bToken\b/.test(key) && def.subtypes.length > 0 ? `${def.subtypes.join(" ")} Token` : key);
    };
    // "A token named X", "create X, a legendary … token", and "a X token" where X is a card.
    const NAME = "[A-Z][\\w'’-]*(?:,? (?:the |of )?[A-Z][\\w'’-]*)*";
    const wrong: string[] = [];
    let named = 0;
    for (const def of BUILTIN_CARDS) {
      const text = def.text.replace(/\([^)]*\)/g, "");
      if (!text.includes("token")) continue;
      const given = [
        ...text.matchAll(/\btokens? (?:with [a-z, ]+ )?named ([A-Z][^."]*)/g),
        ...text.matchAll(new RegExp(`\\b[Cc]reates? (${NAME}), an? `, "g")),
        ...[...text.matchAll(new RegExp(`\\b(?:an?|tapped|X|two|three|four) (${NAME}) tokens?\\b`, "g"))].filter(
          ([, name]) => registry.has(name) && !tokens.has(name) && !tokens.get(`${name} Token`)?.subtypes.includes(name),
        ),
      ].map(([, name]) => name);
      if (given.length === 0) continue;
      const json = JSON.stringify(def);
      const made = [...tokens.keys()].filter((key) => json.includes(JSON.stringify(key))).map(nameIn);
      for (const name of given) {
        named += 1;
        // Kobolds of Kher Keep are made from the card itself.
        if (!made.some((own) => name.startsWith(own)) && !json.includes(`"token":"${name.split(/,? (?:where|with)\b/)[0]}"`)) wrong.push(`${def.name}: ${name}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(named).toBeGreaterThan(120);
  });

  it("a name given for the types alone ends in \"Token\"", () => {
    const wrong = TOKEN_CARDS.filter((def) => def.tokenName !== undefined && def.tokenName === def.subtypes.join(" "));
    expect(wrong.map((def) => `${def.name}: ${def.tokenName}`)).toEqual([]);
  });
});

describe("an ability's source is the object it was as the ability triggered (rules 400.7, 400.7e)", () => {
  /** Archfiend's Vessel reanimated: "if it entered from your graveyard …, exile it. If you do, create a 5/5 black Demon". */
  const reanimated = (others: readonly string[]): { readonly vessel: string; readonly demons: number } => {
    const { game } = table();
    for (const other of others) spawn(game, other, B);
    const vessel = toGraveyard(game, "Archfiend's Vessel");
    lands(game, "Swamp", 1);
    cast(game, toHand(game, "Reanimate"), { targets: [ref(vessel)] });
    return { vessel: zone(game, vessel), demons: game.battlefield.filter((id) => game.state.objects[id].isToken).length };
  };

  it("Archfiend's Vessel, dead of Elesh Norn before its ability is on the stack, isn't there to exile", () => {
    expect(reanimated([])).toEqual({ vessel: "exile", demons: 1 });
    expect(reanimated(["Elesh Norn, Grand Cenobite"])).toEqual({ vessel: "graveyard", demons: 0 });
  });
});
