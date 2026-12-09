import { describe, expect, it } from 'vitest'
import { REPORT_NOTE_MAX, reportBody } from './problemReport.ts'

const extra = { tag: '0123456789', build: 'ff05a2a4f', width: 1366, height: 767.6 }

describe('reportBody', () => {
  it('names the game, the turn and the screen beside the note', () => {
    expect(reportBody('  Wrong card exiled \n', { roomId: 'LOC12', gameNumber: 2, turn: 7, touch: false }, extra)).toEqual({
      note: 'Wrong card exiled',
      roomId: 'LOC12',
      gameNumber: 2,
      turn: 7,
      build: 'ff05a2a4f',
      tag: '0123456789',
      screen: { width: 1366, height: 768, touch: false },
    })
  })

  it('names no game before the first frame, and leaves out what it lacks', () => {
    expect(reportBody('x', { roomId: 'LOC12', gameNumber: 0, turn: null, touch: true }, { ...extra, tag: null, build: null })).toEqual({
      note: 'x',
      screen: { width: 1366, height: 768, touch: true },
    })
  })

  it('cuts a note to what the server takes', () => {
    const body = reportBody('x'.repeat(REPORT_NOTE_MAX + 50), { roomId: null, gameNumber: 1, turn: null, touch: false }, extra)
    expect((body.note as string).length).toBe(REPORT_NOTE_MAX)
  })
})
