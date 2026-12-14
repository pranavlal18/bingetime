// ─── ShowListItem — thumbnail + title + progress + episode info ───

import { memo, useRef, useCallback, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Pressable,
} from 'react-native'
import { Image } from 'expo-image'
import { Swipeable } from 'react-native-gesture-handler'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { formatStoppedDate } from '@/utils'
import { getImageUrl, isHaventWatched } from '@/lib/queries/shows'
import ProgressBar from './ProgressBar'
import { typography, borderRadius, spacing } from '@/theme'
import { useTheme } from '@/contexts/ThemeContext'
import type { ShowWithUserData } from '@/lib/queries/shows'

interface ShowListItemProps {
  show: ShowWithUserData
  onMarkWatched: (showId: string) => void
  onLongPress?: (show: ShowWithUserData) => void
  onResume?: (show: ShowWithUserData) => void
  isNewSeason?: boolean
}

const ShowListItem = memo(function ShowListItem({
  show,
  onMarkWatched,
  onLongPress,
  onResume,
  isNewSeason = false,
}: ShowListItemProps) {
  const { colors } = useTheme()
  const swipeableRef = useRef<Swipeable>(null)

  const handlePress = useCallback(() => {
    hapticLight()
    router.push(`/show/${show.id}`)
  }, [show.id])

  const handleLongPress = useCallback(() => {
    if (!onLongPress) return
    hapticLight()
    onLongPress(show)
  }, [onLongPress, show])

  const posterUrl = getImageUrl(show.poster_path, 'w92')
  const totalEps = show.total_episodes
  const seenEps = show.episodes_seen

  const showHaventWatched = isHaventWatched(show)
  const showNewSeason = isNewSeason
  const isStopped = !!show.stopped_at

  const allCaughtUp = totalEps !== null && totalEps > 0 && seenEps >= totalEps

  const isComplete =
    allCaughtUp &&
    (show.status === 'Ended' || show.status === 'Canceled')

  const isUpToDate = allCaughtUp && !isComplete

  const hasProgress = seenEps > 0 || (totalEps !== null && totalEps > 0)

  const styles = useMemo(() => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainer,
    borderRadius: borderRadius.lg,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  thumbnailContainer: {
    width: 48,
    height: 72,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.surfaceDim,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  thumbnailStopped: {
    opacity: 0.55,
  },
  stoppedLabel: {
    fontSize: typography.bodyXs.fontSize,
    marginBottom: spacing.unit,
  },
  resumePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
  },
  resumePillText: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  thumbnailPlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  info: {
    flex: 1,
    marginLeft: 12,
  },
  title: {
    fontSize: typography.bodyMd.fontSize,
    fontWeight: '600',
    color: colors.onSurface,
    marginBottom: spacing.unit,
  },
  episodeInfo: {
    fontSize: typography.bodyXs.fontSize,
    color: colors.onSurfaceVariant,
    marginBottom: spacing.unit,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  count: {
    fontSize: typography.bodyXs.fontSize,
    color: colors.onSurfaceVariant,
    minWidth: 40,
    textAlign: 'right',
  },
  completeIcon: {
    marginLeft: 8,
  },
  inactiveIcon: {
    marginLeft: 8,
    marginRight: 4,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 8,
  },
  progressBarWrapper: {
    flex: 1,
  },
  swipeAction: {
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    width: 64,
    borderRadius: borderRadius.lg,
    marginLeft: 8,
    marginBottom: 8,
  },
  swipeLabel: {
    color: colors.onPrimary,
    fontSize: typography.bodyXs.fontSize,
    fontWeight: '600',
    marginTop: spacing.unit,
  },
}), [colors])

  const lastEpisodeLabel = show.last_watched_episode_data
    ? (() => {
        const data = show.last_watched_episode_data
        if (data.season_number != null && data.episode_number != null) {
          return `S${data.season_number}E${data.episode_number}`
        }
        // Fallback: show episode count if available
        return seenEps > 0 ? `${seenEps} episodes watched` : ''
      })()
    : ''

  const renderRightActions = () => {
    if (isComplete) return null
    return (
      <Pressable
        style={styles.swipeAction}
        onPress={() => {
          onMarkWatched(show.id)
          swipeableRef.current?.close()
        }}
      >
        <Ionicons name="checkmark" size={24} color={colors.onPrimary} />
        <Text style={styles.swipeLabel}>Watch</Text>
      </Pressable>
    )
  }

  return (
    <Swipeable
      ref={swipeableRef}
      renderRightActions={isComplete ? undefined : renderRightActions}
      overshootRight={false}
      rightThreshold={40}
    >
      <Pressable
        style={styles.container}
        onPress={handlePress}
        onLongPress={onLongPress ? handleLongPress : undefined}
        delayLongPress={350}
      >
        {/* Thumbnail */}
        <View style={styles.thumbnailContainer}>
          {posterUrl ? (
            <Image
              source={{ uri: posterUrl }}
              style={[styles.thumbnail, isStopped && styles.thumbnailStopped]}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={200}
            />
          ) : (
            <View style={styles.thumbnailPlaceholder}>
              <Ionicons name="tv-outline" size={20} color={colors.outlineVariant} />
            </View>
          )}
        </View>

        {/* Info */}
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {show.name}
          </Text>

          {isStopped ? (
            <Text
              style={[styles.stoppedLabel, { color: colors.statusStopped }]}
              numberOfLines={1}
            >
              {show.stopped_at ? `Stopped ${formatStoppedDate(show.stopped_at)}` : 'Stopped'}
            </Text>
          ) : lastEpisodeLabel ? (
            <Text style={styles.episodeInfo} numberOfLines={1}>
              {lastEpisodeLabel}
            </Text>
          ) : null}

          {hasProgress && (
            <View style={styles.progressRow}>
              <View style={styles.progressBarWrapper}>
                <ProgressBar
                  episodesSeen={seenEps}
                  totalEpisodes={totalEps || seenEps}
                  height={4}
                />
              </View>
              <Text style={styles.count}>
                {totalEps ? `${Math.min(seenEps, totalEps)}/${totalEps}` : `${seenEps} eps`}
              </Text>
            </View>
          )}

          {!hasProgress && (
            <Text style={styles.episodeInfo}>
              {seenEps > 0 ? `${seenEps} eps` : 'Not started'}
            </Text>
          )}
        </View>

        {/* Right actions */}
        <View style={styles.rightActions}>
          {isStopped ? (
            <Pressable
              onPress={() => {
                hapticLight()
                onResume?.(show)
              }}
              style={styles.resumePill}
              accessibilityRole="button"
              accessibilityLabel={`Resume ${show.name}`}
            >
              <Ionicons name="play" size={11} color={colors.onPrimary} />
              <Text style={styles.resumePillText}>Resume</Text>
            </Pressable>
          ) : (
            <>
              {showNewSeason && (
                <View style={{ backgroundColor: colors.primaryContainer, borderRadius: 8, paddingHorizontal: 5, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                  <Ionicons name="sparkles" size={14} color={colors.onPrimaryContainer} />
                </View>
              )}
              {!showNewSeason && showHaventWatched && !isComplete && !isUpToDate && (
                <Ionicons name="time-outline" size={20} color={colors.tertiary} />
              )}
              {isComplete && (
                <Ionicons name="checkmark-circle" size={20} color={colors.statusFinished} />
              )}
              {isUpToDate && (
                <Ionicons name="checkmark-circle" size={20} color={colors.statusUpToDate} />
              )}
            </>
          )}
        </View>
      </Pressable>
    </Swipeable>
  )
})

export default ShowListItem

