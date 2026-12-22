/**
 * Subtype lists, and the two entries in one that stand for **every** type of a
 * kind: {@link EVERY_CREATURE_TYPE} and {@link EVERY_LAND_TYPE}.
 *
 * Changeling (rule 702.73a) is "this object is every creature type", and a
 * card can make a land "every land type" (Omo, Queen of Vesuva). Spelling
 * that out as ~300 creature types in every subtype list, snapshot and mana
 * unit would work, but it would also reach the client's type line and every
 * menu that lists a permanent's subtypes. So a subtype list carries one marker
 * instead, and everything that asks "is it a Goblin?" asks through
 * {@link hasSubtype}, which knows what the marker means. A marker is a string
 * no real subtype can be, so a plain `includes` never mistakes it for one — it
 * just can't see what it stands for, which is why nothing that reads a
 * permanent's subtypes may use one.
 *
 * Where a marker comes from: changeling puts {@link EVERY_CREATURE_TYPE} into a
 * creature's subtypes as the first thing layer 4 does (rule 613.3 — a
 * characteristic-defining ability applies before other effects in its layer),
 * in every zone (rule 604.3); and any type-changing effect can add either one
 * as an ordinary `addSubtypes` entry ("is every creature type", "is every land
 * type in addition to its other types"). A later effect that sets a creature's
 * subtypes replaces the marker like any other subtype (Turn to Frog on a
 * changeling makes it just a Frog — Mistform Ultimus's ruling).
 */

import type { CardType, Keyword } from "./cards/define.js";
import type { Color } from "./mana.js";
import { CREATURE_TYPES } from "./creature-types.js";

/** "Is every creature type" (rule 702.73a, changeling) in a subtype list. */
export const EVERY_CREATURE_TYPE = "(every creature type)";

/** "Is every land type" in a subtype list. Only a land can have land types
 * (rule 205.3d), so only an effect that reaches lands should add it. */
export const EVERY_LAND_TYPE = "(every land type)";

/** The land types (rule 205.3i). Five of them are the basic land types, each
 * with an intrinsic mana ability (rule 305.6 — `BASIC_LAND_TYPE_COLORS`,
 * `intrinsicManaColors`): a land that is every land type is a Forest to
 * every filter and taps for every colour. */
export const LAND_TYPES: readonly string[] = [
  "Cave",
  "Desert",
  "Forest",
  "Gate",
  "Island",
  "Lair",
  "Locus",
  "Mine",
  "Mountain",
  "Plains",
  "Planet",
  "Power-Plant",
  "Sphere",
  "Swamp",
  "Tower",
  "Town",
  "Urza's",
];

/** The nonbasic land types (rule 205.3i): every land type but Forest,
 * Island, Mountain, Plains and Swamp — a filter's `subtypes` for "a nonbasic
 * land type" (Wonderscape Sage). */
export const NONBASIC_LAND_TYPES: readonly string[] = LAND_TYPES.filter(
  (type) => type !== "Forest" && type !== "Island" && type !== "Mountain" && type !== "Plains" && type !== "Swamp",
);

/** Each landwalk keyword and the land type it walks (rule 702.14). */
export const LANDWALK: ReadonlyArray<readonly [Keyword, string]> = [
  ["plainswalk", "Plains"],
  ["islandwalk", "Island"],
  ["swampwalk", "Swamp"],
  ["mountainwalk", "Mountain"],
  ["forestwalk", "Forest"],
  ["desertwalk", "Desert"],
];

/** The basic land types and the colour of the mana each one's intrinsic
 * "{T}: Add [mana]" makes (rule 305.6), in WUBRG order. */
export const BASIC_LAND_TYPE_COLORS: readonly (readonly [string, Color])[] = [
  ["Plains", "W"],
  ["Island", "U"],
  ["Swamp", "B"],
  ["Mountain", "R"],
  ["Forest", "G"],
];

/** The five basic land types, WUBRG: the options of "choose a basic land
 * type" — a card's `chooseOnEnter` (Convincing Mirage) or a
 * `choose-creature-type`'s `options` (Tideshaper Mystic). */
export const BASIC_LAND_TYPE_CHOICES: readonly string[] = BASIC_LAND_TYPE_COLORS.map(([type]) => type);

/** Every planeswalker type, as rule 205.3j lists them (Comprehensive Rules
 * of 2026-09-25): the options of "choose a planeswalker type" — a card's
 * `chooseOnEnter` (Deification). */
export const PLANESWALKER_TYPES: readonly string[] = [
  "Ajani", "Aminatou", "Angrath", "Arlinn", "Ashiok", "Bahamut", "Basri", "Bolas", "Calix", "Chandra", "Comet",
  "Dack", "Dakkon", "Daretti", "Davriel", "Dellian", "Dihada", "Domri", "Dovin", "Ellywick", "Elminster",
  "Elspeth", "Estrid", "Freyalise", "Garruk", "Gideon", "Grist", "Guff", "Huatli", "Jace", "Jared", "Jaya",
  "Jeska", "Kaito", "Karn", "Kasmina", "Kaya", "Kiora", "Koth", "Liliana", "Lolth", "Lukka", "Minsc",
  "Mordenkainen", "Nahiri", "Narset", "Niko", "Nissa", "Nixilis", "Oko", "Quintorius", "Ral", "Rowan",
  "Saheeli", "Samut", "Sarkhan", "Serra", "Sivitri", "Sorin", "Szat", "Tamiyo", "Tasha", "Teferi", "Teyo",
  "Tezzeret", "Tibalt", "Tyvar", "Ugin", "Urza", "Venser", "Vivien", "Vraska", "Vronos", "Will", "Windgrace",
  "Wrenn", "Xenagos", "Yanggu", "Yanling", "Zariel",
];

const PLANESWALKER_TYPE_SET: ReadonlySet<string> = new Set(PLANESWALKER_TYPES);

/** Whether `subtype` is one of rule 205.3j's planeswalker types. */
export function isPlaneswalkerType(subtype: string): boolean {
  return PLANESWALKER_TYPE_SET.has(subtype);
}

/** Creature types only a playtest card gives a creature: The Sphere's Fan
 * Army, New Coopenna's Pigeons. Known to be creature types, so they stay on a
 * creature, and a changeling is one; but on no list of rule 205.3m's, so
 * they're no answer to "choose a creature type" and count towards nothing
 * that counts them all. */
const PLAYTEST_CREATURE_TYPES: readonly string[] = ["Fan", "Pigeon"];

const CREATURE_TYPE_SET: ReadonlySet<string> = new Set([...CREATURE_TYPES, ...PLAYTEST_CREATURE_TYPES]);
const LAND_TYPE_SET: ReadonlySet<string> = new Set(LAND_TYPES);

/** Whether `subtype` is a creature type (rule 205.3m). */
export function isCreatureType(subtype: string): boolean {
  return CREATURE_TYPE_SET.has(subtype);
}

/** Whether `subtype` is a land type (rule 205.3i). */
export function isLandType(subtype: string): boolean {
  return LAND_TYPE_SET.has(subtype);
}

/** Whether `subtype` is a basic land type (rule 205.3i): Plains, Island,
 * Swamp, Mountain or Forest. */
export function isBasicLandType(subtype: string): boolean {
  return BASIC_LAND_TYPE_COLORS.some(([type]) => type === subtype);
}

/** Whether `subtype` is one of the two markers rather than a real subtype. */
export function isTypeMarker(subtype: string): boolean {
  return subtype === EVERY_CREATURE_TYPE || subtype === EVERY_LAND_TYPE;
}

/**
 * Whether a subtype list has `subtype` — the one way to ask. A list with
 * {@link EVERY_CREATURE_TYPE} has every creature type, and one with
 * {@link EVERY_LAND_TYPE} every land type.
 *
 * A marker can be *asked about* too, and then means "any type of that kind":
 * `hasSubtype(goblinsTypes, EVERY_CREATURE_TYPE)` is true, because a Goblin
 * has a creature type. That is what "shares a creature type with" needs when
 * the other side is every creature type — a changeling commander shares one
 * with every creature that has any (Path of Ancestry) — so a list of the other
 * side's subtypes, marker and all, can be handed to a filter's `subtypes`.
 */
export function hasSubtype(subtypes: readonly string[], subtype: string): boolean {
  if (subtypes.includes(subtype)) return true;
  if (subtype === EVERY_CREATURE_TYPE) return subtypes.some((s) => CREATURE_TYPE_SET.has(s));
  if (subtype === EVERY_LAND_TYPE) return subtypes.some((s) => LAND_TYPE_SET.has(s));
  if (CREATURE_TYPE_SET.has(subtype)) return subtypes.includes(EVERY_CREATURE_TYPE);
  if (LAND_TYPE_SET.has(subtype)) return subtypes.includes(EVERY_LAND_TYPE);
  return false;
}

/** How many different subtypes a list stands for, each marker counted as
 * every type of its kind — a changeling is every creature type (rule
 * 702.73a), so each of rule 205.3m's counts. Embiggen's "for each … subtype
 * it has" (the `typeCountOf` amount). */
export function subtypeCount(subtypes: readonly string[]): number {
  if (!subtypes.some(isTypeMarker)) return new Set(subtypes).size;
  const all = new Set(withoutTypeMarkers(subtypes));
  if (subtypes.includes(EVERY_CREATURE_TYPE)) for (const t of CREATURE_TYPES) all.add(t);
  if (subtypes.includes(EVERY_LAND_TYPE)) for (const t of LAND_TYPES) all.add(t);
  return all.size;
}

/** How many creature types a list stands for (rule 205.3m): a changeling's
 * marker is every one of them (702.73a). Notorious Sliver War's sticker's
 * "creatures with two or more creature types" (the `creatureTypeCount`
 * filter clause). */
export function creatureTypeCount(subtypes: readonly string[]): number {
  if (subtypes.includes(EVERY_CREATURE_TYPE)) return CREATURE_TYPES.length;
  return new Set(subtypes.filter(isCreatureType)).size;
}

/** `subtypes` without the markers — the subtypes a type line prints. */
export function withoutTypeMarkers(subtypes: readonly string[]): readonly string[] {
  return subtypes.some(isTypeMarker) ? subtypes.filter((s) => !isTypeMarker(s)) : subtypes;
}

/** The artifact types (rule 205.3g). */
const ARTIFACT_TYPE_SET: ReadonlySet<string> = new Set([
  "Attraction",
  "Blood",
  "Bobblehead",
  "Book",
  "Clue",
  // Newer than the 2026-09-25 rules' list: "Artifact — Communicator
  // Equipment" (Combadge, Starfleet Communicator).
  "Communicator",
  "Contraption",
  "Equipment",
  "Food",
  "Fortification",
  "Gold",
  "Heartwood",
  "Incubator",
  "Infinity",
  "Junk",
  "Lander",
  "Map",
  "Mutagen",
  "Powerstone",
  // A playtest card's: Grachtengordel's Rondvaartboot Vehicle.
  "Rondvaartboot",
  "Spacecraft",
  "Stone",
  "Treasure",
  "Vehicle",
  "Vibranium",
]);

/** The enchantment types (rule 205.3h). */
const ENCHANTMENT_TYPE_SET: ReadonlySet<string> = new Set([
  "Aura",
  "Background",
  "Cartouche",
  "Case",
  "Class",
  "Curse",
  "Plan",
  "Role",
  "Room",
  "Rune",
  "Saga",
  "Shard",
  "Shrine",
]);

/** The spell types, an instant's or a sorcery's (rule 205.3k). */
const SPELL_TYPE_SET: ReadonlySet<string> = new Set(["Adventure", "Arcane", "Chorus", "Lesson", "Omen", "Trap"]);

/** The battle types (rule 205.3q). */
const BATTLE_TYPE_SET: ReadonlySet<string> = new Set(["Siege"]);

/** Which kind of subtype `subtype` is (rule 205.3): the card type it goes
 * with. Anything on none of the lists is a planeswalker type (rule 205.3j). */
export function subtypeKind(
  subtype: string,
): "creature" | "land" | "artifact" | "enchantment" | "spell" | "battle" | "planeswalker" {
  if (subtype === EVERY_CREATURE_TYPE || CREATURE_TYPE_SET.has(subtype)) return "creature";
  if (subtype === EVERY_LAND_TYPE || LAND_TYPE_SET.has(subtype)) return "land";
  if (ARTIFACT_TYPE_SET.has(subtype)) return "artifact";
  if (ENCHANTMENT_TYPE_SET.has(subtype)) return "enchantment";
  if (SPELL_TYPE_SET.has(subtype)) return "spell";
  if (BATTLE_TYPE_SET.has(subtype)) return "battle";
  return "planeswalker";
}

/**
 * Whether `subtype` still belongs on an object whose card types are now
 * `types` (rule 205.1a): a subtype stays only while the object has a card
 * type it's correlated with — creature types with creature, land types with
 * land, artifact, enchantment and battle types with theirs, spell types with
 * instant or sorcery. Anything else is a planeswalker type (rule 205.3j).
 * Myrkul, Lord of Bones's enchantment copy of a creature card is no Bear.
 */
export function subtypeFitsTypes(subtype: string, types: readonly CardType[]): boolean {
  // Creatures and kindreds share the creature types (rule 205.3m).
  if (subtype === EVERY_CREATURE_TYPE || CREATURE_TYPE_SET.has(subtype)) {
    return types.includes("creature") || types.includes("kindred");
  }
  if (subtype === EVERY_LAND_TYPE || LAND_TYPE_SET.has(subtype)) return types.includes("land");
  if (ARTIFACT_TYPE_SET.has(subtype)) return types.includes("artifact");
  if (ENCHANTMENT_TYPE_SET.has(subtype)) return types.includes("enchantment");
  if (SPELL_TYPE_SET.has(subtype)) return types.includes("instant") || types.includes("sorcery");
  if (BATTLE_TYPE_SET.has(subtype)) return types.includes("battle");
  return types.includes("planeswalker");
}
