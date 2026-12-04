import { tourAnchor } from '../anchors.ts'
import type { Step } from '../types.ts'

/** The site tour's stops on the front page: the ways into a game, the two
 * pages a Moxfield and Scryfall user needs no tour of (but for this site's
 * stand-ins), and the corner's buttons. The board comes after, as a lesson. */
export const LANDING_STEPS: readonly Step[] = [
  {
    id: 'welcome',
    page: 'landing',
    title: 'Welcome to Deck Blitz!',
    body:
      "A quick look around, then a practice table. " +
      'Esc leaves the tour.',
    advance: 'next',
  },
  {
    id: 'landing-blitz',
    page: 'landing',
    anchor: tourAnchor('landing-blitz'),
    title: 'Blitz a deck',
    body:
      "Copy a decklist, pick the bots' bracket, and you're in a game against three of them. " +
      "If the clipboard can't be read, a paste box opens.",
    placement: 'top',
    advance: 'next',
  },
  {
    id: 'landing-create',
    page: 'landing',
    anchor: tourAnchor('landing-create'),
    title: 'Play with friends',
    body:
      'Create a game opens a room for friends, bots or both; share its code or link. ' +
      "Have a code? Enter it to join.",
    advance: 'next',
  },
  {
    id: 'landing-deck-builder',
    page: 'landing',
    anchor: tourAnchor('landing-deck-builder'),
    title: 'Decks and cards',
    body:
      "A card the site can't play yet gets a close stand-in; on import you choose each one.",
    advance: 'next',
  },
  {
    id: 'corner-settings',
    page: 'landing',
    anchor: tourAnchor('corner-settings'),
    title: 'Settings',
    body:
      'Stops and auto-passing, bot and animation speed, sound. ' +
      "Saved on this device, and in every game's top bar.",
    placement: 'top',
    advance: 'next',
  },
  {
    id: 'corner-help',
    page: 'landing',
    anchor: tourAnchor('corner-help'),
    title: 'Help, any time',
    body: 'Every tour and tutorial is here.',
    placement: 'top',
    advance: 'next',
  },
]
