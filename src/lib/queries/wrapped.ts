// ─── Wrapped — yearly recap stats (get_wrapped_stats RPC, migrations 00015/00016) ───

import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  getMovieDetails,
  getMovieWatchProvidersForTitle,
  getShowBasicDetails,
  normalizePlatformName,
  pickFlatrateProviderName,
} from '@/lib/tmdb'
import { useAuth } from '@/contexts/AuthContext'
import { wrappedKeys } from './keys'
import { fetchAllPages } from '@/lib/paginate'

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

export interface WrappedTheaterMovie {
  movie_id: string
  title: string
  poster_path: string | null
  runtime_seconds: number
  watched_at: string
  is_favorited: boolean
}

export interface WrappedMovies {
  film_count: number
  avg_runtime_seconds: number
  active_days: number
  theater_count?: number
  theater_seconds?: number
  ott_count?: number
  home_count?: number
  not_theater_count?: number
  theater_pct?: number
  theater_movies?: WrappedTheaterMovie[]
  theater_favorites?: WrappedTheaterMovie[]
  longest_film: WrappedLongestFilm | null
}

export interface WrappedPlatform {
  platform: string
  seconds: number
  show_seconds: number
  movie_seconds: number
  show_count: number
  movie_count: number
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
  platforms?: WrappedPlatform[]
  persona_signals: WrappedPersonaSignals
}

// ── Client-side enrichment for top_movies + TMDb genre fallback ──

async function fetchTopMoviesForYear(
  userId: string,
  startIso: string,
  endIso: string,
): Promise<WrappedTopMovie[]> {
  let data: any[]
  try {
    data = await fetchAllPages(
      (from, to) =>
        supabase
          .from('user_movies')
          .select('movie_id, watched_at, movies!inner(id, tmdb_id, title, poster_path, runtime)')
          .eq('user_id', userId)
          .eq('watched', true)
          .eq('is_watchlist', true)
          .not('movies.tmdb_id', 'is', null)
          .gte('watched_at', startIso)
          .lt('watched_at', endIso)
          .order('movie_id', { ascending: true }) // stable paging
          .range(from, to),
      'wrapped top movies'
    )
  } catch {
    return []
  }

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
): Promise<any[]> {
  // Shared paginator (src/lib/paginate.ts). The old inline loop paged an
  // UNORDERED query, so rows could repeat or vanish between pages; the uuid PK
  // makes the pages deterministic.
  return fetchAllPages(
    (from, to) =>
      supabase
        .from('user_episodes')
        .select('watched_at, show_id, shows!inner(id, tmdb_id, average_runtime, genres)')
        .eq('user_id', userId)
        .eq('watched', true)
        .not('shows.tmdb_id', 'is', null)
        .gte('watched_at', startIso)
        .lt('watched_at', endIso)
        .order('id', { ascending: true }) // stable paging
        .range(from, to),
    'wrapped year episodes'
  )
}

async function enrichGenresFromTmdb(
  userId: string,
  startIso: string,
  endIso: string,
  totalSeconds: number,
): Promise<{ genres: WrappedGenre[]; coveragePct: number } | null> {
  if (totalSeconds <= 0) return null

  const libShowsPromise = fetchAllPages(
    (from, to) =>
      supabase
        .from('user_shows')
        .select('show_id')
        .eq('user_id', userId)
        .eq('is_watchlist', true)
        .order('show_id', { ascending: true }) // stable paging
        .range(from, to),
    'wrapped library shows'
  ).then(
    (rows) => ({ rows, failed: false }),
    // A failed library lookup degrades to "no library filter" (see below)
    () => ({ rows: [] as Array<{ show_id: string }>, failed: true })
  )

  const [libShowsRes, epRows, movRows] = await Promise.all([
    libShowsPromise,
    fetchAllWatchedEpisodesInYear(userId, startIso, endIso),
    fetchAllPages(
      (from, to) =>
        supabase
          .from('user_movies')
          .select('movie_id, movies!inner(id, tmdb_id, runtime, genres)')
          .eq('user_id', userId)
          .eq('watched', true)
          .eq('is_watchlist', true)
          .not('movies.tmdb_id', 'is', null)
          .gte('watched_at', startIso)
          .lt('watched_at', endIso)
          .order('movie_id', { ascending: true }) // stable paging
          .range(from, to),
      'wrapped genres movies'
    ).catch(() => [] as any[]),
  ])

  const libShowsErr = libShowsRes.failed
  const libShows = libShowsRes.rows

  const libraryShowIds = new Set(libShows.map((r) => String(r.show_id)))

  type MediaEntry = {
    id: string
    key: string
    kind: 'tv' | 'movie'
    tmdbId: number | null
    seconds: number
    genres: string[]
  }

  const sanitizeGenreNames = (raw: unknown): string[] =>
    Array.isArray(raw)
      ? raw.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
      : []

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
        id: String(s.id),
        key,
        kind: 'tv',
        tmdbId: s.tmdb_id ?? null,
        seconds: secs,
        genres: sanitizeGenreNames(s.genres),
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
        id: String(m.id),
        key,
        kind: 'movie',
        tmdbId: m.tmdb_id ?? null,
        seconds: secs,
        genres: sanitizeGenreNames(m.genres),
      })
    }
  }

  const entries = Array.from(byItem.values()).sort((a, b) => b.seconds - a.seconds)
  const missingTmdb = entries.filter((e) => e.genres.length === 0 && e.tmdbId).slice(0, 12)

  if (missingTmdb.length > 0) {
    // Soft deadline around the TMDb fan-out so any completed or cached titles
    // still contribute even if a tail request is slow.
    await withSoftTimeout(
      Promise.allSettled(
        missingTmdb.map(async (entry) => {
          if (!entry.tmdbId) return
          const details =
            entry.kind === 'tv'
              ? await getShowBasicDetails(entry.tmdbId)
              : await getMovieDetails(entry.tmdbId)
          const fetched = details?.genres?.map((g) => g.name).filter((n) => n.trim().length > 0) ?? []
          if (fetched.length > 0) {
            entry.genres = fetched
            supabase
              .from(entry.kind === 'tv' ? 'shows' : 'movies')
              .update({ genres: fetched })
              .eq('id', entry.id)
              .not('tmdb_id', 'is', null)
              .then(() => undefined, () => undefined)
          }
        }),
      ),
      6000,
      [],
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

// ── Client-side fallback enrichment for OTT platforms (when DB lacks primary_network) ──

async function enrichPlatformsFromTmdb(
  userId: string,
  startIso: string,
  endIso: string,
): Promise<WrappedPlatform[]> {
  const libShowsPromise = fetchAllPages(
    (from, to) =>
      supabase
        .from('user_shows')
        .select('show_id')
        .eq('user_id', userId)
        .eq('is_watchlist', true)
        .order('show_id', { ascending: true }) // stable paging
        .range(from, to),
    'wrapped library shows'
  ).then(
    (rows) => ({ rows, failed: false }),
    () => ({ rows: [] as Array<{ show_id: string }>, failed: true })
  )

  const [libShowsRes, epRows, movieRows] = await Promise.all([
    libShowsPromise,
    fetchAllWatchedEpisodesInYear(userId, startIso, endIso),
    fetchAllPages(
      (from, to) =>
        supabase
          .from('user_movies')
          .select('movie_id, watch_medium, ott_platform, movies!inner(id, tmdb_id, runtime)')
          .eq('user_id', userId)
          .eq('watched', true)
          .eq('is_watchlist', true)
          .not('movies.tmdb_id', 'is', null)
          .gte('watched_at', startIso)
          .lt('watched_at', endIso)
          .order('movie_id', { ascending: true }) // stable paging
          .range(from, to),
      'wrapped platform movies'
    ).catch(() => [] as any[]),
  ])

  const libShowsErr = libShowsRes.failed
  const libShows = libShowsRes.rows

  const libraryShowIds = new Set(libShows.map((r) => String(r.show_id)))

  type ShowBucket = { id: string; tmdbId: number | null; secs: number; platform: string | null }
  const showBuckets = new Map<string, ShowBucket>()
  for (const row of epRows) {
    if (!libShowsErr && !libraryShowIds.has(String(row.show_id))) continue
    const s = Array.isArray(row.shows) ? row.shows[0] : row.shows
    if (!s?.id) continue
    const secs = Number(s.average_runtime ?? 2520)
    const cur = showBuckets.get(String(s.id))
    if (cur) cur.secs += secs
    else {
      showBuckets.set(String(s.id), {
        id: String(s.id),
        tmdbId: s.tmdb_id ?? null,
        secs,
        platform: normalizePlatformName(s.primary_network),
      })
    }
  }

  const topShows = Array.from(showBuckets.values())
    .sort((a, b) => b.secs - a.secs)
    .slice(0, 8)

  await Promise.allSettled(
    topShows
      .filter((s) => !s.platform && s.tmdbId)
      .map(async (entry) => {
        const details = await getShowBasicDetails(entry.tmdbId!)
        const net = normalizePlatformName(details?.networks?.[0]?.name)
        if (net) {
          entry.platform = net
          supabase
            .from('shows')
            .update({ primary_network: net })
            .eq('id', entry.id)
            .not('tmdb_id', 'is', null)
            .then(() => undefined, () => undefined)
        }
      })
  )

  const ottMovies: Array<{ id: string; tmdbId: number | null; secs: number; platform: string | null }> = []
  for (const row of movieRows as any[]) {
    if (row.watch_medium !== 'ott' && !row.ott_platform) continue
    const m = Array.isArray(row.movies) ? row.movies[0] : row.movies
    if (!m?.id) continue
    ottMovies.push({
      id: String(m.id),
      tmdbId: m.tmdb_id ?? null,
      secs: Number(m.runtime ?? 7200),
      platform: normalizePlatformName(row.ott_platform),
    })
  }

  await Promise.allSettled(
    ottMovies
      .filter((m) => !m.platform && m.tmdbId)
      .slice(0, 6)
      .map(async (entry) => {
        const wp = await getMovieWatchProvidersForTitle(entry.tmdbId!)
        const name = pickFlatrateProviderName(wp)
        if (name) entry.platform = name
      })
  )

  const agg = new Map<string, WrappedPlatform>()
  const ensure = (platform: string) => {
    let row = agg.get(platform)
    if (!row) {
      row = { platform, seconds: 0, show_seconds: 0, movie_seconds: 0, show_count: 0, movie_count: 0 }
      agg.set(platform, row)
    }
    return row
  }

  for (const s of topShows) {
    if (!s.platform) continue
    const p = ensure(s.platform)
    p.show_seconds += s.secs
    p.seconds += s.secs
    p.show_count += 1
  }

  for (const m of ottMovies) {
    if (!m.platform) continue
    const p = ensure(m.platform)
    p.movie_seconds += m.secs
    p.seconds += m.secs
    p.movie_count += 1
  }

  return Array.from(agg.values()).sort((a, b) => b.seconds - a.seconds).slice(0, 6)
}

async function resolveReliableBiggestDay(
  userId: string,
  startIso: string,
  endIso: string,
): Promise<WrappedBiggestDay | null> {
  const [epRows, movRows] = await Promise.all([
    fetchAllWatchedEpisodesInYear(userId, startIso, endIso),
    fetchAllPages(
      (from, to) =>
        supabase
          .from('user_movies')
          .select('watched_at, movies!inner(runtime)')
          .eq('user_id', userId)
          .eq('watched', true)
          .eq('is_watchlist', true)
          .not('watched_at', 'is', null)
          .gte('watched_at', startIso)
          .lt('watched_at', endIso)
          .order('movie_id', { ascending: true }) // stable paging
          .range(from, to),
      'wrapped biggest day movies'
    ).catch(() => [] as any[]),
  ])

  const dayMap = new Map<
    string,
    { seconds: number; episode_count: number; movie_count: number; items: number; minutes: Set<string> }
  >()
  const record = (watchedAt: string | null | undefined, secs: number, kind: 'episode' | 'movie') => {
    if (!watchedAt) return
    const day = watchedAt.slice(0, 10)
    if (day.length !== 10) return
    let entry = dayMap.get(day)
    if (!entry) {
      entry = { seconds: 0, episode_count: 0, movie_count: 0, items: 0, minutes: new Set() }
      dayMap.set(day, entry)
    }
    entry.seconds += secs
    entry.items += 1
    entry.minutes.add(watchedAt.slice(0, 16))
    if (kind === 'episode') entry.episode_count += 1
    else entry.movie_count += 1
  }

  for (const row of epRows) {
    const s = Array.isArray(row.shows) ? row.shows[0] : row.shows
    record(row.watched_at, Number(s?.average_runtime ?? 2520), 'episode')
  }
  for (const row of (movRows ?? []) as any[]) {
    const m = Array.isArray(row.movies) ? row.movies[0] : row.movies
    record(row.watched_at, Number(m?.runtime ?? 7200), 'movie')
  }

  let best: WrappedBiggestDay | null = null
  for (const [date, d] of dayMap.entries()) {
    if (d.seconds > 86400) continue
    if (d.items >= 8 && d.minutes.size <= 2 && d.seconds > 21600) continue
    if (!best || d.seconds > best.seconds) {
      best = { date, seconds: d.seconds, episode_count: d.episode_count, movie_count: d.movie_count }
    }
  }
  return best
}

function withSoftTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms)
    promise
      .then((val) => {
        clearTimeout(timer)
        resolve(val)
      })
      .catch(() => {
        clearTimeout(timer)
        resolve(fallback)
      })
  })
}

// ── Query ──

async function fetchWrappedStats(
  userId: string,
  year: number,
  enrich: boolean = true,
): Promise<WrappedStats> {
  const { data, error } = await supabase.rpc('get_wrapped_stats', {
    p_user_id: userId,
    p_year: year,
  })

  if (error) throw new Error(error.message)
  const stats = data as WrappedStats
  if (!stats || stats.totals.total_seconds <= 0) return stats

  // Profile promo banner only needs totals + top_shows; skip heavy TMDb fan-out unless requested
  if (!enrich) return stats

  const startIso = `${year}-01-01T00:00:00.000Z`
  const endIso = `${year + 1}-01-01T00:00:00.000Z`

  const safeRpcGenres = (stats.genres ?? []).filter((g) => Boolean(g?.genre?.trim()))
  const pctSum = safeRpcGenres.reduce((acc, g) => acc + g.pct, 0)
  const needMovies = stats.totals.movie_count > 0 && (!stats.top_movies || stats.top_movies.length === 0)
  // Recompute weighted genres if missing, low coverage, or double-counted (>100% sum from older RPC)
  const needGenres = safeRpcGenres.length === 0 || stats.totals.genre_coverage_pct < 30 || pctSum > 100.5
  const needPlatforms = !stats.platforms || stats.platforms.length === 0
  const needBiggestDayFix =
    !!stats.persona_signals.biggest_day && stats.persona_signals.biggest_day.seconds > 86400

  const [topMovies, enrichedGenres, enrichedPlatforms, reliableBiggestDay] = await Promise.all([
    needMovies ? fetchTopMoviesForYear(userId, startIso, endIso).catch(() => []) : Promise.resolve(undefined),
    needGenres
      ? withSoftTimeout(
          enrichGenresFromTmdb(userId, startIso, endIso, stats.totals.total_seconds),
          10000,
          null,
        )
      : Promise.resolve(null),
    needPlatforms
      ? withSoftTimeout(enrichPlatformsFromTmdb(userId, startIso, endIso), 8000, [] as WrappedPlatform[])
      : Promise.resolve(undefined),
    needBiggestDayFix ? resolveReliableBiggestDay(userId, startIso, endIso).catch(() => null) : Promise.resolve(undefined),
  ])

  return {
    ...stats,
    top_movies: topMovies ?? stats.top_movies,
    platforms: enrichedPlatforms && enrichedPlatforms.length > 0 ? enrichedPlatforms : stats.platforms,
    genres: enrichedGenres && enrichedGenres.genres.length > 0 ? enrichedGenres.genres : safeRpcGenres,
    totals: enrichedGenres
      ? { ...stats.totals, genre_coverage_pct: Math.max(stats.totals.genre_coverage_pct, enrichedGenres.coveragePct) }
      : stats.totals,
    persona_signals:
      needBiggestDayFix
        ? { ...stats.persona_signals, biggest_day: reliableBiggestDay ?? null }
        : stats.persona_signals,
  }
}

export function useWrappedStats(
  year: number,
  enabled: boolean = true,
  options?: { enrich?: boolean },
) {
  const { user } = useAuth()
  const enrich = options?.enrich ?? true
  return useQuery({
    queryKey: [...wrappedKeys.year(user?.id ?? '', year), enrich ? 'full-v2' : 'lite'] as const,
    queryFn: () => fetchWrappedStats(user?.id ?? '', year, enrich),
    enabled: !!user && enabled,
    staleTime: (query) => {
      const cached = query.state.data
      if (enrich && cached && cached.totals.total_seconds > 0 && cached.genres.length === 0) {
        return 0
      }
      return 1000 * 60 * 60
    },
    gcTime: 1000 * 60 * 60 * 24,
  })
}
