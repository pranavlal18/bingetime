# Per-account profile picture & background isolation — design

**Approaches:** (A) per-account map + active-account view (chosen); (B) key every selector by user id (many screens, larger diff); (C) sync wallpaper to Supabase (costs storage/egress, unnecessary for device-local feature).

**Intent:** Two accounts on one device must not share the local profile-picture cache or background image. Account B must never inherit A's wallpaper, and A's local avatar file must never be backfilled onto B's server profile.

**Goals:** switching accounts swaps avatar/wallpaper to that account's own values, or defaults; values survive sign-out/re-login; existing single-account setup survives the upgrade.

**Non-goals:** theme, view modes, app icon, notifications, stickers stay global (per-device preferences); no Supabase changes; no cross-device wallpaper sync.

**Design (approved):**
- `appStore` v2 adds `activeUserId`, `profilesById: Record<uid, {customAvatarUri, wallpaper, displayName}>`, and `pendingLegacy`.
- Existing `customAvatarUri` / `wallpaper` / `displayName` fields stay as the *active view* that all ~25 screens already read — no screen edits needed.
- `activateAccount(uid)` copies that user's record into the active fields on every auth change; `null` clears them. Same uid is a no-op. Setters write both active field and `profilesById[activeUserId]`.
- `AuthContext` calls `activateAccount(user?.id ?? null)` on session changes and once after web persist hydration finishes (native hydration is sync).
- Migration: legacy global values move into `pendingLegacy`, claimed by the first account that logs in after upgrade; older single-account installs keep their setup.
- Display name included in the per-account record (my call — it is account-specific).
- Server avatar (`user_profiles.avatar_url`) and auto-avatar remain server-side/per-account; only the local cache path is keyed.

**Files:** `src/stores/appStore.ts`, `src/types/index.ts`, `src/contexts/AuthContext.tsx`. `src/lib/avatar.ts` needs no change (it reads the active field; backfill becomes account-safe automatically).

**Verification:** `npm run typecheck`; manual flow: set avatar/wallpaper on A → sign out → sign in B (defaults, no leak) → set B's → sign out → sign in A (A's restored).
