# Design: Profile Customization — Custom Avatar & App-Wide Wallpaper

**Date:** 2026-11-19
**Status:** Approved in brainstorm (pending builder check)
**Scope:** BingeTime (Expo SDK 57 / Expo Router / RN 0.86). Android-verified; iOS config-wired but untested (see Constraints).

## Intent / Why

The user simply wants casual, opt-in personalization in the app: the ability to put your own photo as your profile picture, and the ability to set a wallpaper-style photo behind the app's screens, like WhatsApp / Telegram do. Nothing more. This is a "this would be nice" feature, not a response to any incident.

Hard requirement from the user: **the default experience must remain exactly how the app works today.** Every customization is opt-in; unset means current behavior.

## Goals

1. **Custom avatar (pfp):** user picks a photo from the device gallery, positions/zooms it inside a circular crop area (WhatsApp-style — pinch to zoom, drag to position), confirms, and it becomes the avatar on the Profile tab. A "Remove photo" option restores the current default (cast-headshot / initials logic in `app/(tabs)/profile/index.tsx`, unchanged).
2. **App-wide wallpaper:** user picks one photo from the gallery and it is pinned **fixed/stationary** behind the main app screens — the image never scrolls; the content scrolls over it. Like the chat-background in WhatsApp/Telegram. Not applied to the Login/Register and Onboarding screens.
3. **Wallpaper editor:** at setup time (and adjustable afterwards in Settings), the user can:
   - adjust **blur** intensity (slider)
   - adjust **dim/darken** intensity (slider) so content stays readable
   - toggle the wallpaper on/off without losing the chosen photo
   - remove the wallpaper and revert to the flat theme background
4. **Local-only storage.** Files are copied into the app's document directory; settings (path + slider values + enabled flag) persist in the existing Zustand `bingetime-settings` store (MMKV). No Supabase schema changes, no cloud sync.

## Non-goals / Anti-goals

- No per-screen wallpapers, no multiple wallpapers, no preset/stock background catalog.
- No cloud sync of pfp/wallpaper (Supabase Storage untouched).
- No new dependencies beyond the required native packages (see below).
- No changes to the auth/onboarding screens.
- No new tab or top-level navigation entry for this.
- Not a redesign of the Profile tab.
- On web, the feature is hidden/inert (gallery picker is a native concern here).

## Constraints

- **New native build is required.** The app currently has none of these installed:
  - `expo-image-picker` (gallery access + platform permission strings)
  - `expo-image-manipulator` (crop/resize avatar and downscale wallpaper)
  - `expo-file-system` (copy picked images into `documentDirectory`, delete on remove)
  - `expo-blur` (live blur slider over the wallpaper via `BlurView`)
  These contain native code and cannot be shipped via `expo-updates` OTA. Plan: **one new EAS build** (`eas build --profile …` with the Android APK profile already in `eas.json`) carrying these four packages (use `npx expo install` so versions match SDK 57), installed on the user's Android device, then JS-only changes afterwards can go OTA.
- **Release safety (builder-flagged):** `runtimeVersion` follows the app version (`1.0.0`). This feature MUST ship with a version bump (→ `1.1.0`) so the new runtime is separated from old 1.0.0 binaries; OTA of this JS to 1.0.0 binaries would crash them (missing native modules). Sequencing: bump version in the same change, merge feature code only once the new binary is cut, hold OTA until users are on 1.1.0.
- **iOS is out of scope for verification.** Android-verified only; `app.config.ts` iOS wiring stays untouched (it is already wired), but no iOS EAS profile/credentials work is done for this feature. iOS behavior of BlurView/permissions is untested by default.
- Existing conventions hold: plain `StyleSheet.create` styling, `useTheme()` tokens (`src/theme.ts` / `src/themes/`), Zustand selectors, `expo-image` for display, dark-first palette (`surface #15121b`, `primary #d0bcff`), no Tailwind.
- No migrations in `supabase/migrations/`.
- Expo config is `app.config.ts` (CNG — native folders gitignored). iOS `NSPhotoLibraryUsageDescription` and the Expo image-picker config plugin must be wired there; Android permissions are auto-added by the config plugin.
- Screens paint their opaque containers with mixed tokens, not uniformly `colors.background`: Shows/Movies tabs, detail screens, `all-shows`/`all-movies`, favorites, `person/[id]` and `src/components/CollectionBrowser.tsx` paint `colors.surface`; `discover/trending.tsx` paints `surfaceDim`; `StatSkeleton.tsx` paints `colors.background`; auth screens, `onboarding.tsx` and hardcoded `(auth)/_layout` self-paint opaque and must NOT be made transparent. The transparency sweep below must cover all main-app opaque full-screen roots (including skeletons), not just `colors.background` sites.
- `.superpowers/` is already in `.gitignore` (added 2026-11-19).

## The design

### 1. Settings & state (my call, reviewed in brainstorm)

Extend the existing persisted store (`src/stores/appStore.ts`, persist key `bingetime-settings`) with:

- `customAvatarUri: string | null` (default `null`)
- `setCustomAvatarUri(uri: string | null)`
- `wallpaper: { uri: string; blur: number; dim: number; enabled: boolean } | null` (default `null`)
- `setWallpaper(wp)` / `updateWallpaper(partial)` / `removeWallpaper()`
- `clearWallpaper()` deletes the copied file and sets `wallpaper: null`

Zustand persist already merges persisted state over defaults, so new keys need no migration (persist version stays 1). All customization data is **device-local**.

### 2. Shared file handling (my call)

- New module `src/lib/customization.ts` (or similar): pick → copy into `FileSystem.documentDirectory + 'customizations/avatar-<timestamp>.jpg'` / `'customizations/wallpaper-<timestamp>.jpg'`, downscale wallpaper to max ~1440px wide (keeps memory reasonable, BlurView does the rest), delete stale copies on replace/remove.
- If the file is missing on launch (e.g. app reinstall), the UI silently falls back to defaults rather than crashing.

### 3. Avatar (pfp)

- **Picker flow:** `ImagePicker.launchImageLibraryAsync` with `mediaTypes: 'images'`, `allowsEditing: false` (we do our own crop), `quality: 0.8`.
- **Crop UI:** a full-screen modal/screen (WhatsApp-style): image rendered in a square crop window with a circular mask (border ring, dimmed outside), **pinch-to-zoom + pan** (reanimated 4.5 + gesture-handler, already in the app), confirm/cancel. On confirm, compute the visible circle in image coordinates and crop via `expo-image-manipulator` to a square, resize to 512×512.
- **Entry points:** (a) tapping the avatar in the Profile header opens the sheet/flow (with Remove option), and (b) a "Profile picture" row in `app/profile/settings.tsx` (Change / Remove). My call to include both; the settings row is the canonical place.
- **Display:** `app/(tabs)/profile/index.tsx` — if `customAvatarUri` is set, render it (expo-image, `contentFit="cover"`) in the `avatarContainer` circle; otherwise keep the existing code path (cast headshot → initials) completely untouched.
- **Remove:** deletes the copied file, clears `customAvatarUri`; fallback logic resumes.

### 4. Wallpaper

- **Renderer:** a new `<AppWallpaper />` (e.g. `src/components/AppWallpaper.tsx`) rendered **absolutely, full-screen, behind everything**:
  1. `expo-image` full-bleed (`contentFit="cover"`), `source={{ uri }}`
  2. `expo-blur` `BlurView` with `intensity={wallpaper.blur}` (0–100)
  3. black overlay with opacity = `wallpaper.dim` (0–1, sane default ~0.45)
- **Mount point & transparency:** mounted once in the root layout (`app/_layout.tsx`) behind the `Stack`, only on main-app routes — not `(auth)` and not `onboarding`. When a wallpaper is active, `Stack`'s `contentStyle.backgroundColor` is set to `'transparent'` and **every opaque full-screen root of main-app screens** uses `'transparent'` while the wallpaper is active (not only `colors.background` roots — see constraints for the token sweep). When inactive, everything stays opaque exactly as today. **Chrome (top app bars + bottom tab bar) stays solid** (`surfaceContainer`) in both states — user decision, 2026-11-19. Cards, list items and carousels keep their current solid surfaces — the photo shows only in gaps/padding and scroll content areas between chrome.
- **The image never scrolls.** Content scrolls over the pinned image — no parallax, no transform math in scroll handlers. Fixed size, `absoluteFill`.
- **Picker flow:** same gallery picker; after picking, downscale to ≤1440px and open the setup screen: live preview of the screen behind sample UI (or simple preview area), **Blur** slider and **Dim** slider, plus Save / Cancel. Reuses for editing later from Settings.
- **Settings UI (`app/profile/settings.tsx`, new "Personalization" section):** "Background" row with a small thumbnail; toggle **On/Off**; rows for **Blur** and **Dim** sliders (shown when a wallpaper exists); **Change background**; **Remove background**. Toggling off keeps the file/settings so it can be re-enabled instantly.
- **Toasts** (`react-native-toast-message` already present) confirm set/remove actions.

### 5. What stays exactly the same

- Login/Register, Onboarding: no wallpaper, no custom avatar references (auth has no profile).
- Default profile avatar logic (cast headshot / initials) — untouched fallback.
- Theme system, color tokens, all list/card surfaces.
- No new screens in the navigator except the crop/editor UI can be a modal stack screen or inline modal — builder's call, but prefer inline modal to avoid navigator churn.

### 6. Performance

- Wallpaper is one local `expo-image` (disk) + `BlurView` — no network, no per-scroll work. Scroll handlers untouched.
- `BlurView` intensity slider re-renders only the wallpaper layer, not list content.
- Avatar memoized like existing cards; `cachePolicy="disk"` / file URI.

### 7. Web

`Platform.OS === 'web'` → hide the Personalization rows (or disable with a short note). Do not attempt File API wiring.

### 8. Out of scope / later (additive, not planned)

- Per-screen wallpaper choice, blur-free "originals only" mode, preset background catalog, cloud sync, wallpaper for auth screens.

## Calls made by the builder/designer (review these)

1. Wallpaper is **app-wide only** (no per-screen choice) — per the user's "keep it simple" answer.
2. Auth + onboarding are **excluded** from the wallpaper.
3. Chrome (top app bars + bottom tab bar) **stays solid** when the wallpaper is active — user decision, 2026-11-19.
3a. "App-wide" includes main-app roots painting `surface`/`surfaceDim`/skeletons — not just `colors.background` sites — user goal 2 is honored literally; only auth/onboarding and chrome exempt. (my call, 2026-11-19)
3b. Release: bump app version to **1.1.0** with this feature and hold OTA until the new binary ships; never publish this JS to 1.0.0 runtime. (my call, 2026-11-19)
3c. **iOS out of scope for verification** — Android-verified only. (user, 2026-11-19)
3d. Native build is cut via **EAS** (Android APK profile already in `eas.json`) and verified on the user's Android device. (user, 2026-11-19)
4. Dim slider range 0–1 (default ~0.45), blur slider 0–100 (default ~25) — exact ranges/defaults are builder's call.
5. Settings is the canonical place for both features; tapping the Profile avatar is a convenience shortcut (remove this if it bloats the profile screen).
6. Zustand persist version stays **1** (new keys merge onto defaults).
7. `expo-blur` preferred over pre-blurring via manipulator (live slider needs real-time blur).
8. `.superpowers/` already in `.gitignore` — done 2026-11-19.
9. Wallpaper file downscaled to ≤1440px wide on copy.

## Open for the builder

- Exact crop-geometry math (circle mask ↔ manipulator crop rect).
- Whether the editor preview shows actual app UI behind it or a static mock (preview simplicity > fidelity).
- Slider component: hand-rolled reanimated slider or existing pattern — check `app/profile/settings.tsx` for anything reusable first.
