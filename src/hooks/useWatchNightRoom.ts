import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

export interface SwipeCandidate {
  tmdb_id: number
  media_type: 'show' | 'movie'
  title: string
  poster_path: string | null
  subtitle?: string | null
}

export interface RoomParticipant {
  userId: string
  username: string
}

export function useWatchNightRoom(
  roomCode: string | null,
  currentUser: RoomParticipant | null
) {
  const channelRef = useRef<RealtimeChannel | null>(null)
  const connectedRef = useRef(false)
  const isHostRef = useRef(false)
  const usernameRef = useRef(currentUser?.username ?? 'friend')
  const deckRef = useRef<SwipeCandidate[]>([])
  const deckIdRef = useRef<string | null>(null)
  const likesRef = useRef<Record<string, string[]>>({})
  const pendingDeckRef = useRef<{ deckId: string; cards: SwipeCandidate[] } | null>(null)

  useEffect(() => {
    usernameRef.current = currentUser?.username ?? 'friend'
    if (connectedRef.current && channelRef.current && currentUser?.username) {
      channelRef.current.track({ username: currentUser.username })
    }
  }, [currentUser?.username])

  const [connected, setConnected] = useState(false)
  const [participants, setParticipants] = useState<RoomParticipant[]>([])
  const [deck, setDeck] = useState<SwipeCandidate[]>([])
  // Map key: `${media_type}-${tmdb_id}` -> array of userIds who swiped right
  const [likesByCard, setLikesByCard] = useState<Record<string, string[]>>({})
  const [mySwipedKeys, setMySwipedKeys] = useState<string[]>([])

  useEffect(() => {
    likesRef.current = likesByCard
  }, [likesByCard])

  useEffect(() => {
    if (!roomCode || !currentUser?.userId) {
      connectedRef.current = false
      isHostRef.current = false
      deckRef.current = []
      deckIdRef.current = null
      pendingDeckRef.current = null
      setConnected(false)
      setParticipants([])
      setDeck([])
      setLikesByCard({})
      setMySwipedKeys([])
      return
    }

    const channel = supabase.channel(`watch-night:${roomCode}`, {
      config: {
        presence: { key: currentUser.userId },
        broadcast: { self: true },
      },
    })

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ username?: string }>()
        const list: RoomParticipant[] = []
        for (const [uid, entries] of Object.entries(state)) {
          const uname = entries?.[0]?.username ?? 'friend'
          list.push({ userId: uid, username: uname })
        }
        setParticipants(list)
      })
      .on('broadcast', { event: 'deck' }, ({ payload }) => {
        if (!Array.isArray(payload?.cards)) return
        const incomingDeckId = typeof payload.deckId === 'string' ? payload.deckId : 'default'
        if (!payload.force && deckIdRef.current === incomingDeckId) return

        deckRef.current = payload.cards
        deckIdRef.current = incomingDeckId
        setDeck(payload.cards)

        if (!payload.force && payload.likesByCard && typeof payload.likesByCard === 'object') {
          setLikesByCard(payload.likesByCard as Record<string, string[]>)
        } else {
          setLikesByCard({})
          setMySwipedKeys([])
        }
      })
      .on('broadcast', { event: 'request_deck' }, ({ payload }) => {
        if (
          isHostRef.current &&
          deckRef.current.length > 0 &&
          payload?.requesterId !== currentUser.userId
        ) {
          channel.send({
            type: 'broadcast',
            event: 'deck',
            payload: {
              cards: deckRef.current,
              deckId: deckIdRef.current,
              likesByCard: likesRef.current,
              force: false,
            },
          })
        }
      })
      .on('broadcast', { event: 'swipe' }, ({ payload }) => {
        const { userId, key, liked } = payload ?? {}
        if (!userId || !key || !liked) return
        setLikesByCard((prev) => {
          const existing = prev[key] ?? []
          if (existing.includes(userId)) return prev
          return { ...prev, [key]: [...existing, userId] }
        })
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          connectedRef.current = true
          setConnected(true)
          await channel.track({ username: usernameRef.current })

          if (pendingDeckRef.current) {
            const pending = pendingDeckRef.current
            pendingDeckRef.current = null
            channel.send({
              type: 'broadcast',
              event: 'deck',
              payload: { cards: pending.cards, deckId: pending.deckId, force: true },
            })
          } else if (deckRef.current.length === 0) {
            channel.send({
              type: 'broadcast',
              event: 'request_deck',
              payload: { requesterId: currentUser.userId },
            })
          }
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          connectedRef.current = false
          setConnected(false)
        }
      })

    channelRef.current = channel

    return () => {
      connectedRef.current = false
      isHostRef.current = false
      deckRef.current = []
      deckIdRef.current = null
      pendingDeckRef.current = null
      setConnected(false)
      setParticipants([])
      setDeck([])
      setLikesByCard({})
      setMySwipedKeys([])
      supabase.removeChannel(channel)
      channelRef.current = null
    }
  }, [roomCode, currentUser?.userId])

  const publishDeck = useCallback((cards: SwipeCandidate[]) => {
    const deckId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    isHostRef.current = true
    deckRef.current = cards
    deckIdRef.current = deckId
    setDeck(cards)
    setLikesByCard({})
    setMySwipedKeys([])

    if (connectedRef.current && channelRef.current) {
      pendingDeckRef.current = null
      channelRef.current.send({
        type: 'broadcast',
        event: 'deck',
        payload: { cards, deckId, force: true },
      })
    } else {
      pendingDeckRef.current = { deckId, cards }
    }
  }, [])

  const sendSwipe = useCallback(
    (card: SwipeCandidate, liked: boolean) => {
      if (!currentUser?.userId) return
      const key = `${card.media_type}-${card.tmdb_id}`
      setMySwipedKeys((prev) => (prev.includes(key) ? prev : [...prev, key]))
      channelRef.current?.send({
        type: 'broadcast',
        event: 'swipe',
        payload: { userId: currentUser.userId, key, liked },
      })
    },
    [currentUser?.userId]
  )

  // First card where every present participant (at least 2) swiped right
  const matchedCard = useMemo(() => {
    if (deck.length === 0 || participants.length < 2) return null
    for (const card of deck) {
      const key = `${card.media_type}-${card.tmdb_id}`
      const likers = likesByCard[key] ?? []
      if (participants.every((p) => likers.includes(p.userId))) return card
    }
    return null
  }, [deck, likesByCard, participants])

  const nextCard = useMemo(() => {
    return deck.find((c) => !mySwipedKeys.includes(`${c.media_type}-${c.tmdb_id}`)) ?? null
  }, [deck, mySwipedKeys])

  return {
    connected,
    participants,
    deck,
    likesByCard,
    nextCard,
    matchedCard,
    publishDeck,
    sendSwipe,
  }
}
