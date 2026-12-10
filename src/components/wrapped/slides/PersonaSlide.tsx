import { memo, useEffect, useId, useMemo } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { Image } from 'expo-image'
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Rect, Stop } from 'react-native-svg'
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
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, getReliableBiggestDay, type PersonaId, type PersonaResult } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { useReducedMotion } from '../motion'
import { useIsShareCapture } from '../ShareCaptureContext'
import { Eyebrow, fullWeekdayDate, MONTHS, MONTHS_FULL, StaggerReveal } from '../shared'

const BADGE_ASSETS: Record<PersonaId, number> = {
  marathoner: require('../../../../assets/badges/marathoner.png'),
  'weekend-lounger': require('../../../../assets/badges/weekend-lounger.png'),
  'cinema-devotee': require('../../../../assets/badges/cinema-devotee.png'),
  'steady-streamer': require('../../../../assets/badges/steady-streamer.png'),
  explorer: require('../../../../assets/badges/explorer.png'),
  'genre-lover': require('../../../../assets/badges/genre-lover.png'),
  'quiet-watcher': require('../../../../assets/badges/quiet-watcher.png'),
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

const RhythmChart = memo(function RhythmChart({
  monthly,
  busiest,
  width,
  active,
}: {
  monthly: WrappedStats['monthly']
  busiest: number | null
  width: number
  active: boolean
}) {
  const idPrefix = useId().replace(/:/g, '_')
  const reduced = useReducedMotion()
  const chartH = 92
  const topPad = 14
  const bottomPad = 6
  const usableH = chartH - topPad - bottomPad
  const colW = width / 12
  const barW = Math.min(14, Math.max(8, colW * 0.48))

  const rise = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      rise.value = 1
      return
    }
    if (!active) {
      cancelAnimation(rise)
      rise.value = 0
      return
    }
    rise.value = 0
    rise.value = withDelay(
      340,
      withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }),
    )
    return () => cancelAnimation(rise)
  }, [active, reduced, rise])

  const chartAnimStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * rise.value,
    transform: [{ scaleY: 0.65 + 0.35 * rise.value }],
  }))

  const { bars, linePath } = useMemo(() => {
    const maxSec = Math.max(1, ...monthly.map((m) => m.seconds))
    const byMonth = new Map(monthly.map((m) => [m.month, m]))
    const pts: Array<{ x: number; y: number }> = []
    const items = Array.from({ length: 12 }, (_, idx) => {
      const mNum = idx + 1
      const entry = byMonth.get(mNum)
      const secs = entry?.seconds ?? 0
      const ratio = secs > 0 ? Math.max(0.08, secs / maxSec) : 0.04
      const barH = ratio * usableH
      const cx = idx * colW + colW / 2
      const topY = chartH - bottomPad - barH
      const isPeak = busiest === mNum && secs > 0
      pts.push({ x: cx, y: topY })
      return { month: mNum, cx, x: cx - barW / 2, topY, barH, secs, isPeak }
    })
    return { bars: items, linePath: smoothPath(pts) }
  }, [monthly, busiest, colW, barW, usableH])

  return (
    <View style={{ width }}>
      <Animated.View style={[{ transformOrigin: 'bottom center' }, chartAnimStyle]}>
        <Svg width={width} height={chartH}>
          <Defs>
            <SvgGradient id={`${idPrefix}_bar`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#C084FC" stopOpacity={0.9} />
              <Stop offset="100%" stopColor="#6D28D9" stopOpacity={0.35} />
            </SvgGradient>
            <SvgGradient id={`${idPrefix}_peak`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#FDE68A" stopOpacity={1} />
              <Stop offset="100%" stopColor="#F59E0B" stopOpacity={0.65} />
            </SvgGradient>
            <SvgGradient id={`${idPrefix}_spot`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#F59E0B" stopOpacity={0} />
              <Stop offset="50%" stopColor="#F59E0B" stopOpacity={0.22} />
              <Stop offset="100%" stopColor="#F59E0B" stopOpacity={0.04} />
            </SvgGradient>
          </Defs>

          {bars.map((b) => (
            <Rect
              key={`track_${b.month}`}
              x={b.x}
              y={topPad}
              width={barW}
              height={usableH}
              rx={barW / 2}
              fill="rgba(255, 255, 255, 0.04)"
            />
          ))}

          {bars.map((b) =>
            b.isPeak ? (
              <Rect
                key={`spot_${b.month}`}
                x={b.cx - colW * 0.46}
                y={2}
                width={colW * 0.92}
                height={chartH - 4}
                rx={8}
                fill={`url(#${idPrefix}_spot)`}
              />
            ) : null,
          )}

          {bars.map((b) => (
            <Rect
              key={`bar_${b.month}`}
              x={b.x}
              y={b.topY}
              width={barW}
              height={b.barH}
              rx={barW / 2}
              fill={b.isPeak ? `url(#${idPrefix}_peak)` : `url(#${idPrefix}_bar)`}
              opacity={b.secs === 0 ? 0.25 : 1}
            />
          ))}

          {linePath ? (
            <>
              <Path
                d={linePath}
                stroke={WRAPPED_COLORS.amberMid}
                strokeWidth={5}
                strokeOpacity={0.22}
                fill="none"
              />
              <Path
                d={linePath}
                stroke={WRAPPED_COLORS.amberStart}
                strokeWidth={1.6}
                strokeOpacity={0.9}
                fill="none"
              />
            </>
          ) : null}

          {bars.map((b) =>
            b.isPeak ? (
              <ReactDotPeak key={`dot_${b.month}`} cx={b.cx} cy={b.topY} />
            ) : (
              <Circle
                key={`dot_${b.month}`}
                cx={b.cx}
                cy={b.topY}
                r={2.5}
                fill={b.secs > 0 ? '#E9D5FF' : '#64748B'}
                stroke={b.secs > 0 ? '#A855F7' : 'none'}
                strokeWidth={1}
              />
            ),
          )}
        </Svg>
      </Animated.View>

      <View style={styles.monthLabelsRow}>
        {MONTHS.map((label, i) => {
          const isPeak = busiest === i + 1
          return (
            <Text
              key={label}
              style={[
                styles.monthLabel,
                isPeak ? styles.monthLabelPeak : null,
              ]}
            >
              {label}
            </Text>
          )
        })}
      </View>
    </View>
  )
})

function ReactDotPeak({ cx, cy }: { cx: number; cy: number }) {
  return (
    <>
      <Circle cx={cx} cy={cy} r={8.5} fill={WRAPPED_COLORS.amberMid} fillOpacity={0.28} />
      <Circle cx={cx} cy={cy} r={4.2} fill={WRAPPED_COLORS.amberStart} stroke="#FFFBEB" strokeWidth={1.2} />
    </>
  )
}

export const PersonaSlide = memo(function PersonaSlide({
  stats,
  persona,
  active = true,
}: {
  stats: WrappedStats
  persona: PersonaResult
  active?: boolean
}) {
  const { width } = useWindowDimensions()
  const isShare = useIsShareCapture()
  const reduced = useReducedMotion()
  const signals = stats.persona_signals
  const stamp = useSharedValue(reduced ? 1 : 0)
  const haloPulse = useSharedValue(1)

  useEffect(() => {
    if (reduced) {
      stamp.value = 1
      haloPulse.value = 1
      return
    }
    if (!active) {
      cancelAnimation(stamp)
      cancelAnimation(haloPulse)
      stamp.value = 0
      haloPulse.value = 1
      return
    }
    stamp.value = 0
    stamp.value = withDelay(140, withSpring(1, { damping: 11, stiffness: 170 }))
    haloPulse.value = 0.92
    haloPulse.value = withRepeat(
      withTiming(1.08, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    )
    return () => {
      cancelAnimation(stamp)
      cancelAnimation(haloPulse)
    }
  }, [active, reduced, stamp, haloPulse])

  const stampStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * stamp.value,
    transform: [
      { translateY: (1 - stamp.value) * -14 },
      { scale: 0.78 + 0.22 * stamp.value },
    ],
  }))

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: haloPulse.value }],
  }))

  const busiest = signals.busiest_month
  const biggest = getReliableBiggestDay(stats)
  const effectiveWidth = isShare ? 360 : width
  const chartW = Math.min(330, effectiveWidth - 48)

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.haloWrap, haloStyle]} pointerEvents="none">
        <AmbientGlow color={WRAPPED_COLORS.amberMid} size={270} opacity={0.25} style={{ top: 20 }} />
        <AmbientGlow color={WRAPPED_COLORS.purpleMid} size={240} opacity={0.18} style={{ top: 40 }} />
      </Animated.View>

      <Eyebrow icon="person-outline" text="YOUR PERSONA" color={WRAPPED_COLORS.amberMid} />

      <Animated.View style={[styles.badgeStage, stampStyle]}>
        <Image
          source={BADGE_ASSETS[persona.id]}
          style={styles.badgeImage}
          contentFit="contain"
        />
        <View style={styles.ribbonOverlay}>
          <Text style={styles.ribbonEyebrow}>YOU ARE THE</Text>
          <GradientText
            colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid]}
            style={styles.ribbonTitle}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {persona.shortTitle}
          </GradientText>
        </View>
      </Animated.View>

      <StaggerReveal active={active} delay={240} fromY={16} style={{ width: '100%' }}>
        <GlassCard style={styles.proofCard} padding={14}>
          <View style={styles.proofBlock}>
            <Text style={styles.proofPrimary}>{persona.proof}</Text>
            {biggest ? (
              <Text style={styles.proofDate}>{fullWeekdayDate(biggest.date)}</Text>
            ) : null}
          </View>

          {signals.longest_streak_days > 0 ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.proofLine}>
                Longest streak:{' '}
                <Text style={styles.proofStrong}>{signals.longest_streak_days} days</Text>
              </Text>
            </>
          ) : null}

          {busiest ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.proofLine}>
                Busiest month:{' '}
                <Text style={styles.proofStrong}>{MONTHS_FULL[busiest - 1]}</Text>
              </Text>
            </>
          ) : null}

          {!biggest && signals.longest_streak_days === 0 && !busiest ? (
            <Text style={styles.proofLine}>
              {formatDuration(stats.totals.total_seconds).label} total watch time
            </Text>
          ) : null}
        </GlassCard>
      </StaggerReveal>

      <View style={styles.rhythmSection}>
        <Text style={styles.rhythmTitle}>YOUR {stats.year} RHYTHM</Text>
        <RhythmChart monthly={stats.monthly} busiest={busiest} width={chartW} active={active} />
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  haloWrap: {
    position: 'absolute',
    top: 0,
    alignItems: 'center',
    width: '100%',
  },
  badgeStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  badgeImage: {
    width: 158,
    height: 158,
  },
  ribbonOverlay: {
    marginTop: -22,
    backgroundColor: 'rgba(13, 10, 24, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 4,
    alignItems: 'center',
    minWidth: 170,
  },
  ribbonEyebrow: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 9,
    letterSpacing: 1.8,
    color: WRAPPED_COLORS.textSecondary,
  },
  ribbonTitle: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 22,
    lineHeight: 24,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  proofCard: {
    width: '100%',
  },
  proofBlock: {
    alignItems: 'center',
  },
  proofPrimary: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 15,
    color: WRAPPED_COLORS.textPrimary,
    textAlign: 'center',
  },
  proofDate: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginVertical: 10,
  },
  proofLine: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 13,
    color: WRAPPED_COLORS.textSecondary,
    textAlign: 'center',
  },
  proofStrong: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    color: WRAPPED_COLORS.textPrimary,
  },
  rhythmSection: {
    width: '100%',
    alignItems: 'center',
  },
  rhythmTitle: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 12,
    letterSpacing: 1.6,
    color: WRAPPED_COLORS.textSecondary,
    marginBottom: 6,
  },
  monthLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  monthLabel: {
    flex: 1,
    textAlign: 'center',
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 9,
    color: WRAPPED_COLORS.textMuted,
  },
  monthLabelPeak: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    color: WRAPPED_COLORS.amberStart,
  },
})
