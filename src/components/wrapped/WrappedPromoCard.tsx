// ─── WrappedPromoCard — Profile entry point for Wrapped ───
// Featured (January): wide card with fanned posters.
// Archive (rest of year): compact link row.

import { memo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration } from '@/lib/wrapped/logic'

function MiniPoster({ path, rotate, left }: { path: string | null; rotate: number; left: number }) {
  const { colors } = useTheme()
  const uri = getImageUrl(path, 'w185')
  return (
    <View
      style={[
        styles.miniPoster,
        {
          left,
          backgroundColor: colors.surfaceContainerHigh,
          transform: [{ rotate: `${rotate}deg` }],
        },
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={styles.miniPosterImg}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ) : (
        <Ionicons name="film-outline" size={18} color={colors.outline} />
      )}
    </View>
  )
}

const WrappedPromoCard = memo(function WrappedPromoCard({
  stats,
  featured,
  onPress,
}: {
  stats: WrappedStats
  featured: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  const days = Math.floor(stats.totals.total_seconds / 86400)
  const duration = formatDuration(stats.totals.total_seconds).label
  const posterPaths = stats.top_shows.slice(0, 3).map((s) => s.poster_path)

  if (!featured) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Open your ${stats.year} Wrapped`}
        style={({ pressed }) => [
          styles.archiveCard,
          {
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.outlineVariant,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Ionicons name="gift-outline" size={22} color={colors.primary} />
        <View style={styles.archiveText}>
          <Text style={[styles.archiveTitle, { color: colors.onSurface }]}>Wrapped {stats.year}</Text>
          <Text style={[styles.archiveSub, { color: colors.onSurfaceVariant }]}>
            {duration} · {days} days
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
      </Pressable>
    )
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open your ${stats.year} Wrapped`}
      style={({ pressed }) => [
        styles.featuredCard,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.outlineVariant,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.fan}>
        <MiniPoster path={posterPaths[0] ?? null} rotate={-6} left={0} />
        <MiniPoster path={posterPaths[1] ?? null} rotate={0} left={22} />
        <MiniPoster path={posterPaths[2] ?? null} rotate={6} left={44} />
      </View>
      <View style={styles.featuredText}>
        <Text style={[styles.eyebrow, { color: colors.primary }]}>BINGETIME WRAPPED</Text>
        <Text style={[styles.featuredTitle, { color: colors.onSurface }]}>
          Your {stats.year} Wrapped is here
        </Text>
        <Text style={[styles.featuredSub, { color: colors.onSurfaceVariant }]}>
          {duration} · {days} days
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.onSurfaceVariant} />
    </Pressable>
  )
})

const styles = StyleSheet.create({
  featuredCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    minHeight: 92,
  },
  fan: {
    width: 88,
    height: 68,
    position: 'relative',
  },
  miniPoster: {
    position: 'absolute',
    top: 0,
    width: 44,
    height: 66,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPosterImg: {
    width: '100%',
    height: '100%',
  },
  featuredText: {
    flex: 1,
  },
  eyebrow: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  featuredTitle: {
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 4,
  },
  featuredSub: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  archiveCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56,
  },
  archiveText: {
    flex: 1,
  },
  archiveTitle: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
  archiveSub: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
})

export default WrappedPromoCard
