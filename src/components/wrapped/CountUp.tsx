// ─── CountUp — isolated count-up text ───
// Tick state lives inside this component only, so the deck never
// re-renders per frame. (useAnimatedProps text is not typed in the
// installed Reanimated version — this is the plan's fallback path.)

import { memo, useEffect, useState, type ReactNode } from 'react'
import { Text, type StyleProp, type TextStyle } from 'react-native'
import { MOTION, useReducedMotion } from './motion'

interface CountUpProps {
  value: number
  format: (n: number) => string
  durationMs?: number
  style?: StyleProp<TextStyle>
  render?: (formatted: string) => ReactNode
  active?: boolean
}

const CountUp = memo(function CountUp({
  value,
  format,
  durationMs = MOTION.countUp,
  style,
  render,
  active = true,
}: CountUpProps) {
  const reduced = useReducedMotion()
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    if (!active) return
    if (reduced) {
      setDisplay(value)
      return
    }
    setDisplay(0)
    let raf = 0
    const start = Date.now()
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / durationMs)
      const eased = 1 - Math.pow(1 - t, 3) // easeOutCubic
      setDisplay(Math.round(value * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, durationMs, reduced, active])

  const formatted = format(display)
  if (render) return <>{render(formatted)}</>
  return <Text style={style}>{formatted}</Text>
})

export default CountUp
