/**
 * Planechase's cards (rules 311, 312, 901 — `docs/plans/planechase.md`):
 * the planes and phenomena a Planechase game's communal planar deck is made
 * of, and the object the planar die's inherent ability rides on.
 *
 * No deck holds one, and none is ever on the battlefield: a plane or
 * phenomenon is in the planar deck, or face up in the command zone, where
 * its abilities work (901.7). The Oracle snapshot leaves them out, so each
 * `text` is copied from `data/oracle/planes.json` (Scryfall's Oracle text)
 * and `test/planes.test.ts` pins it there. Registered beside the pool, as the
 * dungeons are (`registry-from.ts`).
 *
 * A plane's chaos ability ("Whenever chaos ensues", 311.7) is the
 * `chaos-ensues` trigger event; "when you planeswalk to / away from this" and
 * a phenomenon's "when you encounter this" (312.5 — moving it off the planar
 * deck and turning it face up, which is planeswalking to it, 701.31d) are
 * `planeswalks-to` and `planeswalks-away-from` of `who: "self"`. A
 * phenomenon's "(Then planeswalk away from this phenomenon.)" is reminder
 * text for rule 312.7, a state-based action, and nothing a definition says.
 */
import { defineCard } from "./define.js";
import type { CardDefinition } from "./define.js";

/** The registry name of the object the inherent "planeswalking ability"
 * rides on (rule 901.8): "Whenever you roll the Planeswalker symbol on the
 * planar die, planeswalk." It has no source, and is controlled by the player
 * whose roll made it trigger (an exception to rule 113.8): `Game` keeps its
 * object's controller the roller's as each roll is made. */
export const PLANAR_DIE_CARD = "Planar Die";

const PLANESWALKING_TEXT = "Whenever you roll the Planeswalker symbol on the planar die, planeswalk.";

const PLANAR_DIE_DEFINITION = defineCard({
  name: PLANAR_DIE_CARD,
  colors: [],
  types: [],
  text: PLANESWALKING_TEXT,
  triggered: [
    {
      trigger: { on: "event", event: "rolls-planeswalker", who: "you" },
      targets: [],
      effect: { kind: "planeswalk" },
      resolve: null,
      text: PLANESWALKING_TEXT,
    },
  ],
});

const CHAOS = { on: "event", event: "chaos-ensues", who: "any" } as const;

/** The planes and phenomena the engine plays, by name. */
export const PLANE_DEFINITIONS: readonly CardDefinition[] = [
  defineCard({
    name: "Krosa",
    colors: [],
    types: ["plane"],
    subtypes: ["Dominaria"],
    text: "All creatures get +2/+2.\nWhenever chaos ensues, you may add {W}{U}{B}{R}{G}.",
    static: [{ affects: { scope: "filter", filter: { type: "creature" } }, grantPt: [2, 2], text: "All creatures get +2/+2." }],
    triggered: [
      {
        trigger: CHAOS,
        targets: [],
        effect: {
          kind: "may",
          prompt: "Add {W}{U}{B}{R}{G}?",
          effect: { kind: "add-mana", mana: { all: ["W", "U", "B", "R", "G"] }, amount: 1 },
        },
        resolve: null,
        text: "Whenever chaos ensues, you may add {W}{U}{B}{R}{G}.",
      },
    ],
  }),
  defineCard({
    name: "Tazeem",
    colors: [],
    types: ["plane"],
    subtypes: ["Zendikar"],
    text: "Creatures can't block.\nWhenever chaos ensues, draw a card for each land you control.",
    static: [{ affects: { scope: "filter", filter: { type: "creature" } }, restrictions: ["cant-block"], text: "Creatures can't block." }],
    triggered: [
      {
        trigger: CHAOS,
        targets: [],
        effect: { kind: "draw", amount: { countOf: { type: "land", controlledBy: "you" } } },
        resolve: null,
        text: "Whenever chaos ensues, draw a card for each land you control.",
      },
    ],
  }),
  defineCard({
    name: "Gavony",
    colors: [],
    types: ["plane"],
    subtypes: ["Innistrad"],
    text: "All creatures have vigilance.\nWhenever chaos ensues, creatures you control gain indestructible until end of turn.",
    static: [{ affects: { scope: "filter", filter: { type: "creature" } }, grantKeywords: ["vigilance"], text: "All creatures have vigilance." }],
    triggered: [
      {
        trigger: CHAOS,
        targets: [],
        effect: {
          kind: "grant-keyword-all",
          filter: { type: "creature", controlledBy: "you" },
          keyword: "indestructible",
          duration: "end-of-turn",
        },
        resolve: null,
        text: "Whenever chaos ensues, creatures you control gain indestructible until end of turn.",
      },
    ],
  }),
  defineCard({
    name: "The Fourth Sphere",
    colors: [],
    types: ["plane"],
    subtypes: ["Phyrexia"],
    text: "At the beginning of your upkeep, sacrifice a nonblack creature.\nWhenever chaos ensues, create a 2/2 black Zombie creature token.",
    triggered: [
      {
        trigger: { on: "step-begins", step: "upkeep", who: "you" },
        targets: [],
        effect: { kind: "sacrifice", who: "you", filter: { type: "creature", notColors: ["B"] }, count: 1 },
        resolve: null,
        text: "At the beginning of your upkeep, sacrifice a nonblack creature.",
      },
      {
        trigger: CHAOS,
        targets: [],
        effect: { kind: "create-token", token: "Zombie Token", count: 1 },
        resolve: null,
        text: "Whenever chaos ensues, create a 2/2 black Zombie creature token.",
      },
    ],
  }),
  defineCard({
    name: "Lethe Lake",
    colors: [],
    types: ["plane"],
    subtypes: ["Arkhos"],
    text: "At the beginning of your upkeep, mill ten cards.\nWhenever chaos ensues, target player mills ten cards.",
    triggered: [
      {
        trigger: { on: "step-begins", step: "upkeep", who: "you" },
        targets: [],
        effect: { kind: "mill", target: "you", amount: 10 },
        resolve: null,
        text: "At the beginning of your upkeep, mill ten cards.",
      },
      {
        trigger: CHAOS,
        targets: ["player"],
        effect: { kind: "mill", target: 0, amount: 10 },
        resolve: null,
        text: "Whenever chaos ensues, target player mills ten cards.",
      },
    ],
  }),
  defineCard({
    name: "Panopticon",
    colors: [],
    types: ["plane"],
    subtypes: ["Mirrodin"],
    text: "When you planeswalk to Panopticon, draw a card.\nAt the beginning of your draw step, draw an additional card.\nWhenever chaos ensues, draw a card.",
    triggered: [
      {
        trigger: { on: "event", event: "planeswalks-to", who: "self" },
        targets: [],
        effect: { kind: "draw", amount: 1 },
        resolve: null,
        text: "When you planeswalk to Panopticon, draw a card.",
      },
      {
        trigger: { on: "step-begins", step: "draw", who: "you" },
        targets: [],
        effect: { kind: "draw", amount: 1 },
        resolve: null,
        text: "At the beginning of your draw step, draw an additional card.",
      },
      {
        trigger: CHAOS,
        targets: [],
        effect: { kind: "draw", amount: 1 },
        resolve: null,
        text: "Whenever chaos ensues, draw a card.",
      },
    ],
  }),
  defineCard({
    name: "Sanctum of Serra",
    colors: [],
    types: ["plane"],
    subtypes: ["Serra's Realm"],
    text: "When you planeswalk away from Sanctum of Serra, destroy all nonland permanents.\nWhenever chaos ensues, you may have your life total become 20.",
    triggered: [
      {
        trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
        targets: [],
        effect: { kind: "destroy-all", filter: { notTypes: ["land"] } },
        resolve: null,
        text: "When you planeswalk away from Sanctum of Serra, destroy all nonland permanents.",
      },
      {
        trigger: CHAOS,
        targets: [],
        effect: {
          kind: "may",
          prompt: "Have your life total become 20?",
          effect: { kind: "set-life-total", who: "you", amount: 20 },
        },
        resolve: null,
        text: "Whenever chaos ensues, you may have your life total become 20.",
      },
    ],
  }),
  defineCard({
    name: "Ten Wizards Mountain",
    colors: [],
    types: ["plane"],
    subtypes: ["Shenmeng"],
    text: "Whenever you roll the planar die, put a +1/+1 counter on up to one target creature.\nWhenever chaos ensues, creatures you control gain flying until end of turn.",
    triggered: [
      {
        trigger: { on: "event", event: "rolls-planar-die", who: "you" },
        targets: [{ kind: "optional", of: "creature" }],
        effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 },
        resolve: null,
        text: "Whenever you roll the planar die, put a +1/+1 counter on up to one target creature.",
      },
      {
        trigger: CHAOS,
        targets: [],
        effect: {
          kind: "grant-keyword-all",
          filter: { type: "creature", controlledBy: "you" },
          keyword: "flying",
          duration: "end-of-turn",
        },
        resolve: null,
        text: "Whenever chaos ensues, creatures you control gain flying until end of turn.",
      },
    ],
  }),
  defineCard({
    name: "Planewide Disaster",
    colors: [],
    types: ["phenomenon"],
    text: "When you encounter Planewide Disaster, destroy all creatures. (Then planeswalk away from this phenomenon.)",
    triggered: [
      {
        trigger: { on: "event", event: "planeswalks-to", who: "self" },
        targets: [],
        effect: { kind: "destroy-all", filter: { type: "creature" } },
        resolve: null,
        text: "When you encounter Planewide Disaster, destroy all creatures.",
      },
    ],
  }),
  defineCard({
    name: "Mutual Epiphany",
    colors: [],
    types: ["phenomenon"],
    text: "When you encounter Mutual Epiphany, each player draws four cards. (Then planeswalk away from this phenomenon.)",
    triggered: [
      {
        trigger: { on: "event", event: "planeswalks-to", who: "self" },
        targets: [],
        effect: { kind: "draw", amount: 4, who: "each-player" },
        resolve: null,
        text: "When you encounter Mutual Epiphany, each player draws four cards.",
      },
    ],
  }),
];

/** Every plane and phenomenon the engine plays, by name, in the order
 * above: what a Planechase game's planar deck is made of when its host names
 * none (`GameConfig.planechase`). */
export const PLANE_NAMES: readonly string[] = PLANE_DEFINITIONS.map((d) => d.name);

/** The engine's Planechase definitions to register: the planes and
 * phenomena, and the planar die's ability object. */
export const PLANECHASE_DEFINITIONS: readonly CardDefinition[] = [...PLANE_DEFINITIONS, PLANAR_DIE_DEFINITION];

/** Whether `definition` is a phenomenon (rule 312). */
export function isPhenomenon(definition: CardDefinition): boolean {
  return definition.types.includes("phenomenon");
}

/**
 * What's wrong with `names` as a communal planar deck for `players` players
 * (rule 901.15a): at least forty cards or ten times the number of players,
 * whichever is smaller; each a different English name; no more phenomena
 * than twice the number of players; every one a plane or phenomenon the
 * engine plays. Empty when it's legal. The engine plays any deck it's given
 * that names real planes — a test board needs no forty — and a room host asks
 * this before offering a Planechase game.
 */
export function planarDeckProblems(names: readonly string[], players: number): string[] {
  const problems: string[] = [];
  const byName = new Map(PLANE_DEFINITIONS.map((d) => [d.name, d]));
  const minimum = Math.min(40, 10 * players);
  if (names.length < minimum) problems.push(`a planar deck for ${players} players needs at least ${minimum} cards, not ${names.length}`);
  if (new Set(names).size !== names.length) problems.push("each card in a planar deck must have a different name");
  const unknown = names.filter((n) => !byName.has(n));
  if (unknown.length > 0) problems.push(`not a plane or phenomenon the engine plays: ${unknown.join(", ")}`);
  const phenomena = names.filter((n) => {
    const d = byName.get(n);
    return d !== undefined && isPhenomenon(d);
  }).length;
  if (phenomena > 2 * players) problems.push(`a planar deck for ${players} players may hold at most ${2 * players} phenomena, not ${phenomena}`);
  return problems;
}
