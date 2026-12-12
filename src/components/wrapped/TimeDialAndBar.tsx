import React, { memo, useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Line } from 'react-native-svg'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated'
import { useReducedMotion } from './motion'
import { StaggerReveal } from './shared'

// Interpolates cleanly: champagne-amber -> warm orange -> dusty rose -> soft lavender
const COLOR_STOPS = [
  [248, 206, 138], // #F8CE8A (12 o'clock start)
  [234, 146, 78],  // #EA924E (mid amber)
  [208, 128, 148], // #D08094 (rose transition)
  [167, 139, 250], // #A78BFA (soft lavender end)
]

function getTickColor(t: number): string {
  const scaled = Math.min(1, Math.max(0, t)) * (COLOR_STOPS.length - 1)
  const idx = Math.floor(scaled)
  const frac = scaled - idx
  const c1 = COLOR_STOPS[idx]
  const c2 = COLOR_STOPS[Math.min(idx + 1, COLOR_STOPS.length - 1)]
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * frac)
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * frac)
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * frac)
  return `rgb(${r},${g},${b})`
}

export const RadialDaysDial = memo(function RadialDaysDial({
  days,
  fillRatio = 0.68,
  active = true,
}: {
  days: number
  fillRatio?: number
  active?: boolean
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

  const dialAnimStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * reveal.value,
    transform: [
      { scale: 0.9 + 0.1 * reveal.value },
      { rotate: `${-18 * (1 - reveal.value)}deg` },
    ],
  }))

  const clampedRatio = Math.min(0.8, Math.max(0.25, fillRatio))
  const size = 256
  const cx = size / 2
  const cy = size / 2
  const totalTicks = 48
  const activeTicks = days > 0 ? Math.round(totalTicks * clampedRatio) : 0

  const outerHairlineR = 116
  const tickOuterR = 109
  const tickInnerR = 89
  const innerHairlineR = 81

  return (
    <View style={styles.dialWrap}>
      <Animated.View style={[{ width: size, height: size }, dialAnimStyle]}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {/* Crisp dark center mask so glow NEVER muddies the number */}
          <Circle cx={cx} cy={cy} r={innerHairlineR} fill="#0B0B10" />

          {/* Subtle outer & inner precision watch hairlines */}
          <Circle
            cx={cx}
            cy={cy}
            r={outerHairlineR}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={1}
          />
          <Circle
            cx={cx}
            cy={cy}
            r={innerHairlineR}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
          />

          {/* 48 radial ticks starting at 12 o'clock (-90deg) going clockwise */}
          {Array.from({ length: totalTicks }).map((_, i) => {
            const angle = ((i / totalTicks) * 360 - 90) * (Math.PI / 180)
            const x1 = cx + tickInnerR * Math.cos(angle)
            const y1 = cy + tickInnerR * Math.sin(angle)
            const x2 = cx + tickOuterR * Math.cos(angle)
            const y2 = cy + tickOuterR * Math.sin(angle)

            const isActive = i < activeTicks
            const stroke = isActive
              ? getTickColor(i / Math.max(1, activeTicks - 1))
              : 'rgba(255,255,255,0.11)'

            return (
              <React.Fragment key={i}>
                {isActive && (
                  <Line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeOpacity={0.22}
                    strokeWidth={8}
                    strokeLinecap="round"
                  />
                )}
                <Line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stroke}
                  strokeWidth={3.2}
                  strokeLinecap="butt"
                />
              </React.Fragment>
            )
          })}
        </Svg>
      </Animated.View>

      {/* Center Label */}
      <StaggerReveal active={active} delay={220} fromY={8} fromScale={0.92} style={styles.dialCenter}>
        <Text style={styles.dialNumber}>{days}</Text>
        <Text style={styles.dialSub}>days of pure viewing</Text>
        <Text style={styles.dialMuted}>out of 365</Text>
      </StaggerReveal>
    </View>
  )
})

export const SeriesMoviesSplitBar = memo(function SeriesMoviesSplitBar({
  seriesPct,
  seriesHours,
  movieHours,
}: {
  seriesPct: number
  seriesHours: number
  movieHours: number
}) {
  const safeSeries = Math.min(100, Math.max(0, seriesPct))
  const moviePct = 100 - safeSeries

  return (
    <View style={styles.barSection}>
      <View style={styles.barHeaderRow}>
        <Text style={[styles.barTag, { color: '#C4B5FD' }]}>SERIES</Text>
        <Text style={[styles.barTag, { color: '#F6BD7A' }]}>MOVIES</Text>
      </View>

      {/* Two distinct pill tracks sized to actual percentages */}
      <View style={styles.barTrack}>
        {safeSeries > 0 && (
          <View style={[styles.barSegment, { flex: safeSeries, backgroundColor: '#A78BFA' }]} />
        )}
        {safeSeries > 0 && moviePct > 0 && <View style={{ width: 4 }} />}
        {moviePct > 0 && (
          <View style={[styles.barSegment, { flex: moviePct, backgroundColor: '#E8A054' }]} />
        )}
        {safeSeries === 0 && moviePct === 0 && (
          <View style={[styles.barSegment, { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)' }]} />
        )}
      </View>

      <View style={styles.barFooterRow}>
        <Text style={styles.barStat}>{safeSeries}% ({seriesHours}h)</Text>
        <Text style={styles.barStat}>{moviePct}% ({movieHours}h)</Text>
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  dialWrap: {
    width: 256,
    height: 256,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  dialCenter: {
    position: 'absolute',
    alignItems: 'center',
  },
  dialNumber: {
    fontFamily: 'BarlowCondensed_800ExtraBold',
    fontSize: 56,
    lineHeight: 58,
    color: '#F6C884',
    fontVariant: ['tabular-nums'],
  },
  dialSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    color: '#CBD5E1',
    marginTop: 2,
  },
  dialMuted: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  barSection: {
    width: '100%',
    maxWidth: 320,
    paddingHorizontal: 4,
  },
  barHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  barTag: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    letterSpacing: 1.2,
  },
  barTrack: {
    flexDirection: 'row',
    height: 9,
    borderRadius: 99,
    overflow: 'hidden',
  },
  barSegment: {
    height: '100%',
    borderRadius: 99,
  },
  barFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  barStat: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: '#94A3B8',
    fontVariant: ['tabular-nums'],
  },
})
