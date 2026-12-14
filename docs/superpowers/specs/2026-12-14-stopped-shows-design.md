# Stop / Resume a show — design

**Date:** 2026-12-14
**Status:** approved in conversation

## Intent

Let someone abandon or pause a show mid-season without losing what they watched.
Stopping removes the show from the Watch List and everything that feeds off it
(Continue Watching, Upcoming, notifications). The record survives: episodes
watched, `last_watched_episode_data`, favorites, history, stats, Wrapped, taste.
Resuming puts it back exactly where it left off.

## Goals

- Stop and resume from the show page: a `⋯` button in the hero actions **and** a
  labelled row at the bottom of the Details tab.
- Long-press any poster or row as the fast shortcut (Shows grid, All Shows grid
  and list).
- Stopped shows stay visible in **All Shows**, counted under both `All` and a new
  `Stopped` chip, with a `Resume` affordance.
- Reversible: no confirmation dialog; a toast offers undo.

## Non-goals

- No third tab on the Shows screen — Watch List and Upcoming stay as they are.
- No auto-stop after inactivity, no "reason" prompt, no bulk stop.
- No changes to friends, clubs, shared lists or Wrapped.
- No deletion of `user_shows` / `user_episodes` rows.

## Data

```sql
ALTER TABLE public.user_shows ADD COLUMN IF NOT EXISTS stopped_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_user_shows_stopped
  ON public.user_shows (user_id, stopped_at DESC)
  WHERE stopped_at IS NOT NULL;
```

- **Stop:** `is_watchlist = false, stopped_at = now()`
- **Resume:** `is_watchlist = true, stopped_at = null`

`is_watchlist` stays the single gate every existing read already honours, so a
stopped show disappears from Continue Watching, Upcoming, notification scheduling,
Discover's in-library badge, profile watchlist and onboarding with **zero edits**
in those files. `stopped_at` is only what All Shows reads, plus the `Stopped
Nov 12` label and ordering.

Every "you are watching this again" write clears `stopped_at`, so ticking an
episode or re-adding from Discover resumes the show instead of leaving it in two
lists: `markEpisodeWatched`, `useToggleEpisodeWatched`, `useBatchMarkWatched`,
`profile.useMarkWatched`, `addShowToLibrary`.

## Read paths

| Where | Change |
|---|---|
| `fetchShows` | select `stopped_at`; `.eq('is_watchlist', true)` + `.is('stopped_at', null)` |
| `fetchStoppedShows` (new) | same joins, `.not('stopped_at', 'is', null)`, ordered `stopped_at desc`; exposed as `useStoppedShows()` |
| `fetchShow` (detail) | unchanged — `user_shows!inner(*)` already returns the stopped row, so the detail page can offer Resume |
| All Shows | merges `useShows()` + `useStoppedShows()`; `getShowStatus` returns `stopped` first so nothing double-counts; `All` includes both lists |
| everything else | untouched |

## UI

- **Show page hero:** `⋯` circle next to `♥` and `✓`, opening
  `ShowActionsSheet` (one row: `Stop watching` / `Resume watching`).
- **Details tab:** labelled row after `<CastRow>` — `⊖ Stop watching`, or
  `▶ Resume watching` with `Stopped Nov 12` underneath. One tap, acts directly.
- **Long-press** on `ShowCard` / `ShowListItem` opens the same sheet.
- **Stopped look:** poster at 55% opacity with a black `STOPPED` chip (top-left,
  replaces the other status badges); list rows show `Stopped Nov 12` under the
  title and a `Resume` pill on the right.
- **Feedback:** stop shows a toast `Marked as stopped` / `Tap to undo` (tap calls
  the resume mutation); resume shows `Back in your watch list`.
- Both mutations update caches optimistically (move the show between the two
  list caches, drop it from continue-watching) and roll back on error, then
  invalidate `shows`, `upcoming`, `profile`, `stats`.

## Files

`supabase/migrations/00031_stopped_shows.sql`, `supabase/schema.sql`,
`src/types/index.ts`, `src/utils/index.ts` (`formatStoppedDate`),
`src/lib/queries/{keys,shows,episodes,profile,discover}.ts`, new
`src/components/shows/ShowActionsSheet.tsx`,
`src/components/shows/{ShowCard,ShowListItem}.tsx`, `app/show/[id].tsx`,
`app/(tabs)/shows/index.tsx`, `app/all-shows.tsx`.

## Verification

`npm run typecheck`, then on device: stop a show → gone from Watch List,
Continue Watching and Upcoming immediately; present in All Shows under `All`
and `Stopped` with progress intact; resume → back in Watch Next at the same
episode; tick an episode of a stopped show → it resumes; Discover shows `+` for
a stopped show and adding it resumes it.

**Requires the migration to be applied in Supabase first** — the client selects
`stopped_at`, so the app breaks on an un-migrated database.
