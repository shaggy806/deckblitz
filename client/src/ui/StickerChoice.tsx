import { useState } from 'react'
import type { LegalAction } from 'engine/client'
import { MarkerIcon } from './MarkerIcon.tsx'

type Offer = Extract<LegalAction, { kind: 'put-sticker' }>
type Sticker = Offer['stickers'][number]
type Kind = Sticker['kind']
type StickerRef = { readonly sheet: string; readonly kind: Kind; readonly index: number }

/** One sticker sheet as the player's view holds it (`stickerSheetsView`):
 * every sticker on it in name, art, ability, P/T order, used or not. */
export interface SheetView {
  readonly name: string
  readonly stickers: readonly { readonly kind: Kind; readonly text: string; readonly cost: number; readonly used: boolean }[]
}

const KIND_WORDS: Record<Kind, string> = {
  name: 'name sticker',
  art: 'art sticker',
  ability: 'ability sticker',
  pt: 'power and toughness sticker',
}

const SECTION: Record<Kind, string> = {
  name: 'Name',
  art: 'Art',
  ability: 'Ability',
  pt: 'Power / toughness',
}

const KINDS: readonly Kind[] = ['name', 'art', 'ability', 'pt']

/** One sticker drawn on its sheet: what it is, and whether it can go on now. */
interface Slot {
  readonly kind: Kind
  readonly index: number
  readonly text: string
  readonly cost: number
  readonly used: boolean
  /** Its place in the offer, when it's offered. */
  readonly offered: number | null
}

/** The sheets' stickers, each matched to the offer by sheet, kind and its
 * place among that kind on the sheet — the offer's `index`. */
function slotsOf(sheet: SheetView, offer: Offer): Slot[] {
  const seen: Record<Kind, number> = { name: 0, art: 0, ability: 0, pt: 0 }
  return sheet.stickers.map((s) => {
    const index = seen[s.kind]++
    const at = offer.stickers.findIndex((o) => o.sheet === sheet.name && o.kind === s.kind && o.index === index)
    return { kind: s.kind, index, text: s.text, cost: s.cost, used: s.used, offered: at < 0 ? null : at }
  })
}

/** The ticket cost as it stands here: free under `free`, else its tickets. */
function CostTag({ offer, cost }: { readonly offer: Offer; readonly cost: number }) {
  if (cost === 0) return null
  const free = offer.free !== undefined && cost <= offer.free
  return (
    <span className={`sticker-cost${free ? ' free' : ''}`}>
      {free ? 'free · ' : ''}
      {cost} <MarkerIcon marker="ticket" label={cost === 1 ? 'ticket' : 'tickets'} />
    </span>
  )
}

/**
 * A `put-sticker` decision (rule 123.3 — "you may put a sticker on it"), in
 * a popup that draws the player's sticker sheets (123.2c) side by side: each
 * sheet's name, art, ability and power and toughness stickers, the ones that
 * can go on now lit to click, each with its ticket cost (123.3c), the rest
 * dimmed — used already, too dear, or not of the kind asked for. A sheet's
 * art stickers do nothing but be stickers (123.9), so which of them goes on
 * changes nothing: one to click, with how many are left. Then, for a name
 * sticker whose name has more than one place for its words (123.6b), the
 * names it can make. "View board" hides it to look first; the banner brings
 * it back. Holds the sticker picked until a place is, so the parent keys it
 * by the decision to start each one afresh.
 */
export function StickerChoice({
  title,
  offer,
  sheets,
  onPut,
  onCollapse,
}: {
  /** What's asking, in words: "_____ Goblin — a name sticker on it". */
  readonly title: string
  readonly offer: Offer
  /** The asking player's sheets, from their view. */
  readonly sheets: readonly SheetView[]
  readonly onPut: (sticker: StickerRef | null, position: number) => void
  readonly onCollapse: () => void
}) {
  const [picked, setPicked] = useState<number | null>(offer.stage === 'place' ? 0 : null)
  const refOf = (i: number): StickerRef => ({
    sheet: offer.stickers[i].sheet,
    kind: offer.stickers[i].kind,
    index: offer.stickers[i].index,
  })
  const choose = (i: number) => {
    const places = offer.stickers[i].kind === 'name' ? (offer.names[i]?.length ?? 1) : 1
    if (places <= 1) onPut(refOf(i), 0)
    else setPicked(i)
  }
  const offeredKinds = new Set(offer.stickers.map((s) => s.kind))
  // "Put a sticker" offers several kinds; "a name sticker" one. Every kind's
  // section shows for the first, only that kind's for the second.
  const kinds = offeredKinds.size > 1 ? KINDS : KINDS.filter((k) => offeredKinds.has(k))
  const which = offeredKinds.size === 1 ? KIND_WORDS[[...offeredKinds][0]] : 'sticker'
  const vowels = (i: number | null) => {
    if (i === null || offer.count !== 'unique-vowels') return null
    const n = offer.stickers[i].uniqueVowels
    return <span className="sticker-sub">{`${n} vowel${n === 1 ? '' : 's'}`}</span>
  }

  const body =
    picked !== null ? (
      <div className="sticker-places" data-testid="name-sticker-places">
        <p>Where does “{offer.stickers[picked].text}” go?</p>
        <div className="sticker-place-list">
          {offer.names[picked].map((name, position) => (
            <button key={position} type="button" onClick={() => onPut(refOf(picked), position)}>
              {name}
            </button>
          ))}
        </div>
      </div>
    ) : (
      <div className="sticker-sheets">
        {sheets.map((sheet) => {
          const slots = slotsOf(sheet, offer)
          return (
            <section key={sheet.name} className="sticker-sheet" aria-label={`Sticker sheet ${sheet.name}`}>
              <h3>{sheet.name}</h3>
              {kinds.map((kind) => {
                const here = slots.filter((s) => s.kind === kind)
                if (here.length === 0) return null
                let shown = here
                if (kind === 'art') {
                  const left = here.filter((s) => !s.used)
                  const first = left.find((s) => s.offered !== null) ?? left[0] ?? here[0]
                  shown = [{ ...first, text: `Art sticker · ${left.length} left` }]
                }
                return (
                  <div key={kind} className={`sticker-row sticker-row--${kind}`}>
                    <span className="sticker-row-label">{SECTION[kind]}</span>
                    <div className="sticker-row-items">
                      {shown.map((s) => (
                        <button
                          key={`${kind}|${s.index}`}
                          type="button"
                          className={`sticker sticker--${kind}${s.used ? ' used' : ''}`}
                          disabled={s.offered === null}
                          title={
                            s.used
                              ? 'Already on a permanent or card'
                              : s.offered === null
                                ? offer.tickets < s.cost
                                  ? `Costs ${s.cost} tickets; you have ${offer.tickets}`
                                  : `Not the kind of sticker asked for`
                                : `Put this ${KIND_WORDS[kind]} on`
                          }
                          onClick={() => (s.offered !== null ? choose(s.offered) : undefined)}
                        >
                          <span className="sticker-text">{s.text}</span>
                          {kind === 'name' ? vowels(s.offered) : null}
                          {s.used ? <span className="sticker-sub">on</span> : <CostTag offer={offer} cost={s.cost} />}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </section>
          )
        })}
      </div>
    )

  return (
    <div className="zone-viewer-overlay sticker-overlay">
      <div className="zone-viewer-box asking sticker-box" role="dialog" aria-label={title} data-testid="sticker-choice">
        <div className="zone-viewer-head">
          <h2>
            {title}: which {which}?
          </h2>
          <div className="zone-viewer-head-actions">
            {offer.tickets > 0 || offer.stickers.some((s) => s.cost > 0) ? (
              <span className="sticker-tickets">You have {offer.tickets} <MarkerIcon marker="ticket" label={offer.tickets === 1 ? 'ticket' : 'tickets'} /></span>
            ) : null}
            <button type="button" onClick={onCollapse}>
              View board
            </button>
          </div>
        </div>
        {body}
        <div className="sticker-foot">
          {picked !== null && offer.stage === 'choose' ? (
            <button type="button" className="muted" onClick={() => setPicked(null)}>
              Back
            </button>
          ) : null}
          {offer.optional && picked === null ? (
            <button type="button" onClick={() => onPut(null, 0)}>
              No sticker
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
