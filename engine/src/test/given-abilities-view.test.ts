/**
 * What the view says a permanent has from other cards (a bug report,
 * 2026-12-31: "protection granted to permanents by other effects doesn't show
 * up when hovering that permanent … it definitely works but it isn't listed
 * like other keywords are"). Protection and "hexproof from" take a quality, so
 * no `Keyword` names them, and the view never sent them; nor did it write out
 * an ability a static gives (ward, undying, a quoted one), only what a
 * resolved effect had given.
 */
import { describe, expect, it } from "vitest";

import type { CardFilter } from "../filter.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { protectionLabel } from "../protection-words.js";
import { A, B, activate, cast, lands, pickModes, ref, registryOf, spawn, table, toHand } from "./harness.js";

/** `name` on the battlefield, attached to `host`. */
const attach = (game: Game, name: string, host: ObjectId, player: PlayerId = A): ObjectId => {
  const id = spawn(game, name, player);
  game.state.objects[id].attachedTo = host;
  return id;
};
const seen = (game: Game, id: ObjectId) => game.viewFor(B).objects[id]!;
const protection = (game: Game, id: ObjectId) => seen(game, id).protectedFrom;
const text = (game: Game, id: ObjectId) => seen(game, id).text;

describe("what a permanent has protection from, in the view", () => {
  it("an Equipment's, an Aura's and a permanent's that gives it to all of them", () => {
    const { game } = table({ players: 2 });
    const bears = spawn(game, "Grizzly Bears");
    expect(protection(game, bears)).toBeUndefined();
    const sword = attach(game, "Sword of Feast and Famine", bears);
    expect(protection(game, bears)).toEqual(["Protection from black and from green"]);
    // From two sources, once each.
    spawn(game, "Akroma's Memorial");
    expect(protection(game, bears)).toEqual(["Protection from black, from green, and from red"]);
    attach(game, "Spectra Ward", bears);
    expect(protection(game, bears)).toEqual(["Protection from each color"]);
    // The Equipment has none itself.
    expect(protection(game, sword)).toBeUndefined();
  });

  it("its own, as it is now", () => {
    const { game } = table({ players: 2 });
    expect(protection(game, spawn(game, "Akroma, Angel of Wrath"))).toEqual(["Protection from black and from red"]);
    expect(protection(game, spawn(game, "Baneslayer Angel"))).toEqual(["Protection from Demons and from Dragons"]);
    expect(protection(game, spawn(game, "Elite Inquisitor"))).toEqual(["Protection from Vampires, from Werewolves, and from Zombies"]);
    // Everything leaves nothing to add.
    const progenitus = spawn(game, "Progenitus");
    attach(game, "Sword of Feast and Famine", progenitus);
    expect(protection(game, progenitus)).toEqual(["Protection from everything"]);
  });

  it("hexproof from a quality on a line of its own", () => {
    const { game } = table({ players: 2 });
    const bears = spawn(game, "Grizzly Bears");
    attach(game, "Dragonfire Blade", bears);
    expect(protection(game, bears)).toEqual(["Hexproof from monocolored"]);
    attach(game, "Sword of Feast and Famine", bears);
    expect(protection(game, bears)).toEqual(["Protection from black and from green", "Hexproof from monocolored"]);
  });

  it("qualities that are no colour: a chosen type, a mana value, a Ring-bearer", () => {
    const { game } = table({ players: 2 });
    const human = spawn(game, "Elite Vanguard");
    const riders = spawn(game, "Riders of Gavony");
    // Nothing until a type is chosen.
    expect(protection(game, human)).toBeUndefined();
    game.state.objects[riders].chosenOnEnter = "Zombie";
    expect(protection(game, human)).toEqual(["Protection from Zombie creatures"]);
    // Nor while the choice is a secret one.
    game.state.objects[riders].secretChoice = { by: A };
    expect(protection(game, human)).toBeUndefined();
    game.state.objects[riders].secretChoice = { by: A, revealed: true };
    expect(protection(game, human)).toEqual(["Protection from Zombie creatures"]);
    const wraith = spawn(game, "Nazgûl");
    spawn(game, "Lord of the Nazgûl");
    expect(protection(game, wraith)).toEqual(["Protection from Ring-bearers"]);
    const ring = spawn(game, "Sol Ring");
    spawn(game, "Rebbec, Architect of Ascension");
    expect(protection(game, ring)).toEqual(["Protection from mana value 1"]);
  });

  it("nothing for one that lost its abilities, one face down, or a card in a hand", () => {
    const { game } = table({ players: 2 });
    const akroma = spawn(game, "Akroma, Angel of Wrath");
    const down = spawn(game, "Akroma, Angel of Wrath");
    game.state.objects[down].faceDown = { kind: "manifest" };
    expect(protection(game, down)).toBeUndefined();
    const inHand = toHand(game, "Akroma, Angel of Wrath", B);
    expect(protection(game, inHand)).toBeUndefined();
    spawn(game, "Humility");
    expect(protection(game, akroma)).toBeUndefined();
  });

  it("one for a while is listed, and its line still says how long", () => {
    const { game, a } = table({ players: 2 });
    const bears = spawn(game, "Grizzly Bears");
    const mother = spawn(game, "Mother of Runes");
    pickModes(a, 3);
    activate(game, mother, 0, { targets: [ref(bears)] });
    expect(protection(game, bears)).toEqual(["Protection from red"]);
    expect(text(game, bears)).toBe("Protection from red until end of turn");
  });

  it("every quality a card gives others or an effect grants has words", () => {
    const { game } = table({ players: 2 });
    const unsaid = new Set<string>();
    const say = (name: string, filter: CardFilter | undefined): void => {
      if (filter !== undefined && protectionLabel({ filter }).includes("a quality")) unsaid.add(name);
    };
    /** Every `grant-protection` anywhere in a definition. */
    const granted = (name: string, value: unknown): void => {
      if (value === null || typeof value !== "object") return;
      const spec = value as { readonly kind?: unknown; readonly from?: { readonly filter?: CardFilter } };
      if (spec.kind === "grant-protection") say(name, spec.from?.filter);
      for (const inner of Object.values(value)) granted(name, inner);
    };
    for (const def of registryOf(game).definitions()) {
      granted(def.name, def);
      for (const ability of def.static) {
        if (ability.affects?.scope === "self") continue;
        say(def.name, ability.protection?.filter);
        if (ability.hexproofFrom?.notHexproof !== true) say(def.name, ability.hexproofFrom?.filter);
      }
    }
    // Éowyn's is bound to that creature's colors as it resolves, and the
    // Riders' waits on the chosen type (above); both have words by then.
    expect([...unsaid].sort()).toEqual(["Riders of Gavony", "Éowyn, Fearless Knight"]);
  });

  it("Éowyn, Fearless Knight: each of that creature's colors", () => {
    const { game } = table({ players: 2 });
    const legend = spawn(game, "Isamaru, Hound of Konda");
    const eowyn = spawn(game, "Éowyn, Fearless Knight");
    const giant = spawn(game, "Hill Giant", B);
    const trigger = registryOf(game).get("Éowyn, Fearless Knight").triggered.find((t) => t.effect !== undefined)!;
    game.debugApplyEffect(A, trigger.effect!, [ref(giant)], { source: eowyn });
    expect(protection(game, legend)).toEqual(["Protection from red"]);
  });
});

describe("the abilities other permanents give one, in its text", () => {
  it("ward from an Equipment, undying from a creature, a quoted ability from an Aura", () => {
    const { game } = table({ players: 2 });
    const bears = spawn(game, "Grizzly Bears");
    expect(text(game, bears)).toBe("");
    const armor = attach(game, "Leather Armor", bears);
    expect(text(game, bears)).toBe("Ward {1}");
    attach(game, "Bear Umbra", bears);
    expect(text(game, bears)).toBe("Ward {1}\nWhenever this creature attacks, untap all lands you control.");
    // Gone with what gives it.
    game.state.objects[armor].attachedTo = null;
    expect(text(game, bears)).toBe("Whenever this creature attacks, untap all lands you control.");
    // The Equipment keeps its own words, once.
    expect(text(game, armor)).toBe(registryOf(game).get("Leather Armor").text);
  });

  it("a land's, after its own text; a creature's {T} ability for mana", () => {
    const { game } = table({ players: 2 });
    const forest = spawn(game, "Forest");
    attach(game, "Abundant Growth", forest);
    expect(text(game, forest)).toBe("({T}: Add {G}.)\n{T}: Add one mana of any color.");
    const bears = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    spawn(game, "Cryptolith Rite");
    // A second one adds nothing to say.
    spawn(game, "Cryptolith Rite");
    expect(text(game, bears)).toBe("{T}: Add one mana of any color.");
    expect(text(game, theirs)).toBe("");
  });

  it("a trigger it has several of says how many", () => {
    const { game } = table({ players: 2 });
    const bears = spawn(game, "Grizzly Bears");
    attach(game, "Leather Armor", bears);
    attach(game, "Leather Armor", bears);
    expect(text(game, bears)).toBe("Ward {1} ×2");
  });

  it("not what its own text already says it gives", () => {
    const { game } = table({ players: 2 });
    const captain = spawn(game, "Adriana, Captain of the Guard");
    const bears = spawn(game, "Grizzly Bears");
    expect(text(game, captain)).toBe(registryOf(game).get("Adriana, Captain of the Guard").text);
    expect(text(game, bears)).toBe("Melee");
  });

  it("a loss of all abilities takes what was given before it, and not what comes after", () => {
    const { game } = table({ players: 2 });
    const bears = spawn(game, "Grizzly Bears");
    attach(game, "Leather Armor", bears);
    lands(game, "Island", 2);
    cast(game, toHand(game, "Turn to Frog"), { targets: [ref(bears)] });
    expect(text(game, bears)).toBe("");
    attach(game, "Bear Umbra", bears);
    expect(text(game, bears)).toBe("Whenever this creature attacks, untap all lands you control.");
  });
});
