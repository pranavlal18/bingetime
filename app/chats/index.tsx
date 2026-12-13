import { useCallback, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Stack, router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { useFriendships } from '@/lib/queries/friends'
import { useChatThreads, useGetOrCreateDmThread } from '@/lib/queries/chats'
import { useSharedLists, useSharedListUnreadCounts } from '@/lib/queries/sharedLists'
import { formatChatTime } from '@/components/chat/MessageBubble'
import { getImageUrl } from '@/lib/tmdb'
import { hapticLight } from '@/utils/haptics'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function ChatsScreen() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const insets = useSafeAreaInsets()

  const { data: threads = [], isLoading, refetch: refetchThreads } = useChatThreads()
  const { data: friendships = [], refetch: refetchFriends } = useFriendships()
  const { data: sharedLists = [], refetch: refetchLists } = useSharedLists()
  const { data: listUnreads = {}, refetch: refetchListUnreads } = useSharedListUnreadCounts()
  const openDm = useGetOrCreateDmThread()

  const [showNewDm, setShowNewDm] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const accepted = friendships.filter((f) => f.direction === 'accepted')
  const totalListUnread = Object.values(listUnreads).reduce((a, b) => a + b, 0)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.allSettled([
      refetchThreads(),
      refetchFriends(),
      refetchLists(),
      refetchListUnreads(),
    ])
    setRefreshing(false)
  }, [refetchThreads, refetchFriends, refetchLists, refetchListUnreads])

  const handleStartDm = async (friendId: string) => {
    try {
      const threadId = await openDm.mutateAsync(friendId)
      setShowNewDm(false)
      router.push(`/chats/${threadId}` as any)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not open chat',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: wallpaperActive ? 'transparent' : colors.background }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.onSurface }]}>Messages</Text>
        <Pressable
          onPress={() => {
            hapticLight()
            setShowNewDm(true)
          }}
          style={[styles.newBtn, { backgroundColor: colors.primary }]}
        >
          <Ionicons name="create-outline" size={16} color={colors.onPrimary} />
          <Text style={[styles.newBtnText, { color: colors.onPrimary }]}>New</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 36, gap: 14 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Shortcut to Shared Lists Discussions */}
        {sharedLists.length > 0 && (
          <Pressable
            onPress={() => {
              hapticLight()
              router.push('/lists' as any)
            }}
            style={[
              styles.listBanner,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: 'rgba(255,255,255,0.06)',
              },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceContainerHighest }]}>
              <Ionicons name="list-outline" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.onSurface }]}>
                Shared List Chats
              </Text>
              <Text style={[styles.cardSub, { color: colors.onSurfaceVariant }]}>
                {sharedLists.length} list{sharedLists.length !== 1 ? 's' : ''} with discussions
              </Text>
            </View>
            {totalListUnread > 0 && (
              <View style={[styles.unreadPill, { backgroundColor: colors.primary }]}>
                <Text style={[styles.unreadText, { color: colors.onPrimary }]}>
                  {totalListUnread}
                </Text>
              </View>
            )}
            <Ionicons name="chevron-forward" size={18} color={colors.outlineVariant} />
          </Pressable>
        )}

        <Text style={[styles.sectionKicker, { color: colors.outline }]}>
          DIRECT MESSAGES & SHOW CLUBS
        </Text>

        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
        ) : threads.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="chatbubbles-outline" size={50} color={colors.outlineVariant} />
            <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>No chats yet</Text>
            <Text style={[styles.emptySub, { color: colors.onSurfaceVariant }]}>
              Message a friend directly, or open any TV show and tap "Show Club" to start a spoiler-safe group chat.
            </Text>
            <Pressable
              onPress={() => setShowNewDm(true)}
              style={[styles.emptyCta, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.emptyCtaText, { color: colors.onPrimary }]}>
                Start a Chat
              </Text>
            </Pressable>
          </View>
        ) : (
          threads.map((t) => {
            const isClub = t.kind === 'club'
            const displayTitle = isClub
              ? t.title || 'Show Club'
              : t.partner?.display_name || (t.partner?.username ? `@${t.partner.username}` : 'Friend')
            const posterUri = isClub ? getImageUrl(t.poster_path, 'w185') : null
            const initial = displayTitle[0]?.toUpperCase() ?? 'C'

            return (
              <Pressable
                key={t.id}
                onPress={() => {
                  hapticLight()
                  router.push(`/chats/${t.id}` as any)
                }}
                style={[
                  styles.threadCard,
                  {
                    backgroundColor: colors.surfaceContainer,
                    borderColor: t.unread_count > 0 ? colors.primary : 'rgba(255,255,255,0.06)',
                  },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: colors.surfaceContainerHighest }]}>
                  {posterUri ? (
                    <Image source={{ uri: posterUri }} style={styles.avatarImg} contentFit="cover" />
                  ) : (
                    <Text style={[styles.avatarText, { color: colors.primary }]}>{initial}</Text>
                  )}
                </View>

                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.topMeta}>
                    <Text style={[styles.cardTitle, { color: colors.onSurface, flex: 1 }]} numberOfLines={1}>
                      {displayTitle}
                    </Text>
                    {t.muted && (
                      <Ionicons name="notifications-off-outline" size={14} color={colors.outline} />
                    )}
                    {t.last_message_at && (
                      <Text style={[styles.timeText, { color: colors.outline }]}>
                        {formatChatTime(t.last_message_at)}
                      </Text>
                    )}
                  </View>

                  <View style={styles.bottomMeta}>
                    <Text
                      style={[
                        styles.previewText,
                        {
                          color: t.unread_count > 0 ? colors.onSurface : colors.onSurfaceVariant,
                          fontWeight: t.unread_count > 0 ? '600' : '400',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {isClub ? `🎬 ${t.member_count} members · ` : ''}
                      {t.last_message_preview || 'Say hello!'}
                    </Text>

                    {t.unread_count > 0 && (
                      <View style={[styles.unreadPill, { backgroundColor: colors.primary }]}>
                        <Text style={[styles.unreadText, { color: colors.onPrimary }]}>
                          {t.unread_count}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              </Pressable>
            )
          })
        )}
      </ScrollView>

      {/* New DM Picker Sheet */}
      <OverlaySheet visible={showNewDm} onClose={() => setShowNewDm(false)} maxHeight="75%">
        <Text style={[styles.sheetTitle, { color: colors.onSurface }]}>Message a Friend</Text>
        <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
          {accepted.length === 0 ? (
            <Text style={{ color: colors.onSurfaceVariant, paddingVertical: 18 }}>
              Add friends first from Profile → Friends to start messaging.
            </Text>
          ) : (
            accepted.map((f) => (
              <Pressable
                key={f.id}
                onPress={() => handleStartDm(f.friend.id)}
                disabled={openDm.isPending}
                style={styles.friendRow}
              >
                <View style={[styles.smallAvatar, { backgroundColor: colors.surfaceContainerHighest }]}>
                  <Text style={[styles.smallAvatarText, { color: colors.primary }]}>
                    {(f.friend.display_name || f.friend.username)[0]?.toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.friendName, { color: colors.onSurface }]}>
                    {f.friend.display_name || f.friend.username}
                  </Text>
                  <Text style={[styles.friendHandle, { color: colors.onSurfaceVariant }]}>
                    @{f.friend.username}
                  </Text>
                </View>
                <Ionicons name="chatbubble-outline" size={18} color={colors.primary} />
              </Pressable>
            ))
          )}
        </ScrollView>
      </OverlaySheet>
    </View>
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
  headerTitle: { fontFamily: 'Inter', fontSize: 20, fontWeight: '700', flex: 1 },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  newBtnText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  sectionKicker: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  listBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700' },
  topMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottomMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  cardSub: { fontFamily: 'Inter', fontSize: 12 },
  timeText: { fontFamily: 'Inter', fontSize: 11 },
  previewText: { fontFamily: 'Inter', fontSize: 13, flex: 1 },
  unreadPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700' },
  empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 24, gap: 10 },
  emptyTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700' },
  emptySub: { fontFamily: 'Inter', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyCta: {
    marginTop: 6,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
  },
  emptyCtaText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700' },
  sheetTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700', marginBottom: 10 },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  smallAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallAvatarText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  friendName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600' },
  friendHandle: { fontFamily: 'Inter', fontSize: 12 },
})
