# BingeTime Wrapped Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship BingeTime Wrapped — an annual, Spotify-Wrapped-style story deck (Option 3 hybrid: story deck + detailed breakdown page) computed dynamically from each user's own watch history, with a 900ms splash entry, separate Series and Movies pages, a Top Genres page, and a detail-oriented finale.

**Architecture:** One new Postgres RPC (`get_wrapped_stats`) aggregates a full year server-side in a single JSONB response (mirroring `00014_stats_daily_activity.sql`). A React Query hook (`useWrappedStats`) feeds pure slide/persona logic (`src/lib/wrapped/logic.ts`), which builds a filtered slide list rendered by a paging `FlatList` deck with Reanimated motion primitives. The finale links to a year breakdown page reusing existing `src/components/stats/` components; a Profile promo card is the entry point.

**Tech Stack:** Expo SDK 57 / Expo Router file-based routes, TypeScript ~6.0, Supabase (Postgres RPC + RLS), TanStack React Query v5, Reanimated 4.5.1, `expo-image`, `expo-linear-gradient`, `FlatList`. No new dependencies.

**Spec:** Design approved in chat 2026-12-09. Visual references: `figcraft-wrapped-v4.png` (8 screens) and `figcraft-wrapped-motion.png` (splash/motion storyboard) in repo root. Prior exploration: `src/lib/queries/stats.ts`, `supabase/migrations/00014_stats_daily_activity.sql`, `app/profile/stats.tsx`.

## Global Constraints

- No new dependencies: `package.json` must be unchanged. Use only Reanimated 4.5.1, gesture-handler, `expo-image`, `expo-linear-gradient`, core `FlatList`.
- Option 3 hybrid only: story deck + detail breakdown page. Out of v1: share-image export, actor slides, ratings, year picker, Skia effects.
- Annual release: `wrappedYearFor()` returns the most recent completed calendar year; promo card is featured in January (`isWrappedFeatured`), then becomes a compact archive link.
- Separate Series page and separate Movies page (no combined "VS" page). Top Genres page included. Finale is a detail-oriented sheet (label/value rows), not just totals.
- Splash is Wrapped-entry only (never app launch), 900ms, tap-to-skip, and doubles as poster preload. It must not block input after finishing.
- Motion timings are pinned: slide enter fade+rise 12px in 250ms ease-out; count-up 900ms ease-out with tabular figures; bars/dots 700ms with 60ms stagger; persona stamp spring (scale 1.6→1, rotate −12°); finale confetti ~900ms on finale mount only. Transform/opacity only — never animate width/height/top/left.
- Reduced motion respected everywhere: numbers jump to final, no confetti/stamp overshoot, fades only. Haptics only via `src/utils/haptics.ts` (`hapticLight`/`hapticMedium`, already settings-aware).
- Runtime parity with Stats is mandatory: episodes `COALESCE(shows.average_runtime, 2520)`, movies `COALESCE(movies.runtime, 7200)` — identical to `src/lib/queries/stats.ts` (see lines 384, 712, 925) and `00014` (2520s). Wrapped must never disagree with the Stats screen.
- RPC is `SECURITY INVOKER` with an explicit `auth.uid()` guard; a mismatched `p_user_id` returns a zeroed year object, never another user's data. Migration numbering is sequential: next is `00015`.
- Theme tokens only — no raw hex in components. Inter only (400/500/600/700/800 loaded in `app/_layout.tsx`). `StyleSheet.create` styling (no Tailwind), following `app/(tabs)/profile/index.tsx` theme-aware pattern.
- The repo has no lint/test runner (`package.json` scripts: only `typecheck`). Do not add one. Verification per task = `npm run typecheck` + SQL checks (Task 1) + manual QA matrix (Task 7). Run `npm run typecheck` after every task.
- Commit only the task's files by explicit path (`git add <paths>`). The workspace may contain unrelated dirty files — never sweep them in.

## Review Focus

- Bulk-imported TV Time history with identical `watched_at` timestamps inflates streaks, biggest-day, and weekend % — a reasonable user expects their persona proof to reflect hours, not import artifacts. Task 1 adds a granularity check; Task 7 verifies on the real imported account; if >50% of timestamps share the same minute, streak/weekend signals are dropped from persona proof (Task 3 guard).
- Movie-only, series-only, low-data, and empty-year users must never see broken/empty slides — slide filtering is Task 3's contract, exercised by the Task 7 matrix.
- Null genres and null movie runtimes (movies inserted via Discover have no runtime, `src/lib/queries/discover.ts:458-463`) silently undercount — genre slide gates on coverage (Task 3); runtime fallback parity is cross-checked in Task 1.
- Cross-user data leak via the RPC if RLS/guard is wrong — Task 1's other-user verification must return zeros.
- Light theme (`luminescent`) contrast: accent-on-surface text and the inverse finale card must stay readable — Task 7 theme pass over all 6 themes.
- Stale persisted Wrapped cache after backdated January watches — Task 2 adds `['wrapped']` invalidation beside every `['stats']` invalidation; Task 7 tests the backdate → reopen → numbers change flow.

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `supabase/migrations/00015_wrapped_stats.sql` | Create | `get_wrapped_stats(p_user_id uuid, p_year int)` RPC returning one JSONB + movies watched-index |
| `src/lib/queries/keys.ts` | Modify | Add `wrappedKeys` factory (`['wrapped']`, `['wrapped', uid, year]`) |
| `src/lib/queries/wrapped.ts` | Create | `WrappedStats` types + `useWrappedStats(year)` hook |
| `src/lib/wrapped/logic.ts` | Create | Pure logic: `wrappedYearFor`, `isWrappedFeatured`, `formatDuration`, `getPersona`, `buildSlides` |
| `src/components/wrapped/motion.ts` | Create | Duration constants + `useReducedMotion()` hook |
| `src/components/wrapped/CountUp.tsx` | Create | Isolated Reanimated count-up text |
| `src/components/wrapped/WrappedSplash.tsx` | Create | 900ms entry splash with poster cascade + prefetch |
| `src/components/wrapped/slides.tsx` | Create | Memoized slide components (all 8 kinds) |
| `src/components/wrapped/WrappedDeck.tsx` | Create | Paging deck: FlatList, progress segments, Back/Next, splash host |
| `src/components/wrapped/WrappedPromoCard.tsx` | Create | Profile entry card (featured + archive states) |
| `app/profile/wrapped.tsx` | Create | Route: loads stats, handles loading/error/empty, renders splash+deck |
| `app/profile/wrapped-stats.tsx` | Create | Route: detail breakdown page reusing stats components |
| `app/_layout.tsx` | Modify | Register `profile/wrapped` (fade) + `profile/wrapped-stats` (slide_from_right) screens |
| `app/(tabs)/profile/index.tsx` | Modify | Render `WrappedPromoCard` above the Stats section |
| `src/lib/queries/episodes.ts` | Modify | Invalidate `['wrapped']` beside `['stats']` (2 sites: ~L257-266, ~L361-370) |
| `src/lib/queries/movies.ts` | Modify | Invalidate `['wrapped']` beside `['stats']` (3 sites: L178, L259, L287) |

---

### Task 1: Wrapped RPC migration

**Files:**
- Create: `supabase/migrations/00015_wrapped_stats.sql`

**Interfaces:**
- Produces: `get_wrapped_stats(p_user_id uuid, p_year int) RETURNS jsonb` (single object), `STABLE SECURITY INVOKER`, `GRANT EXECUTE ... TO authenticated`, following `00014_stats_daily_activity.sql:11-34` style.
- JSON contract (field names are load-bearing for Task 2 types):
  - `year: int`
  - `totals: { episode_count, movie_count, show_count, total_seconds, series_seconds, movie_seconds, active_days, genre_coverage_pct }` (seconds are bigint; coverage 0–100, seconds-weighted)
  - `monthly: [{ month, seconds, episode_count, movie_count }]` — exactly 12 rows, months 1–12, zero-filled via `generate_series`
  - `series: { episode_count, show_count, avg_episode_seconds, active_days }`
  - `movies: { film_count, avg_runtime_seconds, active_days, longest_film: { title, poster_path, runtime_seconds, watched_at } | null }`
  - `top_shows: [{ show_id, name, poster_path, episodes, seconds }]` — max 5, by seconds desc
  - `genres: [{ genre, seconds, pct }]` — max 5, weighted by seconds, `unnest(shows.genres)` / `unnest(movies.genres)`
  - `persona_signals: { biggest_day: { date, seconds, episode_count, movie_count } | null, busiest_month: int | null, longest_streak_days: int, weekend_pct: int | null, first_watch: { date, title } | null, last_watch: { date, title } | null, timestamps_distinct_ratio: float }` — ratio = distinct `date_trunc('minute', watched_at)` count / total watched rows that year (episodes + movies), 0–1, for the import guard in Task 3
- Runtime math: episodes `COALESCE(s.average_runtime, 2520)`; movies `COALESCE(m.runtime, 7200)` as stored (mirrors `stats.ts`). Year filter: `watched_at >= make_date(p_year,1,1) AND watched_at < make_date(p_year+1,1,1)`, `watched = true`, non-null `watched_at`.
- Index: `CREATE INDEX IF NOT EXISTS idx_user_movies_watched ON user_movies (user_id, watched_at DESC) WHERE watched = true;` (episodes index already exists: `00013_indexes_and_rls.sql:23`).

- [ ] **Step 1: Write the migration file** implementing the contract above. Include the `auth.uid()` guard: when `p_user_id` is distinct from `auth.uid()`, return the zeroed object (all counts/seconds 0, `monthly` 12 zero rows, arrays empty, nullables null). Header comment in `00014` style explaining purpose + invoker security.
- [ ] **Step 2: Apply in Supabase SQL Editor** (migrations in this repo are applied manually in order). Expected: no errors.
- [ ] **Step 3: Verify totals parity** in SQL Editor — run the RPC for the test user/year and compare `totals.episode_count` / `totals.total_seconds` against a direct aggregate of `user_episodes` joined to `shows` for `average_runtime` in that year. Expected: exact match.
- [ ] **Step 4: Verify isolation + empty year** — call with a different user's UUID: expected all-zero object. Call the test user with `1999`: expected zeros + 12 monthly rows. Call with own UUID: expected real data.
- [ ] **Step 5: Timestamp granularity check** — `SELECT count(*), count(DISTINCT date_trunc('minute', watched_at)) FROM user_episodes WHERE user_id = <test user> AND watched = true;` and compare against the RPC's `persona_signals.timestamps_distinct_ratio` for the same user/year (episodes + movies combined in the RPC). Expected: ratio matches within rounding. Record the value in the commit/PR note — Task 3's persona guard activates below 0.5.
- [ ] **Step 6: Commit**
```bash
git add supabase/migrations/00015_wrapped_stats.sql
git commit -m "feat(wrapped): add get_wrapped_stats RPC (00015)"
```

### Task 2: Types, query keys, hook, invalidation

**Files:**
- Modify: `src/lib/queries/keys.ts` (add `wrappedKeys` after `profileKeys`, ~L30-34)
- Create: `src/lib/queries/wrapped.ts`
- Modify: `src/lib/queries/episodes.ts` (~L257-266, ~L361-370), `src/lib/queries/movies.ts` (L178, L259, L287)

**Interfaces:**
- Consumes: Task 1 JSON contract verbatim.
- Produces:
  - `wrappedKeys = { all: ['wrapped'] as const, year: (userId: string, year: number) => ['wrapped', userId, year] as const }`
  - Types in `wrapped.ts`: `WrappedStats`, `WrappedMonthly`, `WrappedSeries`, `WrappedMovies`, `WrappedTopShow`, `WrappedGenre`, `WrappedPersonaSignals` (mirroring the JSON contract field-for-field; nullable fields typed `| null`)
  - `useWrappedStats(year: number): UseQueryResult<WrappedStats>` — `queryKey: wrappedKeys.year(user?.id ?? '', year)`, `queryFn` calls `supabase.rpc('get_wrapped_stats', { p_user_id: userId, p_year: year })` and returns `data` as `WrappedStats` (throw on `error`, following `fetchWeeklyWatch` in `stats.ts:326-330`), `staleTime: 1000*60*5`, `enabled: !!user`

- [ ] **Step 1: Add `wrappedKeys`** to `keys.ts`.
- [ ] **Step 2: Create `src/lib/queries/wrapped.ts`** with types + hook exactly as above. Do not add the key factory to `stats.ts` (its comment at `stats.ts:13` keeps legacy patterns out).
- [ ] **Step 3: Add invalidation** — beside each `invalidateQueries({ queryKey: ['stats'] })` in `episodes.ts` (2 sites) and `movies.ts` (3 sites), add `queryClient.invalidateQueries({ queryKey: wrappedKeys.all })`. Verify each site is in a watch/unwatch mutation `onSuccess` by reading surrounding lines before editing.
- [ ] **Step 4: Verify** — run `npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit**
```bash
git add src/lib/queries/keys.ts src/lib/queries/wrapped.ts src/lib/queries/episodes.ts src/lib/queries/movies.ts
git commit -m "feat(wrapped): stats hook, keys, and invalidation"
```

### Task 3: Pure logic — year, formatting, persona, slide builder

**Files:**
- Create: `src/lib/wrapped/logic.ts`

**Interfaces:**
- Consumes: `WrappedStats` from Task 2.
- Produces:
  - `wrappedYearFor(now: Date = new Date()): number` → `now.getFullYear() - 1`
  - `isWrappedFeatured(now: Date = new Date()): boolean` → `now.getMonth() === 0`
  - `formatDuration(seconds: number): { hours: number; minutes: number; totalMinutes: number; label: string }` — `totalMinutes = Math.round(seconds/60)`, `hours = floor(totalMinutes/60)`, `minutes = totalMinutes % 60`, `label = "${hours}h ${minutes}m"` (e.g. `336h 20m`; `75h 40m`)
  - `formatMinutes(totalMinutes: number): string` — locale string with commas (`20,180`)
  - `type PersonaIcon = 'flash' | 'sunny-outline' | 'film-outline' | 'calendar-outline' | 'compass-outline' | 'heart-outline'`
  - `getPersona(stats: WrappedStats): { title: string; proof: string; icon: PersonaIcon }` — priority order, first match wins:
    1. `biggest_day.seconds >= 8*3600` → `The Marathoner` / `` `One day held ${formatDuration(days).label}` `` / `flash`
    2. `weekend_pct >= 65` → `The Weekend Lounger` / `"${weekend_pct}% of your hours landed on weekends"` / `sunny-outline`
    3. `movie_seconds / total_seconds >= 0.6` (guard `total_seconds > 0`) → `The Cinema Devotee` / `` `${formatDuration(movie_seconds).label} went to films` `` / `film-outline`
    4. `longest_streak_days >= 14` → `The Steady Streamer` / `"${longest_streak_days}-day streak"` / `calendar-outline`
    5. `show_count >= 30` → `The Explorer` / `` `${show_count} different shows` `` / `compass-outline`
    6. Fallback: top genre exists → `` `Certified ${genre} Lover` `` / `` `${pct}% of your hours were ${genre}` `` / `heart-outline`; else `The Quiet Watcher` / `formatDuration(total_seconds).label + " quietly accumulated"` / `heart-outline`
    - Import guard (from Task 1 Step 5): if `persona_signals.timestamps_distinct_ratio < 0.5`, rules 2 and 4 are skipped (unreliable bulk-import timestamps); rules 1/3/5/6 still apply.
  - `type SlideKind = 'intro' | 'time' | 'series' | 'movies' | 'topSeries' | 'genres' | 'persona' | 'finale'`
  - `buildSlides(stats: WrappedStats): SlideKind[]` — ordered `intro, time, series, movies, topSeries, genres, persona, finale`, filtered: always include `intro`/`finale`; `time` iff `totals.total_seconds > 0`; `series` iff `totals.episode_count > 0`; `movies` iff `totals.movie_count > 0`; `topSeries` iff `top_shows.length > 0`; `genres` iff `genres.length > 0 && totals.genre_coverage_pct >= 30`; `persona` iff `biggest_day != null || longest_streak_days > 0`

- [ ] **Step 1: Implement** all functions above in `logic.ts`. No React imports; no `Date.now()` except the default parameter.
- [ ] **Step 2: Verify by fixture trace** (no test runner exists — do not add one): hand-trace these five inputs and confirm outputs before moving on: (a) full year → all 8 slides, persona Marathoner when biggest_day ≥ 8h; (b) movie-only (`episode_count: 0`) → no `series`/`topSeries`, persona Cinema Devotee; (c) series-only → no `movies`; (d) `genre_coverage_pct: 12` → no `genres`; (e) all-zero stats → `['intro', 'finale']` only.
- [ ] **Step 3: Verify** — run `npm run typecheck`. Expected: pass.
- [ ] **Step 4: Commit**
```bash
git add src/lib/wrapped/logic.ts
git commit -m "feat(wrapped): year, persona, and slide-builder logic"
```

### Task 4: Motion primitives + splash

**Files:**
- Create: `src/components/wrapped/motion.ts`
- Create: `src/components/wrapped/CountUp.tsx`
- Create: `src/components/wrapped/WrappedSplash.tsx`

**Interfaces:**
- Consumes: theme via `useTheme()` (`colors`), `getImageUrl(path, 'w342')` from `src/lib/tmdb.ts:243` for poster URLs.
- Produces:
  - `MOTION = { splash: 900, countUp: 900, bars: 700, enter: 250, stagger: 60 } as const` from `motion.ts`
  - `useReducedMotion(): boolean` — `AccessibilityInfo.isReduceMotionEnabled()` on mount + change subscription; defaults `false`
  - `CountUp({ value, format, durationMs = MOTION.countUp, style }: { value: number; format: (n:number)=>string; durationMs?: number; style?: TextStyle })` — memoized; Reanimated shared value `withTiming(value, { duration, easing: Easing.out(Easing.cubic) })`; rendered via `useAnimatedProps` on `Animated.Text` if supported by the installed Reanimated types, otherwise an isolated state tick inside this component only (never lift tick state to the deck). Reduced motion → render final value immediately. `fontVariant: ['tabular-nums']` applied by callers.
  - `WrappedSplash({ posterPaths, onDone }: { posterPaths: Array<string | null>; onDone: () => void })` — 900ms sequence: dim corner posters fade to 0.3 opacity backdrop, logo `BINGETIME / WRAPPED` pulses (opacity), posters cascade (scale 0.8→1, translateY 16→0, opacity 0→1, 60ms stagger), thin progress bar fills, then `onDone()`. Tap anywhere skips (calls `onDone` once — guard against double-call). Reduced motion → `onDone()` after a 150ms fade. While mounted, prefetch poster URLs (`Image.prefetch` from `expo-image` — verify export exists in installed types via grep in `node_modules/expo-image` before using; if absent, mount hidden `Image` components with `cachePolicy="memory-disk"` instead). All animation via transform/opacity; cancel animations on unmount.

- [ ] **Step 1: Create `motion.ts`** with constants + hook.
- [ ] **Step 2: Create `CountUp.tsx`** per contract. Keep it self-contained: no props drilling of animated values.
- [ ] **Step 3: Create `WrappedSplash.tsx`** per contract. Corner posters use the first/last posterPaths; center cascade uses up to 5. Ensure `onDone` fires exactly once (ref guard) on complete, skip, and unmount-race.
- [ ] **Step 4: Verify** — run `npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit**
```bash
git add src/components/wrapped/motion.ts src/components/wrapped/CountUp.tsx src/components/wrapped/WrappedSplash.tsx
git commit -m "feat(wrapped): motion primitives and splash"
```

### Task 5: Deck UI, slides, and route

**Files:**
- Create: `src/components/wrapped/slides.tsx`
- Create: `src/components/wrapped/WrappedDeck.tsx`
- Create: `app/profile/wrapped.tsx`
- Modify: `app/_layout.tsx` (add screen after `profile/settings`, ~L224-227)

**Interfaces:**
- Consumes: `useWrappedStats` (Task 2), logic functions (Task 3), `CountUp`/`WrappedSplash`/`MOTION`/`useReducedMotion` (Task 4), `getImageUrl` (`src/lib/tmdb.ts:243`), `hapticLight` (`src/utils/haptics.ts:10`), `useTheme()`.
- Produces:
  - Slide components in `slides.tsx`, each `memo`, taking `useTheme()` internally (no color props from deck): `IntroSlide({ stats, onAdvance }: { stats: WrappedStats; onAdvance: () => void })`, `TimeSlide({ stats })`, `SeriesSlide({ stats })`, `MoviesSlide({ stats })`, `TopSeriesSlide({ stats, onOpenShow }: { stats: WrappedStats; onOpenShow: (showId: string) => void })`, `GenresSlide({ stats })`, `PersonaSlide({ stats, persona }: { stats: WrappedStats; persona: { title: string; proof: string; icon: PersonaIcon } })`, `FinaleSlide({ stats, persona, onOpenBreakdown, onReplay }: { stats: WrappedStats; persona: { title: string; proof: string; icon: PersonaIcon }; onOpenBreakdown: () => void; onReplay: () => void })` where `persona` comes from `getPersona` (Task 3) and `PersonaIcon` is imported from `src/lib/wrapped/logic.ts`.
  - `WrappedDeck({ stats, onClose }: { stats: WrappedStats; onClose: () => void })` — owns splash state (`'splash' | 'deck'`), slide index state, and a horizontal paging `FlatList` (`pagingEnabled`, `scrollEventThrottle` unnecessary — use `onMomentumScrollEnd`/`onScrollEndDrag` to sync index; `getItemLayout` with window width; `windowSize={2}`; `removeClippedSubviews`). Renders progress segments (8 max per `buildSlides` output length — segment count = slides.length, filled `<= index`), Back/Next ≥44pt buttons (`hapticLight()` on index change), close (X) → `onClose`. Finale `onReplay` resets index 0 + scrolls to offset 0 (no splash replay). `onOpenBreakdown` → `router.push('/profile/wrapped-stats')`; `onOpenShow` → `router.push('/show/${id}')`.
  - Slide content per v4 design (copy pinned from mock):
    - intro: poster mosaic (top 5 `top_shows` posters, fallbacks `film-outline` icon tiles), `YOUR {year}` / `in binge`, subline `"{Math.round(totals.total_seconds/3600).toLocaleString('en-US')} hours watched"`; button `Tap to begin` calls `onAdvance` (deck advances one slide)
    - time: eyebrow `YOUR TIME`, `CountUp` total hours (value = `Math.round(total_seconds/3600)`, format `toLocaleString`), `= {days} full days of your life` (days = floor(total_seconds/86400)), day dots (cap 40 rendered + `x{days}` label if more), split bar (series % / movies % from seconds), lines `"{episode_count} episodes - {movie_count} films"`, `"{active_days} active days - streak {longest_streak_days}"`, `"{pct}% of your whole year"` (pct = total_seconds / (365*86400) *100, 1 decimal)
    - series: eyebrow `SERIES TIME`, big `formatDuration(series_seconds).label`, `{formatMinutes} minutes`, rows EPISODES/SHOWS/AVG EPISODE/ACTIVE DAYS from `stats.series`
    - movies: eyebrow `MOVIE TIME`, big `formatDuration(movie_seconds).label`, minutes, rows FILMS/AVG FILM/LONGEST FILM/ACTIVE DAYS from `stats.movies` (longest film value = `formatDuration(longest_film.runtime_seconds).label`, omitted row if null)
    - topSeries: #1 hero poster + name/hours/episodes, ranks 2–5 rows with bars (bar fill via `scaleX` transform, 700ms, stagger 60ms — implement with one shared progress per row `Animated.View` with `useAnimatedStyle`, `transformOrigin: 'left'` equivalent via `transform: [{scaleX}]` on a full-width track-clipped view)
    - genres: title `Your taste recipe`, top 5 genre rows (name, pct, bar, `"{hours} - top title: {example}"` — example title is NOT in the RPC contract; omit "top title" segment, show `"{formatDuration(seconds).label} - {pct}%"` only), summary card `YOUR #1 GENRE` + top genre name + hours
    - persona: ticket card (dashed border via `borderStyle: 'dashed'`), `YOU ARE`, persona title big, proof lines (proof + biggest day date + streak + busiest month from signals), stamp badge animated spring scale/rotate entering, monthly rhythm mini-bars (12 bars from `stats.monthly[].seconds`, heights normalized — plain Views, no animation library)
    - finale: inverse card (`colors.inverseSurface` bg, `colors.inverseOnSurface` text), poster strip (top 5, 40px), `BINGETIME` eyebrow, `{year} Wrapped`, `Your year, in detail`, detail rows TOTAL/SERIES/MOVIES/EPISODES/FILMS/TOP SERIES/TOP GENRE/BIGGEST DAY (label/value pairs, values from stats + `formatDuration`), persona title + proof, primary button `See full breakdown`, ghost `Replay`. Confetti: 24 deterministic pieces (hardcoded pseudo-random offsets array in file), shared progress `withTiming(900)` on mount, each piece translateY/rotate/opacity via `useAnimatedStyle`; skip entirely when reduced motion.
  - `app/profile/wrapped.tsx`: `const year = wrappedYearFor()`; `useWrappedStats(year)`; loading → skeleton (`SkeletonBlock` from profile pattern); error → message `Couldn't load your {year} Wrapped.` + Retry button (`refetch()`); `total_seconds === 0` → empty state `Your {year} stayed dark.` + `Find something to watch` → `router.replace('/(tabs)/discover')`; else `<WrappedDeck stats onClose={() => router.back()} />`. Screen container uses `colors.background`, top inset from `useSafeAreaInsets()` for segments.
  - `_layout.tsx`: add `<Stack.Screen name="profile/wrapped" options={{ animation: 'fade' }} />` after `profile/settings`.

- [ ] **Step 1: Create `slides.tsx`** with all 8 slide components per content spec. Accent rotation per slide from theme tokens only: `[colors.primary, colors.tertiary, colors.accent, colors.statusUpToDate]` by slide order — accents used only for big numbers/bars/eyebrows; body text `colors.onSurface`/`colors.onSurfaceVariant`.
- [ ] **Step 2: Create `WrappedDeck.tsx`** per contract (splash host, paging, segments, buttons, replay/open callbacks).
- [ ] **Step 3: Create `app/profile/wrapped.tsx`** per contract.
- [ ] **Step 4: Register route** in `app/_layout.tsx`.
- [ ] **Step 5: Verify** — run `npm run typecheck`. Expected: pass.
- [ ] **Step 6: Commit**
```bash
git add src/components/wrapped/slides.tsx src/components/wrapped/WrappedDeck.tsx app/profile/wrapped.tsx app/_layout.tsx
git commit -m "feat(wrapped): story deck and route"
```

### Task 6: Breakdown page + Profile promo

**Files:**
- Create: `app/profile/wrapped-stats.tsx`
- Create: `src/components/wrapped/WrappedPromoCard.tsx`
- Modify: `app/_layout.tsx` (add screen)
- Modify: `app/(tabs)/profile/index.tsx` (render promo above Stats section, ~L876-881)

**Interfaces:**
- Consumes: `useWrappedStats`, logic helpers, `BigValue`/`PeriodBarChart`/`RankedListItem` from `src/components/stats/index.ts`, `router`, `hapticLight`.
- Produces:
  - `WrappedPromoCard({ stats, featured, onPress }: { stats: WrappedStats; featured: boolean; onPress: () => void })` — featured (January): wide card, 3 mini posters fanned (rotation −6°/0°/6° transforms), eyebrow `Your {year} Wrapped is here`, sub `` `${formatDuration(totals.total_seconds).label} · ${days} days` ``, chevron; archive (not featured): compact single row `Wrapped {year}` + chevron. Hidden by parent when `stats.totals.total_seconds === 0` or query errored.
  - `app/profile/wrapped-stats.tsx`: same year/hook as Task 5 route. Sections in order: header `{year} breakdown` → `BigValue` (`primaryCount = episode_count + movie_count`, `primaryUnit = 'titles'`, `days = floor(total_seconds/86400)`, `hours = round(total_seconds/3600) % 24`, `recentSubline = "${formatDuration(series_seconds).label} series · ${formatDuration(movie_seconds).label} movies"`) → monthly `PeriodBarChart` (`data = monthly.map(m => ({ label: monthShort(m.month), value: Math.round(m.seconds/360)/10 }))`, `height: 140`, `maxLabelInterval: 1` — 12 bars fit) → Top Series via `RankedListItem` (`label=name, value=hours, maxValue=top hours, suffix='h', rank=i+1`) → Top Genres via `RankedListItem` (`label=genre, value=pct, maxValue=100, suffix='%'`) → detail rows (SERIES/MOVIES hours+minutes lines via `formatDuration` + `formatMinutes`, EPISODES, FILMS, TOP SERIES, TOP GENRE, BIGGEST DAY, STREAK) as simple label/value rows in `colors.surfaceContainer` card. Omit sections whose data is empty. Back handled by stack.
  - Profile screen: add `const { data: wrapped } = useWrappedStats(wrappedYearFor())` beside existing hooks (~L543-548 pattern); render `<WrappedPromoCard stats={wrapped} featured={isWrappedFeatured()} onPress={() => { hapticLight(); router.push('/profile/wrapped') }} />` immediately above the Statistics `SectionHeader`, only when `wrapped && wrapped.totals.total_seconds > 0`.

- [ ] **Step 1: Create `WrappedPromoCard.tsx`** per contract.
- [ ] **Step 2: Create `app/profile/wrapped-stats.tsx`** per contract. Before using `BigValue` props, re-read `src/components/stats/BigValue.tsx:8-19` and `RankedListItem.tsx:7-14` to confirm signatures above.
- [ ] **Step 3: Wire Profile** render + hook (call `wrappedYearFor()`/`isWrappedFeatured()` from Task 3 — no inline date math in the screen).
- [ ] **Step 4: Register route** in `_layout.tsx`: `<Stack.Screen name="profile/wrapped-stats" options={{ animation: 'slide_from_right' }} />`.
- [ ] **Step 5: Verify** — run `npm run typecheck`. Expected: pass.
- [ ] **Step 6: Commit**
```bash
git add app/profile/wrapped-stats.tsx src/components/wrapped/WrappedPromoCard.tsx "app/(tabs)/profile/index.tsx" app/_layout.tsx
git commit -m "feat(wrapped): breakdown page and profile entry"
```

### Task 7: QA pass — themes, states, motion settings

**Files:** none created; fixes may touch Tasks 1–6 files (commit fixes with the file's task message style, paths explicit).

**Interfaces:**
- Consumes: everything above. Produces: verified feature + migration-applied reminder.

- [ ] **Step 1: Theme pass** — in Settings, cycle all 6 themes (`src/themes/index.ts:102-145`): Cinematic Dark, Midnight Blue, Forest, Amber Glow, Neon Cyber, Luminescent. On each: Wrapped deck readable, finale inverse card contrast OK, promo card legible. Fix any raw-color or contrast failures in `slides.tsx`/`WrappedPromoCard.tsx` (tokens only).
- [ ] **Step 2: Device/size pass** — small phone (~360px wide), largest Dynamic Type, landscape: no clipped slide content, buttons ≥44pt, segments tappable area not required (buttons are the accessible path).
- [ ] **Step 3: State matrix** (seed via SQL Editor against a test user, or use real accounts): (a) full year user — all 8 slides; (b) movie-only user (no episodes that year) — Series + Top Series slides absent, deck still completes; (c) series-only user — Movies slide absent; (d) genres mostly null (`genre_coverage_pct < 30`) — Genres slide absent; (e) empty year — Profile promo hidden, deep-link `/profile/wrapped` shows empty state with Discover CTA. Record pass/fail per case in PR notes.
- [ ] **Step 4: Motion settings** — OS reduced-motion ON: splash fades instantly to deck, numbers final immediately, no confetti/stamp overshoot. Settings haptics OFF: no vibrations anywhere in Wrapped. Splash tap-skip works mid-animation.
- [ ] **Step 5: Data flows** — log a backdated episode in January (mark an old episode watched with a past date via the app) → reopen Wrapped → numbers updated (Task 2 invalidation). Poster tap on Top Series → correct `/show/[id]`. Finale `See full breakdown` → breakdown page; `Replay` → deck back at intro. Force-quit + relaunch offline → Wrapped opens from persisted cache (query key head `wrapped` is not in the dehydrate exclusion list in `app/_layout.tsx:164` — confirm it persists).
- [ ] **Step 6: Imported-history persona check** — on the real TV Time-imported account, confirm persona title/proof look sane (hours-based). Check `timestamps_distinct_ratio` for that account/year: if < 0.5, confirm the persona came from rules 1/3/5/6 (not streak/weekend) per the Task 3 guard.
- [ ] **Step 7: Final verification** — run `npm run typecheck`. Expected: pass. Remind user: migration `00015` must be applied in Supabase SQL Editor if it wasn't in Task 1 Step 2.
- [ ] **Step 8: Commit** any QA fixes by explicit path with message `fix(wrapped): <what>`.
