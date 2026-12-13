import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  type SharedValue,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { useReducedMotion } from './motion'

const SIZE = 260
const CENTER = SIZE / 2

// Concentric layer geometry
const OUTER_RIM_R = 120
const OUTER_RIM_STROKE = 1.5
const OUTER_CIRCUMFERENCE = 2 * Math.PI * OUTER_RIM_R

const BLOCK_MID_R = 104
const BLOCK_WIDTH = 16
const BLOCK_IN_R = BLOCK_MID_R - BLOCK_WIDTH / 2 // 96
const BLOCK_OUT_R = BLOCK_MID_R + BLOCK_WIDTH / 2 // 112
const BLOCK_CORNER_R = 2
const TOTAL_SEGMENTS = 36
const STEP_DEG = 360 / TOTAL_SEGMENTS // 10deg
const RADIAL_GAP_PX = 3
const GAP_DEG = (RADIAL_GAP_PX / (2 * Math.PI * BLOCK_MID_R)) * 360 // ~1.65deg

const INNER_BEZEL_R = 86
const INNER_TICK_LEN = 4

// Active arc progression: champagne-gold -> warm amber -> coral-rose -> soft lavender
const ARC_STOPS: ReadonlyArray<{ at: number; rgb: readonly [number, number, number] }> = [
  { at: 0, rgb: [253, 224, 166] }, // #FDE0A6
  { at: 0.55, rgb: [242, 166, 90] }, // #F2A65A
  { at: 0.82, rgb: [216, 126, 144] }, // #D87E90
  { at: 1, rgb: [184, 124, 232] }, // #B87CE8
]

const SWEEP_EASING = Easing.bezier(0.16, 1, 0.3, 1)

const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedPath = Animated.createAnimatedComponent(Path)
const AnimatedLine = Animated.createAnimatedComponent(Line)

export interface AnimatedViewingDialProps {
  /** Number of pure viewing days displayed in the center */
  days: number
  /** Target fill ratio along the ring, clamped between 0.25 and 0.78 */
  fillRatio?: number
  /** Triggers replay when flipped to true; resets progress when false */
  isActive?: boolean
}

function interpolateArcColor(t: number): string {
  const clamped = Math.min(1, Math.max(0, t))
  for (let i = 0; i < ARC_STOPS.length - 1; i++) {
    const curr = ARC_STOPS[i]
    const next = ARC_STOPS[i + 1]
    if (clamped <= next.at) {
      const local = (clamped - curr.at) / Math.max(0.0001, next.at - curr.at)
      const r = Math.round(curr.rgb[0] + (next.rgb[0] - curr.rgb[0]) * local)
      const g = Math.round(curr.rgb[1] + (next.rgb[1] - curr.rgb[1]) * local)
      const b = Math.round(curr.rgb[2] + (next.rgb[2] - curr.rgb[2]) * local)
      return `rgb(${r},${g},${b})`
    }
  }
  const last = ARC_STOPS[ARC_STOPS.length - 1].rgb
  return `rgb(${last[0]},${last[1]},${last[2]})`
}

function polarToCartesian(cx: number, cy: number, r: number, clockDeg: number) {
  const rad = ((clockDeg - 90) * Math.PI) / 180
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  }
}

/** Builds a rounded annular sector starting from 12 o'clock (0 deg) clockwise. */
function roundedSectorPath(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  startDeg: number,
  endDeg: number,
  cornerR: number,
): string {
  const daOut = (cornerR / rOut) * (180 / Math.PI)
  const daIn = (cornerR / rIn) * (180 / Math.PI)

  const p0 = polarToCartesian(cx, cy, rOut - cornerR, startDeg)
  const cOutStart = polarToCartesian(cx, cy, rOut, startDeg)
  const p1 = polarToCartesian(cx, cy, rOut, startDeg + daOut)
  const p2 = polarToCartesian(cx, cy, rOut, endDeg - daOut)
  const cOutEnd = polarToCartesian(cx, cy, rOut, endDeg)
  const p3 = polarToCartesian(cx, cy, rOut - cornerR, endDeg)
  const p4 = polarToCartesian(cx, cy, rIn + cornerR, endDeg)
  const cInEnd = polarToCartesian(cx, cy, rIn, endDeg)
  const p5 = polarToCartesian(cx, cy, rIn, endDeg - daIn)
  const p6 = polarToCartesian(cx, cy, rIn, startDeg + daIn)
  const cInStart = polarToCartesian(cx, cy, rIn, startDeg)
  const p7 = polarToCartesian(cx, cy, rIn + cornerR, startDeg)

  return [
    `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}`,
    `Q ${cOutStart.x.toFixed(2)} ${cOutStart.y.toFixed(2)} ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `Q ${cOutEnd.x.toFixed(2)} ${cOutEnd.y.toFixed(2)} ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `L ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    `Q ${cInEnd.x.toFixed(2)} ${cInEnd.y.toFixed(2)} ${p5.x.toFixed(2)} ${p5.y.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 0 0 ${p6.x.toFixed(2)} ${p6.y.toFixed(2)}`,
    `Q ${cInStart.x.toFixed(2)} ${cInStart.y.toFixed(2)} ${p7.x.toFixed(2)} ${p7.y.toFixed(2)}`,
    'Z',
  ].join(' ')
}

interface SegmentGeometry {
  index: number
  d: string
  tickX1: number
  tickY1: number
  tickX2: number
  tickY2: number
}

const ALL_SEGMENTS: SegmentGeometry[] = Array.from({ length: TOTAL_SEGMENTS }, (_, i) => {
  const a1 = i * STEP_DEG + GAP_DEG / 2
  const a2 = (i + 1) * STEP_DEG - GAP_DEG / 2
  const midDeg = (i + 0.5) * STEP_DEG
  const tickOuter = polarToCartesian(CENTER, CENTER, INNER_BEZEL_R, midDeg)
  const tickInner = polarToCartesian(CENTER, CENTER, INNER_BEZEL_R - INNER_TICK_LEN, midDeg)

  return {
    index: i,
    d: roundedSectorPath(CENTER, CENTER, BLOCK_IN_R, BLOCK_OUT_R, a1, a2, BLOCK_CORNER_R),
    tickX1: tickOuter.x,
    tickY1: tickOuter.y,
    tickX2: tickInner.x,
    tickY2: tickInner.y,
  }
})

const ActiveBlockGlow = memo(function ActiveBlockGlow({
  d,
  color,
  progress,
  tipPulse,
  tStart,
  span,
  isTip,
}: {
  d: string
  color: string
  progress: SharedValue<number>
  tipPulse: SharedValue<number>
  tStart: number
  span: number
  isTip: boolean
}) {
  const animatedProps = useAnimatedProps(() => {
    const local = Math.min(1, Math.max(0, (progress.value - tStart) / span))
    return {
      opacity: local * (isTip ? tipPulse.value : 1),
    }
  })

  return (
    <AnimatedPath
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={7}
      strokeOpacity={0.22}
      animatedProps={animatedProps}
    />
  )
})

const ActiveBlockFill = memo(function ActiveBlockFill({
  d,
  color,
  progress,
  tipPulse,
  tStart,
  span,
  isTip,
}: {
  d: string
  color: string
  progress: SharedValue<number>
  tipPulse: SharedValue<number>
  tStart: number
  span: number
  isTip: boolean
}) {
  const animatedProps = useAnimatedProps(() => {
    const local = Math.min(1, Math.max(0, (progress.value - tStart) / span))
    return {
      opacity: local * (isTip ? tipPulse.value : 1),
    }
  })

  return <AnimatedPath d={d} fill={color} animatedProps={animatedProps} />
})

const ActiveBezelTick = memo(function ActiveBezelTick({
  seg,
  color,
  progress,
  tStart,
  span,
}: {
  seg: SegmentGeometry
  color: string
  progress: SharedValue<number>
  tStart: number
  span: number
}) {
  const animatedProps = useAnimatedProps(() => {
    const local = Math.min(1, Math.max(0, (progress.value - tStart) / span))
    return {
      opacity: local * 0.55,
    }
  })

  return (
    <AnimatedLine
      x1={seg.tickX1}
      y1={seg.tickY1}
      x2={seg.tickX2}
      y2={seg.tickY2}
      stroke={color}
      strokeWidth={1.2}
      animatedProps={animatedProps}
    />
  )
})

const AnimatedCenterCounter = memo(function AnimatedCenterCounter({
  days,
  isActive,
  reduced,
  counterProgress,
  counterScale,
}: {
  days: number
  isActive: boolean
  reduced: boolean
  counterProgress: SharedValue<number>
  counterScale: SharedValue<number>
}) {
  const [displayDays, setDisplayDays] = useState(reduced && isActive ? days : 0)
  const lastCommittedRef = useRef(reduced && isActive ? days : 0)
  const lastCommitMsRef = useRef(0)

  useEffect(() => {
    if (!isActive) {
      lastCommittedRef.current = 0
      lastCommitMsRef.current = 0
      setDisplayDays(0)
      return
    }
    if (reduced) {
      lastCommittedRef.current = days
      setDisplayDays(days)
      return
    }
    lastCommittedRef.current = 0
    lastCommitMsRef.current = 0
    setDisplayDays(0)
  }, [days, isActive, reduced])

  const commitValue = useCallback((nextVal: number, force: boolean) => {
    if (nextVal === lastCommittedRef.current) return
    const now = Date.now()
    if (!force && now - lastCommitMsRef.current < 45) return
    lastCommittedRef.current = nextVal
    lastCommitMsRef.current = now
    setDisplayDays(nextVal)
  }, [])

  useAnimatedReaction(
    () => {
      if (!isActive) return { val: 0, done: false }
      const p = Math.min(1, Math.max(0, counterProgress.value))
      return {
        val: Math.round(p * days),
        done: p >= 0.999,
      }
    },
    (curr, prev) => {
      if (reduced || !isActive) return
      if (prev && curr.val === prev.val && curr.done === prev.done) return
      runOnJS(commitValue)(curr.val, curr.done)
    },
    [days, isActive, reduced, commitValue],
  )

  const numberAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: counterScale.value }],
  }))

  return (
    <View style={styles.centerOverlay} pointerEvents="none">
      <Animated.View style={numberAnimStyle}>
        <Text style={styles.daysNumber} numberOfLines={1}>
          {displayDays}
        </Text>
      </Animated.View>
      <Text style={styles.daysPrimarySub}>days of pure viewing</Text>
      <Text style={styles.daysSecondarySub}>out of 365</Text>
    </View>
  )
})

/**
 * 4-layer segmented radial viewing dial built with react-native-svg and Reanimated.
 */
export const AnimatedViewingDial = memo(function AnimatedViewingDial({
  days,
  fillRatio = 0.62,
  isActive = true,
}: AnimatedViewingDialProps) {
  const reduced = useReducedMotion()

  // Always keep unfilled dark track visible between the leading tip and 12 o'clock
  const targetRatio = Math.min(0.78, Math.max(0.25, fillRatio))
  const activeCount = Math.max(1, Math.round(TOTAL_SEGMENTS * targetRatio))

  const frameReveal = useSharedValue(reduced && isActive ? 1 : 0)
  const progress = useSharedValue(reduced && isActive ? targetRatio : 0)
  const counterProgress = useSharedValue(reduced && isActive ? 1 : 0)
  const counterScale = useSharedValue(1)
  const tipPulse = useSharedValue(1)

  useEffect(() => {
    cancelAnimation(frameReveal)
    cancelAnimation(progress)
    cancelAnimation(counterProgress)
    cancelAnimation(counterScale)
    cancelAnimation(tipPulse)

    if (!isActive) {
      frameReveal.value = 0
      progress.value = 0
      counterProgress.value = 0
      counterScale.value = 1
      tipPulse.value = 1
      return
    }

    if (reduced) {
      frameReveal.value = 1
      progress.value = targetRatio
      counterProgress.value = 1
      counterScale.value = 1
      tipPulse.value = 1
      return
    }

    frameReveal.value = 0
    progress.value = 0
    counterProgress.value = 0
    counterScale.value = 1
    tipPulse.value = 1

    // Beat 1 (0-200ms): Dial frame & inner watch bezel fade/scale in
    frameReveal.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) })

    // Beat 2 (200-1450ms): Clockwise sweep across blocks & active outer rim
    progress.value = withDelay(
      200,
      withTiming(targetRatio, { duration: 1250, easing: SWEEP_EASING }),
    )

    // Beat 3 (200-1350ms): Synced counter + subtle final pop
    counterProgress.value = withDelay(
      200,
      withTiming(1, { duration: 1150, easing: SWEEP_EASING }),
    )
    counterScale.value = withDelay(
      1320,
      withSequence(
        withTiming(1.08, { duration: 110, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) }),
      ),
    )

    // Idle state (after 1450ms): Subtle 2.4s breathing pulse on leading tip block only
    tipPulse.value = withDelay(
      1450,
      withRepeat(withTiming(0.75, { duration: 1200, easing: Easing.inOut(Easing.sin) }), -1, true),
    )

    return () => {
      cancelAnimation(frameReveal)
      cancelAnimation(progress)
      cancelAnimation(counterProgress)
      cancelAnimation(counterScale)
      cancelAnimation(tipPulse)
    }
  }, [isActive, reduced, targetRatio, frameReveal, progress, counterProgress, counterScale, tipPulse])

  const frameAnimStyle = useAnimatedStyle(() => ({
    opacity: frameReveal.value,
    transform: [{ scale: 0.94 + 0.06 * frameReveal.value }],
  }))

  const outerRimProps = useAnimatedProps(() => ({
    strokeDashoffset: OUTER_CIRCUMFERENCE * (1 - progress.value),
    opacity: progress.value > 0.002 ? 1 : 0,
  }))

  const activeSegments = useMemo(() => {
    const span = Math.min(0.045, targetRatio / activeCount)
    const sweepTail = Math.max(0.01, targetRatio - span)
    return Array.from({ length: activeCount }, (_, i) => {
      const seg = ALL_SEGMENTS[i]
      const color = interpolateArcColor(activeCount === 1 ? 0 : i / (activeCount - 1))
      const tStart = activeCount === 1 ? 0 : (i / activeCount) * sweepTail
      return {
        seg,
        color,
        tStart,
        span,
        isTip: i === activeCount - 1,
      }
    })
  }, [activeCount, targetRatio])

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.svgFrame, frameAnimStyle]}>
        <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
          <Defs>
            <LinearGradient id="outerRimGradient" x1="65%" y1="4%" x2="15%" y2="82%">
              <Stop offset="0%" stopColor="#FDE0A6" />
              <Stop offset="45%" stopColor="#F2A65A" />
              <Stop offset="78%" stopColor="#D87E90" />
              <Stop offset="100%" stopColor="#B87CE8" />
            </LinearGradient>
          </Defs>

          {/* Layer 1: Outer hairline rim (inactive track + glowing animated arc) */}
          <Circle
            cx={CENTER}
            cy={CENTER}
            r={OUTER_RIM_R}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={OUTER_RIM_STROKE}
          />
          <AnimatedCircle
            cx={CENTER}
            cy={CENTER}
            r={OUTER_RIM_R}
            fill="none"
            stroke="url(#outerRimGradient)"
            strokeWidth={4.5}
            strokeOpacity={0.22}
            strokeDasharray={[OUTER_CIRCUMFERENCE, OUTER_CIRCUMFERENCE]}
            strokeLinecap="round"
            rotation={-90}
            originX={CENTER}
            originY={CENTER}
            animatedProps={outerRimProps}
          />
          <AnimatedCircle
            cx={CENTER}
            cy={CENTER}
            r={OUTER_RIM_R}
            fill="none"
            stroke="url(#outerRimGradient)"
            strokeWidth={OUTER_RIM_STROKE}
            strokeDasharray={[OUTER_CIRCUMFERENCE, OUTER_CIRCUMFERENCE]}
            strokeLinecap="round"
            rotation={-90}
            originX={CENTER}
            originY={CENTER}
            animatedProps={outerRimProps}
          />

          {/* Layer 2a: Soft outer glow strictly behind active blocks */}
          {activeSegments.map(({ seg, color, tStart, span, isTip }) => (
            <ActiveBlockGlow
              key={`glow-${seg.index}`}
              d={seg.d}
              color={color}
              progress={progress}
              tipPulse={tipPulse}
              tStart={tStart}
              span={span}
              isTip={isTip}
            />
          ))}

          {/* Layer 2b: 36 inactive track blocks + illuminated active sweep blocks */}
          {ALL_SEGMENTS.map((seg) => (
            <Path
              key={`bg-${seg.index}`}
              d={seg.d}
              fill="rgba(255,255,255,0.06)"
            />
          ))}
          {activeSegments.map(({ seg, color, tStart, span, isTip }) => (
            <ActiveBlockFill
              key={`fill-${seg.index}`}
              d={seg.d}
              color={color}
              progress={progress}
              tipPulse={tipPulse}
              tStart={tStart}
              span={span}
              isTip={isTip}
            />
          ))}

          {/* Crisp #0B0B10 center mask so no outer block glow bleeds behind the counter */}
          <Circle cx={CENTER} cy={CENTER} r={INNER_BEZEL_R} fill="#0B0B10" />

          {/* Layer 3: Inner precision watch bezel + 36 inward 4px ticks */}
          <Circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_BEZEL_R}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={1}
          />
          {ALL_SEGMENTS.map((seg) => (
            <Line
              key={`tick-bg-${seg.index}`}
              x1={seg.tickX1}
              y1={seg.tickY1}
              x2={seg.tickX2}
              y2={seg.tickY2}
              stroke="rgba(255,255,255,0.16)"
              strokeWidth={1}
            />
          ))}
          {activeSegments.map(({ seg, color, tStart, span }) => (
            <ActiveBezelTick
              key={`tick-active-${seg.index}`}
              seg={seg}
              color={color}
              progress={progress}
              tStart={tStart}
              span={span}
            />
          ))}
        </Svg>

        {/* Layer 4: Center typography */}
        <AnimatedCenterCounter
          days={days}
          isActive={isActive}
          reduced={reduced}
          counterProgress={counterProgress}
          counterScale={counterScale}
        />
      </Animated.View>
    </View>
  )
})

const styles = StyleSheet.create({
  container: {
    width: SIZE,
    height: SIZE,
    backgroundColor: '#0B0B10',
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  svgFrame: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daysNumber: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 56,
    lineHeight: 58,
    color: '#F6C884',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  daysPrimarySub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12.5,
    lineHeight: 16,
    color: '#CBD5E1',
    marginTop: 2,
  },
  daysSecondarySub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    lineHeight: 15,
    color: '#64748B',
    marginTop: 1,
  },
})

export default AnimatedViewingDial
