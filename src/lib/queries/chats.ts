// ─── Direct Friend DMs & Multi-Friend Spoiler-Safe Show Clubs ───

import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { chatKeys, friendKeys } from './keys'
import { ensureMyProfileOnce, fetchOrEnsureMyProfile } from './friends'
import type {
  ChatMediaAttachment,
  ChatMessageView,
  ChatThreadSummary,
  ClubMemberProgress,
  UserProfile,
} from '@/types'
import type { ChatStickerRef } from '@/lib/stickers'

const CHAT_PAGE_SIZE = 40
const CHAT_MESSAGE_COLUMNS =
  'id, thread_id, sender_id, body, reply_to_id, is_spoiler, spoiler_season, spoiler_episode, media_type, tmdb_id, season_number, episode_number, media_title, media_poster_path, reactions, edited_at, created_at'

function updateThreadMessagePages(
  qc: QueryClient,
  threadId: string,
  updater: (pages: ChatMessageView[][]) => ChatMessageView[][],
) {
  qc.setQueryData<InfiniteData<ChatMessageView[], string | null>>(
    chatKeys.messages(threadId),
    (prev) => {
      if (!prev) {
        const nextPages = updater([])
        return { pages: nextPages, pageParams: [null] }
      }
      return { ...prev, pages: updater(prev.pages) }
    },
  )
}

function updateThreadListSummary(
  qc: QueryClient,
  userId: string,
  threadId: string,
  updater: (thread: ChatThreadSummary) => ChatThreadSummary,
  bumpToTop = false,
) {
  qc.setQueryData<ChatThreadSummary[]>(chatKeys.threads(userId), (prev) => {
    if (!prev) return prev
    const next = prev.map((t) => (t.id === threadId ? updater(t) : t))
    if (!bumpToTop) return next
    const idx = next.findIndex((t) => t.id === threadId)
    if (idx <= 0) return next
    const target = next[idx]
    return [target, ...next.slice(0, idx), ...next.slice(idx + 1)]
  })
}

export function removeOptimisticThreadMessage(
  qc: QueryClient,
  threadId: string,
  messageId: string,
) {
  updateThreadMessagePages(qc, threadId, (pages) =>
    pages.map((page) => page.filter((m) => m.id !== messageId && m.clientId !== messageId)),
  )
}

export function prefetchThreadMessages(threadId: string, qc: QueryClient) {
  if (!threadId) return
  qc.prefetchInfiniteQuery({
    queryKey: chatKeys.messages(threadId),
    initialPageParam: null as string | null,
    queryFn: async (): Promise<ChatMessageView[]> => {
      const { data, error } = await supabase.rpc('get_thread_messages', {
        p_thread_id: threadId,
        p_before: null,
        p_limit: CHAT_PAGE_SIZE,
      })
      if (error) throw new Error(error.message)
      return (data ?? []).map(mapRpcMessageRow)
    },
    staleTime: 1000 * 15,
  })
}

function mapRpcMessageRow(r: any): ChatMessageView {
  return {
    id: r.id,
    container_id: r.thread_id,
    sender_id: r.sender_id,
    sender_username: r.sender_username ?? null,
    sender_display_name: r.sender_display_name ?? null,
    sender_avatar_url: r.sender_avatar_url ?? null,
    sender_avatar_url_thumb: r.sender_avatar_url_thumb ?? null,
    sender_auto_avatar_url: r.sender_auto_avatar_url ?? null,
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
    sticker_slug: r.sticker_slug ?? null,
    sticker_name: r.sticker_name ?? null,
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
      clientId?: string
      replyToId?: string | null
      replySenderUsername?: string | null
      replyBody?: string | null
      isSpoiler?: boolean
      spoilerSeason?: number | null
      spoilerEpisode?: number | null
      attachment?: ChatMediaAttachment | null
      sticker?: ChatStickerRef | null
    }) => {
      if (!user?.id) throw new Error('Not signed in')
      await ensureMyProfileOnce(user.id, user.email)

      const clean = input.sticker ? '' : input.body.trim()
      if (!clean && !input.attachment && !input.sticker) throw new Error('Message cannot be empty')
      if (clean.length > 500) throw new Error('Message must be 500 characters or fewer')

      const { data, error } = await supabase
        .from('chat_messages')
        .insert({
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
          // Conditional so plain text sends keep working before migration 00030
          // is applied; sticker sends require it.
          ...(input.sticker
            ? { sticker_slug: input.sticker.slug, sticker_name: input.sticker.name }
            : {}),
        })
        .select(CHAT_MESSAGE_COLUMNS)
        .single()
      if (error) throw new Error(error.message)
      return mapRpcMessageRow(data)
    },
    onMutate: async (vars) => {
      if (!user?.id) return undefined
      await qc.cancelQueries({ queryKey: chatKeys.messages(vars.threadId) })

      const tempId = vars.clientId ?? `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const myProfile = qc.getQueryData<UserProfile>(friendKeys.myProfile(user.id))
      const nowIso = new Date().toISOString()

      const optimistic: ChatMessageView = {
        id: tempId,
        clientId: tempId,
        clientStatus: 'sending',
        container_id: vars.threadId,
        sender_id: user.id,
        sender_username: myProfile?.username ?? null,
        sender_display_name: myProfile?.display_name ?? null,
        sender_avatar_url: myProfile?.avatar_url ?? null,
        sender_avatar_url_thumb: myProfile?.avatar_url_thumb ?? null,
        sender_auto_avatar_url: myProfile?.auto_avatar_url ?? null,
        body: vars.body.trim(),
        reply_to_id: vars.replyToId ?? null,
        reply_sender_username: vars.replySenderUsername ?? null,
        reply_body: vars.replyBody ?? null,
        reply_spoiler_locked: false,
        is_spoiler: Boolean(vars.isSpoiler),
        spoiler_season: vars.spoilerSeason ?? null,
        spoiler_episode: vars.spoilerEpisode ?? null,
        spoiler_locked: false,
        media_type: vars.attachment?.media_type ?? null,
        tmdb_id: vars.attachment?.tmdb_id ?? null,
        season_number: vars.attachment?.season_number ?? null,
        episode_number: vars.attachment?.episode_number ?? null,
        media_title: vars.attachment?.media_title ?? null,
        media_poster_path: vars.attachment?.media_poster_path ?? null,
        sticker_slug: vars.sticker?.slug ?? null,
        sticker_name: vars.sticker?.name ?? null,
        reactions: {},
        edited_at: null,
        created_at: nowIso,
      }

      updateThreadMessagePages(qc, vars.threadId, (pages) => {
        if (pages.length === 0) return [[optimistic]]
        const exists = pages.some((page) =>
          page.some((m) => m.id === tempId || m.clientId === tempId),
        )
        if (exists) {
          return pages.map((page) =>
            page.map((m) => (m.id === tempId || m.clientId === tempId ? optimistic : m)),
          )
        }
        const [latest, ...older] = pages
        return [[...latest, optimistic], ...older]
      })

      const preview =
        vars.isSpoiler || vars.spoilerSeason != null
          ? '🔒 Spoiler message'
          : vars.sticker
            ? `🏷 ${vars.sticker.name}`
            : vars.body.trim() || vars.attachment?.media_title || 'Sent a title card'
      updateThreadListSummary(
        qc,
        user.id,
        vars.threadId,
        (t) => ({
          ...t,
          last_message_preview: preview,
          last_message_at: nowIso,
          unread_count: 0,
        }),
        true,
      )

      return { tempId }
    },
    onSuccess: (serverRow, vars, ctx) => {
      const targetId = ctx?.tempId ?? vars.clientId
      if (targetId) {
        updateThreadMessagePages(qc, vars.threadId, (pages) =>
          pages.map((page) =>
            page.map((m) =>
              m.id === targetId || m.clientId === targetId
                ? {
                    ...m,
                    ...serverRow,
                    // Preserve resolved profile & reply preview while server row replaces temp ID
                    sender_username: serverRow.sender_username ?? m.sender_username,
                    sender_display_name: serverRow.sender_display_name ?? m.sender_display_name,
                    sender_avatar_url: serverRow.sender_avatar_url ?? m.sender_avatar_url,
                    sender_avatar_url_thumb: serverRow.sender_avatar_url_thumb ?? m.sender_avatar_url_thumb,
                    sender_auto_avatar_url: serverRow.sender_auto_avatar_url ?? m.sender_auto_avatar_url,
                    reply_sender_username: serverRow.reply_sender_username ?? m.reply_sender_username,
                    reply_body: serverRow.reply_body ?? m.reply_body,
                    sticker_slug: serverRow.sticker_slug ?? m.sticker_slug,
                    sticker_name: serverRow.sticker_name ?? m.sticker_name,
                    clientId: targetId,
                    clientStatus: undefined,
                  }
                : m,
            ),
          ),
        )
      }
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
    onError: (_err, vars, ctx) => {
      const targetId = ctx?.tempId ?? vars.clientId
      if (!targetId) return
      updateThreadMessagePages(qc, vars.threadId, (pages) =>
        pages.map((page) =>
          page.map((m) =>
            m.id === targetId || m.clientId === targetId
              ? { ...m, clientStatus: 'failed' }
              : m,
          ),
        ),
      )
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
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: chatKeys.messages(vars.threadId) })
      const prev = qc.getQueryData<InfiniteData<ChatMessageView[], string | null>>(
        chatKeys.messages(vars.threadId),
      )
      const nowIso = new Date().toISOString()
      const clean = vars.body.trim()
      updateThreadMessagePages(qc, vars.threadId, (pages) =>
        pages.map((page) =>
          page.map((m) => (m.id === vars.messageId ? { ...m, body: clean, edited_at: nowIso } : m)),
        ),
      )
      return { prev }
    },
    onError: (_err, vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(chatKeys.messages(vars.threadId), ctx.prev)
    },
    onSettled: (_d, _e, vars) => {
      qc.invalidateQueries({ queryKey: chatKeys.messages(vars.threadId) })
    },
  })
}

export function useDeleteThreadMessage() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; messageId: string }) => {
      const { error } = await supabase.from('chat_messages').delete().eq('id', input.messageId)
      if (error) throw new Error(error.message)
    },
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: chatKeys.messages(vars.threadId) })
      const prev = qc.getQueryData<InfiniteData<ChatMessageView[], string | null>>(
        chatKeys.messages(vars.threadId),
      )
      updateThreadMessagePages(qc, vars.threadId, (pages) =>
        pages.map((page) => page.filter((m) => m.id !== vars.messageId)),
      )
      return { prev }
    },
    onError: (_err, vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(chatKeys.messages(vars.threadId), ctx.prev)
    },
    onSettled: (_d, _e, vars) => {
      qc.invalidateQueries({ queryKey: chatKeys.messages(vars.threadId) })
      if (user?.id) qc.invalidateQueries({ queryKey: chatKeys.threads(user.id) })
    },
  })
}

export function useToggleThreadReaction() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { threadId: string; messageId: string; emoji: string }) => {
      const { data, error } = await supabase.rpc('toggle_chat_message_reaction', {
        p_message_id: input.messageId,
        p_emoji: input.emoji,
      })
      if (error) throw new Error(error.message)
      return (data ?? {}) as Record<string, string[]>
    },
    onMutate: async (vars) => {
      if (!user?.id) return undefined
      await qc.cancelQueries({ queryKey: chatKeys.messages(vars.threadId) })
      const prev = qc.getQueryData<InfiniteData<ChatMessageView[], string | null>>(
        chatKeys.messages(vars.threadId),
      )
      const uid = user.id
      updateThreadMessagePages(qc, vars.threadId, (pages) =>
        pages.map((page) =>
          page.map((m) => {
            if (m.id !== vars.messageId) return m
            const nextReactions = { ...(m.reactions ?? {}) }
            const current = nextReactions[vars.emoji] ?? []
            const exists = current.includes(uid)
            const updatedUsers = exists ? current.filter((id) => id !== uid) : [...current, uid]
            if (updatedUsers.length === 0) delete nextReactions[vars.emoji]
            else nextReactions[vars.emoji] = updatedUsers
            return { ...m, reactions: nextReactions }
          }),
        ),
      )
      return { prev }
    },
    onSuccess: (serverReactions, vars) => {
      updateThreadMessagePages(qc, vars.threadId, (pages) =>
        pages.map((page) =>
          page.map((m) => (m.id === vars.messageId ? { ...m, reactions: serverReactions } : m)),
        ),
      )
    },
    onError: (_err, vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(chatKeys.messages(vars.threadId), ctx.prev)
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
    onMutate: (threadId) => {
      if (!user?.id) return
      updateThreadListSummary(qc, user.id, threadId, (t) => ({ ...t, unread_count: 0 }))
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
    onMutate: (vars) => {
      if (!user?.id) return
      updateThreadListSummary(qc, user.id, vars.threadId, (t) => ({ ...t, muted: vars.muted }))
    },
    onSettled: () => {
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
