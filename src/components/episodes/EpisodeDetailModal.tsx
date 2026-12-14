// ─── Episode Detail Modal — full detail bottom-sheet ───

import { useCallback, useMemo, useRef } from 'react'
import { View, Text, Pressable, StyleSheet, Dimensions, ScrollView, Keyboard } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { getImageUrl } from '@/lib/tmdb'
import { typography, spacing, borderRadius } from '@/theme'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { FriendEpisodeNotes } from '@/components/episodes/FriendEpisodeNotes'
import type { EpisodeWithStatus } from '@/lib/queries/episodes'

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window')
// The sheet is content-sized with only a maxHeight, so a percentage maxHeight
// inside it resolves to nothing on Android and the ScrollView measures at its
// full content height — it can never scroll and the action bar gets clipped.
// Every other OverlaySheet user caps its scroll region in pixels; do the same,
// derived from the same number handed to the sheet.
const SHEET_MAX_HEIGHT = Math.round(SCREEN_HEIGHT * 0.85)
const ACTION_BAR_HEIGHT = 92 // stackMd*2 padding + hairline border + ~52px button
const SCROLL_MAX_HEIGHT = SHEET_MAX_HEIGHT - ACTION_BAR_HEIGHT - 24 // 24 = drag indicator block
const MODAL_TOP_OFFSET = 80

interface EpisodeDetailModalProps {
  visible: boolean
  episode: EpisodeWithStatus | null
  seasonNumber: number
  tmdbId?: number | null
  canTrack?: boolean
  onClose: () => void
  onToggleWatched: (episode: EpisodeWithStatus) => void
  isPending: boolean
  isAired: boolean
}

export default function EpisodeDetailModal({
  visible,
  episode,
  seasonNumber,
  tmdbId = null,
  canTrack = true,
  onClose,
  onToggleWatched,
  isPending,
  isAired,
}: EpisodeDetailModalProps) {
  const { colors } = useTheme()
  const sheetScrollRef = useRef<ScrollView>(null)
  const styles = useMemo(() => StyleSheet.create({
  sheetInner: {
    flexShrink: 1,
  },
  indicator: {
    width: 36,
    height: 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerHighest,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  sheetScroll: {
    maxHeight: SCROLL_MAX_HEIGHT,
  },
  sheetContent: {
    paddingBottom: 16,
  },
  stillContainer: {
    width: '100%',
    height: SCREEN_WIDTH * 0.56,
    overflow: 'hidden',
  },
  stillImage: {
    width: '100%',
    height: '100%',
  },
  stillPlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Info
  infoSection: {
    paddingHorizontal: spacing.marginMobile,
    paddingTop: spacing.stackMd,
  },
  episodeSubtitle: {
    fontFamily: 'Inter',
    fontSize: typography.labelSm.fontSize,
    fontWeight: '500',
    lineHeight: typography.labelSm.lineHeight,
    letterSpacing: typography.labelSm.letterSpacing,
    color: colors.onSurfaceVariant,
    marginBottom: 4,
  },
  episodeTitle: {
    fontFamily: 'Inter',
    fontSize: typography.headlineMd.fontSize,
    fontWeight: '700',
    lineHeight: typography.headlineMd.lineHeight,
    color: colors.onSurface,
    marginBottom: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainer,
    marginBottom: 20,
  },
  statusBadgeWatched: {
    backgroundColor: 'rgba(79,200,120,0.15)',
  },
  statusBadgeText: {
    fontFamily: 'Inter',
    fontSize: typography.labelSm.fontSize,
    fontWeight: '600',
    lineHeight: typography.labelSm.lineHeight,
    letterSpacing: typography.labelSm.letterSpacing,
    color: colors.onSurfaceVariant,
  },
  statusBadgeTextWatched: {
    color: colors.success,
  },

  // Overview
  overviewSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontFamily: 'Inter',
    fontSize: typography.bodyLg.fontSize,
    fontWeight: '700',
    lineHeight: typography.bodyLg.lineHeight,
    color: colors.onSurface,
    marginBottom: 8,
  },
  overviewText: {
    fontFamily: 'Inter',
    fontSize: typography.bodyMd.fontSize,
    fontWeight: '400',
    lineHeight: typography.bodyMd.lineHeight,
    color: colors.onSurfaceVariant,
    opacity: 0.85,
  },

  // Action bar
  actionBar: {
    paddingHorizontal: spacing.marginMobile,
    paddingVertical: spacing.stackMd,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.primary,
  },
  actionButtonUnwatch: {
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  actionButtonForce: {
    backgroundColor: colors.tertiary,
  },
  actionButtonText: {
    fontFamily: 'Inter',
    fontSize: typography.bodyMd.fontSize,
    fontWeight: '700',
    lineHeight: typography.bodyMd.lineHeight,
    color: colors.onPrimary,
  },
  actionButtonTextUnwatch: {
    color: colors.onSurface,
  },
  actionButtonTextForce: {
    color: colors.onTertiary,
  },
}), [colors])

  const handleToggle = useCallback(() => {
    if (episode) onToggleWatched(episode)
  }, [episode, onToggleWatched])

  const handleClose = useCallback(() => {
    Keyboard.dismiss()
    onClose()
  }, [onClose])

  if (!episode) return null

  const stillUrl = episode.stillPath ? getImageUrl(episode.stillPath, 'w500') : null

  return (
    <OverlaySheet
      visible={visible}
      onClose={handleClose}
      maxHeight={SHEET_MAX_HEIGHT}
      backgroundColor={colors.surface}
      showHandle={false}
      noPadding
    >
      <View style={styles.sheetInner}>
        {/* Drag indicator */}
        <View style={styles.indicator} />

        <ScrollView
          ref={sheetScrollRef}
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          {/* Still image or gradient placeholder */}
          <View style={styles.stillContainer}>
            {stillUrl ? (
              <Image
                source={{ uri: stillUrl }}
                style={styles.stillImage}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <LinearGradient
                colors={[colors.primary + '40', colors.surfaceContainer]}
                style={styles.stillPlaceholder}
              >
                <Ionicons name="tv-outline" size={40} color={colors.primary} />
              </LinearGradient>
            )}
          </View>

          {/* Episode info */}
          <View style={styles.infoSection}>
            <Text style={styles.episodeSubtitle}>
              Season {seasonNumber}, Episode {episode.episodeNumber}
              {episode.airDate ? ` — ${episode.airDate}` : ''}
            </Text>
            <Text style={styles.episodeTitle}>{episode.title}</Text>

            {/* Status badge */}
            <View
              style={[
                styles.statusBadge,
                episode.watched && styles.statusBadgeWatched,
              ]}
            >
              <Ionicons
                name={episode.watched ? 'checkmark-circle' : 'time-outline'}
                size={16}
                color={episode.watched ? colors.success : colors.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.statusBadgeText,
                  episode.watched && styles.statusBadgeTextWatched,
                ]}
              >
                {episode.watched ? 'Watched' : 'Unwatched'}
              </Text>
            </View>

            {/* Overview */}
            {episode.overview ? (
              <View style={styles.overviewSection}>
                <Text style={styles.sectionTitle}>Synopsis</Text>
                <Text style={styles.overviewText}>{episode.overview}</Text>
              </View>
            ) : (
              <View style={styles.overviewSection}>
                <Text style={styles.sectionTitle}>Synopsis</Text>
                <Text style={styles.overviewText}>No overview available.</Text>
              </View>
            )}

            <FriendEpisodeNotes
              tmdbId={tmdbId}
              seasonNumber={seasonNumber}
              episodeNumber={episode.episodeNumber}
              callerWatched={episode.watched}
              onFocusInput={() =>
                setTimeout(() => sheetScrollRef.current?.scrollToEnd({ animated: true }), 160)
              }
            />
          </View>
        </ScrollView>

        {/* Mark Watched / Unwatched button (library items only) */}
        {canTrack ? (
          <View style={styles.actionBar}>
            <Pressable
              style={({ pressed }) => [
                styles.actionButton,
                episode.watched && styles.actionButtonUnwatch,
                !isAired && !episode.watched && styles.actionButtonForce,
                pressed && { opacity: 0.85 },
              ]}
              onPress={handleToggle}
              disabled={isPending}
            >
              <Ionicons
                name={episode.watched ? 'close-circle-outline' : isPending ? 'hourglass-outline' : 'checkmark-circle'}
                size={20}
                color={episode.watched ? colors.onSurface : colors.onPrimary}
              />
              <Text
                style={[
                  styles.actionButtonText,
                  episode.watched && styles.actionButtonTextUnwatch,
                  !isAired && !episode.watched && styles.actionButtonTextForce,
                ]}
              >
                {isPending
                  ? 'Updating...'
                  : episode.watched
                    ? 'Mark Unwatched'
                    : !isAired
                      ? 'Force Mark Watched'
                      : 'Mark Watched'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </OverlaySheet>
  )
}
