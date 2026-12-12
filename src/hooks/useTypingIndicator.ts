import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

/**
 * Ephemeral typing indicator via Supabase Realtime Broadcast (0 DB writes).
 */
export function useTypingIndicator(
  channelKey: string | null,
  currentUserId: string | null,
  currentUsername: string | null
) {
  const channelRef = useRef<RealtimeChannel | null>(null)
  const lastSentRef = useRef(0)
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({})
  const expiryRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  useEffect(() => {
    if (!channelKey || !currentUserId) {
      setTypingUsers({})
      return
    }

    const channel = supabase.channel(`typing:${channelKey}`, {
      config: { broadcast: { self: false } },
    })

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const uid = payload?.userId as string | undefined
        const uname = payload?.username as string | undefined
        if (!uid || uid === currentUserId || !uname) return

        setTypingUsers((prev) => ({ ...prev, [uid]: uname }))
        if (expiryRef.current[uid]) clearTimeout(expiryRef.current[uid])
        expiryRef.current[uid] = setTimeout(() => {
          setTypingUsers((prev) => {
            if (!prev[uid]) return prev
            const next = { ...prev }
            delete next[uid]
            return next
          })
          delete expiryRef.current[uid]
        }, 3200)
      })
      .subscribe()

    channelRef.current = channel

    return () => {
      for (const t of Object.values(expiryRef.current)) clearTimeout(t)
      expiryRef.current = {}
      setTypingUsers({})
      supabase.removeChannel(channel)
      channelRef.current = null
    }
  }, [channelKey, currentUserId])

  const notifyTyping = useCallback(() => {
    if (!channelRef.current || !currentUserId || !currentUsername) return
    const now = Date.now()
    if (now - lastSentRef.current < 1600) return
    lastSentRef.current = now
    channelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId: currentUserId, username: currentUsername },
    })
  }, [currentUserId, currentUsername])

  const names = Object.values(typingUsers)
  const typingLabel =
    names.length === 0
      ? null
      : names.length === 1
        ? `@${names[0]} is typing...`
        : `${names.slice(0, 2).map((n) => `@${n}`).join(', ')} are typing...`

  return { typingLabel, notifyTyping }
}
