# Shows bug fixes — design

**Date:** 2026-12-14
**Status:** approved in conversation (Plan mode)

Two independent defects reported on the Shows side of the app. Each is a real
bug in shipped behaviour, not a new feature. Kept separate from the
stop/resume feature spec because it ships first and alone.

---

## 1. Removing a show does not remove it from the Watch List

### Symptom

Movies behave correctly: adding a title puts it in the Movies watchlist, and
tapping the ✓ again removes it. Shows do not: adding a show puts it in the
Shows tab, and removing it leaves the show in place.

### Root cause

Removal writes are symmetric — both set the same flag on their join row:

- `src/lib/queries/discover.ts` → `removeShowFromLibrary`: `user_shows.update({ is_watchlist: false })`
- `src/lib/queries/discover.ts` → `removeMovieFromLibrary`: `user_movies.update({ is_watchlist: false })`

The read paths are not symmetric:

- `src/lib/queries/movies.ts` → `fetchMovies`: `.eq('user_movies.is_watchlist', true)`
- `src/lib/queries/shows.ts` → `fetchShows`: **no `is_watchlist` filter at all**, with a
  `// NO FILTER - show ALL shows in user's library` comment.

So the removed show's `user_shows` row is still returned, and the Shows tab renders
it. In list mode it is *promoted*: `deriveWatchNextEpisodes` filters with
`!isHaventWatched(show)`, and `isHaventWatched` returns `false` for
`!is_watchlist`, so a removed, never-watched show surfaces in WATCH NEXT as S01E01.

The unfiltered read was originally justified because the TV Time import did not set
the flag. That is stale: migrations `00004` and `0012` backfilled every row
(`2805 / 2805` rows `is_watchlist = true`, `0` false, `0` null). After those
migrations, `is_watchlist = false` only ever means "the user removed this".

Every other shows read already filters the flag: continue-watching
(`shows.ts`), Upcoming (`upcoming.ts`), profile watchlist (`profile.ts`), Discover
badges (`libraryStatus.ts`, `discover.ts`), onboarding. `fetchShows` is the only
holdout.

### Fix

Add `.eq('is_watchlist', true)` to `fetchShows`, matching `fetchMovies`, and replace
the stale comment with the current reason.

### Secondary leak in the same flow

`useAddToLibrary` invalidates `upcomingKeys.list(user.id)` for TV; `useRemoveFromLibrary`
does not. `fetchUpcomingEpisodes` filters `is_watchlist = true` and the query holds a
**24 hour** `staleTime`, so a removed show can linger in the Upcoming tab for a day.
Invalidate the same key on removal.

### Non-goals

- No change to what "remove" means for movies.
- No deletion of `user_shows` rows; watch history must survive removal (that is what
  makes the stop/resume feature possible later).

---

## 2. Episode detail sheet cannot scroll

### Symptom

Tapping an episode in a show's Episodes tab opens the episode sheet. The synopsis
and Friend Reactions cannot be scrolled; long episodes are cut off.

### Root cause

`EpisodeDetailModal` is the only `OverlaySheet` consumer that does not give its
`ScrollView` a definite height. Every working sheet caps it in pixels:

| Sheet | Scroll cap |
|---|---|
| `StartShowClubModal` | `maxHeight: 240` |
| `AddToSharedListModal` | `maxHeight: 280` |
| `TitleFriendsSection` | `maxHeight: 320` |
| `AttachTitleSheet` | `maxHeight: 320` |
| `StickerPickerSheet` | `maxHeight: 380` |
| `EpisodeDetailModal` | `sheetInner: maxHeight '100%'` + `flexShrink 1` |

`OverlaySheet`'s sheet container is content-sized with only `maxHeight: '85%'` — no
definite height. A percentage `maxHeight` on a child of a content-sized parent
resolves to nothing, so the `ScrollView` measures at its full content height. The
sheet then clamps to 85% and clips the overflow (`overflow: hidden`). The scroll
frame is never smaller than its content, so it cannot scroll, and the pinned
`Mark Watched` action bar is pushed into the clipped region.

### Fix

Cap the scroll region in pixels, derived from the same number passed to the sheet:

```ts
const SHEET_MAX_HEIGHT = Math.round(SCREEN_HEIGHT * 0.85)   // must match OverlaySheet maxHeight
const ACTION_BAR_HEIGHT = 92                                 // 16×2 padding + 1 border + ~52 button
const SCROLL_MAX_HEIGHT = SHEET_MAX_HEIGHT - ACTION_BAR_HEIGHT - 24  // 24 = drag indicator block
```

- `OverlaySheet maxHeight={SHEET_MAX_HEIGHT}`
- `sheetInner`: drop `maxHeight: '100%'`, keep `flexShrink: 1`
- `sheetScroll`: `maxHeight: SCROLL_MAX_HEIGHT`

Short content still yields a short sheet (maxHeight, not height). The action bar stays
visible. `FriendEpisodeNotes`' `scrollToEnd` on input focus starts working, which it
cannot today.

### Non-goals

- No swipe-down-to-dismiss. It does not exist today: `OverlaySheet` is a Portal with a
  backdrop `Pressable` and an Android back handler; there is no pan gesture anywhere in
  `src/components/ui`. Dismissal stays backdrop-tap + hardware back, unchanged.
- No change to `OverlaySheet` itself — the other five sheets are correct.

---

## Verification

No test runner is configured in this repo (see `AGENTS.md`). Verification per task is
`npm run typecheck` plus the device repro steps recorded in the plan.
