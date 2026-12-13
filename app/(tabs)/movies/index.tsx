// ─── Movies Tab — Premium Streaming App Design ───
// Netflix / Letterboxd inspired, dark purple theme
// Matches Shows tab card sizing with grid/list toggle
// Optimized: FlashList props, stable callbacks, no inline style functions

import { useCallback, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  RefreshControl,
} from 'react-native'
import { FlashList } from '@shopify/flash-list'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { useMovies, useToggleMovieWatched, useRefreshMovieReleaseDates } from '@/lib/queries/movies'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'
import { useEffect } from 'react'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import AnimatedPoster from '@/components/ui/AnimatedPoster'
import MovieListItem from '@/components/movies/MovieListItem'
import SkeletonBlock from '@/components/skeletons/SkeletonBlock'
import { typography, borderRadius, spacing } from '@/theme'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import type { MovieWithUserData } from '@/lib/queries/movies'

// ── Constants ──
const SCREEN_WIDTH = Dimensions.get('window').width
const CARD_WIDTH = (SCREEN_WIDTH - 40 - 16) / 2 // 40 outer margins, 16 gap = 2 cols
const PAGE_PADDING = 20
// Estimate only (no getItemLayout): real height varies ~310–335px with
// title lines/meta presence; wrong fixed layout corrupts scroll offsets.
const GRID_ESTIMATED_ITEM_SIZE = 320
const LIST_ESTIMATED_ITEM_SIZE = 110

// ── Screen Content ──

function MoviesScreenContent() {
  const insets = useSafeAreaInsets()
  const [activeSegment, setActiveSegment] = useState<'watchlist' | 'upcoming'>('watchlist')
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchVisible, setIsSearchVisible] = useState(false)
  const viewMode = useAppStore((s) => s.moviesViewMode)
  const setViewMode = useAppStore((s) => s.setMoviesViewMode)
  const hasRunReleaseDateSync = useAppStore((s) => s.hasRunReleaseDateSync)
  const setHasRunReleaseDateSync = useAppStore((s) => s.setHasRunReleaseDateSync)
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)

  const { data: movies, isLoading, isRefetching, refetch } = useMovies()
  const toggleWatched = useToggleMovieWatched()
  const refreshReleaseDates = useRefreshMovieReleaseDates()

  // One-time migration: fix release_date for movies added before real dates were stored
  useEffect(() => {
    if (hasRunReleaseDateSync) return
    setHasRunReleaseDateSync(true)
    refreshReleaseDates.mutate()
  }, [hasRunReleaseDateSync, setHasRunReleaseDateSync, refreshReleaseDates])

  const isGrid = viewMode === 'poster-grid'

  const toggleViewMode = useCallback(() => {
    setViewMode(isGrid ? 'thumbnail-list' : 'poster-grid')
  }, [isGrid, setViewMode])

  const handleToggleWatched = useCallback((movieId: string) => {
    toggleWatched.mutate(movieId)
  }, [toggleWatched])

  // ── Refs for stable callbacks ──
  const colorsRef = useRef(colors)
  colorsRef.current = colors

  // ── Stable segmented control component ──
  const SegmentedControl = useMemo(() => {
    return function SegmentedControl({
      active,
      onChange,
    }: {
      active: 'watchlist' | 'upcoming'
      onChange: (key: 'watchlist' | 'upcoming') => void
    }) {
      const c = colorsRef.current
      return (
        <View style={{ paddingHorizontal: PAGE_PADDING, marginBottom: 20 }}>
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: c.surfaceContainerLow,
              borderRadius: 100,
              padding: 4,
            }}
          >
            <Pressable
              style={{
                flex: 1,
                height: 44,
                justifyContent: 'center',
                alignItems: 'center',
                borderRadius: 100,
                backgroundColor: active === 'watchlist' ? c.primary : 'transparent',
                shadowColor: active === 'watchlist' ? c.primary : 'transparent',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: active === 'watchlist' ? 0.3 : 0,
                shadowRadius: 8,
                elevation: active === 'watchlist' ? 6 : 0,
              }}
              onPress={() => onChange('watchlist')}
              accessibilityRole="radio"
              accessibilityState={{ selected: active === 'watchlist' }}
            >
              <Text
                style={{
                  fontFamily: 'Inter',
                  fontSize: 14,
                  fontWeight: '600',
                  color: active === 'watchlist' ? c.onPrimary : c.onSurfaceVariant,
                }}
              >
                Watchlist
              </Text>
            </Pressable>
            <Pressable
              style={{
                flex: 1,
                height: 44,
                justifyContent: 'center',
                alignItems: 'center',
                borderRadius: 100,
                backgroundColor: active === 'upcoming' ? c.primary : 'transparent',
                shadowColor: active === 'upcoming' ? c.primary : 'transparent',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: active === 'upcoming' ? 0.3 : 0,
                shadowRadius: 8,
                elevation: active === 'upcoming' ? 6 : 0,
              }}
              onPress={() => onChange('upcoming')}
              accessibilityRole="radio"
              accessibilityState={{ selected: active === 'upcoming' }}
            >
              <Text
                style={{
                  fontFamily: 'Inter',
                  fontSize: 14,
                  fontWeight: '600',
                  color: active === 'upcoming' ? c.onPrimary : c.onSurfaceVariant,
                }}
              >
                Upcoming
              </Text>
            </Pressable>
          </View>
        </View>
      )
    }
  }, [])

  // ── Grid item component ──
  // Own useTheme + local styles: a useMemo([]) factory closing over the
  // parent's first-render `styles` would freeze the first theme forever.
  // As a rendered component it may call hooks (stable order per instance);
  // the factory itself calls none. Identity stays stable via useMemo([]).
  const MovieCardGrid = useMemo(() => {
    return function MovieCardGrid({ movie }: { movie: MovieWithUserData }) {
      const { colors: c } = useTheme()
      const gridStyles = useMemo(
        () =>
          StyleSheet.create({
            card: { width: CARD_WIDTH },
            cardPressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
            posterContainer: {
              width: CARD_WIDTH,
              height: CARD_WIDTH * 1.5,
              borderRadius: 16,
              overflow: 'hidden',
              backgroundColor: c.surfaceDim,
              position: 'relative',
              borderWidth: 1,
              borderColor: c.outlineVariant,
            },
            title: {
              fontSize: typography.bodyXs.fontSize,
              color: c.onSurface,
              fontWeight: '600',
              marginTop: 8,
              lineHeight: 18,
            },
            metaText: {
              fontSize: typography.bodyXs.fontSize,
              color: c.onSurfaceVariant,
              marginTop: spacing.unit,
              opacity: 0.7,
            },
          }),
        [c]
      )
      const posterUrl = getImageUrl(movie.poster_path, 'w342')
      const year = movie.release_date?.slice(0, 4)
      const genre = movie.genres?.[0] ?? null
      const metaText = year && genre ? `${year} • ${genre}` : year ?? genre ?? ''

      const handlePress = useCallback(() => {
        hapticLight()
        router.push(`/movie/${movie.id}`)
      }, [movie.id])

      return (
        <View style={{ width: CARD_WIDTH, marginBottom: 16 }}>
          <Pressable
            style={({ pressed }) => [gridStyles.card, pressed && gridStyles.cardPressed]}
            onPress={handlePress}
            accessibilityRole="button"
            accessibilityLabel={`${movie.title}, ${year || 'unknown year'}`}
          >
            {/* Poster */}
            <View style={gridStyles.posterContainer}>
              <AnimatedPoster uri={posterUrl} style={StyleSheet.absoluteFill} />
            </View>

            {/* Title */}
            <Text style={gridStyles.title} numberOfLines={2}>
              {movie.title}
            </Text>

            {/* Year • Genre */}
            {metaText ? (
              <Text style={gridStyles.metaText} numberOfLines={1}>
                {metaText}
              </Text>
            ) : null}
          </Pressable>
        </View>
      )
    }
  }, [])

  const renderItem = useCallback(
    ({ item }: { item: MovieWithUserData }) => {
      if (isGrid) {
        return <MovieCardGrid movie={item} />
      }
      return <MovieListItem movie={item} onMarkWatched={handleToggleWatched} />
    },
    [isGrid, handleToggleWatched, MovieCardGrid]
  )

  const keyExtractor = useCallback((item: MovieWithUserData) => item.id, [])

  // Filter movies based on segment + search query
  const filteredMovies = useMemo(() => {
    try {
      if (!movies) return []

      // Only unwatched movies in this tab (watched → Profile → All Movies)
      const unwatched = movies.filter((m) => !m.watched && m.is_watchlist)

      const today = new Date().toISOString().slice(0, 10) // "2026-07-13"

      const segmentFiltered = activeSegment === 'watchlist'
        ? unwatched.filter((m) => !m.release_date || String(m.release_date).slice(0, 10) <= today)
        : unwatched.filter((m) => m.release_date && String(m.release_date).slice(0, 10) > today)

      if (!searchQuery.trim()) return segmentFiltered

      const q = searchQuery.trim().toLowerCase()
      return segmentFiltered.filter((m) => m.title.toLowerCase().includes(q))
    } catch (e) {
      if (__DEV__) console.error('🔥 [MoviesTab] filter error:', e)
      return []
    }
  }, [movies, activeSegment, searchQuery])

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

  // ── Styles ──
  const styles = useMemo(
    () =>
      StyleSheet.create({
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

        // ── AppBar (matches Shows tab) ──
        appBar: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: PAGE_PADDING,
          height: 64,
        },
        appBarTitle: {
          fontFamily: 'Inter',
          fontSize: 24,
          fontWeight: '700',
          color: colors.primary,
          letterSpacing: -0.02,
        },
        appBarRight: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
        },
        appBarBtn: {
          width: 44,
          height: 44,
          borderRadius: borderRadius.full,
          justifyContent: 'center',
          alignItems: 'center',
        },

        // ── Search Bar ──
        searchBar: {
          flexDirection: 'row',
          alignItems: 'center',
          marginHorizontal: PAGE_PADDING,
          marginBottom: spacing.stackSm,
          backgroundColor: colors.surfaceContainerLow,
          borderRadius: borderRadius.full,
          paddingHorizontal: spacing.gutter,
          height: 44,
          gap: spacing.stackSm,
        },
        searchInput: {
          flex: 1,
          fontSize: typography.bodyMd.fontSize,
          color: colors.onSurface,
          height: '100%',
        },
        appBarBtnActive: {
          backgroundColor: colors.surfaceContainerHigh,
        },

        // ── Section ──
        listHeader: {
          paddingTop: 4,
        },

        // ── List ──
        listContent: {
          paddingHorizontal: spacing.marginMobile,
          paddingBottom: 32,
        },
        listContentEmpty: {
          flexGrow: 1,
          justifyContent: 'center',
        },

        // ── Grid Card Styles (no inline functions) ──
        gridCard: {
          width: CARD_WIDTH,
        },
        gridPosterContainer: {
          width: CARD_WIDTH,
          height: CARD_WIDTH * 1.5,
          borderRadius: 16,
          overflow: 'hidden',
          backgroundColor: colors.surfaceDim,
          position: 'relative',
          borderWidth: 1,
          borderColor: colors.outlineVariant,
        },
        gridTitle: {
          fontSize: typography.bodyXs.fontSize,
          color: colors.onSurface,
          fontWeight: '600',
          marginTop: 8,
          lineHeight: 18,
        },
        gridMetaText: {
          fontSize: typography.bodyXs.fontSize,
          color: colors.onSurfaceVariant,
          marginTop: spacing.unit,
          opacity: 0.7,
        },

        // ── Empty State ──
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
        emptyPrimaryBtnText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: '#fff' },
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
        emptySecondaryBtnText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.onSurfaceVariant },
        emptyHint: {
          fontFamily: 'Inter',
          fontSize: 12,
          color: colors.outline,
          textAlign: 'center',
          marginTop: 12,
          lineHeight: 16,
        },
        emptyState: {
          alignItems: 'center',
          paddingHorizontal: 48,
        },
        emptyIconContainer: {
          width: 88,
          height: 88,
          borderRadius: 44,
          backgroundColor: colors.surfaceContainerHigh,
          justifyContent: 'center',
          alignItems: 'center',
          marginBottom: 20,
        },
        emptyTitle: {
          fontFamily: 'Inter',
          fontSize: 18,
          fontWeight: '700',
          color: colors.onSurface,
          marginBottom: 8,
        },
        emptySubtitle: {
          fontFamily: 'Inter',
          fontSize: 14,
          fontWeight: '400',
          color: colors.outline,
          textAlign: 'center',
          lineHeight: 20,
        },
      }),
    [colors, wallpaperActive]
  )

  // Empty state — watchlist gets rich card with CTA, upcoming stays subtle
  const emptyState = useMemo(() => {
    if (isLoading) return null
    if (activeSegment === 'watchlist') {
      return (
        <View style={styles.emptyWrap}>
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconContainer}>
              <Ionicons name="film-outline" size={28} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Your watchlist is empty</Text>
            <Text style={styles.emptySubtitle}>Find movies you love and keep your list fresh.</Text>
            <Pressable
              onPress={() => {
                hapticLight()
                router.replace('/(tabs)/discover')
              }}
              style={styles.emptyPrimaryBtn}
              accessibilityRole="button"
              accessibilityLabel="Find movies to add"
            >
              <Ionicons name="search-outline" size={18} color="#fff" />
              <Text style={styles.emptyPrimaryBtnText}>Find movies to add</Text>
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
        <View style={styles.emptyIconContainer}>
          <Ionicons name="film-outline" size={56} color={colors.outlineVariant} />
        </View>
        <Text style={styles.emptyTitle}>No upcoming movies</Text>
        <Text style={styles.emptySubtitle}>Movies you add that aren&apos;t released yet will appear here</Text>
      </View>
    )
  }, [isLoading, activeSegment, colors, styles])

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* ── AppBar ── */}
      <View style={styles.appBar}>
        <Text style={styles.appBarTitle}>Movies</Text>
        <View style={styles.appBarRight}>
          {/* View mode toggle — matches Shows tab */}
          <Pressable onPress={toggleViewMode} style={styles.appBarBtn}>
            <Ionicons
              name={isGrid ? 'grid-outline' : 'list-outline'}
              size={20}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
          <Pressable
            style={[styles.appBarBtn, isSearchVisible && styles.appBarBtnActive]}
            onPress={() => {
              setIsSearchVisible((v) => !v)
              if (isSearchVisible) setSearchQuery('')
            }}
          >
            <Ionicons
              name={isSearchVisible ? 'close-outline' : 'search-outline'}
              size={20}
              color={isSearchVisible ? colors.primary : colors.onSurfaceVariant}
            />
          </Pressable>
        </View>
      </View>

      {/* ── Search Bar ── */}
      {isSearchVisible && (
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
          <TextInput
            style={styles.searchInput}
            placeholder={`Search ${activeSegment === 'watchlist' ? 'watchlist' : 'upcoming'}...`}
            placeholderTextColor={colors.outline}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.onSurfaceVariant} />
            </Pressable>
          )}
        </View>
      )}

      {/* ── Segment control (always visible) ── */}
      <View style={styles.listHeader}>
        <SegmentedControl
          active={activeSegment}
          onChange={setActiveSegment}
        />
      </View>

      {/* ── Content ── */}
      {isLoading ? (
        <View style={{ flex: 1 }}>
          {isGrid ? (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                paddingHorizontal: spacing.marginMobile,
                gap: 16,
              }}
            >
              {[1, 2, 3, 4].map((i) => (
                <View key={i} style={{ width: CARD_WIDTH, marginBottom: 16 }}>
                  <SkeletonBlock
                    width={CARD_WIDTH}
                    height={CARD_WIDTH * 1.5}
                    borderRadius={16}
                  />
                  <View style={{ marginTop: 8, gap: 4 }}>
                    <SkeletonBlock width="80%" height={14} borderRadius={4} />
                    <SkeletonBlock width="50%" height={12} borderRadius={4} />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={{ paddingHorizontal: spacing.marginMobile, gap: 8 }}>
              {[1, 2, 3].map((i) => (
                <View
                  key={i}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: colors.surfaceContainer,
                    borderRadius: borderRadius.lg,
                    padding: 12,
                  }}
                >
                  <SkeletonBlock width={48} height={72} borderRadius={8} />
                  <View style={{ flex: 1, marginLeft: 12, gap: 6 }}>
                    <SkeletonBlock width="60%" height={16} borderRadius={4} />
                    <SkeletonBlock width="35%" height={14} borderRadius={4} />
                  </View>
                  <SkeletonBlock width={20} height={20} borderRadius={10} />
                </View>
              ))}
            </View>
          )}
        </View>
      ) : (
        <FlashList
          data={filteredMovies}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          numColumns={isGrid ? 2 : 1}
          key={isGrid ? 'grid' : 'list'}
          contentContainerStyle={[
            styles.listContent,
            filteredMovies.length === 0 && styles.listContentEmpty,
          ]}
          ListEmptyComponent={emptyState}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          {...(isGrid ? gridFlashListProps : listFlashListProps)}
        />
      )}
    </View>
  )
}

export default function MoviesScreen() {
  return (
    <ErrorBoundary>
      <MoviesScreenContent />
    </ErrorBoundary>
  )
}