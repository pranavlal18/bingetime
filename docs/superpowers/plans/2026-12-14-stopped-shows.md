# Stop / Resume a show — implementation plan

> **For agentic workers:** use `superpowers:executing-plans` and tick each
> checkbox as it lands. Steps use `- [ ]` for tracking.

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

- [ ] Migration: `ALTER TABLE public.user_shows ADD COLUMN IF NOT EXISTS stopped_at TIMESTAMPTZ;` plus the partial index `(user_id, stopped_at DESC) WHERE stopped_at IS NOT NULL`.
- [ ] `schema.sql`: add `stopped_at TIMESTAMPTZ,` after `is_watchlist`.
- [ ] Tell the user to run the migration (nothing runs it automatically).
- [ ] Commit.

### Task 2: Types, query key, date helper

**Files:** `src/types/index.ts`, `src/lib/queries/keys.ts`, `src/utils/index.ts`.

- [ ] `UserShow` + `ShowWithUserData`: `stopped_at?: string | null` (optional so existing object literals stay valid).
- [ ] `showKeys.stopped: (userId: string) => ['shows','stopped',userId] as const`.
- [ ] `formatStoppedDate(iso)` → `'Nov 12'` via `toLocaleDateString('en-US', { month:'short', day:'numeric' })`; empty string for null.
- [ ] Typecheck + commit.

### Task 3: Library read includes `stopped_at`; new stopped query

**Files:** `src/lib/queries/shows.ts`.

- [ ] Extract the repeated library select into one constant and a
      `mapUserShowRow(row)` helper (drops the unused `user_shows: row` extra);
      `mapRow` also maps `stopped_at`.
- [ ] `fetchShows`: `.eq('is_watchlist', true).is('stopped_at', null)`.
- [ ] `fetchStoppedShows` + `useStoppedShows` (2 min staleTime, `enabled: !!user`).
- [ ] Typecheck + commit.

### Task 4: Stop / resume mutations

**Files:** `src/lib/queries/shows.ts` (new section before "Toggle favorite").

- [ ] `stopShow(showId, userId)` → `{ is_watchlist: false, stopped_at: now }`;
      `resumeShow(showId, userId)` → `{ is_watchlist: true, stopped_at: null }`;
      both `.update().eq('show_id').eq('user_id')`.
- [ ] `applyStopState(queryClient, userId, showId, 'stop' | 'resume')` moves the
      cached show between `showKeys.list` and `showKeys.stopped`, drops it from
      `showKeys.continueWatching`, and returns the three previous arrays.
- [ ] `useStopShow()` / `useResumeShow()`: optimistic `onMutate` (with
      `cancelQueries(showKeys.all)`), rollback on error, invalidate
      `showKeys.all`, `upcomingKeys.list(userId)`, `['profile']`, `['stats']` on
      settled; success toast — stop: `Marked as stopped` / `Tap to undo`
      (calls `resumeShow` then invalidates); resume: `Back in your watch list`.
- [ ] Typecheck + commit.

### Task 5: Watching again resumes the show

**Files:** `src/lib/queries/shows.ts` (`markEpisodeWatched`), `src/lib/queries/episodes.ts` (both upserts), `src/lib/queries/profile.ts` (`useMarkWatched`), `src/lib/queries/discover.ts` (`addShowToLibrary`).

- [ ] Add `stopped_at: null` to each `user_shows` upsert payload.
- [ ] Typecheck; grep that all five payloads clear it. Commit.

### Task 6: `ShowActionsSheet`

**Files:** new `src/components/shows/ShowActionsSheet.tsx`.

- [ ] `OverlaySheet` (maxHeight 55%) taking `show: ShowWithUserData | null` +
      `onClose`; one row: stop (`remove-circle-outline`, subtitle “Removes it
      from your watch list. Progress is kept.”) or resume (`play-circle-outline`,
      subtitle `Stopped Nov 12`); fires the matching mutation and closes.
- [ ] Typecheck + commit.

### Task 7: Stopped state on cards and rows

**Files:** `src/components/shows/ShowCard.tsx`, `src/components/shows/ShowListItem.tsx`.

- [ ] `ShowCard`: `onLongPress?` prop (`delayLongPress={350}`, haptic), poster at
      `opacity: 0.55` + `STOPPED` chip when `show.stopped_at`, other status
      badges suppressed.
- [ ] `ShowListItem`: `onLongPress?` + `onResume?`; thumbnail dimmed, subtitle
      `Stopped Nov 12` instead of the last episode, `Resume` pill on the right.
- [ ] Typecheck + commit.

### Task 8: All Shows merge, chip, sheet wiring

**Files:** `app/all-shows.tsx`.

- [ ] `useStoppedShows()` next to `useShows()`; merged list memo.
- [ ] `ShowFilter` gains `'stopped'`; `getShowStatus` checks `stopped_at` first;
      chip `Stopped` with `colors.statusStopped` third in the row.
- [ ] Counts/`filteredShows` use the merged list; refresh refreshes both queries.
- [ ] Long-press opens `ShowActionsSheet`; list rows pass `onResume`.
- [ ] Typecheck + commit.

### Task 9: Shows grid long-press

**Files:** `app/(tabs)/shows/index.tsx`.

- [ ] Grid `ShowCard` gets `onLongPress` → screen-held `ShowActionsSheet`.
- [ ] Typecheck + commit.

### Task 10: Show detail surfaces

**Files:** `app/show/[id].tsx`.

- [ ] `⋯` circle in `actionOverlay` when `hasLocalData`, opening the sheet.
- [ ] Details tab row after `<CastRow>`: `Stop watching` / `Resume watching` +
      `Stopped Nov 12`, acting directly via the mutations.
- [ ] Typecheck + commit.
