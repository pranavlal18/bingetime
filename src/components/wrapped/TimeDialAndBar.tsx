import React, { memo, useEffect, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Defs, Line, Path, RadialGradient, Stop } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated'
import { GradientText } from './GradientText'
import { useReducedMotion } from './motion'
import { StaggerReveal } from './shared'

// Warm champagne-gold -> copper-amber -> coral rose -> dusty orchid at the tip
const COLOR_STOPS = [
  [249, 200, 124], // #F9C87C (12 o'clock start)
  [237, 162, 82],  // #EDA252
  [224, 129, 74],  // #E0814A
  [211, 110, 132], // #D36E84
  [180, 122, 230], // #B47AE6 (lit end tip)
]

function getSegmentColor(t: number): string {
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

function sectorPath(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  a1Deg: number,
  a2Deg: number,
): string {
  const r1 = ((a1Deg - 90) * Math.PI) / 180
  const r2 = ((a2Deg - 90) * Math.PI) / 180
  const x1o = cx + rOut * Math.cos(r1)
  const y1o = cy + rOut * Math.sin(r1)
  const x2o = cx + rOut * Math.cos(r2)
  const y2o = cy + rOut * Math.sin(r2)
  const x2i = cx + rIn * Math.cos(r2)
  const y2i = cy + rIn * Math.sin(r2)
  const x1i = cx + rIn * Math.cos(r1)
  const y1i = cy + rIn * Math.sin(r1)
  return `M ${x1o.toFixed(2)} ${y1o.toFixed(2)} A ${rOut} ${rOut} 0 0 1 ${x2o.toFixed(2)} ${y2o.toFixed(2)} L ${x2i.toFixed(2)} ${y2i.toFixed(2)} A ${rIn} ${rIn} 0 0 0 ${x1i.toFixed(2)} ${y1i.toFixed(2)} Z`
}

export const RadialDaysDial = memo(function RadialDaysDial({
  days,
  fillRatio = 0.58,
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
      { rotate: `${-16 * (1 - reveal.value)}deg` },
    ],
  }))

  const size = 264
  const cx = size / 2
  const cy = size / 2
  const totalSectors = 36
  const clampedRatio = Math.min(0.75, Math.max(0.28, fillRatio))
  const activeCount = days > 0 ? Math.round(totalSectors * clampedRatio) : 0

  const outerBezelR = 122
  const segmentFrameOuterR = 109
  const wedgeOutR = 105
  const wedgeInR = 87
  const innerMaskR = 80

  const { bezelTicks, sectors } = useMemo(() => {
    const ticks = Array.from({ length: 72 }, (_, i) => {
      const rad = ((i / 72) * 360 - 90) * (Math.PI / 180)
      const major = i % 6 === 0
      const r1 = 113
      const r2 = major ? 119 : 117.5
      return {
        x1: cx + r1 * Math.cos(rad),
        y1: cy + r1 * Math.sin(rad),
        x2: cx + r2 * Math.cos(rad),
        y2: cy + r2 * Math.sin(rad),
        major,
      }
    })

    const step = 360 / totalSectors
    const gap = 2.1
    const builtSectors = Array.from({ length: totalSectors }, (_, i) => {
      const a1 = i * step + gap / 2
      const a2 = (i + 1) * step - gap / 2
      const isActive = i < activeCount
      return {
        d: sectorPath(cx, cy, wedgeInR, wedgeOutR, a1, a2),
        isActive,
        color: isActive ? getSegmentColor(i / Math.max(1, activeCount - 1)) : 'rgba(255,255,255,0.06)',
      }
    })

    return { bezelTicks: ticks, sectors: builtSectors }
  }, [activeCount, cx, cy])

  return (
    <View style={styles.dialWrap}>
      <Animated.View style={[{ width: size, height: size }, dialAnimStyle]}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Defs>
            {/* Subtle warm aura hugging the active right/bottom arc, outside the dark center mask */}
            <RadialGradient id="dialArcHalo" cx="62%" cy="48%" r="52%">
              <Stop offset="55%" stopColor="#EAA24E" stopOpacity={0.2} />
              <Stop offset="82%" stopColor="#EAA24E" stopOpacity={0.08} />
              <Stop offset="100%" stopColor="#EAA24E" stopOpacity={0} />
            </RadialGradient>
          </Defs>

          {activeCount > 0 && <Circle cx={cx} cy={cy} r={126} fill="url(#dialArcHalo)" />}

          {/* Outer watch bezel ring + 72 fine perimeter ticks */}
          <Circle
            cx={cx}
            cy={cy}
            r={outerBezelR}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={1}
          />
          {bezelTicks.map((t, i) => (
            <Line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="rgba(255,255,255,1)"
              strokeOpacity={t.major ? 0.26 : 0.14}
              strokeWidth={1}
            />
          ))}

          {/* Outer hairline framing the sector track */}
          <Circle
            cx={cx}
            cy={cy}
            r={segmentFrameOuterR}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.1}
          />

          {/* 36 precision curved watch-dial sector compartments */}
          {sectors.map((sec, i) => (
            <React.Fragment key={i}>
              {sec.isActive && (
                <Path
                  d={sec.d}
                  fill={sec.color}
                  stroke={sec.color}
                  strokeOpacity={0.28}
                  strokeWidth={4}
                />
              )}
              <Path
                d={sec.d}
                fill={sec.color}
                stroke={sec.isActive ? 'none' : 'rgba(255,255,255,0.12)'}
                strokeWidth={sec.isActive ? 0 : 0.8}
              />
            </React.Fragment>
          ))}

          {/* Crisp dark inner dial mask so glow never muddies the number */}
          <Circle cx={cx} cy={cy} r={innerMaskR} fill="#0D0D12" />
          <Circle
            cx={cx}
            cy={cy}
            r={innerMaskR}
            fill="none"
            stroke="rgba(255,255,255,0.24)"
            strokeWidth={1.1}
          />
        </Svg>
      </Animated.View>

      {/* Center Readout */}
      <StaggerReveal active={active} delay={220} fromY={8} fromScale={0.92} style={styles.dialCenter}>
        <GradientText
          colors={['#F7C97E', '#E79B46', '#D27F36']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.dialNumber}
        >
          {String(days)}
        </GradientText>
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
        <Text style={[styles.barTag, { color: '#EEA563' }]}>MOVIES</Text>
      </View>

      <View style={styles.barTrack}>
        {safeSeries > 0 && (
          <View style={[styles.barSegmentWrap, styles.seriesShadow, { flex: safeSeries }]}>
            <LinearGradient
              colors={['#7464F2', '#AC6EE7', '#EA949C']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.barFill}
            />
          </View>
        )}
        {safeSeries > 0 && moviePct > 0 && <View style={{ width: 4 }} />}
        {moviePct > 0 && (
          <View style={[styles.barSegmentWrap, styles.moviesShadow, { flex: moviePct }]}>
            <LinearGradient
              colors={['#E16B52', '#F5BC62']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.barFill}
            />
          </View>
        )}
        {safeSeries === 0 && moviePct === 0 && (
          <View style={[styles.barSegmentWrap, { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)' }]} />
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
    width: 264,
    height: 264,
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
    fontSize: 58,
    lineHeight: 60,
    fontVariant: ['tabular-nums'],
  },
  dialSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    color: '#E2E5EC',
    marginTop: 2,
  },
  dialMuted: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    color: '#C4C8D4',
    marginTop: 1,
  },
  barSection: {
    width: '100%',
    maxWidth: 324,
    paddingHorizontal: 4,
  },
  barHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  barTag: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    letterSpacing: 1.2,
  },
  barTrack: {
    flexDirection: 'row',
    height: 10,
    alignItems: 'center',
  },
  barSegmentWrap: {
    height: '100%',
    borderRadius: 99,
    overflow: 'hidden',
  },
  barFill: {
    flex: 1,
    borderRadius: 99,
  },
  seriesShadow: {
    shadowColor: '#AC6EE7',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  moviesShadow: {
    shadowColor: '#F0A252',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  barFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  barStat: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    color: '#9CA3AF',
    fontVariant: ['tabular-nums'],
  },
})
