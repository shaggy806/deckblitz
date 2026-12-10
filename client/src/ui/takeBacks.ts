const STORAGE_KEY = 'mtg.takeBacks'

/**
 * Whether take-backs (the house rule, `RoomSettings.takeBacks`) are on for the
 * waiting rooms this device makes: on or off, with no limit when on, and kept
 * from game to game until the host changes them in a waiting room's house
 * rules (the user, 2026-12-10). On unless turned off. A blitz takes no notice:
 * it always has them on, without limit.
 */
export function rememberedTakeBacks(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

/** Notes the choice for the rooms this device makes later. */
export function rememberTakeBacks(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    // Not remembered: the next room has them on.
  }
}
