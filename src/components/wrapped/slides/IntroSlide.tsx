import { memo, useEffect } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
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
import type { WrappedStats } from '@/lib/queries/wrapped'
import { WRAPPED_COLORS, WRAPPED_FONTS, WRAPPED_RADII } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GradientText } from '../GradientText'
import { useReducedMotion } from '../motion'
import { useIsShareCapture } from '../ShareCaptureContext'
import { PosterTile, StaggerReveal } from '../shared'

export const IntroSlide = memo(function IntroSlide({
  stats,
  active = true,
  onAdvance,
}: {
  stats: WrappedStats
  active?: boolean
  onAdvance: () => void
}) {
  const { width } = useWindowDimensions()
  const isShare = useIsShareCapture()
  const reduced = useReducedMotion()
  const effectiveWidth = isShare ? 360 : width
  const posterW = Math.min(102, Math.max(76, (effectiveWidth - 92) / 3))
  const posterH = Math.round(posterW * 1.48)
  const posters = [
    ...stats.top_shows.map((s) => s.poster_path),
    ...(stats.top_movies?.map((m) => m.poster_path) ?? []),
  ]
    .filter((p): p is string => !!p)
    .slice(0, 5)
  const totalHours = Math.round(stats.totals.total_seconds / 3600).toLocaleString('en-US')

  const ticketProgress = useSharedValue(reduced ? 1 : 0)
  const ctaPulse = useSharedValue(1)

  useEffect(() => {
    if (reduced) {
      ticketProgress.value = 1
      ctaPulse.value = 1
      return
    }
    if (!active) {
      cancelAnimation(ticketProgress)
      cancelAnimation(ctaPulse)
      ticketProgress.value = 0
      ctaPulse.value = 1
      return
    }
    ticketProgress.value = 0
    ticketProgress.value = withDelay(
      280,
      withSpring(1, { damping: 11, stiffness: 170 }),
    )
    ctaPulse.value = 1
    ctaPulse.value = withDelay(
      600,
      withRepeat(withTiming(1.03, { duration: 1400, easing: Easing.inOut(Easing.ease) }), -1, true),
    )
    return () => {
      cancelAnimation(ticketProgress)
      cancelAnimation(ctaPulse)
    }
  }, [active, reduced, ticketProgress, ctaPulse])

  const ticketStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * ticketProgress.value,
    transform: [
      { translateY: (1 - ticketProgress.value) * 18 },
      { scale: 0.78 + 0.22 * ticketProgress.value },
      { rotate: `${-8 + 5 * ticketProgress.value}deg` },
    ],
  }))

  const ctaStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ctaPulse.value }],
  }))

  return (
    <View style={styles.root}>
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={300} opacity={0.14} style={{ top: -30 }} />
      <AmbientGlow color={WRAPPED_COLORS.purpleDeep} size={360} opacity={0.28} style={{ top: 150 }} />

      <StaggerReveal active={active} delay={0} fromY={-12} style={styles.headerBlock}>
        <GradientText
          colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid, '#FB923C']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.9 }}
          style={styles.heroTitle}
        >
          {`YOUR ${stats.year}`}
        </GradientText>
        <GradientText
          colors={['#F5D0FE', WRAPPED_COLORS.purpleMid, '#C084FC']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.9 }}
          style={[styles.heroTitle, { marginTop: -6 }]}
        >
          IN BINGE
        </GradientText>
      </StaggerReveal>

      <View style={styles.collageWrap}>
        <View style={styles.topRow}>
          <StaggerReveal active={active} delay={70} fromY={24} fromScale={0.86}>
            <PosterTile
              path={posters[0] ?? null}
              width={posterW}
              height={posterH}
              radius={12}
              style={{ transform: [{ rotate: '-8deg' }, { translateX: 10 }, { translateY: 8 }] }}
            />
          </StaggerReveal>
          <StaggerReveal active={active} delay={20} fromY={20} fromScale={0.88} style={{ zIndex: 3 }}>
            <PosterTile
              path={posters[1] ?? null}
              width={posterW * 1.06}
              height={Math.round(posterH * 1.06)}
              radius={12}
              borderColor="rgba(255, 255, 255, 0.24)"
            />
          </StaggerReveal>
          <StaggerReveal active={active} delay={110} fromY={24} fromScale={0.86}>
            <PosterTile
              path={posters[2] ?? null}
              width={posterW}
              height={posterH}
              radius={12}
              style={{ transform: [{ rotate: '8deg' }, { translateX: -10 }, { translateY: 8 }] }}
            />
          </StaggerReveal>
        </View>
        <View style={styles.bottomRow}>
          <StaggerReveal active={active} delay={160} fromY={22} fromScale={0.86}>
            <PosterTile
              path={posters[3] ?? null}
              width={posterW}
              height={posterH}
              radius={12}
              style={{ transform: [{ rotate: '-5deg' }, { translateX: 6 }] }}
            />
          </StaggerReveal>
          <StaggerReveal active={active} delay={200} fromY={22} fromScale={0.86}>
            <PosterTile
              path={posters[4] ?? null}
              width={posterW}
              height={posterH}
              radius={12}
              style={{ transform: [{ rotate: '5deg' }, { translateX: -6 }] }}
            />
          </StaggerReveal>
        </View>

        <Animated.View style={[styles.ticketOuter, ticketStyle]}>
          <LinearGradient
            colors={[WRAPPED_COLORS.amberStart, '#FDBA74']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.ticketGradient}
          >
            <View style={styles.ticketInner}>
              <Text style={styles.ticketNumber}>{totalHours}</Text>
              <View style={styles.ticketLabels}>
                <Text style={styles.ticketSub}>HOURS</Text>
                <Text style={styles.ticketSub}>WATCHED</Text>
              </View>
            </View>
          </LinearGradient>
          <View style={[styles.ticketNotch, styles.notchLeft]} />
          <View style={[styles.ticketNotch, styles.notchRight]} />
        </Animated.View>
      </View>

      {!isShare ? (
        <StaggerReveal active={active} delay={340} fromY={16} style={styles.ctaSection}>
          <Animated.View style={[styles.ctaWrap, ctaStyle]}>
            <Pressable
              onPress={onAdvance}
              accessibilityRole="button"
              accessibilityLabel="Begin Wrapped"
              style={({ pressed }) => [styles.ctaPressable, { opacity: pressed ? 0.88 : 1 }]}
            >
              <LinearGradient
                colors={[WRAPPED_COLORS.purpleStart, '#C084FC', WRAPPED_COLORS.purpleMid]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.ctaGradient}
              >
                <Text style={styles.ctaText}>Tap to begin</Text>
                <Ionicons name="arrow-forward" size={16} color="#130E24" />
              </LinearGradient>
            </Pressable>
          </Animated.View>
          <Text style={styles.hint}>Swipe to explore</Text>
        </StaggerReveal>
      ) : (
        <View style={{ height: 12 }} />
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  headerBlock: {
    alignItems: 'center',
  },
  heroTitle: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 54,
    lineHeight: 54,
    letterSpacing: -0.5,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  collageWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -28,
    gap: 10,
    zIndex: 4,
  },
  ticketOuter: {
    marginTop: -22,
    zIndex: 6,
    position: 'relative',
  },
  ticketGradient: {
    borderRadius: 10,
    padding: 4,
  },
  ticketInner: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(120, 53, 15, 0.45)',
    borderRadius: 7,
    paddingVertical: 8,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ticketNumber: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 34,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: '#18131E',
    fontVariant: ['tabular-nums'],
  },
  ticketLabels: {
    justifyContent: 'center',
  },
  ticketSub: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 11,
    lineHeight: 12,
    letterSpacing: 1.2,
    color: '#451A03',
  },
  ticketNotch: {
    position: 'absolute',
    top: '50%',
    marginTop: -6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: WRAPPED_COLORS.bg,
  },
  notchLeft: {
    left: -6,
  },
  notchRight: {
    right: -6,
  },
  ctaSection: {
    width: '100%',
    alignItems: 'center',
    marginTop: 8,
  },
  ctaWrap: {
    width: '86%',
    maxWidth: 300,
  },
  ctaPressable: {
    width: '100%',
    borderRadius: WRAPPED_RADII.pill,
    overflow: 'hidden',
  },
  ctaGradient: {
    height: 50,
    borderRadius: WRAPPED_RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 15,
    color: '#130E24',
  },
  hint: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 12,
  },
})
