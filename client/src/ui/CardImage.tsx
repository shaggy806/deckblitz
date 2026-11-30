import type { CardDefinition } from 'engine/client'
import { isTokenCard } from 'engine/client'
import { Symbols } from './Symbols.tsx'
import type { ArtVersion } from './art.ts'
import { useCardArt } from './useCardArt.ts'
import './card-image.css'

/**
 * A card's *whole printed face* as a single image — the thing a Scryfall
 * search result is, and what the card library's grid is built from.
 *
 * Distinct from `CardTile`, which reassembles a card out of DOM (a title bar,
 * an art crop, a text box) because it has to overlay live game state on it —
 * taps, counters, damage, targeting highlights. Nothing here is a game
 * object, so the real card face is both prettier and cheaper.
 *
 * Art resolution is the same batched path `CardTile` uses (`queueArtLookup`
 * during render, hold the `<img>` back while the batch is in flight), so a
 * gallery of 380 cards costs a handful of `/cards/collection` POSTs rather
 * than one by-name request with a 302 per card. When there's no image to be
 * had — a token, which has no real printing to look up, or a lookup that ran
 * out of retries — it falls back to a card-shaped panel carrying the same
 * information the face would have, rather than a blank rectangle.
 */
export function CardImage({
  def,
  version = 'normal',
  backFace = false,
}: {
  readonly def: CardDefinition
  readonly version?: ArtVersion
  /** Show the back of the printing `def.art` names (the library's printings
   * panel, on a flipped double-faced card). */
  readonly backFace?: boolean
}) {
  // A token's name ("Soldier Token") isn't a name Scryfall knows — real token
  // printings are named for the creature alone, and only some of ours pin a
  // printing with `art`. Looking the rest up anyway cost a not-found batch
  // round plus four backed-off `<img>` retries each, all of which could only
  // ever end at the same fallback, so go there directly.
  const unlookupable = !def.art && isTokenCard(def)
  const { src, pending, failed, onError } = useCardArt(def.art, def.name, { version, backFace, skip: unlookupable })

  const classes = pending || failed ? 'card-image placeholder' : 'card-image'

  return (
    <span className={classes}>
      {/* The name, under the face until it has loaded: a grid of shimmering
          or still-loading cards was a grid of nameless boxes on a slow
          connection. The image covers it once it's in. */}
      {failed ? null : (
        <span className="card-image-name" aria-hidden="true">
          {def.name}
        </span>
      )}
      {pending || failed ? (
        <CardImageFallback def={def} showDetail={failed} />
      ) : (
        <img
          src={src}
          alt={def.name}
          loading="lazy"
          decoding="async"
          onError={onError}
        />
      )}
    </span>
  )
}

/** The card-shaped stand-in. While a lookup is still in flight it's a bare
 * shimmer (the real face is about to land and swapping text for an image
 * would flash); once the lookup has actually failed it fills in with the
 * card's own printed characteristics, which is all a token ever gets. */
function CardImageFallback({
  def,
  showDetail,
}: {
  readonly def: CardDefinition
  readonly showDetail: boolean
}) {
  if (!showDetail) return <span className="card-image-shimmer" aria-hidden="true" />
  // Supertypes first, as the library and the board tiles write it (rule 205.4).
  const leftTypes = [...def.supertypes, ...def.types].join(' ')
  const typeLine = def.subtypes.length > 0 ? `${leftTypes} — ${def.subtypes.join(' ')}` : leftTypes
  return (
    <span className="card-image-fallback">
      <span className="cif-title">
        <span className="cif-name">{def.name}</span>
        {def.manaCost ? <Symbols text={def.manaCost} /> : null}
      </span>
      <span className="cif-type">{typeLine}</span>
      {/* Rendered even when empty: it's the flexible row, so without it a
          vanilla token's P/T rode up under the type line instead of sitting
          in the bottom-right corner a real card puts it in. */}
      <span className="cif-text">
        <Symbols text={def.text} />
      </span>
      {def.power !== null && def.toughness !== null ? (
        <span className="cif-pt mono">
          {def.power}/{def.toughness}
        </span>
      ) : null}
      {def.loyalty !== null ? <span className="cif-pt mono">{def.loyalty}</span> : null}
    </span>
  )
}
