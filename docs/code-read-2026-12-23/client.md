# client: refactors worth doing

Ten findings, best first. Eight are marked `POSSIBLE BUG`. Everything here comes from reading the code and the
engine's side of each call. Nothing was run, so each bug case still needs one click-through. Line numbers are HEAD's
(dea78bb3f). `App.tsx` is `client/src/App.tsx` throughout.

---

**Read closely:** all of `App.tsx`; `ui/` MiniTile, CardTile, CardFlags, Stack, ZoneViewer, PileViewer, ArrowLayer,
EventLog, highlight, AbilityMenu, useHoverPopover, hoverCarry, tileShift, zoneFold; `game/` board, usePlayback,
attackGroups, blockGroups, stackMembers, abilityMenu; `decks.ts`, `importDeck.ts`, `localStart.ts`; and the engine code
behind findings 1, 2, 4 and 7. **Skimmed or read in part:** AnimationLayer, animationSchedule, `format.ts`,
useNetworkGame, localSocket, PlayerPanel, DeckEditor, LibraryPage, SeatBoard. **Not read:** the CSS beyond a few rules,
`builder/`, most of `tutorial/`, `replay/`, sound and music, the room worker. Touch and desktop share their rules; I
found no drifted copy between them.
