# BingeTime Wrapped v2 — Yearly Novelty + Year-over-Year Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every January, Wrapped feels new — a deterministic yearly skin (existing theme palettes), rotating splash variant, and rotating special slide — plus a dedicated Year-over-Year slide comparing this year vs last year, shown only when last year has data.

**Architecture:** Pure selectors in `src/lib/wrapped/logic.ts` keyed by wrapped year (anchored 2026) decide theme/splash/special variants. `WrappedDeck` wraps splash+slides in a `ThemeContext.Provider` override built from `getThemePayload(yearTheme)`, so existing slides keep calling `useTheme()` unchanged. The route fetches previous-year stats via the existing `get_wrapped_stats` RPC (second `useWrappedStats(year - 1)` call) and passes it to the deck; `buildSlides(stats, prevStats)` conditionally inserts the YoY and special slides. No migration in v2 phase 1.

**Tech Stack:** Expo SDK 57 / React Native 0.86, TypeScript ~6.0, Reanimated 4.5.1, `expo-image`, TanStack Query v5, existing Supabase RPC `00015`. No new dependencies.

**Spec:** Approved design in chat 2026-12-09 (Option B rotation + dedicated YoY slide). Baseline implementation: `docs/superpowers/plans/2026-12-09-bingetime-wrapped.md` (shipped, commits through `4378558`, plus fixes `cb00c2f`, `a517c6d`, `d92344d`). Visual refs: `figcraft-wrapped-v4.png`, `figcraft-wrapped-motion.png`.

## Global Constraints

- No new dependencies; `package.json`/lock unchanged. No migration in this phase (YoY uses the existing RPC twice; specials use existing `persona_signals`/`monthly` fields). Discoveries/Rewatch specials are deferred to a future RPC extension — do not build them here.
- Yearly variants are deterministic functions of the wrapped year, anchored at 2026 (index 0), using positive modulo. Nothing is hardcoded to a single year.
- Theme order for the skin rotation must follow `themes` array order in `src/themes/index.ts` (cinematic-dark, midnight-blue, forest, amber-glow, neon-cyber, luminescent) — import the array, do not duplicate the list.
- Skin override applies **inside** the Wrapped experience only (splash + deck chrome + slides). Profile promo card and launch prompt stay on the user's selected theme.
- YoY slide appears only when previous-year `totals.total_seconds > 0`. Per-metric rules: previous = 0 and current > 0 → `isNew` (no percentage); previous < 3600s → `useAbsolute` (no percentage, show ±duration); otherwise `pct = Math.round((cur - prev) / prev * 100)` (may be negative or 0).
- January-only visibility, one-time prompt, and Jan-1 notification behavior from v1 are unchanged. New-user/no-history gating unchanged (`total_seconds > 0`).
- Motion: transform/opacity only, reduced-motion paths unchanged (variant final states must render correctly at progress = 1).
- Verification (no test runner in repo; do not add one): scratch node assertions for pure logic (transpile-only harness in `%TEMP%\opencode\wrapped-v2-tests\`, gitignored scratch — recreate it, the v1 harness was deleted with its workspace), `npm run typecheck` after every task, manual QA in Task 5. Commit only task files by explicit path.

## Review Focus

- Skin override leaks: any slide/chrome rendered outside the provider would silently use the user's theme — Task 2 must wrap both splash and deck branches; checker verifies `WrappedDeck` returns provider-wrapped content on every path.
- Luminescent (light) skin year contrast: tokens are paired per theme in `src/themes/`, but Wrapped splash/deck must be checked token-only (no raw hex) so the light year stays readable.
- Misleading YoY percentages: tiny previous years (<1h) and zero-previous metrics must never render a % (Task 1 fixtures pin this); route must pass `year - 1` of the *wrapped* year, not of today.
- Special-slide gating: Bookends requires both `first_watch` and `last_watch` non-null; if the elected special lacks data that year, the slide is omitted (deck shortens), never rendered empty.
- Splash variants must honor reduced motion (final transforms at p=1) and tap-skip exactly once, same as v1 cascade.

---

### Task 1: Logic — yearly selectors, YoY helper, slide gating

**Files:**
- Modify: `src/lib/wrapped/logic.ts`
- Test (scratch, not committed): `%TEMP%\opencode\wrapped-v2-tests\logic-test.cjs` + `compile-logic.cjs` (transpile-only via the repo's installed `typescript` package, outputFile `compiled/logic.js`)

**Interfaces:**
- Consumes: `WrappedStats` from `src/lib/queries/wrapped.ts` (v1 Task 2).
- Produces:
  - `themeKeyForWrappedYear(year: number): ThemeKey` — `themes[(year - 2026) mod len].key` (positive mod, `themes` imported from `../../themes`)
  - `type SplashVariant = 'cascade' | 'filmStrip' | 'fan'`; `splashVariantForYear(year): SplashVariant` — `(year - 2026) mod 3`: 0 cascade, 1 filmStrip, 2 fan
  - `type YearSpecialKind = 'bookends' | 'marathonMap'`; `specialKindForYear(year): YearSpecialKind` — `(year - 2026) mod 2`: 0 bookends, 1 marathonMap
  - `interface YearMetricDelta { currentSeconds: number; previousSeconds: number; deltaSeconds: number; pct: number | null; isNew: boolean; useAbsolute: boolean }`
  - `interface YearOverYear { prevYear: number; total: YearMetricDelta; series: YearMetricDelta; movies: YearMetricDelta }`
  - `getYearOverYear(current: WrappedStats, previous: WrappedStats | null | undefined): YearOverYear | null` — null when `previous` missing or `previous.totals.total_seconds <= 0`. Metrics: total = `totals.total_seconds`, series = `totals.series_seconds`, movies = `totals.movie_seconds`. Per metric: `deltaSeconds = cur - prev`; `isNew = prev === 0 && cur > 0`; `useAbsolute = prev > 0 && prev < 3600`; `pct = (prev >= 3600) ? Math.round((cur - prev) / prev * 100) : null`
  - `SlideKind` gains `'yearOverYear' | 'yearSpecial'`; `buildSlides(stats, prevStats?: WrappedStats | null)` — inserts `yearOverYear` immediately after `time` iff `getYearOverYear(stats, prevStats) !== null`; inserts `yearSpecial` immediately after `topSeries` iff elected special has data (bookends: `first_watch && last_watch` non-null; marathonMap: any `monthly[].seconds > 0`). All v1 gating unchanged.

- [ ] **Step 1: Write failing scratch tests** covering: theme rotation (2026 cinematic-dark, 2027 midnight-blue, 2030 neon-cyber, 2031 luminescent, 2032 cinematic-dark); splash rotation (2026 cascade, 2027 filmStrip, 2028 fan, 2029 cascade); special rotation (2026 bookends, 2027 marathonMap); YoY null cases (prev null, prev total 0); pct math (prev 349h→cur 412h = +18; a decline case); new-metric case (prev movies 0, cur > 0 → `isNew`, `pct` null); absolute case (prev 1800s → `useAbsolute`, `pct` null); `buildSlides` with prev data includes `yearOverYear` right after `time`, without prev omits it; bookends gating off when `first_watch` null. Build the full-stats fixture by copying the v1 harness fixture shape (`WrappedStats` complete object).
- [ ] **Step 2: Run scratch tests — expect FAIL** (selectors/helper missing / buildSlides signature mismatch).
- [ ] **Step 3: Implement** in `logic.ts`: selectors, `getYearOverYear`, extended `buildSlides`. Keep all v1 functions/behavior identical otherwise.
- [ ] **Step 4: Run scratch tests — expect PASS** (all groups), then `npm run typecheck` — expect pass.
- [ ] **Step 5: Commit**
```bash
git add src/lib/wrapped/logic.ts
git commit -m "feat(wrapped): yearly novelty selectors and year-over-year logic"
```

### Task 2: Yearly skin override + splash variants

**Files:**
- Modify: `src/components/wrapped/WrappedDeck.tsx` (provider wrap; rename current component body to inner `DeckInner`)
- Modify: `src/components/wrapped/WrappedSplash.tsx` (`variant` prop)

**Interfaces:**
- Consumes: `themeKeyForWrappedYear`, `splashVariantForYear` (Task 1), `getThemePayload` + `ThemeContext` from `src/themes/index.ts` / `src/contexts/ThemeContext.tsx:24,42-45`, outer `useTheme()` for `tabBar`/`glass`/`availableThemes`/`setTheme` carry-over.
- Produces:
  - `WrappedDeck({ stats, prevStats, onClose })` (expanded in Task 3; this task keeps signature except prevStats added in Task 3) — computes `skinValue = { themeKey: yearTheme, colors: getThemePayload(yearTheme).colors, tabBar, glass, availableThemes, setTheme }` (last four from outer `useTheme()`, via `useMemo`), renders `<ThemeContext.Provider value={skinValue}><DeckInner .../></ThemeContext.Provider>` on **both** branches (splash and deck). `DeckInner` is the current component body unchanged.
  - `WrappedSplash({ posterPaths, onDone, variant }: { posterPaths; onDone; variant: SplashVariant })` — `PosterTile` gains variant-aware start transforms interpolating to final at p=1: cascade = current (translateY 16→0, scale .8→1, stagger by index); filmStrip = tiles in one horizontal row (up to 5, width 64) entering from translateX −24→0 with stagger, no second row; fan = tiles in a row, each rotate from `indexOffset * -10deg` to `indexOffset * 3deg` (indexOffset = i − (n−1)/2) + scale .6→1 + translateY 24→0. Reduced motion: p=1 initial (final transforms, incl. fan rotation) as today. Deck passes `variant={splashVariantForYear(stats.year)}`.

- [ ] **Step 1: Implement** skin provider wrap in `WrappedDeck.tsx` (outer/inner split; no slide file changes).
- [ ] **Step 2: Implement** splash variants in `WrappedSplash.tsx` (variant prop threading into `PosterTile` start-transform computation; layout branches for filmStrip/fan rows).
- [ ] **Step 3: Verify** — `npm run typecheck` passes. Manual static check: grep `useTheme` in `slides.tsx` — every call must resolve inside the provider subtree (deck renders slides only inside `DeckInner`).
- [ ] **Step 4: Commit**
```bash
git add src/components/wrapped/WrappedDeck.tsx src/components/wrapped/WrappedSplash.tsx
git commit -m "feat(wrapped): yearly theme skin and splash variants"
```

### Task 3: Year-over-Year slide + previous-year plumbing

**Files:**
- Modify: `src/components/wrapped/slides.tsx` (add `YearOverYearSlide`)
- Modify: `src/components/wrapped/WrappedDeck.tsx` (accept `prevStats`, render `yearOverYear` case, pass through `DeckInner` props)
- Modify: `app/profile/wrapped.tsx` (fetch previous year, pass to deck)

**Interfaces:**
- Consumes: `getYearOverYear`, `YearOverYear` (Task 1); `useWrappedStats(year, enabled)` (v1 hook, enabled param added in v1 follow-up).
- Produces:
  - Route: `const prev = useWrappedStats(year - 1, !!data && data.totals.total_seconds > 0)`; deck receives `prevStats={prev.data && prev.data.totals.total_seconds > 0 ? prev.data : undefined}` (deck/loading/error states of the prev query never block the current deck).
  - `WrappedDeck({ stats, prevStats, onClose }: { stats: WrappedStats; prevStats?: WrappedStats; onClose: () => void })`; `slides = buildSlides(stats, prevStats)`; case `'yearOverYear'` renders `<YearOverYearSlide stats={stats} prevStats={prevStats} />` (guard: if `getYearOverYear` returns null, render null — belt-and-braces, buildSlides already gates).
  - `YearOverYearSlide` layout: eyebrow `YEAR OVER YEAR`; year row (`{prevYear}` muted → `Ionicons arrow-forward` → `{year}` accent); headline from total delta: pct ≥ 1 → trending-up icon + `"{pct}% more watching"`; pct ≤ −1 → trending-down + `"{abs}% less watching"`; pct 0 → analytics-outline + `"Same as last year"`; pct null + useAbsolute → `"{sign}{formatDuration(abs(delta)).label} vs last year"`. Three metric blocks (Total / Series / Movies): label + current duration bold at right; current bar (`AnimatedBar`, fraction `cur/max(cur,prev)`); previous bar (fraction `prev/max`, color `colors.onSurfaceVariant`) with caption `"{formatDuration(prev).label} · {prevYear}"`; per-metric footnote when `isNew` → `"New this year"`, when `useAbsolute` → `"±{abs label} vs last year"` instead of a %. Footnote: `"Compared with your {prevYear} total of {formatDuration(prevTotal).label}"`.

- [ ] **Step 1: Implement `YearOverYearSlide`** in `slides.tsx` (reuse `AnimatedBar`, `Eyebrow`, theme tokens).
- [ ] **Step 2: Wire plumbing** — route prev fetch, deck prop + render case.
- [ ] **Step 3: Verify** — `npm run typecheck` passes; re-run Task 1 scratch tests (logic unchanged, still green).
- [ ] **Step 4: Commit**
```bash
git add src/components/wrapped/slides.tsx src/components/wrapped/WrappedDeck.tsx app/profile/wrapped.tsx
git commit -m "feat(wrapped): year-over-year comparison slide"
```

### Task 4: Rotating special slides (Bookends / Marathon Map)

**Files:**
- Modify: `src/components/wrapped/slides.tsx` (add `BookendsSlide`, `MarathonMapSlide`, `YearSpecialSlide` dispatcher)
- Modify: `src/components/wrapped/WrappedDeck.tsx` (render `yearSpecial` case)

**Interfaces:**
- Consumes: `specialKindForYear(stats.year)` (Task 1); `persona_signals.first_watch/last_watch/biggest_day/busiest_month`, `monthly` (existing RPC fields).
- Produces:
  - `YearSpecialSlide({ stats }: { stats: WrappedStats })` — switches on `specialKindForYear(stats.year)`; returns null if its data is missing (buildSlides already gates, null is the safety net).
  - `BookendsSlide`: eyebrow `FIRST & LAST`; two stacked cards (`surfaceContainer`, radius 20, padding 18): `FIRST WATCH` + `shortDate(first_watch.date)` + title (22px, 800); `arrow-down` icon between; `LAST WATCH` + date + title. Titles `numberOfLines={2}`.
  - `MarathonMapSlide`: eyebrow `MARATHON MAP`; title `Your rhythm, month by month`; 12 bars (flex row, height 120 max normalized by max monthly seconds, peak month `tertiary`, others `primary`, zero months opacity 0.25) with single-letter month labels under each bar; caption `"{MonthFull} was your peak · {formatDuration(maxSeconds).label}"`; if `biggest_day` present, line `"Biggest day: {shortDate} · {formatDuration(biggest.seconds).label}"`.

- [ ] **Step 1: Implement** both special slides + dispatcher in `slides.tsx`.
- [ ] **Step 2: Wire** deck `yearSpecial` case.
- [ ] **Step 3: Verify** — `npm run typecheck` passes.
- [ ] **Step 4: Commit**
```bash
git add src/components/wrapped/slides.tsx src/components/wrapped/WrappedDeck.tsx
git commit -m "feat(wrapped): rotating year-special slides (bookends, marathon map)"
```

### Task 5: QA + republish OTA

**Files:** none created; fixes by explicit path only.

- [ ] **Step 1: Logic suite** — re-run Task 1 scratch tests (`node compile-logic.cjs && node logic-test.cjs` in `%TEMP%\opencode\wrapped-v2-tests\`). Expected: PASS all groups.
- [ ] **Step 2: Typecheck** — `npm run typecheck`. Expected: pass.
- [ ] **Step 3: Static audits** — grep new/changed Wrapped files: no raw hex (`#[0-9a-fA-F]{6}`), no `console.*`; `git diff <base> -- package.json package-lock.json` empty (no new deps, no migration).
- [ ] **Step 4: Manual QA checklist** (record results in PR/final note; device-bound items are the user's): 2026 Wrapped skin = Cinematic Dark regardless of app theme; splash = cascade; special = Bookends; YoY slide present iff 2025 has data (check with real account; if 2025 empty, slide absent and deck is 8 slides); Profile promo/prompt still user-theme; reduced-motion splash static final state; tap-skip splash once-only; finale/replay unaffected.
- [ ] **Step 5: Publish OTA from clean tree** — temp detached worktree at HEAD (`git worktree add --detach <temp> HEAD`), copy main `.env` in, junction `node_modules` from main checkout (`New-Item -ItemType Junction`), typecheck there, then `npx eas-cli update --branch production --environment production --message "feat(wrapped): yearly novelty + year-over-year" --non-interactive`. Remove junction (`cmd /c rmdir`), `git worktree remove --force <temp>`, `git worktree prune`. Verify main `node_modules` intact afterwards (`Test-Path node_modules\expo\tsconfig.base.json`).
- [ ] **Step 6: Commit** any QA fixes by explicit path (`fix(wrapped): <what>`); if fixes landed after Step 5's publish commit, republish once more from the new HEAD.
