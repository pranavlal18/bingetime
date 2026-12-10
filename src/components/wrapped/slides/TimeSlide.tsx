import { memo, useEffect, useMemo, useRef } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, G, Path } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { WRAPPED_COLORS, WRAPPED_FONTS, WRAPPED_RADII } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import CountUp from '../CountUp'
import { GradientText } from '../GradientText'
import { useReducedMotion } from '../motion'
import { Eyebrow, StaggerReveal } from '../shared'

function lerpHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t)
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t)
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t)
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`
}

function segmentColor(progress: number): string {
  if (progress < 0.35) return lerpHex('#7C3AED', '#C084FC', progress / 0.35)
  if (progress < 0.7) return lerpHex('#C084FC', '#F59E0B', (progress - 0.35) / 0.35)
  return lerpHex('#F59E0B', '#FDE68A', (progress - 0.7) / 0.3)
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const rad1 = ((startDeg - 90) * Math.PI) / 180
  const rad2 = ((endDeg - 90) * Math.PI) / 180
  const x1 = cx + r * Math.cos(rad1)
  const y1 = cy + r * Math.sin(rad1)
  const x2 = cx + r * Math.cos(rad2)
  const y2 = cy + r * Math.sin(rad2)
  const large = endDeg - startDeg > 180 ? 1 : 0
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

const SegmentedRing = memo(function SegmentedRing({
  days,
  active,
  size = 224,
}: {
  days: number
  active: boolean
  size?: number
}) {
  const reduced = useReducedMotion()
  const reveal = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      reveal.value = 1
      return
    }
    if (!active) {
      cancelAnimation(reveal)
      reveal.value = 0
      return
    }
    reveal.value = 0
    reveal.value = withDelay(
      100,
      withSpring(1, { damping: 14, stiffness: 120 }),
    )
    return () => cancelAnimation(reveal)
  }, [active, reduced, reveal])

  const ringAnimStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * reveal.value,
    transform: [
      { scale: 0.88 + 0.12 * reveal.value },
      { rotate: `${-22 * (1 - reveal.value)}deg` },
    ],
  }))

  const segments = useMemo(() => {
    const count = 28
    const step = 360 / count
    const gap = 3.2
    const cx = size / 2
    const cy = size / 2
    const r = size / 2 - 22

    return Array.from({ length: count }, (_, i) => {
      const startDeg = i * step + gap / 2
      const endDeg = (i + 1) * step - gap / 2
      const t = i / (count - 1)
      return {
        d: arcPath(cx, cy, r, startDeg, endDeg),
        color: segmentColor(t),
      }
    })
  }, [size])

  const cx = size / 2
  const cy = size / 2
  const r = size / 2 - 22

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={size + 64} opacity={0.22} />
      <AmbientGlow color={WRAPPED_COLORS.purpleMid} size={size + 36} opacity={0.18} />
      <Animated.View style={[{ width: size, height: size }, ringAnimStyle]}>
        <Svg width={size} height={size}>
          <Circle
            cx={cx}
            cy={cy}
            r={r}
            stroke="rgba(255, 255, 255, 0.06)"
            strokeWidth={12}
            fill="none"
          />
          <G>
            {segments.map((seg, i) => (
              <G key={i}>
                <Path d={seg.d} stroke={seg.color} strokeWidth={18} strokeOpacity={0.14} fill="none" />
                <Path d={seg.d} stroke={seg.color} strokeWidth={11} strokeOpacity={0.28} fill="none" />
                <Path d={seg.d} stroke={seg.color} strokeWidth={6} strokeOpacity={0.96} fill="none" />
              </G>
            ))}
          </G>
        </Svg>
      </Animated.View>

      <StaggerReveal active={active} delay={220} fromY={8} fromScale={0.9} style={styles.ringCenter}>
        <GradientText
          colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid]}
          style={styles.ringNumber}
        >
          {String(days)}
        </GradientText>
        <Text style={styles.ringLabel}>days of pure viewing</Text>
        <Text style={styles.ringSub}>out of 365</Text>
      </StaggerReveal>
    </View>
  )
})

export const TimeSlide = memo(function TimeSlide({
  stats,
  active = true,
  onTick,
}: {
  stats: WrappedStats
  active?: boolean
  onTick?: () => void
}) {
  const reduced = useReducedMotion()
  const onTickRef = useRef(onTick)
  onTickRef.current = onTick

  const { totals, persona_signals: signals } = stats
  const totalHours = Math.round(totals.total_seconds / 3600)
  const days = Math.floor(totals.total_seconds / 86400)
  const seriesHours = Math.round(totals.series_seconds / 3600)
  const movieHours = Math.round(totals.movie_seconds / 3600)
  const seriesPct =
    totals.total_seconds > 0 ? Math.round((totals.series_seconds / totals.total_seconds) * 100) : 0
  const moviesPct = Math.max(0, 100 - seriesPct)
  const yearPct = ((totals.total_seconds / (365 * 86400)) * 100).toFixed(1)

  const barSweep = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      barSweep.value = 1
      return
    }
    if (!active) {
      cancelAnimation(barSweep)
      barSweep.value = 0
      return
    }
    barSweep.value = 0
    barSweep.value = withDelay(
      360,
      withTiming(1, { duration: 680, easing: Easing.out(Easing.cubic) }),
    )
    const t1 = setTimeout(() => onTickRef.current?.(), 180)
    const t2 = setTimeout(() => onTickRef.current?.(), 460)
    const t3 = setTimeout(() => onTickRef.current?.(), 740)
    return () => {
      cancelAnimation(barSweep)
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(t3)
    }
  }, [active, reduced, barSweep])

  const barSweepStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: 0.2 + 0.8 * barSweep.value }],
  }))

  return (
    <View style={styles.root}>
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={280} opacity={0.14} style={{ top: -20 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.topBlock}>
        <Eyebrow icon="time-outline" text="YOUR TIME" color={WRAPPED_COLORS.amberMid} />
        <View style={styles.headlineWrap}>
          <CountUp
            active={active}
            value={totalHours}
            format={(n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'HOUR' : 'HOURS'}`}
            render={(formatted) => (
              <GradientText
                colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0.8 }}
                style={styles.bigHeadline}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatted}
              </GradientText>
            )}
          />
        </View>
        <Text style={styles.subtitle}>= {days} full days of your life</Text>
      </StaggerReveal>

      <SegmentedRing days={days} active={active} />

      <StaggerReveal active={active} delay={280} fromY={12} style={styles.splitSection}>
        <View style={styles.splitHeader}>
          <Text style={[styles.splitHeading, { color: WRAPPED_COLORS.purpleStart }]}>SERIES</Text>
          <Text style={[styles.splitHeading, { color: WRAPPED_COLORS.amberStart }]}>MOVIES</Text>
        </View>
        <View style={styles.splitTrack}>
          <Animated.View style={[{ flex: 1, transformOrigin: 'left center' }, barSweepStyle]}>
            <LinearGradient
              colors={[WRAPPED_COLORS.purpleDeep, WRAPPED_COLORS.purpleMid, '#EC4899', WRAPPED_COLORS.amberMid, WRAPPED_COLORS.amberStart]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.splitFill}
            />
          </Animated.View>
        </View>
        <View style={styles.splitValues}>
          <Text style={styles.splitValue}>{seriesPct}% ({seriesHours}h)</Text>
          <Text style={styles.splitValue}>{moviesPct}% ({movieHours}h)</Text>
        </View>
      </StaggerReveal>

      <StaggerReveal active={active} delay={420} fromY={10} style={styles.footer}>
        <Text style={styles.footerPrimary}>
          {totals.episode_count} episodes · {totals.movie_count} films
        </Text>
        <Text style={styles.footerSecondary}>
          {totals.active_days} active days
          {signals.longest_streak_days > 0 ? ` · ${signals.longest_streak_days}-day streak` : ''}
        </Text>
        <Text style={styles.footerMuted}>That's {yearPct}% of your entire year</Text>
      </StaggerReveal>
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 14,
  },
  topBlock: {
    alignItems: 'center',
  },
  headlineWrap: {
    marginTop: 6,
  },
  bigHeadline: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 54,
    lineHeight: 56,
    letterSpacing: -0.5,
    textTransform: 'uppercase',
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 14,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 4,
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringNumber: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 48,
    lineHeight: 48,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  ringLabel: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 12,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 2,
  },
  ringSub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 11,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 1,
  },
  splitSection: {
    width: '100%',
    maxWidth: 310,
  },
  splitHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  splitHeading: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 12,
    letterSpacing: 1.4,
  },
  splitTrack: {
    height: 10,
    borderRadius: WRAPPED_RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  splitFill: {
    flex: 1,
    borderRadius: WRAPPED_RADII.pill,
  },
  splitValues: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  splitValue: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 11,
    color: WRAPPED_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    alignItems: 'center',
    gap: 4,
  },
  footerPrimary: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 13,
    color: WRAPPED_COLORS.textPrimary,
  },
  footerSecondary: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
  },
  footerMuted: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textMuted,
    marginTop: 2,
  },
})
