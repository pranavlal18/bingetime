// ─── Wrapped slides — one idea per screen (figcraft-wrapped-v4 design) ───

import { memo, useEffect, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type DimensionValue } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import type { WrappedStats } from '@/lib/queries/wrapped'
import {
  formatDuration,
  formatMinutes,
  getYearOverYear,
  specialKindForYear,
  type PersonaIcon,
  type YearMetricDelta,
} from '@/lib/wrapped/logic'
import CountUp from './CountUp'
import { MOTION, useReducedMotion } from './motion'

// ── Shared bits ──

export function SlideShell({ active, children }: { active: boolean; children: ReactNode }) {
  const reduced = useReducedMotion()
  const p = useSharedValue(active && !reduced ? 0 : 1)

  useEffect(() => {
    if (!active) return
    if (reduced) {
      p.value = 1
      return
    }
    p.value = 0
    p.value = withTiming(1, { duration: MOTION.enter, easing: Easing.out(Easing.cubic) })
  }, [active, reduced, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * 12 }],
  }))

  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>
}

const PosterTile = memo(function PosterTile({
  path: posterPath,
  width,
  height,
  radius = 8,
}: {
  path: string | null
  width: number
  height: number
  radius?: number
}) {
  const { colors } = useTheme()
  const uri = getImageUrl(posterPath, 'w342')
  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius,
        overflow: 'hidden',
        backgroundColor: colors.surfaceContainerHigh,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ) : (
        <Ionicons name="film-outline" size={Math.min(width, height) * 0.4} color={colors.outline} />
      )}
    </View>
  )
})

function Eyebrow({ text, color }: { text: string; color: string }) {
  return (
    <Text
      style={{
        fontFamily: 'Inter',
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 1.4,
        color,
        textTransform: 'uppercase',
      }}
    >
      {text}
    </Text>
  )
}

const AnimatedBar = memo(function AnimatedBar({
  fraction,
  color,
  delay = 0,
  height = 8,
}: {
  fraction: number
  color: string
  delay?: number
  height?: number
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(
      delay,
      withTiming(1, { duration: MOTION.bars, easing: Easing.out(Easing.cubic) }),
    )
  }, [reduced, delay, p])

  const style = useAnimatedStyle(() => ({
    transform: [{ scaleX: p.value * Math.max(0, Math.min(1, fraction)) }],
  }))

  return (
    <View
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: colors.surfaceContainerHighest,
        overflow: 'hidden',
      }}
    >
      <Animated.View
        style={[{ flex: 1, backgroundColor: color, transformOrigin: 'left center' }, style]}
      />
    </View>
  )
})

function DetailRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: colors.onSurface }]}>{value}</Text>
    </View>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function shortDate(isoLike: string): string {
  // Accept YYYY-MM-DD or full ISO; parse the date part only (no TZ shift).
  const m = isoLike.slice(0, 10).split('-')
  if (m.length !== 3) return isoLike
  const month = MONTHS[Number(m[1]) - 1] ?? ''
  return `${month} ${Number(m[2])}`
}

function avgLabel(seconds: number): string {
  if (seconds <= 0) return '-'
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`
  return formatDuration(seconds).label
}

// ── 01 Intro ──

export const IntroSlide = memo(function IntroSlide({
  stats,
  onAdvance,
}: {
  stats: WrappedStats
  onAdvance: () => void
}) {
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const posterW = Math.min(96, Math.max(64, (width - 88) / 3))
  const posterH = posterW * 1.5
  const posters = stats.top_shows.slice(0, 5)

  return (
    <View style={styles.rootCenter}>
      <View style={styles.mosaicRow}>
        {[0, 1, 2].map((i) => (
          <PosterTile key={i} path={posters[i]?.poster_path ?? null} width={posterW} height={posterH} />
        ))}
      </View>
      <View style={[styles.mosaicRow, { marginTop: 12 }]}>
        {[3, 4].map((i) => (
          <PosterTile key={i} path={posters[i]?.poster_path ?? null} width={posterW} height={posterH} />
        ))}
      </View>

      <Text style={[styles.introTitle, { color: colors.onSurface }]}>YOUR {stats.year}</Text>
      <Text style={[styles.introTitle, { color: colors.primary }]}>in binge</Text>
      <Text style={[styles.introSub, { color: colors.onSurfaceVariant }]}>
        {Math.round(stats.totals.total_seconds / 3600).toLocaleString('en-US')} hours watched
      </Text>

      <Pressable
        onPress={onAdvance}
        accessibilityRole="button"
        accessibilityLabel="Begin Wrapped"
        style={({ pressed }) => [
          styles.primaryBtn,
          { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Tap to begin</Text>
      </Pressable>
      <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>Swipe to explore</Text>
    </View>
  )
})

// ── 02 Time ──

const DayDot = memo(function DayDot({ index }: { index: number }) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(index * MOTION.stagger, withSpring(1, { damping: 14, stiffness: 220 }))
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ scale: p.value }],
  }))

  return (
    <Animated.View
      style={[{ width: 14, height: 14, borderRadius: 7, backgroundColor: colors.tertiary }, style]}
    />
  )
})

export const TimeSlide = memo(function TimeSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const { totals, persona_signals: signals } = stats
  const days = Math.floor(totals.total_seconds / 86400)
  const dotCount = Math.min(days, 40)
  const seriesPct = totals.total_seconds > 0 ? Math.round((totals.series_seconds / totals.total_seconds) * 100) : 0
  const moviesPct = Math.max(0, 100 - seriesPct)
  const yearPct = ((totals.total_seconds / (365 * 86400)) * 100).toFixed(1)

  return (
    <View style={styles.rootCenter}>
      <Eyebrow text="Your time" color={colors.primary} />
      <CountUp
        value={Math.round(totals.total_seconds / 3600)}
        format={(n) => n.toLocaleString('en-US')}
        style={[styles.timeBig, { color: colors.onSurface }]}
      />
      <Text style={[styles.timeHours, { color: colors.tertiary }]}>hours</Text>
      <Text style={[styles.timeEq, { color: colors.onSurface }]}>= {days} full days of your life</Text>

      <View style={styles.dotsWrap}>
        {Array.from({ length: dotCount }, (_, i) => (
          <DayDot key={i} index={i} />
        ))}
      </View>
      <Text style={[styles.caption, { color: colors.onSurfaceVariant }]}>
        {days} days{days > dotCount ? ` · showing ${dotCount}` : ''}
      </Text>

      <View style={styles.splitBar}>
        <View style={{ flex: totals.series_seconds, backgroundColor: colors.primary }} />
        <View style={{ flex: totals.movie_seconds, backgroundColor: colors.tertiary }} />
      </View>
      <View style={styles.splitLabels}>
        <Text style={[styles.splitLabel, { color: colors.primary }]}>Series {seriesPct}%</Text>
        <Text style={[styles.splitLabel, { color: colors.tertiary }]}>Movies {moviesPct}%</Text>
      </View>

      <Text style={[styles.timeLine, { color: colors.onSurface }]}>
        {totals.episode_count} episodes - {totals.movie_count} films
      </Text>
      <Text style={[styles.timeLineSub, { color: colors.onSurfaceVariant }]}>
        {signals.timestamps_distinct_ratio >= 0.5
          ? `${totals.active_days} active days - streak ${signals.longest_streak_days}`
          : `${totals.active_days} active days`}
      </Text>
      <Text style={[styles.timeFoot, { color: colors.onSurfaceVariant }]}>
        That is {yearPct}% of your whole year.
      </Text>
    </View>
  )
})

// ── Year over year (only when last year has data) ──

function deltaCaption(metric: YearMetricDelta): string {
  if (metric.isNew) return 'New this year'
  if (metric.useAbsolute) {
    const sign = metric.deltaSeconds >= 0 ? '+' : '-'
    return `${sign}${formatDuration(Math.abs(metric.deltaSeconds)).label} vs last year`
  }
  if (metric.pct === null) return ''
  return `${metric.pct > 0 ? '+' : ''}${metric.pct}% vs last year`
}

function YoYMetricBlock({
  label,
  metric,
  prevYear,
  index,
}: {
  label: string
  metric: YearMetricDelta
  prevYear: number
  index: number
}) {
  const { colors } = useTheme()
  const max = Math.max(metric.currentSeconds, metric.previousSeconds, 1)
  const caption = deltaCaption(metric)
  const captionColor =
    metric.isNew || metric.pct === null
      ? colors.onSurfaceVariant
      : metric.pct > 0
        ? colors.primary
        : metric.pct < 0
          ? colors.tertiary
          : colors.onSurfaceVariant

  return (
    <View style={styles.yoyMetric}>
      <View style={styles.rankHead}>
        <Text style={[styles.yoyMetricLabel, { color: colors.onSurface }]}>{label}</Text>
        <Text style={[styles.yoyMetricValue, { color: colors.onSurface }]}>
          {formatDuration(metric.currentSeconds).label}
        </Text>
      </View>
      <AnimatedBar
        fraction={metric.currentSeconds / max}
        color={colors.primary}
        delay={index * MOTION.stagger}
        height={10}
      />
      <View style={styles.yoyPrevBarWrap}>
        <AnimatedBar
          fraction={metric.previousSeconds / max}
          color={colors.outline}
          delay={index * MOTION.stagger + 30}
          height={10}
        />
      </View>
      <View style={styles.rankHead}>
        <Text style={[styles.yoyPrevCaption, { color: colors.onSurfaceVariant }]}>
          {formatDuration(metric.previousSeconds).label} · {prevYear}
        </Text>
        <Text style={[styles.yoyDelta, { color: captionColor }]}>{caption}</Text>
      </View>
    </View>
  )
}

export const YearOverYearSlide = memo(function YearOverYearSlide({
  stats,
  prevStats,
}: {
  stats: WrappedStats
  prevStats: WrappedStats
}) {
  const { colors } = useTheme()
  const yoy = getYearOverYear(stats, prevStats)
  if (!yoy) return null

  const total = yoy.total
  let headline: string
  let iconName: 'trending-up' | 'trending-down' | 'analytics-outline'
  let iconColor: string
  if (total.pct === null) {
    const sign = total.deltaSeconds >= 0 ? '+' : '-'
    headline = `${sign}${formatDuration(Math.abs(total.deltaSeconds)).label} vs last year`
    iconName = 'analytics-outline'
    iconColor = colors.primary
  } else if (total.pct >= 1) {
    headline = `${total.pct}% more watching`
    iconName = 'trending-up'
    iconColor = colors.primary
  } else if (total.pct <= -1) {
    headline = `${Math.abs(total.pct)}% less watching`
    iconName = 'trending-down'
    iconColor = colors.tertiary
  } else {
    headline = 'Same as last year'
    iconName = 'analytics-outline'
    iconColor = colors.primary
  }

  const metrics: Array<{ label: string; metric: YearMetricDelta }> = [
    { label: 'Total', metric: yoy.total },
    { label: 'Series', metric: yoy.series },
    { label: 'Movies', metric: yoy.movies },
  ]

  return (
    <View style={styles.rootCenter}>
      <Eyebrow text="Year over year" color={colors.primary} />

      <View style={styles.yoyYears}>
        <Text style={[styles.yoyYearMuted, { color: colors.onSurfaceVariant }]}>{yoy.prevYear}</Text>
        <Ionicons name="arrow-forward" size={22} color={colors.onSurfaceVariant} />
        <Text style={[styles.yoyYearCurrent, { color: colors.primary }]}>{stats.year}</Text>
      </View>

      <View style={styles.yoyHeadline}>
        <Ionicons name={iconName} size={24} color={iconColor} />
        <Text style={[styles.yoyHeadlineText, { color: colors.onSurface }]}>{headline}</Text>
      </View>

      <View style={styles.yoyList}>
        {metrics.map((m, i) => (
          <YoYMetricBlock key={m.label} label={m.label} metric={m.metric} prevYear={yoy.prevYear} index={i} />
        ))}
      </View>

      <Text style={[styles.yoyFootnote, { color: colors.onSurfaceVariant }]}>
        Compared with your {yoy.prevYear} total of {formatDuration(yoy.total.previousSeconds).label}
      </Text>
    </View>
  )
})

// ── 03/04 Series & Movies (separate pages) ──

function KindSlide({
  eyebrow,
  accent,
  bigLabel,
  minutesLabel,
  rows,
  stripLabel,
  posterPaths,
  stripHeight,
  note,
  subnote,
}: {
  eyebrow: string
  accent: string
  bigLabel: string
  minutesLabel: string
  rows: Array<[string, string]>
  stripLabel: string
  posterPaths: Array<string | null>
  stripHeight: number
  note: string
  subnote: string
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.rootCenter}>
      <Eyebrow text={eyebrow} color={accent} />
      <Text style={[styles.kindBig, { color: colors.onSurface }]}>{bigLabel}</Text>
      <Text style={[styles.kindMinutes, { color: accent }]}>{minutesLabel}</Text>

      <View style={[styles.kindDivider, { backgroundColor: colors.outlineVariant }]} />
      <View style={styles.kindRows}>
        {rows.map(([label, value]) => (
          <DetailRow key={label} label={label} value={value} />
        ))}
      </View>

      {posterPaths.length > 0 ? (
        <>
          <Text style={[styles.stripLabel, { color: accent }]}>{stripLabel}</Text>
          <View style={styles.stripRow}>
            {posterPaths.map((p, i) => (
              <PosterTile key={i} path={p} width={44} height={stripHeight} radius={6} />
            ))}
          </View>
        </>
      ) : null}

      <Text style={[styles.kindNote, { color: colors.onSurface }]}>{note}</Text>
      <Text style={[styles.kindSubnote, { color: colors.onSurfaceVariant }]}>{subnote}</Text>
    </View>
  )
}

export const SeriesSlide = memo(function SeriesSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const top = stats.top_shows[0]
  return (
    <KindSlide
      eyebrow="Series time"
      accent={colors.primary}
      bigLabel={formatDuration(stats.totals.series_seconds).label}
      minutesLabel={`${formatMinutes(formatDuration(stats.totals.series_seconds).totalMinutes)} minutes`}
      rows={[
        ['EPISODES', String(stats.series.episode_count)],
        ['SHOWS', String(stats.series.show_count)],
        ['AVG EPISODE', avgLabel(stats.series.avg_episode_seconds)],
        ['ACTIVE DAYS', String(stats.series.active_days)],
      ]}
      stripLabel="Your top worlds"
      posterPaths={stats.top_shows.slice(0, 5).map((s) => s.poster_path)}
      stripHeight={66}
      note={top ? `Most-watched: ${top.name} - ${formatDuration(top.seconds).label}` : 'No series logged this year'}
      subnote={top ? `${top.episodes} episodes logged` : ''}
    />
  )
})

export const MoviesSlide = memo(function MoviesSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const longest = stats.movies.longest_film
  return (
    <KindSlide
      eyebrow="Movie time"
      accent={colors.tertiary}
      bigLabel={formatDuration(stats.totals.movie_seconds).label}
      minutesLabel={`${formatMinutes(formatDuration(stats.totals.movie_seconds).totalMinutes)} minutes`}
      rows={[
        ['FILMS', String(stats.movies.film_count)],
        ['AVG FILM', avgLabel(stats.movies.avg_runtime_seconds)],
        ['LONGEST FILM', longest ? formatDuration(longest.runtime_seconds).label : '-'],
        ['ACTIVE DAYS', String(stats.movies.active_days)],
      ]}
      stripLabel="Your biggest film"
      posterPaths={longest ? [longest.poster_path] : []}
      stripHeight={108}
      note={longest ? `Longest film: ${longest.title}` : 'No films logged this year'}
      subnote={longest ? `Watched ${shortDate(longest.watched_at)} - ${formatDuration(longest.runtime_seconds).label}` : ''}
    />
  )
})

// ── 05 Top Series ──

export const TopSeriesSlide = memo(function TopSeriesSlide({
  stats,
  onOpenShow,
}: {
  stats: WrappedStats
  onOpenShow: (showId: string) => void
}) {
  const { colors } = useTheme()
  const [top, ...rest] = stats.top_shows
  if (!top) return null

  return (
    <View style={styles.rootTop}>
      <View style={styles.centerCol}>
        <Eyebrow text="Top series" color={colors.primary} />
      </View>

      <View style={styles.heroRow}>
        <Pressable
          onPress={() => onOpenShow(top.show_id)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${top.name}`}
        >
          <PosterTile path={top.poster_path} width={118} height={177} radius={12} />
        </Pressable>
        <View style={styles.heroText}>
          <Text style={[styles.heroRank, { color: colors.tertiary }]}>#1</Text>
          <Text style={[styles.heroName, { color: colors.onSurface }]} numberOfLines={2}>
            {top.name}
          </Text>
          <Text style={[styles.heroHours, { color: colors.primary }]}>
            {Math.round(top.seconds / 3600).toLocaleString('en-US')} hours
          </Text>
          <Text style={[styles.heroEps, { color: colors.onSurfaceVariant }]}>{top.episodes} episodes</Text>
        </View>
      </View>

      <View style={styles.rankList}>
        {rest.map((s, i) => (
          <Pressable
            key={s.show_id}
            onPress={() => onOpenShow(s.show_id)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${s.name}`}
            style={styles.rankRow}
          >
            <PosterTile path={s.poster_path} width={38} height={56} radius={6} />
            <View style={styles.rankMain}>
              <View style={styles.rankHead}>
                <Text style={[styles.rankName, { color: colors.onSurface }]} numberOfLines={1}>
                  {s.name}
                </Text>
                <Text style={[styles.rankHours, { color: colors.onSurfaceVariant }]}>
                  {Math.round(s.seconds / 3600)}h
                </Text>
              </View>
              <AnimatedBar
                fraction={top.seconds > 0 ? s.seconds / top.seconds : 0}
                color={i % 2 ? colors.tertiary : colors.primary}
                delay={i * MOTION.stagger}
              />
            </View>
          </Pressable>
        ))}
      </View>

      <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>Tap a poster to open the show</Text>
    </View>
  )
})

// ── 06 Top Genres ──

export const GenresSlide = memo(function GenresSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const accents = [colors.primary, colors.tertiary, colors.accent, colors.statusUpToDate, colors.success]
  const top = stats.genres[0]
  if (!top) return null
  const maxSeconds = top.seconds

  return (
    <View style={styles.rootCenter}>
      <Eyebrow text="Top genres" color={colors.primary} />
      <Text style={[styles.genreTitle, { color: colors.onSurface }]}>Your taste recipe</Text>

      <View style={styles.genreList}>
        {stats.genres.map((g, i) => (
          <View key={g.genre} style={styles.genreRow}>
            <View style={styles.rankHead}>
              <Text style={[styles.genreName, { color: colors.onSurface }]} numberOfLines={1}>
                {g.genre}
              </Text>
              <Text style={[styles.genrePct, { color: accents[i % accents.length] }]}>{g.pct}%</Text>
            </View>
            <AnimatedBar
              fraction={maxSeconds > 0 ? g.seconds / maxSeconds : 0}
              color={accents[i % accents.length]}
              delay={i * MOTION.stagger}
              height={10}
            />
            <Text style={[styles.genreSub, { color: colors.onSurfaceVariant }]}>
              {formatDuration(g.seconds).label} - {g.pct}% of your year
            </Text>
          </View>
        ))}
      </View>

      <View style={[styles.genreCard, { backgroundColor: colors.surfaceContainer }]}>
        <Eyebrow text="Your #1 genre" color={colors.primary} />
        <Text style={[styles.genreTop, { color: colors.tertiary }]} numberOfLines={1}>
          {top.genre}
        </Text>
        <Text style={[styles.genreTopSub, { color: colors.onSurfaceVariant }]}>
          {formatDuration(top.seconds).label} watched
        </Text>
      </View>
      <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>Based on hours watched</Text>
    </View>
  )
})

// ── Year special (rotates yearly, data-gated) ──

export const BookendsSlide = memo(function BookendsSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const { first_watch: first, last_watch: last } = stats.persona_signals
  if (!first || !last) return null

  return (
    <View style={styles.rootCenter}>
      <Eyebrow text="First & last" color={colors.primary} />

      <View style={[styles.bookendCard, { backgroundColor: colors.surfaceContainer }]}>
        <Eyebrow text="First watch" color={colors.tertiary} />
        <Text style={[styles.bookendTitle, { color: colors.onSurface }]} numberOfLines={2}>
          {first.title}
        </Text>
        <Text style={[styles.bookendDate, { color: colors.onSurfaceVariant }]}>
          {shortDate(first.date)}
        </Text>
      </View>

      <Ionicons name="arrow-down" size={22} color={colors.onSurfaceVariant} style={styles.bookendArrow} />

      <View style={[styles.bookendCard, { backgroundColor: colors.surfaceContainer }]}>
        <Eyebrow text="Last watch" color={colors.primary} />
        <Text style={[styles.bookendTitle, { color: colors.onSurface }]} numberOfLines={2}>
          {last.title}
        </Text>
        <Text style={[styles.bookendDate, { color: colors.onSurfaceVariant }]}>
          {shortDate(last.date)}
        </Text>
      </View>
    </View>
  )
})

export const MarathonMapSlide = memo(function MarathonMapSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const signals = stats.persona_signals
  const maxSeconds = Math.max(1, ...stats.monthly.map((m) => m.seconds))
  const peak = stats.monthly.find((m) => m.seconds === maxSeconds)
  const reliable = signals.timestamps_distinct_ratio >= 0.5
  if (stats.monthly.every((m) => m.seconds === 0)) return null

  return (
    <View style={styles.rootCenter}>
      <Eyebrow text="Marathon map" color={colors.primary} />
      <Text style={[styles.marathonTitle, { color: colors.onSurface }]}>
        Your rhythm, month by month
      </Text>

      <View style={styles.marathonBars}>
        {stats.monthly.map((m) => {
          const isPeak = peak !== undefined && m.month === peak.month && m.seconds === maxSeconds
          return (
            <View
              key={m.month}
              style={{
                flex: 1,
                height: Math.max(4, (m.seconds / maxSeconds) * 120),
                borderRadius: 3,
                backgroundColor: isPeak ? colors.tertiary : colors.primary,
                opacity: m.seconds === 0 ? 0.25 : 1,
              }}
            />
          )
        })}
      </View>
      <View style={styles.marathonLabels}>
        {stats.monthly.map((m) => (
          <Text
            key={m.month}
            style={[styles.marathonLabel, { color: colors.onSurfaceVariant }]}
          >
            {(MONTHS[m.month - 1] ?? '').charAt(0)}
          </Text>
        ))}
      </View>

      {peak && signals.busiest_month ? (
        <Text style={[styles.marathonPeak, { color: colors.tertiary }]}>
          {MONTHS_FULL[peak.month - 1]} was your peak · {formatDuration(peak.seconds).label}
        </Text>
      ) : null}
      {reliable && signals.biggest_day ? (
        <Text style={[styles.marathonBiggest, { color: colors.onSurfaceVariant }]}>
          Biggest day: {shortDate(signals.biggest_day.date)} ·{' '}
          {formatDuration(signals.biggest_day.seconds).label}
        </Text>
      ) : null}
    </View>
  )
})

export const YearSpecialSlide = memo(function YearSpecialSlide({ stats }: { stats: WrappedStats }) {
  if (specialKindForYear(stats.year) === 'bookends') {
    return <BookendsSlide stats={stats} />
  }
  return <MarathonMapSlide stats={stats} />
})

// ── 07 Persona ──

export const PersonaSlide = memo(function PersonaSlide({
  stats,
  persona,
}: {
  stats: WrappedStats
  persona: { title: string; proof: string; icon: PersonaIcon }
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const signals = stats.persona_signals
  const stamp = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      stamp.value = 1
      return
    }
    stamp.value = withDelay(350, withSpring(1, { damping: 12, stiffness: 180 }))
  }, [reduced, stamp])

  const stampStyle = useAnimatedStyle(() => ({
    opacity: stamp.value,
    transform: [{ scale: 1.6 - 0.6 * stamp.value }, { rotate: `${-12 * stamp.value}deg` }],
  }))

  const monthMax = Math.max(1, ...stats.monthly.map((m) => m.seconds))
  const busiest = signals.busiest_month

  return (
    <View style={styles.rootCenter}>
      <Eyebrow text="Your persona" color={colors.primary} />

      <View style={[styles.ticket, { backgroundColor: colors.surfaceContainer, borderColor: colors.primary }]}>
        <Animated.View
          style={[styles.stamp, { borderColor: colors.tertiary }, stampStyle]}
          pointerEvents="none"
        >
          <Text style={[styles.stampText, { color: colors.tertiary }]}>
            {persona.title.toUpperCase().slice(0, 16)}
          </Text>
        </Animated.View>

        <Text style={[styles.ticketEye, { color: colors.onSurfaceVariant }]}>YOU ARE</Text>
        <Text style={[styles.ticketTitle, { color: colors.tertiary }]} numberOfLines={2}>
          {persona.title}
        </Text>
        <View style={[styles.perforation, { borderColor: colors.outlineVariant }]} />
        <Text style={[styles.ticketProof, { color: colors.onSurface }]}>{persona.proof}</Text>
        {signals.timestamps_distinct_ratio >= 0.5 && signals.biggest_day ? (
          <Text style={[styles.ticketLine, { color: colors.onSurfaceVariant }]}>
            {shortDate(signals.biggest_day.date)} held {formatDuration(signals.biggest_day.seconds).label}
          </Text>
        ) : null}
        {signals.timestamps_distinct_ratio >= 0.5 && signals.longest_streak_days > 0 ? (
          <Text style={[styles.ticketLine, { color: colors.onSurfaceVariant }]}>
            {signals.longest_streak_days}-day longest streak
          </Text>
        ) : null}
        {busiest ? (
          <Text style={[styles.ticketLine, { color: colors.onSurfaceVariant }]}>
            {MONTHS_FULL[busiest - 1]} was your busiest month
          </Text>
        ) : null}
      </View>

      <Text style={[styles.rhythmTitle, { color: colors.onSurface }]}>Your {stats.year} rhythm</Text>
      <View style={styles.rhythmRow}>
        {stats.monthly.map((m) => {
          const h = Math.max(4, (m.seconds / monthMax) * 72)
          const isPeak = busiest === m.month
          return (
            <View
              key={m.month}
              style={{
                flex: 1,
                height: h,
                borderRadius: 3,
                backgroundColor: isPeak ? colors.tertiary : colors.primary,
                opacity: m.seconds === 0 ? 0.25 : 1,
              }}
            />
          )
        })}
      </View>
      {busiest ? (
        <Text style={[styles.rhythmPeak, { color: colors.tertiary }]}>
          {MONTHS[busiest - 1]} was your peak
        </Text>
      ) : null}
    </View>
  )
})

// ── 08 Finale (detail sheet) ──

const CONFETTI = Array.from({ length: 24 }, (_, i) => ({
  leftPct: (i * 37) % 92 + 4,
  topPct: (i * 13) % 35 + 4,
  delay: i * 20,
  rot: (i * 47) % 360,
}))

const ConfettiPiece = memo(function ConfettiPiece({
  color,
  leftPct,
  topPct,
  delay,
  rot,
}: {
  color: string
  leftPct: number
  topPct: number
  delay: number
  rot: number
}) {
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(delay, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }))
  }, [reduced, delay, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.8 ? 1 : Math.max(0, 1 - (p.value - 0.8) / 0.2),
    transform: [{ translateY: -10 + 50 * p.value }, { rotate: `${rot * p.value}deg` }],
  }))

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: `${leftPct}%` as DimensionValue,
          top: `${topPct}%` as DimensionValue,
          width: 10,
          height: 6,
          borderRadius: 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  )
})

export const FinaleSlide = memo(function FinaleSlide({
  stats,
  persona,
  onOpenBreakdown,
  onReplay,
}: {
  stats: WrappedStats
  persona: { title: string; proof: string; icon: PersonaIcon }
  onOpenBreakdown: () => void
  onReplay: () => void
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const confettiColors = [colors.primary, colors.tertiary, colors.accent, colors.statusUpToDate, colors.success]
  const topShow = stats.top_shows[0]?.name ?? '-'
  const topGenre = stats.genres[0] ? `${stats.genres[0].genre} - ${stats.genres[0].pct}%` : '-'
  const biggest = stats.persona_signals.biggest_day
  const rows: Array<[string, string]> = [
    ['TOTAL', formatDuration(stats.totals.total_seconds).label],
    ['SERIES', formatDuration(stats.totals.series_seconds).label],
    ['MOVIES', formatDuration(stats.totals.movie_seconds).label],
    ['EPISODES', String(stats.totals.episode_count)],
    ['FILMS', String(stats.totals.movie_count)],
    ['TOP SERIES', topShow],
    ['TOP GENRE', topGenre],
    [
      'BIGGEST DAY',
      stats.persona_signals.timestamps_distinct_ratio >= 0.5 && biggest
        ? `${formatDuration(biggest.seconds).label} - ${shortDate(biggest.date)}`
        : '-',
    ],
  ]

  return (
    <View style={styles.rootCenter}>
      {!reduced ? (
        <View style={styles.confettiBox} pointerEvents="none">
          {CONFETTI.map((c, i) => (
            <ConfettiPiece
              key={i}
              color={confettiColors[i % confettiColors.length]}
              leftPct={c.leftPct}
              topPct={c.topPct}
              delay={c.delay}
              rot={c.rot}
            />
          ))}
        </View>
      ) : null}

      <View style={[styles.finaleCard, { backgroundColor: colors.inverseSurface }]}>
        <View style={styles.stripRow}>
          {[0, 1, 2, 3, 4].map((i) => (
            <PosterTile key={i} path={stats.top_shows[i]?.poster_path ?? null} width={40} height={56} radius={6} />
          ))}
        </View>

        <Text style={[styles.finaleEye, { color: colors.inversePrimary }]}>BINGETIME</Text>
        <Text style={[styles.finaleTitle, { color: colors.inverseOnSurface }]}>{stats.year} Wrapped</Text>
        <Text style={[styles.finaleSub, { color: colors.inverseOnSurface }]}>Your year, in detail</Text>

        <View style={[styles.finaleDivider, { backgroundColor: colors.inverseOnSurface }]} />
        {rows.map(([label, value], i) => (
          <View key={label}>
            <View style={styles.finaleRow}>
              <Text style={[styles.finaleLabel, { color: colors.inverseOnSurface }]}>{label}</Text>
              <Text style={[styles.finaleValue, { color: colors.inverseOnSurface }]} numberOfLines={1}>
                {value}
              </Text>
            </View>
            {i < rows.length - 1 ? (
              <View style={[styles.finaleRule, { backgroundColor: colors.inverseOnSurface }]} />
            ) : null}
          </View>
        ))}

        <Text style={[styles.finalePersona, { color: colors.inversePrimary }]} numberOfLines={1}>
          {persona.title}
        </Text>
        <Text style={[styles.finaleProof, { color: colors.inverseOnSurface }]}>{persona.proof}</Text>

        <Pressable
          onPress={onOpenBreakdown}
          accessibilityRole="button"
          accessibilityLabel="See full breakdown"
          style={({ pressed }) => [
            styles.finaleBtn,
            { backgroundColor: colors.background, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.finaleBtnText, { color: colors.onSurface }]}>See full breakdown</Text>
        </Pressable>
        <Pressable
          onPress={onReplay}
          accessibilityRole="button"
          accessibilityLabel="Replay Wrapped"
          style={styles.replayBtn}
        >
          <Text style={[styles.replayText, { color: colors.inverseOnSurface }]}>Replay</Text>
        </Pressable>
      </View>
    </View>
  )
})

// ── Styles ──

const styles = StyleSheet.create({
  rootCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  rootTop: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 28,
  },
  centerCol: {
    alignItems: 'center',
  },
  mosaicRow: {
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'center',
  },
  introTitle: {
    fontFamily: 'Inter',
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 6,
    textAlign: 'center',
  },
  introSub: {
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '500',
    marginTop: 14,
    textAlign: 'center',
  },
  primaryBtn: {
    marginTop: 36,
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 36,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '700',
  },
  hint: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 18,
    textAlign: 'center',
  },
  timeBig: {
    fontFamily: 'Inter',
    fontSize: 92,
    fontWeight: '800',
    letterSpacing: -1,
    lineHeight: 102,
    marginTop: 10,
    fontVariant: ['tabular-nums'],
  },
  timeHours: {
    fontFamily: 'Inter',
    fontSize: 26,
    fontWeight: '800',
  },
  timeEq: {
    fontFamily: 'Inter',
    fontSize: 18,
    fontWeight: '600',
    marginTop: 20,
    textAlign: 'center',
  },
  dotsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 252,
    justifyContent: 'center',
    gap: 10,
    marginTop: 24,
  },
  caption: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 14,
  },
  splitBar: {
    flexDirection: 'row',
    width: 260,
    height: 18,
    borderRadius: 9,
    overflow: 'hidden',
    marginTop: 26,
  },
  splitLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: 260,
    marginTop: 10,
  },
  splitLabel: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '700',
  },
  timeLine: {
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 36,
    textAlign: 'center',
  },
  timeLineSub: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 8,
    textAlign: 'center',
  },
  timeFoot: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '500',
    marginTop: 40,
    textAlign: 'center',
  },
  kindBig: {
    fontFamily: 'Inter',
    fontSize: 46,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 14,
    fontVariant: ['tabular-nums'],
  },
  kindMinutes: {
    fontFamily: 'Inter',
    fontSize: 20,
    fontWeight: '700',
    marginTop: 6,
  },
  kindDivider: {
    width: 220,
    height: 2,
    borderRadius: 1,
    marginTop: 22,
  },
  kindRows: {
    width: 260,
    marginTop: 18,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
  },
  detailLabel: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  detailValue: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stripLabel: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 26,
  },
  stripRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  kindNote: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 22,
    textAlign: 'center',
  },
  kindSubnote: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 5,
    textAlign: 'center',
  },
  heroRow: {
    flexDirection: 'row',
    gap: 18,
    marginTop: 22,
    alignItems: 'flex-start',
  },
  heroText: {
    flex: 1,
    paddingTop: 8,
  },
  heroRank: {
    fontFamily: 'Inter',
    fontSize: 20,
    fontWeight: '800',
  },
  heroName: {
    fontFamily: 'Inter',
    fontSize: 24,
    fontWeight: '800',
    marginTop: 6,
  },
  heroHours: {
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 10,
    fontVariant: ['tabular-nums'],
  },
  heroEps: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '500',
    marginTop: 4,
  },
  rankList: {
    marginTop: 30,
    gap: 16,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
  },
  rankMain: {
    flex: 1,
  },
  rankHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 8,
  },
  rankName: {
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '700',
    flex: 1,
  },
  rankHours: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  genreTitle: {
    fontFamily: 'Inter',
    fontSize: 27,
    fontWeight: '800',
    marginTop: 10,
    textAlign: 'center',
  },
  genreList: {
    width: '100%',
    maxWidth: 300,
    marginTop: 26,
    gap: 18,
  },
  genreRow: {},
  genreName: {
    fontFamily: 'Inter',
    fontSize: 19,
    fontWeight: '700',
    flex: 1,
  },
  genrePct: {
    fontFamily: 'Inter',
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  genreSub: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  genreCard: {
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginTop: 28,
    minWidth: 220,
  },
  genreTop: {
    fontFamily: 'Inter',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 6,
  },
  genreTopSub: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 4,
  },
  ticket: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 20,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: 20,
    marginTop: 20,
    overflow: 'hidden',
  },
  stamp: {
    position: 'absolute',
    top: 14,
    right: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  stampText: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  ticketEye: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    textAlign: 'center',
  },
  ticketTitle: {
    fontFamily: 'Inter',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 8,
    textAlign: 'center',
  },
  perforation: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 16,
  },
  ticketProof: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  ticketLine: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 8,
    textAlign: 'center',
  },
  rhythmTitle: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 28,
    textAlign: 'center',
  },
  rhythmRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 72,
    width: '100%',
    maxWidth: 300,
    gap: 6,
    marginTop: 14,
  },
  rhythmPeak: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 8,
  },
  confettiBox: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  finaleCard: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 24,
    padding: 20,
  },
  finaleEye: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.6,
    textAlign: 'center',
    marginTop: 16,
  },
  finaleTitle: {
    fontFamily: 'Inter',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 6,
  },
  finaleSub: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 4,
    opacity: 0.65,
  },
  finaleDivider: {
    height: 1,
    opacity: 0.18,
    marginTop: 14,
    marginBottom: 8,
  },
  finaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingVertical: 5,
  },
  finaleLabel: {
    fontFamily: 'Inter',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    opacity: 0.55,
  },
  finaleValue: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  finaleRule: {
    height: 1,
    opacity: 0.12,
  },
  finalePersona: {
    fontFamily: 'Inter',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 14,
  },
  finaleProof: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 3,
    opacity: 0.65,
  },
  finaleBtn: {
    borderRadius: 22,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 18,
    minHeight: 48,
    justifyContent: 'center',
  },
  finaleBtnText: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
  replayBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  replayText: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '600',
    opacity: 0.7,
  },
  yoyYears: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
  },
  yoyYearMuted: {
    fontFamily: 'Inter',
    fontSize: 30,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  yoyYearCurrent: {
    fontFamily: 'Inter',
    fontSize: 30,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  yoyHeadline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
  },
  yoyHeadlineText: {
    fontFamily: 'Inter',
    fontSize: 20,
    fontWeight: '800',
  },
  yoyList: {
    width: '100%',
    maxWidth: 300,
    marginTop: 30,
    gap: 24,
  },
  yoyMetric: {},
  yoyMetricLabel: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
  yoyMetricValue: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  yoyPrevBarWrap: {
    marginTop: 6,
  },
  yoyPrevCaption: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  yoyDelta: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  yoyFootnote: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 26,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  bookendCard: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 20,
    padding: 18,
    marginTop: 24,
  },
  bookendTitle: {
    fontFamily: 'Inter',
    fontSize: 22,
    fontWeight: '800',
    marginTop: 8,
  },
  bookendDate: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  bookendArrow: {
    marginVertical: 12,
  },
  marathonTitle: {
    fontFamily: 'Inter',
    fontSize: 24,
    fontWeight: '800',
    marginTop: 10,
    textAlign: 'center',
  },
  marathonBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 120,
    width: '100%',
    maxWidth: 300,
    gap: 6,
    marginTop: 28,
  },
  marathonLabels: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 300,
    gap: 6,
    marginTop: 8,
  },
  marathonLabel: {
    flex: 1,
    fontFamily: 'Inter',
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  marathonPeak: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 18,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  marathonBiggest: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 8,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
})
