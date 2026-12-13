// ─── Profile Tab — TV Time style: user + horizontal carousels ───

import { memo, useState, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
  Linking,
  Image as RNImage,
} from 'react-native'
import { Image } from 'expo-image'
import { BlurView } from 'expo-blur'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'
import * as ImagePicker from 'expo-image-picker'
import AvatarCropModal from '@/components/AvatarCropModal'
import { deleteCustomizationFile } from '@/lib/customization'
import { useAuth } from '@/contexts/AuthContext'
import { getImageUrl } from '@/lib/tmdb'
import { useShows, useContinueWatching, useTitleCredits } from '@/lib/queries/shows'
import { useMovies, useFavoriteMovies } from '@/lib/queries/movies'
import {
  useProfileStats,
  useFavorites,
} from '@/lib/queries/profile'
import { useWatchTimeBreakdown } from '@/lib/queries/stats'
import { useWrappedStats } from '@/lib/queries/wrapped'
import {
  useMyProfile,
  useFriendships,
  useRecommendationsInbox,
} from '@/lib/queries/friends'
import { useSharedLists, useSharedListUnreadCounts } from '@/lib/queries/sharedLists'
import { useChatThreads } from '@/lib/queries/chats'
import { getPersona, isWrappedFeatured, wrappedYearFor } from '@/lib/wrapped/logic'
import WrappedPromoCard from '@/components/wrapped/WrappedPromoCard'
import SkeletonBlock from '@/components/skeletons/SkeletonBlock'
import { useTheme } from '@/contexts/ThemeContext'

import type { ShowWithUserData } from '@/lib/queries/shows'
import type { MovieWithUserData } from '@/lib/queries/movies'
import type { ThemeKey } from '@/types'

const SCREEN_WIDTH = Dimensions.get('window').width
const POSTER_W = 100
const POSTER_H = POSTER_W * 1.5
const SIDE_OFFSET = 20

// ── Helpers ──

function formatNumber(n: number): string {
  return n.toLocaleString('en-US')
}

function getInitials(source: string): string {
  // Splits on spaces and email-style separators so both email prefixes
  // ("prana.lal") and custom display names ("Pranav Lal") yield two initials
  return source
    .split(/[\s._@-]+/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase())
    .slice(0, 2)
    .join('')
}

// ── Sub-components (theme-aware via useTheme) ──

// 2-column bento grid: (screen width - 2 × margin - 1 × gap) / 2
const STAT_CARD_WIDTH = (SCREEN_WIDTH - 20 * 2 - 16) / 2

const StatCard = memo(function StatCard({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme()

  return (
    <View
      style={{
        width: STAT_CARD_WIDTH,
        height: 88,
        backgroundColor: colors.surfaceContainer,
        borderRadius: 16,
        paddingVertical: 20,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.05)',
      }}
    >
      <Text
        style={{
          fontFamily: 'Inter',
          fontSize: 24,
          fontWeight: '600',
          color: colors.primary,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          fontFamily: 'Inter',
          fontSize: 12,
          fontWeight: '500',
          letterSpacing: 0.08,
          textTransform: 'uppercase' as const,
          color: colors.secondary,
          marginTop: 4,
        }}
      >
        {label}
      </Text>
    </View>
  )
})

const SectionHeader = memo(function SectionHeader({
  title,
  icon,
  iconColor,
  count,
  actionLabel,
  onPress,
}: {
  title: string
  icon?: keyof typeof Ionicons.glyphMap
  iconColor?: string
  count?: number
  actionLabel?: string
  onPress?: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: SIDE_OFFSET,
        marginBottom: 12,
      }}
      onPress={onPress}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon && <Ionicons name={icon} size={18} color={iconColor ?? colors.primary} />}
        <Text
          style={{
            fontFamily: 'Inter',
            fontSize: 20,
            fontWeight: '700',
            color: colors.onSurface,
            letterSpacing: -0.01,
          }}
        >
          {title}
        </Text>
        {count !== undefined && (
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 14,
              fontWeight: '500',
              color: colors.outlineVariant,
            }}
          >
            • {count}
          </Text>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {actionLabel && (
          <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '500', color: colors.onSurfaceVariant }}>
            {actionLabel}
          </Text>
        )}
        <Ionicons name="chevron-forward" size={16} color={colors.outlineVariant} />
      </View>
    </Pressable>
  )
})

const PosterItem = memo(function PosterItem({
  posterPath,
  title,
  onPress,
}: {
  posterPath: string | null
  title: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  const posterUrl = getImageUrl(posterPath, 'w185')

  return (
    <Pressable
      style={{ width: POSTER_W }}
      onPress={() => {
        hapticLight()
        onPress()
      }}
    >
      <View
        style={{
          width: POSTER_W,
          height: POSTER_H,
          borderRadius: 12,
          overflow: 'hidden',
          backgroundColor: colors.surfaceDim,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
        }}
      >
        {posterUrl ? (
          <Image
            source={{ uri: posterUrl }}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Ionicons name="film-outline" size={24} color={colors.outlineVariant} />
          </View>
        )}
      </View>
      <Text
        style={{
          fontFamily: 'Inter',
          fontSize: 11.5,
          fontWeight: '600',
          color: colors.onSurface,
          marginTop: 8,
          lineHeight: 15,
        }}
        numberOfLines={2}
      >
        {title}
      </Text>
    </Pressable>
  )
})

// ── Stats Preview Cards (horizontal carousel on Profile tab) ──

const STATS_CARD_GAP = 12
const STATS_CARD_W = (SCREEN_WIDTH - SIDE_OFFSET * 2 - STATS_CARD_GAP) / 2

interface TimeBreakdown {
  months: number
  days: number
  hours: number
}

function getTimeBreakdown(totalHours: number): TimeBreakdown {
  // 30 days per month, 24 hours per day
  const months = Math.floor(totalHours / (30 * 24))
  const remaining = totalHours - months * 30 * 24
  const days = Math.floor(remaining / 24)
  const hours = Math.floor(remaining - days * 24)
  return { months, days, hours }
}

// '#rrggbb' -> 'rgba(r, g, b, a)' so fades can land exactly on the theme
// background color (no seam against the screen/tab-bar background).
function hexToRgba(hex: string, alpha: number): string {
  if (!/^#[0-9a-fA-F]{3,8}$/.test(hex)) return hex
  let h = hex.slice(1)
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

const StatMiniCard = memo(function StatMiniCard({
  icon,
  title,
  primary,
  primaryLabel,
  breakdown,
  breakdownLabels,
  tone = 'gold',
}: {
  icon: keyof typeof Ionicons.glyphMap
  title: string
  primary?: number
  primaryLabel?: string
  breakdown?: TimeBreakdown
  breakdownLabels?: { months: string; days: string; hours: string }
  /** gold = TV/movie time card, purple = count card — matches Friends/Lists glass */
  tone?: 'gold' | 'purple'
}) {
  const isGold = tone === 'gold'
  const iconColor = isGold ? '#EAB364' : '#C084FC'
  const sheenColor = isGold ? 'rgba(253, 224, 155, 0.55)' : 'rgba(196, 181, 253, 0.55)'

  const renderTimeCol = (value: number, label: string) => (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text
        style={{
          fontFamily: 'Inter_700Bold',
          fontSize: 24,
          lineHeight: 28,
          color: '#F8FAFC',
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          fontFamily: 'Inter_500Medium',
          fontSize: 9.5,
          letterSpacing: 0.7,
          color: '#94A3B8',
          marginTop: 3,
          textTransform: 'uppercase',
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  )

  return (
    <LinearGradient
      colors={
        isGold
          ? ['rgba(246, 198, 122, 0.12)', 'rgba(255, 255, 255, 0.025)']
          : ['rgba(168, 85, 247, 0.14)', 'rgba(109, 40, 217, 0.04)']
      }
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={{
        flex: 1,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: isGold ? 'rgba(246, 200, 132, 0.24)' : 'rgba(192, 132, 252, 0.28)',
        paddingHorizontal: 14,
        paddingVertical: 15,
        minHeight: 126,
        justifyContent: 'space-between',
        overflow: 'hidden',
      }}
    >
      {/* Top specular sheen */}
      <LinearGradient
        colors={['transparent', sheenColor, 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ position: 'absolute', top: 0, left: '16%', right: '16%', height: 1.5 }}
      />

      {/* Eyebrow: icon + single-word label. flexShrink below guarantees the
          label can never overflow past the card's right edge. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name={icon} size={14} color={iconColor} />
        <Text
          style={{
            flexShrink: 1,
            fontFamily: 'Inter_600SemiBold',
            fontSize: 11,
            letterSpacing: 1,
            textTransform: 'uppercase',
            color: '#CBD5E1',
          }}
          numberOfLines={1}
        >
          {title}
        </Text>
      </View>

      {/* Primary count (episodes / movies) — unit sits UNDER the number */}
      {primary !== undefined && primaryLabel !== undefined && (
        <View style={{ marginTop: 14, gap: 2 }}>
          <Text
            style={{
              fontFamily: 'Inter_700Bold',
              fontSize: 28,
              lineHeight: 32,
              color: '#F8FAFC',
              fontVariant: ['tabular-nums'],
            }}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {primary.toLocaleString('en-US')}
          </Text>
          <Text
            style={{
              fontFamily: 'Inter_500Medium',
              fontSize: 9.5,
              letterSpacing: 0.7,
              color: '#94A3B8',
              marginTop: 3,
              textTransform: 'uppercase',
            }}
          >
            {primaryLabel}
          </Text>
        </View>
      )}

      {/* Time breakdown — equal-width columns with dot separators so
          MONTHS / DAYS / HOURS stay evenly aligned at any values. */}
      {breakdown && breakdownLabels && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginTop: 14,
          }}
        >
          {renderTimeCol(breakdown.months, breakdownLabels.months)}
          <Text style={{ color: 'rgba(246, 200, 132, 0.45)', fontSize: 12, marginTop: 6 }}>•</Text>
          {renderTimeCol(breakdown.days, breakdownLabels.days)}
          <Text style={{ color: 'rgba(246, 200, 132, 0.45)', fontSize: 12, marginTop: 6 }}>•</Text>
          {renderTimeCol(breakdown.hours, breakdownLabels.hours)}
        </View>
      )}
    </LinearGradient>
  )
})

const StatsPreviewCards = memo(function StatsPreviewCards({
  showHours,
  showEpisodes,
  movieHours,
  movieCount,
}: {
  showHours: number
  showEpisodes: number
  movieHours: number
  movieCount: number
}) {
  const { colors } = useTheme()
  const [pageIndex, setPageIndex] = useState(0)

  const showBreakdown = getTimeBreakdown(showHours)
  const movieBreakdown = getTimeBreakdown(movieHours)

  // Pages: [shows page, movies page]
  const pageWidth = SCREEN_WIDTH
  const totalPages = 2

  const handleScroll = useCallback(
    (e: any) => {
      const x = e.nativeEvent.contentOffset.x
      const idx = Math.round(x / pageWidth)
      setPageIndex(Math.max(0, Math.min(totalPages - 1, idx)))
    },
    [pageWidth]
  )

  return (
    <View style={{ marginBottom: 16 }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {/* Page 1: Shows stats */}
        <View style={{ width: pageWidth }}>
          <View
            style={{
              paddingHorizontal: SIDE_OFFSET,
              flexDirection: 'row',
            }}
          >
            <View style={{ width: STATS_CARD_W }}>
              <StatMiniCard
                icon="tv-outline"
                title="TV time"
                breakdown={showBreakdown}
                breakdownLabels={{ months: 'months', days: 'days', hours: 'hours' }}
              />
            </View>
            <View style={{ width: STATS_CARD_W, marginLeft: STATS_CARD_GAP }}>
              <StatMiniCard
                icon="play-circle-outline"
                title="Episodes"
                primary={showEpisodes}
                primaryLabel="watched"
                tone="purple"
              />
            </View>
          </View>
        </View>

        {/* Page 2: Movies stats */}
        <View style={{ width: pageWidth }}>
          <View
            style={{
              paddingHorizontal: SIDE_OFFSET,
              flexDirection: 'row',
            }}
          >
            <View style={{ width: STATS_CARD_W }}>
              <StatMiniCard
                icon="film-outline"
                title="Movie time"
                breakdown={movieBreakdown}
                breakdownLabels={{ months: 'months', days: 'days', hours: 'hours' }}
              />
            </View>
            <View style={{ width: STATS_CARD_W, marginLeft: STATS_CARD_GAP }}>
              <StatMiniCard
                icon="checkmark-circle-outline"
                title="Movies"
                primary={movieCount}
                primaryLabel="watched"
                tone="purple"
              />
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Pagination dots */}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 6,
          marginTop: 12,
        }}
      >
        {Array.from({ length: totalPages }).map((_, i) => (
          <View
            key={i}
            style={{
              width: i === pageIndex ? 18 : 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: i === pageIndex ? colors.primary : colors.outlineVariant,
            }}
          />
        ))}
      </View>
    </View>
  )
})

// ── Main Screen ──

export default function ProfileScreen() {
  const insets = useSafeAreaInsets()
  const displayName = useAppStore((s) => s.displayName)
  const customAvatarUri = useAppStore((s) => s.customAvatarUri)
  const setCustomAvatarUri = useAppStore((s) => s.setCustomAvatarUri)
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const [avatarSource, setAvatarSource] = useState<string | null>(null)
  const [customFailed, setCustomFailed] = useState(false)

  const { colors } = useTheme()

  const { user, loading: authLoading } = useAuth()

  const { data: stats, isLoading: statsLoading } = useProfileStats()
  const { data: watchTime, isLoading: watchTimeLoading } = useWatchTimeBreakdown()
  const { data: wrappedStats } = useWrappedStats(wrappedYearFor(), true, { enrich: false })
  const { data: myProfile } = useMyProfile()
  const { data: friendships } = useFriendships()
  const { data: inbox } = useRecommendationsInbox()
  const { data: sharedLists } = useSharedLists()
  const { data: listUnreads = {} } = useSharedListUnreadCounts()
  const { data: chatThreads = [] } = useChatThreads()
  const { data: shows, isLoading: showsLoading } = useShows()
  const { data: movies, isLoading: moviesLoading } = useMovies()
  const { data: continueWatching } = useContinueWatching()
  const { data: favoriteShows } = useFavorites()

  // Source title for the avatar: compare recency of top watched show vs top watched movie
  const topShow = continueWatching?.[0]
  const showTimeStr = topShow?.last_watched_episode_data?.updated_at || topShow?.last_watched_episode_data?.watched_at
  const showTime = showTimeStr ? new Date(showTimeStr).getTime() : 0

  const topMovie = movies?.find((m) => m.watched && m.watched_at) || movies?.[0]
  const movieTimeStr = topMovie?.watched_at
  const movieTime = movieTimeStr ? new Date(movieTimeStr).getTime() : 0

  const isMovieMoreRecent = movieTime > 0 && movieTime > showTime
  const activeItem = isMovieMoreRecent ? topMovie : (topShow || topMovie)
  const sourceMediaType: 'tv' | 'movie' = (isMovieMoreRecent || (!topShow && topMovie)) ? 'movie' : 'tv'
  const sourceTmdbId = activeItem?.tmdb_id ?? null

  // With a custom pfp set, the cast-derivation fetch is skipped entirely —
  // no point hitting TMDb for an avatar we never show.
  const { data: credits } = useTitleCredits(sourceTmdbId, sourceMediaType, {
    enabled: !customAvatarUri,
  })
  const { data: favoriteMovies } = useFavoriteMovies()

  // Derived sections — all shows in library and watched movies
  const libraryShows = useMemo(() => {
    if (!shows) return []
    return shows // All shows in library
  }, [shows])

  const activeShows = useMemo(() => {
    if (!shows) return []
    return shows.filter((s) => s.episodes_seen > 0)
  }, [shows])

  const watchedMoviesList = useMemo(() => {
    if (!movies) return []
    return movies.filter((m) => m.watched)
  }, [movies])

  // Avatar rendering order: custom pfp (user-set) → cast headshot → initials.
  // The custom path is render-only: it never touches the cast-derivation code.
  const pfpCast = useMemo(() => {
    const cast = credits?.cast ?? []
    // Find the first cast member with a profile photo (lead actor)
    const lead = cast.find((c) => c.profile_path)
    return lead ? [lead.profile_path as string] : []
  }, [credits])

  const persona = useMemo(
    () => (wrappedStats && wrappedStats.totals.total_seconds > 0 ? getPersona(wrappedStats) : null),
    [wrappedStats]
  )

  const collagePaths = useMemo(() => {
    const paths: string[] = []
    for (const s of libraryShows) if (s.poster_path) paths.push(s.poster_path)
    if (paths.length < 3 && movies) {
      for (const m of movies) if (m.poster_path) paths.push(m.poster_path)
    }
    return paths.slice(0, 3)
  }, [libraryShows, movies])

  const bellUnreadCount =
    (friendships ?? []).filter((f) => f.direction === 'incoming').length +
    (inbox ?? []).filter((r) => !r.seen_at).length +
    chatThreads.reduce((sum, t) => sum + (t.unread_count || 0), 0)

  const isLoading_ = statsLoading || showsLoading || moviesLoading || authLoading

  // Launch the gallery picker for a custom pfp (crop happens in AvatarCropModal)
  const handleChangeAvatar = useCallback(async () => {
    hapticLight()
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.8,
    })
    if (result.canceled) return
    const uri = result.assets?.[0]?.uri
    if (uri) setAvatarSource(uri)
  }, [])

  // Dynamic styles that depend on theme
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          // Transparent when an app-wide wallpaper is set (matching every other
          // tab/screen); solid background otherwise so the header collage
          // gradient dissolves seamlessly without a hard seam.
          backgroundColor: wallpaperActive ? 'transparent' : colors.background,
        },
        centered: {
          justifyContent: 'center',
          alignItems: 'center',
        },
        scrollContent: {
          paddingBottom: 32,
        },
        // User Header
        userHeader: {
          alignItems: 'center',
          paddingTop: 54,
          paddingBottom: 18,
          paddingHorizontal: 20,
        },
        settingsGear: {
          position: 'absolute',
          top: 14,
          right: 16,
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: 'rgba(255,255,255,0.08)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.16)',
          justifyContent: 'center',
          alignItems: 'center',
        },
        avatarRing: {
          width: 112,
          height: 112,
          borderRadius: 100,
          borderWidth: 2,
          borderColor: 'rgba(208,188,255,0.25)',
          padding: 4,
          marginBottom: 16,
        },
        avatarContainer: {
          width: '100%',
          height: '100%',
          borderRadius: 100,
          overflow: 'hidden',
          backgroundColor: colors.surfaceContainerHigh,
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.1)',
          justifyContent: 'center',
          alignItems: 'center',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.3,
          shadowRadius: 8,
          elevation: 8,
        },
        avatarInitials: {
          fontFamily: 'Inter',
          fontSize: 34,
          fontWeight: '700',
          color: colors.onSurface,
          opacity: 0.85,
        },
        userName: {
          fontFamily: 'Inter',
          fontSize: 24,
          fontWeight: '700',
          color: colors.onSurface,
          marginBottom: 2,
        },
        userBadge: {
          fontFamily: 'Inter',
          fontSize: 13,
          fontWeight: '500',
          letterSpacing: 0.01,
          color: colors.secondary,
        },
        // Bento Stats Grid
        statsGrid: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          paddingHorizontal: 20,
          gap: 16,
          marginBottom: 32,
        },
        // Carousel Section
        carouselSection: {
          marginBottom: 16,
        },
        carouselContent: {
          paddingLeft: SIDE_OFFSET,
          paddingRight: 8,
          gap: 12,
        },
        // Empty State
        emptyState: {
          marginHorizontal: 20,
          marginTop: 16,
          marginBottom: 24,
          padding: 24,
          backgroundColor: colors.surfaceContainer,
          borderRadius: 16,
          alignItems: 'center',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.05)',
        },
        emptyTitle: {
          fontFamily: 'Inter',
          fontSize: 20,
          fontWeight: '600',
          color: colors.onSurface,
          marginTop: 12,
          marginBottom: 8,
        },
        emptySubtitle: {
          fontFamily: 'Inter',
          fontSize: 14,
          color: colors.onSurfaceVariant,
          textAlign: 'center',
          lineHeight: 20,
          marginBottom: 16,
        },
        emptyActionPrimary: {
          flex: 1,
        },
        emptyActionSecondary: {
          flex: 1,
        },
      }),
    [colors, wallpaperActive]
  )

  // ── Loading skeleton ──
  if (isLoading_) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Avatar skeleton */}
          <View style={styles.userHeader}>
            <View style={styles.avatarRing}>
              <View style={styles.avatarContainer}>
                <SkeletonBlock width={80} height={80} borderRadius={40} />
              </View>
            </View>
            <SkeletonBlock width={150} height={24} borderRadius={4} style={{ marginTop: 16 }} />
            <SkeletonBlock width={120} height={14} borderRadius={4} style={{ marginTop: 8 }} />
          </View>

          {/* Statistics Link / Stats skeleton */}
          <View style={{ paddingHorizontal: SIDE_OFFSET, marginBottom: 12 }}>
            <SkeletonBlock width={80} height={20} borderRadius={4} />
          </View>

          {/* Stats preview cards skeleton */}
          <View style={{ flexDirection: 'row', paddingHorizontal: SIDE_OFFSET, gap: 16, marginBottom: 24 }}>
            <SkeletonBlock
              width={STATS_CARD_W}
              height={88}
              borderRadius={16}
            />
            <SkeletonBlock
              width={STATS_CARD_W}
              height={88}
              borderRadius={16}
            />
          </View>

          {/* Shows carousel skeleton */}
          <View style={{ paddingHorizontal: SIDE_OFFSET, marginBottom: 12 }}>
            <SkeletonBlock width={100} height={20} borderRadius={4} />
          </View>
          <View
            style={{
              flexDirection: 'row',
              paddingLeft: SIDE_OFFSET,
              paddingRight: 8,
              gap: 12,
              marginBottom: 16,
            }}
          >
            {[1, 2, 3, 4].map((i) => (
              <View key={i} style={{ width: POSTER_W }}>
                <SkeletonBlock width={POSTER_W} height={POSTER_H} borderRadius={12} />
                <SkeletonBlock
                  width="80%"
                  height={12}
                  borderRadius={4}
                  style={{ marginTop: 8 }}
                />
              </View>
            ))}
          </View>

        </ScrollView>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Blurred poster collage header (shown only when no app wallpaper is set) ── */}
        {!wallpaperActive && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 340 + insets.top,
              overflow: 'hidden',
              flexDirection: 'row',
              backgroundColor: colors.surfaceContainerLow,
            }}
          >
            {collagePaths.map((p, i) => (
              <RNImage
                key={i}
                source={{ uri: getImageUrl(p, 'w185')! }}
                resizeMode="cover"
                style={{ flex: 1, height: '100%', opacity: 0.55, transform: [{ scale: 1.25 }] }}
              />
            ))}
            {/* Real blur layer: RN Image blurRadius is unreliable on Android
                (posters rendered sharp-but-dimmed). expo-blur needs the
                dimezis method opted in explicitly on Android. */}
            <BlurView
              intensity={40}
              tint="dark"
              blurMethod="dimezisBlurView"
              blurReductionFactor={2}
              style={StyleSheet.absoluteFill}
            />
            {/* Dissolves the backdrop into the solid screen background well
                before the Friends / Lists row — no hard horizontal seam. */}
            <LinearGradient
              colors={[
                hexToRgba(colors.background, 0.35),
                hexToRgba(colors.background, 0.78),
                colors.background,
              ]}
              locations={[0, 0.68, 1]}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
          </View>
        )}

        {/* ── User Header ── */}
        <View style={[styles.userHeader, { paddingTop: insets.top + 54 }]}>
          <Pressable
            onPress={() => {
              hapticLight()
              router.push('/friends/inbox' as any)
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Notifications inbox"
            style={{
              position: 'absolute',
              top: insets.top + 14,
              left: 16,
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: 'rgba(255,255,255,0.08)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.16)',
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <Ionicons name="notifications-outline" size={21} color="#ffffff" />
            {bellUnreadCount > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: 9,
                  right: 10,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: '#c4b5fd',
                  borderWidth: 1.5,
                  borderColor: 'rgba(12,10,18,0.9)',
                }}
              />
            )}
          </Pressable>
          <Pressable
            style={[styles.settingsGear, { top: insets.top + 14 }]}
            onPress={() => {
              hapticLight()
              router.push('/profile/settings')
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Settings"
          >
            <Ionicons name="settings-outline" size={21} color="#ffffff" />
          </Pressable>
          <Pressable
            onPress={handleChangeAvatar}
            accessibilityRole="button"
            accessibilityLabel="Change profile picture"
          >
          <LinearGradient
            colors={['#f5d9a0', '#e3ac55', '#9a7bd8', '#c4b5fd']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              width: 96,
              height: 96,
              borderRadius: 48,
              padding: 3,
              marginBottom: 14,
            }}
          >
            <View style={[styles.avatarContainer, { flex: 1, borderWidth: 2, borderColor: colors.background }]}>
              {customAvatarUri && !customFailed ? (
                <Image
                  source={{ uri: customAvatarUri }}
                  style={{ width: '100%', height: '100%' }}
                  contentFit="cover"
                  cachePolicy="disk"
                  onError={() => setCustomFailed(true)}
                />
              ) : pfpCast.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: '100%', height: '100%' }}>
                  {pfpCast.map((p, i) => (
                    <Image
                      key={i}
                      source={{ uri: getImageUrl(p, 'w185')! }}
                      style={
                        pfpCast.length === 1
                          ? { width: '100%', height: '100%' }
                          : pfpCast.length === 2
                            ? { width: '50%', height: '100%' }
                            : { width: '50%', height: '50%' }
                      }
                      contentFit="cover"
                      cachePolicy="disk"
                    />
                  ))}
                </View>
              ) : (
                <Text style={styles.avatarInitials}>
                  {user ? getInitials(displayName || user.email || '') : 'AT'}
                </Text>
              )}
            </View>
            {/* Pencil badge — tap affordance for the custom pfp */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                bottom: 2,
                right: 2,
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: colors.primary,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Ionicons name="pencil" size={14} color="#15121b" />
            </View>
          </LinearGradient>
          </Pressable>
          <Text style={styles.userName}>
            {displayName || myProfile?.display_name || user?.email?.split('@')[0] || 'Alex Thorne'}
          </Text>
          <Text style={styles.userBadge}>
            {myProfile?.username ? `@${myProfile.username}` : (user?.email || 'Premium Member')}
          </Text>
          {persona && (
            <LinearGradient
              colors={['#c99a4a', '#8b5cf6']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ borderRadius: 999, padding: 1.2, marginTop: 12 }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  backgroundColor: colors.surfaceContainerLow,
                  borderRadius: 999,
                  paddingVertical: 6,
                  paddingHorizontal: 14,
                }}
              >
                <Ionicons name={persona.icon} size={13} color="#e3ac55" />
                <Text
                  style={{
                    fontFamily: 'Inter',
                    fontSize: 11,
                    fontWeight: '800',
                    letterSpacing: 1.1,
                    color: '#eec27c',
                  }}
                >
                  {persona.title.toUpperCase()}
                </Text>
              </View>
            </LinearGradient>
          )}
        </View>

        {/* ── Social & Collab Quick Strip ── */}
        {(() => {
          const acceptedCount = (friendships ?? []).filter((f) => f.direction === 'accepted').length
          const pendingReqCount = (friendships ?? []).filter((f) => f.direction === 'incoming').length
          const unreadListChatsCount = Object.values(listUnreads).reduce((a, b) => a + b, 0)
          const listsCount = sharedLists?.length ?? 0
          return (
            <View
              style={{
                flexDirection: 'row',
                paddingHorizontal: 20,
                gap: 10,
                marginBottom: 20,
              }}
            >
              <Pressable
                onPress={() => {
                  hapticLight()
                  router.push('/friends' as any)
                }}
                style={{
                  flex: 1,
                  backgroundColor: colors.surfaceContainer,
                  borderRadius: 16,
                  paddingVertical: 14,
                  paddingHorizontal: 16,
                  borderWidth: 1,
                  borderColor: 'rgba(227,172,85,0.30)',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <Ionicons name="people-outline" size={27} color="#e3ac55" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.onSurface }}>
                    Friends
                  </Text>
                  <Text style={{ fontFamily: 'Inter', fontSize: 12, color: colors.onSurfaceVariant }}>
                    {acceptedCount} added
                  </Text>
                </View>
                {pendingReqCount > 0 && (
                  <View style={{ backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 }}>
                    <Text style={{ fontFamily: 'Inter', fontSize: 10, fontWeight: '700', color: colors.onPrimary }}>
                      {pendingReqCount}
                    </Text>
                  </View>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticLight()
                  router.push('/lists' as any)
                }}
                style={{
                  flex: 1,
                  backgroundColor: colors.surfaceContainer,
                  borderRadius: 16,
                  paddingVertical: 14,
                  paddingHorizontal: 16,
                  borderWidth: 1,
                  borderColor: 'rgba(139,92,246,0.38)',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <Ionicons name="list-outline" size={27} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.onSurface }}>
                    Lists
                  </Text>
                  <Text style={{ fontFamily: 'Inter', fontSize: 12, color: colors.onSurfaceVariant }}>
                    {listsCount} shared
                  </Text>
                </View>
                {unreadListChatsCount > 0 && (
                  <View style={{ backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 }}>
                    <Text style={{ fontFamily: 'Inter', fontSize: 10, fontWeight: '700', color: colors.onPrimary }}>
                      {unreadListChatsCount}
                    </Text>
                  </View>
                )}
              </Pressable>

            </View>
          )
        })()}

        {/* ── Empty State CTA ── */}
        {activeShows.length === 0 && watchedMoviesList.length === 0 && (favoriteShows?.length ?? 0) === 0 && (favoriteMovies?.length ?? 0) === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="film-outline" size={64} color={colors.primary} />
            <Text style={styles.emptyTitle}>No content yet</Text>
            <Text style={styles.emptySubtitle}>
              Start by discovering shows and movies, or import your library from TV Time.
            </Text>
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
              <Pressable
                style={[
                  styles.emptyActionPrimary,
                  { backgroundColor: colors.primary, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 10, flex: 1, alignItems: 'center' }
                ]}
                onPress={() => router.replace('/(tabs)/discover')}
              >
                <Text style={{ color: '#FFF', fontFamily: 'Inter', fontSize: 14, fontWeight: '600' }}>Discover Content</Text>
              </Pressable>

            </View>
            <Pressable
              style={[
                { backgroundColor: colors.surfaceContainer, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.outlineVariant, marginTop: 8 }
              ]}
              onPress={() => router.push('/add-content')}
            >
              <Text style={{ color: colors.onSurface, fontFamily: 'Inter', fontSize: 14, fontWeight: '600' }}>Add Manually</Text>
            </Pressable>
          </View>
        )}

        {/* ── Wrapped Promo ── */}
        {wrappedStats && wrappedStats.totals.total_seconds > 0 && isWrappedFeatured() ? (
          <View style={{ paddingHorizontal: 20, marginBottom: 16 }}>
            <WrappedPromoCard
              stats={wrappedStats}
              featured={isWrappedFeatured()}
              onPress={() => {
                hapticLight()
                router.push('/profile/wrapped')
              }}
            />
          </View>
        ) : null}

        {/* ── Statistics Link ── */}
        <SectionHeader
          title="Stats"
          icon="stats-chart-outline"
          actionLabel="View all"
          onPress={() => router.push('/profile/stats')}
        />

        {/* ── Stats Preview Cards ── */}
        <StatsPreviewCards
          showHours={watchTime?.showHours ?? 0}
          showEpisodes={watchTime?.showEpisodes ?? 0}
          movieHours={watchTime?.movieHours ?? 0}
          movieCount={watchTime?.movieCount ?? 0}
        />

        {/* ── Shows Carousel ── */}
        {libraryShows.length > 0 && (
          <View style={styles.carouselSection}>
            <SectionHeader
              title="Shows"
              count={libraryShows.length}
              onPress={() => router.push('/all-shows')}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carouselContent}
            >
              {libraryShows.slice(0, 10).map((show) => (
                <PosterItem
                  key={show.id}
                  posterPath={show.poster_path}
                  title={show.name}
                  onPress={() => router.push(`/show/${show.id}`)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── Favorite Shows ── */}
        {favoriteShows && favoriteShows.length > 0 && (
          <View style={styles.carouselSection}>
            <SectionHeader
              title="Favorite Shows"
              icon="heart"
              iconColor="#ff3b30"
              count={favoriteShows.length}
              onPress={() => router.push('/favorite-shows')}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carouselContent}
            >
              {favoriteShows.slice(0, 10).map((show) => (
                <PosterItem
                  key={show.id}
                  posterPath={show.poster_path}
                  title={show.name}
                  onPress={() => router.push(`/show/${show.id}`)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── Movies Carousel ── */}
        {watchedMoviesList.length > 0 && (
          <View style={styles.carouselSection}>
            <SectionHeader
              title="Movies"
              count={watchedMoviesList.length}
              onPress={() => router.push('/all-movies')}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carouselContent}
            >
              {watchedMoviesList.slice(0, 10).map((movie) => (
                <PosterItem
                  key={movie.id}
                  posterPath={movie.poster_path}
                  title={movie.title}
                  onPress={() => router.push(`/movie/${movie.id}`)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── Favorite Movies ── */}
        {favoriteMovies && favoriteMovies.length > 0 && (
          <View style={styles.carouselSection}>
            <SectionHeader
              title="Favorite Movies"
              icon="heart"
              iconColor="#ff3b30"
              count={favoriteMovies.length}
              onPress={() => router.push('/favorite-movies')}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carouselContent}
            >
              {favoriteMovies.slice(0, 10).map((movie) => (
                <PosterItem
                  key={movie.id}
                  posterPath={movie.poster_path}
                  title={movie.title}
                  onPress={() => router.push(`/movie/${movie.id}`)}
                />
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>
      {avatarSource && (
        <AvatarCropModal
          sourceUri={avatarSource}
          onCancel={() => setAvatarSource(null)}
          onDone={async (uri) => {
            const old = customAvatarUri
            if (old) await deleteCustomizationFile(old)
            setCustomAvatarUri(uri)
            setCustomFailed(false)
            setAvatarSource(null)
          }}
        />
      )}
    </View>
  )
}

