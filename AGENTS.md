# BingeTime

Expo SDK 57 / Expo Router (file-based) / TypeScript ~6.0
Zustand v5 (persisted: `bingetime-settings`) + TanStack React Query v5
Supabase + TMDb API
FlashList / expo-image / reanimated 4.5 / gesture-handler

## Commands

```
npm start          # dev server
npm run android    # dev on Android
npm run ios        # dev on iOS
npm run web        # dev in browser
```

No lint or test scripts are configured. `npm run typecheck` runs `tsc --noEmit` — run it after every change.

## Releasing (Android production APK)

Established flow — do not skip steps:

1. **Commit first** (clean tree; EAS uploads the working tree, and the build should map to a commit).
2. **Bump both** `version` and `android.versionCode` in `app.config.ts` — `eas.json` uses `appVersionSource: "local"`, so nothing auto-increments. Every APK previously shipped `versionCode: 1`, which makes Android/OEM installers not recognize updates; bump it on *every* production release.
3. `npx expo-doctor` — must be 21/21 before building.
4. `npx eas build --platform android --profile production --non-interactive` (`production` profile is `buildType: apk`).
5. OTA (`npx eas update --branch production --environment production --non-interactive --message "..."`) only works for JS changes on the **same runtime version** as the installed APK (`runtimeVersion` policy = `appVersion`). The user's device repeatedly failed to apply OTAs (stayed on embedded bundle after tapping the update toast) — **prefer a fresh APK for releases**; use OTA only for minor JS tweaks, and verify via Settings footer (`embedded bundle` vs `OTA <id>`).

## Environment (`.env`, gitignored)

```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_TMDB_API_KEY=
EXA_API_KEY=
```

`EXPO_PUBLIC_*` vars are inlined into the client bundle (Expo convention). `EXA_API_KEY` is a plain var: `app.config.ts` bridges it into `extra.exaApiKey`, which `src/lib/exa.ts` reads. Template: `.env.example`.

## Key paths

| Path | Purpose |
|---|---|
| `app/` | Expo Router screens (file-based routing) |
| `app/_layout.tsx` | Root stack + QueryClientProvider + GestureHandlerRootView |
| `app/(tabs)/` | Tab navigator (Shows, Movies, Discover, Profile) |
| `src/lib/exa.ts` | Exa web search (searchWeb, highlights) |
| `src/lib/queries/` | React Query hooks per domain (shows, movies, episodes, profile, discover) |
| `src/lib/queries/showsDerived.ts` | Shows tab derived lists (Watch Next / Haven't / Upcoming) — all enrichment + flattening lives here, not in the screen |
| `src/lib/queries/showEnrichment.ts` | Stable TMDb `show-basic`/`season-details` hooks for Shows (never call `useQueries` with configs built during render) |
| `src/components/AppWallpaper.tsx` | Pinned custom wallpaper behind the whole app (expo-image + BlurView + dim overlay) |
| `src/lib/customization.ts` | Avatar/wallpaper file persistence (native files / web data-URIs) |
| `src/stores/` | Zustand (viewMode, theme, recent searches) |
| `src/types/` | All TS interfaces |
| `src/components/` | ShowCard, MovieCard, ShowListItem, etc. |
| `src/utils/` | formatRuntime, formatDate, calcProgress, getYear |
| `supabase/migrations/` | SQL migrations, numbered — apply in order (latest: `00014`) |

## Gotchas

- **Babel**: `react-native-reanimated/plugin` must be **last** in `plugins` array.
- **Supabase join pattern**: list queries project explicit columns with `!inner` user joins + DB-side filters (e.g. `.eq('user_shows.user_id', id).eq('user_shows.is_watchlist', true)`); avoid `select('*')`. Query keys live in `src/lib/queries/keys.ts`.
- **React Query caching**: default `staleTime` 5m / `gcTime` 24h / `retry` 2. Overrides: 2m shows, 5m movies, 10m trending + genre titles, 1h TMDb details (prefetch matches), 24h people/credits/upcoming with `gcTime` 14d. Persisted cache `maxAge` 7d (`app/_layout.tsx`).
- **Zustand selectors** are used inside list items (not React Context) for granular re-renders.
- **Auth**: Supabase email/password via `src/contexts/AuthContext.tsx`; single account on one device. Auth redirects are declarative (`app/index.tsx` + `_layout.tsx` guards).
- **Dark-first palette**: all tokens in `src/theme.ts` (`surface #15121b`, `primary #d0bcff`); themes in `src/themes/`. Styling is plain `StyleSheet.create` — no Tailwind.
- **Never gate startup on fonts alone** (`app/_layout.tsx`): proceed on font *error* or after ~2.5s timeout (system-font fallback) and show a spinner in the gate view. A fonts-only gate renders a blank `#15121b` screen forever if font loading stalls (happened twice: Anton gate Dec 2026, Inter gate after an OTA tap).
- **No `GestureDetector` around pressable-heavy subtrees**: in `MessageBubble`, RNGH `GestureDetector` (bare Pan, Race+double-tap, and Simultaneous+Native were all tried) swallowed *every* descendant touch on-device — spoiler tap, ⋯ menu, long-press, reaction pills all dead. Swipe-to-reply there uses RN `PanResponder` instead. Keep RNGH detectors for non-pressable surfaces (image pinch/pan, sheet drag).
- **expo-blur on Android defaults to no blur**: `BlurView` without `blurMethod` renders a translucent dim view only (`blurMethod: 'none'`). Always set `blurMethod="dimezisBlurView"` (+ `blurReductionFactor={2}`) for real Android blur — the `dimezisBlurViewSdk31Plus` variant falls back to dim below API 31. RN core `Image blurRadius` is likewise unreliable on Android; use a `BlurView` layer over the image.
- **FlashList**: always set `estimatedItemSize`. Do **not** use fixed `getItemLayout` when item heights vary (grid cards vary by title lines) — wrong offsets corrupt scrolling; an estimate is corrected by measurement.
- **No hooks inside callbacks/conditionals** (e.g. `useMemo` inside a `useCallback` render helper behind an `if`) — Rules-of-Hooks crashes that TS can't catch. Heavy derivation belongs in dedicated hooks (`showsDerived.ts`).
- **`fetchShows` sync**: never await DB writes inside `queryFn`. The `episodes_seen` drift correction runs in-memory for first paint; the upsert is background fire-and-forget (self-healing on next launch). Preserve the imported-progress protection (`actual === 0 && seen > 0` keeps the imported counter, `shows.ts`).

## Skills

Load these when working in their domain:

- `vercel-react-native-skills` — RN component performance, lists, animations, images, navigation, styling
- `supabase-postgres-best-practices` — SQL queries, indexes, schema design, migrations
- `ui-ux-pro-max` — color palettes, typography, UX guidelines, chart types, design patterns
- `frontend-design` — distinctive visual identity, creative direction, avoiding template looks
