// ─── Wrapped pure logic — year, formatting, persona, slide builder ───
// No React imports; safe to unit-trace with plain fixtures.

import type { WrappedStats } from '../queries/wrapped'
import { themes } from '../../themes'
import type { ThemeKey } from '@/types'

// ── Year ──

/**
 * December drop: during December the wrapped year is the current
 * (in-progress) year; Jan–Nov it is the last completed year. The same
 * year stays wrapped through January, when its numbers complete.
 */
export function wrappedYearFor(now: Date = new Date()): number {
  return now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1
}

/** Promo card is featured in December (current-year drop) and January (completed year). */
export function isWrappedFeatured(now: Date = new Date()): boolean {
  const month = now.getMonth()
  return month === 11 || month === 0
}

// ── Formatting ──

export function formatDuration(seconds: number): {
  hours: number
  minutes: number
  totalMinutes: number
  label: string
} {
  const totalMinutes = Math.round(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return { hours, minutes, totalMinutes, label: `${hours}h ${minutes}m` }
}

export function formatMinutes(totalMinutes: number): string {
  return totalMinutes.toLocaleString('en-US')
}

// ── Yearly novelty selectors (anchored 2026 = index 0) ──

function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m
}

/** Wrapped skin theme for a wrapped year, rotating through the app themes. */
export function themeKeyForWrappedYear(year: number): ThemeKey {
  return themes[positiveMod(year - 2026, themes.length)].key
}

export type SplashVariant = 'cascade' | 'filmStrip' | 'fan'

export function splashVariantForYear(year: number): SplashVariant {
  const variants: SplashVariant[] = ['cascade', 'filmStrip', 'fan']
  return variants[positiveMod(year - 2026, variants.length)]
}

export type YearSpecialKind = 'bookends' | 'marathonMap'

export function specialKindForYear(year: number): YearSpecialKind {
  const kinds: YearSpecialKind[] = ['bookends', 'marathonMap']
  return kinds[positiveMod(year - 2026, kinds.length)]
}

// ── Year over year ──

export interface YearMetricDelta {
  currentSeconds: number
  previousSeconds: number
  deltaSeconds: number
  pct: number | null
  isNew: boolean
  useAbsolute: boolean
}

export interface YearOverYear {
  prevYear: number
  total: YearMetricDelta
  series: YearMetricDelta
  movies: YearMetricDelta
}

function metricDelta(currentSeconds: number, previousSeconds: number): YearMetricDelta {
  const isNew = previousSeconds === 0 && currentSeconds > 0
  const useAbsolute = previousSeconds > 0 && previousSeconds < 3600
  return {
    currentSeconds,
    previousSeconds,
    deltaSeconds: currentSeconds - previousSeconds,
    pct:
      previousSeconds >= 3600
        ? Math.round(((currentSeconds - previousSeconds) / previousSeconds) * 100)
        : null,
    isNew,
    useAbsolute,
  }
}

export function getYearOverYear(
  current: WrappedStats,
  previous: WrappedStats | null | undefined,
): YearOverYear | null {
  if (!previous || previous.totals.total_seconds <= 0) return null
  return {
    prevYear: current.year - 1,
    total: metricDelta(current.totals.total_seconds, previous.totals.total_seconds),
    series: metricDelta(current.totals.series_seconds, previous.totals.series_seconds),
    movies: metricDelta(current.totals.movie_seconds, previous.totals.movie_seconds),
  }
}

// ── Persona ──

export type PersonaIcon =
  | 'flash'
  | 'sunny-outline'
  | 'film-outline'
  | 'calendar-outline'
  | 'compass-outline'
  | 'heart-outline'

export interface PersonaResult {
  title: string
  proof: string
  icon: PersonaIcon
}

export function getPersona(stats: WrappedStats): PersonaResult {
  const { totals, persona_signals: signals } = stats
  // Bulk-imported histories often share one timestamp per episode, which
  // inflates streak/weekend signals — skip those rules when unreliable.
  const signalsReliable = signals.timestamps_distinct_ratio >= 0.5

  if (signalsReliable && signals.biggest_day && signals.biggest_day.seconds >= 8 * 3600) {
    return {
      title: 'The Marathoner',
      proof: `One day held ${formatDuration(signals.biggest_day.seconds).label}`,
      icon: 'flash',
    }
  }

  if (signalsReliable && signals.weekend_pct !== null && signals.weekend_pct >= 65) {
    return {
      title: 'The Weekend Lounger',
      proof: `${signals.weekend_pct}% of your hours landed on weekends`,
      icon: 'sunny-outline',
    }
  }

  if (totals.total_seconds > 0 && totals.movie_seconds / totals.total_seconds >= 0.6) {
    return {
      title: 'The Cinema Devotee',
      proof: `${formatDuration(totals.movie_seconds).label} went to films`,
      icon: 'film-outline',
    }
  }

  if (signalsReliable && signals.longest_streak_days >= 14) {
    return {
      title: 'The Steady Streamer',
      proof: `${signals.longest_streak_days}-day streak`,
      icon: 'calendar-outline',
    }
  }

  if (totals.show_count >= 30) {
    return {
      title: 'The Explorer',
      proof: `${totals.show_count} different shows`,
      icon: 'compass-outline',
    }
  }

  const topGenre = stats.genres[0]
  if (topGenre) {
    return {
      title: `Certified ${topGenre.genre} Lover`,
      proof: `${topGenre.pct}% of your hours were ${topGenre.genre}`,
      icon: 'heart-outline',
    }
  }

  return {
    title: 'The Quiet Watcher',
    proof: `${formatDuration(totals.total_seconds).label} quietly accumulated`,
    icon: 'heart-outline',
  }
}

// ── Slides ──

export type SlideKind =
  | 'intro'
  | 'time'
  | 'yearOverYear'
  | 'series'
  | 'movies'
  | 'topSeries'
  | 'yearSpecial'
  | 'genres'
  | 'persona'
  | 'finale'

function hasSpecialData(stats: WrappedStats): boolean {
  const signals = stats.persona_signals
  if (specialKindForYear(stats.year) === 'bookends') {
    return signals.first_watch !== null && signals.last_watch !== null
  }
  return stats.monthly.some((m) => m.seconds > 0)
}

export function buildSlides(
  stats: WrappedStats,
  prevStats?: WrappedStats | null,
): SlideKind[] {
  const { totals, persona_signals: signals } = stats
  const slides: SlideKind[] = ['intro']

  if (totals.total_seconds > 0) slides.push('time')
  if (getYearOverYear(stats, prevStats) !== null) slides.push('yearOverYear')
  if (totals.episode_count > 0) slides.push('series')
  if (totals.movie_count > 0) slides.push('movies')
  if (stats.top_shows.length > 0) slides.push('topSeries')
  if (hasSpecialData(stats)) slides.push('yearSpecial')
  if (stats.genres.length > 0 && totals.genre_coverage_pct >= 30) slides.push('genres')
  if (signals.biggest_day !== null || signals.longest_streak_days > 0) slides.push('persona')

  slides.push('finale')
  return slides
}
