/**
 * How far a card's text was shrunk to fit it, remembered between boards.
 *
 * `CardTile` fits a hand card's rules text, type line and name by shrinking
 * each a step at a time and reading the layout after every step. `Table`
 * remounts with every frame shown, so the same cards at the same size were
 * fitted again each time: five to ten forced layouts for a wordy card, of the
 * whole new board, for an answer that hadn't changed. Here the answer is kept
 * by what the card says (`recallFit`), the next mount draws at it from the
 * start, and one read of its box (`Fit.box`) says whether it still stands.
 */
export interface Fit {
  /** The rules text's scale (`--fit-scale`). */
  readonly text: number
  /** The scale it's read at when hovered (`--read-scale`), and how much
   * taller the card grows for it (`--read-extra`, px); null when it needs
   * neither. */
  readonly read: { readonly scale: number; readonly extra: number } | null
  /** The type line's (`--type-scale`) and the name's (`--name-scale`). */
  readonly type: number
  readonly name: number
  /** The text's box and size as the fit left them (`CardTile`'s `boxOf`):
   * read again and the same, the fit is the one a search would find. */
  readonly box: string
}

const fits = new Map<string, Fit>()

/** More than a long game's hands hold; past it the memory starts over. */
const FITS_KEPT = 400

export function recallFit(key: string): Fit | null {
  return fits.get(key) ?? null
}

export function rememberFit(key: string, fit: Fit): void {
  if (fits.size >= FITS_KEPT && !fits.has(key)) fits.clear()
  fits.set(key, fit)
}

/** The largest scale, 1 or a 0.05 step under it, at which nothing overflows;
 * `floor` at the least. `set` draws at a scale, `overflows` measures it. */
export function shrinkToFit(floor: number, overflows: () => boolean, set: (scale: number) => void): number {
  let scale = 1
  while (overflows() && scale > floor) {
    scale = Math.round((scale - 0.05) * 100) / 100
    set(scale)
  }
  return scale
}

/** Writes a custom property (null takes it off) only when that changes it:
 * a write has the browser style and lay out again at the next read. */
export function putVar(el: HTMLElement, name: string, value: string | null): void {
  if (el.style.getPropertyValue(name) === (value ?? '')) return
  if (value === null) el.style.removeProperty(name)
  else el.style.setProperty(name, value)
}
