// ─── ShowCard — poster image + progress bar ───

import { memo, useCallback, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Pressable,
} from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { useQueryClient } from '@tanstack/react-query'
import { getImageUrl, isHaventWatched } from '@/lib/queries/shows'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import ProgressBar from './ProgressBar'

import { typography, borderRadius, spacing } from '@/theme'
import { useTheme } from '@/contexts/ThemeContext'
import type { ShowWithUserData } from '@/lib/queries/shows'

const SCREEN_WIDTH = Dimensions.get('window').width
const CARD_WIDTH = (SCREEN_WIDTH - 40 - 16) / 2 // 40 outer margins, 16 gap = 2 cols

interface ShowCardProps {
  show: ShowWithUserData
  onMarkWatched?: (showId: string) => void
  onLongPress?: (show: ShowWithUserData) => void
  isNewSeason?: boolean
}

const ShowCard = memo(function ShowCard({
  show,
  onLongPress,
  isNewSeason = false,
}: ShowCardProps) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()

  const handlePress = useCallback(() => {
    hapticLight()
    if (show.tmdb_id != null) prefetchTitleDetails('tv', show.tmdb_id, queryClient)
    router.push(`/show/${show.id}`)
  }, [show.id, show.tmdb_id, queryClient])

  const handleLongPress = useCallback(() => {
    if (!onLongPress) return
    hapticLight()
    onLongPress(show)
  }, [onLongPress, show])

  const posterUrl = getImageUrl(show.poster_path, 'w342')
  const placeholderUrl = getImageUrl(show.poster_path, 'w92')
  const totalEps = show.total_episodes
  const seenEps = show.episodes_seen

  const allCaughtUp = totalEps !== null && totalEps > 0 && seenEps >= totalEps

  const isComplete =
    allCaughtUp &&
    (show.status === 'Ended' || show.status === 'Canceled')

  const isUpToDate = allCaughtUp && !isComplete

  const hasProgress = seenEps > 0 || (totalEps !== null && totalEps > 0)

  const showHaventWatched = isHaventWatched(show)
  const showNewSeason = isNewSeason
  const isStopped = !!show.stopped_at

  const styles = useMemo(() => StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    marginBottom: 16,
  },
  posterContainer: {
    width: CARD_WIDTH,
    height: CARD_WIDTH * 1.5,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.surfaceDim,
    position: 'relative',
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  poster: {
    width: '100%',
    height: '100%',
  },
  posterStopped: {
    opacity: 0.55,
  },
  stoppedBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: spacing.unit,
  },
  stoppedBadgeText: {
    fontFamily: 'Inter',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  posterPlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  completeBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    padding: spacing.unit,
  },
  upToDateBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    padding: spacing.unit,
  },
  inactiveBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: colors.tertiaryContainer,
    borderRadius: 12,
    padding: spacing.unit,
  },
  newSeasonBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: colors.primaryContainer,
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: spacing.unit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  title: {
    fontSize: typography.bodyXs.fontSize,
    color: colors.onSurface,
    fontWeight: '600',
    marginTop: 8,
    lineHeight: 18,
  },
  episodeCount: {
    fontSize: typography.bodyXs.fontSize,
    color: colors.onSurfaceVariant,
    marginTop: spacing.unit,
  },
}), [colors])

  const posterContent = (
    <>
      {posterUrl ? (
        <Image
          source={{ uri: posterUrl }}
          placeholder={placeholderUrl ? { uri: placeholderUrl } : undefined}
          recyclingKey={posterUrl ?? undefined}
          style={[styles.poster, isStopped && styles.posterStopped]}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={200}
        />
      ) : (
        <View style={styles.posterPlaceholder}>
          <Ionicons name="tv-outline" size={32} color={colors.outlineVariant} />
        </View>
      )}

      {/* Stopped badge wins over every other status badge */}
      {isStopped ? (
        <View style={styles.stoppedBadge}>
          <Text style={[styles.stoppedBadgeText, { color: colors.statusStopped }]}>
            STOPPED
          </Text>
        </View>
      ) : (
        <>
          {/* New Season badge (highest priority) */}
          {showNewSeason && (
            <View style={styles.newSeasonBadge}>
              <Ionicons name="sparkles" size={14} color={colors.onPrimaryContainer} />
            </View>
          )}

          {/* Haven't watched badge */}
          {!showNewSeason && showHaventWatched && !isComplete && !isUpToDate && (
            <View style={styles.inactiveBadge}>
              <Ionicons name="time-outline" size={18} color={colors.onTertiaryContainer} />
            </View>
          )}

          {/* Complete badge */}
          {isComplete && (
            <View style={styles.completeBadge}>
              <Ionicons name="checkmark-circle" size={18} color={colors.statusFinished} />
            </View>
          )}

          {/* Up to date badge */}
          {isUpToDate && (
            <View style={styles.upToDateBadge}>
              <Ionicons name="checkmark-circle" size={18} color={colors.statusUpToDate} />
            </View>
          )}
        </>
      )}
    </>
  )

  return (
    <Pressable
      style={styles.card}
      onPress={handlePress}
      onLongPress={onLongPress ? handleLongPress : undefined}
      delayLongPress={350}
    >
      {/* Poster */}
      <View style={styles.posterContainer}>
        {posterContent}
      </View>

      {/* Progress bar */}
      {hasProgress && (
        <ProgressBar
          episodesSeen={seenEps}
          totalEpisodes={totalEps}
          height={3}
        />
      )}

      {/* Title */}
      <Text style={styles.title} numberOfLines={2}>
        {show.name}
      </Text>

      {/* Episode count */}
      {seenEps > 0 && (
        <Text style={styles.episodeCount}>
          {totalEps ? `${Math.min(seenEps, totalEps)}/${totalEps}` : `${seenEps} eps`}
        </Text>
      )}
    </Pressable>
  )
})

export default ShowCard

