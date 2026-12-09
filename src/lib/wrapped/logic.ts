// ─── Wrapped pure logic — year, formatting, persona, slide builder ───
// No React imports; safe to unit-trace with plain fixtures.

import type { WrappedStats } from '../queries/wrapped'

// ── Year ──

/** Most recent completed calendar year (Wrapped drops Jan 1 for last year). */
export function wrappedYearFor(now: Date = new Date()): number {
  return now.getFullYear() - 1
}

/** Promo card is featured throughout January, then becomes an archive link. */
export function isWrappedFeatured(now: Date = new Date()): boolean {
  return now.getMonth() === 0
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
  | 'series'
  | 'movies'
  | 'topSeries'
  | 'genres'
  | 'persona'
  | 'finale'

export function buildSlides(stats: WrappedStats): SlideKind[] {
  const { totals, persona_signals: signals } = stats
  const slides: SlideKind[] = ['intro']

  if (totals.total_seconds > 0) slides.push('time')
  if (totals.episode_count > 0) slides.push('series')
  if (totals.movie_count > 0) slides.push('movies')
  if (stats.top_shows.length > 0) slides.push('topSeries')
  if (stats.genres.length > 0 && totals.genre_coverage_pct >= 30) slides.push('genres')
  if (signals.biggest_day !== null || signals.longest_streak_days > 0) slides.push('persona')

  slides.push('finale')
  return slides
}
