// ─── DiscoverCard — poster + info + add/remove toggle ───

import { memo, useCallback, useMemo } from 'react'
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { useQueryClient } from '@tanstack/react-query'
import { getImageUrl } from '@/lib/tmdb'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import { typography, borderRadius, spacing } from '@/theme'
import { useTheme } from '@/contexts/ThemeContext'
import type { DiscoverResult } from '@/lib/queries/discover'

interface DiscoverCardProps {
  item: DiscoverResult
  onAdd: (item: DiscoverResult) => void
  onRemove: (item: DiscoverResult) => void
  isAdding: boolean
  isRemoving: boolean
  isInLibrary: boolean
  friendCount?: number
}

const DiscoverCard = memo(function DiscoverCard({
  item,
  onAdd,
  onRemove,
  isAdding,
  isRemoving,
  isInLibrary,
  friendCount,
}: DiscoverCardProps) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()

  const posterUrl = getImageUrl(item.poster_path, 'w92')

  const handlePress = useCallback(() => {
    hapticLight()
    prefetchTitleDetails(item.mediaType, item.tmdbId, queryClient)
    if (item.mediaType === 'tv') {
      router.push(`/show/${item.libraryId || item.tmdbId}`)
    } else {
      router.push(`/movie/${item.libraryId || item.tmdbId}`)
    }
  }, [item, queryClient])

  const isLoading = isAdding || isRemoving

  const styles = useMemo(() => StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceContainer,
    borderRadius: borderRadius.lg,
    padding: 12,
    marginBottom: 10,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  posterContainer: {
    width: 48,
    height: 72,
    borderRadius: 8,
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
  info: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  tvBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primary + '33',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: spacing.unit,
    marginBottom: 4,
  },
  movieBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.tertiary + '33',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: spacing.unit,
    marginBottom: 4,
  },
  badgeText: {
    fontSize: typography.bodyXs.fontSize,
    fontWeight: '700',
    color: colors.onPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: typography.bodySm.fontSize,
    fontWeight: '600',
    color: colors.onSurface,
    marginBottom: spacing.unit,
  },
  year: {
    fontSize: typography.bodyXs.fontSize,
    color: colors.onSurfaceVariant,
    marginBottom: spacing.unit,
  },
  overview: {
    fontSize: typography.bodyXs.fontSize,
    color: colors.onSurfaceVariant,
    lineHeight: 15,
  },
  toggleButton: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  toggleButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
}), [colors])

  return (
    <Pressable
      style={styles.card}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${item.year ? ` (${item.year})` : ''} — ${item.mediaType === 'tv' ? 'TV series' : 'Movie'}${isInLibrary ? ', in library' : ''}`}
    >
      <View style={styles.posterContainer}>
        {posterUrl ? (
          <Image
            source={{ uri: posterUrl }}
            style={styles.poster}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={posterUrl ?? undefined}
            transition={150}
          />
        ) : (
          <View style={styles.posterPlaceholder}>
            <Ionicons name="film-outline" size={24} color={colors.onSurfaceVariant} />
          </View>
        )}
      </View>

      <View style={styles.info}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <View style={[item.mediaType === 'tv' ? styles.tvBadge : styles.movieBadge, { marginBottom: 0 }]}>
            <Text style={styles.badgeText}>
              {item.mediaType === 'tv' ? 'TV' : 'Movie'}
            </Text>
          </View>
          {friendCount && friendCount > 0 ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 999,
                backgroundColor: colors.surfaceContainerHighest,
              }}
            >
              <Ionicons name="people" size={10} color={colors.primary} />
              <Text style={{ fontSize: 10, fontWeight: '600', color: colors.primary }}>
                {friendCount} friend{friendCount > 1 ? 's' : ''}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>

        {item.year ? (
          <Text style={styles.year}>{item.year}</Text>
        ) : null}
      </View>

      <Pressable
        style={[
          styles.toggleButton,
          isInLibrary && styles.toggleButtonActive,
        ]}
        onPress={() => (isInLibrary ? onRemove(item) : onAdd(item))}
        disabled={isLoading}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={isInLibrary ? `Remove ${item.title} from library` : `Add ${item.title} to library`}
      >
          {isLoading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Ionicons
              name={isInLibrary ? 'checkmark' : 'add'}
              size={20}
              color="#fff"
            />
          )}
      </Pressable>
    </Pressable>
  )
})

export default DiscoverCard
