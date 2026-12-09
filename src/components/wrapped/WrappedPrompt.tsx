// ─── WrappedPrompt — one-time January launch prompt ───
// Shows once per Wrapped year (persisted in settings) when the signed-in
// user has watch history for the wrapped year. Open / Not now both dismiss
// permanently for that year; users with no history never see it.

import { memo } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useTheme } from '@/contexts/ThemeContext'
import { useAppStore } from '@/stores/appStore'
import { useWrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, wrappedYearFor } from '@/lib/wrapped/logic'
import { hapticLight } from '@/utils/haptics'

const WrappedPrompt = memo(function WrappedPrompt() {
  const { colors } = useTheme()
  const year = wrappedYearFor()
  const { data: stats } = useWrappedStats(year)
  const promptedYear = useAppStore((s) => s.wrappedPromptYear)
  const setPromptedYear = useAppStore((s) => s.setWrappedPromptYear)

  const visible =
    !!stats && stats.totals.total_seconds > 0 && promptedYear !== year

  if (!visible) return null

  const days = Math.floor(stats.totals.total_seconds / 86400)
  const duration = formatDuration(stats.totals.total_seconds).label

  const dismiss = () => {
    setPromptedYear(year)
  }

  const openWrapped = () => {
    setPromptedYear(year)
    hapticLight()
    router.push('/profile/wrapped')
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={dismiss}
      accessibilityViewIsModal
    >
      <Pressable
        style={styles.backdrop}
        onPress={dismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss Wrapped prompt"
      />
      <View style={styles.centerWrap} pointerEvents="box-none">
        <View style={[styles.card, { backgroundColor: colors.surfaceContainer }]}>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>BINGETIME WRAPPED</Text>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            Your {year} Wrapped is here
          </Text>
          <Text style={[styles.sub, { color: colors.onSurfaceVariant }]}>
            {duration} · {days} days — relive your year in binge.
          </Text>

          <Pressable
            onPress={openWrapped}
            accessibilityRole="button"
            accessibilityLabel={`Open your ${year} Wrapped`}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Open Wrapped</Text>
          </Pressable>

          <Pressable
            onPress={dismiss}
            accessibilityRole="button"
            accessibilityLabel="Not now"
            style={styles.ghostBtn}
          >
            <Text style={[styles.ghostBtnText, { color: colors.onSurfaceVariant }]}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
})

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  eyebrow: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  title: {
    fontFamily: 'Inter',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 10,
  },
  sub: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
  primaryBtn: {
    alignSelf: 'stretch',
    borderRadius: 24,
    paddingVertical: 14,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  primaryBtnText: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
  ghostBtn: {
    paddingVertical: 12,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '600',
  },
})

export default WrappedPrompt
