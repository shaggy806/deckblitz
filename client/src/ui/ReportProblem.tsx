import { useState } from 'react'
import { REPORT_NOTE_MAX, sendProblemReport } from '../problemReport.ts'
import type { ReportAbout } from '../problemReport.ts'

/** What's been written and not sent, by game: kept while the Game menu is
 * closed (a click on the board to check something closes it), dropped once
 * it's sent. */
const drafts = new Map<string, string>()

/**
 * The Game menu's "Report a problem…" (`SeatMenu.tsx`): a button that opens a
 * box for the player's words under it, sent with which game it is
 * (`problemReport.ts`). Says whether it went; a failure keeps the words.
 */
export function ReportProblem({ about }: { readonly about: ReportAbout }) {
  const key = `${about.roomId ?? ''}#${about.gameNumber}`
  const [open, setOpen] = useState(false)
  const [note, setNoteState] = useState(() => drafts.get(key) ?? '')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const setNote = (text: string) => {
    drafts.set(key, text)
    setNoteState(text)
  }

  if (state === 'sent') {
    return (
      <p className="report-problem-sent" role="status">
        Thanks: your report was sent with this game, so it can be played again to find the problem.
      </p>
    )
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}>
        Report a problem…
      </button>
    )
  }
  const send = () => {
    if (note.trim() === '' || state === 'sending') return
    setState('sending')
    void sendProblemReport(note, about).then((kept) => {
      if (kept) drafts.delete(key)
      setState(kept ? 'sent' : 'failed')
    })
  }
  return (
    <div className="report-problem">
      <label>
        <span>What went wrong? A card, a rule, a bot&apos;s play, something on screen.</span>
        <textarea
          rows={4}
          maxLength={REPORT_NOTE_MAX}
          value={note}
          autoFocus
          placeholder="e.g. Swords to Plowshares exiled my creature but I gained no life."
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            // The menu closes on Escape; Ctrl/Cmd+Enter sends.
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send()
          }}
        />
      </label>
      <p className="report-problem-note">
        This game&apos;s plays are sent with it. Nothing says who you are; add a way to reach you if you&apos;d like
        an answer.
      </p>
      {state === 'failed' ? (
        <p className="report-problem-failed" role="alert">
          It didn&apos;t go through. Try again in a moment.
        </p>
      ) : null}
      <div className="report-problem-actions">
        <button type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="button" disabled={note.trim() === '' || state === 'sending'} onClick={send}>
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
      </div>
    </div>
  )
}
