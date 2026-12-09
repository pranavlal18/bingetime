// ─── Wrapped motion tokens + reduced-motion hook ───
// Timings pinned by the motion storyboard (figcraft-wrapped-motion.png).

import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

export const MOTION = {
  splash: 900,
  countUp: 900,
  bars: 700,
  enter: 250,
  stagger: 60,
} as const

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    let cancelled = false
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (!cancelled) setReduced(v)
      })
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced)
    return () => {
      cancelled = true
      sub.remove()
    }
  }, [])

  return reduced
}
