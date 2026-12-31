import { describe, expect, it, vi, afterEach } from "vitest";
import { STICKER_SHEETS, colorIdentityOf, createDefaultRegistry, defineCard, withinIdentity } from "engine";
import {
  commanderCandidates,
  evaluateDecklist,
  formatCheck,
  parseDecklistText,
  runImportJob,
  settleCommanders,
} from "../import-deck.js";
import { createCardData } from "../card-data.js";
import { chosenCommandersOf, commandersJobText, suggestJobText } from "../import-route.js";
import type { CommanderCandidate, DeckFormatReport, ImportedCardReport } from "protocol";

const registry = createDefaultRegistry();

describe("parseDecklistText", () => {
  // Moxfield's real export has no "Commander" header — it puts the commander
  // last, alone, after a blank line. Before this was recognised the commander
  // was left to be guessed, and the guess (first legendary in the list) picks
  // whichever legend sits earliest in the 99.
  const list = (...lines: string[]): string => lines.join("\n");

  it("reads Moxfield's trailing commander line", () => {
    const { commanders, commanderSource } = parseDecklistText(
      list("1 Sol Ring (LTC) 284", "1 Grizzly Bears", "1 Forest", "", "1 Azusa, Lost but Seeking (CHK) 225"),
    );
    expect(commanders).toEqual(["Azusa, Lost but Seeking"]);
    expect(commanderSource).toBe("trailing");
  });

  it("reads a trailing partner pair", () => {
    const { commanders, commanderSource } = parseDecklistText(
      list("1 Sol Ring", "1 Forest", "", "1 Bruse Tarl, Boorish Herder", "1 Kydele, Chosen of Kruphix"),
    );
    expect(commanders).toHaveLength(2);
    expect(commanderSource).toBe("trailing");
  });

  it("reads a commander alone at the top, then a blank line, as a list typed by hand has it", () => {
    const { commanders, commanderSource, entries } = parseDecklistText(
      list("1 Krenko, Mob Boss", "", "1 Sol Ring", "1 Goblin Matron", "1 Mountain"),
      registry,
    );
    expect(commanders).toEqual(["Krenko, Mob Boss"]);
    expect(commanderSource).toBe("leading");
    expect(entries.map((e) => e.name)).toContain("Krenko, Mob Boss");
  });

  it("reads no leading commander from a section a header opened, or a card the pool says can't lead", () => {
    const rest = ["", "1 Goblin Matron", "1 Mountain", "1 Lightning Bolt"];
    expect(parseDecklistText(list("Creatures", "1 Krenko, Mob Boss", ...rest), registry).commanderSource).toBeNull();
    expect(parseDecklistText(list("1 Sol Ring", ...rest), registry).commanderSource).toBeNull();
  });

  it("drops a leading card the pool can see isn't a commander", () => {
    const entries = [
      { name: "Sol Ring", count: 1 },
      { name: "Krenko, Mob Boss", count: 1 },
      { name: "Mountain", count: 1 },
    ];
    expect(formatCheck(entries, registry, ["Sol Ring"], "leading").commanders).not.toContain("Sol Ring");
  });

  it("reads TappedOut's *CMDR* marker and Deckstats' # !Commander comment, and keeps them out of the name", () => {
    const tapped = parseDecklistText(list("1x Krenko, Mob Boss *CMDR*", "1x Sol Ring *F*", "1x Mountain"), registry);
    expect(tapped.commanders).toEqual(["Krenko, Mob Boss"]);
    expect(tapped.commanderSource).toBe("section");
    expect(tapped.entries.map((e) => e.name)).toEqual(["Krenko, Mob Boss", "Sol Ring", "Mountain"]);
    const deckstats = parseDecklistText(list("1 Krenko, Mob Boss # !Commander", "1 Sol Ring # ramp", "1 Mountain"), registry);
    expect(deckstats.commanders).toEqual(["Krenko, Mob Boss"]);
    expect(deckstats.entries.map((e) => e.name)).toEqual(["Krenko, Mob Boss", "Sol Ring", "Mountain"]);
  });

  it("keeps a printing suffix and an Archidekt tag colour working beside the markers", () => {
    const { entries, commanders } = parseDecklistText(
      list("1x Krenko, Mob Boss (dom) 133 *F* [Commander{top}] ^Have,#37d67a^", "1 Sol Ring (SLD) 2683 *F*"),
      registry,
    );
    expect(commanders).toEqual(["Krenko, Mob Boss"]);
    expect(entries.map((e) => [e.name, e.printing?.collectorNumber])).toEqual([
      ["Krenko, Mob Boss", "133"],
      ["Sol Ring", "2683"],
    ]);
  });

  it("still prefers an explicit Commander header over the trailing block", () => {
    const { commanders, commanderSource } = parseDecklistText(
      list("Commander", "1 Azusa, Lost but Seeking", "", "1 Sol Ring", "", "1 Forest"),
    );
    expect(commanders).toEqual(["Azusa, Lost but Seeking"]);
    expect(commanderSource).toBe("section");
  });

  it("does not mistake a long trailing block for a command zone", () => {
    // A list that simply ends with a group of cards is not naming a commander,
    // and a lands block at the end is the commonest shape there is.
    const { commanders, commanderSource } = parseDecklistText(
      list("1 Sol Ring", "", "1 Forest", "1 Island", "1 Plains"),
    );
    expect(commanders).toEqual([]);
    expect(commanderSource).toBeNull();
  });

  it("does not mistake a trailing multiple for a commander", () => {
    const { commanders, commanderSource } = parseDecklistText(list("1 Sol Ring", "", "30 Forest"));
    expect(commanders).toEqual([]);
    expect(commanderSource).toBeNull();
  });

  it("leaves a single-block list to the guess", () => {
    const { commanders, commanderSource } = parseDecklistText(list("1 Sol Ring", "1 Forest"));
    expect(commanders).toEqual([]);
    expect(commanderSource).toBeNull();
  });

  it("parses plain 'N Card Name' lines", () => {
    const { entries } = parseDecklistText("1 Sol Ring\n1 Ureni of the Unwritten\n\n1 Forest");
    expect(entries).toEqual(
      expect.arrayContaining([
        { name: "Sol Ring", count: 1 },
        { name: "Ureni of the Unwritten", count: 1 },
        { name: "Forest", count: 1 },
      ]),
    );
  });

  it("splits a '(SET) collector-number' printing suffix off, including foil/etched markers", () => {
    const { entries } = parseDecklistText(
      [
        "1 Ureni of the Unwritten (TDC) 9 *F*",
        "5 Forest (STX) 374",
        "1 Frontier Bivouac (PLST) CMM-997",
        "1 Dracogenesis (PTDM) 105p",
        "1 Miirym, Sentinel Wyrm (CLB) 542 *E*",
      ].join("\n"),
    );
    expect(entries).toEqual(
      expect.arrayContaining([
        { name: "Ureni of the Unwritten", count: 1, printing: { set: "tdc", collectorNumber: "9" } },
        { name: "Forest", count: 5, printing: { set: "stx", collectorNumber: "374" } },
        {
          name: "Frontier Bivouac",
          count: 1,
          printing: { set: "plst", collectorNumber: "CMM-997" },
        },
        { name: "Dracogenesis", count: 1, printing: { set: "ptdm", collectorNumber: "105p" } },
        {
          name: "Miirym, Sentinel Wyrm",
          count: 1,
          printing: { set: "clb", collectorNumber: "542" },
        },
      ]),
    );
  });

  it("leaves a line with no printing suffix carrying no printing at all", () => {
    expect(parseDecklistText("1 Sol Ring").entries).toEqual([{ name: "Sol Ring", count: 1 }]);
  });

  it("reads a set code with no collector number off the name, foil or not", () => {
    const text = ["Commander", "1 Azusa, Lost but Seeking (chk)", "", "1 Brainstorm (trc)", "1 Sol Ring (2x2) *F*"].join("\n");
    const { entries, commanders } = parseDecklistText(text, registry);
    expect(entries).toEqual([
      { name: "Azusa, Lost but Seeking", count: 1 },
      { name: "Brainstorm", count: 1 },
      { name: "Sol Ring", count: 1 },
    ]);
    expect(commanders).toEqual(["Azusa, Lost but Seeking"]);
  });

  it("reads a card whose own name holds a //, spaced or not", () => {
    for (const written of ["SP//dr, Piloted by Peni", "SP // dr, Piloted by Peni", "sp // dr, piloted by peni (spm) 147"]) {
      expect(parseDecklistText(`1 ${written}`, registry).entries.map((e) => e.name)).toEqual(["SP//dr, Piloted by Peni"]);
    }
  });

  it("takes the first printing named for a card that appears more than once", () => {
    const { entries } = parseDecklistText("1 Sol Ring (SLD) 2683\n1 Sol Ring (C21) 263");
    expect(entries).toEqual([
      { name: "Sol Ring", count: 2, printing: { set: "sld", collectorNumber: "2683" } },
    ]);
  });

  it("keeps a split-card name with its printing suffix split off", () => {
    const { entries } = parseDecklistText("1 Marang River Regent / Coil and Catch (TDM) 378");
    expect(entries).toEqual([
      {
        name: "Marang River Regent // Coil and Catch",
        count: 1,
        printing: { set: "tdm", collectorNumber: "378" },
      },
    ]);
  });

  it("merges duplicate names and skips blank lines / comments / non-matching lines", () => {
    const { entries, commanders } = parseDecklistText(
      ["// a comment", "", "1 Sol Ring", "1 Sol Ring"].join("\n"),
    );
    expect(entries).toEqual([{ name: "Sol Ring", count: 2 }]);
    expect(commanders).toEqual([]);
  });

  it("collects cards under an explicit Commander section header", () => {
    const text = [
      "Commander",
      "1 Atraxa, Praetors' Voice",
      "",
      "Deck",
      "1 Sol Ring",
      "1 Lightning Bolt",
    ].join("\n");
    const { entries, commanders } = parseDecklistText(text);
    expect(commanders).toEqual(["Atraxa, Praetors' Voice"]);
    // Still an ordinary row among the rest, not excluded from feasibility.
    expect(entries).toEqual(
      expect.arrayContaining([{ name: "Atraxa, Praetors' Voice", count: 1 }]),
    );
  });

  it("supports two commanders (Partner) under one Commander section", () => {
    const text = ["Commander", "1 Alice", "1 Bob", "", "Deck", "1 Sol Ring"].join("\n");
    expect(parseDecklistText(text).commanders).toEqual(["Alice", "Bob"]);
  });

  it("keeps a Companion section with the sideboard: a card from outside the game", () => {
    const parsed = parseDecklistText(list("Companion", "1 Keruga, the Macrosage", "", "Deck", "4 Forest"));
    expect(parsed.sideboard.map((e) => e.name)).toEqual(["Keruga, the Macrosage"]);
    expect(parsed.entries.map((e) => e.name)).toEqual(["Forest"]);
  });

  it("keeps a Sideboard section, and MTGO's SB: lines, out of the deck", () => {
    const parsed = parseDecklistText(list("Deck", "4 Forest", "", "Sideboard", "1 Burning Wish", "2 Demonic Tutor", "SB: 1 Sol Ring"));
    expect(parsed.entries).toEqual([{ name: "Forest", count: 4 }]);
    expect(parsed.sideboard).toEqual([
      { name: "Burning Wish", count: 1 },
      { name: "Demonic Tutor", count: 2 },
      { name: "Sol Ring", count: 1 },
    ]);
    // A blank line ends it, as it ends a Commander section.
    expect(parseDecklistText(list("Sideboard", "1 Burning Wish", "", "1 Forest")).entries).toEqual([
      { name: "Forest", count: 1 },
    ]);
  });

  it("keeps an Attractions section apart, line by line with each printing's collector number", () => {
    const parsed = parseDecklistText(
      list("1 Forest", "", "Attractions", "1 Balloon Stand (UNF) 200b", "1 Balloon Stand", "", "1 Azusa, Lost but Seeking"),
    );
    expect(parsed.attractions).toEqual([
      { name: "Balloon Stand", count: 1, collector: "200b" },
      { name: "Balloon Stand", count: 1 },
    ]);
    expect(parsed.entries.map((e) => e.name)).toEqual(["Forest", "Azusa, Lost but Seeking"]);
    // The section's lines are no block: the trailing commander is still read.
    expect(parsed.commanders).toEqual(["Azusa, Lost but Seeking"]);
    expect(parseDecklistText(list("Attraction deck", "1 Trash Bin")).attractions).toEqual([{ name: "Trash Bin", count: 1 }]);
  });

  it("keeps a list's sticker sheets apart, in their section or not, each once (rule 123.2a)", () => {
    const parsed = parseDecklistText(
      list(
        "1 Forest",
        "1 ancestral hot dog minotaur",
        "",
        "Stickers:",
        "1 Ancestral Hot Dog Minotaur (SUNF) 1",
        "1 Carnival Elephant Meteor (SUNF) 9",
        "1 No Such Sheet",
        "",
        "1 Azusa, Lost but Seeking",
      ),
    );
    expect(parsed.stickerSheets).toEqual(["Ancestral Hot Dog Minotaur", "Carnival Elephant Meteor", "No Such Sheet"]);
    expect(parsed.entries.map((e) => e.name)).toEqual(["Forest", "Azusa, Lost but Seeking"]);
    expect(parsed.commanders).toEqual(["Azusa, Lost but Seeking"]);
  });

  it("a blank line ends the Commander section even without a following header", () => {
    const text = ["Commander", "1 Alice", "", "1 Bob"].join("\n");
    expect(parseDecklistText(text).commanders).toEqual(["Alice"]);
  });
});

/** Stands in for Scryfall's `POST /cards/collection`: answers with whichever
 * of `cards` the batch actually asked for, the way the real endpoint does
 * (found cards in `data`, everything else simply absent). Both identifier
 * shapes are honoured — by name, and by `set`/`collector_number` for a card
 * whose stub carries them. */
function stubCollection(cards: Record<string, Record<string, unknown>>) {
  const bySetNumber = new Map<string, Record<string, unknown>>();
  for (const card of Object.values(cards)) {
    if (typeof card.set === "string" && typeof card.collector_number === "string") {
      bySetNumber.set(`${card.set}/${card.collector_number}`, card);
    }
  }
  const fetchMock = vi.fn(async (_url: string, init?: { body?: string }) => {
    const { identifiers } = JSON.parse(init?.body ?? "{}") as {
      identifiers?: ({ name: string } | { set: string; collector_number: string })[];
    };
    const data = (identifiers ?? [])
      .map((id) =>
        "name" in id ? cards[id.name] : bySetNumber.get(`${id.set}/${id.collector_number}`),
      )
      .filter((c): c is Record<string, unknown> => c !== undefined);
    return { ok: true, status: 200, json: async () => ({ data }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("parseDecklistText — alternate names", () => {
  it("reads a flavor name as the card it's printed on, any case, with its printing", () => {
    const parsed = parseDecklistText(
      ["Commander", "1 Princess Sarah (FCA) 12", "", "1 Sol Ring", "1 european swallow", "1 Birds of Paradise"].join("\n"),
    );
    expect(parsed.commanders).toEqual(["Azusa, Lost but Seeking"]);
    expect(parsed.entries).toContainEqual({
      name: "Azusa, Lost but Seeking",
      count: 1,
      printing: { set: "fca", collectorNumber: "12" },
    });
    // The flavor name and the Oracle name are one card: their counts merge.
    expect(parsed.entries).toContainEqual({ name: "Birds of Paradise", count: 2 });
    expect(parsed.entries.map((e) => e.name)).not.toContain("Princess Sarah");
  });

  it("reads the Secret Lair crossovers' names (refreshed 2026-12-10)", () => {
    const parsed = parseDecklistText(["1 Galactic Menagerie", "1 Crysknife", "1 He-Man's Battle Harness"].join("\n"));
    expect(parsed.entries.map((e) => e.name)).toEqual(["Mutavault", "Blackblade Reforged", "Konda's Banner"]);
  });

  it("leaves a name that isn't one alone", () => {
    expect(parseDecklistText("1 Sol Ring").entries).toEqual([{ name: "Sol Ring", count: 1 }]);
  });
});

// A bug report (2026-10-12): "1 Mirror Room / Fractured Realm" missed the
// pool's "Mirror Room // Fractured Realm", so the importer offered the card as
// its own stand-in.
describe("parseDecklistText — a card's faces, however they're written", () => {
  const names = (text: string): string[] =>
    parseDecklistText(text, registry).entries.map((e) => e.name);

  it("reads a Room or split card written with one slash as the pool's card", () => {
    expect(names("1 Mirror Room / Fractured Realm")).toEqual(["Mirror Room // Fractured Realm"]);
    expect(names("1 Spiked Corridor // Torture Pit")).toEqual(["Spiked Corridor // Torture Pit"]);
  });

  it("reads one door of a Room as the whole card", () => {
    expect(names("1 Mirror Room")).toEqual(["Mirror Room // Fractured Realm"]);
  });

  it("reads an adventurer or Omen card written with both faces as its front face", () => {
    expect(names("1 Virtue of Knowledge / Vantress Visions")).toEqual(["Virtue of Knowledge"]);
    expect(names("1 Obyra's Attendants // Desperate Parry")).toEqual(["Obyra's Attendants"]);
    expect(names("1 Desperate Parry")).toEqual(["Obyra's Attendants"]);
  });

  // The site's usage report (2026-11-22): "hearthhull, the worldseed" was
  // imported as a card the engine lacks.
  it("reads a name typed in another case as the pool's card", () => {
    expect(names("1 hearthhull, the worldseed")).toEqual(["Hearthhull, the Worldseed"]);
    expect(names("1 MIRROR ROOM / fractured realm")).toEqual(["Mirror Room // Fractured Realm"]);
    expect(names("1 virtue of knowledge")).toEqual(["Virtue of Knowledge"]);
    expect(names("1 not a card")).toEqual(["not a card"]);
  });

  it("merges two spellings of one card", () => {
    expect(parseDecklistText("1 Mirror Room / Fractured Realm\n1 Mirror Room // Fractured Realm", registry).entries)
      .toEqual([{ name: "Mirror Room // Fractured Realm", count: 2 }]);
  });

  it("writes an unknown card's faces as Scryfall does, so it can still be looked up", () => {
    expect(names("1 Not A Card / Nor This")).toEqual(["Not A Card // Nor This"]);
  });

  it("finds the pool's card, not a stand-in for it", async () => {
    const { entries } = parseDecklistText("1 Mirror Room / Fractured Realm", registry);
    const [result] = await evaluateDecklist(entries, registry);
    expect(result).toMatchObject({ name: "Mirror Room // Fractured Realm", implemented: true, replacements: [] });
  });
});

describe("evaluateDecklist", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("chooses stand-ins for this deck: its identity, no repeats, a commander for the commander", async () => {
    // Names no other test looks up — the Scryfall cache is process-wide.
    stubCollection({
      // Made up, like the tracker below: this was Trostani Discordant until
      // the pool authored it.
      "Unauthored Matriarch": {
        name: "Unauthored Matriarch",
        mana_cost: "{3}{G}{W}",
        type_line: "Legendary Creature — Dryad",
        power: "1",
        toughness: "4",
        color_identity: ["G", "W"],
      },
      // Made up: a real unimplemented card (this was Tireless Tracker) gets
      // authored sooner or later, and then has no stand-ins to choose.
      "Unauthored Tracker": {
        name: "Unauthored Tracker",
        mana_cost: "{2}{G}",
        type_line: "Creature — Human Scout",
        power: "3",
        toughness: "2",
        color_identity: ["G"],
      },
      "Wood Elves": {
        name: "Wood Elves",
        mana_cost: "{2}{G}",
        type_line: "Creature — Elf Scout",
        power: "1",
        toughness: "1",
        color_identity: ["G"],
      },
    });

    const cards = await evaluateDecklist(
      [
        { name: "Unauthored Matriarch", count: 1 },
        { name: "Llanowar Elves", count: 1 },
        { name: "Unauthored Tracker", count: 1 },
        { name: "Wood Elves", count: 1 },
      ],
      registry,
      undefined,
      { commanders: ["Unauthored Matriarch"] },
    );
    const byName = new Map(cards.map((c) => [c.name, c]));

    // The commander is unimplemented, so its identity comes from Scryfall.
    const identity = new Set(["G", "W"] as const);
    for (const c of cards) {
      for (const option of c.replacements) {
        expect(withinIdentity(colorIdentityOf(registry.get(option.name)), identity)).toBe(true);
        expect(option.name).not.toBe("Llanowar Elves");
      }
    }
    const commanderPick = registry.get(byName.get("Unauthored Matriarch")!.suggestedReplacement!);
    expect(commanderPick.supertypes).toContain("legendary");

    // Two same-shaped cards never get the same first choice.
    const firsts = cards.map((c) => c.suggestedReplacement).filter((n) => n !== null);
    expect(new Set(firsts).size).toBe(firsts.length);
    expect(byName.get("Unauthored Tracker")!.replacements.length).toBeGreaterThan(0);
  });

  it("reports a card imported under its flavor name as the implemented card", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { entries } = parseDecklistText("1 Princess Sarah");
    const [result] = await evaluateDecklist(entries, registry);
    expect(result.name).toBe("Azusa, Lost but Seeking");
    expect(result.implemented).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports an implemented card straight from the local registry, no network call", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const [result] = await evaluateDecklist([{ name: "Lightning Bolt", count: 1 }], registry);

    expect(result.implemented).toBe(true);
    expect(result.found).toBe(true);
    expect(result.manaCost).toBe("{R}");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("looks up an unimplemented card on Scryfall and reports it as not implemented", async () => {
    // A deliberately fictional name. The Scryfall response is stubbed, so the
    // name only has to be one the registry lacks — and naming a *real* card
    // here is a time bomb: this test used to say "Fellwar Stone" and broke the
    // day it was authored. The pool is real-cards-only, so a made-up name can
    // never become implemented.
    const MISSING = "Nonexistent Mana Rock";
    stubCollection({
      [MISSING]: {
        name: MISSING,
        mana_cost: "{2}",
        type_line: "Artifact",
        oracle_text: "{T}: Add one mana of any color that a land you control could produce.",
      },
    });

    const [result] = await evaluateDecklist([{ name: MISSING, count: 1 }], registry);

    expect(result.implemented).toBe(false);
    expect(result.found).toBe(true);
    expect(result.manaCost).toBe("{2}");
    // An artifact that taps for mana -- some already-implemented mana rock
    // is a plausible enough stand-in.
    expect(result.suggestedReplacement).not.toBeNull();
    expect(registry.has(result.suggestedReplacement!)).toBe(true);
  });

  it("suggestedReplacement is null for an implemented card (nothing to replace)", async () => {
    const [result] = await evaluateDecklist([{ name: "Lightning Bolt", count: 1 }], registry);
    expect(result.suggestedReplacement).toBeNull();
  });

  it("looks every unimplemented card up in one batched request, not one each", async () => {
    const names = ["Batched One", "Batched Two", "Batched Three"];
    const fetchMock = stubCollection(
      Object.fromEntries(names.map((n) => [n, { name: n, type_line: "Artifact" }])),
    );

    const results = await evaluateDecklist(
      // The implemented card must not contribute an identifier.
      [...names, "Lightning Bolt"].map((name) => ({ name, count: 1 })),
      registry,
    );

    expect(results.map((r) => r.found)).toEqual([true, true, true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(url).toBe("https://api.scryfall.com/cards/collection");
    expect(JSON.parse(init.body)).toEqual({ identifiers: names.map((name) => ({ name })) });
  });

  it("splits a list longer than Scryfall's 75-identifier cap across requests", async () => {
    const names = Array.from({ length: 80 }, (_, i) => `Bulk Filler ${i}`);
    const fetchMock = stubCollection(
      Object.fromEntries(names.map((n) => [n, { name: n, type_line: "Artifact" }])),
    );

    await evaluateDecklist(names.map((name) => ({ name, count: 1 })), registry);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const sizes = fetchMock.mock.calls.map(
      (c) => (JSON.parse((c[1] as { body: string }).body) as { identifiers: unknown[] }).identifiers.length,
    );
    expect(sizes).toEqual([75, 5]);
    // 80 names read against the whole pool take ~4 s alone, more on a busy machine.
  }, 30_000);

  it("reports progress: local cards first, then each lookup batch", async () => {
    const names = Array.from({ length: 80 }, (_, i) => `Progress Filler ${i}`);
    stubCollection(Object.fromEntries(names.map((n) => [n, { name: n, type_line: "Artifact" }])));
    const seen: { done: number; total: number; name: string | null }[] = [];

    await evaluateDecklist(
      ["Lightning Bolt", ...names].map((name) => ({ name, count: 1 })),
      registry,
      (p) => seen.push(p),
    );

    expect(seen).toEqual([
      { done: 1, total: 81, name: null },
      { done: 76, total: 81, name: "Progress Filler 74" },
      { done: 81, total: 81, name: "Progress Filler 79" },
      { done: 81, total: 81, name: null },
    ]);
  }, 30_000);

  it("still reaches 100% when every name is already cached", async () => {
    stubCollection({ "Twice Imported": { name: "Twice Imported", type_line: "Artifact" } });
    const entries = [{ name: "Twice Imported", count: 1 }];
    await evaluateDecklist(entries, registry);

    const seen: { done: number; total: number; name: string | null }[] = [];
    await evaluateDecklist(entries, registry, (p) => seen.push(p));

    expect(seen[seen.length - 1]).toEqual({ done: 1, total: 1, name: null });
  });

  it("retries a split-card name in Scryfall's '//' spelling, in a second batch", async () => {
    // Only the "//" spelling resolves, so round 0 must miss and round 1
    // must re-ask for the same card under its alternate name.
    const fetchMock = stubCollection({
      "Split Alpha // Split Beta": {
        name: "Split Alpha // Split Beta",
        type_line: "Instant // Instant",
        card_faces: [
          { name: "Split Alpha", oracle_text: "Alpha text" },
          { name: "Split Beta", oracle_text: "Beta text" },
        ],
      },
    });

    const [result] = await evaluateDecklist(
      [{ name: "Split Alpha / Split Beta", count: 1 }],
      registry,
    );

    expect(result.found).toBe(true);
    expect(result.typeLine).toBe("Instant // Instant");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse((fetchMock.mock.calls[1][1] as { body: string }).body)).toEqual({
      identifiers: [{ name: "Split Alpha // Split Beta" }],
    });
  });

  it("caches a resolved name so a second import doesn't re-request it", async () => {
    const fetchMock = stubCollection({
      "Cached Rock": { name: "Cached Rock", type_line: "Artifact" },
    });
    const entries = [{ name: "Cached Rock", count: 1 }];

    await evaluateDecklist(entries, registry);
    await evaluateDecklist(entries, registry);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports found:false for a card Scryfall doesn't recognize either", async () => {
    stubCollection({});

    const [result] = await evaluateDecklist([{ name: "Not A Real Card Name", count: 1 }], registry);

    expect(result.implemented).toBe(false);
    expect(result.found).toBe(false);
    expect(result.suggestedReplacement).toBeNull();
  });

  it("resolves an implemented card's printing suffix to that printing's card id", async () => {
    const fetchMock = stubCollection({
      "Sol Ring": { id: "aaaa1111-0000-0000-0000-000000000001", name: "Sol Ring", set: "p01", collector_number: "11" },
    });

    const [result] = await evaluateDecklist(
      [{ name: "Sol Ring", count: 1, printing: { set: "p01", collectorNumber: "11" } }],
      registry,
    );

    expect(result.implemented).toBe(true);
    expect(result.printingId).toBe("aaaa1111-0000-0000-0000-000000000001");
    // One batch, by set/number — not a name lookup, and not one call per card.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body)).toEqual({
      identifiers: [{ set: "p01", collector_number: "11" }],
    });
  });

  it("leaves printingId null for a line with no printing suffix, and makes no call for it", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const [result] = await evaluateDecklist([{ name: "Lightning Bolt", count: 1 }], registry);

    expect(result.printingId).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // A stale or mistyped collector number resolves to some *other* card, and
  // pinning its art onto this one would be worse than no printing at all.
  it("discards a printing whose card isn't the one the line named", async () => {
    stubCollection({
      "Some Other Card": {
        id: "aaaa1111-0000-0000-0000-000000000002",
        name: "Some Other Card",
        set: "p02",
        collector_number: "22",
      },
    });

    const [result] = await evaluateDecklist(
      [{ name: "Sol Ring", count: 1, printing: { set: "p02", collectorNumber: "22" } }],
      registry,
    );

    expect(result.printingId).toBeNull();
  });

  it("doesn't resolve a printing for an unimplemented card", async () => {
    // A name no earlier test has looked up — `lookupScryfallMany`'s cache is
    // process-wide, so a repeat would make no call at all and prove nothing.
    // It also has to stay unimplemented: this test once used Thought Vessel,
    // which silently broke when that card joined the pool.
    const name = "Shahrazad"; // subgames: not coming to the pool
    expect(registry.has(name), `${name} is implemented now — pick another card`).toBe(false);
    const fetchMock = stubCollection({
      [name]: {
        id: "aaaa1111-0000-0000-0000-000000000003",
        name,
        mana_cost: "{W}{W}",
        type_line: "Sorcery",
        oracle_text: "",
        set: "arn",
        collector_number: "7",
      },
    });

    const [result] = await evaluateDecklist(
      [{ name, count: 1, printing: { set: "arn", collectorNumber: "7" } }],
      registry,
    );

    // It's about to be swapped for a different card, whose art this printing
    // says nothing about — so only the name lookup happens.
    expect(result.implemented).toBe(false);
    expect(result.printingId).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body)).toEqual({
      identifiers: [{ name }],
    });
  });

  it("counts every entry exactly once across both lookup passes", async () => {
    stubCollection({
      "Arcane Signet": { id: "aaaa1111-0000-0000-0000-000000000004", name: "Arcane Signet", set: "p04", collector_number: "44" },
      // A dexterity card stays out of the pool for good (the user's rule), so
      // this stays unimplemented (Chromatic Orrery and then Teferi's
      // Protection, used before, were authored). Not one another test looks
      // up first: lookups are cached for the process, and a cached name
      // reports no lookup pass.
      "Chaos Orb": {
        name: "Chaos Orb",
        mana_cost: "{2}",
        type_line: "Artifact",
        oracle_text: "",
      },
    });

    const seen: { done: number; total: number }[] = [];
    await evaluateDecklist(
      [
        { name: "Lightning Bolt", count: 1 }, // free — local registry
        { name: "Arcane Signet", count: 1, printing: { set: "p04", collectorNumber: "44" } },
        { name: "Chaos Orb", count: 1 }, // unimplemented — name lookup
      ],
      registry,
      ({ done, total }) => seen.push({ done, total }),
    );

    expect(seen.every((p) => p.total === 3 && p.done <= 3)).toBe(true);
    expect(seen.map((p) => p.done)).toEqual([1, 2, 3, 3]);
  });
});

describe("formatCheck (over a pasted list's implemented cards)", () => {
  it("guesses the commander and reports identity + violations", () => {
    const text = [
      "1 Atraxa, Praetors' Voice",
      "3 Lightning Bolt",
      "1 Raging Goblin",
      "10 Forest",
    ].join("\n");
    const { entries, commanders } = parseDecklistText(text);
    const r = formatCheck(entries, registry, commanders);
    expect(r.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(r.identity).toBe("WUBG");
    expect(r.violations.some((v) => v.includes('3× "Lightning Bolt"'))).toBe(true);
    expect(r.violations.some((v) => v.includes("Raging Goblin"))).toBe(true);
  });

  it("prefers an explicit Commander section over the first-legendary guess", () => {
    // Atraxa would otherwise be guessed first -- an explicit section names
    // Ureni instead, and formatCheck should honour it.
    const text = [
      "Commander",
      "1 Ureni of the Unwritten",
      "",
      "Deck",
      "1 Atraxa, Praetors' Voice",
      "1 Forest",
    ].join("\n");
    const { entries, commanders } = parseDecklistText(text);
    const r = formatCheck(entries, registry, commanders);
    expect(r.commanders).toEqual(["Ureni of the Unwritten"]);
  });

  it("falls back to guessing when the pasted list has no Commander section", () => {
    const { entries, commanders } = parseDecklistText(
      ["1 Atraxa, Praetors' Voice", "1 Forest"].join("\n"),
    );
    expect(commanders).toEqual([]);
    const r = formatCheck(entries, registry, commanders);
    expect(r.commanders).toEqual(["Atraxa, Praetors' Voice"]);
  });

  it("reports an unimplemented explicit commander honestly rather than silently falling back", () => {
    const text = ["Commander", "1 Some Made Up Legend", "", "Deck", "1 Forest"].join("\n");
    const { entries, commanders } = parseDecklistText(text);
    const r = formatCheck(entries, registry, commanders);
    expect(r.commanders).toEqual(["Some Made Up Legend"]);
    expect(r.legal).toBe(false);
    expect(r.violations.some((v) => v.includes("not implemented"))).toBe(true);
  });

  it("reads Moxfield's trailing Partner pair as both commanders", () => {
    const { entries, commanders, commanderSource } = parseDecklistText(
      ["1 Sol Ring", "1 Forest", "", "1 Thrasios, Triton Hero", "1 Tana, the Bloodsower"].join("\n"),
    );
    const r = formatCheck(entries, registry, commanders, commanderSource);
    expect(r.commanders).toEqual(["Thrasios, Triton Hero", "Tana, the Bloodsower"]);
    // Both feed the deck's identity, and each is counted once — as a
    // commander, not again among the 99.
    expect(r.identity).toBe("URG");
    expect(r.violations.some((v) => v.includes("Partner"))).toBe(false);
    expect(r.violations).toContain("deck has 4 cards, the format wants 100");
  });

  it("reads a trailing pair the registry can see isn't one as a single commander", () => {
    const { entries, commanders, commanderSource } = parseDecklistText(
      ["1 Sol Ring", "", "1 Atraxa, Praetors' Voice", "1 Ureni of the Unwritten"].join("\n"),
    );
    const r = formatCheck(entries, registry, commanders, commanderSource);
    expect(r.commanders).toEqual(["Atraxa, Praetors' Voice"]);
  });

  it("trusts a trailing pair it can't check, as it does a lone commander", () => {
    const { entries, commanders, commanderSource } = parseDecklistText(
      ["1 Sol Ring", "", "1 Atraxa, Praetors' Voice", "1 Some Made Up Partner"].join("\n"),
    );
    const r = formatCheck(entries, registry, commanders, commanderSource);
    expect(r.commanders).toEqual(["Atraxa, Praetors' Voice", "Some Made Up Partner"]);
  });

  // A partner pair as the other exports write it.
  describe("a partner pair in other exports", () => {
    const check = (...lines: string[]) => {
      const { entries, sideboard, commanders, commanderSource } = parseDecklistText(lines.join("\n"), registry);
      return { ...formatCheck(entries, registry, commanders, commanderSource), entries, sideboard };
    };
    const pair = ["Thrasios, Triton Hero", "Tymna the Weaver"];

    it("reads a flat list's first two lines as the pair (EDHREC, Archidekt's plain export)", () => {
      const r = check("1 Thrasios, Triton Hero", "1 Tymna the Weaver", "1 Sol Ring", "1 Forest");
      expect(r.commanders).toEqual(pair);
      expect(r.identity).toBe("WUBG");
    });

    it("reads a partner outside the first commander's identity as the second, wherever it is", () => {
      expect(check("1 Sol Ring", "1 Thrasios, Triton Hero", "1 Forest", "1 Tymna the Weaver").commanders).toEqual(pair);
    });

    it("leaves a partner the 99 can hold in the 99", () => {
      const r = check("1 Sol Ring", "1 Thrasios, Triton Hero", "1 Forest", "1 Kodama of the East Tree");
      expect(r.commanders).toEqual(["Thrasios, Triton Hero"]);
    });

    it.each([
      ["Moxfield's counted category", "Commander (2)"],
      ["a commented header", "// Commander"],
      ["Forge's bracketed header", "[Commander]"],
      ["a colon", "Commanders:"],
    ])("reads %s as the Commander section", (_, header) => {
      const r = check(header, "1 Thrasios, Triton Hero", "1 Tymna the Weaver", "", "Creatures (1)", "1 Llanowar Elves");
      expect(r.commanders).toEqual(pair);
    });

    it("reads Archidekt's 1x lines and its Commander category", () => {
      const r = check(
        "1x Llanowar Elves (m19) 314 [Ramp]",
        "1x Thrasios, Triton Hero (c16) 46 [Commander{top}]",
        "1x Tymna the Weaver (c16) 48 *F* [Commander{top}] ^Have,#37d67a^",
        "1x Counterspell [Sideboard{noDeck}{noPrice}]",
        "1x Sol Ring [Maybeboard{noDeck}{noPrice},Ramp]",
      );
      expect(r.commanders).toEqual(pair);
      expect(r.entries.map((e) => e.name)).toEqual(["Llanowar Elves", ...pair]);
      expect(r.entries[1].printing).toEqual({ set: "c16", collectorNumber: "46" });
      expect(r.sideboard.map((e) => e.name)).toEqual(["Counterspell"]);
    });

    it("leaves a Maybeboard section out of the deck", () => {
      const r = check("1 Llanowar Elves", "", "Maybeboard", "1 Sol Ring", "", "1 Thrasios, Triton Hero", "1 Tymna the Weaver");
      expect(r.entries.map((e) => e.name)).toEqual(["Llanowar Elves", ...pair]);
      expect(r.commanders).toEqual(pair);
    });
  });

  // No real Background is in the pool yet, so a stand-in is registered.
  describe("a trailing Background pair", () => {
    const withBackground = createDefaultRegistry().register(
      defineCard({
        name: "Test Background",
        manaCost: "{1}{W}",
        colors: ["W"],
        supertypes: ["legendary"],
        types: ["enchantment"],
        subtypes: ["Background"],
      }),
    );
    const check = (...trailing: string[]) => {
      const { entries, commanders, commanderSource } = parseDecklistText(
        ["1 Sol Ring", "", ...trailing].join("\n"),
      );
      return formatCheck(entries, withBackground, commanders, commanderSource);
    };

    it("reads a Choose a Background commander and its Background as both commanders", () => {
      const r = check("1 Ganax, Astral Hunter", "1 Test Background");
      expect(r.commanders).toEqual(["Ganax, Astral Hunter", "Test Background"]);
      expect(r.identity).toBe("WR");
      expect(r.violations.some((v) => v.includes("paired") || v.includes("commander"))).toBe(false);
    });

    it("leads with the creature when the Background can't pair with it", () => {
      expect(check("1 Test Background", "1 Atraxa, Praetors' Voice").commanders).toEqual([
        "Atraxa, Praetors' Voice",
      ]);
    });
  });

  it("takes a Commander section's pair at face value and says when it pairs only by house rule", () => {
    const text = [
      "Commander",
      "1 Atraxa, Praetors' Voice",
      "1 Ureni of the Unwritten",
      "",
      "Deck",
      "1 Forest",
    ].join("\n");
    const { entries, commanders, commanderSource } = parseDecklistText(text);
    const r = formatCheck(entries, registry, commanders, commanderSource);
    expect(r.commanders).toEqual(["Atraxa, Praetors' Voice", "Ureni of the Unwritten"]);
    // Illegal for its size alone; the pair is a house rule (2026-12-10).
    expect(r.legal).toBe(false);
    expect(r.houseRules).toContain(
      `"Atraxa, Praetors' Voice" and "Ureni of the Unwritten" can't be paired: both commanders need Partner, so they command together only by house rule (rule 702.124)`,
    );
  });
});

describe("runImportJob", () => {
  /** A sink that records what a job wrote. */
  function recorder() {
    const out: { lines: unknown[]; rejected: string | null; ended: number } = { lines: [], rejected: null, ended: 0 };
    return {
      out,
      sink: {
        line: (value: unknown) => out.lines.push(value),
        reject: (message: string) => {
          out.rejected = message;
        },
        end: () => {
          out.ended += 1;
        },
      },
    };
  }

  it("answers a suggestion request with stand-ins for one card: in the deck's identity, not already in it", async () => {
    const ask = async (request: unknown) => {
      const { out, sink } = recorder();
      await runImportJob(suggestJobText(JSON.stringify(request)), { registry, tags: () => null, cardData: () => null }, sink);
      return out;
    };
    const out = await ask({ card: "Grizzly Bears", cards: ["Grizzly Bears", "Runeclaw Bear", "Forest"], commanders: ["Ghalta, Primal Hunger"] });
    expect(out.rejected).toBeNull();
    expect(out.ended).toBe(1);
    const [line] = out.lines as { type: string; options: { name: string }[] }[];
    expect(line.type).toBe("suggestions");
    const names = line.options.map((o) => o.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.length).toBeLessThanOrEqual(6);
    // Singleton: nothing the deck has, the card itself least of all.
    expect(names).not.toContain("Grizzly Bears");
    expect(names).not.toContain("Runeclaw Bear");
    // Inside the commander's identity: mono-green, or colourless.
    for (const name of names) {
      expect([...colorIdentityOf(registry.get(name), registry)].every((c) => c === "G")).toBe(true);
    }
    // A card the pool lacks, or a request of the wrong shape, is refused.
    expect((await ask({ card: "No Such Card", cards: [], commanders: [] })).rejected).toMatch(/isn't a card in the pool/);
    expect((await ask({ card: "Sol Ring" })).rejected).toMatch(/names a card/);
  });

  it("streams progress from zero, then one result, then ends", async () => {
    const { out, sink } = recorder();
    await runImportJob("1 Sol Ring\n1 Forest", { registry, tags: () => null, cardData: () => null }, sink);
    expect(out.rejected).toBeNull();
    expect(out.ended).toBe(1);
    expect(out.lines[0]).toEqual({ type: "progress", done: 0, total: 2, name: null });
    const last = out.lines.at(-1) as { type: string; cards: { name: string }[] };
    expect(last.type).toBe("result");
    expect(last.cards.map((c) => c.name)).toEqual(["Sol Ring", "Forest"]);
  });

  /** The terminal result's `format`, for a list. */
  async function formatOf(jobText: string) {
    const { out, sink } = recorder();
    await runImportJob(jobText, { registry, tags: () => null, cardData: () => null }, sink);
    return (out.lines.at(-1) as { format: DeckFormatReport }).format;
  }

  // An alphabetical export: nothing says which legend leads.
  const UNLABELLED = [
    "1 Atraxa, Praetors' Voice",
    "1 Forest",
    "1 Krenko, Mob Boss",
    "1 Raised by Giants",
    "1 Sol Ring",
    "1 Thrasios, Triton Hero",
    "1 Tymna the Weaver",
    "1 Wilson, Refined Grizzly",
  ].join("\n");

  it("lists the cards that could be the commander when the list doesn't say", async () => {
    const format = await formatOf(UNLABELLED);
    // The guess is still there, for a client that doesn't ask.
    expect(format.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    const candidates = format.commanderCandidates ?? [];
    // Every card that can lead, in list order: a Background can't.
    expect(candidates.map((c) => c.name)).toEqual([
      "Atraxa, Praetors' Voice",
      "Krenko, Mob Boss",
      "Thrasios, Triton Hero",
      "Tymna the Weaver",
      "Wilson, Refined Grizzly",
    ]);
    expect(candidates.every((c) => c.implemented)).toBe(true);
    const pairs = Object.fromEntries(candidates.map((c) => [c.name, c.pairsWith]));
    expect(pairs["Atraxa, Praetors' Voice"]).toEqual([]);
    expect(pairs["Thrasios, Triton Hero"]).toEqual(["Tymna the Weaver"]);
    expect(pairs["Tymna the Weaver"]).toEqual(["Thrasios, Triton Hero"]);
    // "Choose a Background": the list's Background, which leads nothing itself.
    expect(pairs["Wilson, Refined Grizzly"]).toEqual(["Raised by Giants"]);
  });

  it("asks nothing when the list names its commander, or only one card could be it", async () => {
    expect((await formatOf(`${UNLABELLED}\n\nCommander\n1 Tymna the Weaver`)).commanderCandidates).toBeUndefined();
    expect((await formatOf("1 Forest\n1 Krenko, Mob Boss\n1 Sol Ring")).commanderCandidates).toBeUndefined();
  });

  it("takes the player's answer as the list's Commander section", async () => {
    const one = await formatOf(commandersJobText(["Krenko, Mob Boss"], UNLABELLED));
    expect(one.commanders).toEqual(["Krenko, Mob Boss"]);
    expect(one.commanderCandidates).toBeUndefined();
    const pair = await formatOf(commandersJobText(["Thrasios, Triton Hero", "Tymna the Weaver"], UNLABELLED));
    expect(pair.commanders).toEqual(["Thrasios, Triton Hero", "Tymna the Weaver"]);
    // A name that isn't in the list is no answer: the list is read as it was.
    const stray = await formatOf(commandersJobText(["Black Lotus"], UNLABELLED));
    expect(stray.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(stray.commanderCandidates).toHaveLength(5);
  });

  it("asks nothing when the list's colours leave one card that could lead", async () => {
    // Wilson is the first legend met, and the guess; only Atraxa's identity
    // holds the whole list (rule 903.5c), so the list is read as Atraxa's.
    const format = await formatOf(
      ["1 Forest", "1 Island", "1 Plains", "1 Swamp", "1 Wilson, Refined Grizzly", "1 Atraxa, Praetors' Voice"].join("\n"),
    );
    expect(format.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(format.commanderCandidates).toBeUndefined();
  });

  it("asks nothing of a list sorted by name with only its first card out of place", async () => {
    const rest = ["1 Azusa, Lost but Seeking", "1 Forest", "1 Llanowar Elves", "1 Sol Ring", "1 Wilson, Refined Grizzly"];
    const led = await formatOf(["1 Selvala, Heart of the Wilds", ...rest].join("\n"));
    expect(led.commanders).toEqual(["Selvala, Heart of the Wilds"]);
    expect(led.commanderCandidates).toBeUndefined();
    // Sorted from its first line, the order says nothing: three green legends.
    const sorted = await formatOf([...rest.slice(0, 4), "1 Selvala, Heart of the Wilds", rest[4]].join("\n"));
    expect(sorted.commanderCandidates?.map((c) => c.name)).toEqual([
      "Azusa, Lost but Seeking",
      "Selvala, Heart of the Wilds",
      "Wilson, Refined Grizzly",
    ]);
  });

  it("asks nothing of a flat list grouped by card type with its commander on top (EDHREC's export)", async () => {
    // Three red legends the colours can't choose between; the list isn't
    // sorted by name, so only its first line says which leads.
    const format = await formatOf(
      [
        "1 Krenko, Mob Boss",
        "1 Goblin Matron",
        "1 Zada, Hedron Grinder",
        "1 Purphoros, God of the Forge",
        "1 Lightning Bolt",
        "1 Sol Ring",
        "1 Mountain",
      ].join("\n"),
    );
    expect(format.commanders).toEqual(["Krenko, Mob Boss"]);
    expect(format.commanderCandidates).toBeUndefined();
  });

  it("reads the order by the names the lines wrote, a flavor name among them", async () => {
    // A Moxfield export, sorted as it shows the cards: "Air Shoes" (Swiftfoot
    // Boots) among the A's, the commander a double-faced card written whole.
    // Read as Oracle names, Swiftfoot Boots is out of place too (a Tony Stark
    // list was asked its commander so, 2026-11-28).
    const led = await formatOf(
      [
        "1 Tony Stark / The Invincible Iron Man (MSH) 363",
        "1 Air Shoes (SLD) 2096",
        "1 Iron Man, Titan of Innovation (MAR) 91",
        "1 Island",
        "1 Mountain",
        "1 Sol Ring",
      ].join("\n"),
    );
    expect(led.commanders).toEqual(["Tony Stark"]);
    expect(led.commanderCandidates).toBeUndefined();
  });

  it("carries only a list of one or two names ahead of the list", () => {
    expect(commandersJobText(undefined, "1 Forest")).toBe("1 Forest");
    expect(commandersJobText(["a", "b", "c"], "1 Forest")).toBe("1 Forest");
    expect(commandersJobText(["a", 3], "1 Forest")).toBe("1 Forest");
    expect(chosenCommandersOf(commandersJobText(["Krenko, Mob Boss"], "1 Forest\n1 Sol Ring"))).toEqual({
      text: "1 Forest\n1 Sol Ring",
      commanders: ["Krenko, Mob Boss"],
    });
    expect(chosenCommandersOf("1 Forest")).toEqual({ text: "1 Forest", commanders: [] });
  });

  // The stand-ins had a reading of their own of who leads, and could be
  // chosen for another commander than the one the report names.
  describe("chooses stand-ins in the colours of the commander it reports", () => {
    // Made up, so the pool never comes to have it.
    const cardData = createCardData([
      {
        name: "Unauthored Pathfinder",
        commander: "legal",
        mana_cost: "{2}{G}",
        type_line: "Creature — Human Scout",
        power: "3",
        toughness: "2",
        color_identity: ["G"],
      },
      {
        name: "Unauthored Captain",
        commander: "legal",
        mana_cost: "{2}{R}",
        type_line: "Legendary Creature — Human Pirate",
        power: "3",
        toughness: "3",
        color_identity: ["R"],
      },
    ]);
    /** The commanders reported for `lines`, and every colour among the
     * stand-ins offered for the card the pool lacks. */
    const read = async (...lines: string[]) => {
      const { out, sink } = recorder();
      await runImportJob(lines.join("\n"), { registry, tags: () => null, cardData: () => cardData }, sink);
      const { cards, sideboard, format } = out.lines.at(-1) as {
        cards: ImportedCardReport[];
        sideboard?: ImportedCardReport[];
        format: DeckFormatReport;
      };
      const lacked = [...cards, ...(sideboard ?? [])].find((c) => c.name === "Unauthored Pathfinder");
      const options = lacked?.replacements ?? [];
      expect(options.length).toBeGreaterThan(0);
      const colours = new Set(options.flatMap((o) => [...colorIdentityOf(registry.get(o.name), registry)]));
      return { commanders: format.commanders, colours: [...colours].sort() };
    };

    it("the first of a last block that can't be a pair, and not both", async () => {
      const deck = await read("1 Sol Ring", "1 Mountain", "1 Unauthored Pathfinder", "", "1 Krenko, Mob Boss", "1 Atraxa, Praetors' Voice");
      expect(deck.commanders).toEqual(["Krenko, Mob Boss"]);
      expect(deck.colours.filter((c) => c !== "R")).toEqual([]);
    });

    it("the list's one legend, and not a last line that can't lead", async () => {
      const deck = await read("1 Atraxa, Praetors' Voice", "1 Forest", "1 Unauthored Pathfinder", "", "1 Sol Ring");
      expect(deck.commanders).toEqual(["Atraxa, Praetors' Voice"]);
      expect(deck.colours).toContain("G");
    });

    it("the deck's, for its sideboard, and not a legend of the sideboard's", async () => {
      const deck = await read("1 Krenko, Mob Boss", "1 Mountain", "1 Sol Ring", "", "Sideboard", "1 Atraxa, Praetors' Voice", "1 Unauthored Pathfinder");
      expect(deck.commanders).toEqual(["Krenko, Mob Boss"]);
      expect(deck.colours.filter((c) => c !== "R")).toEqual([]);
    });

    // The colours were read from the cards the stand-ins were for: a
    // sideboard's own, which says nothing of a commander the pool lacks.
    it("the deck's, for its sideboard, when the pool lacks the commander too", async () => {
      const deck = await read("Commander", "1 Unauthored Captain", "", "Deck", "1 Mountain", "1 Sol Ring", "", "Sideboard", "1 Unauthored Pathfinder");
      expect(deck.commanders).toEqual(["Unauthored Captain"]);
      expect(deck.colours.filter((c) => c !== "R")).toEqual([]);
    });

    it("the colour the deck's cards need, for its sideboard, of a commander that chooses one (rule 903.4b)", async () => {
      const deck = await read("Commander", "1 The Prismatic Piper", "", "Deck", "1 Island", "1 Sol Ring", "", "Sideboard", "1 Unauthored Pathfinder");
      expect(deck.commanders).toEqual(["The Prismatic Piper"]);
      expect(deck.colours.filter((c) => c !== "U")).toEqual([]);
    });
  });

  it("reports a Sideboard section's rows apart, counted in the progress", async () => {
    const { out, sink } = recorder();
    await runImportJob(
      "1 Sol Ring\n1 Forest\n\nSideboard\n1 Burning Wish",
      { registry, tags: () => null, cardData: () => null },
      sink,
    );
    expect(out.lines[0]).toEqual({ type: "progress", done: 0, total: 3, name: null });
    const last = out.lines.at(-1) as { type: string; cards: { name: string }[]; sideboard?: { name: string }[] };
    expect(last.cards.map((c) => c.name)).toEqual(["Sol Ring", "Forest"]);
    expect(last.sideboard?.map((c) => c.name)).toEqual(["Burning Wish"]);
  });

  it("reports an Attractions section's rows apart, with each named printing and the Attraction deck's rules", async () => {
    const { out, sink } = recorder();
    await runImportJob(
      [
        "1 Sol Ring",
        "1 Forest",
        "",
        "Attractions",
        "1 Balloon Stand (UNF) 200C",
        "1 Bumper Cars (UNF) 999",
        "1 Tunnel of Love",
        "1 Sol Ring",
      ].join("\n"),
      { registry, tags: () => null, cardData: () => null },
      sink,
    );
    // Only the 99 count toward the progress and the deck's own rows.
    expect(out.lines[0]).toEqual({ type: "progress", done: 0, total: 2, name: null });
    const last = out.lines.at(-1) as {
      cards: { name: string }[];
      attractions?: { name: string; implemented: boolean; collector: string | null }[];
      format: { legal: boolean; violations: string[] };
    };
    expect(last.cards.map((c) => c.name)).toEqual(["Sol Ring", "Forest"]);
    expect(last.attractions).toEqual([
      // The printing named, as the card spells it; one the card hasn't is its first.
      { name: "Balloon Stand", count: 1, implemented: true, collector: "200c" },
      { name: "Bumper Cars", count: 1, implemented: true, collector: null },
      // Not in the pool, and not an Attraction: neither goes in the deck.
      { name: "Tunnel of Love", count: 1, implemented: false, collector: null },
      { name: "Sol Ring", count: 1, implemented: false, collector: null },
    ]);
    // Two Attractions are short of rule 717.2a's ten.
    expect(last.format.legal).toBe(false);
    expect(last.format.violations.some((v) => /at least 10 cards/.test(v))).toBe(true);
  });

  it("reports a list's sticker sheets, which are no cards of the deck, and their rule", async () => {
    const run = async (...sheets: string[]) => {
      const { out, sink } = recorder();
      await runImportJob(
        ["1 Forest", "", "Stickers", ...sheets.map((s) => `1 ${s}`)].join("\n"),
        { registry, tags: () => null, cardData: () => null },
        sink,
      );
      return out.lines.at(-1) as {
        cards: { name: string }[];
        stickerSheets?: { name: string; known: boolean }[];
        format: { violations: string[] };
      };
    };
    const few = await run("Ancestral Hot Dog Minotaur", "No Such Sheet");
    expect(few.cards.map((c) => c.name)).toEqual(["Forest"]);
    expect(few.stickerSheets).toEqual([
      { name: "Ancestral Hot Dog Minotaur", known: true },
      { name: "No Such Sheet", known: false },
    ]);
    expect(few.format.violations.some((v) => v.includes("at least 10 sticker sheets"))).toBe(true);
    const ten = await run(...STICKER_SHEETS.slice(0, 10).map((s) => s.name));
    expect(ten.format.violations.some((v) => v.includes("sticker"))).toBe(false);
  });

  it("refuses a list it can't read before any line, and reports a later failure in-band", async () => {
    const broken = new Proxy(registry, {
      get: (target, key) =>
        key === "has"
          ? () => {
              throw new Error("registry down");
            }
          : Reflect.get(target, key),
    });
    const refused = recorder();
    await runImportJob("1 Sol Ring", { registry: broken, tags: () => null, cardData: () => null }, refused.sink);
    expect(refused.out).toEqual({ lines: [], rejected: "registry down", ended: 0 });

    const failed = recorder();
    const tags = (): null => {
      throw new Error("tags unreadable");
    };
    await runImportJob("1 Sol Ring", { registry, tags, cardData: () => null }, failed.sink);
    expect(failed.out.rejected).toBeNull();
    expect(failed.out.lines.at(-1)).toEqual({ type: "error", error: "tags unreadable" });
    expect(failed.out.ended).toBe(1);
  });
});

describe("settleCommanders", () => {
  const lead = (name: string, pairsWith: readonly string[] = []): CommanderCandidate => ({
    name,
    implemented: true,
    manaCost: null,
    typeLine: "Legendary Creature",
    pairsWith,
  });
  /** A colour identity for each name; a name left out is unknown. */
  const identities =
    (table: Record<string, string>) =>
    (name: string): readonly ("W" | "U" | "B" | "R" | "G")[] | undefined =>
      name in table ? ([...table[name]] as ("W" | "U" | "B" | "R" | "G")[]) : undefined;

  it("names the one candidate whose colours hold the whole list", () => {
    const names = ["Forest", "Green Legend", "Island", "Simic Legend"];
    const settled = settleCommanders(
      names,
      [lead("Green Legend"), lead("Simic Legend")],
      identities({ Forest: "G", Island: "U", "Green Legend": "G", "Simic Legend": "GU" }),
    );
    expect(settled).toEqual({ commanders: ["Simic Legend"] });
  });

  it("asks only about the candidates whose colours fit", () => {
    const names = ["Colourless Legend", "Forest", "Green One", "Green Two"];
    const settled = settleCommanders(
      names,
      [lead("Colourless Legend"), lead("Green One"), lead("Green Two")],
      identities({ "Colourless Legend": "", Forest: "G", "Green One": "G", "Green Two": "G" }),
    );
    expect(settled).toEqual({ candidates: [lead("Green One"), lead("Green Two")] });
  });

  it("asks about them all when the colours fit none, and rules nothing out by a colour it doesn't know", () => {
    const all = [lead("Green One"), lead("Red One")];
    const none = settleCommanders(["Forest", "Green One", "Mountain", "Red One"], all, identities({ Forest: "G", Mountain: "R", "Green One": "G", "Red One": "R" }));
    expect(none).toEqual({ candidates: all });
    // "Unknown" is a card the lookup found nothing for: it may hold anything.
    const unknown = settleCommanders(
      ["Forest", "Green One", "Mountain", "Unknown"],
      [lead("Green One"), lead("Unknown")],
      identities({ Forest: "G", Mountain: "R", "Green One": "G" }),
    );
    expect(unknown).toEqual({ commanders: ["Unknown"] });
  });

  it("names a pair when only the two together hold the list (rule 702.124c)", () => {
    const names = ["Forest", "Island", "Partner A", "Partner B", "Plains", "Swamp"];
    const identityOf = identities({ Forest: "G", Island: "U", Plains: "W", Swamp: "B", "Partner A": "GU", "Partner B": "WB" });
    const settled = settleCommanders(names, [lead("Partner A", ["Partner B"]), lead("Partner B", ["Partner A"])], identityOf);
    expect(settled).toEqual({ commanders: ["Partner A", "Partner B"] });
    // A third partner that completes the colours as well: still a question,
    // each lead with the partners that fit beside it.
    const three = settleCommanders(
      [...names, "Partner C"],
      [lead("Partner A", ["Partner B", "Partner C"]), lead("Partner B", ["Partner A"]), lead("Partner C", ["Partner A"])],
      (name) => (name === "Partner C" ? ["W", "B"] : identityOf(name)),
    );
    expect(three).toEqual({
      candidates: [lead("Partner A", ["Partner B", "Partner C"]), lead("Partner B", ["Partner A"]), lead("Partner C", ["Partner A"])],
    });
  });

  describe("by the list's order", () => {
    const green = identities({ Azusa: "G", Forest: "G", Selvala: "G", "Sol Ring": "", Wilson: "G", "Æther Vial": "" });
    const all = [lead("Azusa"), lead("Selvala"), lead("Wilson")];
    const byOrder = (names: readonly string[], candidates = all) => settleCommanders(names, candidates, green);

    it("names a first card that is the only one out of place", () => {
      expect(byOrder(["Selvala", "Azusa", "Forest", "Sol Ring", "Wilson"])).toEqual({ commanders: ["Selvala"] });
      // Sorted as sites sort an accent or a ligature.
      expect(byOrder(["Selvala", "Æther Vial", "Azusa", "Forest", "Wilson"])).toEqual({ commanders: ["Selvala"] });
    });

    it("names the first card of a list not sorted by name: a flat list writes its commander first", () => {
      // Grouped by type (EDHREC's export), the commander on top.
      expect(byOrder(["Selvala", "Forest", "Azusa", "Sol Ring", "Wilson"])).toEqual({ commanders: ["Selvala"] });
    });

    it("says nothing for a list sorted from its first line: its first card is first by name", () => {
      expect(byOrder(["Azusa", "Forest", "Selvala", "Sol Ring", "Wilson"])).toEqual({ candidates: all });
    });

    it("says nothing when the first card can't be the commander", () => {
      expect(byOrder(["Sol Ring", "Azusa", "Forest", "Selvala", "Wilson"])).toEqual({ candidates: all });
    });

    it("names a pair written as the first two lines", () => {
      const pair = [lead("Azusa"), lead("Selvala", ["Wilson"]), lead("Wilson", ["Selvala"])];
      expect(byOrder(["Wilson", "Selvala", "Azusa", "Forest", "Sol Ring"], pair)).toEqual({ commanders: ["Wilson", "Selvala"] });
    });
  });
});

describe("commanderCandidates", () => {
  const row = (name: string, extra: Partial<ImportedCardReport> = {}): ImportedCardReport => ({
    name,
    count: 1,
    implemented: registry.has(name),
    found: true,
    manaCost: null,
    typeLine: "",
    suggestedReplacement: null,
    replacements: [],
    printingId: null,
    ...extra,
  });

  it("reads a card the pool lacks from its type line: a legendary creature could lead", () => {
    const candidates = commanderCandidates(
      [
        row("Krenko, Mob Boss"),
        // Not real names, so the pool can't have them: only the type line speaks.
        row("Zzyx, Unwritten Legend", { typeLine: "Legendary Creature — Elf Druid", manaCost: "{1}{G}" }),
        row("Zzyx's Unwritten Relic", { typeLine: "Legendary Artifact" }),
        row("Zzyx's Unwritten Bear", { typeLine: "Creature — Bear" }),
        row("Zzyx, Never Found", { typeLine: "Legendary Creature — Elf", found: false }),
        row("Sol Ring"),
      ],
      registry,
    );
    expect(candidates.map((c) => [c.name, c.implemented])).toEqual([
      ["Krenko, Mob Boss", true],
      ["Zzyx, Unwritten Legend", false],
    ]);
    expect(candidates[1]).toMatchObject({ manaCost: "{1}{G}", pairsWith: [] });
  });

  it("pairs a card the pool lacks by its Oracle keywords, where nothing known rules the pair out", () => {
    const legend = (name: string, typeLine = "Legendary Creature — Human") => row(name, { typeLine });
    const keywords: Record<string, readonly string[]> = {
      "Zzyx Partner One": ["Flying", "Partner"],
      "Zzyx Partner Two": ["Partner"],
      // Scryfall lists both on a "Partner with" card.
      "Zzyx With One": ["Partner with", "Partner"],
      "Zzyx With Two": ["Partner with", "Partner"],
      "Zzyx Chooser": ["Choose a background"],
      "Zzyx Companion": ["Doctor's companion"],
    };
    const candidates = commanderCandidates(
      [
        legend("Zzyx Partner One"),
        legend("Zzyx Partner Two"),
        legend("Zzyx With One"),
        legend("Zzyx With Two"),
        legend("Zzyx Chooser"),
        legend("Zzyx Companion"),
        legend("Zzyx Doctor", "Legendary Creature — Time Lord Doctor"),
        row("Zzyx Background", { typeLine: "Legendary Enchantment — Background" }),
        legend("Zzyx Loner"),
        row("Thrasios, Triton Hero"),
        row("Wilson, Refined Grizzly"),
        row("Raised by Giants"),
        row("Krenko, Mob Boss"),
      ],
      registry,
      (name) => keywords[name] ?? [],
    );
    const pairs = Object.fromEntries(candidates.map((c) => [c.name, c.pairsWith]));
    // A Background stands beside a commander, and never leads.
    expect(Object.keys(pairs)).not.toContain("Zzyx Background");
    expect(Object.keys(pairs)).not.toContain("Raised by Giants");
    // Plain Partner: the other unknown one, and the pool's own.
    expect(pairs["Zzyx Partner One"]).toEqual(["Zzyx Partner Two", "Thrasios, Triton Hero"]);
    expect(pairs["Thrasios, Triton Hero"]).toEqual(["Zzyx Partner One", "Zzyx Partner Two"]);
    // "Partner with" only with its like: whom each names isn't known.
    expect(pairs["Zzyx With One"]).toEqual(["Zzyx With Two"]);
    // "Choose a Background": either Background, the pool's or not.
    expect(pairs["Zzyx Chooser"]).toEqual(["Zzyx Background", "Raised by Giants"]);
    expect(pairs["Wilson, Refined Grizzly"]).toEqual(["Zzyx Background", "Raised by Giants"]);
    // "Doctor's companion" and the Time Lord Doctor, both ways.
    expect(pairs["Zzyx Companion"]).toEqual(["Zzyx Doctor"]);
    expect(pairs["Zzyx Doctor"]).toEqual(["Zzyx Companion"]);
    // No partner ability, no partner.
    expect(pairs["Zzyx Loner"]).toEqual([]);
    expect(pairs["Krenko, Mob Boss"]).toEqual([]);
  });

  it("pairs a pool card with two partner abilities through either (rule 702.124g)", () => {
    const candidates = commanderCandidates(
      [
        row("Amy Pond"),
        row("Rory Williams"),
        // Not in the pool: its type line says it's a Doctor.
        row("Zzyx Doctor", { typeLine: "Legendary Creature — Time Lord Doctor" }),
        row("Thrasios, Triton Hero"),
      ],
      registry,
    );
    const pairs = Object.fromEntries(candidates.map((c) => [c.name, c.pairsWith]));
    expect(pairs["Amy Pond"]).toEqual(["Rory Williams", "Zzyx Doctor"]);
    expect(pairs["Rory Williams"]).toEqual(["Amy Pond"]);
    expect(pairs["Zzyx Doctor"]).toEqual(["Amy Pond"]);
  });
});
