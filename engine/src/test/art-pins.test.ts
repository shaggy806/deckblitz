/**
 * Art pins. A token always pins its printing: it's named for the engine's key
 * ("Wizard Token (Kuja)"), which Scryfall doesn't know, so an unpinned token
 * draws as a text panel (a bug report, 2026-10-18: Kuja's Wizards had no art).
 * `npm run token:art -w engine -- --write` finds and pins them.
 *
 * Art for a card whose name is also another card's second face. The client
 * asks Scryfall for an unpinned card's image by name, and Scryfall answers a
 * name that is also a preparation card's prepare spell or an adventurer's
 * Adventure with *that* card — Rampant Growth came back as Studious
 * First-Year, Lightning Bolt as Emeritus of Conflict (2026-10-11). Such a
 * card pins its own printing (`CardDefinition.art`).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { POOL_CARDS, TOKEN_CARDS } from "../cards/generated.js";

const SNAPSHOT = fileURLToPath(new URL("../../data/oracle/cards.jsonl", import.meta.url));

describe("art pins", () => {
  it("every pool card named like another card's prepare spell or Adventure pins its own art", () => {
    const shadowed = new Set<string>();
    for (const line of readFileSync(SNAPSHOT, "utf8").split("\n")) {
      if (line.trim() === "") continue;
      const card = JSON.parse(line) as { layout?: string; faces?: readonly { name: string }[] };
      if (card.layout !== "prepare" && card.layout !== "adventure") continue;
      for (const face of card.faces?.slice(1) ?? []) shadowed.add(face.name);
    }
    const unpinned = POOL_CARDS.filter(
      (def) => !def.prepareSpellOnly && def.art === null && shadowed.has(def.name) && def.faces === null,
    ).map((def) => def.name);
    expect(unpinned).toEqual([]);
  });
});

// Tokens Scryfall has no printing of (checked 2026-10-18, a token search by
// name): nothing to pin, so they draw as a text panel.
const NO_TOKEN_PRINTING = new Set([
  // The playtest planes' own (OUNK): Grachtengordel's Rondvaartboot Vehicle, Shy
  // Town's 2/2 red Warrior with "Cowards can't block Warriors", New Coopenna's
  // Pigeon and The Sphere's red Fan Army. No token printing in the Oracle
  // snapshot.
  "Rondvaartboot Vehicle Token",
  "Warrior Token (Shy Town)",
  "Pigeon Token",
  "Fan Army Token",
  // Clash Me Outside (a playtest plane)'s colorless Omenpath enchantment: no
  // token printing in the Oracle snapshot.
  "Omenpath Token (Planeswalk or Chaos)",
  // Tombstone Stairwell (MIR)'s 2/2 black Zombie with haste named Tombspawn: no
  // token printing in the Oracle snapshot.
  "Tombspawn",
  // Rise from the Nether (MDD preview)'s 3/1 black Mindless-One and Worzel, the
  // Protector (MBC)'s 1/1 white Cat with a loyalty-counter ability: no token
  // printing in the Oracle snapshot.
  "Mindless-One Token",
  "Cat Token (Loyalty Counters)",
  // Tatsumasa, the Dragon's Fang (CHK)'s 5/5 blue flying Dragon Spirit: no token
  // printing in the Oracle snapshot.
  "Dragon Spirit Token (Tatsumasa)",
  // Firecat Blitz (JUD)'s 1/1 red Elemental Cat with haste: no token printing in
  // the Oracle snapshot.
  "Elemental Cat Token",
  // Dune-Brood Nephilim (GPT)'s 1/1 colorless Sand was never printed as a token.
  "Sand Token",
  // Blessed Sanctuary (P02)'s vanilla white 2/2 Unicorn: no token printing in
  // the Oracle snapshot.
  "Unicorn Token",
  // Court of Embereth (WOC)'s vanilla red 3/1 Knight: no token printing in the
  // Oracle snapshot.
  "3/1 Knight Token",
  // Helm of Kaldra (5DN)'s Kaldra and Summoning Station (5DN)'s 2/2 Pincher:
  // no token printing in the Oracle snapshot.
  "Kaldra",
  "Pincher Token",
  // Tomb of Urami (SOK)'s Urami: no token printing in the Oracle snapshot.
  "Urami",
  // One Dozen Eyes (MRD)'s vanilla green 5/5 Beast: no token printing in the
  // Oracle snapshot.
  "5/5 Beast Token",
  // Nuisance Engine (MRD)'s 0/1 colorless artifact Pest: no token printing in
  // the Oracle snapshot.
  "Pest Token (Colorless Artifact, 0/1)",
  // Wirefly Hive (DST)'s Wirefly and Wand of the Elements (DST)'s Elementals:
  // no token printing on Scryfall or in the Oracle snapshot.
  "Wirefly Token",
  "2/2 Blue Elemental Token (Flying)",
  "3/3 Red Elemental Token",
  // Penumbra Kavu (APC)'s 3/3 black Kavu and Haunted Angel (APC)'s 3/3 black
  // flying Angel: no token printing in the Oracle snapshot.
  "Kavu Token (Black, 3/3)",
  "Angel Token (black 3/3 flying)",
  // Mongrel Pack (TMP)'s 1/1 green Dogs were never printed as a token.
  "1/1 Green Dog Token",
  "Banana Token",
  // Skirk Ridge Exhumer (FUT)'s Festering Goblin was never printed as a token.
  "Festering Goblin Token",
  // Baru, Fist of Krosa (FUT)'s X/X Wurm was never printed as a token.
  "Wurm Token (Baru, Fist of Krosa)",
  // Goblin Scouts (MIR) never had a token printing.
  "Goblin Scout Token",
  // Carrion (MIR)'s 0/1 black Insects were never printed as a token.
  "Insect Token (Black, 0/1)",
  "Jellyfish Token",
  // Spike Breeder (STH)'s 1/1 green Spikes were never printed as a token.
  "Spike Token",
  // Spirit Mirror (TMP)'s 2/2 white Reflections were never printed as a token.
  "Reflection Token (White, 2/2)",
  "Jumblebones",
  "Nymph Token",
  // Diamond Kaleidoscope (VIS)'s 0/1 Prisms were never printed as a token.
  "Prism Token",
  // Sound the Call (CSP)'s Wolf, which counts the card, was never printed as a token.
  "Wolf Token (Sound the Call)",
  // The only Robot Hero printing is a 2/1 flier.
  "1/1 Robot Hero Token",
  // The only Spawn printings are 3/3 red.
  "Spawn Token (Spawning Pit)",
  // Daring Piracy (J22) and Lita, Mechanical Engineer's tokens were never
  // printed: the only red 1/1 Pirates can't block, and no Zeppelin token
  // exists (checked 2026-10-19).
  "Pirate Token (Daring Piracy)",
  "Zeppelin",
  // Nested Ghoul (MBS) lists no token printing (the Oracle snapshot, 2026-10-26).
  "Phyrexian Zombie Token",
  // Bottle of Suleiman lists no token printing (the Oracle snapshot, 2026-10-21).
  "5/5 Djinn Artifact Token",
  // Serpent Generator lists none either.
  "Snake Token (artifact, poison)",
  // Boris Devilboon lists none.
  "Minor Demon Token",
  // Phelddagrif's 1/1 Hippo and Phantasmal Sphere's X/X Orb list none (the Oracle snapshot, 2026-10-25).
  "1/1 Green Hippo Token",
  "Orb Token",
  // Broken Visage lists none (the Oracle snapshot, 2026-10-25).
  "X/X Spirit Token (Black)",
  // Pure Reflection's X/X Reflection lists none (the Oracle snapshot, 2026-10-27).
  "X/X Reflection Token (White)",
  // Wall of Kelp lists none.
  "Kelp Token",
  // Jungle Patrol's Wood lists none.
  "Wood Token",
  "Camarid Token",
  "Caribou Token",
  // Keeper of the Beasts' 2/2 green Beast: Scryfall has no such token (checked 2026-10-26).
  "2/2 Beast Token",
  // Monkey Cage's 2/2 green Monkey: Scryfall's only Monkey tokens are the Ragavans (checked 2026-10-27).
  "Monkey Token",
  // Errand of Duty's 1/1 white Knight with banding and Master of the Hunt's Wolves of the Hunt: neither
  // card lists a token in the Oracle snapshot's `all_parts` (checked 2026-10-28).
  "Knight Token (banding)",
  "Wolves of the Hunt",
  // Kjeldoran Home Guard's 0/1 white Deserter: the card lists no token in the Oracle
  // snapshot's `all_parts`, and the snapshot holds none of that name (checked 2026-11-03).
  "Deserter Token",
  // Spiny Starfish's 0/1 blue Starfish: the card lists no token in the Oracle snapshot's
  // `all_parts`, and the snapshot holds none of that name (checked 2026-11-04).
  "0/1 Blue Starfish Token",
  // Zagorka, Mother of Sanctum's Sanctum land: the card lists no token in the Oracle
  // snapshot's `all_parts` (checked 2026-11-07).
  "Sanctum Token",
  // Selenia, the Cursed Heart's Selenia's Curse Aura: the card lists no token in the
  // Oracle snapshot's `all_parts` (checked 2026-11-12).
  "Selenia's Curse Token",
  // Tetravus's 1/1 Tetravite: the card lists no token in the Oracle snapshot's `all_parts`,
  // and the snapshot holds none of that name (checked 2026-11-13).
  "Tetravite Token",
  // The Bear Force Pilot Runner (a playtest card)'s 0/0 flying Bear Vehicle:
  // never printed as a token, and the card lists none (checked 2026-11-23).
  "0/0 Flying Bear Vehicle Token",
  // More playtest cards' tokens, none printed as a token and none listed by
  // their cards (checked 2026-11-23): Koma and Toski, Compleated's Toski's
  // Coil, Elemental, My Dear's 0/0 Elemental, The Covert Blue Mage's Covert
  // Sunglasses, The Bus Runner's Desert Vehicle.
  "Toski's Coil",
  "0/0 Blue Elemental Token",
  "Covert Sunglasses",
  "Desert Vehicle Token",
  // Windmill Slam's Windmill, The Keeper of Four Scythes' Scythe, The Value
  // Knight's Syr Acha and Delve too Deep's 7/7 Demon (playtest cards).
  "Windmill Token",
  "Scythe Token",
  "Syr Acha",
  "7/7 Black Red Demon Token",
  // Cat Oven's 1/1 black Cat and Gorilla Tactics' Gorilla (playtest cards).
  "1/1 Black Cat Token",
  "Gorilla Token",
  // 17-Year Cicadas' Insects, Night Out in Vegas's Performer, Garruk's Lost
  // Wolf's Huntsman Role, The Bird Champion's Birds and Imaginary Friends'
  // 0/0 Spirits (playtest cards).
  "White Insect Token (Flying)",
  "Performer Token",
  "Huntsman Role Token",
  "Green-Blue Bird Token (Flying)",
  "0/0 White Spirit Token (Flying)",
  // Group H's playtest tokens: a -1/-1 Squid, a colorless Human, a Chef Role.
  "Squid Token (-1/-1)",
  "Human Token (Colorless)",
  "Chef Role Token",
  // The Keeper of the Yellow Hat's Yellow Hat and Spaghetti Junction's
  // Atlantakul (playtest cards).
  "Yellow Hat",
  "Atlantakul",
  // Generated Horizons' Forest, MagicConsecrated Sphinx's Gamer and Tarkiran
  // Towelsbane's Human Rebel (playtest cards).
  "Forest Token",
  "Gamer Token",
  "Human Rebel Token",
  // Group K's playtest tokens: Emrakul and Chatterfang's Eldrazi Squirrel
  // Scions, The Bringer of the Red Beard's Red Beard, Khod's Bling and
  // Establishing Shot's lifelink haste Spirit.
  "Spirit Token (Colorless, Lifelink, Haste)",
  "Bling Token",
  "Red Beard Token",
  "Eldrazi Squirrel Scion Token",
  // Volrath's Laboratory's and Riptide Replicator's token of the chosen
  // colour and type: whatever was chosen, so no one printing.
  "Soldier Token (Chosen Color and Type)",
  // Basalt Golem's 0/2 Wall: printed once, in Mirage, with no token card.
  "Wall Token (Basalt Golem)",
  // Splintering Wind's 1/1 Splinter: an Alliances card, with no token card.
  "Splinter Token",
  // Li'l Giri Saves the Day's own token (a Planechase plane).
  "Li'l Giri",
  // Playtest planes' tokens: Cat Café's Cat, the Performers of Circus of the
  // Sun and Jalira's Show, That's Enough Slices' Pizza, Forbidden Peach
  // Orchard's Worm, Fleem-for-All's Goblins.
  "X/X Red Cat Token (Haste)",
  "1/1 Red Performer Token (Flying, Haste)",
  "1/1 Red Performer Token (Flying)",
  "Pizza Token",
  // Omenpath Instability's two enchantments (a playtest phenomenon).
  "Entropy Token",
  "Omenpath Token",
  // The Merch Booth's Toy (a playtest plane, and a phenomenon).
  "Fblthp",
  // Serra's Jace's Realm's own token (a playtest plane).
  "Phantasmal Angel",
  // Preston's Stage's own token (a playtest plane).
  "Hat Token",
  "0/0 Trample Worm Token",
  "Follower of Fleem Token",
]);

describe("token art", () => {
  it("every token pins a printing, unless Scryfall has none", () => {
    const unpinned = TOKEN_CARDS.filter((def) => def.art === null && !NO_TOKEN_PRINTING.has(def.name)).map(
      (def) => def.name,
    );
    expect(unpinned).toEqual([]);
  });

  it("the no-printing list names only tokens that exist and are still unpinned", () => {
    const byName = new Map(TOKEN_CARDS.map((def) => [def.name, def]));
    for (const name of NO_TOKEN_PRINTING) expect(byName.get(name)?.art, name).toBeNull();
  });
});
