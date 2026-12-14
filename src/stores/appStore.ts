import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { Platform } from 'react-native'
import { mmkvAsyncStorage, mmkvLocalSync } from '@/lib/mmkv'
import type {
  AppSettings,
  ViewMode,
  ThemeKey,
  AppIconKey,
  WallpaperSettings,
  AccountCustomization,
} from '@/types'

const blankAccount = (): AccountCustomization => ({
  customAvatarUri: null,
  wallpaper: null,
  displayName: null,
})

/** Writes a customization patch to both the active view and its owner's record. */
function patchAccount(
  state: AppState,
  patch: Partial<AccountCustomization>
): Partial<AppState> {
  const uid = state.activeUserId
  if (!uid) return patch
  const current = state.profilesById[uid] ?? blankAccount()
  return {
    ...patch,
    profilesById: { ...state.profilesById, [uid]: { ...current, ...patch } },
  }
}

interface AppState extends AppSettings {
  setShowsViewMode: (mode: ViewMode) => void
  setMoviesViewMode: (mode: ViewMode) => void
  setTheme: (theme: ThemeKey) => void
  setAppIcon: (icon: AppIconKey) => void
  notificationsEnabled: boolean
  setNotificationsEnabled: (enabled: boolean) => void
  hapticsEnabled: boolean
  setHapticsEnabled: (enabled: boolean) => void
  displayName: string | null
  setDisplayName: (name: string | null) => void
  statsPeriod: 'week' | 'month'
  setStatsPeriod: (period: 'week' | 'month') => void
  hasRunReleaseDateSync: boolean
  setHasRunReleaseDateSync: (done: boolean) => void
  onboardingPending: boolean
  setOnboardingPending: (pending: boolean) => void
  wrappedPromptYear: number | null
  setWrappedPromptYear: (year: number | null) => void
  setCustomAvatarUri: (uri: string | null) => void
  setWallpaper: (wp: WallpaperSettings) => void
  updateWallpaper: (partial: Partial<WallpaperSettings>) => void
  removeWallpaper: () => void
  /** Device-local customization records, keyed by Supabase user id. */
  activeUserId: string | null
  profilesById: Record<string, AccountCustomization>
  /** Legacy values from single-account installs, claimed on first login. */
  pendingLegacy: AccountCustomization | null
  activateAccount: (userId: string | null) => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Defaults
      showsViewMode: 'poster-grid',
      moviesViewMode: 'poster-grid',
      theme: 'cinematic-dark',
      appIcon: 'kinetic-light',
      notificationsEnabled: false,
      hapticsEnabled: true,
      displayName: null,
      statsPeriod: 'week',
      hasRunReleaseDateSync: false,
      onboardingPending: false,
      wrappedPromptYear: null,
      customAvatarUri: null,
      wallpaper: null,
      activeUserId: null,
      profilesById: {},
      pendingLegacy: null,

      setShowsViewMode: (mode) => set({ showsViewMode: mode }),
      setMoviesViewMode: (mode) => set({ moviesViewMode: mode }),
      setTheme: (theme) => set({ theme }),
      setAppIcon: (appIcon) => set({ appIcon }),
      setNotificationsEnabled: (enabled) => set({ notificationsEnabled: enabled }),
      setHapticsEnabled: (enabled) => set({ hapticsEnabled: enabled }),
      setDisplayName: (name) => set((s) => patchAccount(s, { displayName: name })),
      setStatsPeriod: (period) => set({ statsPeriod: period }),
      setHasRunReleaseDateSync: (done) => set({ hasRunReleaseDateSync: done }),
      setOnboardingPending: (pending) => set({ onboardingPending: pending }),
      setWrappedPromptYear: (year) => set({ wrappedPromptYear: year }),
      setCustomAvatarUri: (uri) => set((s) => patchAccount(s, { customAvatarUri: uri })),
      setWallpaper: (wp) => set((s) => patchAccount(s, { wallpaper: wp })),
      updateWallpaper: (partial) =>
        set((s) =>
          s.wallpaper ? patchAccount(s, { wallpaper: { ...s.wallpaper, ...partial } }) : {}
        ),
      removeWallpaper: () => set((s) => patchAccount(s, { wallpaper: null })),

      activateAccount: (userId) => {
        const s = get()
        if (userId === s.activeUserId) return
        if (!userId) {
          set({ activeUserId: null, customAvatarUri: null, wallpaper: null, displayName: null })
          return
        }
        let profilesById = s.profilesById
        let pendingLegacy = s.pendingLegacy
        if (!profilesById[userId] && pendingLegacy) {
          profilesById = { ...profilesById, [userId]: pendingLegacy }
          pendingLegacy = null
        }
        const account = profilesById[userId] ?? blankAccount()
        set({
          activeUserId: userId,
          profilesById,
          pendingLegacy,
          customAvatarUri: account.customAvatarUri,
          wallpaper: account.wallpaper,
          displayName: account.displayName,
        })
      },
    }),
    {
      name: 'bingetime-settings',
      version: 2,
      // Sync MMKV on native (no async hydration flicker); async adapter on web
      storage: createJSONStorage(() =>
        Platform.OS === 'web' ? mmkvAsyncStorage : mmkvLocalSync
      ),
      migrate: (persisted, version) => {
        const prev = (persisted ?? {}) as AppState
        if (version >= 2) return prev
        // v1 stored these globally. Hand them to the first account that logs
        // in after upgrade so an existing single-account install loses nothing.
        const legacy: AccountCustomization = {
          customAvatarUri: prev.customAvatarUri ?? null,
          wallpaper: prev.wallpaper ?? null,
          displayName: prev.displayName ?? null,
        }
        const hasLegacy = !!(
          legacy.customAvatarUri ||
          legacy.wallpaper ||
          legacy.displayName
        )
        return {
          ...prev,
          activeUserId: null,
          profilesById: {},
          pendingLegacy: hasLegacy ? legacy : null,
          customAvatarUri: null,
          wallpaper: null,
          displayName: null,
        }
      },
    }
  )
)

// Enabled-wallpaper selector - safe to call anywhere, returns false when unset
export const selectWallpaperActive = (s: AppState) => !!s.wallpaper?.enabled
