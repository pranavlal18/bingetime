// ─── Shows Tab — TV Time-style Watch List + Upcoming ───
// Optimized: Uses derived hook for heavy computation, stable FlashList props

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from 'react-native'
import { FlashList } from '@shopify/flash-list'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect, router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { hapticLight } from '@/utils/haptics'
import { useShows, useMarkWatched } from '@/lib/queries/shows'
import { useDerivedShowLists } from '@/lib/queries/showsDerived'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'
import { useTheme } from '@/contexts/ThemeContext'
import { typography, spacing, borderRadius } from '@/theme'
import ShowCard from '@/components/shows/ShowCard'
import { ShowActionsSheet } from '@/components/shows/ShowActionsSheet'
import EpisodeCard from '@/components/shows/EpisodeCard'
import EpisodeSection from '@/components/shows/EpisodeSection'
import SkeletonEpisodeCard from '@/components/shows/SkeletonEpisodeCard'
import SkeletonBlock from '@/components/skeletons/SkeletonBlock'
import ShowsTabSwitcher from '@/components/shows/ShowsTabSwitcher'

import type { ShowWithUserData } from '@/lib/queries/shows'
import type { ShowsTabKind, ShowsListItem } from '@/types'

// ── Constants ──
const HAVENT_BATCH_SIZE = 20
// Grid estimate only (no getItemLayout): real height varies ~315–335px with
// 1 vs 2 title lines + optional episode count. A wrong fixed layout breaks
// FlashList scroll offsets; an estimate is safely corrected by measurement.
const GRID_ESTIMATED_ITEM_SIZE = 320
const LIST_ESTIMATED_ITEM_SIZE = 120

// ── Screen ──

export default function ShowsScreen() {
  const insets = useSafeAreaInsets()
  const [activeTab, setActiveTab] = useState<ShowsTabKind>('watchlist')
  const [haventLimit, setHaventLimit] = useState(5)
  const [actionShow, setActionShow] = useState<ShowWithUserData | null>(null)
  const viewMode = useAppStore((s) => s.showsViewMode)
  const setViewMode = useAppStore((s) => s.setShowsViewMode)
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)

  // ── Data hooks ──
  const { data: shows, isLoading: showsLoading, isRefetching, refetch } = useShows()
  const markWatchedMutation = useMarkWatched()

  // ── Derived data (all heavy computation moved to hook) ──
  const {
    watchListItems,
    watchNextEpisodes,
    newSeasonIds,
    upcomingItems,
    upcomingLoading,
    upcomingRefetching,
    refetchUpcoming,
    refetchHistory,
  } = useDerivedShowLists({
    shows,
    viewMode,
    activeTab,
    haventLimit,
    isShowsLoading: showsLoading,
  })

  const isGrid = viewMode === 'poster-grid'

  // ── Refs for stable callbacks ──
  // `any` deliberate: same ref serves grid (ShowWithUserData) and list
  // (ShowsListItem) FlashLists, only one mounted at a time.
  const watchListRef = useRef<any>(null)

  const lastFocusRef = useRef<number>(0)
  useFocusEffect(
    useCallback(() => {
      const now = Date.now()
      // Only refetch history if stale (>2m) — shows handles its own stale via useShows
      if (now - lastFocusRef.current > 120_000) {
        refetchHistory()
        lastFocusRef.current = now
      }
      watchListRef.current?.scrollToOffset({ offset: 0, animated: false })
    }, [refetchHistory])
  )

  // Auto-scroll to top when Watch Next data first loads
  const prevWatchNextLength = useRef(0)
  useEffect(() => {
    if (prevWatchNextLength.current === 0 && watchNextEpisodes.length > 0) {
      watchListRef.current?.scrollToOffset({ offset: 0, animated: true })
    }
    prevWatchNextLength.current = watchNextEpisodes.length
  }, [watchNextEpisodes.length])

  // ── Callbacks (stable refs) ──
  const handleMarkWatched = useCallback(
    (showId: string, seasonNumber?: number, episodeNumber?: number) => {
      markWatchedMutation.mutate({ showId, seasonNumber, episodeNumber })
    },
    [markWatchedMutation]
  )

  const toggleViewMode = useCallback(() => {
    setViewMode(isGrid ? 'thumbnail-list' : 'poster-grid')
  }, [isGrid, setViewMode])

  const handleRefresh = useCallback(() => {
    if (activeTab === 'watchlist') {
      refetch()
      refetchHistory()
    } else {
      refetchUpcoming()
    }
  }, [activeTab, refetch, refetchHistory, refetchUpcoming])

  const isRefreshing = activeTab === 'watchlist' ? isRefetching : upcomingRefetching

  // ── Render helpers (stable, no inline objects) ──

  // Dep on newSeasonIds is intentional: when async detection completes, a new
  // callback makes FlashList re-render items so badges appear. ShowCard's memo
  // then limits actual re-renders to cards whose badge/prop actually changed.
  const handleLongPress = useCallback((show: ShowWithUserData) => {
    hapticLight()
    setActionShow(show)
  }, [])

  const closeActions = useCallback(() => setActionShow(null), [])

  const renderGridItem = useCallback(
    ({ item }: { item: ShowWithUserData }) => (
      <ShowCard
        show={item}
        isNewSeason={newSeasonIds.includes(item.id)}
        onLongPress={handleLongPress}
      />
    ),
    [newSeasonIds, handleLongPress]
  )

  const renderEpisodeItem = useCallback(
    ({ item }: { item: ShowsListItem }) => {
      if (item.type === 'section-header') {
        return <EpisodeSection title={item.title} />
      }
      if (item.type === 'skeleton') {
        return <SkeletonEpisodeCard />
      }

      if (item.type === 'more') {
        return (
          <Pressable
            onPress={() => setHaventLimit((prev) => prev + HAVENT_BATCH_SIZE)}
            style={styles.moreButton}
            accessibilityRole="button"
            accessibilityLabel={`Load ${item.remaining} more episodes`}
          >
            <Text style={[styles.moreButtonText, { color: colors.primary }]}>
              More ({item.remaining} left)
            </Text>
            <Ionicons name="chevron-down" size={16} color={colors.primary} />
          </Pressable>
        )
      }
      return (
        <EpisodeCard
          data={item.data}
          sectionKind={item.sectionKind}
          onMarkWatched={handleMarkWatched}
        />
      )
    },
    // `styles` is closed over (declared below) — intentionally not in deps:
    // reading it here would hit TDZ during this render's dep evaluation.
    [handleMarkWatched, colors]
  )

  const gridKeyExtractor = useCallback((item: ShowWithUserData) => item.id, [])

  const episodeKeyExtractor = useCallback(
    (item: ShowsListItem, index: number) => {
      if (item.type === 'section-header') {
        return `header-${item.kind}-${index}`
      }
      if (item.type === 'skeleton') {
        return `skeleton-${item.kind}-${index}`
      }
      if (item.type === 'more') {
        return `more-${item.kind}-${index}`
      }
      return `ep-${item.data.showId}-${item.data.seasonNumber}-${item.data.episodeNumber}`
    },
    []
  )

  // ── Empty state ──
  const renderEmptyState = useCallback(() => {
    const isWatchList = activeTab === 'watchlist'

    if (isWatchList) {
      return (
        <View style={styles.emptyWrap}>
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="tv-outline" size={28} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Your watchlist is empty</Text>
            <Text style={styles.emptySubtitle}>Find shows you love and track every episode.</Text>
            <Pressable
              onPress={() => {
                hapticLight()
                router.replace('/(tabs)/discover')
              }}
              style={styles.emptyPrimaryBtn}
              accessibilityRole="button"
              accessibilityLabel="Find shows to add"
            >
              <Ionicons name="search-outline" size={18} color="#fff" />
              <Text style={styles.emptyPrimaryBtnText}>Find shows to add</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                hapticLight()
                router.replace('/(tabs)/discover')
              }}
              style={styles.emptySecondaryBtn}
              accessibilityRole="button"
              accessibilityLabel="Browse trending"
            >
              <Text style={styles.emptySecondaryBtnText}>Browse Trending</Text>
            </Pressable>
          </View>
          <Text style={styles.emptyHint}>Tip: add from Discover — trending, search & genres.</Text>
        </View>
      )
    }

    return (
      <View style={styles.emptyState}>
        <Ionicons name="calendar-outline" size={48} color={colors.outline} />
        <Text style={styles.emptyTitle}>No upcoming episodes</Text>
        <Text style={styles.emptySubtitle}>Check back later for upcoming episodes</Text>
      </View>
    )
  }, [activeTab, colors])

  // ── FlashList optimized props ──
  const gridFlashListProps = useMemo(() => ({
    estimatedItemSize: GRID_ESTIMATED_ITEM_SIZE,
    removeClippedSubviews: true,
    maxToRenderPerBatch: 10,
    windowSize: 5,
    showsVerticalScrollIndicator: false,
    persistentScrollbar: false,
  }), [])

  const listFlashListProps = useMemo(() => ({
    estimatedItemSize: LIST_ESTIMATED_ITEM_SIZE,
    removeClippedSubviews: true,
    maxToRenderPerBatch: 10,
    windowSize: 5,
    showsVerticalScrollIndicator: false,
    persistentScrollbar: false,
  }), [])

  const upcomingFlashListProps = useMemo(() => ({
    estimatedItemSize: LIST_ESTIMATED_ITEM_SIZE,
    removeClippedSubviews: true,
    maxToRenderPerBatch: 10,
    windowSize: 5,
    showsVerticalScrollIndicator: false,
    persistentScrollbar: false,
  }), [])

  // ── Styles ──
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          backgroundColor: wallpaperActive ? 'transparent' : colors.surface,
        },
        loadingText: {
          fontSize: 14,
          color: colors.outline,
          marginTop: spacing.stackSm,
        },

        // TopAppBar
        topAppBar: {
          position: 'relative',
          backgroundColor: colors.surfaceContainer,
        },
        gridToggle: {
          position: 'absolute',
          right: spacing.marginMobile,
          top: 2,
          width: 44,
          height: 44,
          borderRadius: borderRadius.full,
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 10,
        },

        // List
        listContent: {
          paddingHorizontal: spacing.marginMobile,
          paddingBottom: 24,
          paddingTop: spacing.unit,
        },
        listContentTight: {
          paddingBottom: 24,
          paddingTop: spacing.unit,
        },
        listContentEmpty: {
          flexGrow: 1,
          justifyContent: 'center',
        },

        // More button
        moreButton: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: 14,
          paddingHorizontal: spacing.marginMobile,
          gap: 6,
        },
        moreButtonText: {
          fontSize: 13,
          fontWeight: '600',
        },

        // Empty — watchlist upgraded card
        emptyWrap: {
          alignItems: 'center',
          paddingHorizontal: 20,
          paddingTop: 8,
        },
        emptyCard: {
          alignItems: 'center',
          backgroundColor: colors.surfaceContainer,
          borderRadius: 24,
          padding: 32,
          width: '100%',
          borderWidth: 1,
          borderColor: colors.outlineVariant,
        },
        emptyIconCircle: {
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: colors.surfaceContainerHigh,
          justifyContent: 'center',
          alignItems: 'center',
          marginBottom: 16,
        },
        emptyPrimaryBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          backgroundColor: colors.accent,
          borderRadius: 16,
          height: 48,
          paddingHorizontal: 20,
          width: '100%',
          marginTop: 20,
        },
        emptyPrimaryBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },
        emptySecondaryBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 16,
          height: 44,
          paddingHorizontal: 20,
          width: '100%',
          marginTop: 10,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
        },
        emptySecondaryBtnText: { fontSize: 14, fontWeight: '600', color: colors.onSurfaceVariant },
        emptyHint: {
          fontSize: 12,
          color: colors.outline,
          textAlign: 'center',
          marginTop: 12,
          lineHeight: 16,
        },
        // Legacy upcoming empty
        emptyState: {
          alignItems: 'center',
          paddingHorizontal: 40,
        },
        emptyTitle: {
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
      }),
    [colors, wallpaperActive]
  )

  // ── Render Watchlist (list or grid) ──
  const renderWatchlist = useCallback(() => {
    if (isGrid) {
      return (
        <FlashList
          ref={watchListRef}
          data={shows || []}
          keyExtractor={gridKeyExtractor}
          renderItem={renderGridItem}
          numColumns={2}
          key="grid"
          contentContainerStyle={[
            styles.listContent,
            (shows?.length ?? 0) === 0 && styles.listContentEmpty,
          ]}
          ListEmptyComponent={renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          {...gridFlashListProps}
        />
      )
    }

    // watchListItems is fully built (incl. skeletons) in useDerivedShowLists —
    // no hook calls allowed inside this callback (Rules of Hooks).
    return (
      <FlashList
        ref={watchListRef}
        data={watchListItems}
        keyExtractor={episodeKeyExtractor}
        renderItem={renderEpisodeItem}
        key="watchlist-list"
        contentContainerStyle={[
          styles.listContentTight,
          watchListItems.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={renderEmptyState}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        {...listFlashListProps}
      />
    )
  }, [
    isGrid,
    shows,
    watchListItems,
    isRefetching,
    handleRefresh,
    renderEmptyState,
    gridKeyExtractor,
    renderGridItem,
    episodeKeyExtractor,
    renderEpisodeItem,
    gridFlashListProps,
    listFlashListProps,
    styles,
  ])

  // ── Render ──
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* TopAppBar — compact, matches TV Time style */}
      <View style={styles.topAppBar}>
        <ShowsTabSwitcher activeTab={activeTab} onTabChange={setActiveTab} />

        {/* Right actions */}
        {activeTab === 'watchlist' && (
          <Pressable onPress={toggleViewMode} style={styles.gridToggle}>
            <Ionicons
              name={isGrid ? 'list-outline' : 'grid-outline'}
              size={20}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
        )}
      </View>

      {/* Content — separate FlashList for each tab */}
      {activeTab === 'watchlist' && <View style={{ flex: 1 }}>{renderWatchlist()}</View>}

      {activeTab === 'upcoming' && (
        upcomingLoading && upcomingItems.length === 0 ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 24, paddingTop: spacing.unit }}
            showsVerticalScrollIndicator={false}
          >
            {/* Section header pill skeleton */}
            <View
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: spacing.gutter,
                paddingVertical: spacing.stackSm - 2,
                marginBottom: spacing.stackSm,
                marginHorizontal: spacing.marginMobile,
                marginTop: spacing.stackMd,
              }}
            >
              <SkeletonBlock width={100} height={14} borderRadius={7} />
            </View>
            <SkeletonEpisodeCard />
            <SkeletonEpisodeCard />

            {/* Another section */}
            <View
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: spacing.gutter,
                paddingVertical: spacing.stackSm - 2,
                marginBottom: spacing.stackSm,
                marginHorizontal: spacing.marginMobile,
                marginTop: spacing.stackMd,
              }}
            >
              <SkeletonBlock width={130} height={14} borderRadius={7} />
            </View>
            <SkeletonEpisodeCard />
            <SkeletonEpisodeCard />
            <SkeletonEpisodeCard />

            {/* Another section */}
            <View
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: spacing.gutter,
                paddingVertical: spacing.stackSm - 2,
                marginBottom: spacing.stackSm,
                marginHorizontal: spacing.marginMobile,
                marginTop: spacing.stackMd,
              }}
            >
              <SkeletonBlock width={160} height={14} borderRadius={7} />
            </View>
            <SkeletonEpisodeCard />
            <SkeletonEpisodeCard />
          </ScrollView>
        ) : (
          <FlashList
            data={upcomingItems}
            keyExtractor={episodeKeyExtractor}
            renderItem={renderEpisodeItem}
            key="upcoming"
            contentContainerStyle={[
              styles.listContentTight,
              upcomingItems.length === 0 && styles.listContentEmpty,
            ]}
            ListEmptyComponent={renderEmptyState}
            refreshControl={
              <RefreshControl
                refreshing={upcomingRefetching}
                onRefresh={handleRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
            {...upcomingFlashListProps}
          />
        )
      )}

      <ShowActionsSheet show={actionShow} onClose={closeActions} />
    </View>
  )
}