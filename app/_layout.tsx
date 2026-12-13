import { useEffect, useState, useMemo } from 'react'
import { Stack, ThemeProvider as NavigationThemeProvider, DarkTheme } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { StyleSheet, ActivityIndicator, View, Linking, Alert, Text, Platform, AppState } from 'react-native'
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter'
import {
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed'
import { useAuth, AuthProvider } from '@/contexts/AuthContext'
import { KeyboardProvider } from '@/contexts/KeyboardContext'
import { PortalHost, PortalProvider } from '@/contexts/PortalContext'
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'
import AppWallpaper from '@/components/AppWallpaper'
import * as SystemUI from 'expo-system-ui'
import { useSegments, useRouter } from 'expo-router'
import { useNotificationScheduler } from '@/hooks/useNotificationScheduler'
import { useWrappedNotificationScheduler } from '@/hooks/useWrappedNotificationScheduler'
import { useFriendRealtimeAlerts } from '@/hooks/useFriendRealtimeAlerts'
import WrappedPrompt from '@/components/wrapped/WrappedPrompt'
import { OfflineBanner } from '@/components/ui/OfflineBanner'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import Toast from 'react-native-toast-message'
import { queryClient, mmkvPersister } from '@/lib/queryClient'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import * as Updates from 'expo-updates'

// Check if we're in Expo Go (which doesn't support push notifications on Android SDK 53+)
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient
const supportsPushNotifications = Platform.OS !== 'web' && !(isExpoGo && Platform.OS === 'android')

// Only import Notifications if supported
let Notifications: any = null
if (supportsPushNotifications) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Notifications = require('expo-notifications')
}

function SocialRealtimeAlerts() {
  useFriendRealtimeAlerts()
  return null
}

// Inner layout that has access to auth context
function InnerLayout() {
  const { user, loading, session } = useAuth()
  const segments = useSegments()
  const router = useRouter()
  const { themeKey, colors } = useTheme()
  const isLightTheme = themeKey === 'luminescent'
  const onboardingPending = useAppStore((s) => s.onboardingPending)
  const wallpaperActive = useAppStore(selectWallpaperActive)

  // Navigation container theme — React Navigation's default is LIGHT, whose
  // near-white scene background bleeds through any transparent root (wallpaper
  // active). Pin card/background/text to app tokens; background goes transparent
  // when the wallpaper is active so the pinned photo shows through tabs too.
  const navTheme = useMemo(
    () => ({
      ...DarkTheme,
      colors: {
        ...DarkTheme.colors,
        background: wallpaperActive ? 'transparent' : colors.background,
        card: colors.surfaceContainer,
        text: colors.onSurface,
        border: colors.outlineVariant,
      },
    }),
    [wallpaperActive, colors]
  )

  // Paint the native window background with the theme color so OS-level surfaces
  // never flash white during screen transitions (especially Android back-nav).
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background)
  }, [colors.background])

  // Handle auth redirects after initial session loads
  useEffect(() => {
    if (!loading) {
      const inAuthGroup = segments[0] === '(auth)'
      const inTabsGroup = segments[0] === '(tabs)'
      const inOnboarding = segments[0] === 'onboarding'

      if (__DEV__) console.log('🔀 [InnerLayout] Redirect check:', {
        user: user?.email ?? null,
        session: !!session,
        segments: segments[0],
        inAuthGroup,
        inTabsGroup,
        inOnboarding,
      })

      if (user && inAuthGroup) {
        // Post-login: route through the wizard only when it was armed at signup
        const target = onboardingPending ? '/onboarding' : '/(tabs)/shows'
        if (__DEV__) console.log('🔀 [InnerLayout] Redirecting to', target)
        router.replace(target)
      } else if (!user && segments[0] && !inAuthGroup) {
        // Any signed-out surface outside (auth) — tabs, profile/* sub-pages,
        // onboarding, deep links — bounces to login immediately.
        if (__DEV__) console.log('🔀 [InnerLayout] Redirecting to /(auth)/login')
        router.replace('/(auth)/login')
      } else if (user && segments[0] === 'onboarding' && !onboardingPending) {
        // Defensive: wizard not armed → straight to tabs
        if (__DEV__) console.log('🔀 [InnerLayout] Onboarding not armed, redirecting to /(tabs)/shows')
        router.replace('/(tabs)/shows')
      }
    }
  }, [user, loading, segments, router, onboardingPending])

  const [pendingInvite, setPendingInvite] = useState<string | null>(null)
  const [pendingMatchCode, setPendingMatchCode] = useState<string | null>(null)

  // Handle Supabase email verification, friend invite, & Watch Night deep links
  useEffect(() => {
    const handleDeepLink = async (url: string | null) => {
      if (!url) return
      if (__DEV__) console.log('🔗 [InnerLayout] Deep link received:', url)
      if (url.includes('auth/callback')) {
        if (__DEV__) console.log('🔗 [InnerLayout] Auth callback detected, waiting for session...')
        return
      }
      const inviteMatch = url.match(/bingetime:\/\/invite\/([a-zA-Z0-9_]+)/i)
      if (inviteMatch?.[1]) {
        setPendingInvite(inviteMatch[1])
        return
      }
      const roomMatch = url.match(/bingetime:\/\/match\/([a-zA-Z0-9]+)/i)
      if (roomMatch?.[1]) {
        setPendingMatchCode(roomMatch[1].toUpperCase())
      }
    }

    Linking.getInitialURL().then(handleDeepLink).catch(err => console.error('🔗 [InnerLayout] Initial deep link failed:', err))

    const subscription = Linking.addEventListener('url', ({ url }) => handleDeepLink(url))
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (pendingInvite && user && !loading) {
      const target = pendingInvite
      setPendingInvite(null)
      router.push({ pathname: '/friends', params: { invite: target } } as any)
    } else if (pendingMatchCode && user && !loading) {
      const code = pendingMatchCode
      setPendingMatchCode(null)
      router.push({ pathname: '/watch-night', params: { code } } as any)
    }
  }, [pendingInvite, pendingMatchCode, user, loading, router])

  // Navigate to show when user taps a notification (only if notifications supported)
  useEffect(() => {
    if (!supportsPushNotifications || !Notifications) return

    const sub = Notifications.addNotificationResponseReceivedListener(
      (response: any) => {
        const { showId, showName, screen } = response.notification.request.content.data ?? {}
        if (screen === 'wrapped') {
          router.push('/profile/wrapped')
        } else if (showId) {
          router.push(`/show/${showId}`)
        }
      }
    )
    return () => sub.remove()
  }, [router])

  // Check & fetch EAS OTA updates on startup and foreground so users don't
  // stay on a stale cached bundle after an OTA publish.
  useEffect(() => {
    if (__DEV__ || Platform.OS === 'web' || !Updates.isEnabled) return
    let mounted = true
    let inFlight = false

    const checkAndFetch = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const check = await Updates.checkForUpdateAsync()
        if (check.isAvailable) {
          const result = await Updates.fetchUpdateAsync()
          if (result.isNew && mounted) {
            Toast.show({
              type: 'info',
              text1: 'Update ready',
              text2: 'Tap here to reload and apply the latest BingeTime update.',
              visibilityTime: 10000,
              onPress: () => {
                Updates.reloadAsync().catch(() => {})
              },
            })
          }
        }
      } catch {
        // Ignore offline / transient update check failures
      } finally {
        inFlight = false
      }
    }

    checkAndFetch()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkAndFetch()
    })
    return () => {
      mounted = false
      sub.remove()
    }
  }, [])

  // Notification scheduler component (must be inside QueryClientProvider)
  function NotificationScheduler() {
    useNotificationScheduler()
    useWrappedNotificationScheduler()
    return null
  }

  if (loading) {
    if (__DEV__) console.log('⏳ [InnerLayout] Loading...')
    return (
      <GestureHandlerRootView style={styles.root}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={themeKey !== 'luminescent' ? '#d0bcff' : '#6750a4'} />
        </View>
      </GestureHandlerRootView>
    )
  }

  if (__DEV__) console.log('✅ [InnerLayout] Rendering Stack:', { user: user?.email ?? null, segments: segments[0] })

  return (
    <NavigationThemeProvider value={navTheme}>
      <GestureHandlerRootView style={styles.root}>
        {/* Pinned wallpaper - behind everything, only rendered when the user set one */}
        <AppWallpaper />
        <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister: mmkvPersister,
          maxAge: 1000 * 60 * 60 * 24 * 7,
          dehydrateOptions: {
            shouldDehydrateQuery: (query) => {
              if (query.state.status === 'pending') return false
              const key = query.queryKey as unknown[]
              const head = Array.isArray(key) ? (key[0] as string) : String(key)
              // Allow tmdb show-basic + season-details (small, ~2KB each) for reliable Watch Next
              if (head === 'tmdb') {
                const sub = Array.isArray(key) ? (key[1] as string) : ''
                return sub === 'show-basic' || sub === 'season-details'
              }
              // Allow slim shows list (projected), and small profile/stats
              if (head === 'shows') {
                // persist list + continueWatching + favorites etc. — slim projection keeps size <400KB
                // detail pages are larger but limited to last viewed; allow with gc 7d
                return true
              }
              if (head === 'movies') return true
              if (head === 'profile' || head === 'stats') return true
              // Exclude heavy / volatile: upcoming (derived from tmdb live), episodes full, discover search
              return !['upcoming', 'episodes', 'discover'].includes(head)
            },
          },
        }}
      >
        <StatusBar style={isLightTheme ? 'dark' : 'light'} />
        {supportsPushNotifications && <NotificationScheduler />}
        {user ? <SocialRealtimeAlerts /> : null}
        <Stack
          screenOptions={{
            headerShown: false,
            // Theme-colored scene container — prevents white flash during slide transitions
            contentStyle: { backgroundColor: wallpaperActive ? 'transparent' : colors.background },
          }}
        >
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="show/[id]"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="movie/[id]"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="discover/trending"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="discover/network"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="discover/company"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="all-shows"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="all-movies"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="favorite-shows"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="favorite-movies"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="person/[id]"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="person/[id]/credits"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="profile/settings"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="profile/wrapped"
            options={{ animation: 'fade' }}
          />
          <Stack.Screen
            name="profile/wrapped-stats"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="friends/index"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="friends/[id]"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="friends/inbox"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="friends/blend"
            options={{ animation: 'fade' }}
          />
          <Stack.Screen
            name="lists/index"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="lists/[id]"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="chats/index"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="chats/[id]"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="watch-night/index"
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="onboarding"
            options={{ animation: 'slide_from_right', gestureEnabled: false }}
          />
        </Stack>
        <PortalHost />
        <Toast />
        {user && segments[0] === '(tabs)' ? <WrappedPrompt /> : null}
      </PersistQueryClientProvider>
      </GestureHandlerRootView>
    </NavigationThemeProvider>
  )
}

function EnvGuard({ children }: { children: React.ReactNode }) {
  const [missing, setMissing] = useState<string[] | null>(null)

  useEffect(() => {
    const extra = Constants.expoConfig?.extra
    const missingVars: string[] = []

    // Use static references so Babel can inline EXPO_PUBLIC_* at build time
    if (!extra?.supabaseUrl && !process.env.EXPO_PUBLIC_SUPABASE_URL) {
      missingVars.push('Supabase URL')
    }
    if (!extra?.supabaseAnonKey && !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
      missingVars.push('Supabase Anon Key')
    }
    if (!extra?.tmdbApiKey && !process.env.EXPO_PUBLIC_TMDB_API_KEY) {
      missingVars.push('TMDb API Key')
    }

    if (missingVars.length > 0) {
      setMissing(missingVars)
      if (__DEV__) {
        Alert.alert(
          'Missing Environment Variables',
          `Required env vars not set:\n${missingVars.map((v) => `• ${v}`).join('\n')}\n\nCheck your .env file.`
        )
      }
    }
  }, [])

  if (missing && missing.length > 0) {
    return (
      <View style={[styles.root, styles.loadingContainer]}>
        <Text style={{ color: 'red', fontWeight: 'bold' }}>Configuration Error</Text>
        <Text style={{ color: 'red' }}>Missing: {missing.join(', ')}</Text>
      </View>
    )
  }

  return <>{children}</>
}

export default function RootLayout() {
  // Load Inter before rendering any screen — typography tokens reference
  // fontFamily:'Inter' and system-font fallback causes metric shifts/clipping.
  //
  // NEVER gate startup on fonts alone (see 38fee36 "Anton font gate" blank
  // screen): if a font errors or stalls, proceed anyway after error/timeout
  // with system-font fallback rather than holding a blank screen forever.
  // This gate's blank #15121b view is what users saw after tapping the OTA
  // "Update ready" toast when first-load font settling was slow.
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    BarlowCondensed_700Bold,
    BarlowCondensed_800ExtraBold,
  })
  const [fontTimedOut, setFontTimedOut] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setFontTimedOut(true), 2500)
    return () => clearTimeout(t)
  }, [])
  const fontsReady = fontsLoaded || !!fontError || fontTimedOut

  return (
    <GestureHandlerRootView style={styles.root}>
      <EnvGuard>
        {fontsReady ? (
          <AuthProvider>
            <ThemeProvider>
              <KeyboardProvider>
                <PortalProvider>
                  <ErrorBoundary>
                    {/* Inside ThemeProvider so the banner can use theme tokens */}
                    <OfflineBanner />
                    <InnerLayout />
                  </ErrorBoundary>
                </PortalProvider>
              </KeyboardProvider>
            </ThemeProvider>
          </AuthProvider>
        ) : (
          // Splash handoff while fonts load — spinner included so a slow
          // first load after an OTA reload never reads as a hung blank screen.
          <View style={[styles.root, styles.splashBackground, styles.loadingContainer]}>
            <ActivityIndicator size="large" color="#d0bcff" />
          </View>
        )}
      </EnvGuard>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splashBackground: {
    backgroundColor: '#15121b', // cinematic-dark surfaceDim — matches native splash
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
})