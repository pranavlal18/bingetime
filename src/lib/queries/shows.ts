// ─── Shows Tab — React Query hooks ───

import { useQuery, useMutation, useQueryClient, QueryClient } from '@tanstack/react-query'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import { supabase } from '@/lib/supabase'
import { getImageUrl, getShowBasicDetails } from '@/lib/tmdb'
import { useAuth } from '@/contexts/AuthContext'
import { showKeys, episodeKeys, profileKeys } from './keys'
import { fetchAllPages } from '@/lib/paginate'
import { upcomingKeys } from './upcoming'
import { type ShowWithUserData, type NextAirEpisode, type Show } from '@/types'
import Toast from 'react-native-toast-message'

export type { ShowWithUserData, NextAirEpisode }

function mapRow(row: any): ShowWithUserData {
  // PostgREST returns to-many relationships as arrays, even with !inner
  const usRaw = row.user_shows
  const us = Array.isArray(usRaw) ? (usRaw[0] ?? {}) : (usRaw ?? {})
  return {
    id: row.id,
    tmdb_id: row.tmdb_id,
    tvdb_id: row.tvdb_id,
    name: row.name,
    status: row.status,
    poster_path: row.poster_path,
    total_episodes: row.total_episodes,
    last_air_date: row.last_air_date,
    average_runtime: row.average_runtime ?? null,
    genres: row.genres ?? null,
    // User show data
    episodes_seen: us.episodes_seen ?? 0,
    is_following: us.is_following ?? true,
    is_favorited: us.is_favorited ?? false,
    is_watchlist: us.is_watchlist ?? false,
    stopped_at: us.stopped_at ?? null,
    last_watched_episode_data: us.last_watched_episode_data ?? null,
    created_at: us.created_at ?? null,
    next_air_episode: null, // Enriched later in fetchShows
  }
}

// Columns for every library-shaped read (active and stopped). Kept in one
// place so fetchShows and fetchStoppedShows cannot drift apart.
const LIBRARY_SELECT = `
  episodes_seen,
  is_favorited,
  is_following,
  is_watchlist,
  stopped_at,
  last_watched_episode_data,
  created_at,
  shows!inner(
    id,
    tmdb_id,
    tvdb_id,
    name,
    status,
    poster_path,
    total_episodes,
    last_air_date,
    average_runtime,
    genres
  )
`

/** Map a user_shows row joined with shows!inner into the list shape. */
function mapUserShowRow(row: any): ShowWithUserData {
  const show = Array.isArray(row.shows) ? row.shows[0] : row.shows
  return {
    id: show.id,
    tmdb_id: show.tmdb_id,
    tvdb_id: show.tvdb_id,
    name: show.name,
    status: show.status,
    poster_path: show.poster_path,
    total_episodes: show.total_episodes,
    last_air_date: show.last_air_date,
    average_runtime: show.average_runtime ?? null,
    genres: show.genres ?? null,
    // User show data
    episodes_seen: row.episodes_seen ?? 0,
    is_following: row.is_following ?? true,
    is_favorited: row.is_favorited ?? false,
    is_watchlist: row.is_watchlist ?? false,
    stopped_at: row.stopped_at ?? null,
    last_watched_episode_data: row.last_watched_episode_data ?? null,
    created_at: row.created_at ?? null,
    next_air_episode: null, // Enriched later if needed
  }
}

// ── Fetch all shows (with user data join) ───

async function fetchShows(userId: string): Promise<ShowWithUserData[]> {
  // Main library query + watched-episode rows run in PARALLEL (previously
  // sequential: two round trips before first paint). The watched query is
  // not IN-filtered by show id (ids unknown until the main query lands);
  // the counts map below is only consulted for library shows, so rows for
  // since-removed shows are simply ignored. Correctness is unchanged.
  //
  // Query from user_shows (user's library) with join to shows.
  // Removing a show writes is_watchlist = false (see removeShowFromLibrary in
  // ./discover), so the read has to honour that flag or removals never stick —
  // this matches fetchMovies. The old “no filter” rule existed because the TV
  // Time import skipped the flag; migrations 00004 / 0012 backfilled every row.
  //
  // Both queries paginate: PostgREST truncates at db-max-rows (1000) silently
  // (see src/lib/paginate.ts). Truncating the watched-episode rows below is
  // not just a display bug — the drift correction computes episodes_seen from
  // that map, so a partial read would PERSIST a lower progress count.
  const [data, watchedEps] = await Promise.all([
    fetchAllPages(
      (from, to) =>
        supabase
          .from('user_shows')
          .select(LIBRARY_SELECT)
          .eq('user_id', userId)
          .eq('is_watchlist', true)
          .is('stopped_at', null)
          .order('show_id', { ascending: true }) // stable paging
          .range(from, to),
      'fetchShows'
    ),
    fetchAllPages(
      (from, to) =>
        supabase
          .from('user_episodes')
          .select('show_id')
          .eq('watched', true)
          .eq('user_id', userId)
          .order('id', { ascending: true }) // stable paging (uuid PK)
          .range(from, to),
      'fetchShows watched'
    ),
  ])

  if (__DEV__) console.log('🔍 [fetchShows] Query result:', { dataLength: data.length, watchedLength: watchedEps.length })

  let result = data.map(mapUserShowRow)

  if (__DEV__) console.log('🔍 [fetchShows] After mapping:', { count: result.length, watchlist: result.filter(s => s.is_watchlist).length })

  // ── Batch sync episodes_seen ──
  // Uses Math.max to NEVER decrease the counter:
  //   - Imported shows (counter > 0, no user_episodes rows) → protected
  //   - Toggled shows (counter = 0, user_episodes rows exist) → fixed
  // Watched rows were fetched in parallel above (see fetchShows head) —
  // no second sequential round trip here.
  if (result.length > 0) {
    const counts = new Map<string, number>()
    for (const row of watchedEps ?? []) {
      counts.set(row.show_id, (counts.get(row.show_id) ?? 0) + 1)
    }

    // Single batched upsert — one round trip instead of N
    const drift: Record<string, any>[] = []
    for (const show of result) {
      const actual = counts.get(show.id) ?? 0
      // Only protect if we have no watched data in this app, but had imported count
      const newCount = (actual === 0 && show.episodes_seen > 0) ? show.episodes_seen : actual
      if (newCount !== show.episodes_seen) {
        show.episodes_seen = newCount
        drift.push({ show_id: show.id, episodes_seen: newCount, is_following: true, user_id: userId })
      }
    }
    if (drift.length > 0) {
      // Persist corrections in the BACKGROUND — never await a write inside a
      // queryFn. The returned `result` already carries corrected counts in
      // memory (mutated above), so first paint is accurate; no manual cache
      // patching needed. Other caches (continue-watching, detail) reconcile
      // on their own refetch/invalidation. If the app is killed before this
      // lands, next launch re-detects the same drift and retries (self-healing).
      void supabase
        .from('user_shows')
        .upsert(drift, { onConflict: 'show_id,user_id' })
        .then(({ error: syncError }) => {
          if (syncError && __DEV__) console.warn('[fetchShows] episodes_seen sync failed:', syncError.message)
        })
    }
  }

  // Sort: last watched first (by updated_at desc), then alphabetical
  return sortShows(result)
}

export function useShows() {
  const { user } = useAuth()

  return useQuery({
    queryKey: showKeys.list(user?.id ?? ''),
    queryFn: ({ queryKey }) => {
      const [, , userId] = queryKey as unknown as [string, string, string]
      return fetchShows(userId)
    },
    staleTime: 1000 * 60 * 2, // 2 min
    enabled: !!user,
  })
}

// ── Fetch stopped shows (kept for All Shows only) ───
// Stopping also clears is_watchlist, so no other surface sees these rows;
// stopped_at is what keeps them reachable (and lets you resume) here.

async function fetchStoppedShows(userId: string): Promise<ShowWithUserData[]> {
  const data = await fetchAllPages(
    (from, to) =>
      supabase
        .from('user_shows')
        .select(LIBRARY_SELECT)
        .eq('user_id', userId)
        .not('stopped_at', 'is', null)
        .order('stopped_at', { ascending: false })
        .order('show_id', { ascending: true }) // tiebreak → deterministic pages
        .range(from, to),
    'fetchStoppedShows'
  )

  return data.map(mapUserShowRow)
}

export function useStoppedShows() {
  const { user } = useAuth()

  return useQuery({
    queryKey: showKeys.stopped(user?.id ?? ''),
    queryFn: () => fetchStoppedShows(user?.id ?? ''),
    staleTime: 1000 * 60 * 2,
    enabled: !!user,
  })
}

// ── Fetch single show by ID ──

async function fetchShow(
  id: string,
  userId: string,
  queryClient?: QueryClient
): Promise<ShowWithUserData | null> {
  // Support both UUID and TMDb ID lookups
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

  let query = supabase
    .from('shows')
    .select('*, user_shows!inner(*)')
    .eq('user_shows.user_id', userId)

  if (isUuid) {
    query = query.eq('id', id)
  } else {
    const numId = parseInt(id, 10)
    if (isNaN(numId)) throw new Error(`Invalid show identifier: ${id}`)
    query = query.eq('tmdb_id', numId)
  }

  const { data, error } = await query.limit(1).maybeSingle()

  if (error) {
    throw new Error(`Failed to fetch show: ${error.message}`)
  }
  if (!data) return null

  // ── Sync episodes_seen ──
  // Uses Math.max to NEVER decrease the counter.
  const { count: rawCount } = await supabase
    .from('user_episodes')
    .select('*', { count: 'exact', head: true })
    .eq('show_id', data.id)
    .eq('user_id', userId)
    .eq('watched', true)

  const count = rawCount ?? 0

  const usDetail = Array.isArray(data.user_shows) ? (data.user_shows[0] ?? {}) : (data.user_shows ?? {})
  if (usDetail) {
    // Only protect if we have no watched data in this app, but had imported count
    const newCount = (count === 0 && (usDetail.episodes_seen ?? 0) > 0) ? (usDetail.episodes_seen ?? 0) : count
    if (newCount !== usDetail.episodes_seen) {
      await supabase
        .from('user_shows')
        .update({ episodes_seen: newCount })
        .eq('show_id', data.id)
        .eq('user_id', userId)
      usDetail.episodes_seen = newCount
      data.user_shows = usDetail

      // Propagate the fix to all cached list copies
      if (queryClient) {
        const cached = queryClient.getQueryData<ShowWithUserData[]>(showKeys.list(userId))
        if (cached) {
          const updated = cached.map((s) =>
            s.id === data.id ? { ...s, episodes_seen: newCount } : s
          )
          queryClient.setQueryData(showKeys.list(userId), updated)
        }
        const cwCached = queryClient.getQueryData<ShowWithUserData[]>(showKeys.continueWatching(userId))
        if (cwCached) {
          const updated = cwCached.map((s) =>
            s.id === data.id ? { ...s, episodes_seen: newCount } : s
          )
          queryClient.setQueryData(showKeys.continueWatching(userId), updated)
        }
      }
    }
  }

  return mapRow(data)
}

export function useShow(id: string) {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: showKeys.detail(id),
    queryFn: () => fetchShow(id, user?.id ?? '', queryClient),
    staleTime: 1000 * 60 * 2,
    retry: 1,
    enabled: !!user && !!id,
    placeholderData: () => {
      if (!user || !id) return undefined
      const lists = [
        queryClient.getQueryData<ShowWithUserData[]>(showKeys.list(user.id)),
        queryClient.getQueryData<ShowWithUserData[]>(showKeys.continueWatching(user.id)),
      ]
      for (const cached of lists) {
        if (!cached) continue
        const found = cached.find(
          (s) => s.id === id || (s.tmdb_id != null && String(s.tmdb_id) === id)
        )
        if (found) return found
      }
      return undefined
    },
  })
}

/** Read-only fallback from the shared `shows` catalog when not yet in user's library */
async function fetchSharedCatalogShow(id: string): Promise<Show | null> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  let query = supabase
    .from('shows')
    .select('id, tmdb_id, tvdb_id, name, status, poster_path, total_episodes, last_air_date, average_runtime, genres')

  if (isUuid) {
    query = query.eq('id', id)
  } else {
    const numId = parseInt(id, 10)
    if (isNaN(numId)) return null
    query = query.eq('tmdb_id', numId)
  }

  const { data, error } = await query.limit(1).maybeSingle()
  if (error || !data) return null
  return data as Show
}

export function useSharedCatalogShow(id: string, enabled = true) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['shows', 'catalog', id],
    queryFn: () => fetchSharedCatalogShow(id),
    staleTime: 1000 * 60 * 10,
    retry: 1,
    enabled: !!user && !!id && enabled,
  })
}

// ── Sort: last watched first (by updated_at desc), then alphabetical ──

function sortShows(shows: ShowWithUserData[]): ShowWithUserData[] {
  return [...shows].sort((a, b) => {
    const aDate = a.last_watched_episode_data?.updated_at
    const bDate = b.last_watched_episode_data?.updated_at
    if (aDate && !bDate) return -1
    if (!aDate && bDate) return 1
    if (aDate && bDate) {
      const cmp = bDate.localeCompare(aDate)
      if (cmp !== 0) return cmp
    }
    return a.name.localeCompare(b.name)
  })
}

// ── Fetch continue-watching shows ──

async function fetchContinueWatching(userId: string): Promise<ShowWithUserData[]> {
  const { data, error } = await supabase
    .from('shows')
    .select('*, user_shows!inner(*)')
    .eq('user_shows.user_id', userId)
    .not('user_shows.last_watched_episode_data', 'is', null)
    // Filter in the DB (was client-side below): a stopped or removed show
    // would otherwise occupy one of the 10 limit slots before being dropped.
    .eq('user_shows.is_watchlist', true)
    .order('name', { ascending: true })
    .limit(10)

  if (error) throw new Error(`Failed to fetch continue watching: ${error.message}`)
  if (!data) return []

  let result = data.map(mapRow)

  // Only include items still in the user's library
  result = result.filter((s) => s.is_watchlist)

  // Batch sync episodes_seen — Math.max protects imported data
  const showIds = result.map((s) => s.id)
  if (showIds.length > 0) {
    // Paginated: 10 long-running shows can exceed 1000 watched episodes, and a
    // truncated map would PERSIST an understated episodes_seen (same class of
    // bug as fetchShows). See src/lib/paginate.ts.
    const watchedEps = await fetchAllPages(
      (from, to) =>
        supabase
          .from('user_episodes')
          .select('show_id')
          .eq('watched', true)
          .eq('user_id', userId)
          .in('show_id', showIds)
          .order('id', { ascending: true }) // stable paging
          .range(from, to),
      'fetchContinueWatching episodes'
    )

    const counts = new Map<string, number>()
    for (const row of watchedEps) {
      counts.set(row.show_id, (counts.get(row.show_id) ?? 0) + 1)
    }

    for (const show of result) {
      const actual = counts.get(show.id) ?? 0
      // Only protect if we have no watched data in this app, but had imported count
      const newCount = (actual === 0 && show.episodes_seen > 0) ? show.episodes_seen : actual
      if (newCount !== show.episodes_seen) {
        show.episodes_seen = newCount
        const { error } = await supabase
          .from('user_shows')
          .upsert({ show_id: show.id, episodes_seen: newCount, is_following: true, user_id: userId }, { onConflict: 'show_id,user_id' })
        
        if (error) {
            console.error(`[fetchContinueWatching] Upsert failed for ${show.id}:`, error)
        }
      }
    }
  }

  // ── Enrich with TMDb next_episode_to_air (for "new season" detection) ──
  // Only 10 items max, so no batching needed
  const airCandidates = result.filter(s =>
    s.tmdb_id != null && s.episodes_seen > 0 &&
    (s.total_episodes == null || s.episodes_seen < s.total_episodes)
  )
  await Promise.all(
    airCandidates.map(async (show) => {
      try {
        const details = await getShowBasicDetails(show.tmdb_id!)
        const next = details?.next_episode_to_air
        if (next?.air_date) {
          show.next_air_episode = {
            season_number: next.season_number,
            episode_number: next.episode_number,
            name: next.name || null,
            air_date: next.air_date,
          }
        }
      } catch {
        // Silently ignore — badge just won't show
      }
    })
  )

  // Sort by most recent last_watched_episode_data.updated_at
  result.sort((a, b) => {
    const aDate = a.last_watched_episode_data?.updated_at
    const bDate = b.last_watched_episode_data?.updated_at
    if (!aDate && !bDate) return 0
    if (!aDate) return 1
    if (!bDate) return -1
    return bDate.localeCompare(aDate)
  })

  return result
}

export function useContinueWatching() {
  const { user } = useAuth()

  return useQuery({
    queryKey: showKeys.continueWatching(user?.id ?? ''),
    queryFn: () => fetchContinueWatching(user?.id ?? ''),
    staleTime: 1000 * 60 * 2,
    enabled: !!user,
  })
}

// Cast credits live in './credits' — re-exported so existing imports keep working.
export { useTitleCredits } from './credits'

// ── Mark next episode as watched ──

async function markEpisodeWatched(
  showId: string,
  userId: string,
  seasonNumber?: number,
  episodeNumber?: number
): Promise<void> {
  // 1. Get current episodes_seen + last_watched_episode_data
  const { data: us, error: fetchError } = await supabase
    .from('user_shows')
    .select('episodes_seen, last_watched_episode_data')
    .eq('show_id', showId)
    .eq('user_id', userId)
    .single()

  if (fetchError && fetchError.code !== 'PGRST116') {
    throw new Error(`Failed to fetch user_shows: ${fetchError.message}`)
  }

  const currentSeen = us?.episodes_seen ?? 0

  // 2. Determine effective season/episode
  //    If caller provided them (EpisodeCard), use those.
  //    Otherwise infer from last_watched_episode_data (ShowCard fallback).
  const effSeason = seasonNumber ?? us?.last_watched_episode_data?.season_number ?? 0
  const effEpisode =
    episodeNumber ??
    (us?.last_watched_episode_data?.episode_number != null
      ? us.last_watched_episode_data.episode_number + 1
      : currentSeen + 1)

  // 3. Insert user_episodes row FIRST (before incrementing episodes_seen)
  //    Uses upsert so duplicate calls are idempotent.
  const { error: insertError } = await supabase.from('user_episodes').upsert(
    {
      show_id: showId,
      user_id: userId,
      season_number: effSeason,
      episode_number: effEpisode,
      watched: true,
      watched_at: new Date().toISOString(),
    },
    { onConflict: 'show_id, season_number, episode_number, user_id' }
  )

  if (insertError) {
    throw new Error(`Failed to insert user_episode: ${insertError.message}`)
  }

  // 4. Increment episodes_seen + set last_watched_episode_data
  //    Done after the insert so the counter never inflates on duplicate calls.
  const { error: updateError } = await supabase
    .from('user_shows')
    .upsert(
      {
        show_id: showId,
        user_id: userId,
        episodes_seen: currentSeen + 1,
        last_watched_episode_data: {
          season_number: effSeason,
          episode_number: effEpisode,
          watched_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        is_following: true,
        is_watchlist: true,
        stopped_at: null, // watching again resumes a stopped show
      },
      { onConflict: 'show_id,user_id' }
    )

  if (updateError) throw new Error(`Failed to update episodes_seen: ${updateError.message}`)
}

export function useMarkWatched() {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      showId,
      seasonNumber,
      episodeNumber,
    }: {
      showId: string
      seasonNumber?: number
      episodeNumber?: number
    }) => markEpisodeWatched(showId, user?.id ?? '', seasonNumber, episodeNumber),

    onMutate: async ({ showId, seasonNumber, episodeNumber }) => {
      hapticLight()
      if (!user) return

      // Cancel in-flight refetches so they don't clobber our optimistic write
      await queryClient.cancelQueries({ queryKey: showKeys.all })

      // Snapshot previous data for rollback
      const snapshot: { key: unknown[] | readonly unknown[]; data: ShowWithUserData[] | undefined }[] = []
      const key = showKeys.list(user.id)
      const prev = queryClient.getQueryData<ShowWithUserData[]>(key)
      snapshot.push({ key, data: prev })
      if (prev) {
        queryClient.setQueryData<ShowWithUserData[]>(
          key,
          prev.map((s) =>
            s.id === showId
              ? {
                  ...s,
                  episodes_seen: s.episodes_seen + 1,
                  last_watched_episode_data:
                    seasonNumber != null && episodeNumber != null
                      ? {
                          season_number: seasonNumber,
                          episode_number: episodeNumber,
                          watched_at: new Date().toISOString(),
                          updated_at: new Date().toISOString(),
                        }
                      : s.last_watched_episode_data,
                }
              : s
          )
        )
      }

      // Also snapshot continue-watching cache
      const cwKey = showKeys.continueWatching(user.id)
      const cwPrev = queryClient.getQueryData<ShowWithUserData[]>(cwKey)
      snapshot.push({ key: cwKey, data: cwPrev })
      if (cwPrev) {
        queryClient.setQueryData<ShowWithUserData[]>(
          cwKey,
          cwPrev.map((s) =>
            s.id === showId
              ? {
                  ...s,
                  episodes_seen: s.episodes_seen + 1,
                  last_watched_episode_data:
                    seasonNumber != null && episodeNumber != null
                      ? {
                          season_number: seasonNumber,
                          episode_number: episodeNumber,
                          watched_at: new Date().toISOString(),
                          updated_at: new Date().toISOString(),
                        }
                      : s.last_watched_episode_data,
                }
              : s
          )
        )
      }

      return { snapshot }
    },

    onError: (_err, _vars, context) => {
      if (!context?.snapshot) return
      for (const { key, data } of context.snapshot) {
        if (data) {
          queryClient.setQueryData(key, data)
        }
      }
      Toast.show({
        type: 'error',
        text1: 'Action failed',
        text2: 'Please check your connection and try again.',
      })
    },

    onSettled: (_data, _error, { showId }) => {
      const uid = user?.id ?? ''
      // Refetch to reconcile with server
      queryClient.invalidateQueries({ queryKey: showKeys.list(uid) })
      queryClient.invalidateQueries({ queryKey: showKeys.continueWatching(uid) })
      // Also sync the detail page cache so checkmarks show correctly
      queryClient.invalidateQueries({ queryKey: showKeys.detail(showId) })
      // Refresh watched history so new entry appears at top
      queryClient.invalidateQueries({ queryKey: episodeKeys.all })
      // Refresh stats (weekly chart, watch time, catch-up rate, etc.)
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })
}

// ── Toggle favorite ──

async function toggleFavorite(showId: string, userId: string): Promise<boolean> {
  const { data: us } = await supabase
    .from('user_shows')
    .select('is_favorited')
    .eq('show_id', showId)
    .eq('user_id', userId)
    .single()

  const current = us?.is_favorited ?? false
  const newValue = !current

  const { error } = await supabase
    .from('user_shows')
    .update({
      is_favorited: newValue,
      favorited_at: newValue ? new Date().toISOString() : null,
    })
    .eq('show_id', showId)
    .eq('user_id', userId)

  if (error) throw new Error(`Failed to toggle favorite: ${error.message}`)
  return newValue
}

export function useToggleFavorite() {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (showId: string) => toggleFavorite(showId, user?.id ?? ''),
    onSuccess: (newValue) => {
      // Satisfying buzz when the heart fills; soft tick when it clears
      if (newValue) hapticSuccess()
      else hapticLight()
      queryClient.invalidateQueries({ queryKey: showKeys.all })
      if (user) {
        queryClient.invalidateQueries({ queryKey: profileKeys.favorites(user.id) })
      }
    },
    onError: () => {
      Toast.show({
        type: 'error',
        text1: 'Failed to update favorites',
        text2: 'Please check your connection.',
      })
    },
  })
}

// ── Stop / resume a show ──
//
// Stopping clears is_watchlist — the gate every library read already honours
// (Shows tab, Continue Watching, Upcoming, notifications, Discover badge,
// profile watchlist) — and stamps stopped_at, which is what All Shows reads.
// Progress, last_watched_episode_data, history, favorites, stats and taste are
// untouched, so resuming continues at the same episode.

async function stopShow(showId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_shows')
    .update({ is_watchlist: false, stopped_at: new Date().toISOString() })
    .eq('show_id', showId)
    .eq('user_id', userId)

  if (error) throw new Error(`Failed to stop show: ${error.message}`)
}

async function resumeShow(showId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_shows')
    .update({ is_watchlist: true, stopped_at: null })
    .eq('show_id', showId)
    .eq('user_id', userId)

  if (error) throw new Error(`Failed to resume show: ${error.message}`)
}

interface ShowCachesSnapshot {
  list?: ShowWithUserData[]
  stopped?: ShowWithUserData[]
  continueWatching?: ShowWithUserData[]
  detail?: ShowWithUserData
}

/** Optimistically move the show between the active and stopped list caches. */
function applyStopState(
  queryClient: QueryClient,
  userId: string,
  showId: string,
  action: 'stop' | 'resume'
): ShowCachesSnapshot {
  const listKey = showKeys.list(userId)
  const stoppedKey = showKeys.stopped(userId)
  const cwKey = showKeys.continueWatching(userId)
  const detailKey = showKeys.detail(showId)

  const list = queryClient.getQueryData<ShowWithUserData[]>(listKey)
  const stopped = queryClient.getQueryData<ShowWithUserData[]>(stoppedKey)
  const continueWatching = queryClient.getQueryData<ShowWithUserData[]>(cwKey)
  const detail = queryClient.getQueryData<ShowWithUserData>(detailKey)

  const moved = (action === 'stop' ? list : stopped)?.find((s) => s.id === showId)

  if (detail) {
    queryClient.setQueryData<ShowWithUserData>(detailKey, {
      ...detail,
      is_watchlist: action === 'resume',
      stopped_at: action === 'stop' ? new Date().toISOString() : null,
    })
  }

  if (action === 'stop') {
    if (list) queryClient.setQueryData(listKey, list.filter((s) => s.id !== showId))
    if (continueWatching) {
      queryClient.setQueryData(cwKey, continueWatching.filter((s) => s.id !== showId))
    }
    if (moved) {
      const next: ShowWithUserData = { ...moved, is_watchlist: false, stopped_at: new Date().toISOString() }
      queryClient.setQueryData(stoppedKey, [next, ...(stopped ?? []).filter((s) => s.id !== showId)])
    }
  } else {
    if (stopped) queryClient.setQueryData(stoppedKey, stopped.filter((s) => s.id !== showId))
    if (moved) {
      const next: ShowWithUserData = { ...moved, is_watchlist: true, stopped_at: null }
      queryClient.setQueryData(listKey, [next, ...(list ?? []).filter((s) => s.id !== showId)])
    }
  }

  return { list, stopped, continueWatching, detail }
}

function restoreShowCaches(
  queryClient: QueryClient,
  userId: string,
  showId: string,
  snapshot?: ShowCachesSnapshot
) {
  if (!snapshot) return
  if (snapshot.list) queryClient.setQueryData(showKeys.list(userId), snapshot.list)
  if (snapshot.stopped) queryClient.setQueryData(showKeys.stopped(userId), snapshot.stopped)
  if (snapshot.continueWatching) {
    queryClient.setQueryData(showKeys.continueWatching(userId), snapshot.continueWatching)
  }
  if (snapshot.detail) queryClient.setQueryData(showKeys.detail(showId), snapshot.detail)
}

export function useStopShow() {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (showId: string) => stopShow(showId, user?.id ?? ''),

    onMutate: async (showId) => {
      hapticLight()
      if (!user) return
      await queryClient.cancelQueries({ queryKey: showKeys.all })
      return { snapshot: applyStopState(queryClient, user.id, showId, 'stop') }
    },

    onError: (_err, showId, context) => {
      if (user) restoreShowCaches(queryClient, user.id, showId, context?.snapshot)
      Toast.show({
        type: 'error',
        text1: 'Could not stop show',
        text2: 'Please check your connection and try again.',
      })
    },

    onSuccess: (_data, showId) => {
      hapticSuccess()
      Toast.show({
        type: 'success',
        text1: 'Marked as stopped',
        text2: 'Tap to undo',
        onPress: () => {
          if (!user) return
          void resumeShow(showId, user.id).finally(() => {
            queryClient.invalidateQueries({ queryKey: showKeys.all })
            queryClient.invalidateQueries({ queryKey: upcomingKeys.list(user.id) })
          })
        },
      })
    },

    onSettled: () => {
      if (!user) return
      queryClient.invalidateQueries({ queryKey: showKeys.all })
      queryClient.invalidateQueries({ queryKey: upcomingKeys.list(user.id) })
      queryClient.invalidateQueries({ queryKey: ['profile'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })
}

export function useResumeShow() {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (showId: string) => resumeShow(showId, user?.id ?? ''),

    onMutate: async (showId) => {
      hapticLight()
      if (!user) return
      await queryClient.cancelQueries({ queryKey: showKeys.all })
      return { snapshot: applyStopState(queryClient, user.id, showId, 'resume') }
    },

    onError: (_err, showId, context) => {
      if (user) restoreShowCaches(queryClient, user.id, showId, context?.snapshot)
      Toast.show({
        type: 'error',
        text1: 'Could not resume show',
        text2: 'Please check your connection and try again.',
      })
    },

    onSuccess: () => {
      hapticSuccess()
      Toast.show({ type: 'success', text1: 'Back in your watch list' })
    },

    onSettled: () => {
      if (!user) return
      queryClient.invalidateQueries({ queryKey: showKeys.all })
      queryClient.invalidateQueries({ queryKey: upcomingKeys.list(user.id) })
      queryClient.invalidateQueries({ queryKey: ['profile'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })
}

// ── Update show average_runtime ──

async function updateShowRuntime(showId: string, averageRuntime: number): Promise<void> {
  const { error } = await supabase
    .from('shows')
    .update({ average_runtime: averageRuntime })
    .eq('id', showId)

  if (error) throw new Error(`Failed to update show runtime: ${error.message}`)
}

export function useUpdateShowRuntime() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ showId, averageRuntime }: { showId: string; averageRuntime: number }) =>
      updateShowRuntime(showId, averageRuntime),
    onSuccess: (_data, { showId }) => {
      queryClient.invalidateQueries({ queryKey: showKeys.detail(showId) })
    },
  })
}

export { getImageUrl }

// ── Section Derivation Helpers ──

export interface NextEpisodeInfo {
  showId: string
  showName: string
  posterPath: string | null
  seasonNumber: number
  episodeNumber: number
  showStatus: string | null
  totalEpisodes: number | null
  tmdbId: number | null
  episodesRemaining: number | null
  airDate?: string | null // Added
}

/**
 * Compute the next unwatched episode for a show.
 * Returns null if the show is complete (all episodes watched, status Ended/Canceled).
 */
export function computeNextEpisode(show: ShowWithUserData): NextEpisodeInfo | null {
  const totalEps = show.total_episodes

  // If show is complete (ended/canceled and all episodes seen), no next episode
  // totalEps > 0 prevents shows with unpopulated episode counts (temporary 0) from disappearing
  if ((show.status === 'Ended' || show.status === 'Canceled') && totalEps != null && totalEps > 0 && show.episodes_seen >= totalEps) {
    return null
  }

  // If the show has exceeded its total episodes somehow, no next episode
  if (totalEps != null && totalEps > 0 && show.episodes_seen >= totalEps) {
    return null
  }

  // Calculate remaining episodes
  const episodesRemaining = totalEps != null ? Math.max(0, totalEps - show.episodes_seen) : null

  // If nothing watched yet, start at S01E01
  if (show.episodes_seen === 0) {
    return {
      showId: show.id,
      showName: show.name,
      posterPath: show.poster_path,
      seasonNumber: 1,
      episodeNumber: 1,
      showStatus: show.status,
      totalEpisodes: totalEps,
      tmdbId: show.tmdb_id,
      episodesRemaining,
    }
  }

  // Use last_watched_episode_data for precise next episode
  const lastData = show.last_watched_episode_data
  if (lastData?.season_number != null && lastData?.episode_number != null) {
    return {
      showId: show.id,
      showName: show.name,
      posterPath: show.poster_path,
      seasonNumber: lastData.season_number,
      episodeNumber: lastData.episode_number + 1,
      showStatus: show.status,
      totalEpisodes: totalEps,
      tmdbId: show.tmdb_id,
      episodesRemaining,
    }
  }

  // Fallback: use episodes_seen as episode number with season 0 (unknown)
  // This is imprecise but preserves the UI
  return {
    showId: show.id,
    showName: show.name,
    posterPath: show.poster_path,
    seasonNumber: 0,
    episodeNumber: show.episodes_seen + 1,
    showStatus: show.status,
    totalEpisodes: totalEps,
    tmdbId: show.tmdb_id,
    episodesRemaining,
  }
}

/** Check if a show hasn't been watched for 21+ days (or never started after 21 days) */
const HAVENT_WATCHED_THRESHOLD_DAYS = 21

export function isHaventWatched(show: ShowWithUserData): boolean {
  // Only consider shows in the user's watchlist
  if (!show.is_watchlist) return false

  // Never watched any episode
  if (show.episodes_seen === 0) {
    // Check if added 21+ days ago (never started) using created_at
    if (show.created_at) {
      const daysSinceAdded = (Date.now() - new Date(show.created_at).getTime()) / (1000 * 60 * 60 * 24)
      return daysSinceAdded >= HAVENT_WATCHED_THRESHOLD_DAYS
    }
    return false
  }

  // Has watched at least once - check 21-day gap since last watch
  const lastData = show.last_watched_episode_data
  if (!lastData) return false

  // Fall back to updated_at if watched_at isn't set (imported shows)
  const dateStr = lastData.watched_at || lastData.updated_at
  if (!dateStr) return false

  const watchedAt = new Date(dateStr)
  const daysSinceWatched = (Date.now() - watchedAt.getTime()) / (1000 * 60 * 60 * 24)
  return daysSinceWatched >= HAVENT_WATCHED_THRESHOLD_DAYS
}

// ── New Season Detection (async, non-blocking) ──

/**
 * Hook that batch-fetches TMDb next_episode_to_air for shows and returns
 * a list of showIds that have a new season premiere (episode 1 of a season
 * higher than what the user last watched).
 *
 * Runs independently — does NOT block initial render.
 */
export function useNewSeasonIds(shows: ShowWithUserData[] | undefined): string[] {
  const { user } = useAuth()

  const { data } = useQuery({
    queryKey: ['shows', 'new-season-ids', user?.id],
    queryFn: async () => {
      // `shows` is passed in by the caller and the query is only enabled
      // once it exists (see `enabled` below). Previously this read the
      // shows-list cache via getQueryData — on cold start that cache was
      // often still empty, so detection returned [] and that empty result
      // was then cached for the full staleTime (1h), hiding badges.
      if (!user || !shows) return []

      // Only check shows being watched that aren't complete
      const candidates = shows.filter(s =>
        s.tmdb_id != null && s.episodes_seen > 0 &&
        (s.total_episodes == null || s.episodes_seen < s.total_episodes)
      )

      const newSeasonIds: string[] = []

      for (let i = 0; i < candidates.length; i += 4) {
        const batch = candidates.slice(i, i + 4)
        const results = await Promise.all(
          batch.map(async (show) => {
            try {
              const details = await getShowBasicDetails(show.tmdb_id!)
              const next = details?.next_episode_to_air
              if (!next?.air_date) return null
              if (next.episode_number !== 1) return null // Not a premiere
              if (next.season_number <= 1) return null // S01E01 is just starting

              const lastSeason = show.last_watched_episode_data?.season_number
              if (lastSeason == null) return null
              if (next.season_number <= lastSeason) return null

              return show.id
            } catch {
              return null
            }
          })
        )
        for (const id of results) {
          if (id) newSeasonIds.push(id)
        }
        if (i + 4 < candidates.length) {
          await new Promise(r => setTimeout(r, 1000))
        }
      }

      return newSeasonIds
    },
    staleTime: 1000 * 60 * 60, // 1 hour
    // Gate on shows actually being present — this is what fixes the
    // cold-start race where an empty-cache [] got cached for 1h.
    enabled: !!user && shows !== undefined,
  })

  return data ?? []
}

/** Derive "Watch Next" episodes from show list */
export function deriveWatchNextEpisodes(shows: ShowWithUserData[]): NextEpisodeInfo[] {
  return shows
    .filter((s) => !isHaventWatched(s)) // Exclude shows that belong in "Haven't Watched"
    .map(computeNextEpisode)
    .filter((ep): ep is NextEpisodeInfo => ep !== null)
}

/** Derive "Haven't Watched" episodes from show list */
export function deriveHaventWatchedEpisodes(shows: ShowWithUserData[]): NextEpisodeInfo[] {
  return shows
    .filter(isHaventWatched)
    .map(computeNextEpisode)
    .filter((ep): ep is NextEpisodeInfo => ep !== null)
}