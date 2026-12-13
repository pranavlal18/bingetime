import { useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Share,
  StyleSheet,
} from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { useAuth } from '@/contexts/AuthContext'
import { getImageUrl, getTrending } from '@/lib/tmdb'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import {
  useFriendships,
  useGroupWatchlistOverlap,
  useMyProfile,
} from '@/lib/queries/friends'
import { useWatchNightRoom, type SwipeCandidate } from '@/hooks/useWatchNightRoom'
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

export default function WatchNightScreen() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const { user } = useAuth()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { animatedPaddingStyle, onLayout } = useKeyboardOverlap(true)
  const { code } = useLocalSearchParams<{ code?: string }>()

  const { data: myProfile } = useMyProfile()
  const { data: friendships } = useFriendships()
  const accepted = useMemo(
    () => (friendships ?? []).filter((f) => f.direction === 'accepted'),
    [friendships]
  )

  const [mode, setMode] = useState<'overlap' | 'swipe'>(code ? 'swipe' : 'overlap')
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([])
  const [roomCode, setRoomCode] = useState<string | null>(
    code ? String(code).toUpperCase() : null
  )
  const [joinDraft, setJoinDraft] = useState('')
  const [buildingDeck, setBuildingDeck] = useState(false)

  useEffect(() => {
    if (code) {
      setRoomCode(String(code).toUpperCase())
      setMode('swipe')
    }
  }, [code])

  const { data: overlapItems, isLoading: overlapLoading } =
    useGroupWatchlistOverlap(selectedFriendIds)

  const roomParticipant = useMemo(
    () =>
      user?.id
        ? { userId: user.id, username: myProfile?.username ?? 'me' }
        : null,
    [user?.id, myProfile?.username]
  )

  const room = useWatchNightRoom(roomCode, roomParticipant)

  const toggleFriend = (fid: string) => {
    hapticLight()
    setSelectedFriendIds((prev) => {
      if (prev.includes(fid)) return prev.filter((id) => id !== fid)
      if (prev.length >= 4) {
        Toast.show({ type: 'info', text1: 'Pick up to 4 friends' })
        return prev
      }
      return [...prev, fid]
    })
  }

  const handleStartSwipeFromOverlap = async () => {
    hapticLight()
    setBuildingDeck(true)
    try {
      const codeToUse = roomCode ?? makeRoomCode()
      setRoomCode(codeToUse)
      setMode('swipe')

      let candidates: SwipeCandidate[] = (overlapItems ?? []).slice(0, 12).map((o) => ({
        tmdb_id: o.tmdb_id,
        media_type: o.media_type,
        title: o.title,
        poster_path: o.poster_path,
        subtitle: `${o.match_count} in watchlist`,
      }))

      if (candidates.length < 6) {
        const res = await getTrending('all')
        const existingKeys = new Set(
          candidates.map((c) => `${c.media_type}-${c.tmdb_id}`)
        )
        for (const r of res.results ?? []) {
          if (r.media_type !== 'tv' && r.media_type !== 'movie') continue
          const mediaType = r.media_type === 'tv' ? 'show' : 'movie'
          const key = `${mediaType}-${r.id}`
          if (existingKeys.has(key)) continue
          candidates.push({
            tmdb_id: r.id,
            media_type: mediaType,
            title: r.title || r.name || 'Untitled',
            poster_path: r.poster_path,
            subtitle: 'Trending this week',
          })
          if (candidates.length >= 12) break
        }
      }

      room.publishDeck(candidates)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not build swipe deck',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    } finally {
      setBuildingDeck(false)
    }
  }

  const fetchTrendingDeck = async (): Promise<SwipeCandidate[]> => {
    const res = await getTrending('all')
    return (res.results ?? [])
      .filter((r) => r.media_type === 'tv' || r.media_type === 'movie')
      .slice(0, 12)
      .map((r) => ({
        tmdb_id: r.id,
        media_type: r.media_type === 'tv' ? 'show' : 'movie',
        title: r.title || r.name || 'Untitled',
        poster_path: r.poster_path,
        subtitle: 'Trending this week',
      }))
  }

  const handleCreateEmptyRoom = async () => {
    const newCode = makeRoomCode()
    setRoomCode(newCode)
    setMode('swipe')
    setBuildingDeck(true)
    try {
      const candidates = await fetchTrendingDeck()
      room.publishDeck(candidates)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not build swipe deck',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    } finally {
      setBuildingDeck(false)
    }
  }

  const handleDealDeckToCurrentRoom = async () => {
    hapticLight()
    setBuildingDeck(true)
    try {
      const candidates = await fetchTrendingDeck()
      room.publishDeck(candidates)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not load trending deck',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    } finally {
      setBuildingDeck(false)
    }
  }

  const handleShareRoom = async () => {
    if (!roomCode) return
    hapticLight()
    try {
      await Share.share({
        message: `Join my BingeTime Watch Night swipe room!\nCode: ${roomCode}\nbingetime://match/${roomCode}`,
      })
    } catch {
      // cancelled
    }
  }

  return (
    <Animated.View
      onLayout={onLayout}
      style={[styles.container, { backgroundColor: wallpaperActive ? 'transparent' : colors.background }, animatedPaddingStyle]}
    >
      <Stack.Screen options={{ headerShown: false }} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.onSurface }]}>Watch Night</Text>
      </View>

      {/* Mode Switch */}
      <View style={[styles.tabs, { backgroundColor: colors.surfaceContainer }]}>
        {[
          { key: 'overlap' as const, label: 'Group Overlap', icon: 'layers-outline' as const },
          { key: 'swipe' as const, label: 'Live Swipe', icon: 'flame-outline' as const },
        ].map((t) => {
          const active = mode === t.key
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                hapticLight()
                setMode(t.key)
              }}
              style={[styles.tabBtn, active && { backgroundColor: colors.primary }]}
            >
              <Ionicons
                name={t.icon}
                size={16}
                color={active ? colors.onPrimary : colors.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.tabText,
                  { color: active ? colors.onPrimary : colors.onSurfaceVariant },
                ]}
              >
                {t.label}
              </Text>
            </Pressable>
          )
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40, gap: 16 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {mode === 'overlap' ? (
          <>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surfaceContainer,
                  borderColor: 'rgba(255,255,255,0.06)',
                },
              ]}
            >
              <Text style={[styles.sectionKicker, { color: colors.outline }]}>
                WHO'S WATCHING TONIGHT? (PICK 1–4 FRIENDS)
              </Text>
              {accepted.length === 0 ? (
                <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
                  Add friends from Profile → Friends first to compare watchlists.
                </Text>
              ) : (
                <View style={styles.chipsWrap}>
                  {accepted.map((f) => {
                    const picked = selectedFriendIds.includes(f.friend.id)
                    return (
                      <Pressable
                        key={f.id}
                        onPress={() => toggleFriend(f.friend.id)}
                        style={[
                          styles.friendChip,
                          {
                            backgroundColor: picked
                              ? colors.primary
                              : colors.surfaceContainerHighest,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontFamily: 'Inter',
                            fontSize: 13,
                            fontWeight: '600',
                            color: picked ? colors.onPrimary : colors.onSurface,
                          }}
                        >
                          @{f.friend.username}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              )}
            </View>

            {selectedFriendIds.length > 0 && (
              <>
                <Pressable
                  onPress={handleStartSwipeFromOverlap}
                  disabled={buildingDeck}
                  style={[styles.ctaBtn, { backgroundColor: colors.primary }]}
                >
                  <Ionicons name="flame-outline" size={18} color={colors.onPrimary} />
                  <Text style={[styles.ctaText, { color: colors.onPrimary }]}>
                    {buildingDeck ? 'Starting room...' : 'Start Live Swipe Room'}
                  </Text>
                </Pressable>

                <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>
                  Unwatched in Common
                </Text>

                {overlapLoading ? (
                  <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />
                ) : (overlapItems ?? []).length === 0 ? (
                  <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
                    No overlapping unwatched watchlist items found for this group — start a Live Swipe Room above to swipe Trending picks instead!
                  </Text>
                ) : (
                  (overlapItems ?? []).map((item) => {
                    const posterUri = getImageUrl(item.poster_path, 'w185')
                    return (
                      <Pressable
                        key={`${item.media_type}-${item.tmdb_id}`}
                        onPress={() => {
                          hapticLight()
                          if (!item.tmdb_id) return
                          prefetchTitleDetails(
                            item.media_type === 'show' ? 'tv' : 'movie',
                            item.tmdb_id,
                            queryClient
                          )
                          router.push({
                            pathname: item.media_type === 'show' ? '/show/[id]' : '/movie/[id]',
                            params: {
                              id: String(item.tmdb_id),
                              title: item.title,
                              poster: item.poster_path ?? '',
                            },
                          } as any)
                        }}
                        style={[
                          styles.overlapCard,
                          {
                            backgroundColor: colors.surfaceContainer,
                            borderColor: 'rgba(255,255,255,0.06)',
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.overlapPoster,
                            { backgroundColor: colors.surfaceContainerHighest },
                          ]}
                        >
                          {posterUri ? (
                            <Image
                              source={{ uri: posterUri }}
                              style={{ width: '100%', height: '100%' }}
                              contentFit="cover"
                            />
                          ) : (
                            <Ionicons name="film-outline" size={20} color={colors.outline} />
                          )}
                        </View>
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={[styles.itemTitle, { color: colors.onSurface }]} numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text style={[styles.itemMeta, { color: colors.primary }]}>
                            {item.match_count} people want this · {item.matched_usernames.map((u) => `@${u}`).join(', ')}
                          </Text>
                          {item.runtime_minutes ? (
                            <Text style={[styles.itemMeta, { color: colors.onSurfaceVariant }]}>
                              {item.media_type === 'show' ? 'Series' : 'Movie'} · ~{item.runtime_minutes}m
                            </Text>
                          ) : null}
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.outlineVariant} />
                      </Pressable>
                    )
                  })
                )}
              </>
            )}
          </>
        ) : (
          /* ── Live Swipe Room ── */
          <>
            {!roomCode ? (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surfaceContainer,
                    borderColor: 'rgba(255,255,255,0.06)',
                    gap: 14,
                  },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>
                  Swipe Together in Real Time
                </Text>
                <Text style={[styles.hint, { color: colors.onSurfaceVariant, marginTop: 0 }]}>
                  Create a room or enter a friend's 6-letter code. First title everyone swipes Watch on wins!
                </Text>

                <Pressable
                  onPress={handleCreateEmptyRoom}
                  disabled={buildingDeck}
                  style={[styles.ctaBtn, { backgroundColor: colors.primary }]}
                >
                  <Ionicons name="add-circle-outline" size={18} color={colors.onPrimary} />
                  <Text style={[styles.ctaText, { color: colors.onPrimary }]}>
                    {buildingDeck ? 'Creating room...' : 'Create New Room'}
                  </Text>
                </Pressable>

                <View style={styles.joinRow}>
                  <TextInput
                    value={joinDraft}
                    onChangeText={(t) => setJoinDraft(t.toUpperCase())}
                    placeholder="Enter room code (e.g. X7K9M2)"
                    placeholderTextColor={colors.outline}
                    autoCapitalize="characters"
                    maxLength={8}
                    style={[
                      styles.joinInput,
                      {
                        backgroundColor: colors.surfaceContainerHighest,
                        color: colors.onSurface,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={() => {
                      const clean = joinDraft.trim().toUpperCase()
                      if (clean.length < 4) {
                        Toast.show({ type: 'info', text1: 'Enter a valid room code (4+ characters)' })
                        return
                      }
                      hapticLight()
                      setRoomCode(clean)
                    }}
                    style={[styles.joinBtn, { backgroundColor: colors.surfaceContainerHighest }]}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '700' }}>Join</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                {/* Room Status Bar */}
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surfaceContainer,
                      borderColor: 'rgba(255,255,255,0.06)',
                      gap: 10,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View>
                      <Text style={[styles.sectionKicker, { color: colors.outline }]}>ROOM CODE</Text>
                      <Text style={[styles.roomCodeText, { color: colors.primary }]}>{roomCode}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Pressable
                        onPress={handleShareRoom}
                        style={[styles.smallPill, { backgroundColor: colors.primary }]}
                      >
                        <Ionicons name="share-outline" size={14} color={colors.onPrimary} />
                        <Text style={{ color: colors.onPrimary, fontSize: 12, fontWeight: '700' }}>
                          Invite
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setRoomCode(null)}
                        style={[styles.smallPill, { backgroundColor: colors.surfaceContainerHighest }]}
                      >
                        <Text style={{ color: colors.onSurfaceVariant, fontSize: 12, fontWeight: '600' }}>
                          Leave
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <Text style={{ color: colors.onSurfaceVariant, fontSize: 12 }}>
                    {room.connected ? 'Live' : 'Connecting...'} · {room.participants.length} in room:{' '}
                    {room.participants.map((p) => `@${p.username}`).join(', ')}
                  </Text>
                </View>

                {/* Match Winner */}
                {room.matchedCard ? (
                  <View
                    style={[
                      styles.matchCard,
                      {
                        backgroundColor: colors.surfaceContainer,
                        borderColor: colors.primary,
                      },
                    ]}
                  >
                    <Ionicons name="sparkles" size={28} color={colors.primary} />
                    <Text style={[styles.matchHeading, { color: colors.primary }]}>
                      It's a Match!
                    </Text>
                    {room.matchedCard.poster_path && (
                      <Image
                        source={{ uri: getImageUrl(room.matchedCard.poster_path, 'w342')! }}
                        style={styles.matchPoster}
                        contentFit="cover"
                      />
                    )}
                    <Text style={[styles.matchTitle, { color: colors.onSurface }]}>
                      {room.matchedCard.title}
                    </Text>
                    <Pressable
                      onPress={() => {
                        const c = room.matchedCard!
                        if (!c.tmdb_id) return
                        prefetchTitleDetails(
                          c.media_type === 'show' ? 'tv' : 'movie',
                          c.tmdb_id,
                          queryClient
                        )
                        router.push({
                          pathname: c.media_type === 'show' ? '/show/[id]' : '/movie/[id]',
                          params: {
                            id: String(c.tmdb_id),
                            title: c.title,
                            poster: c.poster_path ?? '',
                          },
                        } as any)
                      }}
                      style={[styles.ctaBtn, { backgroundColor: colors.primary, width: '100%' }]}
                    >
                      <Text style={[styles.ctaText, { color: colors.onPrimary }]}>
                        Open Title
                      </Text>
                    </Pressable>
                  </View>
                ) : room.deck.length === 0 ? (
                  <View style={[styles.card, { backgroundColor: colors.surfaceContainer, alignItems: 'center', gap: 10 }]}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={{ color: colors.onSurfaceVariant, fontSize: 13 }}>
                      Waiting for host deck...
                    </Text>
                    <Pressable
                      onPress={handleDealDeckToCurrentRoom}
                      disabled={buildingDeck}
                      style={[styles.smallPill, { backgroundColor: colors.surfaceContainerHighest }]}
                    >
                      <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                        {buildingDeck ? 'Loading...' : 'Load Trending Deck'}
                      </Text>
                    </Pressable>
                  </View>
                ) : room.nextCard ? (
                  <View
                    style={[
                      styles.swipeCard,
                      {
                        backgroundColor: colors.surfaceContainer,
                        borderColor: 'rgba(255,255,255,0.08)',
                      },
                    ]}
                  >
                    {room.nextCard.poster_path ? (
                      <Image
                        source={{ uri: getImageUrl(room.nextCard.poster_path, 'w500')! }}
                        style={styles.swipePoster}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={[styles.swipePoster, { alignItems: 'center', justifyContent: 'center' }]}>
                        <Ionicons name="film-outline" size={48} color={colors.outline} />
                      </View>
                    )}
                    <Text style={[styles.swipeTitle, { color: colors.onSurface }]}>
                      {room.nextCard.title}
                    </Text>
                    <Text style={[styles.swipeSub, { color: colors.onSurfaceVariant }]}>
                      {room.nextCard.media_type === 'show' ? 'TV Show' : 'Movie'}
                      {room.nextCard.subtitle ? ` · ${room.nextCard.subtitle}` : ''}
                    </Text>

                    <View style={styles.swipeActions}>
                      <Pressable
                        onPress={() => {
                          hapticLight()
                          room.sendSwipe(room.nextCard!, false)
                        }}
                        style={[styles.swipeBtn, { backgroundColor: colors.surfaceContainerHighest }]}
                      >
                        <Ionicons name="close" size={26} color={colors.error} />
                        <Text style={{ color: colors.onSurface, fontWeight: '700' }}>Pass</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => {
                          hapticSuccess()
                          room.sendSwipe(room.nextCard!, true)
                        }}
                        style={[styles.swipeBtn, { backgroundColor: colors.primary }]}
                      >
                        <Ionicons name="heart" size={24} color={colors.onPrimary} />
                        <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>Watch</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={[styles.card, { backgroundColor: colors.surfaceContainer, alignItems: 'center', gap: 10 }]}>
                    <Ionicons name="checkmark-done" size={32} color={colors.primary} />
                    <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>
                      You swiped through the deck!
                    </Text>
                    <Text style={{ color: colors.onSurfaceVariant, fontSize: 13, textAlign: 'center' }}>
                      Waiting for friends to finish swiping — or deal a fresh deck.
                    </Text>
                    <Pressable
                      onPress={handleDealDeckToCurrentRoom}
                      disabled={buildingDeck}
                      style={[styles.smallPill, { backgroundColor: colors.primary }]}
                    >
                      <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>
                        {buildingDeck ? 'Dealing...' : 'Deal Fresh Deck'}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 10,
  },
  headerTitle: { fontFamily: 'Inter', fontSize: 20, fontWeight: '700' },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 20,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  tabText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  sectionKicker: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  sectionTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700' },
  hint: { fontFamily: 'Inter', fontSize: 13, marginTop: 8, lineHeight: 19 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  friendChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 999,
  },
  ctaText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  overlapCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  overlapPoster: { width: 52, height: 78, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  itemMeta: { fontFamily: 'Inter', fontSize: 12 },
  joinRow: { flexDirection: 'row', gap: 10 },
  joinInput: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '600',
  },
  joinBtn: { borderRadius: 12, paddingHorizontal: 18, justifyContent: 'center' },
  roomCodeText: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', letterSpacing: 2 },
  smallPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  swipeCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  swipePoster: { width: 210, height: 315, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)' },
  swipeTitle: { fontFamily: 'Inter', fontSize: 20, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  swipeSub: { fontFamily: 'Inter', fontSize: 13 },
  swipeActions: { flexDirection: 'row', gap: 14, width: '100%', marginTop: 8 },
  swipeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 999,
  },
  matchCard: {
    borderRadius: 22,
    borderWidth: 2,
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  matchHeading: { fontFamily: 'Inter', fontSize: 24, fontWeight: '800' },
  matchPoster: { width: 160, height: 240, borderRadius: 14 },
  matchTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', textAlign: 'center' },
})
