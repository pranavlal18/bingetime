// ─── Wrapped motion tokens + reduced-motion hook ───
// Timings pinned by the motion storyboard (figcraft-wrapped-motion.png).

import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'
import type { SlideKind } from '@/lib/wrapped/logic'

export const MOTION = {
  splash: 900,
  countUp: 900,
  bars: 700,
  enter: 250,
  stagger: 60,
} as const

/** Shared spring physics (Reanimated configs) — one rhythm for every card. */
export const SPRINGS = {
  snappy: { stiffness: 380, damping: 30, mass: 0.8 },
  bouncy: { stiffness: 260, damping: 18, mass: 1 },
  smooth: { stiffness: 200, damping: 28, mass: 1.1 },
} as const

/** Auto-advance dwell per slide in ms (0 = waits for the user). */
export const SLIDE_DURATIONS: Record<SlideKind, number> = {
  intro: 0,
  time: 6500,
  yearOverYear: 6500,
  series: 6500,
  movies: 6500,
  topSeries: 7500,
  yearSpecial: 6500,
  genres: 6500,
  persona: 7000,
  finale: 0,
}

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
