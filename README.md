# BingeTime

A personal TV show and movie tracker built with Expo, React Native, Supabase, and TMDb — with spoiler-safe show clubs, Watch Night swipe rooms, yearly Wrapped, and offline-first caching.

⭐ Star this repo if you like it!

![BingeTime](./aso/out/github/banner.png)

## Tech Stack

[![Expo](https://img.shields.io/badge/Expo-57-000020?logo=expo)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.86-61DAFB?logo=react)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript)](https://typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase)](https://supabase.com)
[![TMDb](https://img.shields.io/badge/TMDb-API-01D277?logo=themoviedatabase)](https://www.themoviedb.org)
[![Zustand](https://img.shields.io/badge/Zustand-v5-FF6B6B)](https://zustand-demo.pmnd.rs)
[![TanStack Query](https://img.shields.io/badge/TanStack%20Query-v5-FF4154)](https://tanstack.com/query)

---

## Overview

BingeTime is an **offline-first** TV show and movie tracker backed by Supabase (PostgreSQL, Auth, Storage, Realtime) and TMDb metadata.

| Tab | Purpose |
|-----|---------|
| **Shows** | Watch Next queue, Upcoming calendar, seasons/progress, rewatch & pause/stop tracking |
| **Movies** | Watchlist, watched, favorites, rewatch count, watch medium & OTT platforms |
| **Discover** | Trending, popular, top-rated & genre/network browse from TMDb; one-tap library add |
| **Profile** | Watch stats & streaks, yearly Wrapped, friends, themes, icons, avatar & wallpaper customization |

**Key features**
- **Spoiler-safe show clubs & DMs** — unified chat threads with reactions, replies, stickers, typing indicators, and progress-locked spoiler masking
- **Watch Night** — live room-code swipe-together deck over Supabase Presence & Broadcast
- **Shared lists & friends** — friend taste comparison, Wrapped Blend, recommendations inbox, group watchlist overlap, and real-time alerts
- **Yearly Wrapped** — shareable story cards covering watch time, streaks, genres, and year-over-year stats
- **6 built-in themes** (`cinematicDark`, `midnightBlue`, `forest`, `amberGlow`, `neonCyber`, `luminescent`) + **6 alternate app icons** + custom avatar/wallpaper sync
- **Offline-first caching** — TanStack React Query v5 persisted to MMKV (7d cache max age; AsyncStorage fallback on web)
- **Push notifications** — upcoming episode airing & Wrapped reminders via Expo Notifications
- **Smooth 60 FPS UI** — FlashList v2, `expo-image`, Reanimated 4.5, Gesture Handler, and dark-first styling

---

## Quick Start

### Prerequisites
- Node 20+
- Expo CLI (`npm i -g @expo/cli`)
- Supabase project (local or cloud)
- TMDb API key (free at [themoviedb.org](https://www.themoviedb.org/settings/api))

### Install
```bash
git clone https://github.com/pranavlal18/bingetime.git
cd bingetime
npm install
```

### Environment
Create `.env` (gitignored) with:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
EXPO_PUBLIC_TMDB_API_KEY=your-tmdb-key
```

All vars use `EXPO_PUBLIC_*` prefix (Expo convention for client-side env vars).

### Database Setup
Apply the SQL migrations in `supabase/migrations/` in filename sequence (through `00031_stopped_shows.sql`) using the Supabase SQL Editor or CLI:

```bash
supabase db push
```

See `supabase/migrations/` for tables covering shows, movies, episodes, stats/Wrapped, friends, shared lists, DMs, spoiler-safe show clubs, avatars storage, stickers, and stopped shows.

### Run
```bash
npm start        # Expo dev server
npm run android  # Android emulator/device
npm run ios      # iOS simulator/device
npm run web      # Browser
npm run typecheck # tsc --noEmit
```

---

## Architecture

| Layer | Technology |
|-------|------------|
| **Routing** | Expo Router (file-based, `app/`) |
| **Styling** | Theme tokens + `StyleSheet.create` (dark-first) |
| **State** | Zustand v5 (persisted to MMKV) |
| **Data Fetching** | TanStack React Query v5 (offline-first, persisted) |
| **Database** | Supabase (PostgreSQL) + TMDb REST API |
| **Lists** | @shopify/flash-list v2 |
| **Images** | expo-image |
| **Animations** | react-native-reanimated v4.5 |
| **Gestures** | react-native-gesture-handler |

### Project Structure
```
app/                          # Expo Router screens
├── _layout.tsx               # Root stack + providers + realtime alerts
├── (tabs)/                   # Tab navigator (shows, movies, discover, profile)
│   ├── shows/index.tsx
│   ├── movies/index.tsx
│   ├── discover/index.tsx
│   └── profile/index.tsx
├── show/[id].tsx             # Show detail + episodes
├── movie/[id].tsx            # Movie detail
├── friends/                  # Friends, inbox, Wrapped blend
├── chats/                    # DMs & spoiler-safe show clubs
├── lists/                    # Shared lists & list chat threads
├── watch-night/              # Live swipe-together room deck
└── (auth)/                   # Login/register (Supabase Auth)

src/
├── components/               # Cards + chat, friends, wrapped, stats, detail, ui, skeletons
├── contexts/                 # Auth, Theme (6 palettes), Keyboard, Portal
├── hooks/                    # Realtime alerts, typing, Watch Night, notification schedulers
├── lib/
│   ├── queries/              # React Query hooks per domain + showsDerived/enrichment
│   ├── supabase.ts           # Supabase client (MMKV auth + fetch timeout)
│   └── tmdb.ts               # TMDb API wrapper + throttle
├── stores/                   # Zustand stores (appStore.ts, searchStore.ts)
├── themes/                   # 6 theme palettes + registry
├── types/                    # TypeScript interfaces
└── utils/                    # formatRuntime, formatDate, haptics, notifications, appIcons

supabase/
└── migrations/               # SQL migrations (through 00031_stopped_shows.sql)
```

---

## Screenshots

Store & README screenshot sets (App Store `ios-6.9`/`ios-6.3`, Google Play `play-phone` + feature graphic, and GitHub banner) live in [`aso/`](./aso/).

| App Store | Google Play |
|---|---|
| ![App Store preview](./aso/out/preview-app-store.png) | ![Google Play preview](./aso/out/preview-play.png) |

---

## Theming System

6 built-in themes, switchable at runtime via Profile → Theme. Stored in Zustand (`bingetime-settings`).

| Theme | Key | Vibe |
|-------|-----|------|
| Cinematic Dark | `cinematic-dark` | Deep purple, film-noir |
| Midnight Blue | `midnight-blue` | Cool indigo |
| Forest | `forest` | Earthy greens |
| Amber Glow | `amber-glow` | Warm amber |
| Neon Cyber | `neon-cyber` | Cyan/pink synthwave |
| Luminescent | `luminescent` | Clean light mode |

---

## Development

### Commands
```bash
npm start          # Expo dev server
npm run android    # Android emulator/device
npm run ios        # iOS simulator/device
npm run web        # Browser (Expo Web)
npm run typecheck  # tsc --noEmit
```

### Gotchas
- **Metro**: `metro.config.js` adds `'csv'` to `assetExts` (for bundled CSV imports, though TV Time import is currently disabled)
- **Babel**: `react-native-reanimated/plugin` **must be last** in `plugins` array
- **React Query defaults** (in `app/_layout.tsx`): `staleTime: 5m`, `gcTime: 24h`, `retry: 2`, `networkMode: 'offlineFirst'`
  - Per-query overrides in `src/lib/queries/`: shows 2m, movies 5m, trending 10m, TMDb details 1h
- **Zustand selectors** used directly in list items (not Context) for granular re-renders
- **Image domains**: Configured in `app.config.ts` / `expo-image` for `image.tmdb.org`

---

## License

Apache-2.0 — see [LICENSE](LICENSE) for details.