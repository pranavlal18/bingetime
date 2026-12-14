# Per-account customization Implementation Plan

> **For agentic workers:** Native execution chosen by the human partner (switched out of Plan mode, approved approach A). Spec: `docs/superpowers/specs/2026-12-14-per-account-customization-design.md`.

**Goal:** Isolate local profile picture, background image, and display name per Supabase account on one device.

**Architecture:** Zustand persisted store gains `profilesById` + `activeUserId`; existing fields remain the active view read by all screens. `AuthContext` swaps the view on auth changes. Legacy values are claimed by the first login after upgrade.

**Tech Stack:** Expo SDK 57, Zustand v5 persist (MMKV sync native / async web), Supabase auth.

## Global Constraints

- Theme, view modes, app icon, notifications, stickers remain global.
- No Supabase migration; wallpaper images stay device-local.
- Existing screen selectors (`selectWallpaperActive`, `s.wallpaper`, `s.customAvatarUri`) must keep working unchanged.
- `npm run typecheck` after changes.

## Tasks

1. **Store + types:** add `AccountCustomization` type, `activeUserId`, `profilesById`, `pendingLegacy`; `activateAccount(uid)`; setters write active + map; persist `version: 2` with legacy migration (claim on first login). Files: `src/types/index.ts`, `src/stores/appStore.ts`.
2. **Auth wiring:** in `src/contexts/AuthContext.tsx`, call `activateAccount` on `user.id` change (including sign-out) and after web persist hydration using a ref of the latest user id.
3. **Verify:** `npm run typecheck`; review store diff for any setter that writes active fields without updating the map, and confirm legacy migration claim logic; report manual test flow to user.
