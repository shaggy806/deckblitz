# client: refactors worth doing

Ten findings, best first. Eight are marked `POSSIBLE BUG`. Everything here comes from reading the code and the
engine's side of each call. Nothing was run, so each bug case still needs one click-through. Line numbers are HEAD's
(dea78bb3f). `App.tsx` is `client/src/App.tsx` throughout.

## 3. Every frame measures the whole table again

`docs/client-gaps.md:174-182` leaves this open: 250-400 ms frames on the slow laptop, 190-260 ms of it forced style and
layout, "see which layout effect forces the layout". `Table` remounts per frame (`App.tsx:2246`), and four things start
from nothing each time:

- **The hand's text** (`client/src/ui/CardTile.tsx:249`, `:297`, `:312`): each hand card shrinks its rules text, type
  line and name 5% at a time and reads the layout after every step, then again for its hover size. By my count a wordy
  card is 10-20 forced layouts, for text and a size that haven't changed since the last frame.
- **A hit test per tile** (`client/src/ui/useHoverPopover.ts:98-110`, `hoverCarry.ts:60`): each tile calls
  `document.elementFromPoint` as it mounts, and `MiniTile.tsx:200-206` writes a style straight after, so the next tile's
  call forces a fresh layout. One hit test per mount would answer for all of them.
- **The hand's spacing** (`App.tsx:2497`, `:5654-5683`): it starts at 8px each time. With seven or more cards the
  measured spacing differs, so the whole table renders twice.
- **`computeBoardEntries`** per seat in `usePlayback.ts:303`, `App.tsx:3059` and every render (`:5361`), each turning
  every land and token into JSON (`game/board.ts:78`).

**Gain and risk:** remember the last answer outside `Table`, as `boardFitWidths` (`App.tsx:246`) and `textWidth.ts`
already do. A remembered fit goes stale on a resize or a late font, so key it by the box's size and `useFontEpoch`.
Specs: `hover-carry`, `hand-fan-width`, `hand-motion`, `tile-shift`, `library-top-hover`.

**Size** M, as four separate S steps. **Sure** of the repeated work; the gain is unmeasured, so take a throttled trace
before and after.

## 9. An open History draws every line again on each update

**Where:** `App.tsx:2307-2320` (a new `nameAt` and new handlers each render, and `abilitySourcesOf` over the whole log),
`ui/EventLog.tsx:273` (every line), `:63` `LogCardName` (a full hover-popover hook per card name).

**What:** no component in the client is wrapped in `memo`, so each render of `GameScreen` re-renders the whole log:
several times a frame, whenever the hand tray rises or drops, and on each payment preview's answer. The panel is meant to
stay open beside the game, and the list only grows. Late in a four-player game I'd expect a few thousand lines (my
estimate, not counted).

**Gain and risk:** work out each line's marked sentence in the parent and memoise the row on that string, with stable
click handlers. A past line's text can change (a card becomes known), which keying on the string handles. Spec:
`event-log`.

**Size** S to M. **Sure** of the repeated work, not of how much it costs.

---

**Read closely:** all of `App.tsx`; `ui/` MiniTile, CardTile, CardFlags, Stack, ZoneViewer, PileViewer, ArrowLayer,
EventLog, highlight, AbilityMenu, useHoverPopover, hoverCarry, tileShift, zoneFold; `game/` board, usePlayback,
attackGroups, blockGroups, stackMembers, abilityMenu; `decks.ts`, `importDeck.ts`, `localStart.ts`; and the engine code
behind findings 1, 2, 4 and 7. **Skimmed or read in part:** AnimationLayer, animationSchedule, `format.ts`,
useNetworkGame, localSocket, PlayerPanel, DeckEditor, LibraryPage, SeatBoard. **Not read:** the CSS beyond a few rules,
`builder/`, most of `tutorial/`, `replay/`, sound and music, the room worker. Touch and desktop share their rules; I
found no drifted copy between them.
