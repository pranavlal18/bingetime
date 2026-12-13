// ─── Movie Detail — Stitch-aligned ───

import { useCallback, useEffect, useRef, useMemo, useState } from 'react'
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
  Animated,
  Platform,
} from 'react-native'
import { useLocalSearchParams, router, Stack } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import {
  useMovie,
  useSharedCatalogMovie,
  useSetMovieWatchMedium,
  useToggleMovieWatched,
  useToggleMovieFavorite,
} from '@/lib/queries/movies'
import type { WatchMedium } from '@/types'
import { getMovieDetails, getImageUrl } from '@/lib/tmdb'
import { useQuery } from '@tanstack/react-query'
import LibraryToggle from '@/components/ui/LibraryToggle'
import FavoriteToggle from '@/components/ui/FavoriteToggle'
import ErrorState from '@/components/ui/ErrorState'
import CastRow from '@/components/detail/CastRow'
import TappableLogoPills from '@/components/detail/TappableLogoPills'
import { useTitleCredits } from '@/lib/queries/credits'
import { TitleFriendsSection } from '@/components/friends/TitleFriendsSection'
import { typography, spacing, borderRadius } from '@/theme'
import { useTheme } from '@/contexts/ThemeContext'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

const { width: SCREEN_WIDTH } = Dimensions.get('window')
const BACKDROP_HEIGHT = 320

const WATCH_VENUE_OPTIONS: Array<{
  key: WatchMedium
  label: string
  icon: keyof typeof Ionicons.glyphMap
}> = [
  { key: 'theater', label: 'Theater', icon: 'ticket-outline' },
  { key: 'ott', label: 'OTT', icon: 'play-circle-outline' },
  { key: 'home', label: 'Home / TV', icon: 'home-outline' },
]

const OTT_PLATFORM_CHIPS = [
  'Netflix',
  'Prime Video',
  'Disney+',
  'Apple TV+',
  'JioHotstar',
  'Max',
  'Hulu',
  'Other',
] as const

export default function MovieDetailScreen() {
  const { id, title: paramTitle, poster: paramPoster } = useLocalSearchParams<{
    id: string
    title?: string
    poster?: string
  }>()
  const rawId = Array.isArray(id) ? id[0] : (id ?? '')
  const fallbackTitle = Array.isArray(paramTitle) ? paramTitle[0] : paramTitle
  const fallbackPoster = Array.isArray(paramPoster) ? paramPoster[0] : paramPoster
  const insets = useSafeAreaInsets()
  const scrollY = useRef(new Animated.Value(0)).current
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)


  const styles = useMemo(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: wallpaperActive ? 'transparent' : colors.surface,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: typography.bodyMd.fontSize,
    color: colors.onSurfaceVariant,
    marginTop: 12,
    marginBottom: 16,
  },
  goBackButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: colors.surfaceContainer,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  goBackText: {
    color: colors.primary,
    fontSize: typography.bodySm.fontSize,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },

  // ── Backdrop ──
  backdropContainer: {
    width: SCREEN_WIDTH,
    height: BACKDROP_HEIGHT,
    position: 'relative',
  },
  backdrop: {
    width: '100%',
    height: '100%',
  },
  backdropPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceContainer,
  },
  gradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 160,
  },
  backButton: {
    position: 'absolute',
    top: 8,
    left: spacing.marginMobile,
    width: 44,
    height: 44,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  actionOverlay: {
    position: 'absolute',
    right: spacing.marginMobile,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  // ── Info ──
  infoSection: {
    marginTop: -40,
    paddingHorizontal: spacing.marginMobile,
  },

  titleRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 16,
  },
  posterThumb: {
    width: 90,
    height: 135,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceContainer,
  },
  posterPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleMeta: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 4,
  },
  title: {
    fontSize: typography.headlineSm.fontSize,
    fontWeight: '700',
    color: colors.onSurface,
    lineHeight: typography.headlineSm.lineHeight,
    marginBottom: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  metaText: {
    fontSize: typography.labelMd.fontSize,
    fontWeight: '500',
    letterSpacing: typography.labelMd.letterSpacing,
    color: colors.onSurfaceVariant,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: borderRadius.full,
    backgroundColor: colors.onSurfaceVariant,
    opacity: 0.5,
  },

  // ── Watch / Watched ──
  watchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.full,
    paddingVertical: 14,
    paddingHorizontal: 24,
    marginBottom: 24,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  watchButtonPressed: {
    transform: [{ scale: 0.98 }],
  },
  watchButtonText: {
    fontSize: typography.bodyMd.fontSize,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  watchedButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderRadius: borderRadius.full,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: 'rgba(76, 175, 80, 0.3)',
  },
  watchedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  venueBadgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: borderRadius.full,
    paddingVertical: 14,
    paddingHorizontal: 14,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  venueBadgeBtnActive: {
    backgroundColor: 'rgba(208, 188, 255, 0.14)',
    borderColor: colors.primary,
  },
  venueBadgeText: {
    fontSize: typography.labelMd.fontSize,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  venuePromptCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: 12,
    marginBottom: 24,
    gap: 10,
  },
  venuePromptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  venuePromptTitle: {
    fontFamily: 'Inter',
    fontSize: typography.labelMd.fontSize,
    fontWeight: '600',
    color: colors.onSurface,
  },
  venuePromptHint: {
    fontFamily: 'Inter',
    fontSize: 11,
    color: colors.outline,
  },
  venuePillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  venuePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerHighest,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  venuePillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  venuePillText: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
  },
  ottSubRow: {
    gap: 6,
    paddingTop: 2,
  },
  ottChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerHighest,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  ottChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  ottChipText: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  watchedText: {
    fontSize: typography.labelMd.fontSize,
    fontWeight: '600',
    letterSpacing: typography.labelMd.letterSpacing,
    color: colors.success,
  },

  // ── Section ──
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: typography.bodyLg.fontSize,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: 12,
  },
  overviewText: {
    fontSize: typography.bodyMd.fontSize,
    color: colors.onSurfaceVariant,
    lineHeight: typography.bodyMd.lineHeight,
  },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.stackMd,
  },
  detailItem: {
    flex: 1,
    minWidth: 120,
    gap: 4,
  },
  detailLabel: {
    fontFamily: 'Inter',
    fontSize: typography.bodyXs.fontSize,
    fontWeight: '600',
    lineHeight: typography.bodyXs.lineHeight,
    color: colors.outline,
    textTransform: 'uppercase',
  },
  detailValue: {
    fontFamily: 'Inter',
    fontSize: typography.bodyMd.fontSize,
    fontWeight: '500',
    lineHeight: typography.bodyMd.lineHeight,
    color: colors.onSurface,
  },
  genreChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  genreChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors.secondaryContainer,
  },
  genreChipPressed: {
    opacity: 0.6,
  },
  genreChipText: {
    fontFamily: 'Inter',
    fontSize: typography.labelSm.fontSize,
    fontWeight: '600',
    lineHeight: typography.labelSm.lineHeight,
    color: colors.onSecondaryContainer,
  },
}), [colors, wallpaperActive])

  // Detect if the id param is a TMDb ID (numeric) vs a UUID
  const isTmdbIdParam = /^\d+$/.test(rawId)

  const { data: movie, isLoading, error, refetch } = useMovie(rawId)
  const {
    data: catalogMovie,
    isLoading: catalogLoading,
    refetch: refetchCatalog,
  } = useSharedCatalogMovie(rawId, !movie)
  const toggleWatchedMutation = useToggleMovieWatched()
  const setWatchMediumMutation = useSetMovieWatchMedium()
  const toggleFavoriteMutation = useToggleMovieFavorite()
  const [showVenuePrompt, setShowVenuePrompt] = useState(false)
  const autoHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Resolve TMDb ID — either from user library, shared catalog, or URL param
  const resolvedTmdbId =
    movie?.tmdb_id ?? catalogMovie?.tmdb_id ?? (isTmdbIdParam ? parseInt(rawId, 10) : null)

  const {
    data: tmdbDetails,
    isLoading: tmdbLoading,
    isError: tmdbError,
    refetch: refetchTmdb,
  } = useQuery({
    queryKey: ['tmdb', 'movie-details', resolvedTmdbId],
    queryFn: () => getMovieDetails(resolvedTmdbId!),
    enabled: !!resolvedTmdbId,
    staleTime: 1000 * 60 * 60,
    retry: 1,
  })

  const { data: credits, isLoading: castLoading, refetch: refetchCredits } = useTitleCredits(
    resolvedTmdbId,
    'movie'
  )

  const backdropUrl = tmdbDetails ? getImageUrl(tmdbDetails.backdrop_path ?? null, 'w780') : null
  const posterUrl = getImageUrl(movie?.poster_path ?? null, 'w342')
  const catalogPosterUrl = getImageUrl(catalogMovie?.poster_path ?? null, 'w342')
  const tmdbPosterUrl = tmdbDetails ? getImageUrl(tmdbDetails.poster_path ?? null, 'w342') : null
  const paramPosterUrl = fallbackPoster ? getImageUrl(fallbackPoster, 'w342') : null
  const displayPoster = posterUrl || catalogPosterUrl || tmdbPosterUrl || paramPosterUrl

  const year =
    movie?.release_date?.slice(0, 4) ||
    catalogMovie?.release_date?.slice(0, 4) ||
    tmdbDetails?.release_date?.slice(0, 4) ||
    null
  const dbRuntime = movie?.runtime ?? catalogMovie?.runtime ?? null
  const runtimeMinutes = dbRuntime
    ? dbRuntime > 600
      ? Math.round(dbRuntime / 60)
      : dbRuntime
    : tmdbDetails?.runtime ?? null
  const runtimeDisplay = runtimeMinutes
    ? `${Math.floor(runtimeMinutes / 60)}h ${runtimeMinutes % 60}m`
    : null
  const isWatched = movie?.watched ?? false
  const watchMedium = movie?.watch_medium ?? null
  const activeVenue = WATCH_VENUE_OPTIONS.find((v) => v.key === watchMedium) ?? null
  const overview = tmdbDetails?.overview || 'No overview available.'
  const displayTitle = movie?.title || catalogMovie?.title || tmdbDetails?.title || fallbackTitle || 'Unknown'

  useEffect(() => {
    return () => {
      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current)
    }
  }, [])

  const clearAutoHide = useCallback(() => {
    if (autoHideTimerRef.current) {
      clearTimeout(autoHideTimerRef.current)
      autoHideTimerRef.current = null
    }
  }, [])

  const handleToggleWatched = useCallback(async () => {
    if (!movie) return
    const markingWatched = !movie.watched
    clearAutoHide()
    try {
      await toggleWatchedMutation.mutateAsync(movie.id)
      if (markingWatched) {
        setShowVenuePrompt(true)
        autoHideTimerRef.current = setTimeout(() => {
          setShowVenuePrompt(false)
          autoHideTimerRef.current = null
        }, 7000)
      } else {
        setShowVenuePrompt(false)
      }
    } catch {
      // handled in mutation
    }
  }, [movie, toggleWatchedMutation, clearAutoHide])

  const handleBack = useCallback(() => {
    hapticLight()
    router.back()
  }, [])

  // ── Loading ──
  const hasPreviewData = Boolean(
    movie || catalogMovie || tmdbDetails || fallbackTitle || fallbackPoster
  )
  const isInitialLoading =
    !hasPreviewData && (isLoading || catalogLoading || (isTmdbIdParam && tmdbLoading))
  if (isInitialLoading) {
    return (
      <View style={[styles.container, styles.centered, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Pressable
          onPress={handleBack}
          style={[styles.backButton, { top: insets.top + 8 }]}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={24} color={colors.primary} />
        </Pressable>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  // ── Error ──
  // UUID param failed in DB, or no local/catalog/TMDB/fallback data could be resolved
  const isRealDbError = error && !movie && !isTmdbIdParam
  if (isRealDbError || !hasPreviewData) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ErrorState
          title="Could not load movie details"
          onRetry={() => {
            refetch()
            refetchCatalog()
            refetchTmdb()
            refetchCredits()
          }}
          onGoBack={handleBack}
        />
      </View>
    )
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <Animated.ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: Platform.OS !== 'web' }
        )}
        scrollEventThrottle={16}
      >
        {/* ── Backdrop Hero — Stitch design ── */}
        <View style={styles.backdropContainer}>
          {backdropUrl ? (
            <Image
              source={{ uri: backdropUrl }}
              style={styles.backdrop}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : displayPoster ? (
            <Image
              source={{ uri: displayPoster }}
              style={styles.backdrop}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.backdropPlaceholder} />
          )}

          {/* Gradient overlay */}
          <LinearGradient
            colors={['transparent', colors.surface]}
            locations={[0.4, 1]}
            style={styles.gradient}
          />

          {/* Back button */}
          <Pressable onPress={handleBack} style={styles.backButton}>
            <Ionicons name="chevron-back" size={24} color={colors.primary} />
          </Pressable>

          {/* Action buttons — top-right: Favorite + Library toggle */}
          {resolvedTmdbId ? (
            <View style={[styles.actionOverlay, { top: insets.top + 8 }]}>
              {movie && (
                <FavoriteToggle
                  isFavorited={movie.is_favorited}
                  onToggle={() => toggleFavoriteMutation.mutate(movie.id)}
                  isPending={toggleFavoriteMutation.isPending}
                  size={28}
                />
              )}
              <LibraryToggle
                tmdbId={resolvedTmdbId}
                mediaType="movie"
                title={displayTitle}
                posterPath={
                  movie?.poster_path ||
                  catalogMovie?.poster_path ||
                  tmdbDetails?.poster_path ||
                  fallbackPoster ||
                  null
                }
                year={year}
                inLibrary={movie?.is_watchlist ?? false}
                libraryId={movie?.id}
                size={28}
              />
            </View>
          ) : null}
        </View>

        {/* ── Movie Info Section ── */}
        <View style={styles.infoSection}>

          <View style={styles.titleRow}>
            {displayPoster ? (
              <Image
                source={{ uri: displayPoster }}
                style={styles.posterThumb}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <View style={[styles.posterThumb, styles.posterPlaceholder]}>
                <Ionicons name="film-outline" size={28} color={colors.outlineVariant} />
              </View>
            )}
            <View style={styles.titleMeta}>
              <Text style={styles.title}>{displayTitle}</Text>
              <View style={styles.metaRow}>
                {year ? <Text style={styles.metaText}>{year}</Text> : null}
                {runtimeDisplay ? (
                  <>
                    <View style={styles.metaDot} />
                    <Text style={styles.metaText}>{runtimeDisplay}</Text>
                  </>
                ) : null}
              </View>
            </View>
          </View>

          {/* ── Watched Status + 3-Pill Watch Venue (library items only) ── */}
          {movie && isWatched ? (
            <>
              <View style={[styles.watchedRow, !showVenuePrompt && { marginBottom: 24 }]}>
                <Pressable
                  onPress={handleToggleWatched}
                  disabled={toggleWatchedMutation.isPending}
                  style={{ flex: 1 }}
                >
                  {({ pressed }) => (
                    <View style={[styles.watchedButton, pressed && { opacity: 0.9 }]}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                      <Text style={styles.watchedText}>Watched</Text>
                    </View>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => {
                    hapticLight()
                    clearAutoHide()
                    setShowVenuePrompt((prev) => !prev)
                  }}
                  style={[
                    styles.venueBadgeBtn,
                    activeVenue?.key === 'theater' && styles.venueBadgeBtnActive,
                  ]}
                >
                  <Ionicons
                    name={activeVenue?.icon ?? 'film-outline'}
                    size={16}
                    color={activeVenue?.key === 'theater' ? colors.primary : colors.onSurfaceVariant}
                  />
                  <Text
                    style={[
                      styles.venueBadgeText,
                      activeVenue?.key === 'theater' && { color: colors.primary },
                    ]}
                  >
                    {watchMedium === 'ott' && movie.ott_platform
                      ? movie.ott_platform
                      : activeVenue
                        ? activeVenue.label
                        : 'Venue'}
                  </Text>
                </Pressable>
              </View>

              {showVenuePrompt && (
                <View style={styles.venuePromptCard}>
                  <View style={styles.venuePromptHeader}>
                    <View>
                      <Text style={styles.venuePromptTitle}>Where did you watch this?</Text>
                      <Text style={styles.venuePromptHint}>
                        Skip to count as not theater watch
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        hapticLight()
                        clearAutoHide()
                        setShowVenuePrompt(false)
                      }}
                      hitSlop={8}
                    >
                      <Ionicons name="close" size={18} color={colors.outline} />
                    </Pressable>
                  </View>

                  <View style={styles.venuePillsRow}>
                    {WATCH_VENUE_OPTIONS.map((opt) => {
                      const selected = watchMedium === opt.key
                      return (
                        <Pressable
                          key={opt.key}
                          onPress={async () => {
                            clearAutoHide()
                            const next: WatchMedium | null = selected ? null : opt.key
                            try {
                              await setWatchMediumMutation.mutateAsync({
                                movieId: movie.id,
                                watchMedium: next,
                              })
                              hapticSuccess()
                              // Keep prompt open when picking OTT so user can optionally tag the platform
                              if (next !== 'ott') {
                                setShowVenuePrompt(false)
                              }
                            } catch {
                              // toast shown in hook
                            }
                          }}
                          disabled={setWatchMediumMutation.isPending}
                          style={[styles.venuePill, selected && styles.venuePillActive]}
                        >
                          <Ionicons
                            name={opt.icon}
                            size={15}
                            color={selected ? colors.onPrimary : colors.primary}
                          />
                          <Text
                            style={[
                              styles.venuePillText,
                              selected && { color: colors.onPrimary },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>

                  {watchMedium === 'ott' && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.ottSubRow}
                    >
                      {OTT_PLATFORM_CHIPS.map((platform) => {
                        const isPicked = movie.ott_platform === platform
                        return (
                          <Pressable
                            key={platform}
                            onPress={async () => {
                              clearAutoHide()
                              try {
                                await setWatchMediumMutation.mutateAsync({
                                  movieId: movie.id,
                                  watchMedium: 'ott',
                                  ottPlatform: isPicked ? null : platform,
                                })
                                hapticSuccess()
                                setShowVenuePrompt(false)
                              } catch {
                                // toast shown in hook
                              }
                            }}
                            style={[styles.ottChip, isPicked && styles.ottChipActive]}
                          >
                            <Text
                              style={[
                                styles.ottChipText,
                                isPicked && { color: colors.onPrimary },
                              ]}
                            >
                              {platform}
                            </Text>
                          </Pressable>
                        )
                      })}
                    </ScrollView>
                  )}
                </View>
              )}
            </>
          ) : movie && !isWatched ? (
            <Pressable
              onPress={handleToggleWatched}
              disabled={toggleWatchedMutation.isPending}
            >
              {({ pressed }) => (
                <View style={[styles.watchButton, pressed && styles.watchButtonPressed]}>
                  <Ionicons name="checkmark" size={18} color={colors.onPrimary} />
                  <Text style={styles.watchButtonText}>Mark as watched</Text>
                </View>
              )}
            </Pressable>
          ) : !movie && !isLoading && resolvedTmdbId ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 12,
                backgroundColor: colors.surfaceContainer,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.06)',
                marginBottom: 16,
              }}
            >
              <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
              <Text style={{ flex: 1, color: colors.onSurfaceVariant, fontSize: 12, fontFamily: 'Inter' }}>
                Tap + at the top right to add this movie to your library and mark it watched.
              </Text>
            </View>
          ) : null}

          {/* ── Friends & Shared Lists ── */}
          <TitleFriendsSection
            tmdbId={resolvedTmdbId}
            mediaType="movie"
            title={displayTitle}
            posterPath={
              movie?.poster_path ||
              catalogMovie?.poster_path ||
              tmdbDetails?.poster_path ||
              fallbackPoster ||
              null
            }
          />

          {/* ── Overview ── */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Overview</Text>
            {tmdbError && !tmdbDetails ? (
              <View style={{ gap: 10 }}>
                <Text style={styles.overviewText}>
                  Could not load movie details from TMDb. If you're on mobile data / ISP DNS that blocks TMDb, try Private DNS (1.1.1.1 / dns.google) or Wi-Fi.
                </Text>
                <Pressable
                  onPress={() => {
                    hapticLight()
                    refetchTmdb()
                    refetchCredits()
                  }}
                  style={{
                    alignSelf: 'flex-start',
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: colors.primary,
                  }}
                >
                  <Text style={{ color: colors.onPrimary, fontSize: 12, fontWeight: '700' }}>
                    Retry TMDb
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.overviewText}>
                {tmdbLoading ? 'Loading overview...' : overview}
              </Text>
            )}
          </View>

          {/* ── Details grid ── */}
          {(tmdbDetails?.genres?.length || runtimeDisplay || tmdbDetails?.production_companies?.length) ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Details</Text>
              <View style={styles.detailsGrid}>
                {tmdbDetails?.genres && tmdbDetails.genres.length > 0 ? (
                  <View style={[styles.detailItem, { flex: 1, minWidth: '100%' }]}>
                    <Text style={styles.detailLabel}>Genres</Text>
                    <View style={styles.genreChipsRow}>
                      {tmdbDetails.genres.map((g) => (
                        <Pressable
                          key={g.id}
                          style={({ pressed }) => [
                            styles.genreChip,
                            pressed && styles.genreChipPressed,
                          ]}
                          onPress={() => {
                            hapticLight()
                            router.push(
                              `/discover/genre?id=${g.id}&name=${encodeURIComponent(g.name)}&type=movie`
                            )
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Browse ${g.name} movies`}
                        >
                          <Text style={styles.genreChipText}>{g.name}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
                {tmdbDetails?.production_companies && tmdbDetails.production_companies.length > 0 ? (
                  <View style={[styles.detailItem, { flex: 1, minWidth: '100%' }]}>
                    <Text style={styles.detailLabel}>Studios</Text>
                    <TappableLogoPills
                      items={tmdbDetails.production_companies.slice(0, 2)}
                      onPress={(c) =>
                        router.push(
                          `/discover/company?id=${c.id}&name=${encodeURIComponent(c.name)}&logo=${encodeURIComponent(c.logo_path ?? '')}&type=movie`
                        )
                      }
                      accessibilityLabelFor={(c) => `Browse movies by ${c.name}`}
                    />
                  </View>
                ) : null}
                {runtimeDisplay ? (
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Runtime</Text>
                    <Text style={styles.detailValue}>{runtimeDisplay}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* ── Cast ── */}
          <CastRow cast={credits?.cast} isLoading={castLoading} />
        </View>
      </Animated.ScrollView>
    </View>
  )
}


