import { memo, useEffect, type ReactNode } from 'react'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { getImageUrl } from '@/lib/tmdb'
import { formatDuration } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS, WRAPPED_RADII } from '@/theme/wrappedTokens'
import { MOTION, useReducedMotion } from './motion'

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const WEEKDAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function shortDate(isoLike: string): string {
  const m = isoLike.slice(0, 10).split('-')
  if (m.length !== 3) return isoLike
  const month = MONTHS[Number(m[1]) - 1] ?? ''
  return `${month} ${Number(m[2])}`
}

export function fullWeekdayDate(isoLike: string): string {
  const parts = isoLike.slice(0, 10).split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoLike
  const [y, m, d] = parts
  const dt = new Date(Date.UTC(y, m - 1, d))
  const weekday = WEEKDAYS_FULL[dt.getUTCDay()] ?? ''
  const monthName = MONTHS_FULL[m - 1] ?? ''
  return `${weekday}, ${monthName} ${d}`
}

export function avgLabel(seconds: number): string {
  if (seconds <= 0) return '-'
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  return formatDuration(seconds).label
}

export function compactHoursLabel(seconds: number): string {
  if (seconds <= 0) return '0m'
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m`
  return `${Math.round(seconds / 3600).toLocaleString('en-US')}h`
}

export function longHoursLabel(seconds: number): string {
  if (seconds <= 0) return '0 minutes'
  if (seconds < 3600) {
    const mins = Math.max(1, Math.round(seconds / 60))
    return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`
  }
  const hrs = Math.round(seconds / 3600)
  return `${hrs.toLocaleString('en-US')} ${hrs === 1 ? 'hour' : 'hours'}`
}

export function SlideShell({ active, children }: { active: boolean; children: ReactNode }) {
  const reduced = useReducedMotion()
  const p = useSharedValue(active || reduced ? 1 : 0.92)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    if (active) {
      p.value = 0.85
      p.value = withTiming(1, { duration: MOTION.enter, easing: Easing.out(Easing.cubic) })
    }
  }, [active, reduced, p])

  const style = useAnimatedStyle(() => ({
    opacity: 0.75 + 0.25 * p.value,
    transform: [{ translateY: (1 - p.value) * 10 }],
  }))

  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>
}

export const PosterTile = memo(function PosterTile({
  path: posterPath,
  width,
  height,
  radius = WRAPPED_RADII.smallPoster,
  borderColor = 'rgba(255, 255, 255, 0.14)',
  style,
}: {
  path: string | null
  width: number
  height: number
  radius?: number
  borderColor?: string
  style?: StyleProp<ViewStyle>
}) {
  const uri = getImageUrl(posterPath, 'w342')
  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          overflow: 'hidden',
          backgroundColor: '#16161F',
          borderWidth: 1,
          borderColor,
          alignItems: 'center',
          justifyContent: 'center',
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
      ) : (
        <Ionicons name="film-outline" size={Math.min(width, height) * 0.38} color={WRAPPED_COLORS.textMuted} />
      )}
    </View>
  )
})

export function Eyebrow({
  text,
  icon,
  color = WRAPPED_COLORS.amberMid,
}: {
  text: string
  icon?: keyof typeof Ionicons.glyphMap
  color?: string
}) {
  return (
    <View style={styles.eyebrowRow}>
      {icon ? <Ionicons name={icon} size={13} color={color} /> : null}
      <Text style={[styles.eyebrowText, { color }]}>{text}</Text>
    </View>
  )
}

export const StaggerReveal = memo(function StaggerReveal({
  active = true,
  delay = 0,
  fromY = 14,
  fromScale = 0.96,
  style,
  children,
}: {
  active?: boolean
  delay?: number
  fromY?: number
  fromScale?: number
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    if (!active) {
      cancelAnimation(p)
      p.value = 0
      return
    }
    p.value = 0
    p.value = withDelay(
      delay,
      withSpring(1, { damping: 16, stiffness: 170 }),
    )
    return () => cancelAnimation(p)
  }, [active, delay, reduced, p])

  const animStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * p.value,
    transform: [
      { translateY: (1 - p.value) * fromY },
      { scale: fromScale + (1 - fromScale) * p.value },
    ],
  }))

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>
})

export const AnimatedGlowBar = memo(function AnimatedGlowBar({
  fraction,
  color,
  delay = 0,
  height = 5,
  active = true,
}: {
  fraction: number
  color: string
  delay?: number
  height?: number
  active?: boolean
}) {
  const reduced = useReducedMotion()
  const p = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      p.value = 1
      return
    }
    if (!active) {
      cancelAnimation(p)
      p.value = 0
      return
    }
    p.value = 0
    p.value = withDelay(
      delay,
      withTiming(1, { duration: MOTION.bars, easing: Easing.out(Easing.cubic) }),
    )
    return () => cancelAnimation(p)
  }, [reduced, delay, active, p])

  const style = useAnimatedStyle(() => {
    const target = Math.max(0.04, Math.min(1, fraction))
    return {
      transform: [{ scaleX: target * (0.25 + 0.75 * p.value) }],
    }
  })

  return (
    <View
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        overflow: 'hidden',
      }}
    >
      <Animated.View
        style={[
          {
            flex: 1,
            borderRadius: height / 2,
            backgroundColor: color,
            transformOrigin: 'left center',
          },
          style,
        ]}
      />
    </View>
  )
})

const styles = StyleSheet.create({
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  eyebrowText: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 13,
    letterSpacing: 1.8,
    textTransform: 'uppercase',
  },
})
