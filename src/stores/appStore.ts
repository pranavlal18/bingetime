import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { Platform } from 'react-native'
import { mmkvAsyncStorage, mmkvLocalSync } from '@/lib/mmkv'
import type { AppSettings, ViewMode, ThemeKey, AppIconKey } from '@/types'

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
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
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

      setShowsViewMode: (mode) => set({ showsViewMode: mode }),
      setMoviesViewMode: (mode) => set({ moviesViewMode: mode }),
      setTheme: (theme) => set({ theme }),
      setAppIcon: (appIcon) => set({ appIcon }),
      setNotificationsEnabled: (enabled) => set({ notificationsEnabled: enabled }),
      setHapticsEnabled: (enabled) => set({ hapticsEnabled: enabled }),
      setDisplayName: (name) => set({ displayName: name }),
      setStatsPeriod: (period) => set({ statsPeriod: period }),
      setHasRunReleaseDateSync: (done) => set({ hasRunReleaseDateSync: done }),
      setOnboardingPending: (pending) => set({ onboardingPending: pending }),
      setWrappedPromptYear: (year) => set({ wrappedPromptYear: year }),
    }),
    {
      name: 'bingetime-settings',
      version: 1,
      // Sync MMKV on native (no async hydration flicker); async adapter on web
      storage: createJSONStorage(() =>
        Platform.OS === 'web' ? mmkvAsyncStorage : mmkvLocalSync
      ),
      migrate: (persisted, version) => persisted as AppState,
    }
  )
)
