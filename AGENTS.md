# BingeTime

Expo SDK 57 / Expo Router (file-based) / TypeScript ~6.0
Zustand v5 (persisted: `bingetime-settings`) + TanStack React Query v5
Supabase (Postgres / Auth / Storage / Realtime) + TMDb API
FlashList / expo-image / reanimated 4.5 / gesture-handler

## Commands

```
npm start          # dev server
npm run android    # dev on Android
npm run ios        # dev on iOS
npm run web        # dev in browser
```

No lint or test scripts are configured. `npm run typecheck` runs `tsc --noEmit` — run it after every change (CI runs it too: `.github/workflows/typecheck.yml`).

## Releasing (Android production APK)

Established flow — do not skip steps:

1. **Commit first** (clean tree; EAS uploads the working tree, and the build should map to a commit).
2. **Bump both** `version` and `android.versionCode` in `app.config.ts` — `eas.json` uses `appVersionSource: "local"`, so nothing auto-increments. Every APK previously shipped `versionCode: 1`, which makes Android/OEM installers not recognize updates; bump it on *every* production release.
   - `plugins/withAndroidAbi.js`: production/preview APKs are **arm64-only**; the `development` profile also includes x86_64. A production build will not install on an emulator — use the development profile there.
   - `EXA_API_KEY` is **not** in any `eas.json` profile env, so Exa search is dead in production builds (works in dev via `.env`). To enable: add it as an EAS environment secret and `"EXA_API_KEY": "@EXA_API_KEY"` to each profile's `env` block.
3. `npx expo-doctor` — must be 21/21 before building.
4. `npx eas build --platform android --profile production --non-interactive` (`production` profile is `buildType: apk`).
5. OTA (`npx eas update --branch production --environment production --non-interactive --message "..."`) only works for JS changes on the **same runtime version** as the installed APK (`runtimeVersion` policy = `appVersion`). Updates are fully automatic (`checkAutomatically: 'ON_LOAD'`, applied on next cold start — there is intentionally **no manual check/toast code in JS**; don't re-add one). The user's device repeatedly failed to apply OTAs (stayed on embedded bundle) — **prefer a fresh APK for releases**; use OTA only for minor JS tweaks, and verify via Settings footer (`embedded bundle` vs `OTA <id>`).

## Environment (`.env`, gitignored)

```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_TMDB_API_KEY=
EXA_API_KEY=
```

`EXPO_PUBLIC_*` vars are inlined into the client bundle (Expo convention). `EXA_API_KEY` is a plain var: `app.config.ts` bridges all four into `extra.*` (`supabaseUrl`, `supabaseAnonKey`, `tmdbApiKey`, `exaApiKey`), which `src/lib/supabase.ts`, `src/lib/tmdb.ts` and `src/lib/exa.ts` read. Template: `.env.example`. EAS profiles only inject the three `EXPO_PUBLIC_*` vars (see Releasing). App ids: Android/iOS `com.bingetime.app`, deep-link scheme `bingetime://`, portrait-only.

## Key paths

| Path | Purpose |
|---|---|
| `app/` | Expo Router screens (file-based routing) |
| `app/_layout.tsx` | Root: font gate → GestureHandlerRootView → NavigationThemeProvider (dark pin) → PersistQueryClientProvider → Theme/Auth/Keyboard/Portal providers → ErrorBoundary + OfflineBanner; mounts `AppWallpaper` + notification schedulers + realtime alerts |
| `app/(tabs)/` | Tab navigator (Shows, Movies, Discover, Profile) |
| `app/friends/`, `app/chats/`, `app/lists/`, `app/watch-night/` | Social screens (see Social section below) |
| `src/contexts/` | Auth, Theme (6 themes), Keyboard (reanimated keyboard state), Portal (sheet/toast portal host) |
| `src/hooks/` | Realtime + schedulers: `useFriendRealtimeAlerts`, `useTypingIndicator`, `useWatchNightRoom`, `useNotificationScheduler`, `useWrappedNotificationScheduler`, `useKeyboardOverlap` |
| `src/lib/exa.ts` | Exa web search (searchWeb, highlights) |
| `src/lib/tmdb.ts` + `tmdbThrottle.ts` | TMDb calls (details, search, discover, credits, providers) with rate-limit throttling; always `getImageUrl(path, size)` — never raw poster paths |
| `src/lib/supabase.ts` | Supabase client: MMKV-backed auth storage + 15s fetch-timeout wrapper (don't remove — hung fetches blank the app) |
| `src/lib/mmkv.ts` + `queryClient.ts` | Storage adapters (MMKV native / AsyncStorage web) + React Query defaults + persisted-cache persister (~30MB MMKV, 1s throttle) |
| `src/lib/paginate.ts` | `fetchAllPages` — pages past Supabase's 1000-row `db-max-rows` cap; pair it with a unique `.order()` |
| `src/lib/queries/` | React Query hooks per domain (shows, movies, episodes, profile, discover, friends, chats, sharedLists, stats, wrapped, upcoming, people, onboarding, libraryStatus, prefetch) |
| `src/lib/queries/showsDerived.ts` | Shows tab derived lists (Watch Next / Haven't / Upcoming) — all enrichment + flattening lives here, not in the screen |
| `src/lib/queries/showEnrichment.ts` | Stable TMDb `show-basic`/`season-details` hooks for Shows (never call `useQueries` with configs built during render) |
| `src/components/AppWallpaper.tsx` | Pinned custom wallpaper behind the whole app (expo-image + BlurView + dim overlay) |
| `src/lib/customization.ts` | Avatar/wallpaper persistence (native files / web data-URIs) |
| `src/lib/avatar.ts` | Avatar **cloud sync**: custom pic → Supabase Storage (`avatars/<uid>/`, 512px master + 128px thumb; local file is instant/offline cache) + auto-avatar (lead-cast headshot) → `user_profiles` URLs |
| `src/stores/` | Zustand: `appStore.ts` (settings incl. theme, viewMode, `customAvatarUri`, `wallpaper`; persisted as `bingetime-settings`), `searchStore.ts` (recent searches) |
| `src/types/` | All TS interfaces |
| `src/components/` | Show/Movie cards + subdirs: `chat`, `friends`, `wrapped` (31 files: deck/slides/share), `stats`, `browse`, `detail`, `episodes`, `discover`, `ui`, `skeletons` |
| `src/utils/` | formatRuntime, formatDate, calcProgress, getYear, haptics, notifications, appIcons, logoLuminance |
| `src/theme.ts` + `src/themes/` | Base tokens + 6 theme palettes (cinematicDark default, midnightBlue, forest, amberGlow, neonCyber, luminescent), each colors + tabBar + glass + swatches |
| `src/lib/wrapped/logic.ts` | Wrapped persona/year logic |
| `plugins/withAndroidAbi.js` | Config plugin: arm64-only APKs except development profile |
| `supabase/migrations/` | SQL migrations, numbered — apply in order (latest: `00029`; numbering has gaps/out-of-order names like `0010`, `0012` — apply by filename sequence carefully) |

## Gotchas

- **Babel**: `react-native-reanimated/plugin` must be **last** in `plugins` array.
- **Supabase join pattern**: list queries project explicit columns with `!inner` user joins + DB-side filters (e.g. `.eq('user_shows.user_id', id).eq('user_shows.is_watchlist', true)`); avoid `select('*')`. Query keys live in `src/lib/queries/keys.ts`.
- **React Query caching**: default `staleTime` 5m / `gcTime` 24h / `retry` 2 / `networkMode: 'offlineFirst'`. Overrides: 2m shows, 5m movies, 10m trending + genre titles, 1h TMDb details (prefetch matches), 24h people/credits/upcoming with `gcTime` 14d. Persisted cache `maxAge` 7d (`app/_layout.tsx`, MMKV persister in `src/lib/queryClient.ts`).
- **Zustand selectors** are used inside list items (not React Context) for granular re-renders.
- **Auth**: Supabase email/password via `src/contexts/AuthContext.tsx`; single account on one device. Auth redirects are declarative (`app/index.tsx` + `_layout.tsx` guards).
- **Dark-first palette**: all tokens in `src/theme.ts` (`surface #15121b`, `primary #d0bcff` — those are cinematicDark values); 6 themes in `src/themes/`, switched via ThemeContext + persisted settings. Styling is plain `StyleSheet.create` — no Tailwind. Loaded fonts: `Inter_400Regular…800ExtraBold`, `BarlowCondensed_700/800Bold` (much code still uses `fontFamily: 'Inter'` + weight).
- **Never gate startup on fonts alone** (`app/_layout.tsx`): proceed on font *error* or after ~2.5s timeout (system-font fallback) and show a spinner in the gate view. A fonts-only gate renders a blank `#15121b` screen forever if font loading stalls (happened twice: Anton gate Dec 2026, Inter gate after an OTA tap).
- **No `GestureDetector` around pressable-heavy subtrees**: in `MessageBubble`, RNGH `GestureDetector` (bare Pan, Race+double-tap, and Simultaneous+Native were all tried) swallowed *every* descendant touch on-device — spoiler tap, ⋯ menu, long-press, reaction pills all dead. Swipe-to-reply there uses RN `PanResponder` instead. Keep RNGH detectors for non-pressable surfaces (image pinch/pan, sheet drag).
- **expo-blur on Android defaults to no blur**: `BlurView` without `blurMethod` renders a translucent dim view only (`blurMethod: 'none'`). Always set `blurMethod="dimezisBlurView"` (+ `blurReductionFactor={2}`) for real Android blur — the `dimezisBlurViewSdk31Plus` variant falls back to dim below API 31. RN core `Image blurRadius` is likewise unreliable on Android; use a `BlurView` layer over the image.
- **FlashList**: always set `estimatedItemSize`. Do **not** use fixed `getItemLayout` when item heights vary (grid cards vary by title lines) — wrong offsets corrupt scrolling; an estimate is corrected by measurement.
- **No hooks inside callbacks/conditionals** (e.g. `useMemo` inside a `useCallback` render helper behind an `if`) — Rules-of-Hooks crashes that TS can't catch. Heavy derivation belongs in dedicated hooks (`showsDerived.ts`).
- **`fetchShows` sync**: never await DB writes inside `queryFn`. The `episodes_seen` drift correction runs in-memory for first paint; the upsert is background fire-and-forget (self-healing on next launch). Preserve the imported-progress protection (`actual === 0 && seen > 0` keeps the imported counter, `shows.ts`).
- **Web platform gaps**: MMKV is null on web → everything falls back to AsyncStorage (sync persister reads return null → refetch; `appStore` uses the async adapter on web). `Keyboard.metrics()` doesn't exist in react-native-web (guarded in `useKeyboardOverlap`). `expo-file-system`'s web shim is empty → customization persists **data URIs** (`src/lib/customization.ts`, wallpaper capped 1080px for localStorage's ~5MB). `expo-media-library` has **no web impl** — its root import throws at module load; `WrappedShareModal` lazy-requires it native-only.
- **Customization gotchas**: `AvatarCropModal` needs a **nested `GestureHandlerRootView`** inside the RN `Modal` (Android modal content lives outside the root one, or pinch/pan never fire), and its reanimated worklets must inline clamp math — no JS helper calls from worklets. The **Profile tab opts out of the app wallpaper entirely** (solid `colors.background` + header poster-collage gradient dissolving into it) — don't re-add `wallpaperActive ? 'transparent' : …` there; it recreates the double-background seam.
- **Updates are automatic**: `checkAutomatically: 'ON_LOAD'`, no manual update-check/toast JS (see Releasing). Settings footer shows `embedded bundle` vs `OTA <id>` for verification.
- **Alternate app icons**: 6 variants in `app.config.ts` via `expo-alternate-app-icons` (`CinemaB`, `KineticAmber`, `KineticCyber`, `BingeTimer`, `BingeStack`, `MatineeTicket`); switching lives in `src/utils/appIcons.ts` + settings.
- **Supabase returns at most 1000 rows per query** (`db-max-rows`, project default) and gives **no error** about the truncation. An unbounded `.select()` is therefore "first 1000 rows" — a 1043-title movie library rendered as exactly 1000 (the chips even summed to 1000), and a truncated `user_episodes` read made `fetchShows` rewrite a *lower* `episodes_seen` to the DB (progress loss). Every whole-library read now uses `fetchAllPages` from `src/lib/paginate.ts` **with a deterministic `.order('unique_col')`** (offset paging without a stable sort repeats/skips rows); pure counts use `.select('*', { count: 'exact', head: true })`, whose `count` is never capped. Never read `.length` off a row fetch for a total.
- **Stopped shows**: `user_shows.stopped_at` (migration `00031`) marks a show the user stopped; stopping also clears `is_watchlist`, so every `is_watchlist`-filtered read (Shows tab, Continue Watching, Upcoming, notifications, Discover badge, profile watchlist) drops it for free. Resume restores both. All Shows is the only surface that reads stopped rows (`useStoppedShows`, merged with `useShows`, with a `Stopped` chip); `getShowStatus` checks `stopped_at` first so counts never double. Every "watching again" upsert (`markEpisodeWatched`, `useToggleEpisodeWatched`, `useBatchMarkWatched`, `profile.useMarkWatched`, `addShowToLibrary`) must write `stopped_at: null` — add it to any new upsert.

## Social features (friends / chat / lists / clubs / watch night)

Code: `src/lib/queries/friends.ts`, `chats.ts`, `sharedLists.ts`; screens `app/friends/{index,[id],inbox,blend}.tsx`, `app/chats/{index,[id]}.tsx`, `app/lists/{index,[id]}.tsx`, `app/watch-night/index.tsx`; components `src/components/chat/*`, `src/components/friends/*`; migrations `00017`–`00029`.

- **Profiles**: `user_profiles` rows created lazily via `ensureMyProfileOnce()` (promise cached per session — high-frequency actions like sending a DM must not re-lookup the profile). `share_activity` (Settings toggle) gates taste/activity visibility; only accepted friends see it. Avatar columns: `avatar_url`/`avatar_url_thumb` (custom, cloud-synced) + `auto_avatar_*` (lead-cast fallback) — see `src/lib/avatar.ts`.
- **Friendships**: `friendships` rows are requester/addressee pairs — select with explicit dual `!inner`-style joins to `user_profiles` (both sides). Search profiles by username; recommendations are `friend_recommendations` rows (inbox: send / seen / delete).
- **Social surfaces**: friend taste summary, per-title friend activity (`TitleFriendsSection`), group watchlist overlap (query key sorts friend ids), social feed, 30d leaderboard, Wrapped compare (`app/friends/blend.tsx` vs `useFriendWrappedCompare`), and private per-episode friend notes (S/E-scoped).
- **DMs & spoiler-safe show clubs** (`chats.ts`): one unified **threads** model — `useGetOrCreateDmThread()` for 1:1, `useCreateShowClub()` / members / leave-or-delete RPCs for clubs. Messages are an infinite query (40/page) with **optimistic sends** (temp id + `clientId`, `removeOptimisticThreadMessage` on failure), edit/delete, emoji reactions, replies/quotes, media attachments (title/episode cards), read-marking, and mute via `set_chat_thread_muted` RPC. **Spoiler safety is two-layer**: server-computed `spoiler_locked` per club member's progress (`useClubMemberProgress` — locked episodes stay masked until watched) vs client tap-to-reveal masking for unlocked spoilers (own messages exempt). Never bypass `spoiler_locked` in the select.
- **Typing indicators**: Supabase Realtime **Broadcast, zero DB writes** (`useTypingIndicator`); keep subscriptions isolated per thread screen so broadcasts don't re-render the whole chat list.
- **Realtime alerts**: `useFriendRealtimeAlerts` (mounted in root layout) subscribes `postgres_changes` on `friend_recommendations`, `friendships`, `shared_list_items`, `shared_list_messages`, `shared_list_members`, `chat_messages`, `chat_members` → invalidates the matching friend/chat/sharedList keys + toast/haptic. Toasts are suppressed for the open conversation via `setActiveConversationId()` — set/clear it in the chat screen.
- **Shared lists** (`sharedLists.ts`): an older parallel domain (lists, members, items, votes) with its **own** list-message threads (reactions, read state, unread counts) — not `chats.ts` threads. Don't conflate the two when invalidating.
- **Watch Night**: room-code swipe-together deck over **Presence + Broadcast only — nothing persisted**. Host deals the deck (`request_deck`/`deck` events), swipes/likes are broadcasts, participants come from presence sync. All in `useWatchNightRoom`.
- **Chat UI**: `MessageBubble` groups messages in 3-min windows with date separators; swipe-to-reply is RN `PanResponder` (see GestureDetector gotcha above). Composer/action-sheet/attach-title live in `src/components/chat/`; friend-side flows (recommend, add-to-list, start club) in `src/components/friends/`.

## Skills

Load these when working in their domain:

- `vercel-react-native-skills` — RN component performance, lists, animations, images, navigation, styling
- `supabase-postgres-best-practices` — SQL queries, indexes, schema design, migrations
- `ui-ux-pro-max` — color palettes, typography, UX guidelines, chart types, design patterns
- `frontend-design` — distinctive visual identity, creative direction, avoiding template looks
