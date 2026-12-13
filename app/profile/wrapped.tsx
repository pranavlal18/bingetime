// ─── Wrapped — yearly recap deck route ───

import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@/contexts/ThemeContext'
import { useWrappedStats } from '@/lib/queries/wrapped'
import { wrappedYearFor } from '@/lib/wrapped/logic'
import WrappedDeck from '@/components/wrapped/WrappedDeck'
import SkeletonBlock from '@/components/skeletons/SkeletonBlock'
import { hapticLight } from '@/utils/haptics'
import { WRAPPED_COLORS } from '@/theme/wrappedTokens'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function WrappedScreen() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const insets = useSafeAreaInsets()
  const year = wrappedYearFor()
  const { data, isLoading, isError, refetch } = useWrappedStats(year)
  const { data: prevData } = useWrappedStats(
    year - 1,
    !!data && data.totals.total_seconds > 0,
  )

  const close = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/(tabs)/profile')
  }

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: WRAPPED_COLORS.bg, paddingTop: insets.top + 24 }]}>
        <StatusBar style="light" />
        <SkeletonBlock width={260} height={40} borderRadius={24} style={{ marginBottom: 16 }} />
        <SkeletonBlock width={200} height={20} borderRadius={10} style={{ marginBottom: 16 }} />
        <SkeletonBlock width={240} height={320} borderRadius={24} />
      </View>
    )
  }

  if (isError || !data) {
    return (
      <View style={[styles.center, { backgroundColor: wallpaperActive ? 'transparent' : colors.background, paddingTop: insets.top }]}>
        <Pressable
          onPress={() => {
            hapticLight()
            close()
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close Wrapped"
          style={[styles.closeBtn, { top: insets.top + 12 }]}
        >
          <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
        </Pressable>
        <Ionicons name="alert-circle-outline" size={56} color={colors.error} />
        <Text style={[styles.title, { color: colors.onSurface }]}>{`Couldn't load your ${year} Wrapped.`}</Text>
        <Text style={[styles.sub, { color: colors.onSurfaceVariant }]}>
          Check your connection and try again.
        </Text>
        <Pressable
          onPress={() => {
            hapticLight()
            refetch()
          }}
          accessibilityRole="button"
          accessibilityLabel="Retry loading Wrapped"
          style={({ pressed }) => [
            styles.cta,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.ctaText, { color: colors.onPrimary }]}>Try again</Text>
        </Pressable>
      </View>
    )
  }

  if (data.totals.total_seconds === 0) {
    return (
      <View style={[styles.center, { backgroundColor: wallpaperActive ? 'transparent' : colors.background, paddingTop: insets.top }]}>
        <Pressable
          onPress={() => {
            hapticLight()
            close()
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close Wrapped"
          style={[styles.closeBtn, { top: insets.top + 12 }]}
        >
          <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
        </Pressable>
        <Ionicons name="film-outline" size={56} color={colors.primary} />
        <Text style={[styles.title, { color: colors.onSurface }]}>Your {year} stayed dark.</Text>
        <Text style={[styles.sub, { color: colors.onSurfaceVariant }]}>
          Nothing logged yet — your next watch starts the story.
        </Text>
        <Pressable
          onPress={() => {
            hapticLight()
            router.replace('/(tabs)/discover')
          }}
          accessibilityRole="button"
          accessibilityLabel="Find something to watch"
          style={({ pressed }) => [
            styles.cta,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.ctaText, { color: colors.onPrimary }]}>Find something to watch</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <WrappedDeck
      stats={data}
      prevStats={prevData && prevData.totals.total_seconds > 0 ? prevData : undefined}
      onClose={close}
    />
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  closeBtn: {
    position: 'absolute',
    right: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: 'Inter',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 20,
  },
  sub: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 21,
  },
  cta: {
    marginTop: 28,
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 28,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
})
