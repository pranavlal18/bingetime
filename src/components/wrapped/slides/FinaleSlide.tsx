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
  onShare,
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
  const { width } = useWindowDimensions()
  const isShare = useIsShareCapture()
  const reduced = useReducedMotion()
  const totalHours = Math.round(stats.totals.total_seconds / 3600)
  const topShow = stats.top_shows[0]
  const topGenre = stats.genres[0]
  const biggest = getReliableBiggestDay(stats)

  const combinedPosters = [
    ...stats.top_shows.map((s) => s.poster_path),
    ...(stats.top_movies?.map((m) => m.poster_path) ?? []),
  ].filter((p): p is string => !!p)
  const filmPosters = Array.from({ length: 5 }, (_, i) => combinedPosters[i] ?? null)
  const effectiveWidth = isShare ? 360 : width
  const frameW = Math.min(68, Math.max(50, (effectiveWidth - 28) / 5))
  const frameH = Math.round(frameW * 1.42)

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
      <AmbientGlow color={WRAPPED_COLORS.purpleDeep} size={320} opacity={0.22} style={{ top: -20 }} />
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={240} opacity={0.12} style={{ top: 120, right: -40 }} />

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
        <Animated.View style={[styles.filmstrip, { width: effectiveWidth + 64 }, stripAnimStyle]}>
          <SprocketRow />
          <View style={styles.framesRow}>
            {filmPosters.map((p, i) => (
              <PosterTile
                key={i}
                path={p}
                width={frameW}
                height={frameH}
                radius={4}
                borderColor="rgba(255, 255, 255, 0.14)"
              />
            ))}
          </View>
          <SprocketRow />
        </Animated.View>
      </View>

      <View style={styles.bento}>
        <View style={styles.bentoRow}>
          <StaggerReveal active={active} delay={120} fromY={12} style={styles.tileThird}>
            <GlassCard radius={14} padding={10}>
              <Text style={styles.tileLabel}>Total Time</Text>
              <Text style={styles.tileValueLg} numberOfLines={1}>
                {totalHours.toLocaleString('en-US')}h
              </Text>
            </GlassCard>
          </StaggerReveal>

          <StaggerReveal active={active} delay={170} fromY={12} style={styles.tileThird}>
            <GlassCard radius={14} padding={10}>
              <Text style={styles.tileLabel}>Series</Text>
              <Text style={styles.tileValueMd} numberOfLines={1} adjustsFontSizeToFit>
                {formatDuration(stats.totals.series_seconds).label}
              </Text>
              <Text style={styles.tileSub}>{stats.totals.episode_count} eps</Text>
            </GlassCard>
          </StaggerReveal>

          <StaggerReveal active={active} delay={220} fromY={12} style={styles.tileThird}>
            <GlassCard radius={14} padding={10}>
              <Text style={styles.tileLabel}>Movies</Text>
              <Text style={styles.tileValueMd} numberOfLines={1} adjustsFontSizeToFit>
                {formatDuration(stats.totals.movie_seconds).label}
              </Text>
              <Text style={styles.tileSub}>{stats.totals.movie_count} films</Text>
            </GlassCard>
          </StaggerReveal>
        </View>

        <View style={styles.bentoRow}>
          <StaggerReveal active={active} delay={270} fromY={12} style={styles.tileHalf}>
            <GlassCard radius={14} padding={11}>
              <Text style={styles.tileLabel}>Top Series</Text>
              <Text style={styles.tileValueMd} numberOfLines={1}>
                {topShow ? topShow.name : '-'}
              </Text>
              <Text style={styles.tileSub}>
                {topShow ? compactHoursLabel(topShow.seconds) : '-'}
              </Text>
            </GlassCard>
          </StaggerReveal>

          <StaggerReveal active={active} delay={320} fromY={12} style={styles.tileHalf}>
            <GlassCard radius={14} padding={11}>
              <Text style={styles.tileLabel}>Top Genre</Text>
              <Text style={styles.tileValueMd} numberOfLines={1}>
                {topGenre ? topGenre.genre : '-'}
              </Text>
              <Text style={styles.tileSub}>{topGenre ? `${Math.round(topGenre.pct)}%` : '-'}</Text>
            </GlassCard>
          </StaggerReveal>
        </View>

        <View style={styles.bentoRow}>
          <StaggerReveal active={active} delay={370} fromY={12} style={styles.tileHalf}>
            <GlassCard radius={14} padding={11}>
              <Text style={styles.tileLabel}>Persona</Text>
              <Text style={styles.tileValueSm} numberOfLines={1}>
                {persona.title}
              </Text>
            </GlassCard>
          </StaggerReveal>

          <StaggerReveal active={active} delay={420} fromY={12} style={styles.tileHalf}>
            <GlassCard radius={14} padding={11}>
              <Text style={styles.tileLabel}>Busiest Day</Text>
              <Text style={styles.tileValueSm} numberOfLines={1}>
                {biggest
                  ? `${shortDate(biggest.date)} (${(biggest.seconds / 3600).toFixed(1)}h)`
                  : '-'}
              </Text>
            </GlassCard>
          </StaggerReveal>
        </View>
      </View>

      {!isShare ? (
        <StaggerReveal active={active} delay={470} fromY={14} style={styles.ctaSection}>
          <View style={styles.ctaRow}>
            {onShare ? (
              <Pressable
                onPress={onShare}
                accessibilityRole="button"
                accessibilityLabel="Share your Wrapped story"
                style={({ pressed }) => [styles.shareBtn, { opacity: pressed ? 0.88 : 1 }]}
              >
                <LinearGradient
                  colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.ctaGradient}
                >
                  <Ionicons name="share-social-outline" size={16} color="#18131E" />
                  <Text style={styles.shareBtnText}>Share story</Text>
                </LinearGradient>
              </Pressable>
            ) : null}

            <Pressable
              onPress={onOpenBreakdown}
              accessibilityRole="button"
              accessibilityLabel="See full breakdown"
              style={({ pressed }) => [styles.ctaPressable, { opacity: pressed ? 0.88 : 1 }]}
            >
              <LinearGradient
                colors={[WRAPPED_COLORS.purpleMid, WRAPPED_COLORS.purpleDeep]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.ctaGradient}
              >
                <Text style={styles.ctaText}>Full breakdown</Text>
                <Ionicons name="arrow-forward" size={15} color={WRAPPED_COLORS.textPrimary} />
              </LinearGradient>
            </Pressable>
          </View>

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
    paddingVertical: 14,
  },
  filmstrip: {
    backgroundColor: '#040406',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingVertical: 7,
    gap: 7,
    alignItems: 'center',
  },
  sprocketRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    width: '100%',
    paddingHorizontal: 8,
  },
  sprocketHole: {
    width: 11,
    height: 6,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  framesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  bento: {
    width: '100%',
    paddingHorizontal: 20,
    gap: 8,
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tileThird: {
    flex: 1,
  },
  tileHalf: {
    flex: 1,
  },
  tileLabel: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 10,
    color: WRAPPED_COLORS.textSecondary,
  },
  tileValueLg: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 24,
    lineHeight: 26,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  tileValueMd: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 20,
    lineHeight: 22,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  tileValueSm: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 13,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 4,
  },
  tileSub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 11,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  ctaSection: {
    width: '100%',
    paddingHorizontal: 20,
    alignItems: 'center',
    marginTop: 6,
  },
  ctaRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  shareBtn: {
    flex: 1,
    borderRadius: WRAPPED_RADII.pill,
    overflow: 'hidden',
  },
  shareBtnText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 14,
    color: '#18131E',
  },
  ctaPressable: {
    flex: 1,
    borderRadius: WRAPPED_RADII.pill,
    overflow: 'hidden',
  },
  ctaGradient: {
    height: 46,
    borderRadius: WRAPPED_RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  ctaText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 14,
    color: WRAPPED_COLORS.textPrimary,
  },
  replayBtn: {
    marginTop: 6,
    minHeight: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replayText: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 13,
    color: WRAPPED_COLORS.textSecondary,
  },
})
