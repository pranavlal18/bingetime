// ─── All Shows — full library from Profile with filter chips ───

import { useCallback, useMemo, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from 'react-native'
import { FlashList } from '@shopify/flash-list'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router, Stack } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { useShows, useStoppedShows, useResumeShow, useMarkWatched } from '@/lib/queries/shows'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'
import { typography, spacing, borderRadius } from '@/theme'
import { useTheme } from '@/contexts/ThemeContext'
import ShowCard from '@/components/shows/ShowCard'
import ShowListItem from '@/components/shows/ShowListItem'
import { ShowActionsSheet } from '@/components/shows/ShowActionsSheet'
import type { ShowWithUserData } from '@/lib/queries/shows'

// ── Filter type ──

type ShowFilter = 'all' | 'watching' | 'stopped' | 'not-started' | 'up-to-date' | 'finished'

interface FilterChip {
  key: ShowFilter
  label: string
  color: string
}

// ── Filter logic ──

function getShowStatus(show: ShowWithUserData): ShowFilter {
  // Stopped wins over every progress state so nothing is double-counted.
  if (show.stopped_at) return 'stopped'

  const seen = show.episodes_seen
  const total = show.total_episodes
  const status = show.status

  const allCaughtUp = total !== null && total > 0 && seen >= total
  const isComplete = allCaughtUp && (status === 'Ended' || status === 'Canceled')

  if (isComplete) return 'finished'
  if (allCaughtUp) return 'up-to-date'
  if (seen > 0) return 'watching'
  return 'not-started'
}

// ── Filter Chip Component ──

interface FilterChipProps {
  chip: FilterChip
  isActive: boolean
  count: number
  onPress: () => void
}

// ── Main Screen ──

export default function AllShowsScreen() {
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const viewMode = useAppStore((s) => s.showsViewMode)
  const setViewMode = useAppStore((s) => s.setShowsViewMode)

  const { data: shows, isLoading, isRefetching, refetch } = useShows()
  const {
    data: stoppedShows,
    isLoading: stoppedLoading,
    isRefetching: stoppedRefetching,
    refetch: refetchStopped,
  } = useStoppedShows()
  const { mutate: resumeShow } = useResumeShow()
  const { mutate: markWatched } = useMarkWatched()

  // All Shows is the only surface that keeps stopped shows, so it reads both
  // lists and merges them (the two queries are mutually exclusive).
  const libraryShows = useMemo(
    () => [...(shows ?? []), ...(stoppedShows ?? [])],
    [shows, stoppedShows]
  )

  const [activeFilter, setActiveFilter] = useState<ShowFilter>('all')
  const [actionShow, setActionShow] = useState<ShowWithUserData | null>(null)

  const isGrid = viewMode === 'poster-grid'

  // ── Filter chips ──

  const filterChips = useMemo((): FilterChip[] => [
    { key: 'all', label: 'All', color: colors.primary },
    { key: 'watching', label: 'Watching', color: colors.statusWatching },
    { key: 'stopped', label: 'Stopped', color: colors.statusStopped },
    { key: 'not-started', label: "Haven't started", color: colors.onSurfaceVariant },
    { key: 'up-to-date', label: 'Up to date', color: colors.statusUpToDate },
    { key: 'finished', label: 'Finished', color: colors.statusFinished },
  ], [colors])

  // ── Styles ──

  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: wallpaperActive ? 'transparent' : colors.surface,
    },
    centered: {
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      fontSize: typography.bodySm.fontSize,
      color: colors.outline,
      marginTop: spacing.stackSm,
    },

    // ── AppBar ──
    appBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.marginMobile,
      height: 56,
      gap: 12,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: borderRadius.full,
      justifyContent: 'center',
      alignItems: 'center',
    },
    appBarTitle: {
      flex: 1,
      fontFamily: 'Inter',
      fontSize: 22,
      fontWeight: '700',
      color: colors.onSurface,
      letterSpacing: -0.01,
    },
    gridToggle: {
      width: 40,
      height: 40,
      borderRadius: borderRadius.full,
      justifyContent: 'center',
      alignItems: 'center',
    },

    // ── Filter Chips ──
    chipsContainer: {
      paddingVertical: spacing.stackSm,
    },
    chipsContent: {
      paddingHorizontal: spacing.marginMobile,
      gap: 8,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      height: 34,
      borderRadius: borderRadius.full,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      backgroundColor: colors.surfaceContainerLow,
      gap: 6,
    },
    chipLabel: {
      fontSize: 13,
      fontWeight: '600',
    },
    chipCount: {
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 6,
    },
    chipCountText: {
      fontSize: 11,
      fontWeight: '700',
    },

    // ── List ──
    listContent: {
      paddingHorizontal: spacing.marginMobile,
      paddingBottom: 32,
      paddingTop: spacing.stackSm,
    },
    listContentEmpty: {
      flexGrow: 1,
      justifyContent: 'center',
    },

    // ── Empty State ──
    emptyState: {
      alignItems: 'center',
      paddingHorizontal: 48,
    },
    emptyTitle: {
      fontFamily: 'Inter',
      fontSize: 18,
      fontWeight: '700',
      color: colors.onSurface,
      marginTop: 16,
      marginBottom: 8,
    },
    emptySubtitle: {
      fontSize: 14,
      color: colors.outline,
      textAlign: 'center',
      lineHeight: 20,
    },
  }), [colors, wallpaperActive])

  // ── Derive counts per filter ──

  const filterCounts = useMemo(() => {
    const counts = new Map<ShowFilter, number>()
    for (const chip of filterChips) {
      counts.set(chip.key, 0)
    }
    for (const show of libraryShows) {
      const status = getShowStatus(show)
      counts.set(status, (counts.get(status) ?? 0) + 1)
      // Also increment "all"
      counts.set('all', (counts.get('all') ?? 0) + 1)
    }
    return counts
  }, [libraryShows, filterChips])

  // ── Filtered list ──

  const filteredShows = useMemo(() => {
    if (activeFilter === 'all') return libraryShows
    return libraryShows.filter((s) => getShowStatus(s) === activeFilter)
  }, [libraryShows, activeFilter])

  // ── Filter Chip ──

  function FilterChip({ chip, isActive, count, onPress }: FilterChipProps) {
    return (
      <Pressable
        style={[
          styles.chip,
          isActive && { backgroundColor: chip.color, borderColor: chip.color },
        ]}
        onPress={onPress}
      >
        <Text
          style={[
            styles.chipLabel,
            isActive
              ? { color: colors.onPrimary }
              : { color: chip.color },
          ]}
        >
          {chip.label}
        </Text>
        <View
          style={[
            styles.chipCount,
            isActive && { backgroundColor: 'rgba(0,0,0,0.2)' },
          ]}
        >
          <Text
            style={[
              styles.chipCountText,
              isActive
                ? { color: colors.onPrimary }
                : { color: chip.color },
            ]}
          >
            {count}
          </Text>
        </View>
      </Pressable>
    )
  }

  // ── Callbacks ──

  const toggleViewMode = useCallback(() => {
    setViewMode(isGrid ? 'thumbnail-list' : 'poster-grid')
  }, [isGrid, setViewMode])

  const handleMarkWatched = useCallback((showId: string) => {
    markWatched({ showId })
  }, [markWatched])

  const handleLongPress = useCallback((show: ShowWithUserData) => {
    hapticLight()
    setActionShow(show)
  }, [])

  const closeActions = useCallback(() => setActionShow(null), [])

  const handleResume = useCallback(
    (show: ShowWithUserData) => {
      resumeShow(show.id)
    },
    [resumeShow]
  )

  const handleRefresh = useCallback(() => {
    refetch()
    refetchStopped()
  }, [refetch, refetchStopped])

  const renderGridItem = useCallback(
    ({ item }: { item: ShowWithUserData }) => (
      <ShowCard show={item} onMarkWatched={handleMarkWatched} onLongPress={handleLongPress} />
    ),
    [handleMarkWatched, handleLongPress]
  )

  const renderListItem = useCallback(
    ({ item }: { item: ShowWithUserData }) => (
      <ShowListItem
        show={item}
        onMarkWatched={handleMarkWatched}
        onLongPress={handleLongPress}
        onResume={handleResume}
      />
    ),
    [handleMarkWatched, handleLongPress, handleResume]
  )

  const keyExtractor = useCallback((item: ShowWithUserData) => item.id, [])

  // ── Empty state ──

  const renderEmptyState = useCallback(() => {
    const label = filterChips.find((c) => c.key === activeFilter)?.label ?? ''
    return (
      <View style={styles.emptyState}>
        <Ionicons name="tv-outline" size={48} color={colors.outline} />
        <Text style={styles.emptyTitle}>No {label.toLowerCase()} shows</Text>
        <Text style={styles.emptySubtitle}>
          {activeFilter === 'all'
            ? 'Your show library is empty. Add shows from Discover.'
            : `No shows match the "${label}" filter.`}
        </Text>
      </View>
    )
  }, [activeFilter, filterChips])

  // ── Loading ──

  if (isLoading || stoppedLoading) {
    return (
      <View style={[styles.container, styles.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading shows...</Text>
      </View>
    )
  }

  // ── Render ──

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* ── AppBar ── */}
      <View style={styles.appBar}>
        <Pressable
          onPress={() => {
            hapticLight()
            router.back()
          }}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.appBarTitle}>All Shows</Text>
        <Pressable onPress={toggleViewMode} style={styles.gridToggle}>
          <Ionicons
            name={isGrid ? 'list-outline' : 'grid-outline'}
            size={20}
            color={colors.onSurfaceVariant}
          />
        </Pressable>
      </View>

      {/* ── Filter Chips ── */}
      <View style={styles.chipsContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsContent}
        >
          {filterChips.map((chip) => (
            <FilterChip
              key={chip.key}
              chip={chip}
              isActive={activeFilter === chip.key}
              count={filterCounts.get(chip.key) ?? 0}
              onPress={() => setActiveFilter(chip.key)}
            />
          ))}
        </ScrollView>
      </View>

      {/* ── Content ── */}
      <FlashList
        data={filteredShows}
        keyExtractor={keyExtractor}
        renderItem={isGrid ? renderGridItem : renderListItem}
        numColumns={isGrid ? 2 : 1}
        key={isGrid ? 'grid' : 'list'}
        contentContainerStyle={[
          styles.listContent,
          filteredShows.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={renderEmptyState}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching || stoppedRefetching}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
      />

      <ShowActionsSheet show={actionShow} onClose={closeActions} />
    </View>
  )
}
