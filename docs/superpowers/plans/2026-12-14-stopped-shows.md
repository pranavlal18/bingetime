# Stop / Resume a show — implementation plan

> **For agentic workers:** use `superpowers:executing-plans` and tick each
> checkbox as it lands. Steps use `- [x]` for tracking.

**Goal:** A user can stop watching a show (it leaves the Watch List but keeps its
history) and resume it later, with the stopped show still reachable in All Shows.

**Architecture:** One nullable `stopped_at` timestamp on `user_shows`. Stop also
clears `is_watchlist` so every existing library read drops the show for free;
resume restores it. A new `useStoppedShows()` query feeds All Shows, which merges
it with `useShows()` and gains a `Stopped` chip.

**Tech Stack:** Expo SDK 57 / React Native, TypeScript, TanStack React Query v5,
Supabase (PostgREST), Zustand (untouched).

**Spec:** `docs/superpowers/specs/2026-12-14-stopped-shows-design.md`

## Global Constraints

- `npm run typecheck` must pass after every task. No test runner exists.
- `react-native-reanimated/plugin` stays last in babel plugins; no babel change.
- Query keys come from `src/lib/queries/keys.ts`
  (`showKeys.stopped` = `['shows','stopped',userId]`, so the existing
  `invalidateQueries({ queryKey: showKeys.all })` covers it).
- Never `select('*')` in new queries; project explicit columns.
- Theme colour for stopped state is the existing `colors.statusStopped` (present
  in all six themes) — do not hardcode a new hex.
- Apply `00031_stopped_shows.sql` in Supabase **before** running the app; the
  client selects `stopped_at`.

## Review Focus

- Stopping must not touch `episodes_seen`, `last_watched_episode_data`,
  `is_favorited`, `user_episodes` — resume must return to the same next episode.
- A stopped show must not appear in the Shows tab, Continue Watching, Upcoming,
  Fast Refresh notifications or the profile watchlist.
- Marking an episode watched (single, toggle, batch, profile row) or adding from
  Discover must clear `stopped_at`.
- All Shows counts: `All` = active + stopped; a stopped show is counted only
  under `Stopped`.

---

### Task 1: Migration and schema

**Files:** create `supabase/migrations/00031_stopped_shows.sql`; modify `supabase/schema.sql` (`user_shows`, line ~61).

- [x] Migration: `ALTER TABLE public.user_shows ADD COLUMN IF NOT EXISTS stopped_at TIMESTAMPTZ;` plus the partial index `(user_id, stopped_at DESC) WHERE stopped_at IS NOT NULL`.
- [x] `schema.sql`: add `stopped_at TIMESTAMPTZ,` after `is_watchlist`.
- [x] Tell the user to run the migration (nothing runs it automatically).
- [x] Commit.

### Task 2: Types, query key, date helper

**Files:** `src/types/index.ts`, `src/lib/queries/keys.ts`, `src/utils/index.ts`.

- [x] `UserShow` + `ShowWithUserData`: `stopped_at?: string | null` (optional so existing object literals stay valid).
- [x] `showKeys.stopped: (userId: string) => ['shows','stopped',userId] as const`.
- [x] `formatStoppedDate(iso)` → `'Nov 12'` via `toLocaleDateString('en-US', { month:'short', day:'numeric' })`; empty string for null.
- [x] Typecheck + commit.

### Task 3: Library read includes `stopped_at`; new stopped query

**Files:** `src/lib/queries/shows.ts`.

- [x] Extract the repeated library select into one constant and a
      `mapUserShowRow(row)` helper (drops the unused `user_shows: row` extra);
      `mapRow` also maps `stopped_at`.
- [x] `fetchShows`: `.eq('is_watchlist', true).is('stopped_at', null)`.
- [x] `fetchStoppedShows` + `useStoppedShows` (2 min staleTime, `enabled: !!user`).
- [x] Typecheck + commit.

### Task 4: Stop / resume mutations

**Files:** `src/lib/queries/shows.ts` (new section before "Toggle favorite").

- [x] `stopShow(showId, userId)` → `{ is_watchlist: false, stopped_at: now }`;
      `resumeShow(showId, userId)` → `{ is_watchlist: true, stopped_at: null }`;
      both `.update().eq('show_id').eq('user_id')`.
- [x] `applyStopState(queryClient, userId, showId, 'stop' | 'resume')` moves the
      cached show between `showKeys.list` and `showKeys.stopped`, drops it from
      `showKeys.continueWatching`, and returns the three previous arrays.
- [x] `useStopShow()` / `useResumeShow()`: optimistic `onMutate` (with
      `cancelQueries(showKeys.all)`), rollback on error, invalidate
      `showKeys.all`, `upcomingKeys.list(userId)`, `['profile']`, `['stats']` on
      settled; success toast — stop: `Marked as stopped` / `Tap to undo`
      (calls `resumeShow` then invalidates); resume: `Back in your watch list`.
- [x] Typecheck + commit.

### Task 5: Watching again resumes the show

**Files:** `src/lib/queries/shows.ts` (`markEpisodeWatched`), `src/lib/queries/episodes.ts` (both upserts), `src/lib/queries/profile.ts` (`useMarkWatched`), `src/lib/queries/discover.ts` (`addShowToLibrary`).

- [x] Add `stopped_at: null` to each `user_shows` upsert payload.
- [x] Typecheck; grep that all five payloads clear it. Commit.

### Task 6: `ShowActionsSheet`

**Files:** new `src/components/shows/ShowActionsSheet.tsx`.

- [x] `OverlaySheet` (maxHeight 55%) taking `show: ShowWithUserData | null` +
      `onClose`; one row: stop (`remove-circle-outline`, subtitle “Removes it
      from your watch list. Progress is kept.”) or resume (`play-circle-outline`,
      subtitle `Stopped Nov 12`); fires the matching mutation and closes.
- [x] Typecheck + commit.

### Task 7: Stopped state on cards and rows

**Files:** `src/components/shows/ShowCard.tsx`, `src/components/shows/ShowListItem.tsx`.

- [x] `ShowCard`: `onLongPress?` prop (`delayLongPress={350}`, haptic), poster at
      `opacity: 0.55` + `STOPPED` chip when `show.stopped_at`, other status
      badges suppressed.
- [x] `ShowListItem`: `onLongPress?` + `onResume?`; thumbnail dimmed, subtitle
      `Stopped Nov 12` instead of the last episode, `Resume` pill on the right.
- [x] Typecheck + commit.

### Task 8: All Shows merge, chip, sheet wiring

**Files:** `app/all-shows.tsx`.

- [x] `useStoppedShows()` next to `useShows()`; merged list memo.
- [x] `ShowFilter` gains `'stopped'`; `getShowStatus` checks `stopped_at` first;
      chip `Stopped` with `colors.statusStopped` third in the row.
- [x] Counts/`filteredShows` use the merged list; refresh refreshes both queries.
- [x] Long-press opens `ShowActionsSheet`; list rows pass `onResume`.
- [x] Typecheck + commit.

### Task 9: Shows grid long-press

**Files:** `app/(tabs)/shows/index.tsx`.

- [x] Grid `ShowCard` gets `onLongPress` → screen-held `ShowActionsSheet`.
- [x] Typecheck + commit.

### Task 10: Show detail surfaces

**Files:** `app/show/[id].tsx`.

- [x] `⋯` circle in `actionOverlay` when `hasLocalData`, opening the sheet.
- [x] Details tab row after `<CastRow>`: `Stop watching` / `Resume watching` +
      `Stopped Nov 12`, acting directly via the mutations.
- [x] Typecheck + commit.
