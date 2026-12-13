// ─── EpisodeCard — TV Time-style episode row ───

import { memo, useCallback, useRef, useMemo } from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  interpolate,
  interpolateColor,
} from 'react-native-reanimated'
import { Image } from 'expo-image'
import { Swipeable } from 'react-native-gesture-handler'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { getImageUrl } from '@/lib/tmdb'
import { typography, spacing, borderRadius } from '@/theme'
import { useTheme } from '@/contexts/ThemeContext'
import { isNew } from '@/utils'
import type { EpisodeCardData, EpisodeSectionKind } from '@/types'

function formatAirTime(isoString: string): string {
  try {
    const date = new Date(isoString)
    // Check if date is valid
    if (isNaN(date.getTime())) {
      return ''
    }
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  } catch {
    return ''
  }
}

interface EpisodeCardProps {
  data: EpisodeCardData
  sectionKind: EpisodeSectionKind
  onMarkWatched?: (showId: string, seasonNumber: number, episodeNumber: number) => void
}

// Custom memo comparator — shallow memo is defeated here because the derived
// hook rebuilds every EpisodeCardData object on each TMDb enrichment batch,
// even for rows whose values didn't change. Compare only fields that affect
// rendering/handlers. NOT compared (not rendered): totalEpisodes, watchedAt,
// showStatus — if you start rendering them, add them here or UI goes stale.
// Theme colors are excluded deliberately: useTheme() context bypasses memo
// and re-renders on theme change regardless.
function areEpisodeCardPropsEqual(prev: EpisodeCardProps, next: EpisodeCardProps): boolean {
  if (prev.data === next.data && prev.sectionKind === next.sectionKind && prev.onMarkWatched === next.onMarkWatched) {
    return true // fast path: truly identical props
  }
  const a = prev.data
  const b = next.data
  return (
    a.showId === b.showId &&
    a.showName === b.showName &&
    a.posterPath === b.posterPath &&
    a.seasonNumber === b.seasonNumber &&
    a.episodeNumber === b.episodeNumber &&
    a.episodeName === b.episodeName &&
    a.airDate === b.airDate &&
    a.episodesRemaining === b.episodesRemaining &&
    a.isWatched === b.isWatched &&
    a.isPremiere === b.isPremiere &&
    a.isFinale === b.isFinale &&
    a.airTime === b.airTime &&
    a.network === b.network &&
    a.networkId === b.networkId &&
    prev.sectionKind === next.sectionKind &&
    prev.onMarkWatched === next.onMarkWatched
  )
}

const EpisodeCard = memo(function EpisodeCard({ data, sectionKind, onMarkWatched }: EpisodeCardProps) {
  const { colors } = useTheme()
  const swipeableRef = useRef<Swipeable>(null)
  // Reanimated shared value — runs on UI thread (legacy JS-driver Animated
  // caused layout jank inside FlashList rows)
  const glow = useSharedValue(0)

  const handlePress = useCallback(() => {
    hapticLight()
    router.push(`/show/${data.showId}`)
  }, [data.showId])

  const handleMark = useCallback(() => {
    glow.value = 0
    glow.value = withSequence(
      withTiming(1, { duration: 200 }),
      withTiming(0, { duration: 300 })
    )
    onMarkWatched?.(data.showId, data.seasonNumber, data.episodeNumber)
    swipeableRef.current?.close()
  }, [data.showId, data.seasonNumber, data.episodeNumber, onMarkWatched, glow])

  const posterUrl = getImageUrl(data.posterPath, 'w92')

  // Episode label: "S02 | E01" (without +N badge — that's added in render)
  const episodeLabel = useMemo(() => {
    const s = data.seasonNumber
    const e = data.episodeNumber
    if (s === 0) return `E${e}` // Unknown season
    return `S${s.toString().padStart(2, '0')} | E${e.toString().padStart(2, '0')}`
  }, [data.seasonNumber, data.episodeNumber])

  // Show name pill label: "Show Name >"
  const showNamePill = useMemo(() => {
    return `${data.showName}  ›`
  }, [data.showName])

  const isWatchedHistory = sectionKind === 'watched-history'
  const isUpcoming = sectionKind === 'upcoming'

  const isHaventWatchedSection = sectionKind === 'haven-watched'

  // Badge label
  const badgeLabel = useMemo(() => {
    if (isHaventWatchedSection) return "HAVEN'T WATCHED"
    if (data.isPremiere) return 'PREMIERE'
    if (data.isFinale) return 'FINALE'
    return null
  }, [data.isPremiere, data.isFinale, isHaventWatchedSection])

  const isNewEp = useMemo(() => isNew(data.airDate ?? null, data.isWatched), [data.airDate, data.isWatched])

  const styles = useMemo(() => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.stackSm + 2,
    paddingHorizontal: spacing.marginMobile,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  posterContainer: {
    width: 56,
    height: 84,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceContainerHighest,
  },
  poster: {
    width: '100%',
    height: '100%',
  },
  posterPlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoBlock: {
    flex: 1,
    marginLeft: spacing.gutter,
    justifyContent: 'center',
    gap: 2,
  },
  showNamePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 8,
    paddingVertical: spacing.unit - 1,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    maxWidth: '100%',
  },
  showNameText: {
    fontSize: typography.bodyXs.fontSize,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
    letterSpacing: 0.3,
  },
  episodeLabel: {
    fontSize: typography.bodyMd.fontSize,
    fontWeight: '700',
    color: colors.onSurface,
    letterSpacing: 0.3,
    marginTop: spacing.unit,
  },
  episodeTitle: {
    fontSize: typography.bodySm.fontSize,
    color: colors.onSurfaceVariant,
    lineHeight: typography.bodySm.lineHeight,
  },
  episodeTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newBadge: {
    backgroundColor: colors.primary,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  newBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.onPrimary,
  },
  remainingBadge: {
    fontSize: typography.bodySm.fontSize,
    fontWeight: '600',
    color: colors.outline,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.errorContainer,
    paddingHorizontal: 6,
    paddingVertical: spacing.unit - 2,
    borderRadius: borderRadius.sm,
    marginTop: spacing.unit,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onErrorContainer,
    letterSpacing: 1,
  },
  havenBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.tertiaryContainer,
    paddingHorizontal: 6,
    paddingVertical: spacing.unit - 2,
    borderRadius: borderRadius.sm,
    marginTop: spacing.unit,
  },
  havenBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onTertiaryContainer,
    letterSpacing: 1,
  },
  rightSection: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: spacing.stackSm,
    minWidth: 50,
  },
  airTime: {
    fontSize: typography.bodySm.fontSize,
    fontWeight: '700',
    color: colors.onSurface,
  },
  network: {
    fontSize: typography.bodyXs.fontSize,
    color: colors.onSurfaceVariant,
    marginTop: spacing.unit,
  },
  networkTappable: {
    color: colors.primary,
    fontWeight: '600',
  },
  checkmarkContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 40,
    height: 40,
  },
  checkCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.outlineVariant,
    justifyContent: 'center',
    alignItems: 'center',
  },
  watchedDimmed: {
    opacity: 0.55,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  swipeAction: {
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    width: 64,
    borderRadius: borderRadius.md,
    marginVertical: 4,
  },
  swipeLabel: {
    color: colors.onPrimary,
    fontSize: typography.bodyXs.fontSize,
    fontWeight: '600',
    marginTop: spacing.unit,
  },
}), [colors])

  // ── Glow animation (worklet-driven, replaces legacy interpolations) ──
  const glowBgStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(glow.value, [0, 1], ['transparent', colors.primary]),
  }))
  const glowIconStyle = useAnimatedStyle(() => ({
    opacity: glow.value,
  }))
  const swipeFlashStyle = useAnimatedStyle(() => ({
    opacity: interpolate(glow.value, [0, 1], [0, 0.3]),
  }))
  const swipeScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(glow.value, [0, 1], [1, 1.03]) }],
  }))

  const renderRightActions = () => {
    if (isWatchedHistory || isUpcoming || !onMarkWatched) return null
    return (
      <Pressable style={styles.swipeAction} onPress={handleMark}>
        {/* White flash overlay */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: borderRadius.md, backgroundColor: '#ffffff' },
            swipeFlashStyle,
          ]}
        />
        <Animated.View style={[{ flex: 1, justifyContent: 'center', alignItems: 'center' }, swipeScaleStyle]}>
          <Ionicons name="checkmark" size={24} color={colors.onPrimary} />
          <Text style={styles.swipeLabel}>Watch</Text>
        </Animated.View>
      </Pressable>
    )
  }

  return (
    <Swipeable
      ref={swipeableRef}
      renderRightActions={renderRightActions}
      overshootRight={false}
      rightThreshold={40}
    >
      <Pressable style={[styles.container, isWatchedHistory && styles.watchedDimmed]} onPress={handlePress}>
        {/* Poster thumbnail */}
        <View style={styles.posterContainer}>
          {posterUrl ? (
            <Image
              source={{ uri: posterUrl }}
              style={styles.poster}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={150}
            />
          ) : (
            <View style={styles.posterPlaceholder}>
              <Ionicons name="tv-outline" size={20} color={colors.outlineVariant} />
            </View>
          )}
        </View>

        {/* Info block */}
        <View style={styles.infoBlock}>
          {/* Show name pill */}
          <View style={styles.showNamePill}>
            <Text style={styles.showNameText} numberOfLines={1}>
              {showNamePill}
            </Text>
          </View>

          {/* Season / Episode + remaining badge */}
          <Text style={styles.episodeLabel}>
            {episodeLabel}
            {!isWatchedHistory && !isUpcoming && data.episodesRemaining != null && data.episodesRemaining > 0 && (
              <Text style={styles.remainingBadge}>  +{data.episodesRemaining}</Text>
            )}
          </Text>

          {/* Episode title */}
          <View style={styles.episodeTitleContainer}>
            <Text style={styles.episodeTitle} numberOfLines={1}>
              {data.episodeName || `Episode ${data.episodeNumber}`}
            </Text>
            {isNewEp && (
              <View style={styles.newBadge}>
                <Text style={styles.newBadgeText}>NEW</Text>
              </View>
            )}
          </View>

          {/* Badge */}
          {badgeLabel && (
            <View style={isHaventWatchedSection ? styles.havenBadge : styles.badge}>
              <Text style={isHaventWatchedSection ? styles.havenBadgeText : styles.badgeText}>{badgeLabel}</Text>
            </View>
          )}
        </View>

        {/* Right side: air time (upcoming) or network or checkmark */}
        <View style={styles.rightSection}>
          {isUpcoming ? (
            <>
              {data.airTime && <Text style={styles.airTime}>{formatAirTime(data.airTime)}</Text>}
              {data.network && (
                <Pressable
                  onPress={
                    data.networkId
                      ? () => {
                          hapticLight()
                          router.push(
                            `/discover/network?id=${data.networkId}&name=${encodeURIComponent(data.network ?? '')}&type=tv`
                          )
                        }
                      : undefined
                  }
                  hitSlop={6}
                  disabled={!data.networkId}
                  accessibilityRole={data.networkId ? 'button' : 'text'}
                  accessibilityLabel={data.networkId ? `Browse shows on ${data.network}` : data.network}
                >
                  {({ pressed }) => (
                    <Text
                      style={[styles.network, data.networkId ? styles.networkTappable : null, pressed && { opacity: 0.6 }]}
                      numberOfLines={1}
                    >
                      {data.network}
                    </Text>
                  )}
                </Pressable>
              )}
            </>
          ) : (
            <View style={styles.checkmarkContainer}>
              {isWatchedHistory ? (
                <Ionicons name="checkmark-circle" size={24} color={colors.success} />
              ) : (
                <Pressable onPress={handleMark} hitSlop={8}>
                  <Animated.View style={[styles.checkCircle, glowBgStyle]}>
                    <Ionicons name="checkmark" size={18} color={colors.onSurfaceVariant} />
                    {/* White checkmark overlay that fades in during glow */}
                    <Animated.View
                      style={[
                        StyleSheet.absoluteFill,
                        { borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
                        glowIconStyle,
                      ]}
                    >
                      <Ionicons name="checkmark" size={18} color={colors.onPrimary} />
                    </Animated.View>
                  </Animated.View>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </Pressable>
    </Swipeable>
  )
}, areEpisodeCardPropsEqual)

export default EpisodeCard

