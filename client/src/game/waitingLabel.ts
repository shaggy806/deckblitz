import type { PlayerId, PlayerView } from 'engine/client'

/** A `choose-creature-type` decision that isn't naming a creature type: the
 * same decision asks any short list of words (a colour, a Tribute, whether to
 * skip a turn), which only the player asked is shown. */
export function isWordChoice(awaiting: NonNullable<PlayerView['awaiting']>): boolean {
  return awaiting.kind === 'choose-creature-type' && !awaiting.catalog
}

/** What a seat is doing while the game waits on its decision, as the line on
 * its panel says it ("scrying…"). Every decision kind has one. */
const DOING: Record<NonNullable<PlayerView['awaiting']>['kind'], string> = {
  attackers: 'declaring attackers',
  blockers: 'declaring blockers',
  discard: 'discarding',
  'choose-from-zone': 'looking at cards',
  mulligan: 'deciding on a mulligan',
  'commander-replacement': 'moving their commander',
  'pay-life-for-untapped': 'deciding on a shock land',
  'miracle-reveal': 'deciding on a miracle',
  'reveal-for-untapped': 'deciding on a reveal land',
  'choose-copy': 'choosing what to copy',
  'choose-enchant': 'choosing what to enchant',
  'choose-permanent-or-player': 'choosing a permanent or player',
  'legend-rule': 'choosing a legend to keep',
  'order-triggers': 'ordering triggers',
  'choose-creature-type': 'naming a creature type',
  'choose-card-name': 'naming a card',
  'separate-piles': 'separating piles',
  'choose-pile': 'choosing a pile',
  'choose-number': 'choosing a number',
  'answer-shortcut': 'answering a loop shortcut',
  'replacement-order': 'choosing which effect applies first',
  'put-name-sticker': 'putting a name sticker',
  'choose-modes': 'choosing a mode',
  'choose-targets': 'targeting',
  'cast-now': 'deciding whether to cast',
  'assign-combat-damage': 'assigning combat damage',
  sacrifice: 'choosing a sacrifice',
  proliferate: 'proliferating',
  'split-mana': 'choosing their mana',
  'time-travel': 'time traveling',
  'remove-counters': 'removing counters',
  'choose-permanents': 'choosing permanents',
  'enter-attacking': 'choosing what to attack',
  scry: 'scrying',
  // A room at a fork, or which dungeon to enter (rule 701.49).
  venture: 'venturing into the dungeon',
}

/**
 * The line on `player`'s panel while the game waits on them (never your own
 * seat: your own turn to act is the decision banner's). A pending decision
 * says what it is; holding priority over someone else's spell or ability is
 * "responding"; anything else is a bot "thinking" or a player "deciding".
 */
export function waitingLabel(view: PlayerView, player: PlayerId, bot: boolean): string {
  const awaiting = view.awaiting
  if (awaiting !== null && awaiting.player === player) {
    return isWordChoice(awaiting) ? 'making a choice' : DOING[awaiting.kind]
  }
  const top = view.zones.stack.at(-1)
  if (top !== undefined && view.objects[top]?.controller !== player) return 'responding'
  return bot ? 'thinking' : 'deciding'
}
