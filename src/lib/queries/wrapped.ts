// ─── Wrapped — yearly recap stats (get_wrapped_stats RPC, migrations 00015/00016) ───

import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getMovieDetails, getShowBasicDetails } from '@/lib/tmdb'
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

export interface WrappedTopMovie {
  movie_id: string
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
  top_movies?: WrappedTopMovie[]
  genres: WrappedGenre[]
  persona_signals: WrappedPersonaSignals
}

// ── Client-side enrichment for top_movies + TMDb genre fallback ──

async function fetchTopMoviesForYear(
  userId: string,
  startIso: string,
  endIso: string,
): Promise<WrappedTopMovie[]> {
  const { data, error } = await supabase
    .from('user_movies')
    .select('movie_id, watched_at, movies!inner(id, tmdb_id, title, poster_path, runtime)')
    .eq('user_id', userId)
    .eq('watched', true)
    .eq('is_watchlist', true)
    .not('movies.tmdb_id', 'is', null)
    .gte('watched_at', startIso)
    .lt('watched_at', endIso)

  if (error || !data) return []

  return data
    .map((row: any) => {
      const m = Array.isArray(row.movies) ? row.movies[0] : row.movies
      if (!m) return null
      return {
        movie_id: String(row.movie_id ?? m.id),
        title: String(m.title ?? ''),
        poster_path: m.poster_path ?? null,
        runtime_seconds: Number(m.runtime ?? 7200),
        watched_at: String(row.watched_at ?? ''),
      }
    })
    .filter((item): item is WrappedTopMovie => item !== null)
    .sort((a, b) => b.runtime_seconds - a.runtime_seconds)
    .slice(0, 5)
}

async function fetchAllWatchedEpisodesInYear(
  userId: string,
  startIso: string,
  endIso: string,
) {
  const PAGE = 1000
  const all: any[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase
      .from('user_episodes')
      .select('show_id, shows!inner(id, tmdb_id, average_runtime, genres)')
      .eq('user_id', userId)
      .eq('watched', true)
      .not('shows.tmdb_id', 'is', null)
      .gte('watched_at', startIso)
      .lt('watched_at', endIso)
      .range(from, from + PAGE - 1)

    if (error || !data || data.length === 0) break
    all.push(...data)
    if (data.length < PAGE) break
    from += PAGE
  }
  return all
}

async function enrichGenresFromTmdb(
  userId: string,
  startIso: string,
  endIso: string,
  totalSeconds: number,
): Promise<{ genres: WrappedGenre[]; coveragePct: number } | null> {
  if (totalSeconds <= 0) return null

  const [{ data: libShows, error: libShowsErr }, epRows, { data: movRows }] = await Promise.all([
    supabase
      .from('user_shows')
      .select('show_id')
      .eq('user_id', userId)
      .eq('is_watchlist', true),
    fetchAllWatchedEpisodesInYear(userId, startIso, endIso),
    supabase
      .from('user_movies')
      .select('movie_id, movies!inner(id, tmdb_id, runtime, genres)')
      .eq('user_id', userId)
      .eq('watched', true)
      .eq('is_watchlist', true)
      .not('movies.tmdb_id', 'is', null)
      .gte('watched_at', startIso)
      .lt('watched_at', endIso),
  ])

  const libraryShowIds = new Set((libShows ?? []).map((r: any) => String(r.show_id)))

  type MediaEntry = {
    key: string
    kind: 'tv' | 'movie'
    tmdbId: number | null
    seconds: number
    genres: string[]
  }

  const byItem = new Map<string, MediaEntry>()

  for (const row of epRows) {
    if (!libShowsErr && !libraryShowIds.has(String(row.show_id))) continue
    const s = Array.isArray(row.shows) ? row.shows[0] : row.shows
    if (!s) continue
    const key = `tv:${s.id}`
    const secs = Number(s.average_runtime ?? 2520)
    const existing = byItem.get(key)
    if (existing) {
      existing.seconds += secs
    } else {
      byItem.set(key, {
        key,
        kind: 'tv',
        tmdbId: s.tmdb_id ?? null,
        seconds: secs,
        genres: Array.isArray(s.genres) ? s.genres : [],
      })
    }
  }

  for (const row of movRows ?? []) {
    const m = Array.isArray((row as any).movies) ? (row as any).movies[0] : (row as any).movies
    if (!m) continue
    const key = `movie:${m.id}`
    const secs = Number(m.runtime ?? 7200)
    const existing = byItem.get(key)
    if (existing) {
      existing.seconds += secs
    } else {
      byItem.set(key, {
        key,
        kind: 'movie',
        tmdbId: m.tmdb_id ?? null,
        seconds: secs,
        genres: Array.isArray(m.genres) ? m.genres : [],
      })
    }
  }

  const entries = Array.from(byItem.values()).sort((a, b) => b.seconds - a.seconds)
  const missingTmdb = entries.filter((e) => e.genres.length === 0 && e.tmdbId).slice(0, 15)

  if (missingTmdb.length > 0) {
    await Promise.allSettled(
      missingTmdb.map(async (entry) => {
        if (!entry.tmdbId) return
        const details =
          entry.kind === 'tv'
            ? await getShowBasicDetails(entry.tmdbId)
            : await getMovieDetails(entry.tmdbId)
        if (details?.genres?.length) {
          entry.genres = details.genres.map((g) => g.name)
        }
      }),
    )
  }

  const genreMap = new Map<string, number>()
  let coveredSeconds = 0

  for (const entry of entries) {
    if (entry.genres.length === 0) continue
    coveredSeconds += entry.seconds
    // Split watch seconds evenly across the title's genres so shares sum <= 100%
    const perGenre = entry.seconds / entry.genres.length
    for (const g of entry.genres) {
      genreMap.set(g, (genreMap.get(g) ?? 0) + perGenre)
    }
  }

  if (genreMap.size === 0) return null

  const genres: WrappedGenre[] = Array.from(genreMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([genre, rawSeconds]) => {
      const seconds = Math.round(rawSeconds)
      return {
        genre,
        seconds,
        pct: Math.round((1000 * seconds) / totalSeconds) / 10,
      }
    })

  return {
    genres,
    coveragePct: Math.round((100 * coveredSeconds) / totalSeconds),
  }
}

// ── Query ──

async function fetchWrappedStats(userId: string, year: number): Promise<WrappedStats> {
  const { data, error } = await supabase.rpc('get_wrapped_stats', {
    p_user_id: userId,
    p_year: year,
  })

  if (error) throw new Error(error.message)
  const stats = data as WrappedStats
  if (!stats || stats.totals.total_seconds <= 0) return stats

  const startIso = `${year}-01-01T00:00:00.000Z`
  const endIso = `${year + 1}-01-01T00:00:00.000Z`

  const pctSum = stats.genres.reduce((acc, g) => acc + g.pct, 0)
  const needMovies = stats.totals.movie_count > 0 && (!stats.top_movies || stats.top_movies.length === 0)
  // Recompute weighted genres if missing, low coverage, or double-counted (>100% sum from older RPC)
  const needGenres = stats.genres.length === 0 || stats.totals.genre_coverage_pct < 30 || pctSum > 100.5

  const [topMovies, enrichedGenres] = await Promise.all([
    needMovies ? fetchTopMoviesForYear(userId, startIso, endIso).catch(() => []) : Promise.resolve(undefined),
    needGenres
      ? enrichGenresFromTmdb(userId, startIso, endIso, stats.totals.total_seconds).catch(() => null)
      : Promise.resolve(null),
  ])

  return {
    ...stats,
    top_movies: topMovies ?? stats.top_movies,
    genres: enrichedGenres && enrichedGenres.genres.length > 0 ? enrichedGenres.genres : stats.genres,
    totals: enrichedGenres
      ? { ...stats.totals, genre_coverage_pct: Math.max(stats.totals.genre_coverage_pct, enrichedGenres.coveragePct) }
      : stats.totals,
  }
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
