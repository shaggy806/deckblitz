/**
 * A target slot's label is written from its controller's side ("creature card
 * in your graveyard", "creature you control"). When another player chooses the
 * target (rule 603.3d with "of an opponent's choice" — Mausoleum Turnkey; a
 * spell whose targets someone else changes), "you" is the wrong player from
 * the chooser's seat, so it's retold with the controller's name.
 *
 * `label` is `describeTargetSpec`'s; `name` is how the chooser's client names
 * the controller.
 */
/**
 * A slot bound to a seat says so by counting seats ("permanent the next
 * opponent controls", "card in the opponent 2 seats on's graveyard" — the
 * engine's `seatWords`, which knows no names). The client does: each becomes
 * the player sitting there, counted along `turnOrder` from `controller` as the
 * engine's `playerAtSeat` does. A count past the table is left as it was.
 */
export function withSeatNames<P extends string>(
  label: string,
  turnOrder: readonly P[],
  controller: P,
  nameOf: (player: P) => string,
): string {
  const at = turnOrder.indexOf(controller)
  if (at < 0) return label
  const sitting = (seat: number): string | null =>
    seat > 0 && seat < turnOrder.length ? nameOf(turnOrder[(at + seat) % turnOrder.length]!) : null
  return label.replace(/\bthe (next opponent|opponent (\d+) seats on)('s)?/g, (whole, _who: string, n: string | undefined, s: string | undefined) => {
    const name = sitting(n === undefined ? 1 : Number(n))
    return name === null ? whole : `${name}${s ?? ''}`
  })
}

/**
 * A slot's label as the target it asks for, in the cards' own words: "target
 * player", "another target creature", "up to one target artifact" for an
 * optional slot (`describeTargetSpec` says "(optional)"), and as it is where it
 * already says "target" or counts ("any target", "up to 3 targets", "1 target").
 */
export function targetPhrase(label: string): string {
  const optional = label.endsWith(' (optional)')
  const words = optional ? label.slice(0, -' (optional)'.length) : label
  const phrased = /\btargets?\b/.test(words) || /^(any|up to|\d)/.test(words)
    ? words
    : words.startsWith('another ')
      ? `another target ${words.slice('another '.length)}`
      : `target ${words}`
  return optional && !/^(any|up to|\d)/.test(phrased) ? `up to one ${phrased}` : phrased
}

export function targetLabelFor(label: string, name: string): string {
  const s = `${name}'s`
  return (
    label
      .replace(/\byou don't control\b/g, `${name} doesn't control`)
      .replace(/\byou control\b/g, `${name} controls`)
      .replace(/\byou own\b/g, `${name} owns`)
      .replace(/\byour\b/g, s)
      // "Opponent" is the controller's too: the chooser may be one of them.
      .replace(/\ban opponent(?!s? of )/g, `${s} opponent`)
      .replace(/(?<!'s )\bopponent\b(?! of )/g, `opponent of ${name}`)
      .replace(/\byou\b/g, name)
  )
}
