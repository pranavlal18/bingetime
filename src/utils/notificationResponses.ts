import type { QueryClient } from '@tanstack/react-query'
import type { router as expoRouter } from 'expo-router'
import { supabase } from '@/lib/supabase'
import { ensureMyProfileOnce } from '@/lib/queries/friends'
import { chatKeys, sharedListKeys } from '@/lib/queries/keys'
import {
  CHAT_ACTION_MARK_READ,
  CHAT_ACTION_REPLY,
  clearConversationNotifications,
} from '@/utils/notifications'

interface HandleResponseContext {
  userId: string | null
  userEmail?: string | null
  qc: QueryClient
  router: typeof expoRouter
}

/**
 * Handles OS notification taps and inline actions (Reply / Mark as read)
 * for chats, shared lists, friend alerts, and episode/movie/Wrapped reminders.
 */
export async function handleNotificationResponse(
  response: any,
  { userId, userEmail, qc, router }: HandleResponseContext,
): Promise<void> {
  const data = (response?.notification?.request?.content?.data ?? {}) as Record<string, unknown>
  const actionId = response?.actionIdentifier as string | undefined

  if (actionId === CHAT_ACTION_MARK_READ) {
    if (data.kind === 'chat' && typeof data.threadId === 'string') {
      await clearConversationNotifications(`thread:${data.threadId}`)
      if (userId) {
        await supabase.rpc('mark_chat_thread_read', { p_thread_id: data.threadId })
        qc.invalidateQueries({ queryKey: chatKeys.threads(userId) })
      }
    } else if (data.kind === 'shared_list' && typeof data.listId === 'string') {
      await clearConversationNotifications(`list:${data.listId}`)
      if (userId) {
        await supabase.rpc('mark_shared_list_read', { p_list_id: data.listId })
        qc.invalidateQueries({ queryKey: sharedListKeys.unreadCounts(userId) })
        qc.invalidateQueries({ queryKey: sharedListKeys.list(userId) })
      }
    }
    return
  }

  if (actionId === CHAT_ACTION_REPLY) {
    const replyText = typeof response?.userText === 'string' ? response.userText.trim().slice(0, 500) : ''
    if (!replyText || !userId) return

    await ensureMyProfileOnce(userId, userEmail)

    if (data.kind === 'chat' && typeof data.threadId === 'string') {
      const { error } = await supabase.from('chat_messages').insert({
        thread_id: data.threadId,
        sender_id: userId,
        body: replyText,
        is_spoiler: false,
      })
      if (!error) {
        await supabase.rpc('mark_chat_thread_read', { p_thread_id: data.threadId })
        await clearConversationNotifications(`thread:${data.threadId}`)
        qc.invalidateQueries({ queryKey: chatKeys.messages(data.threadId) })
        qc.invalidateQueries({ queryKey: chatKeys.threads(userId) })
      }
    } else if (data.kind === 'shared_list' && typeof data.listId === 'string') {
      const { error } = await supabase.from('shared_list_messages').insert({
        list_id: data.listId,
        sender_id: userId,
        body: replyText,
        is_spoiler: false,
      })
      if (!error) {
        await supabase.rpc('mark_shared_list_read', { p_list_id: data.listId })
        await clearConversationNotifications(`list:${data.listId}`)
        qc.invalidateQueries({ queryKey: sharedListKeys.messages(data.listId) })
        qc.invalidateQueries({ queryKey: sharedListKeys.unreadCounts(userId) })
        qc.invalidateQueries({ queryKey: sharedListKeys.list(userId) })
      }
    }
    return
  }

  if (data.kind === 'chat' && typeof data.threadId === 'string') {
    void clearConversationNotifications(`thread:${data.threadId}`)
    router.push(`/chats/${data.threadId}` as any)
    return
  }
  if (data.kind === 'shared_list' && typeof data.listId === 'string') {
    void clearConversationNotifications(`list:${data.listId}`)
    router.push(`/lists/${data.listId}` as any)
    return
  }
  if (data.screen === 'friends_inbox') {
    router.push('/friends/inbox' as any)
    return
  }
  if (data.screen === 'friends') {
    router.push('/friends' as any)
    return
  }
  if (data.screen === 'friend_detail' && typeof data.friendId === 'string') {
    router.push(`/friends/${data.friendId}` as any)
    return
  }
  if (data.screen === 'wrapped') {
    router.push('/profile/wrapped')
    return
  }
  if (data.showId) {
    router.push(`/show/${data.showId}`)
    return
  }
  if (data.movieId) {
    router.push(`/movie/${data.movieId}`)
  }
}
