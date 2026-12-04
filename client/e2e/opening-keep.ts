import type { Page } from '@playwright/test'

/**
 * Every page keeps its opening hand, in the order the game asks: rule 103.5
 * has the starting player declare first and each other player after, so only
 * one page at a time has a Keep to press (the others show their hands with
 * whom they wait for). Which page starts is the deal's, so this presses
 * whichever is asked, until each has kept.
 */
export async function keepInTurnOrder(pages: readonly Page[], timeout = 30_000): Promise<void> {
  const left = [...pages]
  let deadline = Date.now() + timeout
  while (left.length > 0) {
    let kept = false
    for (const page of left) {
      const keep = page.getByRole('button', { name: 'Keep', exact: true })
      if ((await keep.isVisible()) && (await keep.isEnabled())) {
        await keep.click()
        left.splice(left.indexOf(page), 1)
        kept = true
        deadline = Date.now() + timeout
        break
      }
    }
    if (kept) continue
    if (Date.now() > deadline) throw new Error(`no Keep was offered on ${left.length} page(s) in ${timeout} ms`)
    await left[0].waitForTimeout(200)
  }
}
