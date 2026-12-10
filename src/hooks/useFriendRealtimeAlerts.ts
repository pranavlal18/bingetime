import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import Toast from 'react-native-toast-message'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { sharedListKeys, friendKeys } from '@/lib/queries/keys'
import { hapticSuccess } from '@/utils/haptics'
import type { FriendshipItem } from '@/types'

/**
 * Listens for incoming friend requests, accepted requests, recommendations,
 * and shared list updates while the user is signed in.
 */
export function useFriendRealtimeAlerts() {
  const { user } = useAuth()
  const qc = useQueryClient()

  useEffect(() => {
    if (!user?.id) return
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
            sender_id?: string
            title?: string
            note?: string | null
          }
          qc.invalidateQueries({ queryKey: friendKeys.recommendations(uid) })

          const cachedFriends = qc.getQueryData<FriendshipItem[]>(friendKeys.list(uid))
          const sender = cachedFriends?.find((f) => f.friend.id === row.sender_id)?.friend
          const who = sender?.username ? `@${sender.username}` : 'A friend'

          hapticSuccess()
          Toast.show({
            type: 'info',
            text1: `${who} recommended ${row.title ?? 'a title'}`,
            text2: row.note ? `"${row.note}"` : 'Tap to open Inbox',
            onPress: () => {
              Toast.hide()
              router.push('/friends/inbox' as any)
            },
          })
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
        () => {
          qc.invalidateQueries({ queryKey: friendKeys.list(uid) })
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
          const listId =
            (payload.new as { list_id?: string } | null)?.list_id ??
            (payload.old as { list_id?: string } | null)?.list_id
          if (listId) {
            qc.invalidateQueries({ queryKey: sharedListKeys.messages(listId) })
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
          table: 'shared_list_members',
        },
        () => {
          qc.invalidateQueries({ queryKey: sharedListKeys.all })
          qc.invalidateQueries({ queryKey: sharedListKeys.list(uid) })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [user?.id, qc])
}
