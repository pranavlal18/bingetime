import { memo, useEffect, useId, useMemo } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { useReducedMotion } from '../motion'
import { useIsShareCapture } from '../ShareCaptureContext'
import { Eyebrow, longHoursLabel, StaggerReveal } from '../shared'

const CHART_HEIGHT = 296
const WAVE_EXTRA = 36

function waveTopPath(w: number, y: number, phase: number, amp: number): string {
  const y1 = y - amp * Math.sin(phase)
  const y2 = y + amp * Math.cos(phase + 1.1)
  const y3 = y - amp * 0.6 * Math.sin(phase + 2.2)
  return `M 0 ${y1.toFixed(1)} C ${(w * 0.32).toFixed(1)} ${(y2 - amp).toFixed(1)}, ${(w * 0.68).toFixed(1)} ${(y2 + amp).toFixed(1)}, ${w} ${y3.toFixed(1)}`
}

function waveAreaPath(w: number, y: number, bottomY: number, phase: number, amp: number): string {
  return `${waveTopPath(w, y, phase, amp)} L ${w} ${bottomY} L 0 ${bottomY} Z`
}

export const GenresSlide = memo(function GenresSlide({
  stats,
  active = true,
}: {
  stats: WrappedStats
  active?: boolean
}) {
  const { width } = useWindowDimensions()
  const isShare = useIsShareCapture()
  const reduced = useReducedMotion()
  const effectiveWidth = isShare ? 360 : width
  const chartW = Math.min(340, effectiveWidth - 40)
  const svgW = chartW + WAVE_EXTRA
  const genres = stats.genres.slice(0, 5)
  const top = genres[0]
  const idPrefix = useId().replace(/:/g, '_')

  const waveDrift = useSharedValue(0)

  useEffect(() => {
    if (reduced || !active) {
      cancelAnimation(waveDrift)
      waveDrift.value = 0
      return
    }
    waveDrift.value = -WAVE_EXTRA / 2
    waveDrift.value = withRepeat(
      withTiming(WAVE_EXTRA / 2, { duration: 3200, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    )
    return () => cancelAnimation(waveDrift)
  }, [active, reduced, waveDrift])

  const waveSvgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: waveDrift.value }],
  }))

  const bands = useMemo(() => {
    if (genres.length === 0) return []
    const minH = 44
    const remaining = Math.max(0, CHART_HEIGHT - minH * genres.length)
    const sumPct = genres.reduce((acc, g) => acc + Math.max(1, g.pct), 0)

    let cursorY = 0
    return genres.map((g, i) => {
      const h = minH + (remaining * Math.max(1, g.pct)) / sumPct
      const topY = cursorY
      cursorY += h
      const palette = WRAPPED_COLORS.genres[i % WRAPPED_COLORS.genres.length]
      const amp = i === 0 ? 0 : 8
      const phase = i * 1.35 + 0.4
      const bottomY = i === genres.length - 1 ? CHART_HEIGHT + 12 : topY + h + 18
      return {
        genre: g,
        topY,
        height: h,
        centerY: topY + h * 0.5,
        palette,
        gradId: `${idPrefix}_g_${i}`,
        areaPath: i === 0
          ? `M 0 0 L ${svgW} 0 L ${svgW} ${bottomY} L 0 ${bottomY} Z`
          : waveAreaPath(svgW, topY + 4, bottomY, phase, amp),
        strokePath: i === 0 ? '' : waveTopPath(svgW, topY + 4, phase, amp),
      }
    })
  }, [genres, svgW, idPrefix])

  if (!top) return null
  const pctRounded = Math.round(top.pct)
  const shareNote =
    pctRounded >= 28 && pctRounded <= 36
      ? 'nearly a third of your year'
      : `${pctRounded}% of your total watch time`

  return (
    <View style={styles.root}>
      <AmbientGlow color={WRAPPED_COLORS.purpleMid} size={300} opacity={0.18} style={{ top: 50 }} />
      <AmbientGlow color="#0891B2" size={240} opacity={0.14} style={{ top: 180, right: -30 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <Eyebrow icon="trending-up" text="TOP GENRES" color={WRAPPED_COLORS.amberMid} />
        <Text style={styles.subtitle}>Your taste recipe</Text>
      </StaggerReveal>

      <StaggerReveal active={active} delay={70} fromY={18} fromScale={0.96}>
        <View style={[styles.waveBox, { width: chartW, height: CHART_HEIGHT }]}>
          <Animated.View
            style={[
              { position: 'absolute', top: 0, left: -WAVE_EXTRA / 2, width: svgW, height: CHART_HEIGHT },
              waveSvgStyle,
            ]}
          >
            <Svg width={svgW} height={CHART_HEIGHT}>
              <Defs>
                {bands.map((b) => (
                  <SvgGradient key={b.gradId} id={b.gradId} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor={b.palette.fillTop} stopOpacity={0.95} />
                    <Stop offset="100%" stopColor={b.palette.fillBottom} stopOpacity={0.85} />
                  </SvgGradient>
                ))}
              </Defs>
              {bands.map((b) => (
                <Path key={`area_${b.genre.genre}`} d={b.areaPath} fill={`url(#${b.gradId})`} />
              ))}
              {bands.map((b) =>
                b.strokePath ? (
                  <Path
                    key={`glow_${b.genre.genre}`}
                    d={b.strokePath}
                    stroke={b.palette.stroke}
                    strokeWidth={5}
                    strokeOpacity={0.28}
                    fill="none"
                  />
                ) : null,
              )}
              {bands.map((b) =>
                b.strokePath ? (
                  <Path
                    key={`line_${b.genre.genre}`}
                    d={b.strokePath}
                    stroke={b.palette.stroke}
                    strokeWidth={1.6}
                    fill="none"
                  />
                ) : null,
              )}
            </Svg>
          </Animated.View>

          {bands.map((b, idx) => (
            <StaggerReveal
              key={b.genre.genre}
              active={active}
              delay={120 + idx * 70}
              fromY={8}
              style={[styles.bandLabelRow, { top: b.centerY - 14 }]}
            >
              <View style={styles.bandLeft}>
                <View style={[styles.dot, { backgroundColor: b.palette.stroke }]} />
                <Text style={styles.bandName} numberOfLines={1}>
                  {b.genre.genre.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.bandPct}>{Math.round(b.genre.pct)}%</Text>
            </StaggerReveal>
          ))}
        </View>
      </StaggerReveal>

      <StaggerReveal active={active} delay={420} fromY={16} style={styles.heroCard}>
        <GlassCard
          padding={16}
          borderColor="rgba(168, 85, 247, 0.34)"
          tintColors={['rgba(124, 58, 237, 0.16)', 'rgba(109, 40, 217, 0.05)']}
        >
          <View style={styles.heroInner}>
            <Text style={styles.heroEyebrow}>YOUR #1 GENRE:</Text>
            <GradientText
              colors={[WRAPPED_COLORS.purpleStart, WRAPPED_COLORS.purpleMid]}
              style={styles.heroGenre}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {top.genre.toUpperCase()}
            </GradientText>
            <Text style={styles.heroSub}>
              {longHoursLabel(top.seconds)} — {shareNote}
            </Text>
          </View>
        </GlassCard>
      </StaggerReveal>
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
    paddingBottom: 14,
  },
  headerBlock: {
    alignItems: 'center',
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 15,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 4,
  },
  waveBox: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: WRAPPED_COLORS.cardBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.025)',
    overflow: 'hidden',
    position: 'relative',
  },
  bandLabelRow: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    paddingRight: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  bandName: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 18,
    letterSpacing: 0.4,
    color: WRAPPED_COLORS.textPrimary,
  },
  bandPct: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 22,
    color: WRAPPED_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  heroCard: {
    width: '100%',
  },
  heroInner: {
    alignItems: 'center',
  },
  heroEyebrow: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 11,
    letterSpacing: 1.5,
    color: WRAPPED_COLORS.purpleStart,
  },
  heroGenre: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 34,
    lineHeight: 36,
    marginTop: 4,
    textAlign: 'center',
  },
  heroSub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 3,
    textAlign: 'center',
  },
})
