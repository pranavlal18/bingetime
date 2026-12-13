import { memo, useEffect } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type DimensionValue } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, getReliableBiggestDay, type PersonaResult } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS, WRAPPED_RADII } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { useReducedMotion } from '../motion'
import { useIsShareCapture } from '../ShareCaptureContext'
import { compactHoursLabel, PosterTile, shortDate, StaggerReveal } from '../shared'

const SPROCKET_COUNT = 18
const GOLD_ACCENT = '#F3C070'
const PURPLE_ACCENT = '#B892FF'

const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  leftPct: ((i * 37) % 90) + 5,
  topPct: ((i * 13) % 28) + 2,
  delay: i * 28,
  rot: (i * 47) % 360,
}))

const CONFETTI_COLORS = [
  WRAPPED_COLORS.amberStart,
  WRAPPED_COLORS.amberMid,
  WRAPPED_COLORS.purpleMid,
  WRAPPED_COLORS.purpleStart,
  '#38BDF8',
]

const ConfettiPiece = memo(function ConfettiPiece({
  color,
  leftPct,
  topPct,
  delay,
  rot,
  active,
}: {
  color: string
  leftPct: number
  topPct: number
  delay: number
  rot: number
  active: boolean
}) {
  const reduced = useReducedMotion()
  const p = useSharedValue(0)

  useEffect(() => {
    if (reduced || !active) {
      cancelAnimation(p)
      p.value = 0
      return
    }
    p.value = 0
    p.value = withDelay(delay, withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }))
    return () => cancelAnimation(p)
  }, [active, reduced, delay, p])

  const style = useAnimatedStyle(() => ({
    opacity: p.value === 0 ? 0 : p.value < 0.78 ? 0.95 : Math.max(0, 1 - (p.value - 0.78) / 0.22),
    transform: [{ translateY: -12 + 64 * p.value }, { rotate: `${rot * p.value}deg` }],
  }))

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: `${leftPct}%` as DimensionValue,
          top: `${topPct}%` as DimensionValue,
          width: 9,
          height: 5,
          borderRadius: 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  )
})

function SprocketRow() {
  return (
    <View style={styles.sprocketRow}>
      {Array.from({ length: SPROCKET_COUNT }, (_, i) => (
        <View key={i} style={styles.sprocketHole} />
      ))}
    </View>
  )
}

export const FinaleSlide = memo(function FinaleSlide({
  stats,
  persona,
  active = true,
  onOpenBreakdown,
  onReplay,
}: {
  stats: WrappedStats
  persona: PersonaResult
  active?: boolean
  onShare?: () => void
  onOpenBreakdown: () => void
  onReplay: () => void
}) {
  const { width, height } = useWindowDimensions()
  const isShare = useIsShareCapture()
  const reduced = useReducedMotion()
  const totalHours = Math.round(stats.totals.total_seconds / 3600)
  const topShow = stats.top_shows?.[0]
  const topGenre = (stats.genres ?? []).find((g) => Boolean(g?.genre?.trim())) ?? null
  const biggest = getReliableBiggestDay(stats)

  const combinedPosters = [
    ...stats.top_shows.map((s) => s.poster_path),
    ...(stats.top_movies?.map((m) => m.poster_path) ?? []),
  ].filter((p): p is string => !!p)
  const filmPosters = Array.from({ length: 5 }, (_, i) => combinedPosters[i] ?? null)
  const effectiveWidth = isShare ? 360 : width
  const compactScreen = !isShare && height < 760
  const frameW = isShare
    ? 64
    : Math.min(compactScreen ? 72 : 84, Math.max(60, (effectiveWidth - 24) / 4.3))
  const frameH = Math.round(frameW * 1.4)

  const stripDrift = useSharedValue(0)

  useEffect(() => {
    if (reduced || !active) {
      cancelAnimation(stripDrift)
      stripDrift.value = 0
      return
    }
    stripDrift.value = -16
    stripDrift.value = withTiming(0, { duration: 550, easing: Easing.out(Easing.cubic) })
    const timer = setTimeout(() => {
      stripDrift.value = withRepeat(
        withTiming(10, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      )
    }, 560)
    return () => {
      clearTimeout(timer)
      cancelAnimation(stripDrift)
    }
  }, [active, reduced, stripDrift])

  const stripAnimStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: '-4deg' }, { translateX: stripDrift.value }],
  }))

  return (
    <View style={styles.root}>
      <AmbientGlow color={WRAPPED_COLORS.purpleDeep} size={320} opacity={0.2} style={{ top: -30 }} />
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={260} opacity={0.11} style={{ top: 150, alignSelf: 'center' }} />

      {!reduced ? (
        <View style={styles.confettiBox} pointerEvents="none">
          {CONFETTI.map((c, i) => (
            <ConfettiPiece
              key={i}
              color={CONFETTI_COLORS[i % CONFETTI_COLORS.length]}
              leftPct={c.leftPct}
              topPct={c.topPct}
              delay={c.delay}
              rot={c.rot}
              active={active}
            />
          ))}
        </View>
      ) : null}

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <Text style={styles.title}>{stats.year} WRAPPED</Text>
        <Text style={styles.subtitle}>Your year, in detail</Text>
      </StaggerReveal>

      <View style={styles.filmstripClip}>
        <Animated.View style={[styles.filmstrip, { width: effectiveWidth + 80 }, stripAnimStyle]}>
          <SprocketRow />
          <View style={styles.framesRow}>
            {filmPosters.map((p, i) => (
              <PosterTile
                key={i}
                path={p}
                width={frameW}
                height={frameH}
                radius={8}
                borderColor="rgba(255, 255, 255, 0.14)"
              />
            ))}
          </View>
          <SprocketRow />
        </Animated.View>
      </View>

      <View style={styles.bento}>
        <StaggerReveal active={active} delay={130} fromY={12}>
          <GlassCard
            radius={18}
            padding={0}
            borderColor="rgba(243, 192, 112, 0.25)"
            sheenColor="rgba(253, 214, 138, 0.34)"
            tintColors={['rgba(243, 192, 112, 0.09)', 'rgba(20, 17, 28, 0.72)']}
          >
            <View style={styles.summaryRow}>
              <View style={styles.summaryLeft}>
                <View style={styles.eyebrowRow}>
                  <Ionicons name="time-outline" size={13} color={GOLD_ACCENT} />
                  <Text style={styles.cardEyebrow}>TOTAL TIME</Text>
                </View>
                <Text style={styles.totalTimeValue} numberOfLines={1} adjustsFontSizeToFit>
                  {totalHours.toLocaleString('en-US')}h
                </Text>
              </View>

              <View style={styles.summaryDivider} />

              <View style={styles.summaryRight}>
                <View>
                  <Text style={styles.cardEyebrow}>SERIES</Text>
                  <View style={styles.inlineStatRow}>
                    <Text
                      style={styles.seriesValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {formatDuration(stats.totals.series_seconds).label}
                    </Text>
                    <Text style={styles.inlineCount} numberOfLines={1}>
                      {stats.totals.episode_count} eps
                    </Text>
                  </View>
                </View>

                <View>
                  <Text style={styles.cardEyebrow}>MOVIES</Text>
                  <View style={styles.inlineStatRow}>
                    <Text
                      style={styles.moviesValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {formatDuration(stats.totals.movie_seconds).label}
                    </Text>
                    <Text style={styles.inlineCount} numberOfLines={1}>
                      {stats.totals.movie_count} films
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </GlassCard>
        </StaggerReveal>

        <View style={styles.bentoRow}>
          <StaggerReveal active={active} delay={210} fromY={12} style={styles.tileHalf}>
            <GlassCard
              radius={16}
              padding={13}
              borderColor="rgba(243, 192, 112, 0.28)"
              sheenColor="rgba(243, 192, 112, 0.24)"
              tintColors={['rgba(217, 155, 67, 0.16)', 'rgba(22, 18, 26, 0.72)']}
            >
              <View style={styles.eyebrowRow}>
                <Ionicons name="trophy-outline" size={12} color={GOLD_ACCENT} />
                <Text style={styles.cardEyebrow}>TOP SERIES</Text>
              </View>
              <Text
                style={styles.statValueWhite}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {topShow ? topShow.name.toUpperCase() : '-'}
              </Text>
              <Text style={styles.tileSub}>
                {topShow ? compactHoursLabel(topShow.seconds) : '-'}
              </Text>
            </GlassCard>
          </StaggerReveal>

          <StaggerReveal active={active} delay={260} fromY={12} style={styles.tileHalf}>
            <GlassCard
              radius={16}
              padding={13}
              borderColor="rgba(184, 146, 255, 0.34)"
              sheenColor="rgba(196, 161, 255, 0.3)"
              tintColors={['rgba(139, 92, 246, 0.22)', 'rgba(26, 18, 44, 0.76)']}
            >
              <View style={styles.eyebrowRow}>
                <Ionicons name="sparkles-outline" size={12} color={PURPLE_ACCENT} />
                <Text style={styles.cardEyebrow}>TOP GENRE</Text>
              </View>
              <Text
                style={styles.statValuePurple}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {topGenre ? topGenre.genre.toUpperCase() : '-'}
              </Text>
              <Text style={styles.tileSub}>{topGenre ? `${Math.round(topGenre.pct)}%` : '-'}</Text>
            </GlassCard>
          </StaggerReveal>
        </View>

        <View style={styles.bentoRow}>
          <StaggerReveal active={active} delay={310} fromY={12} style={styles.tileHalf}>
            <GlassCard
              radius={16}
              padding={13}
              borderColor="rgba(168, 162, 196, 0.22)"
              sheenColor="rgba(255, 255, 255, 0.12)"
              tintColors={['rgba(99, 102, 241, 0.14)', 'rgba(20, 18, 30, 0.74)']}
            >
              <View style={styles.eyebrowRow}>
                <Ionicons name="ribbon-outline" size={12} color={GOLD_ACCENT} />
                <Text style={styles.cardEyebrow}>PERSONA</Text>
              </View>
              <Text
                style={styles.statValueGold}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {persona.title.toUpperCase()}
              </Text>
            </GlassCard>
          </StaggerReveal>

          <StaggerReveal active={active} delay={360} fromY={12} style={styles.tileHalf}>
            <GlassCard
              radius={16}
              padding={13}
              borderColor="rgba(243, 192, 112, 0.28)"
              sheenColor="rgba(243, 192, 112, 0.24)"
              tintColors={['rgba(217, 155, 67, 0.16)', 'rgba(22, 18, 26, 0.72)']}
            >
              <View style={styles.eyebrowRow}>
                <Ionicons name="flash-outline" size={12} color={GOLD_ACCENT} />
                <Text style={styles.cardEyebrow}>BUSIEST DAY</Text>
              </View>
              <View style={styles.busiestValueRow}>
                <Text style={[styles.statValueWhite, styles.noTopMargin]} numberOfLines={1}>
                  {biggest ? shortDate(biggest.date).toUpperCase() : '-'}
                </Text>
                {biggest ? (
                  <Text style={styles.inlineCount} numberOfLines={1}>
                    {(biggest.seconds / 3600).toFixed(1)}h
                  </Text>
                ) : null}
              </View>
            </GlassCard>
          </StaggerReveal>
        </View>
      </View>

      {!isShare ? (
        <StaggerReveal active={active} delay={420} fromY={14} style={styles.ctaSection}>
          <Pressable
            onPress={onOpenBreakdown}
            accessibilityRole="button"
            accessibilityLabel="See full breakdown"
            style={({ pressed }) => [styles.ctaPressable, { opacity: pressed ? 0.88 : 1 }]}
          >
            <LinearGradient
              colors={['#9747FF', '#7B3FE4']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.ctaGradient}
            >
              <Text style={styles.ctaText}>See full breakdown</Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
            </LinearGradient>
          </Pressable>

          <Pressable
            onPress={onReplay}
            accessibilityRole="button"
            accessibilityLabel="Replay Wrapped"
            style={({ pressed }) => [styles.replayBtn, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={styles.replayText}>Replay</Text>
          </Pressable>
        </StaggerReveal>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    paddingBottom: 10,
  },
  confettiBox: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 180,
    zIndex: 5,
  },
  headerBlock: {
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  title: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 38,
    lineHeight: 40,
    letterSpacing: -0.5,
    color: WRAPPED_COLORS.textPrimary,
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 13,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 2,
  },
  filmstripClip: {
    width: '100%',
    overflow: 'hidden',
    alignItems: 'center',
    paddingVertical: 12,
  },
  filmstrip: {
    backgroundColor: '#070609',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 8,
    gap: 8,
    alignItems: 'center',
  },
  sprocketRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    width: '100%',
    paddingHorizontal: 8,
  },
  sprocketHole: {
    width: 10,
    height: 7,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  framesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 7,
  },
  bento: {
    width: '100%',
    paddingHorizontal: 20,
    gap: 10,
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tileHalf: {
    flex: 1,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  summaryLeft: {
    flex: 0.95,
    paddingRight: 12,
    justifyContent: 'center',
  },
  summaryDivider: {
    width: 1,
    alignSelf: 'stretch',
    marginVertical: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  summaryRight: {
    flex: 1.15,
    paddingLeft: 16,
    gap: 10,
    justifyContent: 'center',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardEyebrow: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 10,
    letterSpacing: 0.8,
    color: 'rgba(248, 250, 252, 0.65)',
  },
  totalTimeValue: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 48,
    lineHeight: 50,
    color: GOLD_ACCENT,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  inlineStatRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 3,
  },
  busiestValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 6,
  },
  noTopMargin: {
    marginTop: 0,
  },
  seriesValue: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 21,
    lineHeight: 23,
    color: PURPLE_ACCENT,
    fontVariant: ['tabular-nums'],
  },
  moviesValue: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 21,
    lineHeight: 23,
    color: GOLD_ACCENT,
    fontVariant: ['tabular-nums'],
  },
  inlineCount: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: 'rgba(248, 250, 252, 0.72)',
    fontVariant: ['tabular-nums'],
  },
  statValueWhite: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 20,
    lineHeight: 22,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  statValuePurple: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 20,
    lineHeight: 22,
    color: PURPLE_ACCENT,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  statValueGold: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 20,
    lineHeight: 22,
    color: GOLD_ACCENT,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  tileSub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: 'rgba(248, 250, 252, 0.72)',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  ctaSection: {
    width: '100%',
    paddingHorizontal: 20,
    alignItems: 'center',
    marginTop: 6,
  },
  ctaPressable: {
    width: '100%',
    borderRadius: WRAPPED_RADII.pill,
    overflow: 'hidden',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6,
  },
  ctaGradient: {
    height: 52,
    borderRadius: WRAPPED_RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  ctaText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 16,
    color: '#FFFFFF',
  },
  replayBtn: {
    marginTop: 6,
    minHeight: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replayText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 14,
    color: PURPLE_ACCENT,
  },
})
