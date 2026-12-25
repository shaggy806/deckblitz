# client: refactors worth doing

Ten findings, best first. Eight are marked `POSSIBLE BUG`. Everything here comes from reading the code and the
engine's side of each call. Nothing was run, so each bug case still needs one click-through. Line numbers are HEAD's
(dea78bb3f). `App.tsx` is `client/src/App.tsx` throughout.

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
