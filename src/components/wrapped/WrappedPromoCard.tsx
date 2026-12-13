// ─── WrappedPromoCard — Profile entry point for Wrapped ───
// Featured (January): wide card with fanned posters, gold→purple gradient border.
// Archive (rest of year): compact link row, same gradient treatment.

import { memo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration } from '@/lib/wrapped/logic'

const GOLD = '#e3ac55'
const BORDER_COLORS = ['rgba(240,205,138,0.95)', 'rgba(122,100,47,0.9)', 'rgba(76,58,120,0.9)'] as const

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
        style={({ pressed }) => [styles.outer, { opacity: pressed ? 0.88 : 1 }]}
      >
        <LinearGradient
          colors={BORDER_COLORS}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.borderWrap}
        >
          <LinearGradient
            colors={['#1c1627', '#241a38']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.archiveCard}
          >
            <Ionicons name="gift-outline" size={22} color={GOLD} />
            <View style={styles.archiveText}>
              <Text style={[styles.archiveTitle, { color: colors.onSurface }]}>Wrapped {stats.year}</Text>
              <Text style={[styles.archiveSub, { color: colors.onSurfaceVariant }]}>
                {duration} · {days} days
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={GOLD} />
          </LinearGradient>
        </LinearGradient>
      </Pressable>
    )
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open your ${stats.year} Wrapped`}
      style={({ pressed }) => [styles.outer, { opacity: pressed ? 0.92 : 1 }]}
    >
      <LinearGradient
        colors={BORDER_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.borderWrapGlow}
      >
        <LinearGradient
          colors={['#1c1627', '#241a38', '#2f2150']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.featuredCard}
        >
          {/* top gold glow line */}
          <LinearGradient
            colors={['transparent', '#f0cd8a', 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.topGlow}
          />
          <View style={styles.fan}>
            <MiniPoster path={posterPaths[0] ?? null} rotate={-8} left={0} />
            <MiniPoster path={posterPaths[1] ?? null} rotate={-2} left={29} />
            <MiniPoster path={posterPaths[2] ?? null} rotate={7} left={58} />
          </View>
          <View style={styles.featuredText}>
            <Text style={[styles.eyebrow, { color: GOLD }]}>BINGETIME WRAPPED</Text>
            <Text
              style={[styles.featuredTitle, { color: colors.onSurface }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              Your {stats.year} Wrapped is here
            </Text>
            <Text style={[styles.featuredSub, { color: colors.onSurfaceVariant }]}>
              {duration} · {days} days
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={GOLD} />
        </LinearGradient>
      </LinearGradient>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  outer: {
    borderRadius: 21,
  },
  borderWrap: {
    borderRadius: 17,
    padding: 1.2,
  },
  borderWrapGlow: {
    borderRadius: 21,
    padding: 1.2,
    shadowColor: GOLD,
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 6,
  },
  featuredCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 16,
    minHeight: 92,
    overflow: 'hidden',
  },
  topGlow: {
    position: 'absolute',
    top: 0,
    left: 44,
    right: 44,
    height: 2,
  },
  fan: {
    width: 106,
    height: 76,
    position: 'relative',
  },
  miniPoster: {
    position: 'absolute',
    top: 0,
    width: 48,
    height: 68,
    borderRadius: 6,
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
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  featuredTitle: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
    letterSpacing: -0.2,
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
