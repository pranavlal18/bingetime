// ─── Direct Friend DMs & Multi-Friend Spoiler-Safe Show Clubs ───

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { chatKeys } from './keys'
import { fetchOrEnsureMyProfile } from './friends'
import type {
  ChatMediaAttachment,
  ChatMessageView,
  ChatThreadSummary,
  ClubMemberProgress,
} from '@/types'

const CHAT_PAGE_SIZE = 40

function mapRpcMessageRow(r: any): ChatMessageView {
  return {
    id: r.id,
    container_id: r.thread_id,
    sender_id: r.sender_id,
    sender_username: r.sender_username ?? null,
    sender_display_name: r.sender_display_name ?? null,
    body: r.body ?? '',
    reply_to_id: r.reply_to_id ?? null,
    reply_sender_username: r.reply_sender_username ?? null,
    reply_body: r.reply_body ?? null,
    reply_spoiler_locked: Boolean(r.reply_spoiler_locked),
    is_spoiler: Boolean(r.is_spoiler),
    spoiler_season: r.spoiler_season ?? null,
    spoiler_episode: r.spoiler_episode ?? null,
    spoiler_locked: Boolean(r.spoiler_locked),
    media_type: r.media_type ?? null,
    tmdb_id: r.tmdb_id ?? null,
    season_number: r.season_number ?? null,
    episode_number: r.episode_number ?? null,
    media_title: r.media_title ?? null,
    media_poster_path: r.media_poster_path ?? null,
    reactions: (r.reactions && typeof r.reactions === 'object' ? r.reactions : {}) as Record<
      string,
      string[]
    >,
    edited_at: r.edited_at ?? null,
    created_at: r.created_at,
  }
}

export function useChatThreads() {
  const { user } = useAuth()

  return useQuery({
    queryKey: chatKeys.threads(user?.id ?? ''),
    queryFn: async (): Promise<ChatThreadSummary[]> => {
      const { data, error } = await supabase.rpc('get_my_chat_threads')
      if (error) throw new Error(error.message)
      return (Array.isArray(data) ? data : []) as ChatThreadSummary[]
    },
    enabled: !!user?.id,
    staleTime: 1000 * 30,
  })
}

export function useGetOrCreateDmThread() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (friendId: string): Promise<string> => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)
      const { data, error } = await supabase.rpc('get_or_create_dm_thread', {
        p_friend_id: friendId,
      })
      if (error) throw new Error(error.message)
      return data as string
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}

export function useCreateShowClub() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      tmdbId: number
      title: string
      posterPath: string | null
      clubName: string
      memberIds: string[]
    }): Promise<string> => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)
      const { data, error } = await supabase.rpc('create_show_club', {
        p_tmdb_id: input.tmdbId,
        p_title: input.title,
        p_poster_path: input.posterPath,
        p_club_name: input.clubName,
        p_member_ids: input.memberIds,
      })
      if (error) throw new Error(error.message)
      return data as string
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}

export function useAddShowClubMember() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; userId: string }) => {
      const { error } = await supabase.rpc('add_show_club_member', {
        p_thread_id: input.threadId,
        p_user_id: input.userId,
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: chatKeys.clubProgress(vars.threadId) })
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}

export function useClubMemberProgress(threadId: string, enabled = true) {
  const { user } = useAuth()

  return useQuery({
    queryKey: chatKeys.clubProgress(threadId),
    queryFn: async (): Promise<ClubMemberProgress[]> => {
      const { data, error } = await supabase.rpc('get_club_member_progress', {
        p_thread_id: threadId,
      })
      if (error) throw new Error(error.message)
      return (data ?? []) as ClubMemberProgress[]
    },
    enabled: !!user?.id && !!threadId && enabled,
    staleTime: 1000 * 60,
  })
}

export function useThreadMessages(threadId: string) {
  const { user } = useAuth()

  return useInfiniteQuery({
    queryKey: chatKeys.messages(threadId),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<ChatMessageView[]> => {
      const { data, error } = await supabase.rpc('get_thread_messages', {
        p_thread_id: threadId,
        p_before: pageParam,
        p_limit: CHAT_PAGE_SIZE,
      })
      if (error) throw new Error(error.message)
      return (data ?? []).map(mapRpcMessageRow)
    },
    getNextPageParam: (firstLoadedPage) => {
      if (!firstLoadedPage || firstLoadedPage.length < CHAT_PAGE_SIZE) return undefined
      return firstLoadedPage[0]?.created_at
    },
    enabled: !!user?.id && !!threadId,
    staleTime: 1000 * 15,
  })
}

export function useSendThreadMessage() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      threadId: string
      body: string
      replyToId?: string | null
      isSpoiler?: boolean
      spoilerSeason?: number | null
      spoilerEpisode?: number | null
      attachment?: ChatMediaAttachment | null
    }) => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)

      const clean = input.body.trim()
      if (!clean && !input.attachment) throw new Error('Message cannot be empty')
      if (clean.length > 500) throw new Error('Message must be 500 characters or fewer')

      const { error } = await supabase.from('chat_messages').insert({
        thread_id: input.threadId,
        sender_id: user.id,
        body: clean,
        reply_to_id: input.replyToId ?? null,
        is_spoiler: Boolean(input.isSpoiler),
        spoiler_season: input.spoilerSeason ?? null,
        spoiler_episode: input.spoilerEpisode ?? null,
        media_type: input.attachment?.media_type ?? null,
        tmdb_id: input.attachment?.tmdb_id ?? null,
        season_number: input.attachment?.season_number ?? null,
        episode_number: input.attachment?.episode_number ?? null,
        media_title: input.attachment?.media_title ?? null,
        media_poster_path: input.attachment?.media_poster_path ?? null,
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: chatKeys.messages(vars.threadId) })
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}

export function useEditThreadMessage() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; messageId: string; body: string }) => {
      const clean = input.body.trim()
      if (!clean) throw new Error('Message cannot be empty')
      if (clean.length > 500) throw new Error('Message must be 500 characters or fewer')

      const { error } = await supabase
        .from('chat_messages')
        .update({ body: clean, edited_at: new Date().toISOString() })
        .eq('id', input.messageId)
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: chatKeys.messages(vars.threadId) })
    },
  })
}

export function useDeleteThreadMessage() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; messageId: string }) => {
      const { error } = await supabase.from('chat_messages').delete().eq('id', input.messageId)
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: chatKeys.messages(vars.threadId) })
    },
  })
}

export function useToggleThreadReaction() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; messageId: string; emoji: string }) => {
      const { data, error } = await supabase.rpc('toggle_chat_message_reaction', {
        p_message_id: input.messageId,
        p_emoji: input.emoji,
      })
      if (error) throw new Error(error.message)
      return data as Record<string, string[]>
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: chatKeys.messages(vars.threadId) })
    },
  })
}

export function useMarkThreadRead() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (threadId: string) => {
      const { error } = await supabase.rpc('mark_chat_thread_read', { p_thread_id: threadId })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}

export function useSetThreadMuted() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; muted: boolean }) => {
      const { error } = await supabase.rpc('set_chat_thread_muted', {
        p_thread_id: input.threadId,
        p_muted: input.muted,
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}

export function useLeaveOrDeleteClub() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; isOwner: boolean }) => {
      if (!user?.id) throw new Error('Not signed in')
      if (input.isOwner) {
        const { error } = await supabase.from('chat_threads').delete().eq('id', input.threadId)
        if (error) throw new Error(error.message)
      } else {
        const { error } = await supabase
          .from('chat_members')
          .delete()
          .eq('thread_id', input.threadId)
          .eq('user_id', user.id)
        if (error) throw new Error(error.message)
      }
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}
