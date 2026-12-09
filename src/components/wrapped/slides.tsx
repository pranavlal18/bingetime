// ─── Wrapped slides — one idea per screen (figcraft-wrapped-v4 design) ───

import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Pressable, StyleSheet, Text, View, type DimensionValue } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl, getShowDetails } from '@/lib/tmdb'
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
import { MOTION, SPRINGS, useReducedMotion } from './motion'
import { Canvas, Path, Skia } from '@shopify/react-native-skia'
import { LinearGradient } from 'expo-linear-gradient'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { hapticMedium, hapticSuccess } from '@/utils/haptics'
import ViewShot, { captureRef } from 'react-native-view-shot'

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
  origin = 'left',
}: {
  fraction: number
  color: string
  delay?: number
  height?: number
  origin?: 'left' | 'right'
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
        style={[
          {
            flex: 1,
            backgroundColor: color,
            transformOrigin: origin === 'right' ? 'right center' : 'left center',
          },
          style,
        ]}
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

// ── Intro fan + ticket stamp ──

const FAN_LAYOUT = [
  { x: -105, y: -24, r: -10, z: 1 },
  { x: -52, y: -38, r: -4, z: 2 },
  { x: 0, y: -48, r: 0, z: 3 },
  { x: 52, y: -38, r: 4, z: 2 },
  { x: 105, y: -24, r: 10, z: 1 },
]

function FanPoster({
  path,
  layout,
  index,
}: {
  path: string | null
  layout: (typeof FAN_LAYOUT)[number]
  index: number
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(250 + index * 60, withSpring(1, SPRINGS.bouncy))
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [
      { translateX: layout.x * p.value },
      { translateY: layout.y * p.value + 40 * (1 - p.value) },
      { rotate: `${layout.r * p.value}deg` },
      { scale: 0.65 + 0.35 * p.value },
    ],
  }))

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: '50%',
          top: '50%',
          marginLeft: -48,
          marginTop: -72,
          shadowColor: colors.onSurface,
          shadowOpacity: 0.35,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 8 },
          elevation: 8,
          zIndex: layout.z,
        },
        style,
      ]}
    >
      <PosterTile path={path} width={96} height={144} radius={10} />
    </Animated.View>
  )
}

function IntroFan({ posters }: { posters: Array<string | null> }) {
  const items = posters.length > 0 ? posters.slice(0, 5) : [null, null, null]
  const start = Math.floor((5 - items.length) / 2)
  const layouts = FAN_LAYOUT.slice(start, start + items.length)
  return (
    <View style={styles.fanBox}>
      {items.map((path, i) => (
        <FanPoster key={i} path={path} layout={layouts[i]} index={i} />
      ))}
    </View>
  )
}

function TicketStamp({ hoursLabel }: { hoursLabel: string }) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(750, withSpring(1, SPRINGS.bouncy))
    const t = setTimeout(() => hapticMedium(), 1150)
    return () => clearTimeout(t)
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.5),
    transform: [{ scale: 2.2 - 1.2 * p.value }, { rotate: `${-18 + 14 * p.value}deg` }],
  }))

  return (
    <Animated.View
      style={[
        styles.ticketStamp,
        { backgroundColor: colors.tertiaryContainer },
        style,
      ]}
    >
      <Text style={[styles.ticketStampText, { color: colors.onTertiaryContainer }]}>
        {hoursLabel} HOURS WATCHED
      </Text>
    </Animated.View>
  )
}

function PulseWrap({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion()
  const p = useSharedValue(1)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withRepeat(
      withTiming(1.03, { duration: 800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    )
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({ transform: [{ scale: p.value }] }))
  return <Animated.View style={style}>{children}</Animated.View>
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
  const posters = stats.top_shows.slice(0, 5).map((s) => s.poster_path)
  const hoursLabel = Math.round(stats.totals.total_seconds / 3600).toLocaleString('en-US')

  return (
    <View style={styles.rootCenter}>
      <IntroFan posters={posters} />
      <TicketStamp hoursLabel={hoursLabel} />

      <Text style={[styles.introTitle, { color: colors.onSurface, marginTop: 20 }]}>
        <Text style={{ color: colors.accent }}>YOUR </Text>
        <Text style={{ color: colors.primary }}>{stats.year}</Text>
      </Text>
      <Text style={[styles.introTitle, { color: colors.tertiary }]}>IN BINGE</Text>

      <PulseWrap>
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
      </PulseWrap>
      <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>Swipe to explore</Text>
    </View>
  )
})

// ── 02 Time ──

function lerpColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t)
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t)
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t)
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`
}

function DayTick({
  index,
  color,
  reduced,
}: {
  index: number
  color: string
  reduced: boolean
}) {
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(300 + index * 45, withSpring(1, SPRINGS.snappy))
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [
      { rotate: `${index * 15}deg` },
      { translateY: -92 },
      { scale: 0.6 + 0.4 * p.value },
    ],
  }))

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 4,
          height: 18,
          marginLeft: -2,
          marginTop: -9,
          borderRadius: 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  )
}

function DayRing({ days }: { days: number }) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  return (
    <View style={styles.dayRing}>
      {Array.from({ length: 24 }, (_, i) => (
        <DayTick key={i} index={i} color={lerpColor(colors.primary, colors.tertiary, i / 23)} reduced={reduced} />
      ))}
      <View style={styles.dayRingCenter}>
        <Text style={[styles.dayRingNum, { color: colors.onSurface }]}>{days}</Text>
        <Text style={[styles.dayRingLabel, { color: colors.onSurfaceVariant }]}>
          days of pure viewing
        </Text>
      </View>
    </View>
  )
}

export const TimeSlide = memo(function TimeSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const { totals, persona_signals: signals } = stats
  const days = Math.floor(totals.total_seconds / 86400)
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

      <DayRing days={days} />

      <View style={styles.splitBar}>
        <View style={{ flex: totals.series_seconds }}>
          <AnimatedBar fraction={1} color={colors.primary} height={18} origin="left" />
        </View>
        <View style={{ flex: totals.movie_seconds }}>
          <AnimatedBar fraction={1} color={colors.tertiary} height={18} origin="right" delay={MOTION.stagger} />
        </View>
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

// ── Series/Movies shared pieces ──

function BentoTile({ label, value, index }: { label: string; value: string; index: number }) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(index * 70, withSpring(1, SPRINGS.snappy))
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ scale: 0.9 + 0.1 * p.value }, { translateY: 10 * (1 - p.value) }],
  }))

  return (
    <Animated.View
      style={[
        styles.bentoTile,
        { backgroundColor: colors.surfaceContainer, borderColor: colors.outlineVariant, borderWidth: 1 },
        style,
      ]}
    >
      <Text style={[styles.bentoValue, { color: colors.onSurface }]}>{value}</Text>
      <Text style={[styles.bentoLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
    </Animated.View>
  )
}

function StripTile({
  path: posterPath,
  height,
  index,
}: {
  path: string | null
  height: number
  index: number
}) {
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(300 + index * 70, withSpring(1, SPRINGS.snappy))
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: 14 * (1 - p.value) }],
  }))

  return (
    <Animated.View style={style}>
      <PosterTile path={posterPath} width={44} height={height} radius={6} />
    </Animated.View>
  )
}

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
  bannerPosterPath,
  onBannerPress,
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
  bannerPosterPath?: string | null
  onBannerPress?: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.rootCenter}>
      <Eyebrow text={eyebrow} color={accent} />
      <Text style={[styles.kindBig, { color: colors.onSurface }]}>{bigLabel}</Text>
      <Text style={[styles.kindMinutes, { color: accent }]}>{minutesLabel}</Text>

      <View style={styles.bentoGrid}>
        {rows.map(([label, value], i) => (
          <BentoTile key={label} label={label} value={value} index={i} />
        ))}
      </View>

      {posterPaths.length > 0 ? (
        <>
          <Text style={[styles.stripLabel, { color: accent }]}>{stripLabel}</Text>
          <View style={styles.stripRow}>
            {posterPaths.map((p, i) => (
              <StripTile key={i} path={p} height={stripHeight} index={i} />
            ))}
          </View>
        </>
      ) : null}

      <Pressable
        onPress={onBannerPress}
        disabled={!onBannerPress}
        accessibilityRole={onBannerPress ? 'button' : undefined}
        accessibilityLabel={onBannerPress ? note : undefined}
        style={[styles.kindBanner, { backgroundColor: colors.surfaceContainer }]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.kindNote, { color: colors.onSurface, marginTop: 0 }]} numberOfLines={2}>
            {note}
          </Text>
          {subnote ? (
            <Text style={[styles.kindSubnote, { color: colors.onSurfaceVariant }]}>{subnote}</Text>
          ) : null}
        </View>
        <PosterTile path={bannerPosterPath ?? null} width={44} height={66} radius={8} />
      </Pressable>
    </View>
  )
}

export const SeriesSlide = memo(function SeriesSlide({
  stats,
  onOpenShow,
}: {
  stats: WrappedStats
  onOpenShow?: (showId: string) => void
}) {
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
      bannerPosterPath={top?.poster_path ?? null}
      onBannerPress={top && onOpenShow ? () => onOpenShow(top.show_id) : undefined}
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
      bannerPosterPath={longest?.poster_path ?? null}
    />
  )
})

// ── Top Series hero pieces ──

function HeroGlow() {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 0.18 : 0.12)

  useEffect(() => {
    if (reduced) {
      p.value = 0.18
      return
    }
    p.value = withRepeat(
      withTiming(0.3, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    )
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({ opacity: p.value }))
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 0,
          top: 0,
          width: '100%',
          height: 210,
          borderRadius: 18,
          backgroundColor: colors.tertiary,
          transform: [{ scale: 1.06 }],
        },
        style,
      ]}
      pointerEvents="none"
    />
  )
}

function HeroBadge() {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(350, withSpring(1, SPRINGS.bouncy))
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.4),
    transform: [{ scale: 1.6 - 0.6 * p.value }, { rotate: `${-8 * p.value}deg` }],
  }))

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 8,
          top: -10,
          zIndex: 5,
          backgroundColor: colors.tertiary,
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 4,
        },
        style,
      ]}
      pointerEvents="none"
    >
      <Text style={[styles.heroBadgeText, { color: colors.onTertiary }]}>#1</Text>
    </Animated.View>
  )
}

function RankRowSlide({ index, children }: { index: number; children: ReactNode }) {
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(200 + index * 80, withSpring(1, SPRINGS.snappy))
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateX: -24 * (1 - p.value) }],
  }))

  return <Animated.View style={style}>{children}</Animated.View>
}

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
  const topShowId = top?.show_id
  const { data: backdropPath } = useQuery({
    queryKey: ['wrapped', 'hero-backdrop', topShowId ?? ''],
    enabled: !!topShowId,
    staleTime: 1000 * 60 * 60 * 24,
    queryFn: async (): Promise<string | null> => {
      if (!topShowId) return null
      const { data: showRow } = await supabase
        .from('shows')
        .select('tmdb_id')
        .eq('id', topShowId)
        .single()
      const tmdbId = (showRow as { tmdb_id: number | null } | null)?.tmdb_id
      if (!tmdbId) return null
      const details = await getShowDetails(tmdbId)
      return details.backdrop_path ?? null
    },
  })
  if (!top) return null
  const heroUri = getImageUrl(backdropPath ?? top.poster_path, 'w780')

  return (
    <View style={styles.rootTop}>
      <View style={styles.centerCol}>
        <Eyebrow text="Top series" color={colors.primary} />
      </View>

      <View style={styles.heroWrap}>
        <HeroGlow />
        <View style={[styles.heroCard, { borderColor: colors.tertiary }]}>
          <Pressable
            onPress={() => onOpenShow(top.show_id)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${top.name}`}
            style={{ flex: 1 }}
          >
            {heroUri ? (
              <Image
                source={{ uri: heroUri }}
                style={styles.heroImg}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : null}
            <LinearGradient
              colors={['transparent', colors.background]}
              style={styles.heroScrim}
              pointerEvents="none"
            />
            <View style={styles.heroTitleWrap}>
              <Text style={[styles.heroTitle, { color: colors.tertiary }]} numberOfLines={1}>
                {top.name.toUpperCase()}
              </Text>
              <Text style={[styles.heroSub, { color: colors.onSurface }]}>
                {Math.round(top.seconds / 3600).toLocaleString('en-US')} hours · {top.episodes} episodes
              </Text>
            </View>
          </Pressable>
        </View>
        <HeroBadge />
      </View>

      <View style={styles.rankList}>
        {rest.map((s, i) => (
          <RankRowSlide key={s.show_id} index={i}>
            <Pressable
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
          </RankRowSlide>
        ))}
      </View>

      <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>Tap a poster to open the show</Text>
    </View>
  )
})

// ── Genre waves (Skia sine layers) ──

const WAVE_PATH = Skia.Path.MakeFromSVGString(
  'M0,15 C75,-5 150,35 300,15 C375,-5 450,35 600,15 L600,24 L0,24 Z',
)!
const WAVE_SPEEDS = [6000, 4800, 5500, 4200, 5000]

function WaveBand({
  genre,
  color,
  height,
  index,
  selected,
  dimmed,
  onPress,
}: {
  genre: { genre: string; seconds: number; pct: number }
  color: string
  height: number
  index: number
  selected: boolean
  dimmed: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const enterP = useSharedValue(reduced ? 1 : 0)
  const loopP = useSharedValue(0)

  useEffect(() => {
    if (reduced) {
      enterP.value = 1
      return
    }
    enterP.value = withDelay(index * 90, withSpring(1, SPRINGS.snappy))
    loopP.value = withRepeat(
      withTiming(1, {
        duration: WAVE_SPEEDS[index % WAVE_SPEEDS.length],
        easing: Easing.linear,
      }),
      -1,
      false,
    )
    return () => cancelAnimation(loopP)
  }, [reduced, index, enterP, loopP])

  const waveStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -300 * loopP.value }],
  }))
  const bandStyle = useAnimatedStyle(() => ({
    opacity: enterP.value,
    transform: [{ translateY: 24 * (1 - enterP.value) }],
  }))

  return (
    <Animated.View style={[{ marginTop: index === 0 ? 0 : -8 }, bandStyle]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${genre.genre}, ${genre.pct}%`}
        style={[
          styles.waveBand,
          {
            height: height + (selected ? 10 : 0),
            backgroundColor: `${color}66`,
            borderColor: color,
            opacity: dimmed ? 0.55 : 1,
          },
        ]}
      >
        <Animated.View style={[styles.waveLayer, waveStyle]} pointerEvents="none">
          <Canvas style={{ width: 600, height: 24 }}>
            <Path path={WAVE_PATH} color={color} opacity={0.75} />
          </Canvas>
        </Animated.View>
        <View style={styles.rankHead}>
          <Text style={[styles.genreName, { color: colors.onSurface }]} numberOfLines={1}>
            {genre.genre}
          </Text>
          <Text style={[styles.genrePct, { color: colors.onSurface }]}>{genre.pct}%</Text>
        </View>
        <Text style={[styles.genreSub, { color: colors.onSurfaceVariant }]}>
          {formatDuration(genre.seconds).label} - {genre.pct}% of your watch time
        </Text>
      </Pressable>
    </Animated.View>
  )
}

// ── 06 Top Genres ──

export const GenresSlide = memo(function GenresSlide({ stats }: { stats: WrappedStats }) {
  const { colors } = useTheme()
  const accents = [colors.primary, colors.tertiary, colors.accent, colors.statusUpToDate, colors.success]
  const top = stats.genres[0]
  const [selected, setSelected] = useState<number | null>(null)
  if (!top) return null
  const maxSeconds = top.seconds

  return (
    <View style={styles.rootCenter}>
      <Eyebrow text="Top genres" color={colors.primary} />
      <Text style={[styles.genreTitle, { color: colors.onSurface }]}>Your taste recipe</Text>

      <View style={styles.waveStack}>
        {stats.genres.map((g, i) => (
          <WaveBand
            key={g.genre}
            genre={g}
            color={accents[i % accents.length]}
            height={Math.round(58 + (top.pct > 0 ? (g.pct / top.pct) * 52 : 0))}
            index={i}
            selected={selected === i}
            dimmed={selected !== null && selected !== i}
            onPress={() => setSelected(selected === i ? null : i)}
          />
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

// ── Persona spotlight + animated rhythm bars ──

function SpotlightGlow() {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(100, withSpring(1, SPRINGS.snappy))
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ scale: 0.8 + 0.2 * p.value }],
  }))

  return (
    <Animated.View style={[styles.spotlight, style]} pointerEvents="none">
      <View style={[styles.spotCircleLg, { backgroundColor: colors.primary }]} />
      <View style={[styles.spotCircleMd, { backgroundColor: colors.primary }]} />
      <View style={[styles.spotCircleSm, { backgroundColor: colors.primary }]} />
    </Animated.View>
  )
}

function RhythmBar({
  height,
  color,
  index,
  selected,
  dimmed,
}: {
  height: number
  color: string
  index: number
  selected: boolean
  dimmed: boolean
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(200 + index * 40, withSpring(1, SPRINGS.snappy))
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value * (dimmed ? 0.25 : 1),
    transform: [{ translateY: 12 * (1 - p.value) }],
  }))

  return (
    <Animated.View
      style={[
        {
          height,
          width: '100%',
          borderRadius: 3,
          backgroundColor: color,
          borderWidth: selected ? 2 : 0,
          borderColor: colors.onSurface,
        },
        style,
      ]}
    />
  )
}

function PersonaEmblem() {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(150, withSpring(1, SPRINGS.bouncy))
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ scale: 0.7 + 0.3 * p.value }, { rotate: `${-6 * (1 - p.value)}deg` }],
  }))

  return (
    <Animated.View style={[styles.emblemWrap, style]} pointerEvents="none">
      <LinearGradient colors={[colors.primary, colors.tertiary]} style={styles.emblemRing}>
        <View style={[styles.emblemInner, { backgroundColor: colors.surfaceContainer }]}>
          <Ionicons name="flame" size={40} color={colors.tertiary} />
          <Ionicons name="film" size={18} color={colors.primary} style={{ marginTop: -4 }} />
        </View>
      </LinearGradient>
    </Animated.View>
  )
}

// ── 07 Persona ──

export const PersonaSlide = memo(function PersonaSlide({
  stats,
  persona,
  onScrubbingChange,
}: {
  stats: WrappedStats
  persona: { title: string; proof: string; icon: PersonaIcon }
  onScrubbingChange?: (active: boolean) => void
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null)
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

      <View style={styles.ticketWrap}>
        <SpotlightGlow />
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
        <PersonaEmblem />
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
      </View>

      <Text style={[styles.rhythmTitle, { color: colors.onSurface }]}>Your {stats.year} rhythm</Text>
      <View style={styles.rhythmTooltipSlot}>
        {selectedMonth !== null ? (
          <Text style={[styles.rhythmTooltip, { color: colors.tertiary }]}>
            {MONTHS_FULL[selectedMonth - 1]} ·{' '}
            {formatDuration(stats.monthly[selectedMonth - 1].seconds).label}
          </Text>
        ) : null}
      </View>
      <View style={styles.rhythmRow}>
        {stats.monthly.map((m, i) => {
          const h = Math.max(4, (m.seconds / monthMax) * 72)
          const isPeak = busiest === m.month
          return (
            <Pressable
              key={m.month}
              onPress={() => setSelectedMonth(m.month)}
              onPressIn={() => onScrubbingChange?.(true)}
              onPressOut={() => onScrubbingChange?.(false)}
              accessibilityRole="button"
              accessibilityLabel={`${MONTHS_FULL[m.month - 1]}, ${formatDuration(m.seconds).label}`}
              style={styles.rhythmBarTouch}
            >
              <RhythmBar
                height={h}
                color={isPeak ? colors.tertiary : colors.primary}
                index={i}
                selected={selectedMonth === m.month}
                dimmed={m.seconds === 0}
              />
            </Pressable>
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

// ── Finale filmstrip + sheen ──

function Filmstrip({ posters }: { posters: Array<string | null> }) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(0)
  const items = posters.length > 0 ? posters.slice(0, 5) : [null, null, null, null, null]
  const doubled = [...items, ...items]

  useEffect(() => {
    if (reduced) {
      p.value = 0
      return
    }
    p.value = withRepeat(
      withTiming(1, { duration: 14000, easing: Easing.linear }),
      -1,
      false,
    )
    return () => cancelAnimation(p)
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -380 * p.value }],
  }))

  return (
    <View
      style={[styles.filmstrip, { backgroundColor: colors.background, borderColor: colors.outlineVariant }]}
      pointerEvents="none"
    >
      <Animated.View style={[styles.filmstripRow, style]}>
        {doubled.map((path, i) => (
          <View key={i} style={{ marginRight: 12 }}>
            <PosterTile path={path} width={64} height={92} radius={8} />
          </View>
        ))}
      </Animated.View>
    </View>
  )
}

function Sheen() {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const p = useSharedValue(0)

  useEffect(() => {
    if (reduced) {
      p.value = 0
      return
    }
    p.value = withDelay(
      1200,
      withRepeat(
        withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
        -1,
        false,
      ),
    )
    return () => cancelAnimation(p)
  }, [reduced, p])

  const style = useAnimatedStyle(() => ({
    opacity: 0.18 * (1 - Math.abs(p.value - 0.5) * 2),
    transform: [{ translateX: -80 + 300 * p.value }, { rotate: '12deg' }],
  }))

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.sheen, { backgroundColor: colors.inverseOnSurface }, style]}
    />
  )
}

// ── Share card (fixed branded palette for captured artwork — not theme-driven) ──

function ShareCard({
  stats,
  persona,
}: {
  stats: WrappedStats
  persona: { title: string; proof: string; icon: PersonaIcon }
}) {
  const hours = Math.round(stats.totals.total_seconds / 3600).toLocaleString('en-US')
  const topGenre = stats.genres[0]
  return (
    <LinearGradient
      colors={['#2a1a3a', '#15121b', '#0d0a14']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.shareCard}
    >
      <View style={styles.shareGlowA} pointerEvents="none" />
      <View style={styles.shareGlowB} pointerEvents="none" />
      <Text style={styles.shareBrand}>BINGETIME</Text>
      <Text style={styles.shareTitle}>{stats.year} WRAPPED</Text>
      <View style={styles.shareStrip}>
        {stats.top_shows.slice(0, 5).map((s, i) => (
          <PosterTile key={i} path={s.poster_path} width={56} height={84} radius={8} />
        ))}
      </View>
      <Text style={styles.shareHours}>{hours}</Text>
      <Text style={styles.shareHoursLabel}>HOURS WATCHED</Text>
      <Text style={styles.shareLine}>
        Series {formatDuration(stats.totals.series_seconds).label} · {stats.totals.episode_count} episodes
      </Text>
      <Text style={styles.shareLine}>
        Movies {formatDuration(stats.totals.movie_seconds).label} · {stats.totals.movie_count} films
      </Text>
      <Text style={styles.sharePersona}>{persona.title.toUpperCase()}</Text>
      {topGenre ? (
        <Text style={styles.shareGenre}>
          TOP GENRE · {topGenre.genre.toUpperCase()} {topGenre.pct}%
        </Text>
      ) : null}
      <Text style={styles.shareFooter}>MADE WITH BINGETIME · {stats.year} IN BINGE</Text>
    </LinearGradient>
  )
}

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
  const shareRef = useRef<any>(null)
  const [sharing, setSharing] = useState(false)
  const [shareReady, setShareReady] = useState(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const Sharing = await import('expo-sharing')
        const available = await Sharing.isAvailableAsync()
        if (alive) setShareReady(available)
      } catch {
        if (alive) setShareReady(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const onShare = async () => {
    if (sharing || !shareRef.current) return
    setSharing(true)
    try {
      const uri = await captureRef(shareRef.current, {
        format: 'png',
        quality: 1,
        width: 1080,
        height: 1920,
      })
      const Sharing = await import('expo-sharing')
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable')
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Share your Wrapped',
        UTI: 'public.png',
      })
      hapticSuccess()
    } catch {
      Alert.alert('Could not share', 'Try again in a moment.')
    } finally {
      setSharing(false)
    }
  }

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
      <View pointerEvents="none" style={styles.shareCardHidden}>
        <ViewShot ref={shareRef} options={{ format: 'png', quality: 1, width: 1080, height: 1920 }}>
          <ShareCard stats={stats} persona={persona} />
        </ViewShot>
      </View>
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
        <Filmstrip posters={stats.top_shows.map((s) => s.poster_path)} />

        <Text style={[styles.finaleEye, { color: colors.inversePrimary }]}>BINGETIME</Text>
        <Text style={[styles.finaleTitle, { color: colors.inverseOnSurface }]}>{stats.year} Wrapped</Text>
        <Text style={[styles.finaleSub, { color: colors.inverseOnSurface }]}>Your year, in detail</Text>

        <View style={[styles.finaleDivider, { backgroundColor: colors.inverseOnSurface }]} />
        <View style={styles.finaleGrid}>
          {rows.map(([label, value]) => (
            <View key={label} style={styles.finaleTile}>
              <View style={[styles.finaleTileBg, { backgroundColor: colors.inverseOnSurface }]} />
              <Text style={[styles.finaleLabel, { color: colors.inverseOnSurface }]}>{label}</Text>
              <Text style={[styles.finaleValue, { color: colors.inverseOnSurface }]} numberOfLines={1}>
                {value}
              </Text>
            </View>
          ))}
        </View>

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
            { backgroundColor: colors.background, opacity: pressed ? 0.85 : 1, overflow: 'hidden' },
          ]}
        >
          <Sheen />
          <Text style={[styles.finaleBtnText, { color: colors.onSurface }]}>See full breakdown</Text>
        </Pressable>
        <View style={styles.shareRow}>
          {shareReady ? (
            <Pressable
              onPress={onShare}
              disabled={sharing}
              accessibilityRole="button"
              accessibilityLabel="Share your Wrapped"
              style={({ pressed }) => [
                styles.shareBtn,
                { borderColor: colors.inverseOnSurface, opacity: pressed || sharing ? 0.6 : 1 },
              ]}
            >
              <Ionicons name="share-outline" size={18} color={colors.inverseOnSurface} />
              <Text style={[styles.shareBtnText, { color: colors.inverseOnSurface }]}>
                {sharing ? 'Sharing…' : 'Share'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={onReplay}
            accessibilityRole="button"
            accessibilityLabel="Replay Wrapped"
            style={[styles.replayBtn, { flex: 1 }]}
          >
            <Text style={[styles.replayText, { color: colors.inverseOnSurface }]}>Replay</Text>
          </Pressable>
        </View>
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
    fontFamily: 'Anton',
    fontSize: 42,
    transform: [{ skewX: '-6deg' }],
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
    fontFamily: 'Anton',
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
    fontFamily: 'Anton',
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
    fontFamily: 'Anton',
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
    fontFamily: 'Anton',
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
  fanBox: {
    height: 300,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ticketStamp: {
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignSelf: 'center',
    marginTop: -6,
    zIndex: 5,
  },
  ticketStampText: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dayRing: {
    height: 232,
    width: 232,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    position: 'relative',
  },
  dayRingCenter: {
    alignItems: 'center',
  },
  dayRingNum: {
    fontFamily: 'Anton',
    fontSize: 44,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  dayRingLabel: {
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    width: 120,
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    width: 260,
    marginTop: 22,
    rowGap: 12,
  },
  bentoTile: {
    width: '48%',
    height: 84,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  bentoValue: {
    fontFamily: 'Inter',
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  bentoLabel: {
    fontFamily: 'Inter',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    textAlign: 'center',
  },
  kindBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: 260,
    borderRadius: 16,
    padding: 12,
    marginTop: 22,
  },
  heroBadgeText: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '800',
  },
  waveStack: {
    width: '100%',
    maxWidth: 300,
    marginTop: 26,
  },
  waveBand: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  waveLayer: {
    position: 'absolute',
    top: -6,
    left: 0,
  },
  ticketWrap: {
    width: '100%',
    maxWidth: 300,
    alignItems: 'center',
    position: 'relative',
  },
  spotlight: {
    position: 'absolute',
    top: -30,
    bottom: -30,
    left: -40,
    right: -40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotCircleLg: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    opacity: 0.06,
  },
  spotCircleMd: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    opacity: 0.09,
  },
  spotCircleSm: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    opacity: 0.13,
  },
  rhythmTooltipSlot: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  rhythmTooltip: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  rhythmBarTouch: {
    flex: 1,
    height: 72,
    justifyContent: 'flex-end',
  },
  filmstrip: {
    marginHorizontal: -20,
    marginTop: 14,
    borderTopWidth: 2,
    borderBottomWidth: 2,
    borderStyle: 'dashed',
    paddingVertical: 10,
    overflow: 'hidden',
    transform: [{ rotate: '-3deg' }],
  },
  filmstripRow: {
    flexDirection: 'row',
  },
  finaleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 8,
  },
  finaleTile: {
    width: '48%',
    minHeight: 56,
    borderRadius: 12,
    padding: 10,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  finaleTileBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    opacity: 0.08,
    borderRadius: 12,
  },
  sheen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 60,
  },
  heroWrap: {
    position: 'relative',
    marginTop: 22,
  },
  heroCard: {
    height: 210,
    borderRadius: 18,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  heroImg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  heroScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 120,
  },
  heroTitleWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
  },
  heroTitle: {
    fontFamily: 'Anton',
    fontSize: 34,
    letterSpacing: 0.5,
  },
  heroSub: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  emblemWrap: {
    alignSelf: 'center',
    marginTop: 12,
  },
  emblemRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemInner: {
    flex: 1,
    width: '100%',
    borderRadius: 49,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareCardHidden: {
    position: 'absolute',
    left: -9999,
    top: 0,
  },
  shareCard: {
    width: 360,
    height: 640,
    padding: 28,
    alignItems: 'center',
    overflow: 'hidden',
  },
  shareGlowA: {
    position: 'absolute',
    top: -80,
    right: -80,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: '#7c3aed',
    opacity: 0.18,
  },
  shareGlowB: {
    position: 'absolute',
    bottom: -60,
    left: -80,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: '#ffb869',
    opacity: 0.12,
  },
  shareBrand: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 3,
    color: '#cbc3d7',
  },
  shareTitle: {
    fontFamily: 'Anton',
    fontSize: 38,
    color: '#ffffff',
    marginTop: 8,
  },
  shareStrip: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 26,
  },
  shareHours: {
    fontFamily: 'Anton',
    fontSize: 64,
    color: '#ffb869',
    marginTop: 30,
  },
  shareHoursLabel: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 3,
    color: '#d0bcff',
    marginTop: 2,
  },
  shareLine: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '600',
    color: '#e7e0ed',
    marginTop: 10,
    fontVariant: ['tabular-nums'],
  },
  sharePersona: {
    fontFamily: 'Anton',
    fontSize: 22,
    letterSpacing: 0.5,
    color: '#d0bcff',
    marginTop: 22,
  },
  shareGenre: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: '#cbc3d7',
    marginTop: 8,
  },
  shareFooter: {
    position: 'absolute',
    bottom: 22,
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.5,
    color: '#ffffff',
    opacity: 0.55,
  },
  shareRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 22,
    borderWidth: 1,
  },
  shareBtnText: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
})
