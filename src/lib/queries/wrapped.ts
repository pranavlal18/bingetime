// ─── Wrapped — yearly recap stats (get_wrapped_stats RPC, migration 00015) ───

import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { wrappedKeys } from './keys'

// ── Types — mirror the get_wrapped_stats JSON contract field-for-field ──

export interface WrappedTotals {
  episode_count: number
  movie_count: number
  show_count: number
  total_seconds: number
  series_seconds: number
  movie_seconds: number
  active_days: number
  genre_coverage_pct: number
}

export interface WrappedMonthly {
  month: number // 1-12
  seconds: number
  episode_count: number
  movie_count: number
}

export interface WrappedSeries {
  episode_count: number
  show_count: number
  avg_episode_seconds: number
  active_days: number
}

export interface WrappedLongestFilm {
  title: string
  poster_path: string | null
  runtime_seconds: number
  watched_at: string
}

export interface WrappedMovies {
  film_count: number
  avg_runtime_seconds: number
  active_days: number
  longest_film: WrappedLongestFilm | null
}

export interface WrappedTopShow {
  show_id: string
  name: string
  poster_path: string | null
  episodes: number
  seconds: number
}

export interface WrappedGenre {
  genre: string
  seconds: number
  pct: number
}

export interface WrappedBiggestDay {
  date: string
  seconds: number
  episode_count: number
  movie_count: number
}

export interface WrappedWatchBookend {
  date: string
  title: string
}

export interface WrappedPersonaSignals {
  biggest_day: WrappedBiggestDay | null
  busiest_month: number | null
  longest_streak_days: number
  weekend_pct: number | null
  first_watch: WrappedWatchBookend | null
  last_watch: WrappedWatchBookend | null
  timestamps_distinct_ratio: number
}

export interface WrappedStats {
  year: number
  totals: WrappedTotals
  monthly: WrappedMonthly[]
  series: WrappedSeries
  movies: WrappedMovies
  top_shows: WrappedTopShow[]
  genres: WrappedGenre[]
  persona_signals: WrappedPersonaSignals
}

// ── Query ──

async function fetchWrappedStats(userId: string, year: number): Promise<WrappedStats> {
  const { data, error } = await supabase.rpc('get_wrapped_stats', {
    p_user_id: userId,
    p_year: year,
  })

  if (error) throw new Error(error.message)
  return data as WrappedStats
}

export function useWrappedStats(year: number, enabled: boolean = true) {
  const { user } = useAuth()
  return useQuery({
    queryKey: wrappedKeys.year(user?.id ?? '', year),
    queryFn: () => fetchWrappedStats(user?.id ?? '', year),
    staleTime: 1000 * 60 * 5,
    enabled: !!user && enabled,
  })
}
