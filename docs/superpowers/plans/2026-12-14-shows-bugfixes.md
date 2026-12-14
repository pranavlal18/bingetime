# Shows bug fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make "remove from library" actually remove a show from the Shows tab, and make the episode detail sheet scrollable.

**Architecture:** Two independent read-path fixes. The shows fix filters the existing `user_shows` query by the flag the removal already writes, plus one missing cache invalidation. The sheet fix caps the scroll region in pixels, matching the five other sheets in the app that already scroll correctly.

**Tech Stack:** Expo SDK 57 / React Native, TypeScript, TanStack React Query v5, Supabase (PostgREST)

**Spec:** `docs/superpowers/specs/2026-12-14-shows-bugfixes-design.md`

## Global Constraints

- No test runner is configured; `npm run typecheck` (`tsc --noEmit`) is the only automated gate and must pass after every task.
- Do not delete `user_shows` rows on removal — rows carry watch history.
- Keep all list/query keys as defined in `src/lib/queries/keys.ts`; use the factories, never inline literals.
- Never call `getImageUrl`-style raw path handling — provider URLs go through `src/lib/tmdb.ts` helpers.
- `react-native-reanimated/plugin` must stay last in the babel `plugins` array; no babel changes are needed here.

## Review Focus

- A show removed months ago (row still `is_watchlist = false`) must not reappear in the Shows tab or WATCH NEXT after this ships.
- An imported show (`episodes_seen > 0`, `is_watchlist = true`) must still appear — the filter must not hide legitimate library rows.
- A show removed while the Upcoming tab is open must not linger there for up to 24 hours.
- An episode with a very long synopsis plus several Friend Reactions must scroll to the bottom while `Mark Watched` stays visible.
- A short episode (no synopsis, no reactions) must still open as a short sheet, not a 85%-tall empty one.

---

### Task 1: Filter the shows library read by `is_watchlist`

**Files:**
- Modify: `src/lib/queries/shows.ts:42-159` (`fetchShows`)

**Interfaces:**
- Consumes: `user_shows` columns `episodes_seen, is_favorited, is_following, is_watchlist, last_watched_episode_data, created_at`, joined to `shows`.
- Produces: unchanged `fetchShows(userId: string): Promise<ShowWithUserData[]>` and `useShows()` signatures. Nothing downstream changes.

- [ ] **Step 1: Add the filter**

In `fetchShows`, the query builder currently ends `.eq('user_id', userId)`. Append:

```ts
    .eq('user_id', userId)
    .eq('is_watchlist', true)
```

(postgrest-js: this filters the base `user_shows` table, not the joined `shows`.)

- [ ] **Step 2: Replace the two stale comments**

At the query head, replace the 3-line comment

```
  // Query from user_shows (user's library) with join to shows
  // This ensures ALL shows in user's library are returned, not just is_watchlist=true
```

with a line stating that removing a show writes `is_watchlist = false`, so the read must honour it — the imported-rows reason is gone (`00004`/`0012` backfilled every row).

At the `// NO FILTER - show ALL shows in user's library` block (currently above `// ── Batch sync episodes_seen ──`), delete the 3-line "NO FILTER" comment entirely; nothing replaces it.

- [ ] **Step 3: Verify**

Run: `npm run typecheck`
Expected: no errors.

Run: `rg -n "is_watchlist" src/lib/queries/shows.ts`
Expected: the new `.eq('is_watchlist', true)` appears inside `fetchShows`; no `NO FILTER` comment remains.

- [ ] **Step 4: Commit**

```bash
git add src/lib/queries/shows.ts
git commit -m "fix(shows): honour is_watchlist in the library read so removals stick"
```

---

### Task 2: Refresh Upcoming when a show is removed

**Files:**
- Modify: `src/lib/queries/discover.ts:332-347` (`useRemoveFromLibrary.onSuccess`)

**Interfaces:**
- Consumes: `upcomingKeys` (already imported at `discover.ts:8`), `useAuth()`'s `user`.
- Produces: no signature change.

- [ ] **Step 1: Add the invalidation**

Inside `onSuccess: (_data, item) => { … }`, after the existing `['shows']`/`['movies']`/`['profile']`/`['stats']` invalidations, add the same block `useAddToLibrary` already has:

```ts
      if (item.mediaType === 'tv' && user) {
        queryClient.invalidateQueries({ queryKey: upcomingKeys.list(user.id) })
      }
```

- [ ] **Step 2: Verify**

Run: `npm run typecheck`
Expected: no errors.

Run: `rg -n "upcomingKeys.list" src/lib/queries/discover.ts`
Expected: two call sites — one in `useAddToLibrary`, one in `useRemoveFromLibrary`.

- [ ] **Step 3: Commit**

```bash
git add src/lib/queries/discover.ts
git commit -m "fix(shows): refresh Upcoming after removing a show from the library"
```

---

### Task 3: Cap the episode sheet scroll region

**Files:**
- Modify: `src/components/episodes/EpisodeDetailModal.tsx` (constants near line 15, styles near lines 43-59, `<OverlaySheet>` at line 201, `<ScrollView>` at line 213)

**Interfaces:**
- Consumes: `Dimensions` (already imported), `OverlaySheet`'s `maxHeight?: DimensionValue`.
- Produces: unchanged `EpisodeDetailModal` props.

- [ ] **Step 1: Add module constants**

Below `const { width: SCREEN_WIDTH } = Dimensions.get('window')`, add:

```ts
const { height: SCREEN_HEIGHT } = Dimensions.get('window')
const SHEET_MAX_HEIGHT = Math.round(SCREEN_HEIGHT * 0.85) // must match OverlaySheet maxHeight
const ACTION_BAR_HEIGHT = 92 // stackMd*2 + hairline border + ~52px button
const SCROLL_MAX_HEIGHT = SHEET_MAX_HEIGHT - ACTION_BAR_HEIGHT - 24 // 24 = drag indicator block
```

- [ ] **Step 2: Bound the styles**

In the `styles` memo:
- `sheetInner`: remove `maxHeight: '100%'`, keep `flexShrink: 1`.
- `sheetScroll`: replace `flexShrink: 1` with `maxHeight: SCROLL_MAX_HEIGHT`.

- [ ] **Step 3: Point the sheet at the same number**

Change `<OverlaySheet … maxHeight="85%"` to `maxHeight={SHEET_MAX_HEIGHT}`. Leave `noPadding`, `showHandle={false}` and `backgroundColor` untouched.

- [ ] **Step 4: Verify**

Run: `npm run typecheck`
Expected: no errors.

Run: `rg -n "maxHeight" src/components/episodes/EpisodeDetailModal.tsx`
Expected: no `'100%'` remains; `SHEET_MAX_HEIGHT` and `SCROLL_MAX_HEIGHT` are both used.

Device check (manual): open a show → Episodes → tap an episode with a long synopsis and at least one friend reaction. The sheet scrolls top to bottom, `Mark Watched` stays pinned and tappable, and closing via backdrop tap / Android back still works.

- [ ] **Step 5: Commit**

```bash
git add src/components/episodes/EpisodeDetailModal.tsx
git commit -m "fix(episodes): bound the detail sheet scroll so long synopses scroll"
```
