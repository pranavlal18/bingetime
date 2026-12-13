// ─── Friends, Profiles & Recommendations — React Query hooks ───

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getMovieDetails, getShowBasicDetails } from '@/lib/tmdb'
import { useAuth } from '@/contexts/AuthContext'
import { friendKeys } from './keys'
import type {
  EpisodeFriendNote,
  FriendFeedEvent,
  FriendLeaderboardEntry,
  FriendRecommendation,
  FriendTasteSummary,
  FriendWrappedCompare,
  FriendshipItem,
  GroupOverlapItem,
  TitleFriendActivity,
  UserProfile,
} from '@/types'

// ── Current User Profile ──

const ensuredProfilePromises = new Map<string, Promise<UserProfile>>()

/**
 * Ensures the user has a profile row once per session so high-frequency actions
 * (like sending DMs) don't incur a redundant profile lookup on every message.
 */
export function ensureMyProfileOnce(userId: string, email?: string | null): Promise<UserProfile> {
  const existing = ensuredProfilePromises.get(userId)
  if (existing) return existing
  const promise = fetchOrEnsureMyProfile(userId, email).catch((err) => {
    ensuredProfilePromises.delete(userId)
    throw err
  })
  ensuredProfilePromises.set(userId, promise)
  return promise
}

const PROFILE_SELECT_WITH_AVATARS =
  'id, username, display_name, share_activity, created_at, avatar_url, avatar_url_thumb, auto_avatar_url, auto_avatar_source'
const PROFILE_SELECT_LEGACY = 'id, username, display_name, share_activity, created_at'

function withAvatarDefaults(row: Record<string, unknown>): UserProfile {
  return {
    ...(row as unknown as UserProfile),
    avatar_url: (row.avatar_url as string | null) ?? null,
    avatar_url_thumb: (row.avatar_url_thumb as string | null) ?? null,
    auto_avatar_url: (row.auto_avatar_url as string | null) ?? null,
    auto_avatar_source: (row.auto_avatar_source as string | null) ?? null,
  }
}

/**
 * Selects a profile by id, tolerating databases where migration 00029
 * (avatar columns) hasn't been applied yet: on 42703 (undefined column)
 * it retries with the legacy column list and defaults avatar fields null.
 * This keeps login/profile/DM-send working during the migration window.
 */
async function selectUserProfileById(userId: string): Promise<UserProfile | null> {
  const first = await supabase
    .from('user_profiles')
    .select(PROFILE_SELECT_WITH_AVATARS)
    .eq('id', userId)
    .maybeSingle()
  if (first.error?.code === '42703') {
    const retry = await supabase
      .from('user_profiles')
      .select(PROFILE_SELECT_LEGACY)
      .eq('id', userId)
      .maybeSingle()
    if (retry.error) throw new Error(retry.error.message)
    return retry.data ? withAvatarDefaults(retry.data as Record<string, unknown>) : null
  }
  if (first.error) throw new Error(first.error.message)
  return first.data ? withAvatarDefaults(first.data as Record<string, unknown>) : null
}

export async function fetchOrEnsureMyProfile(userId: string, email?: string | null): Promise<UserProfile> {
  const data = await selectUserProfileById(userId)
  if (data) return data

  const rawPrefix = (email?.split('@')[0] ?? 'user').toLowerCase().replace(/[^a-z0-9_]/g, '_')
  const prefix = rawPrefix.length >= 3 ? rawPrefix.slice(0, 16) : 'user'
  const fallbackUsername = `${prefix}_${userId.replace(/-/g, '').slice(0, 6)}`
  const fallbackName = email?.split('@')[0] ?? 'BingeTime User'

  const { data: created, error: insertErr } = await supabase
    .from('user_profiles')
    .insert({
      id: userId,
      username: fallbackUsername,
      display_name: fallbackName,
    })
    .select(PROFILE_SELECT_LEGACY)
    .single()

  if (insertErr) throw new Error(insertErr.message)
  return withAvatarDefaults(created as Record<string, unknown>)
}

export function useMyProfile() {
  const { user } = useAuth()
  return useQuery({
    queryKey: friendKeys.myProfile(user?.id ?? ''),
    queryFn: () => fetchOrEnsureMyProfile(user!.id, user?.email),
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 10,
  })
}

export function useUpdateMyProfile() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (patch: {
      username?: string
      display_name?: string | null
      share_activity?: boolean
    }) => {
      if (!user?.id) throw new Error('Not signed in')
      const cleaned: Record<string, unknown> = {}
      if (patch.username !== undefined) {
        const handle = patch.username.trim().toLowerCase().replace(/^@/, '')
        if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
          throw new Error('Username must be 3–24 characters (lowercase letters, numbers, underscores).')
        }
        cleaned.username = handle
      }
      if (patch.display_name !== undefined) {
        cleaned.display_name = patch.display_name?.trim() || null
      }
      if (patch.share_activity !== undefined) {
        cleaned.share_activity = patch.share_activity
      }

      const attempt = (cols: string) =>
        supabase.from('user_profiles').update(cleaned).eq('id', user.id).select(cols).single()

      let { data, error } = await attempt(PROFILE_SELECT_WITH_AVATARS)
      if (error?.code === '42703') {
        // Pre-migration database: the whole request failed atomically, so
        // retry the same update with the legacy column list.
        const retry = await attempt(PROFILE_SELECT_LEGACY)
        data = retry.data
        error = retry.error
        if (!error && data) return withAvatarDefaults(data as unknown as Record<string, unknown>)
      }

      if (error) {
        if (error.code === '23505') {
          throw new Error('That @username is already taken.')
        }
        throw new Error(error.message)
      }
      return data ? withAvatarDefaults(data as unknown as Record<string, unknown>) : (data as unknown as UserProfile)
    },
    onSuccess: (updated) => {
      if (user?.id) {
        qc.setQueryData(friendKeys.myProfile(user.id), updated)
      }
    },
  })
}

// ── Search Users by @username ──

export function useSearchProfiles(rawQuery: string) {
  const { user } = useAuth()
  // Sanitize & escape SQL LIKE wildcards (_ and %)
  const clean = rawQuery.trim().toLowerCase().replace(/^@/, '').replace(/[%\\]/g, '')
  const escaped = clean.replace(/_/g, '\\_')

  return useQuery({
    queryKey: friendKeys.search(clean),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, username, display_name, share_activity, avatar_url, avatar_url_thumb, auto_avatar_url')
        .ilike('username', `%${escaped}%`)
        .neq('id', user!.id)
        .limit(15)

      if (error) throw new Error(error.message)
      return (data ?? []) as UserProfile[]
    },
    enabled: !!user?.id && clean.length >= 2,
    staleTime: 1000 * 30,
  })
}

// ── Friendships (Accepted + Pending) ──

export function useFriendships() {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.list(user?.id ?? ''),
    queryFn: async (): Promise<FriendshipItem[]> => {
      const uid = user!.id
      const { data, error } = await supabase
        .from('friendships')
        .select(`
          id,
          requester_id,
          addressee_id,
          status,
          created_at,
          requester:user_profiles!friendships_requester_id_fkey(id, username, display_name, share_activity, avatar_url, avatar_url_thumb, auto_avatar_url, auto_avatar_source),
          addressee:user_profiles!friendships_addressee_id_fkey(id, username, display_name, share_activity, avatar_url, avatar_url_thumb, auto_avatar_url, auto_avatar_source)
        `)
        .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`)
        .neq('status', 'blocked')
        .order('created_at', { ascending: false })

      if (error) throw new Error(error.message)

      return (data ?? []).map((row: any) => {
        const isRequester = row.requester_id === uid
        const rawFriend = isRequester ? row.addressee : row.requester
        const friend: UserProfile = Array.isArray(rawFriend) ? rawFriend[0] : rawFriend
        const direction: FriendshipItem['direction'] =
          row.status === 'accepted'
            ? 'accepted'
            : isRequester
              ? 'outgoing'
              : 'incoming'

        return {
          id: row.id,
          requester_id: row.requester_id,
          addressee_id: row.addressee_id,
          status: row.status,
          created_at: row.created_at,
          friend,
          direction,
        }
      })
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 2,
  })
}

export function useSendFriendRequest() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (target: { userId?: string; username?: string }) => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)

      let addresseeId = target.userId
      if (!addresseeId && target.username) {
        const clean = target.username.trim().toLowerCase().replace(/^@/, '')
        const { data: found, error: findErr } = await supabase
          .from('user_profiles')
          .select('id')
          .eq('username', clean)
          .maybeSingle()
        if (findErr) throw new Error(findErr.message)
        if (!found) throw new Error(`No user found with @${clean}`)
        addresseeId = found.id
      }

      if (!addresseeId) throw new Error('Missing friend target')
      if (addresseeId === user.id) throw new Error("You can't add yourself as a friend.")

      const { error } = await supabase.from('friendships').insert({
        requester_id: user.id,
        addressee_id: addresseeId,
        status: 'pending',
      })

      if (error) {
        if (error.code === '23505') {
          throw new Error('Already friends or request already pending.')
        }
        throw new Error(error.message)
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: friendKeys.all })
    },
  })
}

export function useAcceptFriendRequest() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (friendshipId: string) => {
      const { error } = await supabase
        .from('friendships')
        .update({ status: 'accepted' })
        .eq('id', friendshipId)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: friendKeys.all })
    },
  })
}

export function useRemoveFriendship() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (friendshipId: string) => {
      const { error } = await supabase.from('friendships').delete().eq('id', friendshipId)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: friendKeys.all })
    },
  })
}

// ── Friend Taste & Watchlist Overlap (RPC) ──

async function enrichTasteFallbackFromShared(
  items: Array<{ media_type: 'show' | 'movie'; tmdb_id: number | null }>,
  friendTotalCount: number,
): Promise<{ pct: number; genres: string[] }> {
  if (items.length === 0) return { pct: 0, genres: [] }
  const genreSet = new Set<string>()
  const sample = items.filter((i) => i.tmdb_id).slice(0, 5)
  await Promise.allSettled(
    sample.map(async (item) => {
      const details =
        item.media_type === 'show'
          ? await getShowBasicDetails(item.tmdb_id!)
          : await getMovieDetails(item.tmdb_id!)
      for (const g of details?.genres ?? []) {
        if (g.name) genreSet.add(g.name)
      }
    }),
  )
  const denom = Math.max(items.length + 2, friendTotalCount || items.length + 2)
  const pct = Math.min(99, Math.max(15, Math.round((100 * items.length) / denom)))
  return { pct, genres: Array.from(genreSet).slice(0, 5) }
}

export function useFriendTasteSummary(friendId: string) {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.taste(user?.id ?? '', friendId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_friend_taste_summary', {
        p_friend_id: friendId,
      })
      if (error) throw new Error(error.message)
      const summary = data as FriendTasteSummary
      if (summary?.is_friend && summary?.share_activity && (summary.taste_match_pct ?? 0) === 0) {
        const shared = [
          ...(summary.shared_favorites ?? []),
          ...(summary.common_watchlist ?? []),
        ]
        if (shared.length > 0) {
          const totalCount =
            (summary.stats?.total_shows ?? 0) + (summary.stats?.total_movies ?? 0)
          const fallback = await enrichTasteFallbackFromShared(shared, totalCount).catch(() => null)
          if (fallback && fallback.pct > 0) {
            return {
              ...summary,
              taste_match_pct: fallback.pct,
              shared_genres:
                summary.shared_genres && summary.shared_genres.length > 0
                  ? summary.shared_genres
                  : fallback.genres,
            }
          }
        }
      }
      return summary
    },
    enabled: !!user?.id && !!friendId,
    staleTime: 1000 * 60 * 5,
  })
}

// ── Watch Buddy / Friends on a Show or Movie Detail Page ──

export function useTitleFriendsActivity(tmdbId: number | null, mediaType: 'show' | 'movie') {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.titleActivity(user?.id ?? '', tmdbId ?? 0, mediaType),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_title_friends_activity', {
        p_tmdb_id: tmdbId!,
        p_media_type: mediaType,
      })
      if (error) throw new Error(error.message)
      return (data ?? []) as TitleFriendActivity[]
    },
    enabled: !!user?.id && !!tmdbId,
    staleTime: 1000 * 60 * 5,
  })
}

// ── Direct Friend Recommendations ──

export function useRecommendationsInbox() {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.recommendations(user?.id ?? ''),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('friend_recommendations')
        .select(`
          id,
          sender_id,
          recipient_id,
          media_type,
          tmdb_id,
          title,
          poster_path,
          note,
          seen_at,
          created_at,
          sender:user_profiles!friend_recommendations_sender_id_fkey(id, username, display_name, share_activity, avatar_url, avatar_url_thumb, auto_avatar_url, auto_avatar_source)
        `)
        .eq('recipient_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(40)

      if (error) throw new Error(error.message)
      return (data ?? []).map((row: any) => ({
        ...row,
        sender: Array.isArray(row.sender) ? row.sender[0] : row.sender,
      })) as FriendRecommendation[]
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 2,
  })
}

export function useSendRecommendation() {
  const { user } = useAuth()

  return useMutation({
    mutationFn: async (input: {
      recipientIds: string[]
      mediaType: 'show' | 'movie'
      tmdbId: number
      title: string
      posterPath: string | null
      note?: string
    }) => {
      if (!user?.id) throw new Error('Not signed in')
      if (input.recipientIds.length === 0) throw new Error('Pick at least one friend')
      await fetchOrEnsureMyProfile(user.id, user.email)

      const trimmedNote = input.note?.trim() || null
      const rows = input.recipientIds.map((rid) => ({
        sender_id: user.id,
        recipient_id: rid,
        media_type: input.mediaType,
        tmdb_id: input.tmdbId,
        title: input.title,
        poster_path: input.posterPath,
        note: trimmedNote,
      }))

      const { error } = await supabase.from('friend_recommendations').insert(rows)
      if (error) throw new Error(error.message)
    },
  })
}

export function useMarkRecommendationSeen() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (recId: string) => {
      const { error } = await supabase
        .from('friend_recommendations')
        .update({ seen_at: new Date().toISOString() })
        .eq('id', recId)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: friendKeys.recommendations(user.id) })
    },
  })
}

export function useDeleteRecommendation() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (recId: string) => {
      const { error } = await supabase.from('friend_recommendations').delete().eq('id', recId)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: friendKeys.recommendations(user.id) })
    },
  })
}

// ── Spoiler-Gated Episode Notes ──

export function useEpisodeNotes(tmdbId: number | null, seasonNumber: number, episodeNumber: number) {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.episodeNotes(user?.id ?? '', tmdbId ?? 0, seasonNumber, episodeNumber),
    queryFn: async () => {
      const [ownRes, friendsRes] = await Promise.all([
        supabase
          .from('episode_notes')
          .select('id, note, created_at')
          .eq('user_id', user!.id)
          .eq('tmdb_id', tmdbId!)
          .eq('season_number', seasonNumber)
          .eq('episode_number', episodeNumber)
          .maybeSingle(),
        supabase.rpc('get_episode_friend_notes', {
          p_tmdb_id: tmdbId!,
          p_season: seasonNumber,
          p_episode: episodeNumber,
        }),
      ])

      if (ownRes.error) throw new Error(ownRes.error.message)
      if (friendsRes.error) throw new Error(friendsRes.error.message)

      return {
        myNote: (ownRes.data as { id: string; note: string; created_at: string } | null) ?? null,
        friendNotes: (friendsRes.data ?? []) as EpisodeFriendNote[],
      }
    },
    enabled: !!user?.id && !!tmdbId && seasonNumber > 0 && episodeNumber > 0,
    staleTime: 1000 * 60 * 2,
  })
}

export function useSaveEpisodeNote() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      tmdbId: number
      seasonNumber: number
      episodeNumber: number
      note: string
    }) => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)
      const clean = input.note.trim()
      if (!clean) throw new Error('Note cannot be empty')

      const { error } = await supabase.from('episode_notes').upsert(
        {
          user_id: user.id,
          tmdb_id: input.tmdbId,
          season_number: input.seasonNumber,
          episode_number: input.episodeNumber,
          note: clean,
        },
        { onConflict: 'user_id,tmdb_id,season_number,episode_number' }
      )
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      if (user?.id) {
        qc.invalidateQueries({
          queryKey: friendKeys.episodeNotes(user.id, vars.tmdbId, vars.seasonNumber, vars.episodeNumber),
        })
      }
    },
  })
}

export function useDeleteEpisodeNote() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { tmdbId: number; seasonNumber: number; episodeNumber: number }) => {
      if (!user?.id) throw new Error('Not signed in')
      const { error } = await supabase
        .from('episode_notes')
        .delete()
        .eq('user_id', user.id)
        .eq('tmdb_id', input.tmdbId)
        .eq('season_number', input.seasonNumber)
        .eq('episode_number', input.episodeNumber)
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      if (user?.id) {
        qc.invalidateQueries({
          queryKey: friendKeys.episodeNotes(user.id, vars.tmdbId, vars.seasonNumber, vars.episodeNumber),
        })
      }
    },
  })
}

// ── Watch Night Group Overlap ──

export function useGroupWatchlistOverlap(friendIds: string[]) {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.groupOverlap(user?.id ?? '', friendIds),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_group_watchlist_overlap', {
        p_friend_ids: friendIds,
      })
      if (error) throw new Error(error.message)
      return (data ?? []) as GroupOverlapItem[]
    },
    enabled: !!user?.id && friendIds.length > 0,
    staleTime: 1000 * 60 * 3,
  })
}

// ── Discover Friends Feed & Social Badges ──

export function useFriendsSocialFeed() {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.feed(user?.id ?? ''),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_friends_social_feed')
      if (error) throw new Error(error.message)
      return (data ?? []) as FriendFeedEvent[]
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 5,
  })
}

export function useFriendsTitleCounts() {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.titleCounts(user?.id ?? ''),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_friends_title_counts')
      if (error) throw new Error(error.message)
      const map = new Map<string, number>()
      for (const row of (data ?? []) as Array<{ media_type: 'show' | 'movie'; tmdb_id: number; friend_count: number }>) {
        map.set(`${row.media_type}-${row.tmdb_id}`, row.friend_count)
      }
      return map
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 10,
  })
}

// ── Friends Leaderboard ──

export function useFriendLeaderboard(days = 30) {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.leaderboard(user?.id ?? '', days),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_friend_leaderboard', { p_days: days })
      if (error) throw new Error(error.message)
      return (data ?? []) as FriendLeaderboardEntry[]
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 5,
  })
}

// ── Wrapped Blend Comparison ──

export function useFriendWrappedCompare(friendId: string, year: number) {
  const { user } = useAuth()

  return useQuery({
    queryKey: friendKeys.wrappedCompare(user?.id ?? '', friendId, year),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_friend_wrapped_compare', {
        p_friend_id: friendId,
        p_year: year,
      })
      if (error) throw new Error(error.message)
      const compare = data as FriendWrappedCompare
      if (compare?.allowed && (compare.taste_match_pct ?? 0) === 0 && (compare.shared_shows?.length ?? 0) > 0) {
        const sharedItems = compare.shared_shows!.map((s) => ({
          media_type: 'show' as const,
          tmdb_id: s.tmdb_id,
        }))
        const fallback = await enrichTasteFallbackFromShared(sharedItems, sharedItems.length + 2).catch(
          () => null,
        )
        if (fallback && fallback.pct > 0) {
          return {
            ...compare,
            taste_match_pct: fallback.pct,
            shared_genres:
              compare.shared_genres && compare.shared_genres.length > 0
                ? compare.shared_genres
                : fallback.genres,
          }
        }
      }
      return compare
    },
    enabled: !!user?.id && !!friendId,
    staleTime: 1000 * 60 * 15,
  })
}
