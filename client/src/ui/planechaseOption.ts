const STORAGE_KEY = 'mtg.planechase'

/**
 * Whether this page offers Planechase in a waiting room's house rules: a dev
 * build always, the site only once its address has said `?planechase` in this
 * tab (kept for the tab, since making a room changes the address). It is
 * played and tested, but the user hasn't seen how it looks on the board yet
 * (2026-12-21); a room that has it on shows so to everyone either way.
 */
export function offersPlanechase(): boolean {
  if (import.meta.env.DEV) return true
  try {
    if (new URLSearchParams(window.location.search).has('planechase')) window.sessionStorage.setItem(STORAGE_KEY, 'on')
    return window.sessionStorage.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}
