/**
 * `board-tour`: the site tour's second half (`docs/plans/tutorials.md`) — the
 * game board, on a practice table, for players who already know Magic. It
 * points at what works differently here from a paper table: commander damage,
 * the command zone's tax, activated abilities, casting — and the one players
 * trip on, casting from a graveyard (flashback), through the zones' counts —
 * the phase track's stops, the priority buttons, the History, Settings and the
 * Game menu. Learn Commander teaches the game itself.
 *
 * You (alice) are on turn 5 with six lands and Mind Stone out, Grizzly Bears
 * in hand and Think Twice in the graveyard; Marwyn, the Nurturer was cast
 * once before (so carries {2} of tax). Rowan (bob) has Krenko, Mob Boss out,
 * which has already dealt you 6 commander damage. Rowan only ever passes.
 * Two cards ask for a cast (the Bears, then Think Twice's flashback); the
 * rest wait on Next.
 */

import { asPlayerId } from "engine/local";
import type { ScenarioCard } from "protocol";
import type { Lesson } from "./lesson.js";

const YOU = asPlayerId("alice");
const ROWAN = asPlayerId("bob");

const cards: ScenarioCard[] = [
  { key: "marwyn", name: "Marwyn, the Nurturer", owner: YOU, zone: "command", commander: true, casts: 1 },
  ...[1, 2, 3, 4].map((n): ScenarioCard => ({ key: `island-${n}`, name: "Island", owner: YOU, zone: "battlefield" })),
  ...[1, 2].map((n): ScenarioCard => ({ key: `forest-${n}`, name: "Forest", owner: YOU, zone: "battlefield" })),
  { key: "mind-stone", name: "Mind Stone", owner: YOU, zone: "battlefield" },
  { key: "bears", name: "Grizzly Bears", owner: YOU, zone: "hand" },
  { key: "elves", name: "Llanowar Elves", owner: YOU, zone: "hand" },
  { key: "think-twice", name: "Think Twice", owner: YOU, zone: "graveyard" },
  { key: "your-draw", name: "Island", owner: YOU, zone: "library" },
  {
    key: "krenko",
    name: "Krenko, Mob Boss",
    owner: ROWAN,
    zone: "battlefield",
    commander: true,
    commanderDamage: { [YOU]: 6 },
  },
  ...[1, 2, 3, 4, 5].map((n): ScenarioCard => ({ key: `rowan-mountain-${n}`, name: "Mountain", owner: ROWAN, zone: "battlefield" })),
];

export const BOARD_TOUR: Lesson = {
  id: "board-tour",
  title: "Tour the board",
  chapters: [
    {
      id: "board",
      title: "The board",
      board: {
        spec: {
          seats: [
            { player: YOU, life: 34, bot: false },
            { player: ROWAN, life: 40, bot: true },
          ],
          cards,
          active: YOU,
          step: "precombat-main",
          turn: 5,
          libraryFill: 20,
        },
        opponents: { bob: { name: "Rowan", script: { moves: [], otherwise: "pass" } } },
      },
      steps: [
        {
          id: "welcome",
          title: "A practice table",
          body:
            "Nothing here counts. Your corner is the one with your hand along the bottom.",
        },
        {
          id: "player-panel",
          title: "A player's corner",
          body:
            "Name and life, then hand, library, graveyard and exile counts. Hover any card to read it.",
          anchor: "player:opponent",
          placement: "bottom",
        },
        {
          id: "commander-damage",
          title: "Commander damage",
          body:
            "A chip beside the life total for each commander: here, 6 from Rowan's Krenko. Amber at 15, red at 18.",
          anchor: "tour:game-commander-damage",
        },
        {
          id: "command-zone",
          title: "Your commander",
          body:
            "Click Marwyn in the command zone to cast her. Her cost already includes the tax.",
          anchor: "card:Marwyn, the Nurturer",
          placement: "left",
        },
        {
          id: "abilities",
          title: "Abilities",
          body:
            "Click a permanent for a menu of what it can do right now, like Mind Stone.",
          anchor: "card:Mind Stone",
          placement: "right",
        },
        {
          id: "cast-from-hand",
          title: "Casting a spell",
          body:
            "Click a card in hand to cast it. Mana is paid for you; pick targets on the board. " +
            "Each alternative cost gets its own button.",
          anchor: "card:Grizzly Bears",
          placement: "top",
          goals: [{ id: "bears", label: "Cast Grizzly Bears", when: { event: "spell-cast", player: YOU, card: "Grizzly Bears" } }],
        },
        {
          id: "flashback",
          title: "Casting from the graveyard",
          body:
            "Click the graveyard count to open it (every zone's count does), then press Cast under Think Twice.",
          anchor: "zone:graveyard:me",
          goals: [{ id: "flashback", label: "Cast Think Twice from your graveyard", when: { event: "spell-cast", player: YOU, card: "Think Twice" } }],
        },
        {
          id: "phase-track",
          title: "The phase track, and stops",
          body:
            "Click a step to set a stop: the game waits for you there even with nothing to respond to, " +
            "such as an opponent's end step.",
          anchor: "tour:game-phase-track",
          placement: "bottom",
        },
        {
          id: "pass",
          title: "Pass",
          body:
            "Passes priority; so does Space. " +
            "With spells on the stack, Resolve stack passes until it's empty or something new happens.",
          anchor: "tour:game-pass",
          placement: "top",
        },
        {
          id: "pass-turn",
          title: "Pass turn",
          body: "Passes for the rest of the turn, still stopping for decisions like blocks.",
          anchor: "tour:game-pass-turn",
          placement: "top",
        },
        {
          id: "auto-pass",
          title: "Auto-pass",
          body: "Passes until your next turn or a decision. Click again to stop.",
          anchor: "tour:game-auto-pass",
          placement: "top",
        },
        {
          id: "history",
          title: "History",
          body: "The game's log. Click an entry to see what it names on the board.",
          anchor: "tour:game-history",
          placement: "bottom",
        },
        {
          id: "settings",
          title: "Settings",
          body:
            "What the game passes for you, your stops, bot and animation speed, sound.",
          anchor: "tour:game-settings",
          placement: "bottom",
        },
        {
          id: "game-menu",
          title: "The Game menu",
          body: "Let a bot take over your seat, concede, or leave for the main menu.",
          anchor: "tour:game-menu",
          placement: "bottom",
        },
        {
          id: "done",
          title: "That's the board",
          body: "You're ready. Blitz a deck, or open a table.",
        },
      ],
    },
  ],
};
