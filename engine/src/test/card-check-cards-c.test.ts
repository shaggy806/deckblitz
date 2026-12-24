import { describe, expect, it } from "vitest";

import type { TriggeredAbility } from "../abilities.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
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
  grant,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  loyalty,
  named,
  nextTurn,
  pickFromZone,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  registryOf,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toLibrary,
  toStep,
  zone,
  type Table,
} from "./harness.js";

/**
 * More faults in cards' own definitions and in small shared words, found when
 * the most played cards were read against their official text and rulings
 * (2026-12-24).
 */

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

/** Bob's `name`, which alice has taken. */
const taken = (game: Game, name: string): ObjectId => {
  const id = spawn(game, name, B);
  game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(id)]);
  expect(controller(game, id)).toBe(A);
  return id;
};

describe("\"Whenever a Dragon you control enters, it deals X damage\" is the Dragon's damage, not the enchantment's", () => {
  it.each(["Scourge of Valkas", "Dragon Tempest"])("%s: Dragonlord Dromoka's lifelink counts, and Dragonlord Silumgar's deathtouch", (name) => {
    const { game, a } = table();
    spawn(game, name);
    pickTargets(a, B);
    enter(game, "Dragonlord Dromoka");
    const dragons = name === "Scourge of Valkas" ? 2 : 1;
    expect([life(game, B), life(game, A)]).toEqual([20 - dragons, 20 + dragons]);
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    pickTargets(a, dreadmaw);
    enter(game, "Dragonlord Silumgar");
    expect(zone(game, dreadmaw)).toBe("graveyard");
  });

  it("a Dragon gone before the ability resolves still deals it (its ruling)", () => {
    const { game, a } = table();
    spawn(game, "Scourge of Valkas");
    pickTargets(a, B);
    const dromoka = enter(game, "Dragonlord Dromoka", A, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1);
    destroy(game, dromoka);
    settle(game);
    // The Scourge is the one Dragon left.
    expect([zone(game, dromoka), life(game, B), life(game, A)]).toEqual(["graveyard", 19, 21]);
  });

  it("nothing in the pool deals for itself what its words have the other permanent deal", () => {
    const wrong = TRIGGERS.filter(({ ability: { trigger, effect, text } }) => {
      const says = /^(?:[^,.]*— )?When(?:ever)? (?![^,.]*\bthis \w+,)[^,.]*, (?:it|that (?:\w+|\w+ \w+)) deals\b/.test(text ?? "");
      const json = JSON.stringify(effect ?? null);
      return says && "who" in trigger && trigger.who !== "self" && json.includes("\"kind\":\"damage") && !json.includes("\"from\":\"trigger-object\"");
    });
    expect(wrong.map(({ card }) => card)).toEqual([]);
  });

  it("Dragon Tempest gives haste to a creature with flying, and none to Smuggler's Copter", () => {
    const { game, a } = table();
    spawn(game, "Dragon Tempest");
    pickTargets(a, B);
    expect(keywords(game, enter(game, "Serra Angel"))).toContain("haste");
    expect(keywords(game, enter(game, "Smuggler's Copter"))).not.toContain("haste");
  });
});

describe("Defense of the Heart: \"sacrifice this enchantment, search your library …\" has no \"if you do\"", () => {
  /** Alice's third turn, the ability on the stack, two creature cards on top of her library. */
  const triggered = (): Table & { defense: ObjectId } => {
    const t = table();
    const { game, a } = t;
    const defense = spawn(game, "Defense of the Heart");
    lands(game, "Forest", 2);
    for (let i = 0; i < 3; i += 1) spawn(game, "Grizzly Bears", B);
    a.chooseFromZoneFn = (_view, eligible, _min, max) => eligible.slice(0, max);
    game.advanceUntil((s) => s.turn.number === 3 && s.turn.step === "upkeep" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    toLibrary(game, "Llanowar Elves");
    toLibrary(game, "Craw Wurm");
    return { ...t, defense };
  };
  const found = (game: Game): number => named(game, "Llanowar Elves", A).length + named(game, "Craw Wurm", A).length;

  it("destroyed in response, its ability still searches (ruling 2023-09-01)", () => {
    const there = triggered();
    settle(there.game);
    expect([zone(there.game, there.defense), found(there.game)]).toEqual(["graveyard", 2]);

    const { game, defense } = triggered();
    cast(game, toHand(game, "Naturalize"), { targets: [ref(defense)] });
    expect([zone(game, defense), found(game)]).toEqual(["graveyard", 2]);
  });
});

describe("Victimize: \"Sacrifice a creature. If you do, …\" is done as it resolves, not paid to cast it (its rulings)", () => {
  /** Victimize cast on a Craw Wurm and a Hill Giant in the graveyard, bob to answer it. */
  const onTheStack = (creature?: string): { game: Game; spell: ObjectId; cards: readonly ObjectId[]; zones: () => string[] } => {
    const { game } = table();
    lands(game, "Swamp", 3);
    lands(game, "Underground Sea", 3, B);
    const fodder = creature === undefined ? [] : [spawn(game, creature)];
    const cards = [toGraveyard(game, "Craw Wurm"), toGraveyard(game, "Hill Giant")];
    const spell = toHand(game, "Victimize");
    cast(game, spell, { targets: cards.map(ref), settle: false });
    game.advanceUntil((s) => s.priority.holder === B);
    return { game, spell, cards, zones: () => [...fodder, ...cards].map((id) => zone(game, id)) };
  };

  it("the creature is sacrificed as it resolves, and not at all if it's countered", () => {
    const { game, zones } = onTheStack("Grizzly Bears");
    expect(zones()).toEqual(["battlefield", "graveyard", "graveyard"]);
    settle(game);
    expect(zones()).toEqual(["graveyard", "battlefield", "battlefield"]);

    const countered = onTheStack("Grizzly Bears");
    cast(countered.game, toHand(countered.game, "Cancel", B), { player: B, targets: [ref(countered.spell)] });
    expect(countered.zones()).toEqual(["battlefield", "graveyard", "graveyard"]);
  });

  it("with no creature it can be cast, and returns nothing", () => {
    const { game, zones } = onTheStack();
    settle(game);
    expect(zones()).toEqual(["graveyard", "graveyard"]);
  });

  it("with one of the two gone it still sacrifices, and returns the other", () => {
    const { game, cards, zones } = onTheStack("Grizzly Bears");
    cast(game, toHand(game, "Cremate", B), { player: B, targets: [ref(cards[0])] });
    expect(zones()).toEqual(["graveyard", "exile", "battlefield"]);
  });

  it("no card has a cost to cast it that its words don't call one", () => {
    const wrong = BUILTIN_CARDS.filter((def) => def.additionalCost != null && !/additional cost|costs \d+ life more to cast/i.test(def.text));
    expect(wrong.map((def) => def.name)).toEqual([]);
  });
});

describe("words a definition had left out", () => {
  it("Blightning: \"target player or planeswalker\", and that planeswalker's controller discards", () => {
    const { game } = table();
    lands(game, "Badlands", 3);
    const karn = spawn(game, "Karn, Scion of Urza", B);
    toHand(game, "Forest", B);
    toHand(game, "Forest", B);
    const before = { loyalty: counters(game, karn, "loyalty"), cards: hand(game, B).length };
    cast(game, toHand(game, "Blightning"), { targets: [ref(karn)] });
    expect([counters(game, karn, "loyalty"), hand(game, B).length, life(game, B)]).toEqual([before.loyalty - 3, before.cards - 2, 20]);
  });

  it("Blinkmoth Nexus: \"{1}, {T}: Target Blinkmoth creature gets +1/+1 until end of turn\"", () => {
    const { game } = table();
    lands(game, "Wastes", 2);
    const [nexus, other] = lands(game, "Blinkmoth Nexus", 2);
    activate(game, nexus, 1);
    activate(game, other, 2, { targets: [ref(nexus)] });
    expect([pt(game, nexus), game.state.objects[other].tapped]).toEqual([{ power: 2, toughness: 2 }, true]);
  });
});

describe("Plaguecrafter: \"Each player who can't discards a card\"", () => {
  it("one whose only creature can't be sacrificed can't (Alexios's and Assault Suit's rulings)", () => {
    const bobWith = (creature: string, suit = false): string => {
      const { game } = table();
      const id = spawn(game, creature, B);
      if (suit) game.state.objects[spawn(game, "Assault Suit", B)].attachedTo = id;
      const before = hand(game, B).length;
      enter(game, "Plaguecrafter");
      return `${zone(game, id)}, ${before - hand(game, B).length} discarded`;
    };
    expect(bobWith("Grizzly Bears")).toBe("graveyard, 0 discarded");
    expect(bobWith("Alexios, Deimos of Kosmos")).toBe("battlefield, 1 discarded");
    expect(bobWith("Grizzly Bears", true)).toBe("battlefield, 1 discarded");
  });
});

describe("\"at the beginning of the next turn's upkeep\" is never an upkeep step added to this turn (rules 500.8, 500.10)", () => {
  /** Alice's cards drawn by the end of a combat in which Obeka deals 2 damage, or none, and by bob's draw step. */
  const drawn = (attacks: boolean, use: (game: Game) => void): { thisTurn: number; byTheNext: number } => {
    const { game, a } = table();
    const obeka = spawn(game, "Obeka, Splitter of Seconds");
    lands(game, "Island", 3);
    use(game);
    const before = hand(game).length;
    attack(game, a, attacks ? [obeka] : []);
    expect([game.state.turn.number, life(game, B)]).toEqual([1, attacks ? 18 : 20]);
    const thisTurn = hand(game).length - before;
    nextTurn(game, "draw");
    return { thisTurn, byTheNext: hand(game).length - before };
  };

  it.each<[string, (game: Game) => void]>([
    ["Mishra's Bauble", (game) => activate(game, spawn(game, "Mishra's Bauble"), 0, { targets: [ref(B)] })],
    [
      "Arcane Denial",
      (game) => {
        const bolt = toHand(game, "Shock");
        lands(game, "Mountain", 1);
        cast(game, bolt, { targets: [ref(B)], settle: false });
        cast(game, toHand(game, "Arcane Denial"), { targets: [ref(bolt)] });
      },
    ],
  ])("%s, beside Obeka, Splitter of Seconds", (_name, use) => {
    // Alice countered her own spell with the Denial, and draws none of the two she may for it.
    expect(drawn(false, use)).toEqual({ thisTurn: 0, byTheNext: 1 });
    expect(drawn(true, use)).toEqual({ thisTurn: 0, byTheNext: 1 });
  });

  it("every card that says a step of the next turn waits for that turn, and no other does", () => {
    const wrong: string[] = [];
    for (const def of BUILTIN_CARDS) {
      const visit = (node: unknown): void => {
        if (node === null || typeof node !== "object") return;
        for (const [key, child] of Object.entries(node)) {
          if ((key === "at" || key === "returnAt") && typeof child === "object" && child !== null && "step" in child) {
            const { which } = child as { readonly which?: string };
            const says = /\bnext turn's upkeep|\bstep (?:of|on) (?:your|that player's) next turn|\bnext turn\b.* that turn's end step/i.test(def.text);
            if (says !== (which === "next-turn")) wrong.push(def.name);
          }
          visit(child);
        }
      };
      visit(def);
    }
    expect(wrong).toEqual([]);
  });
});

describe("\"Return it to the battlefield\", with no word of whose control, is under the control of whoever returns it (rule 110.2a)", () => {
  it("Gift of Immortality comes back to alice's Bears under alice's control, though bob owns it", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears");
    const gift = taken(game, "Gift of Immortality");
    game.state.objects[gift].attachedTo = bears;
    destroy(game, bears);
    expect([zone(game, bears), zone(game, gift)]).toEqual(["battlefield", "graveyard"]);
    toStep(game, "end");
    settle(game);
    expect([game.state.objects[gift].attachedTo, controller(game, gift)]).toEqual([bears, A]);
  });

  it("Nine-Lives Familiar too, as it dies, and Shiva, exiled by her last chapter", () => {
    const { game } = table();
    const cat = taken(game, "Nine-Lives Familiar");
    game.state.objects[cat].counters.revival = 3;
    destroy(game, cat);
    toStep(game, "end");
    settle(game);
    expect([zone(game, cat), controller(game, cat), counters(game, cat, "revival")]).toEqual(["battlefield", A, 2]);

    const shiva = taken(game, "Shiva, Warden of Ice");
    game.state.objects[shiva].counters.lore = 2;
    const stint = game.state.objects[shiva].zoneChangeCount ?? 0;
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "lore", amount: 1 }, [ref(shiva)]);
    settle(game);
    expect([(game.state.objects[shiva].zoneChangeCount ?? 0) > stint, zone(game, shiva), controller(game, shiva)]).toEqual([true, "battlefield", A]);
  });

  /** Cards that return only cards their controller owns: from a graveyard or an exile of theirs, or that they owned as they left. */
  const OWN: ReadonlySet<string> = new Set(["Cosima, God of the Voyage", "Daretti, Scrap Savant", "Darigaaz Reincarnated", "Deathmist Raptor", "Lynde, Cheerful Tormentor", "Shirei, Shizo's Caretaker", "Yorion, Sky Nomad"]);

  it("no other card leaves it to the owner's by saying nothing", () => {
    const wrong = new Set<string>();
    let asked = 0;
    for (const def of BUILTIN_CARDS) {
      const look = (node: unknown): void => {
        if (node === null || typeof node !== "object") return;
        const { text, effect } = node as { readonly text?: unknown; readonly effect?: unknown };
        if (typeof text === "string" && effect !== null && typeof effect === "object") {
          const words = text.replace(/\([^)]*\)/g, "");
          const returns = words.split(/(?<=\.["”]?)\s+|\n/).filter((s) => /\breturns? (?!to\b|target\b|all\b|each\b)[^.]*\bto the battlefield/i.test(s));
          const silent = returns.some((s) => !/\bunder\b[^.]*\bcontrol|\bfrom your graveyard|\bthat player\b/i.test(s));
          if (silent && !/\bin(?:to)? your graveyard/i.test(words) && !OWN.has(def.name)) {
            asked += 1;
            const theirs: boolean[] = [];
            JSON.parse(JSON.stringify(effect), (_key, value: { kind?: unknown; target?: unknown; under?: unknown; underYourControl?: unknown } | null) => {
              const returned = value?.kind === "flicker" || (value?.kind === "put-onto-battlefield" && typeof value.target !== "number");
              if (returned) theirs.push(value.under === undefined && value.underYourControl !== true);
              return value;
            });
            if (theirs.length > 0 && theirs.every((owners) => owners)) wrong.add(def.name);
          }
        }
        for (const child of Object.values(node)) look(child);
      };
      look(def);
    }
    expect([...wrong]).toEqual([]);
    expect(asked).toBeGreaterThan(15);
  });
});

describe("one \"deals\" is one damage event, whatever it's dealt to (rules 608.2f, 702.15e)", () => {
  it("Drakuseth, Maw of Flames: 4 damage and 3 to each of two others are one life gain for its lifelink", () => {
    const { game, a } = table({ life: 40 });
    const drakuseth = spawn(game, "Drakuseth, Maw of Flames");
    // "Whenever you gain life", and "whenever a red source you control deals damage to one or more permanents and/or players".
    const [pridemate, terror] = [spawn(game, "Ajani's Pridemate"), spawn(game, "The Red Terror")];
    const giants = [spawn(game, "Hill Giant", B), spawn(game, "Hill Giant", B)];
    grant(game, drakuseth, "lifelink");
    pickTargets(a, B, ...giants);
    a.declareAttackersFn = () => [{ attacker: drakuseth, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.zones.shared.stack.length > 0 && s.awaiting === null);
    settle(game);
    expect([life(game, A), life(game, B), ...giants.map((id) => zone(game, id))]).toEqual([50, 36, "graveyard", "graveyard"]);
    expect([counters(game, pridemate), counters(game, terror)]).toEqual([1, 1]);
  });

  it("no card deals in several what its words deal at once", () => {
    type Node = { readonly kind?: string; readonly text?: unknown; readonly simultaneous?: boolean; readonly effects?: readonly Node[]; readonly effect?: Node };
    const wrong = new Set<string>();
    for (const def of BUILTIN_CARDS) {
      /** `text`: the words nearest above. */
      const visit = (value: unknown, text: string): void => {
        if (value === null || typeof value !== "object") return;
        const node = value as Node;
        const words = typeof node.text === "string" ? node.text.replace(/\([^)]*\)/g, "") : text;
        if (node.simultaneous === true) return;
        if (node.kind === "sequence" && Array.isArray(node.effects)) {
          let run = 0;
          const most = Math.max(...node.effects.map((e) => (run = /^damage(?:-all|-divided)?$/.test(e.kind ?? "") ? run + 1 : 0)));
          if (most > 1 && (words.match(/\bdeals?\b/g) ?? []).length < most) wrong.add(def.name);
        }
        if (/^for-each-(?:target|vote|player)$/.test(node.kind ?? "") && node.effect?.kind === "damage") wrong.add(def.name);
        for (const child of Object.values(node)) visit(child, words);
      };
      visit(def, def.text);
    }
    expect([...wrong]).toEqual([]);
  });
});

describe("shuffling several things into one library, by one instruction, shuffles it once (rules 701.24c-d)", () => {
  /** What bob's Cosi's Trickster counts ("whenever an opponent shuffles their library, you may put a +1/+1 counter on it") as alice does `use`. */
  const shuffles = (use: (game: Game) => void): number => {
    const { game, b } = table();
    toGraveyard(game, "Grizzly Bears");
    lands(game, "Island", 6);
    const trickster = spawn(game, "Cosi's Trickster", B);
    pickModes(b, 0);
    use(game);
    return counters(game, trickster);
  };

  it("Elixir of Immortality, from the battlefield, and gone from it by then", () => {
    expect(
      shuffles((game) => {
        const elixir = spawn(game, "Elixir of Immortality");
        activate(game, elixir);
        expect([zone(game, elixir), graveyard(game).length, life(game)]).toEqual(["library", 0, 25]);
      }),
    ).toBe(1);
    // "If it's anywhere else by that time …, it remains where it is and you shuffle just your graveyard into your library."
    expect(
      shuffles((game) => {
        const elixir = spawn(game, "Elixir of Immortality");
        activate(game, elixir, 0, { settle: false });
        game.debugApplyEffect(B, { kind: "exile", target: 0 }, [ref(elixir)]);
        settle(game);
        expect([zone(game, elixir), graveyard(game).length]).toEqual(["exile", 0]);
      }),
    ).toBe(1);
  });

  it("Floodpits Drowner and a creature of the same owner, and Teferi's last ability's many permanents", () => {
    expect(
      shuffles((game) => {
        const [drowner, bears] = [spawn(game, "Floodpits Drowner"), spawn(game, "Grizzly Bears")];
        game.state.objects[bears].counters.stun = 1;
        activate(game, drowner, 0, { targets: [ref(bears)] });
        expect([zone(game, drowner), zone(game, bears)]).toEqual(["library", "library"]);
      }),
    ).toBe(1);
    const { game, a } = table();
    const permanents = [spawn(game, "Grizzly Bears", B), spawn(game, "Hill Giant", B), spawn(game, "Sol Ring", B)];
    const trickster = spawn(game, "Cosi's Trickster");
    pickModes(a, 0);
    loyalty(game, spawn(game, "Teferi, Temporal Pilgrim"), -12, { atLeast: 12, targets: [ref(B)] });
    expect(permanents.filter((id) => zone(game, id) === "battlefield")).toEqual([]);
    expect(counters(game, trickster)).toBe(1);
  });
});

describe("\"target opponent may have you draw\": not where you can't (rules 121.2b, 121.3a, 608.2d)", () => {
  /** Bob takes the first thing he is offered, with Narset ("each opponent can't draw more than one card each turn") or not. */
  const board = (narset: boolean): Table & { asked: () => number } => {
    const t = table();
    if (narset) spawn(t.game, "Narset, Parter of Veils", B);
    for (let i = 0; i < 3; i += 1) toLibrary(t.game, "Grizzly Bears");
    pickTargets(t.a, B);
    let asked = 0;
    t.b.chooseModesFn = () => {
      asked += 1;
      return [0];
    };
    return { ...t, asked: () => asked };
  };

  it("Combustible Gearhulk: bob isn't asked, alice mills three, and he is dealt their 6", () => {
    const entersBeside = (narset: boolean): number[] => {
      const { game, asked } = board(narset);
      const before = hand(game).length;
      enter(game, "Combustible Gearhulk");
      return [asked(), hand(game).length - before, graveyard(game).length, life(game, B)];
    };
    expect(entersBeside(false)).toEqual([1, 3, 0, 20]);
    expect(entersBeside(true)).toEqual([0, 0, 3, 14]);
  });

  it("Shakedown Heavy: bob can't have her draw, so it isn't untapped and stays in combat", () => {
    const attackBeside = (narset: boolean): number[] => {
      const { game, a, asked } = board(narset);
      const heavy = spawn(game, "Shakedown Heavy");
      attack(game, a, [heavy]);
      return [asked(), life(game, B)];
    };
    expect(attackBeside(false)).toEqual([1, 20]);
    expect(attackBeside(true)).toEqual([0, 14]);
  });

  it("every card that says so says which choice that is", () => {
    const wrong: string[] = [];
    for (const def of BUILTIN_CARDS) {
      const json = JSON.stringify(def, (_key, value: unknown) => (value === undefined ? null : value));
      if (!/\b(?:opponent|player) may have you draw\b/.test(def.text)) continue;
      if (!json.includes('"mayHave":true') && !/"prompt":"[^"]*","effect":\{"kind":"sequence","effects":\[\]\},"ifDid"/.test(json)) wrong.push(def.name);
    }
    expect(wrong).toEqual([]);
  });
});

describe("\"a creature destroyed this way\" isn't the Aura umbra armor had destroyed instead (rule 702.89a)", () => {
  /** Bob's Craw Wurm, wearing Hyena Umbra or not, and what alice has gained, drawn and bob has made once `spell` or its ability resolves. */
  const against = (spell: string, umbra: boolean): { wurm: string; umbra?: string; life: number; drawn: number; tokens: number } => {
    const { game, a } = table();
    for (const land of ["Plains", "Swamp"]) lands(game, land, 8);
    const wurm = spawn(game, "Craw Wurm", B);
    const aura = umbra ? spawn(game, "Hyena Umbra", B) : undefined;
    if (aura !== undefined) game.state.objects[aura].attachedTo = wurm;
    pickModes(a, 0);
    pickTargets(a, wurm);
    const card = toHand(game, spell);
    const before = hand(game).length - 1;
    const targeted = registryOf(game).get(spell).targets.length > 0;
    cast(game, card, targeted ? { targets: [ref(wurm)] } : {});
    return {
      wurm: zone(game, wurm),
      ...(aura !== undefined ? { umbra: zone(game, aura) } : {}),
      life: life(game) - 20,
      drawn: hand(game).length - before,
      tokens: game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].isToken).length,
    };
  };

  it.each([
    ["Noxious Gearhulk", { life: 4, drawn: 0, tokens: 0 }],
    ["Fumigate", { life: 1, drawn: 0, tokens: 0 }],
    ["Decree of Pain", { life: 0, drawn: 1, tokens: 0 }],
    ["Saw in Half", { life: 0, drawn: 0, tokens: 2 }],
  ])("%s", (spell, gives) => {
    expect(against(spell, false)).toEqual({ wurm: "graveyard", ...gives });
    expect(against(spell, true)).toEqual({ wurm: "battlefield", umbra: "graveyard", life: 0, drawn: 0, tokens: 0 });
  });

  it("every card that says what kind was destroyed this way asks for it", () => {
    const wrong = new Set<string>();
    for (const def of BUILTIN_CARDS) {
      /** `words`: the text nearest above; `above`: what holds the reference, whose filter may be the one. */
      const look = (value: unknown, words: string, above: { readonly kind?: unknown; readonly filter?: unknown; readonly ofMatching?: unknown }): void => {
        if (value === null || typeof value !== "object") return;
        const node = value as { readonly kind?: unknown; readonly what?: unknown; readonly thisWay?: unknown; readonly text?: unknown; readonly byBlockedBy?: unknown };
        const text = typeof node.text === "string" ? node.text.replace(/\([^)]*\)/g, "") : words;
        const what = node.kind === "this-way" ? node.what : node.thisWay;
        // Only among the targets, or among what a Wall blocked: no Aura is either.
        if ((what === "destroyed" || what === "died") && node.byBlockedBy === undefined && above.kind !== "for-each-target") {
          const names = /\b(?:creature|artifact|planeswalker|land|Mountain)s?\b(?:(?!permanent)[^.])*\b(?:destroyed|dies|died|put into a graveyard) this way/i.test(text);
          if (names && !/"(?:type|types|typesAnyOf|subtype)":/.test(JSON.stringify([node, above.filter, above.ofMatching]))) wrong.add(def.name);
        }
        for (const child of Object.values(node)) look(child, text, Array.isArray(node) ? above : node);
      };
      look(def, def.text, {});
    }
    expect([...wrong]).toEqual([]);
  });
});

describe("Cloud, Midgar Mercenary: \"if a triggered ability of Cloud or an Equipment attached to it triggers\"", () => {
  const equipped = (game: Game, equipment: string, player: PlayerId = A): { cloud: ObjectId; it: ObjectId } => {
    const [cloud, it] = [spawn(game, "Cloud, Midgar Mercenary"), spawn(game, equipment, player)];
    game.state.objects[cloud].counters["+1/+1"] = 2;
    game.debugApplyEffect(player, { kind: "attach", target: 0 }, [ref(cloud)], { source: it });
    expect(game.state.objects[it].attachedTo).toBe(cloud);
    return { cloud, it };
  };

  it.each([A, B])("an Equipment of anyone's: %s's Skullclamp draws four as he dies", (player) => {
    const { game } = table();
    const { cloud } = equipped(game, "Skullclamp", player);
    const before = hand(game, player).length;
    destroy(game, cloud);
    expect(hand(game, player).length - before).toBe(4);
  });

  it("the ability it has as it's put into the graveyard looks back to when it was on him (rule 603.10a)", () => {
    const { game, a } = table();
    lands(game, "Plains", 4);
    pickModes(a, 0);
    const { cloud, it } = equipped(game, "Krovod Haunch");
    destroy(game, it);
    expect([zone(game, it), zone(game, cloud)]).toEqual(["graveyard", "battlefield"]);
    // "You may pay {1}{W}. If you do, create two 1/1 white Dog creature tokens", twice.
    expect(tokensNamed(game, "1/1 White Dog Token", A)).toBe(4);
    // On another creature it triggers once.
    const other = table();
    lands(other.game, "Plains", 4);
    pickModes(other.a, 0);
    spawn(other.game, "Cloud, Midgar Mercenary");
    const haunch = spawn(other.game, "Krovod Haunch");
    other.game.debugApplyEffect(A, { kind: "attach", target: 0 }, [ref(spawn(other.game, "Grizzly Bears"))], { source: haunch });
    destroy(other.game, haunch);
    expect(tokensNamed(other.game, "1/1 White Dog Token", A)).toBe(2);
  });
});

describe("Kodama of the East Tree: \"if it wasn't put onto the battlefield with this ability\"", () => {
  it("what Auspicious Starrix's ability puts there wasn't, though Starrix has mutated onto Kodama (rule 702.140e)", () => {
    const { game, a } = table();
    const kodama = spawn(game, "Kodama of the East Tree");
    lands(game, "Forest", 6);
    toLibrary(game, "Craw Wurm");
    const elves = toHand(game, "Llanowar Elves");
    const mystics = [toHand(game, "Elvish Mystic"), toHand(game, "Elvish Mystic")];
    pickFromZone(a, elves);
    // "Whenever this creature mutates, exile cards from the top of your library until you exile X permanent cards, … Put those permanent cards onto the battlefield."
    cast(game, toHand(game, "Auspicious Starrix"), { overload: true, targets: [ref(kodama)] });
    expect([named(game, "Craw Wurm", A).length, zone(game, elves)]).toEqual([1, "battlefield"]);
    // What its own ability puts there it still doesn't hear: one Mystic for a Hill Giant, not both.
    a.chooseFromZoneFn = (_view, eligible) => eligible.filter((id) => mystics.includes(id)).slice(0, 1);
    enter(game, "Hill Giant");
    expect(mystics.map((id) => zone(game, id)).sort()).toEqual(["battlefield", "hand"]);
  });
});

describe("\"Do this only once each turn\" asks whether its source's controller has (rule 603.2h)", () => {
  /** Bob takes `id` for the turn. */
  const bobTakes = (game: Game, id: ObjectId): void => {
    game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: true }, [ref(id)]);
    expect(controller(game, id)).toBe(B);
  };

  it("Ondu Spiritdancer: alice has copied an enchantment, so she may not again; bob, who takes it, may", () => {
    const { game, a, b } = table();
    const dancer = spawn(game, "Ondu Spiritdancer");
    pickModes(a, 0);
    pickModes(b, 0);
    enter(game, "Glorious Anthem");
    enter(game, "Bad Moon");
    bobTakes(game, dancer);
    enter(game, "Honor of the Pure", B);
    const copies = (name: string): number => named(game, name).length - 1;
    expect(["Glorious Anthem", "Bad Moon", "Honor of the Pure"].map(copies)).toEqual([1, 0, 1]);
  });

  it("Planetarium of Wan Shi Tong: the same for \"you may cast that card\"", () => {
    const { game, a, b } = table();
    const planetarium = spawn(game, "Planetarium of Wan Shi Tong");
    for (const [player, seat] of [[A, a], [B, b]] as const) {
      seat.chooseCastNowFn = (_view, { casts: [way] }) =>
        way === undefined ? null : { type: "cast-spell", player, card: way.card, targets: [], via: "effect", free: true };
    }
    const scry = (player: PlayerId): number => {
      toLibrary(game, "Llanowar Elves", player);
      game.debugApplyEffect(player, { kind: "scry", amount: 1 });
      settle(game);
      return named(game, "Llanowar Elves", player).length;
    };
    expect([scry(A), scry(A)]).toEqual([1, 1]);
    bobTakes(game, planetarium);
    expect(scry(B)).toBe(1);
  });
});

describe("\"attacks that opponent if able\" binds nobody to pay to attack them (rule 508.1d), nor to attack another instead", () => {
  /** Whether alice may attack with `attackers` alone, as her attackers are declared. */
  const mayAttackWith = (game: Game, attackers: readonly { attacker: ObjectId; defender: PlayerId }[]): string | null =>
    game.canDispatch({ type: "declare-attackers", player: A, attackers });

  it("encore: with Propaganda on bob's side, his token needn't attack at all (Impulsive Pilferer's rulings)", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Propaganda", B);
    const pilferer = toGraveyard(game, "Impulsive Pilferer");
    lands(game, "Mountain", 4);
    activate(game, pilferer, 0);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    const offer = game.legalActions(A).find((o) => o.kind === "declare-attackers");
    if (offer?.kind !== "declare-attackers") throw new Error("no attack offered");
    const tokens = named(game, "Impulsive Pilferer", A);
    const carols = tokens.filter((id) => offer.defendersFor[id].length === 1);
    expect([tokens.length, carols.map((id) => offer.defendersFor[id])]).toEqual([2, [[C]]]);
    expect(offer.mustAttack).toEqual(carols);
    expect(mayAttackWith(game, [{ attacker: carols[0], defender: C }])).toBeNull();
    // Carol's costs nothing, so it must.
    expect(mayAttackWith(game, [])).not.toBeNull();
  });

  it.each([true, false])("Alluring Siren, her controller behind Propaganda: %s", (taxed) => {
    const { game } = table({ players: 3 });
    const bears = spawn(game, "Grizzly Bears");
    const siren = spawn(game, "Alluring Siren", B);
    if (taxed) spawn(game, "Propaganda", B);
    game.advanceUntil((s) => s.priority.holder === B);
    activate(game, siren, 0, { player: B, targets: [ref(bears)] });
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    expect(mayAttackWith(game, []) === null).toBe(taxed);
  });
});

describe("\"deals 1 damage to the player or planeswalker it's attacking\"", () => {
  /** Alice's `attacker` declared at `at`, its trigger (or `watcher`'s about it) on the stack with bob to answer. */
  const declared = (watcher: string | null, attacker: string, at: (t: Table) => PlayerId | ObjectId): Table & { attacker: ObjectId; at: PlayerId | ObjectId } => {
    const t = table({ players: 3 });
    if (watcher !== null) spawn(t.game, watcher);
    const id = spawn(t.game, attacker);
    if (watcher === "Mage Slayer") t.game.debugApplyEffect(A, { kind: "attach", target: 0 }, [ref(id)], { source: named(t.game, watcher)[0] });
    lands(t.game, "Island", 3, B);
    const defender = at(t);
    t.a.declareAttackersFn = () => [{ attacker: id, defender }];
    t.game.advanceUntil((s) => s.turn.step === "declare-attackers" && s.zones.shared.stack.length === 1 && s.priority.holder === B);
    return { ...t, attacker: id, at: defender };
  };
  /** Alice's own Siege, which bob protects. */
  const siege = ({ game }: Table): ObjectId => {
    const id = enter(game, "Invasion of Zendikar");
    expect(counters(game, id, "defense")).toBe(3);
    return id;
  };
  const CARDS = [["Hellrider", "Grizzly Bears"], ["Raid Bombardment", "Grizzly Bears"], ["Mage Slayer", "Memnite"], [null, "Scorch Spitter"]] as const;

  it.each(CARDS)("not to a battle: %s, %s", (watcher, attacker) => {
    const { game, at } = declared(watcher, attacker, siege);
    game.advanceUntil((s) => s.zones.shared.stack.length === 0);
    expect(counters(game, at as ObjectId, "defense")).toBe(3);
  });

  it.each(CARDS)("the one it's attacking as it resolves, once Misleading Signpost has sent it on (rules 508.7a, 608.2h): %s, %s", (watcher, attacker) => {
    const t = declared(watcher, attacker, () => B);
    const { game, b } = t;
    pickTargets(b, t.attacker);
    b.chooseAttackTargetsFn = (_view, creatures) => creatures.map((c) => ({ object: c.object, target: C }));
    cast(game, toHand(game, "Misleading Signpost", B), { player: B, settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length === 0);
    expect([game.state.objects[t.attacker].attacking, life(game, B), life(game, C)]).toEqual([C, 20, 19]);
  });

  it("the one it was attacking, if it has left the battlefield (Raid Bombardment's ruling); nobody, if it has only left combat (Fathom Fleet Swordjack's)", () => {
    const after = (effect: { kind: "exile" | "remove-from-combat" }): number => {
      const t = declared("Raid Bombardment", "Grizzly Bears", () => B);
      t.game.debugApplyEffect(B, { ...effect, target: 0 }, [ref(t.attacker)]);
      t.game.advanceUntil((s) => s.zones.shared.stack.length === 0);
      return life(t.game, B);
    };
    expect([after({ kind: "exile" }), after({ kind: "remove-from-combat" })]).toEqual([19, 20]);
  });

  it("Myr Battlesphere, attacking a battle, gets +X/+0 and deals nothing", () => {
    const t = declared(null, "Myr Battlesphere", (board) => {
      pickPermanents(board.a, spawn(board.game, "Myr Retriever"), spawn(board.game, "Myr Retriever"));
      return siege(board);
    });
    t.game.advanceUntil((s) => s.zones.shared.stack.length === 0);
    expect([pt(t.game, t.attacker).power, counters(t.game, t.at as ObjectId, "defense")]).toEqual([6, 3]);
  });
});

describe("\"You and target opponent each draw a card\": the active player draws first (rule 121.2c)", () => {
  /** Bob's cards after "the next time you would draw a card this turn, each opponent discards a card instead" of alice's is met by `draws`, his hand empty before. */
  const left = (draws: (game: Game) => void): number => {
    const { game } = table({ openingHandSize: 0 });
    nextTurn(game);
    expect([game.state.turn.number, hand(game, B).length]).toEqual([2, 1]);
    game.debugApplyEffect(B, { kind: "discard-hand", who: "you" });
    lands(game, "Swamp", 2);
    const alice = (): void => game.advanceUntil((s) => s.priority.holder === A);
    alice();
    activate(game, spawn(game, "Words of Waste"));
    alice();
    draws(game);
    settle(game);
    return hand(game, B).length;
  };

  it.each<[string, (game: Game) => void]>([
    ["Loran of the Third Path", (game) => activate(game, spawn(game, "Loran of the Third Path"), 0, { targets: [ref(B)], settle: false })],
    ["Teyo, Geometric Tactician", (game) => game.debugApplyEffect(A, registryOf(game).get("Teyo, Geometric Tactician").activated[0].effect!, [ref(B)])],
    // "Two target players each draw a card."
    ["Gleaming Splendor", (game) => game.debugApplyEffect(A, registryOf(game).get("Gleaming Splendor").activated[0].effect!, [ref(A), ref(B)])],
  ])("%s: on bob's turn he draws, and then discards that card to alice's replaced draw", (_name, draws) => {
    expect(left(draws)).toBe(0);
  });

  it("no card that has several \"each draw\" has them do it in an order of its own", () => {
    const wrong = new Set<string>();
    for (const def of BUILTIN_CARDS) {
      /** `words`: the text nearest above. */
      const visit = (value: unknown, words: string): void => {
        if (value === null || typeof value !== "object") return;
        const node = value as { readonly kind?: unknown; readonly text?: unknown; readonly effects?: readonly { readonly kind?: unknown; readonly who?: unknown; readonly target?: unknown }[] };
        const text = typeof node.text === "string" ? node.text : words;
        const drawers = node.kind === "sequence" ? (node.effects ?? []).filter((e) => e.kind === "draw").map((e) => JSON.stringify(e.target ?? e.who ?? "you")) : [];
        if (new Set(drawers).size > 1 && /\beach draws?\b/i.test(text)) wrong.add(def.name);
        for (const child of Object.values(node)) visit(child, text);
      };
      visit(def, def.text);
    }
    expect([...wrong]).toEqual([]);
  });
});

describe("Hit It!, as its Oracle text has read since October 2026", () => {
  it("reveals the five cards it takes a land from", () => {
    const { game } = table();
    const land = toLibrary(game, "Forest");
    const top = game.state.zones.perPlayer[A].library.slice(0, 5);
    const from = game.state.eventSeq;
    enter(game, "Hit It!");
    expect([zone(game, land), graveyard(game, A).length]).toEqual(["battlefield", 4]);
    const shown = game.state.eventLog.flatMap((e) => (e.seq >= from && e.type === "cards-revealed" ? [...e.objects] : []));
    expect(shown.sort()).toEqual([...top].sort());
  });
});

describe("\"Your graveyard\": not every graveyard, nor the one another player's card goes to when you controlled it (rule 400.3)", () => {
  it("Skyfisher Spider: a life for each creature card in alice's, and bob's Spider isn't exiled from his", () => {
    const { game, a } = table();
    pickModes(a, 0);
    toGraveyard(game, "Hill Giant");
    toGraveyard(game, "Grizzly Bears", B);
    const own = spawn(game, "Skyfisher Spider");
    destroy(game, own);
    expect([life(game, A), zone(game, own)]).toEqual([22, "exile"]);
    const his = taken(game, "Skyfisher Spider");
    destroy(game, his);
    expect([life(game, A), zone(game, his)]).toEqual([23, "graveyard"]);
  });

  it.each(["Mosswood Dreadknight", "Hildibrand Manderville"])("%s: alice may cast hers as an Adventure, not bob's", (name) => {
    const { game } = table();
    for (const land of ["Swamp", "Forest", "Plains"]) lands(game, land, 3);
    const offered = (card: ObjectId): boolean => game.legalActions(A).some((o) => o.kind === "cast-spell" && o.card === card);
    for (const [card, may] of [[spawn(game, name), true], [taken(game, name), false]] as const) {
      destroy(game, card);
      expect([zone(game, card), offered(card)]).toEqual(["graveyard", may]);
    }
  });

  // A Genju you took from another player lies in that player's graveyard.
  it("every card that returns, exiles or casts itself from there as it or its host dies asks whose it is", () => {
    const asked = TRIGGERS.filter(
      ({ card, ability: { trigger, text, fromGraveyard } }) =>
        fromGraveyard !== true &&
        (trigger.on === "dies" || trigger.on === "leaves-battlefield") &&
        /\b(?:return|exile|cast) (?:this card|it) from your graveyard\b/i.test((text ?? "").replaceAll(card, "this card")),
    );
    expect(asked.length).toBeGreaterThan(9);
    expect(asked.filter(({ ability }) => !JSON.stringify(ability.effect).includes('"ownedBy":"you"')).map(({ card }) => card)).toEqual([]);
  });

  it("no card counts the cards of every graveyard where it names yours", () => {
    const wrong = new Set<string>();
    let asked = 0;
    for (const def of BUILTIN_CARDS) {
      /** `words`: the text nearest above. */
      const visit = (value: unknown, words: string): void => {
        if (value === null || typeof value !== "object") return;
        const node = value as { readonly text?: unknown; readonly countInGraveyard?: unknown; readonly forEachPlayer?: unknown; readonly forTarget?: unknown; readonly forPlayer?: unknown };
        const text = typeof node.text === "string" ? node.text : words;
        if (node.countInGraveyard !== undefined && /\byour graveyard\b/i.test(text) && !/\bgraveyards\b/i.test(text)) {
          asked += 1;
          const whose = node.forEachPlayer ?? node.forTarget ?? node.forPlayer;
          if (whose === undefined && !/"(?:ownedBy|controlledBy)":"you"/.test(JSON.stringify(node.countInGraveyard))) wrong.add(def.name);
        }
        for (const child of Object.values(node)) visit(child, text);
      };
      visit(def, def.text);
    }
    expect([...wrong]).toEqual([]);
    expect(asked).toBeGreaterThan(100);
  });
});
