import type { LegalAction, PaymentPreview } from 'engine/client'

/**
 * The page's payment previews (`pay-preview`; the engine's `paymentPreview`):
 * what the room has said paying for each offer would use, kept until the game
 * changes, and the offers asked for and not yet answered. So a card hovered
 * again shows its preview at once, and a hand swept from end to end asks the
 * room once a frame rather than once a card (`useNetworkGame`'s
 * `askPayPreviews`, App.tsx's `hoverPay`).
 *
 * Offers are keyed by their JSON, which is what the room checks them against.
 */
export class PayPreviewCache {
  private answers = new Map<string, PaymentPreview | null>()
  private asked = new Map<string, readonly string[]>()
  private frame = 0
  private requests = 0

  /** A new game state: every answer and every question is about a game
   * that's gone. */
  newFrame(): void {
    this.frame += 1
    this.answers = new Map()
    this.asked = new Map()
  }

  /** The request to send for `actions`: those neither answered nor asked
   * for since the game last changed, under a key of its own; `null` where
   * there are none. */
  request(actions: readonly LegalAction[]): { readonly key: string; readonly actions: LegalAction[] } | null {
    const pending = new Set([...this.asked.values()].flat())
    const wanted: LegalAction[] = []
    const texts: string[] = []
    for (const action of actions) {
      const text = JSON.stringify(action)
      if (this.answers.has(text) || pending.has(text) || texts.includes(text)) continue
      wanted.push(action)
      texts.push(text)
    }
    if (wanted.length === 0) return null
    this.requests += 1
    const key = `${this.frame}:${this.requests}`
    this.asked.set(key, texts)
    return { key, actions: wanted }
  }

  /** The room's answer to request `key`; `false` where it's to one made
   * before the game last changed, and nothing is kept. */
  answer(key: string, previews: readonly (PaymentPreview | null)[]): boolean {
    const texts = this.asked.get(key)
    if (texts === undefined) return false
    this.asked.delete(key)
    texts.forEach((text, i) => this.answers.set(text, previews[i] ?? null))
    return true
  }

  /** What paying for `action` would use: `undefined` where the room hasn't
   * said since the game last changed, `null` where there's nothing to show. */
  get(action: LegalAction): PaymentPreview | null | undefined {
    return this.answers.get(JSON.stringify(action))
  }
}
