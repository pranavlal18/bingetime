// ─── Shared Collaborative Watchlists — React Query hooks ───

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { sharedListKeys } from './keys'
import { fetchOrEnsureMyProfile } from './friends'
import type {
  SharedList,
  SharedListItem,
  SharedListMember,
  SharedListMessage,
  UserProfile,
} from '@/types'

export function useSharedLists() {
  const { user } = useAuth()

  return useQuery({
    queryKey: sharedListKeys.list(user?.id ?? ''),
    queryFn: async (): Promise<SharedList[]> => {
      const { data, error } = await supabase
        .from('shared_lists')
        .select(`
          id,
          owner_id,
          name,
          description,
          created_at,
          shared_list_members(count),
          shared_list_items(count)
        `)
        .order('updated_at', { ascending: false })

      if (error) throw new Error(error.message)

      return (data ?? []).map((row: any) => ({
        id: row.id,
        owner_id: row.owner_id,
        name: row.name,
        description: row.description,
        created_at: row.created_at,
        member_count: row.shared_list_members?.[0]?.count ?? 1,
        item_count: row.shared_list_items?.[0]?.count ?? 0,
      }))
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 2,
  })
}

export function useSharedListDetail(listId: string) {
  const { user } = useAuth()

  return useQuery({
    queryKey: sharedListKeys.detail(listId),
    queryFn: async () => {
      const [listRes, membersRes, itemsRes] = await Promise.all([
        supabase
          .from('shared_lists')
          .select('id, owner_id, name, description, created_at')
          .eq('id', listId)
          .single(),
        supabase
          .from('shared_list_members')
          .select(`
            list_id,
            user_id,
            role,
            profile:user_profiles!shared_list_members_user_id_fkey(id, username, display_name, share_activity)
          `)
          .eq('list_id', listId),
        supabase
          .from('shared_list_items')
          .select(`
            id,
            list_id,
            media_type,
            tmdb_id,
            title,
            poster_path,
            added_by,
            votes,
            created_at,
            added_by_profile:user_profiles!shared_list_items_added_by_fkey(id, username, display_name, share_activity)
          `)
          .eq('list_id', listId)
          .order('created_at', { ascending: false }),
      ])

      if (listRes.error) throw new Error(listRes.error.message)
      if (membersRes.error) throw new Error(membersRes.error.message)
      if (itemsRes.error) throw new Error(itemsRes.error.message)

      const members: SharedListMember[] = (membersRes.data ?? []).map((m: any) => ({
        list_id: m.list_id,
        user_id: m.user_id,
        role: m.role,
        profile: (Array.isArray(m.profile) ? m.profile[0] : m.profile) as UserProfile,
      }))

      const items: SharedListItem[] = (itemsRes.data ?? [])
        .map((it: any) => ({
          ...it,
          votes: Array.isArray(it.votes) ? it.votes : [],
          added_by_profile: Array.isArray(it.added_by_profile)
            ? it.added_by_profile[0]
            : it.added_by_profile,
        }))
        .sort((a: SharedListItem, b: SharedListItem) => b.votes.length - a.votes.length)

      return {
        list: listRes.data as Omit<SharedList, 'member_count' | 'item_count'>,
        members,
        items,
      }
    },
    enabled: !!user?.id && !!listId,
    staleTime: 1000 * 30,
  })
}

export function useCreateSharedList() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { name: string; description?: string; memberIds?: string[] }) => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)
      await fetchOrEnsureMyProfile(user.id, user.email)
      const cleanName = input.name.trim()
      if (!cleanName) throw new Error('List name is required')

      const { data: created, error } = await supabase
        .from('shared_lists')
        .insert({
          owner_id: user.id,
          name: cleanName,
          description: input.description?.trim() || null,
        })
        .select('id')
        .single()

      if (error) throw new Error(error.message)

      const extraMembers = (input.memberIds ?? []).filter((id) => id !== user.id)
      if (extraMembers.length > 0) {
        const { error: memErr } = await supabase.from('shared_list_members').insert(
          extraMembers.map((uid) => ({
            list_id: created.id,
            user_id: uid,
            role: 'editor',
          }))
        )
        if (memErr) throw new Error(memErr.message)
      }

      return created.id as string
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: sharedListKeys.list(user.id) })
    },
  })
}

export function useAddSharedListMember() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { listId: string; userId: string }) => {
      const { error } = await supabase.from('shared_list_members').insert({
        list_id: input.listId,
        user_id: input.userId,
        role: 'editor',
      })
      if (error) {
        if (error.code === '23505') throw new Error('Already a member of this list.')
        throw new Error(error.message)
      }
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: sharedListKeys.detail(vars.listId) })
      qc.invalidateQueries({ queryKey: sharedListKeys.all })
    },
  })
}

export function useAddSharedListItem() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      listId: string
      mediaType: 'show' | 'movie'
      tmdbId: number
      title: string
      posterPath: string | null
    }) => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)

      const { error } = await supabase.from('shared_list_items').insert({
        list_id: input.listId,
        media_type: input.mediaType,
        tmdb_id: input.tmdbId,
        title: input.title,
        poster_path: input.posterPath,
        added_by: user.id,
        votes: [user.id],
      })

      if (error) {
        if (error.code === '23505') throw new Error('Already in that list.')
        throw new Error(error.message)
      }
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: sharedListKeys.detail(vars.listId) })
      qc.invalidateQueries({ queryKey: sharedListKeys.all })
    },
  })
}

export function useToggleSharedListVote() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { listId: string; itemId: string }) => {
      const { data, error } = await supabase.rpc('toggle_shared_list_vote', {
        p_item_id: input.itemId,
      })
      if (error) throw new Error(error.message)
      return data as string[]
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: sharedListKeys.detail(vars.listId) })
    },
  })
}

export function useRemoveSharedListItem() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { listId: string; itemId: string }) => {
      const { error } = await supabase.from('shared_list_items').delete().eq('id', input.itemId)
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: sharedListKeys.detail(vars.listId) })
      qc.invalidateQueries({ queryKey: sharedListKeys.all })
    },
  })
}

export function useDeleteSharedList() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (listId: string) => {
      const { error } = await supabase.from('shared_lists').delete().eq('id', listId)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      if (user?.id) qc.invalidateQueries({ queryKey: sharedListKeys.list(user.id) })
    },
  })
}

export function useSharedListMessages(listId: string) {
  const { user } = useAuth()

  return useQuery({
    queryKey: sharedListKeys.messages(listId),
    queryFn: async (): Promise<SharedListMessage[]> => {
      const { data, error } = await supabase
        .from('shared_list_messages')
        .select(`
          id,
          list_id,
          sender_id,
          body,
          created_at,
          sender_profile:user_profiles!shared_list_messages_sender_id_fkey(id, username, display_name, share_activity)
        `)
        .eq('list_id', listId)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) throw new Error(error.message)

      return (data ?? [])
        .map((m: any) => ({
          id: m.id,
          list_id: m.list_id,
          sender_id: m.sender_id,
          body: m.body,
          created_at: m.created_at,
          sender_profile: Array.isArray(m.sender_profile)
            ? m.sender_profile[0]
            : m.sender_profile,
        }))
        .reverse()
    },
    enabled: !!user?.id && !!listId,
    staleTime: 1000 * 15,
  })
}

export function useSendSharedListMessage() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { listId: string; body: string }): Promise<SharedListMessage> => {
      if (!user?.id) throw new Error('Not signed in')
      await fetchOrEnsureMyProfile(user.id, user.email)

      const clean = input.body.trim()
      if (!clean) throw new Error('Message cannot be empty')
      if (clean.length > 300) throw new Error('Message must be 300 characters or fewer')

      const { data, error } = await supabase
        .from('shared_list_messages')
        .insert({
          list_id: input.listId,
          sender_id: user.id,
          body: clean,
        })
        .select(`
          id,
          list_id,
          sender_id,
          body,
          created_at,
          sender_profile:user_profiles!shared_list_messages_sender_id_fkey(id, username, display_name, share_activity)
        `)
        .single()

      if (error) throw new Error(error.message)

      const row = data as any
      return {
        id: row.id,
        list_id: row.list_id,
        sender_id: row.sender_id,
        body: row.body,
        created_at: row.created_at,
        sender_profile: Array.isArray(row.sender_profile)
          ? row.sender_profile[0]
          : row.sender_profile,
      }
    },
    onSuccess: (created, vars) => {
      qc.setQueryData<SharedListMessage[]>(sharedListKeys.messages(vars.listId), (prev) => {
        const list = prev ?? []
        if (list.some((m) => m.id === created.id)) return list
        return [...list, created].slice(-50)
      })
      qc.invalidateQueries({ queryKey: sharedListKeys.messages(vars.listId) })
      if (user?.id) qc.invalidateQueries({ queryKey: sharedListKeys.list(user.id) })
    },
  })
}

export function useDeleteSharedListMessage() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (input: { listId: string; messageId: string }) => {
      const { error } = await supabase
        .from('shared_list_messages')
        .delete()
        .eq('id', input.messageId)
      if (error) throw new Error(error.message)
    },
    onSuccess: (_d, vars) => {
      qc.setQueryData<SharedListMessage[]>(sharedListKeys.messages(vars.listId), (prev) =>
        (prev ?? []).filter((m) => m.id !== vars.messageId)
      )
      qc.invalidateQueries({ queryKey: sharedListKeys.messages(vars.listId) })
    },
  })
}
