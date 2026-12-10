# Profile Customization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Opt-in custom avatar (WhatsApp-style circular crop from gallery) and an app-wide pinned wallpaper with blur/dim sliders (Telegram-style), for main app screens, local-only storage.

**Architecture:** One pinned `expo-image` + `expo-blur` layer rendered behind the root `Stack`, enabled only when the user has opted in; every main-app screen's opaque root becomes conditional `'transparent'`. Avatar/wallpaper files are copied to `documentDirectory`; settings live in the existing persisted Zustand store. Defaults unchanged when unset.

**Tech Stack:** Expo SDK 57, `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-blur`, existing reanimated 4.5 + gesture-handler, expo-image, Zustand v5 (MMKV), plain StyleSheet.

**Spec:** `docs/superpowers/specs/2026-11-19-profile-customization-design.md` — read it first; it is the source of truth for *what* to build.

**Repo reality:** no test runner is configured (`package.json` has no test script; `npm run typecheck` is the only automated gate). Do **not** invent a Jest suite. Every task's final gate is `npm run typecheck` + the on-device checks listed in the task, plus commit. Native build/verification happens once, in Task 8.

## Global Constraints

- Default experience must be pixel-identical to today's app when the user has set nothing.
- Wallpaper and avatar are **device-local only** — no Supabase schema/storage changes.
- Wallpaper is pinned/fixed — never moves on scroll. Auth (`(auth)` group, hardcoded `#0f0f1a` layout) and `onboarding.tsx` are **never** transparent and never get the wallpaper.
- Chrome (top app bars, bottom tab bar, `surfaceContainer` surfaces) **stays solid** even with wallpaper enabled.
- Chrome stays on current tokens; the transparency sweep covers only full-screen root containers (and skeletons), including those painted with `surface`/`surfaceDim`, not just `colors.background`.
- `.superpowers/` already in `.gitignore` — do not re-add.
- Zustand persist key `bingetime-settings`, version stays **1**; new keys must merge onto defaults (no `migrate` rewrite).
- `AppSettings` in `src/types/index.ts` must be extended by hand to match the store.
- App version bumps **1.0.0 → 1.1.0** in `app.config.ts` (runtimeVersion follows appVersion). **Never publish OTA for this feature to 1.0.0 binaries.** OTA only after 1.1.0 binary is on users' devices.
- `expo-blur` for live blur (not manipulator pre-blur).
- Styling is plain `StyleSheet.create` + `useTheme()`; dark-first; no Tailwind.
- Run `npm run typecheck` after every task; it must pass clean before commit.
- iOS: do not add EAS iOS profiles/credentials; iOS untested is accepted.

## Review Focus

- **Missing/corrupt persisted file** (user deletes app data file externally, or file path rots after reinstall): image must silently fall back to defaults; no crash, no blank screen. → Task 2 owns the file module; its failure-path test is to delete a copied file and confirm fallbacks.
- **Crop geometry mismatch** (circle mask maps to wrong crop rect): avatar must look centered/correct at 512px, not cropped off-center or zoomed wrongly. → Task 5 verification on device.
- **Wallpaper visible on auth/onboarding or behind chrome**: must never happen; grep sweep + device check proves it. → Task 3/4.
- **OLED-black vs `transparent` leakage** (a flipped `backgroundColor` shows iOS white/over-image artifacts): every swept screen renders correctly when wallpaper enabled. → Task 4 verification list.
- **App 1.0.0 binary receiving this JS via OTA** (import of `expo-blur` crashes): the version bump in Task 1 is the pin; Task 8 documents hold-OTA-until-rollout. → Task 1/8.

---

### Task 1: Dependencies, config, version bump

**Files:**
- Modify: `package.json`, `app.config.ts`

- [ ] **Step 1: Install matching-SDK packages**

```bash
npx expo install expo-image-picker expo-image-manipulator expo-file-system expo-blur
```

Expected: the four packages appear in `dependencies` with `~57.x` versions.

- [ ] **Step 2: Add the image-picker config plugin + bump version in `app.config.ts`**

In `plugins`, append `['expo-image-picker', { photosPermission: 'BingeTime needs access to your photos to set your profile picture and background.' }]`. Change `version: '1.0.0'` → `version: '1.1.0'`. (runtimeVersion policy is `appVersion` — no other change needed; auth screens/onboarding stay behind `(auth)` and are untouched.)

- [ ] **Step 3: Typecheck + commit**

```bash
npm run typecheck
git add package.json package-lock.json app.config.ts
git commit -m "chore: add native customization deps, bump app to 1.1.0"
```

Note: `npm install` output dirtying lockfile is expected.

---

### Task 2: State, types & file persistence module

**Files:**
- Create: `src/lib/customization.ts`
- Modify: `src/types/index.ts:1-40` (the `AppSettings` interface), `src/stores/appStore.ts:1-59`

**Interfaces:**
- Produces:
  - `src/types/index.ts`: `export interface WallpaperSettings { uri: string; blur: number; dim: number; enabled: boolean }` and `AppSettings` gains `customAvatarUri: string | null` and `wallpaper: WallpaperSettings | null`.
  - `src/stores/appStore.ts`: `useAppStore` state gains `customAvatarUri: null`, `wallpaper: null`, `setCustomAvatarUri(uri: string | null)`, `setWallpaper(wp: WallpaperSettings)`, `updateWallpaper(partial: Partial<WallpaperSettings>)`, `removeWallpaper()` (deletes nothing — file deletion is the caller's job via `customization.ts`), plus `export const selectWallpaperActive = (s: AppState) => !!s.wallpaper?.enabled`.
  - `src/lib/customization.ts`:
    - `persistImage(sourceUri: string, kind: 'avatar' | 'wallpaper', maxWidth: number): Promise<string>` — copy/downscale into `documentDirectory + 'customizations/'`, return absolute file URI. Avatar passed source unmodified (maxWidth 512); wallpaper downscaled to ≤1440px wide.
    - `deleteCustomizationFile(uri: string | null | undefined): Promise<void>` — best-effort delete; never throws (checks existence first).
    - `customizationFileExists(uri: string | null | undefined): Promise<boolean>`

- [ ] **Step 1: Write the types**

Add to `src/types/index.ts` (near `AppSettings`):

```ts
export interface WallpaperSettings {
  uri: string
  blur: number  // 0–100, live expo-blur intensity (default 25)
  dim: number   // 0–1 overlay opacity (default 0.45)
  enabled: boolean
}
```

and extend `AppSettings` with `customAvatarUri: string | null` and `wallpaper: WallpaperSettings | null`.

- [ ] **Step 2: Write `src/lib/customization.ts`**

Use `expo-file-system` legacy API (`import * as FileSystem from 'expo-file-system/legacy'` — SDK 54+ splits the API; adjust import to whatever the installed version exposes, checking its types with `node_modules/expo-file-system/build` if needed). Sketch of the required behavior:

```ts
const DIR = FileSystem.documentDirectory + 'customizations/'
export async function persistImage(sourceUri: string, kind: 'avatar' | 'wallpaper', maxWidth: number): Promise<string> {
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true })
  const resized = await ImageManipulator.manipulateAsync(sourceUri, [{ resize: { width: Math.min(maxWidth, Number.MAX_SAFE_INTEGER) } }], { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG })
  const dest = `${DIR}${kind}-${Date.now()}.jpg`
  await FileSystem.copyAsync({ from: resized.uri, to: dest })
  return dest
}
```

For the avatar path the caller passes `maxWidth: 512`; for wallpaper `1440`. Only downscale when source is wider than `maxWidth` — manipulator resize of smaller width upscaling would blur; use `width: maxWidth` always is acceptable (avatars always get 512, wallpaper accepts mild upscale trade-off) — or measure first and skip resize when narrower; implementer's call, both pass review.

- [ ] **Step 3: Extend `src/stores/appStore.ts`**

Add to `AppState extends AppSettings`: the two new fields (via `AppSettings`) + `setCustomAvatarUri`, `setWallpaper(wp)`, `updateWallpaper(partial)` (merges `{...s.wallpaper, ...partial}`, no-op if null), `removeWallpaper()` (sets `wallpaper: null`), and `export const selectWallpaperActive = (s: AppState) => !!s.wallpaper?.enabled`. Defaults: `customAvatarUri: null`, `wallpaper: null`. Merge behavior is relied on for persist key `bingetime-settings` at version 1 — do not add `migrate`.

- [ ] **Step 4: Failure-path check (file missing)**

Temporarily verify in a dev build or via a throwaway step in Task 8: copied file deleted → app still renders, avatar falls back to default, wallpaper treated as unset (guard reads with `customizationFileExists` at the read site in Task 3/4, or in the store selector — builder picks one; document choice in commit message).

- [ ] **Step 5: Typecheck + commit**

```bash
npm run typecheck
git add src/lib/customization.ts src/types/index.ts src/stores/appStore.ts
git commit -m "feat: customization state, types and file persistence"
```

---

### Task 3: AppWallpaper layer + root Stack transparency

**Files:**
- Create: `src/components/AppWallpaper.tsx`
- Modify: `app/_layout.tsx`

**Interfaces:**
- Consumes: `selectWallpaperActive` from `src/stores/appStore.ts`; `WallpaperSettings` from types.
- Produces: `export default function AppWallpaper(): JSX.Element | null` — null when wallpaper missing/disabled; otherwise absolute-fill stack: `expo-image` (`contentFit="cover"`, local file URI) → `BlurView intensity={blur} tint="dark" style={StyleSheet.absoluteFill}` → `<View style={{opacity: dim, backgroundColor: '#000', ...absoluteFill}} />`. Rendered in `InnerLayout` of `app/_layout.tsx` as first child of the root `GestureHandlerRootView`'s children, behind `<Stack>`.

- [ ] **Step 1: Create `src/components/AppWallpaper.tsx`**

```tsx
export default function AppWallpaper() {
  const wallpaper = useAppStore((s) => s.wallpaper)
  if (!wallpaper?.enabled) return null
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image source={{ uri: wallpaper.uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" />
      <BlurView intensity={wallpaper.blur} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: wallpaper.dim }]} />
    </View>
  )
}
```

- [ ] **Step 2: Mount in `InnerLayout` (`app/_layout.tsx`)**

Render `<AppWallpaper />` inside the returned tree (sibling before/behind `<Stack>`), and set `contentStyle: { backgroundColor: wallpaperActive ? 'transparent' : colors.background }` on the Stack via `screenOptions`. `(auth)` and `onboarding` are unaffected because they self-paint opaque. `SystemUI.setBackgroundColorAsync` stays theme-colored. Also guard: if `wallpaper.uri` file missing → render null (use `customizationFileExists` once on mount or rely on expo-image's `onError` to self-reset via a tiny internal state; builder's call).

- [ ] **Step 3: Typecheck + commit**

```bash
npm run typecheck
git add src/components/AppWallpaper.tsx app/_layout.tsx
git commit -m "feat: pinned wallpaper layer behind root Stack"
```

---

### Task 4: Transparency sweep — main-app roots

**Files:**
- Modify (each: replace opaque root container background with conditional transparent):
  `app/(tabs)/shows/index.tsx`, `app/(tabs)/movies/index.tsx`, `app/(tabs)/discover/index.tsx`, `app/(tabs)/profile/index.tsx`, `app/show/[id].tsx`, `app/movie/[id].tsx`, `app/all-shows.tsx`, `app/all-movies.tsx`, `app/favorite-shows.tsx`, `app/favorite-movies.tsx`, `app/person/[id]/index.tsx`, `app/person/[id]/credits.tsx`, `app/discover/trending.tsx`, `app/discover/genre.tsx`, `app/discover/network.tsx`, `app/discover/company.tsx`, `app/profile/settings.tsx`, `app/profile/stats.tsx`, `app/index.tsx`, `src/components/CollectionBrowser.tsx`, and any skeleton full-screen roots (e.g. `components/skeletons/StatSkeleton.tsx`, search `SkeletonBlock` and `loading` containers).

- [ ] **Step 1: Sweep pattern (per screen)**

```tsx
const wallpaperActive = useAppStore(selectWallpaperActive)
...
<View style={[styles.container, { paddingTop: insets.top, backgroundColor: wallpaperActive ? 'transparent' : colors.background }]}>
```

Apply the same to roots painting `colors.surface` (the shows/movies/detail/favorites/person screens listed above) and `surfaceDim` (`discover/trending`). **Do not** touch: top app bars (`topAppBar` — stays `colors.surfaceContainer`), tab bar, cards/list items, `PeriodBarChart.tsx` text color, `(auth)/*`, `onboarding.tsx`, `(auth)/_layout.tsx`.

- [ ] **Step 2: Verify the sweep**

```bash
grep -rn "colors.background\|colors.surface\b\|surfaceDim" app src/components | grep -v "surfaceContainer" | grep -v "PeriodBarChart"
```

Every remaining hit must be either a text/border color, a card/skeleton inner surface, or deliberately-kept chrome. Record the list in the commit message if anything was left opaque deliberately.

- [ ] **Step 3: Typecheck + commit**

```bash
npm run typecheck
git add app src/components
git commit -m "feat: make main-app roots transparent when wallpaper active"
```

---

### Task 5: Avatar crop flow (WhatsApp-style)

**Files:**
- Create: `src/components/AvatarCropModal.tsx`, `src/components/AvatarPickerButton.tsx` (or integrate the launch into Profile/Settings handlers)
- Modify: `app/(tabs)/profile/index.tsx` (avatar tap → picker; render custom pfp when set)

**Interfaces:**
- Consumes: `persistImage(uri, 'avatar', 512)` and `deleteCustomizationFile` from `src/lib/customization.ts`; `useAppStore` customAvatarUri setters.
- Produces: `<AvatarCropModal sourceUri={string} onDone={(finalFileUri: string) => void} onCancel={() => void} />` — the single reusable crop editor used by both Profile and Settings entry points.

- [ ] **Step 1: Picking**

Entry handler: `ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: false, quality: 0.8 })`; cancel → no state change.

- [ ] **Step 2: Crop modal**

Full-screen dark modal: image centered; circular "peek" mask (a `View` with `borderRadius: size/2`, `borderWidth: 3`, `overflow: 'hidden'` containing the image) plus surrounding dim (two overlay views or one fullscreen overlay with `borderRadius` cutout via SVG/mask — implementer's call). Pinch (scale 1–4) and pan clamped to circle bounds, via `Gesture.Pinch()` / `Gesture.Pan()` on a reanimated shared value transform. Header row: Cancel / title "Move and zoom" / Confirm (✓).

- [ ] **Step 3: Crop math on confirm**

Map gesture transform back to source-image pixel coords: the manipulator source is the original image; compute the square crop rect of the visible circle (center = image center offset by pan, side = cropSize × imageScale/... ) — i.e. compute the intersection of the circle with the image and crop the largest contained square. Then:

```ts
const cropped = await ImageManipulator.manipulateAsync(sourceUri, [{ crop: { originX, originY, width: side, height: side } }, { resize: { width: 512 } }], { compress: 0.9, format: SaveFormat.JPEG })
const saved = await persistImage(cropped.uri, 'avatar', 512)
setCustomAvatarUri(saved)
```

Exact geometry derivation is implementer's work; verify on device (Review Focus #2).

- [ ] **Step 4: Profile header integration**

In `app/(tabs)/profile/index.tsx`: if `customAvatarUri` is set and the file exists, render `<Image source={{ uri: customAvatarUri }} style={{ width:'100%', height:'100%' }} contentFit="cover" />` in the existing `avatarContainer`; otherwise keep the existing cast-headshot/initials code path **unchanged**. Wrap the `avatarRing` in a `Pressable` that launches pick+crop; add a small badge (e.g. pencil icon overlay, bottom-right of ring, 28px circle) so the affordance is visible. Update comment at the avatar block.

- [ ] **Step 5: Typecheck + commit**

```bash
npm run typecheck
git add src/components/AvatarCropModal.tsx 'app/(tabs)/profile/index.tsx'
git commit -m "feat: WhatsApp-style gallery avatar with circular crop"
```

---

### Task 6: Settings — Personalization section (avatar + wallpaper control)

**Files:**
- Modify: `app/profile/settings.tsx`
- Create: `src/components/SimpleSlider.tsx` (hand-rolled; reanimated or PanResponder — settings has no existing slider; keep it minimal: track + fill + thumb, 0–1 value normalized)

**Interfaces:**
- Consumes: `useAppStore` customization fields; `AvatarCropModal`; `persistImage/deleteCustomizationFile`.

- [ ] **Step 1: New section** (hidden when `Platform.OS === 'web'`): `Personalization`, after existing sections, rows via existing `SettingsRow`/`SettingsToggle` patterns:
  - **Profile picture** row: icon `image-outline`, left thumbnail (40px circle, customAvatarUri or initials fallback), label "Profile picture", right chevron. Press → pick+crop (own instance state for `<AvatarCropModal>`).
  - **Remove photo** row (only when customAvatarUri set): destructive styling, `Alert.alert` confirm → `deleteCustomizationFile(uri)` + `setCustomAvatarUri(null)`.
  - **Background** toggle row: icon `images-outline`, label "Background image", `value={wallpaper?.enabled ?? false}`, `disabled`/dimmed when no wallpaper chosen; toggling on (when wallpaper exists) sets `updateWallpaper({ enabled: true })` — zero-asset-fetch; toggling off keeps the file.
  - **Change background** row (when wallpaper set): pick new image → downscale copy → delete old file → `setWallpaper({ uri, blur: prev.blur, dim: prev.dim, enabled: true })`.
  - **Background blur** slider row (0–100, default 25) and **Background dim** slider row (0–100 mapped to 0–1, default 45) — only shown when wallpaper exists; onChange → `updateWallpaper({ blur })` / `updateWallpaper({ dim: v / 100 })`.
  - **Remove background** row: `Alert.alert` confirm → `deleteCustomizationFile` + `removeWallpaper()`.
- [ ] **Step 2: Toast** on set/remove actions (`Toast.show`, existing pattern usage from elsewhere in the codebase — match how other screens import `react-native-toast-message`).

- [ ] **Step 3: Typecheck + commit**

```bash
npm run typecheck
git add app/profile/settings.tsx src/components/SimpleSlider.tsx
git commit -m "feat: Personalization section in Settings"
```

---

### Task 7: Wallpaper setup flow (pick → live preview → save)

**Files:**
- Modify: `app/profile/settings.tsx` (or own component `src/components/WallpaperSetupModal.tsx` — prefer the component, keeps settings file small)

- [ ] **Step 1**

"Change background" with none set yet (also from a "Set background" row shown when unset): gallery pick → `persistImage(uri, 'wallpaper', 1440)` → open full-screen modal previewing: sample UI behind live wallpaper (BlurView + dim = state), two `SimpleSlider`s (blur, dim), **Save** / **Cancel**. Save → `setWallpaper({ uri, blur, dim, enabled: true })`. Cancel → `deleteCustomizationFile(uri)`, no state change. Show haptics (`hapticLight`) on save.

- [ ] **Step 2: Typecheck + commit**

```bash
npm run typecheck
git add src/components/WallpaperSetupModal.tsx app/profile/settings.tsx
git commit -m "feat: wallpaper pick, live preview and sliders"
```

---

### Task 8: EAS Android build + on-device verification

**Files:** none (build + checks). Do **not** merge to main / publish OTA until this passes.

- [ ] **Step 1: Build**

```bash
eas build --platform android --profile preview
```

Expected: APK artifact; install on the user's Android device. (Development profile would also work; preview isolates from dev DB/settings as production would — user's call, preview recommended.)

- [ ] **Step 2: Verification checklist (device)**

1. Fresh open, nothing set → app looks byte-identical to before the change (spot-check Shows tab, detail page, profile, settings).
2. Set avatar: gallery opens, pinch/zoom/pan clamps correctly, save; profile shows photo in ring; kill app, relaunch — avatar persists.
3. Settings → Personalization: blur/dim sliders live-update; toggle off → instant revert to flat theme, toggle on → photo returns; sliders persist after relaunch.
4. Cancel setup → no file left behind (no dangling customization entries).
5. Wallpaper on: every main-app screen shows the pinned photo (Shows, Movies, Discover, Profile, details, favorites, stats, settings, person, trending) — chrome (tab bar/app bars) stays solid; auth + onboarding stay flat.
6. Remove wallpaper → `/customizations/wallpaper-*` file gone, defaults restored.
7. Photo permission denied → graceful Alert, no crash.
8. **Release gate:** confirm `runtimeVersion` in the built binary is 1.1.0 (`expo-constants` / about row or `eas.json` channel); do **not** publish OTA for 1.0.0; merge feature branch only after (or together with) 1.1.0 rollout.

- [ ] **Step 3: Commit any verification fixes; final typecheck**

```bash
npm run typecheck
```

---

## Spec coverage map

| Spec requirement | Task |
|---|---|
| New native build required, 4 packages, version bump 1.1.0 | 1, 8 |
| Local-only storage, no Supabase | 2 (file module), 6/7 (no network) |
| Pinned wallpaper, app-wide, excludes auth/onboarding, chrome solid | 3, 4 |
| Blur + dim sliders, toggle, remove | 6, 7 |
| WhatsApp-style circular avatar crop, opt-in, fallback unchanged | 5 |
| Settings entry points (canonical + profile shortcut) | 5, 6 |
| Defaults unchanged; fallback on missing file; web hidden | 3/4 (inactive path), 2/4 (file guard), 6 (web guard) |
| iOS untested; Android verified via EAS | 8 |
| Zustand persist v1, AppSettings extended | 2 |
