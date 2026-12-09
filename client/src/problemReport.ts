import { flushGameRecords } from './local/localSocket.ts'
import { playerTag } from './playerTag.ts'

/**
 * A player's "Report a problem…" (the Game menu, `ui/SeatMenu.tsx`), sent to
 * the room server's `POST /report` (`server/src/problem-reports.ts`): their
 * words and which game it's about. The room's code and the game's number
 * name the game's kept record, so the operator can play the game again
 * (`npm run games:pull` prints each report beside its game). The record so
 * far is sent first, so a game still being played is there too.
 *
 * Nothing names the player: the browser's tag (`playerTag.ts`) goes with it
 * as it goes with the kept games, and the About page says reports are kept.
 */

/** A note's most characters (`REPORT_NOTE_MAX` on the server). */
export const REPORT_NOTE_MAX = 4000

export interface ReportAbout {
  readonly roomId: string | null
  readonly gameNumber: number
  readonly turn: number | null
  readonly touch: boolean
}

const REPORT_URL = (): string =>
  `${((import.meta.env.VITE_SERVER_URL as string | undefined) ?? `ws://${window.location.hostname}:4000`).replace(/^ws/, 'http')}/report`

/** The body `POST /report` is sent. */
export function reportBody(
  note: string,
  about: ReportAbout,
  extra: { readonly tag: string | null; readonly build: string | null; readonly width: number; readonly height: number },
): Record<string, unknown> {
  return {
    note: note.trim().slice(0, REPORT_NOTE_MAX),
    ...(about.roomId !== null && about.gameNumber > 0 ? { roomId: about.roomId, gameNumber: about.gameNumber } : {}),
    ...(about.turn !== null ? { turn: about.turn } : {}),
    ...(extra.build !== null ? { build: extra.build } : {}),
    ...(extra.tag !== null ? { tag: extra.tag } : {}),
    screen: { width: Math.round(extra.width), height: Math.round(extra.height), touch: about.touch },
  }
}

/** Sends a report; resolves whether the server kept it. Never throws. */
export async function sendProblemReport(note: string, about: ReportAbout): Promise<boolean> {
  try {
    flushGameRecords()
    const body = reportBody(note, about, {
      tag: await playerTag(),
      build: __PAGE_COMMIT__,
      width: window.innerWidth,
      height: window.innerHeight,
    })
    // A text body, so no preflight.
    const answer = await fetch(REPORT_URL(), { method: 'POST', body: JSON.stringify(body) })
    return answer.status === 200
  } catch {
    return false
  }
}
