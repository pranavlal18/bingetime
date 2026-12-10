// ─── WrappedSplash — 900ms entry splash with poster cascade ───
// Doubles as poster preload: while the cascade plays, all Wrapped poster
// URLs are prefetched into the expo-image cache. Tap anywhere to skip.

import { memo, useEffect, useMemo, useRef } from 'react'
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { Image } from 'expo-image'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import { MOTION, useReducedMotion } from './motion'
import type { SplashVariant } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'

interface WrappedSplashProps {
  posterPaths: Array<string | null>
  onDone: () => void
  variant: SplashVariant
}

function PosterTile({
  uri,
  index,
  width,
  height,
  reduced,
  corner,
  variant = 'cascade',
  fanOffset = 0,
}: {
  uri: string | null
  index: number
  width: number
  height: number
  reduced: boolean
  corner?: boolean
  variant?: SplashVariant
  fanOffset?: number
}) {
  const { colors } = useTheme()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    p.value = withDelay(
      index * MOTION.stagger,
      withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }),
    )
    return () => cancelAnimation(p)
  }, [reduced, index, p])

  const style = useAnimatedStyle(() => {
    const pv = p.value
    const translateX = variant === 'filmStrip' ? -24 * (1 - pv) : 0
    const translateY = variant === 'fan' ? 24 * (1 - pv) : variant === 'filmStrip' ? 0 : 16 * (1 - pv)
    const scale = variant === 'fan' ? 0.6 + 0.4 * pv : 0.8 + 0.2 * pv
    const rotate = variant === 'fan' ? fanOffset * (-10 + 16 * pv) : 0
    return {
      opacity: pv * (corner ? 0.3 : 1),
      transform: [
        { translateX },
        { translateY },
        { scale },
        { rotate: `${rotate}deg` },
      ],
    }
  })

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: 8,
          overflow: 'hidden',
          backgroundColor: colors.surfaceContainerHigh,
        },
        style,
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ) : null}
    </Animated.View>
  )
}

const WrappedSplash = memo(function WrappedSplash({ posterPaths, onDone, variant }: WrappedSplashProps) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const { width: windowW } = useWindowDimensions()
  const doneRef = useRef(false)

  const urls = useMemo(
    () =>
      posterPaths
        .map((p) => getImageUrl(p, 'w342'))
        .filter((u): u is string => !!u),
    [posterPaths],
  )

  const finish = () => {
    if (doneRef.current) return
    doneRef.current = true
    onDone()
  }
  const finishRef = useRef(finish)
  finishRef.current = finish

  // Preload posters while the cascade plays (fire-and-forget).
  useEffect(() => {
    if (urls.length > 0) {
      Image.prefetch(urls, 'memory-disk').catch(() => {})
    }
  }, [urls])

  // Logo pulse
  const logoOpacity = useSharedValue(reduced ? 1 : 0.65)
  useEffect(() => {
    if (reduced) return
    logoOpacity.value = withRepeat(
      withTiming(1, { duration: 500, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    )
    return () => cancelAnimation(logoOpacity)
  }, [reduced, logoOpacity])
  const logoStyle = useAnimatedStyle(() => ({ opacity: logoOpacity.value }))

  // Progress bar
  const barProgress = useSharedValue(0)
  const barStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: barProgress.value }],
  }))

  useEffect(() => {
    barProgress.value = withTiming(1, {
      duration: reduced ? 150 : MOTION.splash,
      easing: Easing.inOut(Easing.cubic),
    })
    const t = setTimeout(() => finishRef.current(), reduced ? 150 : MOTION.splash)
    return () => {
      clearTimeout(t)
      cancelAnimation(barProgress)
    }
  }, [reduced, barProgress])

  const corners = useMemo(
    () => [
      { left: 14, top: 16 },
      { right: 14, top: 16 },
      { left: 14, bottom: 16 },
      { right: 14, bottom: 16 },
    ],
    [],
  )

  return (
    <Pressable
      style={[styles.root, { backgroundColor: WRAPPED_COLORS.bg }]}
      onPress={() => finishRef.current()}
      accessibilityRole="button"
      accessibilityLabel="Skip intro"
    >
      {corners.map((pos, i) => (
        <View key={i} style={[styles.corner, pos]}>
          <PosterTile uri={urls[i] ?? null} index={i} width={54} height={80} reduced={reduced} corner />
        </View>
      ))}

      <View style={styles.center}>
        {variant === 'filmStrip' ? (
          <View style={styles.cascadeRow}>
            {[0, 1, 2, 3, 4].map((i) => (
              <PosterTile key={i} uri={urls[i] ?? null} index={i} width={54} height={78} reduced={reduced} variant="filmStrip" />
            ))}
          </View>
        ) : variant === 'fan' ? (
          <View style={[styles.cascadeRow, { gap: 8 }]}>
            {[0, 1, 2, 3, 4].map((i) => (
              <PosterTile key={i} uri={urls[i] ?? null} index={i} width={54} height={80} reduced={reduced} variant="fan" fanOffset={i - 2} />
            ))}
          </View>
        ) : (
          <>
            <View style={styles.cascadeRow}>
              {[0, 1, 2].map((i) => (
                <PosterTile key={i} uri={urls[i] ?? null} index={i} width={64} height={92} reduced={reduced} />
              ))}
            </View>
            <View style={[styles.cascadeRow, styles.cascadeRow2]}>
              {[3, 4].map((i) => (
                <PosterTile key={i} uri={urls[i] ?? null} index={i} width={64} height={92} reduced={reduced} />
              ))}
            </View>
          </>
        )}

        <Animated.View style={[styles.logoWrap, logoStyle]}>
          <Animated.Text style={[styles.logo, { color: WRAPPED_COLORS.amberStart }]}>BINGETIME</Animated.Text>
          <Animated.Text style={[styles.logoSub, { color: WRAPPED_COLORS.textSecondary }]}>
            W R A P P E D
          </Animated.Text>
        </Animated.View>
      </View>

      <View style={[styles.barTrack, { backgroundColor: 'rgba(255,255,255,0.1)', left: windowW / 2 - 100 }]}>
        <Animated.View
          style={[styles.barFill, { backgroundColor: WRAPPED_COLORS.purpleMid }, barStyle]}
        />
      </View>

    </Pressable>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
  },
  center: {
    alignItems: 'center',
  },
  cascadeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  cascadeRow2: {
    marginTop: 12,
  },
  logoWrap: {
    alignItems: 'center',
    marginTop: 36,
  },
  logo: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 28,
    letterSpacing: 3,
  },
  logoSub: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 11,
    letterSpacing: 4,
    marginTop: 4,
  },
  barTrack: {
    position: 'absolute',
    bottom: 48,
    width: 200,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    flex: 1,
    borderRadius: 3,
    transformOrigin: 'left center',
  },
})

export default WrappedSplash
