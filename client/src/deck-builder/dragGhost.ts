/**
 * A card dragged from the deck builder's pool, drawn by the page instead of
 * the browser (the user, 2026-12-11). A browser draws a `setDragImage`
 * picture translucent, and no page can say otherwise, so the card read
 * dimmed under the pointer. Here the browser's picture is a blank pixel and
 * the card is an element of the page, kept under the pointer by every
 * `dragover` (which fires over any element, a drop target or not) and taken
 * away when the drag ends.
 *
 * `card` is an element to copy (the hover preview's tile); `className` the
 * class the copy is drawn with; `grabX`/`grabY` where on it the pointer holds.
 */
export function startDragGhost(
  dataTransfer: DataTransfer,
  card: HTMLElement,
  className: string,
  grabX: number,
  grabY: number,
): void {
  const box = card.getBoundingClientRect()
  const ghost = document.createElement('div')
  ghost.className = `${className} db-drag-ghost`
  ghost.setAttribute('aria-hidden', 'true')
  ghost.style.left = `${box.left}px`
  ghost.style.top = `${box.top}px`
  ghost.appendChild(card.cloneNode(true))
  document.body.appendChild(ghost)

  // The browser's own picture: one transparent pixel, which it needs to be
  // in the page when it takes it, after this handler.
  const blank = document.createElement('div')
  blank.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none'
  document.body.appendChild(blank)
  dataTransfer.setDragImage(blank, 0, 0)
  setTimeout(() => blank.remove(), 0)

  const follow = (e: DragEvent) => {
    // A dragover outside any element (and some browsers' last one) has no
    // position: keep the ghost where it was.
    if (e.clientX === 0 && e.clientY === 0) return
    ghost.style.left = `${e.clientX - grabX}px`
    ghost.style.top = `${e.clientY - grabY}px`
  }
  const end = () => {
    ghost.remove()
    document.removeEventListener('dragover', follow, true)
    document.removeEventListener('dragend', end, true)
    document.removeEventListener('drop', end, true)
    document.removeEventListener('mousemove', end, true)
  }
  document.addEventListener('dragover', follow, true)
  document.addEventListener('dragend', end, true)
  document.addEventListener('drop', end, true)
  // A drag whose source row was re-rendered away sends its dragend nowhere
  // the document hears; the first mouse move after any drag clears it.
  document.addEventListener('mousemove', end, true)
}
