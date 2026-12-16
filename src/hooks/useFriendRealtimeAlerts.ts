import { useEffect } from 'react'
import { AppState } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import Toast from 'react-native-toast-message'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { sharedListKeys, friendKeys, chatKeys } from '@/lib/queries/keys'
import { hapticSuccess } from '@/utils/haptics'
import {
  NOTIFICATION_CHANNELS,
  clearAllChatPreviewState,
  clearConversationNotifications,
  presentChatNotification,
  presentSocialNotification,
} from '@/utils/notifications'
import type { ChatThreadSummary, FriendshipItem, SharedList } from '@/types'

let activeConversationId: string | null = null
export function setActiveConversationId(id: string | null) {
  activeConversationId = id
  if (id) {
    void clearConversationNotifications(`thread:${id}`)
    void clearConversationNotifications(`list:${id}`)
  }
}

function formatMessagePreview(row: {
  body?: string | null
  is_spoiler?: boolean
  spoiler_season?: number | null
  sticker_name?: string | null
  media_title?: string | null
}): string {
  if (row.is_spoiler || row.spoiler_season != null) return '🔒 Spoiler message'
  if (row.sticker_name) return `🏷 ${row.sticker_name}`
  const text = row.body?.trim()
  if (text) return text
  if (row.media_title) return `Shared ${row.media_title}`
  return 'Sent a title card'
}

function resolveFriendLabel(
  qc: ReturnType<typeof useQueryClient>,
  uid: string,
  senderId: string | undefined,
  fallback = 'A friend',
): string {
  if (!senderId) return fallback
  const cachedFriends = qc.getQueryData<FriendshipItem[]>(friendKeys.list(uid))
  const sender = cachedFriends?.find((f) => f.friend.id === senderId)?.friend
  if (sender?.display_name) return sender.display_name
  if (sender?.username) return `@${sender.username}`
  return fallback
}

/**
 * Listens for incoming friend requests, accepted requests, recommendations,
 * shared list messages, and chat updates while the user is signed in.
 */
export function useFriendRealtimeAlerts() {
  const { user } = useAuth()
  const qc = useQueryClient()

  useEffect(() => {
    if (!user?.id) {
      clearAllChatPreviewState()
      return
    }
    const uid = user.id

    const channel = supabase
      .channel(`social-alerts:${uid}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'friend_recommendations',
          filter: `recipient_id=eq.${uid}`,
        },
        (payload) => {
          const row = payload.new as {
            id?: string
            sender_id?: string
            title?: string
            note?: string | null
          }
          qc.invalidateQueries({ queryKey: friendKeys.recommendations(uid) })

          const who = resolveFriendLabel(qc, uid, row.sender_id)
          const title = `${who} recommended ${row.title ?? 'a title'}`
          const body = row.note ? `"${row.note}"` : 'Tap to open Inbox'

          if (AppState.currentState === 'active') {
            hapticSuccess()
            Toast.show({
              type: 'info',
              text1: title,
              text2: body,
              onPress: () => {
                Toast.hide()
                router.push('/friends/inbox' as any)
              },
            })
          } else {
            void presentSocialNotification({
              identifier: row.id ? `bingetime_rec_${row.id}` : undefined,
              title,
              body,
              data: { screen: 'friends_inbox' },
            })
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'friendships',
          filter: `addressee_id=eq.${uid}`,
        },
        (payload) => {
          const row = payload.new as { requester_id?: string }
          qc.invalidateQueries({ queryKey: friendKeys.list(uid) })

          if (AppState.currentState === 'active') {
            hapticSuccess()
            Toast.show({
              type: 'info',
              text1: 'New friend request',
              text2: 'Tap to view in Friends',
              onPress: () => {
                Toast.hide()
                router.push('/friends' as any)
              },
            })
          } else {
            void presentSocialNotification({
              identifier: row.requester_id
                ? `bingetime_req_${row.requester_id}`
                : undefined,
              title: 'New friend request',
              body: 'Tap to view in Friends',
              data: { screen: 'friends' },
            })
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'friendships',
          filter: `requester_id=eq.${uid}`,
        },
        (payload) => {
          const updated = payload.new as { status?: string; addressee_id?: string }
          qc.invalidateQueries({ queryKey: friendKeys.list(uid) })
          if (updated.status === 'accepted') {
            if (AppState.currentState === 'active') {
              hapticSuccess()
              Toast.show({
                type: 'success',
                text1: 'Friend request accepted!',
                text2: 'You can now compare taste & shared lists.',
                onPress: () => {
                  Toast.hide()
                  if (updated.addressee_id) {
                    router.push(`/friends/${updated.addressee_id}` as any)
                  }
                },
              })
            } else {
              void presentSocialNotification({
                identifier: updated.addressee_id
                  ? `bingetime_acc_${updated.addressee_id}`
                  : undefined,
                title: 'Friend request accepted!',
                body: 'You can now compare taste & shared lists.',
                data: {
                  screen: updated.addressee_id ? 'friend_detail' : 'friends',
                  friendId: updated.addressee_id,
                },
              })
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shared_list_items',
        },
        (payload) => {
          const listId =
            (payload.new as { list_id?: string } | null)?.list_id ??
            (payload.old as { list_id?: string } | null)?.list_id
          if (listId) {
            qc.invalidateQueries({ queryKey: sharedListKeys.detail(listId) })
          } else {
            qc.invalidateQueries({ queryKey: sharedListKeys.all })
          }
          qc.invalidateQueries({ queryKey: sharedListKeys.list(uid) })
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shared_list_messages',
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as {
            list_id?: string
            sender_id?: string
            body?: string
            is_spoiler?: boolean
            media_title?: string | null
          } | null
          const listId = row?.list_id
          if (listId) {
            qc.invalidateQueries({ queryKey: sharedListKeys.messages(listId) })
          } else {
            qc.invalidateQueries({ queryKey: sharedListKeys.all })
          }
          qc.invalidateQueries({ queryKey: sharedListKeys.list(uid) })
          qc.invalidateQueries({ queryKey: sharedListKeys.unreadCounts(uid) })

          const isAppActive = AppState.currentState === 'active'
          const isViewingThisList = isAppActive && activeConversationId === listId

          if (
            payload.eventType === 'INSERT' &&
            listId &&
            row?.sender_id &&
            row.sender_id !== uid &&
            !isViewingThisList
          ) {
            const lists = qc.getQueryData<SharedList[]>(sharedListKeys.list(uid))
            const listName = lists?.find((l) => l.id === listId)?.name ?? 'Shared List'
            const senderName = resolveFriendLabel(qc, uid, row.sender_id, 'Friend')
            const preview = formatMessagePreview(row)

            if (isAppActive) {
              hapticSuccess()
              Toast.show({
                type: 'info',
                text1: `${listName} · ${senderName}`,
                text2: preview,
                onPress: () => {
                  Toast.hide()
                  router.push(`/lists/${listId}` as any)
                },
              })
            } else {
              void presentChatNotification({
                conversationKey: `list:${listId}`,
                title: listName,
                line: `${senderName}: ${preview}`,
                channelId: NOTIFICATION_CHANNELS.CHAT_CLUBS,
                data: { kind: 'shared_list', listId },
              })
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shared_list_members',
        },
        () => {
          qc.invalidateQueries({ queryKey: sharedListKeys.all })
          qc.invalidateQueries({ queryKey: sharedListKeys.list(uid) })
          qc.invalidateQueries({ queryKey: sharedListKeys.unreadCounts(uid) })
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_messages',
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as {
            thread_id?: string
            sender_id?: string
            body?: string
            is_spoiler?: boolean
            spoiler_season?: number | null
            sticker_name?: string | null
            media_title?: string | null
          } | null
          const threadId = row?.thread_id
          const isOwnActiveInsert =
            payload.eventType === 'INSERT' &&
            !!threadId &&
            activeConversationId === threadId &&
            row?.sender_id === uid

          if (!isOwnActiveInsert) {
            if (threadId) {
              qc.invalidateQueries({ queryKey: chatKeys.messages(threadId) })
            } else {
              qc.invalidateQueries({ queryKey: chatKeys.all })
            }
          }
          qc.invalidateQueries({ queryKey: chatKeys.threads(uid) })

          const isAppActive = AppState.currentState === 'active'
          const isViewingThisThread = isAppActive && activeConversationId === threadId

          if (
            payload.eventType === 'INSERT' &&
            threadId &&
            row?.sender_id &&
            row.sender_id !== uid &&
            !isViewingThisThread
          ) {
            const threads = qc.getQueryData<ChatThreadSummary[]>(chatKeys.threads(uid))
            const thread = threads?.find((t) => t.id === threadId)
            if (thread?.muted) return

            const senderName = resolveFriendLabel(qc, uid, row.sender_id, 'Friend')
            const isClub = thread?.kind === 'club'
            const toastTitle = isClub && thread?.title ? `${thread.title} · ${senderName}` : senderName
            const preview = formatMessagePreview(row)

            if (isAppActive) {
              hapticSuccess()
              Toast.show({
                type: 'info',
                text1: toastTitle,
                text2: preview,
                onPress: () => {
                  Toast.hide()
                  router.push(`/chats/${threadId}` as any)
                },
              })
            } else {
              void presentChatNotification({
                conversationKey: `thread:${threadId}`,
                title: isClub ? thread?.title || 'Show Club' : senderName,
                line: isClub ? `${senderName}: ${preview}` : preview,
                channelId: isClub
                  ? NOTIFICATION_CHANNELS.CHAT_CLUBS
                  : NOTIFICATION_CHANNELS.CHAT_DMS,
                data: { kind: 'chat', threadId },
              })
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_members',
        },
        () => {
          qc.invalidateQueries({ queryKey: chatKeys.threads(uid) })
        }
      )
      .subscribe()

    // Re-sync active thread and unread thread counts when returning from background
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return
      qc.invalidateQueries({ queryKey: chatKeys.threads(uid) })
      if (activeConversationId) {
        qc.invalidateQueries({ queryKey: chatKeys.messages(activeConversationId) })
        void clearConversationNotifications(`thread:${activeConversationId}`)
        void clearConversationNotifications(`list:${activeConversationId}`)
      }
    })

    return () => {
      appSub.remove()
      supabase.removeChannel(channel)
    }
  }, [user?.id, qc])
}
